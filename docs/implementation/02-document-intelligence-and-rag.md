# Implementation 02 — Document Intelligence and RAG

## Status

**Implemented at the service/task layer and covered by automated backend tests. REST API integration and end-to-end user workflows remain pending.**

This record describes the implementation present at the repository snapshot associated with commit `44611368edc13d35f437f0efd4e93b2d86a4333b`. Later changes should update the verification record rather than assuming these counts remain current.

## Objective

Build a reliable document-intelligence pipeline that extracts due-diligence content, creates vector representations, retrieves startup-scoped evidence, and generates structured answers grounded in that evidence.

## Implemented components

### Document ingestion and processing

- Supports PDF, DOCX, and TXT extraction.
- Converts extracted content into chunks with document association and source metadata where available.
- Persists document chunks and processing state.
- Uses Celery tasks for background processing.
- Uses processing leases and claim tokens to protect against duplicate or stale workers.
- Includes controlled retry and failure handling.

### Embedding generation and persistence

- Defines an embedding-provider interface.
- Provides a Gemini Embedding 2 implementation configured for 768 dimensions.
- Provides an application-level embedding service.
- Validates non-empty inputs, provider batch behavior, vector dimensions, and finite numeric values.
- Persists chunk embeddings in PostgreSQL using pgvector.
- Uses injected/mocked providers in tests so the suite does not require live Gemini calls.

### Vector retrieval

- Validates query-vector structure and dimensions.
- Uses pgvector cosine-distance search.
- Restricts retrieval to the requested startup.
- Includes only chunks with embeddings belonging to completed documents.
- Supports configurable top-k retrieval.
- Returns application-owned document/chunk metadata for evidence mapping.

The startup filter enforces retrieval scope but does not authenticate the caller. A future API must verify user ownership/authorization before invoking retrieval.

### RAG generation

- Defines a generation-provider interface and Gemini implementation.
- Constructs structured evidence context and citation identifiers.
- Treats uploaded document text as untrusted input and instructs the model to ignore embedded instructions.
- Requires structured answer output with claim/evidence references.
- Validates generated output against application schemas.
- Rejects unknown citation identifiers.
- Maps accepted identifiers to application-owned source metadata.
- Abstains when evidence is absent or insufficient.

Citation-ID validation does not prove semantic entailment between a claim and its cited passage. Semantic groundedness and citation quality require a dedicated evaluation dataset and evaluation process.

## Architecture flow

```text
Document
   ↓
Extraction
   ↓
Chunking + Source Metadata
   ↓
Embedding Service
   ↓
Gemini Embedding Provider
   ↓
PostgreSQL + pgvector
   ↓
Startup-Scoped Retrieval
   ↓
Evidence Context
   ↓
Gemini Generation Provider
   ↓
Schema / Citation-ID Validation
   ↓
Answer with Mapped Evidence or Abstention
```

## Verification snapshot

At commit `44611368edc13d35f437f0efd4e93b2d86a4333b`:

- Full backend test suite: **194 passed, 1 warning**.
- Migration head: `56979fc826af`.
- Tests use controlled mocks for external AI providers; passing tests do not establish live-provider availability or production deployment readiness.

To rerun the backend suite from the backend working directory:

```powershell
python -m pytest -v
```

## Not included in this milestone

- Authenticated registration/login/current-user endpoints.
- Startup CRUD and ownership authorization APIs.
- Document upload/list/detail/status/retry REST endpoints.
- Authenticated RAG endpoints and conversation/message persistence.
- Semantic citation verification or a curated RAG benchmark.
- Agent orchestration, ML analysis, scoring, risk analysis, investment recommendation, or report generation.
- Frontend and deployment configuration.

## Next milestone

**Secure application integration**

1. Complete authentication routes and current-user dependency.
2. Implement startup APIs with ownership enforcement.
3. Expose document upload and processing status through protected routes.
4. Expose RAG question answering only after startup authorization is enforced.
5. Add integration tests for the authenticated upload-to-answer workflow.

Do not expose the existing RAG service directly to unauthenticated callers.
