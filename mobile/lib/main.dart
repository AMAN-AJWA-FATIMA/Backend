import 'dart:async';
import 'dart:convert';

import 'package:audioplayers/audioplayers.dart';
import 'package:dio/dio.dart';
import 'package:flutter/material.dart';

import 'screens/admin/admin_common.dart';
import 'screens/admin/admin_curriculum.dart';
import 'screens/admin/admin_dashboard.dart';
import 'screens/admin/admin_models.dart';
import 'screens/admin/admin_tutors.dart';
import 'screens/admin/admin_users.dart';
import 'screens/student/student_profile.dart';
import 'services/api.dart';
import 'theme/app_theme.dart';

import 'package:flutter_secure_storage/flutter_secure_storage.dart';

const purple = AppTheme.plum;
const ink = AppTheme.ink;
const background = Color(0xFFEEF3EE);

const _recentStorage = FlutterSecureStorage();

Future<List<Map<String, dynamic>>> getRecentBooks(int userId) async {
  try {
    final raw = await _recentStorage.read(key: 'recent_books_$userId');
    if (raw == null) return [];
    return (jsonDecode(raw) as List)
        .map((item) => Map<String, dynamic>.from(item))
        .toList();
  } catch (_) {
    return [];
  }
}

Future<void> trackRecentBook(int userId, Map<String, dynamic> book) async {
  if (userId <= 0) return;

  final recent = await getRecentBooks(userId);
  final id = book['id'];
  if (id == null) return;

  recent.removeWhere((item) => item['id'].toString() == id.toString());
  recent.insert(0, {
    'id': id,
    'title': book['title']?.toString() ?? 'Untitled book',
  });

  await _recentStorage.write(
    key: 'recent_books_$userId',
    value: jsonEncode(recent.take(6).toList()),
  );
}

void main() {
  WidgetsFlutterBinding.ensureInitialized();
  runApp(const TutorApp());
}

class TutorApp extends StatelessWidget {
  const TutorApp({super.key});

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: 'Tutor',
      debugShowCheckedModeBanner: false,
      theme: AppTheme.light,
      darkTheme: AppTheme.dark,
      themeMode: ThemeMode.light,
      home: const SessionGate(),
    );
  }
}

class SessionGate extends StatefulWidget {
  const SessionGate({super.key});
  @override
  State<SessionGate> createState() => _SessionGateState();
}

class _SessionGateState extends State<SessionGate> {
  Map<String, dynamic>? user;
  bool loading = true;

  @override
  void initState() {
    super.initState();
    _restore();
  }

  Future<void> _restore() async {
    try {
      user = await Api.instance.restore();
    } finally {
      if (mounted) setState(() => loading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    if (loading) {
      return const Scaffold(body: Center(child: CircularProgressIndicator()));
    }
    if (user == null) {
      return LoginScreen(
        onLogin: (profile) {
          setState(() => user = profile);
        },
      );
    }
    return Workspace(user: user!, onLogout: () => setState(() => user = null));
  }
}

class LoginScreen extends StatefulWidget {
  final ValueChanged<Map<String, dynamic>> onLogin;
  const LoginScreen({super.key, required this.onLogin});

  @override
  State<LoginScreen> createState() => _LoginScreenState();
}

class _LoginScreenState extends State<LoginScreen> {
  final email = TextEditingController();
  final password = TextEditingController();
  bool busy = false;
  String? error;

  Future<void> submit() async {
    setState(() {
      busy = true;
      error = null;
    });
    try {
      await Api.instance.login(email.text.trim(), password.text);
      final profile = await Api.instance.get('/auth/me');
      widget.onLogin(Map<String, dynamic>.from(profile));
    } on DioException catch (e) {
      setState(
        () => error = e.response?.data is Map
            ? (e.response?.data['detail']?.toString() ?? 'Sign-in failed')
            : 'Could not connect to the server.',
      );
    } catch (_) {
      setState(() => error = 'Sign-in failed. Please try again.');
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  @override
  void dispose() {
    email.dispose();
    password.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      body: Center(
        child: ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: 430),
          child: Padding(
            padding: const EdgeInsets.all(28),
            child: Column(
              mainAxisAlignment: MainAxisAlignment.center,
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                const Icon(Icons.auto_awesome, color: purple, size: 54),
                const SizedBox(height: 16),
                const Text(
                  'Welcome back',
                  textAlign: TextAlign.center,
                  style: TextStyle(
                    fontSize: 30,
                    fontWeight: FontWeight.bold,
                    color: ink,
                  ),
                ),
                const SizedBox(height: 8),
                const Text(
                  'Sign in to continue learning.',
                  textAlign: TextAlign.center,
                ),
                const SizedBox(height: 30),
                TextField(
                  controller: email,
                  keyboardType: TextInputType.emailAddress,
                  decoration: const InputDecoration(labelText: 'Email'),
                ),
                const SizedBox(height: 14),
                TextField(
                  controller: password,
                  obscureText: true,
                  onSubmitted: (_) => submit(),
                  decoration: const InputDecoration(labelText: 'Password'),
                ),
                if (error != null) ...[
                  const SizedBox(height: 12),
                  Text(error!, style: const TextStyle(color: Colors.red)),
                ],
                const SizedBox(height: 20),
                FilledButton(
                  onPressed: busy ? null : submit,
                  child: Padding(
                    padding: const EdgeInsets.all(13),
                    child: busy
                        ? const SizedBox(
                            width: 20,
                            height: 20,
                            child: CircularProgressIndicator(strokeWidth: 2),
                          )
                        : const Text('Sign in'),
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

class Workspace extends StatefulWidget {
  final Map<String, dynamic> user;
  final VoidCallback onLogout;

  const Workspace({super.key, required this.user, required this.onLogout});

  @override
  State<Workspace> createState() => _WorkspaceState();
}

class _WorkspaceState extends State<Workspace> {
  int selected = 0;

  String get role => widget.user['role']?.toString() ?? 'student';

  List<NavigationDestination> get destinations {
    if (role == 'parent') {
      return const [
        NavigationDestination(
          icon: Icon(Icons.family_restroom_outlined),
          selectedIcon: Icon(Icons.family_restroom),
          label: 'Family',
        ),
        NavigationDestination(
          icon: Icon(Icons.menu_book_outlined),
          selectedIcon: Icon(Icons.menu_book),
          label: 'Curriculum',
        ),
        NavigationDestination(
          icon: Icon(Icons.security_outlined),
          selectedIcon: Icon(Icons.security),
          label: 'Security',
        ),
        NavigationDestination(
          icon: Icon(Icons.person_outline),
          selectedIcon: Icon(Icons.person),
          label: 'Account',
        ),
      ];
    }

    if (role == 'admin') {
      return const [
        NavigationDestination(
          icon: Icon(Icons.dashboard_outlined),
          selectedIcon: Icon(Icons.dashboard),
          label: 'Dashboard',
        ),
        NavigationDestination(
          icon: Icon(Icons.people_outline),
          selectedIcon: Icon(Icons.people),
          label: 'Users',
        ),
        NavigationDestination(
          icon: Icon(Icons.menu_book_outlined),
          selectedIcon: Icon(Icons.menu_book),
          label: 'Curriculum',
        ),
        NavigationDestination(
          icon: Icon(Icons.face_outlined),
          selectedIcon: Icon(Icons.face),
          label: 'Tutors',
        ),
        NavigationDestination(
          icon: Icon(Icons.memory_outlined),
          selectedIcon: Icon(Icons.memory),
          label: 'Models',
        ),
        NavigationDestination(
          icon: Icon(Icons.task_outlined),
          selectedIcon: Icon(Icons.task),
          label: 'Tasks',
        ),
        NavigationDestination(
          icon: Icon(Icons.person_outline),
          selectedIcon: Icon(Icons.person),
          label: 'Account',
        ),
      ];
    }

    return const [
      NavigationDestination(
        icon: Icon(Icons.dashboard_outlined),
        selectedIcon: Icon(Icons.dashboard),
        label: 'Dashboard',
      ),
      NavigationDestination(
        icon: Icon(Icons.menu_book_outlined),
        selectedIcon: Icon(Icons.menu_book),
        label: 'Learn',
      ),
      NavigationDestination(
        icon: Icon(Icons.bookmark_outline),
        selectedIcon: Icon(Icons.bookmark),
        label: 'Saved',
      ),
      NavigationDestination(
        icon: Icon(Icons.smart_toy_outlined),
        selectedIcon: Icon(Icons.smart_toy),
        label: 'Tutor',
      ),
      NavigationDestination(
        icon: Icon(Icons.task_outlined),
        selectedIcon: Icon(Icons.task),
        label: 'Tasks',
      ),
      NavigationDestination(
        icon: Icon(Icons.person_outline),
        selectedIcon: Icon(Icons.person),
        label: 'Account',
      ),
    ];
  }

  String get pageTitle {
    if (role == 'parent') {
      return switch (selected) {
        0 => 'Family workspace',
        1 => 'Child curriculum',
        2 => 'Account security',
        _ => 'My account',
      };
    }

    if (role == 'admin') {
      return switch (selected) {
        0 => 'Admin dashboard',
        1 => 'User management',
        2 => 'Curriculum management',
        3 => 'AI tutor management',
        4 => 'AI model management',
        5 => 'Tasks',
        _ => 'My account',
      };
    }

    return switch (selected) {
      0 => 'Dashboard',
      1 => 'My Books & Curriculum',
      2 => 'Saved Books',
      3 => 'AI Tutor',
      4 => 'My Tasks',
      _ => 'My Account',
    };
  }

  String get pageSubtitle {
    if (role == 'parent') {
      return switch (selected) {
        0 => 'Manage linked children and tutor permissions.',
        1 => 'Explore a linked child’s grade, subjects and books.',
        2 => 'Review your session and role-based access.',
        _ => 'Manage your parent profile and account.',
      };
    }

    if (role == 'admin') {
      return switch (selected) {
        0 => 'Overview of the platform.',
        1 => 'View and remove user accounts.',
        2 => 'Grades, subjects, books, chapters, pages and topics.',
        3 => 'Avatars, gesture images and speech preview.',
        4 => 'Model configurations and local downloads.',
        5 => 'Manage tasks across student accounts.',
        _ => 'View your account details and sign out.',
      };
    }

    return switch (selected) {
      0 => 'Your recently visited books and tasks.',
      1 => 'Explore your grade, subjects, books and lessons.',
      2 => 'Return to pages you have bookmarked.',
      3 => 'Continue learning with your AI tutor.',
      4 => 'Create and manage your learning tasks.',
      _ => 'View your account details and sign out.',
    };
  }

  Widget page() {
    final userId = int.tryParse(widget.user['id'].toString()) ?? 0;

    if (role == 'parent') {
      switch (selected) {
        case 0:
          return const ParentDashboard();
        case 1:
          return const ParentCurriculumScreen();
        case 2:
          return const ParentSecurityScreen();
        default:
          return ParentAccountPage(
            user: widget.user,
            onLogout: widget.onLogout,
          );
      }
    }

    if (role == 'admin') {
      AdminSession.onExpired = widget.onLogout;
      return switch (selected) {
        0 => AdminDashboardScreen(onNavigate: selectPage),
        1 => AdminUsersScreen(currentUserId: userId),
        2 => const AdminCurriculumScreen(),
        3 => const AdminTutorsScreen(),
        4 => const AdminModelsScreen(),
        5 => TaskScreen(userId: userId, isAdmin: true),
        _ => AccountPage(user: widget.user, onLogout: widget.onLogout),
      };
    }

    switch (selected) {
      case 0:
        return DashboardScreen(userId: userId);
      case 1:
        return CurriculumScreen(userId: userId);
      case 2:
        return const BookmarksScreen();
      case 3:
        return const TutorScreen();
      case 4:
        return TaskScreen(userId: userId);
      default:
        return AccountPage(user: widget.user, onLogout: widget.onLogout);
    }
  }

  void selectPage(int index) {
    if (index == selected) return;
    setState(() => selected = index);
  }

  Widget buildSidebar(List<NavigationDestination> items) {
    final colors = Theme.of(context).colorScheme;

    return Container(
      width: 248,
      color: colors.surface,
      padding: const EdgeInsets.fromLTRB(12, 20, 12, 16),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Padding(
            padding: const EdgeInsets.fromLTRB(10, 4, 10, 26),
            child: Row(
              children: [
                Container(
                  width: 42,
                  height: 42,
                  decoration: BoxDecoration(
                    color: AppTheme.plum,
                    borderRadius: BorderRadius.circular(14),
                  ),
                  alignment: Alignment.center,
                  child: const Text(
                    'A',
                    style: TextStyle(
                      color: Colors.white,
                      fontSize: 22,
                      fontWeight: FontWeight.w700,
                    ),
                  ),
                ),
                const SizedBox(width: 11),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        'Tutor',
                        style: TextStyle(
                          color: colors.onSurface,
                          fontSize: 19,
                          fontWeight: FontWeight.w700,
                        ),
                      ),
                      Text(
                        'Learning workspace',
                        style: TextStyle(
                          color: colors.onSurfaceVariant,
                          fontSize: 11,
                        ),
                      ),
                    ],
                  ),
                ),
              ],
            ),
          ),
          Padding(
            padding: const EdgeInsets.fromLTRB(12, 0, 12, 10),
            child: Text(
              'WORKSPACE',
              style: TextStyle(
                color: colors.onSurfaceVariant,
                fontSize: 10,
                fontWeight: FontWeight.w700,
                letterSpacing: 1.2,
              ),
            ),
          ),
          ...List.generate(items.length, (index) {
            final item = items[index];
            final active = selected == index;

            return Padding(
              padding: const EdgeInsets.symmetric(vertical: 3),
              child: Material(
                color: active
                    ? (Theme.of(context).brightness == Brightness.dark
                          ? const Color(0xFF3A2236)
                          : AppTheme.mint)
                    : Colors.transparent,
                borderRadius: BorderRadius.circular(12),
                child: InkWell(
                  borderRadius: BorderRadius.circular(12),
                  onTap: () => selectPage(index),
                  child: Padding(
                    padding: const EdgeInsets.symmetric(
                      horizontal: 13,
                      vertical: 13,
                    ),
                    child: Row(
                      children: [
                        IconTheme(
                          data: IconThemeData(
                            color: active
                                ? colors.secondary
                                : colors.onSurfaceVariant,
                          ),
                          child: active
                              ? (item.selectedIcon ?? item.icon)
                              : item.icon,
                        ),
                        const SizedBox(width: 13),
                        Text(
                          item.label,
                          style: TextStyle(
                            color: active
                                ? colors.secondary
                                : colors.onSurfaceVariant,
                            fontWeight: active
                                ? FontWeight.w700
                                : FontWeight.w500,
                          ),
                        ),
                      ],
                    ),
                  ),
                ),
              ),
            );
          }),
          const Spacer(),
          Divider(color: colors.outlineVariant),
          ListTile(
            contentPadding: const EdgeInsets.symmetric(horizontal: 9),
            leading: CircleAvatar(
              backgroundColor: AppTheme.blush,
              foregroundColor: AppTheme.plum,
              child: Text(
                (widget.user['full_name']?.toString().isNotEmpty == true)
                    ? widget.user['full_name'].toString()[0].toUpperCase()
                    : '?',
              ),
            ),
            title: Text(
              widget.user['full_name']?.toString() ?? 'Account',
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: const TextStyle(fontWeight: FontWeight.w600),
            ),
            subtitle: Text(
              role.toUpperCase(),
              style: TextStyle(
                color: colors.onSurfaceVariant,
                fontSize: 10,
                letterSpacing: 1,
              ),
            ),
          ),
        ],
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final wide = MediaQuery.sizeOf(context).width >= 850;
    final items = destinations;
    final colors = Theme.of(context).colorScheme;
    final name = widget.user['full_name']?.toString() ?? 'there';
    final firstName = name.trim().split(' ').first;

    return Scaffold(
      body: SafeArea(
        child: Row(
          children: [
            if (wide) buildSidebar(items),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Padding(
                    padding: EdgeInsets.fromLTRB(
                      wide ? 30 : 20,
                      22,
                      wide ? 30 : 20,
                      18,
                    ),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Row(
                          children: [
                            Expanded(
                              child: Text(
                                'Welcome, $firstName',
                                style: Theme.of(context).textTheme.headlineSmall
                                    ?.copyWith(
                                      color: colors.primary,
                                      fontWeight: FontWeight.w700,
                                    ),
                              ),
                            ),
                            if (!wide)
                              CircleAvatar(
                                backgroundColor: AppTheme.blush,
                                foregroundColor: AppTheme.plum,
                                child: Text(
                                  firstName.isEmpty
                                      ? '?'
                                      : firstName[0].toUpperCase(),
                                ),
                              ),
                          ],
                        ),
                        const SizedBox(height: 5),
                        Text(
                          '$pageTitle · ${role[0].toUpperCase()}${role.substring(1)} workspace',
                          style: TextStyle(
                            color: colors.onSurfaceVariant,
                            fontSize: 13,
                          ),
                        ),
                        const SizedBox(height: 17),
                        Container(
                          width: double.infinity,
                          padding: const EdgeInsets.all(20),
                          decoration: BoxDecoration(
                            color:
                                Theme.of(context).brightness == Brightness.dark
                                ? const Color(0xFF3A2236)
                                : AppTheme.blush,

                            border: Border.all(color: colors.outlineVariant),
                            borderRadius: BorderRadius.circular(20),
                          ),
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(
                                pageTitle,
                                style: Theme.of(context).textTheme.headlineSmall
                                    ?.copyWith(
                                      color: colors.primary,
                                      fontWeight: FontWeight.w700,
                                    ),
                              ),
                              const SizedBox(height: 5),
                              Text(
                                pageSubtitle,
                                style: TextStyle(
                                  color: colors.onSurfaceVariant,
                                  height: 1.4,
                                ),
                              ),
                            ],
                          ),
                        ),
                      ],
                    ),
                  ),
                  Expanded(
                    child: Align(
                      alignment: Alignment.topCenter,
                      child: ConstrainedBox(
                        constraints: const BoxConstraints(maxWidth: 1240),
                        child: SizedBox(width: double.infinity, child: page()),
                      ),
                    ),
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
      bottomNavigationBar: wide
          ? null
          : NavigationBar(
              selectedIndex: selected,
              onDestinationSelected: selectPage,
              destinations: items,
              // Seven admin destinations do not fit with every label shown.
              labelBehavior: role == 'admin'
                  ? NavigationDestinationLabelBehavior.onlyShowSelected
                  : null,
            ),
    );
  }
}

class DashboardScreen extends StatelessWidget {
  final int userId;

  const DashboardScreen({super.key, required this.userId});

  Future<List<dynamic>> load() async {
    return Future.wait([Api.instance.get('/tasks/'), getRecentBooks(userId)]);
  }

  @override
  Widget build(BuildContext context) {
    return FutureBuilder<List<dynamic>>(
      future: load(),
      builder: (context, snapshot) {
        if (snapshot.connectionState == ConnectionState.waiting) {
          return const Center(child: CircularProgressIndicator());
        }
        if (snapshot.hasError) {
          return ErrorView(message: snapshot.error.toString());
        }

        final tasks = asItems(snapshot.data![0]).take(5).toList();
        final books = snapshot.data![1] as List<Map<String, dynamic>>;

        return ListView(
          padding: const EdgeInsets.all(22),
          children: [
            const Text(
              'Recently visited books',
              style: TextStyle(fontSize: 20, fontWeight: FontWeight.bold),
            ),
            const SizedBox(height: 10),
            if (books.isEmpty)
              const EmptyView(message: 'Books you open will appear here.'),
            ...books.map(
              (book) => Card(
                child: ListTile(
                  leading: const Icon(Icons.menu_book_outlined),
                  title: Text(book['title']?.toString() ?? 'Untitled book'),
                  subtitle: const Text('Recently opened'),
                ),
              ),
            ),
            const SizedBox(height: 24),
            const Text(
              'Recent tasks',
              style: TextStyle(fontSize: 20, fontWeight: FontWeight.bold),
            ),
            const SizedBox(height: 10),
            if (tasks.isEmpty)
              const EmptyView(message: 'Your tasks will appear here.'),
            ...tasks.map(
              (task) => Card(
                child: ListTile(
                  leading: Icon(
                    task['is_completed'] == true
                        ? Icons.check_circle
                        : Icons.radio_button_unchecked,
                  ),
                  title: Text(task['title']?.toString() ?? 'Task'),
                  subtitle: Text(
                    task['is_completed'] == true ? 'Completed' : 'Pending',
                  ),
                ),
              ),
            ),
          ],
        );
      },
    );
  }
}

class TaskScreen extends StatefulWidget {
  final int userId;
  final bool isAdmin;

  const TaskScreen({super.key, required this.userId, this.isAdmin = false});

  @override
  State<TaskScreen> createState() => _TaskScreenState();
}

class _TaskScreenState extends State<TaskScreen> {
  late Future<dynamic> future;
  final filterController = TextEditingController();
  String? error;

  @override
  void initState() {
    super.initState();
    reload();
  }

  void reload({String? userId}) {
    var path = '/tasks/';
    if (widget.isAdmin && userId != null && userId.isNotEmpty) {
      path += '?user_id=${Uri.encodeQueryComponent(userId)}';
    }
    setState(() {
      error = null;
      future = Api.instance.get(path);
    });
  }

  Future<void> createTask() async {
    final title = TextEditingController();
    final description = TextEditingController();
    final targetUser = TextEditingController(text: widget.userId.toString());

    final result = await showDialog<bool>(
      context: context,
      builder: (dialogContext) => AlertDialog(
        title: const Text('Create task'),
        content: SingleChildScrollView(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              TextField(
                controller: title,
                decoration: const InputDecoration(labelText: 'Task title'),
              ),
              TextField(
                controller: description,
                decoration: const InputDecoration(
                  labelText: 'Description (optional)',
                ),
              ),
              if (widget.isAdmin)
                TextField(
                  controller: targetUser,
                  keyboardType: TextInputType.number,
                  decoration: const InputDecoration(
                    labelText: 'Target user ID',
                  ),
                ),
            ],
          ),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(dialogContext, false),
            child: const Text('Cancel'),
          ),
          FilledButton(
            onPressed: () => Navigator.pop(dialogContext, true),
            child: const Text('Create'),
          ),
        ],
      ),
    );

    if (result == true) {
      final userId = int.tryParse(targetUser.text.trim());
      if (title.text.trim().isEmpty || userId == null || userId <= 0) {
        if (mounted) {
          ScaffoldMessenger.of(context).showSnackBar(
            const SnackBar(content: Text('Enter a valid title and user ID.')),
          );
        }
      } else {
        try {
          await Api.instance.post(
            '/tasks/',
            data: {
              'title': title.text.trim(),
              'description': description.text.trim().isEmpty
                  ? null
                  : description.text.trim(),
              'user_id': userId,
              'is_completed': false,
            },
          );
          reload(userId: widget.isAdmin ? filterController.text.trim() : null);
        } catch (e) {
          if (mounted) {
            ScaffoldMessenger.of(context).showSnackBar(
              SnackBar(content: Text(Api.instance.messageFrom(e))),
            );
          }
        }
      }
    }

    title.dispose();
    description.dispose();
    targetUser.dispose();
  }

  Future<void> updateTask(Map<String, dynamic> task, String action) async {
    try {
      if (action == 'delete') {
        await Api.instance.delete('/tasks/${task['id']}');
      } else {
        await Api.instance.patch(
          '/tasks/${task['id']}',
          data: {'is_completed': action == 'complete'},
        );
      }
      reload(userId: widget.isAdmin ? filterController.text.trim() : null);
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context)
            .showSnackBar(SnackBar(content: Text(Api.instance.messageFrom(e))));
      }
    }
  }

  @override
  void dispose() {
    filterController.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return Column(
      children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(22, 12, 22, 8),
          child: Column(
            children: [
              if (widget.isAdmin)
                Row(
                  children: [
                    Expanded(
                      child: TextField(
                        controller: filterController,
                        keyboardType: TextInputType.number,
                        decoration: const InputDecoration(
                          labelText: 'Filter by user ID (optional)',
                        ),
                        onSubmitted: (value) => reload(userId: value.trim()),
                      ),
                    ),
                    IconButton(
                      tooltip: 'Apply filter',
                      onPressed: () =>
                          reload(userId: filterController.text.trim()),
                      icon: const Icon(Icons.search),
                    ),
                    IconButton(
                      tooltip: 'Show all tasks',
                      onPressed: () {
                        filterController.clear();
                        reload();
                      },
                      icon: const Icon(Icons.clear),
                    ),
                  ],
                ),
              Align(
                alignment: Alignment.centerRight,
                child: FilledButton.icon(
                  onPressed: createTask,
                  icon: const Icon(Icons.add),
                  label: const Text('New task'),
                ),
              ),
            ],
          ),
        ),
        Expanded(
          child: FutureBuilder(
            future: future,
            builder: (context, snapshot) {
              if (snapshot.connectionState == ConnectionState.waiting) {
                return const Center(child: CircularProgressIndicator());
              }
              if (snapshot.hasError) {
                return ErrorView(message: snapshot.error.toString());
              }

              final tasks = asItems(snapshot.data);
              if (tasks.isEmpty) {
                return const EmptyView(message: 'No tasks found.');
              }

              return ListView(
                padding: const EdgeInsets.fromLTRB(22, 0, 22, 22),
                children: tasks.map((task) {
                  final completed = task['is_completed'] == true;
                  return Card(
                    child: ListTile(
                      leading: Checkbox(
                        value: completed,
                        onChanged: (_) =>
                            updateTask(task, completed ? 'reopen' : 'complete'),
                      ),
                      title: Text(
                        task['title']?.toString() ?? 'Task',
                        style: TextStyle(
                          decoration: completed
                              ? TextDecoration.lineThrough
                              : null,
                        ),
                      ),
                      subtitle: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          if (task['description'] != null)
                            Text(task['description'].toString()),
                          if (widget.isAdmin)
                            Text('User ID: ${task['user_id']}'),
                          Text(completed ? 'Completed' : 'Pending'),
                        ],
                      ),
                      trailing: IconButton(
                        tooltip: 'Delete task',
                        icon: const Icon(Icons.delete_outline),
                        onPressed: () => updateTask(task, 'delete'),
                      ),
                    ),
                  );
                }).toList(),
              );
            },
          ),
        ),
      ],
    );
  }
}

class ParentAccountPage extends StatefulWidget {
  final Map<String, dynamic> user;
  final VoidCallback onLogout;

  const ParentAccountPage({
    super.key,
    required this.user,
    required this.onLogout,
  });

  @override
  State<ParentAccountPage> createState() => _ParentAccountPageState();
}

class _ParentAccountPageState extends State<ParentAccountPage> {
  final formKey = GlobalKey<FormState>();
  final nameController = TextEditingController();
  final phoneController = TextEditingController();

  bool loading = true;
  bool saving = false;
  bool profileExists = false;
  String? error;

  @override
  void initState() {
    super.initState();
    loadProfile();
  }

  Future<void> loadProfile() async {
    setState(() {
      loading = true;
      error = null;
    });

    try {
      final result = await Api.instance.get('/profiles/parent/me');

      nameController.text = result['name']?.toString() ?? '';
      phoneController.text = result['phone']?.toString() ?? '';
      profileExists = true;
    } catch (e) {
      if (e is DioException && e.response?.statusCode == 404) {
        profileExists = false;
        nameController.text = widget.user['full_name']?.toString() ?? '';
        phoneController.clear();
      } else {
        error = Api.instance.messageFrom(e);
      }
    }

    if (mounted) {
      setState(() => loading = false);
    }
  }

  Future<void> saveProfile() async {
    if (!formKey.currentState!.validate() || saving) return;

    setState(() => saving = true);

    try {
      final data = {
        'name': nameController.text.trim(),
        'phone': phoneController.text.trim().isEmpty
            ? null
            : phoneController.text.trim(),
      };

      if (profileExists) {
        await Api.instance.patch('/profiles/parent/me', data: data);
      } else {
        await Api.instance.post('/profiles/parent', data: data);
      }

      if (!mounted) return;

      setState(() {
        profileExists = true;
        error = null;
      });

      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Parent profile saved successfully.')),
      );
    } catch (e) {
      if (!mounted) return;

      ScaffoldMessenger.of(context)
          .showSnackBar(SnackBar(content: Text(Api.instance.messageFrom(e))));
    } finally {
      if (mounted) setState(() => saving = false);
    }
  }

  @override
  void dispose() {
    nameController.dispose();
    phoneController.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    if (loading) {
      return const Center(child: CircularProgressIndicator());
    }

    if (error != null) {
      return ErrorView(message: error!);
    }

    return ListView(
      padding: const EdgeInsets.all(24),
      children: [
        const Text(
          'Parent account',
          style: TextStyle(
            fontSize: 26,
            fontWeight: FontWeight.bold,
            color: ink,
          ),
        ),
        const SizedBox(height: 8),
        Text(
          profileExists
              ? 'View and update your parent profile.'
              : 'Create your parent profile to manage linked children.',
        ),
        const SizedBox(height: 20),
        Card(
          child: Padding(
            padding: const EdgeInsets.all(18),
            child: Form(
              key: formKey,
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  TextFormField(
                    controller: nameController,
                    maxLength: 150,
                    decoration: const InputDecoration(
                      labelText: 'Full name',
                      prefixIcon: Icon(Icons.person_outline),
                    ),
                    validator: (value) {
                      if (value == null || value.trim().isEmpty) {
                        return 'Name is required.';
                      }
                      if (value.trim().length > 150) {
                        return 'Name must not exceed 150 characters.';
                      }
                      return null;
                    },
                  ),
                  const SizedBox(height: 12),
                  TextFormField(
                    controller: phoneController,
                    maxLength: 30,
                    keyboardType: TextInputType.phone,
                    decoration: const InputDecoration(
                      labelText: 'Phone number (optional)',
                      prefixIcon: Icon(Icons.phone_outlined),
                    ),
                    validator: (value) {
                      if ((value?.trim().length ?? 0) > 30) {
                        return 'Phone must not exceed 30 characters.';
                      }
                      return null;
                    },
                  ),
                  const SizedBox(height: 12),
                  FilledButton.icon(
                    onPressed: saving ? null : saveProfile,
                    icon: saving
                        ? const SizedBox(
                            width: 18,
                            height: 18,
                            child: CircularProgressIndicator(strokeWidth: 2),
                          )
                        : const Icon(Icons.save_outlined),
                    label: Text(
                      saving
                          ? 'Saving...'
                          : profileExists
                          ? 'Update profile'
                          : 'Create profile',
                    ),
                  ),
                ],
              ),
            ),
          ),
        ),
        Card(
          child: ListTile(
            leading: const Icon(Icons.email_outlined),
            title: const Text('Email'),
            subtitle: Text(widget.user['email']?.toString() ?? ''),
          ),
        ),
        Card(
          child: ListTile(
            leading: const Icon(Icons.verified_user_outlined),
            title: const Text('Account role'),
            subtitle: const Text('Parent'),
          ),
        ),
        const SizedBox(height: 18),
        OutlinedButton.icon(
          onPressed: () async {
            await Api.instance.logout();
            widget.onLogout();
          },
          icon: const Icon(Icons.logout),
          label: const Text('Sign out'),
        ),
      ],
    );
  }
}

class AccountPage extends StatelessWidget {
  final Map<String, dynamic> user;
  final VoidCallback onLogout;
  const AccountPage({super.key, required this.user, required this.onLogout});

  @override
  Widget build(BuildContext context) {
    return ListView(
      padding: const EdgeInsets.all(24),
      children: [
        const Text(
          'Account',
          style: TextStyle(
            fontSize: 26,
            fontWeight: FontWeight.bold,
            color: ink,
          ),
        ),
        const SizedBox(height: 20),
        Card(
          child: ListTile(
            leading: const CircleAvatar(child: Icon(Icons.person)),
            title: Text(user['full_name']?.toString() ?? ''),
            subtitle: Text(user['email']?.toString() ?? ''),
          ),
        ),
        Card(
          child: ListTile(
            leading: const Icon(Icons.verified_user_outlined),
            title: const Text('Account role'),
            subtitle: Text(user['role']?.toString() ?? ''),
          ),
        ),
        if (user['role']?.toString().toLowerCase() == 'student')
          Card(
            child: ListTile(
              leading: const Icon(Icons.school_outlined),
              title: const Text('Student profile and parent invite'),
              trailing: const Icon(Icons.chevron_right),
              onTap: () => Navigator.of(context).push(
                MaterialPageRoute(builder: (_) => const StudentProfileScreen()),
              ),
            ),
          ),
        const SizedBox(height: 18),
        OutlinedButton.icon(
          onPressed: () async {
            await Api.instance.logout();
            onLogout();
          },
          icon: const Icon(Icons.logout),
          label: const Text('Sign out'),
        ),
      ],
    );
  }
}

class CurriculumScreen extends StatefulWidget {
  final int userId;
  const CurriculumScreen({super.key, required this.userId});
  @override
  State<CurriculumScreen> createState() => _CurriculumScreenState();
}

class _CurriculumScreenState extends State<CurriculumScreen> {
  List<Map<String, dynamic>> grades = [];
  bool loading = true;
  String? error;

  @override
  void initState() {
    super.initState();
    load();
  }

  Future<void> load() async {
    try {
      final result = await Api.instance.get('/curriculum/grades');
      grades = asItems(result);
    } catch (e) {
      error = e.toString();
    }
    if (mounted) setState(() => loading = false);
  }

  @override
  Widget build(BuildContext context) => ContentList(
    title: 'Your curriculum',
    subtitle: 'Choose your grade to explore your books.',
    loading: loading,
    error: error,
    items: grades,
    icon: Icons.school_outlined,
    label: (e) => e['name']?.toString() ?? 'Grade',
    onTap: (e) => Navigator.push(
      context,
      MaterialPageRoute(builder: (_) => SubjectsScreen(grade: e)),
    ),
  );
}

class SubjectsScreen extends StatelessWidget {
  final Map<String, dynamic> grade;
  const SubjectsScreen({super.key, required this.grade});

  @override
  Widget build(BuildContext context) => ApiListScreen(
    title: grade['name']?.toString() ?? 'Subjects',
    path: '/curriculum/grades/${grade['id']}/subjects',
    label: (e) => e['name']?.toString() ?? 'Subject',
    icon: Icons.science_outlined,
    onTap: (e) => Navigator.push(
      context,
      MaterialPageRoute(builder: (_) => BooksScreen(subject: e)),
    ),
  );
}

class BooksScreen extends StatelessWidget {
  final Map<String, dynamic> subject;
  const BooksScreen({super.key, required this.subject});

  @override
  Widget build(BuildContext context) => ApiListScreen(
    title: subject['name']?.toString() ?? 'Books',
    path: '/curriculum/subjects/${subject['id']}/books',
    label: (e) => e['title']?.toString() ?? 'Book',
    description: (e) => e['description']?.toString() ?? '',
    icon: Icons.menu_book_outlined,
    onTap: (e) => Navigator.push(
      context,
      MaterialPageRoute(builder: (_) => ChaptersScreen(book: e)),
    ),
  );
}

class ChaptersScreen extends StatelessWidget {
  final Map<String, dynamic> book;
  const ChaptersScreen({super.key, required this.book});

  @override
  Widget build(BuildContext context) => ApiListScreen(
    title: book['title']?.toString() ?? 'Chapters',
    path: '/curriculum/books/${book['id']}/chapters',
    label: (e) => 'Chapter ${e['chapter_no']}: ${e['title']}',
    icon: Icons.library_books_outlined,
    onTap: (e) => Navigator.push(
      context,
      MaterialPageRoute(
        builder: (_) => PagesScreen(book: book, chapter: e),
      ),
    ),
  );
}

class PagesScreen extends StatelessWidget {
  final Map<String, dynamic> book;
  final Map<String, dynamic> chapter;
  const PagesScreen({super.key, required this.book, required this.chapter});

  @override
  Widget build(BuildContext context) => ApiListScreen(
    title: chapter['title']?.toString() ?? 'Pages',
    path: '/curriculum/chapters/${chapter['id']}/pages',
    label: (e) => 'Page ${e['page_no']}',
    description: (e) => (e['text']?.toString() ?? '').replaceAll('\n', ' '),
    icon: Icons.article_outlined,
    onTap: (e) => Navigator.push(
      context,
      MaterialPageRoute(
        builder: (_) => ReaderScreen(book: book, chapter: chapter, page: e),
      ),
    ),
  );
}

class ApiListScreen extends StatelessWidget {
  final String title, path;
  final String Function(Map<String, dynamic>) label;
  final String Function(Map<String, dynamic>)? description;
  final IconData icon;
  final ValueChanged<Map<String, dynamic>> onTap;

  const ApiListScreen({
    super.key,
    required this.title,
    required this.path,
    required this.label,
    required this.icon,
    required this.onTap,
    this.description,
  });

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(),
    body: FutureBuilder(
      future: Api.instance.get(path),
      builder: (context, snapshot) {
        if (snapshot.connectionState == ConnectionState.waiting) {
          return const Center(child: CircularProgressIndicator());
        }
        if (snapshot.hasError)
          return ErrorView(message: snapshot.error.toString());
        final items = asItems(snapshot.data);
        if (items.isEmpty)
          return const EmptyView(message: 'No content available yet.');
        return ListView(
          padding: const EdgeInsets.all(22),
          children: [
            Text(
              title,
              style: const TextStyle(
                fontSize: 26,
                fontWeight: FontWeight.bold,
                color: ink,
              ),
            ),
            const SizedBox(height: 16),
            ...items.map(
              (e) => Card(
                child: ListTile(
                  leading: CircleAvatar(
                    backgroundColor: const Color(0xFFEEE9F8),
                    child: Icon(icon, color: purple),
                  ),
                  title: Text(label(e)),
                  subtitle: description == null
                      ? null
                      : Text(
                          description!(e),
                          maxLines: 2,
                          overflow: TextOverflow.ellipsis,
                        ),
                  trailing: const Icon(Icons.chevron_right),
                  onTap: () => onTap(e),
                ),
              ),
            ),
          ],
        );
      },
    ),
  );
}

class ContentList extends StatelessWidget {
  final String title, subtitle;
  final bool loading;
  final String? error;
  final List<Map<String, dynamic>> items;
  final IconData icon;
  final String Function(Map<String, dynamic>) label;
  final ValueChanged<Map<String, dynamic>> onTap;

  const ContentList({
    super.key,
    required this.title,
    required this.subtitle,
    required this.loading,
    required this.error,
    required this.items,
    required this.icon,
    required this.label,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    if (loading) return const Center(child: CircularProgressIndicator());
    if (error != null) return ErrorView(message: error!);
    return ListView(
      padding: const EdgeInsets.all(22),
      children: [
        Text(
          title,
          style: const TextStyle(
            fontSize: 27,
            fontWeight: FontWeight.bold,
            color: ink,
          ),
        ),
        const SizedBox(height: 6),
        Text(subtitle, style: const TextStyle(color: Colors.black54)),
        const SizedBox(height: 18),
        if (items.isEmpty) const EmptyView(message: 'No grades are available.'),
        ...items.map(
          (e) => Card(
            child: ListTile(
              leading: CircleAvatar(
                backgroundColor: const Color(0xFFEEE9F8),
                child: Icon(icon, color: purple),
              ),
              title: Text(label(e)),
              trailing: const Icon(Icons.chevron_right),
              onTap: () => onTap(e),
            ),
          ),
        ),
      ],
    );
  }
}

class ReaderScreen extends StatefulWidget {
  final Map<String, dynamic> book, chapter, page;
  const ReaderScreen({
    super.key,
    required this.book,
    required this.chapter,
    required this.page,
  });
  @override
  State<ReaderScreen> createState() => _ReaderScreenState();
}

class _ReaderScreenState extends State<ReaderScreen>
    with WidgetsBindingObserver {
  Timer? timer;
  int elapsed = 0;
  bool saving = false;
  bool savePending = false;
  bool foreground = true;
  late int pageNo;

  int savedAt = 0;
  int? base;
  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    pageNo = (widget.page['page_no'] as num?)?.toInt() ?? 1;
    // Count real foreground reading time, not taps or rebuilds.
    timer = Timer.periodic(const Duration(seconds: 1), (_) {
      if (!mounted || !foreground) return;
      elapsed++;
      if (elapsed - savedAt >= 30) save();
    });
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed) {
      foreground = true;
    } else if (state == AppLifecycleState.inactive ||
        state == AppLifecycleState.paused ||
        state == AppLifecycleState.detached) {
      foreground = false;
      save();
    }
  }

  Future<void> save() async {
    if (elapsed == savedAt) return;

    if (saving) {
      savePending = true;
      return;
    }

    saving = true;

    try {
      do {
        savePending = false;
        final mark = elapsed;
        final path = '/reading-progress/${widget.book['id']}';

        if (base == null) {
          try {
            final old = await Api.instance.get(path);
            base = (old['time_spent_seconds'] as num?)?.toInt() ?? 0;
          } on DioException catch (e) {
            if (e.response?.statusCode != 404) rethrow;
            base = 0;
          }
        }

        final total = base! + mark;

        await Api.instance.put(
          path,
          data: {
            'page_no': pageNo,
            'time_spent_seconds': total > 86400 ? 86400 : total,
          },
        );

        savedAt = mark;
      } while (savePending);
    } catch (_) {
      // Failed saves are retried by the next timer or lifecycle save.
    } finally {
      saving = false;

      // Preserve a save requested while the previous request was running.
      if (savePending && elapsed != savedAt) {
        savePending = false;
        unawaited(save());
      }
    }
  }

  @override
  void dispose() {
    timer?.cancel();
    WidgetsBinding.instance.removeObserver(this);
    unawaited(save());
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: Text('Page $pageNo'),
        actions: [
          IconButton(
            tooltip: 'Bookmark this page',
            icon: const Icon(Icons.bookmark_add_outlined),
            onPressed: () async {
              try {
                await Api.instance.post(
                  '/bookmarks',
                  data: {'book_id': widget.book['id'], 'page_no': pageNo},
                );
                if (mounted)
                  ScaffoldMessenger.of(context).showSnackBar(
                    const SnackBar(content: Text('Page bookmarked')),
                  );
              } catch (e) {
                if (mounted)
                  ScaffoldMessenger.of(context).showSnackBar(
                    SnackBar(content: Text('Bookmark failed: $e')),
                  );
              }
            },
          ),
        ],
      ),
      body: ListView(
        padding: const EdgeInsets.all(24),
        children: [
          Text(
            widget.book['title']?.toString() ?? '',
            style: const TextStyle(color: purple, fontWeight: FontWeight.w600),
          ),
          const SizedBox(height: 8),
          Text(
            widget.chapter['title']?.toString() ?? '',
            style: const TextStyle(
              fontSize: 24,
              fontWeight: FontWeight.bold,
              color: ink,
            ),
          ),
          const SizedBox(height: 20),
          if (widget.page['image_url'] != null)
            ClipRRect(
              borderRadius: BorderRadius.circular(16),
              child: Image.network(
                widget.page['image_url'].toString(),
                fit: BoxFit.contain,
                errorBuilder: (_, __, ___) => const SizedBox.shrink(),
              ),
            ),
          const SizedBox(height: 20),
          SelectableText(
            widget.page['text']?.toString() ??
                'No text is available on this page.',
            style: const TextStyle(fontSize: 18, height: 1.8, color: ink),
          ),
          const SizedBox(height: 24),
          FilledButton.icon(
            onPressed: () => Navigator.push(
              context,
              MaterialPageRoute(
                builder: (_) => Scaffold(
                  appBar: AppBar(),
                  body: TutorScreen(
                    pageContext: {
                      'book_title': String.fromCharCodes(
                        '${widget.book['title'] ?? ''}'.runes.take(200),
                      ),
                      'chapter_title': String.fromCharCodes(
                        '${widget.chapter['title'] ?? ''}'.runes.take(200),
                      ),
                      'page_no': pageNo,
                      'text': String.fromCharCodes(
                        '${widget.page['text'] ?? ''}'.runes.take(6000),
                      ),
                    },
                  ),
                ),
              ),
            ),
            icon: const Icon(Icons.smart_toy_outlined),
            label: const Text('Ask your tutor about this page'),
          ),
        ],
      ),
    );
  }
}

class BookmarksScreen extends StatefulWidget {
  const BookmarksScreen({super.key});
  @override
  State<BookmarksScreen> createState() => _BookmarksScreenState();
}

class _BookmarksScreenState extends State<BookmarksScreen> {
  late Future<dynamic> future = Api.instance.get('/bookmarks');

  void reload() => setState(() => future = Api.instance.get('/bookmarks'));

  @override
  Widget build(BuildContext context) => FutureBuilder(
    future: future,
    builder: (context, snapshot) {
      if (snapshot.connectionState == ConnectionState.waiting) {
        return const Center(child: CircularProgressIndicator());
      }
      if (snapshot.hasError)
        return ErrorView(message: snapshot.error.toString());
      final items = asItems(snapshot.data);
      return ListView(
        padding: const EdgeInsets.all(22),
        children: [
          const Text(
            'Saved pages',
            style: TextStyle(
              fontSize: 27,
              fontWeight: FontWeight.bold,
              color: ink,
            ),
          ),
          const SizedBox(height: 14),
          if (items.isEmpty)
            const EmptyView(message: 'Your bookmarks will appear here.'),
          ...items.map(
            (e) => Card(
              child: ListTile(
                leading: const Icon(Icons.bookmark, color: purple),
                title: Text('Page ${e['page_no']}'),
                subtitle: Text('Book ${e['book_id']}'),
                trailing: IconButton(
                  icon: const Icon(Icons.delete_outline),
                  onPressed: () async {
                    await Api.instance.delete('/bookmarks/${e['id']}');
                    reload();
                  },
                ),
              ),
            ),
          ),
        ],
      );
    },
  );
}

class TutorScreen extends StatefulWidget {
  final Map<String, dynamic>? pageContext;
  const TutorScreen({super.key, this.pageContext});
  @override
  State<TutorScreen> createState() => _TutorScreenState();
}

class _TutorScreenState extends State<TutorScreen> {
  final message = TextEditingController();
  final audio = AudioPlayer();
  List<Map<String, dynamic>> avatars = [];
  List<Map<String, dynamic>> messages = [];
  Map<String, dynamic>? avatar;
  String? sessionId;
  String language = 'English';
  String gesture = 'listening';
  String? error;
  bool loading = true, sending = false, speaking = false;
  String activeViseme = 'rest';
  List<Map<String, dynamic>> visemes = [];
  StreamSubscription<Duration>? positionSub;

  @override
  void initState() {
    super.initState();
    loadAvatars();
    positionSub = audio.onPositionChanged.listen((position) {
      if (!mounted) return;
      setState(() => activeViseme = _visemeAt(position.inMilliseconds));
    });
  }

  Future<void> loadAvatars() async {
    try {
      avatars = asItems(await Api.instance.get('/ai-tutor/avatars'));
      if (avatars.isNotEmpty) avatar = avatars.first;
    } catch (e) {
      error = Api.instance.messageFrom(e);
    }
    if (mounted) setState(() => loading = false);
  }

  Future<void> startSession() async {
    if (avatar == null) return;
    try {
      final result = await Api.instance.post(
        '/ai-tutor/sessions',
        data: {'avatar_id': avatar!['id'], 'language': language},
      );
      sessionId = result['id'].toString();
      messages = asItems(
        await Api.instance.get('/ai-tutor/sessions/$sessionId/messages'),
      );
      setState(() {});
    } catch (e) {
      setState(() => error = Api.instance.messageFrom(e));
    }
  }

  Future<void> openHistory() async {
    try {
      final sessions = asItems(
        await Api.instance.get(
          '/ai-tutor/sessions',
          query: {'limit': 50, 'offset': 0},
        ),
      );
      if (!mounted) return;
      final picked = await showModalBottomSheet<Map<String, dynamic>>(
        context: context,
        builder: (sheet) => ListView(
          children: [
            if (sessions.isEmpty)
              const ListTile(title: Text('No earlier sessions.')),
            for (final item in sessions)
              ListTile(
                title: Text('${item['avatar_name']} · ${item['language']}'),
                subtitle: Text(
                  '${DateTime.tryParse('${item['started_at']}')?.toLocal() ?? ''}',
                ),
                onTap: () => Navigator.pop(sheet, item),
              ),
          ],
        ),
      );
      if (picked == null || sending) return;
      final history = asItems(
        await Api.instance.get('/ai-tutor/sessions/${picked['id']}/messages'),
      );
      if (!mounted) return;
      setState(() {
        sessionId = picked['id'].toString();
        language = picked['language'].toString();
        for (final a in avatars) {
          if (a['id'] == picked['avatar_id']) avatar = a;
        }
        messages = history;
        error = null;
      });
    } catch (e) {
      if (mounted) setState(() => error = Api.instance.messageFrom(e));
    }
  }

  Future<void> send() async {
    final text = message.text.trim();
    if (text.isEmpty || sending) return;
    if (sessionId == null) await startSession();
    if (sessionId == null) return;

    setState(() {
      sending = true;
      error = null;
      messages.add({'role': 'user', 'content': text});
      message.clear();
      gesture = 'thinking';
    });

    try {
      final result = await Api.instance.post(
        '/ai-tutor/sessions/$sessionId/chat',
        data: {
          'message': text,
          if (widget.pageContext != null) 'page_context': widget.pageContext,
        },
      );
      messages.add({'role': 'assistant', 'content': result['answer'] ?? ''});
      gesture =
          result['emotion']?.toString() ??
          result['gesture']?['name']?.toString() ??
          'smile';

      final messageId = result['message_id'];
      if (messageId != null) {
        unawaited(playSpeech(messageId.toString()));
      }
    } catch (e) {
      error = Api.instance.messageFrom(e);
      // Keep the unsent question so it can be retried.
      if (messages.isNotEmpty && messages.last['role'] == 'user') {
        messages.removeLast();
        message.text = text;
      }
      gesture = 'worry';
    } finally {
      if (mounted)
        setState(() {
          sending = false;
        });
    }
  }

  Future<void> playSpeech(String messageId) async {
    try {
      final result = await Api.instance.post(
        '/ai-tutor/sessions/$sessionId/messages/$messageId/speech',
      );
      final bytes = base64Decode(result['audio_base64'].toString());
      visemes = (result['visemes'] as List? ?? [])
          .whereType<Map>()
          .map((item) => Map<String, dynamic>.from(item))
          .toList();
      setState(() {
        speaking = true;
        activeViseme = 'rest';
      });
      await audio.play(
        BytesSource(
          bytes,
          mimeType: result['audio_mime']?.toString() ?? 'audio/wav',
        ),
      );
      await audio.onPlayerComplete.first;
      if (mounted)
        setState(() {
          speaking = false;
          activeViseme = 'rest';
        });
    } catch (_) {
      if (mounted) {
        setState(() {
          speaking = false;
          activeViseme = 'rest';
        });
      }
    }
  }

  @override
  void dispose() {
    positionSub?.cancel();
    audio.dispose();
    message.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    if (loading) return const Center(child: CircularProgressIndicator());
    if (error != null && avatars.isEmpty) return ErrorView(message: error!);
    if (avatars.isEmpty)
      return const EmptyView(message: 'No active tutor avatars are available.');

    final rtl = language == 'Urdu';
    return Column(
      children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(18, 12, 18, 8),
          child: Row(
            children: [
              Expanded(
                child: DropdownButtonFormField<String>(
                  value: language,
                  decoration: const InputDecoration(labelText: 'Language'),
                  items: const [
                    DropdownMenuItem(value: 'English', child: Text('English')),
                    DropdownMenuItem(value: 'Urdu', child: Text('اردو')),
                  ],
                  onChanged: sending
                      ? null
                      : (v) {
                          if (v != null)
                            setState(() {
                              language = v;
                              sessionId = null;
                              messages.clear();
                            });
                        },
                ),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: DropdownButtonFormField<Map<String, dynamic>>(
                  value: avatar,
                  decoration: const InputDecoration(labelText: 'Tutor'),
                  items: avatars
                      .map(
                        (a) => DropdownMenuItem(
                          value: a,
                          child: Text(a['name']?.toString() ?? 'Tutor'),
                        ),
                      )
                      .toList(),
                  onChanged: sending
                      ? null
                      : (v) => setState(() {
                          avatar = v;
                          sessionId = null;
                          messages.clear();
                        }),
                ),
              ),
            ],
          ),
        ),
        Card(
          margin: const EdgeInsets.symmetric(horizontal: 18, vertical: 6),
          child: Padding(
            padding: const EdgeInsets.all(12),
            child: Column(
              children: [
                AvatarStage(
                  avatar: avatar!,
                  gesture: gesture,
                  speaking: speaking,
                  viseme: activeViseme,
                  gestureIcon: _gestureIcon(gesture),
                ),
                const SizedBox(height: 8),
                Text('${avatar?['name'] ?? 'Tutor'} · $gesture'),
                if (speaking)
                  const Text('Speaking…', style: TextStyle(color: purple)),
              ],
            ),
          ),
        ),
        TextButton.icon(
          onPressed: sending ? null : openHistory,
          icon: const Icon(Icons.history),
          label: const Text('Past sessions'),
        ),
        if (error != null)
          Padding(
            padding: const EdgeInsets.symmetric(horizontal: 18, vertical: 4),
            child: Text(error!, style: const TextStyle(color: Colors.red)),
          ),
        Expanded(
          child: ListView.builder(
            padding: const EdgeInsets.all(16),
            itemCount: messages.length,
            itemBuilder: (context, index) {
              final item = messages[index];
              final isUser = item['role'] == 'user';
              return Align(
                alignment: isUser
                    ? Alignment.centerRight
                    : Alignment.centerLeft,
                child: Container(
                  constraints: const BoxConstraints(maxWidth: 620),
                  margin: const EdgeInsets.symmetric(vertical: 5),
                  padding: const EdgeInsets.all(14),
                  decoration: BoxDecoration(
                    color: isUser ? const Color(0xFFEEE9F8) : Colors.white,
                    borderRadius: BorderRadius.circular(16),
                  ),
                  child: Directionality(
                    textDirection: rtl ? TextDirection.rtl : TextDirection.ltr,
                    child: Text(item['content']?.toString() ?? ''),
                  ),
                ),
              );
            },
          ),
        ),
        if (sending) const LinearProgressIndicator(),
        Padding(
          padding: const EdgeInsets.fromLTRB(12, 8, 12, 14),
          child: Row(
            children: [
              Expanded(
                child: TextField(
                  controller: message,
                  minLines: 1,
                  maxLines: 4,
                  textDirection: rtl ? TextDirection.rtl : TextDirection.ltr,
                  decoration: InputDecoration(
                    hintText: rtl ? 'اپنا سوال لکھیں…' : 'Ask your tutor…',
                  ),
                  onSubmitted: (_) => send(),
                ),
              ),
              const SizedBox(width: 8),
              IconButton.filled(
                onPressed: sending ? null : send,
                icon: const Icon(Icons.send),
              ),
            ],
          ),
        ),
      ],
    );
  }

  String _visemeAt(int milliseconds) {
    String current = 'rest';
    for (final item in visemes) {
      final rawStart =
          item['start_ms'] ??
          item['time_ms'] ??
          item['timestamp_ms'] ??
          item['offset_ms'] ??
          item['start'] ??
          0;
      final start = rawStart is num
          ? rawStart.toInt()
          : int.tryParse(rawStart.toString()) ?? 0;
      if (start > milliseconds) break;
      current =
          (item['viseme'] ??
                  item['phoneme'] ??
                  item['shape'] ??
                  item['value'] ??
                  'rest')
              .toString()
              .toLowerCase();
    }
    return current;
  }

  IconData _gestureIcon(String name) {
    switch (name) {
      case 'smile':
        return Icons.sentiment_satisfied_alt;
      case 'worry':
        return Icons.sentiment_dissatisfied;
      case 'angry':
        return Icons.sentiment_very_dissatisfied;
      case 'thinking':
        return Icons.psychology;
      case 'listening':
        return Icons.hearing;
      default:
        return Icons.face;
    }
  }
}

class AvatarStage extends StatelessWidget {
  final Map<String, dynamic> avatar;
  final String gesture;
  final bool speaking;
  final String viseme;
  final IconData gestureIcon;

  const AvatarStage({
    super.key,
    required this.avatar,
    required this.gesture,
    required this.speaking,
    required this.viseme,
    required this.gestureIcon,
  });

  @override
  Widget build(BuildContext context) {
    final gestureImages = avatar['gesture_images'] ?? avatar['gestures'];
    final gestureImage = gestureImages is Map
        ? gestureImages[gesture]?.toString()
        : null;
    final imageUrl =
        (gestureImage?.isNotEmpty == true
            ? gestureImage
            : avatar['image_url']?.toString()) ??
        '';
    final anchor = avatar['mouth_anchor'];
    final mouth = _mouthSize(viseme);
    return SizedBox(
      width: 240,
      height: 190,
      child: Stack(
        alignment: Alignment.center,
        children: [
          if (imageUrl.isNotEmpty)
            Positioned.fill(
              child: Image.network(
                imageUrl,
                fit: BoxFit.contain,
                errorBuilder: (_, __, ___) => _fallbackFace(),
              ),
            )
          else
            _fallbackFace(),
          if (speaking) _positionedMouth(anchor, mouth),
          if (!speaking)
            Positioned(
              bottom: 3,
              child: Icon(gestureIcon, color: purple, size: 24),
            ),
        ],
      ),
    );
  }

  Widget _fallbackFace() => Container(
    width: 112,
    height: 112,
    decoration: const BoxDecoration(
      color: Color(0xFFEEE9F8),
      shape: BoxShape.circle,
    ),
    child: const Icon(Icons.face_rounded, size: 76, color: purple),
  );

  Widget _positionedMouth(dynamic anchor, double mouthHeight) {
    double x = 0.5, y = 0.70, width = 0.16;
    if (anchor is Map) {
      x = (anchor['x'] as num?)?.toDouble() ?? x;
      y = (anchor['y'] as num?)?.toDouble() ?? y;
      width = (anchor['width'] as num?)?.toDouble() ?? width;
    }
    // Anchor coordinates are normalized against the avatar image bounds.
    return Positioned(
      left: (x * 240) - (width * 240 / 2),
      top: (y * 190) - (mouthHeight / 2),
      child: AnimatedContainer(
        duration: const Duration(milliseconds: 55),
        width: (width * 240).clamp(12.0, 72.0).toDouble(),
        height: mouthHeight,
        decoration: BoxDecoration(
          color: const Color(0xFF542D3B),
          borderRadius: BorderRadius.circular(20),
          border: Border.all(color: const Color(0xFF321C29), width: 1),
        ),
      ),
    );
  }

  double _mouthSize(String value) {
    final shape = value.toUpperCase();
    if (shape == 'REST' || shape == 'SIL' || shape == 'CLOSED') return 3;
    if (shape.contains('A') || shape.contains('AA') || shape.contains('O')) {
      return 20;
    }
    if (shape.contains('E') || shape.contains('I') || shape.contains('FV')) {
      return 8;
    }
    if (shape.contains('MBP') || shape.contains('P') || shape.contains('B')) {
      return 3;
    }
    return 12;
  }
}

class ParentCurriculumScreen extends StatefulWidget {
  const ParentCurriculumScreen({super.key});

  @override
  State<ParentCurriculumScreen> createState() => _ParentCurriculumScreenState();
}

class _ParentCurriculumScreenState extends State<ParentCurriculumScreen> {
  late Future<dynamic> childrenFuture;
  Future<dynamic>? gradesFuture;
  List<Map<String, dynamic>> children = [];
  int? selectedChildId;

  @override
  void initState() {
    super.initState();
    childrenFuture = loadChildren();
  }

  Future<dynamic> loadChildren() async {
    final result = await Api.instance.get('/family/children');
    children = asItems(result);

    if (children.isNotEmpty) {
      selectedChildId = int.tryParse(children.first['user_id'].toString());
      if (selectedChildId != null) {
        gradesFuture = loadGrades(selectedChildId!);
      }
    }

    return result;
  }

  Future<dynamic> loadGrades(int studentId) {
    return Api.instance.get(
      '/curriculum/grades',
      query: {'student_id': studentId},
    );
  }

  void selectChild(int? studentId) {
    if (studentId == null) return;
    setState(() {
      selectedChildId = studentId;
      gradesFuture = loadGrades(studentId);
    });
  }

  @override
  Widget build(BuildContext context) {
    return FutureBuilder(
      future: childrenFuture,
      builder: (context, snapshot) {
        if (snapshot.connectionState == ConnectionState.waiting) {
          return const Center(child: CircularProgressIndicator());
        }
        if (snapshot.hasError) {
          return ErrorView(message: Api.instance.messageFrom(snapshot.error!));
        }
        if (children.isEmpty) {
          return const EmptyView(
            message: 'Link a child before viewing their curriculum.',
          );
        }

        return ListView(
          padding: const EdgeInsets.all(22),
          children: [
            const Text(
              'Child curriculum',
              style: TextStyle(
                fontSize: 27,
                fontWeight: FontWeight.bold,
                color: ink,
              ),
            ),
            const SizedBox(height: 8),
            const Text('Select a child to explore their assigned curriculum.'),
            const SizedBox(height: 18),
            DropdownButtonFormField<int>(
              value: selectedChildId,
              decoration: const InputDecoration(
                labelText: 'Select child',
                prefixIcon: Icon(Icons.person_outline),
              ),
              items: children
                  .map((child) {
                    final id = int.tryParse(child['user_id'].toString());
                    return DropdownMenuItem<int>(
                      value: id,
                      child: Text(child['name']?.toString() ?? 'Student'),
                    );
                  })
                  .where((item) => item.value != null)
                  .toList(),
              onChanged: selectChild,
            ),
            const SizedBox(height: 20),
            if (gradesFuture != null)
              FutureBuilder(
                future: gradesFuture,
                builder: (context, gradeSnapshot) {
                  if (gradeSnapshot.connectionState ==
                      ConnectionState.waiting) {
                    return const Center(child: CircularProgressIndicator());
                  }
                  if (gradeSnapshot.hasError) {
                    return ErrorView(
                      message: Api.instance.messageFrom(gradeSnapshot.error!),
                    );
                  }

                  final grades = asItems(gradeSnapshot.data);
                  if (grades.isEmpty) {
                    return const EmptyView(
                      message: 'No grade is assigned to this child.',
                    );
                  }

                  return Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: grades.map((grade) {
                      return Card(
                        child: ListTile(
                          leading: const CircleAvatar(
                            child: Icon(Icons.school_outlined),
                          ),
                          title: Text(grade['name']?.toString() ?? 'Grade'),
                          subtitle: const Text('View subjects and books'),
                          trailing: const Icon(Icons.chevron_right),
                          onTap: () {
                            Navigator.push(
                              context,
                              MaterialPageRoute(
                                builder: (_) => ParentCurriculumListScreen(
                                  title:
                                      grade['name']?.toString() ?? 'Subjects',
                                  path:
                                      '/curriculum/grades/${grade['id']}/subjects',
                                  studentId: selectedChildId!,
                                  label: (item) =>
                                      item['name']?.toString() ?? 'Subject',
                                  icon: Icons.science_outlined,
                                  onTap: (item) {
                                    Navigator.push(
                                      context,
                                      MaterialPageRoute(
                                        builder: (_) => ParentCurriculumListScreen(
                                          title:
                                              item['name']?.toString() ??
                                              'Books',
                                          path:
                                              '/curriculum/subjects/${item['id']}/books',
                                          studentId: selectedChildId!,
                                          label: (book) =>
                                              book['title']?.toString() ??
                                              'Book',
                                          description: (book) =>
                                              book['description']?.toString() ??
                                              '',
                                          icon: Icons.menu_book_outlined,
                                          onTap: (book) {
                                            Navigator.push(
                                              context,
                                              MaterialPageRoute(
                                                builder: (_) => ParentCurriculumListScreen(
                                                  title:
                                                      book['title']
                                                          ?.toString() ??
                                                      'Chapters',
                                                  path:
                                                      '/curriculum/books/${book['id']}/chapters',
                                                  studentId: selectedChildId!,
                                                  label: (chapter) =>
                                                      'Chapter ${chapter['chapter_no']}: ${chapter['title']}',
                                                  icon: Icons
                                                      .library_books_outlined,
                                                  onTap: (chapter) {
                                                    Navigator.push(
                                                      context,
                                                      MaterialPageRoute(
                                                        builder: (_) => ParentCurriculumListScreen(
                                                          title:
                                                              chapter['title']
                                                                  ?.toString() ??
                                                              'Pages',
                                                          path:
                                                              '/curriculum/chapters/${chapter['id']}/pages',
                                                          studentId:
                                                              selectedChildId!,
                                                          label: (page) =>
                                                              'Page ${page['page_no']}',
                                                          description: (page) =>
                                                              (page['text']
                                                                          ?.toString() ??
                                                                      '')
                                                                  .replaceAll(
                                                                    '\n',
                                                                    ' ',
                                                                  ),
                                                          icon: Icons
                                                              .article_outlined,
                                                          onTap: (page) {
                                                            Navigator.push(
                                                              context,
                                                              MaterialPageRoute(
                                                                builder: (_) =>
                                                                    ParentReadOnlyReaderScreen(
                                                                      studentId:
                                                                          selectedChildId!,
                                                                      book:
                                                                          book,
                                                                      chapter:
                                                                          chapter,
                                                                      page:
                                                                          page,
                                                                    ),
                                                              ),
                                                            );
                                                          },
                                                        ),
                                                      ),
                                                    );
                                                  },
                                                ),
                                              ),
                                            );
                                          },
                                        ),
                                      ),
                                    );
                                  },
                                ),
                              ),
                            );
                          },
                        ),
                      );
                    }).toList(),
                  );
                },
              ),
          ],
        );
      },
    );
  }
}

class ParentCurriculumListScreen extends StatefulWidget {
  final String title;
  final String path;
  final int studentId;
  final String Function(Map<String, dynamic>) label;
  final String Function(Map<String, dynamic>)? description;
  final IconData icon;
  final void Function(Map<String, dynamic>) onTap;

  const ParentCurriculumListScreen({
    super.key,
    required this.title,
    required this.path,
    required this.studentId,
    required this.label,
    this.description,
    required this.icon,
    required this.onTap,
  });

  @override
  State<ParentCurriculumListScreen> createState() =>
      _ParentCurriculumListScreenState();
}

class _ParentCurriculumListScreenState
    extends State<ParentCurriculumListScreen> {
  late Future<dynamic> future;

  @override
  void initState() {
    super.initState();
    future = Api.instance.get(
      widget.path,
      query: {'student_id': widget.studentId},
    );
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(),
      body: FutureBuilder(
        future: future,
        builder: (context, snapshot) {
          if (snapshot.connectionState == ConnectionState.waiting) {
            return const Center(child: CircularProgressIndicator());
          }
          if (snapshot.hasError) {
            return ErrorView(
              message: Api.instance.messageFrom(snapshot.error!),
            );
          }

          final items = asItems(snapshot.data);
          if (items.isEmpty) {
            return const EmptyView(message: 'No content available yet.');
          }

          return ContentList(
            title: widget.title,
            subtitle: 'Browse this child’s curriculum.',
            loading: false,
            error: null,
            items: items,
            icon: widget.icon,
            label: widget.label,
            onTap: widget.onTap,
          );
        },
      ),
    );
  }
}

class ParentReadOnlyReaderScreen extends StatefulWidget {
  final int studentId;
  final Map<String, dynamic> book;
  final Map<String, dynamic> chapter;
  final Map<String, dynamic> page;

  const ParentReadOnlyReaderScreen({
    super.key,
    required this.studentId,
    required this.book,
    required this.chapter,
    required this.page,
  });

  @override
  State<ParentReadOnlyReaderScreen> createState() =>
      _ParentReadOnlyReaderScreenState();
}

class ParentSecurityScreen extends StatefulWidget {
  const ParentSecurityScreen({super.key});

  @override
  State<ParentSecurityScreen> createState() => _ParentSecurityScreenState();
}

class _ParentSecurityScreenState extends State<ParentSecurityScreen> {
  String status = 'Check your session or role-based access.';
  bool loading = false;

  Future<void> refreshSession() async {
    if (loading) return;

    setState(() {
      loading = true;
      status = 'Refreshing session...';
    });

    try {
      final success = await Api.instance.refresh();
      if (!mounted) return;

      setState(() {
        status = success
            ? 'Session refreshed successfully. Tokens have been rotated.'
            : 'Session expired. Please sign in again.';
      });
    } catch (e) {
      if (!mounted) return;
      setState(() {
        status = Api.instance.messageFrom(e);
      });
    } finally {
      if (mounted) setState(() => loading = false);
    }
  }

  Future<void> checkRole(String path, String label) async {
    if (loading) return;

    setState(() {
      loading = true;
      status = 'Checking $label access...';
    });

    try {
      final result = await Api.instance.get(path);
      if (!mounted) return;

      setState(() {
        status = '$label access: HTTP 200\n$result';
      });
    } catch (e) {
      if (!mounted) return;

      setState(() {
        status = '$label access check failed:\n${Api.instance.messageFrom(e)}';
      });
    } finally {
      if (mounted) setState(() => loading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return ListView(
      padding: const EdgeInsets.all(22),
      children: [
        const Text(
          'Account security',
          style: TextStyle(
            fontSize: 27,
            fontWeight: FontWeight.bold,
            color: ink,
          ),
        ),
        const SizedBox(height: 8),
        const Text('Manage your session and verify role-based permissions.'),
        const SizedBox(height: 20),
        Card(
          child: Padding(
            padding: const EdgeInsets.all(16),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                const Text(
                  'Session management',
                  style: TextStyle(fontWeight: FontWeight.w600),
                ),
                const SizedBox(height: 10),
                OutlinedButton.icon(
                  onPressed: loading ? null : refreshSession,
                  icon: const Icon(Icons.refresh),
                  label: const Text('Refresh session'),
                ),
              ],
            ),
          ),
        ),
        Card(
          child: Padding(
            padding: const EdgeInsets.all(16),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                const Text(
                  'Role-based access checks',
                  style: TextStyle(fontWeight: FontWeight.w600),
                ),
                const SizedBox(height: 10),
                OutlinedButton(
                  onPressed: loading
                      ? null
                      : () => checkRole('/parent/dashboard', 'Parent'),
                  child: const Text('Check parent access'),
                ),
                OutlinedButton(
                  onPressed: loading
                      ? null
                      : () => checkRole('/admin/dashboard', 'Admin'),
                  child: const Text('Check admin access'),
                ),
              ],
            ),
          ),
        ),
        const SizedBox(height: 12),
        if (loading) const LinearProgressIndicator(),
        Card(
          child: Padding(
            padding: const EdgeInsets.all(16),
            child: SelectableText(status),
          ),
        ),
      ],
    );
  }
}

class _ParentReadOnlyReaderScreenState
    extends State<ParentReadOnlyReaderScreen> {
  late Future<dynamic> imageFuture;
  late int pageNo;

  @override
  void initState() {
    super.initState();
    pageNo = (widget.page['page_no'] as num?)?.toInt() ?? 1;
    imageFuture = loadPageImage();
  }

  Future<dynamic> loadPageImage() async {
    return Api.instance.get(
      '/storage/pages/${widget.page['id']}/image',
      query: {'student_id': widget.studentId},
    );
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: Text('Page $pageNo')),
      body: ListView(
        padding: const EdgeInsets.all(24),
        children: [
          Text(
            widget.book['title']?.toString() ?? '',
            style: const TextStyle(color: purple, fontWeight: FontWeight.w600),
          ),
          const SizedBox(height: 8),
          Text(
            widget.chapter['title']?.toString() ?? '',
            style: const TextStyle(
              fontSize: 24,
              fontWeight: FontWeight.bold,
              color: ink,
            ),
          ),
          const SizedBox(height: 20),
          FutureBuilder(
            future: imageFuture,
            builder: (context, snapshot) {
              if (snapshot.connectionState == ConnectionState.waiting) {
                return const Center(child: CircularProgressIndicator());
              }

              if (snapshot.hasError) {
                return const Text('Page image is unavailable.');
              }

              final url = snapshot.data?['url']?.toString();
              if (url == null || url.isEmpty) {
                return const SizedBox.shrink();
              }

              return ClipRRect(
                borderRadius: BorderRadius.circular(16),
                child: Image.network(
                  url,
                  fit: BoxFit.contain,
                  errorBuilder: (_, __, ___) =>
                      const Text('Unable to display page image.'),
                ),
              );
            },
          ),
          const SizedBox(height: 20),
          SelectableText(
            widget.page['text']?.toString() ??
                'No text is available on this page.',
            style: const TextStyle(fontSize: 18, height: 1.8, color: ink),
          ),
        ],
      ),
    );
  }
}

class ParentDashboard extends StatefulWidget {
  const ParentDashboard({super.key});
  @override
  State<ParentDashboard> createState() => _ParentDashboardState();
}

class _ParentDashboardState extends State<ParentDashboard> {
  late Future<dynamic> future = Api.instance.get('/family/children');
  final inviteCode = TextEditingController();
  bool linking = false;
  final Set<String> updatingConsent = {};

  void reload() {
    if (!mounted) return;
    setState(() {
      future = Api.instance.get('/family/children');
    });
  }

  Future<void> linkChild() async {
    final code = inviteCode.text.trim().toUpperCase();
    if (code.isEmpty || linking) return;
    setState(() => linking = true);
    try {
      await Api.instance.post('/family/link', data: {'code': code});
      inviteCode.clear();
      reload();
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('Child linked successfully.')),
        );
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context)
            .showSnackBar(SnackBar(content: Text(Api.instance.messageFrom(e))));
      }
    } finally {
      if (mounted) setState(() => linking = false);
    }
  }

  bool? isMinor(dynamic dateOfBirth) {
    if (dateOfBirth == null || dateOfBirth.toString().isEmpty) {
      return null;
    }

    final dob = DateTime.tryParse(dateOfBirth.toString());
    if (dob == null) return null;

    // The backend calculates age from the UTC date.
    final today = DateTime.now().toUtc();
    var age = today.year - dob.year;

    if (today.month < dob.month ||
        (today.month == dob.month && today.day < dob.day)) {
      age--;
    }

    return age < 18;
  }

  Future<void> updateConsent(dynamic userId, {required bool grant}) async {
    final id = userId.toString();
    if (updatingConsent.contains(id)) return;
    setState(() => updatingConsent.add(id));
    try {
      if (grant) {
        await Api.instance.post(
          '/family/children/$id/consent',
          data: {'consent_given': true},
        );
      } else {
        await Api.instance.post('/family/children/$id/consent/revoke');
      }
      if (!mounted) return;
      reload();
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(grant ? 'Consent granted.' : 'Consent revoked.'),
        ),
      );
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context)
            .showSnackBar(SnackBar(content: Text(Api.instance.messageFrom(e))));
      }
    } finally {
      if (mounted) setState(() => updatingConsent.remove(id));
    }
  }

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
    await updateConsent(userId, grant: false);
  }

  Widget consentControls(dynamic child) {
    final minor = isMinor(child['date_of_birth']);
    final consentGiven = child['parent_consent_given'] == true;
    final busy = updatingConsent.contains(child['user_id'].toString());

    final String status;
    if (minor == null) {
      status = 'Tutor consent: Date of birth is required for consent actions';
    } else if (!minor) {
      status = 'Tutor consent: Not required (18+)';
    } else {
      status = consentGiven
          ? 'Tutor consent: Granted'
          : 'Tutor consent: Not granted';
    }

    // Adults need no consent, but an existing one can still be withdrawn.
    final showButton = minor != false || consentGiven;

    return Row(
      children: [
        Expanded(child: Text(status)),
        if (showButton)
          TextButton(
            onPressed: minor == null || busy
                ? null
                : consentGiven
                ? () => confirmRevoke(child['user_id'])
                : () => updateConsent(child['user_id'], grant: true),
            child: Text(consentGiven ? 'Revoke' : 'Grant consent'),
          ),
      ],
    );
  }

  @override
  void dispose() {
    inviteCode.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => FutureBuilder(
    future: future,
    builder: (context, snapshot) {
      if (snapshot.connectionState == ConnectionState.waiting) {
        return const Center(child: CircularProgressIndicator());
      }
      if (snapshot.hasError) {
        return ErrorView(message: Api.instance.messageFrom(snapshot.error!));
      }
      final children = asItems(snapshot.data);
      return ListView(
        padding: const EdgeInsets.all(22),
        children: [
          const Text(
            'Parent dashboard',
            style: TextStyle(
              fontSize: 27,
              fontWeight: FontWeight.bold,
              color: ink,
            ),
          ),
          const SizedBox(height: 6),
          const Text('Manage linked children and tutor consent.'),
          const SizedBox(height: 18),
          Card(
            child: Padding(
              padding: const EdgeInsets.all(16),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  const Text(
                    'Link a child',
                    style: TextStyle(fontSize: 18, fontWeight: FontWeight.w600),
                  ),
                  const SizedBox(height: 6),
                  const Text('Enter the invite code shared by your child.'),
                  const SizedBox(height: 12),
                  Row(
                    children: [
                      Expanded(
                        child: TextField(
                          controller: inviteCode,
                          textCapitalization: TextCapitalization.characters,
                          maxLength: 6,
                          decoration: const InputDecoration(
                            labelText: '6-character invite code',
                            counterText: '',
                          ),
                          onSubmitted: (_) => linkChild(),
                        ),
                      ),
                      const SizedBox(width: 10),
                      FilledButton(
                        onPressed: linking ? null : linkChild,
                        child: linking
                            ? const SizedBox(
                                width: 18,
                                height: 18,
                                child: CircularProgressIndicator(
                                  strokeWidth: 2,
                                ),
                              )
                            : const Text('Link'),
                      ),
                    ],
                  ),
                ],
              ),
            ),
          ),
          const SizedBox(height: 12),
          if (children.isEmpty)
            const EmptyView(
              message: 'No linked children found. Ask your child to share a family invite code.',
            ),
          ...children.map(
            (child) => Card(
              child: Padding(
                padding: const EdgeInsets.all(14),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      child['name']?.toString() ?? 'Student',
                      style: const TextStyle(
                        fontSize: 18,
                        fontWeight: FontWeight.bold,
                      ),
                    ),
                    Text(
                      'Preferred language: ${child['preferred_language'] ?? 'English'}',
                    ),
                    Text(
                      'Date of birth: ${child['date_of_birth'] ?? 'Not provided'}',
                    ),
                    const SizedBox(height: 8),
                    consentControls(child),
                  ],
                ),
              ),
            ),
          ),
        ],
      );
    },
  );
}

class ErrorView extends StatelessWidget {
  final String message;
  const ErrorView({super.key, required this.message});
  @override
  Widget build(BuildContext context) => Center(
    child: Padding(
      padding: const EdgeInsets.all(24),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          const Icon(Icons.cloud_off_outlined, size: 42, color: purple),
          const SizedBox(height: 12),
          const Text(
            'Unable to load this content',
            style: TextStyle(fontWeight: FontWeight.bold),
          ),
          const SizedBox(height: 6),
          Text(
            message,
            textAlign: TextAlign.center,
            maxLines: 4,
            overflow: TextOverflow.ellipsis,
          ),
          const SizedBox(height: 12),
          OutlinedButton(
            onPressed: () => Navigator.maybePop(context),
            child: const Text('Go back'),
          ),
        ],
      ),
    ),
  );
}

class EmptyView extends StatelessWidget {
  final String message;
  const EmptyView({super.key, required this.message});
  @override
  Widget build(BuildContext context) => Center(
    child: Padding(
      padding: const EdgeInsets.all(28),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          const Icon(Icons.auto_stories_outlined, size: 42, color: purple),
          const SizedBox(height: 12),
          Text(message, textAlign: TextAlign.center),
        ],
      ),
    ),
  );
}
