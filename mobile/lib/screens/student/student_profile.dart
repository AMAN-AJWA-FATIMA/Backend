import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../../services/api.dart';

class StudentProfileScreen extends StatefulWidget {
  const StudentProfileScreen({super.key});

  @override
  State<StudentProfileScreen> createState() => _StudentProfileScreenState();
}

class _StudentProfileScreenState extends State<StudentProfileScreen> {
  final _form = GlobalKey<FormState>();
  final _name = TextEditingController();
  final _school = TextEditingController();
  final _exam = TextEditingController();
  final _birth = TextEditingController();
  List<Map<String, dynamic>> _grades = [];
  String? _gradeId;
  String _language = 'English';
  String? _invite;
  String? _loadError;
  bool _exists = false;
  bool _loading = true;
  bool _busy = false;

  @override
  void initState() {
    super.initState();
    _load();
  }

  @override
  void dispose() {
    for (final c in [_name, _school, _exam, _birth]) {
      c.dispose();
    }
    super.dispose();
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _loadError = null;
    });
    try {
      _grades = asItems(
        await Api.instance.get(
          '/curriculum/grades',
          query: {'page': 1, 'page_size': 100},
        ),
      );
      try {
        _apply(await Api.instance.get('/profiles/student/me'));
      } on DioException catch (e) {
        if (e.response?.statusCode != 404) rethrow;
      }
    } catch (e) {
      _loadError = Api.instance.messageFrom(e);
    }
    if (mounted) setState(() => _loading = false);
  }

  void _apply(dynamic data) {
    _exists = true;
    _name.text = data['name']?.toString() ?? '';
    _school.text = data['school']?.toString() ?? '';
    _exam.text = data['exam_date']?.toString() ?? '';
    _birth.text = data['date_of_birth']?.toString() ?? '';
    _gradeId = data['grade_id']?.toString();
    _language = data['preferred_language']?.toString() ?? 'English';
  }

  void _notify(String message) {
    if (!mounted) return;
    ScaffoldMessenger.of(context)
        .showSnackBar(SnackBar(content: Text(message)));
  }

  Future<void> _run(Future<void> Function() action) async {
    if (_busy) return;
    setState(() => _busy = true);
    try {
      await action();
    } catch (e) {
      _notify(Api.instance.messageFrom(e));
    }
    if (mounted) setState(() => _busy = false);
  }

  Future<void> _save() => _run(() async {
    if (!_form.currentState!.validate()) return;
    String? optional(TextEditingController c) =>
        c.text.trim().isEmpty ? null : c.text.trim();
    final body = {
      'name': _name.text.trim(),
      'school': optional(_school),
      'exam_date': optional(_exam),
      'date_of_birth': optional(_birth),
      'preferred_language': _language,
      // The backend rejects grade changes after the profile is created.
      if (!_exists) 'grade_id': _gradeId,
    };
    final data = _exists
        ? await Api.instance.patch('/profiles/student/me', data: body)
        : await Api.instance.post('/profiles/student', data: body);
    _apply(data);
    _notify('Profile saved.');
  });

  Future<void> _createInvite() => _run(() async {
    final data = await Api.instance.post('/family/invites');
    _invite = data['code']?.toString();
  });

  Widget _field(TextEditingController c, String label, {bool date = false}) =>
      Padding(
        padding: const EdgeInsets.only(bottom: 12),
        child: TextFormField(
          controller: c,
          decoration: InputDecoration(
            labelText: label,
            hintText: date ? 'YYYY-MM-DD' : null,
            border: const OutlineInputBorder(),
          ),
          validator: (value) {
            final text = value?.trim() ?? '';
            if (c == _name && text.isEmpty) return 'Enter your name.';
            if (date &&
                text.isNotEmpty &&
                (!RegExp(r'^\d{4}-\d{2}-\d{2}$').hasMatch(text) ||
                    DateTime.tryParse(text) == null)) {
              return 'Use YYYY-MM-DD.';
            }
            return null;
          },
        ),
      );

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Student profile')),
      body: _loading
          ? const Center(child: CircularProgressIndicator())
          : _loadError != null
          ? Center(
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  Text(_loadError!),
                  TextButton(onPressed: _load, child: const Text('Retry')),
                ],
              ),
            )
          : Center(
              child: ConstrainedBox(
                constraints: const BoxConstraints(maxWidth: 560),
                child: Form(
                  key: _form,
                  child: ListView(
                    padding: const EdgeInsets.all(20),
                    children: [
                      _field(_name, 'Name'),
                      DropdownButtonFormField<String>(
                        initialValue: _gradeId,
                        isExpanded: true,
                        decoration: const InputDecoration(
                          labelText: 'Grade',
                          border: OutlineInputBorder(),
                        ),
                        items: [
                          for (final g in _grades)
                            DropdownMenuItem(
                              value: g['id'].toString(),
                              child: Text(g['name'].toString()),
                            ),
                        ],
                        onChanged: _exists ? null : (v) => _gradeId = v,
                        validator: (v) =>
                            !_exists && v == null ? 'Select your grade.' : null,
                      ),
                      const SizedBox(height: 12),
                      _field(_school, 'School'),
                      _field(_exam, 'Exam date', date: true),
                      _field(_birth, 'Date of birth', date: true),
                      DropdownButtonFormField<String>(
                        initialValue: _language,
                        decoration: const InputDecoration(
                          labelText: 'Preferred language',
                          border: OutlineInputBorder(),
                        ),
                        items: const [
                          DropdownMenuItem(
                            value: 'English',
                            child: Text('English'),
                          ),
                          DropdownMenuItem(value: 'Urdu', child: Text('اردو')),
                        ],
                        onChanged: (v) => _language = v!,
                      ),
                      const SizedBox(height: 16),
                      FilledButton(
                        onPressed: _busy ? null : _save,
                        child: const Text('Save profile'),
                      ),
                      if (_exists) ...[
                        const Divider(height: 32),
                        OutlinedButton.icon(
                          onPressed: _busy ? null : _createInvite,
                          icon: const Icon(Icons.family_restroom),
                          label: const Text('Create parent invite code'),
                        ),
                        if (_invite != null)
                          ListTile(
                            title: SelectableText(_invite!),
                            subtitle: const Text(
                              'Shown once. Share with your parent.',
                            ),
                            trailing: IconButton(
                              tooltip: 'Copy code',
                              icon: const Icon(Icons.copy),
                              onPressed: () => Clipboard.setData(
                                ClipboardData(text: _invite!),
                              ),
                            ),
                          ),
                      ],
                    ],
                  ),
                ),
              ),
            ),
    );
  }
}
