import 'package:flutter/material.dart';

import '../../../shared/widgets/status_label.dart';

({StatusTone tone, IconData icon}) orderStatusStyle(String status) =>
    switch (status) {
      'Selesai' => (
        tone: StatusTone.positive,
        icon: Icons.check_circle_outline,
      ),
      'Batal' => (tone: StatusTone.negative, icon: Icons.cancel_outlined),
      'Menunggu Konfirmasi' => (
        tone: StatusTone.informational,
        icon: Icons.verified_user_outlined,
      ),
      'Menunggu Pembayaran' => (
        tone: StatusTone.attention,
        icon: Icons.payments_outlined,
      ),
      _ => (tone: StatusTone.neutral, icon: Icons.info_outline),
    };

class OrderStatusLabel extends StatelessWidget {
  const OrderStatusLabel({
    required this.status,
    required this.label,
    super.key,
  });

  final String status;
  final String label;

  @override
  Widget build(BuildContext context) {
    final style = orderStatusStyle(status);
    return StatusLabel(text: label, icon: style.icon, tone: style.tone);
  }
}
