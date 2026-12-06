/* Procedural audio: all music and sound effects are synthesized with WebAudio. */
const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);
const MINOR = [0, 2, 3, 5, 7, 8, 10];
const MAJOR = [0, 2, 4, 5, 7, 9, 11];
const deg = (scale, d) => scale[((d % 7) + 7) % 7] + 12 * Math.floor(d / 7);

/* ------------------------------- tracks ---------------------------------- */
const TRACKS = {
  quantum: {
    bpm: 132, root: 57, scale: MINOR, // A minor
    prog: [0, 5, 2, 6], // i VI III VII
    sections: [
      { bars: 4, kick: 1, snare: 1, hat: 1, bass: 1, arp: 1, lead: 0, pad: 0 },
      { bars: 8, kick: 1, snare: 1, hat: 2, bass: 1, arp: 1, lead: 1, pad: 1 },
      { bars: 4, kick: 0, snare: 0, hat: 1, bass: 0, arp: 1, lead: 0, pad: 1, riser: 1 },
      { bars: 8, kick: 1, snare: 1, hat: 2, bass: 1, arp: 1, lead: 2, pad: 1 },
    ],
    kick: 'x...x...x...x...', snare: '....x.......x..x', hat: '..x...x...x...x.', hat2: 'xxxxxxxxxxxxxxxx',
    bass: 'x.xxx.xxx.xxx.xx', arpRate: 1,
    melody: [[0, 4, 2], [2, 4, 1], [3, 2, 2], [6, 4, 2], [8, 7, 4], [12, 6, 2], [14, 4, 2],
      [16, 5, 3], [19, 4, 3], [22, 2, 2], [24, 0, 4], [28, 2, 4],
      [32, 2, 2], [34, 2, 1], [35, 4, 2], [38, 6, 2], [40, 7, 3], [43, 9, 3], [46, 7, 2],
      [48, 8, 4], [52, 6, 2], [54, 4, 2], [56, 6, 6], [62, 4, 2]],
    leadWave: 'sawtooth', arpWave: 'square', style: 'synth',
  },
  castle: {
    bpm: 146, root: 62, scale: MAJOR, // D major
    prog: [0, 3, 4, 0, 5, 3, 4, 0],
    sections: [
      { bars: 8, kick: 1, snare: 1, hat: 1, bass: 1, arp: 1, lead: 1, pad: 0 },
      { bars: 8, kick: 1, snare: 1, hat: 2, bass: 1, arp: 1, lead: 2, pad: 1 },
      { bars: 4, kick: 1, snare: 0, hat: 1, bass: 1, arp: 1, lead: 0, pad: 1 },
    ],
    kick: 'x.......x.......', snare: '....x.......x...', hat: '..x...x...x...x.', hat2: 'x.xxx.xxx.xxx.xx',
    bass: 'x...x...x...x...', arpRate: 2,
    melody: [[0, 4, 2], [2, 2, 2], [4, 0, 2], [6, 2, 2], [8, 4, 2], [10, 4, 2], [12, 4, 4],
      [16, 3, 2], [18, 3, 2], [20, 3, 4], [24, 4, 2], [26, 6, 2], [28, 6, 4],
      [32, 4, 2], [34, 2, 2], [36, 0, 2], [38, 2, 2], [40, 4, 2], [42, 4, 2], [44, 5, 2], [46, 4, 2],
      [48, 3, 2], [50, 3, 2], [52, 4, 2], [54, 3, 2], [56, 2, 6], [62, 1, 2]],
    leadWave: 'triangle', arpWave: 'triangle', style: 'folk',
  },
  race: {
    bpm: 150, root: 52, scale: MINOR, // E minor, driving
    prog: [0, 5, 3, 6],
    sections: [
      { bars: 4, kick: 1, snare: 0, hat: 2, bass: 1, arp: 1, lead: 0, pad: 0 },
      { bars: 8, kick: 1, snare: 1, hat: 2, bass: 1, arp: 1, lead: 1, pad: 1 },
      { bars: 4, kick: 1, snare: 1, hat: 1, bass: 1, arp: 1, lead: 0, pad: 1, riser: 1 },
      { bars: 8, kick: 1, snare: 1, hat: 2, bass: 1, arp: 1, lead: 2, pad: 1 },
    ],
    kick: 'x...x...x...x...', snare: '....x.......x...', hat: '..x...x...x...x.', hat2: 'xxxxxxxxxxxxxxxx',
    bass: 'xxxxxxxxxxxxxxxx', arpRate: 1,
    melody: [[0, 7, 3], [3, 6, 1], [4, 4, 4], [8, 2, 2], [10, 4, 2], [12, 6, 4],
      [16, 7, 3], [19, 9, 1], [20, 7, 4], [24, 6, 2], [26, 4, 2], [28, 2, 4],
      [32, 4, 3], [35, 6, 1], [36, 7, 4], [40, 9, 2], [42, 11, 2], [44, 9, 4],
      [48, 7, 3], [51, 6, 1], [52, 4, 6], [58, 2, 2], [60, 4, 4]],
    leadWave: 'square', arpWave: 'sawtooth', style: 'synth',
  },
  menu: {
    bpm: 100, root: 53, scale: MAJOR, // F major
    prog: [0, 2, 5, 4],
    sections: [
      { bars: 4, kick: 0, snare: 0, hat: 1, bass: 1, arp: 1, lead: 0, pad: 1 },
      { bars: 8, kick: 1, snare: 1, hat: 1, bass: 1, arp: 1, lead: 1, pad: 1 },
    ],
    kick: 'x.........x.....', snare: '....x.......x...', hat: '..x...x...x...x.', hat2: '..x...x...x...x.',
    bass: 'x.....x...x.....', arpRate: 2,
    melody: [[0, 7, 6], [6, 9, 2], [8, 8, 8], [16, 6, 6], [22, 7, 2], [24, 4, 8],
      [32, 5, 6], [38, 4, 2], [40, 2, 8], [48, 4, 6], [54, 6, 2], [56, 7, 8]],
    leadWave: 'sine', arpWave: 'sine', style: 'chill',
  },
};

export class Audio {
  constructor() {
    this.ctx = null;
    this.musicVol = +(localStorage.getItem('qb_music') ?? 0.6);
    this.sfxVol = +(localStorage.getItem('qb_sfx') ?? 0.8);
    this.track = null;
    this.wantTrack = null;
  }

  unlock() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = (this.ctx = new AC({ latencyHint: 'interactive' }));
    this.comp = ctx.createDynamicsCompressor();
    this.comp.threshold.value = -14; this.comp.ratio.value = 4; this.comp.attack.value = 0.003; this.comp.release.value = 0.2;
    this.master = ctx.createGain(); this.master.gain.value = 0.9;
    this.master.connect(this.comp); this.comp.connect(ctx.destination);
    this.music = ctx.createGain(); this.music.gain.value = this.musicVol * 0.55; this.music.connect(this.master);
    this.sfx = ctx.createGain(); this.sfx.gain.value = this.sfxVol; this.sfx.connect(this.master);
    // simple echo for music
    this.delay = ctx.createDelay(1); this.delayFb = ctx.createGain(); this.delayWet = ctx.createGain();
    this.delayFb.gain.value = 0.3; this.delayWet.gain.value = 0.22;
    this.delay.connect(this.delayFb); this.delayFb.connect(this.delay); this.delay.connect(this.delayWet); this.delayWet.connect(this.music);
    const len = ctx.sampleRate * 1.5;
    this.noise = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    this._timer = setInterval(() => this._tick(), 25);
    if (this.wantTrack) this.play(this.wantTrack);
  }

  setMusicVol(v) { this.musicVol = v; localStorage.setItem('qb_music', v); if (this.music) this.music.gain.value = v * 0.55; }
  setSfxVol(v) { this.sfxVol = v; localStorage.setItem('qb_sfx', v); if (this.sfx) this.sfx.gain.value = v; }
  suspend() { this.ctx?.suspend(); }
  resume() { this.ctx?.resume(); }

  /* --------------------------- music engine ------------------------------ */
  play(name) {
    this.wantTrack = name;
    if (!this.ctx) return;
    if (this.track && this.track.name === name) return;
    const T = TRACKS[name];
    if (!T) { this.track = null; return; }
    const now = this.ctx.currentTime;
    this.music.gain.cancelScheduledValues(now);
    this.music.gain.setValueAtTime(0, now);
    this.music.gain.linearRampToValueAtTime(this.musicVol * 0.55, now + 0.6);
    this.track = { name, T, step: 0, next: now + 0.08, spb: 60 / T.bpm / 4 };
    this.delay.delayTime.value = (60 / T.bpm) * 0.75;
  }
  stopMusic(fade = 0.5) {
    this.wantTrack = null;
    if (!this.ctx || !this.track) return;
    const now = this.ctx.currentTime;
    this.music.gain.cancelScheduledValues(now);
    this.music.gain.setValueAtTime(this.music.gain.value, now);
    this.music.gain.linearRampToValueAtTime(0, now + fade);
    const tr = this.track;
    setTimeout(() => { if (this.track === tr) this.track = null; }, fade * 1000);
  }
  duck(amount = 0.35, time = 1.2) {
    if (!this.ctx) return;
    const g = this.music.gain, now = this.ctx.currentTime, v = this.musicVol * 0.55;
    g.cancelScheduledValues(now); g.setValueAtTime(v * amount, now); g.linearRampToValueAtTime(v, now + time);
  }

  _tick() {
    const tr = this.track;
    if (!tr || this.ctx.state !== 'running') return;
    while (tr.next < this.ctx.currentTime + 0.12) {
      this._step(tr, tr.step, tr.next);
      tr.step++;
      tr.next += tr.spb;
    }
  }

  _section(T, bar) {
    const total = T.sections.reduce((a, s) => a + s.bars, 0);
    let b = bar % total;
    for (const s of T.sections) { if (b < s.bars) return [s, b]; b -= s.bars; }
    return [T.sections[0], 0];
  }

  _step(tr, step, t) {
    const T = tr.T, s16 = step % 16, bar = Math.floor(step / 16);
    const [sec, secBar] = this._section(T, bar);
    const chordDeg = T.prog[bar % T.prog.length];
    const chord = [0, 2, 4].map((k) => T.root + deg(T.scale, chordDeg + k));
    const out = this.music;
    const swing = T.style === 'folk' && s16 % 2 ? tr.spb * 0.12 : 0;
    t += swing;
    if (sec.kick && T.kick[s16] === 'x') this.kick(t, out, T.style === 'folk' ? 0.7 : 1);
    if (sec.snare && T.snare[s16] === 'x') T.style === 'folk' ? this.clap(t, out, 0.5) : this.snare(t, out, 0.55);
    const hp = sec.hat === 2 ? T.hat2 : T.hat;
    if (sec.hat && hp[s16] === 'x') this.hat(t, out, T.style === 'folk' ? 0.22 : s16 % 4 === 2 ? 0.2 : 0.11, T.style === 'folk');
    if (sec.bass && T.bass[s16] === 'x') {
      const n = chord[0] - 24 + (T.style === 'folk' && s16 % 8 === 4 ? 7 : 0);
      this.bass(t, out, n, tr.spb * (T.style === 'synth' ? 1.6 : 3.5), T.style);
    }
    if (sec.arp && s16 % T.arpRate === 0) {
      const idx = (s16 / T.arpRate) % 4;
      const notes = [chord[0], chord[1], chord[2], chord[1] + 12];
      if (T.style === 'folk') {
        if (s16 % 4 === 2) for (const n of chord) this.pluck(t, out, n, 0.08);
      } else {
        this.pluck(t, out, notes[idx] + (T.style === 'chill' ? 12 : 12), T.style === 'chill' ? 0.07 : 0.06, T.arpWave);
      }
    }
    if (sec.pad && s16 === 0) for (const n of chord) this.pad(t, out, n, tr.spb * 16, T.style);
    if (sec.riser && s16 === 0 && secBar === 3) this.riser(t, out, tr.spb * 16);
    if (sec.lead) {
      const ms = (bar % 4) * 16 + s16;
      for (const [st, d, len] of T.melody) {
        if (st === ms) this.lead(t, out, T.root + 12 + deg(T.scale, d) + (sec.lead === 2 && T.style !== 'folk' ? 12 : 0), len * tr.spb, T);
      }
    }
  }

  /* ---------------------------- instruments ------------------------------ */
  env(g, t, a, peak, d, sus = 0.0001) {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + a);
    g.gain.exponentialRampToValueAtTime(Math.max(sus, 0.0001), t + a + d);
  }
  osc(type, f, t, dur, out, gain = 0.2, a = 0.005, detune = 0) {
    const c = this.ctx, o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.setValueAtTime(f, t); o.detune.value = detune;
    this.env(g, t, a, gain, dur);
    o.connect(g); g.connect(out);
    o.start(t); o.stop(t + a + dur + 0.05);
    return { o, g };
  }
  noiseSrc(t, dur, out, gain, filterType = 'highpass', freq = 5000, q = 1) {
    const c = this.ctx, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    s.buffer = this.noise; f.type = filterType; f.frequency.setValueAtTime(freq, t); f.Q.value = q;
    this.env(g, t, 0.002, gain, dur);
    s.connect(f); f.connect(g); g.connect(out);
    s.start(t, Math.random()); s.stop(t + dur + 0.05);
    return { s, f, g };
  }
  kick(t, out, v = 1) {
    const c = this.ctx, o = c.createOscillator(), g = c.createGain();
    o.frequency.setValueAtTime(150, t); o.frequency.exponentialRampToValueAtTime(42, t + 0.12);
    this.env(g, t, 0.002, 0.9 * v, 0.3);
    o.connect(g); g.connect(out); o.start(t); o.stop(t + 0.35);
  }
  snare(t, out, v = 0.5) {
    this.noiseSrc(t, 0.16, out, v * 0.7, 'bandpass', 2200, 0.8);
    this.osc('triangle', 190, t, 0.1, out, v * 0.5);
  }
  clap(t, out, v = 0.5) {
    for (let i = 0; i < 3; i++) this.noiseSrc(t + i * 0.012, 0.08, out, v * 0.5, 'bandpass', 1500, 1.2);
  }
  hat(t, out, v = 0.12, jingle = false) {
    this.noiseSrc(t, jingle ? 0.09 : 0.04, out, v, 'highpass', jingle ? 6000 : 8000);
  }
  bass(t, out, n, dur, style) {
    const c = this.ctx, o = c.createOscillator(), f = c.createBiquadFilter(), g = c.createGain();
    o.type = style === 'synth' ? 'sawtooth' : 'triangle';
    o.frequency.value = mtof(n);
    f.type = 'lowpass'; f.frequency.setValueAtTime(style === 'synth' ? 900 : 600, t); f.frequency.exponentialRampToValueAtTime(180, t + dur);
    this.env(g, t, 0.005, style === 'synth' ? 0.32 : 0.45, dur);
    o.connect(f); f.connect(g); g.connect(out); o.start(t); o.stop(t + dur + 0.05);
  }
  pluck(t, out, n, v = 0.06, wave = 'triangle') {
    const c = this.ctx, o = c.createOscillator(), f = c.createBiquadFilter(), g = c.createGain();
    o.type = wave; o.frequency.value = mtof(n);
    f.type = 'lowpass'; f.frequency.setValueAtTime(4000, t); f.frequency.exponentialRampToValueAtTime(400, t + 0.25);
    this.env(g, t, 0.003, v, 0.25);
    o.connect(f); f.connect(g); g.connect(out); g.connect(this.delay);
    o.start(t); o.stop(t + 0.32);
  }
  pad(t, out, n, dur, style) {
    const c = this.ctx, f = c.createBiquadFilter(), g = c.createGain();
    f.type = 'lowpass'; f.frequency.value = style === 'chill' ? 1200 : 1600;
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.045, t + dur * 0.3); g.gain.linearRampToValueAtTime(0.0001, t + dur);
    f.connect(g); g.connect(out);
    for (const dt of [-8, 8]) {
      const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = mtof(n); o.detune.value = dt;
      o.connect(f); o.start(t); o.stop(t + dur + 0.05);
    }
  }
  lead(t, out, n, dur, T) {
    const c = this.ctx, o = c.createOscillator(), f = c.createBiquadFilter(), g = c.createGain();
    o.type = T.leadWave; o.frequency.value = mtof(n);
    if (T.style !== 'synth') { // vibrato
      const l = c.createOscillator(), lg = c.createGain(); l.frequency.value = 5.5; lg.gain.value = 6;
      l.connect(lg); lg.connect(o.detune); l.start(t); l.stop(t + dur + 0.1);
    } else {
      const o2 = c.createOscillator(); o2.type = 'sawtooth'; o2.frequency.value = mtof(n); o2.detune.value = 12; o2.connect(f); o2.start(t); o2.stop(t + dur + 0.1);
    }
    f.type = 'lowpass'; f.frequency.value = T.style === 'synth' ? 2600 : 3000;
    const v = T.style === 'synth' ? 0.07 : T.style === 'chill' ? 0.08 : 0.1;
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(v, t + 0.015);
    g.gain.setValueAtTime(v, t + Math.max(0.02, dur - 0.05)); g.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.04);
    o.connect(f); f.connect(g); g.connect(out); g.connect(this.delay);
    o.start(t); o.stop(t + dur + 0.1);
  }
  riser(t, out, dur) {
    const n = this.noiseSrc(t, dur, out, 0.0001, 'bandpass', 400, 2);
    n.f.frequency.exponentialRampToValueAtTime(8000, t + dur);
    n.g.gain.cancelScheduledValues(t); n.g.gain.setValueAtTime(0.0001, t); n.g.gain.exponentialRampToValueAtTime(0.12, t + dur * 0.95); n.g.gain.linearRampToValueAtTime(0, t + dur);
  }

  /* ------------------------------- SFX ----------------------------------- */
  get ok() { return this.ctx && this.ctx.state === 'running'; }
  sweep(type, f0, f1, dur, v, out = this.sfx, a = 0.003) {
    const t = this.ctx.currentTime, c = this.ctx, o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    this.env(g, t, a, v, dur);
    o.connect(g); g.connect(out); o.start(t); o.stop(t + dur + 0.05);
  }
  nz(dur, v, type, f0, f1, q = 1) {
    const t = this.ctx.currentTime;
    const n = this.noiseSrc(t, dur, this.sfx, v, type, f0, q);
    if (f1) n.f.frequency.exponentialRampToValueAtTime(f1, t + dur);
  }
  sfxJump() { if (!this.ok) return; this.sweep('square', 260, 620, 0.12, 0.08); }
  sfxDJump() { if (!this.ok) return; this.sweep('triangle', 400, 1100, 0.16, 0.12); this.nz(0.18, 0.12, 'bandpass', 800, 3000, 1.5); }
  sfxLand() { if (!this.ok) return; this.nz(0.08, 0.15, 'lowpass', 600); }
  sfxSwing(p = 1) { if (!this.ok) return; this.nz(0.12 + p * 0.04, 0.22, 'bandpass', 600 + p * 400, 3500, 2); }
  sfxHit(power = 1) {
    if (!this.ok) return;
    const t = this.ctx.currentTime;
    this.sweep('sine', 180 + power * 30, 40, 0.18 + power * 0.08, 0.6 + Math.min(0.4, power * 0.2));
    this.nz(0.1 + power * 0.06, 0.45 + power * 0.1, 'lowpass', 3500 - power * 600, 400);
    if (power > 1.3) { this.nz(0.35, 0.3, 'bandpass', 1200, 200, 0.7); this.sweep('square', 120, 30, 0.3, 0.2); }
    void t;
  }
  sfxShieldHit() { if (!this.ok) return; this.sweep('sine', 900, 500, 0.12, 0.2); this.sweep('triangle', 1400, 900, 0.1, 0.1); }
  sfxShieldBreak() { if (!this.ok) return; this.sweep('square', 800, 80, 0.5, 0.2); this.nz(0.4, 0.4, 'highpass', 2000); }
  sfxLaser() { if (!this.ok) return; this.sweep('square', 1800, 300, 0.12, 0.07); this.sweep('sawtooth', 2400, 600, 0.08, 0.04); }
  sfxThrow() { if (!this.ok) return; this.nz(0.18, 0.2, 'bandpass', 500, 2000, 1.5); this.sweep('triangle', 300, 700, 0.12, 0.08); }
  sfxFish() { if (!this.ok) return; this.sfxThrow(); this.nz(0.35, 0.15, 'lowpass', 1500, 300); this.sweep('sine', 700, 1200, 0.08, 0.08); }
  sfxRocket() { if (!this.ok) return; this.nz(0.5, 0.35, 'lowpass', 2500, 300); this.sweep('sawtooth', 120, 60, 0.4, 0.15); }
  sfxExplosion(p = 1) {
    if (!this.ok) return;
    this.nz(0.9 * p, 0.8, 'lowpass', 2000, 60);
    this.sweep('sine', 120, 25, 0.6, 0.8);
    this.sweep('square', 80, 30, 0.4, 0.15);
  }
  sfxJet() { if (!this.ok) return; this.nz(0.5, 0.3, 'bandpass', 600, 1800, 0.6); this.sweep('sawtooth', 90, 160, 0.45, 0.08); }
  sfxZap() { if (!this.ok) return; for (let i = 0; i < 4; i++) setTimeout(() => this.ok && this.sweep('square', 2000 - i * 300, 200, 0.06, 0.06), i * 40); this.nz(0.3, 0.2, 'highpass', 3000); }
  sfxSpin() { if (!this.ok) return; for (let i = 0; i < 4; i++) setTimeout(() => this.ok && this.nz(0.1, 0.22, 'bandpass', 900 + i * 300, 3000, 2), i * 70); }
  sfxShield() { if (!this.ok) return; this.sweep('sine', 300, 600, 0.1, 0.08); }
  sfxKO() {
    if (!this.ok) return;
    this.nz(1.4, 0.9, 'lowpass', 4000, 80);
    this.sweep('sine', 200, 30, 1.0, 0.9);
    this.sweep('sawtooth', 600, 50, 0.8, 0.15);
    this.cheer(1.2);
  }
  cheer(v = 1) {
    if (!this.ok) return;
    const t = this.ctx.currentTime;
    const n = this.noiseSrc(t, 2.2, this.sfx, 0.0001, 'bandpass', 1000, 0.6);
    n.g.gain.cancelScheduledValues(t); n.g.gain.setValueAtTime(0.0001, t);
    n.g.gain.linearRampToValueAtTime(0.25 * v, t + 0.3); n.g.gain.linearRampToValueAtTime(0, t + 2.2);
    n.f.frequency.setValueAtTime(800, t); n.f.frequency.linearRampToValueAtTime(1400, t + 1);
    for (let i = 0; i < 6; i++) {
      const tt = t + 0.1 + Math.random() * 0.8, f = 500 + Math.random() * 600;
      const c = this.ctx, o = c.createOscillator(), g = c.createGain(); o.type = 'sawtooth';
      o.frequency.setValueAtTime(f, tt); o.frequency.linearRampToValueAtTime(f * 1.4, tt + 0.25);
      g.gain.setValueAtTime(0.0001, tt); g.gain.linearRampToValueAtTime(0.015 * v, tt + 0.05); g.gain.linearRampToValueAtTime(0, tt + 0.4);
      o.connect(g); g.connect(this.sfx); o.start(tt); o.stop(tt + 0.45);
    }
  }
  voice(kind, base) {
    if (!this.ok) return;
    const c = this.ctx, t = c.currentTime, o = c.createOscillator(), f = c.createBiquadFilter(), g = c.createGain();
    const b = base * (0.9 + Math.random() * 0.2);
    o.type = kind === 'quack' ? 'sawtooth' : kind === 'grunt' ? 'sawtooth' : 'square';
    if (kind === 'quack') { o.frequency.setValueAtTime(b * 1.3, t); o.frequency.exponentialRampToValueAtTime(b * 0.8, t + 0.18); f.type = 'bandpass'; f.frequency.value = 1100; f.Q.value = 3; }
    else if (kind === 'squeak') { o.frequency.setValueAtTime(b, t); o.frequency.exponentialRampToValueAtTime(b * 1.6, t + 0.1); f.type = 'lowpass'; f.frequency.value = 3000; }
    else if (kind === 'squawk') { o.frequency.setValueAtTime(b * 1.4, t); o.frequency.exponentialRampToValueAtTime(b, t + 0.15); f.type = 'bandpass'; f.frequency.value = 1500; f.Q.value = 2; }
    else { o.frequency.setValueAtTime(b * 1.2, t); o.frequency.exponentialRampToValueAtTime(b * 0.7, t + 0.2); f.type = 'lowpass'; f.frequency.value = 700; }
    this.env(g, t, 0.01, 0.22, 0.2);
    o.connect(f); f.connect(g); g.connect(this.sfx); o.start(t); o.stop(t + 0.28);
  }
  /* ------------------------------ racing ------------------------------- */
  engineStart() {
    if (!this.ctx || this.eng) return;
    const c = this.ctx, g = c.createGain(), f = c.createBiquadFilter();
    const o1 = c.createOscillator(), o2 = c.createOscillator();
    o1.type = 'sawtooth'; o2.type = 'square'; o2.detune.value = -1200;
    f.type = 'lowpass'; f.frequency.value = 600; f.Q.value = 4;
    g.gain.value = 0;
    o1.connect(f); o2.connect(f); f.connect(g); g.connect(this.sfx);
    o1.start(); o2.start();
    this.eng = { g, f, o1, o2 };
  }
  engineSet(r, boost, mute) {
    if (!this.eng) { if (this.ctx && !mute) this.engineStart(); if (!this.eng) return; }
    const t = this.ctx.currentTime, E = this.eng;
    const fr = 55 + r * 120 + (boost ? 40 : 0);
    E.o1.frequency.setTargetAtTime(fr, t, 0.08); E.o2.frequency.setTargetAtTime(fr * 1.01, t, 0.08);
    E.f.frequency.setTargetAtTime(400 + r * 1400 + (boost ? 900 : 0), t, 0.1);
    E.g.gain.setTargetAtTime(mute ? 0 : 0.035 + r * 0.04 + (boost ? 0.03 : 0), t, 0.1);
  }
  engineStop() {
    if (!this.eng) return;
    const E = this.eng; this.eng = null;
    try { E.g.gain.setTargetAtTime(0, this.ctx.currentTime, 0.05); setTimeout(() => { E.o1.stop(); E.o2.stop(); }, 300); } catch (e) { /* ignore */ }
  }
  sfxPickup(n = 1) { if (!this.ok) return; this.sweep('triangle', 900 + n * 70, 1500 + n * 90, 0.07, 0.07); }
  sfxBoost() { if (!this.ok) return; this.nz(0.6, 0.3, 'bandpass', 500, 3000, 0.8); this.sweep('sawtooth', 200, 700, 0.4, 0.08); }
  sfxUpgrade() { if (!this.ok) return; [0, 90, 180].forEach((d, i) => setTimeout(() => this.ok && this.sweep('square', 600 + i * 200, 1200 + i * 300, 0.1, 0.07), d)); }
  uiMove() { if (!this.ok) return; this.sweep('triangle', 700, 900, 0.05, 0.08); }
  uiSelect() { if (!this.ok) return; this.sweep('square', 500, 1000, 0.08, 0.08); setTimeout(() => this.ok && this.sweep('square', 750, 1500, 0.1, 0.07), 70); }
  uiBack() { if (!this.ok) return; this.sweep('triangle', 600, 300, 0.1, 0.1); }
  countdown(final = false) {
    if (!this.ok) return;
    if (final) { this.sweep('square', 880, 880, 0.5, 0.15); this.sweep('sawtooth', 440, 440, 0.5, 0.08); this.cheer(1); }
    else this.sweep('square', 440, 440, 0.18, 0.13);
  }
  fanfare() {
    if (!this.ok) return;
    const t = this.ctx.currentTime;
    const notes = [[0, 60], [0.12, 64], [0.24, 67], [0.36, 72], [0.62, 72], [0.74, 74], [0.86, 76, 0.9]];
    for (const [dt, n, len] of notes) {
      this.osc('square', mtof(n + 7), t + dt, len ?? 0.12, this.sfx, 0.08);
      this.osc('sawtooth', mtof(n - 5), t + dt, len ?? 0.12, this.sfx, 0.05);
    }
    for (const n of [67, 71, 74, 79]) this.osc('triangle', mtof(n), t + 0.86, 1.2, this.sfx, 0.06, 0.02);
    this.cheer(1.2);
  }
}

export const audio = new Audio();
