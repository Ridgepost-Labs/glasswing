// Glasswing renderer: UI state, live transcript, cloud LLM calls, notes, history and settings.
(() => {
  'use strict';

  const $ = (id) => document.getElementById(id);
  const gw = window.glasswing;

  const el = {
    app: $('app'), panel: $('panel'), expandIcon: $('expandIcon'),
    statusDot: $('statusDot'), statusText: $('statusText'),
    btnListen: $('btnListen'), listenLabel: $('listenLabel'),
    btnScreenQuick: $('btnScreenQuick'), btnLock: $('btnLock'), btnExpand: $('btnExpand'), btnHide: $('btnHide'),
    lockScreen: $('lockScreen'), pinInput: $('pinInput'), btnUnlock: $('btnUnlock'), lockError: $('lockError'),
    consentScreen: $('consentScreen'), consentCheck: $('consentCheck'), btnConsentAccept: $('btnConsentAccept'), btnConsentQuit: $('btnConsentQuit'),
    modeSelect: $('modeSelect'),
    insightsBody: $('insightsBody'), insightState: $('insightState'),
    answerCard: $('answerCard'), answerTitle: $('answerTitle'), answerMeta: $('answerMeta'),
    answerBody: $('answerBody'), btnCopyAnswer: $('btnCopyAnswer'), btnClearAnswer: $('btnClearAnswer'),
    transcript: $('transcript'), transcriptMeta: $('transcriptMeta'),
    btnScreen: $('btnScreen'), askInput: $('askInput'), btnSend: $('btnSend'),
    notesBody: $('notesBody'), notesMeta: $('notesMeta'), btnGenNotes: $('btnGenNotes'),
    btnCopyNotes: $('btnCopyNotes'), btnNewSession: $('btnNewSession'),
    historyList: $('historyList'), historyViewer: $('historyViewer'), historyTitle: $('historyTitle'),
    historyNotes: $('historyNotes'), historyTranscript: $('historyTranscript'),
    btnHistoryBack: $('btnHistoryBack'), btnHistoryLoad: $('btnHistoryLoad'), btnHistoryDelete: $('btnHistoryDelete'),
    setProvider: $('setProvider'), presetHint: $('presetHint'), presetKeyLink: $('presetKeyLink'),
    setBaseUrl: $('setBaseUrl'), setApiKey: $('setApiKey'), keyHint: $('keyHint'),
    setModel: $('setModel'), setFastModel: $('setFastModel'), setVisionModel: $('setVisionModel'),
    modelList: $('modelList'), btnLoadModels: $('btnLoadModels'), btnTestConnection: $('btnTestConnection'),
    connectionStatus: $('connectionStatus'),
    setSttModel: $('setSttModel'), setSttBaseUrl: $('setSttBaseUrl'),
    setSttKey: $('setSttKey'), sttKeyHint: $('sttKeyHint'), sttStatusText: $('sttStatusText'),
    setLang: $('setLang'), setOutputLang: $('setOutputLang'), setCustomInstruction: $('setCustomInstruction'),
    setInvisibility: $('setInvisibility'), setHideTaskbar: $('setHideTaskbar'), setAutoInsights: $('setAutoInsights'),
    setMic: $('setMic'), setSystem: $('setSystem'),
    setRetention: $('setRetention'), setClearOnExit: $('setClearOnExit'), setTrayEnabled: $('setTrayEnabled'),
    setLockOnStart: $('setLockOnStart'), setLockOnHide: $('setLockOnHide'),
    setBackgroundListen: $('setBackgroundListen'), setGlobalShortcuts: $('setGlobalShortcuts'),
    setCurrentPin: $('setCurrentPin'), setNewPin: $('setNewPin'), btnSavePin: $('btnSavePin'), btnRemovePin: $('btnRemovePin'), pinStatus: $('pinStatus'),
    btnSaveSettings: $('btnSaveSettings'), saveStatus: $('saveStatus'),
    appVersion: $('appVersion'), cloudStorageNote: $('cloudStorageNote'), invisLabel: $('invisLabel'), storageValue: $('storageValue'),
    btnQuit: $('btnQuit'), toast: $('toast')
  };

  const PROVIDER_PRESETS = {
    groq: {
      baseUrl: 'https://api.groq.com/openai/v1',
      model: 'openai/gpt-oss-120b',
      fastModel: 'openai/gpt-oss-20b',
      visionModel: '',
      sttBaseUrl: 'https://api.groq.com/openai/v1',
      sttModel: 'whisper-large-v3-turbo',
      keyUrl: 'https://console.groq.com/keys',
      keyLabel: 'console.groq.com/keys',
      hint: 'Free key at <a href="#" data-keylink="1">console.groq.com/keys</a> — no credit card. One Groq key covers fast chat (GPT-OSS 120B, ~500 tok/s) and Whisper Turbo transcription.'
    },
    gemini: {
      baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai',
      model: 'gemini-3.8-flash',
      fastModel: 'gemini-3.8-flash',
      visionModel: 'gemini-3.8-flash',
      keyUrl: 'https://aistudio.google.com/apikey',
      keyLabel: 'aistudio.google.com/apikey',
      hint: 'Free key at <a href="#" data-keylink="1">aistudio.google.com/apikey</a>. Gemini reads screenshots directly (vision). Speech-to-text needs a cloud Whisper endpoint: paste a free Groq key in the STT key field below and keep the Groq STT base URL.'
    },
    openai: {
      baseUrl: 'https://api.openai.com/v1',
      model: 'gpt-4o-mini',
      fastModel: 'gpt-4o-mini',
      visionModel: 'gpt-4o-mini',
      sttBaseUrl: 'https://api.openai.com/v1',
      sttModel: 'whisper-1',
      keyUrl: 'https://platform.openai.com/api-keys',
      keyLabel: 'platform.openai.com/api-keys',
      hint: 'Paid OpenAI API key. Use <b>Load models</b> to see what your account can access.'
    },
    custom: {
      baseUrl: '',
      model: '',
      fastModel: '',
      visionModel: '',
      keyUrl: '',
      keyLabel: '',
      hint: 'Any external OpenAI-compatible endpoint (Cerebras, OpenRouter, a hosted proxy). Base URL usually ends in <code>/v1</code>.'
    }
  };

  const MODES = {
    general: { label: 'General', instruction: 'Be a sharp everyday copilot for any conversation or task on screen.' },
    meeting: { label: 'Meeting', instruction: 'Focus on decisions, owners, deadlines, risks and what the user should contribute. Keep spoken suggestions professional and brief.' },
    sales: { label: 'Sales', instruction: 'Focus on discovery, objection handling, value framing and closing moves. Suggestions should sound consultative and natural.' },
    interview: { label: 'Interview', instruction: 'Help the user answer interview questions with crisp, structured, first-person responses using concrete examples and numbers when available.' },
    coding: { label: 'Coding', instruction: 'Prioritize correct, runnable technical answers: explain the fix briefly, then give clean code. Help debug from errors and code on screen.' },
    support: { label: 'Support', instruction: 'Focus on clear troubleshooting steps, empathy and accurate product guidance. Keep spoken replies calm and short.' }
  };

  const KIND_CONFIG = {
    say_next: {
      title: 'What should I say?', fast: true, temperature: 0.7, maxTokens: 220,
      task: 'Suggest exactly what the user should say next, based on the most recent part of the conversation and the screen if relevant. Give one primary line the user can say verbatim, then up to two short alternative angles. Keep the whole answer under 80 words.'
    },
    answer: {
      title: 'Answer', fast: false, temperature: 0.35, maxTokens: 650,
      task: 'Answer the most recent question or request from the other person (or from the screen) directly and concisely. If it will be spoken aloud, keep it natural and brief; if it is technical, include the key details or code. If there is no clear question, summarize what the user should know right now and what to say next.'
    },
    followup: {
      title: 'Follow-up questions', fast: true, temperature: 0.7, maxTokens: 220,
      task: 'Suggest 3 sharp, relevant follow-up questions the user could ask next. Number them. One sentence each.'
    },
    factcheck: {
      title: 'Fact-check', fast: false, temperature: 0.2, maxTokens: 650,
      task: 'Identify the factual claims in the recent conversation and on screen. For each, give a verdict (True / False / Unclear / Opinion) and a one-line correction or confirmation. If you are not certain, say "Unclear" rather than guessing. Be concise.'
    },
    recap: {
      title: 'Recap', fast: false, temperature: 0.3, maxTokens: 600,
      task: 'Recap the conversation so far: 3-5 tight bullets covering key points, decisions and open questions. End with the single best next move for the user.'
    },
    screen: {
      title: 'Screen', fast: false, temperature: 0.3, maxTokens: 650,
      task: 'The user wants help with what is on their screen right now. Explain what matters on the screen, highlight anything that needs attention or action, and if it is a question or problem, answer it. Be concise and specific.'
    },
    ask: { title: 'Answer', fast: false, temperature: 0.35, maxTokens: 700, task: null }
  };

  const state = {
    settings: null,
    expanded: false,
    locked: false,
    listening: false,
    sessionId: null,
    startedAt: 0,
    endedAt: 0,
    transcript: [],
    answers: [],
    notes: '',
    currentAnswer: null,
    screenCtx: null,
    screenAttach: false,
    pending: new Map(),
    activeRequests: 0,
    askBusy: false,
    notesBusy: false,
    sttPending: 0,
    sttQueue: { you: Promise.resolve(), them: Promise.resolve() },
    sttFailWarned: false,
    autoTimer: null,
    autoBusy: false,
    lastInsightAt: 0,
    activeTab: 'live',
    mode: 'general',
    historyLoaded: [],
    viewingSession: null,
    saveTimer: null,
    notesRaf: false,
    answerRaf: false
  };

  function uid() {
    if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
    return 'id_' + Date.now() + '_' + Math.random().toString(36).slice(2, 9);
  }

  function escapeHtml(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  function renderMarkdown(text) {
    const src = String(text || '');
    try {
      if (window.marked && window.DOMPurify) {
        if (!renderMarkdown._configured) {
          window.marked.setOptions({ breaks: true, gfm: true });
          renderMarkdown._configured = true;
        }
        const raw = window.marked.parse(src);
        return window.DOMPurify.sanitize(raw, {
          USE_PROFILES: { html: true },
          FORBID_TAGS: ['style', 'form', 'input', 'button', 'textarea', 'select', 'option', 'iframe', 'object', 'embed', 'svg', 'math', 'link', 'meta', 'base'],
          FORBID_ATTR: ['style', 'srcset', 'formaction', 'action']
        });
      }
    } catch (err) {
      console.warn('markdown render failed', err);
    }
    return escapeHtml(src).replace(/\n/g, '<br>');
  }

  function hasConsent() {
    return Boolean(state.settings && state.settings.consentAccepted);
  }

  function showConsent() {
    if (!el.consentScreen) return;
    if (!state.expanded) setExpanded(true).catch(() => {});
    el.consentScreen.classList.remove('hidden');
    el.app.classList.add('consenting');
    if (el.consentCheck) el.consentCheck.checked = false;
    if (el.btnConsentAccept) el.btnConsentAccept.disabled = true;
  }

  async function acceptConsent() {
    if (!el.consentCheck || !el.consentCheck.checked) return;
    try {
      state.settings = await gw.saveSettings({ consentAccepted: true });
      el.consentScreen.classList.add('hidden');
      el.app.classList.remove('consenting');
      if (state.settings.pinSet && state.settings.lockOnStart) await lockApp('startup');
      else if (state.expanded) await setExpanded(true);
      toast('Consent recorded');
    } catch (err) {
      toast('Could not save consent: ' + err.message, true);
    }
  }

  let toastTimer = null;
  function toast(message, isError = false) {
    el.toast.textContent = String(message || '');
    el.toast.classList.toggle('error', !!isError);
    el.toast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.toast.classList.remove('show'), isError ? 5200 : 2600);
  }

  // ---------- Status / timer ----------

  function fmtDur(sec) {
    const s = Math.max(0, Math.floor(sec));
    const m = Math.floor(s / 60);
    const r = s % 60;
    return m + ':' + String(r).padStart(2, '0');
  }

  function sessionDuration() {
    if (!state.startedAt) return 0;
    return ((state.endedAt || Date.now()) - state.startedAt) / 1000;
  }

  function updateStatus() {
    let text = 'Idle';
    let cls = '';
    if (state.listening) {
      text = 'Listening ' + fmtDur(sessionDuration());
      if (state.sttPending > 0) text += ' · transcribing';
      cls = 'live';
    } else if (state.sttPending > 0) {
      text = 'Transcribing…';
      cls = 'busy';
    } else if (state.activeRequests > 0) {
      text = 'Thinking…';
      cls = 'busy';
    }
    el.statusText.textContent = text;
    el.statusDot.className = 'status-dot' + (cls ? ' ' + cls : '');
  }

  function updateListenUI() {
    el.btnListen.classList.toggle('listening', state.listening);
    el.listenLabel.textContent = state.listening ? 'Stop' : 'Listen';
    el.btnListen.title = state.listening ? 'Stop listening and save session' : 'Listen to mic + system audio';
    updateStatus();
  }

  // ---------- Window / tabs ----------

  async function setExpanded(next) {
    state.expanded = !!next;
    el.app.classList.toggle('compact', !state.expanded);
    el.panel.classList.toggle('hidden', !state.expanded);
    el.expandIcon.innerHTML = state.expanded
      ? '<path d="m6 15 6-6 6 6"/>'
      : '<path d="m6 9 6 6 6-6"/>';
    el.btnExpand.title = state.expanded ? 'Collapse (Ctrl+\\)' : 'Expand (Ctrl+\\)';
    await gw.setExpanded(state.expanded);
    if (state.expanded && state.activeTab === 'live') scrollTranscript();
  }

  function switchTab(name) {
    state.activeTab = name;
    document.querySelectorAll('.tab').forEach((b) => b.classList.toggle('active', b.dataset.tab === name));
    document.querySelectorAll('.tab-panel').forEach((p) => p.classList.toggle('active', p.id === 'tab-' + name));
    if (name === 'history') loadHistory();
    if (name === 'notes') renderNotes();
    if (name === 'settings') refreshSttStatus();
  }

  // ---------- Session ----------

  function ensureSession() {
    if (!state.sessionId) {
      state.sessionId = 's_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7);
      state.startedAt = Date.now();
      state.endedAt = 0;
    }
  }

  function sessionTitle() {
    const firstThem = state.transcript.find((t) => t.source === 'them');
    const first = firstThem || state.transcript[0];
    if (first) return first.text.replace(/\s+/g, ' ').slice(0, 64) || 'Session';
    return 'Session — ' + new Date(state.startedAt || Date.now()).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
  }

  function sessionPayload() {
    return {
      id: state.sessionId,
      title: sessionTitle(),
      startedAt: state.startedAt || Date.now(),
      endedAt: state.endedAt || 0,
      mode: state.mode,
      transcript: state.transcript,
      answers: state.answers.slice(-60),
      notes: state.notes
    };
  }

  function scheduleSave() {
    if (!state.sessionId) return;
    clearTimeout(state.saveTimer);
    state.saveTimer = setTimeout(() => { persistSession(); }, 1000);
  }

  async function persistSession() {
    if (!state.sessionId) return;
    clearTimeout(state.saveTimer);
    state.saveTimer = null;
    try { await gw.saveSession(sessionPayload()); } catch (err) { console.warn('save session', err); }
  }

  function waitForStt() {
    return Promise.allSettled([state.sttQueue.you, state.sttQueue.them]);
  }

  // ---------- Transcript ----------

  function makeLineEl(t) {
    const div = document.createElement('div');
    div.className = 'line ' + (t.source || 'them');
    const sp = document.createElement('span');
    sp.className = 'speaker';
    sp.textContent = t.source === 'you' ? 'You' : t.source === 'them' ? 'Them' : 'Screen';
    const tx = document.createElement('span');
    tx.className = 'line-text';
    tx.textContent = t.text;
    div.append(sp, tx);
    return div;
  }

  function scrollTranscript() {
    el.transcript.scrollTop = el.transcript.scrollHeight;
  }

  function renderTranscript() {
    const lines = state.transcript;
    if (!lines.length) {
      el.transcript.innerHTML = '<div class="empty">No transcript yet. Hit <b>Listen</b> to capture your microphone and system audio.</div>';
    } else {
      const frag = document.createDocumentFragment();
      for (const t of lines) frag.appendChild(makeLineEl(t));
      el.transcript.innerHTML = '';
      el.transcript.appendChild(frag);
    }
    el.transcriptMeta.textContent = lines.length + (lines.length === 1 ? ' line' : ' lines');
    scrollTranscript();
  }

  function addTranscript(source, text) {
    const clean = String(text || '').trim();
    if (!clean) return;
    ensureSession();
    const last = state.transcript[state.transcript.length - 1];
    if (last && last.source === source && last.text.toLowerCase() === clean.toLowerCase()) return;
    state.transcript.push({ id: uid(), source, text: clean, ts: Date.now() });
    renderTranscript();
    scheduleSave();
    if (source === 'them' || source === 'you') scheduleAutoInsight(source, clean);
  }

  // ---------- Audio + STT ----------

  const audio = new window.AudioEngine({
    onUtterance: (channel, pcm) => queueTranscription(channel, pcm),
    onStatus: ({ channel, state: st, error }) => {
      if (st === 'error' && error) console.warn('audio', channel, error);
      if (st === 'ended' && state.listening) {
        toast((channel === 'them' ? 'System audio' : 'Microphone') + ' capture ended.', true);
      }
    }
  });

  function queueTranscription(channel, int16) {
    const run = async () => {
      state.sttPending++;
      updateStatus();
      try {
        const pcm = int16.buffer.slice(int16.byteOffset, int16.byteOffset + int16.byteLength);
        const text = await transcribePCM(pcm);
        if (text) addTranscript(channel === 'you' ? 'you' : 'them', text);
      } catch (err) {
        if (!state.sttFailWarned) {
          state.sttFailWarned = true;
          toast('Transcription: ' + err.message, true);
        }
      } finally {
        state.sttPending--;
        updateStatus();
      }
    };
    state.sttQueue[channel] = (state.sttQueue[channel] || Promise.resolve()).then(run, run);
  }

  async function transcribePCM(pcm) {
    const s = state.settings;
    if (!(s.hasApiKey || s.hasSttKey)) {
      throw new Error('No speech-to-text key saved. Add a free Groq key in Settings → Speech to text.');
    }
    const r = await gw.transcribeCloud(pcm, s.language || 'en');
    if (r.ok) return r.text;
    throw new Error(r.error || 'Cloud transcription failed');
  }

  async function startListening() {
    if (state.listening) return;
    const s = state.settings;
    if (!s) return;
    if (!hasConsent()) { showConsent(); return; }
    if (!s.micEnabled && !s.systemEnabled) {
      toast('Enable microphone or system audio in Settings first.', true);
      await setExpanded(true);
      switchTab('settings');
      return;
    }
    if (!state.expanded) await setExpanded(true);
    if (!state.sessionId) ensureSession();
    state.endedAt = 0;
    state.sttFailWarned = false;

    const result = await audio.start({ mic: s.micEnabled !== false, system: s.systemEnabled !== false });
    if (!result.started.length) {
      state.listening = false;
      updateListenUI();
      toast('Audio capture failed: ' + (result.errors[0] || 'no devices available'), true);
      return;
    }
    state.listening = true;
    updateListenUI();
    gw.setCaptureState(true).catch(() => {});
    scheduleSave();
    if (result.errors.length) {
      toast(result.errors[0] + ' — continuing with ' + result.started.map((c) => (c === 'you' ? 'microphone' : 'system audio')).join(', '), true);
    }
    if (!(s.hasApiKey || s.hasSttKey)) {
      toast('No STT key saved — add a free Groq key in Settings to transcribe audio.', true);
    }
  }

  async function stopListening() {
    if (!state.listening) return;
    state.listening = false;
    updateListenUI();
    gw.setCaptureState(false).catch(() => {});
    await audio.stop();
    updateStatus();
    const sessionAtStop = state.sessionId;
    if (!sessionAtStop) return;
    // Let in-flight transcription finish, then save + auto-generate notes.
    waitForStt().then(async () => {
      if (sessionAtStop !== state.sessionId) return;
      state.endedAt = Date.now();
      await persistSession();
      if (state.transcript.length >= 2 && !state.notes.trim()) {
        toast('Session saved — generating notes…');
        generateNotes({ silent: true });
      } else if (state.transcript.length > 0) {
        toast('Session saved');
      }
    });
  }

  async function toggleListening() {
    if (state.listening) await stopListening();
    else await startListening();
  }

  // ---------- LLM streaming ----------

  function handleLLMEvent(ev) {
    const p = state.pending.get(ev.requestId);
    if (!p) return;
    if (ev.type === 'delta') {
      p.text += ev.text || '';
      if (p.onDelta) p.onDelta(ev.text || '', p.text);
    } else if (ev.type === 'done') {
      state.pending.delete(ev.requestId);
      state.activeRequests = Math.max(0, state.activeRequests - 1);
      p.text = ev.text || p.text;
      p.resolve(p.text);
      updateStatus();
    } else if (ev.type === 'error') {
      state.pending.delete(ev.requestId);
      state.activeRequests = Math.max(0, state.activeRequests - 1);
      p.reject(new Error(ev.error || 'Request failed'));
      updateStatus();
    }
  }

  function llmStream({ messages, model, temperature, maxTokens, imageDataUrl, onDelta }) {
    return new Promise((resolve, reject) => {
      const requestId = uid();
      state.pending.set(requestId, { onDelta, resolve, reject, text: '' });
      state.activeRequests++;
      updateStatus();
      gw.streamLLM({
        requestId,
        messages,
        options: { model, temperature, maxTokens, imageDataUrl: imageDataUrl || null }
      }).catch((err) => {
        if (state.pending.delete(requestId)) {
          state.activeRequests = Math.max(0, state.activeRequests - 1);
          reject(err);
          updateStatus();
        }
      });
    });
  }

  function buildMessages(task, { includeScreen = true } = {}) {
    const s = state.settings || {};
    const mode = MODES[state.mode] || MODES.general;
    const outLang = s.outputLanguage || 'English';
    const system = [
      'You are Glasswing, a real-time AI copilot that sits invisibly beside the user during conversations, meetings, calls and work on their computer.',
      'You hear a live transcript of the user ("You") and other participants ("Them"), and you may receive text OCR\'d from the user\'s screen (and sometimes a screenshot).',
      'Rules:',
      '- Be concise. No preamble, no filler, no "Sure" or "Here is".',
      '- When suggesting what the user should say, write in first person in natural spoken language they can read aloud verbatim. Put the best line first.',
      '- For technical or coding answers, be precise and include complete code when useful.',
      '- Ground answers in the transcript and screen context when relevant. Never invent facts about the user, their company, or the conversation.',
      '- If information is missing or you are unsure, say so briefly.',
      '- Reply in ' + outLang + '. Use plain text or light Markdown.',
      'Mode: ' + mode.label + '. ' + mode.instruction,
      s.customInstruction ? 'Standing instruction from the user: ' + s.customInstruction : ''
    ].filter(Boolean).join('\n');

    const parts = [];
    const recent = state.transcript.slice(-45);
    if (recent.length) {
      let lines = recent.map((t) => (t.source === 'you' ? 'You' : t.source === 'them' ? 'Them' : 'Screen') + ': ' + t.text);
      let block = lines.join('\n');
      while (block.length > 7000 && lines.length > 4) {
        lines.shift();
        block = lines.join('\n');
      }
      parts.push('[LIVE TRANSCRIPT]\n' + block);
    } else {
      parts.push('[LIVE TRANSCRIPT]\n(no speech captured yet)');
    }

    let imageDataUrl = null;
    const screenFresh = state.screenCtx && Date.now() - state.screenCtx.ts < 120000;
    if (includeScreen && screenFresh) {
      if (state.screenCtx.text) parts.push('[SCREEN TEXT — OCR from the user\'s screen]\n' + state.screenCtx.text.slice(0, 6000));
      if (s.visionModel && state.screenCtx.imageDataUrl) imageDataUrl = state.screenCtx.imageDataUrl;
    }
    parts.push('[TASK]\n' + task);
    return {
      messages: [{ role: 'system', content: system }, { role: 'user', content: parts.join('\n\n') }],
      imageDataUrl
    };
  }

  async function refreshScreenContext() {
    const r = await gw.captureScreen();
    if (!r.ok) throw new Error(r.error || 'Screen capture failed');
    state.screenCtx = { text: r.text || '', imageDataUrl: r.imageDataUrl || '', ts: Date.now() };
    return state.screenCtx;
  }

  function updateSendDisabled() {
    el.btnSend.disabled = state.askBusy;
    el.answerBody.classList.toggle('streaming', state.askBusy);
  }

  function scheduleAnswerRender() {
    if (state.answerRaf) return;
    state.answerRaf = true;
    requestAnimationFrame(() => {
      state.answerRaf = false;
      if (!state.currentAnswer) return;
      el.answerBody.innerHTML = renderMarkdown(state.currentAnswer.text);
      el.answerBody.scrollTop = el.answerBody.scrollHeight;
    });
  }

  function showAnswerCard(answer) {
    state.currentAnswer = answer;
    el.answerCard.classList.remove('hidden');
    el.answerTitle.textContent = answer.title || 'Answer';
    el.answerMeta.textContent = '…';
    el.answerBody.innerHTML = '';
    el.answerBody.classList.add('streaming');
    el.answerBody.scrollTop = 0;
  }

  function hideAnswerCard() {
    el.answerCard.classList.add('hidden');
    state.currentAnswer = null;
  }

  function handleAskError(err) {
    toast(err.message, true);
    if (/No API key|API key was rejected|401|No speech|not found/i.test(err.message)) {
      switchTab('settings');
    }
  }

  async function ask(kind, userText = '') {
    if (state.askBusy) { toast('Still working on the last answer…'); return; }
    const cfg = KIND_CONFIG[kind] || KIND_CONFIG.ask;
    if (kind === 'ask' && !String(userText).trim()) return;

    state.askBusy = true;
    updateSendDisabled();
    try {
      if (!state.expanded) await setExpanded(true);
      switchTab('live');
      if (state.listening) updateStatus();
      let task;
      if (kind === 'ask') {
        task = 'The user asks: "' + String(userText).trim() + '"\nAnswer directly and concisely. Use the transcript and screen context if relevant.';
      } else if (kind === 'screen') {
        task = userText
          ? 'The user asks about their screen: "' + String(userText).trim() + '"\nAnswer directly and concisely using the screen text or screenshot if available.'
          : cfg.task;
      } else {
        task = cfg.task;
      }

      const wantScreen = kind === 'screen' || state.screenAttach;
      if (wantScreen) {
        try { await refreshScreenContext(); } catch (err) { console.warn('screen capture failed', err); }
      }
      const built = buildMessages(task, { includeScreen: wantScreen });
      const imageDataUrl = built.imageDataUrl;
      let model = cfg.fast && state.settings.fastModel ? state.settings.fastModel : state.settings.model;
      if (imageDataUrl && state.settings.visionModel) model = state.settings.visionModel;

      const answer = {
        id: uid(), kind, title: cfg.title || 'Answer',
        prompt: kind === 'ask' ? String(userText) : cfg.title,
        text: '', ts: Date.now(), model,
        hadScreen: Boolean(state.screenCtx && wantScreen)
      };
      state.answers.push(answer);
      showAnswerCard(answer);
      ensureSession();
      const t0 = performance.now();
      let firstToken = 0;
      let error = null;

      const run = async (useImage, useModel) => {
        await llmStream({
          messages: built.messages,
          model: useModel,
          temperature: cfg.temperature,
          maxTokens: cfg.maxTokens,
          imageDataUrl: useImage,
          onDelta: (_delta, full) => {
            if (!firstToken) {
              firstToken = performance.now();
              el.answerMeta.textContent = ((firstToken - t0) / 1000).toFixed(1) + 's';
            }
            answer.text = full;
            scheduleAnswerRender();
          }
        });
      };

      try {
        await run(imageDataUrl, model);
      } catch (err) {
        if (imageDataUrl) {
          // Vision model failed — retry with text-only (OCR) context.
          try {
            toast('Vision model failed — retrying with on-screen text.');
            answer.text = '';
            el.answerMeta.textContent = '';
            el.answerBody.innerHTML = '';
            const textModel = cfg.fast && state.settings.fastModel ? state.settings.fastModel : state.settings.model;
            await run(null, textModel);
            error = null;
          } catch (err2) {
            error = err2;
          }
        } else {
          error = err;
        }
      }

      if (error) {
        answer.text = '**Error:** ' + error.message;
        answer.error = true;
        el.answerBody.innerHTML = renderMarkdown(answer.text);
        el.answerMeta.textContent = 'error';
        handleAskError(error);
      } else {
        if (!answer.text.trim()) {
          answer.text = '_(empty response)_';
          el.answerBody.innerHTML = renderMarkdown(answer.text);
        } else {
          el.answerBody.innerHTML = renderMarkdown(answer.text);
        }
        el.answerMeta.textContent = ((performance.now() - t0) / 1000).toFixed(1) + 's';
        scheduleSave();
      }
      el.answerBody.scrollTop = 0;
    } finally {
      el.answerBody.classList.remove('streaming');
      state.askBusy = false;
      updateSendDisabled();
      updateStatus();
    }
  }

  function submitAsk() {
    const q = el.askInput.value.trim();
    if (!q) { toast('Type a question first.'); return; }
    if (state.askBusy) { toast('Still working on the last answer…'); return; }
    el.askInput.value = '';
    ask('ask', q);
  }

  async function askScreen() {
    const typed = el.askInput.value.trim();
    if (typed) el.askInput.value = '';
    await ask('screen', typed);
  }

  // ---------- Auto live insights ----------

  function isQuestion(text) {
    const t = String(text || '').trim();
    if (t.includes('?')) return true;
    return /^(what|how|why|when|where|who|which|can|could|would|will|do|does|did|are|is|should|have|has|tell me|explain|describe|walk me|talk about|give me)\b/i.test(t);
  }

  function scheduleAutoInsight(source, text) {
    if (!state.settings || !state.settings.autoInsights) return;
    if (String(text).length < 10) return;
    clearTimeout(state.autoTimer);
    state.autoTimer = setTimeout(() => { state.autoTimer = null; maybeAutoInsight(); }, 1400);
  }

  async function maybeAutoInsight() {
    if (!state.listening || !state.settings?.autoInsights) return;
    if (state.autoBusy || state.askBusy) return;
    if (Date.now() - state.lastInsightAt < 5000) return;
    const last = state.transcript[state.transcript.length - 1];
    if (!last) return;

    let kind = null, label = '', prompt = '';
    if (last.source === 'them' && isQuestion(last.text)) {
      kind = 'auto_answer';
      label = 'Suggested answer';
      prompt = 'The other person just asked: "' + last.text + '"\nDraft the best concise, natural answer the user can say aloud right now. 1-3 sentences. Lead with the answer, no preamble. Use the conversation context. If it depends on personal details you do not know, give a strong generic response the user can adapt.';
    } else if (last.source === 'you' && last.text.split(/\s+/).length >= 4) {
      kind = 'auto_followup';
      label = 'Suggested follow-up';
      prompt = 'The user just said: "' + last.text + '"\nSuggest one short, high-value follow-up question the user could ask next. Output only the question, one sentence.';
    } else {
      return;
    }

    state.autoBusy = true;
    state.lastInsightAt = Date.now();
    el.insightState.textContent = 'Thinking…';
    el.insightsBody.classList.add('streaming');
    el.insightsBody.innerHTML = '<span class="insight-label">' + label + '</span><span id="insightText"></span>';
    const target = $('insightText');
    let buffer = '';
    try {
      const built = buildMessages(prompt, { includeScreen: false });
      const model = state.settings.fastModel || state.settings.model;
      await llmStream({
        messages: built.messages,
        model,
        temperature: 0.55,
        maxTokens: 180,
        onDelta: (_d, full) => {
          buffer = full;
          if (target) {
            target.textContent = full;
            el.insightsBody.scrollTop = el.insightsBody.scrollHeight;
          }
        }
      });
      el.insightsBody.classList.remove('streaming');
      el.insightState.innerHTML = '';
      if (buffer.trim()) {
        const copy = document.createElement('button');
        copy.className = 'mini-btn';
        copy.textContent = 'Copy';
        copy.addEventListener('click', () => { gw.copyText(buffer.trim()); toast('Copied'); });
        el.insightState.appendChild(copy);
      } else {
        el.insightsBody.innerHTML = '<span class="muted">No suggestion.</span>';
      }
    } catch (err) {
      el.insightsBody.classList.remove('streaming');
      el.insightsBody.innerHTML = '<span class="muted">' + escapeHtml(err.message) + '</span>';
      el.insightState.textContent = '';
    } finally {
      state.autoBusy = false;
    }
  }

  // ---------- Notes ----------

  function renderNotes() {
    if (state.notes.trim()) {
      el.notesBody.innerHTML = renderMarkdown(state.notes);
    } else {
      el.notesBody.innerHTML = '<div class="empty">Stop listening to auto-generate notes — summary, key points, action items and a follow-up email — or click <b>Generate notes</b> any time.</div>';
    }
    el.notesMeta.textContent = state.transcript.length ? ' · ' + state.transcript.length + ' transcript lines' : '';
  }

  function scheduleNotesRender() {
    if (state.notesRaf) return;
    state.notesRaf = true;
    requestAnimationFrame(() => {
      state.notesRaf = false;
      el.notesBody.innerHTML = renderMarkdown(state.notes);
      el.notesBody.scrollTop = el.notesBody.scrollHeight;
    });
  }

  async function generateNotes({ silent = false } = {}) {
    if (state.notesBusy) return;
    if (!state.transcript.length) {
      if (!silent) toast('Nothing to summarize yet — start listening or add transcript first.', true);
      return;
    }
    state.notesBusy = true;
    state.notes = '';
    el.notesBody.innerHTML = '<span class="muted">Generating notes…</span>';
    const task = [
      'Create meeting notes in Markdown from the transcript and screen context.',
      'Use exactly these sections:',
      '## Summary',
      '3-4 sentences.',
      '## Key points',
      '- bullets',
      '## Action items',
      '- bullets, with an owner when known; write "None" if none.',
      '## Follow-up email',
      'A ready-to-send email including a "Subject:" line.',
      'Be concise, accurate, and do not invent details.'
    ].join('\n');
    const built = buildMessages(task, { includeScreen: false });
    let buffer = '';
    try {
      await llmStream({
        messages: built.messages,
        model: state.settings.model,
        temperature: 0.35,
        maxTokens: 1300,
        onDelta: (_d, full) => { buffer = full; state.notes = full; scheduleNotesRender(); }
      });
      state.notes = buffer;
      renderNotes();
      el.notesMeta.textContent = ' · updated ' + new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      if (!silent) toast('Notes generated');
      if (state.sessionId) await persistSession();
    } catch (err) {
      state.notes = '';
      el.notesBody.innerHTML = '<div class="muted">Could not generate notes: ' + escapeHtml(err.message) + '</div>';
      toast(err.message, true);
    } finally {
      state.notesBusy = false;
    }
  }

  // ---------- History ----------

  async function loadHistory() {
    el.historyViewer.classList.add('hidden');
    el.historyList.classList.remove('hidden');
    const r = await gw.listSessions();
    state.historyLoaded = r.sessions || [];
    renderHistoryList();
  }

  function renderHistoryList() {
    if (!state.historyLoaded.length) {
      el.historyList.innerHTML = '<div class="empty">No saved sessions yet. Start a session with <b>Listen</b> and it will be saved here automatically.</div>';
      return;
    }
    el.historyList.innerHTML = '';
    for (const s of state.historyLoaded) {
      const item = document.createElement('div');
      item.className = 'session-item';
      const left = document.createElement('div');
      left.style.minWidth = '0';
      const title = document.createElement('div');
      title.className = 's-title';
      title.textContent = s.title || 'Untitled session';
      const prev = document.createElement('div');
      prev.className = 's-preview';
      prev.textContent = s.notesPreview || 'No notes yet';
      left.append(title, prev);
      const right = document.createElement('div');
      right.className = 's-meta';
      const d = new Date(s.startedAt || 0);
      right.innerHTML = escapeHtml(d.toLocaleDateString([], { month: 'short', day: 'numeric' })) + ' ' +
        escapeHtml(d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })) + '<br>' + (s.lineCount || 0) + ' lines';
      item.append(left, right);
      item.addEventListener('click', () => openHistorySession(s.id));
      el.historyList.appendChild(item);
    }
  }

  async function openHistorySession(id) {
    const r = await gw.getSession(id);
    if (!r.ok) { toast(r.error || 'Could not load session', true); return; }
    const s = r.session;
    state.viewingSession = s;
    el.historyTitle.textContent = s.title || 'Session';
    el.historyNotes.innerHTML = s.notes ? renderMarkdown(s.notes) : '<div class="muted">No notes for this session.</div>';
    el.historyTranscript.innerHTML = '';
    (s.transcript || []).forEach((t) => el.historyTranscript.appendChild(makeLineEl(t)));
    el.historyList.classList.add('hidden');
    el.historyViewer.classList.remove('hidden');
  }

  async function loadSessionIntoLive(session) {
    if (state.listening) await stopListening();
    clearTimeout(state.autoTimer);
    state.sessionId = session.id;
    state.startedAt = session.startedAt || Date.now();
    state.endedAt = session.endedAt || 0;
    state.transcript = Array.isArray(session.transcript) ? session.transcript : [];
    state.answers = Array.isArray(session.answers) ? session.answers : [];
    state.notes = session.notes || '';
    state.currentAnswer = null;
    state.screenCtx = null;
    hideAnswerCard();
    renderTranscript();
    renderNotes();
    if (!state.expanded) await setExpanded(true);
    switchTab('live');
    toast('Session loaded');
  }

  // ---------- Reset / new session / clear ----------

  function resetSessionState({ keepSession = false } = {}) {
    clearTimeout(state.autoTimer);
    state.autoTimer = null;
    if (!keepSession) {
      state.sessionId = null;
      state.startedAt = 0;
      state.endedAt = 0;
    }
    state.transcript = [];
    state.answers = [];
    state.notes = '';
    state.currentAnswer = null;
    state.screenCtx = null;
    state.lastInsightAt = 0;
    el.insightsBody.innerHTML = '<span class="muted">Start listening to get real-time suggestions as people speak, or press <kbd>Ctrl</kbd>+<kbd>Enter</kbd> to ask anything about your screen and conversation.</span>';
    el.insightState.textContent = '';
    hideAnswerCard();
    renderTranscript();
    renderNotes();
    if (state.listening || keepSession) ensureSession();
  }

  async function newSession() {
    if (state.listening) await stopListening();
    resetSessionState();
    switchTab('live');
    toast('New session');
    updateStatus();
  }

  function clearSession() {
    resetSessionState({ keepSession: state.listening });
    if (state.activeTab !== 'live') switchTab('live');
    toast('Session context cleared');
    updateStatus();
  }

  // ---------- Settings UI ----------

  function presetHintHtml(preset, keyUrl) {
    let h = preset.hint || '';
    if (keyUrl) h = h.replace('href="#" data-keylink="1"', 'href="' + keyUrl + '" data-ext="1"');
    return h;
  }

  function updatePresetHint() {
    const provider = el.setProvider.value;
    const p = PROVIDER_PRESETS[provider] || {};
    el.presetHint.innerHTML = presetHintHtml(p, p.keyUrl || '');
    el.presetHint.querySelectorAll('a').forEach((a) => {
      a.addEventListener('click', (e) => {
        e.preventDefault();
        const url = a.getAttribute('href');
        if (/^https?:\/\//.test(url || '')) gw.openExternal(url);
      });
    });
  }

  function applyPreset(provider) {
    const p = PROVIDER_PRESETS[provider];
    if (!p) { updatePresetHint(); return; }
    if (p.baseUrl !== undefined) el.setBaseUrl.value = p.baseUrl;
    if (p.model !== undefined) el.setModel.value = p.model;
    if (p.fastModel !== undefined) el.setFastModel.value = p.fastModel;
    if (p.visionModel !== undefined) el.setVisionModel.value = p.visionModel;
    if (p.sttBaseUrl !== undefined) el.setSttBaseUrl.value = p.sttBaseUrl;
    if (p.sttModel !== undefined) el.setSttModel.value = p.sttModel;
    el.connectionStatus.textContent = '';
    updatePresetHint();
  }

  function showOnboardingHint() {
    const s = state.settings;
    if (!s || state.transcript.length) return;
    const onboarding = !s.hasApiKey;
    if (onboarding) {
      el.insightsBody.innerHTML = '<span class="muted">Add a free Groq API key in <b>Settings</b> to go live — no subscription, no credit card. Then press <kbd>Ctrl</kbd>+<kbd>Enter</kbd> or hit <b>Listen</b>.</span>';
    } else if (el.insightsBody.textContent.startsWith('Add a free Groq API key')) {
      el.insightsBody.innerHTML = '<span class="muted">Start listening to get real-time suggestions as people speak, or press <kbd>Ctrl</kbd>+<kbd>Enter</kbd> to ask anything about your screen and conversation.</span>';
    }
  }

  function fillSettingsForm() {
    const s = state.settings;
    if (!s) return;
    el.setProvider.value = s.provider || 'groq';
    el.setBaseUrl.value = s.baseUrl || '';
    el.setModel.value = s.model || '';
    el.setFastModel.value = s.fastModel || '';
    el.setVisionModel.value = s.visionModel || '';
    el.setApiKey.value = '';
    el.setApiKey.placeholder = s.hasApiKey ? 'Saved (' + s.keyHint + ') — leave blank to keep' : 'Paste your API key';
    el.keyHint.textContent = s.hasApiKey ? '· saved ' + s.keyHint : '· not set';
    el.setSttBaseUrl.value = s.sttBaseUrl || '';
    el.setSttModel.value = s.sttModel || '';
    el.setSttKey.value = '';
    el.setSttKey.placeholder = s.hasSttKey ? 'Saved (' + s.sttKeyHint + ') — leave blank to keep' : 'Blank = use main key when same host';
    el.sttKeyHint.textContent = s.hasSttKey ? '· saved ' + s.sttKeyHint : '';
    el.setLang.value = s.language || 'en';
    el.setOutputLang.value = s.outputLanguage || 'English';
    el.setCustomInstruction.value = s.customInstruction || '';
    el.setInvisibility.checked = !!s.invisibility;
    el.setHideTaskbar.checked = !!s.hideTaskbar;
    el.setAutoInsights.checked = !!s.autoInsights;
    el.setMic.checked = s.micEnabled !== false;
    el.setSystem.checked = s.systemEnabled !== false;
    el.modeSelect.value = state.mode;
    el.setRetention.value = String(s.retentionDays || 0);
    el.setClearOnExit.checked = !!s.clearOnExit;
    el.setTrayEnabled.checked = s.trayEnabled !== false;
    el.setLockOnStart.checked = s.lockOnStart !== false;
    el.setLockOnHide.checked = s.lockOnHide !== false;
    el.setBackgroundListen.checked = !!s.backgroundListen;
    el.setGlobalShortcuts.checked = s.globalShortcuts !== false;
    el.setCurrentPin.value = '';
    el.setNewPin.value = '';
    el.setCurrentPin.placeholder = s.pinSet ? 'Current PIN (needed to change/remove)' : 'No PIN set';
    el.setNewPin.placeholder = 'New PIN (4–8 digits)';
    el.pinStatus.textContent = s.pinSet ? 'PIN is set.' : 'No PIN set.';
    updateLockButton();
    updatePresetHint();
    showOnboardingHint();
  }

  async function saveSettings() {
    const provider = el.setProvider.value;
    const patch = {
      provider,
      baseUrl: el.setBaseUrl.value.trim(),
      model: el.setModel.value.trim(),
      fastModel: el.setFastModel.value.trim(),
      visionModel: el.setVisionModel.value.trim(),
      sttBaseUrl: el.setSttBaseUrl.value.trim(),
      sttModel: el.setSttModel.value.trim(),
      language: el.setLang.value.trim() || 'en',
      outputLanguage: el.setOutputLang.value.trim() || 'English',
      customInstruction: el.setCustomInstruction.value.trim(),
      invisibility: el.setInvisibility.checked,
      hideTaskbar: el.setHideTaskbar.checked,
      autoInsights: el.setAutoInsights.checked,
      micEnabled: el.setMic.checked,
      systemEnabled: el.setSystem.checked,
      retentionDays: Number(el.setRetention.value) || 0,
      clearOnExit: el.setClearOnExit.checked,
      trayEnabled: el.setTrayEnabled.checked,
      lockOnStart: el.setLockOnStart.checked,
      lockOnHide: el.setLockOnHide.checked,
      backgroundListen: el.setBackgroundListen.checked,
      globalShortcuts: el.setGlobalShortcuts.checked,
      mode: state.mode
    };
    if (!patch.baseUrl) { toast('Base URL is required.', true); return; }
    if (!patch.model) { toast('Main model is required.', true); return; }
    const mainKey = el.setApiKey.value.trim();
    if (mainKey) patch.apiKey = mainKey;
    const sttKey = el.setSttKey.value.trim();
    if (sttKey) patch.sttApiKey = sttKey;

    el.btnSaveSettings.disabled = true;
    try {
      state.settings = await gw.saveSettings(patch);
      fillSettingsForm();
      el.saveStatus.textContent = 'Saved';
      setTimeout(() => { el.saveStatus.textContent = ''; }, 2500);
      toast('Settings saved');
      refreshSttStatus();
    } catch (err) {
      toast('Save failed: ' + err.message, true);
    } finally {
      el.btnSaveSettings.disabled = false;
    }
  }

  async function testConnection() {
    el.connectionStatus.textContent = 'Testing…';
    const r = await gw.testConnection({
      provider: el.setProvider.value,
      baseUrl: el.setBaseUrl.value.trim(),
      model: el.setModel.value.trim(),
      apiKey: el.setApiKey.value.trim() || undefined
    });
    if (r.ok) {
      el.connectionStatus.textContent = 'OK · ' + r.latencyMs + ' ms' + (r.reply ? ' · ' + r.reply : '');
    } else {
      el.connectionStatus.textContent = 'Failed: ' + r.error;
    }
  }

  async function loadModels() {
    el.connectionStatus.textContent = 'Loading models…';
    const r = await gw.listModels({
      provider: el.setProvider.value,
      baseUrl: el.setBaseUrl.value.trim(),
      apiKey: el.setApiKey.value.trim() || undefined
    });
    if (r.ok) {
      el.modelList.innerHTML = '';
      for (const m of r.models) {
        const opt = document.createElement('option');
        opt.value = m;
        el.modelList.appendChild(opt);
      }
      el.connectionStatus.textContent = r.models.length + ' models loaded — start typing in a model field to pick one.';
    } else {
      el.connectionStatus.textContent = 'Failed: ' + r.error;
    }
  }

  async function refreshSttStatus() {
    try {
      const s = await gw.sttStatus();
      el.sttStatusText.textContent = 'Cloud STT key: ' + (s.cloudReady ? 'ready' : 'missing') + ' · external cloud services only — no local Whisper or Ollama required';
    } catch {
      el.sttStatusText.textContent = '';
    }
  }

  // ---------- Lock screen & privacy ----------

  function updateLockButton() {
    el.btnLock.classList.toggle('hidden', !(state.settings && state.settings.pinSet));
  }

  async function lockApp(reason = 'manual') {
    const s = state.settings;
    if (!s || !s.pinSet || state.locked) return;
    state.locked = true;
    el.app.classList.add('locked');
    el.lockScreen.classList.remove('hidden');
    el.lockError.textContent = '';
    el.pinInput.value = '';
    await gw.setWindowMode('locked');
    setTimeout(() => { try { el.pinInput.focus(); } catch {} }, 60);
  }

  async function unlockApp() {
    const attempt = el.pinInput.value.trim();
    if (!attempt) { el.lockError.textContent = 'Enter your PIN.'; return; }
    const r = await gw.verifyPin(attempt);
    if (!r.ok) {
      el.lockError.textContent = r.error || 'Incorrect PIN.';
      try { el.pinInput.select(); } catch {}
      return;
    }
    state.locked = false;
    el.app.classList.remove('locked');
    el.lockScreen.classList.add('hidden');
    el.lockError.textContent = '';
    el.pinInput.value = '';
    if (state.expanded) await setExpanded(true);
    else await gw.setWindowMode('compact');
    updateStatus();
    toast('Unlocked');
  }

  async function hideApp() {
    const shouldLock = state.settings?.pinSet && state.settings.lockOnHide;
    await gw.hideWindow();
    if (shouldLock) await lockApp('hide');
  }

  async function panicAction() {
    // Main hides the window first, then sends this. Stop capture, drop visible sensitive context and optionally lock.
    try { if (state.listening) await stopListening(); } catch {}
    state.screenCtx = null;
    hideAnswerCard();
    el.insightsBody.innerHTML = '<span class="muted">Panic hide cleared the screen context. Press Ctrl+Shift+F9 or focus Glasswing and press Ctrl+Enter to ask again.</span>';
    el.insightState.textContent = '';
    state.lastInsightAt = 0;
    if (state.settings?.pinSet && state.settings.lockOnHide) {
      await lockApp('panic');
    } else if (state.expanded) {
      await setExpanded(false);
    }
  }

  async function savePin() {
    const currentPin = el.setCurrentPin.value.trim();
    const newPin = el.setNewPin.value.trim();
    if (!/^\d{4,8}$/.test(newPin)) { el.pinStatus.textContent = 'PIN must be 4–8 digits.'; return; }
    const r = await gw.setPin(currentPin, newPin);
    if (!r.ok) { el.pinStatus.textContent = r.error || 'Could not set PIN.'; return; }
    state.settings = r.settings;
    fillSettingsForm();
    el.pinStatus.textContent = 'PIN saved. Use the lock button or Ctrl+Shift+F8 to panic hide.';
    toast('PIN saved');
  }

  async function removePin() {
    const currentPin = el.setCurrentPin.value.trim();
    const r = await gw.clearPin(currentPin);
    if (!r.ok) { el.pinStatus.textContent = r.error || 'Could not remove PIN.'; return; }
    state.settings = r.settings;
    fillSettingsForm();
    el.pinStatus.textContent = 'PIN removed.';
    toast('PIN removed');
  }

  // ---------- Hotkeys ----------

  async function handleHotkey(action) {
    if (!hasConsent()) { showConsent(); return; }
    if (action === 'panic') { await panicAction(); return; }
    if (action === 'stop-listen') { await stopListening(); return; }
    if (state.locked) {
      if (action !== 'lock') {
        try { el.pinInput.focus(); } catch {}
        toast('Enter your PIN to unlock Glasswing.', true);
      }
      return;
    }
    if (action === 'lock') { await lockApp('manual'); return; }
    if (action === 'ask') {
      if (!state.expanded) await setExpanded(true);
      switchTab('live');
      const q = el.askInput.value.trim();
      if (q) { el.askInput.value = ''; ask('ask', q); }
      else ask('say_next');
    } else if (action === 'answer') {
      if (!state.expanded) await setExpanded(true);
      switchTab('live');
      ask('answer');
    } else if (action === 'screen') {
      askScreen();
    } else if (action === 'clear') {
      clearSession();
    } else if (action === 'new-session') {
      newSession();
    } else if (action === 'open-settings') {
      if (!state.expanded) await setExpanded(true);
      switchTab('settings');
    } else if (action === 'toggle-expand') {
      if (!state.expanded) await setExpanded(true);
      else await setExpanded(false);
    }
  }

  // ---------- Event wiring ----------

  function bindEvents() {
    el.btnListen.addEventListener('click', toggleListening);
    el.btnExpand.addEventListener('click', () => setExpanded(!state.expanded));
    el.btnLock.addEventListener('click', () => lockApp('manual'));
    el.btnHide.addEventListener('click', hideApp);
    el.btnScreenQuick.addEventListener('click', askScreen);
    el.btnUnlock.addEventListener('click', unlockApp);
    el.pinInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); unlockApp(); }
    });
    el.btnSavePin.addEventListener('click', savePin);
    el.btnRemovePin.addEventListener('click', removePin);
    el.btnScreen.addEventListener('click', () => {
      state.screenAttach = !state.screenAttach;
      el.btnScreen.classList.toggle('on', state.screenAttach);
      el.btnScreen.setAttribute('aria-pressed', String(state.screenAttach));
    });
    if (el.consentCheck) {
      el.consentCheck.addEventListener('change', () => { el.btnConsentAccept.disabled = !el.consentCheck.checked; });
    }
    if (el.btnConsentAccept) el.btnConsentAccept.addEventListener('click', acceptConsent);
    if (el.btnConsentQuit) el.btnConsentQuit.addEventListener('click', () => gw.quit());

    el.btnSend.addEventListener('click', submitAsk);
    el.askInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        submitAsk();
      }
    });

    document.querySelectorAll('.tab').forEach((b) => {
      b.addEventListener('click', () => switchTab(b.dataset.tab));
    });

    document.querySelectorAll('.actions-row .chip').forEach((b) => {
      b.addEventListener('click', () => ask(b.dataset.action));
    });

    el.btnCopyAnswer.addEventListener('click', () => {
      if (state.currentAnswer?.text) { gw.copyText(state.currentAnswer.text); toast('Answer copied'); }
    });
    el.btnClearAnswer.addEventListener('click', hideAnswerCard);

    el.modeSelect.addEventListener('change', () => {
      state.mode = el.modeSelect.value;
      if (state.settings) {
        state.settings.mode = state.mode;
        gw.saveSettings({ mode: state.mode }).catch(() => {});
      }
      toast('Mode: ' + (MODES[state.mode]?.label || state.mode));
    });

    el.btnGenNotes.addEventListener('click', () => generateNotes());
    el.btnCopyNotes.addEventListener('click', () => {
      if (state.notes.trim()) { gw.copyText(state.notes); toast('Notes copied'); }
      else toast('No notes yet.');
    });
    el.btnNewSession.addEventListener('click', newSession);

    el.btnHistoryBack.addEventListener('click', () => {
      el.historyViewer.classList.add('hidden');
      el.historyList.classList.remove('hidden');
      state.viewingSession = null;
    });
    el.btnHistoryLoad.addEventListener('click', () => {
      if (state.viewingSession) loadSessionIntoLive(state.viewingSession);
    });
    el.btnHistoryDelete.addEventListener('click', async () => {
      if (!state.viewingSession) return;
      if (!window.confirm('Delete this saved session?')) return;
      await gw.deleteSession(state.viewingSession.id);
      state.viewingSession = null;
      loadHistory();
      toast('Session deleted');
    });

    // Settings
    el.setProvider.addEventListener('change', () => applyPreset(el.setProvider.value));
    el.btnSaveSettings.addEventListener('click', saveSettings);
    el.btnTestConnection.addEventListener('click', testConnection);
    el.btnLoadModels.addEventListener('click', loadModels);
    el.btnQuit.addEventListener('click', () => gw.quit());

    // Open external links clicked inside rendered markdown / hints (confirm before leaving to an LLM-supplied URL).
    document.addEventListener('click', (e) => {
      if (e.defaultPrevented) return;
      const a = e.target.closest && e.target.closest('a');
      if (a && /^https?:\/\//i.test(a.href || '')) {
        e.preventDefault();
        const href = a.href;
        if (window.confirm('Open this link in your browser?\n\n' + href)) gw.openExternal(href);
      }
    });

    // In-app shortcuts work only while Glasswing is focused; they do not hijack other apps.
    document.addEventListener('keydown', (e) => {
      if (!hasConsent()) return;
      const ctrl = e.ctrlKey || e.metaKey;
      if (!ctrl) return;
      const target = e.target;
      const editing = target && target.closest && target.closest('input, textarea, select');
      const key = String(e.key || '').toLowerCase();
      if (key === 'enter' && e.shiftKey) { e.preventDefault(); handleHotkey('answer'); return; }
      if (key === 'enter' && !editing) { e.preventDefault(); handleHotkey('ask'); return; }
      if (key === 's' && e.shiftKey) { e.preventDefault(); askScreen(); return; }
      if (key === 'r' && !e.shiftKey && !editing) { e.preventDefault(); clearSession(); return; }
      if (e.key === '\\' && !editing) { e.preventDefault(); hideApp(); return; }
    });

    gw.onLLMEvent(handleLLMEvent);
    gw.onHotkey(handleHotkey);
    gw.onWindowShown(() => {
      if (state.settings?.pinSet && state.settings.lockOnHide) lockApp('shown');
    });
    gw.onWindowHidden(async () => {
      if (state.listening && !state.settings?.backgroundListen) {
        await stopListening();
        toast('Hidden — listening stopped. Enable “Keep listening while hidden” in Settings to continue.', true);
      }
      if (state.settings?.pinSet && state.settings.lockOnHide) await lockApp('hidden');
    });
  }

  // ---------- Init ----------

  async function init() {
    state.settings = await gw.getSettings();
    state.mode = state.settings.mode || 'general';
    bindEvents();
    fillSettingsForm();
    state.screenAttach = false;
    if (el.btnScreen) {
      el.btnScreen.classList.toggle('on', state.screenAttach);
      el.btnScreen.setAttribute('aria-pressed', String(state.screenAttach));
    }
    renderTranscript();
    renderNotes();
    updateListenUI();
    refreshSttStatus();
    setInterval(() => { if (state.listening) updateStatus(); }, 1000);
    try {
      const info = await gw.appInfo();
      const platformName = info.platform === 'linux' ? 'Linux' : info.platform === 'win32' ? 'Windows' : (info.platform || '');
      el.appVersion.textContent = 'Glasswing v' + info.version + ' · ' + platformName + ' · no subscription';
      const encLabel = info.encryptionLabel || 'the OS credential store';
      if (el.cloudStorageNote) {
        el.cloudStorageNote.textContent = 'External cloud APIs only — no subscription, no local Whisper or Ollama. Keys are stored on this PC using ' + encLabel + '.';
      }
      if (el.storageValue) {
        el.storageValue.textContent = info.encryptionSecure ? 'Encrypted with ' + encLabel : 'Not encrypted — ' + encLabel;
      }
      if (info.platform === 'linux' && el.invisLabel) {
        el.invisLabel.textContent = 'Hide from screen capture (depends on compositor)';
      }
      if (!info.encryptionSecure) {
        toast('No OS keyring found — local data is only obfuscated, not encrypted. See Settings.', true);
      }
    } catch {}
    if (!state.settings.consentAccepted) {
      await setExpanded(true);
      showConsent();
    } else if (state.settings.pinSet && state.settings.lockOnStart) {
      await lockApp('startup');
    }
  }

  init();
})();
