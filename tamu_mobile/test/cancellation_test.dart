import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:intl/date_symbol_data_local.dart';
import 'package:tamu_mobile/config/theme.dart';
import 'package:tamu_mobile/features/reservasi/data/reservation_cancellation.dart';
import 'package:tamu_mobile/features/reservasi/data/reservation_repository.dart';
import 'package:tamu_mobile/features/reservasi/presentation/cancellation_panel.dart';
import 'package:tamu_mobile/shared/api/api_exception.dart';

final checkin = DateTime.utc(2031, 1, 10, 7);
final eligible = CancellationInfo(
  enabled: true,
  eligible: true,
  amountPaid: 250000,
  estimate: 125000,
  testPolicy: true,
  checkinAt: checkin,
);

ReservationMobile order(
  CancellationInfo? cancellation, {
  String status = 'Selesai',
}) => ReservationMobile(
  idReservasi: 'RES-900001',
  idUnit: 'UNT-900001',
  tglCheckin: DateTime.utc(2031, 1, 10),
  tglCheckout: DateTime.utc(2031, 1, 11),
  totalTagihan: 250000,
  statusPesanan: status,
  createdAt: DateTime.utc(2031, 1, 2),
  cancellation: cancellation,
);

class TestRepository extends ReservationRepository {
  TestRepository({this.firstError}) : super(Dio());
  final Object? firstError;
  final calls = <(String, String, String, int, RefundDestination?)>[];

  @override
  Future<CancellationInfo> submitCancellation({
    required String id,
    required String reason,
    required String key,
    required int expectedRefund,
    RefundDestination? destination,
  }) async {
    calls.add((id, reason, key, expectedRefund, destination));
    if (calls.length == 1) {
      throw firstError ?? ApiException(message: 'Koneksi gagal');
    }
    return CancellationInfo.fromJson({
      'enabled': true,
      'eligible': false,
      'request': {
        'status': 'PENDING',
        'label': 'Menunggu persetujuan admin',
        'estimate': expectedRefund,
        'refund_account_last4': destination?.accountNumber.substring(
          destination.accountNumber.length - 4,
        ),
      },
    });
  }
}

Widget mount(
  ReservationMobile reservation, {
  TestRepository? repo,
  TextScaler textScaler = TextScaler.noScaling,
}) => ProviderScope(
  overrides: [
    if (repo != null) reservationRepositoryProvider.overrideWithValue(repo),
  ],
  child: MaterialApp(
    theme: buildAppTheme(),
    builder: (context, child) => MediaQuery(
      data: MediaQuery.of(context).copyWith(textScaler: textScaler),
      child: child!,
    ),
    home: Scaffold(body: CancellationPanel(order: reservation)),
  ),
);

Finder field(String label) => find.widgetWithText(TextFormField, label);

Future<void> tapVisible(WidgetTester tester, String label) async {
  final target = find.text(label);
  await tester.ensureVisible(target);
  await tester.pumpAndSettle();
  await tester.tap(target);
  await tester.pumpAndSettle();
}

Future<void> fillField(WidgetTester tester, String label, String text) async {
  final target = field(label);
  await tester.ensureVisible(target);
  await tester.pumpAndSettle();
  await tester.enterText(target, text);
  await tester.pumpAndSettle();
}

void main() {
  setUpAll(() => initializeDateFormatting('id_ID'));

  testWidgets('Tamu melihat alasan kebijakan nonaktif', (tester) async {
    await tester.pumpWidget(
      mount(
        order(
          CancellationInfo.fromJson({
            'enabled': false,
            'eligible': false,
            'reason': 'Kebijakan pembatalan belum aktif.',
          }),
        ),
      ),
    );
    expect(find.text('Kebijakan pembatalan belum aktif.'), findsOneWidget);
    expect(find.text('Ajukan Pembatalan'), findsNothing);
  });

  testWidgets('Awal periode, tenggat lewat, dan gagal muat tampil berbeda', (
    tester,
  ) async {
    for (final (code, message) in [
      ('EARLY_RULE_MISSING', 'Aturan pembatalan lebih awal belum ditetapkan.'),
      ('DEADLINE_PASSED', 'Batas pengajuan pembatalan sudah lewat.'),
      ('LOAD_FAILED', 'Informasi pembatalan belum dapat dimuat.'),
    ]) {
      await tester.pumpWidget(
        mount(
          order(
            CancellationInfo.fromJson({
              'enabled': code != 'LOAD_FAILED',
              'eligible': false,
              'reason_code': code,
              'reason': message,
              'opens_at': '2031-01-09T07:00:00.000Z',
              'checkin_at': '2031-01-10T07:00:00.000Z',
            }),
          ),
        ),
      );
      expect(find.text(message), findsOneWidget);
      expect(find.text('Ajukan Pembatalan'), findsNothing);
      expect(
        find.textContaining('Periode pembatalan mendadak berlaku setelah'),
        code == 'EARLY_RULE_MISSING' ? findsOneWidget : findsNothing,
      );
      expect(
        find.text('Muat ulang informasi pembatalan'),
        code == 'LOAD_FAILED' ? findsOneWidget : findsNothing,
      );
    }
  });

  testWidgets('Estimasi nol menjelaskan refund tanpa memblokir pengajuan', (
    tester,
  ) async {
    await tester.pumpWidget(
      mount(
        order(
          const CancellationInfo(
            enabled: true,
            eligible: true,
            amountPaid: 250000,
            estimate: 0,
          ),
        ),
      ),
    );
    await tester.tap(find.text('Ajukan Pembatalan'));
    await tester.pumpAndSettle();
    expect(find.text('Estimasi refund Rp 0'), findsOneWidget);
    expect(
      find.textContaining('dapat diajukan dengan pengembalian Rp 0'),
      findsOneWidget,
    );
    expect(find.text('Kirim pengajuan'), findsOneWidget);
    expect(field('Nomor rekening'), findsNothing);
    expect(field('Nama bank'), findsNothing);
    expect(field('Nama pemilik rekening'), findsNothing);
  });

  testWidgets(
    'Refund positif memvalidasi rekening dan mempertahankan draf serta kunci saat kirim ulang',
    (tester) async {
      final repo = TestRepository();
      await tester.pumpWidget(mount(order(eligible), repo: repo));
      await tester.tap(find.text('Ajukan Pembatalan'));
      await tester.pumpAndSettle();
      expect(find.text('Dibayar Rp 250.000'), findsOneWidget);
      expect(
        find.text('Estimasi refund Rp 125.000 (aturan uji)'),
        findsOneWidget,
      );
      expect(find.textContaining('14:00 WIB'), findsOneWidget);
      expect(
        find.text('Pesanan tetap aktif sampai pembatalan disetujui.'),
        findsOneWidget,
      );
      await tapVisible(tester, 'Kirim pengajuan');
      expect(repo.calls, isEmpty);
      await fillField(tester, 'Alasan pembatalan', 'Perjalanan dibatalkan');
      await fillField(tester, 'Nama bank', 'Bank Uji');
      await fillField(tester, 'Nomor rekening', '12AB');
      await fillField(tester, 'Nama pemilik rekening', 'Tamu Uji');
      await tapVisible(tester, 'Kirim pengajuan');
      expect(find.text('Masukkan nomor rekening 6–24 digit.'), findsOneWidget);
      expect(repo.calls, isEmpty);
      await fillField(tester, 'Nomor rekening', '0012 3456-7890');
      await tapVisible(tester, 'Kirim pengajuan');
      expect(find.text('Koneksi gagal'), findsOneWidget);
      expect(find.text('Perjalanan dibatalkan'), findsOneWidget);
      expect(find.text('0012 3456-7890'), findsOneWidget);
      await tapVisible(tester, 'Coba lagi');
      expect(repo.calls, hasLength(2));
      expect(repo.calls.last.$3, repo.calls.first.$3);
      expect(repo.calls.last.$4, 125000);
      expect(repo.calls.last.$5?.toJson(), repo.calls.first.$5?.toJson());
      expect(repo.calls.last.$5?.accountNumber, '001234567890');
      expect(repo.calls.first.$1, 'RES-900001');
      expect(field('Nomor rekening'), findsNothing);
      expect(find.text('Menunggu persetujuan admin'), findsOneWidget);
    },
  );

  testWidgets('Pengajuan menunggu tetap tampil setelah detail dibuka ulang', (
    tester,
  ) async {
    await tester.pumpWidget(
      mount(
        order(
          CancellationInfo.fromJson({
            'enabled': true,
            'eligible': false,
            'request': {
              'status': 'PENDING',
              'label': 'Menunggu persetujuan admin',
              'estimate': 0,
            },
          }),
        ),
      ),
    );
    expect(find.text('Menunggu persetujuan admin'), findsOneWidget);
    expect(find.text('Estimasi refund Rp 0'), findsOneWidget);
    expect(
      find.text('Pesanan tetap aktif sampai pembatalan disetujui.'),
      findsOneWidget,
    );
    expect(find.text('Refund selesai'), findsNothing);
    expect(find.text('Ajukan Pembatalan'), findsNothing);
  });

  testWidgets('Form pembatalan dapat dipakai pada 320 dp dan teks 200%', (
    tester,
  ) async {
    await tester.binding.setSurfaceSize(const Size(320, 560));
    addTearDown(() => tester.binding.setSurfaceSize(null));
    await tester.pumpWidget(
      mount(order(eligible), textScaler: const TextScaler.linear(2)),
    );
    await tester.tap(find.text('Ajukan Pembatalan'));
    await tester.pumpAndSettle();
    await tester.ensureVisible(field('Nomor rekening'));
    await tester.pumpAndSettle();
    expect(field('Nomor rekening').hitTestable(), findsOneWidget);
    await tester.ensureVisible(find.text('Kirim pengajuan'));
    await tester.pumpAndSettle();
    expect(find.text('Kirim pengajuan').hitTestable(), findsOneWidget);
    expect(tester.takeException(), isNull);
  });

  testWidgets(
    'Estimasi terbaru ditampilkan sebelum tamu dapat mengirim ulang',
    (tester) async {
      final request = RequestOptions();
      final repo = TestRepository(
        firstError: DioException(
          requestOptions: request,
          error: ApiException(
            message: 'Estimasi refund berubah.',
            code: 'CANCELLATION_ESTIMATE_CHANGED',
          ),
          response: Response(
            requestOptions: request,
            statusCode: 409,
            data: {
              'data': {'enabled': true, 'eligible': true, 'estimate': 0},
            },
          ),
        ),
      );
      await tester.pumpWidget(mount(order(eligible), repo: repo));
      await tapVisible(tester, 'Ajukan Pembatalan');
      await fillField(tester, 'Alasan pembatalan', 'Perjalanan dibatalkan');
      await fillField(tester, 'Nama bank', 'Bank Uji');
      await fillField(tester, 'Nomor rekening', '001234567890');
      await fillField(tester, 'Nama pemilik rekening', 'Tamu Uji');
      await tapVisible(tester, 'Kirim pengajuan');
      expect(find.text('Estimasi refund berubah.'), findsOneWidget);
      expect(find.text('Estimasi refund Rp 0'), findsOneWidget);
      expect(find.text('Perjalanan dibatalkan'), findsOneWidget);
      expect(field('Nomor rekening'), findsNothing);
      expect(repo.calls, hasLength(1));
      await tapVisible(tester, 'Kirim pengajuan');
      expect(repo.calls, hasLength(2));
      expect(repo.calls.last.$4, 0);
      expect(repo.calls.last.$5, isNull);
      expect(repo.calls.last.$3, isNot(repo.calls.first.$3));
    },
  );

  testWidgets(
    'Pesanan batal menampilkan refund diproses lalu selesai sesuai data backend',
    (tester) async {
      for (final step in [
        ('Refund diproses', null),
        ('Refund selesai', checkin),
      ]) {
        await tester.pumpWidget(
          mount(
            order(
              CancellationInfo(
                enabled: false,
                eligible: false,
                request: CancellationRequest(
                  status: 'APPROVED',
                  label: step.$1,
                  estimate: 125000,
                  refundAmount: 125000,
                  refundCompletedAt: step.$2,
                ),
              ),
              status: 'Batal',
            ),
          ),
        );
        expect(find.text(step.$1), findsOneWidget);
        expect(find.text('Nominal refund Rp 125.000'), findsOneWidget);
        if (step.$2 != null) {
          expect(find.textContaining('Dicatat selesai'), findsOneWidget);
        }
        expect(find.text('Ajukan Pembatalan'), findsNothing);
      }
    },
  );

  testWidgets(
    'Penolakan menyertakan alasan, dan pesanan tanpa kelayakan tidak bisa mengajukan',
    (tester) async {
      await tester.pumpWidget(
        mount(
          order(
            const CancellationInfo(
              enabled: true,
              eligible: false,
              request: CancellationRequest(
                status: 'REJECTED',
                label: 'Pembatalan ditolak',
                estimate: 125000,
                decisionReason: 'Pengajuan perlu diperiksa',
              ),
            ),
          ),
        ),
      );
      expect(
        find.text('Alasan penolakan: Pengajuan perlu diperiksa'),
        findsOneWidget,
      );
      expect(find.text('Ajukan Pembatalan'), findsNothing);
      await tester.pumpWidget(
        mount(order(null, status: 'Menunggu Konfirmasi')),
      );
      expect(find.text('Ajukan Pembatalan'), findsNothing);
    },
  );
}
