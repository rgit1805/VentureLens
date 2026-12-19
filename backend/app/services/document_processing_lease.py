from uuid import UUID

from sqlalchemy.orm import Session

from app.db.models.document import Document


class DocumentLeaseOwnershipError(Exception):
    """Raised when a worker no longer owns a document-processing lease."""


def lock_and_validate_document_lease(
    db: Session,
    document_id: UUID,
    claim_token: UUID,
) -> Document:
    """
    Lock the document row and verify that the caller owns its active lease.

    The row lock protects the ownership check and subsequent writes
    performed within the same database transaction.
    """

    document = (
        db.query(Document)
        .filter(Document.id == document_id)
        .with_for_update()
        .first()
    )

    if document is None:
        raise DocumentLeaseOwnershipError(
            f"Document {document_id} no longer exists."
        )

    if document.processing_status != "processing":
        raise DocumentLeaseOwnershipError(
            f"Document {document_id} is not currently processing."
        )

    if document.processing_claim_token != claim_token:
        raise DocumentLeaseOwnershipError(
            f"Worker no longer owns the processing lease "
            f"for document {document_id}."
        )

    return document