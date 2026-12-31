import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:tutor_app/screens/auth/auth_screens.dart';

void main() {
  testWidgets('sign in validates the email', (tester) async {
    await tester.pumpWidget(MaterialApp(home: LoginScreen(onLogin: (_) {})));
    await tester.tap(find.text('Sign in'));
    await tester.pump();
    expect(find.text('Enter a valid email address'), findsOneWidget);
  });
}
