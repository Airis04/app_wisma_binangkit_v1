import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:tamu_mobile/app.dart';
import 'package:tamu_mobile/features/auth/data/auth_repository.dart';
import 'package:tamu_mobile/features/katalog/data/unit_repository.dart';
import 'package:tamu_mobile/features/reservasi/data/reservation_repository.dart';
import 'package:tamu_mobile/shared/auth/token_storage.dart';

class _SettingsRepository extends AuthRepository {
  _SettingsRepository()
    : super(
        dio: Dio(),
        tokenStorage: TokenStorage(const FlutterSecureStorage()),
      );

  MobileUser user = const MobileUser(
    idUser: 'USR-UJI',
    namaLengkap: 'Tamu Dengan Nama Panjang',
    email: 'alamat-tamu-yang-panjang@example.test',
    noTelepon: '08123456789',
    role: 'tamu',
  );

  bool rejectUpdate = false;
  int updateCount = 0;
  int logoutCount = 0;

  @override
  Future<bool> hasSeenOnboarding() async => true;

  @override
  Future<bool> hasStoredToken() async => true;

  @override
  Future<MobileUser> me() async => user;

  @override
  Future<MobileUser> updateAccount({
    required String namaLengkap,
    required String noTelepon,
    String? passwordLama,
    String? passwordBaru,
  }) async {
    updateCount++;
    if (rejectUpdate) throw StateError('Simulasi jaringan gagal');

    user = MobileUser(
      idUser: user.idUser,
      namaLengkap: namaLengkap,
      email: user.email,
      noTelepon: noTelepon,
      role: user.role,
    );
    return user;
  }

  @override
  Future<void> logout() async => logoutCount++;
}

Future<_SettingsRepository> _openSettings(WidgetTester tester) async {
  final repository = _SettingsRepository();
  await tester.pumpWidget(
    ProviderScope(
      overrides: [
        authRepositoryProvider.overrideWithValue(repository),
        unitListProvider.overrideWith((ref) async => []),
        myReservationsProvider.overrideWith((ref) async => []),
      ],
      child: const WismaBinangkitApp(),
    ),
  );
  await tester.pumpAndSettle();
  await tester.tap(find.widgetWithText(NavigationDestination, 'Pengaturan'));
  await tester.pumpAndSettle();
  return repository;
}

void main() {
  testWidgets('Pengaturan dan layar keamanan dapat dibuka pada 320 dp/200%', (
    tester,
  ) async {
    final repository = await _openSettings(tester);
    await tester.binding.setSurfaceSize(const Size(320, 660));
    addTearDown(() => tester.binding.setSurfaceSize(null));
    tester.platformDispatcher.textScaleFactorTestValue = 2;
    addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
    await tester.pumpAndSettle();

    expect(find.text(repository.user.email), findsOneWidget);
    await tester.scrollUntilVisible(find.text('Loyalitas dan kupon'), 100);
    expect(find.text('Notifikasi'), findsOneWidget);
    expect(find.text('Loyalitas dan kupon'), findsOneWidget);
    expect(find.byType(TextFormField), findsNothing);
    expect(tester.takeException(), isNull);

    final edit = find.text('Edit profil');
    await tester.ensureVisible(edit);
    await tester.tap(edit);
    await tester.pumpAndSettle();
    expect(find.text('Ganti foto profil'), findsOneWidget);
    expect(tester.takeException(), isNull);

    await tester.binding.handlePopRoute();
    await tester.pumpAndSettle();
    final password = find.text('Ganti kata sandi');
    await tester.scrollUntilVisible(password, 110);
    await Scrollable.ensureVisible(tester.element(password), alignment: 0.5);
    await tester.pumpAndSettle();
    await tester.tap(password);
    await tester.pumpAndSettle();
    expect(find.text('Kata sandi lama'), findsOneWidget);
    expect(find.text('Nama lengkap'), findsNothing);
    expect(tester.takeException(), isNull);

    await tester.binding.handlePopRoute();
    await tester.pumpAndSettle();
    final logout = find.text('Keluar dari akun');
    await tester.scrollUntilVisible(logout, 110);
    await Scrollable.ensureVisible(tester.element(logout), alignment: 0.5);
    await tester.pumpAndSettle();
    await tester.tap(logout);
    await tester.pumpAndSettle();
    expect(find.text('Keluar dari akun?'), findsOneWidget);
    await tester.tap(find.text('Batal'));
    await tester.pumpAndSettle();
    expect(repository.logoutCount, 0);
    expect(find.byType(NavigationBar), findsOneWidget);
    expect(tester.takeException(), isNull);
  });

  testWidgets(
    'Edit profil mempertahankan input saat gagal dan kembali setelah simpan',
    (tester) async {
      final repository = await _openSettings(tester);
      await tester.tap(find.text('Edit profil'));
      await tester.pumpAndSettle();
      expect(find.text('Ganti foto profil'), findsOneWidget);
      expect(find.text('Kata sandi lama'), findsNothing);
      await tester.enterText(
        find.byType(TextFormField).first,
        'Nama Profil Baru',
      );

      repository.rejectUpdate = true;
      final save = find.text('Simpan profil');
      await tester.ensureVisible(save);
      await tester.tap(save);
      await tester.pumpAndSettle();
      expect(
        find.text('Terjadi kesalahan. Silakan coba lagi.'),
        findsOneWidget,
      );
      expect(find.text('Nama Profil Baru'), findsOneWidget);

      repository.rejectUpdate = false;
      await tester.ensureVisible(save);
      await tester.tap(save);
      await tester.pumpAndSettle();
      expect(repository.updateCount, 2);
      expect(find.text('Profil berhasil disimpan.'), findsOneWidget);
      expect(find.text('Nama Profil Baru'), findsOneWidget);
      expect(find.byType(NavigationBar), findsOneWidget);
    },
  );
}
