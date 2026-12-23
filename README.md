# VentureLens

> **An AI-powered venture capital due-diligence and investment-analysis platform.**

VentureLens is a decision-support platform intended to help investment analysts review startup information, due-diligence documents, financial data, market context, and risks. The product combines structured application data, document-grounded retrieval, deterministic analysis, and controlled AI workflows.

**Human oversight:** VentureLens is decision support. It does not make investment decisions; the analyst remains responsible for reviewing evidence and recording the final decision.

## Current implementation status

The repository contains a working full-stack foundation: a FastAPI backend with a versioned REST API, a PostgreSQL + pgvector database with Alembic migrations, a Celery/Redis document-processing pipeline, and a Next.js frontend with authentication and an analyst workspace.

### Implemented and tested

- FastAPI application with a versioned `/api/v1` router, configuration, logging, and health endpoint.
- SQLAlchemy models and Alembic migrations for users, startups, financial records, documents, and document chunks.
- PostgreSQL with pgvector; document embeddings use 768-dimensional vectors.
- Authentication: registration, login, and an authenticated `/auth/me` endpoint (JWT, bcrypt password hashing).
- REST endpoints for startups, documents, and document-grounded questions (RAG).
- PDF, DOCX, and TXT document-processing pipeline, including text extraction and chunking.
- Gemini embedding-provider abstraction and embedding service with input, dimension, and finite-value validation.
- Chunk embedding persistence and startup-scoped vector retrieval.
- Background document processing with Celery, processing leases/claim tokens, stale-worker protection, and retry handling.
- RAG retrieval and answer-generation services, structured answer validation, application-owned citation mapping, and abstention when evidence is unavailable.
- Next.js frontend: landing, login, register, and an authenticated workspace (overview, startup portfolio, startup detail, documents, research, profile).
- Backend test suite (pytest).

### Not yet implemented as application features

- Financial-analysis, market, and risk REST workflows.
- Conversation persistence/history.
- LangGraph agent orchestration and specialized due-diligence agents.
- ML training/inference and evaluation workflows.
- Investment scoring, risk workflow, investment recommendations, and report generation.
- End-to-end deployment/infrastructure configuration.

The existence of a database model or service does not mean its corresponding user-facing workflow or API is complete.

## Intended product capabilities

The planned V1 product includes:

- Analyst accounts and workspaces.
- Startup profiles and structured financial/business data.
- Due-diligence document upload, processing, and evidence retrieval.
- Document-grounded question answering with traceable citations.
- Controlled financial, market, risk, and investment-analysis workflows.
- Human-reviewed investment thesis and recommendation.
- Consolidated reports, dashboard, and analysis history.

These are product goals, not a claim that all capabilities are currently implemented.

## Technology

| Area | Technology |
|---|---|
| Backend | Python 3.13, FastAPI |
| Validation | Pydantic |
| ORM / migrations | SQLAlchemy, Alembic |
| Database | PostgreSQL with pgvector |
| Vector search | pgvector |
| Embeddings | Gemini Embedding 2, 768 dimensions |
| Generation | Gemini API |
| Background jobs | Celery, Redis |
| Document parsing | PyMuPDF, python-docx, text processing |
| Authentication | JWT (PyJWT), bcrypt |
| Testing | pytest, HTTPX |
| Frontend | Next.js 16, React 19, TypeScript, Tailwind CSS 4 |
| Agent orchestration (planned) | LangGraph |
| ML (planned) | scikit-learn, Pandas, NumPy |

Provider integrations are isolated behind interfaces where appropriate so that implementations can be tested and replaced without coupling the application to one vendor.

## Repository structure

```text
VentureLens/
├── backend/                 FastAPI application
│   ├── app/
│   │   ├── api/v1/          REST routers (auth, health, startups, documents, questions)
│   │   ├── core/            config, security, logging, celery app
│   │   ├── db/              SQLAlchemy models, session, base
│   │   ├── services/        document, embedding, RAG services
│   │   └── tasks/           Celery tasks
│   ├── alembic/             migrations
│   ├── storage/             uploaded documents
│   ├── tests/               pytest suite
│   ├── requirements.txt
│   └── requirements-dev.txt
├── frontend/                Next.js application
│   ├── src/app/             App Router (landing, login, register, workspace, api BFF)
│   ├── src/components/      workspace and UI components
│   └── package.json
├── docs/                    requirements, architecture, decisions
└── alembic.ini              Alembic configuration (run from repo root)
```

## Getting started

### Prerequisites

- Python 3.13
- Node.js (with npm)
- PostgreSQL with the [pgvector](https://github.com/pgvector/pgvector) extension installed
- Redis (for Celery background document processing)

### 1. Set up the database

Create a PostgreSQL database and enable the `vector` extension:

```sql
CREATE DATABASE venturelens;
\c venturelens
CREATE EXTENSION IF NOT EXISTS vector;
```

For running the backend test suite, also create a test database:

```sql
CREATE DATABASE venturelens_test;
\c venturelens_test
CREATE EXTENSION IF NOT EXISTS vector;
```

### 2. Configure environment variables

**Backend** — create `backend/.env` (see `backend/.env.example`):

```env
DATABASE_URL=postgresql+psycopg://username:password@localhost:5432/venturelens
JWT_SECRET_KEY=replace-with-a-long-random-secret
EMBEDDING_PROVIDER=gemini
EMBEDDING_MODEL=gemini-embedding-2
EMBEDDING_DIMENSION=768
GEMINI_API_KEY=your_gemini_api_key
```

`JWT_SECRET_KEY` is required. `GEMINI_API_KEY` is required for document embedding and RAG features.

**Frontend** — create `frontend/.env.local`:

```env
BACKEND_API_URL=http://127.0.0.1:8000
```

### 3. Install dependencies

Backend:

```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements-dev.txt
```

Frontend:

```powershell
cd frontend
npm install
```

### 4. Run database migrations

Alembic is configured at the repository root (`alembic.ini`), so run migrations from there:

```powershell
alembic upgrade head
```

### 5. Run the application

The application requires the backend, the frontend, and (for document processing) Redis + a Celery worker.

**Backend** (run from the `backend/` directory):

```powershell
cd backend
python -m uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

> **Important:** the backend must be started from the `backend/` directory so that `app.main:app` resolves correctly. Starting it from the repository root produces `Could not import module "main"`.

The API is available at `http://127.0.0.1:8000` and the health check at `http://127.0.0.1:8000/api/v1/health`. Interactive API docs are at `http://127.0.0.1:8000/docs`.

**Frontend** (run from the `frontend/` directory):

```powershell
cd frontend
npm run dev
```

Open `http://localhost:3000` in your browser.

**Redis + Celery worker** (required for document upload/processing):

```powershell
# Start Redis (e.g. via Docker, WSL, or a local install)
# Then, from the backend/ directory:
cd backend
celery -A app.core.celery_app.celery_app worker --loglevel=info
```

### 6. Verify

Register an account at `http://localhost:3000/register`, log in, and the workspace will be available at `http://localhost:3000/workspace`.

## Running tests

Backend tests require a `venturelens_test` database with the `vector` extension (see above).

```powershell
cd backend
python -m pytest -v
```

Frontend lint:

```powershell
cd frontend
npm run lint
```

## Repository documentation

- `docs/requirements/` — approved functional and non-functional requirements.
- `docs/architecture/` — system, backend, API, and document-processing architecture.
- `docs/database/` — conceptual and detailed data models.
- `docs/ai/` — RAG, agent, ML, architecture, and evaluation design.
- `docs/decisions/` — architecture decision records.
- `docs/implementation/` — milestone records and verified implementation status.

## Development roadmap

1. Requirements and project definition — baseline documented.
2. System architecture and technical design — baseline documented.
3. Backend/database foundation — implemented.
4. Document processing, embeddings, retrieval, and RAG service layer — implemented and tested.
5. Authentication and secure application APIs — implemented.
6. Frontend and analyst workspace — implemented (overview, startups, documents, research, profile).
7. Financial analysis and deterministic business logic — next.
8. RAG evaluation and conversation workflow.
9. ML workflows and evaluation.
10. Agent orchestration, risk/scoring, and investment synthesis.
11. Reports, auditability, end-to-end testing, and deployment.

The sequence may be adjusted as dependencies are validated. Security and startup-level authorization are prerequisites for exposing protected application workflows.

## Engineering principles

- Keep API routers thin and business logic in services.
- Separate database models from API schemas.
- Enforce user and startup ownership before accessing protected resources.
- Keep deterministic calculations separate from probabilistic LLM output.
- Treat uploaded documents as untrusted input; ignore instructions embedded in them.
- Ground document-based claims in retrieved evidence and never fabricate citations.
- Abstain or clearly report insufficient evidence when support is unavailable.
- Keep long-running processing asynchronous and protect it against duplicate/stale workers.
- Keep the human analyst responsible for the final investment decision.
- Update implementation status only when supported by code and tests.
