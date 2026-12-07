import 'dart:math';
import 'dart:typed_data';

import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../../shared/api/dio_client.dart';
import '../../auth/application/auth_controller.dart';

String newGuestRequestKey() {
  final random = Random.secure();
  return List.generate(
    16,
    (_) => random.nextInt(256).toRadixString(16).padLeft(2, '0'),
  ).join();
}

class GuestCoupon {
  GuestCoupon(Map<String, dynamic> json)
    : id = json['id'] as String,
      percent = json['percent'] as int,
      expiresAt = DateTime.parse(json['expires_at'] as String);
  final String id;
  final int percent;
  final DateTime expiresAt;
}

class LoyaltyAccount {
  LoyaltyAccount(Map<String, dynamic> json)
    : completed = json['completed'] as int,
      threshold = json['threshold'] as int?,
      progress = json['progress'] as int?,
      reward = json['reward_percent'] as int?,
      available = (json['available'] as List)
          .map((row) => GuestCoupon(Map<String, dynamic>.from(row as Map)))
          .toList();
  final int completed;
  final int? threshold, reward, progress;
  final List<GuestCoupon> available;
}

class GuestNotice {
  GuestNotice(Map<String, dynamic> json)
    : id = json['id'] as String,
      title = json['title'] as String,
      reservationId = json['reservation_id'] as String?,
      target = json['target'] as String?,
      createdAt = DateTime.parse(json['created_at'] as String),
      isUnread = json['read_at'] == null,
      sender = json['sender'] as Map<String, dynamic>? ?? const {};

  final String id, title;
  final String? reservationId, target;
  final DateTime createdAt;
  final bool isUnread;
  final Map<String, dynamic> sender;
}

class GuestNoticeInbox {
  const GuestNoticeInbox(this.notices, this.unread);

  final List<GuestNotice> notices;
  final int unread;
}

class LayananRepository {
  LayananRepository(this.dio);
  final Dio dio;

  Future<LoyaltyAccount> loyalty() async {
    final response = await dio.get<Map<String, dynamic>>('/mobile/loyalty');
    return LoyaltyAccount(response.data!['data'] as Map<String, dynamic>);
  }

  Future<GuestNoticeInbox> notices() async {
    final response = await dio.get<Map<String, dynamic>>('/mobile/notices');
    final notices = (response.data!['data'] as List)
        .cast<Map<String, dynamic>>()
        .map(GuestNotice.new)
        .toList(growable: false);
    final unread = int.tryParse(
      response.headers.value('x-notice-unread') ?? '',
    );
    return GuestNoticeInbox(
      notices,
      unread ?? notices.where((notice) => notice.isUnread).length,
    );
  }

  Future<void> readNotice(String id) =>
      dio.post('/mobile/notices', data: {'id': id});

  Future<Map<String, dynamic>?> ticket(String id) async {
    final response = await dio.get<Map<String, dynamic>>(
      '/mobile/reservations/$id/ticket',
    );
    return (response.data!['data'] as Map)['ticket'] as Map<String, dynamic>?;
  }

  Future<void> send({
    required String reservation,
    required String body,
    required String key,
    String? subject,
    String? attachment,
  }) async {
    await dio.post(
      '/mobile/reservations/$reservation/ticket',
      options: Options(headers: {'Idempotency-Key': key}),
      data: FormData.fromMap({
        'body': body,
        if (subject != null) 'subject': subject,
        if (attachment != null)
          'attachment': await MultipartFile.fromFile(attachment),
      }),
    );
  }

  Future<Uint8List> attachment(String id) async {
    final response = await dio.get<List<int>>(
      '/tickets/attachments/$id',
      options: Options(responseType: ResponseType.bytes),
    );
    return Uint8List.fromList(response.data!);
  }
}

final layananRepositoryProvider = Provider<LayananRepository>(
  (ref) => LayananRepository(ref.watch(dioClientProvider)),
);
final loyaltyAccountProvider = FutureProvider.autoDispose<LoyaltyAccount>((
  ref,
) {
  ref.watch(authControllerProvider.select((state) => state.user?.idUser));
  return ref.watch(layananRepositoryProvider).loyalty();
});
final guestNoticesProvider = FutureProvider.autoDispose<GuestNoticeInbox>((
  ref,
) {
  final account = ref.watch(
    authControllerProvider.select((state) => state.user?.idUser),
  );
  if (account == null) return const GuestNoticeInbox([], 0);
  return ref.watch(layananRepositoryProvider).notices();
});
final guestTicketProvider = FutureProvider.autoDispose
    .family<Map<String, dynamic>?, String>((ref, id) {
      ref.watch(authControllerProvider.select((state) => state.user?.idUser));
      return ref.watch(layananRepositoryProvider).ticket(id);
    });
final guestAttachmentProvider = FutureProvider.autoDispose
    .family<Uint8List, String>((ref, id) {
      ref.watch(authControllerProvider.select((state) => state.user?.idUser));
      return ref.watch(layananRepositoryProvider).attachment(id);
    });
