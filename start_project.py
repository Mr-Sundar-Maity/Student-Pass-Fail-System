#!/usr/bin/env python3
import sys
import os
from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parent
if str(ROOT_DIR) not in sys.path:
    sys.path.insert(0, str(ROOT_DIR))

os.chdir(ROOT_DIR)

# Set defaults from config
os.environ.setdefault('PYTHON_HOST', '127.0.0.1')
os.environ.setdefault('PYTHON_PORT', '5001')

from backend.config import PYTHON_HOST, PYTHON_PORT
from backend.server import start_python_server

print(f"Starting Python ML Backend Server on {PYTHON_HOST}:{PYTHON_PORT}...")
start_python_server(PYTHON_HOST, int(PYTHON_PORT))

print("""
╔═══════════════════════════════════════════════════════════════════════════╗
║                                                              ██╗   ██╗ ║
║ ██████╗ ██████╗  ██████╗ ██████╗ ██████╗  ██████╗ ██████╗ ██████╗ ███████╗██████╗ ║
║ ██╔══██╗██╔══██╗██╔═══██╗██╔══██╗██╔══██╗██╔═══██╗██╔══██╗██╔══██╗██╔════╝██╔══██╗║
║ ██████╔╝██████╔╝██║   ██║██████╔╝██████╔╝██║   ██║██████╔╝██║  ██║█████╗  ██████╔╝║
║ ██╔══██╗██╔══██╗██║   ██║██╔═══╝ ██╔══██╗██║   ██║██╔══██╗██║  ██║██╔══╝  ██╔══██╗║
║ ██████╔╝██║  ██║╚██████╔╝██║     ██║  ██║╚██████╔╝██║  ██║██████╔╝███████╗██║  ██║║
║ ╚═════╝ ╚═╝  ╚═╝ ╚═════╝ ╚═╝     ╚═╝  ╚═╝ ╚═════╝ ╚═╝  ╚═╝╚══════╝╚═╝  ╚═╝║
║                                                              ║
║   ✨ Lequid Glass Morphism UI Theme Now Active ✨              ║
║                                                              ██╗   ██╗ ║
╚═══════════════════════════════════════════════════════════════════════════╝
""")