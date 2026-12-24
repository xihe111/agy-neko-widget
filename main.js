const { app, BrowserWindow, ipcMain, dialog, Tray, Menu, screen, nativeImage, session } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');
const http = require('http');
const { spawn } = require('child_process');
const { fetchQuota, detectQuotaRefills, computeTurnDelta, detectLowQuotaAlerts, checkRenewalReminder } = require('./quota-service');
const { resolveAdapterConfig, loadAuthKey, verifyRequestAuth } = require('./adapter');

const APP_DIR = __dirname;
const CONFIG_PATH = path.join(APP_DIR, 'config.json');
const QUOTA_STATE_PATH = path.join(APP_DIR, 'quota-state.json');
const USER_ASSETS_DIR = path.join(APP_DIR, 'user-assets');
const DEFAULT_IDLE_IMG = path.join(APP_DIR, 'assets', 'neko-idle.png');
const DEFAULT_DONE_IMG = path.join(APP_DIR, 'assets', 'neko-done.png');
const DEFAULT_READING_IMG = path.join(APP_DIR, 'assets', 'neko-reading.png');
const DEFAULT_DRAWING_IMG = path.join(APP_DIR, 'assets', 'neko-drawing.png');
const DEFAULT_SEAL_IMG = path.join(APP_DIR, 'assets', 'neko-seal.png');
const PARTS_DIR = path.join(APP_DIR, 'assets', 'parts');
const TRACKER_EXE = path.join(APP_DIR, 'native', 'win-tracker.exe');
const NOTIFY_PORT = 47891;
const TURN_HISTORY_MAX = 50;
const NOTIFY_QUOTA_COOLDOWN_MS = 8000;

const SHAPE_TOP_CLIP = 36;

const DEFAULT_CONFIG = {
  size: 120,
  snapDistance: 36,
  touchFeedback: true,
  cursorTilt: true,
  idleMotion: true,
  pokeVolume: 1,
  doneVolume: 1,
  alertVolume: 1,
  offsetX: 0,
  offsetY: 0,
  side: 'right', // 'right' | 'left'
  vert: 'bottom', // 'bottom' | 'top'
  ahogeTurns: 3,
  ahogeSpeed: 2.5,
  autoExitWithAntigravity: true,
  followAntigravity: true,
  alwaysOnTopMode: 'smart', // 'smart' | 'always'
  enablePeekingMode: true,
  bubbleMode: 'random', // 'sequence' | 'random'
  bubbleDuration: 4.8,
  opacity: 1,
  bubbleScale: 1,
  bubbleFontScale: 1,
  soundVolume: 1,
  soundEnabled: true,
  pokeSoundPreset: 'chime', // 'chime' | 'meow' | 'quack' | 'bell' | 'custom'
  customPokeAudio: '',
  reviewAlertEnabled: true,
  reviewAlertSoundEnabled: true,
  reviewAlertSoundPreset: 'bell', // 'chime' | 'meow' | 'quack' | 'bell' | 'custom'
  customAlertAudio: '',
  enableStateModes: true,
  enableReadingMode: true,
  enableDrawingMode: true,
  enableErrorSeal: true,
  enableModeTransition: true,
  enablePartAnimation: true,
  quotaPollEnabled: true,
  enableLowQuotaAlert: true,
  lowQuotaThreshold: 15,
  renewalReminderDate: '',
  renewalReminderLeadDays: 3,
  idleImage: '',
  doneImage: '',
  readingImage: '',
  drawingImage: '',
  sealImage: '',
  customModes: [],
  bubbles: [
    { text: '喵呜～(∠・ω< )⌒★ 主人戳本喵干嘛呀？' },
    { text: '蹭蹭主人手心～写代码累了就摸摸本喵嘛喵！' },
    { text: '尾巴摇起来啦！今天也要一起把活干得漂漂亮亮喵～' },
    { text: '喵呜～多喝热水，别只顾着盯屏幕呀主人！' },
    { text: '不管在屏幕哪个角落，本喵随时待命喵✨' },
    { text: '干完这波活，主人记得奖励本喵一个摸头杀哦～' },
    { text: '呼噜呼噜～被主人戳到开关了，好舒服喵…' },
    { text: '主人主人，本喵头上的双子四芒星今天是不是特别亮呀？✦' },
    { text: '悄悄缠住主人的手腕～不许丢下本喵一个人呆在角落哦！' },
    { text: '代码写顺了没呀？遇到怪 Bug 就放本喵出去咬它喵！' },
    { text: '伸个大懒腰～主人也顺便活动一下脖子和肩膀嘛！' },
    { text: '本喵正在用粉金异瞳认真盯着屏幕，帮你守着零报错喵✨' },
    { text: '忙完这阵要不要去打两把游戏或者刷刷视频放松一下喵？' },
    { text: '喵呜！耳朵抖了一下，刚刚是不是有人在夸本喵可爱？' },
    { text: '贴贴贴贴！不管挪到屏幕哪一边都要离主人最近喵～' },
    { text: '呆毛雷达探测到主人的鼠标靠近啦，自动进入撒娇模式！' },
    { text: '要是有想折腾的新项目或小工具，随时喊本喵一起肝喵！' },
    { text: '喵～偷偷给你充一点反重力幸运值，今天一定顺顺利利！' },
    { text: '咕噜咕噜…只要主人还在，本喵就会一直亮晶晶地陪着你～' },
    { text: '右键戳本喵可以随时换衣服、加台词哦，主人想怎么打扮本喵都行！' }
  ],
  comboBubbles: [
    '呀喵！连点这么快，耳朵要被主人揉红啦！(⁄ ⁄•⁄ω⁄•⁄ ⁄)',
    '喵呜呜～再戳就要黏在主人鼠标上不下来啦！',
    '好痒好痒喵！主人是发现了本喵的隐藏贴贴开关嘛～✨',
    '呜哇！呆毛都被戳得转成螺旋桨要起飞啦喵！！',
    '停、停一下啦主人～本喵的呼噜引擎要过热冒烟了喵！',
    '嘿嘿，被主人狂摸一百下也很开心，继续继续喵～💗'
  ],
  doneBubbles: [
    '任务搞定啦喵！主人快来验收摸头～✨',
    '叮咚！反重力猫娘交付完成，快夸夸本喵嘛～(∠・ω< )⌒★',
    '活干完啦喵！尾巴已经骄傲地翘起来了！',
    '汇报主人：本轮任务顺利收工，等你下一条指令喵～',
    '完美落地！没有翻车也没有报错，主人快给本喵贴贴奖励✨'
  ]
};

let protectAssets = false;
let configLoadFailed = false;
let config = loadConfig();
let adapterConfig = resolveAdapterConfig({ config, env: process.env || {}, homedir: os.homedir() });
let quotaStore = loadQuotaState();
let mainWin = null;
let settingsWin = null;
let tray = null;
let trackerProc = null;
let trackerRetry = null;
let trackerFailures = 0;
let shuttingDown = false;
let httpServer = null;
let lastTargetState = { processAlive: true, found: false, minimized: false, active: false, left: 0, top: 0, right: 0, bottom: 0 };
let notifyBoostUntil = 0;
let notifyBoostTimer = null;
let isDraggingWidget = false;
let hasSeenAntigravity = false;
let missingAntigravityTimer = null;
let widgetShown = true;
let widgetPeeking = false;
let currentSide = config.side === 'left' ? 'left' : 'right';
let currentVert = config.vert === 'top' ? 'top' : 'bottom';
let currentMascotState = 'idle';
let currentErrorSeal = { active: false, message: '' };
let currentContextInfo = { used: '', pct: null };
let cachedRigParts = null;
let rebuildTrayMenu = null;
const pendingUserAssets = new Set();
let lastQuotaSnapshot = quotaStore.lastQuotaSnapshot || null;
let quotaFetchPromise = null;
let lastQuotaFetchCompletedAt = 0;
let quotaStartupTimer = null;
let quotaPollTimer = null;
let renewalStartupTimer = null;
let lastRenewalRemindKey = '';
let turnSeq = 0;
const QUOTA_POLL_INTERVAL_MS = 15 * 60 * 1000;

function normalizeAhogeTurns(value, fallback = DEFAULT_CONFIG.ahogeTurns) {
  if (value === '' || value === null || value === undefined) return fallback;
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(0, Math.min(20, Math.round(n)));
}

function normalizeCustomModes(list) {
  if (!Array.isArray(list)) return [];
  const seen = new Set();
  const allowedTrans = new Set(['fade', 'pop', 'bounce', 'none']);
  const out = [];
  for (let i = 0; i < list.length; i++) {
    const raw = list[i];
    if (!raw || typeof raw !== 'object') continue;
    const rawKey = String(raw.modeKey || raw.id || '').trim().toLowerCase().replace(/[^a-z0-9_-]/g, '');
    if (!rawKey || ['idle', 'reading', 'drawing', 'wait', 'done'].includes(rawKey) || seen.has(rawKey)) continue;
    seen.add(rawKey);
    const minDur = Number(raw.minDurationMs);
    out.push({
      id: String(raw.id || rawKey),
      modeKey: rawKey,
      label: String(raw.label || rawKey).trim().slice(0, 24) || rawKey,
      image: typeof raw.image === 'string' ? raw.image.trim() : '',
      enabled: raw.enabled !== false,
      minDurationMs: Number.isFinite(minDur) ? Math.max(0, Math.min(30000, Math.round(minDur))) : 1500,
      transition: allowedTrans.has(raw.transition) ? raw.transition : 'pop'
    });
  }
  return out;
}

function loadQuotaState() {
  const empty = {
    lastQuotaSnapshot: null,
    turnBaselineSnapshot: null,
    turnHistory: [],
    alertedLowBuckets: {}
  };
  try {
    if (fs.existsSync(QUOTA_STATE_PATH)) {
      const raw = JSON.parse(fs.readFileSync(QUOTA_STATE_PATH, 'utf8'));
      return {
        lastQuotaSnapshot: raw && raw.lastQuotaSnapshot && raw.lastQuotaSnapshot.ok ? raw.lastQuotaSnapshot : null,
        turnBaselineSnapshot: raw && raw.turnBaselineSnapshot && raw.turnBaselineSnapshot.ok ? raw.turnBaselineSnapshot : null,
        turnHistory: Array.isArray(raw?.turnHistory) ? raw.turnHistory.slice(0, TURN_HISTORY_MAX) : [],
        alertedLowBuckets: raw && typeof raw.alertedLowBuckets === 'object' && raw.alertedLowBuckets ? raw.alertedLowBuckets : {}
      };
    }
  } catch (err) {
    console.error('Failed to load quota-state.json:', err);
  }
  return empty;
}

function saveQuotaState() {
  try {
    const payload = {
      lastQuotaSnapshot: quotaStore.lastQuotaSnapshot || null,
      turnBaselineSnapshot: quotaStore.turnBaselineSnapshot || null,
      turnHistory: (quotaStore.turnHistory || []).slice(0, TURN_HISTORY_MAX),
      alertedLowBuckets: quotaStore.alertedLowBuckets || {}
    };
    const tmpPath = QUOTA_STATE_PATH + '.tmp';
    fs.writeFileSync(tmpPath, JSON.stringify(payload, null, 2), 'utf8');
    fs.renameSync(tmpPath, QUOTA_STATE_PATH);
  } catch (err) {
    console.error('Failed to save quota-state.json:', err);
  }
}

function getClientQuotaState() {
  return {
    lastQuotaSnapshot: quotaStore.lastQuotaSnapshot || null,
    turnHistory: (quotaStore.turnHistory || []).slice(0, TURN_HISTORY_MAX),
    contextInfo: { ...currentContextInfo }
  };
}

function broadcastQuotaState() {
  if (mainWin && !mainWin.isDestroyed()) {
    mainWin.webContents.send('quota-state-updated', getClientQuotaState());
  }
}

function normalizeBubbleDuration(value, fallback = DEFAULT_CONFIG.bubbleDuration) {
  if (value === '' || value === null || value === undefined) return fallback;
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  if (n === 0) return 0;
  return Math.max(1.5, Math.min(60, n));
}

function getWindowDimensions(sz = config?.size) {
  const s = Math.max(50, Math.min(500, Number(sz) || 120));
  return {
    width: Math.max(460, s + 150),
    height: Math.max(560, s + 300)
  };
}

function ensureDir(dir) {
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

function loadConfig() {
  try {
    if (fs.existsSync(CONFIG_PATH)) {
      const raw = JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf8'));
      return {
        ...DEFAULT_CONFIG,
        ...raw,
        side: raw.side === 'left' ? 'left' : 'right',
        vert: raw.vert === 'top' ? 'top' : 'bottom',
        ahogeTurns: normalizeAhogeTurns(raw.ahogeTurns, DEFAULT_CONFIG.ahogeTurns),
        bubbleDuration: normalizeBubbleDuration(raw.bubbleDuration, DEFAULT_CONFIG.bubbleDuration),
        lowQuotaThreshold: Math.max(5, Math.min(50, Math.round(Number(raw.lowQuotaThreshold ?? DEFAULT_CONFIG.lowQuotaThreshold) || 15))),
        customModes: normalizeCustomModes(raw.customModes),
        bubbles: Array.isArray(raw.bubbles) ? raw.bubbles : DEFAULT_CONFIG.bubbles,
        comboBubbles: Array.isArray(raw.comboBubbles) && raw.comboBubbles.length > 0 ? raw.comboBubbles : DEFAULT_CONFIG.comboBubbles,
        doneBubbles: Array.isArray(raw.doneBubbles) && raw.doneBubbles.length > 0 ? raw.doneBubbles : DEFAULT_CONFIG.doneBubbles
      };
    }
  } catch (err) {
    protectAssets = true;
    configLoadFailed = true;
    console.error('Failed to load config (preserving user-assets):', err);
    try {
      if (fs.existsSync(CONFIG_PATH)) {
        fs.copyFileSync(CONFIG_PATH, `${CONFIG_PATH}.corrupt-${Date.now()}`);
      }
    } catch {}
  }
  return { ...DEFAULT_CONFIG };
}

function gcUnusedUserAssets() {
  // Guard: never purge user-assets when config.json failed to parse and fell back to defaults
  if (configLoadFailed || protectAssets) return;
  try {
    if (!fs.existsSync(USER_ASSETS_DIR)) return;
    const referenced = new Set();
    const addRef = (rel) => {
      if (rel && typeof rel === 'string') referenced.add(path.basename(rel));
    };
    addRef(config.idleImage);
    addRef(config.doneImage);
    addRef(config.readingImage);
    addRef(config.drawingImage);
    addRef(config.sealImage);
    addRef(config.customPokeAudio);
    addRef(config.customAlertAudio);
    // Also preserve convention fallback files if user placed them manually
    for (const fixed of ['mascot-reading.png', 'mascot-drawing.png', 'mascot-done.png', 'mascot-seal.png']) {
      referenced.add(fixed);
    }
    for (const cm of config.customModes || []) addRef(cm.image);
    for (const b of config.bubbles || []) addRef(b.image);

    for (const f of fs.readdirSync(USER_ASSETS_DIR)) {
      const fullPath = path.join(USER_ASSETS_DIR, f);
      try {
        // Protect user-assets/parts/ and any subdirectories from GC
        if (f === 'parts' || fs.statSync(fullPath).isDirectory()) continue;
      } catch {}
      // Never delete files placed here by hand or belonging to a different version.
      if (!/^(idle|done|reading|drawing|seal|bubble-\d+|audio-(poke|alert)|custom-[\w-]+)-\d{13}\.\w+$/i.test(f)) continue;
      if (!referenced.has(f) && !pendingUserAssets.has(f)) {
        try { fs.unlinkSync(fullPath); } catch {}
      }
    }
  } catch {}
}

function saveConfig(next) {
  const previous = config;
  const previousSide = currentSide, previousVert = currentVert;
  const prevSize = config.size;
  const prevDim = getWindowDimensions(prevSize);
  const prevFollow = !!config.followAntigravity;

  const prevBubbleDuration = config.bubbleDuration;
  const prevTurns = config.ahogeTurns;
  config = { ...config, ...next };
  if (Object.prototype.hasOwnProperty.call(next, 'bubbleDuration')) {
    config.bubbleDuration = normalizeBubbleDuration(next.bubbleDuration, prevBubbleDuration);
  }
  if (Object.prototype.hasOwnProperty.call(next, 'ahogeTurns')) {
    config.ahogeTurns = normalizeAhogeTurns(next.ahogeTurns, prevTurns);
  }
  if (Object.prototype.hasOwnProperty.call(next, 'lowQuotaThreshold')) {
    config.lowQuotaThreshold = Math.max(5, Math.min(50, Math.round(Number(next.lowQuotaThreshold) || 15)));
  }
  if (Object.prototype.hasOwnProperty.call(next, 'customModes')) {
    config.customModes = normalizeCustomModes(next.customModes);
  }
  if (next.side === 'left' || next.side === 'right') currentSide = next.side;
  if (next.vert === 'top' || next.vert === 'bottom') currentVert = next.vert;

  // Preserve visual screen position when toggling followAntigravity without explicit offset
  if (
    next.followAntigravity !== undefined &&
    !!next.followAntigravity !== prevFollow &&
    next.offsetX === undefined &&
    next.offsetY === undefined &&
    mainWin &&
    !mainWin.isDestroyed()
  ) {
    const [curX, curY] = mainWin.getPosition();
    const { baseX, baseY } = getAnchorOrigin();
    config.offsetX = Math.round(curX - baseX);
    config.offsetY = Math.round(curY - baseY);
  }

  // Keep mascot flush when resizing while flipped to left/top
  if (next.size !== undefined && next.size !== prevSize) {
    const newDim = getWindowDimensions(config.size);
    const dw = newDim.width - prevDim.width;
    const dh = newDim.height - prevDim.height;
    const ds = (Number(config.size) || 120) - (Number(prevSize) || 120);
    if (currentSide === 'left' && next.offsetX === undefined) {
      config.offsetX = Math.round((config.offsetX || 0) + dw);
    }
    if (currentVert === 'top' && next.offsetY === undefined) {
      config.offsetY = Math.round((config.offsetY || 0) + dh);
    } else if (currentVert === 'bottom' && next.offsetY === undefined && ds !== 0) {
      // bottom-right stays naturally flush
    }
  }

  // Atomic write to avoid corrupting config.json on sudden power loss
  try {
    const tmpPath = CONFIG_PATH + '.tmp';
    fs.writeFileSync(tmpPath, JSON.stringify(config, null, 2), 'utf8');
    fs.renameSync(tmpPath, CONFIG_PATH);
    configLoadFailed = false;
  } catch (err) {
    config = previous;
    currentSide = previousSide;
    currentVert = previousVert;
    console.error('Failed to save config:', err);
    if (settingsWin && !settingsWin.isDestroyed()) {
      settingsWin.webContents.send('save-failed');
    }
    return false;
  }

  adapterConfig = resolveAdapterConfig({ config, env: process.env || {}, homedir: os.homedir() });
  if (prevSize !== config.size) syncWindowSize();
  if (Object.prototype.hasOwnProperty.call(next, 'bubbles') && Object.prototype.hasOwnProperty.call(next, 'customModes')) {
    pendingUserAssets.clear();
  }
  gcUnusedUserAssets();
  enforceStateModeSwitches();
  if (rebuildTrayMenu) rebuildTrayMenu();
  broadcastConfig();
  applyWindowPosition();
  return true;
}

function toFileUrl(absPath) {
  try {
    if (!absPath || !fs.existsSync(absPath)) return '';
    const stat = fs.statSync(absPath);
    const encoded = absPath.replace(/\\/g, '/').split('/').map((seg, i) => (i === 0 && seg.endsWith(':') ? seg : encodeURIComponent(seg))).join('/');
    return 'file:///' + encoded + '?t=' + Math.floor(stat.mtimeMs);
  } catch {
    return '';
  }
}

function resolveAssetUrl(relOrAbs, fallbackPath) {
  let target = fallbackPath;
  if (relOrAbs && typeof relOrAbs === 'string') {
    const candidate = path.isAbsolute(relOrAbs) ? relOrAbs : path.join(APP_DIR, relOrAbs);
    if (fs.existsSync(candidate)) target = candidate;
  }
  return toFileUrl(target);
}

function scanPartsDir(dir) {
  if (!dir || !fs.existsSync(dir)) return null;
  const bodyPath = path.join(dir, 'body.png');
  if (!fs.existsSync(bodyPath)) return null;
  const opt = (name) => {
    const p = path.join(dir, name);
    return fs.existsSync(p) ? toFileUrl(p) : '';
  };
  return {
    body: toFileUrl(bodyPath),
    tail: opt('tail.png'),
    earL: opt('ear-l.png'),
    earR: opt('ear-r.png'),
    ahoge: opt('ahoge.png'),
    doneStars: opt('done-stars.png')
  };
}

function getRigParts() {
  if (cachedRigParts !== null) return cachedRigParts;
  const scanned = scanPartsDir(PARTS_DIR);
  if (!scanned) {
    cachedRigParts = false;
    return null;
  }
  cachedRigParts = scanned;
  return cachedRigParts;
}

function getModePartsMap() {
  const map = {};
  const defaultIdleParts = getRigParts();
  if (defaultIdleParts) {
    map.idle = defaultIdleParts;
  }
  // Scan bundled mode parts (assets/parts/<mode>/) first, then let user-assets/parts/<mode>/ override
  for (const partsRoot of [PARTS_DIR, path.join(USER_ASSETS_DIR, 'parts')]) {
    try {
      if (!fs.existsSync(partsRoot)) continue;
      for (const entry of fs.readdirSync(partsRoot, { withFileTypes: true })) {
        if (!entry.isDirectory()) continue;
        const modeKey = entry.name.trim().toLowerCase();
        const parts = scanPartsDir(path.join(partsRoot, entry.name));
        if (parts) {
          if (!parts.doneStars && defaultIdleParts?.doneStars) {
            parts.doneStars = defaultIdleParts.doneStars;
          }
          map[modeKey] = parts;
        }
      }
    } catch {}
  }
  return map;
}

function resolveOptionalSlotUrl(relPath, defaultUserFileName = '') {
  if (relPath && typeof relPath === 'string') {
    const url = resolveAssetUrl(relPath, '');
    if (url) return url;
  }
  if (defaultUserFileName) {
    const candidate = path.join(USER_ASSETS_DIR, defaultUserFileName);
    if (fs.existsSync(candidate)) return toFileUrl(candidate);
  }
  return '';
}

function getClientConfig() {
  const modeParts = getModePartsMap();
  const rigParts = modeParts.idle || null;
  return {
    ...config,
    side: currentSide,
    vert: currentVert,
    useRiggedDefault: !!(rigParts && !config.idleImage),
    rigParts: rigParts || null,
    modeParts,
    cachedQuota: lastQuotaSnapshot,
    quotaState: getClientQuotaState(),
    currentMascotState,
    currentErrorSeal,
    adapter: {
      id: adapterConfig.id,
      hostName: adapterConfig.hostName,
      port: adapterConfig.port,
      authMode: adapterConfig.authMode,
      capabilities: { ...adapterConfig.capabilities }
    },
    resolvedIdleImage: resolveAssetUrl(config.idleImage, DEFAULT_IDLE_IMG),
    fallbackImage: toFileUrl(DEFAULT_IDLE_IMG),
    resolvedDoneImage: resolveOptionalSlotUrl(config.doneImage, 'mascot-done.png') || toFileUrl(DEFAULT_DONE_IMG),
    resolvedReadingImage: resolveOptionalSlotUrl(config.readingImage, 'mascot-reading.png') || toFileUrl(DEFAULT_READING_IMG),
    resolvedDrawingImage: resolveOptionalSlotUrl(config.drawingImage, 'mascot-drawing.png') || toFileUrl(DEFAULT_DRAWING_IMG),
    resolvedSealImage: resolveOptionalSlotUrl(config.sealImage, 'mascot-seal.png') || toFileUrl(DEFAULT_SEAL_IMG),
    hasUserDoneImage: fs.existsSync(path.join(USER_ASSETS_DIR, 'mascot-done.png')),
    hasUserReadingImage: fs.existsSync(path.join(USER_ASSETS_DIR, 'mascot-reading.png')),
    hasUserDrawingImage: fs.existsSync(path.join(USER_ASSETS_DIR, 'mascot-drawing.png')),
    hasUserSealImage: fs.existsSync(path.join(USER_ASSETS_DIR, 'mascot-seal.png')),
    resolvedCustomPokeAudio: config.customPokeAudio ? resolveAssetUrl(config.customPokeAudio, '') : '',
    resolvedCustomAlertAudio: config.customAlertAudio ? resolveAssetUrl(config.customAlertAudio, '') : '',
    customModes: (config.customModes || []).map((cm) => ({
      ...cm,
      resolvedImage: cm.image ? resolveAssetUrl(cm.image, '') : ''
    })),
    bubbles: (config.bubbles || []).map((b) => ({
      ...b,
      resolvedImage: b.image ? resolveAssetUrl(b.image, '') : ''
    }))
  };
}

function broadcastConfig() {
  const payload = getClientConfig();
  if (mainWin && !mainWin.isDestroyed()) {
    mainWin.webContents.send('config-updated', payload);
  }
  if (settingsWin && !settingsWin.isDestroyed()) {
    settingsWin.webContents.send('config-updated', payload);
  }
}

function applyWindowShape() {
  if (!mainWin || mainWin.isDestroyed()) return;
  try {
    const { width, height } = getWindowDimensions();
    // Physically clip the top 36px where Windows DWM may paint a phantom white title bar
    mainWin.setShape([{ x: 0, y: SHAPE_TOP_CLIP, width, height: height - SHAPE_TOP_CLIP }]);
  } catch {}
}

function syncWindowSize() {
  if (!mainWin || mainWin.isDestroyed()) return;
  const { width, height } = getWindowDimensions();
  const [cw, ch] = mainWin.getSize();
  if (cw !== width || ch !== height) {
    mainWin.setResizable(true);
    mainWin.setSize(width, height, false);
    mainWin.setResizable(false);
    applyWindowShape();
  }
}

function createMainWindow() {
  const { width, height } = getWindowDimensions();
  mainWin = new BrowserWindow({
    width,
    height,
    title: '',
    transparent: true,
    backgroundColor: '#00000000',
    frame: false,
    roundedCorners: false,
    resizable: false,
    maximizable: false,
    minimizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    hasShadow: false,
    focusable: false,
    alwaysOnTop: true,
    show: false,
    webPreferences: {
      preload: path.join(APP_DIR, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false
    }
  });

  mainWin.setIgnoreMouseEvents(true, { forward: true });
  mainWin.loadFile(path.join(APP_DIR, 'renderer', 'index.html'));

  mainWin.once('ready-to-show', () => {
    applyWindowShape();
    mainWin.webContents.send('orientation-changed', { side: currentSide, vert: currentVert });
    const primary = screen.getPrimaryDisplay().workArea;
    const initPos = clampToWorkArea(
      primary.x + primary.width - width + (config.offsetX || 0),
      primary.y + primary.height - height + (config.offsetY || 0),
      currentSide,
      currentVert
    );
    mainWin.setPosition(initPos.x, initPos.y, false);
    mainWin.showInactive();
    applyWindowShape();
    applyWindowPosition();
  });
}

function openSettingsWindow() {
  if (settingsWin && !settingsWin.isDestroyed()) {
    settingsWin.show();
    settingsWin.focus();
    return;
  }

  settingsWin = new BrowserWindow({
    width: 540,
    height: 700,
    minWidth: 460,
    minHeight: 560,
    title: '反重力猫娘挂件 · 设置',
    autoHideMenuBar: true,
    backgroundColor: '#161426',
    icon: fs.existsSync(DEFAULT_IDLE_IMG) ? DEFAULT_IDLE_IMG : undefined,
    webPreferences: {
      preload: path.join(APP_DIR, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false
    }
  });

  settingsWin.loadFile(path.join(APP_DIR, 'renderer', 'settings.html'));
  settingsWin.on('closed', () => {
    settingsWin = null;
    pendingUserAssets.clear();
    gcUnusedUserAssets();
    setTimeout(() => applyWindowShape(), 60);
  });
}

function resetWidgetToBottomRight() {
  currentSide = 'right';
  currentVert = 'bottom';
  if (mainWin && !mainWin.isDestroyed()) {
    mainWin.webContents.send('orientation-changed', { side: 'right', vert: 'bottom' });
  }
  saveConfig({ offsetX: 0, offsetY: 0, side: 'right', vert: 'bottom' });
}

function createTray() {
  let icon = nativeImage.createEmpty();
  if (fs.existsSync(DEFAULT_IDLE_IMG)) {
    icon = nativeImage.createFromPath(DEFAULT_IDLE_IMG).resize({ width: 32, height: 32 });
  }
  tray = new Tray(icon);
  tray.setToolTip('反重力猫娘挂件');

  rebuildTrayMenu = () => {
    if (!tray) return;
    const caps = adapterConfig.capabilities;
    const items = [];
    if (caps.quotaMonitor) {
      items.push({
        label: '📊 查看实时额度',
        click: () => triggerOpenQuota()
      });
    }
    items.push({
      label: '打开设置（换图 / 改台词）',
      click: () => openSettingsWindow()
    });
    items.push({ type: 'separator' });
    if (caps.windowTracking) {
      items.push({
        label: '跟随宿主窗口',
        type: 'checkbox',
        checked: !!config.followAntigravity,
        click: (item) => saveConfig({ followAntigravity: item.checked })
      });
    }
    items.push({
      label: '重置挂件到右下角',
      click: () => resetWidgetToBottomRight()
    });
    items.push({ type: 'separator' });
    items.push({
      label: '退出挂件',
      click: () => app.quit()
    });
    const menu = Menu.buildFromTemplate(items);
    tray.setContextMenu(menu);
  };

  rebuildTrayMenu();
  tray.on('right-click', rebuildTrayMenu);
  tray.on('double-click', () => openSettingsWindow());
}

function setWidgetVisible(visible) {
  if (!mainWin || mainWin.isDestroyed()) return;
  if (widgetShown === visible) return;
  widgetShown = visible;
  mainWin.webContents.send('set-stage-visible', visible);
  mainWin.setIgnoreMouseEvents(true, { forward: visible });
}

let widgetPeekEdge = '';

function getSnappedPeekEdge() {
  if (!mainWin || mainWin.isDestroyed()) return '';
  const [winX, winY] = mainWin.getPosition();
  const { width, height } = getWindowDimensions();
  const size = Math.max(50, Math.min(500, Number(config?.size) || 120));
  const mascotLeft = currentSide === 'left' ? winX : (winX + width - size);
  const mascotRight = mascotLeft + size;
  const mascotTop = currentVert === 'top' ? (winY + SHAPE_TOP_CLIP) : (winY + height - size);
  const mascotBottom = mascotTop + size;
  const display = screen.getDisplayNearestPoint({
    x: Math.round(mascotLeft + size / 2),
    y: Math.round(mascotTop + size / 2)
  });
  const wa = display.workArea;
  const EDGE_TOL = 42;
  if (Math.abs(mascotLeft - wa.x) <= EDGE_TOL) return 'left';
  if (Math.abs(mascotRight - (wa.x + wa.width)) <= EDGE_TOL) return 'right';
  if (currentVert === 'top' && Math.abs(mascotTop - wa.y) <= EDGE_TOL) return 'top';
  if (currentVert === 'bottom' && Math.abs(mascotBottom - (wa.y + wa.height)) <= EDGE_TOL) return 'bottom';
  return '';
}

function setWidgetPeeking(peeking, edge = '') {
  if (!mainWin || mainWin.isDestroyed()) return;
  const nextEdge = peeking ? edge : '';
  if (widgetPeeking === peeking && widgetPeekEdge === nextEdge) return;
  widgetPeeking = peeking;
  widgetPeekEdge = nextEdge;
  mainWin.webContents.send('set-stage-peek', { peeking, edge: nextEdge });
}

function applyVisibilityOrPeek(shouldShowFully) {
  const forceFull = shouldShowFully || currentMascotState === 'wait';
  if (forceFull) {
    setWidgetVisible(true);
    setWidgetPeeking(false, '');
    return;
  }
  if (config.enablePeekingMode && config.alwaysOnTopMode === 'smart') {
    const edge = getSnappedPeekEdge();
    if (edge) {
      setWidgetVisible(true);
      setWidgetPeeking(true, edge);
      return;
    }
  }
  setWidgetPeeking(false, '');
  setWidgetVisible(false);
}

function getAnchorOrigin() {
  const { width, height } = getWindowDimensions();
  if (config.followAntigravity && lastTargetState.found && !lastTargetState.minimized) {
    const physRect = {
      x: lastTargetState.left,
      y: lastTargetState.top,
      width: Math.max(100, lastTargetState.right - lastTargetState.left),
      height: Math.max(100, lastTargetState.bottom - lastTargetState.top)
    };
    let dipRect = physRect;
    try {
      dipRect = screen.screenToDipRect(null, physRect);
    } catch {
      dipRect = physRect;
    }
    return {
      baseX: dipRect.x + dipRect.width - width,
      baseY: dipRect.y + dipRect.height - height
    };
  }
  const primary = screen.getPrimaryDisplay().workArea;
  return {
    baseX: primary.x + primary.width - width,
    baseY: primary.y + primary.height - height
  };
}

function clampToWorkArea(x, y, side = currentSide, vert = currentVert) {
  const { width, height } = getWindowDimensions();
  const size = Math.max(50, Math.min(500, Number(config?.size) || 120));
  const mascotCenterX = side === 'left' ? (x + size / 2) : (x + width - size / 2);
  const mascotCenterY = vert === 'top' ? (y + SHAPE_TOP_CLIP + size / 2) : (y + height - size / 2);
  const display = screen.getDisplayNearestPoint({ x: Math.round(mascotCenterX), y: Math.round(mascotCenterY) });
  const wa = display.workArea;

  const minX = side === 'left' ? wa.x : (wa.x - (width - size));
  const maxX = side === 'left' ? (wa.x + wa.width - size) : (wa.x + wa.width - width);
  const minY = vert === 'top' ? (wa.y - SHAPE_TOP_CLIP) : (wa.y - (height - size));
  const maxY = vert === 'top' ? (wa.y + wa.height - size - SHAPE_TOP_CLIP) : (wa.y + wa.height - height);
  return {
    x: Math.round(Math.max(minX, Math.min(maxX, x))),
    y: Math.round(Math.max(minY, Math.min(maxY, y)))
  };
}

function snapToScreenEdges(winX, winY, side = currentSide, vert = currentVert) {
  const { width, height } = getWindowDimensions();
  const size = Math.max(50, Math.min(500, Number(config?.size) || 120));
  const mascotCenterX = side === 'left' ? (winX + size / 2) : (winX + width - size / 2);
  const mascotCenterY = vert === 'top' ? (winY + SHAPE_TOP_CLIP + size / 2) : (winY + height - size / 2);
  const display = screen.getDisplayNearestPoint({ x: Math.round(mascotCenterX), y: Math.round(mascotCenterY) });
  const wa = display.workArea;
  const SNAP = Math.max(0, Math.min(96, Number(config.snapDistance) || 0));
  let sx = winX;
  let sy = winY;

  const leftEdgeWinX = side === 'left' ? wa.x : (wa.x - (width - size));
  const rightEdgeWinX = side === 'left' ? (wa.x + wa.width - size) : (wa.x + wa.width - width);
  const topEdgeWinY = vert === 'top' ? (wa.y - SHAPE_TOP_CLIP) : (wa.y - (height - size));
  const bottomEdgeWinY = vert === 'top' ? (wa.y + wa.height - size - SHAPE_TOP_CLIP) : (wa.y + wa.height - height);

  if (Math.abs(sx - leftEdgeWinX) <= SNAP) sx = leftEdgeWinX;
  else if (Math.abs(sx - rightEdgeWinX) <= SNAP) sx = rightEdgeWinX;

  if (Math.abs(sy - topEdgeWinY) <= SNAP) sy = topEdgeWinY;
  else if (Math.abs(sy - bottomEdgeWinY) <= SNAP) sy = bottomEdgeWinY;

  return { x: Math.round(sx), y: Math.round(sy) };
}

function updateOrientationForPosition(winX, winY, compensatePos = false) {
  if (!mainWin || mainWin.isDestroyed()) return { x: winX, y: winY };
  const { width, height } = getWindowDimensions();
  const size = Math.max(50, Math.min(500, Number(config?.size) || 120));

  const mascotCenterX = currentSide === 'left'
    ? (winX + size / 2)
    : (winX + width - size / 2);
  const mascotTopY = currentVert === 'top'
    ? (winY + SHAPE_TOP_CLIP)
    : (winY + height - size);

  const display = screen.getDisplayNearestPoint({ x: Math.round(mascotCenterX), y: Math.round(mascotTopY + size / 2) });
  const wa = display.workArea;

  const nextSide = mascotCenterX < (wa.x + wa.width / 2) ? 'left' : 'right';
  let nextVert = currentVert;
  if (currentVert === 'bottom' && mascotTopY <= wa.y + 12) {
    nextVert = 'top';
  } else if (currentVert === 'top' && mascotTopY > wa.y + 28) {
    nextVert = 'bottom';
  }

  let outX = winX;
  let outY = winY;
  let changed = false;

  if (nextSide !== currentSide) {
    const deltaX = nextSide === 'left' ? (width - size) : -(width - size);
    currentSide = nextSide;
    changed = true;
    if (compensatePos) outX = Math.round(outX + deltaX);
  }

  if (nextVert !== currentVert) {
    const deltaY = nextVert === 'top'
      ? (height - size - SHAPE_TOP_CLIP)
      : -(height - size - SHAPE_TOP_CLIP);
    currentVert = nextVert;
    changed = true;
    if (compensatePos) outY = Math.round(outY + deltaY);
  }

  if (changed) {
    mainWin.webContents.send('orientation-changed', { side: currentSide, vert: currentVert });
  }
  return { x: outX, y: outY };
}

function applyWindowPosition() {
  if (!mainWin || mainWin.isDestroyed() || isDraggingWidget) return;

  const now = Date.now();
  const inNotifyBoost = now < notifyBoostUntil;

  if (!adapterConfig.capabilities.windowTracking) {
    const { baseX, baseY } = getAnchorOrigin();
    const pos = clampToWorkArea(baseX + (config.offsetX || 0), baseY + (config.offsetY || 0), currentSide, currentVert);
    const [curX, curY] = mainWin.getPosition();
    if (Math.abs(curX - pos.x) > 1 || Math.abs(curY - pos.y) > 1) {
      mainWin.setPosition(pos.x, pos.y, false);
    }
    applyVisibilityOrPeek(true);
    return;
  }

  if (!config.followAntigravity) {
    const { baseX, baseY } = getAnchorOrigin();
    const rawX = baseX + (config.offsetX || 0);
    const rawY = baseY + (config.offsetY || 0);
    const pos = clampToWorkArea(rawX, rawY, currentSide, currentVert);
    const [curX, curY] = mainWin.getPosition();
    if (Math.abs(curX - pos.x) > 1 || Math.abs(curY - pos.y) > 1) {
      mainWin.setPosition(pos.x, pos.y, false);
    }
    // Support smart auto-hide / edge-peek when Antigravity is running, default visible when Antigravity is not open
    const shouldShow =
      inNotifyBoost ||
      config.alwaysOnTopMode === 'always' ||
      !lastTargetState.found ||
      (lastTargetState.active && !lastTargetState.minimized);
    applyVisibilityOrPeek(shouldShow);
    return;
  }

  if (!lastTargetState.found || lastTargetState.minimized) {
    if (config.alwaysOnTopMode === 'always' || inNotifyBoost || currentMascotState === 'wait') {
      const { baseX, baseY } = getAnchorOrigin();
      const pos = clampToWorkArea(baseX + (config.offsetX || 0), baseY + (config.offsetY || 0), currentSide, currentVert);
      const [curX, curY] = mainWin.getPosition();
      if (Math.abs(curX - pos.x) > 1 || Math.abs(curY - pos.y) > 1) {
        mainWin.setPosition(pos.x, pos.y, false);
      }
      applyVisibilityOrPeek(true);
    } else if (config.enablePeekingMode && config.alwaysOnTopMode === 'smart') {
      const { baseX, baseY } = getAnchorOrigin();
      const pos = clampToWorkArea(baseX + (config.offsetX || 0), baseY + (config.offsetY || 0), currentSide, currentVert);
      const [curX, curY] = mainWin.getPosition();
      if (Math.abs(curX - pos.x) > 1 || Math.abs(curY - pos.y) > 1) {
        mainWin.setPosition(pos.x, pos.y, false);
      }
      applyVisibilityOrPeek(false);
    } else {
      applyVisibilityOrPeek(false);
    }
    return;
  }

  const { baseX, baseY } = getAnchorOrigin();
  const rawX = baseX + (config.offsetX || 0);
  const rawY = baseY + (config.offsetY || 0);
  const pos = clampToWorkArea(rawX, rawY, currentSide, currentVert);

  const [curX, curY] = mainWin.getPosition();
  if (Math.abs(curX - pos.x) > 1 || Math.abs(curY - pos.y) > 1) {
    mainWin.setPosition(pos.x, pos.y, false);
  }

  const shouldShow =
    inNotifyBoost ||
    config.alwaysOnTopMode === 'always' ||
    lastTargetState.active;

  applyVisibilityOrPeek(shouldShow);
}

function startWindowTracker() {
  if (!adapterConfig.capabilities.windowTracking) return;
  if (trackerProc || shuttingDown) return;
  if (!fs.existsSync(TRACKER_EXE)) {
    console.warn('win-tracker.exe not found:', TRACKER_EXE);
    return;
  }

  const procArg = adapterConfig.targetProcessNames.join(',') || 'Antigravity';
  trackerProc = spawn(TRACKER_EXE, [procArg, String(process.pid)], {
    windowsHide: true,
    stdio: ['ignore', 'pipe', 'ignore']
  });

  const child = trackerProc;
  let buffer = '';
  trackerProc.stdout.on('data', (chunk) => {
    buffer += chunk.toString('utf8');
    let nl;
    while ((nl = buffer.indexOf('\n')) !== -1) {
      const line = buffer.slice(0, nl).trim();
      buffer = buffer.slice(nl + 1);
      if (!line) continue;
      try {
        lastTargetState = JSON.parse(line);
        trackerFailures = 0;
        const alive = lastTargetState.processAlive !== false;
        if (alive) {
          hasSeenAntigravity = true;
          if (missingAntigravityTimer) {
            clearTimeout(missingAntigravityTimer);
            missingAntigravityTimer = null;
          }
        } else if (
          adapterConfig.capabilities.autoExit &&
          adapterConfig.autoExitMode === 'process-and-http' &&
          hasSeenAntigravity &&
          config.autoExitWithAntigravity !== false &&
          !missingAntigravityTimer
        ) {
          missingAntigravityTimer = setTimeout(() => {
            missingAntigravityTimer = null;
            if (
              adapterConfig.capabilities.autoExit &&
              lastTargetState.processAlive === false &&
              config.autoExitWithAntigravity !== false
            ) {
              app.quit();
            }
          }, 5000);
        }
        applyWindowPosition();
      } catch {
        // Ignore malformed lines
      }
    }
  });

  function restart() {
    if (child !== trackerProc) return;
    trackerProc = null;
    if (shuttingDown) return;
    clearTimeout(missingAntigravityTimer);
    missingAntigravityTimer = null;
    const delay = Math.min(30000, 1000 * 2 ** Math.min(5, trackerFailures++));
    trackerRetry = setTimeout(startWindowTracker, delay);
  }
  child.once('error', restart);
  child.once('exit', restart);
}

function isNonTerminalNotify(data = {}) {
  if (!data || typeof data !== 'object') return false;
  if (data.error && String(data.error).trim()) return true;
  const reason = String(data.terminationReason || data.stop_reason || data.reason || data.status || '').trim().toUpperCase();
  const blocked = new Set([
    'USER_CANCELED',
    'USER_CANCELLED',
    'CANCELED',
    'CANCELLED',
    'ABORTED',
    'ERROR',
    'MAX_INVOCATIONS',
    'MAX_TOKEN_BUDGET_EXCEEDED',
    'MAX_FORCED_INVOCATIONS',
    'WAIT',
    'WAITING',
    'VAD_WAIT',
    'TOOL_CALL',
    'PARTIAL',
    'IN_PROGRESS'
  ]);
  return blocked.has(reason);
}

function updateErrorSeal(active, message = '') {
  const nextActive = !!(active && config.enableErrorSeal !== false);
  const nextMsg = nextActive ? String(message || '网络好像断掉了喵...') : '';
  if (currentErrorSeal.active === nextActive && currentErrorSeal.message === nextMsg) return;
  currentErrorSeal = { active: nextActive, message: nextMsg };
  if (mainWin && !mainWin.isDestroyed()) {
    mainWin.webContents.send('error-seal', currentErrorSeal);
  }
}

function isModeAllowedByConfig(modeKey) {
  if (modeKey === 'idle' || modeKey === 'wait' || modeKey === 'done') return true;
  if (config.enableStateModes === false) return false;
  if (modeKey === 'reading') return config.enableReadingMode !== false;
  if (modeKey === 'drawing') return config.enableDrawingMode !== false;
  const cm = (config.customModes || []).find((m) => m.modeKey === modeKey);
  return !!(cm && cm.enabled !== false);
}

function enforceStateModeSwitches() {
  if (config.enableErrorSeal === false && currentErrorSeal.active) {
    updateErrorSeal(false, '');
  }
  if (!isModeAllowedByConfig(currentMascotState)) {
    applyMascotState({ mode: 'idle', source: 'switch-disabled' });
  }
}

let deferredQuitTimer = null;
// Only ignore known child conversations when subsessionFilter capability is enabled.
const sessions = new Map();
function isChildEvent(payload) {
  if (!adapterConfig.capabilities.subsessionFilter) return false;
  return !!(payload.rootConversationId && payload.conversationId &&
    payload.rootConversationId !== payload.conversationId);
}
function rememberActivity(id, payload, mode) {
  const now = Date.now();
  for (const [key, entry] of sessions) {
    if (now - entry.at > 30 * 60 * 1000) sessions.delete(key);
  }
  if (!id) return;
  sessions.delete(id);
  if (mode !== 'idle' && mode !== 'done') {
    sessions.set(id, { mode, waitType: payload.waitType, project: payload.project, at: now });
  }
  if (sessions.size > 64) sessions.delete(sessions.keys().next().value);
}
function remainingActivity() {
  const recent = [...sessions.values()].reverse().filter(item =>
    Date.now() - item.at < 30 * 60 * 1000 && isModeAllowedByConfig(item.mode));
  return recent.find(item => item.mode === 'wait') || recent[0] || { mode: 'idle' };
}

function applyMascotState(payload = {}) {
  if (!payload || typeof payload !== 'object') return { ok: false };
  if (isChildEvent(payload) || payload.fullyIdle === false) return { ok: true, ignored: 'intermediate' };
  if (payload && typeof payload.contextUsed !== 'undefined') {
    currentContextInfo = {
      used: payload.contextUsed === null ? '' : String(payload.contextUsed),
      pct: Number.isFinite(Number(payload.contextPct)) ? Number(payload.contextPct) : null
    };
    broadcastQuotaState();
  }

  if (payload && payload.error && typeof payload.error === 'object') {
    updateErrorSeal(!!payload.error.active, payload.error.message || '网络好像断掉了喵...');
  }

  const rawMode = String(payload.mode || payload.state || '').trim().toLowerCase();
  if (!rawMode) return { ok: true, mode: currentMascotState };

  const convId = payload.conversationId ? String(payload.conversationId).trim() : '';
  if (payload.source === 'PreInvocation' && convId) lastNotifySignature = '';

  let targetMode = rawMode;
  if (targetMode === 'thinking') {
    const hasCustomThinking = (config.customModes || []).some((m) => m.modeKey === 'thinking' && m.enabled !== false);
    targetMode = hasCustomThinking ? 'thinking' : 'reading';
  }

  if (!isModeAllowedByConfig(targetMode)) {
    targetMode = 'idle';
  }

  if (convId) {
    rememberActivity(convId, payload, targetMode);
    if (targetMode === 'idle') {
      const resume = remainingActivity();
      payload = { ...resume, source: 'resume' };
      targetMode = resume.mode;
    }
  }

  // Starting a new active turn (including immediately after done within 6.8s) updates the quota baseline snapshot
  if (
    targetMode !== 'idle' &&
    targetMode !== 'done' &&
    targetMode !== 'wait' &&
    (currentMascotState === 'idle' || currentMascotState === 'done') &&
    lastQuotaSnapshot &&
    lastQuotaSnapshot.ok
  ) {
    if (doneStateResetTimer) {
      clearTimeout(doneStateResetTimer);
      doneStateResetTimer = null;
    }
    quotaStore.turnBaselineSnapshot = lastQuotaSnapshot;
    saveQuotaState();
  }

  const prevMode = currentMascotState;
  currentMascotState = targetMode;

  if (targetMode === 'wait') {
    boostWidgetVisibility(5000);
  } else if (prevMode === 'wait') {
    applyWindowPosition();
  }

  if (mainWin && !mainWin.isDestroyed()) {
    mainWin.webContents.send('state-changed', {
      mode: targetMode,
      prevMode,
      project: payload.project ? String(payload.project).trim() : '',
      waitType: payload.waitType ? String(payload.waitType).trim() : '',
      summary: payload.summary ? String(payload.summary).trim() : '',
      source: payload.source ? String(payload.source).trim() : ''
    });
  }
  return { ok: true, mode: targetMode };
}

function recordTurnHistory(entry) {
  quotaStore.turnHistory = [entry, ...(quotaStore.turnHistory || [])].slice(0, TURN_HISTORY_MAX);
  saveQuotaState();
  broadcastQuotaState();
}

let doneStateResetTimer = null;
let lastNotifySignature = '';
let lastNotifyAcceptedAt = 0;
let turnAccountingChain = Promise.resolve();

function triggerTaskDone(payload = {}) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload) || isNonTerminalNotify(payload)) {
    return false;
  }
  const convId = payload.conversationId ? String(payload.conversationId).trim() : '';
  if (isChildEvent(payload) || payload.fullyIdle === false) return false;

  const isTest = String(payload.reason || '').toUpperCase() === 'TEST';
  const nowMs = Date.now();
  const sig = `${convId}|${payload.summary || ''}|${payload.reason || ''}`;
  if (!isTest && sig === lastNotifySignature && (nowMs - lastNotifyAcceptedAt) < 1200) {
    return false;
  }
  lastNotifySignature = sig;
  lastNotifyAcceptedAt = nowMs;

  if (!isTest) rememberActivity(convId, payload, 'done');
  currentMascotState = 'done';
  if (doneStateResetTimer) clearTimeout(doneStateResetTimer);
  doneStateResetTimer = setTimeout(() => {
    doneStateResetTimer = null;
    if (currentMascotState === 'done') {
      currentMascotState = remainingActivity().mode;
      applyWindowPosition();
    }
  }, 6800);
  boostWidgetVisibility(7200);
  const turnId = ++turnSeq;

  if (mainWin && !mainWin.isDestroyed()) {
    mainWin.webContents.send('task-done', {
      ...payload,
      resume: remainingActivity(),
      turnId
    });
  }

  // Serialized asynchronous quota accounting so rapid/back-to-back turns never double-write or log fake 0%
  if (!isTest && adapterConfig.capabilities.quotaMonitor && config.quotaPollEnabled !== false) {
    turnAccountingChain = turnAccountingChain
      .then(async () => {
        const waitCooldown = Math.max(0, 2500 - (Date.now() - lastQuotaFetchCompletedAt));
        if (waitCooldown > 0) {
          await new Promise((r) => setTimeout(r, waitCooldown));
        }
        const baseline = quotaStore.turnBaselineSnapshot || lastQuotaSnapshot;
        const next = await pollQuota({ notifyRefill: true, fromNotify: true });
        if (!next || !next.ok) return;
        const delta = baseline && baseline.ok ? computeTurnDelta(baseline, next) : null;
        quotaStore.turnBaselineSnapshot = next;

        const entry = {
          ts: Date.now(),
          modelGroup: delta ? delta.modelGroup : (next.groups?.[0]?.shortName || 'Models'),
          delta5h: delta ? delta.delta5h : null,
          deltaWeekly: delta ? delta.deltaWeekly : null,
          reset5h: !!(delta && delta.reset5h),
          resetWeekly: !!(delta && delta.resetWeekly),
          remaining5h: delta ? delta.remaining5h : (next.groups?.[0]?.fiveHour?.percent ?? null),
          remainingWeekly: delta ? delta.remainingWeekly : (next.groups?.[0]?.weekly?.percent ?? null),
          tokens: payload.tokens ?? null,
          contextPct: payload.contextPct ?? currentContextInfo.pct,
          reason: String(payload.reason || 'NO_TOOL_CALL')
        };
        recordTurnHistory(entry);

        if (delta && mainWin && !mainWin.isDestroyed()) {
          mainWin.webContents.send('task-done-delta', {
            turnId,
            delta
          });
        }
      })
      .catch(() => {});
  }
  return true;
}

function boostWidgetVisibility(durationMs = 7200) {
  notifyBoostUntil = Math.max(notifyBoostUntil, Date.now() + durationMs);
  applyWindowPosition();
  if (notifyBoostTimer) clearTimeout(notifyBoostTimer);
  const wait = Math.max(200, notifyBoostUntil - Date.now() + 200);
  notifyBoostTimer = setTimeout(() => {
    notifyBoostTimer = null;
    applyWindowPosition();
  }, wait);
}

async function fetchQuotaSerial() {
  if (quotaFetchPromise) return quotaFetchPromise;
  const resolveProxy = session?.defaultSession
    ? (url) => session.defaultSession.resolveProxy(url)
    : null;
  quotaFetchPromise = fetchQuota({ resolveProxy, noRegistryFallback: true })
    .then((res) => {
      if (res && res.ok) {
        lastQuotaFetchCompletedAt = Date.now();
      }
      return res;
    })
    .finally(() => {
      quotaFetchPromise = null;
    });
  return quotaFetchPromise;
}

function triggerQuotaRefill(refills) {
  if (!Array.isArray(refills) || !refills.length) return;
  boostWidgetVisibility(8200);
  if (mainWin && !mainWin.isDestroyed()) {
    mainWin.webContents.send('quota-refill', { refills });
  }
}

function triggerLowQuotaAlert(alerts) {
  if (!Array.isArray(alerts) || !alerts.length) return;
  boostWidgetVisibility(8500);
  if (mainWin && !mainWin.isDestroyed()) {
    mainWin.webContents.send('low-quota-alert', { alerts });
  }
}

function getTodayDateKey(d = new Date()) {
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
}

function checkAndTriggerRenewalReminder(force = false) {
  const lead = Math.max(1, Math.min(14, Number(config.renewalReminderLeadDays) || 3));
  const check = checkRenewalReminder(config.renewalReminderDate, lead);
  if (force) {
    const daysLeft = check.daysLeft !== null && check.daysLeft >= 0 ? check.daysLeft : lead;
    boostWidgetVisibility(9000);
    if (mainWin && !mainWin.isDestroyed()) {
      mainWin.webContents.send('renewal-reminder', {
        daysLeft,
        targetDate: check.targetDate || '',
        isPreview: true
      });
    }
    return true;
  }
  if (!check.shouldRemind) return false;
  const todayKey = `${getTodayDateKey()}:${check.targetDate}`;
  if (lastRenewalRemindKey === todayKey) return false;
  lastRenewalRemindKey = todayKey;
  boostWidgetVisibility(9500);
  if (mainWin && !mainWin.isDestroyed()) {
    mainWin.webContents.send('renewal-reminder', {
      daysLeft: check.daysLeft,
      targetDate: check.targetDate,
      isPreview: false
    });
  }
  return true;
}

async function pollQuota({ notifyRefill = true, fromNotify = false } = {}) {
  const prev = lastQuotaSnapshot;
  const next = await fetchQuotaSerial();
  if (next && next.ok) {
    // Recovery clears error seal automatically
    if (currentErrorSeal.active) {
      updateErrorSeal(false, '');
    }
    lastQuotaSnapshot = next;
    quotaStore.lastQuotaSnapshot = next;
    if (!quotaStore.turnBaselineSnapshot) {
      quotaStore.turnBaselineSnapshot = next;
    }

    if (mainWin && !mainWin.isDestroyed()) {
      mainWin.webContents.send('quota-updated', next);
    }

    if (notifyRefill && prev && prev.ok) {
      const refills = detectQuotaRefills(prev, next);
      if (refills.length) {
        triggerQuotaRefill(refills);
      }
    }

    // Active low-quota alert with per-reset-cycle deduplication (also fires after turn completion)
    if (config.enableLowQuotaAlert !== false) {
      const threshold = Math.max(5, Math.min(50, Number(config.lowQuotaThreshold) || 15));
      const candidates = detectLowQuotaAlerts(prev, next, threshold);
      const alertedMap = quotaStore.alertedLowBuckets || {};
      const fresh = candidates.filter((a) => !alertedMap[a.dedupeKey]);
      if (fresh.length) {
        for (const a of fresh) {
          alertedMap[a.dedupeKey] = Date.now();
        }
        // Keep map compact
        const keys = Object.keys(alertedMap);
        if (keys.length > 40) {
          keys.sort((k1, k2) => (alertedMap[k1] || 0) - (alertedMap[k2] || 0));
          for (const oldKey of keys.slice(0, keys.length - 40)) {
            delete alertedMap[oldKey];
          }
        }
        quotaStore.alertedLowBuckets = alertedMap;
        if (fromNotify) {
          setTimeout(() => triggerLowQuotaAlert(fresh), 6800);
        } else {
          triggerLowQuotaAlert(fresh);
        }
      }
    }

    saveQuotaState();
    broadcastQuotaState();
  } else if (next && (next.code === 'FETCH_FAILED' || next.code === 'AUTH_REQUIRED')) {
    const msg = next.code === 'AUTH_REQUIRED'
      ? '额度凭据已过期，需要在终端运行 agy 重新登录喵…'
      : '网络好像断掉了喵，额度刷新失败了…';
    updateErrorSeal(true, msg);
  }
  return next;
}

function triggerOpenQuota() {
  boostWidgetVisibility(16000);
  if (mainWin && !mainWin.isDestroyed()) {
    mainWin.webContents.send('open-quota', {
      cached: lastQuotaSnapshot,
      refreshing: true
    });
  }
}

function startQuotaMonitor() {
  if (!adapterConfig.capabilities.quotaMonitor) return;
  if (quotaStartupTimer) clearTimeout(quotaStartupTimer);
  if (quotaPollTimer) clearInterval(quotaPollTimer);
  if (renewalStartupTimer) clearTimeout(renewalStartupTimer);

  quotaStartupTimer = setTimeout(() => {
    quotaStartupTimer = null;
    if (config.quotaPollEnabled !== false) {
      pollQuota({ notifyRefill: false }).catch(() => {});
    }
  }, 10000);

  quotaPollTimer = setInterval(() => {
    if (config.quotaPollEnabled !== false) {
      pollQuota({ notifyRefill: true }).catch(() => {});
    }
    checkAndTriggerRenewalReminder(false);
  }, QUOTA_POLL_INTERVAL_MS);

  renewalStartupTimer = setTimeout(() => {
    renewalStartupTimer = null;
    checkAndTriggerRenewalReminder(false);
  }, 6000);
}

function startNotifyServer() {
  const key = loadAuthKey(adapterConfig, fs);
  httpServer = http.createServer((req, res) => {
    req.on('error', () => {});

    // Always reject browser cross-origin requests (local hooks/bridges never send Origin)
    if (req.headers.origin) {
      res.writeHead(403, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: false, reason: 'forbidden_origin' }));
      return;
    }

    if (req.method === 'GET' && req.url === '/health') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({
        ok: true,
        adapter: adapterConfig.id,
        capabilities: adapterConfig.capabilities
      }));
      return;
    }

    const auth = verifyRequestAuth(req, { authMode: adapterConfig.authMode, key });
    if (!auth.ok) {
      res.writeHead(auth.status || 403);
      res.end();
      return;
    }

    if (req.method === 'POST' && (req.url === '/quit' || req.url === '/quit?force=1')) {
      const forced = req.url.includes('force=1');
      if (!forced && (!adapterConfig.capabilities.autoExit || config.autoExitWithAntigravity === false)) {
        res.writeHead(409, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: false, reason: 'autoExitDisabled' }));
        return;
      }
      if (!forced && adapterConfig.capabilities.windowTracking) {
        // Defer non-forced quit from MCP shutdown so closing 1 of N host windows or reloading MCP never kills the widget
        if (deferredQuitTimer) clearTimeout(deferredQuitTimer);
        deferredQuitTimer = setTimeout(() => {
          deferredQuitTimer = null;
          if (adapterConfig.capabilities.autoExit && config.autoExitWithAntigravity !== false && lastTargetState.processAlive === false) {
            app.quit();
          }
        }, 2200);
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: false, reason: 'deferredToTracker' }));
        return;
      }
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: true }));
      setTimeout(() => app.quit(), 50);
      return;
    }

    if (req.method === 'POST' && req.url === '/notify') {
      let body = '';
      let aborted = false;
      req.on('data', (chunk) => {
        if (aborted) return;
        body += chunk.toString('utf8');
        if (body.length > 32768) {
          aborted = true;
          res.writeHead(413);
          res.end();
          req.destroy();
        }
      });
      req.on('end', () => {
        if (aborted) return;
        let data = {};
        try {
          data = body ? JSON.parse(body) : {};
        } catch {
          res.writeHead(400);
          res.end();
          return;
        }
        const triggered = triggerTaskDone(data);
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: true, triggered }));
      });
      return;
    }

    if (req.method === 'POST' && req.url === '/state') {
      let body = '';
      let aborted = false;
      req.on('data', (chunk) => {
        if (aborted) return;
        body += chunk.toString('utf8');
        if (body.length > 32768) {
          aborted = true;
          res.writeHead(413);
          res.end();
          req.destroy();
        }
      });
      req.on('end', () => {
        if (aborted) return;
        let data = {};
        try {
          data = body ? JSON.parse(body) : {};
        } catch {
          res.writeHead(400);
          res.end();
          return;
        }
        const result = applyMascotState(data);
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(result));
      });
      return;
    }

    res.writeHead(404);
    res.end();
  });

  httpServer.on('error', (err) => {
    console.error('Notify server error:', err.message);
  });

  // Strictly bind loopback only
  httpServer.listen(adapterConfig.port || NOTIFY_PORT, '127.0.0.1');
}

function setupIpc() {
  ipcMain.handle('get-config', () => getClientConfig());

  ipcMain.handle('save-config', (_evt, patch) => {
    const prevThreshold = config.lowQuotaThreshold;
    const prevAlertEnabled = config.enableLowQuotaAlert !== false;
    if (!saveConfig(patch)) throw new Error('保存失败，请检查文件夹权限与磁盘空间');
    // Re-evaluate cached snapshot immediately when user raises low-quota threshold or enables the alert
    if (
      config.enableLowQuotaAlert !== false &&
      lastQuotaSnapshot &&
      lastQuotaSnapshot.ok &&
      ((patch && patch.lowQuotaThreshold !== undefined && config.lowQuotaThreshold > prevThreshold) ||
       (patch && patch.enableLowQuotaAlert === true && !prevAlertEnabled))
    ) {
      const candidates = detectLowQuotaAlerts(null, lastQuotaSnapshot, config.lowQuotaThreshold);
      const alertedMap = quotaStore.alertedLowBuckets || {};
      const fresh = candidates.filter((a) => !alertedMap[a.dedupeKey]);
      if (fresh.length) {
        for (const a of fresh) alertedMap[a.dedupeKey] = Date.now();
        quotaStore.alertedLowBuckets = alertedMap;
        saveQuotaState();
        triggerLowQuotaAlert(fresh);
      }
    }
    return getClientConfig();
  });

  ipcMain.on('set-ignore-mouse', (_evt, ignore) => {
    if (mainWin && !mainWin.isDestroyed()) {
      if (!widgetShown) {
        mainWin.setIgnoreMouseEvents(true, { forward: false });
        return;
      }
      mainWin.setIgnoreMouseEvents(!!ignore, { forward: true });
    }
  });

  ipcMain.on('open-settings', () => openSettingsWindow());

  ipcMain.on('widget-drag-start', () => {
    isDraggingWidget = true;
  });

  ipcMain.on('widget-drag-move', (_evt, { dx, dy }) => {
    if (!mainWin || mainWin.isDestroyed()) return;
    const [x, y] = mainWin.getPosition();
    const next = updateOrientationForPosition(Math.round(x + dx), Math.round(y + dy), true);
    mainWin.setPosition(next.x, next.y, false);
  });

  ipcMain.on('widget-drag-end', () => {
    isDraggingWidget = false;
    if (mainWin && !mainWin.isDestroyed()) {
      const [curX, curY] = mainWin.getPosition();
      const clamped = clampToWorkArea(curX, curY, currentSide, currentVert);
      const snapped = snapToScreenEdges(clamped.x, clamped.y, currentSide, currentVert);
      if (snapped.x !== curX || snapped.y !== curY) {
        mainWin.setPosition(snapped.x, snapped.y, false);
      }
      // Derive exact persisted offset directly from actual final window position (zero DPI drift!)
      const { baseX, baseY } = getAnchorOrigin();
      saveConfig({
        offsetX: Math.round(snapped.x - baseX),
        offsetY: Math.round(snapped.y - baseY),
        side: currentSide,
        vert: currentVert
      });
      return;
    }
    applyWindowPosition();
  });

  ipcMain.on('show-context-menu', () => {
    if (!mainWin || mainWin.isDestroyed()) return;
    const caps = adapterConfig.capabilities;
    const items = [];
    if (caps.quotaMonitor) {
      items.push({ label: '📊 查看实时额度', click: () => triggerOpenQuota() });
    }
    items.push({ label: '打开设置（换图 / 改台词）', click: () => openSettingsWindow() });
    items.push({ type: 'separator' });
    if (caps.windowTracking) {
      items.push({
        label: '跟随宿主窗口',
        type: 'checkbox',
        checked: !!config.followAntigravity,
        click: (item) => saveConfig({ followAntigravity: item.checked })
      });
      items.push({
        label: '始终置顶（切软件也显示）',
        type: 'checkbox',
        checked: config.alwaysOnTopMode === 'always',
        click: (item) => saveConfig({ alwaysOnTopMode: item.checked ? 'always' : 'smart' })
      });
    }
    items.push({ label: '重置位置到右下角', click: () => resetWidgetToBottomRight() });
    items.push({ type: 'separator' });
    items.push({ label: '退出挂件', click: () => app.quit() });
    const menu = Menu.buildFromTemplate(items);
    menu.popup({ window: mainWin });
  });

  ipcMain.handle('pick-image', async (_evt, slot) => {
    const owner = settingsWin && !settingsWin.isDestroyed() ? settingsWin : mainWin;
    const res = await dialog.showOpenDialog(owner, {
      title: '选择图片或动图',
      filters: [{ name: '图片 / 动图', extensions: ['png', 'gif', 'webp', 'jpg', 'jpeg'] }],
      properties: ['openFile']
    });
    if (res.canceled || !res.filePaths.length) return null;

    ensureDir(USER_ASSETS_DIR);
    const src = res.filePaths[0];
    const ext = path.extname(src).toLowerCase() || '.png';
    const safeSlot = String(slot || 'img').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 80);
    const fileName = `${safeSlot}-${Date.now()}${ext}`;
    const dest = path.join(USER_ASSETS_DIR, fileName);
    fs.copyFileSync(src, dest);
    const rel = path.join('user-assets', fileName);

    if (['idle', 'done', 'reading', 'drawing', 'seal'].includes(slot)) {
      if (!saveConfig({ [slot + 'Image']: rel })) return null;
    } else {
      // Protect unsaved bubble / custom-mode image from GC until user saves or closes settings
      pendingUserAssets.add(fileName);
    }

    return {
      relPath: rel,
      url: resolveAssetUrl(rel, '')
    };
  });

  ipcMain.handle('reset-image', (_evt, slot) => {
    if (['idle', 'done', 'reading', 'drawing', 'seal'].includes(slot) &&
        !saveConfig({ [slot + 'Image']: '' })) throw new Error('图片设置未保存');
    return getClientConfig();
  });

  ipcMain.handle('pick-audio', async (_evt, slot) => {
    const owner = settingsWin && !settingsWin.isDestroyed() ? settingsWin : mainWin;
    const res = await dialog.showOpenDialog(owner, {
      title: '选择本地音频文件',
      filters: [{ name: '音频文件', extensions: ['mp3', 'wav', 'ogg', 'm4a'] }],
      properties: ['openFile']
    });
    if (res.canceled || !res.filePaths.length) return null;

    ensureDir(USER_ASSETS_DIR);
    const src = res.filePaths[0];
    const ext = path.extname(src).toLowerCase() || '.mp3';
    const safeSlot = slot === 'alert' ? 'alert' : 'poke';
    const fileName = `audio-${safeSlot}-${Date.now()}${ext}`;
    const dest = path.join(USER_ASSETS_DIR, fileName);
    fs.copyFileSync(src, dest);
    const rel = path.join('user-assets', fileName);

    const audioPatch = safeSlot === 'alert'
      ? { customAlertAudio: rel, reviewAlertSoundPreset: 'custom' }
      : { customPokeAudio: rel, pokeSoundPreset: 'custom' };
    if (!saveConfig(audioPatch)) return null;

    return {
      relPath: rel,
      url: resolveAssetUrl(rel, '')
    };
  });

  ipcMain.handle('reset-audio', (_evt, slot) => {
    const next = slot === 'alert'
      ? { customAlertAudio: '', reviewAlertSoundPreset: 'bell' }
      : { customPokeAudio: '', pokeSoundPreset: 'chime' };
    if (!saveConfig(next)) throw new Error('音频设置未保存');
    return getClientConfig();
  });

  ipcMain.handle('test-done-toast', () => {
    triggerTaskDone({ summary: '主人，刚刚的任务已经全部搞定啦喵～', reason: 'TEST' });
    return true;
  });

  ipcMain.handle('play-motion', (_evt, motion) => {
    if (mainWin && !mainWin.isDestroyed()) {
      mainWin.webContents.send('play-motion', motion);
    }
    return true;
  });

  ipcMain.handle('play-sound', (_evt, kind) => {
    if (mainWin && !mainWin.isDestroyed()) {
      mainWin.webContents.send('play-sound', kind || 'poke');
    }
    return true;
  });

  ipcMain.handle('fetch-quota', async () => {
    if (!adapterConfig.capabilities.quotaMonitor) {
      return { ok: false, code: 'DISABLED', message: '当前适配器模式未启用额度监测' };
    }
    return pollQuota({ notifyRefill: false });
  });

  ipcMain.handle('get-quota-state', () => getClientQuotaState());

  ipcMain.handle('clear-quota-history', () => {
    quotaStore.turnHistory = [];
    saveQuotaState();
    broadcastQuotaState();
    return getClientQuotaState();
  });

  ipcMain.handle('preview-state', (_evt, payload) => {
    return applyMascotState(payload || { mode: 'idle' });
  });

  ipcMain.handle('open-quota-panel', () => {
    triggerOpenQuota();
    return true;
  });

  ipcMain.handle('preview-quota-refill', () => {
    triggerQuotaRefill([
      {
        groupName: 'Gemini Models',
        shortName: 'Gemini',
        window: 'weekly',
        fromPct: 5,
        toPct: 100,
        resetTime: ''
      }
    ]);
    return true;
  });

  ipcMain.handle('preview-renewal-reminder', () => {
    return checkAndTriggerRenewalReminder(true);
  });
}

// Guard startup strictly behind single-instance lock so second instance never spawns extra tracker/windows
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    notifyBoostUntil = Date.now() + 4000;
    applyWindowPosition();
    if (notifyBoostTimer) clearTimeout(notifyBoostTimer);
    notifyBoostTimer = setTimeout(() => {
      notifyBoostTimer = null;
      applyWindowPosition();
    }, 4200);
  });

  app.whenReady().then(() => {
    setupIpc();
    createMainWindow();
    createTray();
    startNotifyServer();
    screen.on('display-removed', applyWindowPosition);
    screen.on('display-metrics-changed', applyWindowPosition);
    startWindowTracker();
    startQuotaMonitor();
  });

  app.on('before-quit', () => {
    shuttingDown = true;
    clearTimeout(trackerRetry);
    saveQuotaState();
    if (missingAntigravityTimer) clearTimeout(missingAntigravityTimer);
    if (notifyBoostTimer) clearTimeout(notifyBoostTimer);
    if (doneStateResetTimer) clearTimeout(doneStateResetTimer);
    if (deferredQuitTimer) clearTimeout(deferredQuitTimer);
    if (quotaStartupTimer) clearTimeout(quotaStartupTimer);
    if (quotaPollTimer) clearInterval(quotaPollTimer);
    if (renewalStartupTimer) clearTimeout(renewalStartupTimer);
    if (trackerProc) {
      try { trackerProc.kill(); } catch {}
    }
    if (httpServer) {
      try { httpServer.close(); } catch {}
    }
  });

  app.on('window-all-closed', () => {
    // Keep tray app alive until explicitly quit
  });
}
