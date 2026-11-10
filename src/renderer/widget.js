(async function () {
  const root = document.getElementById('root');
  let state = await batto.getState();
  let settings = await batto.getSettings();
  let lastTray = '';
  const PAD = 14;

  function draw() {
    Batto.render(root, state, settings);
    document.body.classList.toggle('locked', !!settings.widget.locked);
    updateTray();
  }

  function updateTray() {
    const key = [state.status, state.level, state.charging, settings.appearance.colorMode, settings.appearance.useChargingColor,
      settings.appearance.highColor, settings.appearance.midColor, settings.appearance.lowColor, settings.appearance.staticColor,
      settings.appearance.chargingColor, settings.appearance.lowThreshold, settings.appearance.midThreshold, settings.general.trayPercent].join('|');
    if (key === lastTray) return;
    lastTray = key;
    if (settings.general.trayPercent) batto.setTrayImage(Batto.drawTrayIcon(state, settings));
  }

  // Keep the window sized to the content.
  const ro = new ResizeObserver(() => {
    const r = root.getBoundingClientRect();
    batto.resizeWidget({ width: r.width + PAD * 2, height: r.height + PAD * 2 });
  });
  ro.observe(root);

  // Dragging (manual, so right-click menus work on a frameless window).
  let dragging = false;
  root.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || settings.widget.locked) return;
    dragging = true;
    root.setPointerCapture(e.pointerId);
    document.body.classList.add('dragging');
    batto.dragStart();
  });
  const endDrag = () => {
    if (!dragging) return;
    dragging = false;
    document.body.classList.remove('dragging');
    batto.dragEnd();
  };
  root.addEventListener('pointerup', endDrag);
  root.addEventListener('pointercancel', endDrag);
  root.addEventListener('lostpointercapture', endDrag);

  root.addEventListener('dblclick', () => batto.openSettings());
  window.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    batto.contextMenu();
  });

  batto.onState((s) => {
    state = s;
    draw();
  });
  batto.onSettings((s) => {
    settings = s;
    draw();
  });
  batto.onPlaySound(({ type, volume }) => BattoSounds.play(type, volume));
  batto.onFlash(() => {
    document.body.classList.remove('flash');
    void document.body.offsetWidth;
    document.body.classList.add('flash');
    setTimeout(() => document.body.classList.remove('flash'), 3200);
  });

  draw();
})();
