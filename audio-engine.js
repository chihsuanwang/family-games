/**
 * ============================================================================
 * 家庭遊戲平台：共用 Web Audio 聲音模組 (audio-engine.js)
 * 嚴格遵守 AGENTS.md 第三條規範：
 * - 全音檔緩衝區播放（不合成振盪音，音量完全走 GainNode 以相容 iPad）
 * - 首次點「開始」第一行同步解鎖聲音（避免 await 導致 iPad 失去觸控權限）
 * - 音效與背景音樂分開預載解碼，BGM 載入完成後自動無縫接軌循環播放
 * - 預設音量：BGM 0.4、SFX 0.8；播放語音時 BGM 自動降至 0.15
 * - BGM 與 SFX 兩個獨立開關，狀態記在 localStorage
 * - 支援頁面背景暫停／回到前景恢復（visibilitychange）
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
    this.bgmTrackGain = null;
    this.bgmPlaying = false;
    this.wantsBgm = false;
    this.currentBgmKey = 'main';
    this.activeVoices = 0;
    this._activeVoiceNodes = new Set();
    this.activeSfxCount = 0;
    this._loopSfx = new Map();     // name -> { src, gain }
    this.maxConcurrentSfx = opts.maxConcurrentSfx ?? 8;
    this.sfxMinIntervalMs = opts.sfxMinIntervalMs ?? 60;
    this._lastSfxAt = new Map();
    this.pausedSuspended = false;
    this.unlocked = false;
    this.sfxReady = false;
    this.bgmReady = false;
    this._sfxPromise = null;
    this._bgmPromise = null;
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
   * 同步解鎖（必須放在按鈕 click 處理函式的第一行，不可放在任何 await 之後！）
   * 確保 iPad Safari 在使用者手勢當下即刻拿到硬體音訊權限。
   */
  unlockSync() {
    const ctx = this._ensureContext();
    if (!ctx) return false;
    this.pausedSuspended = false;
    if (ctx.state === 'suspended') {
      try { ctx.resume(); } catch (_) {}
    }
    try {
      const silent = ctx.createBuffer(1, 1, 22050);
      const src = ctx.createBufferSource();
      src.buffer = silent;
      src.connect(ctx.destination);
      src.start(0);
    } catch (_) {}
    this.unlocked = true;
    // 背景解碼任何已抓完的快取音檔
    this._decodePendingSfx();
    this._decodePendingBgm();
    return true;
  }

  /**
   * 相容舊呼叫介面：先同步解鎖，再回傳 SFX 解碼完成的 Promise
   */
  async unlock() {
    this.unlockSync();
    if (this._sfxPromise) await this._sfxPromise;
    await this._decodePendingSfx();
    return true;
  }

  async _fetchRaw(url) {
    if (!url) return null;
    if (this.rawCache.has(url)) return this.rawCache.get(url);
    try {
      const resp = await fetch(url);
      if (!resp.ok) return null;
      const buf = await resp.arrayBuffer();
      this.rawCache.set(url, buf);
      return buf;
    } catch (_) {
      return null;
    }
  }

  async _decodeKey(key, url) {
    if (!this.ctx || this.bufferCache.has(key)) return;
    const raw = this.rawCache.get(url);
    if (!raw) return;
    try {
      const decoded = await this.ctx.decodeAudioData(raw.slice(0));
      this.bufferCache.set(key, decoded);
    } catch (_) {}
  }

  async _decodePendingSfx() {
    if (!this.ctx) return;
    const jobs = [];
    for (const [k, url] of Object.entries(this.manifest.sfx)) {
      jobs.push(this._decodeKey(`sfx:${k}`, url));
    }
    for (const [k, url] of Object.entries(this.manifest.voice)) {
      jobs.push(this._decodeKey(`voice:${k}`, url));
    }
    await Promise.all(jobs);
    if (Object.keys(this.manifest.sfx).every((k) => this.bufferCache.has(`sfx:${k}`))) {
      this.sfxReady = true;
    }
  }

  _getBgmEntries() {
    if (!this.manifest.bgm) return [];
    if (typeof this.manifest.bgm === 'string') {
      return [['main', this.manifest.bgm]];
    }
    return Object.entries(this.manifest.bgm);
  }

  async _decodePendingBgm() {
    if (!this.ctx) return;
    const entries = this._getBgmEntries();
    if (entries.length === 0) return;
    await Promise.all(entries.map(([k, url]) => this._decodeKey(`bgm:${k}`, url)));
    if (this.bufferCache.has(`bgm:${this.currentBgmKey}`) || this.bufferCache.has(`bgm:${entries[0][0]}`)) {
      this.bgmReady = true;
      if (this.wantsBgm && this.bgmEnabled && !this.bgmPlaying) {
        this.startBgm(this.currentBgmKey);
      }
    }
  }

  /**
   * 預載全部音檔：SFX 與 BGM 分開追蹤，讓小體積 SFX 毫秒級就緒，BGM 好了自動接上播放！
   * manifest.bgm 支援單一字串 URL 或多首命名物件（例如 { main: '...', boss: '...' }）。
   */
  preload(manifest = {}) {
    this.manifest = {
      bgm: manifest.bgm || null,
      sfx: { ...(manifest.sfx || {}) },
      voice: { ...(manifest.voice || {}) }
    };

    const bgmEntries = this._getBgmEntries();
    if (bgmEntries.length > 0 && !bgmEntries.some(([k]) => k === this.currentBgmKey)) {
      this.currentBgmKey = bgmEntries[0][0];
    }

    const sfxEntries = [
      ...Object.entries(this.manifest.sfx).map(([k, url]) => [`sfx:${k}`, url]),
      ...Object.entries(this.manifest.voice).map(([k, url]) => [`voice:${k}`, url])
    ];

    this._sfxPromise = Promise.all(
      sfxEntries.map(async ([key, url]) => {
        await this._fetchRaw(url);
        if (this.ctx) await this._decodeKey(key, url);
      })
    ).then(() => {
      if (this.ctx) this.sfxReady = true;
    });

    if (bgmEntries.length > 0) {
      this._bgmPromise = Promise.all(
        bgmEntries.map(async ([k, url]) => {
          await this._fetchRaw(url);
          if (this.ctx) await this._decodeKey(`bgm:${k}`, url);
        })
      ).then(async () => {
        if (this.ctx) await this._decodePendingBgm();
      });
    } else {
      this._bgmPromise = Promise.resolve();
    }

    return Promise.all([this._sfxPromise, this._bgmPromise]);
  }

  /**
   * 等待短音效全數抓取並解碼完成（不含 BGM，讓遊戲秒開不卡頓）
   */
  async waitForSfxReady() {
    if (this._sfxPromise) await this._sfxPromise;
    if (this.ctx) await this._decodePendingSfx();
    return this.sfxReady;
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
   * 以解碼後的 AudioBuffer 無縫循環播放背景音樂；可指定曲目 key（預設維持目前曲目）
   */
  startBgm(trackKey = null, volumeScale = 1.0) {
    if (trackKey) this.currentBgmKey = trackKey;
    this.wantsBgm = true;
    if (!this.ctx) return;
    if (this.bgmPlaying && this._playingBgmKey === this.currentBgmKey) {
      if (this.bgmTrackGain) {
        const now = this.ctx.currentTime;
        this.bgmTrackGain.gain.cancelScheduledValues(now);
        this.bgmTrackGain.gain.setValueAtTime(this.bgmTrackGain.gain.value, now);
        this.bgmTrackGain.gain.linearRampToValueAtTime(volumeScale, now + 0.35);
      }
      return;
    }
    const buf = this.bufferCache.get(`bgm:${this.currentBgmKey}`);
    if (!buf) return;
    if (this.bgmSource) {
      try { this.bgmSource.stop(); } catch (_) {}
      try { this.bgmSource.disconnect(); } catch (_) {}
      this.bgmSource = null;
    }
    if (this.bgmTrackGain) {
      try { this.bgmTrackGain.disconnect(); } catch (_) {}
      this.bgmTrackGain = null;
    }
    const trGain = this.ctx.createGain();
    trGain.gain.setValueAtTime(volumeScale, this.ctx.currentTime);
    trGain.connect(this.bgmGain);
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    src.connect(trGain);
    src.start(0);
    this.bgmSource = src;
    this.bgmTrackGain = trGain;
    this._playingBgmKey = this.currentBgmKey;
    this.bgmPlaying = true;
    this._updateBgmGain(0.22);
  }

  /**
   * 真正交叉淡入淡出切換背景音樂（例如白天 <-> 夜晚 3 秒平滑過渡）
   */
  crossfadeBgm(trackKey, durationSec = 3.0, volumeScale = 1.0) {
    if (!trackKey) return;
    this.currentBgmKey = trackKey;
    this.wantsBgm = true;
    if (!this.ctx) return;
    const buf = this.bufferCache.get(`bgm:${trackKey}`);
    if (!buf) return;
    if (this.bgmPlaying && this._playingBgmKey === trackKey) {
      if (this.bgmTrackGain) {
        const now = this.ctx.currentTime;
        this.bgmTrackGain.gain.cancelScheduledValues(now);
        this.bgmTrackGain.gain.setValueAtTime(this.bgmTrackGain.gain.value, now);
        this.bgmTrackGain.gain.linearRampToValueAtTime(volumeScale, now + Math.min(1.0, durationSec));
      }
      return;
    }

    const now = this.ctx.currentTime;
    const dur = Math.max(0.15, durationSec);

    // Fade out outgoing track cleanly
    if (this.bgmSource && this.bgmTrackGain) {
      const oldSrc = this.bgmSource;
      const oldGain = this.bgmTrackGain;
      oldGain.gain.cancelScheduledValues(now);
      oldGain.gain.setValueAtTime(oldGain.gain.value, now);
      oldGain.gain.linearRampToValueAtTime(0.0001, now + dur);
      setTimeout(() => {
        try { oldSrc.stop(); } catch (_) {}
        try { oldSrc.disconnect(); } catch (_) {}
        try { oldGain.disconnect(); } catch (_) {}
      }, Math.round(dur * 1000) + 120);
    } else if (this.bgmSource) {
      try { this.bgmSource.stop(); } catch (_) {}
      try { this.bgmSource.disconnect(); } catch (_) {}
    }

    // Fade in incoming track simultaneously
    const newGain = this.ctx.createGain();
    newGain.gain.setValueAtTime(0.0001, now);
    newGain.gain.linearRampToValueAtTime(volumeScale, now + dur);
    newGain.connect(this.bgmGain);

    const newSrc = this.ctx.createBufferSource();
    newSrc.buffer = buf;
    newSrc.loop = true;
    newSrc.connect(newGain);
    newSrc.start(0);

    this.bgmSource = newSrc;
    this.bgmTrackGain = newGain;
    this._playingBgmKey = trackKey;
    this.bgmPlaying = true;
    this._updateBgmGain(0.2);
  }

  /**
   * 切換背景音樂曲目（例如一般波次 <-> 魔王波次），淡出再切換確保平順
   */
  switchBgm(trackKey) {
    if (!trackKey || this.currentBgmKey === trackKey) return;
    this.currentBgmKey = trackKey;
    if (!this.wantsBgm || !this.ctx) return;
    if (this.bgmSource) {
      try { this.bgmSource.stop(); } catch (_) {}
      try { this.bgmSource.disconnect(); } catch (_) {}
      this.bgmSource = null;
      this.bgmPlaying = false;
      this._playingBgmKey = null;
    }
    if (this.bgmGain && this.bgmEnabled) {
      this.bgmGain.gain.setValueAtTime(0.001, this.ctx.currentTime);
    }
    this.startBgm(trackKey);
  }

  stopBgm() {
    this.wantsBgm = false;
    if (this.bgmSource) {
      try { this.bgmSource.stop(); } catch (_) {}
      try { this.bgmSource.disconnect(); } catch (_) {}
      this.bgmSource = null;
    }
    if (this.bgmTrackGain) {
      try { this.bgmTrackGain.disconnect(); } catch (_) {}
      this.bgmTrackGain = null;
    }
    this.bgmPlaying = false;
    this._playingBgmKey = null;
  }

  /**
   * 循環短音效（例如蠟筆在紙上滑動的沙沙聲：手指動才播、停手即靜音）
   */
  startLoopSfx(name, gainVal = 0.75) {
    if (!this.sfxEnabled || !this.ctx || !this.sfxGain || this.pausedSuspended) return;
    const buf = this.bufferCache.get(`sfx:${name}`);
    if (!buf) return;
    const existing = this._loopSfx.get(name);
    const now = this.ctx.currentTime;
    if (existing) {
      existing.gain.gain.cancelScheduledValues(now);
      existing.gain.gain.setValueAtTime(existing.gain.gain.value, now);
      existing.gain.gain.linearRampToValueAtTime(gainVal, now + 0.04);
      return;
    }
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(gainVal, now + 0.05);
    g.connect(this.sfxGain);
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    src.connect(g);
    src.start(0);
    this._loopSfx.set(name, { src, gain: g });
  }

  stopLoopSfx(name) {
    const item = this._loopSfx.get(name);
    if (!item || !this.ctx) return;
    this._loopSfx.delete(name);
    const now = this.ctx.currentTime;
    item.gain.gain.cancelScheduledValues(now);
    item.gain.gain.setValueAtTime(item.gain.gain.value, now);
    item.gain.gain.linearRampToValueAtTime(0.0001, now + 0.06);
    setTimeout(() => {
      try { item.src.stop(); } catch (_) {}
      try { item.src.disconnect(); } catch (_) {}
      try { item.gain.disconnect(); } catch (_) {}
    }, 80);
  }

  /**
   * 頁面切到背景或遊戲暫停時暫停音訊上下文（不會被暫停畫面中的點擊重新喚醒）
   */
  suspendForBackground() {
    this.pausedSuspended = true;
    if (this.ctx && this.ctx.state === 'running') {
      try { this.ctx.suspend(); } catch (_) {}
    }
  }

  /**
   * 回到頁面（visibilitychange）或結束暫停時恢復 AudioContext 與背景音樂
   */
  async resumeFromBackground() {
    this.pausedSuspended = false;
    if (!this.ctx) return;
    if (this.ctx.state === 'suspended') {
      try { await this.ctx.resume(); } catch (_) {}
    }
    if (this.wantsBgm && this.bgmEnabled) {
      if (!this.bgmPlaying) this.startBgm();
      else this._updateBgmGain(0.15);
    }
  }

  playSfx(name, opts = {}) {
    if (!this.sfxEnabled || !this.ctx || !this.sfxGain) return;
    // 暫停狀態下不可把已暫停的音訊重新喚醒
    if (this.pausedSuspended || this.ctx.state === 'suspended') {
      if (this.pausedSuspended) return;
      try { this.ctx.resume(); } catch (_) {}
    }
    // 同一種音效 0.06 秒內只播一次；全部同時播放上限 8 個
    const nowMs = performance.now();
    const lastAt = this._lastSfxAt.get(name) || 0;
    if (nowMs - lastAt < this.sfxMinIntervalMs) return;
    if (this.activeSfxCount >= this.maxConcurrentSfx) return;

    const buf = this.bufferCache.get(`sfx:${name}`);
    if (!buf) return;
    this._lastSfxAt.set(name, nowMs);
    this.activeSfxCount += 1;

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
    src.onended = () => {
      this.activeSfxCount = Math.max(0, this.activeSfxCount - 1);
    };
    src.start(0);
  }

  /**
   * 淡出並停止目前正在播放的所有語音（預設 0.15 秒淡出，避免兩句語音重疊）
   */
  stopVoices(fadeSec = 0.15) {
    if (!this.ctx || !this._activeVoiceNodes.size) return;
    const now = this.ctx.currentTime;
    const dur = Math.max(0.02, fadeSec);
    const entries = [...this._activeVoiceNodes];
    this._activeVoiceNodes.clear();
    entries.forEach((entry) => {
      if (entry.stopped) return;
      entry.stopped = true;
      this.activeVoices = Math.max(0, this.activeVoices - 1);
      try {
        entry.gain.gain.cancelScheduledValues(now);
        entry.gain.gain.setValueAtTime(entry.gain.gain.value, now);
        entry.gain.gain.linearRampToValueAtTime(0.0001, now + dur);
      } catch (_) {}
      setTimeout(() => {
        try { entry.src.stop(); } catch (_) {}
        try { entry.src.disconnect(); } catch (_) {}
        try { entry.gain.disconnect(); } catch (_) {}
      }, Math.round(dur * 1000) + 30);
    });
    this._updateBgmGain(0.2);
  }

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

    const vGain = this.ctx.createGain();
    vGain.gain.setValueAtTime(1.0, this.ctx.currentTime);
    vGain.connect(this.voiceGain);

    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.connect(vGain);

    const entry = { src, gain: vGain, stopped: false };
    this._activeVoiceNodes.add(entry);

    src.onended = () => {
      if (entry.stopped) return;
      entry.stopped = true;
      this._activeVoiceNodes.delete(entry);
      try { vGain.disconnect(); } catch (_) {}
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
    if (this.bgmEnabled && this.unlocked && this.wantsBgm && !this.bgmPlaying) {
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
