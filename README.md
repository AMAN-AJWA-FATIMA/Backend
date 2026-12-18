# Backend API

A RESTful API built with FastAPI and PostgreSQL for authentication, task management, educational curriculum, parent–student profiles, file storage, and reading progress tracking.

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
- [Curriculum Seed Data](#curriculum-seed-data)
- [Postman Collection](#postman-collection)
- [Production Deployment](#production-deployment)
- [Native Linux Deployment (Without Docker)](#native-linux-deployment-without-docker)
- [Windows Local Setup (Without Docker)](#windows-local-setup-without-docker)
- [Testing and CI](#testing-and-ci)
- [Security](#security)
- [Project Structure](#project-structure)

---

## Overview

Backend API is a RESTful application built with FastAPI and PostgreSQL. It provides authentication, role-based authorization, task management, educational curriculum management, parent–student relationships, and student reading features.

The application uses SQLAlchemy 2.x for database operations and Alembic for schema migrations.

It supports local server-side file storage as well as S3-compatible object storage through Backblaze B2 and Cloudflare R2. Files are accessed through time-limited signed URLs.

The project supports three environments:

- **Docker deployment:** Uses Docker Compose for containerized services.
- **Native Linux deployment:** Uses a Python virtual environment, PostgreSQL, and systemd without Docker.
- **Windows local setup:** Uses a Python virtual environment, PostgreSQL, and PowerShell without Docker.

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

    Auth --> DB
    Users --> DB
    Curriculum --> DB
    Family --> DB
    Reading --> DB
    Storage --> DB
    Storage --> LocalStore
    Storage --> CloudStore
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
| Docker Compose | Optional container orchestration |
| Caddy | Reverse proxy and HTTPS support |
| Pytest | Automated testing |
| Ruff | Linting |
| GitHub Actions | Continuous integration |

---

## Getting Started

The following quick-start instructions use Docker Compose.

For native Linux setup, see [Native Linux Deployment](#native-linux-deployment-without-docker).

For Windows setup, see [Windows Local Setup](#windows-local-setup-without-docker).

### Prerequisites

For Docker deployment:

- Git
- Docker Engine or Docker Desktop
- Docker Compose

For native Linux deployment:

- Git
- Python 3.12
- PostgreSQL 16

For Windows local setup:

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

Create a local environment file:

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

The application supports three storage providers:

- `local`: Stores uploaded PDFs and page images in a directory on the server.
- `b2`: Uses Backblaze B2 through its S3-compatible API.
- `r2`: Uses Cloudflare R2 through its S3-compatible API.

| Variable | Description |
|---|---|
| `STORAGE_PROVIDER` | Storage provider: `local`, `b2`, or `r2` |
| `FILES_DIRECTORY` | Local directory used to store uploaded files |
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

For local storage:

```env
STORAGE_PROVIDER=local
FILES_DIRECTORY=files
STORAGE_SIGNED_URL_EXPIRE_SECONDS=900
```

Local files are stored relative to the application working directory when `FILES_DIRECTORY` is a relative path.

Signed URLs expire according to `STORAGE_SIGNED_URL_EXPIRE_SECONDS`. Expired or invalid local file links cannot be used to retrieve files.

The development Compose configuration exposes PostgreSQL on host port `5433` and uses port `5432` inside the container network.

The `.env.example` file contains environment variable names only. Supply actual credentials through the deployment environment.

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

For local storage, configure:

```env
STORAGE_PROVIDER=local
FILES_DIRECTORY=files
STORAGE_SIGNED_URL_EXPIRE_SECONDS=900
```

Files are retrieved through signed URLs. Local signed links are validated using HMAC signatures and expiration timestamps.

Expired or tampered links cannot be used to retrieve files.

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

Clients should request a new signed URL after expiration rather than relying on an old URL.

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

For a native Linux deployment, activate the virtual environment and run:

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

Public registration is restricted to student accounts. Administrator accounts are provisioned using the administrator CLI script.

For Docker:

```bash
docker compose exec api python scripts/create_admin.py
```

For native Linux, from the project directory with the virtual environment activated:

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

Use the collection to test:

- Book PDF upload, retrieval, and deletion.
- Page image upload, retrieval, and deletion.
- Reading progress creation and retrieval.
- Bookmark creation, listing, and deletion.

Use appropriate student and administrator bearer tokens when testing protected endpoints.

For broader API testing, Swagger UI is available at:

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

### Reverse Proxy and HTTPS

The Caddy configuration is located at:

```text
docker/caddy/Caddyfile
```

The production Compose configuration mounts this file into the Caddy container. The `DOMAIN` environment variable controls the configured domain.

For a public deployment, configure DNS and allow the required inbound HTTP/HTTPS traffic so Caddy can provision and renew certificates.

---

## Native Linux Deployment (Without Docker)

These instructions deploy the FastAPI application directly on an Ubuntu/Linux server using Python, PostgreSQL, and systemd. Docker is not required.

### 1. Install Prerequisites

On Ubuntu:

```bash
sudo apt update
sudo apt install -y git python3 python3-venv python3-pip postgresql
```

Install Python 3.12 if it is not available through the distribution packages.

### 2. Create the Application Service Account

Create a dedicated Linux service account:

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

For a private repository, authenticate with GitHub before cloning.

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

Configure the required variables using the actual server credentials:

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

Create a dedicated PostgreSQL application user and database:

```bash
sudo -u postgres createuser --pwprompt task_management_app
sudo -u postgres createdb -O task_management_app task_management_db
```

Use the same database credentials in `.env`.

### 7. Apply Database Migrations

Run the migration command:

```bash
sudo -u backend /opt/backend/.venv/bin/alembic upgrade head
```

This applies all pending database migrations.

### 8. Test the Application

Start the application temporarily:

```bash
sudo -u backend /opt/backend/.venv/bin/uvicorn app.main:app --host 127.0.0.1 --port 8000
```

Verify the following endpoints:

| Resource | URL |
|---|---|
| API | http://127.0.0.1:8000 |
| Swagger UI | http://127.0.0.1:8000/docs |
| ReDoc | http://127.0.0.1:8000/redoc |
| Health check | http://127.0.0.1:8000/health |

Verify the health endpoint:

```bash
curl http://127.0.0.1:8000/health
```

Expected response:

```json
{
  "status": "healthy"
}
```

Stop the temporary server using `Ctrl + C`.

### 9. Configure systemd for Persistent Operation

Create a systemd service file:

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

### 10. Production Networking and HTTPS

The application listens on `127.0.0.1:8000`.

For public deployment, configure a reverse proxy such as Caddy or Nginx in front of the FastAPI application.

Use HTTPS for external access and keep the application bound to localhost unless a different secure network configuration is required.

The application can run independently of Docker using native PostgreSQL, the Python virtual environment, local file storage, and systemd.

---

## Windows Local Setup (Without Docker)

These instructions run the FastAPI application locally on Windows using Python, PostgreSQL, and PowerShell. Docker is not required.

### 1. Install Prerequisites

Install the following software:

- Git
- Python 3.12
- PostgreSQL 16

Verify the installations in PowerShell:

```powershell
git --version
py -3.12 --version
psql --version
```

If `psql` is not recognized, add the PostgreSQL `bin` directory to the Windows PATH. The default location is usually:

```text
C:\Program Files\PostgreSQL\16\bin
```

### 2. Clone the Repository

```powershell
git clone https://github.com/AMAN-AJWA-FATIMA/Backend.git
cd Backend
```

### 3. Create and Activate the Virtual Environment

Create a Python 3.12 virtual environment:

```powershell
py -3.12 -m venv .venv
```

Activate it:

```powershell
.\.venv\Scripts\Activate.ps1
```

If PowerShell blocks script execution, allow activation for the current PowerShell session:

```powershell
Set-ExecutionPolicy -Scope Process -ExecutionPolicy Bypass
```

Activate the environment again:

```powershell
.\.venv\Scripts\Activate.ps1
```

### 4. Install Dependencies

Upgrade pip and install project dependencies:

```powershell
python -m pip install --upgrade pip
pip install -r requirements.txt
```

### 5. Configure PostgreSQL

Open PostgreSQL using the `postgres` administrator account:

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

Use the same database credentials in the application environment file.

### 6. Configure Environment Variables

Copy the environment template:

```powershell
Copy-Item .env.example .env
```

Open `.env` and configure the required values:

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

Configure any additional variables required by your selected storage provider.

Do not commit `.env` or share its secret values.

### 7. Apply Database Migrations

Make sure the virtual environment is active, then run:

```powershell
alembic upgrade head
```

### 8. Start the Application

Run the FastAPI application:

```powershell
uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload
```

The `--reload` option enables automatic reloading during local development.

### 9. Verify the Application

Open the following URLs in your browser:

| Resource | URL |
|---|---|
| API | http://127.0.0.1:8000 |
| Web interface | http://127.0.0.1:8000/ |
| Health check | http://127.0.0.1:8000/health |
| Swagger UI | http://127.0.0.1:8000/docs |
| ReDoc | http://127.0.0.1:8000/redoc |

The health endpoint should return:

```json
{
  "status": "healthy"
}
```

### 10. Run Tests and Code Checks

Run the automated test suite:

```powershell
pytest -v
```

Run Ruff:

```powershell
ruff check .
```

Stop the development server using `Ctrl + C`.

---

## Testing and CI

### Run Tests Locally

Activate the virtual environment and run:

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
- Local signed URLs are protected using HMAC signatures.
- File types and file signatures are validated on upload.
- Database credentials and JWT signing secrets are configured through environment variables.
- Public registration cannot assign administrator or parent roles.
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
├── .env.example               # Environment variable names
├── requirements.txt
└── README.md
```

---

**Repository:** https://github.com/AMAN-AJWA-FATIMA/Backend

---

## AI Tutor: Web Phase 1

The repository includes the first web implementation of the AI Tutor using the existing FastAPI application, authentication system, curriculum, storage abstraction, and student profile language preference. It does not introduce a separate Node.js server or replace the existing web application.

### Included capabilities

- Administrator-only avatar CRUD with a name, persona, and the five supported gesture identifiers: `smile`, `worry`, `angry`, `thinking`, and `listening`.
- Administrator avatar-image upload using the existing object-storage abstraction and signed image retrieval.
- Administrator-only external/local model configuration records. External provider credentials are referenced by an environment-variable name; API secrets are not stored in PostgreSQL.
- Student-only listing of active avatars, session creation/end, English/Urdu session selection, chat, and conversation history.
- Student session/message ownership checks. Students cannot read or chat in another student's session.
- Browser speech synthesis for tutor responses when a suitable voice is installed. Urdu speech playback depends on the browser/OS having an Urdu voice.
- Avatar expression changes and CSS mouth movement while browser speech synthesis is active. This is visual speaking animation, **not phoneme-level or audio-driven lip synchronization**.
- Curriculum page context hand-off from the reader to the tutor through the `curriculum-page-selected` browser event.
- Existing bookmarks and 30-second reading-progress behavior remain part of the curriculum reader and are not replaced by the tutor.

### AI Tutor database migrations

Apply migrations using the normal project migration workflow:

```bash
alembic upgrade head
```

The AI Tutor schema is introduced by:
- `aadd513d5df2_add_ai_tutor_avatars_and_model_.py` — avatars, model configurations, and sessions.
- `20261216_01_avatar_messages.py` — persisted student/assistant conversation messages.

### AI Tutor API

Administrator routes require an administrator bearer token and are mounted under `/ai-tutor/admin`:

| Method | Endpoint | Purpose |
|---|---|---|
| POST | `/ai-tutor/admin/avatars` | Create an avatar |
| GET | `/ai-tutor/admin/avatars` | List avatars |
| GET | `/ai-tutor/admin/avatars/{avatar_id}` | Retrieve an avatar |
| PATCH | `/ai-tutor/admin/avatars/{avatar_id}` | Update avatar details or activation |
| DELETE | `/ai-tutor/admin/avatars/{avatar_id}` | Delete an avatar when no sessions reference it |
| POST | `/ai-tutor/admin/avatars/{avatar_id}/asset` | Upload an avatar image |
| GET | `/ai-tutor/admin/avatars/{avatar_id}/asset` | Get a signed avatar-image URL |
| POST | `/ai-tutor/admin/models` | Create a model configuration |
| GET | `/ai-tutor/admin/models` | List model configurations |
| GET | `/ai-tutor/admin/models/{model_id}` | Retrieve a model configuration |
| PATCH | `/ai-tutor/admin/models/{model_id}` | Update a model configuration |
| DELETE | `/ai-tutor/admin/models/{model_id}` | Delete a model configuration |

Student routes require a student bearer token:

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/ai-tutor/avatars` | List active tutor avatars |
| POST | `/ai-tutor/sessions` | Start a tutor session |
| POST | `/ai-tutor/sessions/{session_id}/chat` | Send a message |
| GET | `/ai-tutor/sessions/{session_id}/messages` | Read own session messages |
| GET | `/ai-tutor/sessions` | List own session history |
| POST | `/ai-tutor/sessions/{session_id}/end` | End own session |

### External model configuration

Configure a provider key on the server, then reference only its environment-variable name from the admin panel:

```env
OPENAI_API_KEY=
OPENROUTER_API_KEY=
```

The schema currently permits only `OPENAI_API_KEY` and `OPENROUTER_API_KEY` as external API-key references. Never put actual API keys in `.env.example`, Postman exports, source control, or screenshots.

### Local model limitation

The current admin UI and API support **local model configuration metadata and a download-status field only**. They do not download model weights, verify a model artifact, launch a local inference server, or route student chat to a local model. No arbitrary URL-to-filesystem download endpoint is exposed. A secure local-model lifecycle (allowlisted model sources, integrity checks, disk quotas, progress reporting, and inference integration) remains future work.

### Browser voice and gesture limitations

Voice playback uses the browser's Web Speech API. Voice availability and pronunciation vary by browser and operating system. The animated mouth is a CSS speaking indicator driven by speech-synthesis events; it is not synchronized to phonemes or measured audio amplitude. The avatar's expression changes are UI-state driven; this implementation does not include a trained emotion-recognition model.

### Phase 2: Flutter

A Flutter client is **not included in this repository snapshot**. The current deliverable is the web-first phase. Flutter Web/Desktop/Mobile implementation and cross-platform verification must be completed as a separate Phase 2 before describing the project as cross-platform complete.

### AI Tutor verification

Run the project checks in the supported Python 3.12 environment:

```bash
ruff check .
ruff format --check .
pytest -q
```

AI Tutor-specific tests:

```bash
pytest -q tests/test_ai_tutor.py
```

The tests cover administrator role restrictions, avatar CRUD and image validation, model configuration validation, student-only tutor access, session ownership, chat persistence, and conversation-history isolation. Run the full suite against the configured PostgreSQL test database before submission.

### AI Tutor Postman collection

Import `postman/AI-Tutor-Admin-and-Student.postman_collection.json`. Set `baseUrl`, `adminToken`, and `studentToken` in the collection variables. Create an avatar and model configuration with the administrator token, then start a student session and use the returned IDs in the session requests.

---
