import 'package:flutter/material.dart';

import 'package:url_launcher/url_launcher.dart';

import '../../services/api.dart';
import 'admin_common.dart';
import 'admin_utils.dart';

/// One level of Grade → Subject → Book → Chapter → Page/Topic.
enum Level { grades, subjects, books, chapters, pages, topics }

const _singular = {
  Level.grades: 'grade',
  Level.subjects: 'subject',
  Level.books: 'book',
  Level.chapters: 'chapter',
  Level.pages: 'page',
  Level.topics: 'topic',
};

String _titleOf(Level level, Map<String, dynamic> item) => switch (level) {
  Level.grades || Level.subjects => '${item['name']}',
  Level.books => '${item['title']}',
  Level.chapters => '${item['chapter_no']}. ${item['title']}',
  Level.pages => 'Page ${item['page_no']}',
  Level.topics => '${item['tag']}',
};

class AdminCurriculumScreen extends StatelessWidget {
  const AdminCurriculumScreen({super.key});

  @override
  Widget build(BuildContext context) =>
      const CurriculumLevelView(level: Level.grades);
}

class CurriculumLevelView extends StatefulWidget {
  final Level level;
  final Map<String, dynamic>? parent;

  const CurriculumLevelView({super.key, required this.level, this.parent});

  @override
  State<CurriculumLevelView> createState() => _CurriculumLevelViewState();
}

class _CurriculumLevelViewState extends State<CurriculumLevelView> {
  String query = '';
  int reloads = 0;

  Level get level => widget.level;
  String get parentId => '${widget.parent?['id']}';
  String get base => '/curriculum/admin/${level.name}';

  Future<List<Map<String, dynamic>>> load() async {
    final items = await fetchAllPages(switch (level) {
      Level.grades => '/curriculum/grades',
      Level.subjects => '/curriculum/grades/$parentId/subjects',
      Level.books => '/curriculum/subjects/$parentId/books',
      Level.chapters => '/curriculum/admin/books/$parentId/chapters',
      Level.pages => '/curriculum/admin/chapters/$parentId/pages',
      Level.topics => '/curriculum/admin/topics',
    });
    if (level != Level.topics) return items;
    // The API has no topics-by-chapter endpoint.
    return items.where((t) => t['chapter_id'] == parentId).toList();
  }

  void changed() {
    if (mounted) setState(() => reloads++);
  }

  Future<Map<String, String>> moveTargets() async {
    switch (level) {
      case Level.subjects:
        final grades = await fetchAllPages('/curriculum/grades');
        return {for (final g in grades) '${g['id']}': '${g['name']}'};
      case Level.books:
        final grades = await fetchAllPages('/curriculum/grades');
        final names = {for (final g in grades) g['id']: g['name']};
        final subjects = await fetchAllPages('/curriculum/admin/subjects');
        return {
          for (final s in subjects)
            '${s['id']}': '${names[s['grade_id']]} › ${s['name']}',
        };
      case Level.pages || Level.topics:
        // Stay inside the same book so pages keep a matching book_id.
        final chapters = await fetchAllPages(
          '/curriculum/admin/books/${widget.parent!['book_id']}/chapters',
        );
        return {
          for (final c in chapters) '${c['id']}': _titleOf(Level.chapters, c),
        };
      case Level.grades || Level.chapters:
        return {};
    }
  }

  List<AdminField> fields(Map<String, String> targets) {
    final parentField = switch (level) {
      Level.subjects => ('grade_id', 'Grade'),
      Level.books => ('subject_id', 'Subject'),
      Level.pages || Level.topics => ('chapter_id', 'Chapter'),
      _ => null,
    };
    return [
      if (targets.isNotEmpty && parentField != null)
        AdminField(
          parentField.$1,
          parentField.$2,
          kind: FieldKind.choice,
          choices: targets,
          required: true,
        ),
      ...switch (level) {
        Level.grades ||
        Level.subjects => const [AdminField('name', 'Name', required: true)],
        Level.books => const [
          AdminField('title', 'Title', required: true),
          AdminField('description', 'Description', kind: FieldKind.multiline),
          AdminField('published', 'Published', kind: FieldKind.toggle),
        ],
        Level.chapters => const [
          AdminField(
            'chapter_no',
            'Chapter number',
            kind: FieldKind.integer,
            required: true,
          ),
          AdminField('title', 'Title', required: true),
        ],
        Level.pages => const [
          AdminField(
            'page_no',
            'Page number (unique in the book)',
            kind: FieldKind.integer,
            required: true,
          ),
          AdminField('text', 'Page text', kind: FieldKind.multiline),
          AdminField('image_url', 'External image URL (optional)'),
        ],
        Level.topics => const [AdminField('tag', 'Tag', required: true)],
      },
    ];
  }

  Map<String, dynamic> parentIds() => switch (level) {
    Level.grades => {},
    Level.subjects => {'grade_id': parentId},
    Level.books => {'subject_id': parentId},
    Level.chapters => {'book_id': parentId},
    Level.pages => {
      'book_id': widget.parent!['book_id'],
      'chapter_id': parentId,
    },
    Level.topics => {'chapter_id': parentId},
  };

  Future<void> edit([Map<String, dynamic>? item]) async {
    var targets = <String, String>{};
    if (item != null) {
      final ok = await runAction(context, () async {
        targets = await moveTargets();
      });
      if (!ok || !mounted) return;
    }
    final formFields = fields(targets);
    final saved = await showAdminForm(
      context,
      title: '${item == null ? 'Add' : 'Edit'} ${_singular[level]}',
      fields: formFields,
      initial: item ?? const {},
      onSubmit: (values) async {
        if (item == null) {
          await Api.instance.post(base, data: {...parentIds(), ...values});
          return;
        }
        final before = {
          for (final f in formFields)
            f.name: f.kind == FieldKind.toggle
                ? item[f.name] == true
                : item[f.name],
        };
        final changes = changedFields(before, values);
        if (changes.isEmpty) return;
        await Api.instance.patch('$base/${item['id']}', data: changes);
      },
    );
    if (saved) changed();
  }

  Future<void> remove(Map<String, dynamic> item) async {
    final warning = switch (level) {
      Level.grades => 'A grade with subjects or students cannot be deleted.',
      Level.subjects => 'Its books, chapters, pages and topics go with it.',
      Level.books => 'Its chapters, pages and topics go with it.',
      Level.chapters => 'Its pages and topics go with it.',
      Level.pages || Level.topics => 'This cannot be undone.',
    };
    final deleted = await confirmDelete(
      context,
      title: 'Delete ${_titleOf(level, item)}?',
      message: warning,
      onDelete: () => Api.instance.delete('$base/${item['id']}'),
    );
    if (deleted) changed();
  }

  Future<void> open(Map<String, dynamic> item) async {
    if (level == Level.pages || level == Level.topics) {
      return edit(item);
    }
    final title = _titleOf(level, item);
    await Navigator.push(
      context,
      MaterialPageRoute<void>(
        builder: (_) => level == Level.chapters
            ? DefaultTabController(
                length: 2,
                child: Scaffold(
                  appBar: AppBar(
                    title: Text(title),
                    bottom: const TabBar(
                      tabs: [
                        Tab(text: 'Pages'),
                        Tab(text: 'Topics'),
                      ],
                    ),
                  ),
                  body: TabBarView(
                    children: [
                      CurriculumLevelView(level: Level.pages, parent: item),
                      CurriculumLevelView(level: Level.topics, parent: item),
                    ],
                  ),
                ),
              )
            : Scaffold(
                appBar: AppBar(
                  title: Text('$title › ${Level.values[level.index + 1].name}'),
                ),
                body: CurriculumLevelView(
                  level: Level.values[level.index + 1],
                  parent: item,
                ),
              ),
      ),
    );
    changed();
  }

  Future<void> fileAction(String action, Map<String, dynamic> item) async {
    final isBook = level == Level.books;
    final path = isBook
        ? '/storage/books/${item['id']}/pdf'
        : '/storage/pages/${item['id']}/image';
    var done = false;
    if (action == 'upload') {
      done = await showUploadForm(
        context,
        title: isBook ? 'Upload book PDF' : 'Upload page image',
        endpoint: path,
        pdf: isBook,
      );
      if (done && mounted) showMessage(context, 'File uploaded.');
    } else if (action == 'remove') {
      done = await confirmDelete(
        context,
        title: isBook ? 'Delete the PDF?' : 'Delete the stored image?',
        message: 'The curriculum record itself is kept.',
        onDelete: () => Api.instance.delete(path),
      );
    } else {
      String? url;
      final ok = await runAction(context, () async {
        url = '${(await Api.instance.get(path))['url']}';
      });
      if (!ok || !mounted) return;
      if (isBook) {
        await runAction(context, () async {
          final opened = await launchUrl(
            Uri.parse(url!),
            mode: LaunchMode.externalApplication,
          );
          if (!opened) throw Exception('Could not open the PDF.');
        });
        return;
      }
      await showDialog<void>(
        context: context,
        builder: (_) => Dialog(
          child: InteractiveViewer(
            child: Image.network(
              url!,
              errorBuilder: (_, _, _) => const Padding(
                padding: EdgeInsets.all(24),
                child: Text('Could not load the image.'),
              ),
            ),
          ),
        ),
      );
    }
    if (done) changed();
  }

  Future<void> togglePublished(Map<String, dynamic> item) async {
    final publish = item['published'] != true;
    final ok = await runAction(context, () async {
      await Api.instance.patch(
        '/curriculum/admin/books/${item['id']}',
        data: {'published': publish},
      );
    });
    if (!ok || !mounted) return;
    showMessage(context, publish ? 'Book published.' : 'Book unpublished.');
    changed();
  }

  Widget menu(Map<String, dynamic> item) {
    final isBook = level == Level.books;
    final hasFile = isBook
        ? item['pdf_storage_key'] != null
        : item['image_storage_key'] != null;
    return PopupMenuButton<String>(
      onSelected: (action) {
        if (action == 'edit') {
          edit(item);
        } else if (action == 'delete') {
          remove(item);
        } else if (action == 'publish') {
          togglePublished(item);
        } else {
          fileAction(action, item);
        }
      },
      itemBuilder: (_) => [
        const PopupMenuItem(value: 'edit', child: Text('Edit')),
        if (isBook || level == Level.pages) ...[
          PopupMenuItem(
            value: 'upload',
            child: Text(isBook ? 'Upload PDF' : 'Upload image'),
          ),
          if (hasFile)
            PopupMenuItem(
              value: 'view',
              child: Text(isBook ? 'Open PDF' : 'View image'),
            ),
          if (hasFile)
            PopupMenuItem(
              value: 'remove',
              child: Text(isBook ? 'Delete PDF' : 'Delete stored image'),
            ),
        ],
        if (isBook)
          PopupMenuItem(
            value: 'publish',
            child: Text(item['published'] == true ? 'Unpublish' : 'Publish'),
          ),
        const PopupMenuItem(value: 'delete', child: Text('Delete')),
      ],
    );
  }

  String? subtitle(Map<String, dynamic> item) => switch (level) {
    Level.books =>
      '${item['published'] == true ? 'Published' : 'Draft'}'
          '${item['pdf_storage_key'] != null ? ' · PDF attached' : ''}',
    Level.pages => [
      if (item['image_storage_key'] != null) 'Stored image',
      '${item['text'] ?? ''}',
    ].join(' · '),
    _ => null,
  };

  @override
  Widget build(BuildContext context) {
    return AdminLoader<List<Map<String, dynamic>>>(
      load: load,
      reloadCount: reloads,
      builder: (context, items, reload) {
        final visible = items
            .where(
              (i) => matches(i, query, [
                'name',
                'title',
                'tag',
                'page_no',
                'text',
              ]),
            )
            .toList();
        return ListView(
          padding: const EdgeInsets.fromLTRB(18, 0, 18, 18),
          children: [
            AdminToolbar(
              onRefresh: reload,
              onSearch: (value) => setState(() => query = value),
              onAdd: edit,
              addLabel: 'Add ${_singular[level]}',
            ),
            if (visible.isEmpty)
              Padding(
                padding: const EdgeInsets.all(24),
                child: Center(child: Text('No ${level.name} found.')),
              ),
            for (final item in visible)
              Card(
                child: ListTile(
                  title: Text(_titleOf(level, item)),
                  subtitle: subtitle(item) == null
                      ? null
                      : Text(
                          subtitle(item)!,
                          maxLines: 2,
                          overflow: TextOverflow.ellipsis,
                        ),
                  onTap: () => open(item),
                  trailing: menu(item),
                ),
              ),
          ],
        );
      },
    );
  }
}
