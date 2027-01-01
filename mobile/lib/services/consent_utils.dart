enum StudentConsentStatus { under18, adult, dateOfBirthRequired }

/// Determines whether parental consent is required.
///
/// The DOB must be an exact YYYY-MM-DD date. Age is calculated using
/// the UTC calendar date so it agrees with the backend.
StudentConsentStatus studentConsentStatus(
  Object? dateOfBirth, {
  DateTime? today,
}) {
  if (dateOfBirth is! String ||
      !RegExp(r'^\d{4}-\d{2}-\d{2}$').hasMatch(dateOfBirth)) {
    return StudentConsentStatus.dateOfBirthRequired;
  }

  final parts = dateOfBirth.split('-').map(int.tryParse).toList();
  if (parts.any((part) => part == null)) {
    return StudentConsentStatus.dateOfBirthRequired;
  }

  final year = parts[0]!;
  final month = parts[1]!;
  final day = parts[2]!;

  final dob = DateTime.utc(year, month, day);

  // DateTime normalizes invalid dates, so verify the original components.
  if (dob.year != year || dob.month != month || dob.day != day) {
    return StudentConsentStatus.dateOfBirthRequired;
  }

  final current = today ?? DateTime.now().toUtc();
  final utcToday = DateTime.utc(current.year, current.month, current.day);

  if (dob.isAfter(utcToday)) {
    return StudentConsentStatus.dateOfBirthRequired;
  }

  var age = utcToday.year - dob.year;
  if (utcToday.month < dob.month ||
      (utcToday.month == dob.month && utcToday.day < dob.day)) {
    age--;
  }

  return age < 18 ? StudentConsentStatus.under18 : StudentConsentStatus.adult;
}
