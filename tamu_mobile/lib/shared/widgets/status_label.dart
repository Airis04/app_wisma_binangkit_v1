import 'package:flutter/material.dart';

import '../../config/theme.dart';

enum StatusTone {
  positive,
  attention,
  informational,
  negative,
  neutral;

  ({Color background, Color foreground}) colors(ColorScheme scheme) =>
      switch (this) {
        positive => (
          background: AppColors.successContainer,
          foreground: AppColors.onSuccessContainer,
        ),
        attention => (
          background: AppColors.attentionContainer,
          foreground: AppColors.onAttentionContainer,
        ),
        informational => (
          background: scheme.primaryContainer,
          foreground: scheme.onPrimaryContainer,
        ),
        negative => (
          background: scheme.errorContainer,
          foreground: scheme.onErrorContainer,
        ),
        neutral => (
          background: scheme.surfaceContainerHigh,
          foreground: scheme.onSurfaceVariant,
        ),
      };
}

class StatusLabel extends StatelessWidget {
  const StatusLabel({
    required this.text,
    required this.icon,
    required this.tone,
    super.key,
  });

  final String text;
  final IconData icon;
  final StatusTone tone;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final colors = tone.colors(theme.colorScheme);
    return DecoratedBox(
      decoration: BoxDecoration(
        color: colors.background,
        borderRadius: BorderRadius.circular(8),
      ),
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 9, vertical: 5),
        child: Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            Icon(icon, size: 16, color: colors.foreground),
            const SizedBox(width: 6),
            Flexible(
              child: Text(
                text,
                style: theme.textTheme.labelMedium?.copyWith(
                  color: colors.foreground,
                  fontWeight: FontWeight.w600,
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}
