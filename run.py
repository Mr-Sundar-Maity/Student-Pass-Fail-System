import os
import sys
from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parent
if str(ROOT_DIR) not in sys.path:
    sys.path.insert(0, str(ROOT_DIR))

from backend.config import PYTHON_HOST, PYTHON_PORT
from backend.server import start_python_server

if __name__ == "__main__":
    host = os.environ.get("PYTHON_HOST", PYTHON_HOST)
    # Support Render's PORT env var as fallback for deployment platforms
    port = int(os.environ.get("PYTHON_PORT") or os.environ.get("PORT") or str(PYTHON_PORT))
    start_python_server(host, port)
