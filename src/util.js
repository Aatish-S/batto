// Small pure helpers shared by the main process (kept free of Electron imports so they can be unit-tested).

/** "HH:MM" -> minutes since midnight. */
function toMinutes(s) {
  const [h, m] = String(s).split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
}

/**
 * True when `now` falls inside the configured quiet-hours window.
 * Handles windows that wrap past midnight (e.g. 23:00 -> 08:00).
 */
function inQuietHours(alerts, now = new Date()) {
  if (!alerts || !alerts.quietHours) return false;
  const cur = now.getHours() * 60 + now.getMinutes();
  const st = toMinutes(alerts.quietStart);
  const en = toMinutes(alerts.quietEnd);
  if (st === en) return false;
  return st < en ? cur >= st && cur < en : cur >= st || cur < en;
}

/** Compact duration label: 45m, 3h 20m, 2d 4h. */
function fmtMin(m) {
  if (m == null || !isFinite(m)) return '—';
  if (m < 1) return '<1m';
  m = Math.round(m); // round first so 59.7 becomes "1h", never "60m" or "0h 60m"
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  const min = m % 60;
  if (h < 24) return min ? `${h}h ${min}m` : `${h}h`;
  return `${Math.floor(h / 24)}d ${h % 24}h`;
}

/**
 * Decides which low-battery notification (if any) to fire.
 * `memory` is a mutable bookkeeping object: { low, critical, lastLowAt }.
 * Returns null or { kind: 'critical'|'low'|'repeat', urgent: boolean }.
 */
function lowBatteryDecision(alerts, level, memory, now = Date.now()) {
  const isCritical = !!alerts.criticalEnabled && level <= alerts.criticalLevel;
  const isLow = isCritical || (!!alerts.lowEnabled && level <= alerts.lowLevel);

  // Hysteresis: only re-arm once the level has climbed a little above the threshold.
  if (!isCritical && level > alerts.criticalLevel + 2) memory.critical = false;
  const rearmAbove = Math.max(alerts.lowEnabled ? alerts.lowLevel : 0, alerts.criticalEnabled ? alerts.criticalLevel : 0) + 2;
  if (!isLow && level > rearmAbove) memory.low = false;

  if (isCritical && !memory.critical) {
    memory.critical = true;
    memory.low = true;
    memory.lastLowAt = now;
    return { kind: 'critical', urgent: true };
  }
  if (isLow) {
    if (!memory.low) {
      memory.low = true;
      memory.lastLowAt = now;
      return { kind: 'low', urgent: false };
    }
    if (alerts.repeatMinutes > 0 && now - memory.lastLowAt >= alerts.repeatMinutes * 60000) {
      memory.lastLowAt = now;
      return { kind: 'repeat', urgent: isCritical };
    }
  }
  return null;
}

module.exports = { toMinutes, inQuietHours, fmtMin, lowBatteryDecision };
