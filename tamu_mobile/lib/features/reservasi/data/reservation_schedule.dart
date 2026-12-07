class ScheduleOffer {
  ScheduleOffer.fromJson(Map<String, dynamic> json)
    : oldCheckin = DateTime.parse(json['old_checkin'] as String),
      oldCheckout = DateTime.parse(json['old_checkout'] as String),
      newCheckin = DateTime.parse(json['new_checkin'] as String),
      newCheckout = DateTime.parse(json['new_checkout'] as String),
      oldTotal = json['old_total'] as int,
      newTotal = json['new_total'] as int,
      difference = json['difference'] as int,
      nights = (json['rincian_malam'] as List<dynamic>? ?? const [])
          .map(
            (row) => (
              date: DateTime.parse(row['tanggal'] as String),
              rate: row['tarif'] as int,
            ),
          )
          .toList(),
      token = json['quote_token'] as String?;

  final DateTime oldCheckin, oldCheckout, newCheckin, newCheckout;
  final int oldTotal, newTotal, difference;
  final List<({DateTime date, int rate})> nights;
  final String? token;
}

class ScheduleRequest {
  ScheduleRequest.fromJson(Map<String, dynamic> json)
    : id = json['id'] as String,
      status = json['status'] as String,
      label = json['label'] as String,
      offer = ScheduleOffer.fromJson(json),
      quote = json['quote'] is Map<String, dynamic>
          ? ScheduleOffer.fromJson(json['quote'] as Map<String, dynamic>)
          : null,
      deadline = DateTime.tryParse(json['deadline'] as String? ?? ''),
      decisionReason = json['decision_reason'] as String?,
      checkoutUrl = json['checkout_url'] as String?,
      creditAmount = json['credit_amount'] as int?,
      creditCompletedAt = DateTime.tryParse(
        json['credit_completed_at'] as String? ?? '',
      );

  final String id, status, label;
  final ScheduleOffer offer;
  final ScheduleOffer? quote;
  final DateTime? deadline;
  final String? decisionReason, checkoutUrl;
  final int? creditAmount;
  final DateTime? creditCompletedAt;
}

class ScheduleInfo {
  const ScheduleInfo({required this.eligible, this.request, this.reason});
  factory ScheduleInfo.fromJson(Map<String, dynamic> json) => ScheduleInfo(
    eligible: json['eligible'] == true,
    reason: json['reason'] as String?,
    request: json['request'] is Map<String, dynamic>
        ? ScheduleRequest.fromJson(json['request'] as Map<String, dynamic>)
        : null,
  );
  final bool eligible;
  final ScheduleRequest? request;
  final String? reason;
}
