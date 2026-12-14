const {
  app,
  BrowserWindow,
  Tray,
  Menu,
  ipcMain,
  nativeImage,
  Notification,
  screen,
  globalShortcut,
  shell,
  dialog,
  powerMonitor,
} = require('electron');
const os = require('os');
const path = require('path');
const fs = require('fs');
const { Store, sanitizePatch, exportable } = require('./store');
const { History } = require('./history');
const razer = require('./razer');
const devices = require('./devices');
const estimator = require('./estimator');
const { inQuietHours: isQuietNow, fmtMin, lowBatteryDecision } = require('./util');
const { writeFileAtomic } = require('./fsutil');

if (!app.requestSingleInstanceLock()) {
  app.quit();
  process.exit(0);
}

app.setAppUserModelId('com.batto.app');

const ASSETS = path.join(__dirname, '..', 'assets');
const PRELOAD = path.join(__dirname, 'preload.js');

function logoPath() {
  for (const f of ['logo.png', 'logo.jpg', 'logo-source.jpg']) {
    const p = path.join(ASSETS, f);
    if (fs.existsSync(p)) return p;
  }
  return null;
}
function logoImage(size) {
  const p = logoPath();
  if (!p) return nativeImage.createEmpty();
  const img = nativeImage.createFromPath(p);
  return size ? img.resize({ width: size, height: size, quality: 'best' }) : img;
}

let store, history;
let widgetWin = null;
let settingsWin = null;
let tray = null;
let pollTimer = null;
let dragTimer = null;
let quitting = false;
let currentHotkey = null;

const state = {
  status: 'searching', // searching | ok | asleep | not_found | error
  level: null,
  charging: false,
  deviceName: null,
  connection: null,
  pid: null,
  lastUpdated: null,
  lastSeen: null,
  estimate: null,
  error: null,
  demo: false,
};

// Alert bookkeeping
const alertState = { low: false, critical: false, full: false, lastLowAt: 0 };

// Set when the user explicitly shows the widget while "auto-hide above X%" is hiding it.
let autoHideOverride = false;

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */

const S = () => store.get();

function broadcast(channel, payload) {
  for (const w of [widgetWin, settingsWin]) {
    if (w && !w.isDestroyed()) w.webContents.send(channel, payload);
  }
}

/** Locks a window down: no popups, no navigation away from the bundled UI. */
function hardenWindow(win) {
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (e, url) => {
    if (!url.startsWith('file://')) e.preventDefault();
  });
}

function notify(title, body, { sound = true, flash = false, urgent = false } = {}) {
  const quiet = isQuietNow(S().alerts);
  if (Notification.isSupported()) {
    const n = new Notification({
      title,
      body,
      icon: logoImage(128),
      silent: true,
      urgency: urgent ? 'critical' : 'normal',
    });
    n.on('click', () => openSettings());
    n.show();
  }
  const a = S().alerts;
  if (sound && a.sound && !quiet && widgetWin) {
    widgetWin.webContents.send('play-sound', { type: urgent ? 'alert' : a.soundType, volume: a.volume });
  }
  if (flash && a.flashWidget && widgetWin) widgetWin.webContents.send('flash', { urgent });
}

/* ------------------------------------------------------------------ */
/* Polling                                                             */
/* ------------------------------------------------------------------ */

let demoStart = Date.now();
function demoReading() {
  // A sped-up fake cycle: discharge 100 -> 8 then charge back to 100.
  const t = ((Date.now() - demoStart) / 1000) % 240;
  let level, charging;
  if (t < 180) {
    level = Math.round(100 - (t / 180) * 92);
    charging = false;
  } else {
    level = Math.round(8 + ((t - 180) / 60) * 92);
    charging = true;
  }
  return {
    status: 'ok',
    level,
    charging,
    deviceName: 'DeathAdder V3 Pro (demo)',
    connection: charging ? 'wired' : 'wireless',
    pid: 0x00b7,
  };
}

/* ------------------------------------------------------------------ */
/* Mouse settings (DPI and polling rate)                               */
/* ------------------------------------------------------------------ */

const DPI_PRESETS = [400, 800, 1200, 1600, 3200];
const demoMouse = { ok: true, deviceName: 'DeathAdder V3 Pro (demo)', dpi: { x: 1600, y: 1600 }, pollingRate: 1000 };
let mouse = null; // last values read from the mouse

const isDemo = () => S().device.demoMode || process.argv.includes('--demo');

async function mouseCall(action, value) {
  const opts = { preferredPid: S().device.preferredPid || null };
  let r;
  if (isDemo()) {
    const dpi = razer.clampDpi(value);
    if (action === 'dpi' && dpi != null) demoMouse.dpi = { x: dpi, y: dpi };
    if (action === 'polling' && [125, 500, 1000].includes(value)) demoMouse.pollingRate = value;
    r = { ...demoMouse };
  } else if (action === 'dpi') r = await razer.setDpi(value, opts);
  else if (action === 'polling') r = await razer.setPollingRate(value, opts);
  else r = await razer.getMouseSettings(opts);
  if (r.ok) {
    mouse = r;
    rebuildTrayMenu();
  }
  return r;
}

function dpiMenu() {
  return {
    label: mouse && mouse.dpi ? `DPI: ${mouse.dpi.x}` : 'DPI',
    submenu: DPI_PRESETS.map((v) => ({
      label: String(v),
      type: 'radio',
      checked: !!(mouse && mouse.dpi && mouse.dpi.x === v),
      click: async () => {
        const r = await mouseCall('dpi', v);
        if (!r.ok) notify('DPI not changed', r.error, { sound: false });
      },
    })),
  };
}

async function doPoll() {
  const s = S();
  const demo = s.device.demoMode || process.argv.includes('--demo');
  const r = demo ? demoReading() : await razer.poll({ preferredPid: s.device.preferredPid || null });
  if (!r) return; // poll already in progress
  applyReading(r, demo);
}

function applyReading(r, demo) {
  const prev = { ...state };
  const s = S();
  state.demo = demo;
  state.lastUpdated = Date.now();
  state.status = r.status;
  state.error = r.error || null;
  if (r.deviceName) state.deviceName = r.deviceName;
  if (r.connection) state.connection = r.connection;
  if (r.pid) state.pid = r.pid;

  if (r.status === 'ok') {
    state.level = r.level;
    state.charging = r.charging;
    state.lastSeen = Date.now();

    if (!demo) {
      // Charging session transitions -> learn rates and stats
      if (prev.status === 'ok' && prev.charging !== r.charging) {
        const stats = estimator.learnFromSession(history.all(), prev.charging, s.stats);
        if (r.charging) {
          stats.lastChargeStart = Date.now();
          stats.chargeSessions = (stats.chargeSessions || 0) + 1;
        }
        store.patch({ stats });
      }
      history.add(r.level, r.charging, s.general.historyDays);
      if (r.level >= s.alerts.fullLevel && r.charging && !(prev.level >= s.alerts.fullLevel)) {
        // record the last time it reached full
        store.patch({ stats: { lastFullCharge: Date.now() } });
      }
      state.estimate = estimator.estimate(history.all(), r.level, r.charging, S().stats, s.alerts.fullLevel);
    } else {
      state.estimate = r.charging
        ? { minutes: ((100 - r.level) / 92) * 60, kind: 'charge', rate: 92, learned: false }
        : { minutes: (r.level / 30) * 60, kind: 'discharge', rate: 30, learned: false };
    }
    checkAlerts(prev);
  } else {
    if (r.status === 'not_found') state.estimate = null;
    if (
      s.alerts.disconnectEnabled &&
      prev.status === 'ok' &&
      (r.status === 'not_found' || r.status === 'asleep')
    ) {
      notify('Mouse disconnected', `${prev.deviceName || 'Your mouse'} is ${r.status === 'asleep' ? 'asleep or out of range' : 'no longer detected'}.`, { sound: false });
    }
  }

  broadcast('state', state);
  updateTray();
  updateWidgetVisibility();
  if (settingsWin && !settingsWin.isDestroyed()) settingsWin.webContents.send('history', history.all());
}

function checkAlerts(prev) {
  const a = S().alerts;
  const lvl = state.level;
  const name = state.deviceName || 'Mouse';
  const wasOk = prev.status === 'ok' && prev.level != null;

  // Charge start / stop
  if (wasOk && prev.charging !== state.charging && a.chargeChangeEnabled) {
    notify(
      state.charging ? 'Charging started' : 'Charging stopped',
      `${name} is at ${lvl}%` + (state.charging ? ' and charging.' : '.'),
      { sound: false }
    );
  }

  if (state.charging) {
    alertState.low = false;
    alertState.critical = false;
    if (a.fullEnabled && lvl >= a.fullLevel && !alertState.full) {
      alertState.full = true;
      notify('Fully charged', `${name} reached ${lvl}%. You can unplug it.`, { flash: true });
    }
    return;
  }
  alertState.full = false;

  const d = lowBatteryDecision(a, lvl, alertState);
  if (!d) return;
  if (d.kind === 'critical') notify('Battery critical', `${name} is at ${lvl}%. Plug it in now!`, { flash: true, urgent: true });
  else if (d.kind === 'low') notify('Battery low', `${name} is at ${lvl}%. Time to charge.`, { flash: true });
  else notify('Still low on battery', `${name} is at ${lvl}%.`, { flash: true, urgent: d.urgent });
}

function scheduleNextPoll(delayMs) {
  clearTimeout(pollTimer);
  const d = S().device;
  const demo = d.demoMode || process.argv.includes('--demo');
  let ms = delayMs;
  if (ms == null) {
    if (demo) ms = 1500;
    else if (state.status !== 'ok') ms = Math.min(d.pollSeconds, 15) * 1000;
    else ms = (state.charging ? d.chargingPollSeconds : d.pollSeconds) * 1000;
  }
  pollTimer = setTimeout(async () => {
    try {
      await doPoll();
    } catch (e) {
      console.error(e);
    }
    scheduleNextPoll();
  }, Math.max(1000, ms));
}

async function pollNow() {
  clearTimeout(pollTimer);
  try {
    await doPoll();
  } finally {
    scheduleNextPoll();
  }
  return state;
}

/* ------------------------------------------------------------------ */
/* Widget window                                                       */
/* ------------------------------------------------------------------ */

function defaultWidgetPos() {
  const wa = screen.getPrimaryDisplay().workArea;
  return { x: wa.x + wa.width - 240, y: wa.y + wa.height - 200 };
}

function posIsVisible(x, y) {
  return screen.getAllDisplays().some((d) => {
    const b = d.workArea;
    return x >= b.x - 50 && y >= b.y - 50 && x < b.x + b.width - 30 && y < b.y + b.height - 30;
  });
}

function createWidget() {
  const w = S().widget;
  let { x, y } = w;
  if (x == null || y == null || !posIsVisible(x, y)) ({ x, y } = defaultWidgetPos());

  widgetWin = new BrowserWindow({
    x,
    y,
    width: 200,
    height: 200,
    frame: false,
    transparent: true,
    resizable: false,
    maximizable: false,
    minimizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    hasShadow: false,
    alwaysOnTop: w.alwaysOnTop,
    show: false,
    backgroundColor: '#00000000',
    title: 'Batto Widget',
    icon: logoImage(),
    webPreferences: {
      preload: PRELOAD,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      backgroundThrottling: false,
    },
  });
  hardenWindow(widgetWin);
  if (w.alwaysOnTop) widgetWin.setAlwaysOnTop(true, 'floating');
  widgetWin.loadFile(path.join(__dirname, 'renderer', 'widget.html'));
  widgetWin.once('ready-to-show', () => {
    applyWidgetSettings();
    updateWidgetVisibility();
  });
  widgetWin.on('close', (e) => {
    if (!quitting) {
      e.preventDefault();
      store.patch({ widget: { visible: false } });
      updateWidgetVisibility();
      rebuildTrayMenu();
    }
  });
}

function applyWidgetSettings() {
  if (!widgetWin) return;
  const s = S();
  widgetWin.setAlwaysOnTop(!!s.widget.alwaysOnTop, 'floating');
  widgetWin.setOpacity(Math.max(0.15, Math.min(1, s.appearance.opacity)));
  widgetWin.setIgnoreMouseEvents(!!s.widget.clickThrough, { forward: true });
}

function shouldShowWidget() {
  const w = S().widget;
  if (!w.visible) return false;
  const autoHiding =
    w.autoHideAbove > 0 && state.status === 'ok' && !state.charging && state.level != null && state.level > w.autoHideAbove;
  // Once auto-hide stops applying (charging / battery dropped), forget any manual override.
  if (!autoHiding) autoHideOverride = false;
  return !autoHiding || autoHideOverride;
}

function updateWidgetVisibility() {
  if (!widgetWin || widgetWin.isDestroyed()) return;
  const show = shouldShowWidget();
  if (show && !widgetWin.isVisible()) widgetWin.showInactive();
  else if (!show && widgetWin.isVisible()) widgetWin.hide();
}

function toggleWidget(force) {
  // If auto-hide is currently hiding the widget, a "toggle" means "show it anyway" rather than "turn it off".
  const hiddenByAutoHide = S().widget.visible && widgetWin && !widgetWin.isDestroyed() && !widgetWin.isVisible() && !shouldShowWidget();
  let visible;
  if (typeof force === 'boolean') visible = force;
  else if (hiddenByAutoHide) visible = true;
  else visible = !S().widget.visible;
  autoHideOverride = visible;
  store.patch({ widget: { visible } });
  updateWidgetVisibility();
  rebuildTrayMenu();
  broadcast('settings', S());
}

function snapWidget() {
  if (!widgetWin || !S().widget.snapToEdges) return;
  const b = widgetWin.getBounds();
  const wa = screen.getDisplayMatching(b).workArea;
  const T = 18;
  let { x, y } = b;
  if (Math.abs(b.x - wa.x) < T) x = wa.x;
  if (Math.abs(b.x + b.width - (wa.x + wa.width)) < T) x = wa.x + wa.width - b.width;
  if (Math.abs(b.y - wa.y) < T) y = wa.y;
  if (Math.abs(b.y + b.height - (wa.y + wa.height)) < T) y = wa.y + wa.height - b.height;
  if (x !== b.x || y !== b.y) widgetWin.setPosition(x, y);
}

function saveWidgetPos() {
  if (!widgetWin) return;
  const [x, y] = widgetWin.getPosition();
  store.patch({ widget: { x, y } });
}

/* ------------------------------------------------------------------ */
/* Settings window                                                     */
/* ------------------------------------------------------------------ */

function openSettings(page) {
  if (settingsWin && !settingsWin.isDestroyed()) {
    if (settingsWin.isMinimized()) settingsWin.restore();
    settingsWin.show();
    settingsWin.focus();
    if (page) settingsWin.webContents.send('navigate', page);
    return;
  }
  settingsWin = new BrowserWindow({
    width: 1040,
    height: 720,
    minWidth: 860,
    minHeight: 560,
    title: 'Batto Settings',
    icon: logoImage(),
    backgroundColor: '#0d0f14',
    titleBarStyle: 'hidden',
    titleBarOverlay: { color: '#0d0f14', symbolColor: '#c9ced8', height: 40 },
    show: false,
    webPreferences: { preload: PRELOAD, contextIsolation: true, nodeIntegration: false, sandbox: true },
  });
  hardenWindow(settingsWin);
  settingsWin.loadFile(path.join(__dirname, 'renderer', 'settings.html'), page ? { hash: page } : undefined);
  settingsWin.once('ready-to-show', () => settingsWin.show());
  settingsWin.on('closed', () => (settingsWin = null));
}

/* ------------------------------------------------------------------ */
/* Tray                                                                */
/* ------------------------------------------------------------------ */

function trayLabel() {
  if (state.status === 'ok') {
    return `${state.deviceName}: ${state.level}%${state.charging ? ' (charging)' : ''}`;
  }
  if (state.status === 'asleep') return `${state.deviceName || 'Mouse'}: asleep / out of range`;
  if (state.status === 'not_found') return 'No Razer mouse detected';
  if (state.status === 'searching') return 'Searching for mouse…';
  return 'Could not read battery';
}

function createTray() {
  tray = new Tray(logoImage(16));
  tray.setToolTip('Batto');
  tray.on('click', () => toggleWidget());
  tray.on('double-click', () => openSettings());
  rebuildTrayMenu();
}

function rebuildTrayMenu() {
  if (!tray) return;
  const s = S();
  const menu = Menu.buildFromTemplate([
    { label: trayLabel(), enabled: false },
    { type: 'separator' },
    { label: 'Show widget', type: 'checkbox', checked: s.widget.visible, click: () => toggleWidget() },
    {
      label: 'Lock position',
      type: 'checkbox',
      checked: s.widget.locked,
      click: (mi) => setSettings({ widget: { locked: mi.checked } }),
    },
    {
      label: 'Click-through',
      type: 'checkbox',
      checked: s.widget.clickThrough,
      click: (mi) => setSettings({ widget: { clickThrough: mi.checked } }),
    },
    { label: 'Refresh now', click: () => pollNow() },
    dpiMenu(),
    { type: 'separator' },
    { label: 'Settings…', click: () => openSettings() },
    { label: 'Battery history…', click: () => openSettings('history') },
    { type: 'separator' },
    { label: 'Quit Batto', click: () => quit() },
  ]);
  tray.setContextMenu(menu);
}

function updateTray() {
  if (!tray) return;
  const extra = state.estimate?.minutes != null && state.status === 'ok' ? ` · ${fmtMin(state.estimate.minutes)} ${state.charging ? 'to full' : 'left'}` : '';
  tray.setToolTip(`Batto — ${trayLabel()}${extra}`);
  rebuildTrayMenu();
  if (!S().general.trayPercent) tray.setImage(logoImage(16));
}

/* ------------------------------------------------------------------ */
/* Settings application                                                */
/* ------------------------------------------------------------------ */

function registerHotkey(accel) {
  if (currentHotkey) {
    try {
      globalShortcut.unregister(currentHotkey);
    } catch {
      /* ignore */
    }
    currentHotkey = null;
  }
  if (!accel) return true;
  try {
    const ok = globalShortcut.register(accel, () => toggleWidget());
    if (ok) currentHotkey = accel;
    return ok;
  } catch {
    return false;
  }
}

function applyLoginItem() {
  try {
    const openAtLogin = !!S().general.startWithWindows;
    if (app.isPackaged) app.setLoginItemSettings({ openAtLogin });
    else app.setLoginItemSettings({ openAtLogin, path: process.execPath, args: [app.getAppPath()] });
  } catch {
    /* ignore */
  }
}

function setSettings(patch) {
  const before = JSON.stringify(S().device);
  const prevHotkey = S().general.hotkey;
  store.patch(patch);
  const s = S();
  let hotkeyOk = true;
  if (patch.general && 'hotkey' in patch.general && patch.general.hotkey !== prevHotkey) {
    hotkeyOk = registerHotkey(s.general.hotkey);
  }
  if (patch.general && 'startWithWindows' in patch.general) applyLoginItem();
  if (patch.widget && 'visible' in patch.widget) updateWidgetVisibility();
  if (patch.widget && patch.widget.x === null && widgetWin) {
    const p = defaultWidgetPos();
    const b = widgetWin.getBounds();
    const wa = screen.getPrimaryDisplay().workArea;
    widgetWin.setPosition(Math.min(p.x, wa.x + wa.width - b.width - 16), Math.min(p.y, wa.y + wa.height - b.height - 16));
    saveWidgetPos();
  }
  applyWidgetSettings();
  updateWidgetVisibility();
  if (patch.general && 'trayPercent' in patch.general) updateTray();
  if (JSON.stringify(s.device) !== before) {
    if (patch.device && 'demoMode' in patch.device) demoStart = Date.now();
    pollNow();
  }
  rebuildTrayMenu();
  broadcast('settings', s);
  return { settings: s, hotkeyOk };
}

function quit() {
  quitting = true;
  app.quit();
}

/* ------------------------------------------------------------------ */
/* IPC                                                                 */
/* ------------------------------------------------------------------ */

function setupIpc() {
  ipcMain.handle('get-state', () => state);
  ipcMain.handle('get-settings', () => S());
  // Renderer input is validated: unknown keys are dropped and values are type-checked / clamped.
  ipcMain.handle('set-settings', (_e, patch) => setSettings(sanitizePatch(patch)));
  ipcMain.handle('supported-devices', () => devices.supported());
  ipcMain.handle('mouse-get', () => mouseCall('get'));
  ipcMain.handle('mouse-set-dpi', (_e, v) => mouseCall('dpi', Number(v)));
  ipcMain.handle('mouse-set-polling', (_e, v) => mouseCall('polling', Number(v)));
  ipcMain.handle('export-settings', async () => {
    const parent = settingsWin && !settingsWin.isDestroyed() ? settingsWin : undefined;
    const { canceled, filePath } = await dialog.showSaveDialog(parent, {
      title: 'Export Batto settings',
      defaultPath: 'batto-settings.json',
      filters: [{ name: 'JSON', extensions: ['json'] }],
    });
    if (canceled || !filePath) return { ok: false, canceled: true };
    try {
      writeFileAtomic(filePath, JSON.stringify({ batto: app.getVersion(), settings: exportable(S()) }, null, 2));
      return { ok: true, path: filePath };
    } catch (e) {
      return { ok: false, error: e.message };
    }
  });
  ipcMain.handle('import-settings', async () => {
    const parent = settingsWin && !settingsWin.isDestroyed() ? settingsWin : undefined;
    const { canceled, filePaths } = await dialog.showOpenDialog(parent, {
      title: 'Import Batto settings',
      properties: ['openFile'],
      filters: [{ name: 'JSON', extensions: ['json'] }],
    });
    if (canceled || !filePaths.length) return { ok: false, canceled: true };
    try {
      const file = filePaths[0];
      if (fs.statSync(file).size > 1024 * 1024) throw new Error('File is too large to be a Batto settings export.');
      const parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
      const patch = sanitizePatch(parsed && parsed.settings ? parsed.settings : parsed);
      if (!Object.keys(patch).length) throw new Error('No Batto settings found in that file.');
      // Never import window position: it belongs to the machine it was exported from.
      if (patch.widget) {
        delete patch.widget.x;
        delete patch.widget.y;
      }
      const r = setSettings(patch);
      registerHotkey(S().general.hotkey);
      return { ok: true, settings: r.settings };
    } catch (e) {
      return { ok: false, error: e.message };
    }
  });
  ipcMain.handle('reset-settings', (_e, section) => {
    store.reset(section);
    registerHotkey(S().general.hotkey);
    applyWidgetSettings();
    updateWidgetVisibility();
    broadcast('settings', S());
    return S();
  });
  ipcMain.handle('poll-now', () => pollNow());
  ipcMain.handle('scan-devices', () => razer.scan());
  ipcMain.handle('get-history', () => history.all());
  ipcMain.handle('clear-history', () => {
    history.clear();
    store.patch({ stats: { chargeRate: null, dischargeRate: null } });
    broadcast('history', history.all());
    return true;
  });
  ipcMain.handle('app-info', () => ({
    version: app.getVersion(),
    electron: process.versions.electron,
    platform: `${process.platform} ${process.arch} (${os.release()})`,
    userData: app.getPath('userData'),
    logo: logoPath() ? 'file:///' + logoPath().replace(/\\/g, '/') : null,
  }));
  ipcMain.handle('test-alert', (_e, kind) => {
    const n = state.deviceName || 'DeathAdder V3 Pro';
    const map = {
      low: ['Battery low', `${n} is at ${S().alerts.lowLevel}%. Time to charge.`, { flash: true }],
      critical: ['Battery critical', `${n} is at ${S().alerts.criticalLevel}%. Plug it in now!`, { flash: true, urgent: true }],
      full: ['Fully charged', `${n} reached ${S().alerts.fullLevel}%. You can unplug it.`, { flash: true }],
    };
    const [t, b, o] = map[kind] || map.low;
    notify(t, b, o);
  });
  ipcMain.on('play-sound-preview', (_e, opts) => {
    if (widgetWin) widgetWin.webContents.send('play-sound', opts);
  });

  ipcMain.on('open-settings', (_e, page) => openSettings(page));
  ipcMain.on('toggle-widget', (_e, v) => toggleWidget(v));
  ipcMain.on('open-external', (_e, url) => {
    if (/^https?:\/\//.test(url)) shell.openExternal(url);
  });
  ipcMain.on('open-data-folder', () => shell.openPath(app.getPath('userData')));
  ipcMain.on('quit', () => quit());

  ipcMain.on('widget-resize', (_e, { width, height }) => {
    if (!widgetWin) return;
    const w = Math.max(40, Math.ceil(width));
    const h = Math.max(30, Math.ceil(height));
    const b = widgetWin.getBounds();
    if (b.width === w && b.height === h) return;
    widgetWin.setResizable(true);
    widgetWin.setBounds({ x: b.x, y: b.y, width: w, height: h });
    widgetWin.setResizable(false);
  });

  ipcMain.on('widget-drag-start', () => {
    if (!widgetWin || S().widget.locked) return;
    const cur = screen.getCursorScreenPoint();
    const [wx, wy] = widgetWin.getPosition();
    const off = { x: cur.x - wx, y: cur.y - wy };
    clearInterval(dragTimer);
    dragTimer = setInterval(() => {
      if (!widgetWin || widgetWin.isDestroyed()) return clearInterval(dragTimer);
      const p = screen.getCursorScreenPoint();
      widgetWin.setPosition(p.x - off.x, p.y - off.y);
    }, 8);
  });
  ipcMain.on('widget-drag-end', () => {
    clearInterval(dragTimer);
    dragTimer = null;
    snapWidget();
    saveWidgetPos();
  });

  ipcMain.on('widget-context-menu', () => {
    const s = S();
    const styles = [
      ['ring', 'Ring'],
      ['bar', 'Bar'],
      ['pill', 'Pill'],
      ['battery', 'Battery'],
      ['minimal', 'Minimal'],
    ];
    const menu = Menu.buildFromTemplate([
      { label: trayLabel(), enabled: false },
      { type: 'separator' },
      { label: 'Refresh now', click: () => pollNow() },
      dpiMenu(),
      {
        label: 'Style',
        submenu: styles.map(([v, l]) => ({
          label: l,
          type: 'radio',
          checked: s.appearance.style === v,
          click: () => setSettings({ appearance: { style: v } }),
        })),
      },
      {
        label: 'Size',
        submenu: [0.75, 1, 1.25, 1.5].map((v) => ({
          label: `${Math.round(v * 100)}%`,
          type: 'radio',
          checked: Math.abs(s.appearance.scale - v) < 0.01,
          click: () => setSettings({ appearance: { scale: v } }),
        })),
      },
      { label: 'Lock position', type: 'checkbox', checked: s.widget.locked, click: (mi) => setSettings({ widget: { locked: mi.checked } }) },
      { label: 'Always on top', type: 'checkbox', checked: s.widget.alwaysOnTop, click: (mi) => setSettings({ widget: { alwaysOnTop: mi.checked } }) },
      { label: 'Click-through (toggle from tray)', type: 'checkbox', checked: s.widget.clickThrough, click: (mi) => setSettings({ widget: { clickThrough: mi.checked } }) },
      { type: 'separator' },
      { label: 'Settings…', click: () => openSettings() },
      { label: 'Hide widget', click: () => toggleWidget(false) },
      { label: 'Quit Batto', click: () => quit() },
    ]);
    menu.popup({ window: widgetWin });
  });

  ipcMain.on('tray-image', (_e, dataUrl) => {
    if (!tray || !S().general.trayPercent) return;
    try {
      const buf = Buffer.from(String(dataUrl).split(',')[1] || '', 'base64');
      const img = nativeImage.createFromBuffer(buf, { scaleFactor: 2 });
      if (!img.isEmpty()) tray.setImage(img);
    } catch {
      /* ignore */
    }
  });
}

/* ------------------------------------------------------------------ */
/* Lifecycle                                                           */
/* ------------------------------------------------------------------ */

app.on('second-instance', () => openSettings());

app.whenReady().then(() => {
  store = new Store();
  history = new History();
  setupIpc();
  createTray();
  createWidget();
  registerHotkey(S().general.hotkey);
  applyLoginItem();

  const firstRun = S().general.firstRun;
  if (firstRun) {
    store.patch({ general: { firstRun: false } });
    openSettings();
  }

  // Don't poke USB while the PC sleeps; refresh shortly after it wakes.
  powerMonitor.on('suspend', () => clearTimeout(pollTimer));
  powerMonitor.on('resume', () => setTimeout(pollNow, 3000));
  screen.on('display-removed', () => {
    if (!widgetWin || widgetWin.isDestroyed()) return;
    const [x, y] = widgetWin.getPosition();
    if (!posIsVisible(x, y)) {
      const p = defaultWidgetPos();
      widgetWin.setPosition(p.x, p.y);
      saveWidgetPos();
    }
  });

  pollNow();
});

// Subscribing prevents the default quit; Batto keeps running in the tray.
app.on('window-all-closed', () => {});

app.on('before-quit', () => {
  quitting = true;
  globalShortcut.unregisterAll();
  store?.flush();
  history?.flush();
});
