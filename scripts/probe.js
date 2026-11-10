// Command-line probe: prints what Batto sees, without the UI.
// Run with:  npm run probe
const razer = require('../src/razer');

(async () => {
  const scan = await razer.scan();
  console.log('HID available:', scan.hidAvailable, scan.error || '');
  console.table(scan.devices);
  const r = await razer.poll();
  console.log('Battery reading:', r);
})();
