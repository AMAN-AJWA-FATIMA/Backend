# Backend — AI Tutor & Learning Management Platform

[![Backend CI](https://github.com/AMAN-AJWA-FATIMA/Backend/actions/workflows/ci.yml/badge.svg)](https://github.com/AMAN-AJWA-FATIMA/Backend/actions/workflows/ci.yml)

A Python-based backend and web application providing authentication, role-based access control, curriculum management, parent–student relationships, file storage, reading progress, and an AI Tutor with avatar, speech, and lip-sync capabilities.

The repository includes two web interfaces:

- **Legacy interface:** served at `/`.
- **React application:** served at `/app` when the React production build exists.

The application supports Docker-based development and a native Linux deployment using systemd.

---

## Contents

- [Features](#features)
- [Technology Stack](#technology-stack)
- [Architecture](#architecture)
- [Getting Started](#getting-started)
- [Environment Configuration](#environment-configuration)
- [Frontend Applications](#frontend-applications)
- [Authentication and Authorization](#authentication-and-authorization)
- [Curriculum and Reading](#curriculum-and-reading)
- [File Storage](#file-storage)
- [AI Tutor](#ai-tutor)
- [Database and Migrations](#database-and-migrations)
- [Administrator Setup](#administrator-setup)
- [Testing and CI](#testing-and-ci)
- [Postman Collections](#postman-collections)
- [Deployment](#deployment)
- [Security](#security)
- [Project Structure](#project-structure)
- [Optional Ditto Integration](#optional-ditto-integration)

---

## Features

### Backend

- User registration and authentication.
- JWT access and refresh-token authentication.
- Argon2 password hashing.
- Student, parent, and administrator roles.
- Task management.
- Curriculum management with grades, subjects, books, chapters, and pages.
- Student profiles and parent–student relationships.
- Parent invitation and consent workflows.
- Private file storage and signed URLs.
- Reading progress tracking.
- Bookmarks.
- AI Tutor sessions and persisted conversations.
- AI model configuration and local model management.
- Sensitive-endpoint rate limiting.

### Web applications

- Responsive legacy web interface.
- React application built with Vite.
- Protected frontend routes.
- Administrator and student workspaces.
- Curriculum and reading interfaces.
- AI Tutor student interface.
- AI Tutor administration and avatar management.

---

## Technology Stack

| Area | Technologies |
|---|---|
| Backend | Python 3.12, FastAPI |
| Validation | Pydantic |
| ORM | SQLAlchemy 2 |
| Database | PostgreSQL 16 |
| Migrations | Alembic |
| Authentication | JWT, Argon2 |
| Storage | Local filesystem, S3-compatible storage |
| Containers | Docker, Docker Compose |
| Reverse proxy | Caddy |
| Legacy frontend | HTML, CSS, JavaScript |
| React frontend | React, React Router, Vite |
| Frontend icons | Lucide React |
| Speech | eSpeak NG, browser Web Speech API |
| Avatar rendering | SVG, JavaScript, viseme animation |
| Backend testing | Pytest |
| Frontend testing | Vitest, Node.js test runner |
| Code quality | Ruff, ESLint |
| CI | GitHub Actions |

---

## Architecture

```text
                         Browser
                            |
                            v
                    Caddy / HTTPS
                            |
                            v
                     FastAPI Backend
                            |
             +--------------+--------------+
             |              |              |
             v              v              v
        PostgreSQL       Storage       AI Providers
             |              |              |
             |              |         OpenRouter /
             |              |         Local Models
             |
             v
       SQLAlchemy + Alembic

       Frontend applications
       ---------------------
       /       -> Legacy web/
       /app    -> React frontend/dist/
```

The React application and legacy interface are separate frontend applications served by the same FastAPI backend.

---

## Getting Started

### Prerequisites

- Python 3.12
- PostgreSQL 16
- Git
- Node.js 20 or compatible version
- npm
- Docker Engine and Docker Compose (for containerized development)

For native speech synthesis, install eSpeak NG on Linux.

### Clone the repository

```bash
git clone https://github.com/AMAN-AJWA-FATIMA/Backend.git
cd Backend
```

### Create a Python environment

```bash
python3.12 -m venv .venv
source .venv/bin/activate
```

If Python 3.12 is available as `python3`, use:

```bash
python3 -m venv .venv
source .venv/bin/activate
```

### Install backend dependencies

```bash
python -m pip install --upgrade pip
pip install -r requirements.txt
```

### Configure environment variables

```bash
cp .env.example .env
```

Edit `.env` and configure the database, authentication, storage, and AI provider settings.

Do not commit `.env` or expose its values.

### Run database migrations

```bash
alembic upgrade head
```

### Start the backend

```bash
uvicorn app.main:app --reload
```

The development server is available at:

| Resource | URL |
|---|---|
| Legacy interface | http://127.0.0.1:8000/ |
| React application | http://127.0.0.1:8000/app |
| API documentation | http://127.0.0.1:8000/docs |
| ReDoc | http://127.0.0.1:8000/redoc |
| Health check | http://127.0.0.1:8000/health |

The React route requires a built `frontend/dist` directory.

---

## Environment Configuration

The `.env.example` file documents the environment-variable names used by the application and Docker configuration. It lists variable names without assigning values. Create and configure your `.env` file separately.

### Configuration variables

| Category | Variables |
|---|---|
| PostgreSQL container | `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB` |
| Database connection | `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASSWORD` |
| Authentication | `JWT_SECRET_KEY`, `ACCESS_TOKEN_EXPIRE_MINUTES`, `REFRESH_TOKEN_EXPIRE_DAYS` |
| API | `API_PORT` |
| Storage | `STORAGE_PROVIDER`, `FILES_DIRECTORY`, `STORAGE_BUCKET_NAME`, `STORAGE_SIGNED_URL_EXPIRE_SECONDS` |
| Cloudflare R2 | `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET_NAME`, `R2_ENDPOINT_URL` |
| Backblaze B2 | `B2_ENDPOINT_URL`, `B2_REGION`, `B2_ACCESS_KEY_ID`, `B2_SECRET_ACCESS_KEY`, `B2_BUCKET_NAME` |
| AI providers | `OPENAI_API_KEY`, `OPENROUTER_API_KEY` |

Configure only the variables required by your selected deployment, database, storage provider, and AI provider.

Generate a strong JWT signing secret:

```bash
openssl rand -hex 32
```

Keep actual credentials in the private `.env` file. Never commit secrets or expose them in screenshots, logs, Postman collections, or source code.

---

## Frontend Applications

The repository contains two frontend applications.

### Frontend separation and development ports

The repository contains two independent frontend applications. They have separate source code, development workflows, and development servers.

| Application | Technology | Development URL | Production URL |
|---|---|---|---|
| Legacy frontend | HTML, CSS, JavaScript | `http://127.0.0.1:8000/` | `/` |
| React frontend | React, Vite | `http://127.0.0.1:5173/app/` | `/app` |

**Legacy frontend**
- Source: `web/`
- Served directly by FastAPI.
- Does not require a separate frontend development server.

**React frontend**
- Source: `frontend/`
- Uses Vite as its independent development server.
- Start it with `cd frontend && npm run dev`.
- Uses port `5173` with `strictPort: true`.
- Its configured API proxy target is `http://127.0.0.1:8000`.

## Flutter Client

The project includes a Flutter client that is being developed alongside the existing React frontend. Both interfaces use the existing FastAPI backend and are being designed to provide a consistent user experience across platforms.

### Development Environment

- **Flutter:** 3.50.4
- **Dart:** 3.14.4
- **Development platform:** Linux
- **Current testing target:** Google Chrome
- **Backend:** Existing FastAPI application

### Setup

Install Flutter and ensure that the Flutter SDK's `bin` directory is included in your `PATH`.

For the current Linux development environment:

```bash
export PATH="$HOME/development/flutter/bin:$PATH"
flutter --version
flutter doctor
```

Navigate to the Flutter project directory:

```bash
cd mobile
flutter pub get
```

### Run in Chrome

Flutter is currently being tested through Chrome:

```bash
flutter devices
flutter run -d chrome
```

To build the Flutter web application:

```bash
flutter build web
```

### Code Analysis and Tests

Run static analysis:

```bash
flutter analyze
```

Run Flutter tests:

```bash
flutter test
```

### Android Emulator Testing

Android emulator testing is currently deferred because the emulator causes significant system hangs and resource consumption on the development laptop.

Chrome is being used as the current Flutter development and testing target to maintain development productivity. Android-specific testing and verification remain pending.

### Interface Consistency

The Flutter and React interfaces are being developed with a consistent visual design approach. The objective is to maintain similar layouts, navigation patterns, colors, typography, and user interactions across both frontends while respecting the platform-specific behavior of Flutter.

The Flutter client is intended to use the existing FastAPI APIs rather than introduce a separate backend.

**Backend development ports**

| Environment | API host port | PostgreSQL host port |
|---|---:|---:|
| Native development | 8000 | Depends on PostgreSQL configuration |
| Docker development | 8001 | 5433 |
| Docker API container | 8000 | 5432 |

When using Docker development with the React Vite server, ensure its API proxy target matches the Docker API host port (`8001`). The current Vite configuration targets port `8000`, which is suitable when the native backend is running on that port.

**Production architecture**

Both frontends are served through the same FastAPI application and public domain. They do not require separate public ports:

- `/` serves the legacy frontend.
- `/app` serves the React frontend.
- `/api` routes and other backend endpoints are handled by FastAPI as configured.

The React development server is not required in production. Build React using `npm run build` and deploy the generated `frontend/dist/` directory.

### Legacy frontend

Location:

```text
web/
```

The legacy application uses HTML, CSS, and JavaScript.

FastAPI serves it at:

```text
/
```

Its static assets are available under:

```text
/web/
```

### React frontend

Location:

```text
frontend/
```

The React application uses:

- React
- React Router
- Vite
- Lucide React
- Vitest
- ESLint

Build and development commands:

```bash
cd frontend

npm ci
npm run dev
npm run lint
npm test
npm run build
```

Available scripts:

| Command | Purpose |
|---|---|
| `npm run dev` | Start Vite development server |
| `npm run lint` | Run ESLint |
| `npm test` | Run frontend tests |
| `npm run build` | Generate production build |
| `npm run preview` | Preview production build |

The production build is generated in:

```text
frontend/dist/
```

FastAPI conditionally serves the build:

| Route | Purpose |
|---|---|
| `/app` | React application |
| `/app/{path}` | React client-side routes |
| `/app/assets/` | React static assets |

Build the React application before packaging or deploying it if the React interface is required.

---

## Authentication and Authorization

The application uses JWT-based authentication and role-based authorization.

### Roles

| Role | Capabilities |
|---|---|
| Student | Student workspace, curriculum, reading, AI Tutor |
| Parent | Linked-child access and parental workflows |
| Administrator | Administrative operations and management |

Public registration supports student and parent accounts.

Administrator accounts are created separately using the administrator CLI script.

### Authentication behavior

- Passwords are hashed using Argon2id.
- Access tokens have a 15-minute lifetime.
- Refresh tokens have a 14-day lifetime.
- Refresh tokens are hashed before database storage.
- Refresh tokens can be revoked.
- Protected endpoints enforce authorization through backend dependencies.

Frontend navigation is not a substitute for backend authorization.

---

## Curriculum and Reading

The curriculum hierarchy is:

```text
Grade
  └── Subject
       └── Book
            └── Chapter
                 └── Page
```

The backend provides operations for managing and retrieving curriculum data.

### Reading progress

- Progress is associated with the authenticated student and book.
- A page must belong to the specified book.
- Books must be published and available to the student's grade.
- Progress updates use an upsert operation.
- Reading-time values are validated.
- Progress records are isolated by student ownership.

### Bookmarks

- Students can bookmark pages in eligible books.
- Duplicate bookmarks are prevented.
- Bookmark retrieval is restricted to the authenticated student.
- Unpublished or out-of-grade books are excluded from normal student listings.

---

## File Storage

The application supports local storage and S3-compatible object storage.

Backblaze B2 can be configured through the S3-compatible storage settings.

### File handling

| File category | Maximum size |
|---|---:|
| PDF | 50 MB |
| Images | 10 MB |

Supported image formats include JPEG, PNG, and WebP.

The storage implementation includes:

- File type and signature validation.
- Private object storage.
- Expiring signed URLs.
- HMAC-protected local signed URLs.
- Configurable storage providers.

Production storage credentials must remain server-side.

---

## AI Tutor

The AI Tutor provides an interactive tutoring experience for students and administrative tools for managing avatars and AI models.

### Administrator capabilities

The AI Tutor administration interface supports:

- Avatar creation and management.
- Avatar image uploads.
- Gesture-specific image management.
- Facial expression configuration.
- Custom mouth-anchor positioning.
- Speech preview.
- External AI model configuration.
- Local model configuration.
- Model download and management operations.
- Model testing.

### Student capabilities

The student interface supports:

- Available tutor avatar listing.
- Tutor session creation and management.
- Chat messages.
- Persisted conversation history.
- Speech playback for tutor responses.
- Gesture and expression changes.

Student sessions and messages are protected by ownership checks.

### Parental consent

AI Tutor access requires parental consent.

The backend verifies that:

- Consent has been granted.
- The consent record identifies a parent.
- The parent is currently linked to the student.

Revoking consent clears the recorded consent state and blocks further access to protected AI Tutor operations.

### Avatar gestures

The implemented gesture set includes:

- Smile
- Worry
- Angry
- Thinking
- Listening

### Speech and lip-sync

The application supports English and Urdu speech workflows.

The speech pipeline includes:

1. Speech generation through the configured speech service.
2. Phoneme-to-viseme mapping.
3. Viseme timeline construction.
4. Browser-side mouth-shape rendering.
5. Timeline playback synchronized with the available audio clock.

The shared viseme contract contains **14 visemes**:

| Viseme | Description |
|---|---|
| REST | Neutral or closed mouth |
| MBP | Pressed lips |
| FV | Lower lip against upper teeth |
| TH | Tongue between teeth |
| AA | Wide-open vowel |
| EH | Mid-open vowel |
| IH | Narrow spread vowel |
| OH | Rounded open vowel |
| UW | Small rounded vowel |
| SH | Pursed mouth |
| SZ | Teeth together |
| TDN | Tongue-tip contact |
| KG | Back-of-mouth consonants |
| NEUT | Relaxed neutral vowel |

The SVG renderer blends mouth-shape parameters to produce transitions between visemes.

### Custom avatar limitations

Custom uploaded images support actual viseme mouth animation when a valid `mouth_anchor` has been configured.

The anchor defines the mouth position and width relative to the source image.

Without a configured mouth anchor, an uploaded image can show a speaking pulse but does not receive the full animated viseme mouth overlay.

Gesture-specific images should use compatible dimensions and mouth positioning for consistent animation.

### Browser speech fallback

Browser-native speech synthesis is available as a fallback.

Browser speech synthesis does not reliably expose phoneme-level timestamps. Consequently, its estimated viseme timeline is approximate and should not be treated as exact phoneme synchronization.

Voice availability and pronunciation depend on the browser and operating system. Urdu playback requires a suitable Urdu voice to be available.

### AI providers and local models

The backend supports configured external and local AI model workflows.

Model availability depends on:

- Provider configuration.
- Model download and validation.
- Available storage.
- Runtime dependencies.
- Hardware resources.
- Successful model testing.

A configured model should not be assumed to be ready for student inference until it has been downloaded, validated, and tested.

---

## Database and Migrations

The application uses SQLAlchemy models and Alembic migrations.

### Migration commands

```bash
# Current database revision
alembic current

# Migration history
alembic history

# Apply migrations
alembic upgrade head

# Generate a development migration
alembic revision --autogenerate -m "describe schema change"
```

For native deployment, use the active virtual environment's Alembic executable:

```bash
/opt/backend/.venv/bin/alembic upgrade head
```

For Docker:

```bash
docker compose exec api alembic upgrade head
```

Database schema changes must be managed through Alembic rather than manual production schema modifications.

---

## Administrator Setup

Public registration does not create administrator accounts.

Use the administrator CLI script:

```bash
python scripts/create_admin.py
```

The script prompts for:

- Administrator name.
- Email address.
- Password.
- Password confirmation.

The password must contain at least 12 characters.

The script checks for duplicate email addresses and stores the password as a secure hash.

For Docker:

```bash
docker compose exec api python scripts/create_admin.py
```

---

## Curriculum Seed Data

A development seed script is available:

```bash
python scripts/seed_curriculum.py
```

It uses get-or-create operations to avoid unnecessarily duplicating existing sample records.

The included sample data covers grades, subjects, books, and chapters.

For Docker:

```bash
docker compose exec api python scripts/seed_curriculum.py
```

Use seed data appropriately; it is not a substitute for production curriculum management.

---

## Testing and CI

### Python checks

Run Ruff:

```bash
ruff check . --exclude .venv
```

Check formatting:

```bash
ruff format --check app tests
```

Run the backend test suite:

```bash
pytest -q
```

### React frontend tests

```bash
cd frontend
npm ci
npm run lint
npm test
npm run build
```

### Legacy web tests

```bash
cd tests/web
npm ci
npm test
```

### Docker Compose validation

```bash
docker compose config -q
```

This validates the Compose configuration without printing the fully resolved configuration and its environment values.

### GitHub Actions

Workflow:

```text
.github/workflows/ci.yml
```

The CI workflow contains five independent jobs:

| Job | Responsibility |
|---|---|
| Ruff lint | Python linting |
| Pytest | Backend automated tests |
| PostgreSQL migrations | PostgreSQL 16 migration verification |
| React frontend | React linting, tests, and production build |
| Legacy web tests | JavaScript frontend tests |

The migration job starts PostgreSQL 16, applies the Alembic migration chain, and checks the resulting database revision.

The workflow runs on pushes and pull requests targeting `main`.

---

## Postman Collections

The repository includes the following collections:

| Collection | Purpose |
|---|---|
| `postman/C04-1-Storage-Progress-Bookmarks.postman_collection.json` | Storage, reading progress, and bookmarks |
| `postman/AI-Tutor-Admin-and-Student.postman_collection.json` | AI Tutor administrator and student workflows |

### AI Tutor collection variables

Configure the required collection variables:

| Variable | Purpose |
|---|---|
| `baseUrl` | Backend API base URL |
| `adminToken` | Administrator access token |
| `studentToken` | Student access token |
| `avatarId` | Tutor avatar ID |
| `modelId` | AI model configuration ID |
| `sessionId` | Student tutor session ID |
| `messageId` | Tutor message ID |
| `gesture` | Gesture name |

The AI Tutor collection separates administrator and student requests into folders.

Create an avatar through the administrator workflow before creating a student tutor session.

Upload requests use multipart form data. Select the required file in Postman.

No real API credentials or access tokens should be stored in the collection.

---

## Deployment

The repository contains both Docker-based deployment configuration and instructions for native Linux deployment.

**These are separate deployment approaches. Do not run both production configurations on the same host without deliberately reconciling their ports, reverse proxies, databases, and storage volumes.**

### Docker development deployment

The development Compose configuration is:

```text
docker-compose.yml
```

Start the services:

```bash
docker compose up --build -d
```

Inspect the services:

```bash
docker compose ps
```

View application logs:

```bash
docker compose logs -f api
```

The development Compose configuration uses PostgreSQL 16 and persistent named volumes for database, uploaded files, and model data.

The API is exposed on the configured host development port.

Stop the containers:

```bash
docker compose down
```

Do not use `docker compose down -v` unless you deliberately intend to delete the associated named volumes and their data.

### Docker production configuration

The separate production Compose configuration is:

```text
docker-compose.prod.yml
```

It defines production-oriented API, PostgreSQL, storage-volume, and Caddy services.

Before using it, configure:

- Production environment variables.
- Database credentials.
- Storage credentials.
- JWT signing secrets.
- Domain and DNS settings.
- Persistent volume backups.
- Reverse-proxy and firewall configuration.

For this deployment method, the migration command is:

```bash
docker compose -f docker-compose.prod.yml run --rm api alembic upgrade head
```

Start the services:

```bash
docker compose -f docker-compose.prod.yml up --build -d
```

Verify:

```bash
docker compose -f docker-compose.prod.yml ps
```

View API logs:

```bash
docker compose -f docker-compose.prod.yml logs -f api
```

The production Caddy configuration is located at:

```text
docker/caddy/Caddyfile
```

The Compose deployment mounts this configuration into its Caddy container.

The `DOMAIN` environment setting controls the configured domain. Public HTTPS requires appropriate DNS records and inbound HTTP/HTTPS connectivity.

**Deployment warning:** This Compose production configuration uses its own database volume and binds host HTTP/HTTPS ports through a Caddy container. It is not the same as the native systemd deployment described below. In particular, do not start its Caddy service on a host already using Caddy on ports 80 and 443. Do not assume that its database or volumes contain the data used by an existing native deployment.

### Native Linux deployment

The native deployment runs FastAPI directly through a Python virtual environment and systemd.

It does not require Docker.

The following instructions describe a fresh installation. They are not an in-place update procedure for an existing production installation.

#### 1. Install prerequisites

On Ubuntu:

```bash
sudo apt update
sudo apt install -y git python3 python3-venv python3-pip postgresql espeak-ng
```

Install Python 3.12 if it is not available through the distribution packages.

#### 2. Create the service account and application directory

```bash
sudo useradd --system --create-home --home-dir /var/lib/backend --shell /usr/sbin/nologin backend
```

Create the application directory:

```bash
sudo mkdir -p /opt/backend
```

#### 3. Clone the repository

For a fresh installation:

```bash
sudo git clone https://github.com/AMAN-AJWA-FATIMA/Backend.git /opt/backend
```

Set ownership:

```bash
sudo chown -R backend:backend /opt/backend
```

#### 4. Create the Python environment

```bash
sudo -u backend python3 -m venv /opt/backend/.venv

sudo -u backend /opt/backend/.venv/bin/pip install --upgrade pip

sudo -u backend /opt/backend/.venv/bin/pip install -r /opt/backend/requirements.txt
```

#### 5. Configure environment variables

Create:

```bash
sudo nano /opt/backend/.env
```

Configure the database, JWT, storage, and required provider settings.

For local storage, configure the appropriate local storage directory. If using local AI models, configure a separate model directory with suitable permissions.

Generate a secure JWT secret:

```bash
openssl rand -hex 32
```

Set permissions:

```bash
sudo chown backend:backend /opt/backend/.env
sudo chmod 600 /opt/backend/.env
```

Create the local files directory if required:

```bash
sudo -u backend mkdir -p /opt/backend/files
```

#### 6. Configure PostgreSQL

Create the application database user and database:

```bash
sudo -u postgres createuser --pwprompt task_management_app

sudo -u postgres createdb -O task_management_app task_management_db
```

Use the same database credentials in the application's environment configuration.

#### 7. Apply database migrations

```bash
sudo -u backend /opt/backend/.venv/bin/alembic upgrade head
```

#### 8. Configure systemd

Create:

```bash
sudo nano /etc/systemd/system/backend.service
```

Use:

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

The forwarded-header trust setting is restricted to the local proxy address. If the reverse-proxy topology changes, review the trusted proxy configuration rather than trusting arbitrary forwarded headers.

Enable and start the service:

```bash
sudo systemctl daemon-reload
sudo systemctl enable backend
sudo systemctl start backend
```

Check status:

```bash
sudo systemctl status backend
```

View logs:

```bash
sudo journalctl -u backend -f
```

Restart after a verified application update:

```bash
sudo systemctl restart backend
```

#### 9. Configure reverse proxy and HTTPS

Keep FastAPI bound to:

```text
127.0.0.1:8000
```

Use a reverse proxy such as Caddy or Nginx for external access.

The native Caddy configuration is managed separately from the repository's Docker Caddy configuration.

For public access, configure DNS, HTTPS certificates, and firewall rules appropriately.

#### 10. Verify deployment

```bash
curl -f http://127.0.0.1:8000/health
```

For a configured HTTPS domain:

```bash
curl -f https://your-domain/health
```

Also verify the web interface and API documentation through the configured reverse proxy.

### Existing production installations

An existing native deployment may contain:

- A production `.env` file.
- PostgreSQL data.
- Uploaded files.
- Downloaded AI models.
- systemd service overrides.
- Host-level Caddy configuration.

Do not overwrite or delete these resources during application updates.

Back up the database and important application data, inspect migration requirements, and use a controlled deployment process.

Do not use destructive synchronization options such as `rsync --delete` without a separately reviewed recovery plan.

---

## Windows Local Setup

The backend can also be run locally on Windows.

### Prerequisites

Install:

- Git
- Python 3.12
- PostgreSQL 16
- Node.js and npm

Verify:

```powershell
git --version
py -3.12 --version
psql --version
node --version
npm --version
```

### Clone the repository

```powershell
git clone https://github.com/AMAN-AJWA-FATIMA/Backend.git
cd Backend
```

### Create the virtual environment

```powershell
py -3.12 -m venv .venv
```

Activate:

```powershell
.\.venv\Scripts\Activate.ps1
```

If PowerShell blocks activation:

```powershell
Set-ExecutionPolicy -Scope Process -ExecutionPolicy Bypass
```

Activate the environment again.

### Install dependencies

```powershell
python -m pip install --upgrade pip
pip install -r requirements.txt
```

### Configure PostgreSQL and environment

Create the application database and user using PostgreSQL.

Copy the environment template:

```powershell
Copy-Item .env.example .env
```

Configure the required environment values.

### Apply migrations

```powershell
alembic upgrade head
```

### Start the application

```powershell
uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload
```

### Run checks

```powershell
pytest -v
ruff check . --exclude .venv
```

Run the frontend test suites using the appropriate Node.js commands documented above.

The default browser speech fallback depends on available operating-system voices. Linux eSpeak NG installation instructions do not automatically apply to Windows.

---

## Security

The application includes the following security controls:

- Argon2id password hashing.
- Short-lived JWT access tokens.
- Hashed refresh-token storage and revocation.
- Role-based backend authorization.
- Parent–student relationship checks.
- Parental consent enforcement for AI Tutor access.
- Student ownership checks for sessions and reading records.
- Private file storage and expiring signed URLs.
- File type and signature validation.
- Sensitive-endpoint rate limiting.
- Environment-based secret configuration.

Production deployments should also use:

- Strong, unique secrets.
- Restricted database access.
- HTTPS.
- Appropriate file and model directory permissions.
- Secure database and file backups.
- Restricted reverse-proxy trust settings.
- Regular dependency and operating-system updates.

Never commit production credentials, private keys, access tokens, database passwords, or real `.env` files.

---

## Project Structure

```text
Backend/
├── app/
│   ├── core/
│   ├── dependencies/
│   ├── models/
│   ├── routers/
│   ├── schemas/
│   ├── services/
│   └── main.py
│
├── alembic/
│   └── versions/
│
├── docker/
│   ├── caddy/
│   │   └── Caddyfile
│   └── postgres/
│
├── frontend/
│   ├── src/
│   │   ├── app/
│   │   ├── components/
│   │   ├── layouts/
│   │   ├── lib/
│   │   └── pages/
│   ├── package.json
│   └── vite.config.js
│
├── postman/
│   ├── C04-1-Storage-Progress-Bookmarks.postman_collection.json
│   └── AI-Tutor-Admin-and-Student.postman_collection.json
│
├── scripts/
│   ├── create_admin.py
│   ├── seed_curriculum.py
│   └── run_ditto_animation.sh
│
├── services/
│   └── ditto/
│       ├── README.md
│       └── upstream/
│
├── tests/
│   └── web/
│
├── web/
│   ├── css/
│   ├── js/
│   └── index.html
│
├── .github/
│   └── workflows/
│       └── ci.yml
│
├── Dockerfile
├── docker-compose.yml
├── docker-compose.prod.yml
├── .env.example
├── requirements.txt
└── README.md
```

The React production build is generated in `frontend/dist/` and is not the React source directory.

---

## Optional Ditto Integration

The repository includes an optional Ditto TalkingHead integration under:

```text
services/ditto/
```

Ditto is an audio-driven avatar renderer. It accepts an audio file and a source portrait or video and produces an MP4.

It is **not** a text-to-speech engine.

The primary AI Tutor workflow remains independent of Ditto and uses the existing FastAPI chat, speech, viseme, gesture, and avatar-rendering functionality.

### Included

- Upstream Ditto inference source.
- Separate dependency configuration.
- Guarded inference launcher:

```text
scripts/run_ditto_animation.sh
```

- Integration documentation:

```text
services/ditto/README.md
```

### Requirements

Ditto requires a separate compatible runtime, model checkpoints, and hardware dependencies.

Its GPU-oriented packages must not be installed into the main Backend Python virtual environment.

No model checkpoints, generated videos, or private user portraits are included in the repository.

### Runtime status

Actual Ditto inference has not been verified in the Backend test suite because compatible checkpoints and runtime dependencies are not bundled.

Ditto is optional and is not called by the normal chat or speech endpoints.

A production integration must use authenticated, consent-checked backend jobs with appropriate ownership checks, upload limits, timeouts, concurrency controls, and private output storage.

Review the upstream Apache-2.0 license and model/checkpoint terms before redistribution.

---

## Repository

[AMAN-AJWA-FATIMA/Backend](https://github.com/AMAN-AJWA-FATIMA/Backend)

For API schemas and interactive endpoint testing, use the running application's `/docs` endpoint.