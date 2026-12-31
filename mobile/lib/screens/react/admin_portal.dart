import 'dart:convert';

import 'package:audioplayers/audioplayers.dart';
import 'package:dio/dio.dart';
import 'package:file_selector/file_selector.dart';
import 'package:flutter/material.dart';
import 'package:url_launcher/url_launcher.dart';

import '../../services/api.dart';
import '../admin/admin_common.dart';
import '../admin/admin_utils.dart';
import 'react_screens.dart';

typedef Rows = List<Map<String, dynamic>>;
const _heading = TextStyle(
  fontFamily: 'Manrope',
  fontSize: 16,
  fontWeight: FontWeight.w700,
);
const _resources = [
  'grades',
  'subjects',
  'books',
  'chapters',
  'pages',
  'topics',
];

String _labelOf(Map r) =>
    '${r['name'] ?? r['title'] ?? r['tag'] ?? (r['page_no'] != null ? 'Page ${r['page_no']}' : r['id'])}';

Widget _record(String title, String subtitle, List<Widget> actions) => Card(
  margin: const EdgeInsets.only(bottom: 8),
  child: Padding(
    padding: const EdgeInsets.all(12),
    child: Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(title, style: const TextStyle(fontWeight: FontWeight.w700)),
        Text(subtitle, style: const TextStyle(fontSize: 11)),
        if (actions.isNotEmpty) Wrap(spacing: 8, children: actions),
      ],
    ),
  ),
);

Widget _delete(VoidCallback onPressed, [String label = 'Delete']) =>
    OutlinedButton(
      onPressed: onPressed,
      style: OutlinedButton.styleFrom(foregroundColor: Colors.red),
      child: Text(label),
    );

/// Grades & Learning Content: flat record lists with Add, Edit and Delete.
class CurriculumRecords extends StatefulWidget {
  const CurriculumRecords({super.key});
  @override
  State<CurriculumRecords> createState() => _CurriculumRecordsState();
}

class _CurriculumRecordsState extends State<CurriculumRecords> {
  String resource = 'grades';
  Rows rows = [];
  bool loading = true;

  @override
  void initState() {
    super.initState();
    load();
  }

  Future<void> load() async {
    setState(() => loading = true);
    final wanted = resource;
    await runAction(context, () async {
      final result = await fetchAllPages('/curriculum/admin/$wanted');
      if (wanted == resource) rows = result;
    });
    if (mounted) setState(() => loading = false);
  }

  Future<Map<String, String>> options(String res) async => {
    for (final r in await fetchAllPages('/curriculum/admin/$res'))
      '${r['id']}': _labelOf(r),
  };

  Future<void> form([Map<String, dynamic>? item]) async {
    List<AdminField>? fields;
    Rows chapters = [];
    final ok = await runAction(context, () async {
      Future<AdminField> parent(String name, String label, String res) async =>
          AdminField(
            name,
            label,
            kind: FieldKind.choice,
            choices: await options(res),
            required: true,
          );
      const title = AdminField('title', 'Title', required: true);
      switch (resource) {
        case 'grades':
          fields = const [AdminField('name', 'Grade name', required: true)];
        case 'subjects':
          fields = [
            const AdminField('name', 'Subject name', required: true),
            await parent('grade_id', 'Grade', 'grades'),
          ];
        case 'books':
          fields = [
            title,
            const AdminField(
              'description',
              'Description',
              kind: FieldKind.multiline,
            ),
            await parent('subject_id', 'Subject', 'subjects'),
            const AdminField('published', 'Published', kind: FieldKind.toggle),
          ];
        case 'chapters':
          fields = [
            title,
            const AdminField(
              'chapter_no',
              'Chapter number',
              kind: FieldKind.integer,
              required: true,
            ),
            await parent('book_id', 'Book', 'books'),
          ];
        case 'pages':
          chapters = await fetchAllPages('/curriculum/admin/chapters');
          final books = await options('books');
          fields = [
            const AdminField(
              'page_no',
              'Page number',
              kind: FieldKind.integer,
              required: true,
            ),
            AdminField(
              'chapter_id',
              'Chapter',
              kind: FieldKind.choice,
              required: true,
              choices: {
                for (final c in chapters)
                  '${c['id']}':
                      '${books['${c['book_id']}'] ?? 'Book'} · ${c['title']}',
              },
            ),
            const AdminField('image_url', 'Image URL'),
            const AdminField('text', 'Page text', kind: FieldKind.multiline),
          ];
        default:
          fields = [
            const AdminField('tag', 'Topic tag', required: true),
            await parent('chapter_id', 'Chapter', 'chapters'),
          ];
      }
    });
    if (!ok || !mounted || fields == null) return;
    final res = resource;
    final saved = await showAdminForm(
      context,
      title: item == null ? 'Add record' : 'Edit record',
      fields: fields!,
      initial: item ?? const {},
      onSubmit: (values) async {
        final data = {...values};
        if (res == 'pages') {
          data['book_id'] = chapters.firstWhere(
            (c) => '${c['id']}' == '${data['chapter_id']}',
          )['book_id'];
        }
        if (item == null) {
          await Api.instance.post('/curriculum/admin/$res', data: data);
        } else {
          await Api.instance.patch(
            '/curriculum/admin/$res/${item['id']}',
            data: data,
          );
        }
      },
    );
    if (saved && mounted) await load();
  }

  Future<void> remove(Map<String, dynamic> item) async {
    final done = await confirmDelete(
      context,
      title: 'Delete "${_labelOf(item)}"?',
      message: 'This cannot be undone.',
      onDelete: () =>
          Api.instance.delete('/curriculum/admin/$resource/${item['id']}'),
    );
    if (done && mounted) await load();
  }

  @override
  Widget build(BuildContext context) => PageList(
    children: [
      const Eyebrow('CURRICULUM CONTENT'),
      const Text('Grades & Learning Content', style: _heading),
      const SizedBox(height: 8),
      GradientButton('+ Add record', () => form()),
      Wrap(
        spacing: 6,
        children: [
          for (final r in _resources)
            ChoiceChip(
              label: Text('${r[0].toUpperCase()}${r.substring(1)}'),
              showCheckmark: false,
              selected: resource == r,
              onSelected: (_) {
                resource = r;
                rows = [];
                load();
              },
            ),
        ],
      ),
      const SizedBox(height: 8),
      if (loading)
        const LinearProgressIndicator()
      else if (rows.isEmpty)
        const Text('No records yet.'),
      for (final item in rows)
        _record(_labelOf(item), 'ID: ${item['id']}', [
          OutlinedButton(
            onPressed: () => form(item),
            child: const Text('Edit'),
          ),
          _delete(() => remove(item)),
        ]),
    ],
  );
}

/// Books & Learning Content: publication control.
class BooksSection extends StatefulWidget {
  const BooksSection({super.key});
  @override
  State<BooksSection> createState() => _BooksSectionState();
}

class _BooksSectionState extends State<BooksSection> {
  Rows books = [];

  @override
  void initState() {
    super.initState();
    load();
  }

  Future<void> load() async {
    await runAction(
      context,
      () async => books = await fetchAllPages('/curriculum/admin/books'),
    );
    if (mounted) setState(() {});
  }

  Future<void> toggle(Map<String, dynamic> book) async {
    final ok = await runAction(
      context,
      () async => await Api.instance.patch(
        '/curriculum/admin/books/${book['id']}',
        data: {'published': book['published'] != true},
      ),
    );
    if (!ok || !mounted) return;
    showMessage(
      context,
      book['published'] == true ? 'Book unpublished.' : 'Book published.',
    );
    await load();
  }

  Future<void> edit(Map<String, dynamic> book) async {
    final saved = await showAdminForm(
      context,
      title: 'Edit book',
      initial: book,
      fields: const [
        AdminField('title', 'Title', required: true),
        AdminField('description', 'Description', kind: FieldKind.multiline),
        AdminField('published', 'Published', kind: FieldKind.toggle),
      ],
      onSubmit: (values) async => await Api.instance.patch(
        '/curriculum/admin/books/${book['id']}',
        data: values,
      ),
    );
    if (saved && mounted) await load();
  }

  Future<void> remove(Map<String, dynamic> book) async {
    final done = await confirmDelete(
      context,
      title: 'Delete "${book['title']}"?',
      message: 'This cannot be undone.',
      onDelete: () =>
          Api.instance.delete('/curriculum/admin/books/${book['id']}'),
    );
    if (done && mounted) await load();
  }

  @override
  Widget build(BuildContext context) => PageList(
    children: [
      const Eyebrow('PUBLICATION CONTROL'),
      Text('Books & Learning Content  ${books.length}', style: _heading),
      const SizedBox(height: 8),
      for (final book in books)
        _record(
          '${book['title']}',
          '${book['grade_name']} · ${book['subject_name']} · ${book['published'] == true ? 'Published' : 'Unpublished'} · ${book['pdf_available'] == true ? 'PDF available' : 'No PDF'}',
          [
            OutlinedButton(
              onPressed: () => toggle(book),
              child: Text(book['published'] == true ? 'Unpublish' : 'Publish'),
            ),
            OutlinedButton(
              onPressed: () => edit(book),
              child: const Text('Edit'),
            ),
            _delete(() => remove(book)),
          ],
        ),
    ],
  );
}

/// Books, PDFs & Page Images.
class FilesSection extends StatefulWidget {
  const FilesSection({super.key});
  @override
  State<FilesSection> createState() => _FilesSectionState();
}

class _FilesSectionState extends State<FilesSection> {
  Rows books = [], chapters = [], pages = [];
  String? bookId, chapterId, busy;

  @override
  void initState() {
    super.initState();
    loadBooks();
  }

  Future<void> loadBooks() async {
    await runAction(
      context,
      () async => books = await fetchAllPages('/curriculum/admin/books'),
    );
    if (mounted) setState(() {});
  }

  Future<void> selectBook(String? id) async {
    setState(() {
      bookId = id;
      chapterId = null;
      chapters = [];
      pages = [];
    });
    await runAction(
      context,
      () async => chapters = await fetchAllPages(
        '/curriculum/admin/books/$id/chapters',
      ),
    );
    if (mounted) setState(() {});
  }

  Future<void> selectChapter(String? id) async {
    chapterId = id;
    await runAction(
      context,
      () async =>
          pages = await fetchAllPages('/curriculum/admin/chapters/$id/pages'),
    );
    if (mounted) setState(() {});
  }

  Future<void> reload() async {
    await loadBooks();
    if (chapterId != null && mounted) await selectChapter(chapterId);
  }

  Future<void> upload(String endpoint, bool pdf) async {
    final file = await openFile(
      acceptedTypeGroups: [
        pdf
            ? const XTypeGroup(
                label: 'PDF',
                extensions: ['pdf'],
                mimeTypes: ['application/pdf'],
              )
            : const XTypeGroup(
                label: 'Images',
                extensions: ['jpg', 'jpeg', 'png', 'webp'],
                mimeTypes: ['image/jpeg', 'image/png', 'image/webp'],
              ),
      ],
    );
    if (file == null || !mounted) return;
    final type = contentTypeFor(file.name);
    if (type == null || (type == 'application/pdf') != pdf) {
      showMessage(
        context,
        pdf ? 'Choose a PDF file.' : 'Choose an image file.',
      );
      return;
    }
    final bytes = await file.readAsBytes();
    if (!mounted) return;
    if (bytes.length > (pdf ? 50 : 10) * 1024 * 1024) {
      showMessage(
        context,
        pdf
            ? 'PDF files must be 50 MB or smaller.'
            : 'Images must be 10 MB or smaller.',
      );
      return;
    }
    setState(() => busy = endpoint);
    final ok = await runAction(context, () async {
      await Api.instance.post(
        endpoint,
        data: FormData.fromMap({
          'file': MultipartFile.fromBytes(
            bytes,
            filename: file.name,
            contentType: DioMediaType.parse(type),
          ),
        }),
      );
    });
    if (!mounted) return;
    setState(() => busy = null);
    if (ok) {
      showMessage(context, 'File uploaded.');
      await reload();
    }
  }

  Future<void> view(String endpoint) async {
    await runAction(context, () async {
      final url = '${(await Api.instance.get(endpoint))['url']}';
      if (!await launchUrl(
        Uri.parse(url),
        mode: LaunchMode.externalApplication,
      )) {
        throw Exception('Could not open the file.');
      }
    });
  }

  Future<void> remove(String endpoint, String kind) async {
    final done = await confirmDelete(
      context,
      title: 'Remove this $kind?',
      message: 'The curriculum record itself is kept.',
      onDelete: () => Api.instance.delete(endpoint),
    );
    if (done && mounted) await reload();
  }

  Widget pick(
    String label,
    String? value,
    Rows items,
    ValueChanged<String?> onChanged,
  ) => Padding(
    padding: const EdgeInsets.only(top: 12),
    child: DropdownButtonFormField<String>(
      key: ValueKey('$label$bookId${items.length}'),
      initialValue: value,
      isExpanded: true,
      decoration: InputDecoration(labelText: label),
      items: [
        for (final i in items)
          DropdownMenuItem(
            value: '${i['id']}',
            child: Text(
              '${_labelOf(i)}${i['published'] == false ? ' (unpublished)' : ''}',
              overflow: TextOverflow.ellipsis,
            ),
          ),
      ],
      onChanged: onChanged,
    ),
  );

  Widget stat(int n, String label) =>
      Expanded(child: _record('$n', label, const []));

  @override
  Widget build(BuildContext context) {
    final selected = books.where((b) => '${b['id']}' == bookId);
    final pdf = '/storage/books/$bookId/pdf';
    return PageList(
      children: [
        const Eyebrow('CONTENT LIBRARY'),
        const Text('Books, PDFs & Page Images', style: _heading),
        const Text(
          'Browse uploaded learning materials and manage their files in one place.',
        ),
        const SizedBox(height: 10),
        Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            stat(
              books.where((b) => b['pdf_available'] == true).length,
              'Books with PDFs',
            ),
            stat(
              pages.where((p) => p['image_storage_key'] != null).length,
              'Images in selected chapter',
            ),
            stat(pages.length, 'Pages in selected chapter'),
          ],
        ),
        pick('1. Choose a book', bookId, books, selectBook),
        if (busy != null) const LinearProgressIndicator(),
        if (selected.isNotEmpty) ...[
          Wrap(
            spacing: 8,
            children: [
              GradientButton(
                'Upload PDF',
                busy == null ? () => upload(pdf, true) : null,
              ),
              if (selected.first['pdf_available'] == true) ...[
                OutlinedButton(
                  onPressed: () => view(pdf),
                  child: const Text('Open PDF'),
                ),
                _delete(() => remove(pdf, 'PDF'), 'Remove PDF'),
              ],
            ],
          ),
          pick('2. Choose a chapter', chapterId, chapters, selectChapter),
        ],
        for (final page in pages)
          _record(
            'Page ${page['page_no']}',
            page['image_storage_key'] != null ? 'Image uploaded' : 'No image',
            [
              OutlinedButton(
                onPressed: busy == null
                    ? () => upload('/storage/pages/${page['id']}/image', false)
                    : null,
                child: const Text('Upload image'),
              ),
              if (page['image_storage_key'] != null) ...[
                OutlinedButton(
                  onPressed: () => view('/storage/pages/${page['id']}/image'),
                  child: const Text('View image'),
                ),
                _delete(
                  () => remove('/storage/pages/${page['id']}/image', 'image'),
                  'Remove image',
                ),
              ],
            ],
          ),
      ],
    );
  }
}

/// Registered Accounts directory.
class AccountsSection extends StatefulWidget {
  const AccountsSection({super.key});
  @override
  State<AccountsSection> createState() => _AccountsSectionState();
}

class _AccountsSectionState extends State<AccountsSection> {
  Rows accounts = [];

  Future<void> load() async {
    await runAction(
      context,
      () async => accounts = asItems(
        await Api.instance.get('/users/?skip=0&limit=100'),
      ),
    );
    if (mounted) setState(() {});
  }

  @override
  Widget build(BuildContext context) => PageList(
    children: [
      const Eyebrow('USER DIRECTORY'),
      const Text('Registered Accounts', style: _heading),
      const Text(
        'Load the account directory when you need to review registered users.',
      ),
      const SizedBox(height: 10),
      Text('${accounts.length} account(s) loaded'),
      GradientButton(
        accounts.isEmpty ? 'Load Accounts' : 'Refresh Accounts',
        load,
      ),
      for (final a in accounts)
        _record(
          '${a['full_name'] ?? a['name'] ?? ''}',
          '${a['email']}  ·  ${a['id']}',
          const [],
        ),
    ],
  );
}

/// Gesture & Lip-sync Lab.
class LabSection extends StatefulWidget {
  const LabSection({super.key});
  @override
  State<LabSection> createState() => _LabSectionState();
}

class _LabSectionState extends State<LabSection> {
  final audio = AudioPlayer();
  final text = TextEditingController(
    text: 'Hello! Today we will learn how plants make their own food using sunlight, water and air. Are you ready?',
  );
  Rows avatars = [], visemes = [];
  String? avatarId, result;
  String gesture = 'smile', language = 'English';
  int position = 0;
  bool busy = false;

  @override
  void initState() {
    super.initState();
    audio.onPositionChanged.listen((p) {
      if (mounted) setState(() => position = p.inMilliseconds);
    });
    load();
  }

  Future<void> load() async {
    await runAction(
      context,
      () async =>
          avatars = asItems(await Api.instance.get('/ai-tutor/admin/avatars')),
    );
    if (mounted) setState(() {});
  }

  @override
  void dispose() {
    audio.dispose();
    text.dispose();
    super.dispose();
  }

  Future<void> run(Future<void> Function() action) async {
    setState(() => busy = true);
    await runAction(context, action);
    if (mounted) setState(() => busy = false);
  }

  Widget pick(
    String label,
    String? value,
    Map<String, String> items,
    ValueChanged<String?> onChanged,
  ) => Padding(
    padding: const EdgeInsets.only(top: 12),
    child: DropdownButtonFormField<String>(
      initialValue: value,
      isExpanded: true,
      decoration: InputDecoration(labelText: label),
      items: [
        for (final e in items.entries)
          DropdownMenuItem(value: e.key, child: Text(e.value)),
      ],
      onChanged: onChanged,
    ),
  );

  @override
  Widget build(BuildContext context) => PageList(
    children: [
      const Eyebrow('TUTOR QUALITY ASSURANCE'),
      const Text('Gesture & Lip-sync Lab', style: _heading),
      const Text(
        'Test gesture payloads and inspect real speech-generated visemes.',
      ),
      const Divider(),
      const Text('Gesture test', style: _heading),
      pick('Avatar', avatarId, {
        for (final a in avatars) '${a['id']}': '${a['name']}',
      }, (v) => setState(() => avatarId = v)),
      pick('Gesture', gesture, {
        for (final g in const [
          'smile',
          'worry',
          'angry',
          'thinking',
          'listening',
        ])
          g: g,
      }, (v) => setState(() => gesture = v!)),
      const SizedBox(height: 10),
      GradientButton(
        'Test gesture',
        busy || avatarId == null
            ? null
            : () => run(() async {
                final r = await Api.instance.post(
                  '/ai-tutor/admin/avatars/$avatarId/gestures/test',
                  data: {'gesture': gesture, 'speaking': false},
                );
                result = const JsonEncoder.withIndent('  ').convert(r);
              }),
      ),
      if (result != null)
        SelectableText(
          result!,
          style: const TextStyle(fontFamily: 'monospace', fontSize: 11),
        ),
      const Divider(),
      const Text('Speech & lip-sync preview', style: _heading),
      pick('Language', language, const {
        'English': 'English',
        'Urdu': 'Urdu',
      }, (v) => setState(() => language = v!)),
      const SizedBox(height: 12),
      TextField(
        controller: text,
        maxLines: 3,
        maxLength: 1500,
        textDirection: language == 'Urdu'
            ? TextDirection.rtl
            : TextDirection.ltr,
        decoration: const InputDecoration(
          labelText: 'Speech text (maximum 1,500 characters)',
        ),
      ),
      GradientButton(
        'Generate speech preview',
        busy
            ? null
            : () => run(() async {
                if (text.text.trim().isEmpty)
                  throw Exception('Enter some text to speak.');
                await audio.stop();
                final r = await Api.instance.post(
                  '/ai-tutor/admin/speech/preview',
                  data: {'text': text.text.trim(), 'language': language},
                );
                visemes = asItems(r['visemes']);
                position = 0;
                await audio.play(
                  BytesSource(
                    base64Decode('${r['audio_base64']}'),
                    mimeType: '${r['audio_mime'] ?? 'audio/wav'}',
                  ),
                );
              }),
      ),
      Wrap(
        spacing: 4,
        children: [
          for (final v in visemes)
            Chip(
              backgroundColor:
                  position >= (v['start_ms'] as num) &&
                      position < (v['end_ms'] as num)
                  ? Theme.of(context).colorScheme.primaryContainer
                  : null,
              label: Text(
                '${v['viseme']}',
                style: const TextStyle(fontSize: 10),
              ),
            ),
        ],
      ),
    ],
  );
}
