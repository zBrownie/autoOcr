class DomainError(Exception):
    """Base domain error."""


class InvalidPdfError(DomainError):
    """Raised when an uploaded file is not a valid readable PDF."""


class RangeValidationError(DomainError):
    """Raised when split page ranges or block size are invalid."""


class QueueFullError(DomainError):
    """Raised when the OCR job queue has reached capacity."""


class DiskFullError(DomainError):
    """Raised when persistent storage is below minimum free space."""


class NotFoundError(DomainError):
    """Raised when a session, document, or split cannot be found."""
