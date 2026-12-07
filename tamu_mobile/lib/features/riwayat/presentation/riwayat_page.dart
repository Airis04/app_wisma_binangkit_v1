import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../config/theme.dart';
import '../../../shared/utils/format.dart';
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
          final actions = <ReservationMobile>[];
          final waiting = <ReservationMobile>[];
          final history = <ReservationMobile>[];
          for (final order in all) {
            if (reservationNextAction(order, now) != null) {
              actions.add(order);
            } else if (reservationWaitsForAdmin(order)) {
              waiting.add(order);
            } else if (!onlyActive) {
              history.add(order);
            }
          }
          final sections = [
            ('Perlu tindakan Anda', actions),
            ('Menunggu admin', waiting),
            ('Pesanan lainnya', history),
          ];
          final rows = <({String? heading, ReservationMobile? order})>[
            for (final (heading, orders) in sections)
              if (orders.isNotEmpty) ...[
                (heading: heading, order: null),
                for (final order in orders) (heading: null, order: order),
              ],
          ];
          if (rows.isEmpty) {
            return _EmptyState(onlyActive: onlyActive);
          }
          final showNotice = onlyActive || reservations.hasError;

          return RefreshIndicator(
            onRefresh: () => ref.refresh(myReservationsProvider.future),
            child: ListView.separated(
              padding: const EdgeInsets.fromLTRB(16, 8, 16, 20),
              itemBuilder: (context, index) {
                if (showNotice && index == 0) {
                  return Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      if (onlyActive)
                        TextButton(
                          onPressed: () => context.go('/riwayat'),
                          child: const Text('Lihat semua riwayat'),
                        ),
                      if (reservations.hasError)
                        const Text(
                          'Status belum dapat diperbarui. Tarik ke bawah untuk mencoba lagi.',
                        ),
                    ],
                  );
                }

                final row = rows[showNotice ? index - 1 : index];
                final reservation = row.order;
                if (reservation == null) {
                  return Semantics(
                    header: true,
                    child: Text(
                      row.heading!,
                      style: Theme.of(context).textTheme.titleMedium,
                    ),
                  );
                }
                final action = reservationNextAction(reservation, now);
                return _ReservationCard(
                  key: ValueKey(reservation.idReservasi),
                  reservation: reservation,
                  action: action,
                  now: now,
                  onOpen: () => openReservation(
                    context,
                    ref,
                    reservation.idReservasi,
                    focusSchedule: action?.opensSchedule ?? false,
                  ),
                );
              },
              separatorBuilder: (_, __) => const SizedBox(height: 12),
              itemCount: rows.length + (showNotice ? 1 : 0),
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

class _ReservationCard extends StatelessWidget {
  const _ReservationCard({
    required this.reservation,
    required this.action,
    required this.now,
    required this.onOpen,
    super.key,
  });

  final ReservationMobile reservation;
  final ReservationNextAction? action;
  final DateTime now;
  final VoidCallback onOpen;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final status = reservation.statusPesanan;
    final statusLabel = status == 'Menunggu Konfirmasi'
        ? 'Bukti sedang diperiksa'
        : reservation.statusDisplay;
    final expiredSchedule =
        reservation.scheduleStatus == 'AWAITING_PAYMENT' &&
        reservation.scheduleDeadline?.isAfter(now) == false &&
        !reservation.scheduleNeedsReview;
    final updates = [
      if (reservation.cancellationLabel case final label?) label,
      if (expiredSchedule)
        'Tenggat pembayaran selisih habis'
      else if (reservation.scheduleLabel case final label?)
        label,
      if (reservation.stayStatus case final label?) label,
      if (reservation.payment?.needsReview == true)
        'Pembayaran perlu diperiksa admin. Jangan membayar ulang.'
      else if (status == 'Menunggu Pembayaran' && action == null)
        'Tenggat pembayaran sudah habis atau belum tersedia.',
    ];
    final label = action?.label ?? 'Lihat detail';
    final actionText = Text(label, textAlign: TextAlign.center);
    final Widget actionButton = switch (action) {
      ReservationNextAction.payment => TextButton.icon(
        onPressed: onOpen,
        iconAlignment: IconAlignment.end,
        icon: const Icon(Icons.chevron_right, size: 18),
        label: const Text('Lanjut bayar'),
        style: TextButton.styleFrom(
          minimumSize: const Size(48, 48),
          padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 6),
        ),
      ),
      null => TextButton(onPressed: onOpen, child: actionText),
      _ => FilledButton(onPressed: onOpen, child: actionText),
    };
    final deadline = action?.deadline(reservation);

    return Card(
      child: Padding(
        padding: const EdgeInsets.fromLTRB(14, 14, 14, 8),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              reservation.namaUnit ?? reservation.idUnit,
              style: theme.textTheme.titleMedium,
            ),
            const SizedBox(height: 4),
            Wrap(
              spacing: 10,
              runSpacing: 2,
              children: [
                Text(
                  reservation.idReservasi,
                  style: theme.textTheme.bodyMedium,
                ),
                Text(
                  '${formatTanggalPendek(reservation.tglCheckin)} – ${formatTanggalPendek(reservation.tglCheckout)}',
                  style: theme.textTheme.bodyMedium,
                ),
              ],
            ),
            const SizedBox(height: 8),
            OrderStatusLabel(status: status, label: statusLabel),
            if (updates.isNotEmpty) ...[
              const SizedBox(height: 6),
              for (final update in updates) Text(update),
            ],
            if (deadline != null) ...[
              const SizedBox(height: 6),
              Text('Bayar sebelum ${formatTenggatPembayaran(deadline)}'),
            ],
            const SizedBox(height: 6),
            Wrap(
              alignment: WrapAlignment.spaceBetween,
              crossAxisAlignment: WrapCrossAlignment.center,
              spacing: 10,
              runSpacing: 4,
              children: [
                Text(
                  reservation.source == 'EXTERNAL'
                      ? 'Luar aplikasi · pembayaran belum tercatat'
                      : formatRupiah(reservation.totalTagihan),
                  style: theme.textTheme.titleSmall,
                ),
                Semantics(
                  container: true,
                  button: true,
                  label: '$label pesanan ${reservation.idReservasi}',
                  excludeSemantics: true,
                  onTap: onOpen,
                  child: actionButton,
                ),
              ],
            ),
          ],
        ),
      ),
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
