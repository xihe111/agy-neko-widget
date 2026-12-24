const { execFile } = require('child_process');
const fs = require('fs');
const path = require('path');

function execFileAsync(cmd, args, options = {}) {
  return new Promise((resolve) => {
    execFile(
      cmd,
      args,
      {
        windowsHide: true,
        timeout: 22000,
        maxBuffer: 2 * 1024 * 1024,
        ...options
      },
      (err, stdout, stderr) => {
        resolve({
          ok: !err,
          code: err ? (typeof err.code === 'number' ? err.code : 1) : 0,
          stdout: (stdout || '').toString('utf8'),
          stderr: (stderr || '').toString('utf8'),
          error: err ? err.message : ''
        });
      }
    );
  });
}

async function resolveAgyExe() {
  const candidates = [];
  if (process.env.LOCALAPPDATA) {
    candidates.push(path.join(process.env.LOCALAPPDATA, 'agy', 'bin', 'agy.exe'));
  }
  const pathEnv = process.env.PATH || process.env.Path || '';
  for (const dir of pathEnv.split(path.delimiter)) {
    const clean = dir.trim().replace(/^"|"$/g, '');
    if (clean) {
      candidates.push(path.join(clean, 'agy.exe'));
    }
  }
  for (const p of candidates) {
    try {
      if (fs.existsSync(p)) return p;
    } catch {}
  }
  return null;
}

function parseElectronProxyString(proxyStr) {
  const s = String(proxyStr || '').trim();
  if (!s || /^DIRECT$/i.test(s)) return '';
  const m = s.match(/(?:PROXY|HTTPS?)\s+([^\s;]+)/i);
  if (!m) return '';
  let raw = m[1].trim();
  if (raw && !/^https?:\/\//i.test(raw)) {
    raw = `http://${raw}`;
  }
  return raw;
}

async function getWindowsRegistryProxy() {
  if (process.platform !== 'win32') return '';
  try {
    const res = await execFileAsync(
      'reg.exe',
      ['query', 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Internet Settings'],
      { timeout: 3000 }
    );
    if (!res.ok || !res.stdout) return '';
    const enabledMatch = res.stdout.match(/ProxyEnable\s+REG_DWORD\s+0x([0-9a-fA-F]+)/i);
    if (!enabledMatch || parseInt(enabledMatch[1], 16) !== 1) return '';
    const serverMatch = res.stdout.match(/ProxyServer\s+REG_SZ\s+(.+)/i);
    if (!serverMatch) return '';
    let raw = serverMatch[1].trim();
    const httpsPart = raw.match(/https=([^;]+)/i);
    const httpPart = raw.match(/http=([^;]+)/i);
    if (httpsPart) raw = httpsPart[1].trim();
    else if (httpPart) raw = httpPart[1].trim();
    if (raw && !/^https?:\/\//i.test(raw)) {
      raw = `http://${raw}`;
    }
    return raw;
  } catch {
    return '';
  }
}

function makeShortGroupName(name) {
  const s = String(name || '').trim();
  if (/gemini/i.test(s)) return 'Gemini';
  if (/claude/i.test(s) && /gpt/i.test(s)) return 'Claude / GPT';
  if (/claude/i.test(s)) return 'Claude';
  if (/gpt/i.test(s)) return 'GPT';
  return s.replace(/\s*models?\s*$/i, '').slice(0, 14) || 'Models';
}

function parseUsageJson(rawText) {
  const text = String(rawText || '').trim();
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start === -1 || end === -1 || end <= start) {
    return null;
  }
  const parsed = JSON.parse(text.slice(start, end + 1));
  const rawGroups = parsed?.command?.data?.groups;
  if (!Array.isArray(rawGroups)) return null;

  const groups = rawGroups.map((g) => {
    const buckets = Array.isArray(g.buckets) ? g.buckets : [];
    const normBucket = (b) => {
      if (!b) return null;
      const frac = Math.max(0, Math.min(1, Number(b.remaining_fraction) || 0));
      return {
        id: String(b.id || ''),
        name: String(b.name || ''),
        window: String(b.window || ''),
        remainingFraction: frac,
        percent: Math.round(frac * 100),
        resetTime: b.reset_time ? String(b.reset_time) : '',
        description: String(b.description || '')
      };
    };

    const fiveHour = normBucket(buckets.find((b) => b.window === '5h' || /5h|five\s*hour/i.test(`${b.id} ${b.name}`)));
    const weekly = normBucket(buckets.find((b) => b.window === 'weekly' || /weekly/i.test(`${b.id} ${b.name}`)));
    const hasLow =
      (fiveHour && fiveHour.percent < 15) ||
      (weekly && weekly.percent < 15);

    return {
      name: String(g.name || 'Models'),
      shortName: makeShortGroupName(g.name),
      description: String(g.description || ''),
      fiveHour,
      weekly,
      hasLow: !!hasLow
    };
  });

  return {
    ok: true,
    fetchedAt: Date.now(),
    groups
  };
}

async function runAgyUsage(agyExe, proxyUrl) {
  const env = { ...process.env };
  env.AGY_CLI_DISABLE_AUTO_UPDATE = 'true';
  if (proxyUrl) {
    env.HTTP_PROXY = proxyUrl;
    env.HTTPS_PROXY = proxyUrl;
  } else {
    delete env.HTTP_PROXY;
    delete env.HTTPS_PROXY;
  }

  // Direct execution keeps CLI output in memory and lets the timeout stop the CLI itself.
  return execFileAsync(agyExe, ['usage', '--json'], { env, timeout: 22000 });
}

async function fetchQuota(options = {}) {
  const agyExe = await resolveAgyExe();
  if (!agyExe) {
    return {
      ok: false,
      code: 'NOT_INSTALLED',
      message: '未检测到 agy CLI，请先安装官方 agy CLI 并登录后再查额度喵～'
    };
  }

  let proxyUrl = process.env.HTTPS_PROXY || process.env.HTTP_PROXY || '';
  if (!proxyUrl && typeof options.resolveProxy === 'function') {
    try {
      const resolved = await options.resolveProxy('https://antigravity.google');
      proxyUrl = parseElectronProxyString(resolved);
    } catch {}
  } else if (!proxyUrl && !options.noRegistryFallback) {
    proxyUrl = await getWindowsRegistryProxy();
  }

  let res = await runAgyUsage(agyExe, proxyUrl);
  if (!res.ok && proxyUrl) {
    const direct = await runAgyUsage(agyExe, '');
    if (direct.ok) res = direct;
  }

  const combined = `${res.stdout}\n${res.stderr}`.trim();
  if (!res.ok) {
    if (/auth|login|oauth|token|unauthenticated|credential/i.test(combined)) {
      return {
        ok: false,
        code: 'AUTH_REQUIRED',
        message: 'agy 尚未登录或凭据已过期，请在终端运行一次 agy 完成登录喵～'
      };
    }
    return {
      ok: false,
      code: 'FETCH_FAILED',
      message: combined ? `查询额度失败：${combined.slice(0, 120)}` : '查询额度失败，请检查网络连接或代理状态喵～'
    };
  }

  try {
    const parsed = parseUsageJson(res.stdout || combined);
    if (!parsed || !parsed.groups.length) {
      return {
        ok: false,
        code: 'PARSE_ERROR',
        message: '额度数据格式异常，未能解析到模型分组信息喵～'
      };
    }
    return parsed;
  } catch (err) {
    return {
      ok: false,
      code: 'PARSE_ERROR',
      message: `额度解析出错：${err.message}`
    };
  }
}

function detectQuotaRefills(prevSnapshot, nextSnapshot) {
  if (!prevSnapshot?.ok || !nextSnapshot?.ok) return [];
  const prevByName = new Map((prevSnapshot.groups || []).map((g) => [g.name, g]));
  const refills = [];

  for (const nextGroup of nextSnapshot.groups || []) {
    const prevGroup = prevByName.get(nextGroup.name);
    if (!prevGroup) continue;

    // Fix: if weekly quota is exhausted (0%), suppress misleading 5h recovery alerts
    const weeklyExhausted = !!(
      nextGroup.weekly &&
      (nextGroup.weekly.percent <= 0 || nextGroup.weekly.remainingFraction <= 0.001)
    );

    for (const key of ['weekly', 'fiveHour']) {
      if (key === 'fiveHour' && weeklyExhausted) continue;
      const prevB = prevGroup[key];
      const nextB = nextGroup[key];
      if (!prevB || !nextB) continue;

      const delta = nextB.percent - prevB.percent;
      const prevResetMs = prevB.resetTime ? Date.parse(prevB.resetTime) : 0;
      const nextResetMs = nextB.resetTime ? Date.parse(nextB.resetTime) : 0;
      const resetAdvanced = prevResetMs > 0 && nextResetMs > 0 && (nextResetMs - prevResetMs) > 30 * 60 * 1000;

      const significantRefill =
        delta >= 25 ||
        (prevB.percent < 20 && nextB.percent >= 85) ||
        (resetAdvanced && delta >= 10);

      if (significantRefill) {
        refills.push({
          groupName: nextGroup.name,
          shortName: nextGroup.shortName,
          window: key === 'weekly' ? 'weekly' : '5h',
          fromPct: prevB.percent,
          toPct: nextB.percent,
          resetTime: nextB.resetTime
        });
      }
    }
  }
  return refills;
}

function computeTurnDelta(baselineSnapshot, nextSnapshot) {
  if (!baselineSnapshot?.ok || !nextSnapshot?.ok) return null;
  const baseByName = new Map((baselineSnapshot.groups || []).map((g) => [g.name, g]));
  const candidates = [];

  for (const nextGroup of nextSnapshot.groups || []) {
    const baseGroup = baseByName.get(nextGroup.name);
    if (!baseGroup) continue;

    const calcBucket = (prevB, nextB) => {
      if (!prevB || !nextB) return null;
      const prevFrac = Number(prevB.remainingFraction);
      const nextFrac = Number(nextB.remainingFraction);
      if (!Number.isFinite(prevFrac) || !Number.isFinite(nextFrac)) return null;
      const deltaPct = Number(((nextFrac - prevFrac) * 100).toFixed(1));
      const prevResetMs = prevB.resetTime ? Date.parse(prevB.resetTime) : 0;
      const nextResetMs = nextB.resetTime ? Date.parse(nextB.resetTime) : 0;
      const resetAdvanced = prevResetMs > 0 && nextResetMs > 0 && (nextResetMs - prevResetMs) > 30 * 60 * 1000;
      const isReset = resetAdvanced || deltaPct >= 10;
      return {
        deltaPct,
        isReset,
        remainingPct: Number((nextFrac * 100).toFixed(1)),
        resetTime: nextB.resetTime || ''
      };
    };

    const d5h = calcBucket(baseGroup.fiveHour, nextGroup.fiveHour);
    const dWeekly = calcBucket(baseGroup.weekly, nextGroup.weekly);
    const score =
      (d5h && !d5h.isReset ? Math.abs(Math.min(0, d5h.deltaPct)) : 0) +
      (dWeekly && !dWeekly.isReset ? Math.abs(Math.min(0, dWeekly.deltaPct)) : 0) +
      ((d5h?.isReset || dWeekly?.isReset) ? 0.05 : 0);

    candidates.push({
      modelGroup: nextGroup.shortName || nextGroup.name,
      groupName: nextGroup.name,
      delta5h: d5h ? d5h.deltaPct : null,
      deltaWeekly: dWeekly ? dWeekly.deltaPct : null,
      reset5h: !!(d5h && d5h.isReset),
      resetWeekly: !!(dWeekly && dWeekly.isReset),
      remaining5h: d5h ? d5h.remainingPct : null,
      remainingWeekly: dWeekly ? dWeekly.remainingPct : null,
      score
    });
  }

  if (!candidates.length) return null;
  candidates.sort((a, b) => b.score - a.score);
  const top = candidates[0];
  return {
    modelGroup: top.modelGroup,
    groupName: top.groupName,
    delta5h: top.delta5h,
    deltaWeekly: top.deltaWeekly,
    reset5h: top.reset5h,
    resetWeekly: top.resetWeekly,
    remaining5h: top.remaining5h,
    remainingWeekly: top.remainingWeekly
  };
}

function detectLowQuotaAlerts(prevSnapshot, nextSnapshot, thresholdPct = 15) {
  if (!nextSnapshot?.ok) return [];
  const threshold = Math.max(5, Math.min(50, Number(thresholdPct) || 15));
  const prevByName = new Map(((prevSnapshot && prevSnapshot.ok ? prevSnapshot.groups : []) || []).map((g) => [g.name, g]));
  const alerts = [];

  for (const nextGroup of nextSnapshot.groups || []) {
    const prevGroup = prevByName.get(nextGroup.name);
    for (const key of ['weekly', 'fiveHour']) {
      const nextB = nextGroup[key];
      if (!nextB) continue;
      const prevB = prevGroup ? prevGroup[key] : null;
      const crossedDown = prevB
        ? (prevB.percent >= threshold && nextB.percent < threshold)
        : (nextB.percent < threshold);
      if (crossedDown) {
        alerts.push({
          dedupeKey: `${nextB.id || `${nextGroup.name}:${key}`}|${nextB.resetTime || 'none'}`,
          groupName: nextGroup.name,
          shortName: nextGroup.shortName,
          window: key === 'weekly' ? 'weekly' : '5h',
          percent: nextB.percent,
          threshold,
          resetTime: nextB.resetTime || ''
        });
      }
    }
  }
  return alerts;
}

function checkRenewalReminder(dateStr, leadDays = 3, now = new Date()) {
  const clean = String(dateStr || '').trim();
  const m = clean.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return { shouldRemind: false, daysLeft: null, targetDate: '' };

  const target = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const daysLeft = Math.round((target.getTime() - today.getTime()) / 86400000);
  const lead = Math.max(1, Math.min(14, Number(leadDays) || 3));

  return {
    shouldRemind: daysLeft >= 0 && daysLeft <= lead,
    daysLeft,
    targetDate: clean
  };
}

module.exports = {
  fetchQuota,
  detectQuotaRefills,
  computeTurnDelta,
  detectLowQuotaAlerts,
  checkRenewalReminder
};
