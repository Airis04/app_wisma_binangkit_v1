import 'dart:async';
import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:intl/date_symbol_data_local.dart';
import 'package:tamu_mobile/config/theme.dart';
import 'package:tamu_mobile/features/auth/application/auth_controller.dart';
import 'package:tamu_mobile/features/auth/data/auth_repository.dart';
import 'package:tamu_mobile/features/reservasi/data/reservation_repository.dart';
import 'package:tamu_mobile/features/reservasi/data/reservation_inbox.dart';
import 'package:tamu_mobile/features/reservasi/presentation/payment_actions.dart';
import 'package:tamu_mobile/features/reservasi/presentation/reservation_refresh.dart';
import 'package:tamu_mobile/features/riwayat/presentation/detail_riwayat_page.dart';
import 'package:tamu_mobile/shared/auth/token_storage.dart';
import 'package:tamu_mobile/shared/api/api_exception.dart';

const id = 'RES-000001';
const checkout =
    'https://app.sandbox.midtrans.com/snap/v3/redirection/test-checkout';
final deadline = DateTime.now().add(const Duration(minutes: 14));
ReservationMobile order({
  PaymentInfo? payment,
  String status = 'Menunggu Pembayaran',
  DateTime? end,
}) => ReservationMobile(
  idReservasi: id,
  idUnit: 'UNT-000001',
  namaUnit: 'Unit keluarga dengan nama panjang',
  tglCheckin: DateTime(2031, 1, 1),
  tglCheckout: DateTime(2031, 1, 3),
  totalTagihan: 400000,
  statusPesanan: status,
  createdAt: DateTime.now(),
  batasPembayaran: end ?? deadline,
  automaticPaymentAvailable: true,
  payment: payment,
);
PaymentInfo payment({
  String state = 'READY',
  bool review = false,
  String? url = checkout,
  String channel = 'MIDTRANS',
}) => PaymentInfo(
  id: 'payment-same-id',
  channel: channel,
  status: state,
  needsReview: review,
  label: state == 'PAID'
      ? 'Pembayaran berhasil'
      : state == 'EXPIRED'
      ? 'Pembayaran kedaluwarsa'
      : 'Menunggu pembayaran',
  checkoutUrl: url,
);

class PaymentRepository extends ReservationRepository {
  PaymentRepository() : super(Dio());
  ReservationMobile current = order();
  final calls = <(String, String)>[];
  int fetches = 0, creates = 0, checks = 0;
  bool lostResponse = false, failCheck = false;
  ApiException? rejectCreate;
  Completer<void>? wait;
  @override
  Future<ReservationMobile> fetchReservation(String idReservasi) async {
    fetches++;
    expect(idReservasi, id);
    return current;
  }

  @override
  Future<ReservationMobile> choosePayment(
    String idReservasi,
    String channel,
  ) async {
    calls.add((idReservasi, channel));
    if (rejectCreate != null) throw rejectCreate!;
    if (wait != null) await wait!.future;
    current = order(payment: payment(channel: channel));
    if (lostResponse) {
      lostResponse = false;
      throw ApiException(
        message: 'Respons terputus; periksa pesanan yang sama.',
      );
    }
    return current;
  }

  @override
  Future<ReservationMobile> checkPayment(String idReservasi) async {
    checks++;
    expect(idReservasi, id);
    if (failCheck) throw ApiException(message: 'Provider belum terhubung.');
    return current;
  }

  @override
  Future<List<ReservationMobile>> fetchMyReservations() async => [current];
  @override
  Future<ReservationMobile> createReservation({
    required String idUnit,
    required DateTime checkin,
    required DateTime checkout,
    required String quoteToken,
    String? idempotencyKey,
    String? couponId,
  }) async {
    creates++;
    throw StateError('Pembayaran tidak boleh membuat reservasi');
  }
}

class SignedIn extends AuthController {
  SignedIn()
    : super(
        AuthRepository(
          dio: Dio(),
          tokenStorage: TokenStorage(const FlutterSecureStorage()),
        ),
      );
  @override
  Future<void> bootstrap() async {
    state = const AuthState(
      status: AuthStatus.authenticated,
      user: MobileUser(
        idUser: 'USR-000001',
        namaLengkap: 'Tamu Uji',
        email: 'uji@example.test',
        noTelepon: '08000',
        role: 'tamu',
      ),
    );
  }
}

Future<ProviderContainer> mount(
  WidgetTester tester,
  PaymentRepository repository,
  List<Uri> opened, {
  double scale = 1,
  bool detail = false,
  bool sharedPolling = false,
  bool canLaunch = true,
  bool Function()? canLaunchNow,
  Future<bool> Function(Uri)? launcher,
}) async {
  await tester.pumpWidget(
    ProviderScope(
      key: UniqueKey(),
      overrides: [
        reservationRepositoryProvider.overrideWithValue(repository),
        authControllerProvider.overrideWith((ref) => SignedIn()),
        reservationFeedProvider.overrideWith(
          (ref) => const AsyncData<List<ReservationMobile>>([]),
        ),
        myReservationsProvider.overrideWith(
          (ref) async => [repository.current],
        ),
        reservationDetailProvider(
          id,
        ).overrideWith((ref) async => repository.fetchReservation(id)),
        checkoutLauncherProvider.overrideWithValue((uri) async {
          if (launcher != null) return launcher(uri);
          opened.add(uri);
          return canLaunchNow?.call() ?? canLaunch;
        }),
      ],
      child: MaterialApp(
        theme: buildAppTheme(),
        locale: const Locale('id', 'ID'),
        supportedLocales: const [Locale('id', 'ID')],
        localizationsDelegates: GlobalMaterialLocalizations.delegates,
        builder: (context, child) => MediaQuery(
          data: MediaQuery.of(
            context,
          ).copyWith(textScaler: TextScaler.linear(scale)),
          child: sharedPolling
              ? ReservationRefreshScope(
                  routePath: () => '/riwayat/$id',
                  child: child!,
                )
              : child!,
        ),
        home: detail
            ? const DetailRiwayatPage(idReservasi: id)
            : Scaffold(
                body: SingleChildScrollView(
                  child: Consumer(
                    builder: (context, ref, _) {
                      final data = ref.watch(reservationDetailProvider(id));
                      return data.when(
                        data: (value) => PaymentActions(reservation: value),
                        error: (_, __) => const Text('Gagal'),
                        loading: () => const Text('Loading'),
                      );
                    },
                  ),
                ),
              ),
      ),
    ),
  );
  await tester.pumpAndSettle();
  return ProviderScope.containerOf(tester.element(find.byType(Scaffold).first));
}

Future<void> tap(WidgetTester tester, String text) async {
  final finder = find.text(text);
  if (finder.evaluate().isEmpty) {
    await tester.scrollUntilVisible(
      finder,
      250,
      scrollable: find.byType(Scrollable).first,
      maxScrolls: 100,
    );
  }
  await tester.ensureVisible(finder);
  await tester.pumpAndSettle();
  await tester.tap(finder);
  await tester.pumpAndSettle();
}

void main() {
  setUpAll(() => initializeDateFormatting('id_ID'));

  testWidgets(
    'Kembali dari checkout menunggu status backend lalu lunas tanpa pembayaran ulang',
    (tester) async {
      final repository = PaymentRepository()
        ..current = order(payment: payment());
      final opened = <Uri>[];
      await mount(tester, repository, opened, sharedPolling: true);
      await tap(tester, 'Lanjutkan pembayaran');
      for (final state in [
        AppLifecycleState.inactive,
        AppLifecycleState.hidden,
        AppLifecycleState.paused,
      ]) {
        tester.binding.handleAppLifecycleStateChanged(state);
      }
      repository.current = order(payment: payment(state: 'PENDING'));
      for (final state in [
        AppLifecycleState.hidden,
        AppLifecycleState.inactive,
        AppLifecycleState.resumed,
      ]) {
        tester.binding.handleAppLifecycleStateChanged(state);
      }
      await tester.pumpAndSettle();
      expect(find.text('Pembayaran sedang diperiksa'), findsOneWidget);
      expect(find.text('Periksa status pembayaran'), findsOneWidget);
      expect(find.text('Pembayaran berhasil'), findsNothing);
      await tap(tester, 'Periksa status pembayaran');
      expect(repository.checks, 1);
      expect(find.text('Pembayaran sedang diperiksa'), findsOneWidget);
      repository.current = order(
        status: 'Selesai',
        payment: payment(state: 'PAID'),
      );
      await tap(tester, 'Periksa status pembayaran');
      expect(find.text('Pembayaran berhasil'), findsOneWidget);
      expect(find.text('Lanjutkan pembayaran'), findsNothing);
      expect(find.text('Periksa status pembayaran'), findsNothing);
      expect(repository.current.payment!.id, 'payment-same-id');
      expect(repository.current.batasPembayaran, deadline);
      expect(repository.creates, 0);
      expect(repository.calls, isEmpty);
      expect(opened, hasLength(1));
    },
  );

  testWidgets(
    'Launcher gagal dapat membuka ulang URL tersimpan tanpa create provider baru',
    (tester) async {
      final repository = PaymentRepository();
      final opened = <Uri>[];
      var launchOk = false;
      await mount(tester, repository, opened, canLaunchNow: () => launchOk);
      await tap(tester, 'Bayar dengan Midtrans');
      expect(find.text('Coba buka lagi'), findsOneWidget);
      launchOk = true;
      await tap(tester, 'Coba buka lagi');
      expect(opened.map((uri) => uri.toString()), [checkout, checkout]);
      expect(repository.calls, [(id, 'MIDTRANS')]);
      expect(repository.checks, 0);
      expect(repository.current.batasPembayaran, deadline);
      expect(repository.creates, 0);
    },
  );

  testWidgets(
    'Penolakan API tidak membuka browser dan sesi yang diketahui dapat dilanjutkan',
    (tester) async {
      final repository = PaymentRepository()
        ..current = order(payment: payment(state: 'PREPARING', url: null))
        ..rejectCreate = ApiException(
          message: 'Otorisasi penyedia ditolak.',
          statusCode: 503,
          code: 'SNAP_AUTH_REJECTED',
        );
      final opened = <Uri>[];
      await mount(tester, repository, opened);
      await tap(tester, 'Lanjutkan pembayaran');
      expect(opened, isEmpty);
      expect(find.text('Otorisasi penyedia ditolak.'), findsOneWidget);
      expect(find.text('Lanjutkan pembayaran'), findsOneWidget);
      expect(find.text('Transfer manual'), findsNothing);
      repository.rejectCreate = null;
      await tap(tester, 'Lanjutkan pembayaran');
      expect(opened.single.toString(), checkout);
      expect(repository.current.batasPembayaran, deadline);
      expect(repository.creates, 0);
    },
  );

  testWidgets(
    'Respons terputus tetapi URL tersimpan dapat dibuka tanpa pemeriksaan atau create lagi',
    (tester) async {
      final repository = PaymentRepository()..lostResponse = true;
      final opened = <Uri>[];
      await mount(tester, repository, opened);
      await tap(tester, 'Bayar dengan Midtrans');
      expect(find.text('Lanjutkan pembayaran'), findsOneWidget);
      await tap(tester, 'Lanjutkan pembayaran');
      expect(repository.calls, [(id, 'MIDTRANS')]);
      expect(repository.checks, 0);
      expect(opened.single.toString(), checkout);
    },
  );

  testWidgets(
    'Exception launcher disamarkan tanpa URL privat dan retry tetap sesi sama',
    (tester) async {
      final repository = PaymentRepository()
        ..current = order(payment: payment());
      var attempts = 0;
      await mount(
        tester,
        repository,
        [],
        launcher: (uri) async {
          attempts++;
          throw Exception('platform failed: $uri');
        },
      );
      await tap(tester, 'Lanjutkan pembayaran');
      expect(find.text('Coba buka lagi'), findsOneWidget);
      expect(find.textContaining(checkout), findsNothing);
      await tap(tester, 'Coba buka lagi');
      expect(attempts, 2);
      expect(repository.calls, isEmpty);
      expect(repository.current.payment!.checkoutUrl, checkout);
      expect(tester.takeException(), isNull);
    },
  );

  test(
    'URL checkout hanya menerima redirect HTTPS sandbox tanpa host/parameter tambahan',
    () {
      expect(isSandboxCheckout(Uri.parse(checkout)), true);
      for (final bad in [
        'http://app.sandbox.midtrans.com/snap/v3/redirection/test',
        'https://evil.example/snap/v3/redirection/test',
        '$checkout?status=settlement',
        'https://user@app.sandbox.midtrans.com/snap/v3/redirection/test',
        '$checkout#paid',
      ]) {
        expect(isSandboxCheckout(Uri.parse(bad)), false);
      }
    },
  );

  testWidgets(
    'Ketukan berulang membuka checkout sekali pada ID dan tenggat yang sama',
    (tester) async {
      final repository = PaymentRepository()..wait = Completer<void>();
      final opened = <Uri>[];
      await mount(tester, repository, opened);
      final button = find.text('Bayar dengan Midtrans');
      await tester.tap(button);
      await tester.pump();
      await tester.tap(button);
      await tester.pump();
      expect(repository.calls, [(id, 'MIDTRANS')]);
      expect(opened, isEmpty);
      repository.wait!.complete();
      await tester.pumpAndSettle();
      expect(opened.single.toString(), checkout);
      expect(repository.current.batasPembayaran, deadline);
      expect(repository.creates, 0);
      expect(
        repository.current.payment!.isPaid,
        false,
      ); // Browser sukses bukan bukti pembayaran.
      await tester.pumpAndSettle();
      expect(opened, hasLength(1));
    },
  );

  testWidgets(
    'Rekonstruksi aplikasi melanjutkan checkout tersimpan tanpa auto-open atau reservasi baru',
    (tester) async {
      final repository = PaymentRepository()
        ..current = order(payment: payment());
      final opened = <Uri>[];
      await mount(tester, repository, opened);
      expect(opened, isEmpty);
      await tap(tester, 'Lanjutkan pembayaran');
      await mount(tester, repository, opened);
      expect(opened, hasLength(1));
      await tap(tester, 'Lanjutkan pembayaran');
      expect(opened, hasLength(2));
      expect(opened[0], opened[1]);
      expect(repository.calls, isEmpty);
      expect(repository.creates, 0);
      expect(repository.current.batasPembayaran, deadline);
    },
  );

  testWidgets(
    'Respons terputus menyembunyikan jalur lain sampai pemeriksaan ID yang sama',
    (tester) async {
      final repository = PaymentRepository()..lostResponse = true;
      final opened = <Uri>[];
      await mount(tester, repository, opened);
      await tap(tester, 'Bayar dengan Midtrans');
      expect(find.text('Transfer manual'), findsNothing);
      expect(opened, isEmpty);
      expect(find.text('Periksa status pembayaran'), findsOneWidget);
      await tap(tester, 'Periksa status pembayaran');
      await tap(tester, 'Lanjutkan pembayaran');
      expect(repository.checks, 1);
      expect(repository.creates, 0);
      expect(repository.calls, [(id, 'MIDTRANS')]);
      expect(repository.current.payment!.id, 'payment-same-id');
      expect(opened.single.toString(), checkout);
    },
  );

  testWidgets(
    'Pembukaan browser gagal tetap menyimpan pesanan dan menawarkan pemeriksaan',
    (tester) async {
      final repository = PaymentRepository();
      await mount(tester, repository, [], canLaunch: false);
      await tap(tester, 'Bayar dengan Midtrans');
      expect(
        find.textContaining('Halaman pembayaran belum dapat dibuka'),
        findsOneWidget,
      );
      expect(find.text('Periksa status pembayaran'), findsOneWidget);
      expect(find.text('Transfer manual'), findsNothing);
      expect(repository.current.payment!.id, 'payment-same-id');
      expect(repository.creates, 0);
    },
  );

  testWidgets(
    'Koneksi pemeriksaan gagal tidak menawarkan pembayaran lewat jalur lain',
    (tester) async {
      final repository = PaymentRepository()
        ..current = order(payment: payment())
        ..failCheck = true;
      await mount(tester, repository, []);
      await tap(tester, 'Periksa status pembayaran');
      expect(find.text('Provider belum terhubung.'), findsOneWidget);
      expect(find.text('Transfer manual'), findsNothing);
      expect(repository.current.batasPembayaran, deadline);
      expect(repository.creates, 0);
    },
  );

  testWidgets('Lunas, review dan expiry tidak menawarkan bayar/unggah ulang', (
    tester,
  ) async {
    final repository = PaymentRepository();
    for (final value in [
      order(
        status: 'Selesai',
        payment: payment(state: 'PAID'),
      ),
      order(
        status: 'Batal',
        payment: payment(state: 'PAID', review: true),
      ),
      order(
        status: 'Menunggu Konfirmasi',
        payment: payment(state: 'MANUAL_REVIEW', channel: 'MANUAL'),
      ),
      order(
        end: DateTime.now().subtract(const Duration(minutes: 1)),
        payment: payment(state: 'EXPIRED'),
      ),
    ]) {
      repository.current = value;
      await mount(tester, repository, [], detail: true);
      expect(find.text('Unggah bukti pembayaran'), findsNothing);
      expect(find.text('Bayar dengan Midtrans'), findsNothing);
      expect(find.text('Lanjutkan pembayaran'), findsNothing);
      expect(canContinuePayment(value, DateTime.now()), false);
    }
    expect(repository.calls, isEmpty);
    expect(repository.creates, 0);
  });

  testWidgets(
    'Teks 200 persen dan lebar 320 menjaga label serta target sentuh pembayaran',
    (tester) async {
      tester.view.physicalSize = const Size(320, 780);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.resetPhysicalSize);
      addTearDown(tester.view.resetDevicePixelRatio);
      final repository = PaymentRepository();
      await mount(tester, repository, [], scale: 2);
      final semantics = tester.ensureSemantics();
      await tester.pump();
      expect(
        find.bySemanticsLabel(RegExp('Bayar dengan Midtrans')),
        findsOneWidget,
      );
      await expectLater(tester, meetsGuideline(androidTapTargetGuideline));
      await tap(tester, 'Bayar dengan Midtrans');
      expect(tester.takeException(), isNull);
      semantics.dispose();
    },
  );

  testWidgets(
    'Resume memakai polling bersama, membaca lunas dari backend tanpa membuka checkout lagi',
    (tester) async {
      final repository = PaymentRepository()
        ..current = order(payment: payment());
      final opened = <Uri>[];
      await mount(tester, repository, opened, sharedPolling: true);
      try {
        await tap(tester, 'Lanjutkan pembayaran');
        for (final state in [
          AppLifecycleState.inactive,
          AppLifecycleState.hidden,
          AppLifecycleState.paused,
        ]) {
          tester.binding.handleAppLifecycleStateChanged(state);
        }
        repository.current = order(
          status: 'Selesai',
          payment: payment(state: 'PAID'),
        );
        for (final state in [
          AppLifecycleState.hidden,
          AppLifecycleState.inactive,
          AppLifecycleState.resumed,
        ]) {
          tester.binding.handleAppLifecycleStateChanged(state);
        }
        await tester.pumpAndSettle();
        expect(find.text('Pembayaran berhasil'), findsOneWidget);
        expect(find.text('Lanjutkan pembayaran'), findsNothing);
        expect(opened, hasLength(1));
        expect(repository.creates, 0);
      } finally {
        await tester.pumpWidget(const SizedBox());
      }
    },
  );
}
