import 'dart:math';

import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:image_picker/image_picker.dart';

import '../../../config/theme.dart';
import '../../../shared/api/api_exception.dart';
import '../../../shared/utils/format.dart';
import '../../../shared/widgets/price_breakdown_card.dart';
import '../../katalog/data/unit_repository.dart';
import '../data/reservation_repository.dart';
import '../data/reservation_inbox.dart';
import 'active_reservations_panel.dart';
import 'payment_instructions.dart';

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
  XFile? _buktiBayar;
  ReservationMobile? _pendingReservation;
  PriceBreakdown? _previousPrice;
  String? _priceChangeMessage;
  String _idempotencyKey = _newKey();
  static String _newKey() => List.generate(
    16,
    (_) => Random.secure().nextInt(256).toRadixString(16).padLeft(2, '0'),
  ).join();
  bool _isPaymentStep = false;
  bool _isCheckingAvailability = false;
  bool _isSubmitting = false;
  bool _requiresPriceApproval = false;
  String? _errorMessage;
  String? _successMessage;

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
    if (!isCheckin && _checkin == null) return;
    final today = DateUtils.dateOnly(DateTime.now());
    final earliestCheckout = _checkin == null
        ? today
        : DateUtils.addDaysToDate(_checkin!, 1);
    final first = isCheckin || earliestCheckout.isBefore(today)
        ? today
        : earliestCheckout;
    final last = DateUtils.addDaysToDate(today, isCheckin ? 365 : 366);
    final preferred = isCheckin
        ? _checkin ?? today
        : _checkout ?? earliestCheckout;
    final initial = preferred.isBefore(first)
        ? first
        : preferred.isAfter(last)
        ? last
        : preferred;

    final picked = await showDatePicker(
      context: context,
      locale: const Locale('id', 'ID'),
      initialDate: initial,
      firstDate: first,
      lastDate: last,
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
      _successMessage = null;
      _availability = null;
      _requiresPriceApproval = false;
      _previousPrice = null;
      _priceChangeMessage = null;
      _buktiBayar = null;
      _isPaymentStep = false;
      _idempotencyKey = _newKey();
    });
  }

  Future<void> _pickBuktiBayar() async {
    final picker = ImagePicker();
    final file = await picker.pickImage(
      source: ImageSource.gallery,
      imageQuality: 85,
    );
    if (file == null) return;

    setState(() {
      _buktiBayar = file;
      _errorMessage = null;
      _successMessage = null;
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
      _successMessage = null;
      _availability = null;
      _buktiBayar = null;
      _isPaymentStep = false;
    });

    try {
      final result = await ref
          .read(reservationRepositoryProvider)
          .checkAvailability(
            idUnit: unit.idUnit,
            checkin: _checkin!,
            checkout: _checkout!,
          );

      if (!mounted) return;
      setState(() {
        _availability = result;
        if (!result.available) {
          _errorMessage = _availabilityMessage(result);
        } else {
          _successMessage = 'Tanggal tersedia. Tinjau ringkasan tagihan.';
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
        _isPaymentStep = true;
        _requiresPriceApproval = false;
        _previousPrice = null;
        _priceChangeMessage = null;
        _successMessage = null;
      });
    } on PriceChangedException catch (error) {
      if (!mounted) return;
      final previousTotal = _availability?.totalTagihan;
      final previousPrice = _availability?.rincianHarga;
      setState(() {
        _availability = AvailabilityResult.fromChangedPrice(error);
        _previousPrice = previousPrice;
        _isPaymentStep = false;
        _requiresPriceApproval = true;
        _successMessage = null;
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

  void _backToDateStep() {
    setState(() {
      _isPaymentStep = false;
      _availability = null;
      _previousPrice = null;
      _priceChangeMessage = null;
      _requiresPriceApproval = false;
      _buktiBayar = null;
      _errorMessage = null;
      _successMessage = null;
    });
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
    for (final reservation in ref.read(actionableReservationsProvider)) {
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

  Future<void> _submit() async {
    if (!_validateTanggal()) return;

    if (_availability?.available != true) {
      setState(() {
        _errorMessage = 'Cek ketersediaan tanggal terlebih dahulu.';
      });
      return;
    }

    final checkin = _checkin;
    final checkout = _checkout;
    final buktiBayar = _buktiBayar;

    if (checkin == null || checkout == null) return;

    if (buktiBayar == null) {
      setState(() {
        _errorMessage = 'Unggah bukti bayar terlebih dahulu.';
      });
      return;
    }

    setState(() {
      _isSubmitting = true;
      _errorMessage = null;
      _successMessage = null;
    });

    try {
      final repository = ref.read(reservationRepositoryProvider);
      final pending = _currentReservation();
      if (pending == null) {
        throw ApiException(
          message:
              'Pesanan belum dikonfirmasi. Kembali dan tinjau rincian harga terlebih dahulu.',
        );
      }
      if (!canContinuePayment(pending, ref.read(reservationClockProvider)())) {
        throw ApiException(
          message:
              'Status pesanan sudah berubah. Buka detail pesanan untuk melihat status terbaru.',
        );
      }

      final reservasi = await repository.uploadBuktiBayar(
        idReservasi: pending.idReservasi,
        filePath: buktiBayar.path,
      );

      if (!mounted) return;
      ref.invalidate(myReservationsProvider);
      setState(() {
        _successMessage =
            'Reservasi ${reservasi.idReservasi} dikirim dan menunggu konfirmasi pemilik.';
      });
      await _showPaymentSuccessDialog(reservasi.idReservasi);
    } catch (err) {
      if (!mounted) return;
      setState(() {
        _errorMessage = _messageFromError(err);
      });
    } finally {
      if (mounted) {
        setState(() {
          _isSubmitting = false;
        });
      }
    }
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

  Future<void> _showPaymentSuccessDialog(String idReservasi) async {
    await showDialog<void>(
      context: context,
      barrierDismissible: false,
      builder: (dialogContext) {
        return AlertDialog(
          backgroundColor: AppColors.card,
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(AppRadius.lg),
          ),
          title: Column(
            children: [
              Container(
                width: 58,
                height: 58,
                decoration: BoxDecoration(
                  color: AppColors.hijau.withValues(alpha: 0.12),
                  shape: BoxShape.circle,
                ),
                child: const Icon(
                  Icons.check_circle,
                  color: AppColors.hijau,
                  size: 34,
                ),
              ),
              const SizedBox(height: 12),
              const Text(
                'Bukti Pembayaran Terkirim',
                textAlign: TextAlign.center,
              ),
            ],
          ),
          content: Text(
            'Reservasi $idReservasi sudah masuk ke verifikasi pemilik. Status pesanan bisa dilihat di Riwayat.',
            textAlign: TextAlign.center,
          ),
          actions: [
            OutlinedButton(
              onPressed: () => Navigator.of(dialogContext).pop(),
              child: const Text('Tutup'),
            ),
            ElevatedButton(
              onPressed: () {
                Navigator.of(dialogContext).pop();
                context.go('/riwayat');
              },
              child: const Text('Lihat Pesanan'),
            ),
          ],
        );
      },
    );
  }

  @override
  Widget build(BuildContext context) {
    final unit = ref.watch(unitDetailProvider(widget.idUnit));
    ref.watch(reservationFeedProvider);
    ref.watch(reservationMomentProvider);
    final currentReservation = _currentReservation();

    return Scaffold(
      appBar: AppBar(
        title: const Text('Pesan Unit'),
        actions: [
          if (_isPaymentStep && currentReservation != null)
            IconButton(
              tooltip: 'Lihat detail pesanan',
              icon: const Icon(Icons.receipt_long_outlined),
              onPressed: () =>
                  openReservation(context, ref, currentReservation.idReservasi),
            ),
        ],
      ),
      body: unit.when(
        data: (data) => _ReservasiForm(
          unit: data,
          checkin: _checkin,
          checkout: _checkout,
          dateHint: _dateHint,
          availability: _availability,
          pendingReservation: currentReservation,
          existingReservationForDates: _reservationForSelectedDates(),
          requiresPriceApproval: _requiresPriceApproval,
          previousPrice: _previousPrice,
          priceChangeMessage: _priceChangeMessage,
          buktiBayar: _buktiBayar,
          jumlahMalam: _jumlahMalam(),
          isPaymentStep: _isPaymentStep,
          isCheckingAvailability: _isCheckingAvailability,
          isSubmitting: _isSubmitting,
          errorMessage: _errorMessage,
          successMessage: _successMessage,
          onPickCheckin: () => _pickDate(isCheckin: true),
          onPickCheckout: () => _pickDate(isCheckin: false),
          onCheckAvailability: () => _checkAvailability(data),
          onContinueToPayment: () => _continueToPayment(data),
          onBackToDateStep: _backToDateStep,
          onPickBukti: _pickBuktiBayar,
          onSubmit: _submit,
        ),
        error: (error, _) => _ErrorState(
          onRetry: () => ref.invalidate(unitDetailProvider(widget.idUnit)),
        ),
        loading: () => const Center(child: CircularProgressIndicator()),
      ),
    );
  }
}

class _ReservasiForm extends ConsumerWidget {
  const _ReservasiForm({
    required this.unit,
    required this.checkin,
    required this.checkout,
    required this.dateHint,
    required this.availability,
    required this.pendingReservation,
    required this.existingReservationForDates,
    required this.requiresPriceApproval,
    required this.previousPrice,
    required this.priceChangeMessage,
    required this.buktiBayar,
    required this.jumlahMalam,
    required this.isPaymentStep,
    required this.isCheckingAvailability,
    required this.isSubmitting,
    required this.onPickCheckin,
    required this.onPickCheckout,
    required this.onCheckAvailability,
    required this.onContinueToPayment,
    required this.onBackToDateStep,
    required this.onPickBukti,
    required this.onSubmit,
    this.errorMessage,
    this.successMessage,
  });

  final UnitHomestay unit;
  final DateTime? checkin;
  final DateTime? checkout;
  final String? dateHint;
  final AvailabilityResult? availability;
  final ReservationMobile? pendingReservation;
  final ReservationMobile? existingReservationForDates;
  final bool requiresPriceApproval;
  final PriceBreakdown? previousPrice;
  final String? priceChangeMessage;
  final XFile? buktiBayar;
  final int jumlahMalam;
  final bool isPaymentStep;
  final bool isCheckingAvailability;
  final bool isSubmitting;
  final String? errorMessage;
  final String? successMessage;
  final VoidCallback onPickCheckin;
  final VoidCallback onPickCheckout;
  final VoidCallback onCheckAvailability;
  final VoidCallback onContinueToPayment;
  final VoidCallback onBackToDateStep;
  final VoidCallback onPickBukti;
  final VoidCallback onSubmit;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final isBusy = isCheckingAvailability || isSubmitting;
    final validDates =
        checkin != null && checkout != null && checkout!.isAfter(checkin!);
    final isAvailable = validDates && availability?.available == true;
    final price = isPaymentStep
        ? pendingReservation?.rincianHarga
        : availability?.rincianHarga;
    final totalTagihan = isPaymentStep
        ? pendingReservation?.totalTagihan ?? 0
        : availability?.totalTagihan ?? 0;
    final canContinue =
        !isPaymentStep &&
        isAvailable &&
        availability?.quoteToken != null &&
        existingReservationForDates == null;
    final canPay =
        isPaymentStep &&
        pendingReservation != null &&
        canContinuePayment(
          pendingReservation!,
          ref.watch(reservationMomentProvider),
        );

    if (!unit.bisaDipesan) {
      return ListView(
        padding: const EdgeInsets.all(16),
        children: [
          if (pendingReservation != null)
            PreviousReservationReminder(reservation: pendingReservation!),
          _UnitSummaryCard(unit: unit),
          const SizedBox(height: 16),
          const _BlockedUnitCard(),
          const SizedBox(height: 16),
          OutlinedButton.icon(
            onPressed: () => context.go('/'),
            icon: const Icon(Icons.home_work_outlined),
            label: const Text('Pilih Unit Lain'),
          ),
        ],
      );
    }

    return ListView(
      padding: const EdgeInsets.fromLTRB(16, 8, 16, 32),
      children: [
        if (!isPaymentStep) ...[
          _UnitSummaryCard(unit: unit),
          if (existingReservationForDates != null || pendingReservation != null)
            PreviousReservationReminder(
              reservation: existingReservationForDates ?? pendingReservation!,
              matchesDates: existingReservationForDates != null,
              searchingOtherDates: pendingReservation != null,
            ),
          const SizedBox(height: 16),
        ],
        _StepHeader(isPaymentStep: isPaymentStep),
        const SizedBox(height: 16),
        if (!isPaymentStep) ...[
          _DateSelectionCard(
            checkin: checkin,
            checkout: checkout,
            hint: dateHint,
            onPickCheckin: isBusy ? null : onPickCheckin,
            onPickCheckout: isBusy || checkin == null ? null : onPickCheckout,
          ),
          const SizedBox(height: 16),
          ElevatedButton(
            onPressed: isBusy || !validDates ? null : onCheckAvailability,
            child: isCheckingAvailability
                ? const SizedBox(
                    width: 20,
                    height: 20,
                    child: CircularProgressIndicator(
                      strokeWidth: 2,
                      color: AppColors.card,
                    ),
                  )
                : const Text('Cek Ketersediaan'),
          ),
        ],
        const SizedBox(height: 16),
        if (!isPaymentStep && priceChangeMessage != null) ...[
          Semantics(
            liveRegion: true,
            child: _MessageBox(message: priceChangeMessage!, isError: true),
          ),
          const SizedBox(height: 16),
        ],
        if (!isPaymentStep &&
            availability != null &&
            existingReservationForDates == null) ...[
          _AvailabilityStatusCard(
            result: availability!,
            message: availability!.available
                ? 'Unit bisa dipesan untuk tanggal yang dipilih.'
                : errorMessage ?? availability!.message,
          ),
          const SizedBox(height: 16),
        ],
        if (isPaymentStep && pendingReservation != null)
          ReservationSummary(reservation: pendingReservation!)
        else
          _SummaryCard(
            subtotal: isAvailable ? price?.subtotal : null,
            jumlahMalam: isPaymentStep
                ? pendingReservation?.jumlahMalam ?? jumlahMalam
                : jumlahMalam,
            totalTagihan: isPaymentStep || isAvailable ? totalTagihan : null,
            checkin: isPaymentStep ? pendingReservation?.tglCheckin : checkin,
            checkout: isPaymentStep
                ? pendingReservation?.tglCheckout
                : checkout,
          ),
        if (price != null || isPaymentStep) ...[
          const SizedBox(height: 12),
          PriceBreakdownCard(
            price: price,
            totalTagihan: totalTagihan,
            previousPrice: isPaymentStep ? null : previousPrice,
            showTotals: false,
          ),
        ] else if (availability == null) ...[
          const SizedBox(height: 8),
          const Text(
            'Cek ketersediaan untuk melihat rincian tarif setiap malam dan total terbaru.',
          ),
        ],
        if (!isPaymentStep &&
            !isAvailable &&
            availability?.available == false) ...[
          const SizedBox(height: 8),
          OutlinedButton.icon(
            onPressed: isBusy ? null : onPickCheckin,
            icon: const Icon(Icons.event_repeat_outlined),
            label: const Text('Pilih Tanggal Lain'),
          ),
          const SizedBox(height: 8),
          OutlinedButton.icon(
            onPressed: isBusy ? null : () => context.go('/'),
            icon: const Icon(Icons.home_work_outlined),
            label: const Text('Pilih Unit Lain'),
          ),
        ],
        if (canContinue) ...[
          const SizedBox(height: 16),
          const Text(
            'Konfirmasi membuat pesanan dan menahan unit selama 15 menit. Selesaikan pembayaran dan kirim bukti sebelum tenggat.',
          ),
          const SizedBox(height: 8),
          ElevatedButton(
            onPressed: isBusy ? null : onContinueToPayment,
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
        if (canPay) ...[
          const SizedBox(height: 16),
          const PaymentInstructions(),
          const SizedBox(height: 16),
          _UploadProofCard(
            onPressed: isBusy ? null : onPickBukti,
            fileName: buktiBayar?.name,
          ),
          const SizedBox(height: 8),
        ],
        if (isPaymentStep) ...[
          const SizedBox(height: 8),
          OutlinedButton.icon(
            onPressed: isBusy ? null : onBackToDateStep,
            icon: const Icon(Icons.search),
            label: const Text('Cari tanggal lain'),
          ),
        ],
        if (errorMessage != null &&
            existingReservationForDates == null &&
            !(availability != null && availability?.available == false)) ...[
          const SizedBox(height: 14),
          _MessageBox(message: errorMessage!, isError: true),
        ],
        if (successMessage != null && !canContinue) ...[
          const SizedBox(height: 14),
          _MessageBox(message: successMessage!, isError: false),
        ],
        const SizedBox(height: 18),
        if (canPay)
          ElevatedButton(
            onPressed: isBusy ? null : onSubmit,
            child: isSubmitting
                ? const SizedBox(
                    width: 20,
                    height: 20,
                    child: CircularProgressIndicator(
                      strokeWidth: 2,
                      color: AppColors.card,
                    ),
                  )
                : const Text('Kirim Bukti Pembayaran'),
          ),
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

class _StepHeader extends StatelessWidget {
  const _StepHeader({required this.isPaymentStep});

  final bool isPaymentStep;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(
        color: AppColors.card,
        borderRadius: BorderRadius.circular(AppRadius.lg),
        border: Border.all(color: AppColors.grayBorder),
      ),
      child: Row(
        children: [
          Expanded(
            child: _StepPill(
              label: 'Tanggal dan harga',
              number: '1',
              isActive: !isPaymentStep,
            ),
          ),
          const SizedBox(width: 8),
          Expanded(
            child: _StepPill(
              label: 'Pembayaran',
              number: '2',
              isActive: isPaymentStep,
            ),
          ),
        ],
      ),
    );
  }
}

class _StepPill extends StatelessWidget {
  const _StepPill({
    required this.label,
    required this.number,
    required this.isActive,
  });

  final String label;
  final String number;
  final bool isActive;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
      decoration: BoxDecoration(
        color: isActive ? AppColors.navy : AppColors.card,
        borderRadius: BorderRadius.circular(AppRadius.md),
        border: Border.all(
          color: isActive ? AppColors.navy : AppColors.grayBorder,
        ),
      ),
      child: Row(
        children: [
          Container(
            width: 22,
            height: 22,
            decoration: BoxDecoration(
              color: isActive ? AppColors.card : AppColors.background,
              shape: BoxShape.circle,
            ),
            child: Center(
              child: Text(
                number,
                style: TextStyle(
                  color: isActive ? AppColors.navy : AppColors.grayMuted,
                  fontSize: 12,
                  fontWeight: FontWeight.w800,
                ),
              ),
            ),
          ),
          const SizedBox(width: 8),
          Flexible(
            child: Text(
              label,
              style: TextStyle(
                color: isActive ? AppColors.card : AppColors.grayMuted,
                fontWeight: FontWeight.w800,
              ),
            ),
          ),
        ],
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

class _SummaryCard extends StatelessWidget {
  const _SummaryCard({
    required this.jumlahMalam,
    required this.totalTagihan,
    required this.checkin,
    required this.checkout,
    this.subtotal,
  });

  final int jumlahMalam;
  final int? totalTagihan;
  final DateTime? checkin;
  final DateTime? checkout;
  final int? subtotal;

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
              'Ringkasan Tagihan',
              style: TextStyle(
                color: AppColors.grayText,
                fontWeight: FontWeight.w800,
              ),
            ),
            const SizedBox(height: 10),
            Container(
              padding: const EdgeInsets.all(12),
              decoration: BoxDecoration(
                color: AppColors.background,
                borderRadius: BorderRadius.circular(AppRadius.md),
              ),
              child: Column(
                children: [
                  _SummaryRow(
                    label: 'Check-in',
                    value: checkin == null
                        ? '-'
                        : formatTanggalPendek(checkin!),
                  ),
                  const SizedBox(height: 6),
                  _SummaryRow(
                    label: 'Check-out',
                    value: checkout == null
                        ? '-'
                        : formatTanggalPendek(checkout!),
                  ),
                  const SizedBox(height: 6),
                  _SummaryRow(
                    label: 'Jumlah malam',
                    value: '$jumlahMalam malam',
                  ),
                  if (subtotal != null) ...[
                    const SizedBox(height: 6),
                    _SummaryRow(
                      label: 'Subtotal',
                      value: formatRupiah(subtotal!),
                    ),
                  ],
                  const SizedBox(height: 6),
                  _SummaryRow(
                    label: 'Total tagihan',
                    value: totalTagihan == null
                        ? '-'
                        : formatRupiah(totalTagihan!),
                    isStrong: true,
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

class _UploadProofCard extends StatelessWidget {
  const _UploadProofCard({required this.onPressed, required this.fileName});

  final VoidCallback? onPressed;
  final String? fileName;

  @override
  Widget build(BuildContext context) {
    final hasFile = fileName != null && fileName!.isNotEmpty;

    return InkWell(
      onTap: onPressed,
      borderRadius: BorderRadius.circular(AppRadius.lg),
      child: Container(
        padding: const EdgeInsets.all(16),
        decoration: BoxDecoration(
          color: AppColors.card,
          borderRadius: BorderRadius.circular(AppRadius.lg),
          border: Border.all(
            color: hasFile ? AppColors.hijau : AppColors.grayBorder,
            width: hasFile ? 1.4 : 1,
          ),
        ),
        child: Row(
          children: [
            Container(
              width: 46,
              height: 46,
              decoration: BoxDecoration(
                color: (hasFile ? AppColors.hijau : AppColors.navy).withValues(
                  alpha: 0.1,
                ),
                borderRadius: BorderRadius.circular(AppRadius.md),
              ),
              child: Icon(
                hasFile
                    ? Icons.check_circle_outline
                    : Icons.upload_file_outlined,
                color: hasFile ? AppColors.hijau : AppColors.navy,
              ),
            ),
            const SizedBox(width: 12),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    hasFile ? 'Bukti bayar dipilih' : 'Pilih Bukti Bayar',
                    style: const TextStyle(
                      color: AppColors.grayText,
                      fontWeight: FontWeight.w900,
                    ),
                  ),
                  const SizedBox(height: 4),
                  Text(
                    hasFile
                        ? fileName!
                        : 'Format JPG, PNG, atau WEBP. Maksimal 5 MB.',
                    maxLines: 2,
                    overflow: TextOverflow.ellipsis,
                    style: const TextStyle(
                      color: AppColors.grayMuted,
                      fontSize: 12,
                      height: 1.35,
                    ),
                  ),
                ],
              ),
            ),
            const SizedBox(width: 8),
            const Icon(Icons.chevron_right, color: AppColors.grayMuted),
          ],
        ),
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

class _SummaryRow extends StatelessWidget {
  const _SummaryRow({
    required this.label,
    required this.value,
    this.isStrong = false,
  });

  final String label;
  final String value;
  final bool isStrong;

  @override
  Widget build(BuildContext context) {
    return Row(
      children: [
        Expanded(
          child: Text(
            label,
            style: const TextStyle(color: AppColors.grayMuted),
          ),
        ),
        Flexible(
          child: Text(
            value,
            textAlign: TextAlign.end,
            style: TextStyle(
              color: isStrong ? AppColors.navy : AppColors.grayText,
              fontWeight: isStrong ? FontWeight.w800 : FontWeight.w600,
            ),
          ),
        ),
      ],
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
