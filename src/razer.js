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

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Remembers which interface path + transaction id worked per PID.
const cache = new Map();

function buildReport(tid, cmd) {
  const r = Buffer.alloc(REPORT_LEN);
  r[0] = STATUS.NEW;
  r[1] = tid;
  r[5] = cmd.size;
  r[6] = cmd.cls;
  r[7] = cmd.id;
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

async function transact(dev, tid, cmd) {
  const out = Array.from(Buffer.concat([Buffer.from([0x00]), buildReport(tid, cmd)]));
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

module.exports = { poll, scan, buildReport, parseResponse };
