const test = require('node:test');
const assert = require('node:assert/strict');
const { estimate, learnFromSession, currentSession } = require('../src/estimator');

const H = 3.6e6;
const NOW = Date.UTC(2026, 0, 1, 12);
const noStats = () => ({ chargeRate: null, dischargeRate: null });

/** Builds samples every 30 minutes ending at NOW, with a constant rate in %/hour. */
function series({ start, ratePerHour, hours, charging }) {
  const out = [];
  for (let i = 0; i <= hours * 2; i++) {
    out.push({ t: NOW - (hours * H - i * 0.5 * H), l: Math.round(start + ratePerHour * i * 0.5), c: charging ? 1 : 0 });
  }
  return out;
}

test('currentSession only returns the trailing run with the same charging state', () => {
  const s = [
    { t: 1, l: 50, c: 0 },
    { t: 2, l: 60, c: 1 },
    { t: 3, l: 70, c: 1 },
  ];
  assert.equal(currentSession(s, true).length, 2);
  assert.equal(currentSession(s, false).length, 0);
});

test('discharge estimate follows the measured slope', () => {
  const samples = series({ start: 90, ratePerHour: -5, hours: 4, charging: false }); // 90 -> 70
  const est = estimate(samples, 70, false, noStats());
  assert.equal(est.kind, 'discharge');
  assert.equal(est.learned, false);
  assert.ok(Math.abs(est.rate - 5) < 0.2, `rate ${est.rate}`);
  assert.ok(Math.abs(est.minutes - (70 / 5) * 60) < 40, `minutes ${est.minutes}`);
});

test('charge estimate follows the measured slope and respects the charge target', () => {
  const samples = series({ start: 20, ratePerHour: 40, hours: 1, charging: true }); // 20 -> 60
  const full = estimate(samples, 60, true, noStats(), 100);
  assert.equal(full.kind, 'charge');
  assert.ok(Math.abs(full.minutes - 60) < 8, `minutes ${full.minutes}`);
  const toEighty = estimate(samples, 60, true, noStats(), 80);
  assert.ok(Math.abs(toEighty.minutes - 30) < 6, `minutes ${toEighty.minutes}`);
});

test('already past the target means zero minutes', () => {
  const samples = series({ start: 20, ratePerHour: 40, hours: 2, charging: true });
  assert.equal(estimate(samples, 100, true, noStats(), 90).minutes, 0);
});

test('falls back to learned rates when the session is too short', () => {
  const est = estimate([{ t: NOW, l: 50, c: 0 }], 50, false, { dischargeRate: 10 });
  assert.equal(est.learned, true);
  assert.equal(est.minutes, 300);
  const chg = estimate([{ t: NOW, l: 50, c: 1 }], 50, true, { chargeRate: 50 });
  assert.equal(chg.learned, true);
  assert.equal(chg.minutes, 60);
});

test('no data and no learned rate gives null minutes', () => {
  assert.equal(estimate([], 50, false, noStats()).minutes, null);
  assert.equal(estimate([], 50, true, noStats()).minutes, null);
});

test('learnFromSession folds a finished session into the EMA', () => {
  const samples = series({ start: 20, ratePerHour: 40, hours: 1, charging: true });
  const first = learnFromSession(samples, true, noStats());
  assert.ok(Math.abs(first.chargeRate - 40) < 2);
  const second = learnFromSession(samples, true, { chargeRate: 100 });
  assert.ok(second.chargeRate < 100 && second.chargeRate > 40);
});

test('learnFromSession ignores sessions that are too short', () => {
  const stats = { chargeRate: 33 };
  assert.equal(learnFromSession([{ t: NOW, l: 50, c: 1 }], true, stats), stats);
});
