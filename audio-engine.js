/**
 * ============================================================================
 * 家庭遊戲平台：共用 Web Audio 聲音模組 (audio-engine.js)
 * 嚴格遵守 AGENTS.md 第三條規範：
 * - 全音檔緩衝區播放（不合成振盪音，音量完全走 GainNode 以相容 iPad）
 * - 全部透過 Web Audio GainNode 控制音量
 * - 首次點「開始」解鎖聲音；進遊戲前預載並解碼所有音效
 * - 背景音樂以解碼後的 AudioBuffer 無縫循環播放
 * - 預設音量：BGM 0.4、SFX 0.8；播放語音時 BGM 自動降至 0.15
 * - BGM 與 SFX 兩個獨立開關，狀態記在 localStorage
 * ============================================================================
 */

const AUDIO_PREFS_KEY = 'family_games_audio_prefs_v1';

const DEFAULT_BGM_VOL = 0.4;
const DEFAULT_SFX_VOL = 0.8;
const DUCKED_BGM_VOL = 0.15;

export class FamilyAudioEngine {
  constructor(opts = {}) {
    this.bgmVol = opts.bgmVolume ?? DEFAULT_BGM_VOL;
    this.sfxVol = opts.sfxVolume ?? DEFAULT_SFX_VOL;
    this.duckVol = opts.duckVolume ?? DUCKED_BGM_VOL;

    const saved = this._loadPrefs();
    this.bgmEnabled = saved.bgmEnabled;
    this.sfxEnabled = saved.sfxEnabled;

    this.ctx = null;
    this.bgmGain = null;
    this.sfxGain = null;
    this.voiceGain = null;

    this.rawCache = new Map();     // url -> ArrayBuffer
    this.bufferCache = new Map();  // key -> AudioBuffer
    this.manifest = { bgm: null, sfx: {}, voice: {} };

    this.bgmSource = null;
    this.bgmPlaying = false;
    this.activeVoices = 0;
    this.unlocked = false;
    this.preloaded = false;
  }

  _loadPrefs() {
    try {
      const raw = localStorage.getItem(AUDIO_PREFS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        return {
          bgmEnabled: parsed.bgmEnabled !== false,
          sfxEnabled: parsed.sfxEnabled !== false
        };
      }
    } catch (_) {}
    return { bgmEnabled: true, sfxEnabled: true };
  }

  _savePrefs() {
    try {
      localStorage.setItem(
        AUDIO_PREFS_KEY,
        JSON.stringify({ bgmEnabled: this.bgmEnabled, sfxEnabled: this.sfxEnabled })
      );
    } catch (_) {}
  }

  _ensureContext() {
    if (this.ctx) return this.ctx;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    this.ctx = new AC();

    this.bgmGain = this.ctx.createGain();
    this.sfxGain = this.ctx.createGain();
    this.voiceGain = this.ctx.createGain();

    this.bgmGain.gain.value = this.bgmEnabled ? this.bgmVol : 0;
    this.sfxGain.gain.value = this.sfxEnabled ? this.sfxVol : 0;
    this.voiceGain.gain.value = 1.0;

    this.bgmGain.connect(this.ctx.destination);
    this.sfxGain.connect(this.ctx.destination);
    this.voiceGain.connect(this.ctx.destination);
    return this.ctx;
  }

  /**
   * 第一次點擊「開始」時呼叫：解鎖 iOS Safari / iPadOS Web Audio
   */
  async unlock() {
    const ctx = this._ensureContext();
    if (!ctx) return false;
    if (ctx.state === 'suspended') {
      try { await ctx.resume(); } catch (_) {}
    }
    // 以 1 sample 無聲緩衝區喚醒 iOS Web Audio 硬體輸出
    try {
      const silent = ctx.createBuffer(1, 1, 22050);
      const src = ctx.createBufferSource();
      src.buffer = silent;
      src.connect(ctx.destination);
      src.start(0);
    } catch (_) {}
    this.unlocked = true;
    await this._decodePendingManifest();
    return true;
  }

  /**
   * 預先抓取並解碼全部 BGM、SFX 與語音檔（可在進遊戲前先抓好 ArrayBuffer，解鎖後立刻解碼）
   */
  async preload(manifest = {}) {
    this.manifest = {
      bgm: manifest.bgm || null,
      sfx: { ...(manifest.sfx || {}) },
      voice: { ...(manifest.voice || {}) }
    };

    const entries = [];
    if (this.manifest.bgm) entries.push(['bgm', this.manifest.bgm]);
    for (const [k, url] of Object.entries(this.manifest.sfx)) {
      entries.push([`sfx:${k}`, url]);
    }
    for (const [k, url] of Object.entries(this.manifest.voice)) {
      entries.push([`voice:${k}`, url]);
    }

    await Promise.all(entries.map(async ([key, url]) => {
      if (!url || this.bufferCache.has(key)) return;
      try {
        if (!this.rawCache.has(url)) {
          const resp = await fetch(url);
          if (!resp.ok) return;
          this.rawCache.set(url, await resp.arrayBuffer());
        }
        if (this.ctx) {
          await this._decodeKey(key, url);
        }
      } catch (_) {}
    }));

    if (this.ctx) {
      this.preloaded = true;
    }
  }

  async _decodeKey(key, url) {
    if (!this.ctx || this.bufferCache.has(key)) return;
    const raw = this.rawCache.get(url);
    if (!raw) return;
    try {
      // slice(0) 避免 decodeAudioData 消耗原 ArrayBuffer
      const decoded = await this.ctx.decodeAudioData(raw.slice(0));
      this.bufferCache.set(key, decoded);
    } catch (_) {}
  }

  async _decodePendingManifest() {
    if (!this.ctx) return;
    const jobs = [];
    if (this.manifest.bgm) jobs.push(this._decodeKey('bgm', this.manifest.bgm));
    for (const [k, url] of Object.entries(this.manifest.sfx)) {
      jobs.push(this._decodeKey(`sfx:${k}`, url));
    }
    for (const [k, url] of Object.entries(this.manifest.voice)) {
      jobs.push(this._decodeKey(`voice:${k}`, url));
    }
    await Promise.all(jobs);
    this.preloaded = true;
  }

  _updateBgmGain(rampSec = 0.12) {
    if (!this.ctx || !this.bgmGain) return;
    const target = !this.bgmEnabled
      ? 0
      : (this.activeVoices > 0 ? this.duckVol : this.bgmVol);
    const now = this.ctx.currentTime;
    this.bgmGain.gain.cancelScheduledValues(now);
    this.bgmGain.gain.setValueAtTime(this.bgmGain.gain.value, now);
    this.bgmGain.gain.linearRampToValueAtTime(target, now + rampSec);
  }

  _updateSfxGain() {
    if (!this.ctx || !this.sfxGain) return;
    const target = this.sfxEnabled ? this.sfxVol : 0;
    this.sfxGain.gain.setValueAtTime(target, this.ctx.currentTime);
  }

  /**
   * 以解碼後的 AudioBuffer 無縫循環播放背景音樂
   */
  startBgm() {
    if (!this.ctx || this.bgmPlaying) return;
    const buf = this.bufferCache.get('bgm');
    if (!buf) return;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    src.connect(this.bgmGain);
    src.start(0);
    this.bgmSource = src;
    this.bgmPlaying = true;
    this._updateBgmGain(0.18);
  }

  stopBgm() {
    if (this.bgmSource) {
      try { this.bgmSource.stop(); } catch (_) {}
      try { this.bgmSource.disconnect(); } catch (_) {}
      this.bgmSource = null;
    }
    this.bgmPlaying = false;
  }

  /**
   * 播放短音效（全部走 GainNode；支援微幅音高變化讓連續合成更生動）
   */
  playSfx(name, opts = {}) {
    if (!this.sfxEnabled || !this.ctx || !this.sfxGain) return;
    const buf = this.bufferCache.get(`sfx:${name}`);
    if (!buf) return;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    if (opts.rate && Number.isFinite(opts.rate)) {
      src.playbackRate.value = Math.max(0.5, Math.min(2.0, opts.rate));
    }
    if (opts.gain !== undefined && opts.gain !== 1) {
      const localGain = this.ctx.createGain();
      localGain.gain.value = Math.max(0, Math.min(1.5, opts.gain));
      src.connect(localGain);
      localGain.connect(this.sfxGain);
    } else {
      src.connect(this.sfxGain);
    }
    src.start(0);
  }

  /**
   * 播放家人錄製語音檔：播放期間自動將 BGM 音量降至 0.15，播完平滑恢復至 0.4
   */
  playVoice(name, onEnded = null) {
    if (!this.ctx || !this.voiceGain) {
      if (onEnded) onEnded();
      return;
    }
    const buf = this.bufferCache.get(`voice:${name}`);
    if (!buf) {
      if (onEnded) onEnded();
      return;
    }
    this.activeVoices += 1;
    this._updateBgmGain(0.15);

    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.connect(this.voiceGain);
    src.onended = () => {
      this.activeVoices = Math.max(0, this.activeVoices - 1);
      this._updateBgmGain(0.25);
      if (onEnded) onEnded();
    };
    src.start(0);
  }

  setBgmEnabled(enabled) {
    this.bgmEnabled = !!enabled;
    this._savePrefs();
    this._updateBgmGain(0.1);
    if (this.bgmEnabled && this.unlocked && !this.bgmPlaying) {
      this.startBgm();
    }
  }

  setSfxEnabled(enabled) {
    this.sfxEnabled = !!enabled;
    this._savePrefs();
    this._updateSfxGain();
  }

  toggleBgm() {
    this.setBgmEnabled(!this.bgmEnabled);
    return this.bgmEnabled;
  }

  toggleSfx() {
    this.setSfxEnabled(!this.sfxEnabled);
    return this.sfxEnabled;
  }
}
