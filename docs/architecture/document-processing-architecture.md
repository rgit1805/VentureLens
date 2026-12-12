# VentureLens — Document Processing Architecture

## 1. Purpose

This document describes how due-diligence documents are converted into searchable evidence for RAG and future analysis workflows. It distinguishes implemented pipeline behavior from planned application integration.

## 2. Processing lifecycle

```text
Document Record / Stored File
          ↓
Background Processing Task
          ↓
Processing Claim / Lease
          ↓
Text Extraction (PDF / DOCX / TXT)
          ↓
Text Normalization
          ↓
Chunking + Source Metadata
          ↓
Embedding Generation
          ↓
Chunk and Vector Persistence
          ↓
Processing Status
          ↓
Available to Startup-Scoped Retrieval
```

The service/task pipeline is implemented. A complete authenticated document-upload and status REST workflow is still pending.

## 3. Supported formats

The implemented initial formats are:

- PDF
- DOCX
- TXT

Additional formats should be added through dedicated extractors and corresponding tests.

## 4. Document metadata

The document model retains identifiers and metadata needed to associate a file with its startup, storage location, filename/type, and processing lifecycle. Chunk records retain their document association, chunk index/content, source metadata where available, and vector embedding.

## 5. Validation and authorization boundary

File validation and processing safeguards belong in the document application workflow. Before a future upload or retrieval endpoint accepts a startup ID, it must authenticate the user and verify startup ownership. A startup filter inside vector retrieval does not independently establish user authorization.

## 6. Asynchronous processing

Document extraction, chunking, and embedding generation run through Celery background tasks rather than requiring a long-running HTTP request.

```text
Application / Task Dispatch
          ↓
      Celery Queue
          ↓
     Worker Task
          ↓
  Processing Service
          ↓
  Persist Result / Status
```

## 7. Processing states and concurrency

The lifecycle includes uploaded/queued/processing/completed/failed states. Processing lease fields and claim tokens are used to protect against duplicate or stale workers. A worker must only finalize work when it still owns the active claim. Failure/retry behavior is handled through the processing service and task layer.

## 8. Text extraction and chunking

The extraction layer handles the supported file formats and converts extracted content into text suitable for chunking. Chunking retains document association, deterministic chunk ordering, and source metadata where available. Chunk-size and overlap choices should be evaluated against retrieval quality rather than treated as universally optimal.

## 9. Embeddings and vector storage

The embedding provider is abstracted behind an interface. Gemini Embedding 2 is the configured V1 provider with 768-dimensional output. The embedding service validates inputs and provider outputs, including dimensions and finite numeric values. Chunk embeddings are persisted to PostgreSQL using pgvector.

## 10. Retrieval boundary

The retrieval service scopes results to a startup and excludes chunks without embeddings and documents that are not completed. The application layer must additionally enforce that the authenticated user owns or is otherwise authorized for that startup.

## 11. Evidence traceability

```text
RAG Claim
   ↓
Citation ID
   ↓
Retrieved Chunk
   ↓
Document
   ↓
Page / Section / Source Metadata
```

Generated citations must be mapped from validated identifiers to metadata retrieved by the application. Model-generated source metadata must not be trusted.

## 12. Reprocessing

Controlled reprocessing should account for changes to extraction logic, chunking strategy, or embedding model. Future implementation should version processing/embedding configurations so incompatible vector representations are not mixed.

## 13. Failure handling

Expected failures include unsupported/corrupt files, extraction errors, embedding-provider failures, queue/worker failures, and database errors. The service/task layer records processing failure state and supports controlled retries. User-facing APIs should expose safe status information while retaining diagnostic detail in logs.

## 14. Current implementation status

Implemented:

- PDF, DOCX, and TXT text extraction.
- Document chunking and persistence.
- Gemini embedding provider and embedding-service validation.
- 768-dimensional pgvector storage.
- Celery task integration.
- Processing lease/claim-token safeguards and stale-worker protection.
- Retry/failure handling.
- Startup-scoped retrieval of chunks from completed documents.

Not yet implemented:

- Authenticated document upload endpoint.
- User/startup ownership enforcement in an exposed document API.
- Document list/detail/status/retry endpoints.
- Full end-to-end upload-to-answer workflow through REST APIs.
- Processing-version migration/re-embedding strategy.
