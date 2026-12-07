import 'dart:typed_data';
import 'package:flutter/foundation.dart' show debugPrint;
import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../config/env.dart';
import '../../../shared/api/api_exception.dart';
import '../../../shared/api/dio_client.dart';
import 'reservation_cancellation.dart';
import 'reservation_schedule.dart';
import '../../auth/application/auth_controller.dart';

class NightlyPrice {
  const NightlyPrice({
    required this.tanggal,
    required this.tarif,
    required this.subtotal,
    required this.namaTarif,
  });
  final DateTime tanggal;
  final int tarif;
  final int subtotal;
  final String namaTarif;
  factory NightlyPrice.fromJson(Map<String, dynamic> json) => NightlyPrice(
    tanggal: DateTime.parse(json['tanggal'] as String),
    tarif: json['tarif'] as int,
    subtotal: json['subtotal'] as int,
    namaTarif: json['nama_tarif'] as String,
  );
}

class PriceBreakdown {
  const PriceBreakdown({
    required this.jumlahMalam,
    required this.rincianMalam,
    required this.subtotal,
    required this.totalTagihan,
    this.discount = 0,
  });
  final int jumlahMalam;
  final List<NightlyPrice> rincianMalam;
  final int subtotal;
  final int totalTagihan;
  final int discount;
  factory PriceBreakdown.fromJson(Map<String, dynamic> json) => PriceBreakdown(
    jumlahMalam: json['jumlah_malam'] as int,
    rincianMalam: (json['rincian_malam'] as List)
        .map(
          (line) =>
              NightlyPrice.fromJson(Map<String, dynamic>.from(line as Map)),
        )
        .toList(),
    subtotal: json['subtotal'] as int,
    totalTagihan: json['total_tagihan'] as int,
    discount: json['diskon'] as int? ?? 0,
  );
}

class PriceChangedException extends ApiException {
  PriceChangedException({
    required super.message,
    required this.price,
    required this.quoteToken,
  }) : super(statusCode: 409);
  final PriceBreakdown price;
  final String quoteToken;
}

class ReservationMobile {
  const ReservationMobile({
    required this.idReservasi,
    required this.idUnit,
    required this.tglCheckin,
    required this.tglCheckout,
    required this.totalTagihan,
    required this.statusPesanan,
    required this.createdAt,
    this.buktiBayar,
    this.namaUnit,
    this.kategoriUnit,
    this.hargaPerMalam,
    this.kapasitasUnit,
    this.batasPembayaran,
    this.rincianHarga,
    this.payment,
    this.automaticPaymentAvailable = false,
    this.cancellation,
    this.cancellationLabel,
    this.cancellationPending = false,
    this.schedule,
    this.scheduleLabel,
    this.scheduleStatus,
    this.scheduleDeadline,
    this.scheduleNeedsReview = false,
    this.stayStatus,
    this.source,
  });

  final String idReservasi;
  final String idUnit;
  final DateTime tglCheckin;
  final DateTime tglCheckout;
  final int totalTagihan;
  final String statusPesanan;
  final DateTime createdAt;
  final String? buktiBayar;
  final String? namaUnit;
  final String? kategoriUnit;
  final int? hargaPerMalam;
  final int? kapasitasUnit;
  final DateTime? batasPembayaran;
  final PriceBreakdown? rincianHarga;
  final PaymentInfo? payment;
  final bool automaticPaymentAvailable;
  final CancellationInfo? cancellation;
  final String? cancellationLabel;
  final bool cancellationPending;
  final ScheduleInfo? schedule;
  final String? scheduleLabel, scheduleStatus;
  final DateTime? scheduleDeadline;
  final bool scheduleNeedsReview;
  final String? stayStatus, source;
  String get statusDisplay =>
      statusPesanan == 'Selesai' ? 'Terkonfirmasi' : statusPesanan;

  factory ReservationMobile.fromJson(Map<String, dynamic> json) {
    final unitJson = json['unit'];
    final cancellation = json['cancellation'];

    return ReservationMobile(
      idReservasi: json['id_reservasi'] as String,
      idUnit: json['id_unit'] as String,
      tglCheckin: DateTime.parse(json['tgl_checkin'] as String),
      tglCheckout: DateTime.parse(json['tgl_checkout'] as String),
      totalTagihan: json['total_tagihan'] as int,
      automaticPaymentAvailable: json['pembayaran_otomatis_tersedia'] == true,
      cancellation: cancellation is Map<String, dynamic>
          ? CancellationInfo.fromJson(cancellation)
          : null,
      cancellationLabel: json['cancellation_label'] as String?,
      cancellationPending: json['cancellation_pending'] == true,
      schedule: json['schedule'] is Map<String, dynamic>
          ? ScheduleInfo.fromJson(json['schedule'] as Map<String, dynamic>)
          : null,
      scheduleLabel: json['schedule_label'] as String?,
      scheduleStatus: json['schedule_status'] as String?,
      scheduleDeadline: DateTime.tryParse(
        json['schedule_deadline'] as String? ?? '',
      ),
      scheduleNeedsReview: json['schedule_needs_review'] == true,
      stayStatus: json['status_menginap'] as String?,
      source: json['sumber'] as String?,
      payment: json['pembayaran'] is Map<String, dynamic>
          ? PaymentInfo.fromJson(json['pembayaran'] as Map<String, dynamic>)
          : null,
      rincianHarga: json['rincian_harga'] is Map<String, dynamic>
          ? PriceBreakdown.fromJson(
              json['rincian_harga'] as Map<String, dynamic>,
            )
          : null,
      statusPesanan: json['status_pesanan'] as String,
      batasPembayaran: json['batas_pembayaran'] is String
          ? DateTime.parse(json['batas_pembayaran'] as String).toLocal()
          : null,
      createdAt: DateTime.parse(json['created_at'] as String),
      buktiBayar: json['bukti_bayar'] as String?,
      namaUnit: unitJson is Map<String, dynamic>
          ? unitJson['nama_unit'] as String?
          : null,
      kategoriUnit: unitJson is Map<String, dynamic>
          ? unitJson['kategori'] as String?
          : null,
      hargaPerMalam: unitJson is Map<String, dynamic>
          ? unitJson['harga_per_malam'] as int?
          : null,
      kapasitasUnit: unitJson is Map<String, dynamic>
          ? unitJson['kapasitas'] as int?
          : null,
    );
  }

  int get jumlahMalam =>
      DateTime.utc(tglCheckout.year, tglCheckout.month, tglCheckout.day)
          .difference(
            DateTime.utc(tglCheckin.year, tglCheckin.month, tglCheckin.day),
          )
          .inDays;

  String? get buktiBayarUrl {
    final path = buktiBayar;
    if (path == null || path.isEmpty) return null;
    if (path.startsWith('http://') || path.startsWith('https://')) return path;

    final origin = AppEnv.apiBaseUrl.replaceFirst(RegExp(r'/api/?$'), '');
    if (path.startsWith('/')) return '$origin$path';
    return '$origin/$path';
  }
}

class PaymentInfo {
  const PaymentInfo({
    required this.id,
    required this.channel,
    required this.status,
    required this.label,
    this.checkoutUrl,
    this.needsReview = false,
    this.providerError = false,
    this.checkoutStage,
    this.errorCode,
  });
  final String id, channel, status, label;
  final String? checkoutUrl;
  final String? checkoutStage, errorCode;
  final bool needsReview, providerError;
  bool get isPaid => status == 'PAID';
  bool get isClosed => ['FAILED', 'EXPIRED'].contains(status);
  factory PaymentInfo.fromJson(Map<String, dynamic> json) => PaymentInfo(
    id: json['id_pembayaran'] as String,
    channel: json['jalur'] as String,
    status: json['status'] as String,
    label: json['label'] as String,
    checkoutUrl: json['checkout_url'] as String?,
    needsReview: json['perlu_pemeriksaan'] == true,
    providerError: json['gangguan_provider'] == true,
    checkoutStage: json['status_checkout'] as String?,
    errorCode: json['kode_gangguan'] as String?,
  );
}

class AvailabilityResult {
  const AvailabilityResult({
    required this.available,
    required this.message,
    required this.jumlahMalam,
    required this.totalTagihan,
    this.reason,
    this.overlap,
    this.rincianHarga,
    this.quoteToken,
  });

  final bool available;
  final String message;
  final int jumlahMalam;
  final int totalTagihan;
  final String? reason;
  final ReservationOverlap? overlap;
  final PriceBreakdown? rincianHarga;
  final String? quoteToken;

  factory AvailabilityResult.fromChangedPrice(PriceChangedException error) =>
      AvailabilityResult(
        available: true,
        message: error.message,
        jumlahMalam: error.price.jumlahMalam,
        totalTagihan: error.price.totalTagihan,
        rincianHarga: error.price,
        quoteToken: error.quoteToken,
      );

  factory AvailabilityResult.fromJson(Map<String, dynamic> json) {
    final overlapJson = json['overlap'];

    return AvailabilityResult(
      available: json['available'] == true,
      message: json['message'] as String? ?? 'Status ketersediaan diterima.',
      jumlahMalam: json['jumlah_malam'] as int? ?? 0,
      totalTagihan: json['total_tagihan'] as int? ?? 0,
      reason: json['reason'] as String?,
      rincianHarga: json['rincian_harga'] is Map<String, dynamic>
          ? PriceBreakdown.fromJson(
              json['rincian_harga'] as Map<String, dynamic>,
            )
          : null,
      quoteToken: json['quote_token'] as String?,
      overlap: overlapJson is Map<String, dynamic>
          ? ReservationOverlap.fromJson(overlapJson)
          : null,
    );
  }
}

class ReservationOverlap {
  const ReservationOverlap({
    required this.idReservasi,
    required this.tglCheckin,
    required this.tglCheckout,
    required this.statusPesanan,
  });

  final String idReservasi;
  final DateTime tglCheckin;
  final DateTime tglCheckout;
  final String statusPesanan;

  factory ReservationOverlap.fromJson(Map<String, dynamic> json) {
    return ReservationOverlap(
      idReservasi: json['id_reservasi'] as String,
      tglCheckin: DateTime.parse(json['tgl_checkin'] as String),
      tglCheckout: DateTime.parse(json['tgl_checkout'] as String),
      statusPesanan: json['status_pesanan'] as String,
    );
  }
}

class PaymentSettingManual {
  const PaymentSettingManual({
    required this.namaBank,
    required this.nomorRekening,
    required this.namaPemilikRekening,
    required this.instruksiPembayaran,
  });

  final String namaBank;
  final String nomorRekening;
  final String namaPemilikRekening;
  final String instruksiPembayaran;

  factory PaymentSettingManual.fromJson(Map<String, dynamic> json) {
    return PaymentSettingManual(
      namaBank: json['nama_bank'] as String,
      nomorRekening: json['nomor_rekening'] as String,
      namaPemilikRekening: json['nama_pemilik_rekening'] as String,
      instruksiPembayaran: json['instruksi_pembayaran'] as String,
    );
  }
}

class ReservationRepository {
  ReservationRepository(this._dio);

  final Dio _dio;

  Future<Map<String, dynamic>> scheduleAction(
    String reservation,
    String action, {
    DateTime? checkin,
    DateTime? checkout,
    String? token,
    String? requestId,
    String? key,
  }) async {
    final response = await _dio.post<Map<String, dynamic>>(
      '/mobile/reservations/$reservation/schedule',
      options: key == null ? null : Options(headers: {'Idempotency-Key': key}),
      data: {
        'action': action,
        if (checkin != null) 'tgl_checkin': _dateOnly(checkin),
        if (checkout != null) 'tgl_checkout': _dateOnly(checkout),
        if (token != null) 'token': token,
        if (requestId != null) 'id': requestId,
      },
    );
    return _readData(response.data);
  }

  Future<ReservationMobile> choosePayment(String id, String channel) async {
    final response = await _dio.post<Map<String, dynamic>>(
      '/mobile/reservations/$id/payments',
      data: {'channel': channel},
    );
    final result = ReservationMobile.fromJson(_readData(response.data));
    final trace = response.headers.value('x-payment-trace-id');
    if (trace != null && RegExp(r'^[a-fA-F0-9-]{36}$').hasMatch(trace)) {
      debugPrint(
        '[payments] stage=checkout_api_response trace_id=$trace checkout_available=${result.payment?.checkoutUrl != null}',
      );
    }
    return result;
  }

  Future<ReservationMobile> checkPayment(String id) async {
    final response = await _dio.post<Map<String, dynamic>>(
      '/mobile/reservations/$id/payments/status',
    );
    return ReservationMobile.fromJson(_readData(response.data));
  }

  Future<PaymentSettingManual> fetchPaymentSetting() async {
    final response = await _dio.get<Map<String, dynamic>>(
      '/mobile/payment-settings',
    );

    return PaymentSettingManual.fromJson(_readData(response.data));
  }

  Future<AvailabilityResult> checkAvailability({
    required String idUnit,
    required DateTime checkin,
    required DateTime checkout,
    String? couponId,
  }) async {
    final response = await _dio.post<Map<String, dynamic>>(
      '/mobile/reservations/check-availability',
      data: {
        'id_unit': idUnit,
        'tgl_checkin': _dateOnly(checkin),
        'tgl_checkout': _dateOnly(checkout),
        if (couponId != null) 'coupon_id': couponId,
      },
    );

    return AvailabilityResult.fromJson(_readData(response.data));
  }

  Future<ReservationMobile> createReservation({
    required String idUnit,
    required DateTime checkin,
    required DateTime checkout,
    required String quoteToken,
    String? idempotencyKey,
    String? couponId,
  }) async {
    try {
      final response = await _dio.post<Map<String, dynamic>>(
        '/mobile/reservations',
        options: Options(
          headers: {
            if (idempotencyKey != null) 'Idempotency-Key': idempotencyKey,
          },
        ),
        data: {
          'id_unit': idUnit,
          'tgl_checkin': _dateOnly(checkin),
          'tgl_checkout': _dateOnly(checkout),
          'quote_token': quoteToken,
          if (couponId != null) 'coupon_id': couponId,
        },
      );

      return ReservationMobile.fromJson(_readData(response.data));
    } on DioException catch (error) {
      final body = error.response?.data;
      if (error.response?.statusCode == 409 &&
          body is Map<String, dynamic> &&
          (body['code'] == 'PRICE_CHANGED' ||
              body['code'] == 'PRICE_CONFIRMATION_REQUIRED') &&
          body['data'] is Map<String, dynamic>) {
        final data = body['data'] as Map<String, dynamic>;
        throw PriceChangedException(
          message: body['message'] as String,
          price: PriceBreakdown.fromJson(data),
          quoteToken: data['quote_token'] as String,
        );
      }
      rethrow;
    }
  }

  Future<ReservationMobile> uploadBuktiBayar({
    required String idReservasi,
    required String filePath,
  }) async {
    final formData = FormData.fromMap({
      'bukti_bayar': await MultipartFile.fromFile(filePath),
    });

    final response = await _dio.post<Map<String, dynamic>>(
      '/mobile/reservations/$idReservasi/bukti-bayar',
      data: formData,
      options: Options(contentType: 'multipart/form-data'),
    );

    return ReservationMobile.fromJson(_readData(response.data));
  }

  Future<List<ReservationMobile>> fetchMyReservations() async {
    final response = await _dio.get<Map<String, dynamic>>(
      '/mobile/reservations/me',
    );
    final data = _readRawData(response.data);

    if (data is! List) {
      throw ApiException(message: 'Format riwayat reservasi tidak valid.');
    }

    return data
        .whereType<Map<String, dynamic>>()
        .map(ReservationMobile.fromJson)
        .toList();
  }

  Future<Uint8List> fetchProof(String idReservasi) async {
    final response = await _dio.get<List<int>>(
      '/mobile/reservations/$idReservasi/bukti-bayar',
      options: Options(responseType: ResponseType.bytes),
    );
    return Uint8List.fromList(response.data!);
  }

  Future<ReservationMobile> fetchReservation(String idReservasi) async {
    final response = await _dio.get<Map<String, dynamic>>(
      '/mobile/reservations/$idReservasi',
    );

    return ReservationMobile.fromJson(_readData(response.data));
  }

  Future<CancellationInfo> submitCancellation({
    required String id,
    required String reason,
    required String key,
    required int expectedRefund,
    RefundDestination? destination,
  }) async {
    final response = await _dio.post<Map<String, dynamic>>(
      '/mobile/reservations/$id/cancellation',
      data: {
        'reason': reason,
        'expected_refund': expectedRefund,
        if (destination != null) 'refund_destination': destination.toJson(),
      },
      options: Options(headers: {'Idempotency-Key': key}),
    );
    return CancellationInfo.fromJson(_readData(response.data));
  }

  Map<String, dynamic> _readData(Map<String, dynamic>? body) {
    final data = _readRawData(body);

    if (data is! Map<String, dynamic>) {
      throw ApiException(message: 'Format reservasi tidak valid.');
    }

    return data;
  }

  Object? _readRawData(Map<String, dynamic>? body) {
    if (body == null) {
      throw ApiException(message: 'Respons server kosong.');
    }

    if (body['ok'] != true) {
      final message = body['message'];
      throw ApiException(
        message: message is String ? message : 'Permintaan gagal diproses.',
        statusCode: null,
      );
    }

    return body['data'];
  }
}

String _dateOnly(DateTime date) {
  final year = date.year.toString().padLeft(4, '0');
  final month = date.month.toString().padLeft(2, '0');
  final day = date.day.toString().padLeft(2, '0');
  return '$year-$month-$day';
}

final reservationRepositoryProvider = Provider<ReservationRepository>((ref) {
  return ReservationRepository(ref.watch(dioClientProvider));
});

final myReservationsProvider = FutureProvider<List<ReservationMobile>>((ref) {
  final userId = ref.watch(
    authControllerProvider.select((state) => state.user?.idUser),
  );
  if (userId == null) return const [];
  return ref.watch(reservationRepositoryProvider).fetchMyReservations();
});

final reservationDetailProvider =
    FutureProvider.family<ReservationMobile, String>((ref, idReservasi) {
      final userId = ref.watch(
        authControllerProvider.select((state) => state.user?.idUser),
      );
      if (userId == null) {
        throw ApiException(message: 'Silakan masuk kembali.', statusCode: 401);
      }
      return ref
          .watch(reservationRepositoryProvider)
          .fetchReservation(idReservasi);
    });

final paymentSettingProvider = FutureProvider<PaymentSettingManual>((ref) {
  return ref.watch(reservationRepositoryProvider).fetchPaymentSetting();
});

// Berkas privat dibaca dengan interceptor JWT dan tidak disimpan di cache gambar disk.
final proofImageProvider = FutureProvider.autoDispose.family<Uint8List, String>(
  (ref, id) {
    final userId = ref.watch(
      authControllerProvider.select((state) => state.user?.idUser),
    );
    if (userId == null) {
      throw ApiException(message: 'Silakan masuk kembali.', statusCode: 401);
    }
    return ref.watch(reservationRepositoryProvider).fetchProof(id);
  },
);
