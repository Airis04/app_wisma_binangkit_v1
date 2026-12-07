import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:image_picker/image_picker.dart';

import '../../../shared/api/api_exception.dart';
import '../../../shared/utils/format.dart';
import '../data/layanan_repository.dart';
import 'activity_avatar.dart';

class LoyaltyPage extends ConsumerWidget {
  const LoyaltyPage({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) => Scaffold(
    appBar: AppBar(title: const Text('Loyalitas dan kupon')),
    body: ref
        .watch(loyaltyAccountProvider)
        .when(
          loading: () => const Center(child: CircularProgressIndicator()),
          error: (_, _) => _Retry(() => ref.invalidate(loyaltyAccountProvider)),
          data: (data) => RefreshIndicator(
            onRefresh: () => ref.refresh(loyaltyAccountProvider.future),
            child: ListView(
              physics: const AlwaysScrollableScrollPhysics(),
              padding: const EdgeInsets.all(16),
              children: [
                Text(
                  '${data.completed} masa inap selesai',
                  style: Theme.of(context).textTheme.titleLarge,
                ),
                Text(
                  data.threshold == null
                      ? 'Kebijakan kupon belum dikonfigurasi.'
                      : '${data.progress ?? 0} dari ${data.threshold} menuju kupon ${data.reward}%.',
                ),
                const SizedBox(height: 16),
                Text(
                  'Kupon tersedia',
                  style: Theme.of(context).textTheme.titleMedium,
                ),
                if (data.available.isEmpty)
                  const Text('Belum ada kupon yang bisa digunakan.'),
                for (final coupon in data.available)
                  ListTile(
                    leading: const Icon(Icons.local_offer_outlined),
                    title: Text('Potongan ${coupon.percent}%'),
                    subtitle: Text(
                      'Berlaku sampai ${formatTenggatPembayaran(coupon.expiresAt)}',
                    ),
                  ),
              ],
            ),
          ),
        ),
  );
}

class TicketPage extends ConsumerStatefulWidget {
  const TicketPage({required this.reservation, super.key});
  final String reservation;

  @override
  ConsumerState<TicketPage> createState() => _TicketPageState();
}

class _TicketPageState extends ConsumerState<TicketPage> {
  final _subject = TextEditingController(), _body = TextEditingController();
  final _form = GlobalKey<FormState>();
  XFile? _file;
  bool _sending = false;
  String? _error;
  String _key = newGuestRequestKey();

  @override
  void dispose() {
    _subject.dispose();
    _body.dispose();
    super.dispose();
  }

  void _newKey() {
    _key = newGuestRequestKey();
  }

  Future<void> _pick() async {
    try {
      final file = await ImagePicker().pickImage(
        source: ImageSource.gallery,
        imageQuality: 80,
        maxWidth: 1280,
      );
      if (!mounted || file == null) return;
      setState(() {
        _newKey();
        _file = file;
      });
    } catch (_) {
      if (mounted) setState(() => _error = 'Lampiran tidak dapat dipilih.');
    }
  }

  Future<void> _send(bool isNew) async {
    if (_sending || !_form.currentState!.validate()) return;
    setState(() {
      _sending = true;
      _error = null;
    });
    try {
      await ref
          .read(layananRepositoryProvider)
          .send(
            reservation: widget.reservation,
            key: _key,
            body: _body.text.trim(),
            subject: isNew ? _subject.text.trim() : null,
            attachment: _file?.path,
          );
      if (!mounted) return;
      _body.clear();
      _subject.clear();
      setState(() {
        _file = null;
        _newKey();
      });
      ref.invalidate(guestTicketProvider(widget.reservation));
    } catch (error) {
      final api = error is DioException ? error.error : error;
      if (mounted) {
        setState(
          () => _error = api is ApiException
              ? api.message
              : 'Pesan belum terkirim. Coba lagi.',
        );
      }
    } finally {
      if (mounted) setState(() => _sending = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final provider = guestTicketProvider(widget.reservation);
    return Scaffold(
      appBar: AppBar(title: const Text('Percakapan aduan')),
      body: SafeArea(
        top: false,
        child: ref
            .watch(provider)
            .when(
              loading: () => const Center(
                child: CircularProgressIndicator(
                  semanticsLabel: 'Memuat percakapan',
                ),
              ),
              error: (_, _) => _Retry(() => ref.invalidate(provider)),
              data: (ticket) {
                if (ticket == null) {
                  return RefreshIndicator(
                    onRefresh: () => ref.refresh(provider.future),
                    child: ListView(
                      padding: const EdgeInsets.all(16),
                      physics: const AlwaysScrollableScrollPhysics(),
                      children: [
                        Text(
                          'Aduan baru',
                          style: Theme.of(context).textTheme.titleLarge,
                        ),
                        Text('Pesanan ${widget.reservation}'),
                        const SizedBox(height: 12),
                        const Text(
                          'Jelaskan kendalanya. Pengelola akan membalas di percakapan ini.',
                        ),
                        const SizedBox(height: 16),
                        _composer(isNew: true),
                      ],
                    ),
                  );
                }

                final theme = Theme.of(context);
                final scheme = theme.colorScheme;
                final resolved = ticket['status'] == 'RESOLVED';
                final messages = (ticket['messages'] as List)
                    .cast<Map<String, dynamic>>();
                return LayoutBuilder(
                  builder: (context, constraints) => Column(
                    children: [
                      Expanded(
                        child: RefreshIndicator(
                          onRefresh: () => ref.refresh(provider.future),
                          child: ListView.builder(
                            reverse: true,
                            physics: const AlwaysScrollableScrollPhysics(),
                            padding: const EdgeInsets.all(16),
                            itemCount: messages.length + 1,
                            itemBuilder: (context, index) {
                              if (index == messages.length) {
                                final status =
                                    const {
                                      'OPEN': 'Terbuka',
                                      'IN_PROGRESS': 'Ditangani pengelola',
                                      'RESOLVED': 'Selesai',
                                    }[ticket['status']] ??
                                    'Aduan';
                                return Padding(
                                  padding: const EdgeInsets.only(bottom: 14),
                                  child: Column(
                                    crossAxisAlignment:
                                        CrossAxisAlignment.start,
                                    children: [
                                      Text(
                                        ticket['subject'] as String,
                                        style: theme.textTheme.titleLarge,
                                      ),
                                      Text(
                                        'Pesanan ${widget.reservation} · $status',
                                        style: TextStyle(
                                          color: scheme.onSurfaceVariant,
                                        ),
                                      ),
                                      if (ticket['resolution']
                                          case final String text when resolved)
                                        Padding(
                                          padding: const EdgeInsets.only(
                                            top: 8,
                                          ),
                                          child: Text('Penyelesaian: $text'),
                                        ),
                                    ],
                                  ),
                                );
                              }
                              final message =
                                  messages[messages.length - 1 - index];
                              return _MessageBubble(
                                key: ValueKey(message['id']),
                                message: message,
                                onAttachment: message['attachment'] == null
                                    ? null
                                    : () => showDialog<void>(
                                        context: context,
                                        builder: (_) => _Attachment(
                                          message['id'] as String,
                                        ),
                                      ),
                              );
                            },
                          ),
                        ),
                      ),
                      if (!resolved)
                        Material(
                          color: scheme.surfaceContainerLowest,
                          child: ConstrainedBox(
                            constraints: BoxConstraints(
                              maxHeight: constraints.maxHeight * 0.6,
                            ),
                            child: SingleChildScrollView(
                              padding: const EdgeInsets.fromLTRB(12, 8, 12, 12),
                              child: _composer(isNew: false),
                            ),
                          ),
                        )
                      else
                        ColoredBox(
                          color: scheme.surfaceContainerLow,
                          child: Padding(
                            padding: const EdgeInsets.all(12),
                            child: Text(
                              'Percakapan ditutup oleh pengelola.',
                              style: TextStyle(color: scheme.onSurfaceVariant),
                            ),
                          ),
                        ),
                    ],
                  ),
                );
              },
            ),
      ),
    );
  }

  Widget _composer({required bool isNew}) {
    final theme = Theme.of(context);
    final body = TextFormField(
      controller: _body,
      enabled: !_sending,
      minLines: isNew ? 3 : 1,
      maxLines: isNew ? 6 : 4,
      maxLength: 2000,
      decoration: const InputDecoration(
        labelText: 'Tulis pesan',
        counterText: '',
        errorMaxLines: 3,
      ),
      validator: _validate,
      onChanged: (_) => _newKey(),
    );
    return Form(
      key: _form,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          if (isNew) ...[
            TextFormField(
              controller: _subject,
              enabled: !_sending,
              maxLength: 100,
              decoration: const InputDecoration(labelText: 'Judul aduan'),
              validator: _validate,
              onChanged: (_) => _newKey(),
            ),
            const SizedBox(height: 8),
          ],
          if (_file case final file?)
            ListTile(
              contentPadding: EdgeInsets.zero,
              leading: const Icon(Icons.image_outlined),
              title: Text(file.name),
              trailing: IconButton(
                tooltip: 'Hapus lampiran',
                onPressed: _sending
                    ? null
                    : () => setState(() {
                        _file = null;
                        _newKey();
                      }),
                icon: const Icon(Icons.close),
              ),
            ),
          if (_error case final message?)
            Padding(
              padding: const EdgeInsets.only(bottom: 8),
              child: Semantics(
                liveRegion: true,
                child: Text(
                  message,
                  style: TextStyle(color: theme.colorScheme.error),
                ),
              ),
            ),
          if (isNew) ...[
            body,
            const SizedBox(height: 8),
            OutlinedButton.icon(
              onPressed: _sending ? null : _pick,
              icon: const Icon(Icons.attach_file),
              label: const Text('Tambahkan gambar'),
            ),
            const SizedBox(height: 8),
            FilledButton(
              onPressed: _sending ? null : () => _send(true),
              child: Text(_sending ? 'Mengirim…' : 'Kirim aduan'),
            ),
          ] else
            Row(
              crossAxisAlignment: CrossAxisAlignment.center,
              children: [
                IconButton(
                  tooltip: 'Tambahkan gambar',
                  onPressed: _sending ? null : _pick,
                  icon: const Icon(Icons.attach_file),
                ),
                Expanded(child: body),
                const SizedBox(width: 8),
                IconButton.filled(
                  tooltip: 'Kirim pesan',
                  onPressed: _sending ? null : () => _send(false),
                  icon: _sending
                      ? const SizedBox.square(
                          dimension: 20,
                          child: CircularProgressIndicator(
                            strokeWidth: 2,
                            semanticsLabel: 'Mengirim pesan',
                          ),
                        )
                      : const Icon(Icons.send_outlined),
                ),
              ],
            ),
        ],
      ),
    );
  }

  String? _validate(String? value) =>
      (value?.trim().length ?? 0) < 3 ? 'Isi minimal 3 karakter.' : null;
}

class _MessageBubble extends StatelessWidget {
  const _MessageBubble({
    required this.message,
    required this.onAttachment,
    super.key,
  });

  final Map<String, dynamic> message;
  final VoidCallback? onAttachment;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final scheme = theme.colorScheme;
    final fromAdmin = message['from_admin'] == true;
    final sender = message['sender'] as Map<String, dynamic>?;
    final adminName = sender?['name'] as String?;
    final name = fromAdmin ? (adminName ?? 'Pengelola') : 'Anda';
    final bodyColor = fromAdmin ? scheme.onSurface : scheme.onPrimaryContainer;
    return Padding(
      padding: const EdgeInsets.only(bottom: 10),
      child: LayoutBuilder(
        builder: (context, constraints) => Row(
          mainAxisAlignment: fromAdmin
              ? MainAxisAlignment.start
              : MainAxisAlignment.end,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            if (fromAdmin) ...[
              ActivityAvatar(
                name: name,
                photo: sender?['avatar'] as String?,
                size: 30,
              ),
              const SizedBox(width: 8),
            ],
            Flexible(
              child: ConstrainedBox(
                constraints: BoxConstraints(
                  maxWidth: constraints.maxWidth * 0.82,
                ),
                child: DecoratedBox(
                  decoration: BoxDecoration(
                    color: fromAdmin
                        ? scheme.surfaceContainerLowest
                        : scheme.primaryContainer,
                    border: Border.all(color: scheme.outlineVariant),
                    borderRadius: BorderRadius.circular(14),
                  ),
                  child: Padding(
                    padding: const EdgeInsets.all(12),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          name,
                          style: theme.textTheme.labelLarge?.copyWith(
                            color: bodyColor,
                          ),
                        ),
                        const SizedBox(height: 4),
                        Text(
                          message['body'] as String,
                          style: TextStyle(color: bodyColor),
                        ),
                        if (onAttachment != null)
                          TextButton.icon(
                            onPressed: onAttachment,
                            icon: const Icon(Icons.attach_file),
                            label: const Text('Lihat lampiran'),
                          ),
                        const SizedBox(height: 4),
                        Text(
                          formatTenggatPembayaran(
                            DateTime.parse(message['created_at'] as String),
                          ),
                          style: theme.textTheme.labelSmall?.copyWith(
                            color: scheme.onSurfaceVariant,
                          ),
                        ),
                      ],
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

class _Attachment extends ConsumerWidget {
  const _Attachment(this.id);
  final String id;

  @override
  Widget build(BuildContext context, WidgetRef ref) => AlertDialog(
    title: const Text('Lampiran aduan'),
    content: ref
        .watch(guestAttachmentProvider(id))
        .when(
          loading: () => const SizedBox(
            height: 100,
            child: Center(child: CircularProgressIndicator()),
          ),
          error: (_, _) => const Text('Lampiran tidak dapat dibuka.'),
          data: (bytes) => Image.memory(
            bytes,
            fit: BoxFit.contain,
            semanticLabel: 'Gambar lampiran aduan',
          ),
        ),
    actions: [
      TextButton(
        onPressed: () => Navigator.of(context).pop(),
        child: const Text('Tutup'),
      ),
    ],
  );
}

class _Retry extends StatelessWidget {
  const _Retry(this.retry);
  final VoidCallback retry;

  @override
  Widget build(BuildContext context) => Center(
    child: OutlinedButton(onPressed: retry, child: const Text('Muat ulang')),
  );
}
