import 'package:cached_network_image/cached_network_image.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:image_picker/image_picker.dart';

import '../../../config/theme.dart';
import '../../auth/application/auth_controller.dart';

class PengaturanPage extends ConsumerWidget {
  const PengaturanPage({super.key});

  Future<void> _confirmLogout(BuildContext context, WidgetRef ref) async {
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (dialogContext) => AlertDialog(
        title: const Text('Keluar dari akun?'),
        content: const Text('Anda perlu masuk kembali untuk melihat pesanan.'),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(dialogContext).pop(false),
            child: const Text('Batal'),
          ),
          TextButton(
            onPressed: () => Navigator.of(dialogContext).pop(true),
            child: const Text('Keluar'),
          ),
        ],
      ),
    );
    if (confirmed != true || !context.mounted) return;
    await ref.read(authControllerProvider.notifier).logout();
    if (context.mounted) context.go('/login');
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final auth = ref.watch(authControllerProvider);
    final user = auth.user;
    final theme = Theme.of(context);
    final scheme = theme.colorScheme;

    return Scaffold(
      appBar: AppBar(title: const Text('Pengaturan')),
      body: _SettingsBody(
        children: [
          Card(
            color: scheme.surfaceContainerLow,
            child: Padding(
              padding: const EdgeInsets.fromLTRB(16, 16, 16, 6),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    children: [
                      _ProfileAvatar(photoUrl: user?.fotoProfilUrl),
                      const SizedBox(width: 14),
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              user?.namaLengkap ?? 'Tamu',
                              style: theme.textTheme.titleLarge,
                            ),
                            if (user != null)
                              Text(
                                user.email,
                                style: theme.textTheme.bodyMedium?.copyWith(
                                  color: scheme.onSurfaceVariant,
                                ),
                              ),
                          ],
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 4),
                  TextButton.icon(
                    onPressed: user == null || auth.isLoading
                        ? null
                        : () => context.push('/pengaturan/profil'),
                    icon: const Icon(Icons.edit_outlined, size: 18),
                    label: const Text('Edit profil'),
                  ),
                ],
              ),
            ),
          ),
          const SizedBox(height: 24),
          _SettingsHeading('Aktivitas'),
          Card(
            clipBehavior: Clip.antiAlias,
            child: Column(
              children: [
                _SettingsTile(
                  icon: Icons.notifications_none,
                  label: 'Notifikasi',
                  onTap: () => context.push('/notifikasi'),
                ),
                const Divider(height: 1, indent: 52, endIndent: 16),
                _SettingsTile(
                  icon: Icons.local_offer_outlined,
                  label: 'Loyalitas dan kupon',
                  onTap: () => context.push('/loyalitas'),
                ),
              ],
            ),
          ),
          const SizedBox(height: 24),
          _SettingsHeading('Keamanan'),
          Card(
            clipBehavior: Clip.antiAlias,
            child: _SettingsTile(
              icon: Icons.lock_outline,
              label: 'Ganti kata sandi',
              onTap: user == null || auth.isLoading
                  ? null
                  : () => context.push('/pengaturan/kata-sandi'),
            ),
          ),
          const SizedBox(height: 12),
          Align(
            alignment: AlignmentDirectional.centerStart,
            child: TextButton.icon(
              onPressed: auth.isLoading
                  ? null
                  : () => _confirmLogout(context, ref),
              style: TextButton.styleFrom(foregroundColor: scheme.error),
              icon: const Icon(Icons.logout_outlined),
              label: const Text('Keluar dari akun'),
            ),
          ),
        ],
      ),
    );
  }
}

class EditAccountPage extends ConsumerStatefulWidget {
  const EditAccountPage.profile({super.key}) : _changePassword = false;

  const EditAccountPage.password({super.key}) : _changePassword = true;

  final bool _changePassword;

  @override
  ConsumerState<EditAccountPage> createState() => _EditAccountPageState();
}

class _EditAccountPageState extends ConsumerState<EditAccountPage> {
  final _formKey = GlobalKey<FormState>();
  final _name = TextEditingController();
  final _phone = TextEditingController();
  final _currentPassword = TextEditingController();
  final _newPassword = TextEditingController();
  final _confirmation = TextEditingController();

  bool _showPassword = false;
  bool _pickingPhoto = false;
  String? _errorMessage;

  @override
  void initState() {
    super.initState();
    final user = ref.read(authControllerProvider).user;
    _name.text = user?.namaLengkap ?? '';
    _phone.text = user?.noTelepon ?? '';
  }

  @override
  void dispose() {
    _name.dispose();
    _phone.dispose();
    _currentPassword.dispose();
    _newPassword.dispose();
    _confirmation.dispose();
    super.dispose();
  }

  void _displayError(String fallback) {
    setState(() {
      _errorMessage = ref.read(authControllerProvider).errorMessage ?? fallback;
    });
  }

  Future<void> _pickPhoto() async {
    setState(() {
      _pickingPhoto = true;
      _errorMessage = null;
    });
    try {
      final file = await ImagePicker().pickImage(
        source: ImageSource.gallery,
        imageQuality: 85,
      );
      if (file == null || !mounted) return;

      final saved = await ref
          .read(authControllerProvider.notifier)
          .updateProfilePhoto(filePath: file.path);
      if (!mounted) return;
      if (saved) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('Foto profil diperbarui.')),
        );
      } else {
        _displayError('Foto profil gagal disimpan. Coba lagi.');
      }
    } on PlatformException {
      if (mounted) {
        setState(() {
          _errorMessage = 'Galeri tidak dapat dibuka. Coba lagi.';
        });
      }
    } finally {
      if (mounted) setState(() => _pickingPhoto = false);
    }
  }

  Future<void> _save() async {
    final auth = ref.read(authControllerProvider);
    final user = auth.user;
    if (user == null || auth.isLoading || _pickingPhoto) return;
    if (_formKey.currentState?.validate() != true) return;

    FocusScope.of(context).unfocus();
    setState(() => _errorMessage = null);

    final changingPassword = widget._changePassword;
    final messenger = ScaffoldMessenger.of(context);
    final saved = await ref
        .read(authControllerProvider.notifier)
        .updateAccount(
          namaLengkap: changingPassword ? user.namaLengkap : _name.text,
          noTelepon: changingPassword ? user.noTelepon : _phone.text,
          passwordLama: changingPassword ? _currentPassword.text : null,
          passwordBaru: changingPassword ? _newPassword.text : null,
        );
    if (!mounted) return;
    if (!saved) {
      _displayError('Perubahan gagal disimpan. Coba lagi.');
      return;
    }

    if (!changingPassword) context.pop();
    messenger.showSnackBar(
      SnackBar(
        content: Text(
          changingPassword
              ? 'Kata sandi diperbarui. Silakan masuk kembali.'
              : 'Profil berhasil disimpan.',
        ),
      ),
    );
  }

  String? _validateProfile(String? value, String label, int maxLength) {
    final length = value?.trim().length ?? 0;
    if (length == 0) return '$label wajib diisi';
    if (length > maxLength) return '$label maksimal $maxLength karakter';
    return null;
  }

  List<Widget> _profileFields(String? photoUrl, bool busy) => [
    Row(
      children: [
        _ProfileAvatar(photoUrl: photoUrl),
        const SizedBox(width: 8),
        Flexible(
          child: TextButton.icon(
            onPressed: busy ? null : _pickPhoto,
            icon: const Icon(Icons.photo_camera_outlined),
            label: Text(_pickingPhoto ? 'Memuat foto…' : 'Ganti foto profil'),
          ),
        ),
      ],
    ),
    const SizedBox(height: 20),
    TextFormField(
      controller: _name,
      enabled: !busy,
      textCapitalization: TextCapitalization.words,
      textInputAction: TextInputAction.next,
      decoration: const InputDecoration(
        labelText: 'Nama lengkap',
        errorMaxLines: 3,
      ),
      validator: (value) => _validateProfile(value, 'Nama lengkap', 30),
    ),
    const SizedBox(height: 16),
    TextFormField(
      controller: _phone,
      enabled: !busy,
      keyboardType: TextInputType.phone,
      textInputAction: TextInputAction.done,
      decoration: const InputDecoration(
        labelText: 'Nomor telepon',
        errorMaxLines: 3,
      ),
      validator: (value) => _validateProfile(value, 'Nomor telepon', 15),
    ),
  ];

  List<Widget> _passwordFields(bool busy) => [
    const Text('Setelah disimpan, masuk kembali dengan kata sandi baru.'),
    const SizedBox(height: 16),
    TextFormField(
      controller: _currentPassword,
      enabled: !busy,
      obscureText: !_showPassword,
      textInputAction: TextInputAction.next,
      decoration: const InputDecoration(
        labelText: 'Kata sandi lama',
        errorMaxLines: 3,
      ),
      validator: (value) =>
          value == null || value.isEmpty ? 'Kata sandi lama wajib diisi' : null,
    ),
    const SizedBox(height: 16),
    TextFormField(
      controller: _newPassword,
      enabled: !busy,
      obscureText: !_showPassword,
      textInputAction: TextInputAction.next,
      decoration: const InputDecoration(
        labelText: 'Kata sandi baru',
        errorMaxLines: 3,
      ),
      validator: (value) => (value?.length ?? 0) < 8
          ? 'Kata sandi baru minimal 8 karakter'
          : null,
    ),
    const SizedBox(height: 16),
    TextFormField(
      controller: _confirmation,
      enabled: !busy,
      obscureText: !_showPassword,
      textInputAction: TextInputAction.done,
      decoration: const InputDecoration(
        labelText: 'Ulangi kata sandi baru',
        errorMaxLines: 3,
      ),
      validator: (value) =>
          value != _newPassword.text ? 'Kata sandi tidak sama' : null,
    ),
    CheckboxListTile(
      contentPadding: EdgeInsets.zero,
      controlAffinity: ListTileControlAffinity.leading,
      value: _showPassword,
      onChanged: busy
          ? null
          : (value) => setState(() => _showPassword = value ?? false),
      title: const Text('Tampilkan kata sandi'),
    ),
  ];

  @override
  Widget build(BuildContext context) {
    final auth = ref.watch(authControllerProvider);
    final busy = auth.isLoading || _pickingPhoto;
    final error = _errorMessage;
    final scheme = Theme.of(context).colorScheme;

    return Scaffold(
      appBar: AppBar(
        title: Text(
          widget._changePassword ? 'Ganti kata sandi' : 'Edit profil',
        ),
      ),
      body: Form(
        key: _formKey,
        child: _SettingsBody(
          children: [
            if (widget._changePassword)
              ..._passwordFields(busy)
            else
              ..._profileFields(auth.user?.fotoProfilUrl, busy),
            if (auth.isLoading) ...[
              const SizedBox(height: 12),
              const LinearProgressIndicator(semanticsLabel: 'Menyimpan'),
            ],
            if (error != null) ...[
              const SizedBox(height: 12),
              Semantics(
                liveRegion: true,
                child: Text(error, style: TextStyle(color: scheme.error)),
              ),
            ],
            const SizedBox(height: 20),
            FilledButton(
              onPressed: busy || auth.user == null ? null : _save,
              child: Text(
                widget._changePassword ? 'Simpan kata sandi' : 'Simpan profil',
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _SettingsBody extends StatelessWidget {
  const _SettingsBody({required this.children});

  final List<Widget> children;

  @override
  Widget build(BuildContext context) {
    return SafeArea(
      top: false,
      child: Center(
        child: ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: 560),
          child: ListView(
            padding: const EdgeInsets.fromLTRB(
              AppSpacing.page,
              12,
              AppSpacing.page,
              24,
            ),
            keyboardDismissBehavior: ScrollViewKeyboardDismissBehavior.onDrag,
            children: children,
          ),
        ),
      ),
    );
  }
}

class _SettingsHeading extends StatelessWidget {
  const _SettingsHeading(this.text);

  final String text;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.only(left: 4, bottom: 8),
      child: Semantics(
        header: true,
        child: Text(text, style: Theme.of(context).textTheme.titleMedium),
      ),
    );
  }
}

class _SettingsTile extends StatelessWidget {
  const _SettingsTile({
    required this.icon,
    required this.label,
    required this.onTap,
  });

  final IconData icon;
  final String label;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    return ListTile(
      minTileHeight: 56,
      contentPadding: const EdgeInsets.symmetric(horizontal: 16),
      leading: Icon(icon),
      iconColor: scheme.primary,
      title: Text(label),
      trailing: Icon(Icons.chevron_right, color: scheme.onSurfaceVariant),
      enabled: onTap != null,
      onTap: onTap,
    );
  }
}

class _ProfileAvatar extends StatelessWidget {
  const _ProfileAvatar({required this.photoUrl});

  final String? photoUrl;

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    final fallback = Center(
      child: Icon(
        Icons.person_outline,
        size: 26,
        color: scheme.onPrimaryContainer,
      ),
    );
    final url = photoUrl;
    return ExcludeSemantics(
      child: Container(
        width: 52,
        height: 52,
        clipBehavior: Clip.antiAlias,
        decoration: BoxDecoration(
          color: scheme.primaryContainer,
          shape: BoxShape.circle,
        ),
        child: url == null
            ? fallback
            : CachedNetworkImage(
                imageUrl: url,
                fit: BoxFit.cover,
                placeholder: (context, url) => fallback,
                errorWidget: (context, url, error) => fallback,
              ),
      ),
    );
  }
}
