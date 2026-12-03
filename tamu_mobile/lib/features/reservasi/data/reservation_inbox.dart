import 'dart:async';

import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../auth/application/auth_controller.dart';
import 'reservation_repository.dart';

bool canContinuePayment(ReservationMobile order, DateTime now) =>
    order.statusPesanan == 'Menunggu Pembayaran' &&
    order.payment?.isPaid != true &&
    order.payment?.needsReview != true &&
    order.payment?.isClosed != true &&
    order.batasPembayaran != null &&
    order.batasPembayaran!.isAfter(now);

bool requiresReservationAction(ReservationMobile order, DateTime now) =>
    canContinuePayment(order, now) ||
    order.payment?.needsReview == true ||
    order.statusPesanan == 'Menunggu Konfirmasi';

bool canUploadManualProof(ReservationMobile order, DateTime now) =>
    canContinuePayment(order, now) &&
    order.payment?.channel != 'MIDTRANS' &&
    (!order.automaticPaymentAvailable || order.payment?.channel == 'MANUAL');

/// Jangan menampilkan cache akun sebelumnya selama dependency akun dimuat ulang.
final reservationFeedProvider = Provider<AsyncValue<List<ReservationMobile>>>((
  ref,
) {
  final account = ref.watch(
    authControllerProvider.select(
      (state) => (state.status, state.user?.idUser),
    ),
  );
  if (account.$1 != AuthStatus.authenticated || account.$2 == null) {
    return const AsyncData([]);
  }
  final result = ref.watch(myReservationsProvider);
  return result.isReloading ? const AsyncLoading() : result;
});

final reservationClockProvider = Provider<DateTime Function()>(
  (ref) => DateTime.now,
);

/// Satu timer tenggat terdekat untuk seluruh konsumen; tidak memperbarui status DB.
final reservationMomentProvider = Provider.autoDispose<DateTime>((ref) {
  final now = ref.watch(reservationClockProvider)();
  final orders = ref.watch(reservationFeedProvider).valueOrNull ?? [];
  DateTime? next;
  for (final order in orders) {
    final deadline = order.batasPembayaran;
    if (canContinuePayment(order, now) &&
        (next == null || deadline!.isBefore(next))) {
      next = deadline;
    }
  }
  if (next != null) {
    final timer = Timer(
      next.difference(now) + const Duration(milliseconds: 20),
      ref.invalidateSelf,
    );
    ref.onDispose(timer.cancel);
  }
  return now;
}, dependencies: [reservationFeedProvider, reservationClockProvider]);

final actionableReservationsProvider =
    Provider.autoDispose<List<ReservationMobile>>((ref) {
      final now = ref.watch(reservationMomentProvider);
      final orders = ref.watch(reservationFeedProvider).valueOrNull ?? [];
      final result = orders
          .where((order) => requiresReservationAction(order, now))
          .toList();
      return result.isEmpty ? const [] : result;
    }, dependencies: [reservationMomentProvider, reservationFeedProvider]);

final paymentDueCountProvider = Provider.autoDispose<int>((ref) {
  final now = ref.watch(reservationMomentProvider);
  return ref
      .watch(actionableReservationsProvider)
      .where((order) => canContinuePayment(order, now))
      .length;
}, dependencies: [reservationMomentProvider, actionableReservationsProvider]);
