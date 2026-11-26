import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../data/reservation_repository.dart';

class PaymentInstructions extends ConsumerWidget {
  const PaymentInstructions({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final setting = ref.watch(paymentSettingProvider);
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Text(
              'Instruksi transfer',
              style: Theme.of(context).textTheme.titleMedium,
            ),
            const SizedBox(height: 8),
            const Text(
              'Transfer sesuai total tagihan, lalu unggah bukti pembayaran.',
            ),
            const SizedBox(height: 12),
            ...setting.when<List<Widget>>(
              skipError: setting.hasValue,
              data: (data) => [
                Text(
                  data.namaBank,
                  style: const TextStyle(fontWeight: FontWeight.w600),
                ),
                SelectableText(data.nomorRekening),
                Text('Atas nama ${data.namaPemilikRekening}'),
                if (data.instruksiPembayaran.isNotEmpty) ...[
                  const SizedBox(height: 8),
                  Text(data.instruksiPembayaran),
                ],
              ],
              loading: () => [const Text('Memuat rekening pembayaran...')],
              error: (_, __) => [
                const Text('Rekening pembayaran belum dapat dimuat.'),
                OutlinedButton(
                  onPressed: () => ref.invalidate(paymentSettingProvider),
                  child: const Text('Muat ulang rekening'),
                ),
              ],
            ),
          ],
        ),
      ),
    );
  }
}
