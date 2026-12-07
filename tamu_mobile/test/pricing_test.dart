import 'dart:convert';
import 'dart:typed_data';
import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:intl/date_symbol_data_local.dart';
import 'package:tamu_mobile/features/katalog/data/unit_repository.dart';
import 'package:tamu_mobile/features/reservasi/data/reservation_repository.dart';
import 'package:tamu_mobile/features/reservasi/data/reservation_inbox.dart';
import 'package:tamu_mobile/features/reservasi/presentation/reservasi_page.dart';
import 'package:tamu_mobile/features/riwayat/presentation/detail_riwayat_page.dart';
import 'package:tamu_mobile/shared/utils/format.dart';
import 'package:tamu_mobile/shared/widgets/price_breakdown_card.dart';

Map<String, dynamic> priceJson(int rate) => {
  'versi': 1,
  'jumlah_malam': 1,
  'rincian_malam': [
    {
      'tanggal': '2030-06-10',
      'tarif': rate,
      'subtotal': rate,
      'nama_tarif': 'Libur Uji',
      'sumber': 'khusus',
      'id_tarif': 'fixture',
    },
  ],
  'subtotal': rate,
  'total_tagihan': rate,
};

Map<String, dynamic> reservationJson({Map<String, dynamic>? price}) => {
  'id_reservasi': 'RES-000001',
  'id_unit': 'UNT-000001',
  'tgl_checkin': '2030-06-10',
  'tgl_checkout': '2030-06-11',
  'total_tagihan': price?['total_tagihan'] ?? 123456,
  'status_pesanan': 'Menunggu Pembayaran',
  'created_at': '2030-01-01T00:00:00Z',
  'rincian_harga': price,
  'unit': {'nama_unit': 'Unit Uji', 'harga_per_malam': 999000},
};

class PricingAdapter implements HttpClientAdapter {
  PricingAdapter({this.changed = false});
  final bool changed;
  final requests = <RequestOptions>[];
  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<Uint8List>? requestStream,
    Future<void>? cancelFuture,
  ) async {
    requests.add(options);
    return ResponseBody.fromString(
      jsonEncode(
        changed
            ? {
                'ok': false,
                'code': 'PRICE_CHANGED',
                'message': 'Harga berubah',
                'data': {...priceJson(300000), 'quote_token': 'new-quote'},
              }
            : {'ok': true, 'data': reservationJson(price: priceJson(200000))},
      ),
      changed ? 409 : 201,
      headers: {
        Headers.contentTypeHeader: ['application/json'],
      },
    );
  }

  @override
  void close({bool force = false}) {}
}

class ChangedPriceRepository extends ReservationRepository {
  ChangedPriceRepository() : super(Dio());
  final tokens = <String>[];
  final keys = <String?>[];
  @override
  Future<AvailabilityResult> checkAvailability({
    required String idUnit,
    required DateTime checkin,
    required DateTime checkout,
    String? couponId,
  }) async => AvailabilityResult(
    available: true,
    message: 'Tersedia',
    jumlahMalam: 1,
    totalTagihan: 200000,
    rincianHarga: PriceBreakdown.fromJson(priceJson(200000)),
    quoteToken: 'old-quote',
  );
  @override
  Future<ReservationMobile> createReservation({
    required String idUnit,
    required DateTime checkin,
    required DateTime checkout,
    required String quoteToken,
    String? idempotencyKey,
    String? couponId,
  }) async {
    tokens.add(quoteToken);
    keys.add(idempotencyKey);
    if (tokens.length == 1) {
      throw PriceChangedException(
        message: 'Harga berubah',
        price: PriceBreakdown.fromJson(priceJson(300000)),
        quoteToken: 'new-quote',
      );
    }
    return ReservationMobile.fromJson(
      reservationJson(price: priceJson(300000)),
    );
  }
}

Widget app(Widget home) => ProviderScope(
  overrides: [
    reservationFeedProvider.overrideWith(
      (ref) => const AsyncData<List<ReservationMobile>>([]),
    ),
  ],
  child: MaterialApp(
    locale: const Locale('id', 'ID'),
    supportedLocales: const [Locale('id', 'ID')],
    localizationsDelegates: GlobalMaterialLocalizations.delegates,
    home: home,
  ),
);

void main() {
  setUpAll(() async {
    await initializeDateFormatting('id_ID');
  });
  test(
    'Pesanan lama mempertahankan total asli tanpa membuat rincian dari tarif unit saat ini',
    () {
      final old = ReservationMobile.fromJson(reservationJson());
      expect(old.totalTagihan, 123456);
      expect(old.rincianHarga, isNull);
      expect(old.hargaPerMalam, 999000);
    },
  );
  test(
    'Repository mengirim persetujuan penawaran dan idempotensi tanpa nominal buatan mobile',
    () async {
      final adapter = PricingAdapter();
      final dio = Dio()..httpClientAdapter = adapter;
      final result = await ReservationRepository(dio).createReservation(
        idUnit: 'UNT-000001',
        checkin: DateTime(2030, 6, 10),
        checkout: DateTime(2030, 6, 11),
        quoteToken: 'quote',
        idempotencyKey: 'same-key',
      );
      expect(adapter.requests.single.data['quote_token'], 'quote');
      expect(adapter.requests.single.headers['Idempotency-Key'], 'same-key');
      expect(
        adapter.requests.single.data.containsKey('total_tagihan'),
        isFalse,
      );
      expect(result.rincianHarga!.subtotal, 200000);
    },
  );
  test(
    'Respons harga berubah dipertahankan sebagai penawaran baru tanpa retry otomatis',
    () async {
      final adapter = PricingAdapter(changed: true);
      final dio = Dio()..httpClientAdapter = adapter;
      await expectLater(
        ReservationRepository(dio).createReservation(
          idUnit: 'UNT-000001',
          checkin: DateTime(2030, 6, 10),
          checkout: DateTime(2030, 6, 11),
          quoteToken: 'old',
        ),
        throwsA(
          isA<PriceChangedException>()
              .having((e) => e.price.totalTagihan, 'total', 300000)
              .having((e) => e.quoteToken, 'quote', 'new-quote'),
        ),
      );
      expect(adapter.requests.length, 1);
    },
  );
  testWidgets(
    'Kartu tagihan menampilkan tanggal, tarif, subtotal dan total tersimpan',
    (tester) async {
      await tester.pumpWidget(
        app(
          PriceBreakdownCard(
            price: PriceBreakdown.fromJson(priceJson(300000)),
            totalTagihan: 280000,
          ),
        ),
      );
      expect(find.text('Rincian Tagihan'), findsOneWidget);
      expect(find.text('Subtotal'), findsOneWidget);
      expect(find.textContaining('Libur Uji'), findsNothing);
      await tester.tap(find.text('Tarif per malam'));
      await tester.pumpAndSettle();
      expect(
        find.text(formatTanggalPendek(DateTime(2030, 6, 10))),
        findsOneWidget,
      );
      expect(find.textContaining('Libur Uji'), findsOneWidget);
      expect(find.text(formatRupiah(300000)), findsOneWidget);
      expect(find.text(formatRupiah(280000)), findsOneWidget);
    },
  );
  testWidgets(
    'Detail pesanan lama menjelaskan rincian tidak tersedia dan tidak menampilkan tarif terkini sebagai tarif historis',
    (tester) async {
      await tester.pumpWidget(
        ProviderScope(
          overrides: [
            reservationDetailProvider('RES-000001').overrideWith(
              (ref) async => ReservationMobile.fromJson(reservationJson()),
            ),
          ],
          child: app(const DetailRiwayatPage(idReservasi: 'RES-000001')),
        ),
      );
      await tester.pumpAndSettle();
      await tester.scrollUntilVisible(
        find.textContaining('Rincian tarif per malam tidak tersedia'),
        300,
      );
      expect(
        find.textContaining('Rincian tarif per malam tidak tersedia'),
        findsOneWidget,
      );
      expect(find.textContaining(formatRupiah(999000)), findsNothing);
      expect(find.text(formatRupiah(123456)), findsWidgets);
      await tester.pumpWidget(const SizedBox());
    },
  );

  for (final nights in [1, 60]) {
    testWidgets(
      'Rincian $nights malam pada lebar 320 dan teks 200 persen tetap dapat dibuka dan dibaca',
      (tester) async {
        tester.view.physicalSize = const Size(320, 780);
        tester.view.devicePixelRatio = 1;
        addTearDown(tester.view.resetPhysicalSize);
        addTearDown(tester.view.resetDevicePixelRatio);
        final start = DateTime(2030, 12, 20);
        final price = PriceBreakdown(
          jumlahMalam: nights,
          rincianMalam: List.generate(
            nights,
            (index) => NightlyPrice(
              tanggal: DateUtils.addDaysToDate(start, index),
              tarif: 200000,
              subtotal: 200000,
              namaTarif: 'Tarif periode keluarga dengan keterangan panjang',
            ),
          ),
          subtotal: nights * 200000,
          totalTagihan: nights * 200000,
        );
        await tester.pumpWidget(
          app(
            MediaQuery(
              data: const MediaQueryData(textScaler: TextScaler.linear(2)),
              child: Scaffold(
                body: SingleChildScrollView(
                  child: PriceBreakdownCard(
                    price: price,
                    totalTagihan: price.totalTagihan,
                    showTotals: false,
                  ),
                ),
              ),
            ),
          ),
        );
        final semantics = tester.ensureSemantics();
        await tester.pump();
        expect(
          find.bySemanticsLabel(RegExp('Tarif per malam')),
          findsOneWidget,
        );
        await expectLater(tester, meetsGuideline(androidTapTargetGuideline));
        await tester.tap(find.text('Tarif per malam'));
        await tester.pumpAndSettle();
        final last = find.text(
          formatTanggalPendek(DateUtils.addDaysToDate(start, nights - 1)),
        );
        await tester.ensureVisible(last);
        await tester.pumpAndSettle();
        expect(last, findsOneWidget);
        expect(tester.takeException(), isNull);
        await tester.ensureVisible(
          find.text('Sembunyikan rincian tarif per malam'),
        );
        await tester.tap(find.text('Sembunyikan rincian tarif per malam'));
        await tester.pumpAndSettle();
        expect(last, findsNothing);
        expect(tester.takeException(), isNull);
        semantics.dispose();
      },
    );
  }
  testWidgets(
    'Harga berubah menunggu persetujuan kedua sebelum membuat pesanan dan mempertahankan key',
    (tester) async {
      tester.view.physicalSize = const Size(800, 1400);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.resetPhysicalSize);
      addTearDown(tester.view.resetDevicePixelRatio);
      final repository = ChangedPriceRepository();
      final router = GoRouter(
        routes: [
          GoRoute(
            path: '/',
            builder: (_, _) => const ReservasiPage(idUnit: 'UNT-000001'),
          ),
          GoRoute(
            path: '/riwayat/:id',
            builder: (_, state) => DetailRiwayatPage(
              idReservasi: state.pathParameters['id']!,
              initialReservation: state.extra as ReservationMobile,
            ),
          ),
        ],
      );
      addTearDown(router.dispose);
      await tester.pumpWidget(
        ProviderScope(
          overrides: [
            reservationRepositoryProvider.overrideWithValue(repository),
            myReservationsProvider.overrideWith((ref) async => const []),
            reservationDetailProvider('RES-000001').overrideWith(
              (ref) async => ReservationMobile.fromJson(
                reservationJson(price: priceJson(300000)),
              ),
            ),
            unitDetailProvider('UNT-000001').overrideWith(
              (ref) async => const UnitHomestay(
                idUnit: 'UNT-000001',
                namaUnit: 'Unit Uji',
                kategori: 'Kamar Luar',
                hargaPerMalam: 200000,
                kapasitas: 2,
                fasilitas: ['WiFi'],
                statusUnit: 'Tersedia',
              ),
            ),
            paymentSettingProvider.overrideWith(
              (ref) async => const PaymentSettingManual(
                namaBank: 'Bank Uji',
                nomorRekening: '0000',
                namaPemilikRekening: 'Uji',
                instruksiPembayaran: 'Fixture',
              ),
            ),
          ],
          child: MaterialApp.router(
            locale: const Locale('id', 'ID'),
            supportedLocales: const [Locale('id', 'ID')],
            localizationsDelegates: GlobalMaterialLocalizations.delegates,
            routerConfig: router,
          ),
        ),
      );
      await tester.pumpAndSettle();
      await tester.tap(find.text('Check-in').first);
      await tester.pumpAndSettle();
      final ok = MaterialLocalizations.of(
        tester.element(find.byType(DatePickerDialog)),
      ).okButtonLabel;
      await tester.tap(find.text(ok));
      await tester.pumpAndSettle();
      await tester.ensureVisible(
        find.widgetWithText(OutlinedButton, 'Check-out'),
      );
      await tester.tap(find.widgetWithText(OutlinedButton, 'Check-out'));
      await tester.pumpAndSettle();
      await tester.tap(find.text(ok));
      await tester.pumpAndSettle();
      await tester.ensureVisible(find.text('Cek Ketersediaan'));
      await tester.tap(find.text('Cek Ketersediaan'));
      await tester.pumpAndSettle();
      await tester.ensureVisible(find.text('Konfirmasi reservasi'));
      await tester.tap(find.text('Konfirmasi reservasi'));
      await tester.pumpAndSettle();
      expect(repository.tokens, ['old-quote']);
      await tester.scrollUntilVisible(
        find.text('Sebelumnya ${formatRupiah(200000)} / malam'),
        -250,
      );
      expect(find.text('Tarif berubah'), findsOneWidget);
      expect(find.text('Tarif per malam'), findsOneWidget);
      await tester.scrollUntilVisible(
        find.text('Setujui harga terbaru dan konfirmasi'),
        250,
      );
      expect(find.text('Setujui harga terbaru dan konfirmasi'), findsOneWidget);
      await tester.ensureVisible(
        find.text('Setujui harga terbaru dan konfirmasi'),
      );
      await tester.pumpAndSettle();
      await tester.tap(find.text('Setujui harga terbaru dan konfirmasi'));
      await tester.pumpAndSettle();
      expect(repository.tokens, ['old-quote', 'new-quote']);
      expect(repository.keys[0], repository.keys[1]);
      await tester.scrollUntilVisible(
        find.text('Nomor pesanan: RES-000001'),
        300,
      );
      expect(find.text('Nomor pesanan: RES-000001'), findsOneWidget);
      await tester.pumpWidget(const SizedBox());
    },
  );
}
