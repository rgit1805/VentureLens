# VentureLens — Backend Architecture

## 1. Architecture style

VentureLens uses a **modular monolith** implemented with FastAPI. The intended separation is between API handling, application services, persistence, AI integrations, and background processing.

This document distinguishes the target architecture from the current implementation. A documented layer or planned service is not necessarily implemented or exposed through an API.

## 2. Request and service flow

Target application flow:

```text
HTTP Request
    ↓
API Router
    ↓
Authentication / Authorization
    ↓
Pydantic Schema
    ↓
Application Service
    ↓
Repository / AI / ML Service
    ↓
PostgreSQL / pgvector / External Provider
```

The current API router exposes the health endpoint. The document-processing, embedding, retrieval, and RAG service layer is implemented independently of user-facing REST endpoints. Authentication and authorization utilities/API dependencies are not yet integrated into protected routes.

## 3. Architectural layers

### API layer

Responsible for routes, authentication dependencies, request validation, response schemas, and HTTP error handling. Routers should remain thin.

**Current status:** FastAPI application and health route are present. Startup, financial, document, and RAG application routes remain to be implemented.

### Service layer

Contains application and business logic, permission checks, workflow coordination, deterministic calculations, and coordination between repositories and AI/ML components.

**Current status:** Document processing, embedding, vector persistence/retrieval, and RAG orchestration services are implemented. Full startup, financial, analysis, risk, scoring, and report application workflows remain planned.

### Persistence layer

Encapsulates database access through SQLAlchemy models, sessions, and migration-managed schema.

**Current status:** SQLAlchemy models exist for users, startups, financial records, documents, and document chunks. PostgreSQL and pgvector are configured. Do not infer that every model has a complete repository or API workflow.

### Schema layer

Pydantic models define API input/output contracts. Database models and API schemas remain separate.

**Current status:** RAG generation/answer schemas exist. Complete public API contracts for the planned resource groups remain future work.

### AI/ML services

AI services provide embedding, retrieval, generation, agent, and evaluation functionality. ML services provide feature processing, model inference, and evaluation.

**Current status:** Gemini embedding and generation integrations, retrieval orchestration, and RAG answer validation are implemented. Agent orchestration and ML workflows are not yet implemented.

## 4. Target backend structure

The following is a target organization, not a claim that every directory or module already exists:

```text
backend/app/
├── main.py
├── api/v1/
├── core/
├── db/
│   └── models/
├── schemas/
├── repositories/
├── services/
├── ai/
│   ├── embeddings/
│   ├── generation/
│   ├── rag/
│   ├── agents/
│   └── evaluation/
├── ml/
├── documents/
├── analysis/
├── scoring/
├── reports/
└── tasks/
```

## 5. Planned application services

- AuthService
- StartupService
- FinancialService
- DocumentService
- ConversationService
- AnalysisService
- RiskService
- ScoringService
- RecommendationService
- ReportService

These services should be introduced as the associated requirements are implemented; the list is a design target.

## 6. AI service boundaries

Agents must not directly manipulate database internals. They should access controlled tools and application services:

```text
Agent
  ↓
Controlled Tool
  ↓
Application Service
  ↓
Repository / External Provider
```

This keeps authorization, validation, and business rules outside unconstrained model output.

## 7. Asynchronous processing

Long-running work such as document extraction, chunking, embedding generation, and future full due-diligence workflows should execute asynchronously.

Current document-processing flow:

```text
Document Processing Service / Celery Task
                 ↓
       Processing Lease / Claim
                 ↓
       Extract and Chunk Content
                 ↓
        Generate Embeddings
                 ↓
       Persist Chunks and Vectors
                 ↓
           Final Status
```

Celery tasks and processing-lease safeguards are implemented for document processing. Redis is used as the task broker according to the project configuration/ADR.

## 8. Error handling and reliability

The backend uses centralized handling for unhandled application errors. Long-running document processing uses claim/lease state to prevent stale workers from incorrectly completing work, with controlled retry/failure behavior.

API responses must expose stable, safe error messages without leaking secrets or internal implementation details.

## 9. Configuration and security

Configuration is loaded from environment variables. API keys, database credentials, and JWT secrets must never be committed to Git.

Password-hashing and JWT utility functions are present, but registration/login routes and a current-user authorization dependency are not yet integrated. Protected startup, document, and analysis routes must enforce ownership before retrieving or mutating data.

## 10. Current implementation boundary

Implemented:

- FastAPI application and health endpoint.
- PostgreSQL/SQLAlchemy/Alembic foundation.
- User, startup, financial-record, document, and document-chunk models.
- Document extraction and chunking.
- Embedding provider/service and vector persistence.
- Startup-scoped vector retrieval.
- Celery document tasks and processing reliability controls.
- RAG retrieval and generation services with structured answer/citation validation.

Not yet implemented as complete application workflows:

- Authentication and authorization endpoints/dependencies.
- Startup and financial CRUD APIs.
- Document upload/status APIs.
- Authenticated RAG/conversation APIs and conversation persistence.
- Agent orchestration, ML workflows, scoring, risk, recommendations, and reports.
- Frontend and deployment configuration.

## 11. Design principles

1. Keep routers thin.
2. Keep business logic in services.
3. Keep database access behind persistence abstractions.
4. Keep AI provider integration behind interfaces.
5. Keep deterministic calculations outside the LLM.
6. Enforce user and startup ownership at the application boundary.
7. Use asynchronous processing for long-running operations.
8. Record important workflow events and preserve evidence traceability.
