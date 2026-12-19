# VentureLens — RAG Design

## 1. Purpose

The RAG subsystem answers questions using evidence retrieved from startup-specific due-diligence documents. It is designed as decision support: generated content must remain traceable to retrieved evidence, and the system must not invent source details or unsupported claims.

## 2. Retrieval and generation pipeline

Target flow:

```text
User Question
      ↓
Authorization / Startup Scope
      ↓
Query Embedding
      ↓
Startup-Scoped Vector Retrieval
      ↓
Context Construction
      ↓
Grounded Prompt
      ↓
LLM Generation
      ↓
Schema and Citation-ID Validation
      ↓
Application-Owned Citation Mapping
      ↓
Answer / Abstention
```

**Current boundary:** the retrieval and answer-generation service pipeline is implemented. An authenticated REST endpoint and conversation-history workflow are not yet exposed. Authorization must be enforced by the future API/application boundary before the service is called.

## 3. Knowledge source

The initial knowledge source is processed documents stored as chunks with source metadata and embeddings in PostgreSQL + pgvector.

The document pipeline supports PDF, DOCX, and TXT extraction, chunking, embedding generation, and persistence. The embedding provider is abstracted, with Gemini Embedding 2 configured for 768-dimensional vectors.

## 4. Retrieval controls

The implemented retrieval layer:

- Accepts a query embedding and validates its structure, dimensions, and numeric values.
- Uses pgvector cosine-distance retrieval.
- Restricts results to the requested startup.
- Retrieves only chunks with embeddings from completed documents.
- Supports a configurable top-k limit.
- Returns chunk/document metadata needed for evidence mapping.

The service-level startup filter is not a substitute for user authorization. The calling application must first verify that the authenticated user is allowed to access the requested startup.

## 5. Context construction and prompt safety

Retrieved evidence is passed to generation as structured context with application-assigned citation identifiers (for example, `C1`, `C2`). Uploaded document text is untrusted data. Prompt instructions tell the model to ignore instructions embedded in source documents, use only supplied evidence for document-grounded claims, cite supporting evidence, and abstain when the context is insufficient.

## 6. Answer and citation validation

The generation layer uses a provider interface with a Gemini implementation. The RAG orchestration service parses the generated structured response and validates it against application schemas.

Citation identifiers are checked against the evidence supplied to the model. Valid identifiers are mapped to application-owned document/chunk metadata rather than trusting model-generated source metadata. Unknown citation identifiers are rejected, and insufficient evidence produces an abstention response.

**Important limitation:** citation-ID validation confirms that a citation refers to a retrieved item. It does not prove that the cited passage semantically entails the associated claim. Semantic groundedness, citation precision, and answer quality still require evaluation.

## 7. Evidence model

```text
Answer Claim
    ↓
Validated Citation ID
    ↓
Retrieved Chunk Metadata
    ↓
Document Chunk
    ↓
Document
    ↓
Page / Section (where available)
```

The application should preserve source traceability so an analyst can inspect the underlying document evidence.

## 8. Conversation history

Conversation persistence, message history, and startup-scoped conversation APIs are planned. Conversation history may provide conversational context, but retrieved document evidence must remain the source of truth for document-grounded claims.

## 9. Evaluation

Evaluation is not complete merely because service tests pass. Planned evaluation should include:

- Retrieval relevance and ranking quality.
- Context precision and recall.
- Answer groundedness and faithfulness.
- Citation correctness and semantic support.
- Abstention behavior for insufficient or conflicting evidence.
- Robustness to prompt injection in uploaded documents.
- Latency, token usage, and provider failures.

Use a curated evaluation dataset with expected evidence and reference answers. Track regressions when changing chunking, embedding models, top-k, prompts, or generation settings.

## 10. Current implementation status

Implemented and covered by backend tests:

- Embedding provider abstraction and Gemini embedding integration.
- Embedding input/output validation.
- Document chunk embedding persistence.
- Startup-scoped vector retrieval with completed-document and embedded-chunk filters.
- RAG retrieval orchestration.
- Gemini generation provider abstraction.
- Structured generation schemas and prompt construction.
- Citation-ID validation and mapping to application-owned evidence metadata.
- Abstention when evidence is absent or insufficient.

Remaining integration and quality work:

- Authenticated RAG REST endpoint.
- Startup ownership enforcement at the API/application boundary.
- Conversation and message persistence.
- Semantic citation/claim verification and a repeatable RAG evaluation set.
- End-to-end tests using a real database and controlled provider mocks.
