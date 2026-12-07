import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../config/theme.dart';
import '../../reservasi/data/reservation_inbox.dart';
import '../../reservasi/data/reservation_repository.dart';
import '../../reservasi/presentation/cancellation_panel.dart';
import '../../reservasi/presentation/payment_actions.dart';
import '../../reservasi/presentation/payment_instructions.dart';
import '../../reservasi/presentation/reservation_summary_card.dart';
import '../../reservasi/presentation/schedule_panel.dart';
import 'riwayat_page.dart';

class DetailRiwayatPage extends ConsumerStatefulWidget {
  const DetailRiwayatPage({
    required this.idReservasi,
    this.initialReservation,
    this.focusSchedule = false,
    super.key,
  });

  final String idReservasi;
  final ReservationMobile? initialReservation;
  final bool focusSchedule;

  @override
  ConsumerState<DetailRiwayatPage> createState() => _DetailRiwayatPageState();
}

class _DetailRiwayatPageState extends ConsumerState<DetailRiwayatPage> {
  bool _historyOpened = false;

  void _openHistory(ReservationMobile updated, String message) {
    if (!mounted ||
        _historyOpened ||
        updated.idReservasi != widget.idReservasi ||
        ModalRoute.of(context)?.isCurrent != true) {
      return;
    }
    _historyOpened = true;
    ref.invalidate(myReservationsProvider);
    context.go('/riwayat', extra: PaymentHistoryNotice(message));
  }

  @override
  Widget build(BuildContext context) {
    final provider = reservationDetailProvider(widget.idReservasi);
    final reservation = ref.watch(provider);
    final now = ref.watch(reservationMomentProvider);
    final initial = widget.initialReservation;

    Widget content(ReservationMobile data) {
      final canPay = canContinuePayment(data, now);
      final manual = canUploadManualProof(data, now);
      final status = data.statusPesanan == 'Menunggu Konfirmasi'
          ? 'Bukti sedang diperiksa'
          : data.statusPesanan == 'Menunggu Pembayaran' &&
                !canPay &&
                data.payment?.channel != 'MIDTRANS'
          ? 'Batas pembayaran belum tersedia atau telah lewat.'
          : null;
      return RefreshIndicator(
        onRefresh: () => ref.refresh(provider.future),
        child: ListView(
          physics: const AlwaysScrollableScrollPhysics(),
          padding: const EdgeInsets.fromLTRB(16, 8, 16, 28),
          children: [
            if (initial != null || canPay) ...[
              const ReservationProgress(payment: true),
              const SizedBox(height: 12),
            ],
            ReservationSummaryCard(
              unitName: data.namaUnit ?? data.idUnit,
              checkin: data.tglCheckin,
              checkout: data.tglCheckout,
              nights: data.jumlahMalam,
              total: data.totalTagihan,
              price: data.rincianHarga,
              order: data,
              deadline: canPay ? data.batasPembayaran : null,
            ),
            if (widget.focusSchedule) SchedulePanel(order: data),
            if (data.stayStatus case final label?)
              Padding(
                padding: const EdgeInsets.only(top: 12),
                child: Text(label),
              ),
            OutlinedButton.icon(
              onPressed: () =>
                  context.push('/riwayat/${data.idReservasi}/aduan'),
              icon: const Icon(Icons.chat_bubble_outline),
              label: const Text('Aduan pesanan'),
            ),
            if (status != null)
              Padding(
                padding: const EdgeInsets.only(top: 12),
                child: Text(status),
              ),
            const SizedBox(height: 12),
            PaymentActions(
              key: ValueKey('gateway:${data.idReservasi}'),
              reservation: data,
              onVerified: (updated) => _openHistory(
                updated,
                updated.statusPesanan == 'Selesai' &&
                        updated.payment?.needsReview != true
                    ? 'Pembayaran berhasil. Reservasi terkonfirmasi.'
                    : 'Pembayaran sedang diperiksa',
              ),
            ),
            if (manual)
              ManualPayment(
                key: ValueKey('proof:${data.idReservasi}'),
                reservation: data,
                onUploaded: (updated) => _openHistory(
                  updated,
                  updated.statusPesanan == 'Selesai'
                      ? 'Bukti transfer diterima. Reservasi terkonfirmasi.'
                      : 'Bukti transfer diterima. Menunggu verifikasi pemilik.',
                ),
              ),
            CancellationPanel(order: data),
            if (!widget.focusSchedule) SchedulePanel(order: data),
            if (data.buktiBayarUrl != null) _ProofCard(reservation: data),
            if (initial != null) ...[
              const SizedBox(height: 12),
              TextButton(
                onPressed: () => context.pop(),
                child: const Text('Cari tanggal lain'),
              ),
            ],
          ],
        ),
      );
    }

    return Scaffold(
      appBar: AppBar(
        title: Text(initial == null ? 'Detail Pesanan' : 'Pembayaran'),
        actions: [
          IconButton(
            tooltip: 'Muat ulang',
            onPressed: () => ref.invalidate(provider),
            icon: const Icon(Icons.refresh),
          ),
        ],
      ),
      body: reservation.when(
        skipError: reservation.hasValue,
        data: content,
        error: (_, _) => _ErrorState(onRetry: () => ref.invalidate(provider)),
        loading: () => initial != null && !reservation.isReloading
            ? content(initial)
            : const Center(
                child: CircularProgressIndicator(
                  semanticsLabel: 'Memuat pesanan',
                ),
              ),
      ),
    );
  }
}

class _ProofCard extends ConsumerWidget {
  const _ProofCard({required this.reservation});

  final ReservationMobile reservation;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final proof = ref.watch(proofImageProvider(reservation.idReservasi));
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Text(
              'Bukti transfer',
              style: Theme.of(context).textTheme.titleMedium,
            ),
            const SizedBox(height: 12),
            ClipRRect(
              borderRadius: BorderRadius.circular(AppRadius.md),
              child: AspectRatio(
                aspectRatio: 4 / 3,
                child: proof.when(
                  data: (bytes) => Image.memory(bytes, fit: BoxFit.contain),
                  loading: () =>
                      const Center(child: CircularProgressIndicator()),
                  error: (_, _) => const Center(
                    child: Text('Gagal memuat bukti pembayaran.'),
                  ),
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _ErrorState extends StatelessWidget {
  const _ErrorState({required this.onRetry});

  final VoidCallback onRetry;

  @override
  Widget build(BuildContext context) {
    return Center(
      child: Padding(
        padding: const EdgeInsets.all(24),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            const Icon(Icons.error_outline, color: AppColors.merah, size: 38),
            const SizedBox(height: 12),
            const Text(
              'Gagal memuat detail pesanan.',
              textAlign: TextAlign.center,
              style: TextStyle(
                color: AppColors.grayText,
                fontWeight: FontWeight.w800,
              ),
            ),
            const SizedBox(height: 6),
            const Text(
              'Periksa koneksi lalu coba muat ulang.',
              textAlign: TextAlign.center,
              style: TextStyle(color: AppColors.grayMuted),
            ),
            const SizedBox(height: 12),
            OutlinedButton(onPressed: onRetry, child: const Text('Coba Lagi')),
          ],
        ),
      ),
    );
  }
}
