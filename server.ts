import 'dotenv/config';
import { spawn, type ChildProcess } from 'node:child_process';
import http from 'node:http';
import path from 'node:path';
import express from 'express';

const PORT = Number(process.env.PORT ?? 3000);
const PYTHON_HOST = process.env.PYTHON_HOST ?? '127.0.0.1';
const PYTHON_PORT = Number(process.env.PYTHON_PORT ?? 5001);

let pythonProc: ChildProcess | null = null;
let shuttingDown = false;

function startPythonBackend(): ChildProcess {
  const proc = spawn('python3', ['run.py'], {
    cwd: process.cwd(),
    env: {
      ...process.env,
      PYTHON_HOST,
      PYTHON_PORT: String(PYTHON_PORT),
      PYTHONUNBUFFERED: '1',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  proc.stdout?.on('data', (chunk: Buffer) => {
    process.stdout.write(`[python-ml] ${chunk.toString()}`);
  });
  proc.stderr?.on('data', (chunk: Buffer) => {
    process.stderr.write(`[python-ml] ${chunk.toString()}`);
  });

  proc.on('exit', (code) => {
    if (!shuttingDown) {
      console.error(`[python-ml] Backend exited unexpectedly with code ${code ?? 'unknown'}`);
      pythonProc = null;
    }
  });

  pythonProc = proc;
  return proc;
}

function checkPythonHealth(): Promise<boolean> {
  return new Promise((resolve) => {
    const req = http.get(
      { host: PYTHON_HOST, port: PYTHON_PORT, path: '/api/health', timeout: 1000 },
      (res) => {
        res.resume();
        resolve(res.statusCode === 200);
      }
    );
    req.on('error', () => resolve(false));
    req.on('timeout', () => {
      req.destroy();
      resolve(false);
    });
  });
}

async function waitForPythonReady(maxAttempts = 40): Promise<void> {
  for (let i = 0; i < maxAttempts; i++) {
    if (await checkPythonHealth()) return;
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error('Timed out waiting for Python 3.11 AI/ML backend to become ready.');
}

async function startServer() {
  startPythonBackend();
  await waitForPythonReady();

  const app = express();
  app.set('trust proxy', 1);

  // Stream all /api/* requests directly to the Python 3.11 AI/ML HTTP server
  app.use('/api', (req, res) => {
    if (!pythonProc && !shuttingDown) {
      startPythonBackend();
    }

    const proxyReq = http.request(
      {
        host: PYTHON_HOST,
        port: PYTHON_PORT,
        path: req.originalUrl,
        method: req.method,
        headers: {
          ...req.headers,
          host: `${PYTHON_HOST}:${PYTHON_PORT}`,
        },
      },
      (proxyRes) => {
        res.writeHead(proxyRes.statusCode ?? 502, proxyRes.headers);
        proxyRes.pipe(res);
      }
    );

    proxyReq.on('error', (err) => {
      if (!res.headersSent) {
        res.status(502).json({ error: `Python backend unavailable: ${err.message}` });
      }
    });

    req.pipe(proxyReq);
  });

  if (process.env.NODE_ENV === 'production') {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const { createServer } = await import('vite');
    const vite = await createServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  const httpServer = app.listen(PORT, '0.0.0.0', () => {
    console.log(`Student Pass Fail System (React UI + Python 3.11 AI Engine) on http://localhost:${PORT}`);
  });

  const cleanup = () => {
    shuttingDown = true;
    httpServer.close();
    if (pythonProc && !pythonProc.killed) {
      pythonProc.kill('SIGTERM');
    }
    process.exit(0);
  };

  process.on('SIGINT', cleanup);
  process.on('SIGTERM', cleanup);
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  if (pythonProc && !pythonProc.killed) {
    pythonProc.kill('SIGTERM');
  }
  process.exit(1);
});
