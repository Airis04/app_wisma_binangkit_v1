import 'package:flutter/material.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import 'config/router.dart';
import 'config/theme.dart';
import 'features/reservasi/presentation/reservation_refresh.dart';

class WismaBinangkitApp extends ConsumerWidget {
  const WismaBinangkitApp({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final router = ref.watch(appRouterProvider);
    return MaterialApp.router(
      title: 'Wisma Binangkit',
      debugShowCheckedModeBanner: false,
      theme: buildAppTheme(),
      routerConfig: router,
      builder: (context, child) => ReservationRefreshScope(
        routePath: () {
          final configuration = router.routerDelegate.currentConfiguration;
          return configuration.lastOrNull?.matchedLocation ??
              configuration.uri.path;
        },
        child: child ?? const SizedBox.shrink(),
      ),
      locale: const Locale('id', 'ID'),
      supportedLocales: const [Locale('id', 'ID')],
      localizationsDelegates: const [
        GlobalMaterialLocalizations.delegate,
        GlobalCupertinoLocalizations.delegate,
        GlobalWidgetsLocalizations.delegate,
      ],
    );
  }
}
