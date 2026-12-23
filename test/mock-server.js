// Mock OpenAI-compatible endpoint used only for local end-to-end testing of Glasswing.
const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = Number(process.env.MOCK_PORT || 8899);
const LOG = path.join(__dirname, 'mock-requests.log');

function log(entry) {
  fs.appendFileSync(LOG, JSON.stringify({ ts: Date.now(), ...entry }) + '\n');
}

function makeAnswer(userContent) {
  if (/Create meeting notes in Markdown/i.test(userContent)) {
    return [
      '## Summary',
      'The team discussed the Q4 launch timeline and agreed to keep the current date.',
      '',
      '## Key points',
      '- Launch date stays December 12',
      '- Marketing needs final copy by Friday',
      '',
      '## Action items',
      '- Alex: send the launch checklist',
      '- Jordan: finalize landing page copy',
      '',
      '## Follow-up email',
      '**Subject:** Q4 launch — next steps',
      '',
      'Hi team, thanks for the discussion today. We confirmed the December 12 launch date and divided the remaining work. Please send updates by Friday.',
      '',
      'Best,',
      'Alex'
    ].join('\n');
  }
  if (/Suggest one short, high-value follow-up question/i.test(userContent)) {
    return 'What would a successful launch look like in the first 30 days?';
  }
  if (/Draft the best concise, natural answer/i.test(userContent)) {
    return 'The Q4 launch is scheduled for December 12, and we are on track for that date.';
  }
  if (/The user asks:/i.test(userContent)) {
    return '**Paris** is the capital of France.\n\n- Located on the Seine River\n- Largest city in France\n- Home to the Eiffel Tower and the Louvre\n\nAsk a follow-up about anything on your screen or in the conversation.';
  }
  return '**Suggested line:** Let\'s keep the December 12 launch date and lock the final checklist today.';
}

let sttCount = 0;
const STT_LINES = [
  'What is the Q4 launch date?',
  'Thanks. Can marketing get the final copy by Friday?'
];

const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://127.0.0.1');
  const auth = req.headers.authorization || '';

  if (req.method === 'GET' && url.pathname === '/v1/models') {
    if (auth !== 'Bearer test-key') { res.writeHead(401, { 'Content-Type': 'application/json' }); return res.end(JSON.stringify({ error: { message: 'bad key' } })); }
    res.writeHead(200, { 'Content-Type': 'application/json' });
    return res.end(JSON.stringify({ data: [{ id: 'mock-main' }, { id: 'mock-fast' }, { id: 'mock-vision' }] }));
  }

  if (req.method === 'POST' && url.pathname === '/v1/chat/completions') {
    let body = '';
    req.on('data', (c) => { body += c; });
    req.on('end', () => {
      if (auth !== 'Bearer test-key') { res.writeHead(401, { 'Content-Type': 'application/json' }); return res.end(JSON.stringify({ error: { message: 'bad key' } })); }
      let payload;
      try { payload = JSON.parse(body); } catch { res.writeHead(400); return res.end('bad json'); }
      const lastUser = [...payload.messages].reverse().find((m) => m.role === 'user');
      const content = Array.isArray(lastUser?.content)
        ? lastUser.content.filter((p) => p.type === 'text').map((p) => p.text).join('\n')
        : String(lastUser?.content || '');
      const hasImage = Array.isArray(lastUser?.content) && lastUser.content.some((p) => p.type === 'image_url');
      log({ type: 'chat', model: payload.model, stream: !!payload.stream, hasImage, contentLength: content.length, content: content.slice(0, 2500) });
      const answer = makeAnswer(content);
      if (!payload.stream) {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ choices: [{ message: { role: 'assistant', content: answer } }] }));
      }
      res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive' });
      let i = 0;
      const step = 18;
      const timer = setInterval(() => {
        if (i >= answer.length) {
          clearInterval(timer);
          res.write('data: [DONE]\n\n');
          res.end();
          return;
        }
        const chunk = answer.slice(i, i + step);
        i += step;
        res.write('data: ' + JSON.stringify({ choices: [{ delta: { content: chunk } }] }) + '\n\n');
      }, 25);
      res.on('close', () => clearInterval(timer));
    });
    return;
  }

  if (req.method === 'POST' && url.pathname === '/v1/audio/transcriptions') {
    let size = 0;
    req.on('data', (c) => { size += c.length; });
    req.on('end', () => {
      log({ type: 'stt', bytes: size, auth: auth === 'Bearer test-key' });
      if (auth !== 'Bearer test-key') { res.writeHead(401, { 'Content-Type': 'application/json' }); return res.end(JSON.stringify({ error: { message: 'bad key' } })); }
      const nextText = STT_LINES[Math.min(sttCount, STT_LINES.length - 1)];
      sttCount += 1;
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ text: nextText }));
    });
    return;
  }

  res.writeHead(404, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify({ error: { message: 'not found' } }));
});

server.listen(PORT, '127.0.0.1', () => {
  try { fs.writeFileSync(LOG, ''); } catch {}
  console.log('mock server listening on http://127.0.0.1:' + PORT);
});
