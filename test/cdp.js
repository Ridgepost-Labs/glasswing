// Tiny CDP helper for testing the Electron renderer.
// Usage: node test/cdp.js info | eval "<js>" | shot <file>
const fs = require('fs');

const PORT = process.env.CDP_PORT || 9333;

async function getPageTarget() {
  const res = await fetch(`http://127.0.0.1:${PORT}/json`);
  const list = await res.json();
  return list.find((t) => t.type === 'page' && /index\.html/.test(t.url || '')) || list.find((t) => t.type === 'page');
}

class CDP {
  constructor(wsUrl) {
    this.ws = new WebSocket(wsUrl);
    this.id = 0;
    this.pending = new Map();
    this.events = [];
    this.ws.addEventListener('message', (ev) => {
      const msg = JSON.parse(ev.data);
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(JSON.stringify(msg.error)));
        else resolve(msg.result);
      } else if (msg.method) {
        this.events.push(msg);
      }
    });
  }
  async open() {
    if (this.ws.readyState === 1) return;
    await new Promise((resolve, reject) => {
      this.ws.addEventListener('open', resolve, { once: true });
      this.ws.addEventListener('error', reject, { once: true });
    });
  }
  send(method, params = {}) {
    const id = ++this.id;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }
  close() { try { this.ws.close(); } catch {} }
}

async function main() {
  const [cmd, ...rest] = process.argv.slice(2);
  const target = await getPageTarget();
  if (!target) throw new Error('No page target on port ' + PORT);
  if (cmd === 'info') {
    console.log(JSON.stringify(target, null, 2));
    return;
  }
  const cdp = new CDP(target.webSocketDebuggerUrl);
  await cdp.open();
  await cdp.send('Runtime.enable');
  await cdp.send('Page.enable');

  if (cmd === 'eval') {
    const expr = rest.join(' ');
    const r = await cdp.send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) {
      console.error('EXCEPTION', JSON.stringify(r.exceptionDetails, null, 2));
      process.exitCode = 1;
    } else {
      console.log(typeof r.result.value === 'string' ? r.result.value : JSON.stringify(r.result.value, null, 2));
    }
  } else if (cmd === 'shot') {
    const out = rest[0] || 'shot.png';
    const fromSurface = rest[1] !== 'view';
    const timeout = new Promise((_, reject) => setTimeout(() => reject(new Error('screenshot timed out')), 8000));
    const r = await Promise.race([cdp.send('Page.captureScreenshot', { format: 'png', fromSurface, captureBeyondViewport: false }), timeout]);
    fs.writeFileSync(out, Buffer.from(r.data, 'base64'));
    console.log('saved', out);
  } else if (cmd === 'cap') {
    const out = rest[0] || 'cap.png';
    const r = await cdp.send('Runtime.evaluate', { expression: 'window.glasswing.testCapture()', awaitPromise: true, returnByValue: true });
    const v = r.result && r.result.value;
    if (!v || !v.ok) throw new Error('capture failed: ' + JSON.stringify(v));
    fs.writeFileSync(out, Buffer.from(v.png, 'base64'));
    console.log('saved', out, JSON.stringify(v.bounds));
  } else if (cmd === 'console') {
    await new Promise((r) => setTimeout(r, 300));
    const logs = cdp.events.filter((e) => e.method === 'Runtime.consoleAPICalled' || e.method === 'Runtime.exceptionThrown');
    console.log(JSON.stringify(logs.map((e) => ({ method: e.method, params: e.params })), null, 2).slice(0, 6000));
  }
  cdp.close();
}

main().catch((err) => { console.error('cdp error:', err.message); process.exit(1); });
