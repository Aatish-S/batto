// Talks to Razer mice using the Razer HID protocol (90-byte feature reports).
// No Razer Synapse required.
//
// Report layout:
//  [0] status  [1] transaction id  [2..3] remaining packets  [4] protocol type
//  [5] data size  [6] command class  [7] command id  [8..87] arguments
//  [88] crc (xor of bytes 2..87)  [89] reserved

const { VENDOR_ID, lookup } = require('./devices');

let HID = null;
let hidLoadError = null;
try {
  HID = require('node-hid');
} catch (e) {
  hidLoadError = e;
}

const REPORT_LEN = 90;
const STATUS = { NEW: 0x00, BUSY: 0x01, OK: 0x02, FAIL: 0x03, TIMEOUT: 0x04, UNSUPPORTED: 0x05 };
const CMD_BATTERY = { cls: 0x07, id: 0x80, size: 0x02 };
const CMD_CHARGING = { cls: 0x07, id: 0x84, size: 0x02 };
const FALLBACK_TIDS = [0x1f, 0x3f, 0xff, 0x9f];

// Mouse settings. Command numbers follow OpenRazer's driver.
const CMD_GET_DPI = { cls: 0x04, id: 0x85, size: 0x07 };
const CMD_SET_DPI = { cls: 0x04, id: 0x05, size: 0x07 };
const CMD_GET_POLLING = { cls: 0x00, id: 0x85, size: 0x01 };
const CMD_SET_POLLING = { cls: 0x00, id: 0x05, size: 0x01 };
const VARSTORE = 0x01; // keep the value in the mouse's own memory
const POLLING_CODES = { 1000: 0x01, 500: 0x02, 125: 0x08 };
const DPI_MIN = 100;
const DPI_MAX = 30000;

function clampDpi(v) {
  const n = Math.round(Number(v));
  return Number.isFinite(n) ? Math.max(DPI_MIN, Math.min(DPI_MAX, n)) : null;
}

/** Arguments for "set DPI": storage, X (big endian), Y (big endian), two zeros. */
function dpiArgs(x, y = x) {
  return [VARSTORE, x >> 8, x & 0xff, y >> 8, y & 0xff, 0, 0];
}

function decodeDpi(report) {
  return { x: (report[9] << 8) | report[10], y: (report[11] << 8) | report[12] };
}

function decodePolling(code) {
  const hit = Object.entries(POLLING_CODES).find(([, c]) => c === code);
  return hit ? Number(hit[0]) : null;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Remembers which interface path + transaction id worked per PID.
const cache = new Map();

function buildReport(tid, cmd, args = []) {
  const r = Buffer.alloc(REPORT_LEN);
  r[0] = STATUS.NEW;
  r[1] = tid;
  r[5] = cmd.size;
  r[6] = cmd.cls;
  r[7] = cmd.id;
  for (let i = 0; i < args.length; i++) r[8 + i] = args[i];
  let crc = 0;
  for (let i = 2; i < 88; i++) crc ^= r[i];
  r[88] = crc;
  return r;
}

function parseResponse(res, cmd) {
  if (!res) return null;
  const b = Buffer.from(res);
  // Windows hidapi includes the report id as the first byte; others may not.
  for (const off of [1, 0]) {
    if (b.length >= off + REPORT_LEN && b[off + 6] === cmd.cls && b[off + 7] === cmd.id) {
      return b.subarray(off, off + REPORT_LEN);
    }
  }
  return null;
}

async function listHid() {
  if (!HID) return [];
  try {
    if (typeof HID.devicesAsync === 'function') return await HID.devicesAsync();
    return HID.devices();
  } catch {
    return [];
  }
}

async function openPath(path) {
  if (HID.HIDAsync && typeof HID.HIDAsync.open === 'function') {
    return await HID.HIDAsync.open(path);
  }
  return new HID.HID(path);
}

async function closeDev(dev) {
  try {
    await dev.close();
  } catch {
    /* ignore */
  }
}

async function transact(dev, tid, cmd, args = []) {
  const out = Array.from(Buffer.concat([Buffer.from([0x00]), buildReport(tid, cmd, args)]));
  try {
    await dev.sendFeatureReport(out);
  } catch {
    return null; // wrong interface/collection for feature reports
  }
  for (let attempt = 0; attempt < 6; attempt++) {
    await sleep(attempt === 0 ? 40 : 80);
    let res;
    try {
      res = await dev.getFeatureReport(0, REPORT_LEN + 1);
    } catch {
      return null;
    }
    const p = parseResponse(res, cmd);
    if (!p) continue;
    if (p[0] === STATUS.BUSY || p[0] === STATUS.NEW) continue;
    return p;
  }
  return null;
}

/** Group Razer HID interfaces by PID, best candidates first. */
async function findCandidates() {
  const all = await listHid();
  const groups = new Map();
  for (const d of all) {
    if (d.vendorId !== VENDOR_ID) continue;
    const info = lookup(d.productId);
    if (!info) continue;
    if (!groups.has(d.productId)) groups.set(d.productId, { info, interfaces: [] });
    groups.get(d.productId).interfaces.push(d);
  }
  for (const g of groups.values()) {
    const score = (d) =>
      (d.interface === 0 ? 0 : 10) + (d.usagePage === 0x0001 && d.usage === 0x0002 ? 0 : 3);
    g.interfaces.sort((a, b) => score(a) - score(b));
  }
  // Wired first: when the cable is plugged in it reports charging reliably.
  return [...groups.values()].sort(
    (a, b) => (a.info.connection === 'wired' ? 0 : 1) - (b.info.connection === 'wired' ? 0 : 1)
  );
}

async function queryGroup(group) {
  const { info } = group;
  const cached = cache.get(info.pid);
  let paths = group.interfaces.map((i) => i.path);
  if (cached && paths.includes(cached.path)) paths = [cached.path, ...paths.filter((p) => p !== cached.path)];
  const tids = [...new Set([cached?.tid, info.tid, ...FALLBACK_TIDS].filter((t) => t != null))];

  let sawTimeout = false;
  for (const path of paths) {
    let dev;
    try {
      dev = await openPath(path);
    } catch {
      continue;
    }
    try {
      for (const tid of tids) {
        const bat = await transact(dev, tid, CMD_BATTERY);
        if (!bat) continue;
        if (bat[0] === STATUS.TIMEOUT || bat[0] === STATUS.FAIL) {
          // Dongle answered but the mouse didn't: asleep / off / out of range.
          sawTimeout = true;
          break;
        }
        if (bat[0] !== STATUS.OK) continue;
        const raw = bat[9];
        const chg = await transact(dev, tid, CMD_CHARGING);
        const charging = !!(chg && chg[0] === STATUS.OK && chg[9] === 1);
        cache.set(info.pid, { path, tid });
        if (info.connection === 'wireless' && raw === 0 && !charging) {
          sawTimeout = true;
          break;
        }
        return {
          status: 'ok',
          level: Math.max(0, Math.min(100, Math.round((raw / 255) * 100))),
          raw,
          charging,
          deviceName: info.name,
          connection: info.connection,
          pid: info.pid,
          tid,
        };
      }
    } finally {
      await closeDev(dev);
    }
    if (sawTimeout) break;
  }
  return {
    status: sawTimeout ? 'asleep' : 'error',
    deviceName: info.name,
    connection: info.connection,
    pid: info.pid,
  };
}

let busy = false;

// One conversation with the mouse at a time, so a battery poll never interleaves with a settings change.
let chain = Promise.resolve();
function exclusive(fn) {
  const run = chain.then(fn, fn);
  chain = run.catch(() => {});
  return run;
}

/** Opens the first mouse that answers and runs fn(dev, tid, info). */
async function withMouse(preferredPid, fn) {
  if (!HID) return { ok: false, error: 'node-hid failed to load' };
  let groups = await findCandidates();
  if (preferredPid) {
    groups = [...groups.filter((g) => g.info.pid === preferredPid), ...groups.filter((g) => g.info.pid !== preferredPid)];
  }
  if (!groups.length) return { ok: false, error: 'No supported mouse found.' };
  for (const group of groups) {
    const { info } = group;
    const cached = cache.get(info.pid);
    const paths = group.interfaces.map((i) => i.path);
    if (cached && paths.includes(cached.path)) paths.unshift(cached.path);
    const tids = [...new Set([cached?.tid, info.tid, ...FALLBACK_TIDS].filter((t) => t != null))];
    for (const path of new Set(paths)) {
      let dev;
      try {
        dev = await openPath(path);
      } catch {
        continue;
      }
      try {
        for (const tid of tids) {
          const probe = await transact(dev, tid, CMD_GET_DPI, [VARSTORE]);
          if (!probe) continue;
          if (probe[0] !== STATUS.OK) break;
          cache.set(info.pid, { path, tid });
          return await fn(dev, tid, info);
        }
      } finally {
        await closeDev(dev);
      }
    }
  }
  return { ok: false, error: 'The mouse did not answer. Move it to wake it, then try again.' };
}

async function readSettings(dev, tid, info) {
  const d = await transact(dev, tid, CMD_GET_DPI, [VARSTORE]);
  const p = await transact(dev, tid, CMD_GET_POLLING);
  return {
    ok: true,
    deviceName: info.name,
    dpi: d && d[0] === STATUS.OK ? decodeDpi(d) : null,
    pollingRate: p && p[0] === STATUS.OK ? decodePolling(p[8]) : null,
  };
}

/** Reads DPI and polling rate. */
function getMouseSettings(opts = {}) {
  return exclusive(() => withMouse(opts.preferredPid, readSettings));
}

/** Sets DPI (same on both axes), then reads it back so the caller sees what the mouse really stored. */
function setDpi(value, opts = {}) {
  const dpi = clampDpi(value);
  if (dpi == null) return Promise.resolve({ ok: false, error: 'Enter a number for DPI.' });
  return exclusive(() =>
    withMouse(opts.preferredPid, async (dev, tid, info) => {
      const r = await transact(dev, tid, CMD_SET_DPI, dpiArgs(dpi));
      if (!r || r[0] !== STATUS.OK) return { ok: false, error: 'The mouse refused that DPI.' };
      return readSettings(dev, tid, info);
    })
  );
}

function setPollingRate(hz, opts = {}) {
  const code = POLLING_CODES[hz];
  if (!code) return Promise.resolve({ ok: false, error: 'Polling rate must be 125, 500 or 1000 Hz.' });
  return exclusive(() =>
    withMouse(opts.preferredPid, async (dev, tid, info) => {
      const r = await transact(dev, tid, CMD_SET_POLLING, [code]);
      if (!r || r[0] !== STATUS.OK) return { ok: false, error: 'The mouse refused that polling rate.' };
      return readSettings(dev, tid, info);
    })
  );
}

/**
 * Reads battery + charging state.
 * @param {{preferredPid?: number|null}} opts
 */
async function poll(opts = {}) {
  if (!HID) {
    return { status: 'error', error: 'node-hid failed to load: ' + (hidLoadError?.message || 'unknown') };
  }
  if (busy) return null;
  busy = true;
  return exclusive(() => pollOnce(opts));
}

async function pollOnce(opts) {
  try {
    let groups = await findCandidates();
    if (opts.preferredPid) {
      const pref = groups.filter((g) => g.info.pid === opts.preferredPid);
      if (pref.length) groups = [...pref, ...groups.filter((g) => g.info.pid !== opts.preferredPid)];
    }
    if (!groups.length) return { status: 'not_found' };
    let fallback = null;
    for (const g of groups) {
      const r = await queryGroup(g);
      if (r.status === 'ok') return r;
      if (!fallback || r.status === 'asleep') fallback = r;
    }
    return fallback;
  } catch (e) {
    return { status: 'error', error: e.message };
  } finally {
    busy = false;
  }
}

/** Lists detected Razer HID devices (for the Device page). */
async function scan() {
  const all = await listHid();
  const razer = all.filter((d) => d.vendorId === VENDOR_ID);
  const seen = new Map();
  for (const d of razer) {
    const info = lookup(d.productId);
    const key = d.productId;
    if (!seen.has(key)) {
      seen.set(key, {
        pid: d.productId,
        pidHex: '0x' + d.productId.toString(16).padStart(4, '0').toUpperCase(),
        name: info ? info.name : d.product || 'Unknown Razer device',
        connection: info ? info.connection : 'unknown',
        supported: !!info,
        interfaces: 0,
      });
    }
    seen.get(key).interfaces++;
  }
  return { hidAvailable: !!HID, error: hidLoadError?.message || null, devices: [...seen.values()] };
}

module.exports = {
  poll,
  scan,
  getMouseSettings,
  setDpi,
  setPollingRate,
  buildReport,
  parseResponse,
  clampDpi,
  dpiArgs,
  decodeDpi,
  decodePolling,
};
