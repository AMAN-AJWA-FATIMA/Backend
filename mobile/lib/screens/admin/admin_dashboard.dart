import 'package:flutter/material.dart';

import '../../services/api.dart';
import 'admin_common.dart';

class AdminDashboardScreen extends StatelessWidget {
  /// Switches the workspace to another destination.
  final ValueChanged<int> onNavigate;

  const AdminDashboardScreen({super.key, required this.onNavigate});

  // Each count fails on its own so one broken service does not hide the rest.
  Future<String> _count(Future<int> Function() load) async {
    try {
      return '${await load()}';
    } catch (_) {
      return 'Unavailable';
    }
  }

  Future<List<String>> load() async {
    // Confirms the session is still an admin before anything else.
    await Api.instance.get('/admin/dashboard');
    Future<int> total(String path) async =>
        (await Api.instance.get(path, query: {'page_size': 1}))['total'] as int;
    Future<int> length(String path) async =>
        asItems(await Api.instance.get(path)).length;

    return Future.wait([
      _count(() async => (await fetchAllUsers()).length),
      _count(() => total('/curriculum/admin/books')),
      _count(() => length('/ai-tutor/admin/avatars')),
      _count(() => length('/ai-tutor/admin/models')),
    ]);
  }

  @override
  Widget build(BuildContext context) {
    return AdminLoader<List<String>>(
      load: load,
      builder: (context, counts, reload) {
        final modules = [
          (1, Icons.people_outline, 'Users', '${counts[0]} users'),
          (2, Icons.menu_book_outlined, 'Curriculum', '${counts[1]} books'),
          (3, Icons.face_outlined, 'AI tutors', '${counts[2]} avatars'),
          (4, Icons.memory, 'AI models', '${counts[3]} configurations'),
          (5, Icons.task_outlined, 'Tasks', 'Student tasks'),
        ];
        return ListView(
          padding: const EdgeInsets.fromLTRB(18, 0, 18, 18),
          children: [
            AdminToolbar(onRefresh: reload),
            for (final (index, icon, title, subtitle) in modules)
              Padding(
                padding: const EdgeInsets.only(bottom: 10),
                child: Card(
                  child: ListTile(
                    leading: Icon(icon),
                    title: Text(title),
                    subtitle: Text(subtitle),
                    trailing: const Icon(Icons.chevron_right),
                    onTap: () => onNavigate(index),
                  ),
                ),
              ),
          ],
        );
      },
    );
  }
}
