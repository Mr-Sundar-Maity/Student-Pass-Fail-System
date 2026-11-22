import os
import secrets
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent
DATA_DIR = BASE_DIR / "data"
DB_PATH = Path(os.environ.get("DB_PATH", str(DATA_DIR / "student_system.db")))
MODELS_DIR = BASE_DIR / "saved_models"

PYTHON_HOST = os.environ.get("PYTHON_HOST", "127.0.0.1")
PYTHON_PORT = int(os.environ.get("PYTHON_PORT", "5001"))

_EPHEMERAL_SECRET = secrets.token_hex(32)


def get_session_secret() -> str:
    val = os.environ.get("SESSION_SECRET", "").strip()
    return val if val else _EPHEMERAL_SECRET


def get_env_admin_passcode() -> str:
    return os.environ.get("ADMIN_PASSCODE", "").strip()
