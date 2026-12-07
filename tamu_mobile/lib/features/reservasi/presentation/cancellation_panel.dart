import 'dart:math';

import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../config/theme.dart';
import '../../../shared/api/api_exception.dart';
import '../../../shared/utils/format.dart';
import '../../../shared/widgets/status_label.dart';
import '../data/reservation_cancellation.dart';
import '../data/reservation_repository.dart';

class CancellationPanel extends ConsumerWidget {
  const CancellationPanel({required this.order, super.key});

  final ReservationMobile order;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final info = order.cancellation;
    if (info == null) return const SizedBox.shrink();
    final request = info.request;
    final theme = Theme.of(context);
    return Padding(
      padding: const EdgeInsets.only(top: 12),
      child: Card(
        child: Padding(
          padding: const EdgeInsets.all(16),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text('Pembatalan dan refund', style: theme.textTheme.titleMedium),
              if (request != null) ...[
                const SizedBox(height: 8),
                StatusLabel(
                  text: request.label,
                  icon: request.status == 'PENDING'
                      ? Icons.schedule_outlined
                      : Icons.info_outline,
                  tone: request.refundCompletedAt != null
                      ? StatusTone.positive
                      : request.status == 'REJECTED' ||
                            request.label == 'Refund gagal'
                      ? StatusTone.negative
                      : StatusTone.attention,
                ),
                const SizedBox(height: 8),
                Text(
                  request.refundAmount == null
                      ? 'Estimasi refund ${formatRupiah(request.estimate)}'
                      : 'Nominal refund ${formatRupiah(request.refundAmount!)}',
                ),
                if (request.refundAccountLast4 case final last4?)
                  Text('Rekening tujuan berakhiran $last4'),
                if (request.refundCompletedAt case final completed?)
                  Text('Dicatat selesai ${formatTenggatPembayaran(completed)}'),
                if (request.status == 'REJECTED' &&
                    request.decisionReason != null)
                  Text('Alasan penolakan: ${request.decisionReason}'),
                if (request.status == 'PENDING')
                  const Text(
                    'Pesanan tetap aktif sampai pembatalan disetujui.',
                  ),
              ],
              if (info.eligible) ...[
                const SizedBox(height: 12),
                OutlinedButton(
                  onPressed: () async {
                    final result = await Navigator.of(context).push(
                      MaterialPageRoute<CancellationInfo>(
                        builder: (_) =>
                            _CancellationPage(order: order, info: info),
                      ),
                    );
                    if (!context.mounted || result == null) return;
                    ScaffoldMessenger.of(context).showSnackBar(
                      SnackBar(
                        content: Text(
                          result.request?.label ??
                              'Pengajuan pembatalan dikirim.',
                        ),
                      ),
                    );
                    ref.invalidate(
                      reservationDetailProvider(order.idReservasi),
                    );
                    ref.invalidate(myReservationsProvider);
                  },
                  child: const Text('Ajukan Pembatalan'),
                ),
              ] else if (info.reason != null) ...[
                const SizedBox(height: 6),
                Text(info.reason!),
                if (info.reasonCode == 'EARLY_RULE_MISSING' &&
                    info.opensAt != null)
                  Text(
                    'Periode pembatalan mendadak berlaku setelah '
                    '${formatTenggatPembayaran(info.opensAt!)}.',
                  ),
                if (info.reasonCode == 'LOAD_FAILED')
                  TextButton.icon(
                    onPressed: () => ref.invalidate(
                      reservationDetailProvider(order.idReservasi),
                    ),
                    icon: const Icon(Icons.refresh),
                    label: const Text('Muat ulang informasi pembatalan'),
                  )
                else if (info.checkinAt case final checkin?)
                  Text('Check-in ${formatTenggatPembayaran(checkin)}'),
              ],
            ],
          ),
        ),
      ),
    );
  }
}

class _CancellationPage extends ConsumerStatefulWidget {
  const _CancellationPage({required this.order, required this.info});

  final ReservationMobile order;
  final CancellationInfo info;

  @override
  ConsumerState<_CancellationPage> createState() => _CancellationPageState();
}

class _CancellationPageState extends ConsumerState<_CancellationPage> {
  final _form = GlobalKey<FormState>();
  final _scroll = ScrollController();
  final _reason = TextEditingController();
  final _bank = TextEditingController();
  final _account = TextEditingController();
  final _holder = TextEditingController();
  late CancellationInfo _info = widget.info;
  bool _sending = false;
  String? _error;
  String? _updatedEstimateMessage;
  (String, int, String?, String?, String?)? _submitted;
  String? _key;

  @override
  void dispose() {
    _scroll.dispose();
    _reason.dispose();
    _bank.dispose();
    _account.dispose();
    _holder.dispose();
    super.dispose();
  }

  String _digits(String value) => value.replaceAll(RegExp(r'[\s-]'), '');

  String? _accountValidator(String? value) =>
      RegExp(r'^[0-9]{6,24}$').hasMatch(_digits(value ?? ''))
      ? null
      : 'Masukkan nomor rekening 6–24 digit.';

  String? _nameValidator(String? value, String field) =>
      (value?.trim().length ?? 0) < 2 ? 'Isi $field sesuai rekening.' : null;

  Future<void> _submit() async {
    final estimate = _info.estimate;
    final form = _form.currentState;
    if (_sending || estimate == null || !_info.eligible || form == null) return;
    final invalid = form.validateGranularly();
    if (invalid.isNotEmpty) {
      WidgetsBinding.instance.addPostFrameCallback((_) {
        final field = invalid.first;
        if (!mounted || !field.mounted) return;
        Scrollable.ensureVisible(field.context, alignment: 0.25);
      });
      return;
    }

    final reason = _reason.text.trim();
    final destination = estimate > 0
        ? RefundDestination(
            bankName: _bank.text.trim(),
            accountNumber: _digits(_account.text),
            accountHolder: _holder.text.trim(),
          )
        : null;
    final input = (
      reason,
      estimate,
      destination?.bankName,
      destination?.accountNumber,
      destination?.accountHolder,
    );
    if (_submitted != input) {
      final random = Random.secure();
      _key = List.generate(
        16,
        (_) => random.nextInt(256).toRadixString(16).padLeft(2, '0'),
      ).join();
      _submitted = input;
    }
    FocusScope.of(context).unfocus();
    setState(() {
      _sending = true;
      _error = null;
      _updatedEstimateMessage = null;
    });
    try {
      final result = await ref
          .read(reservationRepositoryProvider)
          .submitCancellation(
            id: widget.order.idReservasi,
            reason: reason,
            key: _key!,
            expectedRefund: estimate,
            destination: destination,
          );
      if (!mounted) return;
      Navigator.of(context).pop(result);
    } catch (error) {
      if (!mounted) return;
      final api = error is DioException ? error.error : error;
      final response = error is DioException ? error.response?.data : null;
      final fresh = response is Map ? response['data'] : null;
      if (api is ApiException &&
          api.code == 'CANCELLATION_ESTIMATE_CHANGED' &&
          fresh is Map<String, dynamic>) {
        setState(() {
          _info = CancellationInfo.fromJson(fresh);
          _updatedEstimateMessage = api.message;
        });
        if (_scroll.hasClients) _scroll.jumpTo(0);
      } else {
        setState(() {
          _error = api is ApiException
              ? api.message
              : 'Pengajuan belum terkirim. Periksa koneksi lalu coba lagi.';
        });
      }
    } finally {
      if (mounted) setState(() => _sending = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final scheme = theme.colorScheme;
    final order = widget.order;
    final info = _info;
    return PopScope(
      canPop: !_sending,
      child: Scaffold(
        appBar: AppBar(title: const Text('Ajukan pembatalan')),
        body: SafeArea(
          top: false,
          child: Align(
            alignment: Alignment.topCenter,
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 560),
              child: SingleChildScrollView(
                controller: _scroll,
                padding: const EdgeInsets.all(AppSpacing.page),
                child: Form(
                  key: _form,
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      if (_updatedEstimateMessage case final message?) ...[
                        Semantics(
                          liveRegion: true,
                          child: Text(
                            message,
                            style: theme.textTheme.bodyMedium?.copyWith(
                              color: AppColors.onAttentionContainer,
                              fontWeight: FontWeight.w600,
                            ),
                          ),
                        ),
                        const SizedBox(height: 12),
                      ],
                      Card(
                        color: scheme.surfaceContainerLow,
                        child: Padding(
                          padding: const EdgeInsets.all(16),
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              if (order.namaUnit case final name?)
                                Text(name, style: theme.textTheme.titleMedium),
                              Text('Pesanan ${order.idReservasi}'),
                              Text(
                                '${formatTanggalPendek(order.tglCheckin)} – ${formatTanggalPendek(order.tglCheckout)}',
                                style: TextStyle(
                                  color: scheme.onSurfaceVariant,
                                ),
                              ),
                              const Divider(height: 24),
                              if (info.estimate case final estimate?)
                                Text(
                                  'Estimasi refund ${formatRupiah(estimate)}${info.testPolicy ? ' (aturan uji)' : ''}',
                                  style: theme.textTheme.titleMedium?.copyWith(
                                    color: scheme.primary,
                                  ),
                                ),
                              if (info.amountPaid case final paid?)
                                Text('Dibayar ${formatRupiah(paid)}'),
                              if (info.checkinAt case final checkin?)
                                Text(
                                  'Ajukan sebelum ${formatTenggatPembayaran(checkin)}',
                                ),
                            ],
                          ),
                        ),
                      ),
                      const SizedBox(height: 12),
                      const Text(
                        'Pesanan tetap aktif sampai pembatalan disetujui.',
                      ),
                      if (!info.eligible && info.reason != null)
                        Text(
                          info.reason!,
                          style: TextStyle(color: scheme.error),
                        ),
                      const SizedBox(height: 20),
                      TextFormField(
                        controller: _reason,
                        enabled: !_sending,
                        textCapitalization: TextCapitalization.sentences,
                        decoration: const InputDecoration(
                          labelText: 'Alasan pembatalan',
                        ),
                        minLines: 2,
                        maxLines: 5,
                        maxLength: 500,
                        validator: (value) => (value?.trim().length ?? 0) < 3
                            ? 'Isi alasan minimal 3 karakter.'
                            : null,
                      ),
                      if ((info.estimate ?? 0) > 0) ...[
                        const SizedBox(height: AppSpacing.section),
                        Text(
                          'Rekening tujuan refund',
                          style: theme.textTheme.titleMedium,
                        ),
                        const SizedBox(height: 4),
                        Text(
                          'Isi rekening yang akan menerima pengembalian dana jika pengajuan disetujui.',
                          style: TextStyle(color: scheme.onSurfaceVariant),
                        ),
                        const SizedBox(height: 12),
                        TextFormField(
                          controller: _bank,
                          enabled: !_sending,
                          textCapitalization: TextCapitalization.words,
                          textInputAction: TextInputAction.next,
                          maxLength: 60,
                          decoration: const InputDecoration(
                            labelText: 'Nama bank',
                            hintText: 'Contoh BCA',
                            counterText: '',
                          ),
                          validator: (value) =>
                              _nameValidator(value, 'nama bank'),
                        ),
                        const SizedBox(height: 12),
                        TextFormField(
                          controller: _account,
                          enabled: !_sending,
                          keyboardType: TextInputType.number,
                          textInputAction: TextInputAction.next,
                          enableSuggestions: false,
                          maxLength: 48,
                          decoration: const InputDecoration(
                            labelText: 'Nomor rekening',
                            counterText: '',
                          ),
                          validator: _accountValidator,
                        ),
                        const SizedBox(height: 12),
                        TextFormField(
                          controller: _holder,
                          enabled: !_sending,
                          textCapitalization: TextCapitalization.words,
                          textInputAction: TextInputAction.done,
                          maxLength: 100,
                          decoration: const InputDecoration(
                            labelText: 'Nama pemilik rekening',
                            counterText: '',
                          ),
                          validator: (value) =>
                              _nameValidator(value, 'nama pemilik'),
                        ),
                      ] else if (info.estimate == 0)
                        Text(
                          'Pembatalan dapat diajukan dengan pengembalian Rp 0 sesuai kebijakan.',
                          style: TextStyle(color: scheme.onSurfaceVariant),
                        ),
                      if (_error case final message?) ...[
                        const SizedBox(height: 16),
                        Semantics(
                          liveRegion: true,
                          child: Text(
                            message,
                            style: TextStyle(color: scheme.error),
                          ),
                        ),
                      ],
                      const SizedBox(height: 20),
                      FilledButton(
                        onPressed: _sending || !info.eligible ? null : _submit,
                        child: Text(
                          _sending
                              ? 'Mengirim…'
                              : _error == null
                              ? 'Kirim pengajuan'
                              : 'Coba lagi',
                        ),
                      ),
                    ],
                  ),
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}
