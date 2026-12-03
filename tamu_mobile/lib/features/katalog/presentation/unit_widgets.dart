import 'package:cached_network_image/cached_network_image.dart';
import 'package:flutter/material.dart';

import '../../../shared/utils/format.dart';
import '../../../shared/widgets/status_label.dart';

class UnitPhoto extends StatelessWidget {
  const UnitPhoto({required this.url, required this.label, super.key});

  final String? url;
  final String label;

  @override
  Widget build(BuildContext context) {
    final url = this.url;
    final scheme = Theme.of(context).colorScheme;
    if (url == null) return const _PhotoPlaceholder();
    return LayoutBuilder(
      builder: (context, constraints) => CachedNetworkImage(
        imageUrl: url,
        fit: BoxFit.cover,
        memCacheWidth:
            (constraints.maxWidth * MediaQuery.devicePixelRatioOf(context))
                .ceil(),
        fadeInDuration: MediaQuery.disableAnimationsOf(context)
            ? Duration.zero
            : const Duration(milliseconds: 180),
        fadeOutDuration: Duration.zero,
        imageBuilder: (_, image) => Semantics(
          image: true,
          label: label,
          child: Image(
            image: image,
            fit: BoxFit.cover,
            excludeFromSemantics: true,
          ),
        ),
        placeholder: (_, _) => ColoredBox(
          color: scheme.surfaceContainer,
          child: Align(
            alignment: Alignment.bottomCenter,
            child: LinearProgressIndicator(semanticsLabel: 'Memuat foto'),
          ),
        ),
        errorWidget: (_, _, _) => const _PhotoPlaceholder(failed: true),
      ),
    );
  }
}

class _PhotoPlaceholder extends StatelessWidget {
  const _PhotoPlaceholder({this.failed = false});

  final bool failed;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final scheme = theme.colorScheme;
    return ColoredBox(
      color: scheme.surfaceContainer,
      child: Center(
        child: Padding(
          padding: const EdgeInsets.all(12),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Icon(
                failed ? Icons.broken_image_outlined : Icons.bed_outlined,
                size: 32,
                color: scheme.onSurfaceVariant,
              ),
              const SizedBox(height: 6),
              Text(
                failed ? 'Foto gagal dimuat' : 'Foto belum tersedia',
                textAlign: TextAlign.center,
                style: theme.textTheme.labelMedium?.copyWith(
                  color: scheme.onSurfaceVariant,
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class UnitStatusLabel extends StatelessWidget {
  const UnitStatusLabel({required this.status, super.key});

  final String status;

  @override
  Widget build(BuildContext context) {
    final (text, icon, tone) = switch (status) {
      'Tersedia' => (status, Icons.check_circle_outline, StatusTone.positive),
      'Terisi' => (
        'Terisi hari ini',
        Icons.event_busy_outlined,
        StatusTone.attention,
      ),
      'Perawatan' => (status, Icons.build_outlined, StatusTone.negative),
      _ => (status, Icons.info_outline, StatusTone.neutral),
    };
    return StatusLabel(text: text, icon: icon, tone: tone);
  }
}

class UnitRate extends StatelessWidget {
  const UnitRate({required this.amount, super.key});

  final int amount;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final scheme = theme.colorScheme;
    return Column(
      mainAxisSize: MainAxisSize.min,
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(
          'Tarif dasar',
          style: theme.textTheme.labelMedium?.copyWith(
            color: scheme.onSurfaceVariant,
          ),
        ),
        Wrap(
          spacing: 6,
          crossAxisAlignment: WrapCrossAlignment.center,
          children: [
            Text(
              formatRupiah(amount),
              style: theme.textTheme.titleMedium?.copyWith(
                color: scheme.primary,
                fontWeight: FontWeight.w700,
              ),
            ),
            Text(
              '/ malam',
              style: theme.textTheme.bodySmall?.copyWith(
                color: scheme.onSurfaceVariant,
              ),
            ),
          ],
        ),
      ],
    );
  }
}

class UnitMessage extends StatelessWidget {
  const UnitMessage({
    required this.icon,
    required this.title,
    required this.message,
    required this.onRetry,
    this.isError = false,
    super.key,
  });

  final IconData icon;
  final String title;
  final String message;
  final VoidCallback onRetry;
  final bool isError;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final scheme = theme.colorScheme;
    return Center(
      child: Padding(
        padding: const EdgeInsets.symmetric(vertical: 24),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Icon(
              icon,
              size: 34,
              color: isError ? scheme.error : scheme.primary,
            ),
            const SizedBox(height: 12),
            Text(
              title,
              textAlign: TextAlign.center,
              style: theme.textTheme.titleLarge,
            ),
            const SizedBox(height: 6),
            Text(
              message,
              textAlign: TextAlign.center,
              style: theme.textTheme.bodyMedium?.copyWith(
                color: scheme.onSurfaceVariant,
              ),
            ),
            const SizedBox(height: 12),
            OutlinedButton(onPressed: onRetry, child: const Text('Muat ulang')),
          ],
        ),
      ),
    );
  }
}
