import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import '../../../shared/utils/format.dart';
import '../data/reservation_inbox.dart';
import '../data/reservation_repository.dart';

Future<void> openReservation(
  BuildContext context,
  WidgetRef ref,
  String id,
) async {
  ref.invalidate(reservationDetailProvider(id));
  ref.invalidate(paymentSettingProvider);
  await context.push<void>('/riwayat/$id');
  if (context.mounted && !ref.read(myReservationsProvider).isLoading) {
    ref.invalidate(myReservationsProvider);
  }
}

class CatalogReservationReminder extends ConsumerWidget {
  const CatalogReservationReminder({super.key});
  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final orders = ref.watch(actionableReservationsProvider);
    if (orders.isEmpty) return const SizedBox.shrink();
    final now = ref.watch(reservationMomentProvider);
    if (orders.length > 1) {
      return _ReminderSurface(
        title: '${orders.length} pesanan perlu perhatian',
        detail: 'Lihat pembayaran dan pemeriksaan bukti di Riwayat.',
        action: 'Buka Riwayat',
        actionLabel: 'Buka ${orders.length} pesanan aktif di Riwayat',
        onPressed: () => context.push('/riwayat?filter=aktif'),
      );
    }
    final order = orders.single;
    final canPay = canContinuePayment(order, now);
    return _ReminderSurface(
      title: canPay ? 'Pembayaran belum selesai' : 'Bukti sedang diperiksa',
      detail: order.namaUnit ?? order.idUnit,
      supporting: canPay
          ? 'Batas ${formatTenggatPembayaran(order.batasPembayaran!)}'
          : null,
      action: canPay ? 'Lanjutkan' : 'Lihat detail',
      actionLabel:
          '${canPay ? "Lanjutkan pembayaran" : "Lihat detail"} pesanan ${order.idReservasi}',
      onPressed: () => openReservation(context, ref, order.idReservasi),
    );
  }
}

class PreviousReservationReminder extends ConsumerWidget {
  const PreviousReservationReminder({
    required this.reservation,
    this.matchesDates = false,
    this.searchingOtherDates = false,
    super.key,
  });
  final ReservationMobile reservation;
  final bool matchesDates, searchingOtherDates;
  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final canPay = canContinuePayment(
      reservation,
      ref.watch(reservationMomentProvider),
    );
    final review = reservation.statusPesanan == 'Menunggu Konfirmasi';
    return _ReminderSurface(
      title: review
          ? 'Bukti sedang diperiksa'
          : canPay
          ? (matchesDates
                ? 'Pesanan untuk tanggal ini sudah ada'
                : 'Pembayaran belum selesai')
          : 'Pesanan sebelumnya',
      detail: reservation.namaUnit ?? reservation.idUnit,
      supporting: canPay
          ? 'Batas ${formatTenggatPembayaran(reservation.batasPembayaran!)}'
          : review
          ? null
          : 'Status: ${reservation.statusPesanan}',
      note: searchingOtherDates
          ? 'Pencarian tanggal lain tidak mengubah pesanan sebelumnya.'
          : null,
      action: canPay ? 'Lanjutkan pembayaran' : 'Lihat detail',
      actionLabel:
          '${canPay ? "Lanjutkan pembayaran" : "Lihat detail"} pesanan ${reservation.idReservasi}',
      onPressed: () => openReservation(context, ref, reservation.idReservasi),
    );
  }
}

class _ReminderSurface extends StatelessWidget {
  const _ReminderSurface({
    required this.title,
    required this.detail,
    required this.action,
    required this.actionLabel,
    required this.onPressed,
    this.supporting,
    this.note,
  });
  final String title, detail, action, actionLabel;
  final String? supporting, note;
  final VoidCallback onPressed;
  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final content = Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(
          title,
          style: theme.textTheme.titleMedium?.copyWith(
            fontWeight: FontWeight.w600,
          ),
        ),
        const SizedBox(height: 4),
        Text(detail),
        if (supporting != null)
          Text(supporting!, style: theme.textTheme.bodyMedium),
        if (note != null) ...[const SizedBox(height: 6), Text(note!)],
      ],
    );
    final button = Semantics(
      label: actionLabel,
      button: true,
      excludeSemantics: true,
      onTap: onPressed,
      child: TextButton(
        style: TextButton.styleFrom(minimumSize: const Size(48, 48)),
        onPressed: onPressed,
        child: Text(action, textAlign: TextAlign.center),
      ),
    );
    return Padding(
      padding: const EdgeInsets.only(top: 12),
      child: Semantics(
        container: true,
        child: DecoratedBox(
          decoration: BoxDecoration(
            color: theme.colorScheme.surface,
            borderRadius: BorderRadius.circular(12),
            border: Border.all(color: theme.colorScheme.outlineVariant),
          ),
          child: Padding(
            padding: const EdgeInsets.all(12),
            child: MediaQuery.textScalerOf(context).scale(14) > 18
                ? Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      content,
                      const SizedBox(height: 4),
                      Align(alignment: Alignment.centerLeft, child: button),
                    ],
                  )
                : Row(
                    children: [
                      Expanded(child: content),
                      const SizedBox(width: 8),
                      button,
                    ],
                  ),
          ),
        ),
      ),
    );
  }
}

class HistoryPaymentIcon extends ConsumerWidget {
  const HistoryPaymentIcon({this.selected = false, super.key});
  final bool selected;
  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final count = ref.watch(paymentDueCountProvider);
    return Semantics(
      label: count > 0
          ? '$count pesanan memerlukan pembayaran'
          : 'Tidak ada pembayaran tertunda',
      child: Badge.count(
        count: count,
        isLabelVisible: count > 0,
        child: Icon(
          selected ? Icons.receipt_long : Icons.receipt_long_outlined,
          color: selected ? Theme.of(context).colorScheme.primary : null,
        ),
      ),
    );
  }
}

class ReservationSummary extends ConsumerWidget {
  const ReservationSummary({required this.reservation, super.key});
  final ReservationMobile reservation;
  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final canPay = canContinuePayment(
      reservation,
      ref.watch(reservationMomentProvider),
    );
    final review = reservation.statusPesanan == 'Menunggu Konfirmasi';
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Text(
              reservation.namaUnit ?? reservation.idUnit,
              style: Theme.of(context).textTheme.titleLarge,
            ),
            const SizedBox(height: 8),
            Text(
              '${formatTanggalPendek(reservation.tglCheckin)} sampai ${formatTanggalPendek(reservation.tglCheckout)}, ${reservation.jumlahMalam} malam',
            ),
            const SizedBox(height: 8),
            Text('Nomor pesanan: ${reservation.idReservasi}'),
            Text('Status: ${reservation.statusPesanan}'),
            const SizedBox(height: 8),
            if (reservation.rincianHarga case final price?)
              Text('Subtotal: ${formatRupiah(price.subtotal)}'),
            Text(
              'Total tagihan: ${formatRupiah(reservation.totalTagihan)}',
              style: Theme.of(context).textTheme.titleMedium,
            ),
            if (canPay) ...[
              const SizedBox(height: 8),
              Text(
                'Batas pembayaran: ${formatTenggatPembayaran(reservation.batasPembayaran!)}',
              ),
            ] else if (review) ...[
              const SizedBox(height: 8),
              const Text('Bukti sedang diperiksa'),
            ] else if (reservation.statusPesanan == 'Menunggu Pembayaran') ...[
              const SizedBox(height: 8),
              const Text(
                'Batas pembayaran belum tersedia atau telah lewat. Muat ulang status pesanan.',
              ),
            ],
          ],
        ),
      ),
    );
  }
}
