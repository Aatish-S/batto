# Contributing to Batto

Thanks for helping out! Batto is a small Electron app, so it's easy to get going.

```powershell
git clone https://github.com/Aatish-S/batto.git
cd batto
npm install
npm run demo      # runs the app with a simulated battery cycle (no mouse needed)
npm test          # unit tests
npm run check     # syntax check of every source file
```

## Adding a device

Device PIDs live in [`src/devices.js`](src/devices.js) (they follow the [OpenRazer](https://github.com/openrazer/openrazer) project):

```js
{ pid: 0x00b7, name: 'DeathAdder V3 Pro', connection: 'wireless', tid: 0x1f },
```

- `connection` is `wired` (the mouse over its cable) or `wireless` (the 2.4 GHz dongle).
- `tid` is the Razer transaction id. If unsure, copy it from a similar model; Batto automatically falls back to the other common ids.
- Run `npm run probe` with the device plugged in to confirm the battery reading, then open a PR.

Don't know the PID? Open the app → **Device → Copy diagnostics for a bug report** and paste the result into a *Device support request* issue.

## Pull requests

- Keep changes focused, and add or update a test in `test/` when you touch logic (`src/util.js`, `src/estimator.js`, `src/store.js`, ...). Code that needs Electron should stay thin so the logic around it can be tested.
- Run `npm test` and `npm run check` before pushing; CI runs both.
- Never trust data from the renderer: new settings must be added to `DEFAULTS` in `src/store.js` (and to its `ENUMS` / `RANGES` tables if they have limits).
