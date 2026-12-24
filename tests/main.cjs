// Standalone checks with no Electron, account, real timers, files or ports.
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');
const { EventEmitter } = require('node:events');

const rootDir = path.join(__dirname, '..');
const mainFile = path.join(rootDir, 'main.js');
const adapter = require(path.join(rootDir, 'adapter.js'));

function createHarness({ env = {}, keyContent = 'dummy-test-value', hasKeyFile = true } = {}) {
  let callback;
  let listened = null;
  let fail = false;
  let scans = 0;
  const children = [];
  const scheduled = [];

  const mockFs = {
    existsSync: (p) => ['win-tracker.exe', 'user-assets'].includes(path.basename(p)),
    writeFileSync() {},
    renameSync() { if (fail) throw Error('disk full'); },
    readFileSync(p) {
      if (path.basename(p) === 'widget.key') {
        if (!hasKeyFile) throw Error('ENOENT');
        return keyContent;
      }
      throw Error('ENOENT');
    },
    readdirSync() { scans++; return []; }
  };

  const mocks = {
    path,
    fs: mockFs,
    os: { homedir: () => 'mock' },
    './quota-service': {},
    './adapter': adapter,
    electron: { app: { requestSingleInstanceLock: () => false, quit() {} } },
    child_process: {
      spawn() {
        const child = new EventEmitter();
        child.stdout = new EventEmitter();
        children.push(child);
        return child;
      }
    },
    http: {
      createServer(cb) {
        callback = cb;
        return {
          on() {},
          listen(port, host) { listened = { port, host }; }
        };
      }
    }
  };

  const sandbox = vm.createContext({
    require: (k) => mocks[k],
    __dirname: 'mock',
    process: { pid: 1, env },
    console: { error() {}, warn() {} },
    clearTimeout(t) { if (t) t.canceled = true; },
    setTimeout(fn, ms) { const t = { fn, ms }; scheduled.push(t); return t; },
    clearInterval(t) { if (t) t.canceled = true; },
    setInterval(fn, ms) { const t = { fn, ms, interval: true }; scheduled.push(t); return t; }
  });

  const run = (str) => vm.runInContext(str, sandbox);
  run(fs.readFileSync(mainFile, 'utf8'));

  function send(method, url, headers, body = '') {
    const req = Object.assign(new EventEmitter(), { headers, method, url });
    let code = 0;
    let resBody = '';
    callback(req, {
      writeHead(n) { code = n; },
      end(chunk) { if (chunk) resBody += String(chunk); }
    });
    if (body) req.emit('data', Buffer.from(body));
    req.emit('end');
    return { code, body: resBody };
  }

  return {
    run,
    send,
    children,
    scheduled,
    getListened: () => listened,
    getScans: () => scans,
    setFail: (v) => { fail = v; }
  };
}

// 1. Original 1.1.0 checks (antigravity preset)
{
  const h = createHarness();
  h.run('config.quotaPollEnabled=false');
  assert.equal(h.run("applyMascotState({mode:'drawing',conversationId:'A'}).mode"), 'drawing');
  assert.equal(h.run("triggerTaskDone({conversationId:'child',rootConversationId:'A'})"), false);
  assert.equal(h.run("triggerTaskDone({conversationId:'A',fullyIdle:false})"), false);
  assert.equal(h.run("triggerTaskDone({conversationId:'B'})"), true);
  assert.equal(h.run("remainingActivity().mode"), 'drawing');
  assert.equal(h.run("triggerTaskDone({conversationId:'B'})"), false);
  assert.equal(h.run("triggerTaskDone({conversationId:'A'})"), true);
  assert.equal(h.run("remainingActivity().mode"), 'idle');
  assert.equal(h.run("triggerTaskDone({reason:'ERROR'})"), false);
  console.log('PASS independent conversations, child stops, duplicate and error suppression');

  h.setFail(true);
  assert.equal(h.run('saveConfig({idleImage:"new.png"})'), false);
  assert.equal(h.run('config.idleImage'), '');
  assert.equal(h.getScans(), 0);
  h.setFail(false);
  assert.equal(h.run('saveConfig({idleImage:"ok.png"})'), true);
  assert.equal(h.run('config.idleImage'), 'ok.png');
  assert.ok(h.getScans() > 0);
  console.log('PASS failed save preserves prior config and skips cleanup');

  h.run('startWindowTracker()');
  h.children[0].emit('error', Error('crash'));
  h.children[0].emit('exit', 1);
  assert.equal(h.scheduled.filter((t) => t.ms === 1000).length, 1);
  h.scheduled.at(-1).fn();
  assert.equal(h.children.length, 2);
  h.run('shuttingDown=true');
  h.children[1].emit('exit', 0);
  assert.equal(h.scheduled.at(-1).ms, 1000);
  console.log('PASS tracker restarts once and respects shutdown');

  h.run('startNotifyServer()');
  assert.deepEqual(h.getListened(), { port: 47891, host: '127.0.0.1' });
  const ok = { 'x-neko-key': 'dummy-test-value' };
  assert.equal(h.send('POST', '/state', {}, '{}').code, 403);
  assert.equal(h.send('POST', '/state', { ...ok, origin: 'other' }, '{}').code, 403);
  assert.equal(h.send('POST', '/state', ok, '{').code, 400);
  assert.equal(h.send('POST', '/state', ok, '{"mode":"reading"}').code, 200);
  assert.equal(h.run('currentMascotState'), 'reading');
  console.log('PASS authentication, loopback bind, invalid requests and genuine events');
}

// 2. Adapter precedence & edge cases (env > config > preset; undefined vs false/0/"")
{
  const r1 = adapter.resolveAdapterConfig({
    config: {
      adapter: 'antigravity',
      port: 49000,
      windowTrackingEnabled: false,
      quotaMonitorEnabled: true,
      authKeyPath: 'C:/custom/key'
    },
    env: {
      NEKO_PORT: '51234',
      NEKO_QUOTA_ENABLED: '0',
      NEKO_AUTH_KEY_PATH: ''
    },
    homedir: 'mock'
  });
  assert.equal(r1.id, 'antigravity');
  assert.equal(r1.port, 51234);
  assert.equal(r1.capabilities.windowTracking, false);
  assert.equal(r1.capabilities.quotaMonitor, false);
  assert.equal(r1.authKeyPath, '');
  assert.equal(r1.defaultAlwaysOnTopMode, 'always');

  const r2 = adapter.resolveAdapterConfig({
    config: { adapter: 'auto', targetProcessNames: ['Antigravity'] },
    env: { NEKO_TARGET_PROCESSES: '' },
    homedir: 'mock'
  });
  assert.equal(r2.id, 'antigravity');
  assert.deepEqual(r2.targetProcessNames, []);
  assert.equal(r2.capabilities.windowTracking, false);

  const r3 = adapter.resolveAdapterConfig({
    config: { adapter: 'generic' },
    env: {},
    homedir: 'mock'
  });
  assert.equal(r3.id, 'generic');
  assert.equal(r3.authMode, 'optional');
  assert.equal(r3.authKeyPath, '');
  assert.deepEqual(r3.capabilities, {
    windowTracking: false,
    autoExit: false,
    quotaMonitor: false,
    subsessionFilter: false
  });
  console.log('PASS adapter precedence and undefined/false/0/empty-string edge cases');
}

// 3. Generic mode graceful degradation (no quota CLI, no window tracking, no rootConversationId filter, missing key path)
{
  const g = createHarness({ env: { NEKO_ADAPTER: 'generic' }, hasKeyFile: false });
  g.run('startWindowTracker()');
  assert.equal(g.children.length, 0);
  const timersBefore = g.scheduled.length;
  g.run('startQuotaMonitor()');
  assert.equal(g.scheduled.length, timersBefore);

  // Flat session tracking without subsession filtering
  assert.equal(g.run("applyMascotState({mode:'reading',conversationId:'child-1',rootConversationId:'root-1'}).mode"), 'reading');
  assert.equal(g.run("triggerTaskDone({conversationId:'child-1',rootConversationId:'root-1'})"), true);

  // Optional auth with missing key path allows local loopback POST /state, still rejects Origin and non-forced /quit
  g.run('startNotifyServer()');
  assert.deepEqual(g.getListened(), { port: 47891, host: '127.0.0.1' });
  const health = g.send('GET', '/health', {});
  assert.equal(health.code, 200);
  assert.equal(JSON.parse(health.body).adapter, 'generic');
  assert.equal(g.send('POST', '/state', {}, '{"mode":"drawing"}').code, 200);
  assert.equal(g.run('currentMascotState'), 'drawing');
  assert.equal(g.send('POST', '/state', { origin: 'https://evil.example' }, '{"mode":"idle"}').code, 403);
  assert.equal(g.send('POST', '/quit', {}, '').code, 409);

  // Generic mode with explicit NEKO_AUTH_KEY enforces X-Neko-Key
  const gAuth = createHarness({ env: { NEKO_ADAPTER: 'generic', NEKO_AUTH_KEY: 's3cr3t' }, hasKeyFile: false });
  gAuth.run('startNotifyServer()');
  assert.equal(gAuth.send('POST', '/state', {}, '{"mode":"reading"}').code, 403);
  assert.equal(gAuth.send('POST', '/state', { 'x-neko-key': 's3cr3t' }, '{"mode":"reading"}').code, 200);
  console.log('PASS generic mode degradation, flat sessions, optional auth and origin protection');
}
