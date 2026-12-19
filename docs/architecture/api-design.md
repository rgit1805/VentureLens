# VentureLens — API Design

## 1. API style

VentureLens is designed to expose versioned REST APIs through FastAPI.

Base path:

```text
/api/v1
```

**Current implementation:** the FastAPI application and versioned router are present, but the router currently exposes the health route only. The resource groups and flows below are planned API contracts, not endpoints that are already available.

## 2. Planned resource groups

| Resource | Intended purpose | Current status |
|---|---|---|
| `/auth` | Registration, login, current user | Not exposed |
| `/startups` | Startup profiles and lifecycle | Model exists; API pending |
| `/financials` | Structured financial/business data | Model exists; API pending |
| `/documents` | Upload, metadata, processing status | Processing services exist; API pending |
| `/conversations` | RAG conversations and messages | RAG services exist; persistence/API pending |
| `/analyses` | Due-diligence runs and results | Planned |
| `/risks` | Structured risk findings | Planned |
| `/reports` | Report generation and retrieval | Planned |

## 3. API principles

- Use resource-oriented URLs and standard HTTP methods.
- Validate requests and responses with Pydantic schemas.
- Return stable response structures and safe error codes.
- Authenticate users before accessing protected resources.
- Verify startup ownership for every startup-scoped operation.
- Keep long-running operations asynchronous and return a resource ID/status.
- Do not expose internal exceptions, secrets, or database details.
- Keep routers thin; delegate business logic to application services.

## 4. Planned flows

### Create startup

```text
POST /api/v1/startups
        ↓
Authentication + validation
        ↓
Startup application service
        ↓
PostgreSQL
```

### Upload document

```text
POST /api/v1/startups/{startup_id}/documents
        ↓
Authentication + startup ownership check
        ↓
File validation + document record/storage
        ↓
Queue document-processing task
        ↓
Return document ID + processing status
```

### Ask a RAG question

```text
POST /api/v1/startups/{startup_id}/conversations/{id}/messages
        ↓
Authentication + startup ownership check
        ↓
RAG service
        ↓
Vector retrieval + generation
        ↓
Answer + application-mapped evidence
```

### Start due diligence

```text
POST /api/v1/startups/{startup_id}/analyses
        ↓
Authentication + startup ownership check
        ↓
Create analysis record
        ↓
Queue analysis workflow
        ↓
Return analysis ID + status
```

These are design examples; route paths and payload contracts should be finalized when the corresponding API is implemented.

## 5. Error response

A consistent error structure is proposed:

```json
{
  "error": {
    "code": "RESOURCE_NOT_FOUND",
    "message": "The requested resource was not found."
  }
}
```

## 6. API documentation

FastAPI OpenAPI documentation will serve as the implementation-level API reference. Endpoint contracts must be updated alongside route and schema changes.

## 7. Security requirements

- Use a well-defined authentication mechanism and validate tokens on every protected request.
- Do not trust client-supplied user IDs or ownership claims.
- Resolve the authenticated user from the token and database.
- Check startup ownership before document retrieval, upload, financial access, or analysis.
- Prefer a not-found response for inaccessible startup resources where this avoids disclosing their existence.
- Keep secrets out of source control and API responses.
