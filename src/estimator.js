// Estimates time-to-full / time-remaining from the current charge session.

const MIN_SPAN_H = 0.15; // need at least ~9 minutes of data
const MIN_DELTA = 2; // and at least 2% change
const WINDOW_H = 4; // only consider the most recent hours of a session

/** Returns samples belonging to the current (same charging state) session. */
function currentSession(samples, charging) {
  const c = charging ? 1 : 0;
  const out = [];
  for (let i = samples.length - 1; i >= 0; i--) {
    if (samples[i].c !== c) break;
    out.unshift(samples[i]);
  }
  return out;
}

/** Least-squares slope in % per hour. */
function slope(points) {
  const n = points.length;
  if (n < 2) return null;
  const t0 = points[0].t;
  let sx = 0, sy = 0, sxx = 0, sxy = 0;
  for (const p of points) {
    const x = (p.t - t0) / 3.6e6;
    sx += x; sy += p.l; sxx += x * x; sxy += x * p.l;
  }
  const d = n * sxx - sx * sx;
  if (d === 0) return null;
  return (n * sxy - sx * sy) / d;
}

function sessionRate(session) {
  if (session.length < 2) return null;
  const last = session[session.length - 1];
  const recent = session.filter((s) => last.t - s.t <= WINDOW_H * 3.6e6);
  const first = recent[0];
  const spanH = (last.t - first.t) / 3.6e6;
  if (spanH < MIN_SPAN_H || Math.abs(last.l - first.l) < MIN_DELTA) return null;
  return slope(recent);
}

/**
 * @returns {{minutes:number|null, kind:'charge'|'discharge', rate:number|null, learned:boolean}}
 */
function estimate(samples, level, charging, stats, fullLevel = 100) {
  const session = currentSession(samples, charging);
  let rate = sessionRate(session);
  let learned = false;
  if (charging) {
    if (!(rate > 0)) { rate = stats.chargeRate; learned = true; }
    if (!(rate > 0)) return { minutes: null, kind: 'charge', rate: null, learned };
    const target = Math.max(level, fullLevel);
    return { minutes: Math.max(0, ((target - level) / rate) * 60), kind: 'charge', rate, learned };
  }
  if (rate != null && rate < 0) rate = -rate;
  else { rate = stats.dischargeRate; learned = true; }
  if (!(rate > 0)) return { minutes: null, kind: 'discharge', rate: null, learned };
  return { minutes: (level / rate) * 60, kind: 'discharge', rate, learned };
}

/** When a session ends, fold its rate into the learned averages (EMA). */
function learnFromSession(samples, wasCharging, stats) {
  const session = currentSession(samples, wasCharging);
  const r = sessionRate(session);
  if (r == null) return stats;
  const ema = (old, v) => (old ? old * 0.6 + v * 0.4 : v);
  if (wasCharging && r > 0) return { ...stats, chargeRate: ema(stats.chargeRate, r) };
  if (!wasCharging && r < 0) return { ...stats, dischargeRate: ema(stats.dischargeRate, -r) };
  return stats;
}

module.exports = { estimate, learnFromSession, currentSession };
