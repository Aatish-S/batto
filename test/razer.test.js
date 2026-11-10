const test = require('node:test');
const assert = require('node:assert/strict');
const { buildReport, parseResponse } = require('../src/razer');
const { DEVICES, VENDOR_ID, lookup, supported } = require('../src/devices');

const BATTERY = { cls: 0x07, id: 0x80, size: 0x02 };

test('buildReport lays out a 90-byte Razer report with a valid CRC', () => {
  const r = buildReport(0x1f, BATTERY);
  assert.equal(r.length, 90);
  assert.equal(r[0], 0x00); // status: new
  assert.equal(r[1], 0x1f); // transaction id
  assert.equal(r[5], 0x02); // data size
  assert.equal(r[6], 0x07); // command class
  assert.equal(r[7], 0x80); // command id
  let crc = 0;
  for (let i = 2; i < 88; i++) crc ^= r[i];
  assert.equal(r[88], crc);
  assert.equal(crc, 0x02 ^ 0x07 ^ 0x80);
});

test('parseResponse accepts reports with or without the leading report id', () => {
  const rep = buildReport(0x1f, BATTERY);
  rep[0] = 0x02;
  rep[9] = 200;
  const withId = Buffer.concat([Buffer.from([0x00]), rep]);
  assert.equal(parseResponse(withId, BATTERY)[9], 200);
  assert.equal(parseResponse(rep, BATTERY)[9], 200);
});

test('parseResponse rejects replies for a different command or short buffers', () => {
  const rep = buildReport(0x1f, { cls: 0x07, id: 0x84, size: 0x02 });
  assert.equal(parseResponse(rep, BATTERY), null);
  assert.equal(parseResponse(rep.subarray(0, 20), BATTERY), null);
  assert.equal(parseResponse(null, BATTERY), null);
});

test('device table has unique PIDs and sane fields', () => {
  const pids = DEVICES.map((d) => d.pid);
  assert.equal(new Set(pids).size, pids.length, 'duplicate PID in devices.js');
  assert.equal(VENDOR_ID, 0x1532);
  for (const d of DEVICES) {
    assert.ok(['wired', 'wireless'].includes(d.connection), `${d.name}: bad connection`);
    assert.ok(Number.isInteger(d.tid) && d.tid > 0 && d.tid <= 0xff, `${d.name}: bad transaction id`);
    assert.ok(d.pid > 0 && d.pid <= 0xffff);
  }
});

test('lookup and supported() agree with the table', () => {
  assert.equal(lookup(0x00b7).name, 'DeathAdder V3 Pro');
  assert.equal(lookup(0xdead), null);
  assert.equal(supported().length, DEVICES.length);
});
