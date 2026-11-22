# Student Pass Fail System - Project Run Guide

## Project Structure

This is a full-stack "Student Pass/Fail Prediction System" with:

- **Frontend**: React + Vite + Tailwind CSS (in `src/`)
- **Backend**: Express server ( `server.ts` ) that proxies to a Python 3.11 AI/ML backend
- **Python ML Backend**: Flask-based server (`backend/server.py`) with ML engine (`backend/ml/engine.py`)

## How to Run the Full Project

### Prerequisites
- Python 3.11+ installed
- Node.js & npm installed

### 1. Install Dependencies

**Node.js dependencies:**
```bash
cd "a:\My Project\16. Student Pass Fail System"
npm install
```

**Python dependencies** (already installed):
```bash
python -m pip install flask scipy numpy pandas openai google-generativeai
```

### 2. Start the Python ML Backend Server

```bash
python -m backend.server
```

Or run the dedicated entry point:
```bash
python run.py
```

The server will start on `http://127.0.0.1:5001` by default.

### 3. Start the Express + Vite Development Server

```bash
npm run dev
```

This will start the server on `http://localhost:3000` (default port from `server.ts`).

The development server:
- Starts the Python ML backend automatically
- Waits for it to be ready
- Proxies `/api/*` requests to the Python backend
- Serves the React Vite HMR frontend

### 4. Access the Application

- **Frontend UI**: http://localhost:3000
- **Python ML API**: http://127.0.0.1:5001
- **Health Check**: http://127.0.0.1:5001/api/health → `{"ok": true, "runtime": "python-3.11"}`

## Project Features

- **Authentication**: JWT-based auth with session tokens
- **Role-based access**: admin, faculty, student roles
- **ML Predictions**: Individual and bulk student outcome predictions
- **Dataset management**: Upload CSV/Excel files for training models
- **Model training**: Train classification models with evaluation
- **Academic records**: Track attendance, marks, and study hours
- **Institutional rules**: Configurable pass/fail rules (attendance %, etc.)
- **Bulk operations**: Enroll students, upload datasets, run predictions

## Environment Variables

Copy `.env.example` to `.env` and configure:

```
GEMINI_API_KEY="YOUR_GEMINI_API_KEY"
APP_URL="http://localhost:3000"
ADMIN_PASSCODE="optional-admin-password"
```

## Development Scripts

| Script | Description |
|--------|-------------|
| `npm run dev` | Start development with tsx and Vite |
| `npm start` | Start production server (node server.ts) |
| `npm run build` | Build Vite production bundle |
| `npm run preview` | Preview production build |

Python `run.py` scripts:
- `python run.py` - Start Python ML backend
- Other scripts in the `backend/` directory for DB, ML, validation, etc.