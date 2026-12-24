const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');

const AUTH_MODES = new Set(['required', 'optional', 'none']);
const AUTO_EXIT_MODES = new Set(['process-and-http', 'http-only', 'none']);

function hasOwn(obj, key) {
  return !!obj && Object.prototype.hasOwnProperty.call(obj, key) && obj[key] !== undefined;
}

function parseBoolEnv(raw) {
  if (raw === undefined || raw === null) return undefined;
  const s = String(raw).trim().toLowerCase();
  if (s === '1' || s === 'true' || s === 'yes' || s === 'on') return true;
  if (s === '0' || s === 'false' || s === 'no' || s === 'off') return false;
  return undefined;
}

function parsePort(val) {
  if (val === undefined || val === null || val === '') return undefined;
  const n = Number(val);
  if (Number.isInteger(n) && n >= 1 && n <= 65535) return n;
  return undefined;
}

function parseAuthMode(val) {
  if (typeof val !== 'string') return undefined;
  const s = val.trim().toLowerCase();
  return AUTH_MODES.has(s) ? s : undefined;
}

function parseAutoExitMode(val) {
  if (typeof val !== 'string') return undefined;
  const s = val.trim().toLowerCase();
  return AUTO_EXIT_MODES.has(s) ? s : undefined;
}

function normalizeProcessList(val) {
  if (Array.isArray(val)) {
    return val.map((item) => String(item || '').trim()).filter(Boolean);
  }
  if (typeof val === 'string') {
    const trimmed = val.trim();
    if (!trimmed) return [];
    return trimmed.split(',').map((item) => item.trim()).filter(Boolean);
  }
  return undefined;
}

function getPresets(homedir = os.homedir()) {
  return {
    antigravity: {
      id: 'antigravity',
      hostName: 'Antigravity',
      port: 47891,
      authMode: 'required',
      authKey: '',
      authKeyPath: path.join(homedir, '.gemini', 'config', 'plugins', 'agy-neko-widget', 'widget.key'),
      targetProcessNames: ['Antigravity'],
      autoExitMode: 'process-and-http',
      defaultAlwaysOnTopMode: 'smart',
      capabilities: {
        windowTracking: true,
        autoExit: true,
        quotaMonitor: true,
        subsessionFilter: true
      }
    },
    generic: {
      id: 'generic',
      hostName: 'Generic Harness',
      port: 47891,
      authMode: 'optional',
      authKey: '',
      authKeyPath: '',
      targetProcessNames: [],
      autoExitMode: 'none',
      defaultAlwaysOnTopMode: 'always',
      capabilities: {
        windowTracking: false,
        autoExit: false,
        quotaMonitor: false,
        subsessionFilter: false
      }
    }
  };
}

function normalizeAdapterName(raw) {
  if (typeof raw !== 'string') return undefined;
  const s = raw.trim().toLowerCase();
  if (!s || s === 'auto' || s === 'antigravity') return 'antigravity';
  if (s === 'generic') return 'generic';
  return undefined;
}

function resolveOption(envVal, cfgVal, defaultVal) {
  if (envVal !== undefined) return envVal;
  if (cfgVal !== undefined) return cfgVal;
  return defaultVal;
}

function resolveAdapterConfig({ config = {}, env = process.env, homedir = os.homedir() } = {}) {
  const presets = getPresets(homedir);
  const envAdapter = hasOwn(env, 'NEKO_ADAPTER') ? normalizeAdapterName(env.NEKO_ADAPTER) : undefined;
  const cfgAdapter = hasOwn(config, 'adapter') ? normalizeAdapterName(config.adapter) : undefined;
  const adapterId = resolveOption(envAdapter, cfgAdapter, 'antigravity');
  const preset = presets[adapterId] || presets.antigravity;

  const port = resolveOption(
    hasOwn(env, 'NEKO_PORT') ? parsePort(env.NEKO_PORT) : undefined,
    hasOwn(config, 'port') ? parsePort(config.port) : undefined,
    preset.port
  );

  const authMode = resolveOption(
    hasOwn(env, 'NEKO_AUTH_MODE') ? parseAuthMode(env.NEKO_AUTH_MODE) : undefined,
    hasOwn(config, 'authMode') ? parseAuthMode(config.authMode) : undefined,
    preset.authMode
  );

  const authKey = resolveOption(
    hasOwn(env, 'NEKO_AUTH_KEY') ? String(env.NEKO_AUTH_KEY).trim() : undefined,
    typeof config.authKey === 'string' ? config.authKey.trim() : undefined,
    preset.authKey
  );

  const authKeyPath = resolveOption(
    hasOwn(env, 'NEKO_AUTH_KEY_PATH') ? String(env.NEKO_AUTH_KEY_PATH).trim() : undefined,
    typeof config.authKeyPath === 'string' ? config.authKeyPath.trim() : undefined,
    preset.authKeyPath
  );

  const targetProcessNames = resolveOption(
    hasOwn(env, 'NEKO_TARGET_PROCESSES') ? normalizeProcessList(env.NEKO_TARGET_PROCESSES) : undefined,
    hasOwn(config, 'targetProcessNames') ? normalizeProcessList(config.targetProcessNames) : undefined,
    preset.targetProcessNames
  );

  const autoExitMode = resolveOption(
    hasOwn(env, 'NEKO_AUTO_EXIT_MODE') ? parseAutoExitMode(env.NEKO_AUTO_EXIT_MODE) : undefined,
    hasOwn(config, 'autoExitMode') ? parseAutoExitMode(config.autoExitMode) : undefined,
    preset.autoExitMode
  );

  const rawWindowTracking = resolveOption(
    hasOwn(env, 'NEKO_WINDOW_TRACKING') ? parseBoolEnv(env.NEKO_WINDOW_TRACKING) : undefined,
    typeof config.windowTrackingEnabled === 'boolean' ? config.windowTrackingEnabled : undefined,
    preset.capabilities.windowTracking
  );
  const windowTracking = !!(rawWindowTracking && targetProcessNames.length > 0);

  const rawAutoExit = resolveOption(
    hasOwn(env, 'NEKO_AUTO_EXIT_ENABLED') ? parseBoolEnv(env.NEKO_AUTO_EXIT_ENABLED) : undefined,
    typeof config.autoExitEnabled === 'boolean' ? config.autoExitEnabled : undefined,
    preset.capabilities.autoExit
  );
  const autoExit = !!(rawAutoExit && autoExitMode !== 'none');

  const quotaMonitor = !!resolveOption(
    hasOwn(env, 'NEKO_QUOTA_ENABLED') ? parseBoolEnv(env.NEKO_QUOTA_ENABLED) : undefined,
    typeof config.quotaMonitorEnabled === 'boolean' ? config.quotaMonitorEnabled : undefined,
    preset.capabilities.quotaMonitor
  );

  const subsessionFilter = !!resolveOption(
    hasOwn(env, 'NEKO_SUBSESSION_FILTER') ? parseBoolEnv(env.NEKO_SUBSESSION_FILTER) : undefined,
    typeof config.subsessionFilterEnabled === 'boolean' ? config.subsessionFilterEnabled : undefined,
    preset.capabilities.subsessionFilter
  );

  return {
    id: preset.id,
    hostName: preset.hostName,
    host: '127.0.0.1',
    port,
    authMode,
    authKey,
    authKeyPath,
    targetProcessNames,
    autoExitMode,
    defaultAlwaysOnTopMode: windowTracking ? preset.defaultAlwaysOnTopMode : 'always',
    capabilities: {
      windowTracking,
      autoExit,
      quotaMonitor,
      subsessionFilter
    }
  };
}

function loadAuthKey(resolved, fsModule = fs) {
  if (!resolved) return '';
  if (typeof resolved.authKey === 'string' && resolved.authKey.length > 0) {
    return resolved.authKey;
  }
  if (typeof resolved.authKeyPath === 'string' && resolved.authKeyPath.length > 0) {
    try {
      return String(fsModule.readFileSync(resolved.authKeyPath, 'utf8')).trim();
    } catch {
      return '';
    }
  }
  return '';
}

function safeKeyEquals(provided, expected) {
  if (typeof provided !== 'string' || typeof expected !== 'string') return false;
  const a = Buffer.from(provided, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (a.length !== b.length || a.length === 0) return false;
  try {
    return crypto.timingSafeEqual(a, b);
  } catch {
    return false;
  }
}

function verifyRequestAuth(req, { authMode = 'required', key = '' } = {}) {
  const headers = (req && req.headers) || {};
  // Always reject browser cross-origin requests regardless of authMode
  if (headers.origin) {
    return { ok: false, status: 403, reason: 'origin-not-allowed' };
  }
  if (authMode === 'none') {
    return { ok: true, unauthenticated: true };
  }
  const provided = typeof headers['x-neko-key'] === 'string' ? headers['x-neko-key'].trim() : '';
  if (authMode === 'optional') {
    if (!key) {
      return { ok: true, unauthenticated: true };
    }
    return safeKeyEquals(provided, key)
      ? { ok: true, unauthenticated: false }
      : { ok: false, status: 403, reason: 'invalid-key' };
  }
  // Default: 'required'
  if (!key || !safeKeyEquals(provided, key)) {
    return { ok: false, status: 403, reason: 'invalid-key' };
  }
  return { ok: true, unauthenticated: false };
}

module.exports = {
  resolveAdapterConfig,
  loadAuthKey,
  verifyRequestAuth,
  getPresets,
  parseBoolEnv,
  parsePort
};
