const test = require('node:test');
const assert = require('node:assert/strict');
const { inQuietHours, fmtMin, lowBatteryDecision, toMinutes } = require('../src/util');

const at = (h, m = 0) => new Date(2026, 0, 1, h, m);

test('toMinutes parses HH:MM', () => {
  assert.equal(toMinutes('00:00'), 0);
  assert.equal(toMinutes('08:30'), 510);
  assert.equal(toMinutes('garbage'), 0);
});

test('inQuietHours: disabled', () => {
  assert.equal(inQuietHours({ quietHours: false, quietStart: '23:00', quietEnd: '08:00' }, at(2)), false);
});

test('inQuietHours: window wrapping past midnight', () => {
  const a = { quietHours: true, quietStart: '23:00', quietEnd: '08:00' };
  assert.equal(inQuietHours(a, at(23, 30)), true);
  assert.equal(inQuietHours(a, at(2)), true);
  assert.equal(inQuietHours(a, at(7, 59)), true);
  assert.equal(inQuietHours(a, at(8)), false);
  assert.equal(inQuietHours(a, at(12)), false);
});

test('inQuietHours: same-day window and empty window', () => {
  const a = { quietHours: true, quietStart: '13:00', quietEnd: '15:00' };
  assert.equal(inQuietHours(a, at(14)), true);
  assert.equal(inQuietHours(a, at(15)), false);
  assert.equal(inQuietHours({ quietHours: true, quietStart: '10:00', quietEnd: '10:00' }, at(10)), false);
});

test('fmtMin', () => {
  assert.equal(fmtMin(0.2), '<1m');
  assert.equal(fmtMin(45), '45m');
  assert.equal(fmtMin(60), '1h');
  assert.equal(fmtMin(200), '3h 20m');
  assert.equal(fmtMin(59.7), '1h'); // rounds up to a whole hour instead of "0h 60m"
  assert.equal(fmtMin(60 * 50), '2d 2h');
  assert.equal(fmtMin(null), '—');
  assert.equal(fmtMin(Infinity), '—');
});

const ALERTS = { lowEnabled: true, lowLevel: 20, criticalEnabled: true, criticalLevel: 10, repeatMinutes: 15 };
const fresh = () => ({ low: false, critical: false, lastLowAt: 0 });

test('lowBatteryDecision: nothing above the thresholds', () => {
  assert.equal(lowBatteryDecision(ALERTS, 55, fresh()), null);
});

test('lowBatteryDecision: low fires once, then repeats on schedule', () => {
  const m = fresh();
  const t0 = 1_000_000;
  assert.deepEqual(lowBatteryDecision(ALERTS, 19, m, t0), { kind: 'low', urgent: false });
  assert.equal(lowBatteryDecision(ALERTS, 18, m, t0 + 60_000), null);
  assert.deepEqual(lowBatteryDecision(ALERTS, 17, m, t0 + 15 * 60_000), { kind: 'repeat', urgent: false });
});

test('lowBatteryDecision: critical is urgent and escalates from low', () => {
  const m = fresh();
  lowBatteryDecision(ALERTS, 19, m, 1);
  assert.deepEqual(lowBatteryDecision(ALERTS, 9, m, 2), { kind: 'critical', urgent: true });
  assert.equal(lowBatteryDecision(ALERTS, 8, m, 3), null);
});

test('lowBatteryDecision: critical still repeats when the low alert is disabled', () => {
  const a = { ...ALERTS, lowEnabled: false };
  const m = fresh();
  assert.deepEqual(lowBatteryDecision(a, 9, m, 0), { kind: 'critical', urgent: true });
  assert.deepEqual(lowBatteryDecision(a, 8, m, 16 * 60_000), { kind: 'repeat', urgent: true });
});

test('lowBatteryDecision: re-arms only after the level recovers past the hysteresis band', () => {
  const m = fresh();
  lowBatteryDecision(ALERTS, 19, m, 0);
  assert.equal(lowBatteryDecision(ALERTS, 21, m, 1), null); // inside the band: still armed off
  assert.equal(m.low, true);
  assert.equal(lowBatteryDecision(ALERTS, 40, m, 2), null);
  assert.equal(m.low, false);
  assert.deepEqual(lowBatteryDecision(ALERTS, 19, m, 3), { kind: 'low', urgent: false });
});

test('lowBatteryDecision: repeats can be turned off', () => {
  const a = { ...ALERTS, repeatMinutes: 0 };
  const m = fresh();
  lowBatteryDecision(a, 15, m, 0);
  assert.equal(lowBatteryDecision(a, 14, m, 10 * 3600_000), null);
});
