"""Explicit service errors that map cleanly to HTTP responses."""


class AiServiceError(Exception):
    """Base error for expected inference-service failures."""


class ModelUnavailableError(AiServiceError):
    """The selected model file is not available or cannot be loaded."""


class InvalidMediaError(AiServiceError):
    """The supplied image or video cannot be decoded."""
