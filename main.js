// Glasswing — personal, subscription-free private AI overlay.
// Main process: overlay window, tray, global shortcuts, encrypted settings/sessions,
// PIN lock, panichide, cloud LLM/STT proxying, and screen capture + OCR.

const {
  app, BrowserWindow, ipcMain, globalShortcut, Tray, Menu, session,
  desktopCapturer, screen, nativeImage, safeStorage, shell, clipboard
} = require('electron');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const net = require('net');
const { pathToFileURL } = require('url');

const APP_NAME = 'Glasswing';
const isWindows = process.platform === 'win32';
const isLinux = process.platform === 'linux';
const isWayland = isLinux && (String(process.env.XDG_SESSION_TYPE || '').toLowerCase() === 'wayland' || Boolean(process.env.WAYLAND_DISPLAY));
app.setName(APP_NAME);
app.setAppUserModelId('com.glasswing.app');
if (isLinux) {
  // Reverse-DNS app identity used by Wayland, WM_CLASS and xdg-desktop-portal.
  try { app.setDesktopName('com.glasswing.app'); } catch (err) { console.warn('[glasswing] desktopName:', err.message); }
}
if (process.env.GLASSWING_USER_DATA) {
  try { app.setPath('userData', process.env.GLASSWING_USER_DATA); } catch (err) { console.warn('[glasswing] GLASSWING_USER_DATA:', err.message); }
}

const APP_SRC_DIR = path.join(__dirname, 'src');
const APP_URL_PREFIX = pathToFileURL(APP_SRC_DIR + path.sep).href;

function isAppUrl(url) {
  return typeof url === 'string' && url.startsWith(APP_URL_PREFIX);
}

function isTrustedSender(event) {
  try {
    const frame = event.senderFrame;
    if (!frame || frame.parent) return false;
    return isAppUrl(frame.url);
  } catch {
    return false;
  }
}

const COMPACT_HEIGHT = 58;
const EXPANDED_HEIGHT = 760;
const WINDOW_WIDTH = 600;

const DEFAULTS = {
  provider: 'groq', // groq | gemini | openai | custom
  baseUrl: 'https://api.groq.com/openai/v1',
  model: 'openai/gpt-oss-120b',
  fastModel: 'openai/gpt-oss-20b',
  visionModel: '',
  sttBaseUrl: 'https://api.groq.com/openai/v1',
  sttModel: 'whisper-large-v3-turbo',
  language: 'en',
  outputLanguage: 'English',
  mode: 'general',
  customInstruction: '',
  micEnabled: true,
  systemEnabled: true,
  autoInsights: true,
  invisibility: true,
  hideTaskbar: true,
  retentionDays: 0, // 0 = keep forever
  clearOnExit: false,
  trayEnabled: true,
  lockOnStart: true,
  lockOnHide: true,
  consentAccepted: false,
  consentAt: '',
  backgroundListen: false,
  globalShortcuts: true
};

const ALLOWED_SETTING_KEYS = Object.keys(DEFAULTS);

let win = null;
let tray = null;
let isQuitting = false;
let expanded = false;
const llmAborts = new Map();

let settings = { ...DEFAULTS };
let apiKey = '';
let sttApiKey = '';
let pin = '';
let pinFailCount = 0;
let pinLockUntil = 0;
let lastPruneAt = 0;
let captureState = false;
let ocrWorkerPromise = null;
let ocrQueue = Promise.resolve();

// ---------- Settings storage (key encrypted with the OS credential store via safeStorage) ----------

function storePath() {
  return path.join(app.getPath('userData'), 'settings.json');
}

function encryptSecret(value) {
  if (!value) return '';
  try {
    if (safeStorage.isEncryptionAvailable()) {
      return 'enc:' + safeStorage.encryptString(value).toString('base64');
    }
  } catch (err) {
    console.warn('[glasswing] safeStorage unavailable:', err.message);
  }
  return 'b64:' + Buffer.from(value, 'utf8').toString('base64');
}

function decryptSecret(blob) {
  if (!blob) return '';
  try {
    if (blob.startsWith('enc:')) {
      return safeStorage.decryptString(Buffer.from(blob.slice(4), 'base64'));
    }
    if (blob.startsWith('b64:')) {
      return Buffer.from(blob.slice(4), 'base64').toString('utf8');
    }
  } catch (err) {
    console.warn('[glasswing] could not decrypt stored key:', err.message);
  }
  return '';
}

function loadStore() {
  try {
    const rawText = fs.readFileSync(storePath(), 'utf8').trim();
    // New format: the entire settings file is encrypted with the OS credential store. Legacy format: plain JSON with encrypted key fields.
    let raw;
    if (rawText.startsWith('enc:') || rawText.startsWith('b64:')) {
      raw = JSON.parse(decryptSecret(rawText) || '{}');
    } else {
      raw = JSON.parse(rawText);
    }
    settings = { ...DEFAULTS, ...(raw.settings || {}) };
    for (const k of Object.keys(settings)) {
      if (!ALLOWED_SETTING_KEYS.includes(k)) delete settings[k];
    }
    settings.retentionDays = Number(settings.retentionDays) || 0;
    apiKey = decryptSecret(raw.apiKeyEnc);
    sttApiKey = decryptSecret(raw.sttApiKeyEnc);
    pin = decryptSecret(raw.pinEnc || '');
  } catch {
    settings = { ...DEFAULTS };
    apiKey = '';
    sttApiKey = '';
    pin = '';
  }
}

function saveStore() {
  const dir = path.dirname(storePath());
  fs.mkdirSync(dir, { recursive: true });
  const data = {
    settings,
    apiKeyEnc: encryptSecret(apiKey),
    sttApiKeyEnc: encryptSecret(sttApiKey),
    pinEnc: encryptSecret(pin)
  };
  // Encrypt the whole store at rest so provider config, custom instructions and PIN are not readable on disk.
  const blob = encryptSecret(JSON.stringify(data));
  const tmp = storePath() + '.tmp';
  fs.writeFileSync(tmp, blob, 'utf8');
  fs.renameSync(tmp, storePath());
}

function encryptionInfo() {
  if (isWindows) return { id: 'dpapi', label: 'Windows DPAPI', secure: true };
  if (isLinux) {
    let backend = '';
    try {
      backend = typeof safeStorage.getSelectedStorageBackend === 'function' ? safeStorage.getSelectedStorageBackend() : '';
    } catch {}
    if (backend === 'gnome_libsecret') return { id: backend, label: 'Linux keyring (libsecret)', secure: true };
    if (backend === 'kwallet' || backend === 'kwallet5' || backend === 'kwallet6') return { id: backend, label: 'Linux keyring (KWallet)', secure: true };
    if (backend === 'basic_text') return { id: backend, label: 'local obfuscation (OS keyring unavailable)', secure: false };
    try {
      if (safeStorage.isEncryptionAvailable()) return { id: backend || 'safeStorage', label: 'Linux keyring', secure: true };
    } catch {}
    return { id: 'unavailable', label: 'local obfuscation (OS keyring unavailable)', secure: false };
  }
  return { id: 'unknown', label: 'local encryption', secure: false };
}

function publicSettings() {
  return {
    ...settings,
    hasApiKey: Boolean(apiKey),
    hasSttKey: Boolean(sttApiKey),
    keyHint: apiKey ? '••••' + apiKey.slice(-4) : '',
    sttKeyHint: sttApiKey ? '••••' + sttApiKey.slice(-4) : '',
    pinSet: Boolean(pin)
  };
}

// ---------- Overlay window ----------

function primaryWorkArea() {
  return screen.getPrimaryDisplay().workArea;
}

function applyWindowFlags() {
  if (!win) return;
  try { win.setContentProtection(Boolean(settings.invisibility)); } catch (err) { console.warn('contentProtection', err.message); }
  try { win.setSkipTaskbar(Boolean(settings.hideTaskbar)); } catch {}
  try { win.setAlwaysOnTop(true, 'screen-saver'); } catch {}
}

function createWindow() {
  const wa = primaryWorkArea();
  const width = Math.min(WINDOW_WIDTH, wa.width - 32);
  const x = wa.x + wa.width - width - 16;
  const y = wa.y + 48;

  win = new BrowserWindow({
    width,
    height: COMPACT_HEIGHT,
    x,
    y,
    minWidth: 460,
    minHeight: COMPACT_HEIGHT,
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    alwaysOnTop: true,
    skipTaskbar: Boolean(settings.hideTaskbar),
    resizable: false,
    movable: true,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    hasShadow: false,
    show: false,
    title: APP_NAME,
    icon: path.join(__dirname, 'assets', 'icon.png'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webviewTag: false,
      backgroundThrottling: false,
      spellcheck: false
    }
  });

  win.setAlwaysOnTop(true, 'screen-saver');
  win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  applyWindowFlags();

  // Defense in depth: the renderer only ever loads local app files. Any other
  // navigation/window is blocked so the preload bridge cannot be exposed remotely.
  const wc = win.webContents;
  wc.on('will-navigate', (event, legacyUrl) => {
    const target = event.url || legacyUrl;
    if (!isAppUrl(target)) event.preventDefault();
  });
  wc.on('will-frame-navigate', (event) => {
    if (!isAppUrl(event.url)) event.preventDefault();
  });
  wc.on('will-attach-webview', (event) => { event.preventDefault(); });
  wc.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) {
      try { shell.openExternal(url); } catch {}
    }
    return { action: 'deny' };
  });

  win.loadFile(path.join(__dirname, 'src', 'index.html'));
  win.once('ready-to-show', () => {
    if (!win) return;
    win.showInactive();
  });

  win.on('close', (e) => {
    if (!isQuitting) {
      e.preventDefault();
      hideWindow();
    }
  });

  win.on('closed', () => { win = null; });
}

function setExpanded(next) {
  if (!win) return;
  expanded = Boolean(next);
  const wa = primaryWorkArea();
  const b = win.getBounds();
  const width = Math.min(WINDOW_WIDTH, wa.width - 32);
  const height = expanded ? Math.min(EXPANDED_HEIGHT, Math.max(360, wa.height - 96)) : COMPACT_HEIGHT;
  let x = b.x;
  let y = b.y;
  if (x < wa.x || x + width > wa.x + wa.width) x = wa.x + wa.width - width - 16;
  if (y < wa.y) y = wa.y + 8;
  if (y + height > wa.y + wa.height) y = Math.max(wa.y + 8, wa.y + wa.height - height - 8);
  win.setBounds({ x, y, width, height });
}

function setLockedBounds() {
  if (!win) return;
  const wa = primaryWorkArea();
  const width = Math.min(420, wa.width - 32);
  const height = 304;
  const x = wa.x + wa.width - width - 16;
  const y = wa.y + 48;
  win.setBounds({ x, y, width, height });
}

function showWindow(focus = false) {
  if (!win) createWindow();
  if (!win) return;
  const wasVisible = win.isVisible();
  if (focus) {
    win.show();
    win.focus();
  } else {
    win.showInactive();
  }
  if (!wasVisible) sendToRenderer('window:shown');
}

function hideWindow() {
  if (!win) return;
  const wasVisible = win.isVisible();
  try { win.hide(); } catch {}
  if (wasVisible) sendToRenderer('window:hidden');
}

function toggleWindow() {
  if (!win) return;
  if (win.isVisible()) hideWindow();
  else showWindow(false);
}

function panicHide() {
  hideWindow();
  sendToRenderer('hotkey', 'panic');
}

function sendToRenderer(channel, payload) {
  if (win && !win.isDestroyed()) win.webContents.send(channel, payload);
}

// ---------- Tray ----------

function trayImage(recording) {
  const file = path.join(__dirname, 'assets', recording ? 'tray-recording.png' : 'icon.png');
  let img = nativeImage.createFromPath(file);
  if (!img.isEmpty()) img = img.resize({ width: 16, height: 16 });
  return img;
}

function refreshTray() {
  if (!tray) return;
  try {
    tray.setImage(trayImage(captureState));
    tray.setToolTip(captureState ? 'Glasswing — LISTENING (microphone / system audio)' : 'Glasswing — idle');
    const menu = Menu.buildFromTemplate([
      { label: captureState ? '● Listening — stop capture' : 'Not listening', enabled: captureState, click: () => { showWindow(false); sendToRenderer('hotkey', 'stop-listen'); } },
      { type: 'separator' },
      { label: 'Show / hide Glasswing  (Ctrl+Shift+F12)', click: () => toggleWindow() },
      { label: 'Expand / collapse', click: () => { showWindow(false); sendToRenderer('hotkey', 'toggle-expand'); } },
      { label: 'Lock now', click: () => { showWindow(true); sendToRenderer('hotkey', 'lock'); } },
      { label: 'Panic hide  (Ctrl+Shift+F8)', click: () => panicHide() },
      { type: 'separator' },
      { label: 'New session', click: () => { showWindow(true); sendToRenderer('hotkey', 'new-session'); } },
      { label: 'Settings…', click: () => { showWindow(true); sendToRenderer('hotkey', 'open-settings'); } },
      { type: 'separator' },
      { label: 'Quit Glasswing', click: () => { isQuitting = true; app.quit(); } }
    ]);
    tray.setContextMenu(menu);
  } catch (err) {
    console.warn('[glasswing] tray update:', err.message);
  }
}

function createTray() {
  if (tray) { refreshTray(); return; }
  try {
    tray = new Tray(trayImage(false));
    tray.on('click', () => toggleWindow());
    refreshTray();
  } catch (err) {
    console.warn('[glasswing] tray unavailable:', err.message);
  }
}

function syncTray() {
  if (settings.trayEnabled) {
    if (!tray) createTray();
  } else if (tray) {
    try { tray.destroy(); } catch {}
    tray = null;
  }
}

// ---------- Global shortcuts ----------

// Dedicated function-key combinations avoid hijacking everyday system shortcuts
// such as Ctrl+R, Ctrl+Enter or Ctrl+Shift+S in other apps.
const GLOBAL_SHORTCUTS = [
  ['CommandOrControl+Shift+F9', 'ask'],
  ['CommandOrControl+Shift+F10', 'answer'],
  ['CommandOrControl+Shift+F11', 'screen'],
  ['CommandOrControl+Shift+F12', 'toggle-window'],
  ['CommandOrControl+Shift+F8', 'panic']
];

function registerShortcuts() {
  try { globalShortcut.unregisterAll(); } catch {}
  if (!settings.globalShortcuts) return;
  for (const [accel, action] of GLOBAL_SHORTCUTS) {
    try {
      const ok = globalShortcut.register(accel, () => {
        if (action === 'toggle-window') { toggleWindow(); return; }
        if (action === 'panic') { panicHide(); return; }
        showWindow(true);
        sendToRenderer('hotkey', action);
      });
      if (!ok) console.warn('[glasswing] shortcut unavailable:', accel);
    } catch (err) {
      console.warn('[glasswing] shortcut error:', accel, err.message);
    }
  }
}

// ---------- Screen capture + OCR ----------

// Bundled offline OCR (Tesseract.js + English fast model). No PowerShell or
// system OCR binary is launched, which keeps the app quiet for EDR/AV scanners
// and avoids writing screenshot files to disk.
async function getOcrWorker() {
  if (!ocrWorkerPromise) {
    const { createWorker } = require('tesseract.js');
    const cachePath = path.join(app.getPath('userData'), 'ocr-cache');
    fs.mkdirSync(cachePath, { recursive: true });
    ocrWorkerPromise = createWorker('eng', 1, {
      langPath: path.join(__dirname, 'assets', 'tessdata'),
      cachePath,
      logger: () => {}
    }).catch((err) => {
      ocrWorkerPromise = null;
      throw err;
    });
  }
  return ocrWorkerPromise;
}

async function extractTextFromImage(pngBuffer) {
  const job = ocrQueue.then(async () => {
    const worker = await getOcrWorker();
    const { data } = await worker.recognize(pngBuffer);
    return String(data.text || '').replace(/\f/g, '').trim();
  });
  ocrQueue = job.catch(() => {});
  try {
    return await job;
  } catch (err) {
    console.warn('[glasswing] OCR failed:', err.message);
    return '';
  }
}

async function captureScreenWithText() {
  // Capture the display the user is pointing at (falls back to primary on one-monitor setups).
  const display = screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
  const scale = display.scaleFactor || 1;
  const sources = await desktopCapturer.getSources({
    types: ['screen'],
    thumbnailSize: {
      width: Math.round(display.size.width * scale),
      height: Math.round(display.size.height * scale)
    },
    fetchWindowIcons: false
  });
  if (!sources.length) throw new Error('No screen source available.');
  const source = sources.find((s) => String(s.display_id) === String(display.id)) || sources[0];
  let img = source.thumbnail;
  if (img.isEmpty()) throw new Error('Screen capture returned an empty image.');

  const size = img.getSize();
  const maxDim = 2200;
  if (Math.max(size.width, size.height) > maxDim) {
    const ratio = maxDim / Math.max(size.width, size.height);
    img = img.resize({ width: Math.round(size.width * ratio), height: Math.round(size.height * ratio) });
  }

  const png = img.toPNG();
  const ocrText = await extractTextFromImage(png);
  const jpeg = img.toJPEG(84);
  return {
    text: ocrText,
    imageDataUrl: 'data:image/jpeg;base64,' + jpeg.toString('base64'),
    width: img.getSize().width,
    height: img.getSize().height,
    capturedAt: Date.now()
  };
}

// ---------- Cloud LLM proxy ----------

function toBuffer(data) {
  if (Buffer.isBuffer(data)) return data;
  if (data instanceof ArrayBuffer) return Buffer.from(data);
  if (ArrayBuffer.isView(data)) return Buffer.from(data.buffer, data.byteOffset, data.byteLength);
  if (Array.isArray(data)) return Buffer.from(data);
  throw new Error('Unsupported binary payload.');
}

function isPrivateIPv4(host) {
  const p = host.split('.').map(Number);
  if (p.length !== 4 || p.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return true;
  return p[0] === 10 || p[0] === 127 || p[0] === 0 ||
    (p[0] === 169 && p[1] === 254) ||
    (p[0] === 172 && p[1] >= 16 && p[1] <= 31) ||
    (p[0] === 192 && p[1] === 168) ||
    (p[0] === 100 && p[1] >= 64 && p[1] <= 127) ||
    p[0] >= 224;
}

function isPrivateHost(host) {
  const h = String(host || '').toLowerCase().replace(/^\[|\]$/g, '').replace(/\.$/, '');
  if (!h) return true;
  if (h === 'localhost' || h.endsWith('.localhost') || h.endsWith('.local') || h.endsWith('.internal') || h.endsWith('.lan') || h.endsWith('.home.arpa') || h === 'metadata.google.internal') return true;
  if (net.isIPv4(h)) return isPrivateIPv4(h);
  if (net.isIPv6(h)) {
    const mapped = h.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
    if (mapped) return isPrivateIPv4(mapped[1]);
    return h === '::1' || h === '::' || h.startsWith('fc') || h.startsWith('fd') || h.startsWith('fe80') || h.startsWith('ff');
  }
  return false;
}

function normalizeProviderUrl(raw) {
  let u;
  try { u = new URL(String(raw || '').trim()); } catch { throw new Error('Provider URL is not a valid URL.'); }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') throw new Error('Provider URL must start with https://');
  if (u.username || u.password) throw new Error('Provider URL must not contain a username or password.');
  const allowLocal = process.env.GLASSWING_TEST === '1' || process.env.GLASSWING_ALLOW_LOCAL_ENDPOINTS === '1';
  const host = u.hostname.toLowerCase().replace(/\.$/, '');
  const loopback = host === 'localhost' || host === '127.0.0.1' || host === '[::1]' || host === '::1';
  if (u.protocol === 'http:' && !(allowLocal && loopback)) {
    throw new Error('Provider URL must use https:// (http:// is only allowed for local test endpoints).');
  }
  if (loopback) {
    if (!allowLocal) throw new Error('Local provider addresses are disabled. Use an external https:// endpoint.');
  } else if (isPrivateHost(host)) {
    throw new Error('Private, local or link-local provider addresses are not allowed.');
  }
  u.hash = '';
  u.search = '';
  return u.href.replace(/\/+$/, '');
}

function friendlyHttpError(status, rawText) {
  let detail = '';
  try {
    const j = JSON.parse(rawText);
    detail = j.error?.message || (typeof j.error === 'string' ? j.error : '') || j.message || j.detail || '';
  } catch {
    detail = String(rawText || '').slice(0, 300);
  }
  let hint = '';
  if (status === 401) hint = 'API key was rejected. Check the key in Settings.';
  else if (status === 403) hint = 'Access denied for this key or model.';
  else if (status === 404) hint = 'Model or endpoint not found. Use “Load models” in Settings to pick a valid model ID.';
  else if (status === 429) hint = 'Rate limit hit. Wait a few seconds, or switch model/provider in Settings.';
  else if (status >= 500) hint = 'Provider is having trouble. Try again in a moment.';
  else hint = `Request failed (HTTP ${status}).`;
  return detail ? `${hint} ${detail}`.slice(0, 600) : hint;
}

function buildOpenAIMessages(messages, imageDataUrl) {
  return messages.map((m, index) => {
    const isLast = index === messages.length - 1;
    if (isLast && m.role === 'user' && imageDataUrl) {
      return {
        role: 'user',
        content: [
          { type: 'text', text: String(m.content || '') },
          { type: 'image_url', image_url: { url: imageDataUrl } }
        ]
      };
    }
    return { role: m.role, content: String(m.content || '') };
  });
}

async function streamOpenAICompatible({ sender, requestId, messages, model, imageDataUrl, baseUrl, key, temperature, maxTokens }) {
  const url = String(baseUrl || '').replace(/\/+$/, '') + '/chat/completions';
  const isReasoningModel = /gpt-oss|\bo[1-4]\b/i.test(String(model || ''));
  const body = {
    model,
    messages: buildOpenAIMessages(messages, imageDataUrl),
    stream: true
  };
  if (isReasoningModel) {
    // Groq's GPT-OSS models think before answering; keep reasoning short for real-time use.
    body.reasoning_effort = 'low';
  } else {
    if (typeof temperature === 'number') body.temperature = temperature;
    if (typeof maxTokens === 'number' && maxTokens > 0) body.max_tokens = maxTokens;
  }

  const controller = new AbortController();
  llmAborts.set(requestId, controller);
  try {
    let res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${key}`
      },
      body: JSON.stringify(body),
      redirect: 'error',
      signal: controller.signal
    });

    if (!res.ok) {
      let raw = await res.text();
      // Some reasoning models reject temperature/max_tokens — retry once without them.
      if (res.status === 400 && (body.temperature !== undefined || body.max_tokens !== undefined || body.reasoning_effort !== undefined) && /temperature|max_tokens|reasoning_effort|unsupported/i.test(raw)) {
        delete body.temperature;
        delete body.max_tokens;
        delete body.reasoning_effort;
        res = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
          body: JSON.stringify(body),
          redirect: 'error',
          signal: controller.signal
        });
        if (!res.ok) raw = await res.text();
      }
      if (!res.ok) throw new Error(friendlyHttpError(res.status, raw));
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let full = '';
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      let nl;
      while ((nl = buffer.indexOf('\n')) !== -1) {
        const line = buffer.slice(0, nl).replace(/\r$/, '');
        buffer = buffer.slice(nl + 1);
        if (!line.startsWith('data:')) continue;
        const data = line.slice(5).trim();
        if (!data || data === '[DONE]') continue;
        try {
          const j = JSON.parse(data);
          if (j.error) throw new Error(j.error.message || String(j.error));
          const choice = j.choices && j.choices[0];
          if (!choice) continue;
          const delta = (choice.delta && choice.delta.content) || (choice.message && choice.message.content) || '';
          if (delta) {
            full += delta;
            sender.send('llm:event', { type: 'delta', requestId, text: delta });
          }
        } catch (err) {
          if (err && /Error/.test(err.name || '') && !(err instanceof SyntaxError)) throw err;
        }
      }
    }
    return full;
  } finally {
    llmAborts.delete(requestId);
  }
}

function validateLLMPayload(payload) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) throw new Error('Invalid request.');
  const requestId = typeof payload.requestId === 'string' ? payload.requestId.slice(0, 120) : '';
  if (!requestId) throw new Error('Missing request id.');
  if (!Array.isArray(payload.messages) || payload.messages.length < 1 || payload.messages.length > 40) throw new Error('Invalid message list.');
  let total = 0;
  const messages = payload.messages.map((m) => {
    if (!m || typeof m !== 'object' || !['system', 'user', 'assistant'].includes(m.role)) throw new Error('Invalid message.');
    const content = String(m.content ?? '');
    if (content.length > 100000) throw new Error('Message is too large.');
    total += content.length;
    return { role: m.role, content };
  });
  if (total > 200000) throw new Error('Conversation is too large.');
  const opts = payload.options && typeof payload.options === 'object' ? payload.options : {};
  let imageDataUrl = null;
  if (opts.imageDataUrl) {
    if (typeof opts.imageDataUrl !== 'string' || !/^data:image\/(?:jpeg|png);base64,[A-Za-z0-9+/=]+$/.test(opts.imageDataUrl) || opts.imageDataUrl.length > 12 * 1024 * 1024) {
      throw new Error('Invalid image payload.');
    }
    imageDataUrl = opts.imageDataUrl;
  }
  const model = String(opts.model || settings.model || '').trim().slice(0, 160);
  if (!model) throw new Error('No model configured.');
  const temperature = typeof opts.temperature === 'number' && Number.isFinite(opts.temperature) ? Math.min(2, Math.max(0, opts.temperature)) : undefined;
  const maxTokens = typeof opts.maxTokens === 'number' && Number.isFinite(opts.maxTokens) ? Math.min(8192, Math.max(1, Math.floor(opts.maxTokens))) : undefined;
  return { requestId, messages, model, imageDataUrl, temperature, maxTokens };
}

async function runLLM(sender, payload) {
  const clean = validateLLMPayload(payload);
  const baseUrl = normalizeProviderUrl(settings.baseUrl);
  const key = apiKey;

  if (!key) {
    throw new Error('No API key saved. Open Settings and paste a free Groq API key (console.groq.com/keys) or a Gemini API key (aistudio.google.com/apikey).');
  }

  const full = await streamOpenAICompatible({
    sender,
    requestId: clean.requestId,
    messages: clean.messages,
    model: clean.model,
    imageDataUrl: clean.imageDataUrl,
    baseUrl,
    key,
    temperature: clean.temperature,
    maxTokens: clean.maxTokens
  });
  sender.send('llm:event', { type: 'done', requestId: clean.requestId, text: full });
}

async function checkModelsOrTest({ mode, provider, baseUrl, model, apiKeyOverride }) {
  const url = normalizeProviderUrl(baseUrl || settings.baseUrl || '');
  const keyOverride = typeof apiKeyOverride === 'string' ? apiKeyOverride.trim().slice(0, 500) : '';
  // Never send the saved key to a different host than the one it was saved for.
  const key = keyOverride || (sameHost(url, settings.baseUrl) ? apiKey : '');
  if (!key) throw new Error(keyOverride ? 'Add an API key first.' : 'Enter the API key to test a different endpoint, then Save settings.');
  const cleanModel = String(model || settings.model || '').trim().slice(0, 160);
  if (mode === 'list') {
    const res = await fetch(url + '/models', {
      headers: { Authorization: `Bearer ${key}` },
      redirect: 'error',
      signal: AbortSignal.timeout(15000)
    });
    if (!res.ok) throw new Error(friendlyHttpError(res.status, await res.text()));
    const j = await res.json();
    const ids = (j.data || j.models || []).map((m) => m.id || m.name).filter(Boolean).slice(0, 1000).map((s) => String(s).slice(0, 160)).sort();
    return { models: ids };
  }
  // test: one tiny chat completion
  const res = await fetch(url + '/chat/completions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
    body: JSON.stringify({
      model: cleanModel,
      messages: [{ role: 'user', content: 'Reply with exactly: OK' }],
      stream: false
    }),
    redirect: 'error',
    signal: AbortSignal.timeout(30000)
  });
  if (!res.ok) throw new Error(friendlyHttpError(res.status, await res.text()));
  const j = await res.json();
  const text = j.choices?.[0]?.message?.content || '';
  return { models: [], reply: String(text).slice(0, 80) };
}

// ---------- Cloud + local speech-to-text ----------

function makeWav(pcm16k) {
  const sampleRate = 16000;
  const dataSize = pcm16k.length;
  const header = Buffer.alloc(44);
  header.write('RIFF', 0);
  header.writeUInt32LE(36 + dataSize, 4);
  header.write('WAVE', 8);
  header.write('fmt ', 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(1, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(sampleRate * 2, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write('data', 36);
  header.writeUInt32LE(dataSize, 40);
  return Buffer.concat([header, pcm16k]);
}

function sameHost(a, b) {
  try { return new URL(a).host === new URL(b).host; } catch { return false; }
}

async function transcribeCloud(pcmBuffer, language) {
  if (!pcmBuffer || pcmBuffer.length < 320 || pcmBuffer.length > 2 * 1024 * 1024) throw new Error('Invalid audio payload.');
  const baseRaw = String(settings.sttBaseUrl || '').trim();
  if (!baseRaw) throw new Error('No speech-to-text endpoint configured. Set one in Settings → Speech to text.');
  const base = normalizeProviderUrl(baseRaw);
  const sttKey = sttApiKey || (sameHost(base, settings.baseUrl) ? apiKey : '');
  if (!sttKey) {
    throw new Error('No speech-to-text API key. Add a free Groq key in Settings → Speech to text (or use the same provider as your text model).');
  }
  const wav = makeWav(pcmBuffer);
  const form = new FormData();
  form.append('file', new Blob([wav], { type: 'audio/wav' }), 'audio.wav');
  form.append('model', settings.sttModel || 'whisper-large-v3-turbo');
  form.append('language', language || settings.language || 'en');
  form.append('response_format', 'json');
  let res;
  try {
    res = await fetch(base + '/audio/transcriptions', {
      method: 'POST',
      headers: { Authorization: `Bearer ${sttKey}` },
      body: form,
      redirect: 'error',
      signal: AbortSignal.timeout(45000)
    });
  } catch (err) {
    const e = new Error('Speech-to-text request failed: ' + (err.name === 'TimeoutError' ? 'timed out' : err.message));
    e.code = 'NETWORK';
    throw e;
  }
  if (!res.ok) {
    const raw = await res.text();
    const e = new Error(friendlyHttpError(res.status, raw));
    e.code = res.status === 401 ? 'AUTH' : 'HTTP';
    throw e;
  }
  const j = await res.json();
  return String(j.text || '').trim();
}

// ---------- Sessions ----------

function sessionsDir() {
  return path.join(app.getPath('userData'), 'sessions');
}

function safeSessionId(id) {
  return String(id || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 80) || ('s_' + Date.now());
}

function readSessionFile(file) {
  const raw = fs.readFileSync(file, 'utf8').trim();
  if (raw.startsWith('enc:') || raw.startsWith('b64:')) {
    const plain = decryptSecret(raw);
    return plain ? JSON.parse(plain) : null;
  }
  return JSON.parse(raw); // legacy plaintext session files
}

function pruneOldSessions() {
  const days = Number(settings.retentionDays) || 0;
  if (days <= 0) return 0;
  lastPruneAt = Date.now();
  const cutoff = Date.now() - days * 86400000;
  const dir = sessionsDir();
  if (!fs.existsSync(dir)) return 0;
  let removed = 0;
  for (const file of fs.readdirSync(dir)) {
    if (!file.endsWith('.json')) continue;
    const full = path.join(dir, file);
    try {
      const s = readSessionFile(full);
      if (!s || (s.startedAt || 0) < cutoff) { fs.unlinkSync(full); removed++; }
    } catch {
      try { fs.unlinkSync(full); removed++; } catch {}
    }
  }
  return removed;
}

function listSessions() {
  const dir = sessionsDir();
  if (!fs.existsSync(dir)) return [];
  const out = [];
  for (const file of fs.readdirSync(dir)) {
    if (!file.endsWith('.json')) continue;
    try {
      const s = readSessionFile(path.join(dir, file));
      if (!s) continue;
      out.push({
        id: s.id,
        title: s.title || 'Untitled session',
        startedAt: s.startedAt || 0,
        endedAt: s.endedAt || 0,
        lineCount: Array.isArray(s.transcript) ? s.transcript.length : 0,
        notesPreview: String(s.notes || '').replace(/[#*`>]/g, '').replace(/\s+/g, ' ').slice(0, 140)
      });
    } catch {}
  }
  out.sort((a, b) => (b.startedAt || 0) - (a.startedAt || 0));
  return out;
}

function sanitizeSessionRecord(s) {
  if (!s || typeof s !== 'object' || Array.isArray(s)) throw new Error('Invalid session.');
  const str = (v, max) => String(v == null ? '' : v).slice(0, max);
  const transcript = Array.isArray(s.transcript) ? s.transcript.slice(0, 2000).map((t) => ({
    id: str(t && t.id, 80),
    source: ['you', 'them', 'screen'].includes(t && t.source) ? t.source : 'them',
    text: str(t && t.text, 8000),
    ts: Number(t && t.ts) || 0
  })) : [];
  const answers = Array.isArray(s.answers) ? s.answers.slice(-100).map((a) => ({
    id: str(a && a.id, 80),
    kind: str(a && a.kind, 40),
    title: str(a && a.title, 160),
    prompt: str(a && a.prompt, 4000),
    text: str(a && a.text, 30000),
    ts: Number(a && a.ts) || 0,
    model: str(a && a.model, 160),
    hadScreen: Boolean(a && a.hadScreen)
  })) : [];
  return {
    id: safeSessionId(s.id),
    title: str(s.title, 160) || 'Untitled session',
    startedAt: Number(s.startedAt) || Date.now(),
    endedAt: Number(s.endedAt) || 0,
    mode: str(s.mode, 40) || 'general',
    transcript,
    answers,
    notes: str(s.notes, 40000)
  };
}

function saveSession(s) {
  if (Date.now() - lastPruneAt > 3600000) pruneOldSessions();
  const record = sanitizeSessionRecord(s);
  const plain = JSON.stringify(record);
  if (plain.length > 4 * 1024 * 1024) throw new Error('Session is too large to save.');
  const dir = sessionsDir();
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, record.id + '.json');
  const tmp = file + '.tmp';
  // Transcripts, answers and notes are encrypted at rest with the OS credential store.
  fs.writeFileSync(tmp, encryptSecret(plain), 'utf8');
  fs.renameSync(tmp, file);
  return { ok: true, id: record.id };
}

function getSession(id) {
  const file = path.join(sessionsDir(), safeSessionId(id) + '.json');
  if (!fs.existsSync(file)) throw new Error('Session not found.');
  const s = readSessionFile(file);
  if (!s) throw new Error('Session could not be decrypted.');
  return sanitizeSessionRecord({ ...s, id: s.id || id });
}

function safeEqual(a, b) {
  const ha = crypto.createHash('sha256').update(String(a || '')).digest();
  const hb = crypto.createHash('sha256').update(String(b || '')).digest();
  return crypto.timingSafeEqual(ha, hb);
}

function verifyPinAttempt(attempt) {
  if (!pin) return { ok: true };
  const now = Date.now();
  if (now < pinLockUntil) {
    return { ok: false, error: 'Too many attempts. Try again in ' + Math.ceil((pinLockUntil - now) / 1000) + 's.' };
  }
  if (!safeEqual(attempt, pin)) {
    pinFailCount++;
    if (pinFailCount >= 5) {
      pinFailCount = 0;
      pinLockUntil = now + 10000;
      return { ok: false, error: 'Too many attempts. Locked for 10 seconds.' };
    }
    return { ok: false, error: 'Incorrect PIN.' };
  }
  pinFailCount = 0;
  return { ok: true };
}

function deleteSession(id) {
  const file = path.join(sessionsDir(), safeSessionId(id) + '.json');
  try { fs.unlinkSync(file); } catch {}
  return { ok: true };
}

// ---------- IPC ----------

function registerIpc() {
  // Every privileged channel only accepts calls from the app's own main frame.
  const handle = (channel, fn) => ipcMain.handle(channel, (event, ...args) => {
    if (!isTrustedSender(event)) throw new Error('Unauthorized IPC sender.');
    return fn(event, ...args);
  });

  handle('settings:get', () => publicSettings());

  handle('settings:set', (_e, patch = {}) => {
    if (!patch || typeof patch !== 'object' || Array.isArray(patch)) throw new Error('Invalid settings patch.');
    const clean = { ...patch };
    const prevRetention = Number(settings.retentionDays) || 0;
    const prevGlobalShortcuts = Boolean(settings.globalShortcuts);
    if (typeof clean.apiKey === 'string' && clean.apiKey.trim() !== '') apiKey = clean.apiKey.trim().slice(0, 500);
    if (typeof clean.sttApiKey === 'string' && clean.sttApiKey.trim() !== '') sttApiKey = clean.sttApiKey.trim().slice(0, 500);
    if (clean.clearApiKey === true) apiKey = '';
    if (clean.clearSttKey === true) sttApiKey = '';
    if (clean.baseUrl !== undefined) clean.baseUrl = normalizeProviderUrl(clean.baseUrl);
    if (clean.sttBaseUrl !== undefined && String(clean.sttBaseUrl).trim() !== '') clean.sttBaseUrl = normalizeProviderUrl(clean.sttBaseUrl);
    for (const key of ALLOWED_SETTING_KEYS) {
      if (clean[key] === undefined) continue;
      if (key === 'apiKey' || key === 'sttApiKey' || key === 'consentAt') continue;
      if (typeof DEFAULTS[key] === 'boolean') settings[key] = Boolean(clean[key]);
      else if (typeof DEFAULTS[key] === 'number') settings[key] = Number(clean[key]) || 0;
      else settings[key] = String(clean[key]).slice(0, key === 'customInstruction' ? 2000 : 300);
    }
    if (clean.consentAccepted === true && !settings.consentAt) settings.consentAt = new Date().toISOString();
    settings.consentAt = String(settings.consentAt || '').slice(0, 40);
    settings.retentionDays = Math.min(3650, Math.max(0, Math.floor(Number(settings.retentionDays) || 0)));
    saveStore();
    applyWindowFlags();
    syncTray();
    if (prevGlobalShortcuts !== Boolean(settings.globalShortcuts)) registerShortcuts();
    if (settings.retentionDays !== prevRetention) pruneOldSessions();
    return publicSettings();
  });

  handle('pin:verify', (_e, { pin: attempt } = {}) => verifyPinAttempt(attempt));

  handle('pin:set', (_e, { currentPin, newPin } = {}) => {
    if (pin && !safeEqual(currentPin, pin)) return { ok: false, error: 'Current PIN is incorrect.' };
    const next = String(newPin || '');
    if (!/^\d{4,8}$/.test(next)) return { ok: false, error: 'PIN must be 4–8 digits.' };
    pin = next;
    pinFailCount = 0;
    pinLockUntil = 0;
    saveStore();
    return { ok: true, settings: publicSettings() };
  });

  handle('pin:clear', (_e, { currentPin } = {}) => {
    if (pin && !safeEqual(currentPin, pin)) return { ok: false, error: 'Current PIN is incorrect.' };
    pin = '';
    pinFailCount = 0;
    pinLockUntil = 0;
    saveStore();
    return { ok: true, settings: publicSettings() };
  });

  handle('llm:start', (event, payload) => {
    const requestId = payload && typeof payload.requestId === 'string' ? payload.requestId.slice(0, 120) : '';
    runLLM(event.sender, payload).catch((err) => {
      if (!event.sender.isDestroyed()) {
        event.sender.send('llm:event', {
          type: 'error',
          requestId,
          error: err?.message || String(err)
        });
      }
    });
    return { ok: true };
  });

  handle('llm:cancel', (_e, requestId) => {
    const c = llmAborts.get(requestId);
    if (c) c.abort();
    llmAborts.delete(requestId);
    return { ok: true };
  });

  handle('llm:models', async (_e, overrides = {}) => {
    try {
      const { apiKey: keyOverride, ...rest } = overrides;
      const r = await checkModelsOrTest({ mode: 'list', ...rest, apiKeyOverride: keyOverride });
      return { ok: true, models: r.models };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  });

  handle('llm:test', async (_e, overrides = {}) => {
    const t0 = Date.now();
    try {
      const { apiKey: keyOverride, ...rest } = overrides;
      const r = await checkModelsOrTest({ mode: 'test', ...rest, apiKeyOverride: keyOverride });
      return { ok: true, latencyMs: Date.now() - t0, reply: r.reply };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  });

  handle('screen:capture', async () => {
    try {
      const r = await captureScreenWithText();
      return { ok: true, ...r };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  });

  handle('stt:cloud', async (_e, payload = {}) => {
    try {
      const buf = toBuffer(payload && payload.pcm);
      const lang = typeof payload.language === 'string' && /^[a-zA-Z-]{2,20}$/.test(payload.language) ? payload.language : (settings.language || 'en');
      const text = await transcribeCloud(buf, lang);
      return { ok: true, text };
    } catch (err) {
      return { ok: false, error: err.message, code: err.code || '' };
    }
  });

  handle('stt:status', async () => ({
    cloudReady: Boolean(sttApiKey || apiKey)
  }));

  handle('session:list', () => ({ ok: true, sessions: listSessions() }));
  handle('session:get', (_e, id) => {
    try { return { ok: true, session: getSession(id) }; }
    catch (err) { return { ok: false, error: err.message }; }
  });
  handle('session:save', (_e, s) => {
    try { return saveSession(s); }
    catch (err) { return { ok: false, error: err.message }; }
  });
  handle('session:delete', (_e, id) => deleteSession(id));

  handle('window:set-expanded', (_e, next) => {
    setExpanded(Boolean(next));
    return { expanded, bounds: win ? win.getBounds() : null };
  });

  handle('window:set-mode', (_e, mode) => {
    if (mode === 'locked') setLockedBounds();
    else setExpanded(mode === 'expanded');
    return { bounds: win ? win.getBounds() : null };
  });
  handle('window:toggle', () => { toggleWindow(); return { visible: win ? win.isVisible() : false }; });
  handle('window:hide', () => { hideWindow(); return { ok: true }; });
  handle('app:quit', () => { isQuitting = true; app.quit(); return { ok: true }; });

  handle('clipboard:write', (_e, text) => {
    if (typeof text !== 'string') return { ok: false, error: 'Invalid clipboard text.' };
    clipboard.writeText(text.slice(0, 500000));
    return { ok: true };
  });
  handle('shell:open', async (_e, url) => {
    const raw = String(url || '').trim();
    if (!raw || raw.length > 4096) return { ok: false, error: 'Invalid URL.' };
    let u;
    try { u = new URL(raw); } catch { return { ok: false, error: 'Invalid URL.' }; }
    if (!['http:', 'https:'].includes(u.protocol) || u.username || u.password) {
      return { ok: false, error: 'Only http(s) links are allowed.' };
    }
    try { await shell.openExternal(u.href); return { ok: true }; }
    catch (err) { return { ok: false, error: err.message }; }
  });
  handle('capture:state', (_e, listening) => {
    captureState = Boolean(listening);
    refreshTray();
    return { ok: true };
  });
  if (process.env.GLASSWING_TEST === '1') {
    handle('test:capture', async () => {
      if (!win) return { ok: false };
      const img = await win.webContents.capturePage();
      return { ok: true, png: img.toPNG().toString('base64'), bounds: win.getBounds() };
    });
  }

  handle('app:info', () => {
    const enc = encryptionInfo();
    return {
    version: app.getVersion(),
    platform: process.platform,
    isWayland,
    encryptionLabel: enc.label,
    encryptionSecure: enc.secure,
    shortcuts: {
      ask: 'Ctrl+Shift+F9',
      answer: 'Ctrl+Shift+F10',
      toggle: 'Ctrl+Shift+F12',
      clear: 'Ctrl+R',
      screenshot: 'Ctrl+Shift+F11',
      panic: 'Ctrl+Shift+F8'
    }
    };
  });
}

// ---------- App lifecycle ----------

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    showWindow(true);
  });

  app.whenReady().then(() => {
    loadStore();

    // Allow microphone + loopback capture only for our own local app frame.
    try {
      const isTrustedContents = (wc) => Boolean(wc && isAppUrl(wc.getURL()));
      session.defaultSession.setPermissionRequestHandler((wc, permission, cb, details) => {
        if (!isTrustedContents(wc)) return cb(false);
        if (details && details.requestingUrl && !isAppUrl(details.requestingUrl)) return cb(false);
        const types = details && Array.isArray(details.mediaTypes) ? details.mediaTypes : [];
        if (permission === 'media') return cb(!types.includes('video'));
        if (permission === 'display-capture' || permission === 'audioCapture') return cb(true);
        return cb(false);
      });
      session.defaultSession.setPermissionCheckHandler((wc, permission, requestingOrigin, details) => {
        if (!isTrustedContents(wc)) return false;
        if (requestingOrigin && requestingOrigin !== 'file://' && !isAppUrl(requestingOrigin)) return false;
        if (permission === 'media') return !(details && details.mediaType === 'video');
        return ['display-capture', 'audioCapture'].includes(permission);
      });
      session.defaultSession.on('will-download', (event) => { event.preventDefault(); });
      // System-audio loopback: Electron routes getDisplayMedia() to the current screen + loopback audio
      // (WASAPI on Windows, PulseAudio/PipeWire on Linux; on Wayland getSources() opens the portal picker).
      session.defaultSession.setDisplayMediaRequestHandler((request, callback) => {
        let answered = false;
        const reply = (arg) => {
          if (answered) return;
          answered = true;
          try { callback(arg); } catch {}
        };
        const frameUrl = request && request.frame ? request.frame.url : '';
        if (!isAppUrl(frameUrl)) return reply(null);
        desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: 1, height: 1 } })
          .then((sources) => {
            if (!sources.length) return reply(null);
            reply({ video: sources[0], audio: 'loopback' });
          })
          .catch((err) => {
            console.warn('[glasswing] display media handler:', err.message);
            reply(null);
          });
      }, { useSystemPicker: false });
    } catch (err) {
      console.warn('[glasswing] session handlers:', err.message);
    }

    pruneOldSessions();
    registerIpc();
    createWindow();
    syncTray();
    registerShortcuts();
  });

  app.on('activate', () => {
    if (!win) createWindow();
    else showWindow(false);
  });

  app.on('window-all-closed', () => {
    // Stay alive in the tray until the user quits from the tray or the UI.
  });

  app.on('before-quit', () => {
    isQuitting = true;
    captureState = false;
    try { globalShortcut.unregisterAll(); } catch {}
    try {
      if (ocrWorkerPromise) {
        ocrWorkerPromise.then((w) => w.terminate()).catch(() => {});
        ocrWorkerPromise = null;
      }
    } catch {}
    if (settings.clearOnExit) {
      try { fs.rmSync(sessionsDir(), { recursive: true, force: true }); } catch {}
    }
  });
}
