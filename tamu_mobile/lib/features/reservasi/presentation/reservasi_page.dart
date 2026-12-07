import 'dart:async';
import 'dart:math';

import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../config/theme.dart';
import '../../../shared/api/api_exception.dart';
import '../../../shared/utils/format.dart';
import '../../katalog/data/unit_repository.dart';
import '../../layanan/data/layanan_repository.dart';
import '../data/reservation_repository.dart';
import '../data/reservation_inbox.dart';
import 'active_reservations_panel.dart';
import 'reservation_summary_card.dart';
import 'stay_date_picker.dart';

class ReservasiPage extends ConsumerStatefulWidget {
  const ReservasiPage({required this.idUnit, super.key});

  final String idUnit;

  @override
  ConsumerState<ReservasiPage> createState() => _ReservasiPageState();
}

class _ReservasiPageState extends ConsumerState<ReservasiPage> {
  DateTime? _checkin;
  DateTime? _checkout;
  String? _dateHint;
  AvailabilityResult? _availability;
  GuestCoupon? _coupon;
  ReservationMobile? _pendingReservation;
  PriceBreakdown? _previousPrice;
  String? _priceChangeMessage;
  String _idempotencyKey = _newKey();
  static String _newKey() => List.generate(
    16,
    (_) => Random.secure().nextInt(256).toRadixString(16).padLeft(2, '0'),
  ).join();
  bool _isCheckingAvailability = false;
  bool _isSubmitting = false;
  bool _requiresPriceApproval = false;
  String? _errorMessage;

  int _jumlahMalam() {
    final checkin = _checkin;
    final checkout = _checkout;
    if (checkin == null || checkout == null) return 0;
    return DateTime.utc(
      checkout.year,
      checkout.month,
      checkout.day,
    ).difference(DateTime.utc(checkin.year, checkin.month, checkin.day)).inDays;
  }

  Future<void> _pickDate({required bool isCheckin}) async {
    final picked = await pickStayDate(
      context,
      isCheckin: isCheckin,
      checkin: _checkin,
      checkout: _checkout,
    );

    if (!mounted || picked == null) return;
    if (DateUtils.isSameDay(picked, isCheckin ? _checkin : _checkout)) {
      return;
    }

    setState(() {
      if (isCheckin) {
        _checkin = picked;
        if (_checkout != null && !_checkout!.isAfter(picked)) {
          _checkout = null;
          _dateHint = 'Check-in berubah. Pilih kembali tanggal check-out.';
        } else {
          _dateHint = _checkout == null
              ? 'Pilih tanggal check-out setelah check-in.'
              : null;
        }
      } else {
        _checkout = picked;
        _dateHint = null;
      }
      _errorMessage = null;
      _availability = null;
      _requiresPriceApproval = false;
      _previousPrice = null;
      _priceChangeMessage = null;
      _idempotencyKey = _newKey();
    });
  }

  bool _validateTanggal() {
    final checkin = _checkin;
    final checkout = _checkout;

    if (checkin == null || checkout == null) {
      setState(() {
        _errorMessage = 'Pilih tanggal check-in dan check-out.';
      });
      return false;
    }

    if (!checkout.isAfter(checkin)) {
      setState(() {
        _errorMessage = 'Tanggal check-out harus setelah check-in.';
      });
      return false;
    }

    return true;
  }

  Future<void> _checkAvailability(UnitHomestay unit) async {
    if (!_validateTanggal()) return;

    setState(() {
      _isCheckingAvailability = true;
      _requiresPriceApproval = false;
      _previousPrice = null;
      _priceChangeMessage = null;
      _errorMessage = null;
      _availability = null;
    });

    try {
      final result = await ref
          .read(reservationRepositoryProvider)
          .checkAvailability(
            idUnit: unit.idUnit,
            checkin: _checkin!,
            checkout: _checkout!,
            couponId: _coupon?.id,
          );

      if (!mounted) return;
      setState(() {
        _availability = result;
        if (!result.available) {
          _errorMessage = _availabilityMessage(result);
        }
      });
    } catch (err) {
      if (!mounted) return;
      setState(() {
        _errorMessage = _messageFromError(err);
      });
    } finally {
      if (mounted) {
        setState(() {
          _isCheckingAvailability = false;
        });
      }
    }
  }

  Future<void> _continueToPayment(UnitHomestay unit) async {
    if (_isSubmitting) return;
    if (_availability?.available != true || _availability?.quoteToken == null) {
      setState(() {
        _errorMessage = 'Cek ketersediaan tanggal terlebih dahulu.';
      });
      return;
    }

    setState(() {
      _isSubmitting = true;
      _errorMessage = null;
    });
    try {
      final reservation = await ref
          .read(reservationRepositoryProvider)
          .createReservation(
            idUnit: unit.idUnit,
            checkin: _checkin!,
            checkout: _checkout!,
            quoteToken: _availability!.quoteToken!,
            idempotencyKey: _idempotencyKey,
            couponId: _coupon?.id,
          );
      if (!mounted) return;
      if (reservation.statusPesanan == 'Batal') {
        throw ApiException(
          message: 'Pesanan telah berakhir. Pilih kembali tanggal.',
        );
      }
      ref.invalidate(paymentSettingProvider);
      ref.invalidate(myReservationsProvider);
      setState(() {
        _pendingReservation = reservation;
        _availability = null;
        _requiresPriceApproval = false;
        _previousPrice = null;
        _priceChangeMessage = null;
      });
      unawaited(
        openReservation(
          context,
          ref,
          reservation.idReservasi,
          initialReservation: reservation,
        ),
      );
    } on PriceChangedException catch (error) {
      if (!mounted) return;
      final previousTotal = _availability?.totalTagihan;
      final previousPrice = _availability?.rincianHarga;
      setState(() {
        _availability = AvailabilityResult.fromChangedPrice(error);
        _previousPrice = previousPrice;
        _requiresPriceApproval = true;
        _errorMessage = null;
        _priceChangeMessage = previousTotal == error.price.totalTagihan
            ? 'Tarif per malam berubah. Total tagihan tetap ${formatRupiah(error.price.totalTagihan)}. Periksa tanggal yang ditandai dan setujui kembali. Pesanan untuk penawaran ini belum dibuat.'
            : 'Harga berubah${previousTotal != null ? " dari ${formatRupiah(previousTotal)} menjadi ${formatRupiah(error.price.totalTagihan)}" : ""}. Periksa tanggal yang ditandai dan setujui kembali. Pesanan untuk penawaran ini belum dibuat.';
      });
    } catch (error) {
      if (mounted) {
        ref.invalidate(myReservationsProvider);
        setState(() {
          _errorMessage =
              '${_messageFromError(error)} Periksa Pesanan Anda atau Riwayat sebelum mengonfirmasi lagi.';
        });
      }
    } finally {
      if (mounted) setState(() => _isSubmitting = false);
    }
  }

  ReservationMobile? _currentReservation() {
    final current = _pendingReservation;
    if (current == null) return null;
    final reservations = ref.read(reservationFeedProvider).valueOrNull;
    for (final reservation in reservations ?? <ReservationMobile>[]) {
      if (reservation.idReservasi == current.idReservasi) return reservation;
    }
    return current;
  }

  ReservationMobile? _reservationForSelectedDates() {
    if (_checkin == null || _checkout == null) return null;
    bool sameDate(DateTime left, DateTime right) =>
        left.year == right.year &&
        left.month == right.month &&
        left.day == right.day;
    final current = _currentReservation();
    for (final reservation in [
      ...ref.read(actionableReservationsProvider),
      if (current != null &&
          requiresReservationAction(
            current,
            ref.read(reservationMomentProvider),
          ))
        current,
    ]) {
      if (reservation.idUnit == widget.idUnit &&
          (reservation.statusPesanan == 'Menunggu Pembayaran' ||
              reservation.statusPesanan == 'Menunggu Konfirmasi') &&
          sameDate(reservation.tglCheckin, _checkin!) &&
          sameDate(reservation.tglCheckout, _checkout!)) {
        return reservation;
      }
    }
    return null;
  }

  String _messageFromError(Object err) {
    if (err is ApiException) return err.message;
    if (err is DioException && err.error is ApiException) {
      return (err.error as ApiException).message;
    }
    return 'Gagal membuat reservasi. Silakan coba lagi.';
  }

  String _availabilityMessage(AvailabilityResult result) {
    if (result.reason == 'UNIT_PERAWATAN') {
      return 'Unit ini sedang perawatan dan belum bisa dipesan. Silakan pilih unit lain.';
    }

    final overlap = result.overlap;
    if (result.reason == 'SLOT_TERISI' && overlap != null) {
      return 'Unit ini sudah terisi pada ${formatTanggalPendek(overlap.tglCheckin)} sampai ${formatTanggalPendek(overlap.tglCheckout)}. Pilih tanggal lain atau cari unit lain untuk tanggal tersebut.';
    }

    return result.message;
  }

  @override
  Widget build(BuildContext context) {
    final unit = ref.watch(unitDetailProvider(widget.idUnit));
    ref.watch(reservationFeedProvider);
    ref.watch(reservationMomentProvider);
    final currentReservation = _currentReservation();

    return Scaffold(
      appBar: AppBar(title: const Text('Pesan Unit')),
      body: unit.when(
        data: (data) => _ReservasiForm(
          unit: data,
          checkin: _checkin,
          checkout: _checkout,
          dateHint: _dateHint,
          availability: _availability,
          couponPicker: TextButton.icon(
            onPressed: _isCheckingAvailability || _isSubmitting
                ? null
                : _pickCoupon,
            icon: const Icon(Icons.local_offer_outlined),
            label: Text(
              _coupon == null
                  ? 'Pilih kupon'
                  : 'Kupon ${_coupon!.percent}% · Ganti',
            ),
          ),
          pendingReservation: currentReservation,
          existingReservationForDates: _reservationForSelectedDates(),
          requiresPriceApproval: _requiresPriceApproval,
          previousPrice: _previousPrice,
          priceChangeMessage: _priceChangeMessage,
          jumlahMalam: _jumlahMalam(),
          isCheckingAvailability: _isCheckingAvailability,
          isSubmitting: _isSubmitting,
          errorMessage: _errorMessage,
          onPickCheckin: () => _pickDate(isCheckin: true),
          onPickCheckout: () => _pickDate(isCheckin: false),
          onCheckAvailability: () => _checkAvailability(data),
          onContinueToPayment: () => _continueToPayment(data),
        ),
        error: (error, _) => _ErrorState(
          onRetry: () => ref.invalidate(unitDetailProvider(widget.idUnit)),
        ),
        loading: () => const Center(child: CircularProgressIndicator()),
      ),
    );
  }

  Future<void> _pickCoupon() async {
    final choice = await showDialog<({GuestCoupon? coupon})>(
      context: context,
      builder: (_) => const _CouponPicker(),
    );
    if (!mounted || choice == null || choice.coupon?.id == _coupon?.id) return;
    setState(() {
      _coupon = choice.coupon;
      _availability = null;
      _requiresPriceApproval = false;
      _previousPrice = null;
      _priceChangeMessage = null;
      _errorMessage = null;
      _idempotencyKey = _newKey();
    });
  }
}

class _CouponPicker extends ConsumerWidget {
  const _CouponPicker();

  @override
  Widget build(BuildContext context, WidgetRef ref) => AlertDialog(
    title: const Text('Kupon tersedia'),
    scrollable: true,
    content: ref
        .watch(loyaltyAccountProvider)
        .when(
          loading: () => const SizedBox(
            height: 56,
            child: Center(child: CircularProgressIndicator()),
          ),
          error: (_, _) => TextButton(
            onPressed: () => ref.invalidate(loyaltyAccountProvider),
            child: const Text('Muat ulang kupon'),
          ),
          data: (account) => Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              if (account.available.isEmpty)
                const Text('Belum ada kupon yang bisa digunakan.'),
              for (final coupon in account.available)
                ListTile(
                  contentPadding: EdgeInsets.zero,
                  title: Text('Potongan ${coupon.percent}%'),
                  subtitle: Text(
                    'Berlaku sampai ${formatTenggatPembayaran(coupon.expiresAt)}',
                  ),
                  onTap: () => Navigator.of(context).pop((coupon: coupon)),
                ),
            ],
          ),
        ),
    actions: [
      TextButton(
        onPressed: () => Navigator.of(context).pop((coupon: null)),
        child: const Text('Tanpa kupon'),
      ),
      TextButton(
        onPressed: () => Navigator.of(context).pop(),
        child: const Text('Tutup'),
      ),
    ],
  );
}

class _ReservasiForm extends StatelessWidget {
  const _ReservasiForm({
    required this.unit,
    required this.checkin,
    required this.checkout,
    required this.dateHint,
    required this.availability,
    required this.couponPicker,
    required this.pendingReservation,
    required this.existingReservationForDates,
    required this.requiresPriceApproval,
    required this.previousPrice,
    required this.priceChangeMessage,
    required this.jumlahMalam,
    required this.isCheckingAvailability,
    required this.isSubmitting,
    required this.errorMessage,
    required this.onPickCheckin,
    required this.onPickCheckout,
    required this.onCheckAvailability,
    required this.onContinueToPayment,
  });

  final UnitHomestay unit;
  final DateTime? checkin, checkout;
  final String? dateHint;
  final AvailabilityResult? availability;
  final Widget couponPicker;
  final ReservationMobile? pendingReservation, existingReservationForDates;
  final bool requiresPriceApproval;
  final PriceBreakdown? previousPrice;
  final String? priceChangeMessage;
  final int jumlahMalam;
  final bool isCheckingAvailability, isSubmitting;
  final String? errorMessage;
  final VoidCallback onPickCheckin, onPickCheckout, onCheckAvailability;
  final VoidCallback onContinueToPayment;

  @override
  Widget build(BuildContext context) {
    final busy = isCheckingAvailability || isSubmitting;
    final validDates =
        checkin != null && checkout != null && checkout!.isAfter(checkin!);
    final quote = availability;
    final hasQuote = validDates && quote?.available == true;
    final canContinue =
        hasQuote &&
        quote?.quoteToken != null &&
        existingReservationForDates == null;
    final previous = existingReservationForDates ?? pendingReservation;
    return ListView(
      padding: const EdgeInsets.fromLTRB(16, 8, 16, 32),
      children: [
        const ReservationProgress(payment: false),
        const SizedBox(height: 12),
        if (!hasQuote) _UnitSummaryCard(unit: unit),
        if (previous != null)
          PreviousReservationReminder(
            reservation: previous,
            matchesDates: existingReservationForDates != null,
            searchingOtherDates: pendingReservation != null,
          ),
        const SizedBox(height: 16),
        if (!unit.bisaDipesan) ...[
          const _BlockedUnitCard(),
          const SizedBox(height: 12),
          OutlinedButton(
            onPressed: () => context.go('/'),
            child: const Text('Pilih Unit Lain'),
          ),
        ] else ...[
          _DateSelectionCard(
            checkin: checkin,
            checkout: checkout,
            hint: dateHint,
            onPickCheckin: busy ? null : onPickCheckin,
            onPickCheckout: busy || checkin == null ? null : onPickCheckout,
          ),
          Align(alignment: Alignment.centerLeft, child: couponPicker),
          const SizedBox(height: 12),
          ElevatedButton(
            onPressed: busy || !validDates ? null : onCheckAvailability,
            child: Text(
              isCheckingAvailability
                  ? 'Memeriksa tanggal…'
                  : 'Cek Ketersediaan',
            ),
          ),
          if (priceChangeMessage != null) ...[
            const SizedBox(height: 16),
            Semantics(
              liveRegion: true,
              child: _MessageBox(message: priceChangeMessage!, isError: true),
            ),
          ],
          if (hasQuote && existingReservationForDates == null) ...[
            const SizedBox(height: 16),
            ReservationSummaryCard(
              unitName: unit.namaUnit,
              checkin: checkin!,
              checkout: checkout!,
              nights: jumlahMalam,
              total: quote!.totalTagihan,
              price: quote.rincianHarga,
              previousPrice: previousPrice,
              key: ValueKey(quote.quoteToken),
            ),
          ],
          if (quote?.available == false &&
              existingReservationForDates == null) ...[
            const SizedBox(height: 16),
            _AvailabilityStatusCard(
              result: quote!,
              message: errorMessage ?? quote.message,
            ),
            const SizedBox(height: 8),
            OutlinedButton(
              onPressed: busy ? null : onPickCheckin,
              child: const Text('Pilih Tanggal Lain'),
            ),
            const SizedBox(height: 8),
            OutlinedButton(
              onPressed: busy ? null : () => context.go('/'),
              child: const Text('Pilih Unit Lain'),
            ),
          ] else if (errorMessage != null &&
              existingReservationForDates == null) ...[
            const SizedBox(height: 14),
            _MessageBox(message: errorMessage!, isError: true),
          ],
          if (canContinue) ...[
            const SizedBox(height: 16),
            const Text(
              'Konfirmasi membuat pesanan dan menahan unit selama 15 menit untuk pembayaran.',
            ),
            const SizedBox(height: 8),
            ElevatedButton(
              onPressed: busy ? null : onContinueToPayment,
              child: Text(
                isSubmitting
                    ? 'Memeriksa harga dan slot...'
                    : requiresPriceApproval
                    ? 'Setujui harga terbaru dan konfirmasi'
                    : 'Konfirmasi reservasi',
                textAlign: TextAlign.center,
              ),
            ),
          ],
        ],
      ],
    );
  }
}

class _UnitSummaryCard extends StatelessWidget {
  const _UnitSummaryCard({required this.unit});

  final UnitHomestay unit;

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
            Text(
              unit.namaUnit,
              style: const TextStyle(
                fontSize: 20,
                fontWeight: FontWeight.w800,
                color: AppColors.grayText,
              ),
            ),
            const SizedBox(height: 6),
            Wrap(
              spacing: 8,
              runSpacing: 8,
              children: [
                _TinyInfoPill(
                  icon: Icons.home_work_outlined,
                  label: unit.kategori,
                ),
                _TinyInfoPill(
                  icon: Icons.people_outline,
                  label: '${unit.kapasitas} orang',
                ),
              ],
            ),
            const SizedBox(height: 10),
            Row(
              children: [
                const Icon(
                  Icons.payments_outlined,
                  size: 18,
                  color: AppColors.navy,
                ),
                const SizedBox(width: 8),
                Expanded(
                  child: Text(
                    'Tarif dasar ${formatRupiah(unit.hargaPerMalam)} / malam',
                    style: const TextStyle(
                      color: AppColors.navy,
                      fontWeight: FontWeight.w800,
                    ),
                  ),
                ),
              ],
            ),
          ],
        ),
      ),
    );
  }
}

class _TinyInfoPill extends StatelessWidget {
  const _TinyInfoPill({required this.icon, required this.label});

  final IconData icon;
  final String label;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 9, vertical: 6),
      decoration: BoxDecoration(
        color: AppColors.background,
        borderRadius: BorderRadius.circular(AppRadius.sm),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          Icon(icon, color: AppColors.grayMuted, size: 15),
          const SizedBox(width: 6),
          Flexible(
            child: Text(
              label,
              style: const TextStyle(
                color: AppColors.grayText,
                fontWeight: FontWeight.w700,
                fontSize: 12,
              ),
            ),
          ),
        ],
      ),
    );
  }
}

class _BlockedUnitCard extends StatelessWidget {
  const _BlockedUnitCard();

  @override
  Widget build(BuildContext context) {
    return Card(
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(AppRadius.lg),
        side: BorderSide(color: AppColors.merah.withValues(alpha: 0.35)),
      ),
      child: const Padding(
        padding: EdgeInsets.all(16),
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Icon(Icons.build_circle_outlined, color: AppColors.merah),
            SizedBox(width: 10),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    'Unit sedang perawatan',
                    style: TextStyle(
                      color: AppColors.merah,
                      fontWeight: FontWeight.w800,
                    ),
                  ),
                  SizedBox(height: 4),
                  Text(
                    'Unit ini sementara tidak bisa dipesan karena sedang ada perawatan. Silakan pilih unit lain yang tersedia.',
                    style: TextStyle(color: AppColors.grayMuted),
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

class _DateSelectionCard extends StatelessWidget {
  const _DateSelectionCard({
    required this.checkin,
    required this.checkout,
    required this.onPickCheckin,
    required this.onPickCheckout,
    this.hint,
  });

  final DateTime? checkin;
  final DateTime? checkout;
  final VoidCallback? onPickCheckin;
  final VoidCallback? onPickCheckout;
  final String? hint;

  @override
  Widget build(BuildContext context) {
    return Card(
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(AppRadius.lg),
        side: const BorderSide(color: AppColors.grayBorder),
      ),
      child: Padding(
        padding: const EdgeInsets.all(14),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            const Text(
              'Pilih Tanggal Menginap',
              style: TextStyle(
                color: AppColors.grayText,
                fontWeight: FontWeight.w900,
              ),
            ),
            const SizedBox(height: 6),
            const Text(
              'Tanggal akan dicek terlebih dahulu sebelum masuk pembayaran.',
              style: TextStyle(color: AppColors.grayMuted, height: 1.35),
            ),
            const SizedBox(height: 14),
            _DateButton(
              label: 'Check-in',
              value: checkin == null
                  ? 'Pilih tanggal'
                  : formatTanggal(checkin!),
              onPressed: onPickCheckin,
            ),
            const SizedBox(height: 12),
            _DateButton(
              label: 'Check-out',
              value: checkout == null
                  ? 'Pilih tanggal'
                  : formatTanggal(checkout!),
              onPressed: onPickCheckout,
            ),
            const SizedBox(height: 8),
            Semantics(
              liveRegion: hint != null,
              child: Text(
                hint ??
                    (checkin == null
                        ? 'Pilih check-in terlebih dahulu.'
                        : 'Check-out paling awal ${formatTanggal(DateUtils.addDaysToDate(checkin!, 1))}.'),
                style: Theme.of(context).textTheme.bodyMedium,
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _AvailabilityStatusCard extends StatelessWidget {
  const _AvailabilityStatusCard({required this.result, required this.message});

  final AvailabilityResult result;
  final String message;

  @override
  Widget build(BuildContext context) {
    final isAvailable = result.available;
    final color = isAvailable ? AppColors.hijau : AppColors.merah;
    final title = isAvailable ? 'Tanggal tersedia' : 'Tanggal belum tersedia';
    final icon = isAvailable
        ? Icons.check_circle_outline
        : Icons.event_busy_outlined;

    return Container(
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: color.withValues(alpha: 0.08),
        borderRadius: BorderRadius.circular(AppRadius.lg),
        border: Border.all(color: color.withValues(alpha: 0.28)),
      ),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Icon(icon, color: color),
          const SizedBox(width: 10),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  title,
                  style: TextStyle(color: color, fontWeight: FontWeight.w900),
                ),
                const SizedBox(height: 4),
                Text(
                  message,
                  style: const TextStyle(
                    color: AppColors.grayText,
                    height: 1.4,
                  ),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

class _DateButton extends StatelessWidget {
  const _DateButton({
    required this.label,
    required this.value,
    required this.onPressed,
  });

  final String label;
  final String value;
  final VoidCallback? onPressed;

  @override
  Widget build(BuildContext context) {
    return OutlinedButton(
      onPressed: onPressed,
      child: Row(
        children: [
          const Icon(Icons.calendar_today_outlined),
          const SizedBox(width: 10),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(label),
                Text(
                  value,
                  style: const TextStyle(
                    color: AppColors.grayText,
                    fontWeight: FontWeight.w700,
                  ),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

class _MessageBox extends StatelessWidget {
  const _MessageBox({required this.message, required this.isError});

  final String message;
  final bool isError;

  @override
  Widget build(BuildContext context) {
    final color = isError ? AppColors.merah : AppColors.hijau;

    return Container(
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(
        borderRadius: BorderRadius.circular(AppRadius.md),
        border: Border.all(color: color.withValues(alpha: 0.35)),
        color: color.withValues(alpha: 0.08),
      ),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Icon(
            isError ? Icons.error_outline : Icons.check_circle_outline,
            color: color,
            size: 20,
          ),
          const SizedBox(width: 10),
          Expanded(
            child: Text(
              message,
              style: const TextStyle(color: AppColors.grayText),
            ),
          ),
        ],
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
            const Text(
              'Gagal memuat data unit.',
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
