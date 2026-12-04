# Backend API

A containerized REST API for authentication, task management, educational curriculum, parent–student profiles, file storage, and reading progress tracking.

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
- [Database and Migrations](#database-and-migrations)
- [Administrator Setup](#administrator-setup)
- [Postman Collection](#postman-collection)
- [Production Deployment](#production-deployment)
- [Testing and CI](#testing-and-ci)
- [Security](#security)
- [Project Structure](#project-structure)

---

## Overview

Backend API is a RESTful application built with FastAPI and PostgreSQL. It provides authentication, role-based authorization, task management, educational curriculum management, parent–student relationships, and student reading features.

The application uses SQLAlchemy 2.x for database operations and Alembic for schema migrations. Docker Compose provides containerized application services. S3-compatible object storage is used for educational PDFs and page images, with time-limited signed URLs for file access.

The repository also includes a web interface, automated tests, CI configuration, deployment files, and a Postman collection.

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
| Reading | Reading progress, periodic progress updates, and bookmarks |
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

    DB[("PostgreSQL 16")]
    ObjectStore[("S3-Compatible Storage")]
    Migrations["Alembic Migrations"]

    Client --> API
    API --> Auth
    API --> Users
    API --> Curriculum
    API --> Family
    API --> Reading
    API --> Storage

    Auth --> DB
    Users --> DB
    Curriculum --> DB
    Family --> DB
    Reading --> DB
    Storage --> DB
    Storage --> ObjectStore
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
| boto3 | S3-compatible object storage integration |
| Docker Compose | Container orchestration |
| Caddy | Reverse proxy and HTTPS support |
| Pytest | Automated testing |
| Ruff | Linting |
| GitHub Actions | Continuous integration |

---

## Getting Started

### Prerequisites

- Git
- Docker Engine or Docker Desktop
- Docker Compose
- Python 3.12 (for local development)

### 1. Clone the repository

```bash
git clone https://github.com/AMAN-AJWA-FATIMA/Backend.git
cd Backend
```

### 2. Configure environment variables

Create a local environment file:

```bash
cp .env.example .env
```

Edit `.env` and provide the required database credentials, JWT signing secret, and object-storage configuration.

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

| Variable | Description |
|---|---|
| `STORAGE_PROVIDER` | Storage provider: `r2` or `b2` |
| `STORAGE_BUCKET_NAME` | Configured storage bucket |
| `STORAGE_SIGNED_URL_EXPIRE_SECONDS` | Signed URL validity period |
| `R2_ACCOUNT_ID` | Cloudflare R2 account identifier |
| `R2_ACCESS_KEY_ID` | Cloudflare R2 access key |
| `R2_SECRET_ACCESS_KEY` | Cloudflare R2 secret key |
| `R2_BUCKET_NAME` | Cloudflare R2 bucket |
| `R2_ENDPOINT_URL` | Cloudflare R2 S3-compatible endpoint |
| `B2_ENDPOINT_URL` | Backblaze B2 endpoint |
| `B2_REGION` | Backblaze B2 region |
| `B2_ACCESS_KEY_ID` | Backblaze B2 access key |
| `B2_SECRET_ACCESS_KEY` | Backblaze B2 secret key |
| `B2_BUCKET_NAME` | Backblaze B2 bucket |

The development Compose configuration exposes PostgreSQL on host port `5433` and uses port `5432` inside the container network.

The example environment file provides configuration variable names and placeholders only. Supply real credentials through the deployment environment.

---

## API Reference

Interactive API documentation is available through Swagger UI at `/docs`.

All protected endpoints require a valid bearer access token unless otherwise specified.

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
- Public registration does not allow users to assign themselves administrator or parent roles.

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

Parent access to student information is restricted to linked children. Consent records include the consent date.

### Role-Based Access

| Method | Endpoint | Description |
|---|---|---|
| GET | `/admin/dashboard` | Administrator-only endpoint |
| GET | `/parent/dashboard` | Parent/admin endpoint |

Role restrictions are enforced by backend authorization dependencies, not only by frontend navigation.

---

## File Storage and Reading

### Object Storage

The application supports three storage providers:

- `local`: Stores uploaded PDFs and page images in a directory on the server.
- `b2`: Uses Backblaze B2 through its S3-compatible API.
- `r2`: Uses Cloudflare R2 through its S3-compatible API.

The application stores object keys in PostgreSQL rather than storing file contents in database records.

Configure the provider using these environment variables:

| Variable | Description |
|---|---|
| `STORAGE_PROVIDER` | Storage provider: `local`, `b2`, or `r2` |
| `FILES_DIRECTORY` | Local directory used to store uploaded files |
| `STORAGE_BUCKET_NAME` | Storage bucket name |
| `STORAGE_SIGNED_URL_EXPIRE_SECONDS` | Signed-link validity period in seconds |

For local storage, configure:

```env
STORAGE_PROVIDER=local
FILES_DIRECTORY=files
STORAGE_SIGNED_URL_EXPIRE_SECONDS=900
```

Files are retrieved through signed URLs. These URLs expire according to `STORAGE_SIGNED_URL_EXPIRE_SECONDS` (default: 900 seconds). Expired or invalid local file links cannot be used to retrieve files.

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

The API returns a signed URL and its expiry information when a file is requested. Clients should request a new URL after expiration rather than relying on an old URL.

### Reading Progress

| Method | Endpoint | Description |
|---|---|---|
| PUT | `/reading-progress/{book_id}` | Create or update reading progress |
| GET | `/reading-progress/{book_id}` | Retrieve saved reading progress |

Reading progress is associated with a student and a book.

The save operation uses an upsert based on the student/book relationship. Repeated saves update the existing record instead of creating duplicate records.

Example save request:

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

`time_spent_seconds` represents the cumulative reading time for that student and book. Clients should send the updated cumulative total when saving progress periodically, including every 30 seconds.

### Bookmarks

| Method | Endpoint | Description |
|---|---|---|
| POST | `/bookmarks` | Add a bookmark |
| GET | `/bookmarks` | List the student's bookmarks |
| DELETE | `/bookmarks/{bookmark_id}` | Remove a bookmark |

Example bookmark request:

```http
POST /bookmarks
Authorization: Bearer <access_token>
Content-Type: application/json
```

```json
{
  "book_id": "<book-uuid>",
  "page_no": 12
}
```

Bookmarks and reading progress are associated with the authenticated student.

---

## Database and Migrations

The application uses PostgreSQL, SQLAlchemy models, and Alembic migrations.

### Apply Migrations

For the development Compose environment:

```bash
docker compose exec api alembic upgrade head
```

### Migration Commands

```bash
# View current revision
docker compose exec api alembic current

# View migration history
docker compose exec api alembic history

# Generate a migration during development
alembic revision --autogenerate -m "describe schema change"

# Apply migrations locally
alembic upgrade head
```

Database schema changes should be managed through Alembic migrations rather than manual production database modifications.

---

## Administrator Setup

Public registration is restricted to student accounts. Administrator accounts are provisioned using the administrator CLI script.

Run inside the API container:

```bash
docker compose exec api python scripts/create_admin.py
```

The script prompts for administrator details and requires a password of at least 12 characters.

## Curriculum Seed Data

A development seed script is available:

```bash
docker compose exec api python scripts/seed_curriculum.py
```

The script creates sample grades, subjects, books, and chapters using get-or-create operations.

---

## Postman Collection

The repository includes a Postman collection for storage and reading-related API workflows.

Collection location:

```text
postman/C04-1-Storage-Progress-Bookmarks.postman_collection.json
```

Import the collection into Postman and configure the API base URL:

```text
http://localhost:8000
```

Use the collection to test the storage, reading-progress, and bookmark requests included in it.

For storage tests, configure valid object-storage credentials before uploading files.

For broader API testing, Swagger UI is available at:

```text
http://localhost:8000/docs
```

Use separate student, parent, and administrator accounts when testing role-restricted endpoints.

---

## Production Deployment

The repository provides production-oriented Docker and Compose configuration, an environment-variable template, and a Caddy reverse-proxy configuration.

The technical deployment member is responsible for provisioning the staging environment and performing the actual deployment.

### Deployment Prerequisites

- Docker Engine with Docker Compose.
- A server or staging environment.
- A configured PostgreSQL database.
- An S3-compatible object-storage bucket.
- A domain name if public HTTPS access is required.
- Production environment variables and unique secrets.

### Production Configuration

1. Clone the repository on the deployment server.
2. Create the production environment file from `.env.example`.
3. Configure database credentials and a strong JWT signing secret.
4. Configure the selected object-storage provider and bucket.
5. Set the production domain.
6. Confirm that secrets are supplied through the deployment environment and are not committed to Git.

### Run Database Migrations

The production Dockerfile runs `alembic upgrade head` before starting the FastAPI application.

Migrations can also be applied explicitly before starting the services:

```bash
docker compose -f docker-compose.prod.yml run --rm api alembic upgrade head
```

### Start Production Services

```bash
docker compose -f docker-compose.prod.yml up --build -d
```

### Verify Deployment

Check service status:

```bash
docker compose -f docker-compose.prod.yml ps
```

Check application logs:

```bash
docker compose -f docker-compose.prod.yml logs -f api
```

Check the health endpoint through the reverse proxy:

```bash
curl -f http://localhost/health
```

For a domain-based deployment:

```bash
curl -f https://your-domain/health
```

Expected response:

```json
{
  "status": "healthy"
}
```

### Reverse Proxy and HTTPS

The Caddy configuration is located at:

```text
docker/caddy/Caddyfile
```

The production Compose configuration mounts this file into the Caddy container. The `DOMAIN` environment variable controls the configured domain.

For a public deployment, configure DNS and allow the required inbound HTTP/HTTPS traffic so Caddy can provision and renew certificates.

---

### Native Linux Deployment (Without Docker)

This section explains how to deploy and run the FastAPI application directly on a Linux server using Python, PostgreSQL, and systemd. Docker is not required.

#### 1. Prerequisites

Install the following on the Linux server:

- Git
- Python 3.12
- PostgreSQL 16

#### 2. Clone the Repository

```bash
git clone https://github.com/AMAN-AJWA-FATIMA/Backend.git
cd Backend
```

#### 3. Create and Activate the Virtual Environment

```bash
python3 -m venv .venv
source .venv/bin/activate
pip install --upgrade pip
pip install -r requirements.txt
```

#### 4. Configure Environment Variables

Create the environment file:

```bash
cp .env.example .env
nano .env
```

Configure the required database credentials, JWT secret, and storage settings.

For local file storage, configure:

```env
STORAGE_PROVIDER=local
FILES_DIRECTORY=files
STORAGE_SIGNED_URL_EXPIRE_SECONDS=900
```

Set the PostgreSQL connection variables:

```env
DB_HOST=localhost
DB_PORT=5432
DB_NAME=task_management_db
DB_USER=task_management_app
DB_PASSWORD=your_database_password
```

Generate a strong JWT secret and keep all credentials private. Never commit `.env` to Git.

#### 5. Configure PostgreSQL

Create a dedicated PostgreSQL application user and database:

```bash
sudo -u postgres createuser --pwprompt task_management_app
sudo -u postgres createdb -O task_management_app task_management_db
```

Use the same database credentials in `.env`.

#### 6. Apply Database Migrations

From the project directory, with the virtual environment activated, run:

```bash
alembic upgrade head
```

This applies all pending database migrations.

#### 7. Start the FastAPI Application

```bash
uvicorn app.main:app --host 127.0.0.1 --port 8000
```

The application will be available locally at:

- API: `http://127.0.0.1:8000`
- Swagger UI: `http://127.0.0.1:8000/docs`
- ReDoc: `http://127.0.0.1:8000/redoc`
- Health Check: `http://127.0.0.1:8000/health`

Verify the application:

```bash
curl http://127.0.0.1:8000/health
```

Expected response:

```json
{
  "status": "healthy"
}
```

#### 8. Configure systemd for Persistent Operation

For production deployment, systemd can manage the application as a Linux service.

Create the service file:

```bash
sudo nano /etc/systemd/system/backend.service
```

Add the following configuration:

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

Ensure the `backend` service account exists and owns the application directory, environment file, and local storage directory. Adjust paths if the application is installed elsewhere.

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

Restart the service after application updates:

```bash
sudo systemctl restart backend
```

#### 9. Production Networking and HTTPS

For public deployment, configure a reverse proxy such as Caddy or Nginx in front of the FastAPI application.

Use HTTPS for external access and keep the application bound to localhost unless a different secure network configuration is required.

The application can run independently of Docker using native PostgreSQL, the Python virtual environment, and systemd.

---

## Testing and CI

### Run Tests Locally

```bash
pytest -v
```

### Run Ruff

```bash
ruff check .
```

### Validate Compose Configuration

```bash
docker compose config -q
```

### Continuous Integration

GitHub Actions runs checks on pushes and pull requests targeting `main`.

| Job | Check |
|---|---|
| Ruff Linting | `ruff check .` |
| Pytest | `pytest -v` |

Workflow:

```text
.github/workflows/ci.yml
```

The automated test suite covers the application modules included in the repository. Storage and reading behavior should also be verified through the relevant tests and Postman workflows.

---

## Security

- Passwords are hashed using Argon2.
- JWT access tokens have a limited lifetime.
- Refresh tokens are hashed before database storage and can be revoked.
- Role-based dependencies restrict protected operations.
- Parent access to student information is limited to linked children.
- Storage objects are accessed through expiring signed URLs.
- File types and file signatures are validated on upload.
- Database credentials and JWT signing secrets are configured through environment variables.
- Public registration cannot assign administrator or parent roles.
- `.env` files and production credentials must not be committed to version control.

Production deployments should use strong unique secrets, restricted database access, appropriate object-storage permissions, HTTPS, and secure backup procedures.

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
│   └── main.py                # FastAPI application
├── alembic/
│   └── versions/              # Database migrations
├── docker/
│   ├── caddy/
│   │   └── Caddyfile          # Reverse proxy configuration
│   └── postgres/              # Database initialization
├── postman/
│   └── C04-1-Storage-Progress-Bookmarks.postman_collection.json
├── scripts/                   # Admin and seed utilities
├── tests/                     # Automated tests
├── web/                       # Web interface
├── .github/
│   └── workflows/
│       └── ci.yml             # GitHub Actions CI
├── Dockerfile                 # Application container
├── docker-compose.yml         # Development services
├── docker-compose.prod.yml    # Production services
├── .env.example               # Environment variable template
├── requirements.txt
└── README.md
```

