import 'package:flutter/material.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';

/// Colors follow the React app's global.css and theme.css.
class AppTheme {
  AppTheme._();

  static const Color plum = Color(0xFF8B79B7);
  static const Color ink = Color(0xFF39334B);
  static const Color mint = Color(0xFFE5DCF3);
  static const Color blush = Color(0xFFEEE9F8);

  static final ThemeData light = _build(
    Brightness.light,
    const Color(0xFF705D9D),
    const Color(0xFFF8F6FC),
    Colors.white,
    ink,
    blush,
  );
  static final ThemeData dark = _build(
    Brightness.dark,
    const Color(0xFFB49ADD),
    const Color(0xFF211C29),
    const Color(0xFF2A2434),
    const Color(0xFFE7E1F0),
    const Color(0xFF382D4B),
  );

  static ThemeData _build(
    Brightness brightness,
    Color primary,
    Color page,
    Color surface,
    Color text,
    Color tint,
  ) => ThemeData(
    useMaterial3: true,
    fontFamily: 'DMSans',
    colorScheme: ColorScheme.fromSeed(seedColor: plum, brightness: brightness)
        .copyWith(
          primary: primary,
          surface: surface,
          onSurface: text,
          primaryContainer: tint,
        ),
    scaffoldBackgroundColor: page,
    appBarTheme: AppBarTheme(
      backgroundColor: page,
      foregroundColor: text,
      elevation: 0,
    ),
    inputDecorationTheme: InputDecorationTheme(
      border: OutlineInputBorder(borderRadius: BorderRadius.circular(12)),
    ),
  );
}

const _storage = FlutterSecureStorage();
final themeMode = ValueNotifier<ThemeMode>(ThemeMode.light);

Future<void> loadThemeMode() async {
  try {
    if (await _storage.read(key: 'theme') == 'dark')
      themeMode.value = ThemeMode.dark;
  } catch (_) {}
}

Future<void> toggleThemeMode() async {
  final dark = themeMode.value != ThemeMode.dark;
  themeMode.value = dark ? ThemeMode.dark : ThemeMode.light;
  try {
    await _storage.write(key: 'theme', value: dark ? 'dark' : 'light');
  } catch (_) {}
}

class ThemeToggle extends StatelessWidget {
  const ThemeToggle({super.key});

  @override
  Widget build(BuildContext context) {
    final dark = Theme.of(context).brightness == Brightness.dark;
    return TextButton.icon(
      onPressed: toggleThemeMode,
      icon: Icon(dark ? Icons.light_mode_outlined : Icons.dark_mode_outlined),
      label: Text(dark ? 'Light mode' : 'Dark mode'),
    );
  }
}
