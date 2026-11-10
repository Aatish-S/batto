const test = require('node:test');
const assert = require('node:assert/strict');
const { DEFAULTS, deepMerge, sanitizePatch, exportable } = require('../src/store');

test('deepMerge merges nested objects without mutating the base', () => {
  const base = { a: { b: 1, c: 2 }, d: [1] };
  const out = deepMerge(base, { a: { b: 9 }, d: [2, 3] });
  assert.deepEqual(out, { a: { b: 9, c: 2 }, d: [2, 3] });
  assert.equal(base.a.b, 1);
});

test('sanitizePatch drops unknown sections and keys', () => {
  assert.deepEqual(sanitizePatch({ evil: { x: 1 }, appearance: { nope: 1, glow: false } }), { appearance: { glow: false } });
  assert.deepEqual(sanitizePatch({ constructor: { a: 1 } }), {});
  assert.deepEqual(sanitizePatch(JSON.parse('{"__proto__":{"polluted":true}}')), {});
  assert.equal({}.polluted, undefined);
});

test('sanitizePatch rejects wrong types', () => {
  assert.deepEqual(sanitizePatch({ appearance: { glow: 'yes', scale: '2', style: 5 } }), {});
  assert.deepEqual(sanitizePatch(null), {});
  assert.deepEqual(sanitizePatch('x'), {});
});

test('sanitizePatch clamps numbers into their range', () => {
  const out = sanitizePatch({ appearance: { scale: 99, opacity: -4 }, alerts: { volume: 7 }, device: { pollSeconds: 0 } });
  assert.equal(out.appearance.scale, 3);
  assert.equal(out.appearance.opacity, 0.15);
  assert.equal(out.alerts.volume, 1);
  assert.equal(out.device.pollSeconds, 5);
  assert.deepEqual(sanitizePatch({ appearance: { scale: NaN } }), {});
});

test('sanitizePatch validates enums, colors and times', () => {
  assert.deepEqual(sanitizePatch({ appearance: { style: 'bar' } }), { appearance: { style: 'bar' } });
  assert.deepEqual(sanitizePatch({ appearance: { style: 'rainbow' } }), {});
  assert.deepEqual(sanitizePatch({ appearance: { highColor: '#0f0' } }), { appearance: { highColor: '#0f0' } });
  assert.deepEqual(sanitizePatch({ appearance: { highColor: 'red; background:url(x)' } }), {});
  assert.deepEqual(sanitizePatch({ alerts: { quietStart: '22:30' } }), { alerts: { quietStart: '22:30' } });
  assert.deepEqual(sanitizePatch({ alerts: { quietStart: '25:99' } }), {});
});

test('sanitizePatch strips CSS-breaking characters from the font name', () => {
  const out = sanitizePatch({ appearance: { font: "Segoe UI'; background:url(//evil)" } });
  assert.match(out.appearance.font, /^[\w .-]+$/);
  assert.ok(!out.appearance.font.includes("'"));
  assert.deepEqual(sanitizePatch({ appearance: { font: "'';;" } }), {});
});

test('sanitizePatch handles widget position and protects internal fields', () => {
  assert.deepEqual(sanitizePatch({ widget: { x: null, y: 120.4 } }), { widget: { x: null, y: 120 } });
  assert.deepEqual(sanitizePatch({ widget: { x: 'a' } }), {});
  assert.deepEqual(sanitizePatch({ general: { firstRun: true } }), {});
  assert.deepEqual(sanitizePatch({ stats: { chargeRate: 5 } }), {});
  assert.deepEqual(sanitizePatch({ stats: { chargeRate: 5, bogus: 1 } }, { allowStats: true }), { stats: { chargeRate: 5 } });
});

test('every default value passes its own validation', () => {
  const copy = JSON.parse(JSON.stringify(DEFAULTS));
  copy.widget.x = 10;
  copy.widget.y = 10;
  const out = sanitizePatch(copy, { allowStats: true });
  for (const [section, vals] of Object.entries(DEFAULTS)) {
    for (const key of Object.keys(vals)) {
      if (section === 'general' && key === 'firstRun') continue;
      if (section === 'stats' && vals[key] == null) continue;
      if (section === 'widget' && (key === 'x' || key === 'y')) continue;
      assert.ok(key in (out[section] || {}), `${section}.${key} was rejected`);
    }
  }
});

test('exportable omits machine-specific data', () => {
  const data = JSON.parse(JSON.stringify(DEFAULTS));
  const out = exportable(data);
  assert.equal(out.stats, undefined);
  assert.equal(out.widget.x, undefined);
  assert.equal(out.general.firstRun, undefined);
  assert.equal(out.appearance.style, DEFAULTS.appearance.style);
  assert.notEqual(data.stats, undefined); // original untouched
});
