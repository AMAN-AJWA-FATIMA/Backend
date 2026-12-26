# Backend API

A RESTful API built with FastAPI and PostgreSQL for authentication, role-based access, educational curriculum, parent–student profiles, secure file storage, reading progress, and an interactive AI Tutor.

<p align="center">
  <a href="https://github.com/AMAN-AJWA-FATIMA/Backend/actions/workflows/ci.yml">
    <img src="https://github.com/AMAN-AJWA-FATIMA/Backend/actions/workflows/ci.yml/badge.svg" alt="Backend CI">
  </a>
  <img src="https://img.shields.io/badge/Python-3.12-blue?logo=python&logoColor=white" alt="Python 3.12">
  <img src="https://img.shields.io/badge/FastAPI-API-009688?logo=fastapi&logoColor=white" alt="FastAPI">
  <img src="https://img.shields.io/badge/PostgreSQL-16-4169E1?logo=postgresql&logoColor=white" alt="PostgreSQL 16">
  <img src="https://img.shields.io/badge/Docker-Compose-2496ED?logo=docker&logoColor=white" alt="Docker Compose">
</p>

---

## Contents

- [Overview](#overview)
- [Features](#features)
- [Architecture](#architecture)
- [Technology Stack](#technology-stack)
- [Getting Started](#getting-started)
- [Configuration](#configuration)
- [API Reference](#api-reference)
- [File Storage and Reading](#file-storage-and-reading)
- [AI Tutor](#ai-tutor)
- [Database and Migrations](#database-and-migrations)
- [Administrator Setup](#administrator-setup)
- [Curriculum Seed Data](#curriculum-seed-data)
- [Postman Collections](#postman-collections)
- [Production Deployment](#production-deployment)
- [Native Linux Deployment](#native-linux-deployment)
- [Windows Local Setup](#windows-local-setup)
- [Testing and CI](#testing-and-ci)
- [Security](#security)
- [Project Structure](#project-structure)

---

## Overview

Backend API is a RESTful application built with FastAPI and PostgreSQL. It provides authentication, role-based authorization, task management, educational curriculum management, parent–student relationships, file storage, reading progress, bookmarks, and an interactive AI Tutor.

The application uses SQLAlchemy 2.x for database operations and Alembic for database migrations.

It supports local server-side file storage and S3-compatible object storage through Backblaze B2 and Cloudflare R2. Files are accessed through time-limited signed URLs.

The project includes a responsive web interface, an AI Tutor experience, automated tests, CI configuration, deployment files, and Postman collections.

Three deployment approaches are supported:

- **Docker:** Containerized application and database services.
- **Native Linux:** Python virtual environment, PostgreSQL, and systemd.
- **Windows:** Python virtual environment, PostgreSQL, and PowerShell.

## Features

| Module | Capabilities |
|---|---|
| Authentication | Registration, login, token refresh, logout, current-user retrieval |
| Authorization | Student, parent, and administrator roles |
| Users | User creation, retrieval, listing, and deletion |
| Tasks | Task creation, retrieval, filtering, updating, and deletion |
| Curriculum | Grades, subjects, books, chapters, pages, and topics |
| Profiles | Student and parent profiles |
| Family | Invitation codes, parent–student linking, and consent records |
| File storage | PDF and page-image upload, retrieval, and deletion |
| Reading | Reading progress, periodic updates, and bookmarks |
| AI Tutor | Interactive student tutoring sessions and conversation history |
| Avatar Studio | Avatar management, custom gestures, facial expressions, and mouth positioning |
| Lip-sync | Viseme-based mouth animation and speech-timeline playback |
| AI Model Management | External model configuration and local model lifecycle management |
| API documentation | OpenAPI, Swagger UI, and ReDoc |
| Development | Docker Compose, Alembic, Ruff, Pytest, and GitHub Actions |

## Architecture

```mermaid
flowchart TD
    Client["Web Client / API Client"]
    API["FastAPI Application"]

    Auth["Authentication & Authorization"]
    Users["Users & Tasks"]
    Curriculum["Curriculum Module"]
    Family["Profiles & Family"]
    Reading["Reading Progress & Bookmarks"]
    Storage["Storage Service"]
    Tutor["AI Tutor API"]
    Avatar["Avatar & Lip-sync Services"]
    Models["AI Model Management"]

    DB[("PostgreSQL 16")]
    LocalStore[("Local File Storage")]
    CloudStore[("S3-Compatible Storage")]
    Migrations["Alembic Migrations"]

    Client --> API
    API --> Auth
    API --> Users
    API --> Curriculum
    API --> Family
    API --> Reading
    API --> Storage
    API --> Tutor

    Tutor --> Avatar
    Tutor --> Models

    Auth --> DB
    Users --> DB
    Curriculum --> DB
    Family --> DB
    Reading --> DB
    Storage --> DB
    Tutor --> DB
    Models --> DB

    Storage --> LocalStore
    Storage --> CloudStore
    Avatar --> Storage
    Migrations --> DB
```

## Technology Stack

| Technology | Purpose |
|---|---|
| Python 3.12 | Backend runtime |
| FastAPI | REST API framework |
| Pydantic | Request and response validation |
| SQLAlchemy 2.x | ORM and database interaction |
| PostgreSQL 16 | Relational database |
| Alembic | Database migrations |
| PyJWT | JWT authentication |
| Argon2 | Password hashing |
| boto3 | S3-compatible object storage |
| Docker Compose | Optional container orchestration |
| Caddy | Reverse proxy and HTTPS |
| JavaScript | Web application and tutor interactions |
| Web Speech API | Browser-native speech synthesis |
| SVG | Avatar facial rendering and mouth animation |
| Pytest | Python automated tests |
| Node.js test runner | Frontend JavaScript tests |
| Ruff | Python linting and formatting |
| GitHub Actions | Continuous integration |

---

## Getting Started

The following quick-start instructions use Docker Compose.

For native Linux setup, see [Native Linux Deployment](#native-linux-deployment).

For Windows setup, see [Windows Local Setup](#windows-local-setup).

### Prerequisites

**Docker deployment**
- Git
- Docker Engine or Docker Desktop
- Docker Compose

**Native Linux deployment**
- Git
- Python 3.12
- PostgreSQL 16

**Windows local setup**
- Git
- Python 3.12
- PostgreSQL 16
- PowerShell

### 1. Clone the repository

```bash
git clone https://github.com/AMAN-AJWA-FATIMA/Backend.git
cd Backend
```

### 2. Configure environment variables

```bash
cp .env.example .env
```

Edit `.env` and provide the required database credentials, JWT signing secret, and storage configuration.

Do not commit `.env` or share its secret values.

### 3. Start the development environment

```bash
docker compose up --build
```

Docker Compose starts the API and PostgreSQL services.

### 4. Access the application

| Resource | URL |
|---|---|
| Web interface | http://localhost:8000/ |
| API health | http://localhost:8000/health |
| Swagger UI | http://localhost:8000/docs |
| ReDoc | http://localhost:8000/redoc |
| OpenAPI schema | http://localhost:8000/openapi.json |

Expected health response:

```json
{
  "status": "healthy"
}
```

### 5. Stop the services

```bash
docker compose down
```

To remove the database volume as well:

```bash
docker compose down -v
```

**Warning:** `docker compose down -v` permanently removes persisted database data.

---

## Configuration

The application reads its configuration from environment variables.

### Database and authentication

| Variable | Description |
|---|---|
| `POSTGRES_USER` | PostgreSQL container user |
| `POSTGRES_PASSWORD` | PostgreSQL container password |
| `POSTGRES_DB` | PostgreSQL database |
| `DB_HOST` | Database hostname |
| `DB_PORT` | Database port |
| `DB_NAME` | Application database name |
| `DB_USER` | Application database user |
| `DB_PASSWORD` | Application database password |
| `JWT_SECRET_KEY` | JWT signing secret |
| `ACCESS_TOKEN_EXPIRE_MINUTES` | Access-token lifetime |
| `REFRESH_TOKEN_EXPIRE_DAYS` | Refresh-token lifetime |

### Object storage

Supported providers:

- `local`: Server-side local file storage.
- `b2`: Backblaze B2 through its S3-compatible API.
- `r2`: Cloudflare R2 through its S3-compatible API.

| Variable | Description |
|---|---|
| `STORAGE_PROVIDER` | `local`, `b2`, or `r2` |
| `FILES_DIRECTORY` | Local file storage directory |
| `STORAGE_BUCKET_NAME` | Configured storage bucket |
| `STORAGE_SIGNED_URL_EXPIRE_SECONDS` | Signed URL validity |
| `R2_ACCOUNT_ID` | Cloudflare R2 account identifier |
| `R2_ACCESS_KEY_ID` | Cloudflare R2 access key |
| `R2_SECRET_ACCESS_KEY` | Cloudflare R2 secret key |
| `R2_BUCKET_NAME` | Cloudflare R2 bucket |
| `R2_ENDPOINT_URL` | Cloudflare R2 endpoint |
| `B2_ENDPOINT_URL` | Backblaze B2 endpoint |
| `B2_REGION` | Backblaze B2 region |
| `B2_ACCESS_KEY_ID` | Backblaze B2 access key |
| `B2_SECRET_ACCESS_KEY` | Backblaze B2 secret key |
| `B2_BUCKET_NAME` | Backblaze B2 bucket |

Example local storage configuration:

```env
STORAGE_PROVIDER=local
FILES_DIRECTORY=files
STORAGE_SIGNED_URL_EXPIRE_SECONDS=900
```

Local files are stored relative to the application working directory when `FILES_DIRECTORY` is a relative path.

Local signed URLs use HMAC validation and expiration timestamps.

The development Compose configuration exposes PostgreSQL on host port `5433` and uses port `5432` inside the container network.

The `.env.example` file contains environment variable names only. Supply actual credentials through the deployment environment.

---

## API Reference

Interactive API documentation is available through Swagger UI at `/docs`.

Protected endpoints require a valid bearer access token unless otherwise specified.

### Authentication

| Method | Endpoint | Description |
|---|---|---|
| POST | `/auth/register` | Register a student account |
| POST | `/auth/login` | Authenticate and obtain tokens |
| POST | `/auth/refresh` | Refresh access and refresh tokens |
| POST | `/auth/logout` | Revoke refresh token |
| GET | `/auth/me` | Retrieve authenticated user |

Authentication uses Argon2 password hashing and JWT access tokens.

- Access-token lifetime: 15 minutes.
- Refresh-token lifetime: 14 days.
- Refresh tokens are stored as hashes and can be revoked.
- Public registration supports student and parent accounts; administrator accounts cannot be created through public registration.

### Users

| Method | Endpoint | Description |
|---|---|---|
| POST | `/users/` | Create user |
| GET | `/users/` | List users |
| GET | `/users/{user_id}` | Retrieve user |
| DELETE | `/users/{user_id}` | Delete user |

### Tasks

| Method | Endpoint | Description |
|---|---|---|
| POST | `/tasks/` | Create task |
| GET | `/tasks/` | List and filter tasks |
| GET | `/tasks/{task_id}` | Retrieve task |
| PATCH | `/tasks/{task_id}` | Update task |
| DELETE | `/tasks/{task_id}` | Delete task |

### Curriculum: Public Read Operations

| Method | Endpoint | Description |
|---|---|---|
| GET | `/curriculum/grades` | List grades |
| GET | `/curriculum/grades/{grade_id}/subjects` | List subjects for a grade |
| GET | `/curriculum/subjects/{subject_id}/books` | List published books |
| GET | `/curriculum/books/{book_id}/chapters` | List chapters |
| GET | `/curriculum/chapters/{chapter_id}/pages` | List pages |

Public curriculum list endpoints use pagination.

Paginated responses contain:

```json
{
  "items": [],
  "total": 0,
  "page": 1,
  "page_size": 20,
  "pages": 0
}
```

### Curriculum: Administrator Operations

| Method | Endpoint | Description |
|---|---|---|
| POST | `/curriculum/admin/{resource}` | Create curriculum record |
| PATCH | `/curriculum/admin/{resource}/{record_id}` | Update curriculum record |
| DELETE | `/curriculum/admin/{resource}/{record_id}` | Delete curriculum record |

Supported resources:

- `grades`
- `subjects`
- `books`
- `chapters`
- `pages`
- `topics`

These operations require administrator authorization.

### Student Profiles

| Method | Endpoint | Description |
|---|---|---|
| POST | `/profiles/student` | Create student profile |
| GET | `/profiles/student/me` | Retrieve own profile |
| PATCH | `/profiles/student/me` | Update own profile |
| POST | `/family/invites` | Generate parent invitation code |

Student profile information includes name, grade, optional school, exam date, date of birth, and preferred language.

### Parent Profiles and Family Linking

| Method | Endpoint | Description |
|---|---|---|
| POST | `/profiles/parent` | Create parent profile |
| GET | `/profiles/parent/me` | Retrieve own profile |
| PATCH | `/profiles/parent/me` | Update own profile |
| POST | `/family/link` | Link a student using an invitation code |
| GET | `/family/children` | List linked children |
| GET | `/family/children/{student_id}` | Retrieve a linked student's profile |
| POST | `/family/children/{student_id}/consent` | Record parental consent |

Family invitation codes are six characters long, expire after 48 hours, and are single-use. A parent can link multiple students.

Parent access to student information is restricted to linked children.

### Role-Based Access

| Role | Access |
|---|---|
| Student | Own profile, assigned curriculum, reading features, and own AI Tutor sessions |
| Parent | Own profile and linked children's permitted information |
| Administrator | Administrative operations, curriculum management, AI Tutor Studio, and model management |

Role restrictions are enforced by backend authorization dependencies, not only by frontend navigation.

---

## File Storage and Reading

### Object Storage

The application supports local storage, Backblaze B2, and Cloudflare R2.

The application stores object keys in PostgreSQL rather than storing file contents in database records.

Files are retrieved through signed URLs. Local signed links are validated using HMAC signatures and expiration timestamps.

### Storage Endpoints

| Method | Endpoint | Access | Description |
|---|---|---|---|
| POST | `/storage/books/{book_id}/pdf` | Admin | Upload a book PDF |
| GET | `/storage/books/{book_id}/pdf` | Authenticated | Generate a signed PDF URL |
| DELETE | `/storage/books/{book_id}/pdf` | Admin | Delete a book PDF |
| POST | `/storage/pages/{page_id}/image` | Admin | Upload a page image |
| GET | `/storage/pages/{page_id}/image` | Authenticated | Generate a signed image URL |
| DELETE | `/storage/pages/{page_id}/image` | Admin | Delete a page image |

Upload requirements:

- Book PDFs: `application/pdf`, maximum 50 MB.
- Page images: JPEG, PNG, or WebP, maximum 10 MB.
- Upload requests use multipart form data with the field name `file`.
- File type and file signature validation are performed by the API.
- Access to unpublished book content is restricted to administrators.

Clients should request a new signed URL after expiration.

### Reading Progress

| Method | Endpoint | Description |
|---|---|---|
| PUT | `/reading-progress/{book_id}` | Create or update reading progress |
| GET | `/reading-progress/{book_id}` | Retrieve saved reading progress |

Reading progress is associated with a student and a book.

The save operation uses an upsert based on the student/book relationship. Repeated saves update the existing record rather than creating duplicates.

Example request:

```http
PUT /reading-progress/{book_id}
Authorization: Bearer <access_token>
Content-Type: application/json
```

```json
{
  "page_no": 12,
  "time_spent_seconds": 1800
}
```

`time_spent_seconds` represents the cumulative reading time for that student and book. Clients send the updated cumulative total when saving progress periodically, including every 30 seconds.

### Bookmarks

| Method | Endpoint | Description |
|---|---|---|
| POST | `/bookmarks` | Add a bookmark |
| GET | `/bookmarks` | List the student's bookmarks |
| DELETE | `/bookmarks/{bookmark_id}` | Remove a bookmark |

Example:

```json
{
  "book_id": "<book-uuid>",
  "page_no": 12
}
```

Bookmarks and reading progress are associated with the authenticated student.

---

## AI Tutor

The AI Tutor extends the existing FastAPI application and web interface. It integrates with the existing authentication system, curriculum, student profiles, storage abstraction, and English/Urdu language preferences.

The implementation includes an administrator-facing AI Tutor Studio and a student-facing interactive tutoring experience.

### 1. AI Tutor Studio

The administrator interface provides tools for managing tutor avatars, gestures, facial expressions, mouth positioning, speech playback, and AI model configurations.

Administrator capabilities include:

- Create, edit, activate, deactivate, and delete tutor avatars.
- Configure avatar names and personas.
- Upload and manage avatar images.
- Configure individual gesture images.
- Preview avatar expressions and speech animation.
- Configure and test mouth positioning on uploaded image avatars.
- Inspect the supported mouth shapes in the Lip-sync Lab.
- Manage external and local AI model configurations.
- Monitor supported local-model download operations.

The five supported avatar gestures are:

| Gesture | Purpose |
|---|---|
| `smile` | Positive or encouraging response |
| `worry` | Concern or difficulty |
| `angry` | Frustration or emphasis |
| `thinking` | Processing or explaining |
| `listening` | Waiting for the student's response |

### 2. Avatar Rendering

The avatar rendering system supports:

- Built-in and administrator-managed avatars.
- SVG-based facial rendering.
- Expression changes for the supported gestures.
- Custom avatar images.
- Configurable mouth positioning for uploaded image avatars.
- Independent rendering instances for multiple avatars.
- Mouth animation during speech playback.

### 3. Lip-sync and Viseme Engine

The lip-sync implementation uses a set of 14 mouth shapes, called visemes, to represent different speech sounds.

The rendering system includes:

- Viseme-to-mouth-shape mapping.
- Smooth transitions between mouth shapes.
- Mouth cavity, teeth, tongue, and clipping geometry.
- Expression-aware mouth rendering.
- Speech-timeline sampling.
- Pause, resume, interruption, and completion handling.
- Audio-clock-based playback where an audio source is available.
- Speech-energy analysis for mouth-opening behavior.
- English and Urdu test coverage.

The Lip-sync Lab provides an administrator interface for testing speech animation and inspecting the supported mouth shapes.

**Synchronization limitation:** Browser-native speech synthesis does not consistently expose phoneme-level timing across browsers and operating systems. Its word-boundary and speech-progress events are therefore not equivalent to exact phoneme timestamps. Accurate phoneme-level synchronization requires a speech source that provides reliable timing information.

### 4. Speech and Language Support

The student tutor supports English and Urdu interaction.

Speech playback uses browser-native Web Speech API voices for the student experience.

Voice availability, pronunciation, and quality depend on the browser and operating system. Urdu playback requires a suitable Urdu voice to be installed and available.

The application handles unavailable voices and browser-blocked autoplay by providing an appropriate user-facing fallback rather than silently failing.

### 5. Student Learning Experience

The student-facing tutor provides:

- Tutor selection from available active avatars.
- English and Urdu session selection.
- Interactive questions and responses.
- Curriculum page context passed from the learning interface.
- Conversation history.
- Avatar expressions during tutoring.
- Speech playback controls.
- Pause, resume, and stop behavior.
- Session lifecycle management.
- Handling of interrupted speech and playback errors.

The tutor panel is restricted to students. Parents do not receive access to the student tutor interface.

### 6. AI Model Management

The administrator interface supports external model configurations and local model management.

External model configuration uses environment-variable references for provider credentials rather than storing API secrets in PostgreSQL.

Example server configuration:

```env
OPENAI_API_KEY=
OPENROUTER_API_KEY=
```

Only supported environment-variable names should be referenced by model configurations. Actual secret values must remain on the server.

Local model management includes supported model download operations, progress reporting, cancellation, file removal, and model testing.

Local model availability and inference depend on the configured model, available storage, runtime dependencies, and the supported provider integration. A configured model should not be assumed to be available for student inference until it has been downloaded, validated, and successfully tested.

### 7. AI Tutor API

AI Tutor routes are mounted under `/ai-tutor`.

Administrator operations require an administrator bearer token. Student operations require a student bearer token.

The API includes the following functional areas:

| Area | Capabilities |
|---|---|
| Avatar management | Avatar creation, retrieval, updates, activation, and deletion |
| Avatar assets | Image upload and signed asset retrieval |
| Gesture management | Gesture image management |
| Mouth positioning | Saving and clearing custom mouth anchors |
| Model management | External and local model configuration |
| Local model operations | Supported download, progress, cancellation, removal, and testing |
| Student avatars | Listing active tutor avatars |
| Tutor sessions | Session creation, listing, and ending |
| Chat | Sending messages and persisting conversation history |
| Session ownership | Restricting access to the authenticated student's sessions |

For exact request and response schemas, use the running OpenAPI documentation at `/docs`.

### 8. Database and Migrations

AI Tutor database changes are managed through Alembic.

The schema includes avatar, AI model configuration, session, and persisted conversation-message records, along with the additional fields and relationships required by the implemented avatar and model workflows.

Apply migrations using:

```bash
alembic upgrade head
```

Do not manually modify production database schemas.

### 9. AI Tutor Tests

Run the AI Tutor backend tests:

```bash
pytest -q tests/test_ai_tutor.py
```

Run the additional avatar, gesture, and speech tests:

```bash
pytest -q tests/test_avatar_gestures_models.py tests/test_avatar_speech.py
```

Run the complete frontend test suite:

```bash
node --test tests/web/*.test.js
```

The frontend tests cover:

- Administrator avatar and model workflows.
- Gesture upload and removal.
- Mouth-position configuration.
- Local model operations.
- Viseme rendering.
- Speech timeline behavior.
- Lip-sync playback.
- Audio-clock behavior.
- English and Urdu speech behavior.
- Student tutor interactions.
- Session lifecycle and access restrictions.
- Parent access restrictions.

### 10. AI Tutor Postman Collection

The repository includes:

```text
postman/AI-Tutor-Admin-and-Student.postman_collection.json
```

Import the collection into Postman and configure the collection variables for the API base URL and the required administrator and student tokens.

Use the collection to test the available AI Tutor API workflows.

---

## Database and Migrations

The application uses PostgreSQL, SQLAlchemy models, and Alembic migrations.

### Apply Migrations

For Docker:

```bash
docker compose exec api alembic upgrade head
```

For native Linux:

```bash
alembic upgrade head
```

### Migration Commands

```bash
# View current revision
alembic current

# View migration history
alembic history

# Generate a migration during development
alembic revision --autogenerate -m "describe schema change"

# Apply migrations
alembic upgrade head
```

Database schema changes should be managed through Alembic migrations rather than manual production database modifications.

---

## Administrator Setup

Public registration supports student and parent accounts. Administrator accounts are provisioned separately using the administrator CLI script.

For Docker:

```bash
docker compose exec api python scripts/create_admin.py
```

For native Linux:

```bash
python scripts/create_admin.py
```

The script prompts for administrator details and requires a password of at least 12 characters.

## Curriculum Seed Data

A development seed script is available.

For Docker:

```bash
docker compose exec api python scripts/seed_curriculum.py
```

For native Linux:

```bash
python scripts/seed_curriculum.py
```

The script creates sample grades, subjects, books, and chapters using get-or-create operations.

---

## Postman Collections

The repository includes Postman collections for API testing.

| Collection | Purpose |
|---|---|
| `postman/C04-1-Storage-Progress-Bookmarks.postman_collection.json` | Storage, reading progress, and bookmarks |
| `postman/AI-Tutor-Admin-and-Student.postman_collection.json` | AI Tutor administrator and student workflows |

Import the required collection into Postman.

For the AI Tutor collection, configure these collection variables:

| Variable | Purpose |
|---|---|
| `baseUrl` | Backend URL, for example `http://localhost:8000` |
| `adminToken` | Administrator access token |
| `studentToken` | Student access token |
| `avatarId` | Avatar ID used when creating a tutor session |
| `modelId` | AI model configuration ID |
| `sessionId` | Student tutor session ID |
| `messageId` | Message ID used by the speech endpoint |
| `gesture` | Gesture name used by gesture asset requests |

The collection separates administrator and student requests into folders with their own bearer-token variables. Create an avatar through the administrator folder before creating a student session. Upload requests use multipart form data; select the required file in Postman. No real tokens or API credentials are stored in the collection.

The Swagger UI is also available at:

```text
http://localhost:8000/docs
```

---

## Production Deployment

The repository provides production-oriented Docker and Compose configuration, an environment-variable template, and a Caddy reverse-proxy configuration.

### Deployment Prerequisites

- Docker Engine with Docker Compose.
- A server or staging environment.
- A configured PostgreSQL database.
- A configured storage provider.
- A domain name if public HTTPS access is required.
- Production environment variables and unique secrets.

### Production Configuration

1. Clone the repository on the deployment server.
2. Create the production environment file from `.env.example`.
3. Configure database credentials and a strong JWT signing secret.
4. Configure the selected storage provider.
5. Set the production domain.
6. Confirm that secrets are supplied through the deployment environment and are not committed to Git.

### Run Database Migrations

```bash
docker compose -f docker-compose.prod.yml run --rm api alembic upgrade head
```

### Start Production Services

```bash
docker compose -f docker-compose.prod.yml up --build -d
```

### Verify Deployment

```bash
docker compose -f docker-compose.prod.yml ps
```

View application logs:

```bash
docker compose -f docker-compose.prod.yml logs -f api
```

Check the health endpoint:

```bash
curl -f http://localhost/health
```

For a domain-based deployment:

```bash
curl -f https://your-domain/health
```

### Reverse Proxy and HTTPS

The Caddy configuration is located at:

```text
docker/caddy/Caddyfile
```

The production Compose configuration mounts this file into the Caddy container. The `DOMAIN` environment variable controls the configured domain.

For public deployment, configure DNS and allow the required inbound HTTP/HTTPS traffic so Caddy can provision and renew certificates.

---

## Native Linux Deployment

These instructions deploy the FastAPI application directly on an Ubuntu/Linux server using Python, PostgreSQL, and systemd. Docker is not required.

### 1. Install Prerequisites

```bash
sudo apt update
sudo apt install -y git python3 python3-venv python3-pip postgresql espeak-ng
```

Install Python 3.12 if it is not available through the distribution packages.

### 2. Create the Application Service Account

```bash
sudo useradd --system --create-home --home-dir /var/lib/backend --shell /usr/sbin/nologin backend
```

Create the application directory:

```bash
sudo mkdir -p /opt/backend
sudo chown "$USER":"$USER" /opt/backend
```

### 3. Clone the Repository

```bash
git clone https://github.com/AMAN-AJWA-FATIMA/Backend.git /opt/backend
```

Set application ownership:

```bash
sudo chown -R backend:backend /opt/backend
cd /opt/backend
```

### 4. Create the Python Environment

```bash
sudo -u backend python3 -m venv /opt/backend/.venv
sudo -u backend /opt/backend/.venv/bin/pip install --upgrade pip
sudo -u backend /opt/backend/.venv/bin/pip install -r /opt/backend/requirements.txt
```

### 5. Configure Environment Variables

Create the environment file:

```bash
sudo nano /opt/backend/.env
```

Example configuration:

```env
DB_HOST=localhost
DB_PORT=5432
DB_NAME=task_management_db
DB_USER=task_management_app
DB_PASSWORD=YOUR_DATABASE_PASSWORD

JWT_SECRET_KEY=YOUR_LONG_RANDOM_SECRET

STORAGE_PROVIDER=local
FILES_DIRECTORY=files
STORAGE_SIGNED_URL_EXPIRE_SECONDS=900
```

Generate a secure JWT secret:

```bash
openssl rand -hex 32
```

Replace the placeholders with actual values. Never commit `.env` or share its secrets.

Set file ownership and permissions:

```bash
sudo chown backend:backend /opt/backend/.env
sudo chmod 600 /opt/backend/.env
sudo -u backend mkdir -p /opt/backend/files
```

The `files` directory is relative to `/opt/backend`, because that is the application working directory.

### 6. Configure PostgreSQL

```bash
sudo -u postgres createuser --pwprompt task_management_app
sudo -u postgres createdb -O task_management_app task_management_db
```

Use the same database credentials in `.env`.

### 7. Apply Database Migrations

```bash
sudo -u backend /opt/backend/.venv/bin/alembic upgrade head
```

### 8. Test the Application

```bash
sudo -u backend /opt/backend/.venv/bin/uvicorn app.main:app --host 127.0.0.1 --port 8000
```

Verify:

| Resource | URL |
|---|---|
| API | http://127.0.0.1:8000 |
| Web interface | http://127.0.0.1:8000/ |
| Swagger UI | http://127.0.0.1:8000/docs |
| ReDoc | http://127.0.0.1:8000/redoc |
| Health check | http://127.0.0.1:8000/health |

Stop the temporary server using `Ctrl + C`.

### 9. Configure systemd

Create the service file:

```bash
sudo nano /etc/systemd/system/backend.service
```

Configuration:

```ini
[Unit]
Description=Backend FastAPI Application
After=network.target postgresql.service

[Service]
User=backend
Group=backend
WorkingDirectory=/opt/backend
EnvironmentFile=/opt/backend/.env
ExecStart=/opt/backend/.venv/bin/uvicorn app.main:app --host 127.0.0.1 --port 8000
Restart=always
RestartSec=5

[Install]
WantedBy=multi-user.target
```

Enable and start the service:

```bash
sudo systemctl daemon-reload
sudo systemctl enable backend
sudo systemctl start backend
```

Check service status:

```bash
sudo systemctl status backend
```

View application logs:

```bash
sudo journalctl -u backend -f
```

Restart after application updates:

```bash
sudo systemctl restart backend
```

### 10. Production Networking and HTTPS

The application listens on `127.0.0.1:8000`.

For public deployment, configure a reverse proxy such as Caddy or Nginx in front of FastAPI.

Use HTTPS for external access and keep the application bound to localhost unless a different secure network configuration is required.

---

## Windows Local Setup

These instructions run the FastAPI application locally on Windows using Python, PostgreSQL, and PowerShell. Docker is not required.

### 1. Install Prerequisites

Install:

- Git
- Python 3.12
- PostgreSQL 16

Verify in PowerShell:

```powershell
git --version
py -3.12 --version
psql --version
```

### 2. Clone the Repository

```powershell
git clone https://github.com/AMAN-AJWA-FATIMA/Backend.git
cd Backend
```

### 3. Create and Activate the Virtual Environment

```powershell
py -3.12 -m venv .venv
```

Activate:

```powershell
.\.venv\Scripts\Activate.ps1
```

If PowerShell blocks script execution:

```powershell
Set-ExecutionPolicy -Scope Process -ExecutionPolicy Bypass
```

Activate the environment again.

### 4. Install Dependencies

```powershell
python -m pip install --upgrade pip
pip install -r requirements.txt
```

### 5. Configure PostgreSQL

Open PostgreSQL:

```powershell
psql -U postgres
```

Create the application user and database:

```sql
CREATE USER task_management_app WITH PASSWORD 'YOUR_DATABASE_PASSWORD';
CREATE DATABASE task_management_db OWNER task_management_app;
```

Exit PostgreSQL:

```text
\q
```

### 6. Configure Environment Variables

```powershell
Copy-Item .env.example .env
```

Configure the required values:

```env
DB_HOST=localhost
DB_PORT=5432
DB_NAME=task_management_db
DB_USER=task_management_app
DB_PASSWORD=YOUR_DATABASE_PASSWORD

JWT_SECRET_KEY=YOUR_LONG_RANDOM_SECRET

STORAGE_PROVIDER=local
FILES_DIRECTORY=files
STORAGE_SIGNED_URL_EXPIRE_SECONDS=900
```

Do not commit `.env` or share its secret values.

### 7. Apply Database Migrations

```powershell
alembic upgrade head
```

### 8. Start the Application

```powershell
uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload
```

### 9. Verify the Application

| Resource | URL |
|---|---|
| Web interface | http://127.0.0.1:8000/ |
| Health check | http://127.0.0.1:8000/health |
| Swagger UI | http://127.0.0.1:8000/docs |
| ReDoc | http://127.0.0.1:8000/redoc |

### 10. Run Tests and Code Checks

```powershell
pytest -v
ruff check .
node --test tests/web/*.test.js
```

Stop the development server using `Ctrl + C`.

---

## Testing and CI

### Python Checks

Run Ruff:

```bash
ruff check . --exclude .venv
```

Check formatting:

```bash
ruff format --check app tests
```

Run the Python test suite:

```bash
pytest -q
```

### Web Tests

Install the web test dependencies and run the complete web test suite:

```bash
cd tests/web
npm ci
npm test
```

### Validate Compose Configuration

```bash
docker compose config -q
```

### Continuous Integration

GitHub Actions runs checks on pushes and pull requests targeting `main`.

Workflow:

```text
.github/workflows/ci.yml
```

The CI workflow contains four independent jobs:

- **Ruff Linting:** checks Python code with Ruff.
- **Pytest:** runs the Python automated test suite.
- **PostgreSQL 16 Migrations:** starts a PostgreSQL 16 service, applies all Alembic migrations, and verifies the current migration revision.
- **Web Tests:** installs the Node.js test dependencies with `npm ci` and runs the web test suite with `npm test`.

The Python tests use the test database fixture. The separate PostgreSQL job verifies the actual migration chain against PostgreSQL 16, catching database-specific migration and schema issues.

---

## Security

- Passwords are hashed using Argon2.
- JWT access tokens have a limited lifetime.
- Refresh tokens are hashed before database storage and can be revoked.
- Role-based dependencies restrict protected operations.
- Parent access to student information is limited to linked children.
- Storage objects are accessed through expiring signed URLs.
- Local signed URLs are protected using HMAC signatures.
- File types and file signatures are validated on upload.
- Database credentials and JWT signing secrets are configured through environment variables.
- External AI provider credentials are referenced through server-side environment variables.
- Public registration supports student and parent accounts; administrator accounts cannot be created through public registration.
- `.env` files and production credentials must not be committed to version control.

Production deployments should use strong unique secrets, restricted database access, appropriate storage permissions, HTTPS, and secure backup procedures.

---

## Project Structure

```text
Backend/
├── app/
│   ├── core/                  # Configuration, database, security
│   ├── dependencies/          # Authentication and permissions
│   ├── models/                # SQLAlchemy models
│   ├── routers/               # API endpoints
│   ├── schemas/               # Pydantic schemas
│   ├── services/              # Application services
│   └── main.py                # FastAPI application
├── alembic/
│   └── versions/              # Database migrations
├── docker/
│   ├── caddy/
│   │   └── Caddyfile          # Reverse proxy configuration
│   └── postgres/              # Database initialization
├── postman/
│   ├── C04-1-Storage-Progress-Bookmarks.postman_collection.json
│   └── AI-Tutor-Admin-and-Student.postman_collection.json
├── scripts/                   # Admin and seed utilities
├── tests/
│   ├── web/                   # Frontend JavaScript tests
│   └── ...                    # Python tests
├── web/
│   ├── css/                   # Web application stylesheets
│   ├── js/                    # Web application JavaScript
│   └── index.html             # Main web interface
├── .github/
│   └── workflows/
│       └── ci.yml             # GitHub Actions CI
├── Dockerfile
├── docker-compose.yml
├── docker-compose.prod.yml
├── .env.example
├── requirements.txt
└── README.md
```

---

**Repository:** https://github.com/AMAN-AJWA-FATIMA/Backend

## Optional Ditto TalkingHead renderer

The student AI Tutor now has a dedicated, wide navigation section rather than being embedded beside the curriculum reader. The existing FastAPI chat, stored messages, English/Urdu speech synthesis, viseme timeline, gesture handling, and browser fallback remain in place.

Ditto is included under `services/ditto/upstream` as an optional **audio-to-talking-head video** renderer. It is not a text-to-speech model and is not required by the main backend. Its GPU-oriented dependencies and model checkpoints must be installed separately; see [`services/ditto/README.md`](services/ditto/README.md). The guarded launcher is `scripts/run_ditto_animation.sh`. No model weights or private user media are included.

The optional Ditto inference path has not been runtime-tested because its model checkpoints and compatible inference runtime are not part of the source archive. The standard AI Tutor path remains independent of it.
