import 'package:image_picker/image_picker.dart';
import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../config/theme.dart';
import '../../../shared/utils/format.dart';
import '../../../shared/api/api_exception.dart';
import '../../../shared/widgets/price_breakdown_card.dart';
import '../../reservasi/data/reservation_repository.dart';
import '../../reservasi/data/reservation_inbox.dart';
import '../../reservasi/presentation/payment_instructions.dart';

class DetailRiwayatPage extends ConsumerStatefulWidget {
  const DetailRiwayatPage({required this.idReservasi, super.key});

  final String idReservasi;

  @override
  ConsumerState<DetailRiwayatPage> createState() => _DetailRiwayatPageState();
}

class _DetailRiwayatPageState extends ConsumerState<DetailRiwayatPage> {
  bool _uploading = false;
  Future<void> _resumeUpload() async {
    final file = await ImagePicker().pickImage(
      source: ImageSource.gallery,
      imageQuality: 85,
    );
    if (file == null || !mounted) return;
    setState(() => _uploading = true);
    try {
      await ref
          .read(reservationRepositoryProvider)
          .uploadBuktiBayar(
            idReservasi: widget.idReservasi,
            filePath: file.path,
          );
      ref.invalidate(reservationDetailProvider(widget.idReservasi));
      ref.invalidate(myReservationsProvider);
      ref.invalidate(proofImageProvider(widget.idReservasi));
    } catch (error) {
      if (!mounted) return;
      final message = error is DioException && error.error is ApiException
          ? (error.error as ApiException).message
          : 'Upload gagal. Anda dapat mencoba lagi pada pesanan ini.';
      ScaffoldMessenger.of(
        context,
      ).showSnackBar(SnackBar(content: Text(message)));
    } finally {
      if (mounted) setState(() => _uploading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final reservation = ref.watch(
      reservationDetailProvider(widget.idReservasi),
    );
    final now = ref.watch(reservationMomentProvider);

    return Scaffold(
      appBar: AppBar(
        title: const Text('Detail Pesanan'),
        actions: [
          IconButton(
            tooltip: 'Muat ulang',
            onPressed: () =>
                ref.invalidate(reservationDetailProvider(widget.idReservasi)),
            icon: const Icon(Icons.refresh),
          ),
        ],
      ),
      body: reservation.when(
        skipError: reservation.hasValue,
        data: (data) => RefreshIndicator(
          onRefresh: () =>
              ref.refresh(reservationDetailProvider(widget.idReservasi).future),
          child: _DetailContent(reservation: data),
        ),
        error: (error, _) => _ErrorState(
          onRetry: () =>
              ref.invalidate(reservationDetailProvider(widget.idReservasi)),
        ),
        loading: () => const Center(child: CircularProgressIndicator()),
      ),
      bottomNavigationBar: reservation.maybeWhen(
        skipError: reservation.hasValue,
        data: (data) => canContinuePayment(data, now)
            ? SafeArea(
                child: Padding(
                  padding: const EdgeInsets.all(16),
                  child: ElevatedButton(
                    onPressed: _uploading ? null : _resumeUpload,
                    child: Text(
                      _uploading ? 'Mengirim...' : 'Unggah bukti pembayaran',
                    ),
                  ),
                ),
              )
            : null,
        orElse: () => null,
      ),
    );
  }
}

class _DetailContent extends ConsumerWidget {
  const _DetailContent({required this.reservation});

  final ReservationMobile reservation;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final canPay = canContinuePayment(
      reservation,
      ref.watch(reservationMomentProvider),
    );
    return ListView(
      padding: const EdgeInsets.fromLTRB(16, 8, 16, 28),
      children: [
        if (canPay)
          Padding(
            padding: const EdgeInsets.only(bottom: 12),
            child: Text(
              'Kirim bukti sebelum ${formatTenggatPembayaran(reservation.batasPembayaran!)}.',
            ),
          ),
        _StatusCard(reservation: reservation),
        const SizedBox(height: 14),
        _UnitCard(reservation: reservation),
        const SizedBox(height: 14),
        _PaymentCard(reservation: reservation),
        const SizedBox(height: 14),
        if (canPay) ...[
          const PaymentInstructions(),
          const SizedBox(height: 14),
        ],
        PriceBreakdownCard(
          price: reservation.rincianHarga,
          totalTagihan: reservation.totalTagihan,
          showTotals: false,
        ),
        const SizedBox(height: 14),
        _ProofCard(reservation: reservation),
      ],
    );
  }
}

class _StatusCard extends StatelessWidget {
  const _StatusCard({required this.reservation});

  final ReservationMobile reservation;

  @override
  Widget build(BuildContext context) {
    return Card(
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(AppRadius.lg),
        side: BorderSide(color: _statusColor(reservation.statusPesanan)),
      ),
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Container(
                  width: 46,
                  height: 46,
                  decoration: BoxDecoration(
                    color: _statusColor(
                      reservation.statusPesanan,
                    ).withValues(alpha: 0.1),
                    borderRadius: BorderRadius.circular(AppRadius.md),
                  ),
                  child: Icon(
                    _statusIcon(reservation.statusPesanan),
                    color: _statusColor(reservation.statusPesanan),
                  ),
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        reservation.statusPesanan,
                        style: TextStyle(
                          color: _statusColor(reservation.statusPesanan),
                          fontSize: 20,
                          fontWeight: FontWeight.w900,
                        ),
                      ),
                      const SizedBox(height: 4),
                      Text(
                        reservation.idReservasi,
                        style: const TextStyle(
                          color: AppColors.grayMuted,
                          fontWeight: FontWeight.w700,
                        ),
                      ),
                    ],
                  ),
                ),
              ],
            ),
            const SizedBox(height: 8),
            _StatusBadge(status: reservation.statusPesanan),
            const SizedBox(height: 14),
            Container(
              padding: const EdgeInsets.all(12),
              decoration: BoxDecoration(
                color: AppColors.background,
                borderRadius: BorderRadius.circular(AppRadius.md),
              ),
              child: Column(
                children: [
                  _InfoRow(
                    label: 'Status',
                    value: reservation.statusPesanan,
                    icon: Icons.info_outline,
                  ),
                  const SizedBox(height: 8),
                  _InfoRow(
                    label: 'Dibuat',
                    value: formatTanggalPendek(reservation.createdAt),
                    icon: Icons.schedule_outlined,
                  ),
                ],
              ),
            ),
            const SizedBox(height: 12),
            _StatusMessage(status: reservation.statusPesanan),
          ],
        ),
      ),
    );
  }
}

class _UnitCard extends StatelessWidget {
  const _UnitCard({required this.reservation});

  final ReservationMobile reservation;

  @override
  Widget build(BuildContext context) {
    return Card(
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(AppRadius.lg),
        side: const BorderSide(color: AppColors.grayBorder),
      ),
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            const Text(
              'Informasi Unit',
              style: TextStyle(
                color: AppColors.grayText,
                fontSize: 18,
                fontWeight: FontWeight.w800,
              ),
            ),
            const SizedBox(height: 12),
            _InfoRow(
              label: 'Unit',
              value: reservation.namaUnit ?? reservation.idUnit,
              icon: Icons.home_work_outlined,
            ),
            if (reservation.kategoriUnit != null) ...[
              const SizedBox(height: 8),
              _InfoRow(
                label: 'Kategori',
                value: reservation.kategoriUnit!,
                icon: Icons.category_outlined,
              ),
            ],
            if (reservation.kapasitasUnit != null) ...[
              const SizedBox(height: 8),
              _InfoRow(
                label: 'Kapasitas',
                value: '${reservation.kapasitasUnit} orang',
                icon: Icons.groups_outlined,
              ),
            ],
          ],
        ),
      ),
    );
  }
}

class _PaymentCard extends StatelessWidget {
  const _PaymentCard({required this.reservation});

  final ReservationMobile reservation;

  @override
  Widget build(BuildContext context) {
    return Card(
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(AppRadius.lg),
        side: const BorderSide(color: AppColors.grayBorder),
      ),
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            const Text(
              'Detail Menginap',
              style: TextStyle(
                color: AppColors.grayText,
                fontSize: 18,
                fontWeight: FontWeight.w800,
              ),
            ),
            const SizedBox(height: 12),
            Container(
              padding: const EdgeInsets.all(12),
              decoration: BoxDecoration(
                color: AppColors.background,
                borderRadius: BorderRadius.circular(AppRadius.md),
              ),
              child: Column(
                children: [
                  _InfoRow(
                    label: 'Check-in',
                    value: formatTanggal(reservation.tglCheckin),
                    icon: Icons.login_outlined,
                  ),
                  const SizedBox(height: 8),
                  _InfoRow(
                    label: 'Check-out',
                    value: formatTanggal(reservation.tglCheckout),
                    icon: Icons.logout_outlined,
                  ),
                  const SizedBox(height: 8),
                  _InfoRow(
                    label: 'Durasi',
                    value: '${reservation.jumlahMalam} malam',
                    icon: Icons.nights_stay_outlined,
                  ),
                  if (reservation.rincianHarga case final price?) ...[
                    const SizedBox(height: 8),
                    _InfoRow(
                      label: 'Subtotal',
                      value: formatRupiah(price.subtotal),
                      icon: Icons.receipt_long_outlined,
                    ),
                  ],
                  const SizedBox(height: 8),
                  _InfoRow(
                    label: 'Tagihan',
                    value: formatRupiah(reservation.totalTagihan),
                    icon: Icons.payments_outlined,
                    strong: true,
                  ),
                ],
              ),
            ),
          ],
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
    final proofUrl = reservation.buktiBayarUrl;

    return Card(
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(AppRadius.lg),
        side: const BorderSide(color: AppColors.grayBorder),
      ),
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            const Text(
              'Bukti Pembayaran',
              style: TextStyle(
                color: AppColors.grayText,
                fontSize: 18,
                fontWeight: FontWeight.w800,
              ),
            ),
            const SizedBox(height: 12),
            if (proofUrl == null)
              Container(
                padding: const EdgeInsets.all(14),
                decoration: BoxDecoration(
                  color: AppColors.background,
                  borderRadius: BorderRadius.circular(AppRadius.md),
                ),
                child: const Row(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Icon(
                      Icons.upload_file_outlined,
                      color: AppColors.grayMuted,
                    ),
                    SizedBox(width: 10),
                    Expanded(
                      child: Text(
                        'Bukti pembayaran belum diunggah.',
                        style: TextStyle(color: AppColors.grayMuted),
                      ),
                    ),
                  ],
                ),
              )
            else
              ClipRRect(
                borderRadius: BorderRadius.circular(AppRadius.md),
                child: AspectRatio(
                  aspectRatio: 4 / 3,
                  child: ref
                      .watch(proofImageProvider(reservation.idReservasi))
                      .when(
                        data: (bytes) => Image.memory(bytes, fit: BoxFit.cover),
                        loading: () => const Padding(
                          padding: EdgeInsets.all(24),
                          child: Center(child: CircularProgressIndicator()),
                        ),
                        error: (error, stack) => const Padding(
                          padding: EdgeInsets.all(24),
                          child: Center(
                            child: Text(
                              'Gagal memuat bukti pembayaran.',
                              style: TextStyle(color: AppColors.grayMuted),
                            ),
                          ),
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

class _StatusMessage extends StatelessWidget {
  const _StatusMessage({required this.status});

  final String status;

  @override
  Widget build(BuildContext context) {
    final message = switch (status) {
      'Menunggu Pembayaran' =>
        'Pesanan dibuat, tetapi bukti pembayaran belum dikirim.',
      'Menunggu Konfirmasi' => 'Bukti sedang diperiksa',
      'Selesai' => 'Pesanan sudah disetujui oleh pemilik.',
      'Batal' => 'Pesanan dibatalkan atau pembayaran ditolak.',
      _ => 'Status pesanan sedang diproses.',
    };

    return Container(
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(
        color: _statusColor(status).withValues(alpha: 0.08),
        borderRadius: BorderRadius.circular(AppRadius.md),
        border: Border.all(color: _statusColor(status).withValues(alpha: 0.35)),
      ),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Icon(_statusIcon(status), color: _statusColor(status), size: 20),
          const SizedBox(width: 10),
          Expanded(
            child: Text(
              message,
              style: TextStyle(color: _statusColor(status), height: 1.4),
            ),
          ),
        ],
      ),
    );
  }
}

class _StatusBadge extends StatelessWidget {
  const _StatusBadge({required this.status});

  final String status;

  @override
  Widget build(BuildContext context) {
    final color = _statusColor(status);

    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
      decoration: BoxDecoration(
        color: color.withValues(alpha: 0.1),
        borderRadius: BorderRadius.circular(AppRadius.sm),
        border: Border.all(color: color.withValues(alpha: 0.35)),
      ),
      child: Text(
        status,
        style: TextStyle(
          color: color,
          fontSize: 12,
          fontWeight: FontWeight.w700,
        ),
      ),
    );
  }
}

class _InfoRow extends StatelessWidget {
  const _InfoRow({
    required this.label,
    required this.value,
    required this.icon,
    this.strong = false,
  });

  final String label;
  final String value;
  final IconData icon;
  final bool strong;

  @override
  Widget build(BuildContext context) {
    return Row(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Icon(icon, size: 18, color: AppColors.grayMuted),
        const SizedBox(width: 8),
        SizedBox(
          width: 88,
          child: Text(
            label,
            style: const TextStyle(color: AppColors.grayMuted),
          ),
        ),
        Expanded(
          child: Text(
            value,
            style: TextStyle(
              color: strong ? AppColors.navy : AppColors.grayText,
              fontWeight: strong ? FontWeight.w800 : FontWeight.w600,
            ),
          ),
        ),
      ],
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

IconData _statusIcon(String status) {
  return switch (status) {
    'Selesai' => Icons.check_circle_outline,
    'Batal' => Icons.cancel_outlined,
    'Menunggu Konfirmasi' => Icons.verified_user_outlined,
    'Menunggu Pembayaran' => Icons.payments_outlined,
    _ => Icons.info_outline,
  };
}

Color _statusColor(String status) {
  return switch (status) {
    'Selesai' => AppColors.hijau,
    'Batal' => AppColors.merah,
    'Menunggu Konfirmasi' => AppColors.biruTerang,
    _ => AppColors.navy,
  };
}
