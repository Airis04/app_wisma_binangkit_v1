import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import '../../../shared/api/api_exception.dart';
import '../data/auth_repository.dart';

class ForgotPasswordPage extends ConsumerStatefulWidget {
  const ForgotPasswordPage({super.key});
  @override
  ConsumerState<ForgotPasswordPage> createState() => _ForgotPasswordPageState();
}

class _ForgotPasswordPageState extends ConsumerState<ForgotPasswordPage> {
  final _form = GlobalKey<FormState>();
  final _email = TextEditingController();
  final _code = TextEditingController();
  final _password = TextEditingController();
  final _confirm = TextEditingController();
  String? _challenge;
  String? _message;
  bool _loading = false;
  bool _done = false;
  @override
  void dispose() {
    for (final controller in [_email, _code, _password, _confirm]) {
      controller.dispose();
    }
    super.dispose();
  }

  Future<void> _submit() async {
    if (!_form.currentState!.validate()) return;
    setState(() {
      _loading = true;
      _message = null;
    });
    try {
      final repository = ref.read(authRepositoryProvider);
      if (_challenge == null) {
        final challenge = await repository.requestPasswordReset(_email.text);
        if (!mounted) return;
        setState(() {
          _challenge = challenge;
          _message =
              'Jika akun terdaftar, kode telah dikirim. Kode berlaku 10 menit dengan maksimal 5 percobaan.';
        });
      } else {
        final message = await repository.resetPassword(
          challengeId: _challenge!,
          code: _code.text.trim(),
          passwordBaru: _password.text,
        );
        if (!mounted) return;
        setState(() {
          _done = true;
          _message = message;
        });
        _code.clear();
        _password.clear();
        _confirm.clear();
      }
    } catch (error) {
      if (!mounted) return;
      setState(() {
        _message = error is DioException && error.error is ApiException
            ? (error.error as ApiException).message
            : 'Permintaan gagal. Silakan coba lagi.';
      });
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(title: const Text('Lupa Kata Sandi')),
    body: SingleChildScrollView(
      padding: const EdgeInsets.all(20),
      child: Form(
        key: _form,
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            const Text(
              'Verifikasi Kepemilikan Akun',
              style: TextStyle(fontSize: 22, fontWeight: FontWeight.bold),
            ),
            const SizedBox(height: 12),
            const Text(
              'Minta kode verifikasi melalui email terdaftar, lalu gunakan kode untuk membuat kata sandi baru.',
            ),
            const SizedBox(height: 20),
            TextFormField(
              controller: _email,
              enabled: !_loading && _challenge == null,
              keyboardType: TextInputType.emailAddress,
              decoration: const InputDecoration(labelText: 'Email'),
              validator: (value) =>
                  value != null &&
                      value.trim().contains('@') &&
                      value.trim().length <= 30
                  ? null
                  : 'Email tidak valid',
            ),
            if (_challenge != null && !_done) ...[
              const SizedBox(height: 16),
              TextFormField(
                controller: _code,
                enabled: !_loading,
                keyboardType: TextInputType.number,
                maxLength: 6,
                decoration: const InputDecoration(labelText: 'Kode Verifikasi'),
                validator: (value) => RegExp(r'^\d{6}$').hasMatch(value ?? '')
                    ? null
                    : 'Masukkan kode 6 angka',
              ),
              const SizedBox(height: 12),
              TextFormField(
                controller: _password,
                enabled: !_loading,
                obscureText: true,
                decoration: const InputDecoration(labelText: 'Kata Sandi Baru'),
                validator: (value) =>
                    (value?.length ?? 0) >= 8 && (value?.length ?? 0) <= 72
                    ? null
                    : 'Gunakan 8–72 karakter',
              ),
              const SizedBox(height: 16),
              TextFormField(
                controller: _confirm,
                enabled: !_loading,
                obscureText: true,
                decoration: const InputDecoration(
                  labelText: 'Konfirmasi Kata Sandi',
                ),
                validator: (value) =>
                    value == _password.text ? null : 'Konfirmasi tidak sama',
              ),
            ],
            if (_message != null)
              Padding(
                padding: const EdgeInsets.symmetric(vertical: 16),
                child: Text(_message!),
              ),
            const SizedBox(height: 16),
            if (!_done)
              ElevatedButton(
                onPressed: _loading ? null : _submit,
                child: Text(
                  _loading
                      ? 'Memproses...'
                      : _challenge == null
                      ? 'Kirim Kode Verifikasi'
                      : 'Simpan Kata Sandi Baru',
                ),
              ),
            if (_challenge != null && !_done)
              TextButton(
                onPressed: _loading
                    ? null
                    : () => setState(() {
                        _challenge = null;
                        _code.clear();
                        _message = null;
                      }),
                child: const Text('Minta Kode Baru / Ubah Email'),
              ),
            OutlinedButton(
              onPressed: _loading ? null : () => context.go('/login'),
              child: const Text('Kembali ke Login'),
            ),
          ],
        ),
      ),
    ),
  );
}
