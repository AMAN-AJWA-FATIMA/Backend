import 'package:dio/dio.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';

import '../../services/api.dart';
import 'admin_utils.dart';

/// Lets any Admin screen, including pushed routes, end an expired session.
class AdminSession {
  static VoidCallback? onExpired;

  /// Returns true when [error] was a 401 and the user was sent to sign in.
  static bool expired(BuildContext context, Object error) {
    if (statusOf(error) != 401) return false;
    final callback = onExpired;
    onExpired = null; // Several requests can fail at once.
    if (callback != null) {
      Navigator.of(context).popUntil((route) => route.isFirst);
      Api.instance.logout().whenComplete(callback);
    }
    return true;
  }
}

void showMessage(BuildContext context, String message) {
  ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(message)));
}

/// Reads every page of a paginated curriculum endpoint.
Future<List<Map<String, dynamic>>> fetchAllPages(String path) async {
  final items = <Map<String, dynamic>>[];
  for (var page = 1; ; page++) {
    final data = await Api.instance.get(
      path,
      query: {'page': page, 'page_size': 100},
    );
    items.addAll(asItems(data));
    if (page >= ((data['pages'] as num?) ?? 0)) return items;
  }
}

/// GET /users/ only supports skip and limit, so read until a short page.
Future<List<Map<String, dynamic>>> fetchAllUsers() async {
  final users = <Map<String, dynamic>>[];
  while (true) {
    final batch = asItems(
      await Api.instance.get(
        '/users/',
        query: {'skip': users.length, 'limit': 100},
      ),
    );
    users.addAll(batch);
    if (batch.length < 100) return users;
  }
}

/// Loading, error, retry and pull-to-refresh around one request.
/// Change [reloadCount] to reload.
class AdminLoader<T> extends StatefulWidget {
  final Future<T> Function() load;
  final Widget Function(BuildContext context, T data, VoidCallback reload)
  builder;
  final int reloadCount;

  const AdminLoader({
    super.key,
    required this.load,
    required this.builder,
    this.reloadCount = 0,
  });

  @override
  State<AdminLoader<T>> createState() => _AdminLoaderState<T>();
}

class _AdminLoaderState<T> extends State<AdminLoader<T>> {
  T? data;
  Object? error;
  bool loading = true;
  int request = 0;

  @override
  void initState() {
    super.initState();
    reload();
  }

  @override
  void didUpdateWidget(AdminLoader<T> oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.reloadCount != widget.reloadCount) reload();
  }

  Future<void> reload() async {
    final current = ++request;
    if (mounted) setState(() => loading = true);
    try {
      final result = await widget.load();
      if (!mounted || current != request) return;
      setState(() {
        data = result;
        error = null;
        loading = false;
      });
    } catch (e) {
      if (!mounted || current != request) return;
      if (AdminSession.expired(context, e)) return;
      setState(() {
        error = e;
        loading = false;
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    if (error != null) {
      return Center(
        child: SingleChildScrollView(
          padding: const EdgeInsets.all(24),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              const Icon(Icons.cloud_off_outlined, size: 42),
              const SizedBox(height: 12),
              Text(describeError(error!), textAlign: TextAlign.center),
              const SizedBox(height: 12),
              OutlinedButton.icon(
                onPressed: loading ? null : reload,
                icon: const Icon(Icons.refresh),
                label: const Text('Retry'),
              ),
            ],
          ),
        ),
      );
    }
    final value = data;
    if (value == null) {
      return const Center(child: CircularProgressIndicator());
    }
    return Column(
      children: [
        SizedBox(
          height: 4,
          child: loading ? const LinearProgressIndicator() : null,
        ),
        Expanded(
          child: RefreshIndicator(
            onRefresh: reload,
            child: widget.builder(context, value, reload),
          ),
        ),
      ],
    );
  }
}

/// Search box, Refresh and Add buttons above a list.
class AdminToolbar extends StatelessWidget {
  final ValueChanged<String>? onSearch;
  final VoidCallback onRefresh;
  final VoidCallback? onAdd;
  final String addLabel;

  const AdminToolbar({
    super.key,
    required this.onRefresh,
    this.onSearch,
    this.onAdd,
    this.addLabel = 'Add',
  });

  @override
  Widget build(BuildContext context) => Padding(
    padding: const EdgeInsets.fromLTRB(18, 8, 18, 8),
    child: Row(
      children: [
        Expanded(
          child: onSearch == null
              ? const SizedBox()
              : TextField(
                  onChanged: onSearch,
                  decoration: const InputDecoration(
                    labelText: 'Search',
                    prefixIcon: Icon(Icons.search),
                  ),
                ),
        ),
        IconButton(
          tooltip: 'Refresh',
          onPressed: onRefresh,
          icon: const Icon(Icons.refresh),
        ),
        if (onAdd != null)
          FilledButton.icon(
            onPressed: onAdd,
            icon: const Icon(Icons.add),
            label: Text(addLabel),
          ),
      ],
    ),
  );
}

enum FieldKind { text, multiline, integer, decimal, toggle, choice }

class AdminField {
  final String name;
  final String label;
  final FieldKind kind;
  final bool required;
  final Map<String, String>? choices;
  final String? helper;

  const AdminField(
    this.name,
    this.label, {
    this.kind = FieldKind.text,
    this.required = false,
    this.choices,
    this.helper,
  });
}

/// A form that stays open on errors and cannot be submitted twice.
/// Returns true after [onSubmit] succeeds. Blank optional fields are null.
Future<bool> showAdminForm(
  BuildContext context, {
  required String title,
  required List<AdminField> fields,
  required Future<void> Function(Map<String, dynamic> values) onSubmit,
  Map<String, dynamic> initial = const {},
}) async {
  final saved = await showDialog<bool>(
    context: context,
    barrierDismissible: false,
    builder: (_) => _AdminFormDialog(title, fields, initial, onSubmit),
  );
  return saved ?? false;
}

class _AdminFormDialog extends StatefulWidget {
  final String title;
  final List<AdminField> fields;
  final Map<String, dynamic> initial;
  final Future<void> Function(Map<String, dynamic>) onSubmit;

  const _AdminFormDialog(this.title, this.fields, this.initial, this.onSubmit);

  @override
  State<_AdminFormDialog> createState() => _AdminFormDialogState();
}

class _AdminFormDialogState extends State<_AdminFormDialog> {
  final controllers = <String, TextEditingController>{};
  final values = <String, dynamic>{};
  bool busy = false;
  String? error;

  @override
  void initState() {
    super.initState();
    for (final field in widget.fields) {
      final value = widget.initial[field.name];
      if (field.kind == FieldKind.toggle) {
        values[field.name] = value == true;
      } else if (field.kind == FieldKind.choice) {
        values[field.name] = value?.toString();
      } else {
        controllers[field.name] = TextEditingController(
          text: value?.toString() ?? '',
        );
      }
    }
  }

  @override
  void dispose() {
    for (final controller in controllers.values) {
      controller.dispose();
    }
    super.dispose();
  }

  Map<String, dynamic>? collect() {
    final result = <String, dynamic>{};
    for (final field in widget.fields) {
      dynamic value = values[field.name];
      final controller = controllers[field.name];
      if (controller != null) {
        final text = controller.text.trim();
        if (text.isEmpty) {
          value = null;
        } else if (field.kind == FieldKind.integer) {
          value = int.tryParse(text);
          if (value == null) {
            return fail('${field.label}: enter a whole number.');
          }
        } else if (field.kind == FieldKind.decimal) {
          value = double.tryParse(text);
          if (value == null) return fail('${field.label}: enter a number.');
        } else {
          value = text;
        }
      }
      if (field.required && value == null) {
        return fail('${field.label} is required.');
      }
      result[field.name] = value;
    }
    return result;
  }

  Map<String, dynamic>? fail(String message) {
    setState(() => error = message);
    return null;
  }

  Future<void> submit() async {
    if (busy) return;
    final result = collect();
    if (result == null) return;
    setState(() {
      busy = true;
      error = null;
    });
    try {
      await widget.onSubmit(result);
      if (mounted) Navigator.pop(context, true);
    } catch (e) {
      if (!mounted) return;
      if (AdminSession.expired(context, e)) return;
      setState(() {
        busy = false;
        error = e is FormatException ? e.message : describeError(e);
      });
    }
  }

  Widget buildField(AdminField field) {
    final decoration = InputDecoration(
      labelText: field.label,
      helperText: field.helper,
      helperMaxLines: 3,
    );
    switch (field.kind) {
      case FieldKind.toggle:
        return SwitchListTile(
          contentPadding: EdgeInsets.zero,
          title: Text(field.label),
          subtitle: field.helper == null ? null : Text(field.helper!),
          value: values[field.name] == true,
          onChanged: busy
              ? null
              : (value) => setState(() => values[field.name] = value),
        );
      case FieldKind.choice:
        return InputDecorator(
          decoration: decoration,
          child: DropdownButtonHideUnderline(
            child: DropdownButton<String>(
              isExpanded: true,
              isDense: true,
              value: field.choices!.containsKey(values[field.name])
                  ? values[field.name] as String
                  : null,
              items: [
                for (final entry in field.choices!.entries)
                  DropdownMenuItem(value: entry.key, child: Text(entry.value)),
              ],
              onChanged: busy
                  ? null
                  : (value) => setState(() => values[field.name] = value),
            ),
          ),
        );
      default:
        final multiline = field.kind == FieldKind.multiline;
        return TextField(
          controller: controllers[field.name],
          enabled: !busy,
          minLines: multiline ? 3 : 1,
          maxLines: multiline ? 8 : 1,
          keyboardType: multiline ? TextInputType.multiline : null,
          decoration: decoration,
        );
    }
  }

  @override
  Widget build(BuildContext context) => PopScope(
    canPop: !busy,
    child: AlertDialog(
      title: Text(widget.title),
      content: SizedBox(
        width: 480,
        child: SingleChildScrollView(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              for (final field in widget.fields)
                Padding(
                  padding: const EdgeInsets.only(top: 10),
                  child: buildField(field),
                ),
              if (error != null)
                Padding(
                  padding: const EdgeInsets.only(top: 12),
                  child: Text(
                    error!,
                    style: TextStyle(
                      color: Theme.of(context).colorScheme.error,
                    ),
                  ),
                ),
              if (busy)
                const Padding(
                  padding: EdgeInsets.only(top: 12),
                  child: LinearProgressIndicator(),
                ),
            ],
          ),
        ),
      ),
      actions: [
        TextButton(
          onPressed: busy ? null : () => Navigator.pop(context, false),
          child: const Text('Cancel'),
        ),
        FilledButton(
          onPressed: busy ? null : submit,
          child: const Text('Save'),
        ),
      ],
    ),
  );
}

/// Confirmation that runs the deletion itself and shows any refusal.
Future<bool> confirmDelete(
  BuildContext context, {
  required String title,
  required String message,
  required Future<void> Function() onDelete,
}) async {
  final confirmed = await showDialog<bool>(
    context: context,
    builder: (dialog) => AlertDialog(
      title: Text(title),
      content: Text(message),
      actions: [
        TextButton(
          onPressed: () => Navigator.pop(dialog, false),
          child: const Text('Cancel'),
        ),
        FilledButton(
          onPressed: () => Navigator.pop(dialog, true),
          child: const Text('Delete'),
        ),
      ],
    ),
  );
  if (confirmed != true || !context.mounted) return false;
  return runAction(context, onDelete);
}

/// Runs a request and reports failures. Returns true on success.
Future<bool> runAction(
  BuildContext context,
  Future<void> Function() action,
) async {
  try {
    await action();
    return true;
  } catch (e) {
    if (context.mounted && !AdminSession.expired(context, e)) {
      showMessage(context, describeError(e));
    }
    return false;
  }
}

/// Uploads one local file as multipart field "file".
/// The app has no file-picker dependency, so the path is typed or pasted.
Future<bool> showUploadForm(
  BuildContext context, {
  required String title,
  required String endpoint,
  bool pdf = false,
}) async {
  if (kIsWeb) {
    showMessage(context, 'File upload is available in the desktop app only.');
    return false;
  }
  return showAdminForm(
    context,
    title: title,
    fields: [
      AdminField(
        'path',
        'File path on this computer',
        required: true,
        helper: pdf
            ? 'PDF, up to 50 MB. Example: /home/me/book.pdf'
            : 'JPEG, PNG or WebP, up to 10 MB. Example: /home/me/a.png',
      ),
    ],
    onSubmit: (values) async {
      final path = values['path'] as String;
      final type = contentTypeFor(path);
      if (type == null || (type == 'application/pdf') != pdf) {
        throw const FormatException('Unsupported file type.');
      }
      final MultipartFile file;
      try {
        file = await MultipartFile.fromFile(
          path,
          contentType: DioMediaType.parse(type),
        );
      } catch (_) {
        throw const FormatException('Could not read that file.');
      }
      await Api.instance.post(
        endpoint,
        data: FormData.fromMap({'file': file}),
        receiveTimeout: const Duration(minutes: 3),
      );
    },
  );
}
