#!/usr/bin/env node
/**
 * Minimal zero-dependency generic bridge for Neko Widget.
 *
 * Examples:
 *   node examples/generic-bridge.js reading
 *   node examples/generic-bridge.js drawing --conversation conv-1
 *   node examples/generic-bridge.js wait --project demo --wait-type approval
 *   node examples/generic-bridge.js done --conversation conv-1
 *   echo '{"event":"tool_start","tool":"generate_image","session_id":"s1"}' | node examples/generic-bridge.js --stdin
 *
 * Environment variables:
 *   NEKO_PORT          Target port on 127.0.0.1 (default: 47891)
 *   NEKO_AUTH_KEY      Optional shared secret for X-Neko-Key header
 *   NEKO_AUTH_KEY_PATH Optional path to key file (e.g. widget.key)
 */

const fs = require('node:fs');
const http = require('node:http');

function parseArgs(argv) {
  const opts = { flags: {}, positionals: [] };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg.startsWith('--')) {
      const key = arg.slice(2);
      const next = argv[i + 1];
      if (!next || next.startsWith('--')) {
        opts.flags[key] = true;
      } else {
        opts.flags[key] = next;
        i++;
      }
    } else {
      opts.positionals.push(arg);
    }
  }
  return opts;
}

function resolveKey() {
  if (process.env.NEKO_AUTH_KEY) {
    return String(process.env.NEKO_AUTH_KEY).trim();
  }
  if (process.env.NEKO_AUTH_KEY_PATH) {
    try {
      return fs.readFileSync(process.env.NEKO_AUTH_KEY_PATH, 'utf8').trim();
    } catch {
      return '';
    }
  }
  return '';
}

function mapStdinEvent(evt) {
  const eventName = String(evt.event || evt.hookEventName || evt.type || '').toLowerCase();
  const tool = String(evt.tool || evt.toolName || (evt.toolCall && evt.toolCall.name) || '').toLowerCase();
  const conversationId = String(evt.conversationId || evt.conversation_id || evt.session_id || '');
  const rootConversationId = String(evt.rootConversationId || evt.root_conversation_id || '');
  const project = String(evt.project || '');

  if (eventName === 'stop' || eventName === 'done' || eventName === 'task_done' || eventName === 'turn_complete') {
    return {
      route: '/notify',
      payload: {
        reason: String(evt.reason || 'NO_TOOL_CALL'),
        conversationId,
        rootConversationId
      }
    };
  }

  let mode = evt.mode ? String(evt.mode) : 'reading';
  if (!evt.mode) {
    if (eventName === 'idle' || eventName === 'cancel' || eventName === 'error') {
      mode = 'idle';
    } else if (eventName === 'wait' || eventName === 'approval' || tool.includes('ask_question')) {
      mode = 'wait';
    } else if (/image|draw|paint|render/.test(tool)) {
      mode = 'drawing';
    }
  }

  return {
    route: '/state',
    payload: {
      mode,
      source: String(evt.source || 'generic-bridge'),
      conversationId,
      rootConversationId,
      project,
      waitType: mode === 'wait' ? String(evt.waitType || 'question') : ''
    }
  };
}

function postJson(route, payload) {
  return new Promise((resolve) => {
    const port = Number(process.env.NEKO_PORT) || 47891;
    const key = resolveKey();
    const body = Buffer.from(JSON.stringify(payload), 'utf8');
    const headers = {
      'Content-Type': 'application/json; charset=utf-8',
      'Content-Length': body.length
    };
    if (key) headers['X-Neko-Key'] = key;

    const req = http.request(
      { hostname: '127.0.0.1', port, path: route, method: 'POST', headers, timeout: 1000 },
      (res) => {
        let out = '';
        res.setEncoding('utf8');
        res.on('data', (chunk) => { out += chunk; });
        res.on('end', () => resolve({ status: res.statusCode || 0, body: out }));
      }
    );
    req.on('timeout', () => { req.destroy(); resolve({ status: 0, body: 'timeout' }); });
    req.on('error', (err) => resolve({ status: 0, body: err.message }));
    req.write(body);
    req.end();
  });
}

async function readStdin() {
  const chunks = [];
  for await (const chunk of process.stdin) chunks.push(chunk);
  return Buffer.concat(chunks).toString('utf8').trim();
}

async function main() {
  const { flags, positionals } = parseArgs(process.argv.slice(2));
  let req;

  if (flags.stdin) {
    const raw = await readStdin();
    if (!raw) process.exit(0);
    const parsed = JSON.parse(raw);
    req = mapStdinEvent(parsed);
  } else {
    const action = (positionals[0] || 'reading').trim();
    const conversationId = String(flags.conversation || '');
    const rootConversationId = String(flags.root || '');
    if (action === 'done' || action === 'notify') {
      req = {
        route: '/notify',
        payload: { reason: String(flags.reason || 'NO_TOOL_CALL'), conversationId, rootConversationId }
      };
    } else {
      req = {
        route: '/state',
        payload: {
          mode: action,
          source: String(flags.source || 'generic-bridge'),
          conversationId,
          rootConversationId,
          project: String(flags.project || ''),
          waitType: action === 'wait' ? String(flags['wait-type'] || 'question') : ''
        }
      };
    }
  }

  const res = await postJson(req.route, req.payload);
  if (flags.verbose) {
    process.stdout.write(JSON.stringify({ route: req.route, status: res.status, body: res.body }) + '\n');
  }
}

main().catch((err) => {
  process.stderr.write(`[generic-bridge] ${err.message}\n`);
  process.exitCode = 1;
});
