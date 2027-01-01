import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../../services/api.dart';
import '../../services/consent_utils.dart';

const _gradient = LinearGradient(
  colors: [Color(0xFF8F7AB8), Color(0xFF7A64A8)],
);

class Eyebrow extends StatelessWidget {
  const Eyebrow(this.text, {super.key});
  final String text;
  @override
  Widget build(BuildContext context) => Padding(
    padding: const EdgeInsets.only(bottom: 8),
    child: Text(
      text,
      style: TextStyle(
        fontSize: 10,
        letterSpacing: 1.6,
        fontWeight: FontWeight.w800,
        color: Theme.of(context).colorScheme.primary,
      ),
    ),
  );
}

class Panel extends StatelessWidget {
  const Panel({super.key, required this.children, this.tinted = false});
  final List<Widget> children;
  final bool tinted;
  @override
  Widget build(BuildContext context) {
    final c = Theme.of(context).colorScheme;
    return Container(
      width: double.infinity,
      margin: const EdgeInsets.only(bottom: 16),
      padding: const EdgeInsets.all(18),
      decoration: BoxDecoration(
        color: tinted ? c.primaryContainer.withValues(alpha: 0.6) : c.surface,
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: c.outlineVariant.withValues(alpha: 0.5)),
        boxShadow: const [
          BoxShadow(
            color: Color(0x0F37284E),
            blurRadius: 24,
            offset: Offset(0, 8),
          ),
        ],
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: children,
      ),
    );
  }
}

class GradientButton extends StatelessWidget {
  const GradientButton(this.label, this.onPressed, {super.key});
  final String label;
  final VoidCallback? onPressed;
  @override
  Widget build(BuildContext context) => Opacity(
    opacity: onPressed == null ? 0.55 : 1,
    child: DecoratedBox(
      decoration: BoxDecoration(
        gradient: _gradient,
        borderRadius: BorderRadius.circular(10),
      ),
      child: TextButton(
        onPressed: onPressed,
        style: TextButton.styleFrom(
          foregroundColor: Colors.white,
          disabledForegroundColor: Colors.white,
        ),
        child: Text(label, style: const TextStyle(fontWeight: FontWeight.w700)),
      ),
    ),
  );
}

TextStyle _title(double size) => TextStyle(
  fontFamily: 'Manrope',
  fontSize: size,
  fontWeight: FontWeight.w700,
);
Widget _muted(BuildContext context, String text) => Padding(
  padding: const EdgeInsets.symmetric(vertical: 6),
  child: Text(
    text,
    style: TextStyle(
      fontSize: 12,
      color: Theme.of(context).colorScheme.onSurfaceVariant,
    ),
  ),
);
Widget _field(
  String label,
  TextEditingController? c, {
  String? hint,
  int lines = 1,
  int? max,
  bool enabled = true,
  String? initial,
}) => Padding(
  padding: const EdgeInsets.only(top: 12),
  child: Column(
    crossAxisAlignment: CrossAxisAlignment.start,
    children: [
      Text(
        label,
        style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w700),
      ),
      const SizedBox(height: 6),
      TextFormField(
        controller: c,
        initialValue: initial,
        enabled: enabled,
        maxLines: lines,
        maxLength: max,
        decoration: InputDecoration(hintText: hint, counterText: ''),
      ),
    ],
  ),
);
const _page = EdgeInsets.fromLTRB(16, 16, 16, 32);
String _date(Object? v) {
  final d = DateTime.tryParse('${v ?? ''}');
  return d == null ? 'Not provided' : '${d.month}/${d.day}/${d.year}';
}

/// The white card React puts around every workspace page.
class PageList extends StatelessWidget {
  const PageList({super.key, required this.children});
  final List<Widget> children;
  @override
  Widget build(BuildContext context) => ListView(
    padding: const EdgeInsets.all(12),
    children: [Panel(children: children)],
  );
}

/// React DashboardPage.
class OverviewScreen extends StatefulWidget {
  const OverviewScreen({super.key, required this.user, required this.onOpen});
  final Map<String, dynamic> user;
  final ValueChanged<int> onOpen;
  @override
  State<OverviewScreen> createState() => _OverviewScreenState();
}

class _OverviewScreenState extends State<OverviewScreen> {
  Map? invite;
  bool generating = false, copied = false;
  String? error;

  Future<void> generate() async {
    setState(() {
      generating = true;
      error = null;
      copied = false;
    });
    try {
      final result = await Api.instance.post('/family/invites', data: {});
      if (result['code'] == null || result['expires_at'] == null) {
        throw Exception('The server returned an invalid invite response.');
      }
      if (mounted) setState(() => invite = result as Map);
    } catch (e) {
      if (mounted) setState(() => error = Api.instance.messageFrom(e));
    } finally {
      if (mounted) setState(() => generating = false);
    }
  }

  Widget feature(IconData icon, String title, String text, int index) =>
      InkWell(
        onTap: () => widget.onOpen(index),
        child: Panel(
          children: [
            Icon(icon, color: Theme.of(context).colorScheme.primary),
            const SizedBox(height: 16),
            Text(title, style: _title(15)),
            _muted(context, text),
            const SizedBox(height: 10),
            Text(
              'Open workspace →',
              style: TextStyle(
                fontSize: 12,
                fontWeight: FontWeight.w700,
                color: Theme.of(context).colorScheme.primary,
              ),
            ),
          ],
        ),
      );

  @override
  Widget build(BuildContext context) {
    final role = '${widget.user['role']}';
    final name = widget.user['full_name']?.toString() ?? '';
    return ListView(
      padding: _page,
      children: [
        Panel(
          tinted: true,
          children: [
            const Align(
              alignment: Alignment.centerRight,
              child: Icon(
                Icons.menu_book_outlined,
                size: 28,
                color: Color(0xFF705D9D),
              ),
            ),
            const Eyebrow('YOUR DASHBOARD'),
            Text(
              name.isEmpty ? 'Welcome.' : 'Welcome, $name.',
              style: _title(22),
            ),
            _muted(context, switch (role) {
              'parent' => 'Keep track of your linked learners and their learning journey.',
              'admin' =>
                'Manage the learning platform and its AI tutor configuration.',
              _ => 'Your books, lessons, and AI tutor are ready when you are.',
            }),
          ],
        ),
        if (role == 'student')
          Panel(
            children: [
              const Eyebrow('FAMILY CONNECTION'),
              Text('Link your parent account', style: _title(16)),
              _muted(
                context,
                'Generate an invite code and share it with your parent so they can connect their account to yours.',
              ),
              if (invite != null) ...[
                const Eyebrow('YOUR INVITE CODE'),
                SelectableText('${invite!['code']}', style: _title(26)),
                TextButton.icon(
                  onPressed: () async {
                    await Clipboard.setData(
                      ClipboardData(text: '${invite!['code']}'),
                    );
                    if (mounted) setState(() => copied = true);
                  },
                  icon: Icon(copied ? Icons.check : Icons.copy, size: 16),
                  label: Text(copied ? 'Copied' : 'Copy code'),
                ),
                _muted(
                  context,
                  'Expires: ${DateTime.tryParse('${invite!['expires_at']}')?.toLocal() ?? ''}',
                ),
              ],
              if (error != null)
                Text(error!, style: const TextStyle(color: Colors.red)),
              GradientButton(
                generating
                    ? 'Generating code…'
                    : invite != null
                    ? 'Generate a new code'
                    : 'Generate parent invite code',
                generating ? null : generate,
              ),
              _muted(
                context,
                'Each code is valid for 48 hours. Your parent can enter it in their Family Workspace.',
              ),
            ],
          ),
        const Eyebrow('GET STARTED'),
        Text('Your workspace', style: _title(18)),
        const SizedBox(height: 12),
        if (role == 'student') ...[
          feature(
            Icons.menu_book_outlined,
            'Explore curriculum',
            'Browse your available grades, books, and lessons.',
            1,
          ),
          feature(
            Icons.chat_bubble_outline,
            'Meet your AI tutor',
            'Continue learning with your virtual tutor.',
            3,
          ),
        ] else if (role == 'parent')
          feature(
            Icons.people_outline,
            'Family workspace',
            'View your linked children and family tools.',
            1,
          )
        else
          feature(
            Icons.verified_user_outlined,
            'Administration',
            'Open the administration workspace.',
            2,
          ),
      ],
    );
  }
}

/// React ParentWorkspacePage.
class FamilyScreen extends StatefulWidget {
  const FamilyScreen({super.key, required this.user, required this.curriculum});
  final Map<String, dynamic> user;
  final Widget curriculum;
  @override
  State<FamilyScreen> createState() => _FamilyScreenState();
}

class _FamilyScreenState extends State<FamilyScreen> {
  int tab = 0;
  Map profile = {};
  List<Map<String, dynamic>> children = [];
  final name = TextEditingController(),
      phone = TextEditingController(),
      code = TextEditingController();
  String? error, notice;
  bool busy = false;

  @override
  void initState() {
    super.initState();
    load();
  }

  @override
  void dispose() {
    name.dispose();
    phone.dispose();
    code.dispose();
    super.dispose();
  }

  Future<void> run(Future<void> Function() action, [String? success]) async {
    setState(() {
      busy = true;
      error = null;
      notice = null;
    });
    try {
      await action();
      if (mounted) setState(() => notice = success);
    } catch (e) {
      if (mounted) setState(() => error = Api.instance.messageFrom(e));
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  Future<void> loadChildren() async =>
      children = asItems(await Api.instance.get('/family/children'));

  Future<void> load() => run(() async {
    profile = await Api.instance.get('/profiles/parent/me') as Map;
    name.text = '${profile['name'] ?? ''}';
    phone.text = '${profile['phone'] ?? ''}';
    await loadChildren();
  });

  Future<void> confirmRevoke(dynamic userId) async {
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Revoke tutor consent?'),
        content: const Text(
          'This will disable AI tutor access for this child.',
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx, false),
            child: const Text('Cancel'),
          ),
          FilledButton(
            onPressed: () => Navigator.pop(ctx, true),
            child: const Text('Revoke'),
          ),
        ],
      ),
    );

    if (ok != true || !mounted) return;

    await run(() async {
      await Api.instance.post('/family/children/$userId/consent/revoke');
      await loadChildren();
    }, 'Parental consent revoked successfully.');
  }

  Widget consentControls(Map<String, dynamic> child) {
    final consentStatus = studentConsentStatus(child['date_of_birth']);
    final consentGiven = child['parent_consent_given'] == true;

    if (consentStatus == StudentConsentStatus.dateOfBirthRequired) {
      return _muted(
        context,
        'Tutor consent: A valid date of birth is required. No consent action is available.',
      );
    }

    if (consentStatus == StudentConsentStatus.adult) {
      return _muted(context, 'Tutor consent: Not required (18+).');
    }

    if (consentGiven) {
      return Wrap(
        spacing: 8,
        runSpacing: 4,
        crossAxisAlignment: WrapCrossAlignment.center,
        children: [
          Chip(
            avatar: const Icon(Icons.verified_user_outlined, size: 15),
            label: Text(
              'Consent recorded: ${_date(child['parent_consent_date'])}',
            ),
          ),
          TextButton(
            onPressed: busy ? null : () => confirmRevoke(child['user_id']),
            child: const Text('Revoke consent'),
          ),
        ],
      );
    }

    return GradientButton(
      'Give consent',
      busy
          ? null
          : () => run(() async {
              await Api.instance.post(
                '/family/children/${child['user_id']}/consent',
                data: {'consent_given': true},
              );
              await loadChildren();
            }, 'Parental consent recorded successfully.'),
    );
  }

  @override
  Widget build(BuildContext context) {
    return PageList(
      children: [
        const Eyebrow('FAMILY WORKSPACE'),
        Text('Parent dashboard', style: _title(20)),
        _muted(
          context,
          'Manage linked students, explore their curriculum, and record consent.',
        ),
        Align(
          alignment: Alignment.centerLeft,
          child: OutlinedButton.icon(
            onPressed: busy ? null : load,
            icon: const Icon(Icons.refresh, size: 16),
            label: const Text('Refresh'),
          ),
        ),
        const SizedBox(height: 12),
        SingleChildScrollView(
          scrollDirection: Axis.horizontal,
          child: SegmentedButton<int>(
            showSelectedIcon: false,
            segments: const [
              ButtonSegment(
                value: 0,
                icon: Icon(Icons.person_outline, size: 16),
                label: Text('Profile'),
              ),
              ButtonSegment(
                value: 1,
                icon: Icon(Icons.link, size: 16),
                label: Text('Link Student'),
              ),
              ButtonSegment(
                value: 2,
                icon: Icon(Icons.menu_book_outlined, size: 16),
                label: Text('Curriculum'),
              ),
            ],
            selected: {tab},
            onSelectionChanged: (v) => setState(() => tab = v.first),
          ),
        ),
        const SizedBox(height: 14),
        if (error != null)
          Text(error!, style: const TextStyle(color: Colors.red)),
        if (notice != null)
          Text(notice!, style: const TextStyle(color: Colors.green)),
        if (tab == 0) ...[
          Panel(
            children: [
              const Eyebrow('PARENT ACCOUNT'),
              Text(
                '${profile['name'] ?? widget.user['full_name'] ?? 'Parent'}',
                style: _title(16),
              ),
              _muted(context, '${widget.user['email'] ?? ''}'),
              _muted(context, 'Phone: ${profile['phone'] ?? 'Not provided'}'),
            ],
          ),
          Panel(
            children: [
              const Eyebrow('PERSONAL INFORMATION'),
              Text('Parent profile', style: _title(16)),
              _muted(
                context,
                'Update the personal details associated with your parent account. Your email address is managed by your sign-in account.',
              ),
              _field('Full name', name, max: 100),
              _field(
                'Account email',
                null,
                initial: '${widget.user['email'] ?? ''}',
                enabled: false,
              ),
              _field('Phone number (optional)', phone, max: 30),
              const SizedBox(height: 14),
              GradientButton(
                'Save profile',
                busy
                    ? null
                    : () {
                        if (name.text.trim().isEmpty) {
                          setState(() => error = 'Enter your full name.');
                          return;
                        }
                        run(() async {
                          profile = await Api.instance.patch(
                            '/profiles/parent/me',
                            data: {
                              'name': name.text.trim(),
                              'phone': phone.text.trim().isEmpty
                                  ? null
                                  : phone.text.trim(),
                            },
                          ) as Map;
                        }, 'Profile updated successfully.');
                      },
              ),
            ],
          ),
        ],
        if (tab == 1) ...[
          Panel(
            children: [
              const Eyebrow('ACCOUNT CONNECTION'),
              Text('Link a student', style: _title(16)),
              _muted(
                context,
                'Ask the student to generate an invite code from their dashboard. Enter that code below to link the accounts.',
              ),
              _field(
                'Student invite code',
                code,
                hint: 'Enter six-character code',
                max: 6,
              ),
              const SizedBox(height: 12),
              GradientButton(
                'Link student',
                busy
                    ? null
                    : () => run(() async {
                        await Api.instance.post(
                          '/family/link',
                          data: {'code': code.text.trim().toUpperCase()},
                        );
                        code.clear();
                        await loadChildren();
                      }, 'Student linked successfully.'),
              ),
            ],
          ),
          Panel(
            children: [
              Text('Linked students', style: _title(16)),
              if (children.isEmpty)
                _muted(
                  context,
                  "No linked students yet. A student's account will appear here after you link it using their invite code.",
                ),
              for (final child in children) ...[
                const Divider(),
                Text('${child['name']}', style: _title(14)),
                _muted(
                  context,
                  'School: ${child['school'] ?? 'Not provided'}\nExam date: ${_date(child['exam_date'])}\nTutor language: ${child['preferred_language'] ?? 'English'}',
                ),
                Wrap(
                  spacing: 8,
                  runSpacing: 8,
                  children: [
                    OutlinedButton.icon(
                      onPressed: () => setState(() => tab = 2),
                      icon: const Icon(Icons.menu_book_outlined, size: 15),
                      label: const Text('View curriculum'),
                    ),
                    consentControls(child),
                  ],
                ),
              ],
            ],
          ),
        ],
        if (tab == 2) SizedBox(height: 620, child: widget.curriculum),
      ],
    );
  }
}

/// React SecurityPage.
class SecurityScreen extends StatefulWidget {
  const SecurityScreen({super.key, required this.onLogout});
  final VoidCallback onLogout;
  @override
  State<SecurityScreen> createState() => _SecurityScreenState();
}

class _SecurityScreenState extends State<SecurityScreen> {
  String response =
      'No request has been run yet. Authentication tokens are never shown.';
  bool busy = false;

  Future<void> check(String label, Future<Object?> Function() action) async {
    setState(() => busy = true);
    try {
      final result = await action();
      response = '$label: $result';
    } catch (e) {
      response = '$label: ${Api.instance.messageFrom(e)}';
    }
    if (mounted) setState(() => busy = false);
  }

  @override
  Widget build(BuildContext context) => PageList(
    children: [
      const Eyebrow('ACCOUNT PROTECTION'),
      Text('Security & API checks', style: _title(20)),
      _muted(
        context,
        'Refresh your session and inspect live authorization checks. Sensitive token values are never displayed.',
      ),
      const SizedBox(height: 8),
      Panel(
        children: [
          const Eyebrow('AUTHENTICATION'),
          Text('Session controls', style: _title(16)),
          _muted(
            context,
            'Refresh your authenticated session. Refresh-token rotation is handled by the server using secure cookies.',
          ),
          Wrap(
            spacing: 8,
            runSpacing: 8,
            children: [
              GradientButton(
                'Refresh session',
                busy
                    ? null
                    : () => check(
                        'Session refresh',
                        () async => await Api.instance.refresh()
                            ? 'Session refreshed successfully. Token values are not displayed.'
                            : 'Unable to refresh the session.',
                      ),
              ),
              OutlinedButton.icon(
                onPressed: () async {
                  await Api.instance.logout();
                  widget.onLogout();
                },
                icon: const Icon(Icons.logout, size: 16),
                label: const Text('Logout / revoke session'),
              ),
            ],
          ),
        ],
      ),
      Panel(
        children: [
          const Eyebrow('AUTHORIZATION'),
          Text('Role checks', style: _title(16)),
          _muted(
            context,
            'Test the protected admin and parent endpoints. An account without the required role should receive HTTP 403.',
          ),
          Wrap(
            spacing: 8,
            runSpacing: 8,
            children: [
              OutlinedButton(
                onPressed: busy
                    ? null
                    : () => check(
                        'Admin endpoint',
                        () => Api.instance.get('/admin/dashboard'),
                      ),
                child: const Text('Try admin endpoint'),
              ),
              OutlinedButton(
                onPressed: busy
                    ? null
                    : () => check(
                        'Parent endpoint',
                        () => Api.instance.get('/parent/dashboard'),
                      ),
                child: const Text('Try parent endpoint'),
              ),
            ],
          ),
        ],
      ),
      Panel(
        children: [
          const Eyebrow('LIVE RESPONSE'),
          Text('API response', style: _title(16)),
          _muted(context, 'Responses appear here after an action.'),
          SelectableText(
            response,
            style: const TextStyle(fontFamily: 'monospace', fontSize: 11),
          ),
        ],
      ),
    ],
  );
}

/// React TasksPage.
class TasksScreen extends StatefulWidget {
  const TasksScreen({super.key, required this.userId, this.isAdmin = false});
  final int userId;
  final bool isAdmin;
  @override
  State<TasksScreen> createState() => _TasksScreenState();
}

class _TasksScreenState extends State<TasksScreen> {
  final title = TextEditingController(), description = TextEditingController();
  late final target = TextEditingController(text: '${widget.userId}');
  final filter = TextEditingController();
  List<Map<String, dynamic>> tasks = [];
  bool loading = true, saving = false;
  String? error, notice;

  @override
  void initState() {
    super.initState();
    load();
  }

  @override
  void dispose() {
    for (final c in [title, description, target, filter]) {
      c.dispose();
    }
    super.dispose();
  }

  Future<void> load() async {
    setState(() => loading = true);
    try {
      final id = filter.text.trim();
      tasks = asItems(
        await Api.instance.get(
          widget.isAdmin && id.isNotEmpty
              ? '/tasks/?user_id=${Uri.encodeQueryComponent(id)}'
              : '/tasks/',
        ),
      );
      error = null;
    } catch (e) {
      error = Api.instance.messageFrom(e);
    }
    if (mounted) setState(() => loading = false);
  }

  Future<void> act(Future<dynamic> Function() action, String success) async {
    setState(() {
      saving = true;
      error = null;
      notice = null;
    });
    try {
      await action();
      notice = success;
      if (mounted) await load();
    } catch (e) {
      error = Api.instance.messageFrom(e);
    }
    if (mounted) setState(() => saving = false);
  }

  Future<void> create() async {
    final owner = widget.isAdmin
        ? int.tryParse(target.text.trim())
        : widget.userId;
    if (owner == null || owner <= 0) {
      setState(() => error = 'Enter a valid positive user ID.');
      return;
    }
    await act(() async {
      await Api.instance.post(
        '/tasks/',
        data: {
          'title': title.text.trim(),
          'description': description.text.trim().isEmpty
              ? null
              : description.text.trim(),
          'user_id': owner,
        },
      );
      title.clear();
      description.clear();
    }, 'Task created successfully.');
  }

  Future<bool> ask(String heading, String ok, [Widget? body]) async =>
      await showDialog<bool>(
        context: context,
        builder: (d) => AlertDialog(
          title: Text(heading),
          content: body,
          actions: [
            TextButton(
              onPressed: () => Navigator.pop(d, false),
              child: const Text('Cancel'),
            ),
            FilledButton(
              onPressed: () => Navigator.pop(d, true),
              child: Text(ok),
            ),
          ],
        ),
      ) ??
      false;

  Future<void> edit(Map<String, dynamic> task) async {
    final t = TextEditingController(text: '${task['title']}');
    final d = TextEditingController(text: '${task['description'] ?? ''}');
    final ok = await ask(
      'Edit task',
      'Save',
      SingleChildScrollView(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            _field('Title', t, max: 200),
            _field('Description', d, lines: 2),
          ],
        ),
      ),
    );
    if (!ok || !mounted || t.text.trim().isEmpty) return;
    await act(
      () => Api.instance.patch(
        '/tasks/${task['id']}',
        data: {
          'title': t.text.trim(),
          'description': d.text.trim().isEmpty ? null : d.text.trim(),
        },
      ),
      'Task updated successfully.',
    );
  }

  @override
  Widget build(BuildContext context) => PageList(
    children: [
      Eyebrow(widget.isAdmin ? 'ACCOUNT MANAGEMENT' : 'YOUR LEARNING PLAN'),
      Row(
        children: [
          Expanded(child: Text('Tasks', style: _title(24))),
          OutlinedButton(
            onPressed: loading ? null : load,
            child: Text(loading ? 'Refreshing…' : 'Refresh'),
          ),
        ],
      ),
      _muted(
        context,
        widget.isAdmin ? 'Create and manage tasks across student accounts.' : 'Organise your work, track progress, and keep your learning on schedule.',
      ),
      if (error != null)
        Text(error!, style: const TextStyle(color: Colors.red)),
      if (notice != null)
        Text(notice!, style: const TextStyle(color: Colors.green)),
      const SizedBox(height: 8),
      Panel(
        children: [
          const Eyebrow('NEW TASK'),
          Text('Create task', style: _title(16)),
          _field('Title', title, hint: 'Enter task title', max: 200),
          _field(
            'Description',
            description,
            hint: 'Add details (optional)',
            lines: 3,
          ),
          if (widget.isAdmin) _field('Assign to user ID', target),
          const SizedBox(height: 12),
          ValueListenableBuilder(
            valueListenable: title,
            builder: (_, value, __) => GradientButton(
              saving ? 'Creating…' : 'Add task',
              saving || value.text.trim().isEmpty ? null : create,
            ),
          ),
        ],
      ),
      Panel(
        children: [
          Eyebrow(widget.isAdmin ? 'ALL ACCOUNTS' : 'YOUR WORK'),
          Text('Task list  ${tasks.length}', style: _title(16)),
          if (widget.isAdmin) ...[
            _field('Filter by user ID', filter),
            TextButton(onPressed: load, child: const Text('Apply filter')),
          ],
          if (loading)
            _muted(context, 'Loading tasks…')
          else if (tasks.isEmpty)
            _muted(
              context,
              widget.isAdmin
                  ? 'No tasks match the current filter.'
                  : 'Create your first task to get started.',
            ),
          for (final task in tasks) ...[
            const Divider(),
            Wrap(
              spacing: 8,
              crossAxisAlignment: WrapCrossAlignment.center,
              children: [
                Text(
                  '${task['title']}',
                  style: TextStyle(
                    fontWeight: FontWeight.w700,
                    decoration: task['is_completed'] == true
                        ? TextDecoration.lineThrough
                        : null,
                  ),
                ),
                Chip(
                  label: Text(
                    task['is_completed'] == true ? 'Completed' : 'Active',
                    style: const TextStyle(fontSize: 10),
                  ),
                ),
              ],
            ),
            if (task['description'] != null)
              _muted(context, '${task['description']}'),
            Wrap(
              spacing: 8,
              children: [
                OutlinedButton(
                  onPressed: saving
                      ? null
                      : () => act(
                          () => Api.instance.patch(
                            '/tasks/${task['id']}',
                            data: {
                              'is_completed': task['is_completed'] != true,
                            },
                          ),
                          task['is_completed'] == true
                              ? 'Task marked as active.'
                              : 'Task completed.',
                        ),
                  child: Text(
                    task['is_completed'] == true ? 'Reopen' : 'Complete',
                  ),
                ),
                OutlinedButton(
                  onPressed: saving ? null : () => edit(task),
                  child: const Text('Edit'),
                ),
                OutlinedButton(
                  onPressed: saving
                      ? null
                      : () async {
                          if (await ask(
                                'Delete "${task['title']}"? This cannot be undone.',
                                'Delete',
                              ) &&
                              mounted) {
                            await act(
                              () => Api.instance.delete('/tasks/${task['id']}'),
                              'Task deleted successfully.',
                            );
                          }
                        },
                  style: OutlinedButton.styleFrom(foregroundColor: Colors.red),
                  child: const Text('Delete'),
                ),
              ],
            ),
          ],
        ],
      ),
    ],
  );
}
