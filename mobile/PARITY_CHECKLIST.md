# React to Flutter parity

Status: CHANGED = edited, not yet run. PRESENT = Flutter code exists, not compared with React. No item is verified.

| Area | Role | Status |
|---|---|---|
| Register and sign in | All | CHANGED |
| Dark mode | All | CHANGED (not checked screen by screen) |
| Lavender theme | All | CHANGED (fonts, icons, layouts differ) |
| Security screen access | All | CHANGED |
| Tasks: create, complete, edit, delete, admin filter and assign | Student, Admin | CHANGED (layout differs) |
| Dashboard | All | PRESENT |
| Curriculum, reader, reading progress, bookmarks | Student | PRESENT |
| AI Tutor | Student | PRESENT |
| Profile and parent invite | Student | PRESENT |
| Family: linking, consent, progress, curriculum, profile | Parent | PRESENT |
| Users, curriculum, tutor avatars, models | Admin | PRESENT |

## Task rules (app/routers/tasks.py)
- Admin: may create (assign) tasks, but cannot list, open, edit or delete student-owned tasks (backend change).
- Student: create and list only their own.
- Parent: listing returns 403, so there is no parent task screen.

AI tutor: per-viseme mouth shapes added in Flutter; not yet run on a device.

Added: end tutor session, open book PDF (needs flutter pub get). Not yet run.

Admin curriculum: added Open PDF and Publish/Unpublish for books. Not yet run.

App shell: drawer, brand, profile chip, sign out and top bar follow React AppLayout. Not yet run.

Rebuilt from React screenshots/code: Overview, parent Family tabs, Tasks, Security, sidebar, fonts, sign-in card. Not yet run. Admin Administration screens not restyled.

Admin: React navigation and Administration tabs added. Books & Content and Files & PDFs reuse the curriculum view; Gesture & Lip-sync Lab reuses avatars. Inner layouts not matched. Not yet run.

Admin tabs rebuilt to match React: Grades & Subjects, Books & Content, Files & PDFs (file picker upload), Accounts, Gesture Lab. Avatars and AI Models keep earlier Flutter layout. Not yet run.
