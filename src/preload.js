const { contextBridge, ipcRenderer } = require('electron');

const on = (channel) => (cb) => {
  const fn = (_e, data) => cb(data);
  ipcRenderer.on(channel, fn);
  return () => ipcRenderer.removeListener(channel, fn);
};

contextBridge.exposeInMainWorld('batto', {
  getState: () => ipcRenderer.invoke('get-state'),
  getSettings: () => ipcRenderer.invoke('get-settings'),
  setSettings: (patch) => ipcRenderer.invoke('set-settings', patch),
  resetSettings: (section) => ipcRenderer.invoke('reset-settings', section),
  pollNow: () => ipcRenderer.invoke('poll-now'),
  scanDevices: () => ipcRenderer.invoke('scan-devices'),
  getMouse: () => ipcRenderer.invoke('mouse-get'),
  setDpi: (dpi) => ipcRenderer.invoke('mouse-set-dpi', dpi),
  setPollingRate: (hz) => ipcRenderer.invoke('mouse-set-polling', hz),
  getHistory: () => ipcRenderer.invoke('get-history'),
  clearHistory: () => ipcRenderer.invoke('clear-history'),
  appInfo: () => ipcRenderer.invoke('app-info'),
  supportedDevices: () => ipcRenderer.invoke('supported-devices'),
  exportSettings: () => ipcRenderer.invoke('export-settings'),
  importSettings: () => ipcRenderer.invoke('import-settings'),
  testAlert: (kind) => ipcRenderer.invoke('test-alert', kind),
  previewSound: (opts) => ipcRenderer.send('play-sound-preview', opts),

  openSettings: (page) => ipcRenderer.send('open-settings', page),
  toggleWidget: (v) => ipcRenderer.send('toggle-widget', v),
  openExternal: (url) => ipcRenderer.send('open-external', url),
  openDataFolder: () => ipcRenderer.send('open-data-folder'),
  quit: () => ipcRenderer.send('quit'),

  resizeWidget: (size) => ipcRenderer.send('widget-resize', size),
  dragStart: () => ipcRenderer.send('widget-drag-start'),
  dragEnd: () => ipcRenderer.send('widget-drag-end'),
  contextMenu: () => ipcRenderer.send('widget-context-menu'),
  setTrayImage: (dataUrl) => ipcRenderer.send('tray-image', dataUrl),

  onState: on('state'),
  onSettings: on('settings'),
  onHistory: on('history'),
  onPlaySound: on('play-sound'),
  onFlash: on('flash'),
  onNavigate: on('navigate'),
});
