# Tutor Flutter Client

This is the Flutter client for the existing FastAPI Tutor backend.

## Included functionality

- Student and parent sign-in with access-token refresh.
- Secure native access-token storage and persistent native refresh-cookie storage.
- Browser-managed HTTP-only refresh cookies for Flutter Web (backend CORS must allow credentials).
- Curriculum navigation: grades, subjects, books, chapters, and pages.
- Page reading with real elapsed-time tracking and 30-second progress writes.
- Page bookmarks and bookmark deletion.
- Tutor avatar selection, persisted chat history per session, English/Urdu input and RTL message rendering.
- Server-generated speech playback and timestamp-driven mouth animation using returned visemes.
- Gesture rendering for `smile`, `worry`, `angry`, `thinking`, and `listening`; gesture-specific images are used when supplied by the API.
- Parent linked-child listing, invite-code linking, and tutor-consent grant/revoke controls.
- Responsive navigation for narrow/mobile and wide/desktop layouts.

## Backend URL configuration

The default API URL is `http://127.0.0.1:8000`. Override it at build/run time with `--dart-define=API_BASE_URL=...`.

Examples:

```bash
# Flutter Web on the same machine as the API
flutter run -d chrome --dart-define=API_BASE_URL=http://127.0.0.1:8000

# Android phone connected to the same LAN as the backend host
# Replace 192.168.1.10 with the backend host's LAN IP.
flutter build apk --release --dart-define=API_BASE_URL=http://192.168.1.10:8000

# Production
flutter build apk --release --dart-define=API_BASE_URL=https://your-api.example.com
flutter build web --release --dart-define=API_BASE_URL=https://your-api.example.com
```

Do not use `127.0.0.1` as the API host on a physical Android phone; it refers to the phone itself. Use the backend host's reachable LAN address or HTTPS domain. The Android manifest currently permits cleartext HTTP for local development. Use HTTPS for production deployments.

For Flutter Web, the FastAPI backend must return an explicit allowed origin and `Access-Control-Allow-Credentials: true`; wildcard origins cannot be used with credentialed cookies. The refresh cookie must have appropriate `SameSite` and `Secure` attributes for the deployment topology.

## Local validation (no emulator required)

Run from this directory:

```bash
flutter pub get
dart format --output=none --set-exit-if-changed lib test
flutter analyze
flutter test
flutter build web --release --dart-define=API_BASE_URL=https://your-api.example.com
```

Build an Android APK without starting an emulator:

```bash
flutter build apk --release --dart-define=API_BASE_URL=https://your-api.example.com
```

The APK is written to `build/app/outputs/flutter-apk/app-release.apk`.

For Linux desktop, install the Flutter Linux build prerequisites (`clang`, `cmake`, `ninja-build`, `pkg-config`, `libgtk-3-dev`, and `libsecret-1-dev`), then run:

```bash
flutter build linux --release --dart-define=API_BASE_URL=https://your-api.example.com
```

## Backend API contract used

The client calls the existing endpoints:

- `/auth/login`, `/auth/refresh`, `/auth/me`, `/auth/logout`
- `/curriculum/grades`, `/curriculum/grades/{grade_id}/subjects`, `/curriculum/subjects/{subject_id}/books`, `/curriculum/books/{book_id}/chapters`, `/curriculum/chapters/{chapter_id}/pages`
- `/reading-progress/{book_id}`
- `/bookmarks`
- `/ai-tutor/avatars`, `/ai-tutor/sessions`, `/ai-tutor/sessions/{session_id}/messages`, `/ai-tutor/sessions/{session_id}/chat`, `/ai-tutor/sessions/{session_id}/messages/{message_id}/speech`
- `/family/children`, `/family/link`, `/family/children/{student_id}/consent`, `/family/children/{student_id}/consent/revoke`

The parent enters the six-character invite code generated/shared by the student. The student-side invite-generation API was not added here because its exact implemented route was not available in the supplied mobile source; no speculative route has been introduced.

## Release signing

The Android Gradle configuration currently uses the debug signing key for release builds. This is suitable only for internal testing. Configure a private release keystore and signing properties before publishing to an app store. Never commit the keystore or signing passwords.

## Run, test and build

Start the FastAPI backend first, then from this folder:

    flutter pub get
    dart format lib test
    flutter analyze
    flutter test

Set the backend URL with `API_BASE_URL` (default `http://127.0.0.1:8000`):

    # Android emulator
    flutter run --dart-define=API_BASE_URL=http://10.0.2.2:8000
    # Physical phone (use your computer's LAN IP)
    flutter run --dart-define=API_BASE_URL=http://192.168.1.10:8000
    # APK
    flutter build apk --release --dart-define=API_BASE_URL=https://your-server.example

Release builds need an HTTPS backend unless your Android config allows cleartext traffic.
