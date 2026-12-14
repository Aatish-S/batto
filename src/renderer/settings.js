/* Batto settings window */
(async function () {
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

  let S = await batto.getSettings();
  let ST = await batto.getState();
  let HIST = await batto.getHistory();
  const INFO = await batto.appInfo();
  const SUPPORTED = await batto.supportedDevices();
  let page = (location.hash || '#dashboard').slice(1);
  let mounted = []; // blocks with update() on the current page

  if (INFO.logo) $('#tbLogo').src = INFO.logo;

  /* ------------------------------------------------------------ */
  /* Utilities                                                     */
  /* ------------------------------------------------------------ */

  const get = (k) => k.split('.').reduce((o, p) => (o ? o[p] : undefined), S);
  const patchOf = (k, v) => {
    const [a, b] = k.split('.');
    return { [a]: { [b]: v } };
  };

  let toastT;
  function toast(msg, err = false) {
    const t = $('#toast');
    t.textContent = msg;
    t.classList.toggle('err', err);
    t.classList.add('show');
    clearTimeout(toastT);
    toastT = setTimeout(() => t.classList.remove('show'), 2400);
  }

  const sendTimers = {};
  async function set(k, v, { throttle = false } = {}) {
    const [a, b] = k.split('.');
    S[a][b] = v;
    refreshLocal();
    const send = async () => {
      const r = await batto.setSettings(patchOf(k, v));
      if (k === 'general.hotkey' && r && !r.hotkeyOk && v) toast('That shortcut is unavailable — try another.', true);
    };
    if (throttle) {
      clearTimeout(sendTimers[k]);
      sendTimers[k] = setTimeout(send, 90);
    } else send();
  }

  function ago(t) {
    if (!t) return 'Never';
    const s = Math.round((Date.now() - t) / 1000);
    if (s < 60) return 'Just now';
    if (s < 3600) return `${Math.floor(s / 60)}m ago`;
    if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
    return `${Math.floor(s / 86400)}d ago`;
  }
  const fmtDur = (m) => Batto.formatDuration(m) || '—';

  /* ------------------------------------------------------------ */
  /* Row builders                                                  */
  /* ------------------------------------------------------------ */

  const T = (k, label, desc, o = {}) => ({ type: 'toggle', k, label, desc, ...o });
  const R = (k, label, desc, min, max, step, fmt, o = {}) => ({ type: 'range', k, label, desc, min, max, step, fmt, ...o });
  const Sel = (k, label, desc, options, o = {}) => ({ type: 'select', k, label, desc, options, ...o });
  const C = (k, label, desc, o = {}) => ({ type: 'color', k, label, desc, ...o });
  const Tm = (k, label, desc, o = {}) => ({ type: 'time', k, label, desc, ...o });
  const pct = (v) => Math.round(v * 100) + '%';
  const px = (v) => v + 'px';
  const pc = (v) => v + '%';
  const sec = (v) => (v >= 60 ? `${Math.floor(v / 60)}m${v % 60 ? ' ' + (v % 60) + 's' : ''}` : v + 's');

  function rowHtml(r, i) {
    const v = get(r.k);
    let ctl = '';
    switch (r.type) {
      case 'toggle':
        ctl = `<label class="tg"><input type="checkbox" data-i="${i}" ${v ? 'checked' : ''}><span></span></label>`;
        break;
      case 'range':
        ctl = `<input type="range" data-i="${i}" min="${r.min}" max="${r.max}" step="${r.step}" value="${v}"><span class="rv">${(r.fmt || String)(v)}</span>`;
        break;
      case 'select':
        ctl = `<select data-i="${i}">${r.options
          .map(([ov, ol]) => `<option value="${esc(ov)}" ${String(ov) === String(v) ? 'selected' : ''}>${esc(ol)}</option>`)
          .join('')}</select>`;
        break;
      case 'color':
        ctl = `<span class="hex">${esc(v)}</span><input type="color" data-i="${i}" value="${esc(v)}">`;
        break;
      case 'time':
        ctl = `<input type="time" data-i="${i}" value="${esc(v)}">`;
        break;
      case 'hotkey':
        ctl = `<input type="text" class="hotkey" data-i="${i}" readonly value="${esc(v || 'None')}"><button class="btn small ghost" data-clear="${i}">Clear</button>`;
        break;
    }
    if (r.extra) ctl += r.extra;
    return `<div class="srow" data-row="${i}"><div class="lbl"><b>${esc(r.label)}</b>${r.desc ? `<small>${esc(r.desc)}</small>` : ''}</div><div class="ctl">${ctl}</div></div>`;
  }

  /* ------------------------------------------------------------ */
  /* Page definitions                                              */
  /* ------------------------------------------------------------ */

  const FONTS = ['Segoe UI', 'Segoe UI Variable Display', 'Bahnschrift', 'Cascadia Code', 'Consolas', 'Arial', 'Verdana', 'Trebuchet MS', 'Georgia', 'Impact'].map((f) => [f, f]);
  const STYLE_LIST = [
    ['ring', 'Ring', 0.62],
    ['bar', 'Bar', 0.72],
    ['pill', 'Pill', 0.95],
    ['battery', 'Battery', 0.78],
    ['minimal', 'Minimal', 1],
  ];
  const PRESETS = [
    { name: 'Razer', high: '#44d62c', mid: '#ffb020', low: '#ff3b3b', chg: '#00c8ff' },
    { name: 'Ocean', high: '#2dd4bf', mid: '#38bdf8', low: '#f43f5e', chg: '#a78bfa' },
    { name: 'Sunset', high: '#fbbf24', mid: '#fb7185', low: '#e11d48', chg: '#f472b6' },
    { name: 'Neon', high: '#00ffa3', mid: '#ff00e5', low: '#ff2e2e', chg: '#00e1ff' },
    { name: 'Pastel', high: '#a7f3d0', mid: '#fde68a', low: '#fca5a5', chg: '#bfdbfe' },
    { name: 'Mono', high: '#f2f4f8', mid: '#b8bec9', low: '#ff5c5c', chg: '#ffffff' },
    { name: 'Cyberpunk', high: '#fcee0a', mid: '#00f0ff', low: '#ff003c', chg: '#00f0ff' },
    { name: 'Forest', high: '#84cc16', mid: '#eab308', low: '#dc2626', chg: '#22d3ee' },
  ];

  const PAGES = {
    dashboard: {
      title: 'Dashboard',
      desc: 'Live battery status for your Razer mouse.',
      blocks: [{ custom: dashboardBlock }],
    },
    mouse: {
      title: 'Mouse',
      desc: 'DPI and polling rate. The mouse stores them itself, so they stay after you close Batto.',
      blocks: [{ custom: mouseBlock }],
    },
    appearance: {
      title: 'Appearance',
      desc: 'Pick a widget style and fine-tune how it looks. Changes apply instantly.',
      preview: true,
      blocks: [
        { section: 'Widget style' },
        { custom: stylePickerBlock },
        { section: 'Theme & size' },
        {
          rows: [
            Sel('appearance.theme', 'Theme', 'Background style of the widget', [
              ['dark', 'Dark'],
              ['light', 'Light'],
              ['glass', 'Glass (translucent)'],
              ['custom', 'Custom colors'],
            ]),
            C('appearance.bgColor', 'Background color', null, { when: () => S.appearance.theme === 'custom' }),
            C('appearance.textColor', 'Text color', null, { when: () => S.appearance.theme === 'custom' }),
            R('appearance.bgOpacity', 'Background opacity', 'Only the card background — text stays crisp', 0, 1, 0.01, pct),
            R('appearance.opacity', 'Widget opacity', 'Fades the entire widget', 0.2, 1, 0.01, pct),
            R('appearance.scale', 'Size', null, 0.6, 2, 0.05, pct),
            R('appearance.cornerRadius', 'Corner radius', null, 0, 32, 1, px),
            R('appearance.ringThickness', 'Ring thickness', null, 3, 16, 1, px, { when: () => S.appearance.style === 'ring' }),
          ],
        },
        { section: 'Typography' },
        {
          rows: [
            Sel('appearance.font', 'Font', null, FONTS),
            Sel('appearance.fontWeight', 'Percentage weight', null, [
              [400, 'Regular'],
              [500, 'Medium'],
              [600, 'Semibold'],
              [700, 'Bold'],
              [800, 'Extra bold'],
              [900, 'Black'],
            ], { num: true }),
          ],
        },
        { section: 'What to show' },
        {
          rows: [
            T('appearance.showDeviceName', 'Device name', 'e.g. "DeathAdder V3 Pro"'),
            T('appearance.showStatus', 'Status line', 'Charging, time left, asleep…'),
            T('appearance.showTimeEstimate', 'Time estimates', 'Time to full / remaining battery life'),
            T('appearance.showPercentSign', '% sign'),
            T('appearance.showConnection', 'Connection icon', 'Wireless / cable / asleep indicator'),
          ],
        },
        { section: 'Effects' },
        {
          rows: [
            T('appearance.glow', 'Neon glow', 'Soft glow around the level indicator'),
            T('appearance.shadow', 'Drop shadow'),
            T('appearance.border', 'Subtle border'),
            T('appearance.animations', 'Animations', 'Charging flow, pulsing bolt, low-battery blink'),
          ],
        },
      ],
    },
    colors: {
      title: 'Colors',
      desc: 'Control how the indicator color reacts to the battery level.',
      preview: true,
      blocks: [
        { section: 'Presets' },
        { custom: presetsBlock },
        { section: 'Color mode' },
        {
          rows: [
            Sel('appearance.colorMode', 'Mode', null, [
              ['dynamic', 'By level — steps'],
              ['gradient', 'By level — smooth gradient'],
              ['static', 'Single color'],
            ]),
            C('appearance.staticColor', 'Color', null, { when: () => S.appearance.colorMode === 'static' }),
            C('appearance.highColor', 'High battery', null, { when: () => S.appearance.colorMode !== 'static' }),
            C('appearance.midColor', 'Medium battery', null, { when: () => S.appearance.colorMode !== 'static' }),
            C('appearance.lowColor', 'Low battery', null, { when: () => S.appearance.colorMode !== 'static' }),
            R('appearance.midThreshold', 'Medium below', 'Switch to the medium color at this level', 10, 90, 1, pc, { when: () => S.appearance.colorMode !== 'static' }),
            R('appearance.lowThreshold', 'Low below', 'Switch to the low color (and blink) at this level', 1, 60, 1, pc),
          ],
        },
        { section: 'Charging' },
        {
          rows: [
            T('appearance.useChargingColor', 'Use charging color', 'Override the level color while charging'),
            C('appearance.chargingColor', 'Charging color', null, { when: () => S.appearance.useChargingColor }),
          ],
        },
      ],
    },
    widget: {
      title: 'Widget',
      desc: 'Where the widget lives and how it behaves on your desktop.',
      preview: true,
      blocks: [
        { section: 'Behavior' },
        {
          rows: [
            T('widget.visible', 'Show widget', `Global shortcut: ${S.general.hotkey || 'none'}`),
            T('widget.alwaysOnTop', 'Always on top'),
            T('widget.locked', 'Lock position', 'Prevent accidental dragging'),
            T('widget.clickThrough', 'Click-through', 'Mouse clicks pass through the widget. Turn off from the tray menu.'),
            T('widget.snapToEdges', 'Snap to screen edges'),
            T('widget.dimWhenAsleep', 'Dim when mouse is asleep'),
          ],
        },
        { section: 'Smart visibility' },
        {
          rows: [
            R('widget.autoHideAbove', 'Auto-hide above', 'Hide the widget while battery is above this level (never hides while charging)', 0, 95, 5, (v) => (v == 0 ? 'Off' : v + '%')),
          ],
        },
        { section: 'Position' },
        {
          custom: {
            html: () => `<div class="card" style="padding:14px 16px"><div class="btns">
                <button class="btn" id="btnResetPos">Reset position</button>
                <button class="btn" id="btnResetWidget">Reset widget settings</button>
              </div><p style="color:var(--fg3);margin:10px 0 0;font-size:12px">Tip: drag the widget anywhere, double-click it to open settings, right-click for quick options.</p></div>`,
            mount: (el) => {
              $('#btnResetPos', el).onclick = () => batto.setSettings({ widget: { x: null, y: null } }).then(() => toast('Widget moved to the bottom-right corner'));
              $('#btnResetWidget', el).onclick = async () => {
                S = await batto.resetSettings('widget');
                renderPage();
                toast('Widget settings reset');
              };
            },
          },
        },
      ],
    },
    alerts: {
      title: 'Alerts',
      desc: 'Notifications, sounds and attention cues.',
      blocks: [
        { section: 'Low battery' },
        {
          rows: [
            T('alerts.lowEnabled', 'Low battery alert'),
            R('alerts.lowLevel', 'Low level', null, 5, 50, 1, pc, { when: () => S.alerts.lowEnabled }),
            T('alerts.criticalEnabled', 'Critical battery alert', 'Urgent sound + flash'),
            R('alerts.criticalLevel', 'Critical level', null, 1, 30, 1, pc, { when: () => S.alerts.criticalEnabled }),
            R('alerts.repeatMinutes', 'Remind me every', 'Repeat while still low and not charging', 0, 60, 5, (v) => (v == 0 ? 'Off' : v + 'm')),
          ],
        },
        { section: 'Charging' },
        {
          rows: [
            T('alerts.fullEnabled', 'Charge-complete alert'),
            R('alerts.fullLevel', 'Notify when charged to', 'Tip: 80–90% is gentler on lithium batteries', 50, 100, 5, pc, { when: () => S.alerts.fullEnabled }),
            T('alerts.chargeChangeEnabled', 'Plugged in / unplugged', 'Notify when charging starts or stops'),
            T('alerts.disconnectEnabled', 'Mouse disconnected', 'Notify when the mouse goes to sleep or disappears'),
          ],
        },
        { section: 'Sound & attention' },
        {
          rows: [
            T('alerts.sound', 'Play sound'),
            Sel('alerts.soundType', 'Sound', null, [
              ['chime', 'Chime'],
              ['soft', 'Soft'],
              ['beep', 'Beep'],
              ['rise', 'Rise'],
              ['alert', 'Alert'],
            ], { when: () => S.alerts.sound, extra: '<button class="btn small" id="btnTestSound">▶ Test</button>' }),
            R('alerts.volume', 'Volume', null, 0, 1, 0.05, pct, { when: () => S.alerts.sound }),
            T('alerts.flashWidget', 'Flash the widget'),
          ],
        },
        { section: 'Quiet hours' },
        {
          rows: [
            T('alerts.quietHours', 'Quiet hours', 'Notifications still show, but silently'),
            Tm('alerts.quietStart', 'From', null, { when: () => S.alerts.quietHours }),
            Tm('alerts.quietEnd', 'Until', null, { when: () => S.alerts.quietHours }),
          ],
        },
        { section: 'Try it' },
        {
          custom: {
            html: () => `<div class="card" style="padding:14px 16px"><div class="btns">
              <button class="btn" data-test="low">Test low alert</button>
              <button class="btn" data-test="critical">Test critical alert</button>
              <button class="btn" data-test="full">Test full-charge alert</button></div></div>`,
            mount: (el) => $$('[data-test]', el).forEach((b) => (b.onclick = () => batto.testAlert(b.dataset.test))),
          },
        },
      ],
    },
    charging: {
      title: 'Charging',
      desc: 'Charging monitor, estimates and battery health insights.',
      blocks: [{ custom: chargingBlock }, { section: 'Monitoring' }, {
        rows: [
          R('device.chargingPollSeconds', 'Check while charging every', 'Faster updates while plugged in', 5, 60, 5, sec),
          R('device.pollSeconds', 'Check on battery every', 'Longer interval = less USB traffic', 10, 300, 5, sec),
          R('alerts.fullLevel', 'Charge target', 'Used for the "time to full" estimate and the full-charge alert', 50, 100, 5, pc),
        ],
      }],
    },
    history: {
      title: 'History',
      desc: 'Battery level over time. Shaded areas are charging sessions.',
      blocks: [{ custom: historyBlock }],
    },
    device: {
      title: 'Device',
      desc: 'Detected Razer devices and connection settings.',
      blocks: [
        { section: 'Detected devices' },
        { custom: devicesBlock },
        { section: 'Connection' },
        {
          rows: [
            Sel('device.preferredPid', 'Preferred device', 'If you own several Razer mice, pick the one to show first', [
              [0, 'Automatic'],
              ...SUPPORTED.map((d) => [d.pid, `${d.name} (${d.connection}) · 0x${d.pid.toString(16).padStart(4, '0').toUpperCase()}`]),
            ], { num: true }),
            T('device.demoMode', 'Demo mode', 'Simulate a battery cycle — handy for trying styles and alerts'),
          ],
        },
        { section: 'Diagnostics' },
        { custom: diagBlock },
      ],
    },
    general: {
      title: 'General',
      desc: 'Startup, tray and shortcuts.',
      blocks: [
        { section: 'Startup & tray' },
        {
          rows: [
            T('general.startWithWindows', 'Start with Windows'),
            T('general.trayPercent', 'Show percentage in tray', 'Tray icon becomes a live battery badge'),
            { type: 'hotkey', k: 'general.hotkey', label: 'Toggle widget shortcut', desc: 'Click, then press a key combination' },
          ],
        },
        { section: 'Data' },
        {
          rows: [R('general.historyDays', 'Keep history for', null, 1, 60, 1, (v) => v + (v == 1 ? ' day' : ' days'))],
        },
        {
          custom: {
            html: () => `<div class="card" style="padding:14px 16px;margin-top:10px"><div class="btns">
              <button class="btn" id="btnData">Open data folder</button>
              <button class="btn" id="btnExport">Export settings…</button>
              <button class="btn" id="btnImport">Import settings…</button>
              <button class="btn danger" id="btnResetAll">Reset all settings</button>
              <button class="btn danger" id="btnQuit">Quit Batto</button></div></div>`,
            mount: (el) => {
              $('#btnData', el).onclick = () => batto.openDataFolder();
              $('#btnExport', el).onclick = async () => {
                const r = await batto.exportSettings();
                if (r.ok) toast('Settings exported');
                else if (!r.canceled) toast('Export failed: ' + r.error, true);
              };
              $('#btnImport', el).onclick = async () => {
                const r = await batto.importSettings();
                if (r.ok) {
                  S = r.settings;
                  renderPage();
                  toast('Settings imported');
                } else if (!r.canceled) toast('Import failed: ' + r.error, true);
              };
              $('#btnResetAll', el).onclick = async () => {
                if (!confirm('Reset all Batto settings to defaults?')) return;
                S = await batto.resetSettings();
                renderPage();
                toast('All settings reset');
              };
              $('#btnQuit', el).onclick = () => batto.quit();
            },
          },
        },
      ],
    },
    about: { title: 'About', desc: '', blocks: [{ custom: aboutBlock }] },
  };

  /* ------------------------------------------------------------ */
  /* Custom blocks                                                 */
  /* ------------------------------------------------------------ */

  function sampleState(level = 72, charging = false) {
    return {
      status: 'ok',
      level,
      charging,
      deviceName: ST.deviceName && ST.status !== 'not_found' ? ST.deviceName.replace(' (demo)', '') : 'DeathAdder V3 Pro',
      connection: charging ? 'wired' : 'wireless',
      estimate: { minutes: charging ? (100 - level) * 0.9 : level * 85, kind: charging ? 'charge' : 'discharge' },
    };
  }

  function stylePickerBlock() {
    return {
      html: () =>
        `<div class="styles">${STYLE_LIST.map(
          ([v, l]) => `<div class="style-card ${S.appearance.style === v ? 'on' : ''}" data-style="${v}"><div class="sc-stage"></div><div class="sc-name">${l}</div></div>`
        ).join('')}</div>`,
      mount: (el) => {
        $$('.style-card', el).forEach((c) => (c.onclick = () => set('appearance.style', c.dataset.style)));
      },
      update: (el) => {
        $$('.style-card', el).forEach((c) => {
          const [v, , sc] = STYLE_LIST.find((x) => x[0] === c.dataset.style);
          c.classList.toggle('on', S.appearance.style === v);
          const s = structuredClone(S);
          s.appearance.style = v;
          s.appearance.scale = sc;
          s.appearance.animations = false;
          Batto.render($('.sc-stage', c), sampleState(72, false), s, { preview: true });
        });
      },
    };
  }

  function presetsBlock() {
    return {
      html: () =>
        `<div class="presets">${PRESETS.map(
          (p, i) => `<div class="preset" data-p="${i}"><div class="sw"><span style="background:${p.high}"></span><span style="background:${p.mid}"></span><span style="background:${p.low}"></span><span style="background:${p.chg}"></span></div><b>${p.name}</b></div>`
        ).join('')}</div>`,
      mount: (el) =>
        $$('.preset', el).forEach(
          (d) =>
            (d.onclick = async () => {
              const p = PRESETS[+d.dataset.p];
              Object.assign(S.appearance, { highColor: p.high, midColor: p.mid, lowColor: p.low, chargingColor: p.chg, staticColor: p.high });
              await batto.setSettings({ appearance: { highColor: p.high, midColor: p.mid, lowColor: p.low, chargingColor: p.chg, staticColor: p.high } });
              renderPage();
              toast(`Applied “${p.name}” preset`);
            })
        ),
    };
  }

  function statusChip() {
    const B = Batto.ICONS;
    switch (ST.status) {
      case 'ok':
        return ST.charging ? `<span class="chip chg">${B.bolt}Charging</span>` : `<span class="chip ok">● Connected</span>`;
      case 'asleep':
        return `<span class="chip warn">☾ Asleep / out of range</span>`;
      case 'not_found':
        return `<span class="chip err">Not detected</span>`;
      case 'searching':
        return `<span class="chip">Searching…</span>`;
      default:
        return `<span class="chip err">Read error</span>`;
    }
  }

  function dashboardBlock() {
    return {
      html: () => `<div id="dash"></div>`,
      update: (el) => {
        const d = $('#dash', el);
        const lvl = ST.level;
        const has = lvl != null && (ST.status === 'ok' || ST.status === 'asleep');
        const color = Batto.levelColor(ST, S.appearance);
        const Cc = 2 * Math.PI * 64;
        const est = ST.estimate;
        const st = S.stats;
        const life = st.dischargeRate ? 100 / st.dischargeRate : null;
        const fullTime = st.chargeRate ? 100 / st.chargeRate : null;
        const conn = ST.connection === 'wired' ? 'USB cable' : ST.connection === 'wireless' ? 'HyperSpeed wireless' : '—';
        d.innerHTML = `
          <div class="card hero" style="--hero-glow:${Batto.rgba(color, 0.18)}">
            <div class="hero-ring">
              <svg viewBox="0 0 150 150"><circle class="t" cx="75" cy="75" r="64"/><circle class="f" cx="75" cy="75" r="64" stroke="${color}" stroke-dasharray="${Cc}" stroke-dashoffset="${Cc * (1 - (has ? lvl : 0) / 100)}" style="filter:drop-shadow(0 0 6px ${Batto.rgba(color, 0.5)})"/></svg>
              <div class="c"><b>${has ? lvl + '%' : '--'}</b><small>${ST.status === 'asleep' ? 'last known' : 'battery'}</small></div>
            </div>
            <div class="hero-info">
              <h2>${esc(ST.deviceName || 'No Razer mouse yet')}</h2>
              <div class="st">${statusChip()}<span>${esc(Batto.statusText(ST, { showTimeEstimate: true }, S.alerts.fullLevel))}</span></div>
              ${ST.status === 'not_found' ? `<p style="color:var(--fg3);margin:10px 0 0">Plug in the HyperSpeed dongle or USB cable. Batto checks again automatically.</p>` : ''}
              ${ST.status === 'error' && ST.error ? `<p style="color:var(--fg3);margin:10px 0 0">${esc(ST.error)}</p>` : ''}
              <div class="btns">
                <button class="btn primary" id="dRefresh">↻ Refresh now</button>
                <button class="btn" id="dWidget">${S.widget.visible ? 'Hide widget' : 'Show widget'}</button>
                <button class="btn" id="dStyle">Customize look</button>
              </div>
            </div>
          </div>
          <div class="tiles">
            <div class="card tile"><small>${ST.charging ? 'Time to full' : 'Time remaining'}</small><b>${ST.status === 'ok' ? fmtDur(est && est.minutes) : '—'}</b><span>${est && est.minutes != null ? (est.learned ? 'based on your history' : 'based on this session') : 'learning your usage…'}</span></div>
            <div class="card tile"><small>Connection</small><b style="font-size:16px">${conn}</b><span>${ST.demo ? 'demo mode' : ST.pid ? 'PID 0x' + ST.pid.toString(16).padStart(4, '0').toUpperCase() : ''}</span></div>
            <div class="card tile"><small>Typical battery life</small><b>${life ? fmtDur(life * 60) : '—'}</b><span>${st.dischargeRate ? st.dischargeRate.toFixed(1) + '% per hour' : 'needs a discharge session'}</span></div>
            <div class="card tile"><small>Full charge takes</small><b>${fullTime ? fmtDur(fullTime * 60) : '—'}</b><span>${st.chargeRate ? st.chargeRate.toFixed(0) + '% per hour' : 'needs a charge session'}</span></div>
            <div class="card tile"><small>Last full charge</small><b style="font-size:16px">${ago(st.lastFullCharge)}</b><span>${st.chargeSessions || 0} charge sessions</span></div>
            <div class="card tile"><small>Last checked</small><b style="font-size:16px">${ago(ST.lastUpdated)}</b><span>every ${sec(ST.charging ? S.device.chargingPollSeconds : S.device.pollSeconds)}</span></div>
          </div>
          <div class="section">Last 24 hours</div>
          <div class="card chart-card"><canvas id="dashChart" style="height:150px"></canvas></div>`;
        $('#dRefresh', d).onclick = async () => {
          toast('Checking…');
          ST = await batto.pollNow();
          refreshState();
        };
        $('#dWidget', d).onclick = () => batto.toggleWidget(!S.widget.visible);
        $('#dStyle', d).onclick = () => go('appearance');
        drawChart($('#dashChart', d), HIST, 24 * 3600e3, { compact: true });
      },
    };
  }

  function chargingBlock() {
    return {
      html: () => `<div id="chg"></div>`,
      update: (el) => {
        const d = $('#chg', el);
        const st = S.stats;
        const est = ST.estimate;
        const charging = ST.status === 'ok' && ST.charging;
        const target = S.alerts.fullLevel;
        const prog = ST.level != null ? Math.min(100, (ST.level / target) * 100) : 0;
        const col = S.appearance.chargingColor;
        d.innerHTML = `
          <div class="card" style="padding:20px">
            <div style="display:flex;align-items:center;gap:12px;margin-bottom:14px">
              ${statusChip()}
              <span style="color:var(--fg2)">${charging ? `Charging to ${target}%` : ST.status === 'ok' ? 'Not charging' : 'Waiting for mouse'}</span>
            </div>
            <div style="display:flex;align-items:baseline;gap:10px">
              <b style="font-size:42px;font-weight:800;letter-spacing:-.03em">${ST.level != null ? ST.level + '%' : '--'}</b>
              <span style="color:var(--fg2)">${charging ? (est && est.minutes != null ? fmtDur(est.minutes) + ' until ' + target + '%' : 'estimating…') : est && est.minutes != null && ST.status === 'ok' ? '≈ ' + fmtDur(est.minutes) + ' of use left' : ''}</span>
            </div>
            <div style="height:12px;border-radius:99px;background:rgba(255,255,255,.07);overflow:hidden;margin-top:12px">
              <div style="height:100%;width:${prog}%;background:${charging ? col : Batto.levelColor(ST, S.appearance)};border-radius:99px;transition:width .8s;${charging ? `box-shadow:0 0 12px ${Batto.rgba(col, 0.6)}` : ''}"></div>
            </div>
            ${charging && est && est.minutes != null ? `<p style="color:var(--fg3);margin:10px 0 0;font-size:12px">Expected to reach ${target}% around ${new Date(Date.now() + est.minutes * 60000).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}.</p>` : ''}
          </div>
          <div class="tiles">
            <div class="card tile"><small>Charge speed</small><b>${est && charging && est.rate ? est.rate.toFixed(0) + '%/h' : st.chargeRate ? st.chargeRate.toFixed(0) + '%/h' : '—'}</b><span>${charging ? 'this session' : 'average'}</span></div>
            <div class="card tile"><small>Drain rate</small><b>${st.dischargeRate ? st.dischargeRate.toFixed(1) + '%/h' : '—'}</b><span>average while in use</span></div>
            <div class="card tile"><small>Charging since</small><b style="font-size:16px">${charging ? ago(st.lastChargeStart) : '—'}</b><span>${st.chargeSessions || 0} sessions recorded</span></div>
            <div class="card tile"><small>Last full charge</small><b style="font-size:16px">${ago(st.lastFullCharge)}</b><span>reached ${target}%+</span></div>
          </div>
          <div class="card" style="padding:14px 16px;margin-top:10px;color:var(--fg2);font-size:12.5px">
            💡 <b style="color:var(--fg)">Battery care:</b> lithium batteries last longest when kept between ~20% and ~85%.
            Set the charge target to 80–90% and Batto will tell you when to unplug.
          </div>`;
      },
    };
  }

  let histRange = 24 * 3600e3;
  function historyBlock() {
    return {
      html: () => `
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;gap:10px;flex-wrap:wrap">
          <div class="seg" id="hRange">
            ${[[6, '6h'], [24, '24h'], [72, '3 days'], [168, '7 days'], [336, '14 days']]
              .map(([h, l]) => `<button data-h="${h}" class="${histRange === h * 3600e3 ? 'on' : ''}">${l}</button>`)
              .join('')}
          </div>
          <div class="btns"><button class="btn small" id="hExport">Export CSV</button><button class="btn small danger" id="hClear">Clear history</button></div>
        </div>
        <div class="card chart-card"><canvas id="hChart"></canvas><div class="chart-tip" id="hTip"></div>
          <div class="legend"><span><i style="background:${S.appearance.highColor}"></i>Battery level</span><span><i style="background:${Batto.rgba(S.appearance.chargingColor, 0.35)}"></i>Charging</span></div>
        </div>
        <div class="tiles" id="hStats"></div>`,
      mount: (el) => {
        $$('#hRange button', el).forEach(
          (b) =>
            (b.onclick = () => {
              histRange = +b.dataset.h * 3600e3;
              $$('#hRange button', el).forEach((x) => x.classList.toggle('on', x === b));
              mounted.forEach((m) => m.update && m.update(m.el));
            })
        );
        $('#hClear', el).onclick = async () => {
          if (!confirm('Delete all battery history and learned rates?')) return;
          await batto.clearHistory();
          HIST = [];
          S = await batto.getSettings();
          renderPage();
        };
        $('#hExport', el).onclick = () => {
          const csv = 'time,level,charging\n' + HIST.map((s) => `${new Date(s.t).toISOString()},${s.l},${s.c}`).join('\n');
          const a = document.createElement('a');
          a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
          a.download = 'batto-history.csv';
          a.click();
        };
        const cv = $('#hChart', el);
        cv.addEventListener('mousemove', (e) => chartHover(cv, $('#hTip', el), e));
        cv.addEventListener('mouseleave', () => ($('#hTip', el).style.display = 'none'));
      },
      update: (el) => {
        drawChart($('#hChart', el), HIST, histRange);
        const from = Date.now() - histRange;
        const pts = HIST.filter((s) => s.t >= from);
        const lv = pts.map((p) => p.l);
        const chgMs = pts.reduce((acc, p, i) => (i && pts[i - 1].c ? acc + (p.t - pts[i - 1].t) : acc), 0);
        $('#hStats', el).innerHTML = `
          <div class="card tile"><small>Samples</small><b>${pts.length}</b><span>in range</span></div>
          <div class="card tile"><small>Lowest</small><b>${lv.length ? Math.min(...lv) + '%' : '—'}</b></div>
          <div class="card tile"><small>Highest</small><b>${lv.length ? Math.max(...lv) + '%' : '—'}</b></div>
          <div class="card tile"><small>Time charging</small><b>${chgMs ? fmtDur(chgMs / 60000) : '—'}</b></div>`;
      },
    };
  }

  function mouseBlock() {
    const PRESET_DPI = [400, 800, 1200, 1600, 3200];
    return {
      html: () => `
        <div class="section">DPI</div>
        <div class="card mouse-card">
          <div class="mouse-now"><b id="mDpiNow">--</b><span id="mName">Reading your mouse…</span></div>
          <div class="seg" id="mPresets">${PRESET_DPI.map((v) => `<button data-v="${v}">${v}</button>`).join('')}</div>
          <div class="btns mouse-custom">
            <input type="number" id="mDpi" min="100" max="30000" step="50" aria-label="Custom DPI">
            <button class="btn primary" id="mApply">Set DPI</button>
          </div>
        </div>
        <div class="section">Polling rate</div>
        <div class="card mouse-card">
          <div class="seg" id="mPolling">${[125, 500, 1000].map((v) => `<button data-v="${v}">${v} Hz</button>`).join('')}</div>
          <p class="mouse-note">If Razer Synapse is running, it may put its own values back.</p>
          <div class="btns"><button class="btn" id="mRead">Read from mouse</button></div>
        </div>`,
      mount: (el) => {
        const show = (r) => {
          if (!r.ok) {
            $('#mName', el).textContent = r.error;
            toast(r.error, true);
            return false;
          }
          $('#mName', el).textContent = r.deviceName;
          if (r.dpi) {
            $('#mDpiNow', el).textContent = r.dpi.x;
            $('#mDpi', el).value = r.dpi.x;
          }
          $$('#mPresets button', el).forEach((b) => b.classList.toggle('on', !!r.dpi && Number(b.dataset.v) === r.dpi.x));
          $$('#mPolling button', el).forEach((b) => b.classList.toggle('on', Number(b.dataset.v) === r.pollingRate));
          return true;
        };
        const apply = async (dpi) => {
          const r = await batto.setDpi(dpi);
          if (show(r)) toast(`DPI set to ${r.dpi ? r.dpi.x : dpi}`);
        };
        $$('#mPresets button', el).forEach((b) => (b.onclick = () => apply(Number(b.dataset.v))));
        $('#mApply', el).onclick = () => apply(Number($('#mDpi', el).value));
        $$('#mPolling button', el).forEach(
          (b) =>
            (b.onclick = async () => {
              const r = await batto.setPollingRate(Number(b.dataset.v));
              if (show(r)) toast(`Polling rate set to ${r.pollingRate} Hz`);
            })
        );
        $('#mRead', el).onclick = async () => show(await batto.getMouse());
        batto.getMouse().then(show);
      },
    };
  }

  function devicesBlock() {
    return {
      html: () => `<div class="rows" id="devList"><div class="empty">Scanning…</div></div>
        <div class="btns" style="margin-top:10px"><button class="btn" id="btnScan">Rescan</button><button class="btn primary" id="btnPoll">Read battery now</button></div>`,
      mount: (el) => {
        const scan = async () => {
          const r = await batto.scanDevices();
          const list = $('#devList', el);
          if (!r.hidAvailable) {
            list.innerHTML = `<div class="empty">USB HID support failed to load.<br><small>${esc(r.error)}</small><br>Run <code>npm install</code> again.</div>`;
            return;
          }
          if (!r.devices.length) {
            list.innerHTML = `<div class="empty">No Razer devices found. Plug in the HyperSpeed dongle or USB cable.</div>`;
            return;
          }
          list.innerHTML = r.devices
            .map(
              (d) => `<div class="dev"><div class="ico-wrap">${d.connection === 'wired' ? Batto.ICONS.wired : d.connection === 'wireless' ? Batto.ICONS.wireless : Batto.ICONS.mouse}</div>
              <div class="d-main"><b>${esc(d.name)}</b><small>${d.pidHex} · ${d.connection} · ${d.interfaces} interface${d.interfaces > 1 ? 's' : ''}</small></div>
              ${d.supported ? '<span class="chip ok">Supported</span>' : '<span class="chip">Not a battery device</span>'}</div>`
            )
            .join('');
        };
        $('#btnScan', el).onclick = scan;
        $('#btnPoll', el).onclick = async () => {
          ST = await batto.pollNow();
          refreshState();
          toast(ST.status === 'ok' ? `${ST.deviceName}: ${ST.level}%` : 'Could not read battery: ' + ST.status, ST.status !== 'ok');
        };
        scan();
      },
    };
  }

  function diagBlock() {
    return {
      html: () => `<div class="code" id="diag"></div>
        <div class="btns" style="margin-top:10px"><button class="btn" id="btnCopyDiag">Copy diagnostics for a bug report</button></div>`,
      mount: (el) => {
        $('#btnCopyDiag', el).onclick = async () => {
          const scan = await batto.scanDevices();
          const hex = (n) => '0x' + Number(n).toString(16).padStart(4, '0').toUpperCase();
          const report = [
            `Batto ${INFO.version} · Electron ${INFO.electron} · ${INFO.platform}`,
            `Status: ${ST.status}${ST.error ? ' (' + ST.error + ')' : ''}`,
            `Device: ${ST.deviceName || '—'} · ${ST.connection || '—'} · PID ${ST.pid ? hex(ST.pid) : '—'}`,
            `HID available: ${scan.hidAvailable}${scan.error ? ' (' + scan.error + ')' : ''}`,
            'Razer HID devices:',
            ...(scan.devices.length
              ? scan.devices.map((d) => `  - ${hex(d.pid)} ${d.name} [${d.connection}] interfaces=${d.interfaces} supported=${d.supported}`)
              : ['  (none)']),
          ].join('\n');
          try {
            await navigator.clipboard.writeText(report);
            toast('Diagnostics copied — paste them into your GitHub issue');
          } catch {
            const ta = document.createElement('textarea');
            ta.value = report;
            document.body.appendChild(ta);
            ta.select();
            const ok = document.execCommand('copy');
            ta.remove();
            toast(ok ? 'Diagnostics copied' : 'Could not copy to the clipboard', !ok);
          }
        };
      },
      update: (el) => {
        $('#diag', el).textContent = JSON.stringify(
          { ...ST, lastUpdated: ST.lastUpdated && new Date(ST.lastUpdated).toLocaleString(), lastSeen: ST.lastSeen && new Date(ST.lastSeen).toLocaleString() },
          null,
          2
        );
      },
    };
  }

  function aboutBlock() {
    return {
      html: () => `
        <div class="card about">
          ${INFO.logo ? `<img src="${INFO.logo}" alt="Batto logo">` : ''}
          <div><h2>Batto</h2><p>Version ${esc(INFO.version)} · Electron ${esc(INFO.electron)}</p>
          <p>A tiny desktop widget for your Razer mouse battery. Talks to the mouse directly over USB HID — no Razer Synapse required.</p></div>
        </div>
        <div class="section">Tips</div>
        <div class="card" style="padding:14px 18px;color:var(--fg2);line-height:1.8">
          • Drag the widget anywhere · double-click it for settings · right-click for quick options<br>
          • Click the tray icon to show/hide the widget, or press <b>${esc(S.general.hotkey || '—')}</b><br>
          • Turn on <b>Demo mode</b> (Device page) to preview styles and alerts without a mouse<br>
          • Estimates get better as Batto learns your charge and drain rates
        </div>
        <div class="section">Data</div>
        <div class="code">${esc(INFO.userData)}</div>`,
    };
  }

  /* ------------------------------------------------------------ */
  /* History chart                                                 */
  /* ------------------------------------------------------------ */

  let chartGeom = null;
  function drawChart(cv, samples, range, { compact = false } = {}) {
    if (!cv) return;
    const dpr = window.devicePixelRatio || 1;
    const W = cv.clientWidth, H = cv.clientHeight;
    if (!W || !H) return;
    cv.width = W * dpr;
    cv.height = H * dpr;
    const ctx = cv.getContext('2d');
    ctx.scale(dpr, dpr);
    const padL = compact ? 30 : 38, padR = 10, padT = 10, padB = 24;
    const now = Date.now(), from = now - range;
    const X = (t) => padL + ((t - from) / range) * (W - padL - padR);
    const Y = (l) => padT + (1 - l / 100) * (H - padT - padB);

    ctx.font = '11px Segoe UI';
    ctx.fillStyle = '#6b7383';
    ctx.strokeStyle = 'rgba(255,255,255,.06)';
    ctx.lineWidth = 1;
    for (const l of compact ? [0, 50, 100] : [0, 25, 50, 75, 100]) {
      ctx.beginPath();
      ctx.moveTo(padL, Y(l) + 0.5);
      ctx.lineTo(W - padR, Y(l) + 0.5);
      ctx.stroke();
      ctx.textAlign = 'right';
      ctx.fillText(l + '%', padL - 6, Y(l) + 4);
    }
    const ticks = compact ? 4 : 6;
    ctx.textAlign = 'center';
    for (let i = 0; i <= ticks; i++) {
      const t = from + (range * i) / ticks;
      const d = new Date(t);
      const lbl = range > 48 * 3600e3 ? d.toLocaleDateString([], { month: 'short', day: 'numeric' }) : d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      ctx.fillText(lbl, Math.min(W - 30, Math.max(padL + 20, X(t))), H - 6);
    }

    const pts = samples.filter((s) => s.t >= from - 3600e3);
    // Include the live reading so the line reaches "now".
    if (ST.status === 'ok' && ST.level != null && !ST.demo) pts.push({ t: now, l: ST.level, c: ST.charging ? 1 : 0 });
    chartGeom = { pts, X, Y, from, range, padL, padR, W };
    if (pts.length < 2) {
      ctx.fillStyle = '#6b7383';
      ctx.textAlign = 'center';
      ctx.font = '13px Segoe UI';
      ctx.fillText(samples.length ? 'Not enough data in this range yet' : 'History will appear here as Batto records your battery', W / 2, H / 2);
      return;
    }
    // Charging shading
    ctx.fillStyle = Batto.rgba(S.appearance.chargingColor, 0.13);
    for (let i = 1; i < pts.length; i++) {
      if (pts[i - 1].c) {
        const x0 = Math.max(padL, X(pts[i - 1].t)), x1 = X(pts[i].t);
        ctx.fillRect(x0, padT, x1 - x0, H - padT - padB);
      }
    }
    // Area + line, colored by level
    ctx.save();
    ctx.beginPath();
    ctx.rect(padL, 0, W - padL - padR, H);
    ctx.clip();
    const grad = ctx.createLinearGradient(0, Y(100), 0, Y(0));
    const a = S.appearance;
    grad.addColorStop(0, a.colorMode === 'static' ? a.staticColor : a.highColor);
    grad.addColorStop(1 - a.midThreshold / 100, a.colorMode === 'static' ? a.staticColor : a.midColor);
    grad.addColorStop(1 - a.lowThreshold / 100, a.colorMode === 'static' ? a.staticColor : a.lowColor);
    grad.addColorStop(1, a.colorMode === 'static' ? a.staticColor : a.lowColor);
    ctx.beginPath();
    pts.forEach((p, i) => (i ? ctx.lineTo(X(p.t), Y(p.l)) : ctx.moveTo(X(p.t), Y(p.l))));
    ctx.lineTo(X(pts[pts.length - 1].t), Y(0));
    ctx.lineTo(X(pts[0].t), Y(0));
    ctx.closePath();
    ctx.globalAlpha = 0.12;
    ctx.fillStyle = grad;
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.beginPath();
    pts.forEach((p, i) => (i ? ctx.lineTo(X(p.t), Y(p.l)) : ctx.moveTo(X(p.t), Y(p.l))));
    ctx.strokeStyle = grad;
    ctx.lineWidth = 2.2;
    ctx.lineJoin = 'round';
    ctx.stroke();
    ctx.restore();
  }

  function chartHover(cv, tip, e) {
    if (!chartGeom || chartGeom.pts.length < 2) return;
    const r = cv.getBoundingClientRect();
    const x = e.clientX - r.left;
    const { pts, X, Y, from, range, padL, padR, W } = chartGeom;
    const t = from + ((x - padL) / (W - padL - padR)) * range;
    let best = null;
    for (const p of pts) if (!best || Math.abs(p.t - t) < Math.abs(best.t - t)) best = p;
    if (!best) return;
    tip.style.display = 'block';
    tip.innerHTML = `<b>${best.l}%</b>${best.c ? ' · charging' : ''}<br><span style="color:var(--fg3)">${new Date(best.t).toLocaleString([], { weekday: 'short', hour: '2-digit', minute: '2-digit' })}</span>`;
    tip.style.left = Math.min(r.width - 140, X(best.t) + 26) + 'px';
    tip.style.top = Y(best.l) + 4 + 'px';
  }

  /* ------------------------------------------------------------ */
  /* Rendering                                                     */
  /* ------------------------------------------------------------ */

  let rowDefs = [];

  function renderPage() {
    const def = PAGES[page] || PAGES.dashboard;
    $$('#nav a').forEach((a) => a.classList.toggle('active', a.dataset.page === page));
    document.body.classList.toggle('show-preview', !!def.preview);
    rowDefs = [];
    mounted = [];
    const parts = [`<h1 class="page-title">${def.title}</h1>${def.desc ? `<p class="page-desc">${def.desc}</p>` : ''}`];
    const customs = [];
    for (const b of def.blocks) {
      if (b.section) parts.push(`<div class="section">${b.section}</div>`);
      else if (b.rows) {
        parts.push(`<div class="rows">${b.rows.map((r) => rowHtml(r, rowDefs.push(r) - 1)).join('')}</div>`);
      } else if (b.custom) {
        const blk = typeof b.custom === 'function' ? b.custom() : b.custom;
        const id = 'blk' + customs.length;
        customs.push({ id, blk });
        parts.push(`<div id="${id}">${blk.html()}</div>`);
      }
    }
    const content = $('#content');
    content.innerHTML = parts.join('');
    content.scrollTop = 0;
    for (const { id, blk } of customs) {
      const el = document.getElementById(id);
      blk.mount && blk.mount(el);
      mounted.push({ el, update: blk.update });
      blk.update && blk.update(el);
    }
    bindRows();
    refreshConditional();
    refreshPreview();
    $('#btnToggleWidget').textContent = S.widget.visible ? 'Hide widget' : 'Show widget';
  }

  function bindRows() {
    $$('#content [data-i]').forEach((inp) => {
      const r = rowDefs[+inp.dataset.i];
      if (!r) return;
      if (r.type === 'toggle') inp.onchange = () => set(r.k, inp.checked);
      else if (r.type === 'range')
        inp.oninput = () => {
          const v = parseFloat(inp.value);
          inp.nextElementSibling.textContent = (r.fmt || String)(v);
          set(r.k, v, { throttle: true });
        };
      else if (r.type === 'select') inp.onchange = () => set(r.k, r.num ? Number(inp.value) : inp.value);
      else if (r.type === 'color')
        inp.oninput = () => {
          inp.previousElementSibling.textContent = inp.value;
          set(r.k, inp.value, { throttle: true });
        };
      else if (r.type === 'time') inp.onchange = () => set(r.k, inp.value);
      else if (r.type === 'hotkey') bindHotkey(inp, r);
    });
    $$('#content [data-clear]').forEach((b) => {
      b.onclick = () => {
        const r = rowDefs[+b.dataset.clear];
        set(r.k, '');
        b.previousElementSibling.value = 'None';
      };
    });
    const ts = $('#btnTestSound');
    if (ts) ts.onclick = () => batto.previewSound({ type: S.alerts.soundType, volume: S.alerts.volume });
  }

  function bindHotkey(inp, r) {
    const KEYMAP = { ' ': 'Space', ArrowUp: 'Up', ArrowDown: 'Down', ArrowLeft: 'Left', ArrowRight: 'Right', '+': 'Plus' };
    inp.onfocus = () => {
      inp.classList.add('listening');
      inp.value = 'Press keys…';
    };
    inp.onblur = () => {
      inp.classList.remove('listening');
      inp.value = get(r.k) || 'None';
    };
    inp.onkeydown = (e) => {
      e.preventDefault();
      if (e.key === 'Escape') return inp.blur();
      if (e.key === 'Backspace' || e.key === 'Delete') {
        set(r.k, '');
        return inp.blur();
      }
      if (['Control', 'Shift', 'Alt', 'Meta'].includes(e.key)) return;
      const mods = [];
      if (e.ctrlKey) mods.push('Ctrl');
      if (e.altKey) mods.push('Alt');
      if (e.shiftKey) mods.push('Shift');
      if (e.metaKey) mods.push('Super');
      let key = KEYMAP[e.key] || (e.key.length === 1 ? e.key.toUpperCase() : e.key);
      if (!mods.length && !/^F\d{1,2}$/.test(key)) {
        inp.value = 'Add Ctrl / Alt / Shift';
        return;
      }
      const accel = [...mods, key].join('+');
      set(r.k, accel);
      inp.blur();
      toast('Shortcut set to ' + accel);
    };
  }

  function refreshConditional() {
    $$('#content [data-row]').forEach((row) => {
      const r = rowDefs[+row.dataset.row];
      row.classList.toggle('hidden', !!(r.when && !r.when()));
    });
  }

  /* ------------------------------------------------------------ */
  /* Live preview                                                  */
  /* ------------------------------------------------------------ */

  let pvMode = 'live';
  function previewState() {
    const lvl = +$('#pvLevel').value;
    if (pvMode === 'live') {
      if (ST.status === 'ok' || ST.status === 'asleep') return ST;
      return sampleState(lvl, false);
    }
    if (pvMode === 'asleep') return { ...sampleState(lvl), status: 'asleep' };
    return sampleState(lvl, pvMode === 'charging');
  }

  function refreshPreview() {
    if (!document.body.classList.contains('show-preview')) return;
    const s = structuredClone(S);
    Batto.render($('#pvRoot'), previewState(), s, { preview: true });
    $('#pvRoot').style.opacity = S.appearance.opacity;
  }

  function refreshLocal() {
    refreshConditional();
    refreshPreview();
    mounted.forEach((m) => m.update && page !== 'dashboard' && page !== 'charging' && page !== 'device' && page !== 'history' && m.update(m.el));
  }

  $('#pvLevel').oninput = (e) => {
    $('#pvLevelVal').textContent = e.target.value + '%';
    if (pvMode === 'live') {
      pvMode = 'battery';
      $$('#pvMode button').forEach((b) => b.classList.toggle('on', b.dataset.v === 'battery'));
    }
    refreshPreview();
  };
  $$('#pvMode button').forEach(
    (b) =>
      (b.onclick = () => {
        pvMode = b.dataset.v;
        $$('#pvMode button').forEach((x) => x.classList.toggle('on', x === b));
        refreshPreview();
      })
  );
  $('#pvStage').classList.add('dark');
  $$('#pvBg button').forEach(
    (b) =>
      (b.onclick = () => {
        $$('#pvBg button').forEach((x) => x.classList.toggle('on', x === b));
        $('#pvStage').className = 'pv-stage ' + b.dataset.v;
      })
  );

  /* ------------------------------------------------------------ */
  /* Navigation & live updates                                     */
  /* ------------------------------------------------------------ */

  function go(p) {
    page = PAGES[p] ? p : 'dashboard';
    history.replaceState(null, '', '#' + page);
    renderPage();
  }
  $$('#nav a').forEach((a) => (a.onclick = () => go(a.dataset.page)));
  $('#btnToggleWidget').onclick = () => batto.toggleWidget(!S.widget.visible);

  function refreshState() {
    const tb = $('#tbStatus');
    tb.textContent =
      ST.status === 'ok'
        ? `${ST.deviceName} · ${ST.level}%${ST.charging ? ' · charging' : ''}`
        : ST.status === 'asleep'
          ? `${ST.deviceName || 'Mouse'} · asleep`
          : ST.status === 'not_found'
            ? 'No mouse detected'
            : ST.status === 'searching'
              ? 'Searching…'
              : 'Read error';
    mounted.forEach((m) => m.update && m.update(m.el));
    refreshPreview();
  }

  batto.onState((s) => {
    ST = s;
    refreshState();
  });
  batto.onHistory((h) => (HIST = h));
  batto.onSettings((s) => {
    const visChanged = s.widget.visible !== S.widget.visible;
    S = s;
    $('#btnToggleWidget').textContent = S.widget.visible ? 'Hide widget' : 'Show widget';
    if (visChanged && (page === 'dashboard' || page === 'widget')) renderPage();
    else refreshPreview();
  });
  batto.onNavigate((p) => go(p));
  window.addEventListener('resize', () => mounted.forEach((m) => m.update && (page === 'history' || page === 'dashboard') && m.update(m.el)));

  // Refresh "x minutes ago" labels.
  setInterval(() => {
    if (page === 'dashboard' || page === 'charging') mounted.forEach((m) => m.update && m.update(m.el));
  }, 30000);

  go(page);
  refreshState();
})();
