const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { History } = require('../src/history');
const { writeFileAtomic, readJsonSafe } = require('../src/fsutil');

const tmpDir = () => fs.mkdtempSync(path.join(os.tmpdir(), 'batto-test-'));

test('writeFileAtomic creates directories and leaves no temp files', () => {
  const dir = tmpDir();
  const file = path.join(dir, 'a', 'b.json');
  writeFileAtomic(file, '{"ok":true}');
  assert.equal(fs.readFileSync(file, 'utf8'), '{"ok":true}');
  assert.deepEqual(fs.readdirSync(path.dirname(file)), ['b.json']);
});

test('readJsonSafe: missing file returns the fallback', () => {
  assert.equal(readJsonSafe(path.join(tmpDir(), 'nope.json'), 'fb'), 'fb');
});

test('readJsonSafe: corrupt file is moved aside, not destroyed', () => {
  const file = path.join(tmpDir(), 'bad.json');
  fs.writeFileSync(file, '{not json');
  assert.equal(readJsonSafe(file, null), null);
  assert.equal(fs.existsSync(file), false);
  assert.equal(fs.readFileSync(file + '.corrupt', 'utf8'), '{not json');
});

test('History persists samples and de-duplicates rapid identical readings', () => {
  const file = path.join(tmpDir(), 'history.json');
  const h = new History(file);
  assert.equal(h.add(80, false), true);
  assert.equal(h.add(80, false), false); // same level + state within 5 minutes
  assert.equal(h.add(79, false), true);
  assert.equal(h.add(79, true), true); // charging state changed
  h.flush();
  const again = new History(file);
  assert.equal(again.all().length, 3);
  assert.deepEqual(again.all().map((s) => s.l), [80, 79, 79]);
});

test('History prunes old samples and ignores malformed entries on load', () => {
  const file = path.join(tmpDir(), 'history.json');
  const old = Date.now() - 20 * 86400000;
  fs.writeFileSync(file, JSON.stringify([{ t: old, l: 50, c: 0 }, { t: 'x', l: 1 }, null, { t: Date.now() - 1000, l: 150, c: 1 }]));
  const h = new History(file);
  assert.equal(h.all().length, 2);
  assert.equal(h.all()[1].l, 100); // clamped
  h.add(60, false, 14); // 14-day retention drops the 20-day-old sample
  assert.ok(h.all().every((s) => s.t > old));
  h.flush();
});
