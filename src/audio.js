// Audio engine for Glasswing: captures microphone ("you") and system loopback audio ("them"),
// downsamples to 16 kHz mono, runs lightweight voice-activity detection, and emits
// utterance-sized Int16 PCM buffers for speech-to-text.
(function () {
  'use strict';

  const TARGET_RATE = 16000;

  async function getLoopbackStream() {
    // Chromium builds differ in which loopback constraint shape they accept.
    const attempts = [
      { video: true, audio: true },
      { video: true, audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } },
      { video: { width: 1, height: 1 }, audio: true }
    ];
    let lastErr;
    for (const constraints of attempts) {
      try {
        return await navigator.mediaDevices.getDisplayMedia(constraints);
      } catch (err) {
        if (err && err.name === 'NotAllowedError') throw err;
        lastErr = err;
      }
    }
    throw lastErr || new Error('system audio loopback unavailable');
  }

  function makeDownsampler(inRate, outRate) {
    const ratio = inRate / outRate;
    let buf = new Float32Array(0);
    let pos = 0;
    return function push(input) {
      const merged = new Float32Array(buf.length + input.length);
      merged.set(buf, 0);
      merged.set(input, buf.length);
      const out = [];
      while (Math.floor(pos) + 1 < merged.length) {
        const i = Math.floor(pos);
        const f = pos - i;
        out.push(merged[i] * (1 - f) + merged[i + 1] * f);
        pos += ratio;
      }
      const cut = Math.min(merged.length, Math.floor(pos));
      buf = merged.slice(cut);
      pos -= cut;
      return Float32Array.from(out);
    };
  }

  function rmsOf(arr) {
    let sum = 0;
    for (let i = 0; i < arr.length; i++) sum += arr[i] * arr[i];
    return Math.sqrt(sum / Math.max(1, arr.length));
  }

  function concatFloat(chunks) {
    let len = 0;
    for (const c of chunks) len += c.length;
    const out = new Float32Array(len);
    let off = 0;
    for (const c of chunks) { out.set(c, off); off += c.length; }
    return out;
  }

  function floatToInt16(arr) {
    const out = new Int16Array(arr.length);
    for (let i = 0; i < arr.length; i++) {
      const s = Math.max(-1, Math.min(1, arr[i]));
      out[i] = s < 0 ? Math.round(s * 0x8000) : Math.round(s * 0x7fff);
    }
    return out;
  }

  class AudioEngine {
    constructor({ onUtterance, onStatus, onLevel }) {
      this.onUtterance = onUtterance || (() => {});
      this.onStatus = onStatus || (() => {});
      this.onLevel = onLevel || (() => {});
      this.pipelines = [];
      this.running = false;
    }

    async start({ mic = true, system = true } = {}) {
      await this.stop();
      this.running = true;
      const started = [];
      const errors = [];

      if (mic) {
        try {
          const stream = await navigator.mediaDevices.getUserMedia({
            audio: {
              echoCancellation: true,
              noiseSuppression: true,
              autoGainControl: true,
              channelCount: 1
            }
          });
          const p = await this._attach('you', stream);
          this.pipelines.push(p);
          started.push('you');
          this.onStatus({ channel: 'you', state: 'on' });
        } catch (err) {
          errors.push('Microphone: ' + (err.message || err.name || 'unavailable'));
          this.onStatus({ channel: 'you', state: 'error', error: errors[errors.length - 1] });
        }
      }

      if (system) {
        try {
          const stream = await getLoopbackStream();
          const audioTracks = stream.getAudioTracks();
          // We only need loopback audio; stop the screen video track right away.
          stream.getVideoTracks().forEach((t) => { try { t.stop(); } catch {} });
          if (!audioTracks.length) {
            stream.getTracks().forEach((t) => { try { t.stop(); } catch {} });
            throw new Error('system audio loopback was not provided');
          }
          const audioOnly = new MediaStream(audioTracks);
          const p = await this._attach('them', audioOnly);
          this.pipelines.push(p);
          started.push('them');
          this.onStatus({ channel: 'them', state: 'on' });
        } catch (err) {
          errors.push('System audio: ' + (err.message || err.name || 'unavailable'));
          this.onStatus({ channel: 'them', state: 'error', error: errors[errors.length - 1] });
        }
      }

      if (!started.length) this.running = false;
      return { started, errors };
    }

    async _attach(channel, stream) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      const ctx = new AudioCtx({ latencyHint: 'interactive' });
      try { await ctx.resume(); } catch {}
      const source = ctx.createMediaStreamSource(stream);
      const proc = ctx.createScriptProcessor(4096, 1, 1);
      const mute = ctx.createGain();
      mute.gain.value = 0;
      source.connect(proc);
      proc.connect(mute);
      mute.connect(ctx.destination);

      const downsample = makeDownsampler(ctx.sampleRate, TARGET_RATE);
      const pipeline = {
        channel, stream, ctx, source, proc, mute,
        speaking: false,
        preRoll: [],
        utterance: [],
        voicedMs: 0,
        silenceMs: 0,
        totalMs: 0,
        noiseFloor: 0.004,
        lastLevelAt: 0
      };

      const flush = (force = false) => {
        const hasSpeech = pipeline.speaking && (pipeline.voicedMs >= 300 || (force && pipeline.voicedMs >= 120));
        if (hasSpeech && pipeline.utterance.length) {
          const audio = concatFloat(pipeline.utterance);
          // Trim trailing silence a little, keep natural tail.
          const pcm = floatToInt16(audio);
          if (pcm.length >= TARGET_RATE * 0.25) this.onUtterance(channel, pcm);
        }
        pipeline.speaking = false;
        pipeline.utterance = [];
        pipeline.voicedMs = 0;
        pipeline.silenceMs = 0;
        pipeline.totalMs = 0;
      };

      proc.onaudioprocess = (ev) => {
        if (!this.running) return;
        const input = ev.inputBuffer.getChannelData(0);
        const copy = new Float32Array(input.length);
        copy.set(input);
        const pcm16k = downsample(copy);
        if (!pcm16k.length) return;

        const durMs = (pcm16k.length / TARGET_RATE) * 1000;
        const rms = rmsOf(pcm16k);
        const now = performance.now();
        if (now - pipeline.lastLevelAt > 100) {
          pipeline.lastLevelAt = now;
          this.onLevel(channel, rms);
        }

        const threshold = Math.max(0.012, pipeline.noiseFloor * 3.2);

        if (!pipeline.speaking) {
          if (rms > threshold) {
            pipeline.speaking = true;
            pipeline.utterance = pipeline.preRoll.slice();
            pipeline.preRoll = [];
            pipeline.utterance.push(pcm16k);
            pipeline.voicedMs = durMs;
            pipeline.silenceMs = 0;
            pipeline.totalMs = durMs;
          } else {
            pipeline.preRoll.push(pcm16k);
            if (pipeline.preRoll.length > 4) pipeline.preRoll.shift();
            // Adaptive noise floor
            pipeline.noiseFloor = Math.max(0.001, pipeline.noiseFloor * 0.96 + Math.min(rms, threshold) * 0.04);
          }
          return;
        }

        // Currently in speech
        pipeline.utterance.push(pcm16k);
        pipeline.totalMs += durMs;
        if (rms > threshold * 0.85) {
          pipeline.voicedMs += durMs;
          pipeline.silenceMs = 0;
        } else {
          pipeline.silenceMs += durMs;
        }

        if ((pipeline.silenceMs >= 750 && pipeline.voicedMs >= 300) || pipeline.totalMs >= 12000 || pipeline.voicedMs >= 12000) {
          flush(false);
        }
      };

      const audioTrack = stream.getAudioTracks()[0];
      if (audioTrack) {
        audioTrack.addEventListener('ended', () => {
          this.onStatus({ channel, state: 'ended' });
          flush(true);
        });
      }

      return pipeline;
    }

    async stop() {
      this.running = false;
      const list = this.pipelines.splice(0);
      for (const p of list) {
        try {
          if (p.proc) {
            // Flush any in-progress speech before tearing down.
            if (p.speaking && p.utterance.length && p.voicedMs >= 300) {
              const pcm = floatToInt16(concatFloat(p.utterance));
              if (pcm.length >= TARGET_RATE * 0.25) this.onUtterance(p.channel, pcm);
            }
            p.proc.onaudioprocess = null;
            p.proc.disconnect();
          }
          if (p.source) p.source.disconnect();
          if (p.mute) p.mute.disconnect();
        } catch {}
        try { p.stream.getTracks().forEach((t) => { try { t.stop(); } catch {} }); } catch {}
        try { await p.ctx.close(); } catch {}
        this.onStatus({ channel: p.channel, state: 'off' });
      }
    }
  }

  window.AudioEngine = AudioEngine;
})();
