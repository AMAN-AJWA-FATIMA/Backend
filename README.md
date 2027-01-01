# Backend — AI Tutor and Learning Management Platform

[![Backend CI](https://github.com/AMAN-AJWA-FATIMA/Backend/actions/workflows/ci.yml/badge.svg)](https://github.com/AMAN-AJWA-FATIMA/Backend/actions/workflows/ci.yml)

A FastAPI-based backend for authentication, role-based access, curriculum delivery, reading progress, family relationships, file storage, and AI Tutor workflows. The repository also contains browser and mobile clients.

## Project at a glance

- **Backend:** Python 3.12, FastAPI, SQLAlchemy 2, Pydantic Settings
- **Database:** PostgreSQL 16, managed with Alembic
- **Authentication:** JWT access/refresh tokens and Argon2 password hashing
- **Web clients:** Legacy HTML/CSS/JavaScript interface and React/Vite application
- **Mobile client:** Flutter
- **Storage:** Local filesystem and configured S3-compatible storage providers
- **AI Tutor:** Provider integration, local model management, avatar assets, speech synthesis and viseme data
- **Quality tools:** Pytest, Ruff, Vitest, ESLint and GitHub Actions

For the formal functional and non-functional requirements, see [`spec.md`](spec.md).

## Main capabilities

- User registration, login, token refresh and logout.
- Student, parent and administrator workflows with backend authorization.
- Task management.
- Curriculum hierarchy: grades, subjects, books, chapters and pages.
- Student and parent profiles, family invitations, linking and tutor-consent controls.
- Reading progress and bookmarks.
- Book PDF and page-image storage.
- AI Tutor administration and student-facing tutor workflows.
- Avatar and gesture assets, speech preview, AI model configuration and local model management.

### User Registration and Roles

- Public registration supports two account roles: `student` and `parent`. The default role is `student` when no role is specified. Administrator accounts cannot be created through public registration.

- When a parent registers, the application creates a parent profile automatically. However, registration does not automatically link the parent to a student. The parent must use the student's invite code to establish the family link.



The exact API contract is available from the running application at `/docs` and `/openapi.json`.

## Repository layout

```text
.
├── app/
│   ├── core/             # Settings, database, security and rate limiting
│   ├── dependencies/     # Authentication, permissions and family access
│   ├── models/           # SQLAlchemy models
│   ├── routers/           # FastAPI route modules
│   ├── schemas/           # Pydantic schemas
│   └── services/          # AI Tutor, storage, speech and related services
├── alembic/               # Database migration environment and revisions
├── frontend/              # React/Vite application
├── mobile/                # Flutter application
├── web/                   # Legacy browser application
├── tests/                 # Backend tests
│   └── web/                # Legacy browser application tests
├── scripts/               # Administrative and seed scripts
├── postman/               # Postman collections
├── docker/                # Docker support configuration
├── Dockerfile
├── docker-compose.yml
├── docker-compose.prod.yml
├── requirements.txt
├── .env.example
├── README.md
└── spec.md
```

## Prerequisites

For native backend development:

- Python 3.12
- PostgreSQL 16
- Git

For React development and web tests:

- Node.js 20.19.0+, 22.12.0+, or 24+
- npm

For Flutter development:

- Flutter SDK compatible with the constraints in `mobile/pubspec.yaml`
- The platform tooling required by the target (web, Android or iOS)

For containerized development:

- Docker Engine
- Docker Compose plugin

Install eSpeak NG on Linux if using the server-side speech synthesis path.

## Getting started — native backend

### 1. Clone the repository

```bash
git clone https://github.com/AMAN-AJWA-FATIMA/Backend.git
cd Backend
```

### 2. Create and activate a virtual environment

```bash
python3.12 -m venv .venv
source .venv/bin/activate
```

### 3. Install Python dependencies

```bash
python -m pip install --upgrade pip
pip install -r requirements.txt
```

### 4. Create the database

Create a PostgreSQL database and a dedicated application user. For example, on a local PostgreSQL installation:

```bash
sudo -u postgres createuser --pwprompt task_management_app
sudo -u postgres createdb -O task_management_app task_management_db
```

Use the credentials you configured when creating the database in the next step.

### 5. Configure environment variables

```bash
cp .env.example .env
```

Edit `.env`. The application settings require these database and authentication values:

```dotenv
DB_HOST=127.0.0.1
DB_PORT=5432
DB_NAME=task_management_db
DB_USER=task_management_app
DB_PASSWORD=replace_with_database_password
JWT_SECRET_KEY=replace_with_a_strong_random_secret
```

Generate a JWT secret, for example:

```bash
openssl rand -hex 32
```

Optional settings control token lifetimes, storage providers, AI provider credentials, local models and text-to-speech. Configure only integrations you intend to use. The Docker Compose files also use `POSTGRES_USER`, `POSTGRES_PASSWORD` and `POSTGRES_DB` for the database container; these are separate from the application's `DB_*` connection settings.

Never commit `.env` or expose its secrets.

### 6. Apply database migrations

Run from the repository root with the virtual environment activated:

```bash
alembic upgrade head
```

### 7. Start the API

```bash
uvicorn app.main:app --reload
```

The native development server listens on `http://127.0.0.1:8000` by default.

| Resource | URL |
|---|---|
| Legacy web application | `http://127.0.0.1:8000/` |
| API documentation | `http://127.0.0.1:8000/docs` |
| ReDoc | `http://127.0.0.1:8000/redoc` |
| OpenAPI schema | `http://127.0.0.1:8000/openapi.json` |
| Health check | `http://127.0.0.1:8000/health` |

The React application is served at `/app` only when the production build exists in `frontend/dist/`.

## Running the web clients

### Legacy web application

The legacy browser application is in `web/` and is served by FastAPI at `/`. Its static files are mounted under `/web`.

### React application

The React source is in `frontend/`. The Vite development server is configured for `127.0.0.1:5173` and proxies API requests to `http://127.0.0.1:8000`.

```bash
cd frontend
npm ci
npm run dev
```

Useful commands:

```bash
npm run lint
npm test
npm run build
npm run preview
```

The production build is generated in `frontend/dist/`. Build it before starting or packaging the backend if the `/app` interface is required:

```bash
npm run build
```

**Docker development note:** the development Compose configuration publishes the API on host port `8001` (`8001:8000`), while the current Vite proxy target is `127.0.0.1:8000`. If using Vite with the Docker API, update the proxy target for that development session/configuration or run the native API on port 8000.

## Running the Flutter Client

The Flutter mobile application is located in `mobile/`. It supports Android, Web, and Linux desktop builds.

### Prerequisites

- Flutter SDK 3.50.4 (stable), with Dart 3.14.4.
- Android SDK for Android builds.
- Linux desktop build dependencies for Linux builds.

### Install Dependencies

```bash
cd mobile
flutter --version
flutter pub get
```

### Run Locally

```bash
flutter run --dart-define=API_BASE_URL=http://127.0.0.1:8000
```

The API base URL depends on where the application is running:

| Environment | API URL |
|---|---|
| Local computer / Flutter Web | `http://127.0.0.1:8000` |
| Android emulator | `http://10.0.2.2:8000` |
| Physical Android device | `http://YOUR_COMPUTER_LAN_IP:8000` |
| Production | Your HTTPS backend URL |

For a physical Android device, replace `YOUR_COMPUTER_LAN_IP` with the computer's reachable LAN IP address. The phone and computer must be able to communicate over the network.

Override the API URL using:

```bash
--dart-define=API_BASE_URL=https://your-api.example.com
```

### Run Tests and Static Analysis

```bash
dart format --output=none --set-exit-if-changed lib test
flutter analyze
flutter test
```

### Build the Application

Android APK:

```bash
flutter build apk --release --dart-define=API_BASE_URL=https://your-api.example.com
```

Output: `build/app/outputs/flutter-apk/app-release.apk`

Flutter Web:

```bash
flutter build web --release --dart-define=API_BASE_URL=https://your-api.example.com
```

Linux desktop:

```bash
flutter build linux --release
```

For detailed platform-specific instructions, networking requirements, and troubleshooting, see [`mobile/README.md`](mobile/README.md).

## Administrator and curriculum utilities

Create an administrator using the repository script:

```bash
python scripts/create_admin.py
```

Load development curriculum seed data:

```bash
python scripts/seed_curriculum.py
```

Review each script's prompts and behavior before running it against a non-development database.

## Testing and code quality

Run backend checks from the repository root:

```bash
ruff check . --exclude .venv
ruff format --check app tests
pytest -q
```

Run React checks:

```bash
cd frontend
npm ci
npm run lint
npm test
npm run build
```

Run legacy web tests:

```bash
cd tests/web
npm ci
npm test
```
## Continuous Integration

The project uses separate GitHub Actions workflows for backend, web, and Flutter validation.

- **`.github/workflows/ci.yml`** — Runs backend linting and tests, PostgreSQL migration verification, React checks and builds, and legacy web tests.
- **`.github/workflows/flutter-mobile.yml`** — Runs Flutter formatting checks, static analysis, Flutter tests, and release builds for Android APK, Web, and Linux desktop.

Both workflows run automatically for their configured push and pull request events. Check the GitHub Actions results for the relevant commit to verify the actual status of each workflow.

## API and Postman

- Interactive API documentation: `/docs`
- OpenAPI schema: `/openapi.json`
- Postman collections: `postman/`

Use test credentials and environment-specific collection variables. Do not commit real tokens, passwords or private credentials to Postman collections.

## Deployment

The application runs on native Linux using **systemd** to manage the FastAPI backend and **Caddy** as the HTTPS reverse proxy.

- Backend address: `127.0.0.1:8000`
- Application directory: `/opt/backend`
- Service account: `backend`
- Database: PostgreSQL
- Local HTTPS address: `https://localhost`

### Fresh installation

These instructions are for a new installation. Do not run them over an existing deployment.

#### 1. Install prerequisites

Install Git, Python 3.12 with virtual environment support, PostgreSQL and eSpeak NG.

On Ubuntu:

```bash
sudo apt update
sudo apt install -y git python3.12 python3.12-venv postgresql espeak-ng
```

Ensure Python 3.12 and its `venv` support are installed.

Install Caddy using its official Ubuntu installation instructions.

#### 2. Create the application account

```bash
sudo useradd --system --create-home --home-dir /var/lib/backend --shell /usr/sbin/nologin backend

sudo install -d -o backend -g backend /opt/backend
```

#### 3. Clone the repository

```bash
sudo -u backend git clone https://github.com/AMAN-AJWA-FATIMA/Backend.git /opt/backend
```

#### 4. Create the Python environment

```bash
sudo -u backend python3.12 -m venv /opt/backend/.venv

sudo -u backend /opt/backend/.venv/bin/pip install --upgrade pip

sudo -u backend /opt/backend/.venv/bin/pip install -r /opt/backend/requirements.txt
```

#### 4b. Build the React application

The built files are not stored in Git, and `/app` is only served when they exist. Install Node.js 20 or newer using the official Node.js instructions, then run:

```bash
sudo -H -u backend sh -c 'cd /opt/backend/frontend && npm ci && npm run build'
```

Run this again after updating the code, then restart the service with `sudo systemctl restart backend`.

#### 5. Configure environment variables

Create the environment file:

```bash
sudo nano /opt/backend/.env
```

Configure the required database, authentication, storage and AI provider settings.

Generate a secure JWT secret:

```bash
openssl rand -hex 32
```

Set file permissions:

```bash
sudo chown backend:backend /opt/backend/.env
sudo chmod 600 /opt/backend/.env
```

Create the files directory if required:

```bash
sudo -u backend mkdir -p /opt/backend/files
```

#### 6. Configure PostgreSQL

Start and enable PostgreSQL:

```bash
sudo systemctl enable --now postgresql
```

Create the application database user and database:

```bash
sudo -u postgres createuser --pwprompt task_management_app

sudo -u postgres createdb -O task_management_app task_management_db
```

Configure the matching database credentials in `/opt/backend/.env`.

#### 7. Apply database migrations

```bash
sudo -u backend sh -c 'cd /opt/backend && /opt/backend/.venv/bin/alembic upgrade head'
```

#### 8. Configure systemd

Create the service file:

```bash
sudo nano /etc/systemd/system/backend.service
```

Add:

```ini
[Unit]
Description=Backend FastAPI Application
After=network.target postgresql.service

[Service]
User=backend
Group=backend
WorkingDirectory=/opt/backend
EnvironmentFile=/opt/backend/.env
ExecStart=/opt/backend/.venv/bin/uvicorn app.main:app --host 127.0.0.1 --port 8000 --proxy-headers --forwarded-allow-ips=127.0.0.1
Restart=always
RestartSec=5

[Install]
WantedBy=multi-user.target
```

Enable and start the service:

```bash
sudo systemctl daemon-reload
sudo systemctl enable --now backend
```

#### 9. Configure Caddy

Edit the native Caddy configuration:

```bash
sudo nano /etc/caddy/Caddyfile
```

Use:

```caddyfile
localhost {
    tls internal
    encode gzip
    reverse_proxy 127.0.0.1:8000
}
```

Validate and start Caddy:

```bash
sudo caddy validate --config /etc/caddy/Caddyfile
sudo systemctl enable --now caddy
sudo systemctl reload caddy
```

#### 10. Verify the deployment

Check the backend:

```bash
sudo systemctl status backend
```

Check Caddy:

```bash
sudo systemctl status caddy
```

Check the health endpoint:

```bash
curl -f https://localhost/health
```

The expected response is:

```json
{"status":"healthy"}
```

### Existing installations

Before updating an existing deployment:

- Review application changes and database migrations.
- Back up the PostgreSQL database.
- Preserve `/opt/backend/.env`.
- Preserve uploaded files and model data.
- Review existing systemd service files and overrides.
- Preserve the existing Caddy configuration.
- Apply migrations only after reviewing them.
- Restart the backend after a verified application update.

Run Alembic commands from `/opt/backend` using the application's virtual environment.

Do not use destructive synchronization options such as `rsync --delete` without a reviewed recovery plan.

### Deployment notes

- The native deployment uses systemd and Caddy; Docker is not required.
- FastAPI is bound to `127.0.0.1:8000` and is not directly exposed to external interfaces.
- Caddy provides HTTPS and reverse-proxy functionality.
- Production credentials must remain outside version control.
- Database backups and persistent file/model data must be protected during maintenance.

## Security notes

- Keep secrets in private environment configuration.
- Use a unique, strong JWT signing secret.
- Restrict database and storage access.
- Use HTTPS in deployments that handle real user credentials or data.
- Keep authorization checks on the backend; frontend route protection alone is not an access-control boundary.
- Back up the database and persistent file/model data before maintenance.

For detailed system requirements and behavior, see [`spec.md`](spec.md).

## Further documentation

- [`spec.md`](spec.md) — formal software requirements and system specification
- [`mobile/README.md`](mobile/README.md) — Flutter client instructions
- [`frontend/`](frontend/) — React application source
- [`services/ditto/README.md`](services/ditto/README.md) — optional Ditto integration, if present
- [GitHub repository](https://github.com/AMAN-AJWA-FATIMA/Backend)
