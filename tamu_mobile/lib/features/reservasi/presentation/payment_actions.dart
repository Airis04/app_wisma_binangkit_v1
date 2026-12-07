import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:url_launcher/url_launcher.dart';
import '../../../shared/api/api_exception.dart';
import '../data/reservation_repository.dart';
import '../data/reservation_inbox.dart';

final checkoutLauncherProvider = Provider<Future<bool> Function(Uri)>(
  (ref) =>
      (uri) => launchUrl(uri, mode: LaunchMode.externalApplication),
);

bool isSandboxCheckout(Uri url) =>
    url.scheme == 'https' &&
    url.host == 'app.sandbox.midtrans.com' &&
    url.userInfo.isEmpty &&
    !url.hasPort &&
    !url.hasQuery &&
    !url.hasFragment &&
    RegExp(r'^/snap/v\d+/redirection/[A-Za-z0-9-]+$').hasMatch(url.path);

class PaymentActions extends ConsumerStatefulWidget {
  const PaymentActions({required this.reservation, this.onVerified, super.key});
  final ReservationMobile reservation;
  final ValueChanged<ReservationMobile>? onVerified;
  @override
  ConsumerState<PaymentActions> createState() => _PaymentActionsState();
}

class _PaymentActionsState extends ConsumerState<PaymentActions> {
  bool _busy = false, _uncertain = false;
  bool _launchFailed = false;
  bool _gatewayOpened = false;
  bool _reportedPayment = false;
  String? _cachedCheckoutUrl;
  String? _error;

  @override
  void didUpdateWidget(covariant PaymentActions oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.reservation.idReservasi != widget.reservation.idReservasi) {
      _cachedCheckoutUrl = null;
      _launchFailed = false;
      _uncertain = false;
      _error = null;
      _gatewayOpened = false;
      _reportedPayment = false;
    }
    if (_gatewayOpened) _reportVerified(widget.reservation);
  }

  void _reportVerified(ReservationMobile order) {
    if (widget.onVerified == null ||
        _reportedPayment ||
        order.payment?.channel != 'MIDTRANS' ||
        order.payment?.isPaid != true) {
      return;
    }
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted ||
          _reportedPayment ||
          order.idReservasi != widget.reservation.idReservasi ||
          ModalRoute.of(context)?.isCurrent != true) {
        return;
      }
      final lifecycle = WidgetsBinding.instance.lifecycleState;
      if (lifecycle != null && lifecycle != AppLifecycleState.resumed) return;
      _reportedPayment = true;
      widget.onVerified?.call(order);
    });
  }

  Future<void> _openCheckout(String url) async {
    debugPrint('[payments] stage=checkout_launch_attempt');
    var opened = false;
    try {
      final uri = Uri.tryParse(url);
      if (uri != null && isSandboxCheckout(uri)) {
        _cachedCheckoutUrl = url;
        opened = await ref.read(checkoutLauncherProvider)(uri);
      }
    } catch (_) {
      /* Jangan mencetak exception platform yang dapat memuat URL. */
    }
    if (!mounted) return;
    _uncertain = false; // URL/sesi backend diketahui; ini hanya hasil launcher.
    _launchFailed = !opened;
    if (opened) {
      _gatewayOpened = true;
      _reportVerified(widget.reservation);
    }
    _error = opened
        ? null
        : 'Halaman pembayaran belum dapat dibuka. Coba buka lagi pada pesanan yang sama.';
    debugPrint('[payments] stage=checkout_launch_result opened=$opened');
  }

  Future<void> _perform({String? channel, bool openCheckout = false}) async {
    if (_busy) return;
    if (openCheckout &&
        !canContinuePayment(
          widget.reservation,
          ref.read(reservationClockProvider)(),
        )) {
      return;
    }
    setState(() {
      _busy = true;
      _error = null;
    });
    var calledBackend = false;
    try {
      final existingUrl =
          widget.reservation.payment?.checkoutUrl ?? _cachedCheckoutUrl;
      if (openCheckout && existingUrl != null) {
        await _openCheckout(existingUrl);
        return;
      }
      final repository = ref.read(reservationRepositoryProvider);
      final id = widget.reservation.idReservasi;
      calledBackend = true;
      final result = channel == null
          ? await repository.checkPayment(id)
          : await repository.choosePayment(id, channel);
      if (!mounted) return;
      _uncertain = false;
      if (result.idReservasi == id && result.payment?.isPaid == true) {
        _reportVerified(result);
      } else if (openCheckout && result.payment?.checkoutUrl != null) {
        if (canContinuePayment(result, ref.read(reservationClockProvider)())) {
          await _openCheckout(result.payment!.checkoutUrl!);
        }
      } else if (openCheckout) {
        _error =
            'Checkout belum tersedia. Periksa status atau lanjutkan persiapan pada pesanan yang sama.';
      }
    } catch (error) {
      if (!mounted) return;
      _uncertain = true;
      final api = error is ApiException
          ? error
          : error is DioException && error.error is ApiException
          ? error.error as ApiException
          : null;
      _error =
          api?.message ??
          'Koneksi terputus. Periksa status pesanan yang sama sebelum melanjutkan.';
      final trace = api?.traceId;
      if (trace != null && RegExp(r'^[a-fA-F0-9-]{36}$').hasMatch(trace)) {
        debugPrint('[payments] stage=checkout_api_failed trace_id=$trace');
      }
    } finally {
      if (mounted) {
        if (calledBackend) {
          ref.invalidate(
            reservationDetailProvider(widget.reservation.idReservasi),
          );
          ref.invalidate(myReservationsProvider);
        }
        setState(() => _busy = false);
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final order = widget.reservation;
    final payment = order.payment;
    final now = ref.watch(reservationMomentProvider);
    final canPay = canContinuePayment(order, now);
    final automatic = payment?.channel == 'MIDTRANS';
    final choose = payment == null && order.automaticPaymentAvailable && canPay;
    if (!automatic && !choose && !_uncertain) return const SizedBox.shrink();
    final title = payment?.needsReview == true
        ? 'Pembayaran perlu diperiksa'
        : payment?.isPaid == true
        ? (order.schedule?.request == null
              ? 'Pembayaran berhasil'
              : 'Pembayaran awal berhasil')
        : !canPay && automatic && payment?.isClosed != true
        ? 'Pembayaran melewati tenggat'
        : payment?.status == 'PENDING'
        ? 'Pembayaran sedang diperiksa'
        : payment?.label ?? 'Pilih cara pembayaran';
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Semantics(
              liveRegion: true,
              child: Text(
                title,
                style: Theme.of(context).textTheme.titleMedium,
              ),
            ),
            const SizedBox(height: 8),
            if (choose && !_uncertain) ...[
              FilledButton(
                onPressed: _busy
                    ? null
                    : () => _perform(channel: 'MIDTRANS', openCheckout: true),
                child: const Text('Bayar dengan Midtrans'),
              ),
              const SizedBox(height: 8),
              OutlinedButton(
                onPressed: _busy ? null : () => _perform(channel: 'MANUAL'),
                child: const Text('Transfer manual'),
              ),
            ] else if (automatic) ...[
              if (payment!.needsReview)
                const Text(
                  'Status pembayaran perlu ditinjau admin. Jangan membayar ulang; dana yang diterima tetap dicatat.',
                )
              else if (payment.isPaid)
                Text(
                  order.statusPesanan == 'Selesai'
                      ? 'Pembayaran sudah dicatat dan reservasi terkonfirmasi.'
                      : 'Pembayaran awal sudah tercatat.',
                )
              else ...[
                if (payment.status == 'PENDING') ...[
                  const Text(
                    'Jika sudah menyelesaikan pembayaran, tunggu pembaruan dari server atau pilih Periksa status pembayaran.',
                  ),
                  const SizedBox(height: 8),
                ],
                const Text(
                  'Gunakan halaman Midtrans sandbox untuk virtual account. Setelah kembali, status dibaca dari server.',
                ),
                if (canPay) ...[
                  const SizedBox(height: 12),
                  FilledButton(
                    onPressed: _busy
                        ? null
                        : () =>
                              _perform(channel: 'MIDTRANS', openCheckout: true),
                    child: Text(
                      _launchFailed ? 'Coba buka lagi' : 'Lanjutkan pembayaran',
                    ),
                  ),
                ],
              ],
            ],
            if (_uncertain || (automatic && payment?.isPaid != true)) ...[
              const SizedBox(height: 8),
              OutlinedButton(
                onPressed: _busy ? null : () => _perform(),
                child: const Text('Periksa status pembayaran'),
              ),
            ],
            if (_busy)
              Padding(
                padding: const EdgeInsets.only(top: 8),
                child: Semantics(
                  liveRegion: true,
                  child: const Text('Memeriksa pembayaran…'),
                ),
              ),
            if (_error != null)
              Padding(
                padding: const EdgeInsets.only(top: 8),
                child: Semantics(
                  liveRegion: true,
                  child: Text(
                    _error!,
                    style: TextStyle(
                      color: Theme.of(context).colorScheme.error,
                    ),
                  ),
                ),
              ),
            if (payment?.providerError == true && _error == null)
              Text(
                payment?.checkoutStage == 'CREATE_REJECTED'
                    ? 'Penyedia menolak pembuatan pembayaran. Hubungi pengelola; nomor pesanan dan tenggat tetap sama.'
                    : 'Pembaruan provider belum tersedia. Data pesanan tetap tersimpan.',
              ),
          ],
        ),
      ),
    );
  }
}
