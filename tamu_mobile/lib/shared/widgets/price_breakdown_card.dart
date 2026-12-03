import 'package:flutter/material.dart';
import '../../features/reservasi/data/reservation_repository.dart';
import '../utils/format.dart';

class PriceBreakdownCard extends StatefulWidget {
  const PriceBreakdownCard({
    required this.price,
    required this.totalTagihan,
    this.previousPrice,
    this.showTotals = true,
    this.embedded = false,
    this.showHeading = true,
    super.key,
  });
  final PriceBreakdown? price;
  final int totalTagihan;
  final PriceBreakdown? previousPrice;
  final bool showTotals;
  final bool embedded;
  final bool showHeading;

  @override
  State<PriceBreakdownCard> createState() => _PriceBreakdownCardState();
}

class _PriceBreakdownCardState extends State<PriceBreakdownCard> {
  bool _expanded = false;

  @override
  Widget build(BuildContext context) {
    final data = widget.price;
    final previousNights = {
      for (final night
          in widget.previousPrice?.rincianMalam ?? <NightlyPrice>[])
        _nightKey(night.tanggal): night,
    };
    final changedNights =
        data?.rincianMalam.where((night) {
          final previous = previousNights[_nightKey(night.tanggal)];
          return previous != null && previous.tarif != night.tarif;
        }).toList() ??
        <NightlyPrice>[];
    final content = Padding(
      padding: EdgeInsets.all(widget.embedded ? 0 : 16),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          if (widget.showHeading) ...[
            Text(
              'Rincian Tagihan',
              style: Theme.of(context).textTheme.titleMedium,
            ),
            const SizedBox(height: 8),
          ],
          if (data == null)
            const Text(
              'Rincian tarif per malam tidak tersedia untuk pesanan lama. Total mengikuti tagihan saat pemesanan.',
            )
          else ...[
            if (changedNights.isNotEmpty) ...[
              const Text(
                'Tarif malam yang berubah',
                style: TextStyle(fontWeight: FontWeight.bold),
              ),
              for (final line in changedNights)
                _NightPriceLine(
                  line: line,
                  previous: previousNights[_nightKey(line.tanggal)],
                ),
              const SizedBox(height: 8),
            ],
            ExpansionTile(
              tilePadding: EdgeInsets.zero,
              childrenPadding: EdgeInsets.zero,
              minTileHeight: 48,
              title: Text(
                _expanded
                    ? 'Sembunyikan rincian tarif per malam'
                    : 'Tarif per malam',
                style: Theme.of(context).textTheme.bodyLarge,
              ),
              onExpansionChanged: (expanded) =>
                  setState(() => _expanded = expanded),
              children: [
                const Align(
                  alignment: Alignment.centerLeft,
                  child: Text('Tanggal checkout tidak ditagih.'),
                ),
                for (final line in data.rincianMalam)
                  _NightPriceLine(line: line),
              ],
            ),
            if (widget.showTotals && data.subtotal != widget.totalTagihan) ...[
              const Divider(),
              _AmountRow(label: 'Subtotal', amount: data.subtotal),
            ],
          ],
          if (widget.showTotals) ...[
            const SizedBox(height: 8),
            _AmountRow(label: 'Total tagihan', amount: widget.totalTagihan),
          ],
        ],
      ),
    );
    return widget.embedded ? content : Card(child: content);
  }
}

class _NightPriceLine extends StatelessWidget {
  const _NightPriceLine({required this.line, this.previous});
  final NightlyPrice line;
  final NightlyPrice? previous;

  @override
  Widget build(BuildContext context) {
    final nightlyRate = formatRupiah(line.tarif).replaceFirst(' ', '\u00a0');
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 8),
      child: Align(
        alignment: Alignment.centerLeft,
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              formatTanggalPendek(line.tanggal),
              style: const TextStyle(fontWeight: FontWeight.w600),
            ),
            if (previous != null) ...[
              const Text(
                'Tarif berubah',
                style: TextStyle(fontWeight: FontWeight.bold),
              ),
              Text('Sebelumnya ${formatRupiah(previous!.tarif)} / malam'),
              Text('Terbaru ${formatRupiah(line.tarif)} / malam'),
            ] else
              Text('${line.namaTarif} · $nightlyRate / malam'),
            if (line.subtotal != line.tarif)
              Text('Subtotal malam: ${formatRupiah(line.subtotal)}'),
          ],
        ),
      ),
    );
  }
}

class _AmountRow extends StatelessWidget {
  const _AmountRow({required this.label, required this.amount});
  final String label;
  final int amount;

  @override
  Widget build(BuildContext context) => Row(
    children: [
      Expanded(child: Text(label)),
      const SizedBox(width: 8),
      Flexible(child: Text(formatRupiah(amount), textAlign: TextAlign.end)),
    ],
  );
}

String _nightKey(DateTime date) => '${date.year}-${date.month}-${date.day}';
