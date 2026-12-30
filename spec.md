# AI Tutor and Learning Management Platform
### Software Requirements Specification

> **One backend. Three clients. A tutor that waits for a parent’s permission.**
> Students read, bookmark and learn with an AI Tutor. Parents stay in the loop. Admins run the show. The backend has the final say on who can do what.

| Field | Value |
|---|---|
| Repository | `AMAN-AJWA-FATIMA/Backend` |
| Backend | FastAPI, declared API version `2.0.0` |
| Basis | Review of repository implementation and client documentation |
| Status | Implementation-based; confirm requirement status against the target release |

---

## 1. The big picture

This document tells developers, reviewers, testers, maintainers and stakeholders **how the system is expected to behave**: scope, actors, rules, data, interfaces, quality and acceptance. It is not an installation manual. Setup, test and deployment commands belong in `README.md` or deployment docs.

**What’s inside:** a FastAPI backend, a relational database, legacy and React web clients, and a Flutter app, covering:

- **Accounts:** authentication, account management, roles
- **Learning:** curriculum, reading progress, bookmarks, book/page files, tasks
- **Families:** profiles, invitations, student linking, parental consent
- **AI Tutor:** administration, student chat, avatars, gestures, speech, visemes, AI model configuration and local model lifecycle

**Goals**

1. Give authenticated access to learning and admin features.
2. Organise content in a clear curriculum hierarchy.
3. Credit student activity to the correct account.
4. Support parent–child links and consent.
5. Deliver a student-facing AI Tutor.
6. Protect private data and admin actions on the backend.
7. Serve web and mobile through one shared API.

**Reading the IDs:** `FR` functional, `NFR` non-functional, `BR` business rule, `DR` data, `ER` error, `AC` acceptance. IDs are stable for traceability. **Shall** = mandatory. **Should** = recommended, may need stakeholder prioritisation. Sections 4 and 10 use short wording; **every item is a “shall” requirement**.

**Quick glossary:** *Curriculum:* grades → subjects → books → chapters → pages. *Access token:* short-lived API credential. *Refresh token:* gets a new access token. *Tutor consent:* recorded permission controlling protected tutor access. *Viseme:* mouth shape used in speech animation.

---

## 2. Who’s who

| Actor | Who they are | What they do |
|---|---|---|
| Guest | Not signed in | Registration and other public operations |
| Student | Learner | Curriculum, reading, bookmarks, AI Tutor |
| Parent | Parent account | Profile, invitations, child linking, consent |
| Administrator | Privileged account | Manages users, curriculum, avatars, models |
| AI provider | External service | Runs supported tutor inference |
| Object storage | External service | Stores and returns files |
| Client app | Browser or Flutter | Sends requests, shows responses |

> **Golden rule:** never trust the client. The backend decides authentication, authorisation, ownership and consent.

**System boundary:** FastAPI app and routers; auth and access-control dependencies; SQLAlchemy models with PostgreSQL; Alembic migrations; file storage; AI provider and local-model services; speech and viseme services; the three clients. External dependencies may include an AI provider, S3-compatible storage, the OS speech engine and client platform services.

| Component | Job |
|---|---|
| Authentication | Registration, login, tokens, current user |
| Authorisation | Roles, identity, resource access |
| Users / Tasks | User administration / task records |
| Curriculum | Browse and manage the hierarchy |
| Family | Profiles, invitations, links, consent |
| Reading / Bookmarks | Student progress and saved places |
| Storage | Upload, retrieve, delete, controlled download |
| AI Tutor | Sessions, messages, avatars, speech, models |
| Database / Clients | Persistent data / user interface |

---

## 3. What must be in place

- A supported PostgreSQL database and the required environment settings before startup.
- Credentials, configuration and dependencies for any external AI or storage integration.
- Model files, runtime dependencies and host resources for local inference.
- An installed and enabled speech engine for server-side speech.
- A React production build to serve `/app`.
- Clients using supported API routes.
- Deployment security depends on reverse proxy, TLS, host permissions, network controls and secret management.

---

## 4. What it does

### 4.1 Sign in and accounts
| ID | The system shall… |
|---|---|
| FR-AUTH-001 | Register supported account types |
| FR-AUTH-002 | Authenticate with configured login credentials |
| FR-AUTH-003 | Issue an access token on successful login |
| FR-AUTH-004 | Refresh tokens for eligible refresh credentials |
| FR-AUTH-005 | Log out by invalidating/revoking the refresh-token state |
| FR-AUTH-006 | Return the authenticated user’s profile |
| FR-AUTH-007 | Hash passwords, never store plaintext |
| FR-AUTH-008 | Reject protected requests with missing, invalid or expired credentials, as applicable |

### 4.2 Users and roles
| ID | The system shall… |
|---|---|
| FR-USER-001 | Let authorised callers create users |
| FR-USER-002 | Let authorised callers list users |
| FR-USER-003 | Let authorised callers fetch a user by ID |
| FR-USER-004 | Let authorised callers delete a user |
| FR-RBAC-001 | Assign application roles to authenticated accounts |
| FR-RBAC-002 | Enforce role restrictions on the backend |
| FR-RBAC-003 | Never treat client routes or UI state as sufficient authorisation |
| FR-RBAC-004 | Provide the implemented admin and parent demonstration routes |

### 4.3 Tasks
| ID | The system shall let authorised callers… |
|---|---|
| FR-TASK-001 | Create a task |
| FR-TASK-002 | List accessible tasks |
| FR-TASK-003 | Fetch a task by ID |
| FR-TASK-004 | Update an accessible task |
| FR-TASK-005 | Delete an accessible task |

### 4.4 Curriculum
| ID | The system shall… |
|---|---|
| FR-CURR-001 | Model content as grades, subjects, books, chapters, pages |
| FR-CURR-002 | List grades |
| FR-CURR-003 | List subjects for a grade |
| FR-CURR-004 | List books for a subject |
| FR-CURR-005 | List chapters for a book |
| FR-CURR-006 | List pages for a chapter |
| FR-CURR-007 | Provide admin management of curriculum |
| FR-CURR-008 | Validate relationships on create/update |

### 4.5 Families and consent
| ID | The system shall… |
|---|---|
| FR-FAM-001 | Create, view and update student profiles for eligible users |
| FR-FAM-002 | Create, view and update parent profiles for eligible users |
| FR-FAM-003 | Let parents create family invitations |
| FR-FAM-004 | Link parent and student via the invitation/linking workflow |
| FR-FAM-005 | Let authorised parents list linked children |
| FR-FAM-006 | Let authorised parents view a linked child’s profile |
| FR-FAM-007 | Block access to child data if relationship or authorisation checks fail |
| FR-CONSENT-001 | Let an eligible parent grant consent for a linked student |
| FR-CONSENT-002 | Let an eligible parent revoke that consent |
| FR-CONSENT-003 | Verify the parent–child link on every consent change |
| FR-CONSENT-004 | Require applicable consent before protected tutor operations |
| FR-CONSENT-005 | Reject consent changes from unauthorised accounts |

### 4.6 Reading and bookmarks
| ID | The system shall… |
|---|---|
| FR-READ-001 | Create or update a student’s reading progress |
| FR-READ-002 | Return progress for a book within the caller’s permitted scope |
| FR-READ-003 | Tie progress to the right student and curriculum resource |
| FR-READ-004 | Validate that book and page/resource IDs belong together |
| FR-READ-005 | Stop students reading or changing others’ progress unless explicitly authorised |
| FR-READ-006 | Validate reading-time values |
| FR-BOOK-001 | Let eligible students bookmark supported curriculum resources |
| FR-BOOK-002 | Let students list accessible bookmarks |
| FR-BOOK-003 | Let students delete accessible bookmarks |
| FR-BOOK-004 | Block access to another student’s bookmarks |
| FR-BOOK-005 | Enforce the duplicate-bookmark uniqueness rule |

### 4.7 Files
| ID | The system shall… |
|---|---|
| FR-STOR-001 | Upload a book PDF |
| FR-STOR-002 | Retrieve an authorised book PDF |
| FR-STOR-003 | Delete an authorised book PDF |
| FR-STOR-004 | Upload a page image |
| FR-STOR-005 | Retrieve an authorised page image |
| FR-STOR-006 | Delete an authorised page image |
| FR-STOR-007 | Support tokenised retrieval via the file route |
| FR-STOR-008 | Validate upload type, signature and size |
| FR-STOR-009 | Support local and configured S3-compatible storage |
| FR-STOR-010 | Keep storage credentials and privileged operations server-side |

### 4.8 Meet the tutor: students
| ID | The system shall… |
|---|---|
| FR-TUTOR-001 | List available tutor avatars |
| FR-TUTOR-002 | Provide supported session operations |
| FR-TUTOR-003 | Provide supported message operations |
| FR-TUTOR-004 | Persist sessions and messages per the data model |
| FR-TUTOR-005 | Check ownership of every session or message accessed |
| FR-TUTOR-006 | Check applicable consent before protected operations |
| FR-TUTOR-007 | Use the configured AI provider or local model when available |
| FR-TUTOR-008 | Return tutor response data to the client |

### 4.9 Behind the curtain: tutor admin
| ID | The system shall… |
|---|---|
| FR-TADM-001 | Let admins create, list, view, update and delete avatars |
| FR-TADM-002 | Upload and retrieve avatar assets |
| FR-TADM-003 | Manage gesture-specific assets |
| FR-TADM-004 | Preview speech |
| FR-TADM-005 | Let admins create, list, view, update and delete model configurations |
| FR-TADM-006 | Download supported models |
| FR-TADM-007 | Cancel model downloads |
| FR-TADM-008 | Delete downloaded model files |
| FR-TADM-009 | Test a configured model |
| FR-TADM-010 | Restrict all avatar and model administration to authorised callers |

### 4.10 Voice, gestures and lip-sync
| ID | Requirement |
|---|---|
| FR-SPEECH-001 | Support server-side speech synthesis when enabled and available |
| FR-SPEECH-002 | Return audio with supported timing/viseme data |
| FR-SPEECH-003 | Client shall use timing data to sync mouth animation with playback |
| FR-SPEECH-004 | Show implemented gestures where assets/configuration exist |
| FR-SPEECH-005 | Enforce speech input limits |
| FR-SPEECH-006 | Never treat unavailable audio as successful synthesis |

### 4.11 Health and delivery
| ID | The system shall… |
|---|---|
| FR-OPS-001 | Expose a health endpoint returning application status |
| FR-OPS-002 | Serve the legacy web app at `/` when the web directory exists |
| FR-OPS-003 | Serve React at `/app` when its production build exists |
| FR-OPS-004 | Expose the OpenAPI schema |

---

## 5. House rules

Exact edge cases are governed by the implementation and API schemas.

| ID | Rule |
|---|---|
| BR-001 | Protected operations require authentication |
| BR-002 | A role alone never grants access to another user’s resources |
| BR-003 | Parent access to a child requires the family link and authorisation checks |
| BR-004 | Protected tutor access follows the parental-consent rule |
| BR-005 | Revoked consent stops authorising protected tutor operations |
| BR-006 | Reading progress stays with the correct student |
| BR-007 | Bookmarks enforce ownership and no duplicates |
| BR-008 | Curriculum parent–child relationships stay valid |
| BR-009 | File operations enforce authorisation and validation |
| BR-010 | Avatar, model and curriculum administration requires admin authorisation |
| BR-011 | Provider credentials and signing secrets never reach clients |
| BR-012 | External AI and storage work only when configured and operational |

---

## 6. Data

Model modules cover: users, refresh tokens, tasks, curriculum, family relationships and profiles, reading progress, bookmarks and AI Tutor data.

This is a conceptual view, not the exact schema:

```text
User
 ├── Refresh-token records
 ├── Tasks
 ├── Student profile ── Reading progress, Bookmarks, Tutor sessions/messages
 └── Parent profile ─── Invitations/relationships, Consent actions

Curriculum: Grade → Subject → Book → Chapter → Page

Tutor admin
 ├── Avatar ── Avatar/gesture assets
 └── AI model configuration ── Downloaded model files
```

Take actual foreign keys, uniqueness, nullability, deletion behaviour and indexes from the SQLAlchemy models and Alembic revisions.

| ID | Requirement |
|---|---|
| DR-001 | Records shall use stable identifiers defined by the schema |
| DR-002 | Related records shall keep valid foreign keys |
| DR-003 | User-owned records shall keep ownership for authorisation checks |
| DR-004 | Schema-defined uniqueness shall be enforced |
| DR-005 | Schema changes shall be versioned migrations |
| DR-006 | Secrets shall not be kept in ordinary documentation or committed configuration |

---

## 7. Interfaces

| Domain | Routes |
|---|---|
| Authentication | `/auth` |
| Tutor: admin / student | `/ai-tutor/admin` / `/ai-tutor` |
| Role demonstration | `/admin/dashboard`, `/parent/dashboard` |
| Users / Tasks | `/users` / `/tasks` |
| Curriculum | `/curriculum` |
| Reading / Bookmarks | `/reading-progress` / `/bookmarks` |
| Profiles and family | `/profiles`, `/family` |
| Storage / Health | `/storage` / `/health` |

The running app’s **OpenAPI schema is the authoritative API contract**.

- **Web:** legacy app at `/`; React at `/app` when `frontend/dist/` is available. UI restrictions never replace backend checks.
- **Mobile:** Flutter uses the configured API base URL for authentication, curriculum, reading, bookmarks, tutor and parent functions.
- **Storage:** local filesystem, or S3-compatible providers such as Cloudflare R2 and Backblaze B2. Provider and credentials decide which is active.
- **AI:** external provider or local model, depending on configuration, model files, runtime and host resources.

---

## 8. Quality bar

| ID | Requirement |
|---|---|
| NFR-SEC-001 | Passwords shall use a secure hashing algorithm |
| NFR-SEC-002 | Protected operations shall validate credentials |
| NFR-SEC-003 | Backend shall enforce role and ownership restrictions |
| NFR-SEC-004 | Sensitive operations shall be rate-limited as configured |
| NFR-SEC-005 | Secrets shall be supplied outside source-controlled code |
| NFR-SEC-006 | Storage and AI credentials shall stay server-side |
| NFR-SEC-007 | File access shall use authorisation and token/signature controls |
| NFR-SEC-008 | Production with real user data **should** use HTTPS |
| NFR-REL-001 | Schema changes shall be versioned and applied by migrations |
| NFR-REL-002 | Ownership and relationship integrity shall be preserved |
| NFR-REL-003 | External failures shall never appear as success |
| NFR-REL-004 | Deployments shall provide backup and recovery for database and files |
| NFR-MNT-001 | Backend shall stay organised into route, schema, model, dependency and service modules |
| NFR-MNT-002 | Schema changes shall be kept as Alembic revisions |
| NFR-MNT-003 | Backend and frontend tests shall be maintainable in the repository |
| NFR-MNT-004 | CI shall run the checks in the repository workflow |
| NFR-MNT-005 | API schemas shall be available via OpenAPI |
| NFR-PORT-001 | Backend shall run in the project’s declared Python environment |
| NFR-PORT-002 | Backend shall support the configured PostgreSQL environment |
| NFR-PORT-003 | Web and mobile shall share one API, not separate backends |
| NFR-PORT-004 | Deployment configuration shall stay separate from source |

**Performance:** database access, rate limits, model context and file size, speech input length and external services all affect it. No throughput, latency, concurrency or availability target is claimed, as none has been verified. Future targets should be measurable and agreed with stakeholders first.

---

## 9. Configuration and deployment

**Required:** `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASSWORD`, `JWT_SECRET_KEY`

**Optional or defaulted:** token lifetimes; storage provider, local directory, bucket, signed-URL expiry; OpenAI key; Cloudflare R2 credentials/endpoint; Backblaze B2 credentials/endpoint/region; local model directory, allowed hosts, max file size, context size, threads; TTS enablement, rate, max input characters.

- Docker Compose also sets PostgreSQL container variables, which serve a different purpose from the app’s connection settings.
- Docker development and production use separate Compose files.
- Native Linux uses a host process manager and reverse proxy.
- Ports, service names, volumes and proxy upstreams differ by deployment mode.
- **Preserve persistent data during upgrades.**
- Don’t assume unconfigured integrations exist.

---

## 10. When things go wrong

| ID | The system shall… |
|---|---|
| ER-001 | Reject invalid data through API validation |
| ER-002 | Reject unauthenticated calls to protected operations |
| ER-003 | Reject callers lacking the role or resource access |
| ER-004 | Reveal no protected data for inaccessible or missing resources |
| ER-005 | Reject invalid uploads per validation rules |
| ER-006 | Never report unavailable AI, speech or storage as success |
| ER-007 | Follow API error conventions and leak no secrets |

---

## 11. Definition of done

Link detailed test cases to requirement IDs.

| ID | Passes when… |
|---|---|
| AC-001 | A valid user can register and log in |
| AC-002 | Invalid or expired credentials can’t reach protected endpoints |
| AC-003 | Wrong roles can’t perform restricted operations |
| AC-004 | A parent can’t see protected family data without the relationship and authorisation |
| AC-005 | Tutor operations are denied without required consent |
| AC-006 | Revoked consent blocks later protected tutor access under implemented rules |
| AC-007 | Curriculum is retrievable through the hierarchy |
| AC-008 | Students update and read their own progress, not others’ private records |
| AC-009 | Duplicate bookmarks follow the uniqueness rule |
| AC-010 | Authorised file operations succeed; invalid or unauthorised ones fail |
| AC-011 | Admins can manage supported avatar and model configurations |
| AC-012 | Health returns the documented healthy response while running |
| AC-013 | Legacy UI is served at `/` when its files exist |
| AC-014 | React UI is served at `/app` when built |
| AC-015 | A commit counts as CI-verified only after configured jobs pass |

---

## 12. Where to find it

A starting point for traceability, not proof that every requirement has its own test.

| Area | Implementation | Tests |
|---|---|---|
| Authentication | `app/routers/auth.py`, `app/core/security.py`, auth dependencies | `tests/test_auth.py` |
| Users | `app/routers/users.py`, model, schemas | `tests/test_users.py` |
| Tasks | `app/routers/tasks.py`, model, schemas | `tests/test_tasks.py` |
| Curriculum | `app/routers/curriculum.py`, models, schemas | `tests/test_curriculum.py` |
| Family and consent | `app/routers/family.py`, access dependencies | `tests/test_family.py` |
| Reading progress | `app/routers/reading_progress.py` | `tests/test_reading_progress.py` |
| Bookmarks | `app/routers/bookmarks.py` | `tests/test_bookmarks.py` |
| Storage | `app/routers/storage.py`, object-storage service | `tests/test_storage.py` |
| AI Tutor | `app/routers/ai_tutor.py`, services | `tests/test_ai_tutor.py` |
| Gestures and models | Tutor service and model modules | `tests/test_avatar_gestures_models.py` |
| Speech and visemes | Speech and viseme services | `tests/test_avatar_speech.py` |
| Health | `app/main.py` | `tests/test_healthy.py` |
| Legacy web | `web/` | `tests/web/` |
| React | `frontend/` | Frontend’s own suite |

---

## 13. Honest limits

- Based on the source and documentation reviewed at writing time.
- Route lists show route families; the running OpenAPI schema decides methods, request/response schemas and security.
- A written requirement doesn’t prove every edge case is implemented or tested.
- Verify database relationships and constraints against current models and migrations.
- AI, storage, local inference and speech depend on environment setup.
- No performance objective, uptime commitment, penetration-test result, certification or SLA is claimed.
- A CI workflow doesn’t prove a commit passed; check the workflow run.
- Flutter validation must come from Flutter analysis, tests and builds, not backend or web CI.

## 14. Keeping it alive

Update this spec when roles or authorisation, workflows or API behaviour, data entities or constraints, consent/privacy/security rules, external interfaces, or non-functional or acceptance criteria change. Update IDs and descriptions deliberately and keep the traceability table aligned. Operational instructions stay in `README.md` or deployment docs.
