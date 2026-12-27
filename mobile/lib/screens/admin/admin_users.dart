import 'package:flutter/material.dart';

import '../../services/api.dart';
import 'admin_common.dart';
import 'admin_utils.dart';

class AdminUsersScreen extends StatefulWidget {
  final int currentUserId;

  const AdminUsersScreen({super.key, required this.currentUserId});

  @override
  State<AdminUsersScreen> createState() => _AdminUsersScreenState();
}

class _AdminUsersScreenState extends State<AdminUsersScreen> {
  String query = '';
  int reloads = 0;

  // Only these four fields are ever displayed.
  Future<void> showDetails(int id) async {
    Map<String, dynamic>? user;
    final ok = await runAction(context, () async {
      user = Map<String, dynamic>.from(await Api.instance.get('/users/$id'));
    });
    if (!ok || !mounted) return;
    await showDialog<void>(
      context: context,
      builder: (dialog) => AlertDialog(
        title: Text('${user!['full_name']}'),
        content: SelectableText(
          'User ID: ${user!['id']}\n'
          'Email: ${user!['email']}\n'
          'Created: ${user!['created_at'] ?? 'Not recorded'}\n'
          'Role: ${id == widget.currentUserId ? 'admin (you)' : 'not provided by the users API'}',
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(dialog),
            child: const Text('Close'),
          ),
        ],
      ),
    );
  }

  Future<void> remove(Map<String, dynamic> user) async {
    final deleted = await confirmDelete(
      context,
      title: 'Delete user?',
      message:
          '${user['full_name']} (${user['email']}) will be permanently deleted.',
      onDelete: () => Api.instance.delete('/users/${user['id']}'),
    );
    if (deleted && mounted) setState(() => reloads++);
  }

  @override
  Widget build(BuildContext context) {
    return AdminLoader<List<Map<String, dynamic>>>(
      load: fetchAllUsers,
      reloadCount: reloads,
      builder: (context, users, reload) {
        final visible = users
            .where((u) => matches(u, query, ['id', 'full_name', 'email']))
            .toList();
        return ListView(
          padding: const EdgeInsets.fromLTRB(18, 0, 18, 18),
          children: [
            AdminToolbar(
              onRefresh: reload,
              onSearch: (value) => setState(() => query = value),
            ),
            if (visible.isEmpty)
              const Padding(
                padding: EdgeInsets.all(24),
                child: Center(child: Text('No users found.')),
              ),
            for (final user in visible)
              Card(
                child: ListTile(
                  leading: const Icon(Icons.person_outline),
                  title: Text('${user['full_name']}'),
                  subtitle: Text('${user['email']} · ID ${user['id']}'),
                  onTap: () => showDetails(user['id'] as int),
                  trailing: user['id'] == widget.currentUserId
                      ? const Chip(label: Text('You'))
                      : IconButton(
                          tooltip: 'Delete user',
                          icon: const Icon(Icons.delete_outline),
                          onPressed: () => remove(user),
                        ),
                ),
              ),
          ],
        );
      },
    );
  }
}
