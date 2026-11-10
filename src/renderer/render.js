/* Batto shared widget renderer — used by the widget and by the settings preview. */
(function (global) {
  const ICONS = {
    bolt: '<svg class="ico bolt" viewBox="0 0 24 24"><path d="M13.2 2 4.5 13.4h6.1L9.8 22l8.7-11.4h-6.1z"/></svg>',
    mouse:
      '<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><rect x="6" y="2.5" width="12" height="19" rx="6"/><path d="M12 6.5v3.5"/></svg>',
    wireless:
      '<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M4.5 9.5a11 11 0 0 1 15 0"/><path d="M7.5 12.8a6.6 6.6 0 0 1 9 0"/><circle cx="12" cy="16.5" r="1.3" fill="currentColor" stroke="none"/></svg>',
    wired:
      '<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M9 3v4M15 3v4M7 7h10v4a5 5 0 0 1-10 0z"/><path d="M12 16v5"/></svg>',
    moon: '<svg class="ico" viewBox="0 0 24 24"><path fill="currentColor" d="M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5z"/></svg>',
    off: '<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><rect x="6" y="2.5" width="12" height="19" rx="6"/><path d="M3 3l18 18"/></svg>',
  };

  function hexToRgb(hex) {
    let h = String(hex || '#000').replace('#', '');
    if (h.length === 3) h = h.split('').map((c) => c + c).join('');
    const n = parseInt(h, 16) || 0;
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  const rgba = (hex, a) => {
    const [r, g, b] = hexToRgb(hex);
    return `rgba(${r},${g},${b},${a})`;
  };
  function mix(a, b, t) {
    const A = hexToRgb(a), B = hexToRgb(b);
    const c = A.map((v, i) => Math.round(v + (B[i] - v) * Math.max(0, Math.min(1, t))));
    return '#' + c.map((v) => v.toString(16).padStart(2, '0')).join('');
  }

  function levelColor(state, a) {
    const level = state.level;
    if (level == null || (state.status !== 'ok' && state.status !== 'asleep')) return '#7a808c';
    if (state.charging && a.useChargingColor) return a.chargingColor;
    if (a.colorMode === 'static') return a.staticColor;
    if (a.colorMode === 'gradient') {
      if (level <= a.lowThreshold) return a.lowColor;
      if (level <= a.midThreshold)
        return mix(a.lowColor, a.midColor, (level - a.lowThreshold) / Math.max(1, a.midThreshold - a.lowThreshold));
      return mix(a.midColor, a.highColor, (level - a.midThreshold) / Math.max(1, 100 - a.midThreshold));
    }
    if (level <= a.lowThreshold) return a.lowColor;
    if (level <= a.midThreshold) return a.midColor;
    return a.highColor;
  }

  function formatDuration(min) {
    if (min == null || !isFinite(min)) return null;
    if (min < 1) return '<1m';
    min = Math.round(min); // round first so 59.7 becomes "1h", never "60m" or "0h 60m"
    if (min < 60) return `${min}m`;
    const h = Math.floor(min / 60);
    const m = min % 60;
    if (h < 24) return m ? `${h}h ${m}m` : `${h}h`;
    const d = Math.floor(h / 24);
    return `${d}d ${h % 24}h`;
  }

  function statusText(state, a, fullLevel = 100) {
    switch (state.status) {
      case 'ok': {
        const est = a.showTimeEstimate ? formatDuration(state.estimate && state.estimate.minutes) : null;
        if (state.charging) {
          if (state.level >= fullLevel) return 'Fully charged';
          return est ? `Charging · ${est} to full` : 'Charging';
        }
        return est ? `≈ ${est} left` : state.connection === 'wired' ? 'Plugged in' : 'On battery';
      }
      case 'asleep':
        return 'Asleep · last ' + (state.level != null ? state.level + '%' : '—');
      case 'not_found':
        return 'No mouse found';
      case 'searching':
        return 'Searching…';
      default:
        return "Can't read battery";
    }
  }

  function themeVars(a) {
    const op = a.bgOpacity;
    switch (a.theme) {
      case 'light':
        return { bg: rgba('#f5f6f9', op), fg: '#15171c', dim: 'rgba(21,23,28,.55)', track: 'rgba(0,0,0,.09)', border: 'rgba(0,0,0,.08)' };
      case 'glass':
        return { bg: rgba('#1a1d26', op * 0.45), fg: '#ffffff', dim: 'rgba(255,255,255,.65)', track: 'rgba(255,255,255,.14)', border: 'rgba(255,255,255,.22)' };
      case 'custom':
        return { bg: rgba(a.bgColor, op), fg: a.textColor, dim: rgba(a.textColor, 0.6), track: rgba(a.textColor, 0.12), border: rgba(a.textColor, 0.12) };
      default:
        return { bg: rgba('#12141a', op), fg: '#f2f4f8', dim: 'rgba(242,244,248,.55)', track: 'rgba(255,255,255,.09)', border: 'rgba(255,255,255,.07)' };
    }
  }

  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

  function render(root, state, settings, opts = {}) {
    const a = settings.appearance;
    const fullLevel = settings.alerts ? settings.alerts.fullLevel : 100;
    const color = levelColor(state, a);
    const t = themeVars(a);
    const lvl = state.level;
    const hasLevel = lvl != null && (state.status === 'ok' || state.status === 'asleep');
    const pctNum = hasLevel ? lvl : '--';
    const sign = a.showPercentSign && hasLevel ? '<span class="sign">%</span>' : '';
    const charging = state.status === 'ok' && state.charging;
    const asleep = state.status === 'asleep';
    const name = state.deviceName || 'Razer mouse';
    const status = statusText(state, a, fullLevel);
    const fill = hasLevel ? lvl : 0;

    const connIcon =
      state.status === 'ok' ? (state.connection === 'wired' ? ICONS.wired : ICONS.wireless) : asleep ? ICONS.moon : ICONS.off;
    const conn = a.showConnection ? `<span class="conn" title="${esc(state.connection || '')}">${connIcon}</span>` : '';
    const bolt = charging ? ICONS.bolt : '';
    const nameRow = a.showDeviceName ? `<div class="name">${esc(name)}</div>` : '';
    const statusRow = a.showStatus ? `<div class="status">${esc(status)}</div>` : '';

    let inner = '';
    switch (a.style) {
      case 'bar':
        inner = `
          <div class="row top">${a.showDeviceName ? `<span class="name">${ICONS.mouse}${esc(name)}</span>` : `<span class="name">${ICONS.mouse}</span>`}${conn}</div>
          <div class="row mid"><span class="pct">${pctNum}${sign}</span>${bolt}</div>
          <div class="bar"><div class="bar-fill" style="width:${fill}%"></div></div>
          ${statusRow}`;
        break;
      case 'pill':
        inner = `
          <span class="pill-ico">${ICONS.mouse}</span>
          <span class="pct">${pctNum}${sign}</span>${bolt}
          <span class="pill-bar"><span class="pill-bar-fill" style="width:${fill}%"></span></span>`;
        break;
      case 'battery':
        inner = `
          ${a.showDeviceName ? `<div class="row top"><span class="name">${esc(name)}</span>${conn}</div>` : ''}
          <div class="batt-wrap">
            <div class="batt"><div class="batt-fill" style="width:${fill}%"></div>
              <div class="batt-label">${bolt}<span class="pct">${pctNum}${sign}</span></div>
            </div><div class="batt-cap"></div>
          </div>
          ${statusRow}`;
        break;
      case 'minimal':
        inner = `<span class="pct">${pctNum}${sign}</span>${bolt}`;
        break;
      case 'ring':
      default: {
        const R = 42;
        const C = 2 * Math.PI * R;
        const th = Math.max(2, Math.min(16, a.ringThickness));
        const sweepDash = (C * 0.22).toFixed(2);
        inner = `
          <div class="ring">
            <svg viewBox="0 0 100 100">
              <circle class="track" cx="50" cy="50" r="${R}" stroke-width="${th}"/>
              <circle class="fill" cx="50" cy="50" r="${R}" stroke-width="${th}"
                stroke-dasharray="${C.toFixed(2)}" stroke-dashoffset="${(C * (1 - fill / 100)).toFixed(2)}"/>
              ${charging ? `
                <circle class="charge-pulse" cx="50" cy="50" r="${R}" stroke-width="${th}"/>
                <circle class="charge-orb" cx="50" cy="50" r="${R}" stroke-width="${Math.max(3, th + 1.5)}"
                  stroke-dasharray="${sweepDash} ${(C - sweepDash).toFixed(2)}"/>
              ` : ''}
            </svg>
            <div class="ring-center">${bolt}<span class="pct">${pctNum}${sign}</span></div>
          </div>
          ${nameRow || statusRow ? `<div class="meta">${nameRow}${statusRow}</div>` : ''}
          ${a.showConnection ? `<div class="corner">${conn}</div>` : ''}`;
      }
    }

    const cls = [
      'bw',
      'style-' + (a.style || 'ring'),
      'theme-' + a.theme,
      charging ? 'charging' : '',
      asleep && settings.widget && settings.widget.dimWhenAsleep ? 'asleep' : '',
      !hasLevel ? 'nolevel' : '',
      a.glow ? 'glow' : '',
      a.shadow ? 'shadow' : '',
      a.border ? 'border' : '',
      a.animations ? 'anim' : '',
      hasLevel && !charging && lvl <= a.lowThreshold ? 'low' : '',
      opts.preview ? 'preview' : '',
    ]
      .filter(Boolean)
      .join(' ');

    const html = `<div class="${cls}" style="
      --accent:${color};--accent-soft:${rgba(color, 0.18)};--accent-glow:${rgba(color, 0.55)};
      --bg:${t.bg};--fg:${t.fg};--dim:${t.dim};--track:${t.track};--bdr:${t.border};
      --radius:${a.cornerRadius}px;--font:'${String(a.font || 'Segoe UI').replace(/[^\w .-]/g, '')}', 'Segoe UI', sans-serif;--weight:${a.fontWeight};
      zoom:${a.scale};">
      <div class="bw-card">${inner}</div></div>`;

    if (root.__lastHtml !== html) {
      root.innerHTML = html;
      root.__lastHtml = html;
    }
    root.title = `${name}\n${hasLevel ? lvl + '%' : '—'} · ${status}`;
    return color;
  }

  /** Draws a 32x32 tray icon with the percentage. Returns a data URL. */
  function drawTrayIcon(state, settings) {
    const a = settings.appearance;
    const c = document.createElement('canvas');
    c.width = 32;
    c.height = 32;
    const ctx = c.getContext('2d');
    const hasLevel = state.level != null && state.status === 'ok';
    const color = levelColor(state, a);
    const r = 7;
    ctx.fillStyle = hasLevel ? color : '#5b616c';
    ctx.beginPath();
    ctx.moveTo(r, 0);
    ctx.arcTo(32, 0, 32, 32, r);
    ctx.arcTo(32, 32, 0, 32, r);
    ctx.arcTo(0, 32, 0, 0, r);
    ctx.arcTo(0, 0, 32, 0, r);
    ctx.fill();
    const [R, G, B] = hexToRgb(hasLevel ? color : '#5b616c');
    const lum = (0.299 * R + 0.587 * G + 0.114 * B) / 255;
    ctx.fillStyle = lum > 0.62 ? '#0b0c10' : '#ffffff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    let txt = hasLevel ? String(state.level) : state.status === 'asleep' ? 'z' : '–';
    if (hasLevel && state.level >= 100) txt = state.charging ? '⚡' : 'F';
    const size = txt.length >= 3 ? 15 : txt.length === 2 ? 20 : 22;
    ctx.font = `800 ${size}px "Segoe UI", sans-serif`;
    ctx.fillText(txt, 16, 17.5);
    return c.toDataURL('image/png');
  }

  global.Batto = { render, levelColor, formatDuration, statusText, drawTrayIcon, hexToRgb, rgba, ICONS };
})(window);
