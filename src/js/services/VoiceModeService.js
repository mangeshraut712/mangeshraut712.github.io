/** AssistMe voice uses browser recognition and device speech when hosted audio is unavailable. */
import { buildApiUrl } from '../core/chat.js';

const SILENCE_TIMEOUT_MS = 800;
const INTERIM_SILENCE_MS = 1700;
const FINALIZATION_GRACE_MS = 1200;
const MIN_TRANSCRIPT_CHARS = 2;
function resolveSpeechRecognition() {
  if (typeof window === 'undefined') return null;
  return window.SpeechRecognition || window.webkitSpeechRecognition || null;
}

export function speechInputError(code) {
  switch (code) {
    case 'service-not-allowed':
    case 'not-allowed':
      return 'Microphone access denied. Allow microphone access in browser settings or type instead.';
    case 'audio-capture':
      return 'No microphone detected. Connect a microphone or type instead.';
    case 'network':
      return 'Speech recognition lost its connection. Try again or type instead.';
    default:
      return 'Voice input stopped. Try again or type instead.';
  }
}

export function cleanVoiceResponseText(text) {
  if (!text) return '';
  // Keep conversational answers intact, including replies starting with “Let me”.
  return text
    .replace(/\[([^\]]+)\]\(https?:\/\/[^)]+\)/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/^\s*[-*•]\s+/gm, '')
    .replace(/#{1,6}\s+/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

class VoiceModeService {
  constructor() {
    this.status = 'idle';
    this.available = null;
    this.ttsAvailable = false;
    this.muted = false;
    this.sessionActive = false;
    this.selectedVoice = 'luna';
    this.availableVoices = ['luna', 'asteria', 'orion', 'angus'].map(id => ({
      id,
      name: id[0].toUpperCase() + id.slice(1),
    }));
    this.maxHostedCharacters = 1500;
    this.speechCheckedAt = 0;
    try {
      const savedVoice = globalThis.localStorage?.getItem('assistme_voice');
      if (savedVoice === 'device' || this.availableVoices.some(voice => voice.id === savedVoice)) {
        this.selectedVoice = savedVoice;
      }
    } catch {
      // Storage can be denied in embedded or privacy-restricted browsers.
    }
    this.onStatusChange = null;
    this.onTranscript = null;
    this.onAssistantText = null;
    this.onError = null;
    this.onAudioLevel = null;

    this._recognition = null;
    this._silenceTimer = null;
    this._processing = false;
    this._turn = null;
    this.deviceVoiceURI = '';
    this._endSpeech = null;
    this._ttsAbort = null;
    this._audioEl = null;
    this._objectUrl = null;
    this._askFn = null;
    this._levelRaf = 0;
    this._mediaStream = null;
    this._audioCtx = null;
    this._analyser = null;
    this._interim = '';
    this._finalBuffer = '';
  }

  supportsInput() {
    return Boolean(resolveSpeechRecognition());
  }

  deviceVoices() {
    return (window.speechSynthesis?.getVoices?.() || []).filter(voice =>
      /^en(?:[-_]|$)/i.test(voice.lang)
    );
  }

  selectedDeviceVoice() {
    return this.deviceVoices().find(voice => voice.voiceURI === this.deviceVoiceURI);
  }

  async checkAvailability({ force = false } = {}) {
    if (!force && this.available !== null) {
      return this.available;
    }

    if (!this.supportsInput()) return false;

    let ttsOk = false;
    try {
      const res = await fetch(buildApiUrl('/api/tts/health'), {
        headers: { Accept: 'application/json' },
        signal: AbortSignal.timeout(8000),
      });
      if (res.ok) {
        const payload = await res.json();
        ttsOk = Boolean(payload?.available);
        if (Number.isInteger(payload?.maxCharacters) && payload.maxCharacters > 0) {
          this.maxHostedCharacters = payload.maxCharacters;
        }
      }
    } catch {
      ttsOk = false;
    }

    this.ttsAvailable = ttsOk;
    this.speechCheckedAt = Date.now();
    this.available = true;
    return this.available;
  }

  setAskHandler(askFn) {
    this._askFn = askFn;
  }

  getAvailableVoices() {
    return this.availableVoices;
  }

  setVoice(voiceId) {
    if (!voiceId) return;
    const match = this.availableVoices.find(v => v.id === voiceId);
    if (match || voiceId === 'device') {
      this.selectedVoice = voiceId;
      try {
        globalThis.localStorage?.setItem('assistme_voice', voiceId);
      } catch {
        // The selected voice remains usable for this session without persistence.
      }
    }
  }

  isActive() {
    return this.sessionActive;
  }

  async startSession() {
    if (this.sessionActive) return;
    if (!this.supportsInput()) {
      throw new Error('Voice Mode needs microphone access and speech recognition.');
    }

    this.sessionActive = true;
    this.muted = false;
    this._finalBuffer = '';
    this._interim = '';
    await this._startListening();
  }

  _cancelTurn() {
    this._turn?.abort();
    this._turn = null;
    this._processing = false;
    this._stopRecognition();
    this._stopAudioMonitor();
    this._abortTts();
    this._cancelPlayback();
    this._finalBuffer = '';
    this._interim = '';
  }

  async stopSession() {
    this.sessionActive = false;
    this.muted = false;
    this._cancelTurn();
    this._setStatus('idle');
  }

  async toggleSession() {
    if (this.sessionActive) await this.stopSession();
    else await this.startSession();
    return this.sessionActive;
  }

  setMuted(muted) {
    if (!this.sessionActive || Boolean(muted) === this.muted) return;
    this.muted = Boolean(muted);
    if (this.muted) {
      this._cancelTurn();
      this._setStatus('muted');
    } else {
      void this._startListening();
    }
  }

  toggleMute() {
    this.setMuted(!this.muted);
    return this.muted;
  }

  async interrupt() {
    if (!this.sessionActive || this.muted) return;
    this._cancelTurn();
    await this._startListening();
  }

  _failInput(message) {
    void this.stopSession();
    this._emitError(new Error(message));
  }

  _abortTts() {
    if (this._ttsAbort) {
      try {
        this._ttsAbort.abort();
      } catch {
        /* ignore */
      }
      this._ttsAbort = null;
    }
  }

  async _startListening() {
    if (!this.sessionActive || this.muted) return;
    this._stopRecognition();
    this._stopAudioMonitor();
    this._setStatus('starting');
    const SpeechRecognition = resolveSpeechRecognition();
    let recognition;
    try {
      recognition = new SpeechRecognition();
    } catch {
      this._failInput(
        'Speech recognition is unavailable. Use your keyboard microphone or type instead.'
      );
      return;
    }
    this._finalBuffer = '';
    this._interim = '';

    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.lang = 'en-US';
    recognition.maxAlternatives = 1;

    recognition.onstart = () => {
      if (this._recognition !== recognition) return;
      this._setStatus('listening');
      void this._startAudioMonitor();
    };

    recognition.onresult = event => {
      if (this._recognition !== recognition || this.muted || this._processing) return;
      // The list is cumulative. A browser can revise earlier interim words
      // when the final result arrives, including punctuation and numbers.
      const finals = [];
      const interim = [];
      for (const result of Array.from(event.results)) {
        (result.isFinal ? finals : interim).push(result[0]?.transcript || '');
      }
      this._finalBuffer = finals.join(' ').trim();
      this._interim = interim.join(' ').trim();
      this.onTranscript?.({ text: this._finalBuffer, interim: this._interim, final: false });
      this._armSilenceCommit();
    };

    recognition.onerror = event => {
      if (this._recognition !== recognition || event.error === 'no-speech') return;
      this._failInput(speechInputError(event.error));
    };

    recognition.onend = () => {
      if (this._recognition !== recognition || this.muted || !this.sessionActive) return;
      this._stopAudioMonitor();
      if ((this._finalBuffer + this._interim).trim().length >= MIN_TRANSCRIPT_CHARS) {
        void this._commitUtterance();
        return;
      }
      // Never spin on a device that immediately ends recognition.
      if (this.status !== 'listening') {
        this._failInput('Voice input could not start. Check your microphone and try again.');
        return;
      }
      this._setStatus('starting');
      this._restartTimer = setTimeout(() => {
        if (this._recognition === recognition) void this._startListening();
      }, 350);
    };

    this._recognition = recognition;
    try {
      recognition.start();
    } catch {
      this._failInput('Unable to start Voice Mode. Check microphone permissions.');
    }
  }

  _armSilenceCommit() {
    this._clearSilenceTimer();
    const recognition = this._recognition;
    this._silenceTimer = setTimeout(
      () => {
        if (this._recognition !== recognition) return;
        if (this._interim) {
          // stop() asks the recognizer to flush pending words. abort() would
          // throw those away. Usually onend commits before the grace timer.
          this._silenceTimer = setTimeout(
            () => void this._commitUtterance(),
            FINALIZATION_GRACE_MS
          );
          try {
            recognition.stop();
          } catch {
            // An already-ending recognizer can still deliver a final result.
          }
          return;
        }
        void this._commitUtterance();
      },
      this._interim ? INTERIM_SILENCE_MS : SILENCE_TIMEOUT_MS
    );
  }

  _clearSilenceTimer() {
    if (this._silenceTimer) {
      clearTimeout(this._silenceTimer);
      this._silenceTimer = null;
    }
  }

  async _commitUtterance() {
    const text = `${this._finalBuffer} ${this._interim}`.trim();
    this._finalBuffer = '';
    this._interim = '';
    this._clearSilenceTimer();

    if (!this.sessionActive || this.muted || this._processing) return;
    if (text.length < MIN_TRANSCRIPT_CHARS) return;

    this.onTranscript?.({ text, interim: '', final: true });
    await this._processTurn(text);
  }

  async _processTurn(userText) {
    this._processing = true;
    this._stopRecognition();
    this._stopAudioMonitor();
    const controller = new AbortController();
    this._turn = controller;
    this._setStatus('thinking');

    let assistantText;
    try {
      if (typeof this._askFn !== 'function') {
        throw new Error('Voice Mode chat handler is not ready.');
      }

      const response = await this._askFn(userText, {
        signal: controller.signal,
        context: { mode: 'voice' },
        stream: true,
      });

      if (controller.signal.aborted) return;
      if (typeof response === 'string') {
        // Concurrency sentinel / cancelled string — do not speak as an answer.
        throw new Error(response);
      }

      assistantText = response?.answer || response?.content || response?.text || '';
      assistantText = cleanVoiceResponseText(assistantText);

      if (!assistantText) {
        assistantText = "I didn't catch a clear answer. Could you ask that again?";
      }

      this.onAssistantText?.({ text: assistantText, final: true });
      await this._speak(assistantText, controller.signal);
    } catch (error) {
      if (!controller.signal.aborted && error?.name !== 'AbortError') {
        const message = /limit reached|not ready/.test(error?.message)
          ? error.message
          : 'Voice reply interrupted. Try again or type a message.';
        this._failInput(message);
      }
    } finally {
      // An older request can settle after an interrupt or a new session.
      if (this._turn === controller) {
        this._turn = null;
        this._processing = false;
        this._cancelPlayback();
        this._ttsAbort = null;
        if (this.sessionActive && !this.muted) await this._startListening();
      }
    }
  }

  async _speak(text, signal) {
    if (signal.aborted || !this.sessionActive || this.muted) return;
    this._setStatus('speaking');

    if (
      this.ttsAvailable &&
      this.selectedVoice !== 'device' &&
      text.length <= this.maxHostedCharacters
    ) {
      try {
        await this._speakHosted(text);
        return;
      } catch (error) {
        if (signal.aborted) return;
        this._cancelPlayback();
        this.ttsAvailable = false;
        this.speechCheckedAt = Date.now();
        console.warn('Using device speech for this conversation:', error.name);
      }
    }

    if (!this.sessionActive || this.muted) return;
    if (!signal.aborted) await this._speakBrowser(text);
  }

  async _speakHosted(text) {
    this._cancelPlayback();
    this._abortTts();
    const controller = new AbortController();
    this._ttsAbort = controller;
    const timeout = AbortSignal.timeout(12000);
    const signal =
      typeof AbortSignal.any === 'function'
        ? AbortSignal.any([controller.signal, timeout])
        : controller.signal;

    const res = await fetch(buildApiUrl('/api/tts'), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'audio/mpeg,application/json',
      },
      body: JSON.stringify({
        text,
        response_format: 'mp3',
        voice: this.selectedVoice,
      }),
      signal,
    });

    if (!this.sessionActive || controller.signal.aborted) {
      throw new DOMException('Aborted', 'AbortError');
    }

    if (!res.ok || !res.headers.get('Content-Type')?.startsWith('audio/')) {
      throw new Error(`Speech unavailable (HTTP ${res.status})`);
    }
    const blob = await res.blob();
    if (!blob.size) throw new Error('Empty speech response');
    if (!this.sessionActive || controller.signal.aborted) {
      throw new DOMException('Aborted', 'AbortError');
    }

    const url = URL.createObjectURL(blob);
    this._objectUrl = url;

    const audio = new Audio(url);
    this._audioEl = audio;

    await new Promise((resolve, reject) => {
      const onAbort = () => {
        try {
          audio.pause();
        } catch {
          /* ignore */
        }
        reject(new DOMException('Aborted', 'AbortError'));
      };
      controller.signal.addEventListener('abort', onAbort, { once: true });
      audio.onended = () => resolve();
      audio.onerror = () => reject(new Error('Audio playback failed'));
      const playPromise = audio.play();
      if (playPromise?.catch) {
        playPromise.catch(reject);
      }
    });
  }

  _speakBrowser(text) {
    return new Promise(resolve => {
      if (!window.speechSynthesis || !window.SpeechSynthesisUtterance) {
        this._failInput('Audio playback is unavailable. Read the reply in chat.');
        resolve();
        return;
      }
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.rate = 1.02;
      utterance.pitch = 1;
      const voice = this.selectedDeviceVoice();
      if (voice) utterance.voice = voice;
      utterance.lang = voice?.lang || 'en-US';
      const finish = () => {
        utterance.onend = null;
        utterance.onerror = null;
        this._endSpeech = null;
        resolve();
      };
      this._endSpeech = finish;
      utterance.onend = finish;
      utterance.onerror = () => {
        finish();
        this._failInput('Could not play audio. Read the reply in chat.');
      };
      window.speechSynthesis.speak(utterance);
    });
  }

  _cancelPlayback() {
    if (this._audioEl) {
      try {
        // Assigning an empty src starts another media load and raises an
        // error after a successful reply. Drop handlers and revoke the blob.
        this._audioEl.onended = null;
        this._audioEl.onerror = null;
        this._audioEl.pause();
      } catch {
        /* ignore */
      }
      this._audioEl = null;
    }
    if (this._objectUrl) {
      URL.revokeObjectURL(this._objectUrl);
      this._objectUrl = null;
    }
    if (this._endSpeech) {
      this._endSpeech();
      window.speechSynthesis?.cancel();
    }
  }

  _stopRecognition() {
    this._clearSilenceTimer();
    clearTimeout(this._restartTimer);
    const recognition = this._recognition;
    this._recognition = null;
    if (!recognition) return;
    recognition.onstart = recognition.onend = recognition.onerror = recognition.onresult = null;
    try {
      if (recognition.abort) recognition.abort();
      else recognition.stop();
    } catch {
      // Already ended.
    }
  }

  async _startAudioMonitor() {
    this._stopAudioMonitor();
    const generation = (this._audioMonitorGen = (this._audioMonitorGen || 0) + 1);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      if (
        generation !== this._audioMonitorGen ||
        !this.sessionActive ||
        this.muted ||
        this.status !== 'listening'
      ) {
        stream.getTracks().forEach(t => t.stop());
        return;
      }
      this._mediaStream = stream;
      const ctx = new (window.AudioContext || window.webkitAudioContext)();
      this._audioCtx = ctx;
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      ctx.createMediaStreamSource(stream).connect(analyser);
      this._analyser = analyser;
      const data = new Uint8Array(analyser.frequencyBinCount);

      const tick = () => {
        if (!this._analyser) return;
        this._analyser.getByteTimeDomainData(data);
        let sum = 0;
        for (let i = 0; i < data.length; i += 1) {
          const v = (data[i] - 128) / 128;
          sum += v * v;
        }
        const rms = Math.sqrt(sum / data.length);
        this.onAudioLevel?.(Math.min(1, rms * 8));
        this._levelRaf = requestAnimationFrame(tick);
      };
      tick();
    } catch {
      if (generation === this._audioMonitorGen) this._stopAudioMonitor();
    }
  }

  _stopAudioMonitor() {
    this._audioMonitorGen = (this._audioMonitorGen || 0) + 1;
    if (this._levelRaf) {
      cancelAnimationFrame(this._levelRaf);
      this._levelRaf = 0;
    }
    if (this._mediaStream) {
      this._mediaStream.getTracks().forEach(t => t.stop());
      this._mediaStream = null;
    }
    if (this._audioCtx) {
      this._audioCtx.close().catch(() => {});
      this._audioCtx = null;
    }
    this._analyser = null;
    this.onAudioLevel?.(0);
  }

  _setStatus(status) {
    this.status = status;
    this.onStatusChange?.(status);
  }

  _emitError(error) {
    this.onError?.(error instanceof Error ? error : new Error(String(error)));
  }
}

export const voiceModeService = new VoiceModeService();
export default VoiceModeService;
