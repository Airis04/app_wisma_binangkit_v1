import 'package:flutter/material.dart';

import '../../../shared/utils/format.dart';
import '../../../shared/widgets/price_breakdown_card.dart';
import '../../riwayat/presentation/order_status_label.dart';
import '../data/reservation_repository.dart';

class ReservationProgress extends StatelessWidget {
  const ReservationProgress({required this.payment, super.key});

  final bool payment;

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    Widget step(String label, IconData icon, bool selected) {
      final foreground = selected ? scheme.onPrimary : scheme.onSurfaceVariant;
      return Semantics(
        selected: selected,
        child: Chip(
          backgroundColor: selected
              ? scheme.primary
              : scheme.surfaceContainerLow,
          side: BorderSide.none,
          labelStyle: TextStyle(color: foreground),
          avatar: Icon(icon, size: 18, color: foreground),
          label: Text(label),
        ),
      );
    }

    return Wrap(
      spacing: 8,
      runSpacing: 6,
      children: [
        step('Tanggal', Icons.calendar_today_outlined, !payment),
        step('Pembayaran', Icons.payments_outlined, payment),
      ],
    );
  }
}

class ReservationSummaryCard extends StatelessWidget {
  const ReservationSummaryCard({
    required this.unitName,
    required this.checkin,
    required this.checkout,
    required this.nights,
    required this.total,
    required this.price,
    this.order,
    this.previousPrice,
    this.deadline,
    super.key,
  });

  final String unitName;
  final DateTime checkin, checkout;
  final int nights, total;
  final PriceBreakdown? price, previousPrice;
  final ReservationMobile? order;
  final DateTime? deadline;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final scheme = theme.colorScheme;
    final supporting = theme.textTheme.bodyMedium?.copyWith(
      color: scheme.onSurfaceVariant,
    );
    final order = this.order;
    final deadline = this.deadline;
    final subtotal = price?.subtotal;
    return Card(
      child: Padding(
        padding: const EdgeInsets.fromLTRB(16, 16, 16, 8),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Semantics(
              header: true,
              child: Text(unitName, style: theme.textTheme.titleLarge),
            ),
            const SizedBox(height: 6),
            Text(
              '${formatTanggalPendek(checkin)} – ${formatTanggalPendek(checkout)}',
              style: supporting,
            ),
            Text('$nights malam', style: supporting),
            if (order != null) ...[
              const SizedBox(height: 12),
              Text('Nomor pesanan: ${order.idReservasi}', style: supporting),
              const SizedBox(height: 6),
              OrderStatusLabel(
                status: order.statusPesanan,
                label: order.statusDisplay,
              ),
            ],
            if (order?.source == 'EXTERNAL')
              const Padding(
                padding: EdgeInsets.symmetric(vertical: 12),
                child: Text(
                  'Pesanan luar aplikasi · pembayaran belum tercatat',
                ),
              )
            else ...[
              const SizedBox(height: 12),
              const Divider(height: 1),
              const SizedBox(height: 12),
              if (subtotal != null && subtotal != total) ...[
                Text('Subtotal ${formatRupiah(subtotal)}', style: supporting),
                if ((price?.discount ?? 0) > 0)
                  Text(
                    'Potongan kupon −${formatRupiah(price!.discount)}',
                    style: supporting,
                  ),
                const SizedBox(height: 6),
              ],
              Text('Total tagihan', style: supporting),
              Text(
                formatRupiah(total),
                style: theme.textTheme.headlineSmall?.copyWith(
                  color: scheme.primary,
                ),
              ),
              if (deadline != null) ...[
                const SizedBox(height: 12),
                Text(
                  'Bayar sebelum ${formatTenggatPembayaran(deadline)}',
                  style: theme.textTheme.titleSmall?.copyWith(
                    color: scheme.onSurface,
                  ),
                ),
              ],
              const SizedBox(height: 8),
              PriceBreakdownCard(
                price: price,
                totalTagihan: total,
                previousPrice: previousPrice,
                showTotals: false,
                embedded: true,
                showHeading: false,
              ),
            ],
          ],
        ),
      ),
    );
  }
}
