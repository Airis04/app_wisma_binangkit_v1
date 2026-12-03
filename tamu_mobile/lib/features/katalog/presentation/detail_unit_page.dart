import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../config/theme.dart';
import '../data/unit_repository.dart';
import 'unit_widgets.dart';

class DetailUnitPage extends ConsumerWidget {
  const DetailUnitPage({required this.idUnit, super.key});

  final String idUnit;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final unit = ref.watch(unitDetailProvider(idUnit));
    final inset = math.max(
      AppSpacing.page,
      (MediaQuery.sizeOf(context).width - 560) / 2,
    );

    return Scaffold(
      appBar: AppBar(title: const Text('Detail Unit')),
      body: unit.when(
        skipError: unit.hasValue,
        data: (data) => RefreshIndicator(
          onRefresh: () async {
            try {
              ref.invalidate(unitDetailProvider(idUnit));
              await ref.read(unitDetailProvider(idUnit).future);
            } catch (_) {
              if (!context.mounted) return;
              ScaffoldMessenger.of(context).showSnackBar(
                const SnackBar(content: Text('Gagal memuat ulang. Coba lagi.')),
              );
            }
          },
          child: _DetailContent(unit: data, inset: inset),
        ),
        error: (_, _) => SingleChildScrollView(
          padding: EdgeInsets.symmetric(horizontal: inset),
          child: UnitMessage(
            icon: Icons.cloud_off_outlined,
            title: 'Gagal memuat detail unit.',
            message: 'Periksa koneksi internet, lalu muat ulang.',
            onRetry: () => ref.invalidate(unitDetailProvider(idUnit)),
            isError: true,
          ),
        ),
        loading: () =>
            const LinearProgressIndicator(semanticsLabel: 'Memuat detail unit'),
      ),
      bottomNavigationBar: unit.maybeWhen(
        skipError: unit.hasValue,
        data: (data) => _BookingBar(
          unit: data,
          inset: inset,
          onBook: () => context.push('/unit/${data.idUnit}/pesan'),
        ),
        orElse: () => null,
      ),
    );
  }
}

class _DetailContent extends StatelessWidget {
  const _DetailContent({required this.unit, required this.inset});

  final UnitHomestay unit;
  final double inset;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final scheme = theme.colorScheme;
    final hint = switch (unit.statusUnit) {
      'Perawatan' => 'Unit ini sedang dalam perawatan.',
      'Terisi' => 'Anda masih bisa memilih tanggal lain.',
      _ => 'Pilih tanggal untuk melihat ketersediaan dan total biaya menginap.',
    };
    final photos = unit.fotos.isNotEmpty
        ? unit.fotos.map((foto) => foto.imageUrl).toList()
        : [if (unit.coverUrl case final url?) url];

    return ListView(
      physics: const AlwaysScrollableScrollPhysics(),
      padding: EdgeInsets.fromLTRB(inset, 8, inset, 24),
      children: [
        _UnitGallery(name: unit.namaUnit, photos: photos),
        const SizedBox(height: 20),
        Semantics(
          header: true,
          child: Text(unit.namaUnit, style: theme.textTheme.headlineSmall),
        ),
        const SizedBox(height: 8),
        Text(
          '${unit.kategori} · Kapasitas ${unit.kapasitas} orang',
          style: theme.textTheme.bodyLarge?.copyWith(
            color: scheme.onSurfaceVariant,
          ),
        ),
        const SizedBox(height: 12),
        Align(
          alignment: Alignment.centerLeft,
          child: UnitStatusLabel(status: unit.statusUnit),
        ),
        const SizedBox(height: 10),
        Text(
          hint,
          style: theme.textTheme.bodyMedium?.copyWith(
            color: scheme.onSurfaceVariant,
          ),
        ),
        const SizedBox(height: 20),
        const Divider(height: 1),
        const SizedBox(height: 20),
        Semantics(
          header: true,
          child: Text('Fasilitas', style: theme.textTheme.titleLarge),
        ),
        const SizedBox(height: 10),
        if (unit.fasilitas.isEmpty)
          Text(
            'Fasilitas belum dicatat.',
            style: theme.textTheme.bodyMedium?.copyWith(
              color: scheme.onSurfaceVariant,
            ),
          )
        else
          Wrap(
            spacing: 8,
            runSpacing: 8,
            children: [
              for (final item in unit.fasilitas)
                Chip(
                  label: Text(item),
                  backgroundColor: scheme.surfaceContainerLow,
                  side: BorderSide(color: scheme.outlineVariant),
                  avatar: Icon(
                    Icons.check,
                    size: 18,
                    color: scheme.onSecondaryContainer,
                  ),
                ),
            ],
          ),
      ],
    );
  }
}

class _UnitGallery extends StatefulWidget {
  const _UnitGallery({required this.name, required this.photos});

  final String name;
  final List<String> photos;

  @override
  State<_UnitGallery> createState() => _UnitGalleryState();
}

class _UnitGalleryState extends State<_UnitGallery> {
  int _page = 0;

  @override
  Widget build(BuildContext context) {
    final photos = widget.photos;
    final theme = Theme.of(context);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        AspectRatio(
          aspectRatio: 16 / 10,
          child: ClipRRect(
            borderRadius: BorderRadius.circular(AppRadius.lg),
            child: photos.length < 2
                ? UnitPhoto(
                    url: photos.firstOrNull,
                    label: 'Foto ${widget.name}',
                  )
                : PageView.builder(
                    itemCount: photos.length,
                    onPageChanged: (page) => setState(() => _page = page),
                    itemBuilder: (context, index) => UnitPhoto(
                      url: photos[index],
                      label:
                          'Foto ${index + 1} dari ${photos.length} untuk ${widget.name}',
                    ),
                  ),
          ),
        ),
        if (photos.length > 1)
          Padding(
            padding: const EdgeInsets.only(top: 8),
            child: Text(
              'Foto ${(_page + 1).clamp(1, photos.length)} dari ${photos.length}',
              textAlign: TextAlign.end,
              style: theme.textTheme.labelMedium?.copyWith(
                color: theme.colorScheme.onSurfaceVariant,
              ),
            ),
          ),
      ],
    );
  }
}

class _BookingBar extends StatelessWidget {
  const _BookingBar({
    required this.unit,
    required this.inset,
    required this.onBook,
  });

  final UnitHomestay unit;
  final double inset;
  final VoidCallback onBook;

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    final largeText = MediaQuery.textScalerOf(context).scale(14) > 18;
    final rate = UnitRate(amount: unit.hargaPerMalam);
    final button = FilledButton(
      onPressed: unit.bisaDipesan ? onBook : null,
      child: Text(
        unit.bisaDipesan ? 'Pilih tanggal' : 'Tidak dapat dipesan',
        textAlign: TextAlign.center,
      ),
    );

    return DecoratedBox(
      decoration: BoxDecoration(
        color: scheme.surfaceContainerLowest,
        border: Border(top: BorderSide(color: scheme.outlineVariant)),
      ),
      child: SafeArea(
        top: false,
        child: Padding(
          padding: EdgeInsets.symmetric(horizontal: inset, vertical: 12),
          child: LayoutBuilder(
            builder: (context, constraints) {
              if (largeText ||
                  constraints.maxWidth < 280 ||
                  !unit.bisaDipesan) {
                return Column(
                  mainAxisSize: MainAxisSize.min,
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [rate, const SizedBox(height: 8), button],
                );
              }
              return Row(
                children: [
                  Expanded(child: rate),
                  const SizedBox(width: 12),
                  button,
                ],
              );
            },
          ),
        ),
      ),
    );
  }
}
