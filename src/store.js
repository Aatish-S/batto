const path = require('path');
const { writeFileAtomic, readJsonSafe } = require('./fsutil');

// Resolved lazily so this module can be loaded (and unit-tested) outside of Electron.
const userDataDir = () => require('electron').app.getPath('userData');

const DEFAULTS = {
  appearance: {
    style: 'ring', // ring | bar | pill | battery | minimal
    theme: 'dark', // dark | light | glass | custom
    scale: 1,
    opacity: 1,
    bgColor: '#12141a',
    bgOpacity: 0.88,
    textColor: '#f2f4f8',
    cornerRadius: 18,
    font: 'Segoe UI',
    fontWeight: 700,
    ringThickness: 8,
    showDeviceName: true,
    showStatus: true,
    showTimeEstimate: true,
    showPercentSign: true,
    showConnection: true,
    glow: true,
    shadow: true,
    border: true,
    animations: true,
    colorMode: 'dynamic', // dynamic | gradient | static
    staticColor: '#44d62c',
    highColor: '#44d62c',
    midColor: '#ffb020',
    lowColor: '#ff3b3b',
    midThreshold: 50,
    lowThreshold: 20,
    useChargingColor: true,
    chargingColor: '#00c8ff',
  },
  widget: {
    visible: true,
    x: null,
    y: null,
    alwaysOnTop: true,
    locked: false,
    clickThrough: false,
    snapToEdges: true,
    autoHideAbove: 0, // 0 = never auto-hide
    dimWhenAsleep: true,
  },
  alerts: {
    lowEnabled: true,
    lowLevel: 20,
    criticalEnabled: true,
    criticalLevel: 10,
    repeatMinutes: 15,
    fullEnabled: true,
    fullLevel: 100,
    chargeChangeEnabled: true,
    disconnectEnabled: false,
    sound: true,
    soundType: 'chime', // chime | beep | alert | soft
    volume: 0.6,
    flashWidget: true,
    quietHours: false,
    quietStart: '23:00',
    quietEnd: '08:00',
  },
  device: {
    pollSeconds: 30,
    chargingPollSeconds: 10,
    preferredPid: 0, // 0 = auto
    demoMode: false,
  },
  general: {
    startWithWindows: false,
    trayPercent: true,
    hotkey: 'Ctrl+Alt+B',
    historyDays: 14,
    firstRun: true,
  },
  stats: {
    chargeRate: null, // % per hour
    dischargeRate: null, // % per hour
    lastFullCharge: null,
    lastChargeStart: null,
    chargeSessions: 0,
  },
};

function isObj(v) {
  return v && typeof v === 'object' && !Array.isArray(v);
}

function deepMerge(base, patch) {
  const out = Array.isArray(base) ? [...base] : { ...base };
  for (const [k, v] of Object.entries(patch || {})) {
    out[k] = isObj(v) && isObj(base?.[k]) ? deepMerge(base[k], v) : v;
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* Validation: settings patches coming from a renderer / an imported file */
/* ------------------------------------------------------------------ */

const ENUMS = {
  'appearance.style': ['ring', 'bar', 'pill', 'battery', 'minimal'],
  'appearance.theme': ['dark', 'light', 'glass', 'custom'],
  'appearance.colorMode': ['dynamic', 'gradient', 'static'],
  'alerts.soundType': ['chime', 'beep', 'alert', 'soft', 'rise'],
};

const RANGES = {
  'appearance.scale': [0.5, 3],
  'appearance.opacity': [0.15, 1],
  'appearance.bgOpacity': [0, 1],
  'appearance.cornerRadius': [0, 48],
  'appearance.fontWeight': [100, 900],
  'appearance.ringThickness': [2, 16],
  'appearance.midThreshold': [1, 100],
  'appearance.lowThreshold': [1, 100],
  'widget.autoHideAbove': [0, 100],
  'alerts.lowLevel': [1, 100],
  'alerts.criticalLevel': [1, 100],
  'alerts.fullLevel': [1, 100],
  'alerts.repeatMinutes': [0, 1440],
  'alerts.volume': [0, 1],
  'device.pollSeconds': [5, 3600],
  'device.chargingPollSeconds': [2, 600],
  'device.preferredPid': [0, 0xffff],
  'general.historyDays': [1, 365],
};

const HEX_COLOR = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i;
const HHMM = /^([01]?\d|2[0-3]):[0-5]\d$/;

/** Validates one value against the default for `section.key`. Returns { ok, value }. */
function coerce(section, key, value, def) {
  const id = section + '.' + key;
  if (id === 'widget.x' || id === 'widget.y') {
    if (value === null) return { ok: true, value: null };
    return Number.isFinite(value) ? { ok: true, value: Math.round(value) } : { ok: false };
  }
  if (typeof def === 'boolean') return typeof value === 'boolean' ? { ok: true, value } : { ok: false };
  if (typeof def === 'number') {
    if (typeof value !== 'number' || !Number.isFinite(value)) return { ok: false };
    const r = RANGES[id];
    return { ok: true, value: r ? Math.min(r[1], Math.max(r[0], value)) : value };
  }
  if (typeof def === 'string') {
    if (typeof value !== 'string') return { ok: false };
    if (ENUMS[id]) return ENUMS[id].includes(value) ? { ok: true, value } : { ok: false };
    if (key.endsWith('Color')) return HEX_COLOR.test(value) ? { ok: true, value } : { ok: false };
    if (id === 'alerts.quietStart' || id === 'alerts.quietEnd') return HHMM.test(value) ? { ok: true, value } : { ok: false };
    if (id === 'appearance.font') {
      // The font name is interpolated into CSS, so only allow plain font-name characters.
      const clean = value.replace(/[^\w .-]/g, '').trim().slice(0, 64);
      return clean ? { ok: true, value: clean } : { ok: false };
    }
    if (id === 'general.hotkey') return value.length <= 64 ? { ok: true, value } : { ok: false };
    return { ok: true, value: value.slice(0, 256) };
  }
  return { ok: false };
}

/**
 * Keeps only known `section.key` entries with valid, clamped values.
 * The `stats` section is internal bookkeeping and is only accepted with `{ allowStats: true }`.
 */
function sanitizePatch(patch, { allowStats = false } = {}) {
  const out = {};
  if (!isObj(patch)) return out;
  for (const [section, vals] of Object.entries(patch)) {
    if (!isObj(vals) || !Object.prototype.hasOwnProperty.call(DEFAULTS, section)) continue;
    if (section === 'stats' && !allowStats) continue;
    for (const [key, value] of Object.entries(vals)) {
      if (!Object.prototype.hasOwnProperty.call(DEFAULTS[section], key)) continue;
      if (section === 'general' && key === 'firstRun') continue;
      if (section === 'stats') {
        // Learned stats: numbers or null only.
        if (value === null || (typeof value === 'number' && Number.isFinite(value))) (out[section] = out[section] || {})[key] = value;
        continue;
      }
      const r = coerce(section, key, value, DEFAULTS[section][key]);
      if (r.ok) (out[section] = out[section] || {})[key] = r.value;
    }
  }
  return out;
}

/** The subset of settings that make sense to move between machines (no stats / window position). */
function exportable(data) {
  const out = JSON.parse(JSON.stringify(data));
  delete out.stats;
  delete out.widget.x;
  delete out.widget.y;
  delete out.general.firstRun;
  return out;
}

class Store {
  constructor() {
    this.file = path.join(userDataDir(), 'settings.json');
    this.data = deepMerge(DEFAULTS, {});
    const raw = readJsonSafe(this.file, null);
    if (isObj(raw)) {
      // Trust nothing on disk either: a hand-edited or damaged file must not break the app.
      this.data = deepMerge(DEFAULTS, sanitizePatch(raw, { allowStats: true }));
    }
    this._t = null;
  }
  get() {
    return this.data;
  }
  patch(p) {
    this.data = deepMerge(this.data, p);
    this.save();
    return this.data;
  }
  reset(section) {
    if (section && DEFAULTS[section]) {
      let keep = {};
      if (section === 'widget') keep = { x: this.data.widget.x, y: this.data.widget.y };
      else if (section === 'general') keep = { firstRun: false };
      this.data[section] = deepMerge(DEFAULTS[section], keep);
    } else {
      const stats = this.data.stats;
      this.data = deepMerge(DEFAULTS, { stats, general: { firstRun: false } });
    }
    this.save();
    return this.data;
  }
  save() {
    clearTimeout(this._t);
    this._t = setTimeout(() => this.flush(), 300);
  }
  flush() {
    clearTimeout(this._t);
    try {
      writeFileAtomic(this.file, JSON.stringify(this.data, null, 2));
    } catch (e) {
      console.error('Failed to save settings', e);
    }
  }
}

module.exports = { Store, DEFAULTS, deepMerge, sanitizePatch, exportable };
