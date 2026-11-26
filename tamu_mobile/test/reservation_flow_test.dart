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
import 'package:tamu_mobile/config/theme.dart';
import 'package:tamu_mobile/features/auth/application/auth_controller.dart';
import 'package:tamu_mobile/features/auth/data/auth_repository.dart';
import 'package:tamu_mobile/features/katalog/data/unit_repository.dart';
import 'package:tamu_mobile/features/katalog/presentation/katalog_page.dart';
import 'package:tamu_mobile/features/reservasi/data/reservation_repository.dart';
import 'package:tamu_mobile/features/reservasi/data/reservation_inbox.dart';
import 'package:tamu_mobile/features/reservasi/presentation/active_reservations_panel.dart';
import 'package:tamu_mobile/features/reservasi/presentation/reservation_refresh.dart';
import 'package:tamu_mobile/features/riwayat/presentation/riwayat_page.dart';
import 'package:tamu_mobile/features/reservasi/presentation/reservasi_page.dart';
import 'package:tamu_mobile/features/riwayat/presentation/detail_riwayat_page.dart';
import 'package:tamu_mobile/shared/auth/token_storage.dart';
import 'package:tamu_mobile/shared/utils/format.dart';
import 'package:tamu_mobile/shared/widgets/price_breakdown_card.dart';

class _SignedIn extends AuthController {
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
  }) : super(Dio());
  final bool changePrice;
  final bool longText;
  final bool loseResponse;
  final bool increaseTotal;
  bool failAvailability = false;
  final availabilityDates = <(DateTime, DateTime)>[];
  final deadline = DateTime.now().toUtc().add(const Duration(minutes: 11));
  final orders = <ReservationMobile>[];
  final createTokens = <String>[];
  final createKeys = <String?>[];
  final openedIds = <String>[];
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
}) async {
  final container = ProviderContainer(
    overrides: [
      authControllerProvider.overrideWith((ref) => _SignedIn()),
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
        ),
      ),
      GoRoute(
        path: '/unit/:id/pesan',
        builder: (_, state) =>
            ReservasiPage(idUnit: state.pathParameters['id']!),
      ),
      GoRoute(
        path: '/riwayat/:id',
        builder: (_, state) =>
            DetailRiwayatPage(idReservasi: state.pathParameters['id']!),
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
  );
  repository.orders.add(order);
  return order;
}

void main() {
  setUpAll(() => initializeDateFormatting('id_ID'));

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
      expect(find.text('Status: Menunggu Pembayaran'), findsOneWidget);
      expect(find.byType(ReservationSummary), findsOneWidget);
      expect(find.byType(CatalogReservationReminder), findsNothing);
      expect(find.byType(PreviousReservationReminder), findsNothing);
      expect(find.text('Unit Uji'), findsOneWidget);
      expect(
        find.text(
          'Batas pembayaran: ${formatTenggatPembayaran(repository.deadline)}',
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
      await _scrollTo(tester, find.byTooltip('Lihat detail pesanan'), -400);
      await _tap(tester, find.byTooltip('Lihat detail pesanan'));
      expect(find.text('Detail Pesanan'), findsOneWidget);
      expect(repository.openedIds, everyElement('RES-000001'));
      expect(repository.openedIds, isNotEmpty);
      await tester.tap(find.byType(BackButton));
      await tester.pumpAndSettle();
      await _scrollTo(tester, find.byTooltip('Lihat detail pesanan'), -400);
      await _tap(tester, find.byTooltip('Lihat detail pesanan'));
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
      await _scrollTo(tester, find.text('Status: Batal'), -400);
      expect(find.text('Lanjutkan pesanan'), findsNothing);
      expect(find.text('Kirim Bukti Pembayaran'), findsNothing);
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
        lessThan(tester.getTopLeft(find.text('Rincian Tagihan')).dy),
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
      await _tap(tester, find.text('Lihat rincian tarif per malam'));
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
        find.byTooltip('Lihat detail pesanan'),
        -350,
        maxScrolls: 100,
      );
      expect(tester.takeException(), isNull);
      await _tap(tester, find.byTooltip('Lihat detail pesanan'));
      await _scrollTo(
        tester,
        find.text('Rincian Tagihan'),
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
      expect(find.text('Lanjutkan pembayaran'), findsNothing);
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
      await _scrollTo(tester, find.text('Lihat rincian tarif per malam'), 250);
      expect(find.text('Total tagihan'), findsOneWidget);
      expect(find.text('Subtotal'), findsOneWidget);
      expect(find.textContaining('Tarif Uji ·'), findsNothing);
      await _tap(tester, find.text('Lihat rincian tarif per malam'));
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
      await _tap(tester, find.text('Lihat rincian tarif per malam'));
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
      await _scrollTo(tester, find.text('Ringkasan Tagihan'), 250);
      expect(find.text('3 malam'), findsOneWidget);
      expect(find.text(formatRupiah(600000)), findsNWidgets(2));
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
      await _tap(tester, find.text('Lihat rincian tarif per malam'));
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
