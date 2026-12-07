class RefundDestination {
  const RefundDestination({
    required this.bankName,
    required this.accountNumber,
    required this.accountHolder,
  });

  final String bankName, accountNumber, accountHolder;

  Map<String, String> toJson() => {
    'bank_name': bankName,
    'account_number': accountNumber,
    'account_holder': accountHolder,
  };
}

class CancellationInfo {
  const CancellationInfo({
    required this.enabled,
    required this.eligible,
    this.reason,
    this.reasonCode,
    this.amountPaid,
    this.estimate,
    this.testPolicy = false,
    this.checkinAt,
    this.opensAt,
    this.request,
  });

  final bool enabled, eligible;
  final String? reason, reasonCode;
  final int? amountPaid, estimate;
  final bool testPolicy;
  final DateTime? checkinAt, opensAt;
  final CancellationRequest? request;

  factory CancellationInfo.fromJson(Map<String, dynamic> json) {
    final request = json['request'];
    final checkin = json['checkin_at'];
    final opens = json['opens_at'];
    return CancellationInfo(
      enabled: json['enabled'] == true,
      eligible: json['eligible'] == true,
      reason: json['reason'] as String?,
      reasonCode: json['reason_code'] as String?,
      amountPaid: json['amount_paid'] as int?,
      estimate: json['estimate'] as int?,
      testPolicy: json['test_policy'] == true,
      checkinAt: checkin is String ? DateTime.tryParse(checkin) : null,
      opensAt: opens is String ? DateTime.tryParse(opens) : null,
      request: request is Map<String, dynamic>
          ? CancellationRequest.fromJson(request)
          : null,
    );
  }
}

class CancellationRequest {
  const CancellationRequest({
    required this.status,
    required this.label,
    required this.estimate,
    this.decisionReason,
    this.refundAmount,
    this.refundCompletedAt,
    this.refundAccountLast4,
  });

  final String status, label;
  final int estimate;
  final String? decisionReason;
  final int? refundAmount;
  final DateTime? refundCompletedAt;
  final String? refundAccountLast4;

  factory CancellationRequest.fromJson(Map<String, dynamic> json) {
    final refund = json['refund'] as Map<String, dynamic>?;
    final completed = refund?['completed_at'];
    return CancellationRequest(
      status: json['status'] as String,
      label: json['label'] as String,
      estimate: json['estimate'] as int,
      decisionReason: json['decision_reason'] as String?,
      refundAmount: refund?['amount'] as int?,
      refundAccountLast4: json['refund_account_last4'] as String?,
      refundCompletedAt: completed is String
          ? DateTime.tryParse(completed)
          : null,
    );
  }
}
