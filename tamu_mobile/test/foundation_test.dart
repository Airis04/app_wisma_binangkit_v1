import 'dart:convert';
import 'dart:typed_data';
import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:tamu_mobile/features/auth/data/auth_repository.dart';
import 'package:tamu_mobile/features/auth/presentation/forgot_password_page.dart';
import 'package:tamu_mobile/features/reservasi/data/reservation_repository.dart';
import 'package:tamu_mobile/shared/api/dio_client.dart';
import 'package:tamu_mobile/shared/auth/token_storage.dart';

class MemoryStorage extends TokenStorage {
  MemoryStorage() : super(const FlutterSecureStorage());
  @override
  Future<String?> readToken() async => 'test-session';
}

class StubAdapter implements HttpClientAdapter {
  final requests = <RequestOptions>[];
  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<Uint8List>? requestStream,
    Future<void>? cancelFuture,
  ) async {
    requests.add(options);
    if (options.path.endsWith('/bukti-bayar')) {
      return ResponseBody.fromBytes(
        [1, 2, 3],
        200,
        headers: {
          Headers.contentTypeHeader: ['image/webp'],
        },
      );
    }
    final data = options.path.endsWith('/forgot-password')
        ? {'challenge_id': 'challenge-test'}
        : {'message': 'Kata sandi diperbarui'};
    return ResponseBody.fromString(
      jsonEncode({'ok': true, 'data': data}),
      200,
      headers: {
        Headers.contentTypeHeader: ['application/json'],
      },
    );
  }

  @override
  void close({bool force = false}) {}
}

void main() {
  late Dio dio;
  late StubAdapter adapter;
  late AuthRepository repository;
  setUp(() {
    final storage = MemoryStorage();
    dio = buildDioClient(storage);
    adapter = StubAdapter();
    dio.httpClientAdapter = adapter;
    repository = AuthRepository(dio: dio, tokenStorage: storage);
  });
  test(
    'Permintaan kode tidak mengirim password; penyelesaian wajib memakai challenge dan kode',
    () async {
      final id = await repository.requestPasswordReset('Tamu@Example.test');
      expect(adapter.requests.single.data, {'email': 'tamu@example.test'});
      await repository.resetPassword(
        challengeId: id,
        code: '123456',
        passwordBaru: 'test-only-password',
      );
      expect(adapter.requests.last.path, '/mobile/auth/reset-password');
      expect(adapter.requests.last.data['challenge_id'], id);
      expect(adapter.requests.last.data['code'], '123456');
    },
  );
  test(
    'Gambar bukti privat menggunakan Authorization dan respons bytes',
    () async {
      final bytes = await ReservationRepository(dio).fetchProof('RES-000001');
      expect(bytes, [1, 2, 3]);
      expect(
        adapter.requests.single.headers['Authorization'],
        'Bearer test-session',
      );
      expect(adapter.requests.single.responseType, ResponseType.bytes);
    },
  );
  testWidgets(
    'Form reset menampilkan kode dan password setelah permintaan verifikasi',
    (tester) async {
      await tester.pumpWidget(
        ProviderScope(
          overrides: [authRepositoryProvider.overrideWithValue(repository)],
          child: const MaterialApp(home: ForgotPasswordPage()),
        ),
      );
      expect(
        find.widgetWithText(TextFormField, 'Kata Sandi Baru'),
        findsNothing,
      );
      await tester.enterText(
        find.byType(TextFormField).first,
        'tamu@example.test',
      );
      await tester.tap(find.text('Kirim Kode Verifikasi'));
      await tester.pumpAndSettle();
      expect(
        find.widgetWithText(TextFormField, 'Kode Verifikasi'),
        findsOneWidget,
      );
      expect(
        find.widgetWithText(TextFormField, 'Kata Sandi Baru'),
        findsOneWidget,
      );
    },
  );
}
