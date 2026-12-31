import 'package:flutter/material.dart';

import '../../services/api.dart';
import '../../theme/app_theme.dart';
import '../react/react_screens.dart';

const _muted = Color(0xFF89829A), _purple = Color(0xFF8B79B7);

class _AuthShell extends StatelessWidget {
  const _AuthShell({
    required this.eyebrow,
    required this.title,
    required this.subtitle,
    required this.children,
  });
  final String eyebrow, title, subtitle;
  final List<Widget> children;

  @override
  Widget build(BuildContext context) => Scaffold(
    body: SafeArea(
      child: Center(
        child: SingleChildScrollView(
          padding: const EdgeInsets.all(20),
          child: Container(
            constraints: const BoxConstraints(maxWidth: 455),
            padding: const EdgeInsets.all(28),
            decoration: BoxDecoration(
              color: Theme.of(context).colorScheme.surface,
              borderRadius: BorderRadius.circular(26),
              border: Border.all(color: Theme.of(context).dividerColor),
              boxShadow: const [
                BoxShadow(
                  color: Color(0x1A37284E),
                  blurRadius: 85,
                  offset: Offset(0, 28),
                ),
              ],
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                const Row(
                  children: [
                    Icon(Icons.school_outlined, color: _purple, size: 28),
                    SizedBox(width: 10),
                    Text(
                      'LearnSpace',
                      style: TextStyle(
                        fontSize: 20,
                        fontWeight: FontWeight.w800,
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 38),
                Text(
                  eyebrow,
                  style: const TextStyle(
                    fontSize: 10,
                    letterSpacing: 1.8,
                    fontWeight: FontWeight.w800,
                    color: _purple,
                  ),
                ),
                const SizedBox(height: 8),
                Text(
                  title,
                  style: const TextStyle(
                    fontFamily: 'Manrope',
                    fontSize: 25,
                    fontWeight: FontWeight.w700,
                  ),
                ),
                const SizedBox(height: 8),
                Text(
                  subtitle,
                  style: const TextStyle(
                    fontSize: 13,
                    height: 1.8,
                    color: _muted,
                  ),
                ),
                const SizedBox(height: 20),
                Container(
                  padding: const EdgeInsets.all(20),
                  decoration: BoxDecoration(
                    border: Border.all(color: Theme.of(context).dividerColor),
                    borderRadius: BorderRadius.circular(20),
                  ),
                  child: children.first,
                ),
                ...children.skip(1),
                const ThemeToggle(),
              ],
            ),
          ),
        ),
      ),
    ),
  );
}

Widget _gap(Widget child) =>
    Padding(padding: const EdgeInsets.only(bottom: 14), child: child);

class _PasswordField extends StatefulWidget {
  const _PasswordField(this.controller, this.label, {this.validator});
  final TextEditingController controller;
  final String label;
  final FormFieldValidator<String>? validator;
  @override
  State<_PasswordField> createState() => _PasswordFieldState();
}

class _PasswordFieldState extends State<_PasswordField> {
  bool visible = false;
  @override
  Widget build(BuildContext context) => TextFormField(
    controller: widget.controller,
    obscureText: !visible,
    validator: widget.validator ?? (v) => (v ?? '').isEmpty ? 'Required' : null,
    decoration: InputDecoration(
      labelText: widget.label,
      suffixIcon: IconButton(
        tooltip: visible ? 'Hide password' : 'Show password',
        icon: Icon(
          visible ? Icons.visibility_off_outlined : Icons.visibility_outlined,
        ),
        onPressed: () => setState(() => visible = !visible),
      ),
    ),
  );
}

String? _email(String? v) =>
    RegExp(r'^[^@\s]+@[^@\s]+$').hasMatch((v ?? '').trim())
    ? null
    : 'Enter a valid email address';

class LoginScreen extends StatefulWidget {
  const LoginScreen({super.key, required this.onLogin});
  final ValueChanged<Map<String, dynamic>> onLogin;
  @override
  State<LoginScreen> createState() => _LoginScreenState();
}

class _LoginScreenState extends State<LoginScreen> {
  final form = GlobalKey<FormState>();
  final email = TextEditingController(), password = TextEditingController();
  bool busy = false;
  String? error;

  @override
  void dispose() {
    email.dispose();
    password.dispose();
    super.dispose();
  }

  Future<void> submit() async {
    if (!form.currentState!.validate()) return;
    setState(() {
      busy = true;
      error = null;
    });
    try {
      await Api.instance.login(email.text.trim(), password.text);
      widget.onLogin(
        Map<String, dynamic>.from(await Api.instance.get('/auth/me')),
      );
    } catch (e) {
      if (mounted) setState(() => error = Api.instance.messageFrom(e));
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  @override
  Widget build(BuildContext context) => _AuthShell(
    eyebrow: 'WELCOME BACK',
    title: 'Your next chapter starts here.',
    subtitle: 'Sign in to continue your learning journey.',
    children: [
      Form(
        key: form,
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            _gap(
              TextFormField(
                controller: email,
                validator: _email,
                keyboardType: TextInputType.emailAddress,
                decoration: const InputDecoration(labelText: 'Email address'),
              ),
            ),
            _gap(_PasswordField(password, 'Password')),
            if (error != null)
              _gap(Text(error!, style: const TextStyle(color: Colors.red))),
            GradientButton(
              busy ? 'Signing in…' : 'Sign in',
              busy ? null : submit,
            ),
          ],
        ),
      ),
      TextButton(
        onPressed: busy
            ? null
            : () => Navigator.of(context).push(
                MaterialPageRoute<void>(
                  builder: (_) => RegisterScreen(onLogin: widget.onLogin),
                ),
              ),
        child: const Text('Need an account? Create an account'),
      ),
    ],
  );
}

class RegisterScreen extends StatefulWidget {
  const RegisterScreen({super.key, required this.onLogin});
  final ValueChanged<Map<String, dynamic>> onLogin;
  @override
  State<RegisterScreen> createState() => _RegisterScreenState();
}

class _RegisterScreenState extends State<RegisterScreen> {
  final form = GlobalKey<FormState>();
  final name = TextEditingController(), email = TextEditingController();
  final password = TextEditingController(), confirm = TextEditingController();
  final school = TextEditingController(), dob = TextEditingController();
  final exam = TextEditingController(), phone = TextEditingController();
  String role = 'student';
  String? gradeId, error;
  List<Map<String, dynamic>> grades = [];
  bool busy = false, created = false;

  @override
  void initState() {
    super.initState();
    _loadGrades();
  }

  Future<void> _loadGrades() async {
    try {
      final result = asItems(await Api.instance.get('/curriculum/grades'));
      if (mounted) setState(() => grades = result);
    } catch (e) {
      if (mounted) setState(() => error = Api.instance.messageFrom(e));
    }
  }

  @override
  void dispose() {
    for (final c in [
      name,
      email,
      password,
      confirm,
      school,
      dob,
      exam,
      phone,
    ]) {
      c.dispose();
    }
    super.dispose();
  }

  String? _optional(TextEditingController c) =>
      c.text.trim().isEmpty ? null : c.text.trim();

  Future<void> submit() async {
    if (!form.currentState!.validate()) return;
    setState(() {
      busy = true;
      error = null;
    });
    try {
      final api = Api.instance;
      if (!created) {
        await api.post(
          '/auth/register',
          data: {
            'full_name': name.text.trim(),
            'email': email.text.trim().toLowerCase(),
            'password': password.text,
            'role': role,
          },
        );
        if (mounted) setState(() => created = true);
      }
      await api.login(email.text.trim(), password.text);
      if (role == 'student') {
        await api.post(
          '/profiles/student',
          data: {
            'name': name.text.trim(),
            'grade_id': gradeId,
            'school': _optional(school),
            'date_of_birth': _optional(dob),
            'exam_date': _optional(exam),
          },
        );
      } else {
        await api.post(
          '/profiles/parent',
          data: {'name': name.text.trim(), 'phone': _optional(phone)},
        );
      }
      final user = Map<String, dynamic>.from(await api.get('/auth/me'));
      if (!mounted) return;
      Navigator.of(context).pop();
      widget.onLogin(user);
    } catch (e) {
      if (mounted) setState(() => error = Api.instance.messageFrom(e));
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  Widget _text(
    TextEditingController c,
    String label, {
    int? max,
    FormFieldValidator<String>? validator,
    TextInputType? type,
  }) => _gap(
    TextFormField(
      controller: c,
      maxLength: max,
      validator: validator,
      keyboardType: type,
      decoration: InputDecoration(labelText: label, counterText: ''),
    ),
  );

  Widget _date(TextEditingController c, String label) => _gap(
    TextFormField(
      controller: c,
      readOnly: true,
      decoration: InputDecoration(
        labelText: label,
        suffixIcon: const Icon(Icons.calendar_today_outlined),
      ),
      onTap: () async {
        final d = await showDatePicker(
          context: context,
          initialDate: DateTime.now(),
          firstDate: DateTime(1900),
          lastDate: DateTime(2100),
        );
        if (d != null && mounted) c.text = d.toIso8601String().substring(0, 10);
      },
    ),
  );

  String? _passwordRule(String? v) => (v ?? '').length < 8 || v!.length > 128
      ? 'Use 8 to 128 characters'
      : null;

  @override
  Widget build(BuildContext context) => _AuthShell(
    eyebrow: 'CREATE YOUR ACCOUNT',
    title: 'Start your learning journey.',
    subtitle: 'Create a student or parent account to access your workspace.',
    children: [
      Form(
        key: form,
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            if (!created) ...[
              _gap(
                DropdownButtonFormField<String>(
                  initialValue: role,
                  decoration: const InputDecoration(labelText: 'Account type'),
                  items: const [
                    DropdownMenuItem(value: 'student', child: Text('Student')),
                    DropdownMenuItem(value: 'parent', child: Text('Parent')),
                  ],
                  onChanged: (v) => setState(() => role = v!),
                ),
              ),
              _text(
                name,
                'Full name',
                max: 100,
                validator: (v) => (v ?? '').trim().isEmpty ? 'Required' : null,
              ),
              _text(
                email,
                'Email address',
                validator: _email,
                type: TextInputType.emailAddress,
              ),
              _gap(
                _PasswordField(password, 'Password', validator: _passwordRule),
              ),
              _gap(
                _PasswordField(
                  confirm,
                  'Confirm password',
                  validator: (v) =>
                      v != password.text ? 'Passwords do not match.' : null,
                ),
              ),
              if (role == 'student') ...[
                _gap(
                  DropdownButtonFormField<String>(
                    initialValue: gradeId,
                    isExpanded: true,
                    decoration: const InputDecoration(labelText: 'Grade'),
                    hint: const Text('Choose your grade'),
                    items: [
                      for (final g in grades)
                        DropdownMenuItem(
                          value: '${g['id']}',
                          child: Text('${g['name']}'),
                        ),
                    ],
                    onChanged: (v) => setState(() => gradeId = v),
                    validator: (v) => v == null
                        ? 'Select your grade to complete your student profile.'
                        : null,
                  ),
                ),
                _text(school, 'School (optional)', max: 200),
                _date(dob, 'Date of birth (optional)'),
                _date(exam, 'Exam date (optional)'),
              ] else
                _text(
                  phone,
                  'Phone number (optional)',
                  max: 30,
                  type: TextInputType.phone,
                ),
            ] else
              _gap(
                const Text(
                  'Your account has been created. Complete your profile below to finish registration.',
                ),
              ),
            if (error != null)
              _gap(Text(error!, style: const TextStyle(color: Colors.red))),
            GradientButton(
              busy
                  ? 'Creating account…'
                  : created
                  ? 'Complete profile'
                  : 'Create account',
              busy ? null : submit,
            ),
          ],
        ),
      ),
      TextButton(
        onPressed: busy ? null : () => Navigator.of(context).pop(),
        child: const Text('Already have an account? Sign in'),
      ),
    ],
  );
}
