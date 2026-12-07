import 'package:flutter/material.dart';

Future<DateTime?> pickStayDate(
  BuildContext context, {
  required bool isCheckin,
  DateTime? checkin,
  DateTime? checkout,
}) {
  if (!isCheckin && checkin == null) return Future.value();
  final wib = DateTime.now().toUtc().add(const Duration(hours: 7));
  final today = DateTime(wib.year, wib.month, wib.day);
  final earliestCheckout = checkin == null
      ? today
      : DateUtils.addDaysToDate(checkin, 1);
  final first = isCheckin || earliestCheckout.isBefore(today)
      ? today
      : earliestCheckout;
  final last = DateUtils.addDaysToDate(today, isCheckin ? 365 : 366);
  final preferred = isCheckin ? checkin ?? today : checkout ?? earliestCheckout;
  final initial = preferred.isBefore(first)
      ? first
      : preferred.isAfter(last)
      ? last
      : preferred;
  return showDatePicker(
    context: context,
    locale: const Locale('id', 'ID'),
    initialDate: initial,
    firstDate: first,
    lastDate: last,
  );
}
