import 'dart:math' as math;

import 'package:cached_network_image/cached_network_image.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../config/theme.dart';
import '../../../shared/widgets/wisma_brand_mark.dart';
import '../../auth/application/auth_controller.dart';
import '../../layanan/presentation/guest_notices_page.dart';
import '../../reservasi/data/reservation_repository.dart';
import '../../reservasi/presentation/active_reservations_panel.dart';
import '../data/unit_repository.dart';
import 'unit_widgets.dart';

class KatalogPage extends ConsumerWidget {
  const KatalogPage({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final units = ref.watch(unitListProvider);
    final user = ref.watch(authControllerProvider).user;
    final theme = Theme.of(context);
    final space = math.max(
      AppSpacing.page,
      (MediaQuery.sizeOf(context).width - 560) / 2,
    );
    final inset = EdgeInsets.symmetric(horizontal: space);

    return Scaffold(
      appBar: AppBar(
        title: Text(
          'Wisma Binangkit',
          maxLines: 1,
          overflow: TextOverflow.ellipsis,
          style: TextStyle(color: theme.colorScheme.primary),
        ),
        actions: [
          const GuestNoticeButton(),
          IconButton(
            tooltip: 'Pengaturan Akun',
            onPressed: () => context.push('/pengaturan'),
            icon: _ProfileIcon(photoUrl: user?.fotoProfilUrl),
          ),
          const SizedBox(width: 4),
        ],
      ),
      body: RefreshIndicator(
        onRefresh: () async {
          try {
            await Future.wait([
              ref.refresh(unitListProvider.future),
              ref.refresh(myReservationsProvider.future),
            ]);
          } catch (_) {
            if (!context.mounted) return;
            ScaffoldMessenger.of(context).showSnackBar(
              const SnackBar(content: Text('Gagal memuat ulang. Coba lagi.')),
            );
          }
        },
        child: CustomScrollView(
          physics: const AlwaysScrollableScrollPhysics(),
          slivers: [
            SliverPadding(
              padding: inset.copyWith(top: 12, bottom: 8),
              sliver: SliverToBoxAdapter(
                child: _CatalogGreeting(name: user?.namaLengkap ?? 'Tamu'),
              ),
            ),
            SliverPadding(
              padding: inset,
              sliver: const SliverToBoxAdapter(
                child: CatalogReservationReminder(),
              ),
            ),
            ...units.when<List<Widget>>(
              skipError: units.valueOrNull?.isNotEmpty ?? false,
              data: (data) => data.isEmpty
                  ? [
                      SliverPadding(
                        padding: inset,
                        sliver: SliverFillRemaining(
                          hasScrollBody: false,
                          child: UnitMessage(
                            icon: Icons.king_bed_outlined,
                            title: 'Belum ada unit',
                            message:
                                'Muat ulang untuk melihat daftar unit terbaru.',
                            onRetry: () => ref.invalidate(unitListProvider),
                          ),
                        ),
                      ),
                    ]
                  : [
                      SliverPadding(
                        padding: inset.copyWith(top: 18, bottom: 10),
                        sliver: SliverToBoxAdapter(
                          child: Semantics(
                            header: true,
                            child: Text(
                              'Pilihan kamar',
                              style: theme.textTheme.titleLarge,
                            ),
                          ),
                        ),
                      ),
                      SliverPadding(
                        padding: inset.copyWith(bottom: 20),
                        sliver: SliverList.separated(
                          itemCount: data.length,
                          separatorBuilder: (_, _) =>
                              const SizedBox(height: 16),
                          itemBuilder: (context, index) {
                            final unit = data[index];
                            return _UnitCard(
                              key: ValueKey(unit.idUnit),
                              unit: unit,
                              onOpen: () {
                                ref.invalidate(unitDetailProvider(unit.idUnit));
                                context.push('/unit/${unit.idUnit}');
                              },
                            );
                          },
                        ),
                      ),
                    ],
              error: (_, _) => [
                SliverPadding(
                  padding: inset,
                  sliver: SliverFillRemaining(
                    hasScrollBody: false,
                    child: UnitMessage(
                      icon: Icons.cloud_off_outlined,
                      title: 'Gagal memuat katalog unit.',
                      message: 'Periksa koneksi internet, lalu muat ulang.',
                      onRetry: () => ref.invalidate(unitListProvider),
                      isError: true,
                    ),
                  ),
                ),
              ],
              loading: () => [
                SliverPadding(
                  padding: inset.copyWith(top: 24, bottom: 20),
                  sliver: const SliverToBoxAdapter(child: _CatalogLoading()),
                ),
              ],
            ),
          ],
        ),
      ),
    );
  }
}

class _CatalogGreeting extends StatelessWidget {
  const _CatalogGreeting({required this.name});

  final String name;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final scheme = theme.colorScheme;
    return Row(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Expanded(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                'Halo, $name',
                maxLines: 2,
                overflow: TextOverflow.ellipsis,
                style: theme.textTheme.headlineSmall,
              ),
              const SizedBox(height: 6),
              Row(
                children: [
                  Icon(
                    Icons.location_on_outlined,
                    size: 17,
                    color: scheme.onSurfaceVariant,
                  ),
                  const SizedBox(width: 5),
                  Flexible(
                    child: Text(
                      'Pangandaran',
                      style: theme.textTheme.bodyMedium?.copyWith(
                        color: scheme.onSurfaceVariant,
                      ),
                    ),
                  ),
                ],
              ),
            ],
          ),
        ),
        if (MediaQuery.textScalerOf(context).scale(16) <= 20) ...[
          const SizedBox(width: 12),
          Padding(
            padding: const EdgeInsets.only(top: 4),
            child: ExcludeSemantics(
              child: SizedBox(
                width: 54,
                height: 36,
                child: FittedBox(
                  child: WismaBrandMark(color: scheme.primary, compact: true),
                ),
              ),
            ),
          ),
        ],
      ],
    );
  }
}

class _ProfileIcon extends StatelessWidget {
  const _ProfileIcon({required this.photoUrl});

  final String? photoUrl;

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    final avatar = Icon(Icons.person_outline, color: scheme.onPrimaryContainer);
    final url = photoUrl;
    return CircleAvatar(
      radius: 17,
      backgroundColor: scheme.primaryContainer,
      child: url == null || url.isEmpty
          ? avatar
          : ClipOval(
              child: CachedNetworkImage(
                imageUrl: url,
                width: 34,
                height: 34,
                fit: BoxFit.cover,
                placeholder: (_, _) => avatar,
                errorWidget: (_, _, _) => avatar,
              ),
            ),
    );
  }
}

class _UnitCard extends StatelessWidget {
  const _UnitCard({required this.unit, required this.onOpen, super.key});

  final UnitHomestay unit;
  final VoidCallback onOpen;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final scheme = theme.colorScheme;
    return Card(
      clipBehavior: Clip.antiAlias,
      child: InkWell(
        onTap: onOpen,
        canRequestFocus: false,
        excludeFromSemantics: true,
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            AspectRatio(
              aspectRatio: 16 / 9,
              child: UnitPhoto(
                url: unit.coverUrl,
                label: 'Foto ${unit.namaUnit}',
              ),
            ),
            Padding(
              padding: const EdgeInsets.all(14),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(unit.namaUnit, style: theme.textTheme.titleLarge),
                  const SizedBox(height: 5),
                  Text(
                    '${unit.kategori} · ${unit.kapasitas} orang',
                    style: theme.textTheme.bodyMedium?.copyWith(
                      color: scheme.onSurfaceVariant,
                    ),
                  ),
                  const SizedBox(height: 10),
                  UnitStatusLabel(status: unit.statusUnit),
                  const SizedBox(height: 12),
                  Divider(height: 1, color: scheme.outlineVariant),
                  const SizedBox(height: 12),
                  LayoutBuilder(
                    builder: (context, constraints) {
                      final largeText =
                          MediaQuery.textScalerOf(context).scale(14) > 18;
                      final price = UnitRate(amount: unit.hargaPerMalam);
                      final action = Semantics(
                        container: true,
                        label: 'Lihat detail ${unit.namaUnit}',
                        button: true,
                        excludeSemantics: true,
                        onTap: onOpen,
                        child: FilledButton(
                          onPressed: onOpen,
                          child: const Text(
                            'Lihat detail',
                            textAlign: TextAlign.center,
                          ),
                        ),
                      );
                      if (constraints.maxWidth < 260 || largeText) {
                        return Column(
                          crossAxisAlignment: CrossAxisAlignment.stretch,
                          children: [price, const SizedBox(height: 10), action],
                        );
                      }
                      return Row(
                        children: [
                          Expanded(child: price),
                          const SizedBox(width: 12),
                          action,
                        ],
                      );
                    },
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _CatalogLoading extends StatelessWidget {
  const _CatalogLoading();

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Semantics(
      liveRegion: true,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Text('Memuat daftar unit…', style: theme.textTheme.bodyMedium),
          const SizedBox(height: 12),
          Card(
            clipBehavior: Clip.antiAlias,
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                AspectRatio(
                  aspectRatio: 16 / 9,
                  child: ColoredBox(color: theme.colorScheme.surfaceContainer),
                ),
                const Padding(
                  padding: EdgeInsets.all(16),
                  child: ExcludeSemantics(child: LinearProgressIndicator()),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}
