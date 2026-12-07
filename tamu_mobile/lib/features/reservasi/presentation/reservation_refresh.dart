import 'dart:async';

import 'package:flutter/widgets.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../auth/application/auth_controller.dart';
import '../../katalog/data/unit_repository.dart';
import '../../layanan/data/layanan_repository.dart';
import '../data/reservation_repository.dart';

/// Satu polling aplikasi, hanya saat foreground; halaman tidak membuat timer lain.
class ReservationRefreshScope extends ConsumerStatefulWidget {
  const ReservationRefreshScope({
    required this.child,
    required this.routePath,
    super.key,
  });
  final Widget child;
  final String Function() routePath;

  @override
  ConsumerState<ReservationRefreshScope> createState() =>
      _ReservationRefreshScopeState();
}

class _ReservationRefreshScopeState
    extends ConsumerState<ReservationRefreshScope>
    with WidgetsBindingObserver {
  Timer? _timer;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
  }

  void _refresh() {
    if (!mounted ||
        (WidgetsBinding.instance.lifecycleState != null &&
            WidgetsBinding.instance.lifecycleState !=
                AppLifecycleState.resumed) ||
        !ref.read(authControllerProvider).isLoggedIn) {
      return;
    }
    // Permintaan yang belum selesai tidak ditumpuk dengan polling berikutnya.
    if (!ref.read(myReservationsProvider).isLoading) {
      ref.invalidate(myReservationsProvider);
    }
    final path = widget
        .routePath()
        .split('/')
        .where((part) => part.isNotEmpty)
        .toList();
    if (path.isEmpty) {
      if (!ref.read(unitListProvider).isLoading) {
        ref.invalidate(unitListProvider);
      }
    } else if (path.first == 'unit' && path.length >= 2) {
      final provider = unitDetailProvider(path[1]);
      if (!ref.read(provider).isLoading) ref.invalidate(provider);
    } else if (path.first == 'riwayat' && path.length == 2) {
      final provider = reservationDetailProvider(path[1]);
      if (!ref.read(provider).isLoading) ref.invalidate(provider);
    }
    if (path.isEmpty || path.first == 'notifikasi') {
      if (!ref.read(guestNoticesProvider).isLoading) {
        ref.invalidate(guestNoticesProvider);
      }
    } else if (path.length == 3 &&
        path.first == 'riwayat' &&
        path.last == 'aduan') {
      final provider = guestTicketProvider(path[1]);
      if (!ref.read(provider).isLoading) ref.invalidate(provider);
    }
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed) _refresh();
  }

  @override
  void dispose() {
    _timer?.cancel();
    WidgetsBinding.instance.removeObserver(this);
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final loggedIn = ref.watch(
      authControllerProvider.select((state) => state.isLoggedIn),
    );
    if (loggedIn) {
      _timer ??= Timer.periodic(const Duration(seconds: 10), (_) => _refresh());
    } else {
      _timer?.cancel();
      _timer = null;
    }
    return widget.child;
  }
}
