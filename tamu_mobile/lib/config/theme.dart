import 'package:flutter/material.dart';

/// Warna identitas yang juga dipakai oleh layar lama.
class AppColors {
  AppColors._();

  static const navy = Color(0xFF1E3A8A);
  static const navyHover = Color(0xFF162D6E);
  static const background = Color(0xFFF5F8FD);
  static const card = Color(0xFFFFFFFF);

  static const hijau = Color(0xFF187047);
  static const merah = Color(0xFFB42318);
  static const biruTerang = Color(0xFF3B82F6);
  static const successContainer = Color(0xFFE1F2E8);
  static const onSuccessContainer = Color(0xFF195035);
  static const attentionContainer = Color(0xFFFFF0CE);
  static const onAttentionContainer = Color(0xFF65440A);

  static const grayBorder = Color(0xFFD6E0EE);
  static const grayMuted = Color(0xFF46566D);
  static const grayText = Color(0xFF132238);
}

class AppRadius {
  AppRadius._();

  static const sm = 8.0;
  static const md = 12.0;
  static const lg = 16.0;
}

class AppSpacing {
  AppSpacing._();

  static const page = 16.0;
  static const section = 18.0;
}

ThemeData buildAppTheme() {
  final colorScheme = ColorScheme.fromSeed(
    seedColor: AppColors.navy,
    primary: AppColors.navy,
    onPrimary: AppColors.card,
    primaryContainer: const Color(0xFFDCE8FF),
    onPrimaryContainer: const Color(0xFF17346F),
    secondary: const Color(0xFF425D83),
    secondaryContainer: const Color(0xFFE5EDFA),
    onSecondaryContainer: const Color(0xFF233B5E),
    tertiary: const Color(0xFF355F80),
    tertiaryContainer: const Color(0xFFDCEEF9),
    onTertiaryContainer: const Color(0xFF1B405F),
    surface: AppColors.background,
    surfaceContainerLowest: AppColors.card,
    surfaceContainerLow: const Color(0xFFEEF4FD),
    surfaceContainer: const Color(0xFFE8EFF9),
    surfaceContainerHigh: const Color(0xFFE1EAF7),
    surfaceContainerHighest: const Color(0xFFD8E4F3),
    onSurface: AppColors.grayText,
    onSurfaceVariant: AppColors.grayMuted,
    outline: const Color(0xFF63748D),
    outlineVariant: AppColors.grayBorder,
    error: AppColors.merah,
    onError: AppColors.card,
    brightness: Brightness.light,
  );
  final base = ThemeData(
    colorScheme: colorScheme,
    scaffoldBackgroundColor: colorScheme.surface,
    useMaterial3: true,
    fontFamily: 'Roboto',
  );
  final type = base.textTheme;
  final buttonShape = RoundedRectangleBorder(
    borderRadius: BorderRadius.circular(AppRadius.md),
  );
  const buttonPadding = EdgeInsets.symmetric(horizontal: 16, vertical: 12);
  const buttonSize = Size(48, 48);
  final buttonText = type.labelLarge?.copyWith(fontWeight: FontWeight.w600);
  final fieldBorder = OutlineInputBorder(
    borderRadius: BorderRadius.circular(AppRadius.md),
    borderSide: BorderSide(color: colorScheme.outline),
  );

  return base.copyWith(
    textTheme: type.copyWith(
      headlineSmall: type.headlineSmall?.copyWith(fontWeight: FontWeight.w700),
      titleLarge: type.titleLarge?.copyWith(fontWeight: FontWeight.w700),
      titleMedium: type.titleMedium?.copyWith(fontWeight: FontWeight.w600),
    ),
    appBarTheme: AppBarTheme(
      backgroundColor: colorScheme.surface,
      foregroundColor: colorScheme.onSurface,
      elevation: 0,
      scrolledUnderElevation: 1,
      centerTitle: false,
      titleTextStyle: type.titleLarge?.copyWith(
        color: colorScheme.onSurface,
        fontWeight: FontWeight.w700,
      ),
    ),
    filledButtonTheme: FilledButtonThemeData(
      style: FilledButton.styleFrom(
        minimumSize: buttonSize,
        padding: buttonPadding,
        shape: buttonShape,
        textStyle: buttonText,
      ),
    ),
    elevatedButtonTheme: ElevatedButtonThemeData(
      style: ElevatedButton.styleFrom(
        backgroundColor: colorScheme.primary,
        foregroundColor: colorScheme.onPrimary,
        elevation: 0,
        minimumSize: buttonSize,
        padding: buttonPadding,
        shape: buttonShape,
        textStyle: buttonText,
      ),
    ),
    outlinedButtonTheme: OutlinedButtonThemeData(
      style: OutlinedButton.styleFrom(
        minimumSize: buttonSize,
        padding: buttonPadding,
        shape: buttonShape,
        textStyle: buttonText,
      ),
    ),
    textButtonTheme: TextButtonThemeData(
      style: TextButton.styleFrom(
        minimumSize: buttonSize,
        shape: buttonShape,
        textStyle: buttonText,
      ),
    ),
    inputDecorationTheme: InputDecorationThemeData(
      filled: true,
      fillColor: colorScheme.surfaceContainerLowest,
      contentPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 14),
      border: fieldBorder,
      enabledBorder: fieldBorder,
      focusedBorder: fieldBorder.copyWith(
        borderSide: BorderSide(color: colorScheme.primary, width: 2),
      ),
      errorBorder: fieldBorder.copyWith(
        borderSide: BorderSide(color: colorScheme.error),
      ),
      focusedErrorBorder: fieldBorder.copyWith(
        borderSide: BorderSide(color: colorScheme.error, width: 2),
      ),
    ),
    cardTheme: CardThemeData(
      color: colorScheme.surfaceContainerLowest,
      elevation: 0,
      margin: EdgeInsets.zero,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(AppRadius.lg),
        side: BorderSide(color: colorScheme.outlineVariant),
      ),
    ),
    progressIndicatorTheme: ProgressIndicatorThemeData(
      color: colorScheme.primary,
      linearTrackColor: colorScheme.surfaceContainerHighest,
    ),
    navigationBarTheme: NavigationBarThemeData(
      backgroundColor: colorScheme.surfaceContainer,
      indicatorColor: colorScheme.primaryContainer,
      elevation: 0,
      iconTheme: WidgetStateProperty.resolveWith(
        (states) => IconThemeData(
          color: states.contains(WidgetState.selected)
              ? colorScheme.primary
              : colorScheme.onSurfaceVariant,
        ),
      ),
      labelTextStyle: WidgetStateProperty.resolveWith(
        (states) => type.labelMedium?.copyWith(
          color: states.contains(WidgetState.selected)
              ? colorScheme.primary
              : colorScheme.onSurfaceVariant,
          fontWeight: FontWeight.w600,
        ),
      ),
    ),
  );
}
