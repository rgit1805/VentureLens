# VentureLens

> **An AI-powered venture capital due-diligence and investment-analysis platform.**

VentureLens is a decision-support platform intended to help investment analysts review startup information, due-diligence documents, financial data, market context, and risks. The planned product combines structured application data, document-grounded retrieval, deterministic analysis, machine learning, and controlled AI workflows.

**Human oversight:** VentureLens is decision support. It does not make investment decisions; the analyst remains responsible for reviewing evidence and recording the final decision.

## Current implementation status

The repository currently contains a working backend foundation and a document-intelligence/RAG service layer. It is **not yet an end-to-end product**.

### Implemented and tested

- FastAPI application, versioned API router, configuration, logging, and health endpoint.
- SQLAlchemy models and Alembic migrations for users, startups, financial records, documents, and document chunks.
- PostgreSQL with pgvector; document embeddings use 768-dimensional vectors.
- PDF, DOCX, and TXT document-processing pipeline, including text extraction and chunking.
- Gemini embedding-provider abstraction and embedding service with input, dimension, and finite-value validation.
- Chunk embedding persistence and startup-scoped vector retrieval.
- Background document processing with Celery, processing leases/claim tokens, stale-worker protection, and retry handling.
- RAG retrieval and answer-generation services, structured answer validation, application-owned citation mapping, and abstention when evidence is unavailable.
- Automated backend tests.

### Not yet implemented as application features

- Registration, login, and authenticated API dependencies.
- Startup, financial, document, and RAG REST endpoints (the current API router exposes the health route only).
- Frontend application and dashboard.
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

## Current backend architecture

The backend follows a modular-monolith approach:

```text
Client (future frontend)
        |
        | REST / HTTPS (planned application APIs)
        v
FastAPI application
  |-- API layer (health route currently exposed)
  |-- Core configuration and security utilities
  |-- SQLAlchemy models / PostgreSQL
  |-- Document-processing services
  |-- Embedding and retrieval services
  |-- RAG generation services
  '-- Celery tasks / Redis broker
        |
        +--> PostgreSQL + pgvector
        +--> File storage
        '--> Gemini provider integrations
```

The service layer can be exercised by tests independently of future API routes. Authorization must be enforced at the application boundary before protected startup data is exposed.

## Technology

| Area | Current / planned technology |
|---|---|
| Backend | Python, FastAPI |
| Validation | Pydantic |
| ORM / migrations | SQLAlchemy, Alembic |
| Database | PostgreSQL 18 |
| Vector search | pgvector |
| Embeddings | Gemini Embedding 2, 768 dimensions |
| Generation | Gemini API |
| Background jobs | Celery, Redis |
| Document parsing | PyMuPDF, python-docx, text processing |
| Testing | pytest, HTTPX |
| Frontend (planned) | Next.js, TypeScript, Tailwind CSS |
| Agent orchestration (planned) | LangGraph |
| ML (planned) | scikit-learn, Pandas, NumPy |

Provider integrations are isolated behind interfaces where appropriate so that implementations can be tested and replaced without coupling the application to one vendor.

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
4. Document processing, embeddings, retrieval, and RAG service layer — implemented and tested; REST integration remains.
5. Authentication and secure application APIs — next integration milestone.
6. Frontend and analyst workspace.
7. Financial analysis and deterministic business logic.
8. RAG evaluation and conversation workflow.
9. ML workflows and evaluation.
10. Agent orchestration, risk/scoring, and investment synthesis.
11. Reports, auditability, end-to-end testing, and deployment.

The sequence may be adjusted as dependencies are validated. Security and startup-level authorization are prerequisites for exposing protected application workflows.

## Verification snapshot

At commit `44611368edc13d35f437f0efd4e93b2d86a4333b` on branch `feature/embedding-service`:

- Backend test suite: **194 passed, 1 warning**.
- PostgreSQL migration head: `56979fc826af`.
- Working tree was clean after the commit.

This is a dated repository snapshot, not a guarantee that tests have been rerun against every later change. Run the test suite from the backend environment to verify the current checkout:

```powershell
python -m pytest -v
```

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
