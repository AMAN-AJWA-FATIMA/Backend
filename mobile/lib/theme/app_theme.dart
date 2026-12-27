import 'package:flutter/material.dart';

class AppTheme {
  AppTheme._();

  static const Color plum = Color(0xFF70528F);
  static const Color ink = Color(0xFF292638);
  static const Color mint = Color(0xFFDDEFE5);
  static const Color blush = Color(0xFFEEE9F8);

  static final ThemeData light = ThemeData(
    useMaterial3: true,
    brightness: Brightness.light,
    colorScheme: ColorScheme.fromSeed(
      seedColor: plum,
      brightness: Brightness.light,
    ),
    scaffoldBackgroundColor: const Color(0xFFEEF3EE),
    appBarTheme: const AppBarTheme(
      backgroundColor: Color(0xFFEEF3EE),
      foregroundColor: ink,
      elevation: 0,
    ),
  );

  static final ThemeData dark = ThemeData(
    useMaterial3: true,
    brightness: Brightness.dark,
    colorScheme: ColorScheme.fromSeed(
      seedColor: plum,
      brightness: Brightness.dark,
    ),
  );
}
