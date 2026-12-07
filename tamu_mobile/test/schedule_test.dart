import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:intl/date_symbol_data_local.dart';
import 'package:tamu_mobile/config/theme.dart';
import 'package:tamu_mobile/features/reservasi/data/reservation_repository.dart';
import 'package:tamu_mobile/features/reservasi/data/reservation_schedule.dart';
import 'package:tamu_mobile/features/reservasi/presentation/payment_actions.dart';
import 'package:tamu_mobile/features/reservasi/presentation/schedule_panel.dart';

const offer = {
  'old_checkin': '2031-01-10',
  'old_checkout': '2031-01-11',
  'new_checkin': '2031-01-13',
  'new_checkout': '2031-01-14',
  'old_total': 250000,
  'new_total': 350000,
  'difference': 100000,
  'quote_token': 'token-baru',
};
const checkout =
    'https://app.sandbox.midtrans.com/snap/v3/redirection/session-1';

class ScheduleRepository extends ReservationRepository {
  ScheduleRepository(this.response) : super(Dio());

  final Map<String, dynamic> response;
  final calls = <(String, String, String?, String?)>[];

  @override
  Future<Map<String, dynamic>> scheduleAction(
    String reservation,
    String action, {
    DateTime? checkin,
    DateTime? checkout,
    String? token,
    String? requestId,
    String? key,
  }) async {
    calls.add((reservation, action, requestId, token));
    return response;
  }
}

Widget panel({
  Map<String, dynamic>? request,
  String? reason,
  bool eligible = false,
  required ScheduleRepository repository,
  Future<bool> Function(Uri)? launcher,
}) => ProviderScope(
  overrides: [
    reservationRepositoryProvider.overrideWithValue(repository),
    if (launcher != null) checkoutLauncherProvider.overrideWithValue(launcher),
  ],
  child: MaterialApp(
    theme: buildAppTheme(),
    home: Scaffold(
      body: SingleChildScrollView(
        child: SchedulePanel(
          order: ReservationMobile(
            idReservasi: 'RES-900001',
            idUnit: 'UNT-900001',
            tglCheckin: DateTime(2031, 1, 10),
            tglCheckout: DateTime(2031, 1, 11),
            totalTagihan: 250000,
            statusPesanan: 'Selesai',
            createdAt: DateTime(2031, 1, 8),
            schedule: ScheduleInfo.fromJson({
              'eligible': eligible,
              'reason': reason,
              if (request != null)
                'request': {'id': 'perubahan-1', ...offer, ...request},
            }),
          ),
        ),
      ),
    ),
  ),
);

void main() {
  setUpAll(() => initializeDateFormatting('id_ID'));

  testWidgets(
    'Tamu melihat alasan dari API dan tombol muncul saat memenuhi syarat',
    (tester) async {
      final repo = ScheduleRepository({});
      await tester.pumpWidget(
        panel(repository: repo, reason: 'Batas pengajuan sudah lewat.'),
      );
      expect(find.text('Batas pengajuan sudah lewat.'), findsOneWidget);
      expect(find.text('Ajukan Perubahan Jadwal'), findsNothing);
      await tester.pumpWidget(panel(repository: repo, eligible: true));
      expect(find.text('Ajukan Perubahan Jadwal'), findsOneWidget);
    },
  );

  testWidgets(
    'Penawaran baru menunggu persetujuan eksplisit pada ID yang sama',
    (tester) async {
      final repo = ScheduleRepository({});
      await tester.pumpWidget(
        panel(
          request: {
            'status': 'REQUOTE',
            'label': 'Konfirmasi harga baru',
            'quote': offer,
          },
          repository: repo,
        ),
      );
      await tester.tap(find.text('Tinjau harga baru'));
      await tester.pumpAndSettle();
      expect(repo.calls, isEmpty);
      expect(find.textContaining('Tarif berubah.'), findsOneWidget);
      expect(find.text('Total awal Rp 250.000'), findsWidgets);
      expect(find.text('Biaya tambahan Rp 100.000'), findsWidgets);
      await tester.tap(find.text('Setujui harga baru'));
      await tester.pumpAndSettle();
      expect(repo.calls, [
        ('RES-900001', 'confirm', 'perubahan-1', 'token-baru'),
      ]);
    },
  );

  testWidgets(
    'Checkout selisih memakai ID pengajuan dan tenggat WIB dari backend',
    (tester) async {
      final request = {
        ...offer,
        'id': 'perubahan-1',
        'status': 'AWAITING_PAYMENT',
        'label': 'Menunggu pembayaran selisih',
        'deadline': '2031-01-10T07:15:00Z',
        'checkout_url': checkout,
      };
      final repo = ScheduleRepository({'request': request});
      final urls = <Uri>[];
      await tester.pumpWidget(
        panel(
          request: request,
          repository: repo,
          launcher: (uri) async {
            urls.add(uri);
            return true;
          },
        ),
      );
      expect(find.textContaining('14:15 WIB'), findsOneWidget);
      expect(find.text('Jadwal awal tetap berlaku.'), findsOneWidget);
      await tester.tap(find.text('Bayar selisih dengan Midtrans'));
      await tester.pumpAndSettle();
      expect(repo.calls, [('RES-900001', 'open', 'perubahan-1', null)]);
      expect(urls, [Uri.parse(checkout)]);
      await tester.tap(find.text('Periksa pembayaran selisih'));
      await tester.pumpAndSettle();
      expect(repo.calls.last, ('RES-900001', 'check', 'perubahan-1', null));
      expect(urls, hasLength(1));
    },
  );

  testWidgets('Pembayaran terlambat tidak menawarkan checkout baru', (
    tester,
  ) async {
    await tester.pumpWidget(
      panel(
        request: {
          'status': 'EXPIRED',
          'label': 'Pembayaran selisih perlu diperiksa',
        },
        repository: ScheduleRepository({}),
      ),
    );
    expect(find.text('Pembayaran selisih perlu diperiksa'), findsOneWidget);
    expect(find.text('Jadwal awal tetap berlaku.'), findsOneWidget);
    expect(find.text('Bayar selisih dengan Midtrans'), findsNothing);
  });
}
