import 'dart:async';

import 'package:flutter/material.dart';

import '../../services/api.dart';
import 'admin_common.dart';
import 'admin_utils.dart';

const _base = '/ai-tutor/admin/models';

class AdminModelsScreen extends StatefulWidget {
  const AdminModelsScreen({super.key});

  @override
  State<AdminModelsScreen> createState() => _AdminModelsScreenState();
}

class _AdminModelsScreenState extends State<AdminModelsScreen> {
  String query = '';
  int reloads = 0;
  Timer? poll;

  /// Models with a request in flight, so it cannot be sent twice.
  final busy = <String, String>{};

  /// Set when the server says a "downloading" model has no running task.
  final stale = <String>{};

  void changed() {
    if (mounted) setState(() => reloads++);
  }

  Future<List<Map<String, dynamic>>> load() async {
    final models = asItems(await Api.instance.get(_base));
    poll?.cancel();
    if (mounted && models.any((m) => m['download_status'] == 'downloading')) {
      poll = Timer(const Duration(seconds: 2), changed);
    }
    return models;
  }

  @override
  void dispose() {
    poll?.cancel();
    super.dispose();
  }

  Future<void> run(
    String id,
    String label,
    Future<void> Function() action,
  ) async {
    if (busy.containsKey(id)) return;
    setState(() => busy[id] = label);
    await runAction(context, action);
    busy.remove(id);
    changed();
  }

  Future<String?> chooseType() => showDialog<String>(
    context: context,
    builder: (dialog) => SimpleDialog(
      title: const Text('Model type'),
      children: [
        for (final type in ['external', 'local'])
          SimpleDialogOption(
            onPressed: () => Navigator.pop(dialog, type),
            child: Text(type),
          ),
      ],
    ),
  );

  Future<void> edit([Map<String, dynamic>? model]) async {
    final type = model?['model_type'] ?? await chooseType();
    if (type == null || !mounted) return;
    final external = type == 'external';
    // URLs that may contain a token are not prefilled; blank keeps them.
    final hidden = {
      for (final name in ['endpoint_url', 'download_url'])
        if (isSensitiveUrl(model?[name] as String?)) name,
    };
    AdminField url(String name, String label, {bool required = false}) =>
        AdminField(
          name,
          label,
          required: required && !hidden.contains(name),
          helper: hidden.contains(name)
              ? 'Saved value hidden. Leave blank to keep it.'
              : null,
        );
    final fields = <AdminField>[
      const AdminField('provider', 'Provider', required: true),
      const AdminField('model_name', 'Model name', required: true),
      if (external) ...[
        url('endpoint_url', 'Endpoint URL', required: true),
        const AdminField(
          'api_key_env',
          'API key variable on the server',
          kind: FieldKind.choice,
          required: true,
          choices: {
            'OPENROUTER_API_KEY': 'OPENROUTER_API_KEY',
            'OPENAI_API_KEY': 'OPENAI_API_KEY',
          },
        ),
      ] else ...[
        const AdminField(
          'local_model_path',
          'Local model path on the server',
          required: true,
        ),
        url('download_url', 'Download URL (https, optional)'),
        const AdminField('expected_sha256', 'Expected SHA-256 (optional)'),
        if (model == null)
          const AdminField(
            'on_server',
            'File is already on the server',
            kind: FieldKind.toggle,
            helper: 'Only used when there is no download URL.',
          ),
      ],
      const AdminField(
        'is_active',
        'Active',
        kind: FieldKind.toggle,
        helper: 'Students get the newest active model that is ready.',
      ),
    ];
    final initial = {...?model, for (final name in hidden) name: null};
    final saved = await showAdminForm(
      context,
      title: model == null ? 'Add $type model' : 'Edit model',
      fields: fields,
      initial: initial,
      onSubmit: (values) async {
        final onServer = values.remove('on_server') == true;
        if (model == null) {
          await Api.instance.post(
            _base,
            data: {
              ...values,
              'model_type': type,
              if (onServer && values['download_url'] == null)
                'download_status': 'ready',
            },
          );
          return;
        }
        final changes = changedFields({
          for (final f in fields)
            f.name: f.kind == FieldKind.toggle
                ? initial[f.name] == true
                : initial[f.name],
        }, values);
        if (changes.isEmpty) return;
        await Api.instance.patch('$_base/${model['id']}', data: changes);
      },
    );
    if (saved) changed();
  }

  Future<void> testModel(String id) => run(id, 'Testing…', () async {
    final result = await Api.instance.post(
      '$_base/$id/test',
      receiveTimeout: const Duration(minutes: 5),
    );
    if (!mounted) return;
    await showDialog<void>(
      context: context,
      builder: (dialog) => AlertDialog(
        title: const Text('Model answered'),
        content: SingleChildScrollView(
          child: SelectableText(
            '${result['answer']}\n\nEmotion: ${result['emotion']}',
          ),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(dialog),
            child: const Text('Close'),
          ),
        ],
      ),
    );
  });

  Future<void> cancelDownload(String id) => run(id, 'Cancelling…', () async {
    try {
      await Api.instance.post('$_base/$id/download/cancel');
    } catch (e) {
      if (statusOf(e) == 409) stale.add(id);
      rethrow;
    }
  });

  Future<void> remove(Map<String, dynamic> model, bool filesOnly) async {
    final id = '${model['id']}';
    if (busy.containsKey(id)) return;
    final done = await confirmDelete(
      context,
      title: filesOnly ? 'Delete downloaded file?' : 'Delete configuration?',
      message: filesOnly
          ? 'The configuration is kept and the model is deactivated.'
          : 'For a local model, its file on the server is deleted too.',
      onDelete: () =>
          Api.instance.delete(filesOnly ? '$_base/$id/files' : '$_base/$id'),
    );
    if (done) changed();
  }

  Widget card(Map<String, dynamic> model) {
    final id = '${model['id']}';
    final local = model['model_type'] == 'local';
    final status = '${model['download_status']}';
    final downloading = status == 'downloading';
    final working = busy.containsKey(id);
    final progress = (model['download_progress'] as num?)?.toDouble();
    Widget button(String label, VoidCallback action) =>
        TextButton(onPressed: working ? null : action, child: Text(label));

    return Card(
      child: Padding(
        padding: const EdgeInsets.all(14),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              '${model['model_name']}',
              style: const TextStyle(fontWeight: FontWeight.w700),
            ),
            Text(
              '${model['provider']} · ${model['model_type']} · '
              '${model['is_active'] == true ? 'Active' : 'Inactive'}'
              '${local ? ' · $status' : ''}',
            ),
            Text(
              redact(
                '${local ? model['local_model_path'] : model['endpoint_url']}',
              ),
            ),
            if (model['download_error'] != null)
              Text(
                redact('${model['download_error']}'),
                style: TextStyle(color: Theme.of(context).colorScheme.error),
              ),
            if (downloading) ...[
              const SizedBox(height: 8),
              LinearProgressIndicator(value: progress),
              Text(
                progress == null
                    ? '${model['downloaded_bytes']} bytes'
                    : '${(progress * 100).toStringAsFixed(1)}%',
              ),
            ],
            if (working) Text(busy[id]!),
            Wrap(
              spacing: 4,
              children: [
                button('Test', () => testModel(id)),
                button('Edit', () => edit(model)),
                button(
                  model['is_active'] == true ? 'Deactivate' : 'Activate',
                  () => run(id, 'Saving…', () async {
                    await Api.instance.patch(
                      '$_base/$id',
                      data: {'is_active': model['is_active'] != true},
                    );
                  }),
                ),
                if (local &&
                    model['download_url'] != null &&
                    (!downloading || stale.contains(id)))
                  button(
                    'Download',
                    () => run(id, 'Starting…', () async {
                      await Api.instance.post('$_base/$id/download');
                      stale.remove(id);
                    }),
                  ),
                if (downloading)
                  button('Cancel download', () => cancelDownload(id)),
                if (local && !downloading)
                  button('Delete file', () => remove(model, true)),
                button('Delete', () => remove(model, false)),
              ],
            ),
          ],
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    return AdminLoader<List<Map<String, dynamic>>>(
      load: load,
      reloadCount: reloads,
      builder: (context, models, reload) {
        final visible = models
            .where(
              (m) =>
                  matches(m, query, ['provider', 'model_name', 'model_type']),
            )
            .toList();
        return ListView(
          padding: const EdgeInsets.fromLTRB(18, 0, 18, 18),
          children: [
            AdminToolbar(
              onRefresh: reload,
              onSearch: (value) => setState(() => query = value),
              onAdd: edit,
              addLabel: 'Add model',
            ),
            if (visible.isEmpty)
              const Padding(
                padding: EdgeInsets.all(24),
                child: Center(child: Text('No model configurations found.')),
              ),
            for (final model in visible) card(model),
          ],
        );
      },
    );
  }
}
