const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('glasswing', {
  getSettings: () => ipcRenderer.invoke('settings:get'),
  saveSettings: (patch) => ipcRenderer.invoke('settings:set', patch),

  streamLLM: (payload) => ipcRenderer.invoke('llm:start', payload),
  cancelLLM: (requestId) => ipcRenderer.invoke('llm:cancel', requestId),
  testConnection: (overrides) => ipcRenderer.invoke('llm:test', overrides),
  listModels: (overrides) => ipcRenderer.invoke('llm:models', overrides),
  onLLMEvent: (cb) => {
    const handler = (_event, data) => cb(data);
    ipcRenderer.on('llm:event', handler);
    return () => ipcRenderer.removeListener('llm:event', handler);
  },

  captureScreen: () => ipcRenderer.invoke('screen:capture'),
  transcribeCloud: (pcm, language) => ipcRenderer.invoke('stt:cloud', { pcm, language }),
  sttStatus: () => ipcRenderer.invoke('stt:status'),

  listSessions: () => ipcRenderer.invoke('session:list'),
  getSession: (id) => ipcRenderer.invoke('session:get', id),
  saveSession: (session) => ipcRenderer.invoke('session:save', session),
  deleteSession: (id) => ipcRenderer.invoke('session:delete', id),

  setExpanded: (next) => ipcRenderer.invoke('window:set-expanded', next),
  setWindowMode: (mode) => ipcRenderer.invoke('window:set-mode', mode),
  verifyPin: (pin) => ipcRenderer.invoke('pin:verify', { pin }),
  setPin: (currentPin, newPin) => ipcRenderer.invoke('pin:set', { currentPin, newPin }),
  clearPin: (currentPin) => ipcRenderer.invoke('pin:clear', { currentPin }),
  toggleWindow: () => ipcRenderer.invoke('window:toggle'),
  hideWindow: () => ipcRenderer.invoke('window:hide'),
  quit: () => ipcRenderer.invoke('app:quit'),
  copyText: (text) => ipcRenderer.invoke('clipboard:write', text),
  openExternal: (url) => ipcRenderer.invoke('shell:open', url),
  appInfo: () => ipcRenderer.invoke('app:info'),
  setCaptureState: (listening) => ipcRenderer.invoke('capture:state', Boolean(listening)),
  testCapture: () => ipcRenderer.invoke('test:capture'),

  onHotkey: (cb) => {
    const handler = (_event, action) => cb(action);
    ipcRenderer.on('hotkey', handler);
    return () => ipcRenderer.removeListener('hotkey', handler);
  },
  onWindowShown: (cb) => {
    const handler = () => cb();
    ipcRenderer.on('window:shown', handler);
    return () => ipcRenderer.removeListener('window:shown', handler);
  },
  onWindowHidden: (cb) => {
    const handler = () => cb();
    ipcRenderer.on('window:hidden', handler);
    return () => ipcRenderer.removeListener('window:hidden', handler);
  }
});
