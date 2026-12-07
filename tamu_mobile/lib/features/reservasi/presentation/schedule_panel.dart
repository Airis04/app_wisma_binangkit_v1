import 'dart:math';

import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../shared/api/api_exception.dart';
import '../../../shared/utils/format.dart';
import '../../../shared/widgets/status_label.dart';
import '../data/reservation_repository.dart';
import '../data/reservation_schedule.dart';
import 'payment_actions.dart';
import 'stay_date_picker.dart';

String _errorText(Object error) {
  final api = error is DioException ? error.error : error;
  return api is ApiException
      ? api.message
      : 'Perubahan jadwal belum dapat diproses. Coba lagi.';
}

String _dates(DateTime start, DateTime end) =>
    '${formatTanggalPendek(start)} – ${formatTanggalPendek(end)}';

class _OfferDetails extends StatelessWidget {
  const _OfferDetails(this.offer, {this.showLowerReview = true});

  final ScheduleOffer offer;
  final bool showLowerReview;

  @override
  Widget build(BuildContext context) {
    final difference = offer.difference;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text('Jadwal lama ${_dates(offer.oldCheckin, offer.oldCheckout)}'),
        Text('Total awal ${formatRupiah(offer.oldTotal)}'),
        const SizedBox(height: 8),
        Text('Jadwal baru ${_dates(offer.newCheckin, offer.newCheckout)}'),
        Text('Total baru ${formatRupiah(offer.newTotal)}'),
        const SizedBox(height: 8),
        Text(
          difference > 0
              ? 'Biaya tambahan ${formatRupiah(difference)}'
              : difference < 0
              ? 'Harga lebih rendah ${formatRupiah(difference.abs())}'
              : 'Tanpa biaya tambahan',
          style: Theme.of(context).textTheme.titleSmall,
        ),
        if (difference < 0 && showLowerReview)
          const Text('Selisih harga perlu ditinjau pengelola.'),
        if (offer.nights.isNotEmpty)
          ExpansionTile(
            tilePadding: EdgeInsets.zero,
            title: const Text('Tarif baru per malam'),
            children: [
              for (final night in offer.nights)
                Padding(
                  padding: const EdgeInsets.only(bottom: 8),
                  child: Text(
                    '${formatTanggalPendek(night.date)} · ${formatRupiah(night.rate)}',
                  ),
                ),
            ],
          ),
      ],
    );
  }
}

class SchedulePanel extends ConsumerStatefulWidget {
  const SchedulePanel({required this.order, super.key});

  final ReservationMobile order;

  @override
  ConsumerState<SchedulePanel> createState() => _SchedulePanelState();
}

class _SchedulePanelState extends ConsumerState<SchedulePanel> {
  String? _error;
  bool _busy = false;

  void _refresh() {
    ref.invalidate(reservationDetailProvider(widget.order.idReservasi));
    ref.invalidate(myReservationsProvider);
  }

  Future<void> _showForm([ScheduleRequest? request]) async {
    final changed = await showDialog<bool>(
      context: context,
      builder: (_) => _ScheduleForm(order: widget.order, request: request),
    );
    if (mounted && changed == true) _refresh();
  }

  Future<void> _payment(ScheduleRequest request, {required bool open}) async {
    if (_busy) return;
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      final result = await ref
          .read(reservationRepositoryProvider)
          .scheduleAction(
            widget.order.idReservasi,
            open ? 'open' : 'check',
            requestId: request.id,
          );
      if (!mounted) return;
      if (open) {
        final updated = ScheduleInfo.fromJson(result).request;
        final link = Uri.tryParse(updated?.checkoutUrl ?? '');
        if (updated?.status == 'AWAITING_PAYMENT' &&
            (link == null ||
                !isSandboxCheckout(link) ||
                !await ref.read(checkoutLauncherProvider)(link))) {
          if (!mounted) return;
          setState(
            () => _error =
                'Checkout belum terbuka. Coba lagi pada tagihan yang sama.',
          );
        }
      }
      if (mounted) _refresh();
    } catch (error) {
      if (mounted) setState(() => _error = _errorText(error));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final info = widget.order.schedule;
    final request = info?.request;
    if (info == null) {
      return const SizedBox.shrink();
    }
    return Padding(
      padding: const EdgeInsets.only(top: 12),
      child: Card(
        child: Padding(
          padding: const EdgeInsets.all(16),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                'Perubahan jadwal',
                style: Theme.of(context).textTheme.titleMedium,
              ),
              if (request != null) ...[
                const SizedBox(height: 8),
                StatusLabel(
                  text: request.label,
                  icon: request.status == 'APPLIED'
                      ? Icons.check
                      : Icons.event_note_outlined,
                  tone: request.status == 'APPLIED'
                      ? StatusTone.positive
                      : StatusTone.attention,
                ),
                const SizedBox(height: 8),
                _OfferDetails(
                  request.offer,
                  showLowerReview: request.creditAmount == null,
                ),
                if (request.creditAmount case final amount?)
                  Text('Pengembalian selisih ${formatRupiah(amount)}'),
                if (request.creditCompletedAt case final completed?)
                  Text('Dicatat selesai ${formatTenggatPembayaran(completed)}'),
                if (request.status != 'APPLIED' &&
                    widget.order.statusPesanan == 'Selesai')
                  const Text('Jadwal awal tetap berlaku.'),
                if (request.decisionReason case final reason?) Text(reason),
                if (request.quote != null)
                  OutlinedButton(
                    onPressed: () => _showForm(request),
                    child: const Text('Tinjau harga baru'),
                  ),
                if (request.status == 'AWAITING_PAYMENT') ...[
                  if (request.deadline case final deadline?)
                    Text('Bayar sebelum ${formatTenggatPembayaran(deadline)}'),
                  const SizedBox(height: 8),
                  FilledButton(
                    onPressed: _busy
                        ? null
                        : () => _payment(request, open: true),
                    child: const Text('Bayar selisih dengan Midtrans'),
                  ),
                  TextButton(
                    onPressed: _busy
                        ? null
                        : () => _payment(request, open: false),
                    child: const Text('Periksa pembayaran selisih'),
                  ),
                ],
              ],
              if (_error case final error?)
                Semantics(liveRegion: true, child: Text(error)),
              if (info.eligible)
                OutlinedButton(
                  onPressed: _showForm,
                  child: const Text('Ajukan Perubahan Jadwal'),
                ),
              if (info.reason case final String reason when !info.eligible)
                Padding(
                  padding: const EdgeInsets.only(top: 8),
                  child: Text(reason),
                ),
            ],
          ),
        ),
      ),
    );
  }
}

class _ScheduleForm extends ConsumerStatefulWidget {
  const _ScheduleForm({required this.order, this.request});

  final ReservationMobile order;
  final ScheduleRequest? request;

  @override
  ConsumerState<_ScheduleForm> createState() => _ScheduleFormState();
}

class _ScheduleFormState extends ConsumerState<_ScheduleForm> {
  DateTime? _checkin, _checkout;
  ScheduleOffer? _offer;
  String? _message;
  bool _busy = false;
  String _key = _newKey();

  static String _newKey() {
    final random = Random.secure();
    return List.generate(
      16,
      (_) => random.nextInt(256).toRadixString(16).padLeft(2, '0'),
    ).join();
  }

  @override
  void initState() {
    super.initState();
    _offer = widget.request?.quote;
    _checkin = _offer?.newCheckin;
    _checkout = _offer?.newCheckout;
    if (_offer != null) {
      _message = 'Tarif berubah. Tinjau penawaran baru sebelum menyetujui.';
    }
  }

  Future<void> _pick(bool isCheckin) async {
    final selected = await pickStayDate(
      context,
      isCheckin: isCheckin,
      checkin: _checkin,
      checkout: _checkout,
    );
    if (!mounted || selected == null) return;
    if (DateUtils.isSameDay(selected, isCheckin ? _checkin : _checkout)) return;
    setState(() {
      _offer = null;
      _message = null;
      _key = _newKey();
      if (isCheckin) {
        _checkin = selected;
        if (_checkout != null && !_checkout!.isAfter(selected)) {
          _checkout = null;
        }
      } else {
        _checkout = selected;
      }
    });
  }

  Future<void> _submit() async {
    if (_busy || _checkin == null || _checkout == null) return;
    final previous = _offer;
    final request = widget.request;
    setState(() {
      _busy = true;
      _message = null;
    });
    try {
      final result = await ref
          .read(reservationRepositoryProvider)
          .scheduleAction(
            widget.order.idReservasi,
            previous == null
                ? 'quote'
                : request == null
                ? 'submit'
                : 'confirm',
            checkin: _checkin,
            checkout: _checkout,
            token: previous?.token,
            requestId: request?.id,
            key: previous != null && request == null ? _key : null,
          );
      if (!mounted) return;
      if (result['quote'] case final Map<String, dynamic> quote) {
        setState(() {
          _offer = ScheduleOffer.fromJson(quote);
          if (result['price_changed'] == true) {
            _message =
                'Tarif berubah. Tinjau penawaran baru sebelum menyetujui.';
          }
        });
      } else {
        Navigator.of(context).pop(true);
      }
    } catch (error) {
      if (mounted) setState(() => _message = _errorText(error));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) => PopScope(
    canPop: !_busy,
    child: AlertDialog(
      scrollable: true,
      title: Text(
        widget.request == null
            ? 'Ajukan perubahan jadwal'
            : 'Tinjau harga baru',
      ),
      content: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        mainAxisSize: MainAxisSize.min,
        children: [
          Text('Pesanan ${widget.order.idReservasi}'),
          if (widget.request == null) ...[
            if (_offer == null)
              Text(
                'Jadwal lama ${_dates(widget.order.tglCheckin, widget.order.tglCheckout)}',
              ),
            const SizedBox(height: 8),
            OutlinedButton(
              onPressed: _busy ? null : () => _pick(true),
              child: Text(
                _checkin == null
                    ? 'Pilih check-in baru'
                    : 'Check-in ${formatTanggalPendek(_checkin!)}',
              ),
            ),
            OutlinedButton(
              onPressed: _busy || _checkin == null ? null : () => _pick(false),
              child: Text(
                _checkout == null
                    ? 'Pilih check-out baru'
                    : 'Check-out ${formatTanggalPendek(_checkout!)}',
              ),
            ),
          ],
          if (_message case final message?)
            Padding(
              padding: const EdgeInsets.symmetric(vertical: 8),
              child: Semantics(liveRegion: true, child: Text(message)),
            ),
          if (_offer case final offer?) _OfferDetails(offer),
        ],
      ),
      actions: [
        TextButton(
          onPressed: _busy ? null : () => Navigator.of(context).pop(),
          child: const Text('Kembali'),
        ),
        FilledButton(
          onPressed: _busy || _checkout == null ? null : _submit,
          child: Text(
            _offer == null
                ? 'Periksa tanggal dan tarif'
                : widget.request == null
                ? 'Kirim pengajuan'
                : 'Setujui harga baru',
          ),
        ),
      ],
    ),
  );
}
