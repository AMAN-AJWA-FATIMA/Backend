import 'dart:async';
import 'dart:convert';

import 'package:audioplayers/audioplayers.dart';
import 'package:flutter/material.dart';

import '../../main.dart' show AvatarStage;
import '../../services/api.dart';
import 'admin_common.dart';
import 'admin_utils.dart';

const _base = '/ai-tutor/admin/avatars';

Future<bool> _avatarForm(BuildContext context, [Map<String, dynamic>? avatar]) {
  final gestures = Map<String, dynamic>.from(avatar?['gestures'] ?? {});
  final anchor = Map<String, dynamic>.from(avatar?['mouth_anchor'] ?? {});
  return showAdminForm(
    context,
    title: avatar == null ? 'Add avatar' : 'Edit avatar',
    fields: [
      const AdminField('name', 'Name', required: true),
      const AdminField(
        'persona',
        'Persona',
        kind: FieldKind.multiline,
        required: true,
      ),
      for (final gesture in gestureNames)
        AdminField(gesture, 'Identifier for "$gesture"'),
      const AdminField(
        'x',
        'Mouth x (0–1)',
        kind: FieldKind.decimal,
        helper: 'Fill in all three mouth values, or leave all three blank.',
      ),
      const AdminField('y', 'Mouth y (0–1)', kind: FieldKind.decimal),
      const AdminField(
        'width',
        'Mouth width (0.02–0.6)',
        kind: FieldKind.decimal,
      ),
      if (avatar != null)
        const AdminField('is_active', 'Active', kind: FieldKind.toggle),
    ],
    initial: {
      if (avatar == null)
        for (final gesture in gestureNames) gesture: gesture,
      ...?avatar,
      ...gestures,
      ...anchor,
    },
    onSubmit: (values) async {
      final mouth = [values['x'], values['y'], values['width']];
      final filled = mouth.where((v) => v != null).length;
      if (filled != 0 && filled != 3) {
        throw const FormatException('Fill in all three mouth values.');
      }
      final data = {
        'name': values['name'],
        'persona': values['persona'],
        'gestures': {
          for (final gesture in gestureNames)
            if (values[gesture] != null) gesture: values[gesture],
        },
        'mouth_anchor': filled == 0
            ? null
            : {'x': mouth[0], 'y': mouth[1], 'width': mouth[2]},
        if (avatar != null) 'is_active': values['is_active'],
      };
      if ((data['gestures'] as Map).isEmpty) {
        throw const FormatException('Provide at least one gesture.');
      }
      if (avatar == null) {
        await Api.instance.post(_base, data: data);
      } else {
        await Api.instance.patch('$_base/${avatar['id']}', data: data);
      }
    },
  );
}

class AdminTutorsScreen extends StatefulWidget {
  const AdminTutorsScreen({super.key});

  @override
  State<AdminTutorsScreen> createState() => _AdminTutorsScreenState();
}

class _AdminTutorsScreenState extends State<AdminTutorsScreen> {
  String query = '';
  int reloads = 0;

  void changed() {
    if (mounted) setState(() => reloads++);
  }

  @override
  Widget build(BuildContext context) {
    return AdminLoader<List<Map<String, dynamic>>>(
      load: () async => asItems(await Api.instance.get(_base)),
      reloadCount: reloads,
      builder: (context, avatars, reload) {
        final visible = avatars
            .where((a) => matches(a, query, ['name', 'persona']))
            .toList();
        return ListView(
          padding: const EdgeInsets.fromLTRB(18, 0, 18, 18),
          children: [
            AdminToolbar(
              onRefresh: reload,
              onSearch: (value) => setState(() => query = value),
              onAdd: () async {
                if (await _avatarForm(context)) changed();
              },
              addLabel: 'Add avatar',
            ),
            if (visible.isEmpty)
              const Padding(
                padding: EdgeInsets.all(24),
                child: Center(child: Text('No avatars found.')),
              ),
            for (final avatar in visible)
              Card(
                child: ListTile(
                  leading: const Icon(Icons.face_outlined),
                  title: Text('${avatar['name']}'),
                  subtitle: Text(
                    avatar['is_active'] == true ? 'Active' : 'Inactive',
                  ),
                  trailing: const Icon(Icons.chevron_right),
                  onTap: () async {
                    await Navigator.push(
                      context,
                      MaterialPageRoute<void>(
                        builder: (_) => AvatarDetailScreen('${avatar['id']}'),
                      ),
                    );
                    changed();
                  },
                ),
              ),
          ],
        );
      },
    );
  }
}

class AvatarDetailScreen extends StatefulWidget {
  final String avatarId;

  const AvatarDetailScreen(this.avatarId, {super.key});

  @override
  State<AvatarDetailScreen> createState() => _AvatarDetailScreenState();
}

class _AvatarDetailScreenState extends State<AvatarDetailScreen> {
  final audio = AudioPlayer();
  final text = TextEditingController(text: 'Hello! Let us learn together.');
  final subscriptions = <StreamSubscription<dynamic>>[];
  int reloads = 0;
  String language = 'English';
  String gesture = 'listening';
  String? imageUrl;
  String viseme = 'rest';
  List<Map<String, dynamic>> visemes = [];
  bool busy = false;
  bool speaking = false;

  String get path => '$_base/${widget.avatarId}';

  @override
  void initState() {
    super.initState();
    subscriptions.add(
      audio.onPositionChanged.listen((position) {
        var current = 'rest';
        for (final segment in visemes) {
          if ((segment['start_ms'] as num) > position.inMilliseconds) break;
          current = '${segment['viseme']}';
        }
        if (mounted && speaking) setState(() => viseme = current);
      }),
    );
    subscriptions.add(audio.onPlayerComplete.listen((_) => stopped()));
  }

  void stopped() {
    if (mounted) {
      setState(() {
        speaking = false;
        viseme = 'rest';
      });
    }
  }

  @override
  void dispose() {
    for (final subscription in subscriptions) {
      subscription.cancel();
    }
    audio.dispose();
    text.dispose();
    super.dispose();
  }

  /// Runs one request at a time.
  Future<void> run(Future<void> Function() action) async {
    if (busy) return;
    setState(() => busy = true);
    await runAction(context, action);
    if (mounted) setState(() => busy = false);
  }

  Future<void> test(String name) => run(() async {
    final result = await Api.instance.post(
      '$path/gestures/test',
      data: {'gesture': name, 'speaking': false},
    );
    if (!mounted) return;
    setState(() {
      gesture = name;
      imageUrl = result['gesture']?['image_url']?.toString();
    });
  });

  Future<void> preview() => run(() async {
    if (text.text.trim().isEmpty) {
      showMessage(context, 'Enter some text to speak.');
      return;
    }
    await audio.stop();
    stopped();
    final result = await Api.instance.post(
      '/ai-tutor/admin/speech/preview',
      data: {'text': text.text.trim(), 'language': language},
    );
    if (!mounted) return;
    visemes = asItems(result['visemes']);
    setState(() => speaking = true);
    try {
      await audio.play(
        BytesSource(
          base64Decode('${result['audio_base64']}'),
          mimeType: '${result['audio_mime'] ?? 'audio/wav'}',
        ),
      );
    } catch (_) {
      stopped();
      if (mounted) showMessage(context, 'Could not play the audio.');
    }
  });

  Future<void> upload(String endpoint, String title) async {
    final done = await showUploadForm(
      context,
      title: title,
      endpoint: endpoint,
    );
    if (done && mounted) {
      showMessage(context, 'Image uploaded.');
      setState(() {
        imageUrl = null;
        reloads++;
      });
    }
  }

  Future<Map<String, dynamic>> load() async {
    final avatar = Map<String, dynamic>.from(await Api.instance.get(path));
    if (avatar['asset_storage_key'] != null) {
      try {
        avatar['image_url'] = (await Api.instance.get('$path/asset'))['url'];
      } catch (_) {
        // Storage may be unavailable; the other controls still work.
      }
    }
    return avatar;
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Avatar')),
      body: AdminLoader<Map<String, dynamic>>(
        load: load,
        reloadCount: reloads,
        builder: (context, avatar, reload) {
          final custom = Map<String, dynamic>.from(
            avatar['gesture_asset_keys'] ?? {},
          );
          return ListView(
            padding: const EdgeInsets.all(18),
            children: [
              Text(
                '${avatar['name']}',
                style: Theme.of(context).textTheme.headlineSmall,
              ),
              Text(avatar['is_active'] == true ? 'Active' : 'Inactive'),
              Text('${avatar['persona']}'),
              Wrap(
                spacing: 8,
                children: [
                  TextButton(
                    onPressed: () async {
                      if (await _avatarForm(context, avatar) && mounted) {
                        setState(() => reloads++);
                      }
                    },
                    child: const Text('Edit'),
                  ),
                  TextButton(
                    onPressed: () =>
                        upload('$path/asset', 'Upload avatar image'),
                    child: const Text('Upload base image'),
                  ),
                  TextButton(
                    onPressed: () async {
                      final deleted = await confirmDelete(
                        context,
                        title: 'Delete avatar?',
                        message: 'Avatars with learning sessions cannot be deleted. Deactivate them instead.',
                        onDelete: () => Api.instance.delete(path),
                      );
                      if (deleted && context.mounted) Navigator.pop(context);
                    },
                    child: const Text('Delete'),
                  ),
                ],
              ),
              Center(
                child: AvatarStage(
                  avatar: {
                    'image_url': imageUrl ?? avatar['image_url'],
                    'mouth_anchor': avatar['mouth_anchor'],
                  },
                  gesture: gesture,
                  speaking: speaking,
                  viseme: viseme,
                  gestureIcon: Icons.face,
                ),
              ),
              Center(child: Text('Showing: $gesture')),
              if (busy) const LinearProgressIndicator(),
              for (final name in gestureNames)
                ListTile(
                  title: Text(name),
                  subtitle: Text(
                    custom.containsKey(name)
                        ? 'Custom image'
                        : 'No custom image',
                  ),
                  trailing: Wrap(
                    children: [
                      IconButton(
                        tooltip: 'Test $name',
                        onPressed: busy ? null : () => test(name),
                        icon: const Icon(Icons.play_arrow),
                      ),
                      IconButton(
                        tooltip: 'Upload $name image',
                        onPressed: () => upload(
                          '$path/gestures/$name/asset',
                          'Upload $name image',
                        ),
                        icon: const Icon(Icons.upload_file),
                      ),
                      if (custom.containsKey(name))
                        IconButton(
                          tooltip: 'Delete $name image',
                          onPressed: () async {
                            final deleted = await confirmDelete(
                              context,
                              title: 'Delete the $name image?',
                              message: 'The avatar itself is kept.',
                              onDelete: () => Api.instance.delete(
                                '$path/gestures/$name/asset',
                              ),
                            );
                            if (deleted && mounted) {
                              setState(() {
                                imageUrl = null;
                                reloads++;
                              });
                            }
                          },
                          icon: const Icon(Icons.delete_outline),
                        ),
                    ],
                  ),
                ),
              const Divider(),
              const Text('Speech preview'),
              Wrap(
                spacing: 8,
                children: [
                  for (final (value, label) in [
                    ('English', 'English'),
                    ('Urdu', 'اردو'),
                  ])
                    ChoiceChip(
                      label: Text(label),
                      selected: language == value,
                      onSelected: (_) => setState(() {
                        language = value;
                        text.text = value == 'Urdu'
                            ? 'السلام علیکم! آئیں مل کر سیکھیں۔'
                            : 'Hello! Let us learn together.';
                      }),
                    ),
                ],
              ),
              const SizedBox(height: 8),
              TextField(
                controller: text,
                maxLength: 1500,
                maxLines: 3,
                textDirection: language == 'Urdu'
                    ? TextDirection.rtl
                    : TextDirection.ltr,
              ),
              FilledButton.icon(
                onPressed: busy ? null : preview,
                icon: const Icon(Icons.volume_up),
                label: const Text('Preview speech'),
              ),
            ],
          );
        },
      ),
    );
  }
}
