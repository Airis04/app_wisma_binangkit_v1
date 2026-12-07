import 'package:cached_network_image/cached_network_image.dart';
import 'package:flutter/material.dart';

import '../../../config/env.dart';

class ActivityAvatar extends StatelessWidget {
  const ActivityAvatar({
    required this.name,
    this.photo,
    this.system = false,
    this.size = 40,
    super.key,
  });

  final String name;
  final String? photo;
  final bool system;
  final double size;

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    final path = photo;
    final localPhoto =
        path != null &&
        RegExp(
          r'^/uploads/profiles/[\w-]+\.(webp|png|jpe?g)$',
          caseSensitive: false,
        ).hasMatch(path);
    final origin = AppEnv.apiBaseUrl.replaceFirst(RegExp(r'/api/?$'), '');
    final initials = name
        .trim()
        .split(RegExp(r'\s+'))
        .where((part) => part.isNotEmpty)
        .take(2)
        .map((part) => part.characters.first.toUpperCase())
        .join();
    final fallback = Center(
      child: system || initials.isEmpty
          ? Icon(
              system ? Icons.notifications_none : Icons.person_outline,
              size: size / 2,
              color: scheme.onPrimaryContainer,
            )
          : Text(
              initials,
              maxLines: 1,
              textScaler: TextScaler.noScaling,
              style: Theme.of(context).textTheme.labelLarge?.copyWith(
                color: scheme.onPrimaryContainer,
              ),
            ),
    );
    return ExcludeSemantics(
      child: SizedBox.square(
        dimension: size,
        child: ClipOval(
          child: ColoredBox(
            color: scheme.primaryContainer,
            child: localPhoto
                ? CachedNetworkImage(
                    imageUrl: '$origin$path',
                    fit: BoxFit.cover,
                    placeholder: (_, _) => fallback,
                    errorWidget: (_, _, _) => fallback,
                  )
                : fallback,
          ),
        ),
      ),
    );
  }
}
