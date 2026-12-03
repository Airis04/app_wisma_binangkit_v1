import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:image_picker/image_picker.dart';

import '../../../shared/api/api_exception.dart';
import '../data/reservation_inbox.dart';
import '../data/reservation_repository.dart';

final proofPickerProvider = Provider<Future<XFile?> Function()>(
  (ref) =>
      () => ImagePicker().pickImage(
        source: ImageSource.gallery,
        imageQuality: 85,
      ),
);

class ManualPayment extends ConsumerStatefulWidget {
  const ManualPayment({
    required this.reservation,
    required this.onUploaded,
    super.key,
  });

  final ReservationMobile reservation;
  final ValueChanged<ReservationMobile> onUploaded;

  @override
  ConsumerState<ManualPayment> createState() => _ManualPaymentState();
}

class _ManualPaymentState extends ConsumerState<ManualPayment> {
  XFile? _file;
  bool _busy = false;
  String? _error;

  Future<void> _chooseFile() async {
    if (_busy) return;
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      final file = await ref.read(proofPickerProvider)();
      if (mounted && file != null) setState(() => _file = file);
    } catch (_) {
      if (mounted) {
        setState(() => _error = 'Pemilih foto belum dapat dibuka. Coba lagi.');
      }
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _send() async {
    final file = _file;
    final order = widget.reservation;
    if (file == null || _busy) return;
    if (!canUploadManualProof(order, ref.read(reservationClockProvider)())) {
      setState(
        () => _error =
            'Tenggat pembayaran sudah lewat. Muat ulang status pesanan.',
      );
      return;
    }
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      final updated = await ref
          .read(reservationRepositoryProvider)
          .uploadBuktiBayar(
            idReservasi: order.idReservasi,
            filePath: file.path,
          );
      if (!mounted) return;
      if (updated.idReservasi != order.idReservasi ||
          !['Menunggu Konfirmasi', 'Selesai'].contains(updated.statusPesanan)) {
        throw ApiException(
          message: 'Bukti belum terverifikasi sebagai diterima. Coba lagi.',
        );
      }
      ref.invalidate(reservationDetailProvider(order.idReservasi));
      ref.invalidate(proofImageProvider(order.idReservasi));
      widget.onUploaded(updated);
    } catch (error) {
      if (!mounted) return;
      final api = error is ApiException
          ? error
          : error is DioException && error.error is ApiException
          ? error.error as ApiException
          : null;
      setState(() {
        _error =
            api?.message ??
            'Bukti transfer belum terkirim. Coba lagi pada pesanan ini.';
      });
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _copyAccount(String accountNumber) async {
    await Clipboard.setData(ClipboardData(text: accountNumber));
    if (!mounted) return;
    ScaffoldMessenger.of(
      context,
    ).showSnackBar(const SnackBar(content: Text('Nomor rekening disalin.')));
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final setting = ref.watch(paymentSettingProvider);
    final file = _file;
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Text('Transfer manual', style: theme.textTheme.titleLarge),
            const SizedBox(height: 12),
            ...setting.when<List<Widget>>(
              skipError: setting.hasValue,
              data: (data) => [
                Text(
                  data.instruksiPembayaran.trim().isNotEmpty
                      ? data.instruksiPembayaran
                      : 'Transfer sesuai total tagihan, lalu kirim bukti transfer.',
                ),
                const SizedBox(height: 12),
                Text(data.namaBank, style: theme.textTheme.titleMedium),
                const SizedBox(height: 2),
                Wrap(
                  crossAxisAlignment: WrapCrossAlignment.center,
                  spacing: 8,
                  children: [
                    SelectableText(
                      data.nomorRekening,
                      style: theme.textTheme.titleMedium,
                    ),
                    TextButton(
                      onPressed: () => _copyAccount(data.nomorRekening),
                      child: const Text('Salin'),
                    ),
                  ],
                ),
                Text('Atas nama ${data.namaPemilikRekening}'),
              ],
              loading: () => [const Text('Memuat rekening pembayaran…')],
              error: (_, _) => [
                const Text('Rekening pembayaran belum dapat dimuat.'),
                OutlinedButton(
                  onPressed: () => ref.invalidate(paymentSettingProvider),
                  child: const Text('Muat ulang rekening'),
                ),
              ],
            ),
            const SizedBox(height: 14),
            if (file != null) ...[
              Text('Berkas dipilih', style: theme.textTheme.labelLarge),
              Text(file.name),
              const SizedBox(height: 8),
            ],
            if (_error != null) ...[
              Semantics(
                liveRegion: true,
                child: Text(
                  _error!,
                  style: TextStyle(color: theme.colorScheme.error),
                ),
              ),
              const SizedBox(height: 8),
            ],
            FilledButton(
              onPressed: _busy
                  ? null
                  : file == null
                  ? _chooseFile
                  : _send,
              child: Text(
                _busy
                    ? (file == null ? 'Membuka galeri…' : 'Memproses bukti…')
                    : file == null
                    ? 'Unggah bukti transfer'
                    : 'Kirim bukti transfer',
                textAlign: TextAlign.center,
              ),
            ),
            if (file != null)
              TextButton(
                onPressed: _busy ? null : _chooseFile,
                child: const Text('Ganti berkas'),
              ),
          ],
        ),
      ),
    );
  }
}
