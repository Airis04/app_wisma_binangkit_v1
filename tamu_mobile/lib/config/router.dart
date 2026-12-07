import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../features/auth/application/auth_controller.dart';
import '../features/auth/presentation/forgot_password_page.dart';
import '../features/auth/presentation/login_page.dart';
import '../features/auth/presentation/onboarding_page.dart';
import '../features/auth/presentation/splash_page.dart';
import '../features/katalog/presentation/detail_unit_page.dart';
import '../features/katalog/presentation/katalog_page.dart';
import '../features/layanan/presentation/layanan_pages.dart';
import '../features/layanan/presentation/guest_notices_page.dart';
import '../features/pengaturan/presentation/pengaturan_page.dart';
import '../features/reservasi/data/reservation_repository.dart';
import '../features/reservasi/presentation/reservasi_page.dart';
import '../features/reservasi/presentation/active_reservations_panel.dart';
import '../features/riwayat/presentation/detail_riwayat_page.dart';
import '../features/riwayat/presentation/riwayat_page.dart';

final appRouterProvider = Provider<GoRouter>((ref) {
  final authRefresh = _AuthRefreshListenable(ref);
  final router = GoRouter(
    initialLocation: '/',
    refreshListenable: authRefresh,
    redirect: (context, state) {
      // Auth memperbarui redirect, bukan membuat ulang router dan Page stack.
      final authState = ref.read(authControllerProvider);
      final isSplashRoute = state.uri.path == '/splash';
      final isOnboardingRoute = state.uri.path == '/onboarding';
      final isLoginRoute = state.uri.path == '/login';
      final isForgotPasswordRoute = state.uri.path == '/lupa-password';
      final isPublicAuthRoute =
          isSplashRoute ||
          isOnboardingRoute ||
          isLoginRoute ||
          isForgotPasswordRoute;

      if (authState.isChecking) {
        return isSplashRoute ? null : '/splash';
      }

      if (!authState.isLoggedIn) {
        if (!authState.hasSeenOnboarding) {
          return isOnboardingRoute ? null : '/onboarding';
        }
        return isLoginRoute || isForgotPasswordRoute ? null : '/login';
      }

      if (isPublicAuthRoute) return '/';
      return null;
    },
    routes: [
      GoRoute(path: '/splash', builder: (context, state) => const SplashPage()),
      GoRoute(
        path: '/onboarding',
        builder: (context, state) => const OnboardingPage(),
      ),
      GoRoute(path: '/login', builder: (context, state) => const LoginPage()),
      GoRoute(
        path: '/lupa-password',
        builder: (context, state) => const ForgotPasswordPage(),
      ),
      ShellRoute(
        builder: (context, state, child) => _MainShell(child: child),
        routes: [
          GoRoute(path: '/', builder: (context, state) => const KatalogPage()),
          GoRoute(
            path: '/riwayat',
            builder: (context, state) => RiwayatPage(
              onlyActive: state.uri.queryParameters['filter'] == 'aktif',
              notice: state.extra is PaymentHistoryNotice
                  ? state.extra as PaymentHistoryNotice
                  : null,
            ),
          ),
          GoRoute(
            path: '/pengaturan',
            builder: (context, state) => const PengaturanPage(),
          ),
        ],
      ),
      GoRoute(
        path: '/pengaturan/profil',
        builder: (context, state) => const EditAccountPage.profile(),
      ),
      GoRoute(
        path: '/pengaturan/kata-sandi',
        builder: (context, state) => const EditAccountPage.password(),
      ),
      // Detail dapat dibuka dari shell maupun dari formulir di root Navigator.
      // Jangan push shell yang sama kembali di atas halaman root (go_router 14).
      GoRoute(
        path: '/riwayat/:idReservasi',
        builder: (context, state) {
          final id = state.pathParameters['idReservasi'] ?? '';
          final initial = state.extra;
          return DetailRiwayatPage(
            idReservasi: id,
            focusSchedule: state.uri.queryParameters['tindakan'] == 'jadwal',
            initialReservation:
                initial is ReservationMobile && initial.idReservasi == id
                ? initial
                : null,
          );
        },
      ),
      GoRoute(
        path: '/unit/:idUnit',
        builder: (context, state) =>
            DetailUnitPage(idUnit: state.pathParameters['idUnit'] ?? ''),
      ),
      GoRoute(path: '/loyalitas', builder: (_, _) => const LoyaltyPage()),
      GoRoute(path: '/notifikasi', builder: (_, _) => const NoticePage()),
      GoRoute(
        path: '/riwayat/:idReservasi/aduan',
        builder: (_, state) =>
            TicketPage(reservation: state.pathParameters['idReservasi']!),
      ),
      GoRoute(
        path: '/unit/:idUnit/pesan',
        builder: (context, state) =>
            ReservasiPage(idUnit: state.pathParameters['idUnit'] ?? ''),
      ),
    ],
  );
  ref.onDispose(() {
    router.dispose();
    authRefresh.dispose();
  });
  return router;
});

class _AuthRefreshListenable extends ChangeNotifier {
  _AuthRefreshListenable(Ref ref) {
    _removeListener = ref
        .listen(
          authControllerProvider.select(
            (auth) =>
                (auth.isChecking, auth.isLoggedIn, auth.hasSeenOnboarding),
          ),
          (_, _) => notifyListeners(),
        )
        .close;
  }

  late final void Function() _removeListener;

  @override
  void dispose() {
    _removeListener();
    super.dispose();
  }
}

class _MainShell extends StatelessWidget {
  const _MainShell({required this.child});

  final Widget child;

  int _currentIndex(BuildContext context) {
    final location = GoRouterState.of(context).uri.path;
    if (location.startsWith('/riwayat')) return 1;
    if (location.startsWith('/pengaturan')) return 2;
    return 0;
  }

  void _onTap(BuildContext context, int index) {
    switch (index) {
      case 0:
        context.go('/');
        break;
      case 1:
        context.go('/riwayat');
        break;
      case 2:
        context.go('/pengaturan');
        break;
    }
  }

  @override
  Widget build(BuildContext context) {
    final index = _currentIndex(context);
    final largeText = MediaQuery.textScalerOf(context).scale(12) > 16;
    return Scaffold(
      body: child,
      bottomNavigationBar: NavigationBar(
        selectedIndex: index,
        onDestinationSelected: (i) => _onTap(context, i),
        height: largeText ? 88 : 72,
        destinations: const [
          NavigationDestination(
            icon: Icon(Icons.home_outlined),
            selectedIcon: Icon(Icons.home),
            label: 'Katalog',
          ),
          NavigationDestination(
            icon: HistoryPaymentIcon(),
            selectedIcon: HistoryPaymentIcon(selected: true),
            label: 'Riwayat',
          ),
          NavigationDestination(
            icon: Icon(Icons.settings_outlined),
            selectedIcon: Icon(Icons.settings),
            label: 'Pengaturan',
          ),
        ],
      ),
    );
  }
}
