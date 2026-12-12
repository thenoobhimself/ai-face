"""FACEConnect voice module: who is speaking, never what is said."""
from .config import SAMPLE_RATE, Config
from .enroll import enroll
from .live import LiveRecognizer
from .quality import EnrollmentError
from .recognize import recognize

__all__ = ["enroll", "recognize", "LiveRecognizer", "EnrollmentError", "SAMPLE_RATE", "Config"]
