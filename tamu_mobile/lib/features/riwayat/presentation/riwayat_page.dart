import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../config/theme.dart';
import '../../../shared/utils/format.dart';
import '../../../shared/widgets/price_breakdown_card.dart';
import '../../reservasi/data/reservation_repository.dart';
import '../../reservasi/data/reservation_inbox.dart';
import '../../reservasi/presentation/active_reservations_panel.dart';
import 'order_status_label.dart';

class PaymentHistoryNotice {
  const PaymentHistoryNotice(this.message);

  final String message;
}

class RiwayatPage extends ConsumerStatefulWidget {
  const RiwayatPage({this.onlyActive = false, this.notice, super.key});
  final bool onlyActive;
  final PaymentHistoryNotice? notice;

  @override
  ConsumerState<RiwayatPage> createState() => _RiwayatPageState();
}

class _RiwayatPageState extends ConsumerState<RiwayatPage> {
  bool get onlyActive => widget.onlyActive;

  @override
  void initState() {
    super.initState();
    _showNotice();
  }

  @override
  void didUpdateWidget(covariant RiwayatPage oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (widget.notice != oldWidget.notice) _showNotice();
  }

  void _showNotice() {
    final notice = widget.notice;
    if (notice == null) return;
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted || widget.notice != notice) return;
      final messenger = ScaffoldMessenger.of(context);
      messenger.clearSnackBars();
      messenger.showSnackBar(SnackBar(content: Text(notice.message)));
    });
  }

  @override
  Widget build(BuildContext context) {
    final reservations = ref.watch(reservationFeedProvider);
    final now = ref.watch(reservationMomentProvider);

    return Scaffold(
      appBar: AppBar(
        title: Text(onlyActive ? 'Pesanan aktif' : 'Riwayat Pesanan'),
        actions: [
          IconButton(
            tooltip: 'Muat ulang',
            onPressed: () => ref.invalidate(myReservationsProvider),
            icon: const Icon(Icons.refresh),
          ),
        ],
      ),
      body: reservations.when(
        skipError: reservations.hasValue,
        data: (all) {
          final data = onlyActive
              ? all
                    .where((order) => requiresReservationAction(order, now))
                    .toList()
              : all;
          if (data.isEmpty) {
            return _EmptyState(onlyActive: onlyActive);
          }

          return RefreshIndicator(
            onRefresh: () => ref.refresh(myReservationsProvider.future),
            child: ListView.separated(
              padding: const EdgeInsets.fromLTRB(16, 8, 16, 20),
              itemBuilder: (context, index) {
                if (index == 0) {
                  return Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      if (onlyActive)
                        TextButton(
                          onPressed: () => context.go('/riwayat'),
                          child: const Text('Lihat semua riwayat'),
                        ),
                      _HistoryHeader(reservations: data),
                      if (reservations.hasError)
                        const Text(
                          'Status belum dapat diperbarui. Tarik ke bawah untuk mencoba lagi.',
                        ),
                    ],
                  );
                }

                final reservation = data[index - 1];
                return _ReservationCard(
                  reservation: reservation,
                  onOpen: () =>
                      openReservation(context, ref, reservation.idReservasi),
                );
              },
              separatorBuilder: (_, __) => const SizedBox(height: 12),
              itemCount: data.length + 1,
            ),
          );
        },
        error: (error, _) => _ErrorState(
          onLogin: () => context.push('/login'),
          onRetry: () => ref.invalidate(myReservationsProvider),
        ),
        loading: () => const Center(child: CircularProgressIndicator()),
      ),
    );
  }
}

class _HistoryHeader extends ConsumerWidget {
  const _HistoryHeader({required this.reservations});

  final List<ReservationMobile> reservations;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final now = ref.watch(reservationMomentProvider);
    final theme = Theme.of(context);
    final pending = reservations
        .where((order) => requiresReservationAction(order, now))
        .length;
    final confirmed = reservations
        .where((order) => order.statusPesanan == 'Selesai')
        .length;

    return Padding(
      padding: const EdgeInsets.only(top: 8, bottom: 4),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            '${reservations.length} pesanan',
            style: theme.textTheme.titleLarge,
          ),
          const SizedBox(height: 6),
          DefaultTextStyle(
            style: theme.textTheme.bodyMedium!.copyWith(
              color: theme.colorScheme.onSurfaceVariant,
            ),
            child: Wrap(
              spacing: 12,
              runSpacing: 4,
              children: [
                Text('$pending perlu perhatian'),
                Text('$confirmed terkonfirmasi'),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

class _ReservationCard extends ConsumerWidget {
  const _ReservationCard({required this.reservation, required this.onOpen});

  final ReservationMobile reservation;
  final VoidCallback onOpen;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final now = ref.watch(reservationMomentProvider);
    final theme = Theme.of(context);
    final scheme = theme.colorScheme;
    final canPay = canContinuePayment(reservation, now);
    return Card(
      child: InkWell(
        onTap: onOpen,
        canRequestFocus: false,
        excludeFromSemantics: true,
        borderRadius: BorderRadius.circular(AppRadius.lg),
        child: Padding(
          padding: const EdgeInsets.all(16),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                reservation.namaUnit ?? reservation.idUnit,
                style: theme.textTheme.titleMedium,
              ),
              const SizedBox(height: 8),
              OrderStatusLabel(
                status: reservation.statusPesanan,
                label: reservation.statusDisplay,
              ),
              if (reservation.kategoriUnit != null) ...[
                const SizedBox(height: 4),
                Row(
                  children: [
                    const Icon(
                      Icons.home_work_outlined,
                      color: AppColors.grayMuted,
                      size: 16,
                    ),
                    const SizedBox(width: 6),
                    Flexible(
                      child: Text(
                        reservation.kategoriUnit!,
                        style: const TextStyle(color: AppColors.grayMuted),
                      ),
                    ),
                  ],
                ),
              ],
              const SizedBox(height: 12),
              Container(
                padding: const EdgeInsets.all(12),
                decoration: BoxDecoration(
                  color: scheme.surfaceContainerLow,
                  borderRadius: BorderRadius.circular(AppRadius.md),
                ),
                child: Column(
                  children: [
                    _InfoRow(
                      icon: Icons.confirmation_number_outlined,
                      text: reservation.idReservasi,
                    ),
                    const SizedBox(height: 8),
                    _InfoRow(
                      icon: Icons.calendar_today_outlined,
                      text:
                          '${formatTanggalPendek(reservation.tglCheckin)} - ${formatTanggalPendek(reservation.tglCheckout)}',
                    ),
                    const SizedBox(height: 8),
                    _InfoRow(
                      icon: Icons.payments_outlined,
                      text: formatRupiah(reservation.totalTagihan),
                      strong: true,
                    ),
                  ],
                ),
              ),
              const SizedBox(height: 10),
              PriceBreakdownCard(
                price: reservation.rincianHarga,
                totalTagihan: reservation.totalTagihan,
                showTotals: false,
                embedded: true,
              ),
              Text(
                reservation.payment?.needsReview == true
                    ? 'Pembayaran perlu diperiksa admin. Jangan membayar ulang.'
                    : reservation.statusPesanan == 'Menunggu Pembayaran' &&
                          !canPay
                    ? 'Batas pembayaran belum tersedia atau telah lewat.'
                    : reservation.statusPesanan == 'Menunggu Pembayaran' &&
                          reservation.payment?.channel == 'MIDTRANS'
                    ? 'Periksa status pembayaran Midtrans pada detail pesanan.'
                    : _statusHint(reservation.statusPesanan),
                style: theme.textTheme.bodyMedium?.copyWith(
                  color: scheme.onSurfaceVariant,
                ),
              ),
              Align(
                alignment: Alignment.centerRight,
                child: TextButton(
                  onPressed: onOpen,
                  child: Text(
                    canPay ? 'Lanjutkan pembayaran' : 'Lihat detail',
                    textAlign: TextAlign.center,
                  ),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

String _statusHint(String status) {
  return switch (status) {
    'Menunggu Pembayaran' => 'Menunggu bukti pembayaran dikirim.',
    'Menunggu Konfirmasi' => 'Bukti sedang diperiksa',
    'Selesai' => 'Pesanan sudah disetujui.',
    'Batal' => 'Pesanan dibatalkan atau ditolak.',
    _ => 'Ketuk untuk melihat detail.',
  };
}

class _InfoRow extends StatelessWidget {
  const _InfoRow({required this.icon, required this.text, this.strong = false});

  final IconData icon;
  final String text;
  final bool strong;

  @override
  Widget build(BuildContext context) {
    return Row(
      children: [
        Icon(icon, size: 18, color: AppColors.grayMuted),
        const SizedBox(width: 8),
        Expanded(
          child: Text(
            text,
            style: TextStyle(
              color: strong ? AppColors.navy : AppColors.grayText,
              fontWeight: strong ? FontWeight.w800 : FontWeight.w500,
            ),
          ),
        ),
      ],
    );
  }
}

class _EmptyState extends StatelessWidget {
  const _EmptyState({this.onlyActive = false});

  final bool onlyActive;

  @override
  Widget build(BuildContext context) {
    return Center(
      child: Padding(
        padding: const EdgeInsets.all(24),
        child: Container(
          padding: const EdgeInsets.all(20),
          decoration: BoxDecoration(
            color: AppColors.card,
            borderRadius: BorderRadius.circular(AppRadius.lg),
            border: Border.all(color: AppColors.grayBorder),
          ),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              const Icon(
                Icons.receipt_long_outlined,
                color: AppColors.grayMuted,
                size: 42,
              ),
              const SizedBox(height: 12),
              Text(
                onlyActive
                    ? 'Tidak ada pesanan aktif.'
                    : 'Belum ada riwayat pesanan.',
                textAlign: TextAlign.center,
                style: const TextStyle(
                  color: AppColors.grayText,
                  fontWeight: FontWeight.w800,
                ),
              ),
              const SizedBox(height: 6),
              Text(
                onlyActive
                    ? 'Pesanan lainnya tetap tersedia di Riwayat.'
                    : 'Pesanan yang Anda buat akan tampil di halaman ini.',
                textAlign: TextAlign.center,
                style: const TextStyle(color: AppColors.grayMuted),
              ),
              if (onlyActive)
                TextButton(
                  onPressed: () => context.go('/riwayat'),
                  child: const Text('Lihat semua riwayat'),
                ),
            ],
          ),
        ),
      ),
    );
  }
}

class _ErrorState extends StatelessWidget {
  const _ErrorState({required this.onLogin, required this.onRetry});

  final VoidCallback onLogin;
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
              'Gagal memuat riwayat.',
              textAlign: TextAlign.center,
              style: TextStyle(
                color: AppColors.grayText,
                fontWeight: FontWeight.w800,
              ),
            ),
            const SizedBox(height: 6),
            const Text(
              'Pastikan Anda sudah masuk dan koneksi tersedia.',
              textAlign: TextAlign.center,
              style: TextStyle(color: AppColors.grayMuted),
            ),
            const SizedBox(height: 12),
            ElevatedButton(onPressed: onLogin, child: const Text('Masuk')),
            const SizedBox(height: 8),
            OutlinedButton(onPressed: onRetry, child: const Text('Coba Lagi')),
          ],
        ),
      ),
    );
  }
}
