const path = require('path');
const { writeFileAtomic, readJsonSafe } = require('./fsutil');

const MIN_GAP_MS = 5 * 60 * 1000;

// Resolved lazily so this module can be loaded (and unit-tested) outside of Electron.
const userDataDir = () => require('electron').app.getPath('userData');

/** Persistent battery history: samples of { t, l (level), c (charging 0/1) }. */
class History {
  constructor(file) {
    this.file = file || path.join(userDataDir(), 'history.json');
    this.samples = [];
    const raw = readJsonSafe(this.file, null);
    if (Array.isArray(raw)) {
      this.samples = raw
        .filter((s) => s && Number.isFinite(s.t) && Number.isFinite(s.l))
        .map((s) => ({ t: s.t, l: Math.max(0, Math.min(100, s.l)), c: s.c ? 1 : 0 }))
        .sort((a, b) => a.t - b.t);
    }
    this._t = null;
  }

  add(level, charging, days = 14) {
    const now = Date.now();
    const c = charging ? 1 : 0;
    const last = this.samples[this.samples.length - 1];
    if (last && last.l === level && last.c === c && now - last.t < MIN_GAP_MS) return false;
    this.samples.push({ t: now, l: level, c });
    const cutoff = now - days * 86400000;
    let drop = 0;
    while (drop < this.samples.length && this.samples[drop].t < cutoff) drop++;
    if (drop) this.samples.splice(0, drop);
    this.save();
    return true;
  }

  all() {
    return this.samples;
  }

  clear() {
    this.samples = [];
    this.save();
  }

  save() {
    clearTimeout(this._t);
    this._t = setTimeout(() => this.flush(), 2000);
  }

  flush() {
    clearTimeout(this._t);
    try {
      writeFileAtomic(this.file, JSON.stringify(this.samples));
    } catch (e) {
      console.error('Failed to save history', e);
    }
  }
}

module.exports = { History };
