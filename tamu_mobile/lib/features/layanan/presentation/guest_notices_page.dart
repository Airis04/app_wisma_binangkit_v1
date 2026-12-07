import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../config/theme.dart';
import '../../../shared/utils/format.dart';
import '../data/layanan_repository.dart';
import 'activity_avatar.dart';

class GuestNoticeButton extends ConsumerWidget {
  const GuestNoticeButton({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final unread = ref.watch(guestNoticesProvider).valueOrNull?.unread ?? 0;
    return IconButton(
      tooltip: unread > 0 ? 'Notifikasi, $unread belum dibaca' : 'Notifikasi',
      onPressed: () => context.push('/notifikasi'),
      icon: Badge(
        isLabelVisible: unread > 0,
        label: Text(unread > 99 ? '99+' : '$unread'),
        child: const Icon(Icons.notifications_none),
      ),
    );
  }
}

class NoticePage extends ConsumerStatefulWidget {
  const NoticePage({super.key});

  @override
  ConsumerState<NoticePage> createState() => _NoticePageState();
}

class _NoticePageState extends ConsumerState<NoticePage> {
  bool _opening = false;

  Future<void> _open(GuestNotice notice) async {
    if (_opening) return;
    _opening = true;
    try {
      if (notice.isUnread) {
        try {
          await ref.read(layananRepositoryProvider).readNotice(notice.id);
          if (mounted) ref.invalidate(guestNoticesProvider);
        } catch (_) {
          if (mounted) {
            ScaffoldMessenger.of(context).showSnackBar(
              const SnackBar(
                content: Text('Notifikasi belum ditandai dibaca.'),
              ),
            );
          }
        }
      }
      if (!mounted) return;
      final id = notice.reservationId;
      await context.push(
        id == null
            ? '/loyalitas'
            : notice.target == 'TICKET'
            ? '/riwayat/$id/aduan'
            : '/riwayat/$id',
      );
    } finally {
      _opening = false;
    }
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final scheme = theme.colorScheme;
    return Scaffold(
      appBar: AppBar(title: const Text('Notifikasi')),
      body: SafeArea(
        top: false,
        child: ref
            .watch(guestNoticesProvider)
            .when(
              loading: () => const Center(
                child: CircularProgressIndicator(
                  semanticsLabel: 'Memuat notifikasi',
                ),
              ),
              error: (_, _) => Center(
                child: Padding(
                  padding: const EdgeInsets.all(AppSpacing.page),
                  child: Column(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      const Text('Notifikasi tidak dapat dimuat.'),
                      TextButton(
                        onPressed: () => ref.invalidate(guestNoticesProvider),
                        child: const Text('Muat ulang'),
                      ),
                    ],
                  ),
                ),
              ),
              data: (inbox) => RefreshIndicator(
                onRefresh: () => ref.refresh(guestNoticesProvider.future),
                child: ListView.separated(
                  physics: const AlwaysScrollableScrollPhysics(),
                  padding: const EdgeInsets.fromLTRB(
                    AppSpacing.page,
                    12,
                    AppSpacing.page,
                    24,
                  ),
                  itemCount: inbox.notices.length + 1,
                  separatorBuilder: (_, _) => const SizedBox(height: 8),
                  itemBuilder: (context, index) {
                    if (index == 0) {
                      return Padding(
                        padding: const EdgeInsets.only(bottom: 8),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              'Aktivitas terbaru',
                              style: theme.textTheme.titleMedium,
                            ),
                            Text(
                              inbox.notices.isEmpty
                                  ? 'Pembaruan pesanan, aduan, dan kupon akan muncul di sini.'
                                  : '${inbox.unread} belum dibaca',
                              style: TextStyle(color: scheme.onSurfaceVariant),
                            ),
                          ],
                        ),
                      );
                    }
                    final notice = inbox.notices[index - 1];
                    final kind = notice.sender['kind'];
                    final name =
                        notice.sender['name'] as String? ??
                        'Sistem Wisma Binangkit';
                    final reference = notice.reservationId;
                    return Card(
                      color: notice.isUnread
                          ? scheme.surfaceContainerLow
                          : scheme.surfaceContainerLowest,
                      clipBehavior: Clip.antiAlias,
                      child: ListTile(
                        contentPadding: const EdgeInsets.symmetric(
                          horizontal: 12,
                          vertical: 6,
                        ),
                        leading: ActivityAvatar(
                          name: name,
                          photo: notice.sender['avatar'] as String?,
                          system: kind == null || kind == 'SYSTEM',
                        ),
                        title: Text(
                          notice.title,
                          style: theme.textTheme.titleSmall,
                        ),
                        subtitle: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              kind == 'SELF'
                                  ? 'Anda'
                                  : kind == 'ADMIN'
                                  ? '$name · Pengelola'
                                  : name,
                            ),
                            if (reference != null) Text(reference),
                            Text(formatTenggatPembayaran(notice.createdAt)),
                            if (notice.isUnread)
                              Text(
                                'Belum dibaca',
                                style: theme.textTheme.labelMedium?.copyWith(
                                  color: scheme.primary,
                                ),
                              ),
                          ],
                        ),
                        trailing: const Icon(Icons.chevron_right),
                        onTap: () => _open(notice),
                      ),
                    );
                  },
                ),
              ),
            ),
      ),
    );
  }
}
