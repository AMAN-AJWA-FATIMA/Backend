import 'package:flutter_test/flutter_test.dart';
import 'package:tutor_app/services/consent_utils.dart';

void main() {
  final today = DateTime.utc(2027, 1, 1);

  group('studentConsentStatus', () {
    test('classifies a student under 18', () {
      expect(
        studentConsentStatus('2010-01-02', today: today),
        StudentConsentStatus.under18,
      );
    });

    test('classifies exactly 18 as an adult on the birthday', () {
      expect(
        studentConsentStatus('2009-01-01', today: today),
        StudentConsentStatus.adult,
      );
    });

    test('classifies a student as under 18 before the 18th birthday', () {
      expect(
        studentConsentStatus('2009-01-02', today: today),
        StudentConsentStatus.under18,
      );
    });

    test('classifies a student as adult after the 18th birthday', () {
      expect(
        studentConsentStatus('2008-12-31', today: today),
        StudentConsentStatus.adult,
      );
    });

    test('requires DOB when it is missing', () {
      expect(
        studentConsentStatus(null, today: today),
        StudentConsentStatus.dateOfBirthRequired,
      );
    });

    test('rejects non-date and non-strict date formats', () {
      for (final value in [
        '',
        'not-a-date',
        '2010-1-02',
        '2010-01-2',
        '2010-01-02T00:00:00',
      ]) {
        expect(
          studentConsentStatus(value, today: today),
          StudentConsentStatus.dateOfBirthRequired,
          reason: 'Rejected DOB: $value',
        );
      }
    });

    test('rejects impossible calendar dates', () {
      for (final value in ['2010-02-30', '2010-13-01', '2010-00-10']) {
        expect(
          studentConsentStatus(value, today: today),
          StudentConsentStatus.dateOfBirthRequired,
          reason: 'Rejected DOB: $value',
        );
      }
    });

    test('rejects future dates', () {
      expect(
        studentConsentStatus('2027-01-02', today: today),
        StudentConsentStatus.dateOfBirthRequired,
      );
    });
  });
}
