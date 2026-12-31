import 'package:flutter/material.dart';

import '../admin/admin_models.dart';
import '../admin/admin_tutors.dart';
import 'admin_portal.dart';
import 'react_screens.dart';

/// React AdminManagement: heading and the seven section tabs.
class AdminHubScreen extends StatefulWidget {
  const AdminHubScreen({super.key, required this.currentUserId});
  final int currentUserId;
  @override
  State<AdminHubScreen> createState() => _AdminHubScreenState();
}

class _AdminHubScreenState extends State<AdminHubScreen> {
  static const labels = [
    'Avatars',
    'AI Models',
    'Grades & Subjects',
    'Books & Content',
    'Files & PDFs',
    'Accounts',
    'Gesture & Lip-sync Lab',
  ];
  int tab = 0;

  Widget section() => switch (tab) {
    1 => const AdminModelsScreen(),
    2 => const CurriculumRecords(),
    3 => const BooksSection(),
    4 => const FilesSection(),
    5 => const AccountsSection(),
    6 => const LabSection(),
    _ => const AdminTutorsScreen(),
  };

  @override
  Widget build(BuildContext context) => Column(
    crossAxisAlignment: CrossAxisAlignment.stretch,
    children: [
      const Padding(
        padding: EdgeInsets.fromLTRB(16, 4, 16, 8),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Eyebrow('PLATFORM MANAGEMENT'),
            Text(
              'AI Tutor Administration',
              style: TextStyle(
                fontFamily: 'Manrope',
                fontSize: 20,
                fontWeight: FontWeight.w700,
              ),
            ),
            Text(
              'Manage tutor identities, visual expressions, AI models, and lip-sync settings.',
              style: TextStyle(fontSize: 12),
            ),
          ],
        ),
      ),
      SingleChildScrollView(
        scrollDirection: Axis.horizontal,
        padding: const EdgeInsets.symmetric(horizontal: 16),
        child: Row(
          children: [
            for (var i = 0; i < labels.length; i++)
              Padding(
                padding: const EdgeInsets.only(right: 6),
                child: ChoiceChip(
                  label: Text(labels[i]),
                  showCheckmark: false,
                  selected: tab == i,
                  onSelected: (_) => setState(() => tab = i),
                ),
              ),
          ],
        ),
      ),
      Expanded(
        child: KeyedSubtree(key: ValueKey(tab), child: section()),
      ),
    ],
  );
}
