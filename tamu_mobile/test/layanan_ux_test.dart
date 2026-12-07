import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:intl/date_symbol_data_local.dart';
import 'package:tamu_mobile/config/theme.dart';
import 'package:tamu_mobile/features/layanan/data/layanan_repository.dart';
import 'package:tamu_mobile/features/layanan/presentation/guest_notices_page.dart';
import 'package:tamu_mobile/features/layanan/presentation/layanan_pages.dart';

const orderId = 'RES-900001';

class _Layanan extends LayananRepository {
  _Layanan() : super(Dio());
  bool seen = false;
  bool failSend = true;
  final List<String> requestKeys = [];

  Future<GuestNoticeInbox> inbox() async => GuestNoticeInbox([
    GuestNotice({
      'id': '1',
      'title': 'Pengelola membalas aduan Anda',
      'target': 'TICKET',
      'reservation_id': orderId,
      'created_at': '2026-12-04T06:00:00Z',
      'read_at': seen ? '2026-12-04T06:10:00Z' : null,
      'sender': {'name': 'Rani', 'avatar': null, 'kind': 'ADMIN'},
    }),
  ], seen ? 0 : 1);

  @override
  Future<void> readNotice(String id) async {
    expect(id, '1');
    seen = true;
  }

  @override
  Future<void> send({
    required String reservation,
    required String body,
    required String key,
    String? subject,
    String? attachment,
  }) async {
    expect(reservation, orderId);
    expect(body, 'Terima kasih');
    requestKeys.add(key);
    if (failSend) throw StateError('Jaringan terputus');
  }
}

void main() {
  setUpAll(() => initializeDateFormatting('id_ID'));
  testWidgets('Lonceng membuka aktivitas dan aduan pada ID pesanan yang sama', (
    tester,
  ) async {
    final repository = _Layanan();
    final router = GoRouter(
      routes: [
        GoRoute(
          path: '/',
          builder: (_, _) =>
              Scaffold(appBar: AppBar(actions: const [GuestNoticeButton()])),
        ),
        GoRoute(path: '/notifikasi', builder: (_, _) => const NoticePage()),
        GoRoute(
          path: '/riwayat/:id/aduan',
          builder: (_, state) =>
              Scaffold(body: Text('Aduan ${state.pathParameters['id']}')),
        ),
      ],
    );
    addTearDown(router.dispose);
    await tester.binding.setSurfaceSize(const Size(320, 660));
    addTearDown(() => tester.binding.setSurfaceSize(null));
    tester.platformDispatcher.textScaleFactorTestValue = 2;
    addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
    await tester.pumpWidget(
      ProviderScope(
        overrides: [
          layananRepositoryProvider.overrideWithValue(repository),
          guestNoticesProvider.overrideWith((_) => repository.inbox()),
        ],
        child: MaterialApp.router(theme: buildAppTheme(), routerConfig: router),
      ),
    );
    await tester.pumpAndSettle();
    await tester.tap(find.byTooltip('Notifikasi, 1 belum dibaca'));
    await tester.pumpAndSettle();
    expect(find.text('Rani · Pengelola'), findsOneWidget);
    expect(find.text('Belum dibaca'), findsOneWidget);
    expect(tester.takeException(), isNull);
    await tester.tap(find.text('Pengelola membalas aduan Anda'));
    await tester.pumpAndSettle();
    expect(repository.seen, isTrue);
    expect(find.text('Aduan $orderId'), findsOneWidget);
    await tester.binding.handlePopRoute();
    await tester.pumpAndSettle();
    expect(find.text('Belum dibaca'), findsNothing);
  });

  testWidgets(
    'Percakapan 320 dp dan teks 200% mempertahankan draf serta kunci kirim ulang',
    (tester) async {
      final repository = _Layanan();
      await tester.binding.setSurfaceSize(const Size(320, 660));
      addTearDown(() => tester.binding.setSurfaceSize(null));
      tester.platformDispatcher.textScaleFactorTestValue = 2;
      addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
      await tester.pumpWidget(
        ProviderScope(
          overrides: [
            layananRepositoryProvider.overrideWithValue(repository),
            guestTicketProvider(orderId).overrideWith(
              (_) async => {
                'subject': 'Aduan fasilitas kamar',
                'status': 'OPEN',
                'messages': <Map<String, dynamic>>[
                  {
                    'id': '1',
                    'from_admin': false,
                    'body': 'Mohon periksa fasilitas.',
                    'created_at': '2026-12-04T06:00:00Z',
                  },
                  {
                    'id': '2',
                    'from_admin': true,
                    'body': 'Kami akan periksa.',
                    'created_at': '2026-12-04T06:10:00Z',
                    'sender': {'name': 'Rani'},
                  },
                ],
              },
            ),
          ],
          child: MaterialApp(
            theme: buildAppTheme(),
            home: const TicketPage(reservation: orderId),
          ),
        ),
      );
      await tester.pumpAndSettle();
      expect(find.text('Rani'), findsOneWidget);
      final send = find.byTooltip('Kirim pesan');
      await tester.enterText(find.byType(TextFormField), 'Terima kasih');
      await tester.tap(send);
      await tester.pumpAndSettle();
      expect(find.text('Pesan belum terkirim. Coba lagi.'), findsOneWidget);
      expect(find.text('Terima kasih'), findsOneWidget);
      expect(tester.takeException(), isNull);

      repository.failSend = false;
      await tester.tap(send);
      await tester.pumpAndSettle();
      expect(repository.requestKeys, hasLength(2));
      expect(repository.requestKeys.first, repository.requestKeys.last);
      expect(find.text('Terima kasih'), findsNothing);
      expect(tester.takeException(), isNull);
    },
  );
}
