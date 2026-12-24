const stageEl = document.getElementById('stage');
const mascotWrap = document.getElementById('mascot-wrap');
const mascotAnim = document.getElementById('mascot-anim');
const mascotRig = document.getElementById('mascot-rig');
const mascotLayers = document.getElementById('mascot-layers');
const mascotLayerA = document.getElementById('mascot-layer-a');
const mascotLayerB = document.getElementById('mascot-layer-b');
const mascotSeal = document.getElementById('mascot-seal');
const mascotStatePill = document.getElementById('mascot-state-pill');
const partTail = document.getElementById('part-tail');
const partBody = document.getElementById('part-body');
const partEarL = document.getElementById('part-ear-l');
const partEarR = document.getElementById('part-ear-r');
const partAhoge = document.getElementById('part-ahoge');
const partStars = document.getElementById('part-stars');
const bubbleEl = document.getElementById('bubble');
const bubbleBadge = document.getElementById('bubble-badge');
const bubbleText = document.getElementById('bubble-text');
const bubbleImg = document.getElementById('bubble-img');
const bubbleSub = document.getElementById('bubble-sub');
const bubbleQuota = document.getElementById('bubble-quota');
const particlesEl = document.getElementById('particles');

const DEFAULT_SEAL_SVG = 'data:image/svg+xml;utf8,' + encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 44">' +
  '<rect x="3" y="4" width="114" height="36" rx="8" fill="#ffe169" stroke="#2a1b3d" stroke-width="4"/>' +
  '<path d="M14 4 L28 40 M92 4 L106 40" stroke="#e03152" stroke-width="5" opacity="0.85"/>' +
  '<text x="60" y="28" text-anchor="middle" font-family="Microsoft YaHei UI,sans-serif" font-size="16" font-weight="900" fill="#b81d38">断线封条</text>' +
  '</svg>'
);

let cfg = null;
let bubbleIndex = 0;
let lastRandomIndex = -1;
let resumeAfterDone = null;
let bubbleTimer = null;
let bubbleTimerStartedAt = 0;
let bubbleRemainingMs = null;
let waitAlertTimer = null;
let doneRevertTimer = null;
let doneRevertStartedAt = 0;
let doneRevertRemainingMs = null;
let isDoneMode = false;
let isQuotaMode = false;
let isWaitAlertBubble = false;
let activeDoneTurnId = null;
let activeDoneBaseSub = '';
let quotaState = {
  data: null,
  loading: false,
  error: '',
  activeIndex: 0,
  activeView: 'live',
  turnHistory: [],
  contextInfo: { used: '', pct: null },
  clearConfirming: false
};
let clearConfirmTimer = null;
let bubbleHovering = false;

// State machine, cross-fade layers & error seal
let currentMascotState = 'idle';
let stateEnteredAt = 0;
let currentModeMinDurationMs = 0;
let pendingStatePayload = null;
let stateQueueTimer = null;
let activeLayerKey = 'a';
let activeLayerSrc = '';
let layerLoadToken = 0;
let modeAnimTimer = null;
let errorSealState = { active: false, message: '' };
let sealExitTimer = null;

function clampNumber(value, min, max, fallback) {
  if (value === '' || value === null || value === undefined) return fallback;
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

// Click combo & long-idle tracking
let comboCount = 0;
let lastClickTs = 0;
let lastInteractionTs = Date.now();
let specialShownDateKey = '';

function getTodayDateKey(d = new Date()) {
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
}

// --- Contextual Holiday / Time-of-day Dialogue Engine ---
function getLunarMonthDay(date = new Date()) {
  try {
    const fmt = new Intl.DateTimeFormat('zh-CN-u-ca-chinese', { month: 'numeric', day: 'numeric' });
    const parts = fmt.formatToParts(date);
    const rawMonth = parts.find((p) => p.type === 'month')?.value || '';
    const isLeap = rawMonth.includes('闰') || rawMonth.includes('閏');
    const mStr = rawMonth.replace(/[^\d]/g, '');
    const dStr = (parts.find((p) => p.type === 'day')?.value || '').replace(/[^\d]/g, '');
    const month = parseInt(mStr, 10);
    const day = parseInt(dStr, 10);
    if (!Number.isNaN(month) && !Number.isNaN(day)) {
      return { month, day, isLeap };
    }
  } catch {}
  return null;
}

function isLunarNewYearsEve(date = new Date()) {
  const tomorrow = new Date(date.getTime() + 86400000);
  const tLunar = getLunarMonthDay(tomorrow);
  return !!(tLunar && !tLunar.isLeap && tLunar.month === 1 && tLunar.day === 1);
}

function getSpecialEventPool(now = new Date()) {
  const m = now.getMonth() + 1;
  const d = now.getDate();
  const lunar = getLunarMonthDay(now);

  // 1. Lunar Holidays (non-leap)
  if (isLunarNewYearsEve(now)) {
    return {
      badge: '🧧 除夕快乐',
      particles: ['🧧', '🎆', '✨', '🐾'],
      lines: [
        '除夕快乐主人！年夜饭吃饱饱了吗？今晚本喵陪你一起守岁看烟花喵～🎆',
        '旧岁倒计时啦！新的一年也要和本喵继续贴贴、一起打遍天下无敌手喵🧧'
      ]
    };
  }
  if (lunar && !lunar.isLeap && lunar.month === 1 && lunar.day >= 1 && lunar.day <= 3) {
    return {
      badge: '🏮 新春快乐',
      particles: ['🏮', '🧧', '✨', '🎆'],
      lines: [
        '新年快乐喵！给主人拜年啦～恭喜发财，红包拿来…不对，给本喵摸头就行喵🧧✨',
        '新春大吉！祝主人今年欧气满满、思路如泉涌、写什么项目都一把过喵🏮'
      ]
    };
  }
  if (lunar && !lunar.isLeap && lunar.month === 1 && lunar.day === 15) {
    return {
      badge: '🍡 元宵快乐',
      particles: ['🏮', '🍡', '✨'],
      lines: [
        '元宵节快乐喵！主人吃汤圆了吗？本喵最喜欢黑芝麻馅的，圆滚滚的像本喵一样～🍡'
      ]
    };
  }
  if (lunar && !lunar.isLeap && lunar.month === 5 && lunar.day === 5) {
    return {
      badge: '🎋 端午安康',
      particles: ['🎋', '✨', '🐾'],
      lines: [
        '端午安康主人！甜粽党还是咸粽党呀？不管哪种，本喵都是坚定的主人党喵～🎋'
      ]
    };
  }
  if (lunar && !lunar.isLeap && lunar.month === 7 && lunar.day === 7) {
    return {
      badge: '🌌 七夕快乐',
      particles: ['💗', '✨', '🌌', '⭐'],
      lines: [
        '七夕快乐喵～银河那么长，但本喵就黏在主人屏幕旁边一步也不走！(紧紧缠住手腕)💗'
      ]
    };
  }
  if (lunar && !lunar.isLeap && lunar.month === 8 && lunar.day === 15) {
    return {
      badge: '🌕 中秋快乐',
      particles: ['🌕', '✨', '🐇'],
      lines: [
        '中秋快乐主人！今晚月亮超圆的，分本喵一小口月饼一起赏月嘛喵～🌕✨'
      ]
    };
  }

  // 2. Solar Holidays
  if (m === 1 && d === 1) {
    return {
      badge: '🎆 元旦快乐',
      particles: ['🎆', '✨', '🎉'],
      lines: ['元旦快乐主人！新的一年第一天也要从戳本喵开始喵～今年继续请多指教！✨']
    };
  }
  if (m === 2 && d === 14) {
    return {
      badge: '💝 情人节快乐',
      particles: ['💝', '💗', '✨'],
      lines: ['情人节快乐喵！本喵把最甜的一颗星星巧克力塞进主人手心里啦，不许退货哦～💝']
    };
  }
  if (m === 4 && d === 1) {
    return {
      badge: '🃏 愚人节',
      particles: ['🃏', '✨', '🐾'],
      lines: ['紧急通知：主人的电脑刚刚被猫娘接管啦！交出摸头才归还控制权…嘻嘻愚人节快乐喵🃏']
    };
  }
  if (m === 5 && d === 1) {
    return {
      badge: '🌿 劳动节快乐',
      particles: ['🌿', '✨', '🐾'],
      lines: ['五一快乐主人！劳动节就该放肆摸鱼打游戏，杂活统统扔给本喵扛着喵～']
    };
  }
  if (m === 6 && d === 1) {
    return {
      badge: '🍭 儿童节快乐',
      particles: ['🍭', '🎈', '✨'],
      lines: ['六一快乐！不管多大，在屏幕边陪着主人的本喵永远可以理直气壮讨糖吃喵～🍭']
    };
  }
  if (m === 10 && d >= 1 && d <= 7) {
    return {
      badge: '🇨🇳 国庆快乐',
      particles: ['✨', '🎉', '🐾'],
      lines: ['国庆长假快乐主人！打算宅家爽玩还是出门逛逛呀？回来记得跟本喵分享喵～🎉']
    };
  }
  if (m === 10 && d === 24) {
    return {
      badge: '💻 1024 快乐',
      particles: ['💻', '✨', '⭐'],
      lines: ['1024 程序员节快乐喵！本喵给主人的全盘代码施了永不报错的猫娘祝福术✨']
    };
  }
  if (m === 10 && d === 31) {
    return {
      badge: '🎃 万圣夜',
      particles: ['🎃', '👻', '✨'],
      lines: ['Trick or Treat！不给本喵摸头和小鱼干，今晚就在代码里藏一颗小南瓜喵🎃']
    };
  }
  if (m === 12 && (d === 24 || d === 25)) {
    return {
      badge: d === 24 ? '🍎 平安夜' : '🎄 圣诞快乐',
      particles: ['🎄', '❄️', '✨', '🎁'],
      lines: [
        d === 24
          ? '平安夜快乐主人！送你一颗又红又甜的平安果，愿你岁岁平安顺遂喵～🍎✨'
          : 'Merry Christmas 喵！圣诞老人把一只超粘人的蓝紫猫娘塞进主人袜子里啦🎄🎁'
      ]
    };
  }
  if (m === 12 && d === 31) {
    return {
      badge: '✨ 跨年夜',
      particles: ['🎆', '✨', '💗'],
      lines: ['今年的最后一天啦！谢谢主人这一年的陪伴，倒数完我们明年继续贴贴喵～🎆']
    };
  }

  return null;
}

function getTimeContextPool(now = new Date()) {
  const h = now.getHours();
  const min = now.getMinutes();
  const day = now.getDay(); // 0=Sun, 6=Sat

  if (h >= 23 || h < 5) {
    return {
      badge: '🌙 深夜护肝',
      particles: ['🌙', '✨', '💤'],
      lines: [
        '都这么晚啦主人！快去睡觉，不然本喵要抱住鼠标不让你点啦喵🌙',
        '熬夜对身体不好哦～本喵已经打哈欠了，收完这波就早点钻被窝好不好喵？💤',
        '夜深人静只有本喵还在屏幕边亮着双子星陪你呢，但还是希望主人快去休息呀…'
      ]
    };
  }
  if (h >= 5 && h < 9) {
    return {
      badge: '☀️ 早安喵',
      particles: ['☀️', '✨', '🐾'],
      lines: [
        '早安主人！今天起得真早呀，先摸摸本喵充个电再开启元气满满的一天喵☀️',
        '迷迷糊糊揉揉眼睛…早安主人！记得吃早饭哦～'
      ]
    };
  }
  if ((h === 11 && min >= 30) || h === 12 || (h === 13 && min <= 30)) {
    return {
      badge: '🍱 干饭时间',
      particles: ['🍱', '✨', '🐾'],
      lines: [
        '到饭点啦主人！快去干饭，别饿着肚子写东西，本喵在原地乖乖等你回来喵🍱',
        '午休时间到～吃饱了眯一小会儿，下午效率翻倍喵！'
      ]
    };
  }
  if (day === 0 || day === 6) {
    return {
      badge: '🎮 周末快乐',
      particles: ['🎮', '✨', '🐾'],
      lines: [
        '愉快的周末到啦！主人今天打算宅家打游戏、追番还是出门逛逛呀喵🎮',
        '周末就该慢悠悠的～本喵蜷在屏幕边陪你一起享受假期喵✨'
      ]
    };
  }
  if (h >= 14 && h <= 17) {
    return {
      badge: '🧋 下午茶',
      particles: ['🧋', '✨', '🐾'],
      lines: [
        '下午茶时间到啦喵！主人要不要喝点好喝的，顺便歇五分钟rua rua本喵？🧋'
      ]
    };
  }
  return null;
}

// Drag state
let pointerDown = false;
let isDragging = false;
let startScreenX = 0;
let startScreenY = 0;
let lastScreenX = 0;
let lastScreenY = 0;

// Mouse pass-through tracking with 128x128 alpha pixel hit-testing
let ignoreMouse = true;
const HIT_MASK_SIZE = 128;
let hitMaskCanvas = null;
let hitMaskCtx = null;
let hitMaskAlpha = null;
let hitMaskReady = false;
let hitMaskRebuildTimer = null;

function scheduleHitMaskRebuild(delayMs = 40) {
  if (hitMaskRebuildTimer) clearTimeout(hitMaskRebuildTimer);
  hitMaskRebuildTimer = setTimeout(() => {
    hitMaskRebuildTimer = null;
    rebuildMascotHitMask();
  }, delayMs);
}

function drawContainToMask(ctx, img, size) {
  if (!img || !img.complete || !img.naturalWidth || !img.naturalHeight) return false;
  const nw = img.naturalWidth;
  const nh = img.naturalHeight;
  const scale = Math.min(size / nw, size / nh);
  const dw = nw * scale;
  const dh = nh * scale;
  // Matches object-fit: contain; object-position: right bottom;
  const dx = size - dw;
  const dy = size - dh;
  ctx.drawImage(img, dx, dy, dw, dh);
  return true;
}

function rebuildMascotHitMask() {
  try {
    if (!hitMaskCanvas) {
      hitMaskCanvas = document.createElement('canvas');
      hitMaskCanvas.width = HIT_MASK_SIZE;
      hitMaskCanvas.height = HIT_MASK_SIZE;
      hitMaskCtx = hitMaskCanvas.getContext('2d', { willReadFrequently: true });
    }
    if (!hitMaskCtx) return;
    hitMaskCtx.clearRect(0, 0, HIT_MASK_SIZE, HIT_MASK_SIZE);
    let drewAny = false;
    if (mascotRig && !mascotRig.classList.contains('hidden')) {
      for (const el of [partTail, partBody, partEarL, partEarR, partAhoge]) {
        if (el && !el.classList.contains('hidden')) {
          if (drawContainToMask(hitMaskCtx, el, HIT_MASK_SIZE)) drewAny = true;
        }
      }
    } else if (mascotLayers && !mascotLayers.classList.contains('hidden')) {
      const activeImg = activeLayerKey === 'a' ? mascotLayerA : mascotLayerB;
      if (drawContainToMask(hitMaskCtx, activeImg, HIT_MASK_SIZE)) drewAny = true;
    }
    if (!drewAny) {
      hitMaskReady = false;
      return;
    }
    const imgData = hitMaskCtx.getImageData(0, 0, HIT_MASK_SIZE, HIT_MASK_SIZE).data;
    const alpha = new Uint8Array(HIT_MASK_SIZE * HIT_MASK_SIZE);
    for (let i = 0; i < alpha.length; i++) {
      alpha[i] = imgData[i * 4 + 3];
    }
    hitMaskAlpha = alpha;
    hitMaskReady = true;
  } catch {
    hitMaskReady = false;
  }
}

function isMascotOpaqueAt(clientX, clientY) {
  if (!hitMaskReady || !hitMaskAlpha || !mascotWrap) return true;
  const rect = mascotWrap.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return false;
  let u = (clientX - rect.left) / rect.width;
  let v = (clientY - rect.top) / rect.height;
  if (u < 0 || u > 1 || v < 0 || v > 1) return false;
  // Un-flip coordinates when mascot-wrap is mirrored via scaleX(-1) / scaleY(-1)
  if (stageEl.classList.contains('side-left')) u = 1 - u;
  if (stageEl.classList.contains('vert-top')) v = 1 - v;
  const cx = Math.min(HIT_MASK_SIZE - 1, Math.max(0, Math.floor(u * HIT_MASK_SIZE)));
  const cy = Math.min(HIT_MASK_SIZE - 1, Math.max(0, Math.floor(v * HIT_MASK_SIZE)));
  // Sample a small 3x3 neighborhood (~2% radius) for forgiving edge hits
  for (let dy = -2; dy <= 2; dy++) {
    const y = cy + dy;
    if (y < 0 || y >= HIT_MASK_SIZE) continue;
    for (let dx = -2; dx <= 2; dx++) {
      const x = cx + dx;
      if (x < 0 || x >= HIT_MASK_SIZE) continue;
      if (hitMaskAlpha[y * HIT_MASK_SIZE + x] > 18) return true;
    }
  }
  return false;
}

for (const partImg of [partTail, partBody, partEarL, partEarR, partAhoge, mascotLayerA, mascotLayerB]) {
  if (partImg) {
    partImg.addEventListener('load', () => scheduleHitMaskRebuild(30));
  }
}

let peekAwake = false;

function setPeekAwake(awake) {
  if (peekAwake === awake) return;
  peekAwake = awake;
  stageEl.classList.toggle('peek-awake', awake);
}

function getMascotHomeRect() {
  const size = mascotWrap ? (mascotWrap.offsetWidth || 120) : 120;
  const left = stageEl.classList.contains('side-left') ? 0 : (window.innerWidth - size);
  const top = stageEl.classList.contains('vert-top') ? 36 : (window.innerHeight - size);
  return { left, top, right: left + size, bottom: top + size };
}

function localPoint(e) {
  const rect = mascotWrap.getBoundingClientRect();
  const u = (e.clientX - rect.left) / Math.max(1, rect.width);
  const v = (e.clientY - rect.top) / Math.max(1, rect.height);
  return {
    x: stageEl.classList.contains('side-left') ? 1 - u : u,
    y: stageEl.classList.contains('vert-top') ? 1 - v : v
  };
}
function resetTilt() { mascotAnim.style.removeProperty('rotate'); }
mascotWrap.addEventListener('pointerleave', resetTilt);

function updateMousePassThrough(shouldIgnore) {
  if (ignoreMouse !== shouldIgnore) {
    ignoreMouse = shouldIgnore;
    window.nekoAPI.setIgnoreMouse(shouldIgnore);
  }
}

document.addEventListener('pointermove', (e) => {
  if (pointerDown) {
    updateMousePassThrough(false);
    return;
  }

  const isPeeking = stageEl.classList.contains('stage-peeking');
  if (isPeeking && peekAwake) {
    const home = getMascotHomeRect();
    const PAD = 8;
    const inHomeBox =
      e.clientX >= home.left - PAD &&
      e.clientX <= home.right + PAD &&
      e.clientY >= home.top - PAD &&
      e.clientY <= home.bottom + PAD;
    if (!inHomeBox) {
      const elOut = document.elementFromPoint(e.clientX, e.clientY);
      const hitOther = elOut ? elOut.closest('.interactive') : null;
      if (!hitOther || hitOther === mascotWrap) {
        setPeekAwake(false);
        updateMousePassThrough(true);
        return;
      }
    }
  }

  const el = document.elementFromPoint(e.clientX, e.clientY);
  const hitEl = el ? el.closest('.interactive') : null;
  if (!hitEl) {
    updateMousePassThrough(true);
    return;
  }
  if (hitEl === mascotWrap) {
    // Allow hitting the state pill directly; otherwise test actual mascot alpha pixel
    const onPill = el && el.closest && el.closest('#mascot-state-pill');
    const hitOpaque = onPill ? true : isMascotOpaqueAt(e.clientX, e.clientY);
    if (hitOpaque && cfg?.cursorTilt && currentMascotState === 'idle' && !errorSealState.active) {
      const x = Math.min(1, Math.max(0, localPoint(e).x));
      mascotAnim.style.rotate = ((x - 0.6) * 6).toFixed(1) + 'deg';
    } else {
      resetTilt();
    }
    if (isPeeking && hitOpaque && !peekAwake) {
      setPeekAwake(true);
      updateMousePassThrough(false);
      return;
    }
    updateMousePassThrough(!hitOpaque);
    return;
  }
  updateMousePassThrough(false);
});

document.addEventListener('pointerleave', () => {
  if (!pointerDown) {
    if (peekAwake) setPeekAwake(false);
    updateMousePassThrough(true);
  }
});

// Synthesized cute sound effects via Web Audio API (zero external audio files needed)
let audioCtx = null;
let audioIdleTimer = null;
const AUDIO_IDLE_SUSPEND_MS = 60000;

function getAudioCtx() {
  if (!audioCtx) {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (Ctx) audioCtx = new Ctx();
  }
  if (audioCtx && audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

function getSoundVolume(channel) {
  return clampNumber(cfg?.soundVolume, 0, 1, 1) * clampNumber(cfg?.[channel + 'Volume'], 0, 1, 1);
}

function scheduleAudioIdleSuspend() {
  clearTimeout(audioIdleTimer);
  audioIdleTimer = setTimeout(() => {
    audioIdleTimer = null;
    if (audioCtx && audioCtx.state === 'running') {
      audioCtx.suspend().catch(() => {});
    }
  }, AUDIO_IDLE_SUSPEND_MS);
}

function playCustomAudioFile(url, vol) {
  if (!url || vol <= 0) return false;
  try {
    const audio = new Audio(url);
    audio.volume = Math.max(0, Math.min(1, vol));
    const p = audio.play();
    if (p && typeof p.catch === 'function') p.catch(() => {});
    return true;
  } catch {
    return false;
  }
}

function playSynthPreset(preset, { isCombo = false, vol = 1 } = {}) {
  const ctx = getAudioCtx();
  if (!ctx || vol <= 0) {
    scheduleAudioIdleSuspend();
    return;
  }
  const now = ctx.currentTime;

  if (preset === 'meow') {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    const base = isCombo ? 740 : 620;
    osc.frequency.setValueAtTime(base, now);
    osc.frequency.exponentialRampToValueAtTime(base * 1.42, now + 0.09);
    osc.frequency.exponentialRampToValueAtTime(base * 0.82, now + 0.24);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.13 * vol, now + 0.025);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.26);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.28);
  } else if (preset === 'quack') {
    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(isCombo ? 1200 : 950, now);
    filter.Q.setValueAtTime(4.5, now);
    osc.frequency.setValueAtTime(isCombo ? 380 : 320, now);
    osc.frequency.exponentialRampToValueAtTime(isCombo ? 240 : 210, now + 0.14);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.16 * vol, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    osc.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.18);
  } else if (preset === 'bell') {
    const freqs = isCombo ? [1174.66, 1567.98] : [987.77, 1318.51];
    freqs.forEach((f, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      const t = now + idx * 0.07;
      osc.frequency.setValueAtTime(f, t);
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.11 * vol, t + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.28);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.3);
    });
  } else {
    // Default 'chime' (Q-bounce ding)
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    if (isCombo) {
      osc.frequency.setValueAtTime(660, now);
      osc.frequency.exponentialRampToValueAtTime(1180, now + 0.12);
    } else {
      osc.frequency.setValueAtTime(520, now);
      osc.frequency.exponentialRampToValueAtTime(840, now + 0.08);
    }
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.11 * vol, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.001, now + (isCombo ? 0.18 : 0.12));
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.2);
  }
  scheduleAudioIdleSuspend();
}

function playPokeSound(isCombo = false) {
  if (!cfg || !cfg.soundEnabled) return;
  const vol = getSoundVolume('poke');
  if (vol <= 0) return;
  const preset = cfg.pokeSoundPreset || 'chime';
  if (preset === 'custom' && cfg.resolvedCustomPokeAudio) {
    if (playCustomAudioFile(cfg.resolvedCustomPokeAudio, vol)) return;
  }
  playSynthPreset(preset === 'custom' ? 'chime' : preset, { isCombo, vol });
}

function playDoneChime() {
  if (!cfg || !cfg.soundEnabled) return;
  const ctx = getAudioCtx();
  if (!ctx) return;
  const vol = getSoundVolume('done');
  if (vol <= 0) {
    scheduleAudioIdleSuspend();
    return;
  }

  const notes = [587.33, 783.99, 1046.5]; // D5 -> G5 -> C6 cheerful sparkle chime
  const now = ctx.currentTime;
  notes.forEach((freq, i) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    const t = now + i * 0.085;
    osc.frequency.setValueAtTime(freq, t);
    gain.gain.setValueAtTime(0.001, t);
    gain.gain.linearRampToValueAtTime(0.12 * vol, t + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.32);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.35);
  });
  scheduleAudioIdleSuspend();
}

// Distinct upward synth arpeggio for quota refill (clearly separated from task-done chime)
function playRefillSound() {
  if (!cfg || !cfg.soundEnabled) return;
  const ctx = getAudioCtx();
  if (!ctx) return;
  const vol = getSoundVolume('alert');
  if (vol <= 0) {
    scheduleAudioIdleSuspend();
    return;
  }

  const notes = [523.25, 659.25, 783.99, 1318.51]; // C5 -> E5 -> G5 -> E6 bright recharge
  const now = ctx.currentTime;
  notes.forEach((freq, i) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    const t = now + i * 0.06;
    osc.frequency.setValueAtTime(freq, t);
    gain.gain.setValueAtTime(0.001, t);
    gain.gain.linearRampToValueAtTime(0.1 * vol, t + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.26);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.28);
  });
  scheduleAudioIdleSuspend();
}

// Crisp two-tone confirmation bell for wait/review alerts (clearly separated from done chime)
function playReviewAlertSound() {
  if (!cfg || !cfg.soundEnabled || cfg.reviewAlertSoundEnabled === false) return;
  const vol = getSoundVolume('alert');
  if (vol <= 0) return;
  const preset = cfg.reviewAlertSoundPreset || 'bell';
  if (preset === 'custom' && cfg.resolvedCustomAlertAudio) {
    if (playCustomAudioFile(cfg.resolvedCustomAlertAudio, vol)) return;
  }
  playSynthPreset(preset === 'custom' ? 'bell' : preset, { isCombo: true, vol });
}

function spawnParticles(symbols, count = 5) {
  const rect = mascotWrap.getBoundingClientRect();
  const isTop = stageEl.classList.contains('vert-top');
  const cx = rect.left + rect.width * 0.5;
  const cy = rect.top + rect.height * (isTop ? 0.65 : 0.35);

  for (let i = 0; i < count; i++) {
    const p = document.createElement('span');
    p.className = 'particle';
    p.textContent = symbols[Math.floor(Math.random() * symbols.length)];
    p.style.left = `${cx + (Math.random() - 0.5) * 34}px`;
    p.style.top = `${cy + (Math.random() - 0.5) * 20}px`;
    p.style.setProperty('--tx', `${(Math.random() - 0.5) * 90}px`);
    p.style.setProperty('--ty', `${(isTop ? 1 : -1) * (45 + Math.random() * 55)}px`);
    p.style.setProperty('--rot', `${(Math.random() - 0.5) * 60}deg`);
    particlesEl.appendChild(p);
    setTimeout(() => p.remove(), 900);
  }
}

let wrapAnimTimer = null;
const partAnimTimers = new WeakMap();
let starsTimer = null;

function triggerAnim(className, durationMs = 600) {
  clearTimeout(wrapAnimTimer);
  mascotWrap.classList.remove('bouncing', 'combo-wiggle', 'done-jump', 'pet-nuzzle', 'pet-stretch', 'pet-doze');
  void mascotWrap.offsetWidth;
  mascotWrap.classList.add(className);
  wrapAnimTimer = setTimeout(() => {
    mascotWrap.classList.remove(className);
    wrapAnimTimer = null;
  }, durationMs);
}

// Independent part motion helpers (only active in rigged default mode)
function triggerPartAnim(el, cls, durationMs) {
  if (!el || !cfg || cfg.enablePartAnimation === false) return;
  if (mascotRig.classList.contains('hidden')) return;
  const prev = partAnimTimers.get(el);
  if (prev) clearTimeout(prev);
  el.classList.remove('anim-wiggle', 'anim-wag', 'anim-turbo');
  void el.offsetWidth;
  el.classList.add(cls);
  partAnimTimers.set(el, setTimeout(() => {
    el.classList.remove(cls);
    partAnimTimers.delete(el);
  }, durationMs));
}

let ahogeSpinAnim = null;
function playAhogeSpin() {
  if (!partAhoge || !cfg || cfg.enablePartAnimation === false) return;
  if (mascotRig.classList.contains('hidden') || partAhoge.classList.contains('hidden')) return;
  if (ahogeSpinAnim) {
    try { ahogeSpinAnim.cancel(); } catch {}
    ahogeSpinAnim = null;
  }
  const rawTurns = cfg.ahogeTurns;
  const parsedTurns = (rawTurns === '' || rawTurns === null || rawTurns === undefined) ? 3 : Number(rawTurns);
  const turns = Number.isFinite(parsedTurns) ? Math.max(0, Math.min(20, Math.round(parsedTurns))) : 3;
  if (turns <= 0) return;
  const speed = Math.max(0.5, Math.min(12, Number(cfg.ahogeSpeed) || 2.5));
  const totalDeg = turns * 360;
  const durationMs = Math.max(360, Math.round((turns / speed) * 1000) + 180);
  // Pause CSS idle sway during spin so we can seamlessly resume from 0deg
  partAhoge.style.animation = 'none';
  ahogeSpinAnim = partAhoge.animate(
    [
      { transform: 'translateZ(0) rotate(0deg) scale(1)' },
      { transform: `translateZ(0) rotate(${totalDeg * 0.22}deg) scale(1.05)`, offset: 0.16 },
      { transform: `translateZ(0) rotate(${totalDeg * 0.86}deg) scale(1.04)`, offset: 0.72 },
      { transform: `translateZ(0) rotate(${totalDeg + 11}deg) scale(1.01)`, offset: 0.86 },
      { transform: `translateZ(0) rotate(${totalDeg - 3.5}deg) scale(1)`, offset: 0.94 },
      { transform: `translateZ(0) rotate(${totalDeg}deg) scale(1)` }
    ],
    { duration: durationMs, easing: 'cubic-bezier(0.22, 0.82, 0.32, 1)' }
  );
  ahogeSpinAnim.onfinish = () => {
    ahogeSpinAnim = null;
    // Restart CSS keyframe cleanly from 0% (0deg) for a seamless handoff
    partAhoge.style.animation = '';
  };
  ahogeSpinAnim.oncancel = () => {
    partAhoge.style.animation = '';
  };
}
function playAhogeWiggle() { triggerPartAnim(partAhoge, 'anim-wiggle', 700); }
function playTailWag() { triggerPartAnim(partTail, 'anim-wag', 950); }
function playTailTurbo() { triggerPartAnim(partTail, 'anim-turbo', 1400); }
function flashStars(ms = 2600) {
  clearTimeout(starsTimer);
  mascotWrap.classList.add('show-stars');
  starsTimer = setTimeout(() => {
    mascotWrap.classList.remove('show-stars');
    starsTimer = null;
  }, ms);
}

// Occasional lively idle micro-motions (skipped when hidden to save CPU/GPU)
setInterval(() => {
  if (!cfg || !cfg.idleMotion || pointerDown || isDoneMode || currentMascotState !== 'idle' ||
      errorSealState.active || bubbleHovering || Date.now() - lastInteractionTs < 6000) return;
  if (document.hidden || stageEl.classList.contains('stage-hidden')) return;
  const roll = Math.random();
  if (roll < 0.13) {
    triggerAnim('pet-stretch', 1800);
  } else if (roll < 0.26) {
    triggerAnim('pet-doze', 2600);
  } else if (roll < 0.6) {
    playAhogeWiggle();
  } else {
    playTailWag();
  }
}, 7500);

function applyConfig(nextCfg) {
  cfg = nextCfg;
  resetTilt();
  const size = Math.max(50, Math.min(500, Number(cfg.size) || 120));
  const opacity = clampNumber(cfg.opacity, 0.35, 1, 1);
  const bubbleScale = clampNumber(cfg.bubbleScale, 0.65, 1.6, 1);
  const bubbleFontScale = clampNumber(cfg.bubbleFontScale, 0.75, 1.6, 1);
  const rootStyle = document.documentElement.style;
  rootStyle.setProperty('--mascot-size', `${size}px`);
  rootStyle.setProperty('--mascot-opacity', String(opacity));
  rootStyle.setProperty('--bubble-scale', String(bubbleScale));
  rootStyle.setProperty('--bubble-font-scale', String(bubbleFontScale));
  stageEl.classList.toggle('no-transition', cfg.enableModeTransition === false);
  stageEl.classList.toggle('part-anim-disabled', cfg.enablePartAnimation === false);
  if (cfg.cachedQuota && cfg.cachedQuota.ok) {
    quotaState.data = cfg.cachedQuota;
    if (isQuotaMode) renderQuotaBubble();
  }
  if (cfg.quotaState) {
    quotaState.turnHistory = Array.isArray(cfg.quotaState.turnHistory) ? cfg.quotaState.turnHistory : [];
    if (cfg.quotaState.contextInfo) quotaState.contextInfo = cfg.quotaState.contextInfo;
    if (isQuotaMode) renderQuotaBubble();
  }
  if (cfg.resolvedSealImage) {
    inspectSealImageKind(cfg.resolvedSealImage);
  }
  if (cfg.currentErrorSeal && cfg.currentErrorSeal.active !== errorSealState.active) {
    setErrorSeal(cfg.currentErrorSeal.active, cfg.currentErrorSeal.message);
  } else if (errorSealState.active) {
    const nextSealSrc = cfg.resolvedSealImage || DEFAULT_SEAL_SVG;
    if (mascotSeal.src !== nextSealSrc) mascotSeal.src = nextSealSrc;
  }
  if (cfg.side) stageEl.classList.toggle('side-left', cfg.side === 'left');
  if (cfg.vert) stageEl.classList.toggle('vert-top', cfg.vert === 'top');
  updateMascotImage(false);
}

function getCustomModeConfig(modeKey) {
  if (!cfg || !Array.isArray(cfg.customModes)) return null;
  return cfg.customModes.find((m) => m.modeKey === modeKey && m.enabled !== false) || null;
}

function getEffectiveVisualMode() {
  if (isDoneMode) return 'done';
  return currentMascotState || 'idle';
}

function triggerModeTransitionPop(style = 'pop') {
  if (!cfg || cfg.enableModeTransition === false || style === 'none' || style === 'fade') return;
  clearTimeout(modeAnimTimer);
  mascotAnim.classList.remove('trans-pop', 'trans-bounce');
  void mascotAnim.offsetWidth;
  const cls = style === 'bounce' ? 'trans-bounce' : 'trans-pop';
  mascotAnim.classList.add(cls);
  modeAnimTimer = setTimeout(() => {
    mascotAnim.classList.remove(cls);
    modeAnimTimer = null;
  }, style === 'bounce' ? 380 : 300);
}

function crossFadeLayerTo(src) {
  const token = ++layerLoadToken;
  if (!src) return;
  if (activeLayerSrc === src) {
    const cur = activeLayerKey === 'a' ? mascotLayerA : mascotLayerB;
    if (!cur.classList.contains('active')) cur.classList.add('active');
    return;
  }
  const nextKey = activeLayerKey === 'a' ? 'b' : 'a';
  const nextEl = nextKey === 'a' ? mascotLayerA : mascotLayerB;
  const prevEl = activeLayerKey === 'a' ? mascotLayerA : mascotLayerB;

  const commit = () => {
    if (token !== layerLoadToken) return;
    nextEl.src = src;
    nextEl.classList.add('active');
    prevEl.classList.remove('active');
    activeLayerKey = nextKey;
    activeLayerSrc = src;
  };

  const pre = new Image();
  pre.onload = commit;
  pre.onerror = () => {
    if (token !== layerLoadToken) return;
    if (cfg.fallbackImage && src !== cfg.fallbackImage) crossFadeLayerTo(cfg.fallbackImage);
  };
  pre.src = src;
}

function applyPartImg(el, src) {
  if (!el) return;
  if (src) {
    if (el.src !== src) el.src = src;
    el.classList.remove('hidden');
  } else {
    el.removeAttribute('src');
    el.classList.add('hidden');
  }
}

let sealImageMode = 'portrait'; // 'portrait' | 'sticker'
let lastCheckedSealSrc = '';

function inspectSealImageKind(src) {
  if (!src || src === lastCheckedSealSrc) return;
  lastCheckedSealSrc = src;
  const probe = new Image();
  probe.onload = () => {
    const w = probe.naturalWidth || 0;
    const h = probe.naturalHeight || 0;
    // Detect small/wide horizontal mouth-seal sticker vs full-body character portrait
    const isSticker = (w > 0 && h > 0) && ((w > h * 1.35) || (Math.max(w, h) <= 256 && w >= h));
    const nextKind = isSticker ? 'sticker' : 'portrait';
    if (nextKind !== sealImageMode) {
      sealImageMode = nextKind;
      if (errorSealState.active) {
        setErrorSeal(true, errorSealState.message);
      }
    }
  };
  probe.src = src;
}

function resolveModeRigParts(mode) {
  const map = cfg?.modeParts || {};
  // Respect user-uploaded single images and convention user-assets/mascot-*.png files
  if (mode === 'idle' && cfg.idleImage) return null;
  if (mode === 'done' && (cfg.doneImage || cfg.hasUserDoneImage)) return null;
  if (mode === 'reading' && (cfg.readingImage || cfg.hasUserReadingImage)) return null;
  if (mode === 'drawing' && (cfg.drawingImage || cfg.hasUserDrawingImage)) return null;
  if (mode === 'error' && (cfg.sealImage || cfg.hasUserSealImage) && sealImageMode === 'portrait') return null;
  if (map[mode] && map[mode].body) return map[mode];
  if (mode === 'error') return null;
  if ((mode === 'idle' || mode === 'wait' || (mode === 'done' && !cfg.doneImage && !cfg.hasUserDoneImage)) && !cfg.idleImage && map.idle && map.idle.body) {
    return map.idle;
  }
  return null;
}

function updateMascotImage(animate = false, transitionStyle = 'pop') {
  if (!cfg) return;
  const mode = getEffectiveVisualMode();
  const isStickerSeal = errorSealState.active && (!cfg.resolvedSealImage || sealImageMode === 'sticker');
  const dataMode = (errorSealState.active && !isStickerSeal) ? 'error' : mode;
  mascotAnim.dataset.mode = dataMode;
  const customMode = getCustomModeConfig(mode);

  const activeParts = resolveModeRigParts(dataMode);
  let modeImageSrc = '';
  if (errorSealState.active && cfg.resolvedSealImage && sealImageMode === 'portrait') {
    modeImageSrc = cfg.resolvedSealImage;
  } else if (mode === 'done' && (cfg.doneImage || cfg.hasUserDoneImage)) {
    modeImageSrc = cfg.resolvedDoneImage;
  } else if (mode === 'reading' && cfg.resolvedReadingImage) {
    modeImageSrc = cfg.resolvedReadingImage;
  } else if (mode === 'drawing' && cfg.resolvedDrawingImage) {
    modeImageSrc = cfg.resolvedDrawingImage;
  } else if (customMode && customMode.resolvedImage) {
    modeImageSrc = customMode.resolvedImage;
  }

  // Dedicated mode parts take priority; otherwise degrade cleanly to single-image cross-fade layer
  const useRig = !!(activeParts && (activeParts !== cfg.modeParts?.idle || !modeImageSrc));
  if (useRig) {
    ++layerLoadToken;
    mascotRig.classList.remove('hidden');
    mascotLayers.classList.add('hidden');
    applyPartImg(partTail, activeParts.tail);
    applyPartImg(partBody, activeParts.body);
    applyPartImg(partEarL, activeParts.earL);
    applyPartImg(partEarR, activeParts.earR);
    applyPartImg(partAhoge, activeParts.ahoge);
    applyPartImg(partStars, activeParts.doneStars);
  } else {
    mascotRig.classList.add('hidden');
    mascotLayers.classList.remove('hidden');
    const src = modeImageSrc || (mode === 'done' ? (cfg.resolvedDoneImage || cfg.resolvedIdleImage) : cfg.resolvedIdleImage);
    crossFadeLayerTo(src);
  }
  scheduleHitMaskRebuild(50);

  mascotWrap.classList.toggle('mode-done', mode === 'done');
  mascotWrap.classList.toggle('mode-reading', mode === 'reading');
  mascotWrap.classList.toggle('mode-drawing', mode === 'drawing');
  mascotWrap.classList.toggle('mode-wait', mode === 'wait');
  mascotWrap.classList.toggle('mode-custom', !!customMode);

  let pillText = '';
  if (mode === 'reading') pillText = '📖 阅读思考中';
  else if (mode === 'drawing') pillText = '🎨 绘制中';
  else if (mode === 'wait') pillText = '⏳ 等待确认';
  else if (customMode) pillText = `✦ ${customMode.label}`;

  if (pillText) {
    mascotStatePill.textContent = pillText;
    mascotStatePill.classList.remove('hidden');
  } else {
    mascotStatePill.textContent = '';
    mascotStatePill.classList.add('hidden');
  }

  if (animate) {
    triggerModeTransitionPop(transitionStyle);
  }
}

function setErrorSeal(active, message = '') {
  const shouldShow = !!(active && cfg && cfg.enableErrorSeal !== false);
  errorSealState = {
    active: shouldShow,
    message: shouldShow ? String(message || '网络好像断掉了喵...') : ''
  };
  clearTimeout(sealExitTimer);

  if (cfg?.resolvedSealImage) {
    inspectSealImageKind(cfg.resolvedSealImage);
  }

  // Full-character seal portrait switches via cross-fade / error rig;
  // Horizontal mouth-seal stickers overlay cleanly on #mascot-seal without hiding the catgirl.
  if (cfg?.resolvedSealImage && sealImageMode === 'portrait') {
    mascotSeal.classList.add('hidden');
    mascotSeal.classList.remove('seal-enter', 'seal-exit');
    updateMascotImage(true, 'pop');
    return;
  }

  updateMascotImage(false);
  if (shouldShow) {
    const src = (cfg?.resolvedSealImage && sealImageMode === 'sticker') ? cfg.resolvedSealImage : DEFAULT_SEAL_SVG;
    if (mascotSeal.src !== src) mascotSeal.src = src;
    mascotSeal.classList.remove('hidden', 'seal-exit');
    if (cfg && cfg.enableModeTransition !== false) {
      mascotSeal.classList.remove('seal-enter');
      void mascotSeal.offsetWidth;
      mascotSeal.classList.add('seal-enter');
    }
  } else if (!mascotSeal.classList.contains('hidden')) {
    if (cfg && cfg.enableModeTransition !== false) {
      mascotSeal.classList.remove('seal-enter');
      mascotSeal.classList.add('seal-exit');
      sealExitTimer = setTimeout(() => {
        mascotSeal.classList.add('hidden');
        mascotSeal.classList.remove('seal-exit');
        sealExitTimer = null;
      }, 210);
    } else {
      mascotSeal.classList.add('hidden');
      mascotSeal.classList.remove('seal-enter', 'seal-exit');
    }
  }
}

function applyStateTransitionNow(payload = {}) {
  const mode = String(payload.mode || 'idle').toLowerCase();
  const prevMode = currentMascotState;
  currentMascotState = mode;
  resumeAfterDone = null;
  resetTilt();
  stateEnteredAt = Date.now();

  const customMode = getCustomModeConfig(mode);
  if (mode === 'reading' || mode === 'drawing') {
    currentModeMinDurationMs = 1500;
  } else if (customMode) {
    currentModeMinDurationMs = clampNumber(customMode.minDurationMs, 0, 30000, 1500);
  } else {
    currentModeMinDurationMs = 0;
  }

  if (mode !== 'done' && isDoneMode) {
    // Switching away from done cleanly without re-firing done effects, and dismiss stale done toast bubble
    clearTimeout(doneRevertTimer);
    doneRevertTimer = null;
    doneRevertRemainingMs = null;
    isDoneMode = false;
    if (bubbleEl.classList.contains('done-style') && !isQuotaMode) {
      hideBubble();
    }
  }

  const transitionStyle = customMode ? (customMode.transition || 'pop') : (mode === 'done' ? 'bounce' : 'pop');
  updateMascotImage(prevMode !== mode, transitionStyle);

  if (mode === 'wait' && cfg && cfg.reviewAlertEnabled !== false) {
    showWaitAlertBubble(payload);
  } else if (prevMode === 'wait' && isWaitAlertBubble) {
    // Recovery from wait clears wait alert bubble without triggering task-done or done chime
    hideBubble();
  }
}

function handleStateChanged(payload = {}) {
  const targetMode = String(payload.mode || 'idle').toLowerCase();
  // Urgent states (wait/done) bypass minDurationMs immediately
  const urgent = targetMode === 'wait' || targetMode === 'done';
  const elapsed = Date.now() - stateEnteredAt;
  const remain = urgent ? 0 : Math.max(0, currentModeMinDurationMs - elapsed);

  if (remain > 0 && targetMode !== currentMascotState) {
    pendingStatePayload = payload;
    if (!stateQueueTimer) {
      stateQueueTimer = setTimeout(() => {
        stateQueueTimer = null;
        const next = pendingStatePayload;
        pendingStatePayload = null;
        if (next) applyStateTransitionNow(next);
      }, remain);
    }
    return;
  }

  if (stateQueueTimer) {
    clearTimeout(stateQueueTimer);
    stateQueueTimer = null;
    pendingStatePayload = null;
  }
  applyStateTransitionNow(payload);
}

function showWaitAlertBubble(payload = {}) {
  clearTimeout(waitAlertTimer);
  clearBubbleAutoHide();
  isQuotaMode = false;
  isWaitAlertBubble = true;
  activeDoneTurnId = null;

  bubbleQuota.classList.add('hidden');
  bubbleQuota.innerHTML = '';
  bubbleText.classList.remove('hidden');

  bubbleEl.classList.remove('hidden', 'done-style', 'quota-style', 'renewal-style', 'low-quota-style', 'interactive');
  bubbleEl.classList.add('wait-alert-style');
  bubbleEl.style.animation = 'none';
  void bubbleEl.offsetWidth;
  bubbleEl.style.animation = '';

  const waitMap = {
    permission: '权限/命令待确认',
    review: '审查需求待确认',
    question: '提问等待主人回答'
  };
  const waitLabel = waitMap[String(payload.waitType || '').toLowerCase()] || '待确认';
  const proj = payload.project ? `【${payload.project}】` : '【当前任务】';

  bubbleBadge.textContent = '⏳ 等待主人确认';
  bubbleBadge.classList.remove('hidden');
  bubbleText.textContent = `${proj}请求主人确认啦！`;
  bubbleImg.removeAttribute('src');
  bubbleImg.classList.add('hidden');
  bubbleSub.textContent = payload.summary ? `${waitLabel} · ${payload.summary}` : waitLabel;
  bubbleSub.classList.remove('hidden');

  playReviewAlertSound();
  playAhogeWiggle();
  spawnParticles(['⏳', '✨', '🐾'], 5);

  // Fixed 4s auto-hide independent of regular bubbleDuration and hover-pause; mascot keeps .mode-wait
  waitAlertTimer = setTimeout(() => {
    waitAlertTimer = null;
    if (isWaitAlertBubble) {
      isWaitAlertBubble = false;
      bubbleEl.classList.add('hidden');
      bubbleEl.classList.remove('wait-alert-style');
      bubbleEl.classList.add('interactive');
    }
  }, 4000);
}

function clearBubbleAutoHide() {
  if (bubbleTimer !== null) {
    clearTimeout(bubbleTimer);
    bubbleTimer = null;
  }
  bubbleRemainingMs = null;
  bubbleTimerStartedAt = 0;
}

function startBubbleAutoHide(ms) {
  if (bubbleTimer !== null) {
    clearTimeout(bubbleTimer);
    bubbleTimer = null;
  }
  bubbleRemainingMs = ms;
  if (!(ms > 0) || bubbleHovering) return;
  bubbleTimerStartedAt = Date.now();
  bubbleTimer = setTimeout(() => {
    bubbleTimer = null;
    bubbleRemainingMs = null;
    bubbleTimerStartedAt = 0;
    hideBubble();
  }, ms);
}

function pauseBubbleAutoHide() {
  if (bubbleTimer === null) return;
  clearTimeout(bubbleTimer);
  bubbleTimer = null;
  if (bubbleRemainingMs !== null) {
    bubbleRemainingMs = Math.max(0, bubbleRemainingMs - (Date.now() - bubbleTimerStartedAt));
  }
}

function resumeBubbleAutoHide() {
  if (bubbleHovering || bubbleTimer !== null) return;
  if (bubbleRemainingMs === null) return;
  if (bubbleRemainingMs <= 0) {
    bubbleRemainingMs = null;
    hideBubble();
    return;
  }
  bubbleTimerStartedAt = Date.now();
  bubbleTimer = setTimeout(() => {
    bubbleTimer = null;
    bubbleRemainingMs = null;
    bubbleTimerStartedAt = 0;
    hideBubble();
  }, bubbleRemainingMs);
}

function showBubble({ text = '', image = '', sub = '', badge = '', isDone = false, variant = '', durationSec = null, turnId = null }) {
  clearTimeout(waitAlertTimer);
  waitAlertTimer = null;
  isWaitAlertBubble = false;
  clearBubbleAutoHide();
  isQuotaMode = false;
  activeDoneTurnId = turnId;
  activeDoneBaseSub = sub || '';
  bubbleQuota.classList.add('hidden');
  bubbleQuota.innerHTML = '';
  bubbleText.classList.remove('hidden');

  bubbleEl.classList.remove('hidden', 'done-style', 'quota-style', 'renewal-style', 'wait-alert-style', 'low-quota-style');
  bubbleEl.classList.add('interactive');
  // Re-trigger pop animation
  bubbleEl.style.animation = 'none';
  void bubbleEl.offsetWidth;
  bubbleEl.style.animation = '';

  if (variant === 'renewal') {
    bubbleEl.classList.add('renewal-style');
    bubbleBadge.textContent = badge || '💗 悄悄提醒主人';
    bubbleBadge.classList.remove('hidden');
  } else if (variant === 'low-quota') {
    bubbleEl.classList.add('low-quota-style');
    bubbleBadge.textContent = badge || '⚠️ 额度预警';
    bubbleBadge.classList.remove('hidden');
  } else if (isDone) {
    bubbleEl.classList.add('done-style');
    bubbleBadge.textContent = badge || '✨ 任务完成';
    bubbleBadge.classList.remove('hidden');
  } else if (badge) {
    bubbleBadge.textContent = badge;
    bubbleBadge.classList.remove('hidden');
  } else {
    bubbleBadge.classList.add('hidden');
  }

  bubbleText.textContent = formatBubbleText(text || '');
  if (image) {
    bubbleImg.src = image;
    bubbleImg.classList.remove('hidden');
  } else {
    bubbleImg.removeAttribute('src');
    bubbleImg.classList.add('hidden');
  }

  if (sub) {
    bubbleSub.textContent = sub;
    bubbleSub.classList.remove('hidden');
  } else {
    bubbleSub.textContent = '';
    bubbleSub.classList.add('hidden');
  }

  const rawDuration = durationSec ?? cfg?.bubbleDuration ?? 4.8;
  const parsedDuration = (rawDuration === '' || rawDuration === null || rawDuration === undefined) ? NaN : Number(rawDuration);
  const duration = Number.isFinite(parsedDuration)
    ? (parsedDuration === 0 ? 0 : Math.max(1.5, Math.min(60, parsedDuration)))
    : 4.8;
  if (duration > 0) {
    startBubbleAutoHide(duration * 1000);
  }
}

function hideBubble() {
  clearTimeout(waitAlertTimer);
  waitAlertTimer = null;
  isWaitAlertBubble = false;
  clearBubbleAutoHide();
  bubbleHovering = false;
  isQuotaMode = false;
  activeDoneTurnId = null;
  bubbleEl.classList.add('hidden');
  bubbleEl.classList.remove('quota-style', 'renewal-style', 'wait-alert-style', 'low-quota-style');
  bubbleEl.classList.add('interactive');
  if (isDoneMode) {
    exitDoneMode();
  }
}

function formatResetCountdown(isoStr, isWeekly = false) {
  if (!isoStr) return '未知';
  const targetMs = Date.parse(isoStr);
  if (Number.isNaN(targetMs)) return '未知';
  const diffMs = targetMs - Date.now();
  if (diffMs <= 0) return '即将重置';
  const totalMin = Math.ceil(diffMs / 60000);
  const days = Math.floor(totalMin / 1440);
  const hours = Math.floor((totalMin % 1440) / 60);
  const mins = totalMin % 60;
  if (isWeekly) {
    const dt = new Date(targetMs);
    const weekNames = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
    const hh = String(dt.getHours()).padStart(2, '0');
    const mm = String(dt.getMinutes()).padStart(2, '0');
    if (days >= 1) return `${weekNames[dt.getDay()]} ${hh}:${mm} 重置`;
    return `${hours}h${mins}m 后重置`;
  }
  if (hours >= 1) return `${hours}h ${mins}m 后重置`;
  return `${mins}m 后重置`;
}

function formatBubbleText(raw) {
  const text = raw === null || raw === undefined ? '' : String(raw);
  if (!text) return '';
  const now = new Date();
  const timeStr = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  const groups = quotaState.data?.groups || [];
  const groupIndex = Math.max(0, Math.min(groups.length - 1, Number(quotaState.activeIndex) || 0));
  const group = groups.length ? groups[groupIndex] : null;
  const formatPercent = (bucket) => {
    if (!bucket) return '--';
    const p = Number(bucket.percent);
    return Number.isFinite(p) ? `${Math.round(p)}%` : '--';
  };
  const formatReset = (bucket, isWeekly) => {
    if (!bucket || !bucket.resetTime) return '--';
    return formatResetCountdown(bucket.resetTime, isWeekly);
  };
  const tokens = {
    '{5h}': formatPercent(group?.fiveHour),
    '{weekly}': formatPercent(group?.weekly),
    '{5h_reset}': formatReset(group?.fiveHour, false),
    '{weekly_reset}': formatReset(group?.weekly, true),
    '{time}': timeStr
  };
  return text.replace(/\{(5h_reset|weekly_reset|5h|weekly|time)\}/g, (m) => tokens[m] ?? '--');
}

function scheduleQuotaAutoHide(ms = 22000) {
  if (!isQuotaMode) return;
  startBubbleAutoHide(ms);
}

function formatTurnDeltaText(d) {
  if (!d) return '';
  const parts = [];
  if (d.reset5h) {
    parts.push('5h 已重置');
  } else if (Number.isFinite(d.delta5h) && d.delta5h !== 0) {
    parts.push(`5h ${d.delta5h > 0 ? '+' : ''}${d.delta5h}%`);
  }
  if (d.resetWeekly) {
    parts.push('周 已重置');
  } else if (Number.isFinite(d.deltaWeekly) && d.deltaWeekly !== 0) {
    parts.push(`周 ${d.deltaWeekly > 0 ? '+' : ''}${d.deltaWeekly}%`);
  }
  return parts.length ? `${d.modelGroup || ''} ${parts.join(' · ')}`.trim() : '';
}

function renderQuotaBubble() {
  if (!isQuotaMode) return;
  bubbleQuota.innerHTML = '';

  // Top compact view switcher: 实时额度 | 回合历史 + actions
  const topBar = document.createElement('div');
  topBar.className = 'quota-header';
  topBar.style.marginBottom = '6px';

  const viewTabs = document.createElement('div');
  viewTabs.className = 'quota-view-tabs';
  viewTabs.style.marginBottom = '0';

  const liveTab = document.createElement('span');
  liveTab.className = 'tab' + (quotaState.activeView !== 'history' ? ' active' : '');
  liveTab.dataset.tab = 'live';
  liveTab.textContent = '实时额度';
  liveTab.addEventListener('click', (e) => {
    e.stopPropagation();
    quotaState.activeView = 'live';
    quotaState.clearConfirming = false;
    renderQuotaBubble();
    scheduleQuotaAutoHide();
  });

  const histTab = document.createElement('span');
  histTab.className = 'tab' + (quotaState.activeView === 'history' ? ' active' : '');
  histTab.dataset.tab = 'history';
  histTab.textContent = '回合历史';
  histTab.addEventListener('click', (e) => {
    e.stopPropagation();
    quotaState.activeView = 'history';
    quotaState.clearConfirming = false;
    renderQuotaBubble();
    scheduleQuotaAutoHide();
  });

  viewTabs.appendChild(liveTab);
  viewTabs.appendChild(histTab);
  topBar.appendChild(viewTabs);

  const actions = document.createElement('div');
  actions.className = 'quota-actions';

  const refreshBtn = document.createElement('button');
  refreshBtn.type = 'button';
  refreshBtn.className = 'quota-icon-btn';
  refreshBtn.title = '立即刷新';
  refreshBtn.textContent = quotaState.loading ? '…' : '↻';
  refreshBtn.disabled = quotaState.loading;
  refreshBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    refreshQuotaNow();
  });
  actions.appendChild(refreshBtn);

  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'quota-icon-btn';
  closeBtn.title = '关闭';
  closeBtn.textContent = '✕';
  closeBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    hideBubble();
  });
  actions.appendChild(closeBtn);

  topBar.appendChild(actions);
  bubbleQuota.appendChild(topBar);

  // History view
  if (quotaState.activeView === 'history') {
    const items = (quotaState.turnHistory || []).slice(0, 20);
    if (!items.length) {
      const empty = document.createElement('div');
      empty.className = 'quota-msg';
      empty.textContent = '还没有记录到回合消耗历史喵～完成一轮对话后会自动记录！';
      bubbleQuota.appendChild(empty);
    } else {
      const listEl = document.createElement('div');
      listEl.className = 'quota-history-list';
      items.forEach((h) => {
        const row = document.createElement('div');
        row.className = 'quota-history-item';

        const dt = new Date(h.ts || Date.now());
        const timeStr = `${String(dt.getHours()).padStart(2, '0')}:${String(dt.getMinutes()).padStart(2, '0')}`;
        const left = document.createElement('span');
        left.className = 'quota-history-left';
        left.textContent = `[${timeStr}] ${h.modelGroup || 'Models'}${h.project ? ` · ${h.project}` : ''}`;

        const right = document.createElement('span');
        const hasReset = !!(h.reset5h || h.resetWeekly);
        let deltaStr = '0%';
        if (hasReset) {
          deltaStr = '已重置';
        } else {
          const p = [];
          if (Number.isFinite(h.delta5h) && h.delta5h !== 0) p.push(`5h ${h.delta5h > 0 ? '+' : ''}${h.delta5h}%`);
          if (Number.isFinite(h.deltaWeekly) && h.deltaWeekly !== 0) p.push(`周 ${h.deltaWeekly > 0 ? '+' : ''}${h.deltaWeekly}%`);
          deltaStr = p.length ? p.join(' / ') : '无变化';
        }
        right.className = 'quota-history-delta' + (hasReset ? ' reset' : (deltaStr.includes('-') ? ' neg' : ''));
        right.textContent = deltaStr;

        row.appendChild(left);
        row.appendChild(right);
        listEl.appendChild(row);
      });
      bubbleQuota.appendChild(listEl);
    }

    const foot = document.createElement('div');
    foot.className = 'quota-foot';
    const countSpan = document.createElement('span');
    countSpan.textContent = `最近 ${items.length} 条记录`;
    foot.appendChild(countSpan);

    const clearBtn = document.createElement('button');
    clearBtn.type = 'button';
    clearBtn.className = 'quota-clear-btn' + (quotaState.clearConfirming ? ' confirming' : '');
    clearBtn.textContent = quotaState.clearConfirming ? '再次点击确认清空' : '清空历史';
    clearBtn.disabled = !items.length;
    clearBtn.addEventListener('click', async (e) => {
      e.stopPropagation();
      if (!quotaState.clearConfirming) {
        quotaState.clearConfirming = true;
        renderQuotaBubble();
        clearTimeout(clearConfirmTimer);
        clearConfirmTimer = setTimeout(() => {
          quotaState.clearConfirming = false;
          if (isQuotaMode && quotaState.activeView === 'history') renderQuotaBubble();
        }, 3500);
        return;
      }
      clearTimeout(clearConfirmTimer);
      quotaState.clearConfirming = false;
      const updated = await window.nekoAPI.clearQuotaHistory();
      if (updated) quotaState.turnHistory = updated.turnHistory || [];
      renderQuotaBubble();
      scheduleQuotaAutoHide();
    });
    foot.appendChild(clearBtn);
    bubbleQuota.appendChild(foot);
    return;
  }

  // Live quota view
  const groups = quotaState.data?.groups || [];
  if (quotaState.activeIndex >= groups.length) quotaState.activeIndex = 0;

  if (groups.length) {
    const tabsWrap = document.createElement('div');
    tabsWrap.className = 'quota-tabs';
    tabsWrap.style.marginBottom = '7px';
    const lowThresh = Math.max(5, Math.min(50, Number(cfg?.lowQuotaThreshold) || 15));
    groups.forEach((g, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'quota-tab' + (idx === quotaState.activeIndex ? ' active' : '');
      btn.textContent = g.shortName || g.name;
      const isLow = (g.fiveHour && g.fiveHour.percent < lowThresh) || (g.weekly && g.weekly.percent < lowThresh);
      if (isLow) {
        const dot = document.createElement('span');
        dot.className = 'quota-low-dot';
        btn.appendChild(dot);
      }
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        quotaState.activeIndex = idx;
        renderQuotaBubble();
        scheduleQuotaAutoHide();
      });
      tabsWrap.appendChild(btn);
    });
    bubbleQuota.appendChild(tabsWrap);
  }

  if (!groups.length) {
    const msg = document.createElement('div');
    msg.className = 'quota-msg';
    msg.textContent = quotaState.loading
      ? '正在向反重力查询实时额度喵…'
      : (quotaState.error || '暂时没有额度数据，点右上角 ↻ 重试喵～');
    bubbleQuota.appendChild(msg);
    return;
  }

  const activeGroup = groups[quotaState.activeIndex];
  const titleEl = document.createElement('div');
  titleEl.className = 'quota-group-title';
  titleEl.textContent = activeGroup.name;
  bubbleQuota.appendChild(titleEl);

  const lowThresh = Math.max(5, Math.min(50, Number(cfg?.lowQuotaThreshold) || 15));
  const addBarRow = (label, bucket, isWeekly) => {
    if (!bucket) return;
    const pct = Math.max(0, Math.min(100, Number(bucket.percent) || 0));
    const levelClass = pct < lowThresh ? 'low' : (pct < 40 ? 'mid' : '');

    const row = document.createElement('div');
    row.className = 'quota-row';

    const head = document.createElement('div');
    head.className = 'quota-row-head';

    const lbl = document.createElement('span');
    lbl.className = 'quota-row-label';
    lbl.textContent = `${label} · ${formatResetCountdown(bucket.resetTime, isWeekly)}`;
    head.appendChild(lbl);

    const pctEl = document.createElement('span');
    pctEl.className = `quota-row-pct ${levelClass}`.trim();
    pctEl.textContent = `${pct}%`;
    head.appendChild(pctEl);

    const track = document.createElement('div');
    track.className = 'quota-bar-track';

    const fill = document.createElement('div');
    fill.className = `quota-bar-fill ${levelClass}`.trim();
    fill.style.width = `${pct}%`;
    track.appendChild(fill);

    row.appendChild(head);
    row.appendChild(track);
    bubbleQuota.appendChild(row);
  };

  addBarRow('5小时额度', activeGroup.fiveHour, false);
  addBarRow('每周额度', activeGroup.weekly, true);

  // Context usage row (honest '--' when no read-only source available)
  const ctxRow = document.createElement('div');
  ctxRow.className = 'quota-context-row';
  const ctxLabel = document.createElement('span');
  ctxLabel.textContent = '上下文占用';
  const ctxVal = document.createElement('span');
  ctxVal.style.fontWeight = '700';
  if (quotaState.contextInfo && quotaState.contextInfo.used) {
    ctxVal.textContent = quotaState.contextInfo.pct !== null
      ? `${quotaState.contextInfo.used} (${quotaState.contextInfo.pct}%)`
      : quotaState.contextInfo.used;
  } else {
    ctxVal.textContent = '--';
  }
  ctxRow.appendChild(ctxLabel);
  ctxRow.appendChild(ctxVal);
  bubbleQuota.appendChild(ctxRow);

  const foot = document.createElement('div');
  foot.className = 'quota-foot';
  const leftFoot = document.createElement('span');
  if (quotaState.loading) {
    leftFoot.textContent = '正在刷新最新额度…';
  } else if (quotaState.error) {
    leftFoot.textContent = '刷新失败，展示上次缓存';
  } else if (quotaState.data?.fetchedAt) {
    const t = new Date(quotaState.data.fetchedAt);
    leftFoot.textContent = `更新于 ${String(t.getHours()).padStart(2, '0')}:${String(t.getMinutes()).padStart(2, '0')}`;
  }
  const rightFoot = document.createElement('span');
  rightFoot.textContent = groups.length > 1 ? '滚轮切换分组' : '实时配额';
  foot.appendChild(leftFoot);
  foot.appendChild(rightFoot);
  bubbleQuota.appendChild(foot);
}

async function refreshQuotaNow() {
  quotaState.loading = true;
  quotaState.error = '';
  if (isQuotaMode) renderQuotaBubble();
  try {
    const res = await window.nekoAPI.fetchQuota();
    if (res && res.ok) {
      quotaState.data = res;
      quotaState.error = '';
    } else {
      quotaState.error = res?.message || '查询额度失败喵～';
    }
  } catch {
    quotaState.error = '查询额度出现异常喵～';
  } finally {
    quotaState.loading = false;
    // Fix #3: never touch regular bubble auto-hide timer if user switched away from quota card
    if (isQuotaMode) {
      renderQuotaBubble();
      scheduleQuotaAutoHide();
    }
  }
}

function openQuotaBubble({ cached = null, refreshing = true } = {}) {
  clearTimeout(waitAlertTimer);
  waitAlertTimer = null;
  isWaitAlertBubble = false;
  clearBubbleAutoHide();
  if (isDoneMode) exitDoneMode();
  isQuotaMode = true;
  activeDoneTurnId = null;
  quotaState.clearConfirming = false;
  if (cached && cached.ok) {
    quotaState.data = cached;
  }
  quotaState.error = '';

  bubbleEl.classList.remove('hidden', 'done-style', 'renewal-style', 'wait-alert-style', 'low-quota-style');
  bubbleEl.classList.add('quota-style', 'interactive');
  bubbleEl.style.animation = 'none';
  void bubbleEl.offsetWidth;
  bubbleEl.style.animation = '';

  bubbleBadge.classList.add('hidden');
  bubbleText.classList.add('hidden');
  bubbleImg.classList.add('hidden');
  bubbleSub.classList.add('hidden');
  bubbleQuota.classList.remove('hidden');

  playTailWag();
  playPokeSound(false);
  renderQuotaBubble();
  scheduleQuotaAutoHide();

  window.nekoAPI.getQuotaState().then((st) => {
    if (st) {
      quotaState.turnHistory = Array.isArray(st.turnHistory) ? st.turnHistory : [];
      if (st.contextInfo) quotaState.contextInfo = st.contextInfo;
      if (isQuotaMode) renderQuotaBubble();
    }
  }).catch(() => {});

  if (refreshing) {
    refreshQuotaNow();
  }
}

function handleQuotaRefill(data = {}) {
  const refills = Array.isArray(data.refills) ? data.refills : [];
  if (!refills.length) return;
  const hasWeekly = refills.some((r) => r.window === 'weekly');

  triggerAnim('done-jump', 820);
  playAhogeSpin();
  playTailTurbo();
  flashStars(3200);
  playRefillSound();
  spawnParticles(['⚡', '✨', '🌟', '🎉', '💗'], 10);

  const weeklyLines = [
    '叮咚！魔法池彻底回满啦～本喵的呆毛已经转成螺旋桨，随时陪主人火力全开喵✨',
    '好耶！！能量满血复活啦！(扑进怀里蹭蹭) 主人今天想让本喵帮你写什么大宝贝呀喵⚡',
    '彩蛋播报：蓝条拉满啦喵～本喵顺便往里面偷偷加了双倍好运气，冲呀！(∠・ω< )⌒★'
  ];
  const fiveHourLines = [
    '咻咻～短程能量又补满啦！本喵元气回归，继续贴在主人身边干活喵⚡',
    '能量槽滴答回血完毕！主人刚刚歇了一会儿吗？现在可以继续爽玩啦喵✨'
  ];
  const pool = hasWeekly ? weeklyLines : fiveHourLines;
  const text = pool[Math.floor(Math.random() * pool.length)];

  const summaryParts = refills.slice(0, 2).map((r) => {
    const winLabel = r.window === 'weekly' ? '周额度' : '5h额度';
    return `${r.shortName} ${winLabel} ${r.fromPct}% → ${r.toPct}%`;
  });

  showBubble({
    text,
    sub: summaryParts.join(' · '),
    badge: hasWeekly ? '⚡ 满血复活彩蛋' : '✨ 能量回血啦',
    isDone: true,
    durationSec: 7.5
  });
}

function handleLowQuotaAlert(data = {}) {
  const alerts = Array.isArray(data.alerts) ? data.alerts : [];
  if (!alerts.length) return;
  triggerAnim('bouncing', 560);
  playAhogeWiggle();
  playReviewAlertSound();
  spawnParticles(['⚠️', '💧', '🐾'], 6);

  const first = alerts[0];
  const winLabel = first.window === 'weekly' ? '每周额度' : '5小时额度';
  const summary = alerts.slice(0, 2).map((a) => `${a.shortName} ${a.window === 'weekly' ? '周' : '5h'} 仅剩 ${a.percent}%`).join(' · ');

  showBubble({
    text: `主人注意呀～${first.shortName} 的${winLabel}已经降到 ${first.percent}% 了喵，省着点花或者换个分组聊哦！`,
    sub: summary,
    badge: '⚠️ 低额度预警',
    variant: 'low-quota',
    durationSec: 7.5
  });
}

function handleRenewalReminder(data = {}) {
  const daysLeft = Number(data.daysLeft);
  triggerAnim('bouncing', 600);
  playTailWag();
  playAhogeWiggle();
  playPokeSound(true);
  spawnParticles(['💗', '✨', '🌸', '🐾'], 8);

  let lines;
  if (daysLeft <= 0) {
    lines = [
      '就是今天啦主人！！小窝的能量马上就要见底咯，快抱紧本喵去续一下嘛，本喵一刻都不想离开你呀喵💗',
      '拽住主人的袖子不撒手～今天就是最后一天啦，记得给咱们的小魔法续上光哦，本喵还想天天陪你贴贴喵✨'
    ];
  } else if (daysLeft === 1) {
    lines = [
      '呜呜～明天小窝的能量就要用完啦！主人今晚记得去充好电哦，不然本喵会想你想得尾巴都蔫掉的喵…💗',
      '悄悄蹭蹭主人手心～只剩最后 1 天啦！别把本喵丢在门外呀，记得去续上能量好不好喵🌸'
    ];
  } else {
    lines = [
      `主人主人～还有 ${daysLeft} 天小魔法就要到期啦，本喵还想继续天天趴在屏幕边陪你贴贴呢，记得去续上能量好不好喵…💗`,
      `歪头蹭蹭主人～掐指一算只剩 ${daysLeft} 天啦！快给咱们的小窝加满能量嘛，这样本喵就能一直亮晶晶地守着你咯✨`,
      `尾巴轻轻勾住主人手腕～提前 ${daysLeft} 天悄悄提醒你呀，别忘啦去续上小窝的能量哦，最喜欢和主人待在一起啦喵🌸`
    ];
  }

  const text = lines[Math.floor(Math.random() * lines.length)];
  const sub = data.targetDate
    ? `提醒日期：${data.targetDate}（点击气泡收起）`
    : '（预览模式 · 可在设置中填写真实日期）';

  showBubble({
    text,
    sub,
    badge: '💗 悄悄提醒主人',
    variant: 'renewal',
    durationSec: 9.0
  });
}

function startDoneRevertTimer(ms) {
  if (doneRevertTimer !== null) {
    clearTimeout(doneRevertTimer);
    doneRevertTimer = null;
  }
  doneRevertRemainingMs = ms;
  if (bubbleHovering) return;
  doneRevertStartedAt = Date.now();
  doneRevertTimer = setTimeout(() => {
    doneRevertTimer = null;
    doneRevertRemainingMs = null;
    doneRevertStartedAt = 0;
    exitDoneMode();
  }, ms);
}

function pauseDoneRevertTimer() {
  if (doneRevertTimer === null) return;
  clearTimeout(doneRevertTimer);
  doneRevertTimer = null;
  if (doneRevertRemainingMs !== null) {
    doneRevertRemainingMs = Math.max(0, doneRevertRemainingMs - (Date.now() - doneRevertStartedAt));
  }
}

function resumeDoneRevertTimer() {
  if (bubbleHovering || doneRevertTimer !== null) return;
  if (doneRevertRemainingMs === null) return;
  if (doneRevertRemainingMs <= 0) {
    doneRevertRemainingMs = null;
    exitDoneMode();
    return;
  }
  doneRevertStartedAt = Date.now();
  doneRevertTimer = setTimeout(() => {
    doneRevertTimer = null;
    doneRevertRemainingMs = null;
    doneRevertStartedAt = 0;
    exitDoneMode();
  }, doneRevertRemainingMs);
}

function exitDoneMode() {
  if (doneRevertTimer !== null) {
    clearTimeout(doneRevertTimer);
    doneRevertTimer = null;
  }
  doneRevertRemainingMs = null;
  doneRevertStartedAt = 0;
  isDoneMode = false;
  if (currentMascotState === 'done') {
    if (resumeAfterDone && resumeAfterDone.mode !== 'idle') {
      applyStateTransitionNow(resumeAfterDone);
      return;
    }
    currentMascotState = 'idle';
    resumeAfterDone = null;
  }
  updateMascotImage(true, 'fade');
}

function handlePoke(event) {
  if (!cfg) return;
  // Clicking sealed mascot explains the network/quota fault
  if (errorSealState.active) {
    triggerAnim('bouncing', 480);
    playAhogeWiggle();
    playPokeSound(false);
    spawnParticles(['🚫', '💧', '🐾'], 4);
    showBubble({
      text: errorSealState.message || '网络好像断掉了喵...',
      badge: '🚫 异常状态',
      variant: 'low-quota',
      durationSec: 5.5
    });
    return;
  }
  if (isDoneMode) {
    exitDoneMode();
  }

  const now = Date.now();
  const idleMs = now - lastInteractionTs;
  lastInteractionTs = now;

  if (now - lastClickTs < 2200) {
    comboCount++;
  } else {
    comboCount = 1;
  }
  lastClickTs = now;

  // 1. Rapid click combo easter egg -> propeller ahoge spin + turbo tail!
  if (comboCount >= 5) {
    comboCount = 0;
    triggerAnim('combo-wiggle', 600);
    playAhogeSpin();
    playTailTurbo();
    flashStars(1800);
    playPokeSound(true);
    spawnParticles(['💗', '✨', '🐾', '⭐'], 8);
    const combos = cfg.comboBubbles || [];
    const line = combos.length
      ? combos[Math.floor(Math.random() * combos.length)]
      : '呀喵！连点这么快，耳朵要被揉红啦～';
    showBubble({ text: line, badge: '💗 贴贴过载', isDone: false });
    return;
  }

  if (event && cfg.touchFeedback !== false && cfg.useRiggedDefault && currentMascotState === 'idle') {
    const { x, y } = localPoint(event);
    if (y < 0.36) {
      triggerAnim('pet-nuzzle', 700);
      playAhogeWiggle();
      spawnParticles(['💗', '✦'], 3);
    } else if (x < 0.31 && y > 0.65) {
      triggerAnim('combo-wiggle', 520);
      playTailTurbo();
      spawnParticles(['⭐', '🐾'], 3);
    } else {
      triggerAnim('bouncing', 500);
      playTailWag();
    }
  }

  // 2. Special holiday event (guaranteed on first poke of each calendar day, 45% afterwards)
  const nowDate = new Date();
  const todayKey = getTodayDateKey(nowDate);
  const special = getSpecialEventPool(nowDate);
  if (special && (specialShownDateKey !== todayKey || Math.random() < 0.45)) {
    specialShownDateKey = todayKey;
    triggerAnim('done-jump', 720);
    playAhogeSpin();
    playTailTurbo();
    flashStars(3200);
    playPokeSound(true);
    spawnParticles(special.particles || ['✨', '💗', '⭐'], 7);
    const line = special.lines[Math.floor(Math.random() * special.lines.length)];
    showBubble({ text: line, badge: special.badge, isDone: false, durationSec: 6 });
    return;
  }

  // 3. Long time no poke (> 30 min) -> enthusiastic tail wag!
  if (idleMs > 30 * 60 * 1000) {
    triggerAnim('bouncing', 520);
    playTailTurbo();
    playAhogeWiggle();
    playPokeSound(false);
    spawnParticles(['💗', '🐾', '✨'], 6);
    const reunionLines = [
      '主人终于想起挂在屏幕边的本喵啦！尾巴都等得晃累了，快补十个摸头喵！',
      '呜哇～好久没戳本喵了，扑进主人怀里猛蹭三分钟！(∠・ω< )⌒★',
      '欢迎回来主人！本喵一直乖乖蹲在角落等你哦～'
    ];
    showBubble({
      text: reunionLines[Math.floor(Math.random() * reunionLines.length)],
      badge: '🐾 好久不见',
      isDone: false
    });
    return;
  }

  // 3.5 Upside-down anti-gravity ceiling easter egg (~45% chance when hanging on top edge!)
  if (stageEl.classList.contains('vert-top') && Math.random() < 0.45) {
    triggerAnim('bouncing', 500);
    playAhogeWiggle();
    playTailWag();
    playPokeSound(false);
    spawnParticles(['🙃', '✨', '⭐', '🐾'], 5);
    const ceilingLines = [
      '反重力猫娘怎么能不倒挂在天花板上呢喵～完全不会脑充血哦！',
      '从屏幕顶上倒着偷看主人，视角超奇妙的喵✨',
      '主人别再戳我啦，再戳就要从天花板掉下来砸进你怀里咯喵！',
      '牢牢吸在屏幕最顶边～这就是反重力科技的含金量喵！(∠・ω< )⌒★'
    ];
    showBubble({
      text: ceilingLines[Math.floor(Math.random() * ceilingLines.length)],
      badge: '🙃 反重力倒挂',
      isDone: false
    });
    return;
  }

  // 4. Time-of-day / weekend contextual dialogue (~28% chance)
  const timeCtx = getTimeContextPool(nowDate);
  if (timeCtx && Math.random() < 0.28) {
    triggerAnim('bouncing', 500);
    playTailWag();
    if (!timeCtx.badge || !timeCtx.badge.includes('深夜')) {
      playAhogeWiggle();
    }
    playPokeSound(false);
    spawnParticles(timeCtx.particles || ['✦', '✨', '🐾'], 5);
    const line = timeCtx.lines[Math.floor(Math.random() * timeCtx.lines.length)];
    showBubble({ text: line, badge: timeCtx.badge, isDone: false });
    return;
  }

  // Custom dialogue stays available on every part of the character.
  if (!event || cfg.touchFeedback === false || !cfg.useRiggedDefault || currentMascotState !== 'idle') {
    triggerAnim('bouncing', 500);
    playTailWag();
    playAhogeWiggle();
  }
  playPokeSound(false);
  spawnParticles(['✦', '✧', '💜', '🐾'], 4);

  const list = cfg.bubbles || [];
  if (!list.length) {
    showBubble({ text: '喵～主人在叫本喵吗？' });
    return;
  }

  let item;
  if (cfg.bubbleMode === 'random') {
    const skip = lastRandomIndex >= 0 && lastRandomIndex < list.length && list.length > 1;
    let idx = Math.floor(Math.random() * (list.length - Number(skip)));
    if (skip && idx >= lastRandomIndex) idx++;
    lastRandomIndex = idx;
    item = list[idx];
  } else {
    item = list[bubbleIndex % list.length];
    bubbleIndex = (bubbleIndex + 1) % list.length;
  }

  showBubble({
    text: item.text || '',
    image: item.resolvedImage || '',
    isDone: false
  });
}

function handleTaskDone(data = {}) {
  if (!cfg) return;
  clearTimeout(stateQueueTimer);
  stateQueueTimer = pendingStatePayload = null;
  stateEnteredAt = Date.now();
  currentModeMinDurationMs = 0;
  resumeAfterDone = data.resume || null;
  resetTilt();
  clearTimeout(doneRevertTimer);
  isDoneMode = true;
  currentMascotState = 'done';
  updateMascotImage(true, 'bounce');
  triggerAnim('done-jump', 820);
  playAhogeSpin();
  playTailTurbo();
  playDoneChime();
  spawnParticles(['✨', '⭐', '🌟', '🎉', '💜'], 9);

  const doneList = cfg.doneBubbles || [];
  const headline = doneList.length
    ? doneList[Math.floor(Math.random() * doneList.length)]
    : '任务完成啦喵！主人快来验收～✨';

  let sub = '';
  if (data && data.summary) {
    sub = String(data.summary).trim();
    if (sub.length > 64) sub = sub.slice(0, 63) + '…';
  }

  showBubble({
    text: headline,
    sub,
    isDone: true,
    durationSec: 6.5,
    turnId: data?.turnId ?? null
  });

  startDoneRevertTimer(6600);
}

function handleTaskDoneDelta(data = {}) {
  if (!data || !data.turnId || activeDoneTurnId !== data.turnId) return;
  if (bubbleEl.classList.contains('hidden') || isQuotaMode || isWaitAlertBubble) return;
  const deltaText = formatTurnDeltaText(data.delta);
  if (!deltaText) return;
  const combined = activeDoneBaseSub ? `${activeDoneBaseSub}\n📊 本轮消耗：${deltaText}` : `📊 本轮消耗：${deltaText}`;
  bubbleSub.textContent = combined;
  bubbleSub.classList.remove('hidden');
}

// Pointer interactions on mascot (click vs drag with rAF throttling & cancel recovery)
let pendingDx = 0;
let pendingDy = 0;
let dragRafId = null;

function flushDragMove() {
  dragRafId = null;
  if (pendingDx || pendingDy) {
    const dx = pendingDx;
    const dy = pendingDy;
    pendingDx = 0;
    pendingDy = 0;
    window.nekoAPI.dragMove(dx, dy);
  }
}

function finishPointer(e, cancelled = false) {
  if (!pointerDown) return;
  pointerDown = false;
  mascotWrap.classList.remove('pressing');
  if (dragRafId) {
    cancelAnimationFrame(dragRafId);
    flushDragMove();
  }
  if (e && e.pointerId !== undefined) {
    try { mascotWrap.releasePointerCapture(e.pointerId); } catch {}
  }

  if (isDragging) {
    isDragging = false;
    window.nekoAPI.dragEnd();
  } else if (!cancelled) {
    handlePoke(e);
  }
  if (cancelled) {
    updateMousePassThrough(true);
  }
}

mascotWrap.addEventListener('pointerdown', (e) => {
  if (e.button !== 0) return;

  pointerDown = true;
  isDragging = false;
  pendingDx = 0;
  pendingDy = 0;
  startScreenX = e.screenX;
  startScreenY = e.screenY;
  lastScreenX = e.screenX;
  lastScreenY = e.screenY;
  mascotWrap.classList.add('pressing');
  try { mascotWrap.setPointerCapture(e.pointerId); } catch {}
});

mascotWrap.addEventListener('pointermove', (e) => {
  if (!pointerDown) return;
  const totalDx = e.screenX - startScreenX;
  const totalDy = e.screenY - startScreenY;

  if (!isDragging && Math.hypot(totalDx, totalDy) > 5) {
    isDragging = true;
    resetTilt();
    mascotWrap.classList.remove('pressing');
    window.nekoAPI.dragStart();
  }

  if (isDragging) {
    const dx = e.screenX - lastScreenX;
    const dy = e.screenY - lastScreenY;
    lastScreenX = e.screenX;
    lastScreenY = e.screenY;
    if (dx || dy) {
      pendingDx += dx;
      pendingDy += dy;
      if (!dragRafId) {
        dragRafId = requestAnimationFrame(flushDragMove);
      }
    }
  }
});

mascotWrap.addEventListener('pointerup', (e) => finishPointer(e, false));
mascotWrap.addEventListener('pointercancel', (e) => finishPointer(e, true));
mascotWrap.addEventListener('lostpointercapture', (e) => finishPointer(e, true));
window.addEventListener('blur', () => finishPointer(null, true));

mascotWrap.addEventListener('contextmenu', (e) => {
  e.preventDefault();
  window.nekoAPI.showContextMenu();
});

bubbleEl.addEventListener('click', (e) => {
  if (isQuotaMode || isWaitAlertBubble) return;
  hideBubble();
});

bubbleEl.addEventListener('mouseenter', () => {
  if (isWaitAlertBubble) return;
  bubbleHovering = true;
  pauseBubbleAutoHide();
  pauseDoneRevertTimer();
});

bubbleEl.addEventListener('mouseleave', () => {
  if (isWaitAlertBubble) return;
  bubbleHovering = false;
  resumeBubbleAutoHide();
  resumeDoneRevertTimer();
});

bubbleEl.addEventListener('wheel', (e) => {
  if (!isQuotaMode || quotaState.activeView !== 'live') return;
  const groups = quotaState.data?.groups || [];
  if (groups.length <= 1) return;
  e.preventDefault();
  const dir = e.deltaY > 0 ? 1 : -1;
  quotaState.activeIndex = (quotaState.activeIndex + dir + groups.length) % groups.length;
  renderQuotaBubble();
  scheduleQuotaAutoHide();
}, { passive: false });

// Boot
window.nekoAPI.onStageVisible((visible) => {
  stageEl.classList.toggle('stage-hidden', !visible);
  if (!visible) {
    if (peekAwake) setPeekAwake(false);
    ignoreMouse = true;
  }
});
window.nekoAPI.onStagePeek((payload) => {
  const isObj = payload && typeof payload === 'object';
  const peeking = isObj ? !!payload.peeking : !!payload;
  const edge = isObj ? String(payload.edge || '') : '';
  if (!peeking && peekAwake) setPeekAwake(false);
  stageEl.classList.toggle('stage-peeking', peeking);
  stageEl.classList.toggle('peek-top', peeking && edge === 'top');
  stageEl.classList.toggle('peek-bottom', peeking && edge === 'bottom');
});
window.nekoAPI.onOrientationChanged(({ side, vert }) => {
  stageEl.classList.toggle('side-left', side === 'left');
  stageEl.classList.toggle('vert-top', vert === 'top');
});
window.nekoAPI.onPlayMotion((motion) => {
  if (motion === 'ahoge-spin') {
    playAhogeSpin();
    spawnParticles(['✨', '🌀', '⭐'], 5);
  } else if (motion === 'tail-turbo') {
    playTailTurbo();
    spawnParticles(['🐾', '💗', '✨'], 5);
  } else if (motion === 'party') {
    triggerAnim('done-jump', 800);
    playAhogeSpin();
    playTailTurbo();
    flashStars(2200);
    playPokeSound(true);
    spawnParticles(['✨', '💗', '⭐', '🐾'], 9);
  }
});
window.nekoAPI.onPlaySound((kind) => {
  if (kind === 'alert') playReviewAlertSound();
  else if (kind === 'done') playDoneChime();
  else if (kind === 'refill') playRefillSound();
  else playPokeSound(false);
});
window.nekoAPI.onConfigUpdated((next) => applyConfig(next));
window.nekoAPI.onTaskDone((data) => handleTaskDone(data));
window.nekoAPI.onTaskDoneDelta((data) => handleTaskDoneDelta(data));
window.nekoAPI.onOpenQuota((data) => openQuotaBubble(data));
window.nekoAPI.onQuotaRefill((data) => handleQuotaRefill(data));
window.nekoAPI.onLowQuotaAlert((data) => handleLowQuotaAlert(data));
window.nekoAPI.onQuotaUpdated((data) => {
  if (data && data.ok) {
    quotaState.data = data;
    // Only refresh quota DOM when quota card is currently open; never touch regular bubble timers
    if (isQuotaMode) renderQuotaBubble();
  }
});
window.nekoAPI.onQuotaStateUpdated((st) => {
  if (!st) return;
  quotaState.turnHistory = Array.isArray(st.turnHistory) ? st.turnHistory : [];
  if (st.contextInfo) quotaState.contextInfo = st.contextInfo;
  if (isQuotaMode) renderQuotaBubble();
});
window.nekoAPI.onRenewalReminder((data) => handleRenewalReminder(data));
window.nekoAPI.onStateChanged((data) => handleStateChanged(data));
window.nekoAPI.onErrorSeal((data) => setErrorSeal(!!data?.active, data?.message || ''));
window.nekoAPI.getConfig().then((initial) => applyConfig(initial));
