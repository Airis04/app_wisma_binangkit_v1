import 'dart:async';

import 'package:dio/dio.dart';
import 'package:tamu_mobile/app.dart';
import 'package:flutter/material.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:intl/date_symbol_data_local.dart';
import 'package:image_picker/image_picker.dart';
import 'package:tamu_mobile/config/theme.dart';
import 'package:tamu_mobile/config/router.dart';
import 'package:tamu_mobile/features/auth/application/auth_controller.dart';
import 'package:tamu_mobile/features/auth/data/auth_repository.dart';
import 'package:tamu_mobile/features/katalog/data/unit_repository.dart';
import 'package:tamu_mobile/features/katalog/presentation/katalog_page.dart';
import 'package:tamu_mobile/features/reservasi/data/reservation_repository.dart';
import 'package:tamu_mobile/features/reservasi/data/reservation_inbox.dart';
import 'package:tamu_mobile/features/reservasi/presentation/active_reservations_panel.dart';
import 'package:tamu_mobile/features/reservasi/presentation/payment_actions.dart';
import 'package:tamu_mobile/features/reservasi/presentation/payment_instructions.dart';
import 'package:tamu_mobile/features/reservasi/presentation/reservation_refresh.dart';
import 'package:tamu_mobile/features/reservasi/presentation/reservation_summary_card.dart';
import 'package:tamu_mobile/features/riwayat/presentation/riwayat_page.dart';
import 'package:tamu_mobile/features/reservasi/presentation/reservasi_page.dart';
import 'package:tamu_mobile/features/riwayat/presentation/detail_riwayat_page.dart';
import 'package:tamu_mobile/shared/auth/token_storage.dart';
import 'package:tamu_mobile/shared/api/api_exception.dart';
import 'package:tamu_mobile/shared/utils/format.dart';
import 'package:tamu_mobile/shared/widgets/price_breakdown_card.dart';

class _SignedIn extends AuthController {
  void refreshProfileState() {
    state = state.copyWith(isLoading: !state.isLoading);
  }

  void signOutForTest() {
    state = state.withoutUser();
  }

  void switchAccount() {
    state = const AuthState(
      status: AuthStatus.authenticated,
      user: MobileUser(
        idUser: 'USR-900002',
        namaLengkap: 'Akun Kedua',
        email: 'dua@example.test',
        noTelepon: '0800000001',
        role: 'tamu',
      ),
    );
  }

  _SignedIn()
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
        idUser: 'USR-900001',
        namaLengkap: 'Tamu Uji',
        email: 'tamu@example.test',
        noTelepon: '0800000000',
        role: 'tamu',
      ),
    );
  }
}

class _Repository extends ReservationRepository {
  _Repository({
    this.changePrice = false,
    this.longText = false,
    this.loseResponse = false,
    this.increaseTotal = false,
    this.automaticPayment = false,
  }) : super(Dio());
  final bool changePrice;
  final bool longText;
  final bool loseResponse;
  final bool increaseTotal;
  final bool automaticPayment;
  bool failAvailability = false;
  final availabilityDates = <(DateTime, DateTime)>[];
  final deadline = DateTime.now().toUtc().add(const Duration(minutes: 11));
  final orders = <ReservationMobile>[];
  final createTokens = <String>[];
  final createKeys = <String?>[];
  final openedIds = <String>[];
  final checkoutIds = <String>[];
  final uploadIds = <String>[];
  bool failUpload = false;
  bool failList = false;
  Completer<List<ReservationMobile>>? delayedList;
  int listCalls = 0;

  UnitHomestay get unit => UnitHomestay(
    idUnit: 'UNT-000001',
    namaUnit: longText
        ? 'Unit keluarga dengan nama yang sangat panjang untuk menguji keterbacaan dan navigasi pada layar kecil'
        : 'Unit Uji',
    kategori: 'Kamar Luar',
    hargaPerMalam: 200000,
    kapasitas: 4,
    fasilitas: const ['WiFi'],
    statusUnit: 'Tersedia',
  );

  PriceBreakdown price(DateTime start, DateTime end, {bool changed = false}) {
    final count = end.difference(start).inDays;
    final nights = List.generate(count, (index) {
      final rate = changed
          ? (index == 0
                ? 250000
                : index == 1
                ? (increaseTotal ? 200000 : 150000)
                : 200000)
          : 200000;
      return NightlyPrice(
        tanggal: start.add(Duration(days: index)),
        tarif: rate,
        subtotal: rate,
        namaTarif: longText
            ? 'Tarif periode dengan keterangan panjang untuk keluarga'
            : 'Tarif Uji',
      );
    });
    final total = nights.fold(0, (sum, night) => sum + night.tarif);
    return PriceBreakdown(
      jumlahMalam: count,
      rincianMalam: nights,
      subtotal: total,
      totalTagihan: total,
    );
  }

  @override
  Future<AvailabilityResult> checkAvailability({
    required String idUnit,
    required DateTime checkin,
    required DateTime checkout,
    String? couponId,
  }) async {
    availabilityDates.add((checkin, checkout));
    if (failAvailability) throw Exception('Fixture penawaran gagal');
    final quote = price(checkin, checkout);
    return AvailabilityResult(
      available: true,
      message: 'Tersedia',
      jumlahMalam: quote.jumlahMalam,
      totalTagihan: quote.totalTagihan,
      rincianHarga: quote,
      quoteToken: 'quote-old',
    );
  }

  @override
  Future<ReservationMobile> createReservation({
    required String idUnit,
    required DateTime checkin,
    required DateTime checkout,
    required String quoteToken,
    String? idempotencyKey,
    String? couponId,
  }) async {
    createTokens.add(quoteToken);
    createKeys.add(idempotencyKey);
    if (changePrice && createTokens.length == 1) {
      throw PriceChangedException(
        message: 'Harga berubah',
        price: price(checkin, checkout, changed: true),
        quoteToken: 'quote-new',
      );
    }
    final quote = price(checkin, checkout, changed: changePrice);
    final order = ReservationMobile(
      idReservasi: 'RES-000001',
      idUnit: idUnit,
      tglCheckin: checkin,
      tglCheckout: checkout,
      totalTagihan: quote.totalTagihan,
      statusPesanan: 'Menunggu Pembayaran',
      createdAt: DateTime.now().toUtc(),
      batasPembayaran: deadline,
      rincianHarga: quote,
      namaUnit: unit.namaUnit,
      automaticPaymentAvailable: automaticPayment,
    );
    orders.add(order);
    if (loseResponse && createTokens.length == 1) {
      throw Exception('Fixture respons konfirmasi terputus');
    }
    return order;
  }

  @override
  Future<List<ReservationMobile>> fetchMyReservations() async {
    listCalls++;
    if (delayedList != null) return delayedList!.future;
    if (failList) throw Exception('Fixture koneksi gagal');
    return List.of(orders);
  }

  @override
  Future<ReservationMobile> fetchReservation(String idReservasi) async {
    openedIds.add(idReservasi);
    return orders.firstWhere((order) => order.idReservasi == idReservasi);
  }

  @override
  Future<ReservationMobile> choosePayment(
    String idReservasi,
    String channel,
  ) async {
    expect(channel, 'MIDTRANS');
    checkoutIds.add(idReservasi);
    return orders.firstWhere((order) => order.idReservasi == idReservasi);
  }

  @override
  Future<ReservationMobile> uploadBuktiBayar({
    required String idReservasi,
    required String filePath,
  }) async {
    uploadIds.add(idReservasi);
    if (failUpload) throw ApiException(message: 'Koneksi unggah terputus.');
    return updateOrder(idReservasi, 'Menunggu Konfirmasi');
  }

  ReservationMobile updateOrder(
    String id,
    String status, {
    PaymentInfo? payment,
  }) {
    final index = orders.indexWhere((order) => order.idReservasi == id);
    final old = orders[index];
    return orders[index] = ReservationMobile(
      idReservasi: old.idReservasi,
      idUnit: old.idUnit,
      namaUnit: old.namaUnit,
      tglCheckin: old.tglCheckin,
      tglCheckout: old.tglCheckout,
      totalTagihan: old.totalTagihan,
      statusPesanan: status,
      createdAt: old.createdAt,
      batasPembayaran: old.batasPembayaran,
      rincianHarga: old.rincianHarga,
      automaticPaymentAvailable: old.automaticPaymentAvailable,
      payment: payment ?? old.payment,
    );
  }

  void expire() {
    final old = orders.single;
    orders[0] = ReservationMobile(
      idReservasi: old.idReservasi,
      idUnit: old.idUnit,
      tglCheckin: old.tglCheckin,
      tglCheckout: old.tglCheckout,
      totalTagihan: old.totalTagihan,
      statusPesanan: 'Batal',
      createdAt: old.createdAt,
      batasPembayaran: old.batasPembayaran,
      rincianHarga: old.rincianHarga,
      namaUnit: old.namaUnit,
    );
  }
}

class _ContainerOwner extends StatefulWidget {
  const _ContainerOwner({required this.container, required this.child});
  final ProviderContainer container;
  final Widget child;
  @override
  State<_ContainerOwner> createState() => _ContainerOwnerState();
}

class _ContainerOwnerState extends State<_ContainerOwner> {
  @override
  void dispose() {
    widget.container.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => UncontrolledProviderScope(
    container: widget.container,
    child: widget.child,
  );
}

class _Harness {
  _Harness(this.container, this.router);
  final ProviderContainer container;
  final GoRouter router;
  bool closed = false;
  Future<void> close(WidgetTester tester) async {
    if (closed) return;
    closed = true;
    await tester.pumpWidget(const SizedBox());
    router.dispose();
  }
}

Future<_Harness> _mount(
  WidgetTester tester,
  _Repository repository, {
  bool catalog = false,
  double scale = 1,
  bool failUnits = false,
  bool realApp = false,
  DateTime Function()? clock,
  Future<bool> Function(Uri)? checkoutLauncher,
  Future<XFile?> Function()? proofPicker,
}) async {
  final container = ProviderContainer(
    overrides: [
      authControllerProvider.overrideWith((ref) => _SignedIn()),
      if (checkoutLauncher != null)
        checkoutLauncherProvider.overrideWithValue(checkoutLauncher),
      if (proofPicker != null)
        proofPickerProvider.overrideWithValue(proofPicker),
      if (clock != null) reservationClockProvider.overrideWithValue(clock),
      reservationRepositoryProvider.overrideWithValue(repository),
      unitDetailProvider(
        'UNT-000001',
      ).overrideWith((ref) async => repository.unit),
      unitListProvider.overrideWith((ref) async {
        if (failUnits) throw Exception('Fixture daftar unit gagal');
        return [repository.unit];
      }),
      paymentSettingProvider.overrideWith(
        (ref) async => const PaymentSettingManual(
          namaBank: 'Bank Uji',
          nomorRekening: '0000',
          namaPemilikRekening: 'Uji',
          instruksiPembayaran: 'Transfer sesuai tagihan lalu kirim bukti.',
        ),
      ),
    ],
  );
  final router = GoRouter(
    initialLocation: catalog ? '/' : '/unit/UNT-000001/pesan',
    routes: [
      GoRoute(path: '/', builder: (_, __) => const KatalogPage()),
      GoRoute(
        path: '/riwayat',
        builder: (_, state) => RiwayatPage(
          onlyActive: state.uri.queryParameters['filter'] == 'aktif',
          notice: state.extra as PaymentHistoryNotice?,
        ),
      ),
      GoRoute(
        path: '/unit/:id/pesan',
        builder: (_, state) =>
            ReservasiPage(idUnit: state.pathParameters['id']!),
      ),
      GoRoute(
        path: '/riwayat/:id',
        builder: (_, state) => DetailRiwayatPage(
          idReservasi: state.pathParameters['id']!,
          focusSchedule: state.uri.queryParameters['tindakan'] == 'jadwal',
          initialReservation: state.extra as ReservationMobile?,
        ),
      ),
    ],
  );
  final harness = _Harness(container, router);
  addTearDown(() => harness.close(tester));
  await tester.pumpWidget(
    _ContainerOwner(
      container: container,
      child: realApp
          ? const WismaBinangkitApp()
          : MaterialApp.router(
              theme: buildAppTheme(),
              locale: const Locale('id', 'ID'),
              supportedLocales: const [Locale('id', 'ID')],
              localizationsDelegates: GlobalMaterialLocalizations.delegates,
              routerConfig: router,
              builder: (context, child) => MediaQuery(
                data: MediaQuery.of(
                  context,
                ).copyWith(textScaler: TextScaler.linear(scale)),
                child: ReservationRefreshScope(
                  routePath: () =>
                      router
                          .routerDelegate
                          .currentConfiguration
                          .lastOrNull
                          ?.matchedLocation ??
                      router.routeInformationProvider.value.uri.path,
                  child: child!,
                ),
              ),
            ),
    ),
  );
  await tester.pumpAndSettle();
  return harness;
}

Future<void> _scrollTo(
  WidgetTester tester,
  Finder finder,
  double delta, {
  int maxScrolls = 50,
}) => tester.scrollUntilVisible(
  finder,
  delta,
  maxScrolls: maxScrolls,
  scrollable: find.byType(Scrollable).first,
);

Future<void> _tap(WidgetTester tester, Finder finder) async {
  if (finder.evaluate().isEmpty) {
    await _scrollTo(tester, finder, 250, maxScrolls: 100);
  }
  await tester.ensureVisible(finder);
  await tester.pumpAndSettle();
  await tester.tap(finder);
  await tester.pumpAndSettle();
}

Future<void> _quote(WidgetTester tester, {bool twoNights = false}) async {
  await _tap(tester, find.widgetWithText(OutlinedButton, 'Check-in'));
  final localization = MaterialLocalizations.of(
    tester.element(find.byType(DatePickerDialog)),
  );
  await _tap(tester, find.text(localization.okButtonLabel));
  await _tap(tester, find.widgetWithText(OutlinedButton, 'Check-out'));
  if (twoNights) {
    await _tap(tester, find.byTooltip(localization.inputDateModeButtonLabel));
    final now = DateTime.now();
    final checkout = DateTime(now.year, now.month, now.day + 2);
    await tester.enterText(
      find.descendant(
        of: find.byType(DatePickerDialog),
        matching: find.byType(TextFormField),
      ),
      localization.formatCompactDate(checkout),
    );
  }
  await _tap(tester, find.text(localization.okButtonLabel));
  await _tap(tester, find.text('Cek Ketersediaan'));
}

Future<void> _setDate(WidgetTester tester, String label, DateTime date) async {
  await _tap(tester, find.widgetWithText(OutlinedButton, label));
  final localization = MaterialLocalizations.of(
    tester.element(find.byType(DatePickerDialog)),
  );
  await _tap(tester, find.byTooltip(localization.inputDateModeButtonLabel));
  await tester.enterText(
    find.descendant(
      of: find.byType(DatePickerDialog),
      matching: find.byType(TextFormField),
    ),
    localization.formatCompactDate(date),
  );
  await _tap(tester, find.text(localization.okButtonLabel));
}

ReservationMobile _seed(
  _Repository repository, {
  String id = 'RES-000001',
  String status = 'Menunggu Pembayaran',
  DateTime? deadline,
  PaymentInfo? payment,
  String? scheduleStatus,
  DateTime? scheduleDeadline,
  bool scheduleNeedsReview = false,
  bool cancellationPending = false,
}) {
  final now = DateTime.now();
  final start = DateTime(now.year, now.month, now.day);
  final order = ReservationMobile(
    idReservasi: id,
    idUnit: repository.unit.idUnit,
    namaUnit: repository.unit.namaUnit,
    tglCheckin: start,
    tglCheckout: start.add(const Duration(days: 1)),
    totalTagihan: 200000,
    statusPesanan: status,
    createdAt: now,
    batasPembayaran: deadline ?? repository.deadline,
    rincianHarga: repository.price(start, start.add(const Duration(days: 1))),
    automaticPaymentAvailable: payment != null,
    payment: payment,
    scheduleStatus: scheduleStatus,
    scheduleDeadline: scheduleDeadline,
    scheduleNeedsReview: scheduleNeedsReview,
    cancellationPending: cancellationPending,
  );
  repository.orders.add(order);
  return order;
}

void _expectUniquePages(WidgetTester tester, GoRouter router) {
  final matches = router.routerDelegate.currentConfiguration.matches;
  final rootKeys = matches.map((match) => match.pageKey).toList();
  expect(
    rootKeys.toSet().length,
    rootKeys.length,
    reason:
        '${matches.map((match) => '${match.runtimeType}: ${match.pageKey}').toList()}',
  );
  for (final navigator in tester.widgetList<Navigator>(
    find.byType(Navigator, skipOffstage: false),
  )) {
    final keys = navigator.pages.map((page) => page.key).toList();
    expect(keys.toSet().length, keys.length, reason: '$keys');
  }
}

void main() {
  setUpAll(() => initializeDateFormatting('id_ID'));

  testWidgets(
    'Router aktual: lanjutkan pesanan dari luar shell menjaga key Page unik dan Back',
    (tester) async {
      final repository = _Repository();
      final harness = await _mount(
        tester,
        repository,
        catalog: true,
        realApp: true,
      );
      final router = harness.container.read(appRouterProvider);
      unawaited(router.push<void>('/unit/UNT-000001'));
      await tester.pumpAndSettle();
      unawaited(router.push<void>('/unit/UNT-000001/pesan'));
      await tester.pumpAndSettle();
      await _quote(tester);
      final formState = tester.state(find.byType(ReservasiPage));
      await _tap(tester, find.text('Konfirmasi reservasi'));
      _expectUniquePages(tester, router);
      expect(find.byType(DetailRiwayatPage), findsOneWidget);
      expect(repository.openedIds.last, 'RES-000001');
      router.pop();
      await tester.pumpAndSettle();
      expect(tester.state(find.byType(ReservasiPage)), same(formState));
      expect(repository.createTokens, hasLength(1));
      expect(tester.takeException(), isNull);
    },
  );

  testWidgets(
    'Router aktual: pembaruan profil tidak mengganti router atau state halaman',
    (tester) async {
      final repository = _Repository();
      final harness = await _mount(
        tester,
        repository,
        catalog: true,
        realApp: true,
      );
      final router = harness.container.read(appRouterProvider);
      unawaited(router.push<void>('/unit/UNT-000001/pesan'));
      await tester.pumpAndSettle();
      final formState = tester.state(find.byType(ReservasiPage));
      (harness.container.read(authControllerProvider.notifier) as _SignedIn)
          .refreshProfileState();
      await tester.pumpAndSettle();
      expect(harness.container.read(appRouterProvider), same(router));
      expect(tester.state(find.byType(ReservasiPage)), same(formState));
      _expectUniquePages(tester, router);
    },
  );

  testWidgets(
    'Router aktual: konfirmasi langsung membuka pembayaran dan Back menjaga formulir',
    (tester) async {
      final repository = _Repository(automaticPayment: true);
      final harness = await _mount(
        tester,
        repository,
        catalog: true,
        realApp: true,
      );
      final router = harness.container.read(appRouterProvider);
      await _tap(tester, find.text('Unit Uji'));
      await _tap(tester, find.widgetWithText(FilledButton, 'Pilih tanggal'));
      await _quote(tester);
      final formState = tester.state(find.byType(ReservasiPage));
      await _tap(tester, find.text('Konfirmasi reservasi'));
      final order = repository.orders.single;
      expect(find.text('Kelola pembayaran'), findsNothing);
      _expectUniquePages(tester, router);
      await _scrollTo(tester, find.text('Pilih cara pembayaran'), 250);
      expect(find.text('Pilih cara pembayaran'), findsOneWidget);
      expect(repository.openedIds, everyElement(order.idReservasi));
      await tester.tap(find.byType(BackButton));
      await tester.pumpAndSettle();
      expect(tester.state(find.byType(ReservasiPage)), same(formState));
      expect(repository.orders.single.rincianHarga, same(order.rincianHarga));
      expect(repository.orders.single.batasPembayaran, order.batasPembayaran);
      expect(repository.createTokens, hasLength(1));
      expect(repository.checkoutIds, isEmpty);
    },
  );

  testWidgets(
    'Router aktual: katalog dan tab Riwayat membuka ulang ID sama setelah Back',
    (tester) async {
      final repository = _Repository();
      final order = _seed(repository);
      final harness = await _mount(
        tester,
        repository,
        catalog: true,
        realApp: true,
      );
      final router = harness.container.read(appRouterProvider);
      for (var round = 0; round < 2; round++) {
        await _tap(tester, find.text('Lanjutkan'));
        expect(find.byType(DetailRiwayatPage), findsOneWidget);
        _expectUniquePages(tester, router);
        await tester.tap(find.byType(BackButton));
        await tester.pumpAndSettle();
        expect(find.byType(KatalogPage), findsOneWidget);
      }
      for (final tab in ['Riwayat', 'Pengaturan', 'Riwayat']) {
        await _tap(
          tester,
          find.descendant(
            of: find.byType(NavigationBar),
            matching: find.text(tab),
          ),
        );
        _expectUniquePages(tester, router);
      }
      final action = find.widgetWithText(TextButton, 'Lanjut bayar');
      expect(action, findsOneWidget);
      expect(tester.getSize(action).height, greaterThanOrEqualTo(48));
      await _tap(tester, action);
      _expectUniquePages(tester, router);
      router.pop();
      await tester.pumpAndSettle();
      expect(find.byType(RiwayatPage), findsOneWidget);
      expect(repository.openedIds, everyElement(order.idReservasi));
      expect(repository.orders.single.batasPembayaran, order.batasPembayaran);
      expect(repository.createTokens, isEmpty);
    },
  );

  testWidgets(
    'Router aktual: callback berulang dan push ID sama mempunyai Page key berbeda',
    (tester) async {
      final repository = _Repository();
      _seed(repository);
      final harness = await _mount(
        tester,
        repository,
        catalog: true,
        realApp: true,
      );
      final router = harness.container.read(appRouterProvider);
      final button = tester.widget<TextButton>(
        find.widgetWithText(TextButton, 'Lanjutkan'),
      );
      button.onPressed!();
      button.onPressed!();
      await tester.pumpAndSettle();
      _expectUniquePages(tester, router);
      final firstKey =
          router.routerDelegate.currentConfiguration.matches.last.pageKey;
      // Push yang sah atas halaman yang sama tetap diperbolehkan, dengan key baru.
      unawaited(router.push<void>('/riwayat/RES-000001'));
      await tester.pumpAndSettle();
      _expectUniquePages(tester, router);
      expect(
        router.routerDelegate.currentConfiguration.matches.last.pageKey,
        isNot(firstKey),
      );
      for (var pops = 0; router.canPop() && pops < 4; pops++) {
        router.pop();
        await tester.pumpAndSettle();
        _expectUniquePages(tester, router);
      }
      expect(find.byType(KatalogPage), findsOneWidget);
      expect(repository.openedIds, everyElement('RES-000001'));
      expect(repository.createTokens, isEmpty);
      expect(tester.takeException(), isNull);
    },
  );

  testWidgets(
    'Router aktual: refresh dan resume checkout tidak menavigasi atau mengganti Page',
    (tester) async {
      final repository = _Repository();
      final order = _seed(
        repository,
        payment: const PaymentInfo(
          id: 'payment-same-id',
          channel: 'MIDTRANS',
          status: 'READY',
          label: 'Menunggu pembayaran',
          needsReview: false,
          checkoutUrl:
              'https://app.sandbox.midtrans.com/snap/v3/redirection/test-checkout',
        ),
      );
      final launches = <Uri>[];
      final harness = await _mount(
        tester,
        repository,
        catalog: true,
        realApp: true,
        checkoutLauncher: (uri) async {
          launches.add(uri);
          return true;
        },
      );
      final router = harness.container.read(appRouterProvider);
      await _tap(tester, find.text('Lanjutkan'));
      final detailState = tester.state(find.byType(DetailRiwayatPage));
      final keys = router.routerDelegate.currentConfiguration.matches
          .map((m) => m.pageKey)
          .toList();
      await _tap(
        tester,
        find.widgetWithText(FilledButton, 'Lanjutkan pembayaran'),
      );
      expect(launches, hasLength(1));
      expect(repository.checkoutIds, isEmpty);
      for (final state in [
        AppLifecycleState.inactive,
        AppLifecycleState.hidden,
        AppLifecycleState.paused,
        AppLifecycleState.hidden,
        AppLifecycleState.inactive,
        AppLifecycleState.resumed,
      ]) {
        tester.binding.handleAppLifecycleStateChanged(state);
      }
      await tester.pumpAndSettle();
      await tester.pump(const Duration(seconds: 10));
      await tester.pumpAndSettle();
      expect(
        router.routerDelegate.currentConfiguration.matches.map(
          (m) => m.pageKey,
        ),
        keys,
      );
      expect(tester.state(find.byType(DetailRiwayatPage)), same(detailState));
      expect(launches, hasLength(1));
      expect(repository.orders.single.batasPembayaran, order.batasPembayaran);
      expect(repository.orders.single.rincianHarga, same(order.rincianHarga));
      expect(repository.createTokens, isEmpty);
      _expectUniquePages(tester, router);
      router.pop();
      await tester.pumpAndSettle();
      expect(find.byType(KatalogPage), findsOneWidget);
    },
  );

  testWidgets(
    'Router aktual: logout dan login memperbarui redirect pada instance yang sama',
    (tester) async {
      final repository = _Repository();
      final harness = await _mount(
        tester,
        repository,
        catalog: true,
        realApp: true,
      );
      final router = harness.container.read(appRouterProvider);
      unawaited(router.push<void>('/unit/UNT-000001/pesan'));
      await tester.pumpAndSettle();
      final auth =
          harness.container.read(authControllerProvider.notifier) as _SignedIn;
      auth.signOutForTest();
      await tester.pumpAndSettle();
      expect(router.routeInformationProvider.value.uri.path, '/login');
      expect(harness.container.read(appRouterProvider), same(router));
      await auth.bootstrap();
      await tester.pumpAndSettle();
      expect(find.byType(KatalogPage), findsOneWidget);
      expect(harness.container.read(appRouterProvider), same(router));
      _expectUniquePages(tester, router);
    },
  );

  testWidgets(
    'Router aktual: aplikasi dibangun ulang memulihkan pesanan lewat API tanpa create',
    (tester) async {
      final repository = _Repository();
      final order = _seed(repository);
      final first = await _mount(
        tester,
        repository,
        catalog: true,
        realApp: true,
      );
      await _tap(tester, find.text('Lanjutkan'));
      await first.close(tester);
      final second = await _mount(
        tester,
        repository,
        catalog: true,
        realApp: true,
      );
      await _tap(tester, find.text('Lanjutkan'));
      expect(find.byType(DetailRiwayatPage), findsOneWidget);
      _expectUniquePages(tester, second.container.read(appRouterProvider));
      expect(repository.openedIds, everyElement(order.idReservasi));
      expect(repository.orders.single.batasPembayaran, order.batasPembayaran);
      expect(repository.createTokens, isEmpty);
    },
  );

  testWidgets(
    'Konfirmasi menjelaskan hold sebelumnya dan menampilkan identitas serta tenggat backend',
    (tester) async {
      final repository = _Repository();
      await _mount(tester, repository);
      await _quote(tester);
      final explanation = find.textContaining('Konfirmasi membuat pesanan');
      await _scrollTo(tester, find.text('Konfirmasi reservasi'), 250);
      expect(
        tester.getTopLeft(explanation).dy,
        lessThan(tester.getTopLeft(find.text('Konfirmasi reservasi')).dy),
      );
      expect(repository.orders, isEmpty);
      await _tap(tester, find.text('Konfirmasi reservasi'));
      await _scrollTo(tester, find.text('Nomor pesanan: RES-000001'), -400);
      expect(find.text('Menunggu Pembayaran'), findsOneWidget);
      expect(find.byType(ReservationSummaryCard), findsOneWidget);
      expect(find.byType(CatalogReservationReminder), findsNothing);
      expect(find.byType(PreviousReservationReminder), findsNothing);
      expect(find.text('Unit Uji'), findsOneWidget);
      expect(
        find.text(
          'Bayar sebelum ${formatTenggatPembayaran(repository.deadline)}',
        ),
        findsOneWidget,
      );
      expect(repository.createTokens, hasLength(1));
    },
  );

  testWidgets(
    'Mencari tanggal lain tetap mempertahankan referensi pesanan aktif',
    (tester) async {
      final repository = _Repository();
      await _mount(tester, repository);
      await _quote(tester);
      await _tap(tester, find.text('Konfirmasi reservasi'));
      await _tap(tester, find.text('Cari tanggal lain'));
      final now = DateTime.now();
      await _setDate(
        tester,
        'Check-in',
        DateTime(now.year, now.month, now.day + 3),
      );
      await _scrollTo(tester, find.text('Lanjutkan pembayaran'), -400);
      expect(
        find.textContaining('Pencarian tanggal lain tidak mengubah pesanan'),
        findsOneWidget,
      );
      expect(find.text('Lanjutkan pembayaran'), findsOneWidget);
      expect(repository.orders, hasLength(1));
      expect(repository.createTokens, hasLength(1));
      expect(find.text('Konfirmasi reservasi'), findsNothing);
    },
  );

  testWidgets(
    'Lanjutkan dan navigasi kembali membuka ID sama tanpa membuat reservasi tambahan',
    (tester) async {
      final repository = _Repository();
      await _mount(tester, repository);
      await _quote(tester);
      await _tap(tester, find.text('Konfirmasi reservasi'));
      expect(find.byType(DetailRiwayatPage), findsOneWidget);
      expect(repository.openedIds, everyElement('RES-000001'));
      expect(repository.openedIds, isNotEmpty);
      await tester.tap(find.byType(BackButton));
      await tester.pumpAndSettle();
      await _tap(tester, find.text('Lanjutkan pembayaran'));
      expect(repository.createTokens, hasLength(1));
      expect(repository.orders.single.batasPembayaran, repository.deadline);
    },
  );

  testWidgets(
    'Widget aplikasi dibangun ulang dan katalog memulihkan pesanan serta tenggat dari API',
    (tester) async {
      final repository = _Repository();
      final first = await _mount(tester, repository);
      await _quote(tester);
      await _tap(tester, find.text('Konfirmasi reservasi'));
      await first.close(tester);
      await _mount(tester, repository, catalog: true);
      expect(find.text('Pembayaran belum selesai'), findsOneWidget);
      expect(
        find.text('Batas ${formatTenggatPembayaran(repository.deadline)}'),
        findsOneWidget,
      );
      await _tap(tester, find.text('Lanjutkan'));
      expect(repository.createTokens, hasLength(1));
      expect(repository.openedIds, everyElement('RES-000001'));
    },
  );

  testWidgets(
    'Resume aplikasi memperbarui status Batal dari backend tanpa memperpanjang hold',
    (tester) async {
      final repository = _Repository();
      await _mount(tester, repository);
      await _quote(tester);
      await _tap(tester, find.text('Konfirmasi reservasi'));
      repository.expire();
      for (final state in [
        AppLifecycleState.inactive,
        AppLifecycleState.hidden,
        AppLifecycleState.paused,
        AppLifecycleState.hidden,
        AppLifecycleState.inactive,
        AppLifecycleState.resumed,
      ]) {
        tester.binding.handleAppLifecycleStateChanged(state);
      }
      await tester.pumpAndSettle();
      expect(find.text('Batal'), findsOneWidget);
      expect(find.text('Lanjutkan pesanan'), findsNothing);
      expect(find.text('Unggah bukti transfer'), findsNothing);
      expect(repository.orders.single.batasPembayaran, repository.deadline);
      expect(repository.createTokens, hasLength(1));
    },
  );

  testWidgets(
    'Kegagalan memuat pesanan menyediakan retry tanpa konfirmasi otomatis',
    (tester) async {
      final repository = _Repository()..failList = true;
      final harness = await _mount(tester, repository, catalog: true);
      harness.router.push('/riwayat');
      await tester.pumpAndSettle();
      expect(find.textContaining('Gagal memuat'), findsWidgets);
      repository.failList = false;
      harness.container.invalidate(myReservationsProvider);
      await tester.pumpAndSettle();
      expect(find.textContaining('Gagal memuat'), findsNothing);
      expect(repository.createTokens, isEmpty);
    },
  );

  testWidgets(
    'Tarif berubah dengan total tetap diumumkan sebelum rincian dan menunggu persetujuan kedua',
    (tester) async {
      tester.view.physicalSize = const Size(800, 2000);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.resetPhysicalSize);
      addTearDown(tester.view.resetDevicePixelRatio);
      final repository = _Repository(changePrice: true);
      await _mount(tester, repository);
      await _quote(tester, twoNights: true);
      await _tap(tester, find.text('Konfirmasi reservasi'));
      final notice = find.textContaining(
        'Tarif per malam berubah. Total tagihan tetap',
      );
      final confirmation = find.text('Setujui harga terbaru dan konfirmasi');
      expect(notice, findsOneWidget);
      expect(find.text('Tarif berubah'), findsNWidgets(2));
      expect(
        tester.getTopLeft(notice).dy,
        lessThan(tester.getTopLeft(find.text('Tarif per malam')).dy),
      );
      expect(
        tester.getTopLeft(notice).dy,
        lessThan(tester.getTopLeft(confirmation).dy),
      );
      final semantics = tester.widgetList<Semantics>(
        find.ancestor(of: notice, matching: find.byType(Semantics)),
      );
      expect(
        semantics.any((node) => node.properties.liveRegion == true),
        isTrue,
      );
      await _tap(tester, find.text('Tarif per malam'));
      await _tap(tester, find.text('Sembunyikan rincian tarif per malam'));
      expect(find.text('Tarif berubah'), findsNWidgets(2));
      expect(
        find.text('Sebelumnya ${formatRupiah(200000)} / malam'),
        findsNWidgets(2),
      );
      await tester.pump(const Duration(seconds: 1));
      expect(repository.createTokens, ['quote-old']);
      expect(repository.orders, isEmpty);
      await _tap(tester, confirmation);
      expect(repository.createTokens, ['quote-old', 'quote-new']);
      expect(repository.createKeys.first, matches(RegExp(r'^[a-f0-9]{32}$')));
      expect(repository.createKeys[0], repository.createKeys[1]);
      expect(repository.orders.single.totalTagihan, 400000);
    },
  );

  testWidgets(
    'Penanda perubahan tarif dipasangkan berdasarkan tanggal, bukan urutan baris',
    (tester) async {
      final start = DateTime(2030, 6, 10);
      final old = PriceBreakdown(
        jumlahMalam: 2,
        rincianMalam: [
          NightlyPrice(
            tanggal: start,
            tarif: 200000,
            subtotal: 200000,
            namaTarif: 'Normal',
          ),
          NightlyPrice(
            tanggal: start.add(const Duration(days: 1)),
            tarif: 300000,
            subtotal: 300000,
            namaTarif: 'Khusus',
          ),
        ],
        subtotal: 500000,
        totalTagihan: 500000,
      );
      final reversedOld = PriceBreakdown(
        jumlahMalam: 2,
        rincianMalam: old.rincianMalam.reversed.toList(),
        subtotal: old.subtotal,
        totalTagihan: old.totalTagihan,
      );
      final changed = PriceBreakdown(
        jumlahMalam: 2,
        rincianMalam: [
          old.rincianMalam.first,
          NightlyPrice(
            tanggal: start.add(const Duration(days: 1)),
            tarif: 400000,
            subtotal: 400000,
            namaTarif: 'Khusus',
          ),
        ],
        subtotal: 600000,
        totalTagihan: 600000,
      );
      await tester.pumpWidget(
        MaterialApp(
          home: Scaffold(
            body: PriceBreakdownCard(
              price: changed,
              previousPrice: reversedOld,
              totalTagihan: changed.totalTagihan,
            ),
          ),
        ),
      );
      expect(find.text('Tarif berubah'), findsOneWidget);
      expect(
        find.text('Sebelumnya ${formatRupiah(300000)} / malam'),
        findsOneWidget,
      );
      expect(
        find.text('Sebelumnya ${formatRupiah(200000)} / malam'),
        findsNothing,
      );
      expect(find.textContaining(formatRupiah(400000)), findsWidgets);
    },
  );

  testWidgets(
    'Respons konfirmasi terputus dipulihkan dari API dengan ID sama tanpa konfirmasi ulang',
    (tester) async {
      final repository = _Repository(loseResponse: true);
      await _mount(tester, repository);
      await _quote(tester);
      await _tap(tester, find.text('Konfirmasi reservasi'));
      await _scrollTo(tester, find.text('Lanjutkan pembayaran'), -350);
      expect(find.text('Pesanan untuk tanggal ini sudah ada'), findsOneWidget);
      expect(find.text('Konfirmasi reservasi'), findsNothing);
      await _tap(tester, find.text('Lanjutkan pembayaran'));
      expect(find.text('Detail Pesanan'), findsOneWidget);
      expect(repository.createTokens, hasLength(1));
      expect(repository.orders, hasLength(1));
      expect(repository.openedIds, everyElement('RES-000001'));
    },
  );

  testWidgets(
    'Teks panjang dan pembesaran 200 persen tetap dapat dipakai pada lebar 320',
    (tester) async {
      tester.view.physicalSize = const Size(320, 780);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.resetPhysicalSize);
      addTearDown(tester.view.resetDevicePixelRatio);
      final repository = _Repository(longText: true, changePrice: true);
      await _mount(tester, repository, scale: 2);
      await _quote(tester, twoNights: true);
      await _tap(tester, find.text('Konfirmasi reservasi'));
      await _tap(tester, find.text('Setujui harga terbaru dan konfirmasi'));
      await _scrollTo(
        tester,
        find.text('Tarif per malam'),
        350,
        maxScrolls: 100,
      );
      expect(tester.takeException(), isNull);
    },
  );

  testWidgets(
    'Polling daftar pesanan kosong tidak memunculkan panel atau menggeser katalog',
    (tester) async {
      final repository = _Repository();
      await _mount(tester, repository, catalog: true);
      final greeting = find.text('Halo, Tamu Uji');
      final before = tester.getTopLeft(greeting).dy;
      repository.delayedList = Completer<List<ReservationMobile>>();
      await tester.pump(const Duration(seconds: 10));
      await tester.pump();
      final loadingShown = find
          .text('Memeriksa pesanan aktif...')
          .evaluate()
          .isNotEmpty;
      final during = tester.getTopLeft(greeting).dy;
      repository.delayedList!.complete([]);
      await tester.pumpAndSettle();
      expect(loadingShown, isFalse);
      expect(during, before);
      expect(tester.getTopLeft(greeting).dy, before);
      expect(repository.createTokens, isEmpty);
    },
  );

  testWidgets(
    'Loading awal tidak menyisakan ruang khusus untuk pengingat kosong',
    (tester) async {
      final repository = _Repository()
        ..delayedList = Completer<List<ReservationMobile>>();
      await _mount(tester, repository, catalog: true);
      expect(find.text('Memeriksa pesanan aktif...'), findsNothing);
      repository.delayedList!.complete([]);
      await tester.pumpAndSettle();
      expect(find.text('Pesanan Anda'), findsNothing);
      expect(repository.createTokens, isEmpty);
    },
  );

  testWidgets(
    'Polling mempertahankan pesanan yang tampil lalu mengikuti status backend terbaru',
    (tester) async {
      final repository = _Repository();
      final now = DateTime.now();
      final start = DateTime(now.year, now.month, now.day);
      await repository.createReservation(
        idUnit: 'UNT-000001',
        checkin: start,
        checkout: start.add(const Duration(days: 1)),
        quoteToken: 'fixture',
      );
      await _mount(tester, repository, catalog: true);
      final number = find.text('Pembayaran belum selesai');
      final before = tester.getTopLeft(number).dy;
      repository.delayedList = Completer<List<ReservationMobile>>();
      await tester.pump(const Duration(seconds: 10));
      await tester.pump();
      expect(find.text('Lanjutkan'), findsOneWidget);
      expect(tester.getTopLeft(number).dy, before);
      expect(
        find.text('Batas ${formatTenggatPembayaran(repository.deadline)}'),
        findsOneWidget,
      );
      repository.expire();
      repository.delayedList!.complete(List.of(repository.orders));
      await tester.pumpAndSettle();
      expect(find.text('Lanjutkan'), findsNothing);
      expect(repository.createTokens, hasLength(1));
      expect(repository.orders.single.statusPesanan, 'Batal');
    },
  );

  testWidgets(
    'Satu pengingat berada setelah sapaan, ringkas dan membuka ID yang sama',
    (tester) async {
      final repository = _Repository();
      _seed(repository);
      await _mount(tester, repository, catalog: true);
      final reminder = find.byType(CatalogReservationReminder);
      expect(find.text('Pesanan Anda'), findsNothing);
      expect(tester.getSize(reminder).height, lessThan(190));
      expect(
        tester.getTopLeft(find.text('Pembayaran belum selesai')).dy,
        greaterThan(tester.getTopLeft(find.text('Halo, Tamu Uji')).dy),
      );
      expect(find.textContaining('tidak membuat reservasi baru'), findsNothing);
      final semantics = tester.ensureSemantics();
      await tester.pump();
      expect(
        find.bySemanticsLabel(
          RegExp('Lanjutkan pembayaran pesanan RES-000001'),
        ),
        findsOneWidget,
      );
      await expectLater(tester, meetsGuideline(androidTapTargetGuideline));
      semantics.dispose();
      await _tap(tester, find.text('Lanjutkan'));
      expect(repository.openedIds, everyElement('RES-000001'));
      expect(repository.createTokens, isEmpty);
    },
  );

  testWidgets(
    'Beberapa pesanan menggunakan satu pengingat jumlah dan daftar Riwayat terkait',
    (tester) async {
      final repository = _Repository();
      _seed(repository);
      _seed(repository, id: 'RES-000002', status: 'Menunggu Konfirmasi');
      _seed(repository, id: 'RES-000003', status: 'Batal');
      await _mount(tester, repository, catalog: true);
      expect(find.text('2 pesanan perlu perhatian'), findsOneWidget);
      expect(find.text('Nomor pesanan: RES-000001'), findsNothing);
      await _tap(tester, find.text('Buka Riwayat'));
      expect(find.text('Pesanan aktif'), findsOneWidget);
      await _scrollTo(tester, find.text('RES-000002'), 250);
      expect(find.text('RES-000003'), findsNothing);
      expect(repository.createTokens, isEmpty);
    },
  );

  testWidgets('Menunggu Konfirmasi tidak menawarkan pembayaran atau tenggat', (
    tester,
  ) async {
    final repository = _Repository();
    _seed(repository, status: 'Menunggu Konfirmasi');
    await _mount(tester, repository, catalog: true);
    expect(find.text('Bukti sedang diperiksa'), findsOneWidget);
    expect(find.textContaining('Batas '), findsNothing);
    expect(find.text('Lanjutkan'), findsNothing);
    await _tap(tester, find.widgetWithText(TextButton, 'Lihat detail'));
    expect(find.text('Unggah bukti pembayaran'), findsNothing);
    expect(find.text('Instruksi transfer'), findsNothing);
    expect(find.textContaining('Kirim bukti sebelum'), findsNothing);
    expect(repository.createTokens, isEmpty);
  });

  testWidgets(
    'Riwayat memprioritaskan tindakan jadwal, membuka ID yang sama, dan berhenti saat tenggat',
    (tester) async {
      final repository = _Repository();
      var now = DateTime.utc(2031, 3, 1, 7);
      _seed(repository, status: 'Selesai', id: 'RES-000010');
      _seed(
        repository,
        status: 'Selesai',
        id: 'RES-000011',
        cancellationPending: true,
      );
      _seed(
        repository,
        status: 'Selesai',
        id: 'RES-000012',
        scheduleStatus: 'AWAITING_PAYMENT',
        scheduleDeadline: now.add(const Duration(seconds: 30)),
      );
      _seed(
        repository,
        status: 'Selesai',
        id: 'RES-000013',
        scheduleStatus: 'REQUOTE',
      );
      _seed(
        repository,
        status: 'Selesai',
        id: 'RES-000014',
        scheduleStatus: 'AWAITING_PAYMENT',
        scheduleDeadline: now.add(const Duration(minutes: 3)),
        scheduleNeedsReview: true,
      );
      final harness = await _mount(tester, repository, clock: () => now);
      harness.router.go('/riwayat');
      await tester.pumpAndSettle();

      expect(find.text('Perlu tindakan Anda'), findsOneWidget);
      expect(find.text('Bayar selisih'), findsOneWidget);
      expect(find.textContaining('14:00 WIB'), findsOneWidget);
      expect(find.text('Tinjau harga baru'), findsOneWidget);
      expect(find.text('Rincian Tagihan'), findsNothing);
      expect(harness.container.read(paymentDueCountProvider), 1);

      await _tap(tester, find.text('Bayar selisih'));
      expect(repository.openedIds, everyElement('RES-000012'));
      expect(
        tester
            .widget<DetailRiwayatPage>(find.byType(DetailRiwayatPage))
            .focusSchedule,
        isTrue,
      );
      expect(repository.checkoutIds, isEmpty);
      expect(repository.createTokens, isEmpty);
      harness.router.pop();
      await tester.pumpAndSettle();

      now = now.add(const Duration(seconds: 31));
      await tester.pump(const Duration(seconds: 31));
      await tester.pumpAndSettle();
      expect(harness.container.read(paymentDueCountProvider), 0);
      expect(find.text('Bayar selisih'), findsNothing);
      expect(find.text('Tinjau harga baru'), findsOneWidget);
      await _scrollTo(tester, find.text('Menunggu admin'), 180);
      expect(find.text('Menunggu admin'), findsOneWidget);
    },
  );

  testWidgets('Tindakan Riwayat terbaca pada 320 dp dan skala teks 200%', (
    tester,
  ) async {
    await tester.binding.setSurfaceSize(const Size(320, 620));
    addTearDown(() => tester.binding.setSurfaceSize(null));
    final semantics = tester.ensureSemantics();
    final repository = _Repository();
    _seed(
      repository,
      id: 'RES-000021',
      status: 'Selesai',
      scheduleStatus: 'REQUOTE',
    );
    final harness = await _mount(tester, repository, scale: 2);
    harness.router.go('/riwayat');
    await tester.pumpAndSettle();
    expect(find.text('Perlu tindakan Anda'), findsOneWidget);
    final action = find.widgetWithText(FilledButton, 'Tinjau harga baru');
    await tester.ensureVisible(action);
    await tester.pumpAndSettle();
    expect(action.hitTestable(), findsOneWidget);
    expect(
      find.bySemanticsLabel(RegExp('Tinjau harga baru pesanan RES-000021')),
      findsOneWidget,
    );
    expect(tester.takeException(), isNull);
    await _tap(tester, action);
    expect(repository.openedIds, everyElement('RES-000021'));
    semantics.dispose();
  });

  testWidgets('Lanjut bayar tetap terbaca pada 320 dp dan skala teks 200%', (
    tester,
  ) async {
    await tester.binding.setSurfaceSize(const Size(320, 620));
    addTearDown(() => tester.binding.setSurfaceSize(null));
    final semantics = tester.ensureSemantics();
    final repository = _Repository();
    final order = _seed(repository);
    final harness = await _mount(tester, repository, scale: 2);
    harness.router.go('/riwayat');
    await tester.pumpAndSettle();

    final action = find.widgetWithText(TextButton, 'Lanjut bayar');
    await tester.ensureVisible(action);
    await tester.pumpAndSettle();
    expect(action.hitTestable(), findsOneWidget);
    expect(
      find.bySemanticsLabel(
        'Lanjutkan pembayaran pesanan ${order.idReservasi}',
      ),
      findsOneWidget,
    );
    expect(tester.getSize(action).height, greaterThanOrEqualTo(48));
    expect(tester.takeException(), isNull);
    await _tap(tester, action);
    expect(repository.openedIds, everyElement(order.idReservasi));
    expect(repository.createTokens, isEmpty);
    semantics.dispose();
  });

  testWidgets(
    'Hold yang lewat disembunyikan tanpa mengubah status atau membuat hold baru',
    (tester) async {
      final repository = _Repository();
      _seed(
        repository,
        deadline: DateTime.now().subtract(const Duration(seconds: 1)),
      );
      final harness = await _mount(tester, repository, catalog: true);
      expect(harness.container.read(paymentDueCountProvider), 0);
      expect(find.text('Pembayaran belum selesai'), findsNothing);
      harness.router.push('/riwayat');
      await tester.pumpAndSettle();
      await _scrollTo(tester, find.text('Lihat detail'), 250);
      expect(find.text('Lanjut bayar'), findsNothing);
      expect(repository.orders.single.statusPesanan, 'Menunggu Pembayaran');
      expect(repository.createTokens, isEmpty);
      harness.router.go('/riwayat?filter=aktif');
      await tester.pumpAndSettle();
      expect(find.text('Tidak ada pesanan aktif.'), findsOneWidget);
      await _tap(tester, find.text('Lihat semua riwayat'));
      expect(find.text('Riwayat Pesanan'), findsOneWidget);
      await _scrollTo(tester, find.text('RES-000001'), 250);
      expect(repository.createTokens, isEmpty);
    },
  );

  testWidgets(
    'Badge dan pengingat berhenti saat tenggat, walau respons backend belum berubah',
    (tester) async {
      final repository = _Repository();
      var now = DateTime.now();
      _seed(repository, deadline: now.add(const Duration(seconds: 2)));
      final harness = await _mount(
        tester,
        repository,
        catalog: true,
        clock: () => now,
      );
      expect(harness.container.read(paymentDueCountProvider), 1);
      now = now.add(const Duration(seconds: 3));
      await tester.pump(const Duration(seconds: 3));
      await tester.pumpAndSettle();
      expect(harness.container.read(paymentDueCountProvider), 0);
      expect(find.text('Pembayaran belum selesai'), findsNothing);
      expect(repository.orders.single.statusPesanan, 'Menunggu Pembayaran');
      expect(repository.createTokens, isEmpty);
    },
  );

  testWidgets(
    'Badge Riwayat nyata mengikuti akun login tanpa cache pembayaran akun sebelumnya',
    (tester) async {
      final repository = _Repository();
      _seed(repository);
      final harness = await _mount(
        tester,
        repository,
        catalog: true,
        realApp: true,
      );
      expect(find.byType(NavigationBar), findsOneWidget);
      expect(harness.container.read(paymentDueCountProvider), 1);
      final semantics = tester.ensureSemantics();
      expect(
        find.bySemanticsLabel(RegExp('1 pesanan memerlukan pembayaran')),
        findsWidgets,
      );
      repository.delayedList = Completer<List<ReservationMobile>>();
      (harness.container.read(authControllerProvider.notifier) as _SignedIn)
          .switchAccount();
      await tester.pump();
      expect(harness.container.read(paymentDueCountProvider), 0);
      expect(find.text('Pembayaran belum selesai'), findsNothing);
      repository.delayedList!.complete([]);
      await tester.pumpAndSettle();
      semantics.dispose();
      expect(repository.createTokens, isEmpty);
    },
  );

  testWidgets(
    'Satu polling dipakai bersama dan tidak menumpuk permintaan yang belum selesai',
    (tester) async {
      final repository = _Repository();
      _seed(repository);
      await _mount(tester, repository, catalog: true, realApp: true);
      final before = repository.listCalls;
      repository.delayedList = Completer<List<ReservationMobile>>();
      await tester.pump(const Duration(seconds: 10));
      await tester.pump();
      expect(repository.listCalls, before + 1);
      await tester.pump(const Duration(seconds: 10));
      await tester.pump();
      expect(repository.listCalls, before + 1);
      repository.delayedList!.complete(List.of(repository.orders));
      await tester.pumpAndSettle();
      expect(find.text('Pembayaran belum selesai'), findsOneWidget);
    },
  );

  testWidgets(
    'Pengingat tetap membuka pesanan ketika daftar unit gagal dimuat',
    (tester) async {
      final repository = _Repository();
      _seed(repository);
      await _mount(tester, repository, catalog: true, failUnits: true);
      expect(find.text('Gagal memuat katalog unit.'), findsOneWidget);
      await _tap(tester, find.text('Lanjutkan'));
      expect(find.text('Detail Pesanan'), findsOneWidget);
      expect(repository.openedIds, everyElement('RES-000001'));
      expect(repository.createTokens, isEmpty);
    },
  );

  testWidgets(
    'Unggah transfer gagal tetap pada ID yang sama dan sukses mengganti stack dengan Riwayat',
    (tester) async {
      final repository = _Repository()..failUpload = true;
      final harness = await _mount(
        tester,
        repository,
        realApp: false,
        proofPicker: () async => XFile('bukti-uji.jpg'),
      );
      await _quote(tester);
      await _tap(tester, find.text('Konfirmasi reservasi'));
      final original = repository.orders.single;
      final deadline = find.text(
        'Bayar sebelum ${formatTenggatPembayaran(original.batasPembayaran!)}',
      );
      expect(deadline, findsOneWidget);
      expect(find.text('Total tagihan'), findsOneWidget);
      final requestCount = repository.openedIds.length;
      await _tap(tester, find.text('Tarif per malam'));
      expect(find.textContaining('Tarif Uji ·'), findsOneWidget);
      await _tap(tester, find.text('Sembunyikan rincian tarif per malam'));
      expect(repository.openedIds, hasLength(requestCount));
      await _tap(tester, find.text('Unggah bukti transfer'));
      expect(repository.uploadIds, isEmpty);
      expect(find.text('bukti-uji.jpg'), findsOneWidget);
      await _tap(tester, find.text('Kirim bukti transfer'));
      expect(find.text('Koneksi unggah terputus.'), findsOneWidget);
      expect(find.byType(DetailRiwayatPage), findsOneWidget);
      expect(find.text('bukti-uji.jpg'), findsOneWidget);
      expect(find.byType(RiwayatPage), findsNothing);
      repository.failUpload = false;
      await _tap(tester, find.text('Kirim bukti transfer'));
      expect(repository.uploadIds, [
        original.idReservasi,
        original.idReservasi,
      ]);
      expect(find.byType(RiwayatPage), findsOneWidget);
      expect(
        find.text('Bukti transfer diterima. Menunggu verifikasi pemilik.'),
        findsOneWidget,
      );
      expect(find.text('Menunggu admin'), findsOneWidget);
      expect(find.text('Bukti sedang diperiksa'), findsOneWidget);
      expect(find.byType(AlertDialog), findsNothing);
      expect(harness.router.canPop(), isFalse);
      expect(repository.createTokens, hasLength(1));
      expect(
        repository.orders.single.rincianHarga,
        same(original.rincianHarga),
      );
    },
  );

  testWidgets(
    'Midtrans membaca ID yang sama saat resume, menunggu status backend dan beralih sekali',
    (tester) async {
      final repository = _Repository();
      const ready = PaymentInfo(
        id: 'payment-same-id',
        channel: 'MIDTRANS',
        status: 'READY',
        label: 'Menunggu pembayaran',
        checkoutUrl:
            'https://app.sandbox.midtrans.com/snap/v3/redirection/test-checkout',
      );
      final order = _seed(repository, payment: ready);
      final launches = <Uri>[];
      final harness = await _mount(
        tester,
        repository,
        catalog: true,
        realApp: true,
        checkoutLauncher: (uri) async {
          launches.add(uri);
          return true;
        },
      );
      final router = harness.container.read(appRouterProvider);
      await _tap(tester, find.text('Lanjutkan'));
      var historyEntries = 0;
      String? previousPath;
      void trackHistory() {
        final path = router
            .routerDelegate
            .currentConfiguration
            .lastOrNull
            ?.matchedLocation;
        if (path == '/riwayat' && path != previousPath) historyEntries++;
        previousPath = path;
      }

      router.routerDelegate.addListener(trackHistory);
      addTearDown(() => router.routerDelegate.removeListener(trackHistory));

      Future<void> returnFromBrowser() async {
        for (final state in [
          AppLifecycleState.inactive,
          AppLifecycleState.hidden,
          AppLifecycleState.paused,
          AppLifecycleState.hidden,
          AppLifecycleState.inactive,
          AppLifecycleState.resumed,
        ]) {
          tester.binding.handleAppLifecycleStateChanged(state);
        }
        await tester.pumpAndSettle();
      }

      await _tap(
        tester,
        find.widgetWithText(FilledButton, 'Lanjutkan pembayaran'),
      );
      final reads = repository.openedIds.length;
      await returnFromBrowser();
      expect(repository.openedIds.length, greaterThan(reads));
      expect(find.byType(DetailRiwayatPage), findsOneWidget);
      expect(find.byType(RiwayatPage), findsNothing);
      expect(find.text('Pembayaran berhasil'), findsNothing);

      repository.updateOrder(
        order.idReservasi,
        'Menunggu Pembayaran',
        payment: const PaymentInfo(
          id: 'payment-same-id',
          channel: 'MIDTRANS',
          status: 'PENDING',
          label: 'Menunggu pembayaran',
        ),
      );
      await returnFromBrowser();
      expect(find.text('Pembayaran sedang diperiksa'), findsOneWidget);
      expect(find.byType(DetailRiwayatPage), findsOneWidget);
      expect(historyEntries, 0);

      repository.updateOrder(
        order.idReservasi,
        'Selesai',
        payment: const PaymentInfo(
          id: 'payment-same-id',
          channel: 'MIDTRANS',
          status: 'PAID',
          label: 'Pembayaran berhasil',
        ),
      );
      await returnFromBrowser();
      expect(find.byType(RiwayatPage), findsOneWidget);
      expect(
        find.text('Pembayaran berhasil. Reservasi terkonfirmasi.'),
        findsOneWidget,
      );
      expect(find.text('Terkonfirmasi'), findsOneWidget);
      expect(find.byType(DetailRiwayatPage), findsNothing);
      expect(router.canPop(), isFalse);
      await tester.binding.handlePopRoute();
      await tester.pumpAndSettle();
      await returnFromBrowser();
      await tester.pump(const Duration(seconds: 10));
      await tester.pumpAndSettle();
      expect(historyEntries, 1);
      expect(launches, hasLength(1));
      expect(repository.openedIds, everyElement(order.idReservasi));
      expect(repository.orders.single.batasPembayaran, order.batasPembayaran);
      expect(repository.orders.single.payment?.id, ready.id);
      expect(repository.createTokens, isEmpty);
      _expectUniquePages(tester, router);
    },
  );

  testWidgets(
    'Katalog 320 dp dan teks 200 persen menjaga tarif dan tindakan detail',
    (tester) async {
      tester.view.physicalSize = const Size(320, 740);
      tester.view.devicePixelRatio = 1;
      tester.platformDispatcher.textScaleFactorTestValue = 2;
      addTearDown(tester.view.resetPhysicalSize);
      addTearDown(tester.view.resetDevicePixelRatio);
      addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
      final repository = _Repository(longText: true);
      await _mount(tester, repository, catalog: true, realApp: true);
      final detail = find.widgetWithText(FilledButton, 'Lihat detail');
      await tester.ensureVisible(detail);
      await tester.pumpAndSettle();
      expect(
        find.text(formatRupiah(repository.unit.hargaPerMalam)),
        findsOneWidget,
      );
      final semantics = tester.ensureSemantics();
      try {
        await tester.pump();
        expect(
          find.bySemanticsLabel('Lihat detail ${repository.unit.namaUnit}'),
          findsOneWidget,
        );
      } finally {
        semantics.dispose();
      }
      expect(tester.getSize(detail).height, greaterThanOrEqualTo(48));
      expect(tester.takeException(), isNull);
      await _tap(tester, detail);
      expect(find.text('Detail Unit'), findsOneWidget);
      expect(
        find.widgetWithText(FilledButton, 'Pilih tanggal'),
        findsOneWidget,
      );
      expect(tester.takeException(), isNull);
      expect(repository.createTokens, isEmpty);
    },
  );

  testWidgets(
    'Pengingat ringkas dapat membesar pada teks 200 persen dan lebar 320',
    (tester) async {
      tester.view.physicalSize = const Size(320, 780);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.resetPhysicalSize);
      addTearDown(tester.view.resetDevicePixelRatio);
      final repository = _Repository(longText: true);
      _seed(repository);
      await _mount(tester, repository, catalog: true, scale: 2);
      await _tap(tester, find.text('Lanjutkan'));
      expect(tester.takeException(), isNull);
      expect(repository.openedIds, everyElement('RES-000001'));
    },
  );

  testWidgets(
    'Tanggal yang cocok mengarahkan ke pesanan yang dikenali tanpa POST baru',
    (tester) async {
      final repository = _Repository();
      _seed(repository);
      await _mount(tester, repository);
      await _quote(tester);
      expect(find.text('Konfirmasi reservasi'), findsNothing);
      await _scrollTo(tester, find.text('Lanjutkan pembayaran'), -250);
      await _tap(tester, find.text('Lanjutkan pembayaran'));
      expect(repository.openedIds, everyElement('RES-000001'));
      expect(repository.createTokens, isEmpty);
    },
  );

  testWidgets('Kegagalan refresh mempertahankan pengingat dan posisi katalog', (
    tester,
  ) async {
    final repository = _Repository();
    _seed(repository);
    await _mount(tester, repository, catalog: true);
    final reminder = find.text('Pembayaran belum selesai');
    final before = tester.getTopLeft(reminder).dy;
    repository.delayedList = Completer<List<ReservationMobile>>();
    await tester.pump(const Duration(seconds: 10));
    await tester.pump();
    repository.delayedList!.completeError(Exception('Fixture refresh gagal'));
    await tester.pumpAndSettle();
    expect(reminder, findsOneWidget);
    expect(tester.getTopLeft(reminder).dy, before);
    expect(find.text('Memeriksa pesanan aktif...'), findsNothing);
    expect(repository.createTokens, isEmpty);
  });

  test('Format tenggat mengikuti instant backend dalam WIB', () {
    expect(
      formatTenggatPembayaran(DateTime.parse('2030-06-10T10:23:00Z')),
      '10 Jun 2030, 17:23 WIB',
    );
  });

  testWidgets(
    'Rincian pendek dibuka dan ditutup tanpa API atau create tambahan',
    (tester) async {
      final repository = _Repository();
      await _mount(tester, repository);
      await _quote(tester);
      await _scrollTo(tester, find.text('Tarif per malam'), 250);
      expect(find.text('Total tagihan'), findsOneWidget);
      expect(find.text('Subtotal'), findsNothing);
      expect(find.textContaining('Tarif Uji ·'), findsNothing);
      await _tap(tester, find.text('Tarif per malam'));
      expect(find.textContaining('Tarif Uji ·'), findsOneWidget);
      await _tap(tester, find.text('Sembunyikan rincian tarif per malam'));
      expect(find.textContaining('Tarif Uji ·'), findsNothing);
      expect(repository.availabilityDates, hasLength(1));
      expect(repository.createTokens, isEmpty);
      expect(find.text('Konfirmasi reservasi'), findsOneWidget);
    },
  );

  testWidgets(
    'Enam puluh malam tetap dapat diperiksa hingga malam terakhir tanpa menagih checkout',
    (tester) async {
      final repository = _Repository();
      await _mount(tester, repository);
      final start = DateUtils.dateOnly(DateTime.now());
      final end = DateUtils.addDaysToDate(start, 60);
      await _setDate(tester, 'Check-in', start);
      await _setDate(tester, 'Check-out', end);
      await _tap(tester, find.text('Cek Ketersediaan'));
      await _tap(tester, find.text('Tarif per malam'));
      final lastNight = formatTanggalPendek(DateUtils.addDaysToDate(end, -1));
      await _scrollTo(tester, find.text(lastNight), 400, maxScrolls: 100);
      expect(find.text(lastNight), findsOneWidget);
      final card = find.byType(PriceBreakdownCard);
      expect(
        find.descendant(
          of: card,
          matching: find.text(formatTanggalPendek(end)),
        ),
        findsNothing,
      );
      await _scrollTo(
        tester,
        find.text('Sembunyikan rincian tarif per malam'),
        -400,
        maxScrolls: 100,
      );
      await _tap(tester, find.text('Sembunyikan rincian tarif per malam'));
      expect(repository.availabilityDates, [(start, end)]);
      expect(repository.createTokens, isEmpty);
      expect(tester.takeException(), isNull);
    },
  );

  testWidgets(
    'Checkout hanya setelah check-in, termasuk penolakan input tanggal manual',
    (tester) async {
      final repository = _Repository();
      await _mount(tester, repository);
      final checkoutButton = find.widgetWithText(OutlinedButton, 'Check-out');
      expect(tester.widget<OutlinedButton>(checkoutButton).onPressed, isNull);
      final start = DateUtils.addDaysToDate(DateTime.now(), 10);
      await _setDate(tester, 'Check-in', start);
      await _tap(tester, checkoutButton);
      final picker = tester.widget<DatePickerDialog>(
        find.byType(DatePickerDialog),
      );
      expect(picker.firstDate, DateUtils.addDaysToDate(start, 1));
      expect(picker.initialDate, picker.firstDate);
      final locale = MaterialLocalizations.of(
        tester.element(find.byType(DatePickerDialog)),
      );
      await _tap(tester, find.byTooltip(locale.inputDateModeButtonLabel));
      final input = find.descendant(
        of: find.byType(DatePickerDialog),
        matching: find.byType(TextFormField),
      );
      for (final invalid in [start, DateUtils.addDaysToDate(start, -1)]) {
        await tester.enterText(input, locale.formatCompactDate(invalid));
        await _tap(tester, find.text(locale.okButtonLabel));
        expect(find.byType(DatePickerDialog), findsOneWidget);
        expect(find.text(locale.dateOutOfRangeLabel), findsOneWidget);
      }
      await tester.enterText(input, locale.formatCompactDate(picker.firstDate));
      await _tap(tester, find.text(locale.okButtonLabel));
      expect(find.byType(DatePickerDialog), findsNothing);
      await _tap(tester, find.text('Cek Ketersediaan'));
      expect(repository.availabilityDates, [(start, picker.firstDate)]);
      expect(repository.createTokens, isEmpty);
    },
  );

  testWidgets(
    'Check-in yang melampaui checkout mengosongkan checkout dan penawaran',
    (tester) async {
      final repository = _Repository();
      await _mount(tester, repository);
      await _quote(tester);
      final start = DateUtils.addDaysToDate(DateTime.now(), 3);
      await _setDate(tester, 'Check-in', start);
      expect(
        find.text('Check-in berubah. Pilih kembali tanggal check-out.'),
        findsOneWidget,
      );
      expect(find.text('Konfirmasi reservasi'), findsNothing);
      expect(find.byType(PriceBreakdownCard), findsNothing);
      expect(find.text(formatRupiah(200000)), findsNothing);
      final check = find.widgetWithText(ElevatedButton, 'Cek Ketersediaan');
      expect(tester.widget<ElevatedButton>(check).onPressed, isNull);
      await _setDate(tester, 'Check-out', DateUtils.addDaysToDate(start, 1));
      expect(find.text('Konfirmasi reservasi'), findsNothing);
      expect(repository.availabilityDates, hasLength(1));
      await _tap(tester, find.text('Cek Ketersediaan'));
      expect(repository.availabilityDates, hasLength(2));
      await _scrollTo(tester, find.text('Konfirmasi reservasi'), 250);
      expect(find.text('Konfirmasi reservasi'), findsOneWidget);
      expect(repository.createTokens, isEmpty);
    },
  );

  testWidgets(
    'Checkout yang masih sah dipertahankan, tetapi harga menunggu penawaran baru',
    (tester) async {
      final repository = _Repository();
      await _mount(tester, repository);
      final today = DateUtils.dateOnly(DateTime.now());
      final oldStart = DateUtils.addDaysToDate(today, 5);
      final end = DateUtils.addDaysToDate(today, 7);
      await _setDate(tester, 'Check-in', oldStart);
      await _setDate(tester, 'Check-out', end);
      await _tap(tester, find.text('Cek Ketersediaan'));
      final newStart = DateUtils.addDaysToDate(today, 4);
      await _setDate(tester, 'Check-in', newStart);
      expect(find.text('Konfirmasi reservasi'), findsNothing);
      expect(find.text(formatRupiah(400000)), findsNothing);
      expect(find.text(formatTanggal(end)), findsOneWidget);
      await _tap(tester, find.text('Cek Ketersediaan'));
      expect(repository.availabilityDates, [(oldStart, end), (newStart, end)]);
      await _scrollTo(tester, find.text('Total tagihan'), 250);
      expect(find.text('3 malam'), findsOneWidget);
      expect(find.text(formatRupiah(600000)), findsOneWidget);
      expect(repository.createTokens, isEmpty);
    },
  );

  testWidgets(
    'Check-in pada batas kalender tetap mempunyai checkout hari berikutnya',
    (tester) async {
      final repository = _Repository();
      await _mount(tester, repository);
      final start = DateUtils.addDaysToDate(DateTime.now(), 365);
      await _setDate(tester, 'Check-in', start);
      await _tap(tester, find.widgetWithText(OutlinedButton, 'Check-out'));
      final picker = tester.widget<DatePickerDialog>(
        find.byType(DatePickerDialog),
      );
      expect(picker.firstDate, DateUtils.addDaysToDate(start, 1));
      expect(picker.lastDate, picker.firstDate);
      final locale = MaterialLocalizations.of(
        tester.element(find.byType(DatePickerDialog)),
      );
      await _tap(tester, find.text(locale.okButtonLabel));
      await _tap(tester, find.text('Cek Ketersediaan'));
      expect(repository.availabilityDates, [(start, picker.firstDate)]);
    },
  );

  testWidgets(
    'Kegagalan penawaran terbaru tidak memulihkan total atau konfirmasi lama',
    (tester) async {
      final repository = _Repository();
      await _mount(tester, repository);
      await _quote(tester);
      repository.failAvailability = true;
      await _setDate(
        tester,
        'Check-out',
        DateUtils.addDaysToDate(DateTime.now(), 2),
      );
      await _tap(tester, find.text('Cek Ketersediaan'));
      expect(find.text('Konfirmasi reservasi'), findsNothing);
      expect(find.byType(PriceBreakdownCard), findsNothing);
      expect(find.text(formatRupiah(200000)), findsNothing);
      expect(repository.createTokens, isEmpty);
    },
  );

  testWidgets(
    'Total berubah tetap memperlihatkan perbandingan di luar rincian tertutup',
    (tester) async {
      final repository = _Repository(changePrice: true, increaseTotal: true);
      await _mount(tester, repository);
      await _quote(tester, twoNights: true);
      await _tap(tester, find.text('Konfirmasi reservasi'));
      await _scrollTo(tester, find.textContaining('Sebelumnya '), -250);
      expect(find.text('Tarif berubah'), findsOneWidget);
      expect(
        find.text('Sebelumnya ${formatRupiah(200000)} / malam'),
        findsOneWidget,
      );
      expect(
        find.text('Terbaru ${formatRupiah(250000)} / malam'),
        findsOneWidget,
      );
      await _tap(tester, find.text('Tarif per malam'));
      await _tap(tester, find.text('Sembunyikan rincian tarif per malam'));
      expect(
        find.text('Terbaru ${formatRupiah(250000)} / malam'),
        findsOneWidget,
      );
      expect(repository.orders, isEmpty);
      expect(repository.createTokens, ['quote-old']);
      await _tap(tester, find.text('Setujui harga terbaru dan konfirmasi'));
      expect(repository.createTokens, ['quote-old', 'quote-new']);
      expect(repository.createKeys.first, repository.createKeys.last);
      expect(repository.orders.single.totalTagihan, 450000);
    },
  );
}
