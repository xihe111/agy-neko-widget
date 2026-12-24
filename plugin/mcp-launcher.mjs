import http from 'node:http';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function resolveWidgetDir() {
  if (process.env.AGY_NEKO_WIDGET_DIR) {
    return process.env.AGY_NEKO_WIDGET_DIR;
  }
  const pathFile = path.join(__dirname, 'widget-path.json');
  try {
    if (fs.existsSync(pathFile)) {
      const raw = fs.readFileSync(pathFile, 'utf8').replace(/^\uFEFF/, '');
      const data = JSON.parse(raw);
      if (data && typeof data.widgetDir === 'string' && data.widgetDir.trim()) {
        return data.widgetDir.trim();
      }
    }
  } catch {}
  return path.resolve(__dirname, '..');
}

const WIDGET_DIR = resolveWidgetDir();

function resolveElectronExe(widgetDir) {
  const candidates = [
    process.env.AGY_ELECTRON_EXE || '',
    path.join(widgetDir, 'node_modules', 'electron', 'dist', 'electron.exe'),
    process.env.LOCALAPPDATA ? path.join(process.env.LOCALAPPDATA, 'agy-electron-runtime', 'dist', 'electron.exe') : ''
  ];
  for (const p of candidates) {
    if (p && fs.existsSync(p)) return p;
  }
  return '';
}

const PORT = Number(process.env.NEKO_PORT) || 47891;
let key = process.env.NEKO_AUTH_KEY ? String(process.env.NEKO_AUTH_KEY).trim() : '';
if (!key) {
  const keyPath = process.env.NEKO_AUTH_KEY_PATH || path.join(__dirname, 'widget.key');
  try { key = fs.readFileSync(keyPath, 'utf8').trim(); } catch {}
}

let child = null;
let shuttingDown = false;

function httpRequest(method, urlPath, timeoutMs = 300) {
  return new Promise((resolve) => {
    const headers = key ? { 'X-Neko-Key': key } : {};
    const req = http.request(
      { hostname: '127.0.0.1', port: PORT, path: urlPath, method, headers, timeout: timeoutMs },
      (res) => {
        let body = '';
        res.setEncoding('utf8');
        res.on('data', (chunk) => { body += chunk; });
        res.on('end', () => {
          let parsed = null;
          try { parsed = body ? JSON.parse(body) : null; } catch {}
          resolve({
            status: res.statusCode || 0,
            ok: res.statusCode === 200 && (!parsed || parsed.ok !== false)
          });
        });
      }
    );
    req.on('timeout', () => { req.destroy(); resolve({ status: 0, ok: false }); });
    req.on('error', () => resolve({ status: 0, ok: false }));
    req.end();
  });
}

async function ensureWidgetLaunched() {
  const health = await httpRequest('GET', '/health', 250);
  if (shuttingDown) return;
  const electronExe = resolveElectronExe(WIDGET_DIR);
  if (!health.ok && electronExe) {
    child = spawn(electronExe, [WIDGET_DIR], {
      cwd: WIDGET_DIR,
      detached: true,
      windowsHide: true,
      stdio: 'ignore'
    });
    child.unref();
    child.on('error', () => {
      child = null;
    });
    child.on('exit', () => {
      child = null;
    });
  }
}

async function shutdown() {
  if (shuttingDown) return;
  shuttingDown = true;
  // Only request quit if THIS launcher spawned the widget, and respect 409 / ok:false when user disabled auto-exit
  if (child) {
    const res = await httpRequest('POST', '/quit', 350);
    if (res.ok && !child.killed) {
      try { child.kill(); } catch {}
    }
  }
  process.exit(0);
}

process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);

function send(msg) {
  process.stdout.write(JSON.stringify(msg) + '\n');
}

const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
rl.on('line', (line) => {
  const trimmed = line.trim();
  if (!trimmed) return;
  let req;
  try {
    req = JSON.parse(trimmed);
  } catch {
    return;
  }
  if (req.id === undefined || req.id === null) return;

  if (req.method === 'initialize') {
    send({
      jsonrpc: '2.0',
      id: req.id,
      result: {
        protocolVersion: req.params?.protocolVersion || '2024-11-05',
        capabilities: { tools: {} },
        serverInfo: { name: 'agy-neko-widget', version: '1.0.0' }
      }
    });
  } else if (req.method === 'tools/list') {
    send({ jsonrpc: '2.0', id: req.id, result: { tools: [] } });
  } else if (req.method === 'ping') {
    send({ jsonrpc: '2.0', id: req.id, result: {} });
  } else {
    send({
      jsonrpc: '2.0',
      id: req.id,
      error: { code: -32601, message: `Method not found: ${req.method}` }
    });
  }
});

rl.on('close', () => {
  shutdown();
});

ensureWidgetLaunched().catch(() => {});
