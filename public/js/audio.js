// Island sounds, all made with the Web Audio API (no sound files):
// waves on the beach, wind, babbling streams, birds by day, crickets at night, rain in storms.
export class Ambience {
  constructor(ctx) {
    this.ctx = ctx;
    this.muted = false;
    try { this.muted = localStorage.getItem('ti_mute') === '1'; } catch { }
    this.master = ctx.createGain(); this.master.gain.value = this.muted ? 0 : 0.8;
    this.master.connect(ctx.destination);
    const len = ctx.sampleRate * 3;
    this.noise = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = this.noise.getChannelData(0);
    let b = 0; // a little smoothing gives a softer "brown" noise
    for (let i = 0; i < len; i++) { const w = Math.random() * 2 - 1; b = (b + 0.04 * w) / 1.04; d[i] = w * 0.5 + b * 3; }
    this.surf = this.loop('lowpass', 420, 0.7);
    this.wind = this.loop('bandpass', 700, 0.6);
    this.rain = this.loop('highpass', 1400, 0.5);
    this.stream = this.loop('bandpass', 1700, 1.8);
    this.rumble = this.loop('lowpass', 90, 1.0);
    this.twister = this.loop('bandpass', 380, 0.9);
    this.nextBird = 2; this.nextCricket = 1; this.t = 0;
  }
  loop(type, freq, q) {
    const src = this.ctx.createBufferSource(); src.buffer = this.noise; src.loop = true;
    src.playbackRate.value = 0.8 + Math.random() * 0.4;
    const f = this.ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
    const g = this.ctx.createGain(); g.gain.value = 0;
    src.connect(f).connect(g).connect(this.master); src.start();
    return g;
  }
  set(g, v) { g.gain.setTargetAtTime(v, this.ctx.currentTime, 0.4); }
  setMuted(m) {
    this.muted = m;
    this.master.gain.setTargetAtTime(m ? 0 : 0.8, this.ctx.currentTime, 0.1);
    try { localStorage.setItem('ti_mute', m ? '1' : '0'); } catch { }
    if (!m && this.ctx.state === 'suspended') this.ctx.resume();
  }
  chirp() {
    const c = this.ctx, t0 = c.currentTime, base = 2200 + Math.random() * 1800, n = 2 + Math.floor(Math.random() * 4);
    for (let k = 0; k < n; k++) {
      const o = c.createOscillator(), g = c.createGain(), t = t0 + k * (0.09 + Math.random() * 0.05);
      o.type = 'sine'; o.frequency.setValueAtTime(base, t); o.frequency.exponentialRampToValueAtTime(base * (1.2 + Math.random() * 0.5), t + 0.07);
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.035, t + 0.015); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.08);
      o.connect(g).connect(this.master); o.start(t); o.stop(t + 0.1);
    }
  }
  cricket() {
    const c = this.ctx, t0 = c.currentTime;
    for (let k = 0; k < 3; k++) {
      const o = c.createOscillator(), g = c.createGain(), t = t0 + k * 0.05;
      o.type = 'square'; o.frequency.value = 4300 + Math.random() * 200;
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.008, t + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.035);
      o.connect(g).connect(this.master); o.start(t); o.stop(t + 0.04);
    }
  }
  splash() {
    const c = this.ctx, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    s.buffer = this.noise; f.type = 'bandpass'; f.frequency.value = 900 + Math.random() * 500;
    g.gain.setValueAtTime(0.12, c.currentTime); g.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + 0.25);
    s.connect(f).connect(g).connect(this.master); s.start(); s.stop(c.currentTime + 0.3);
  }
  // coast: 0 (inland) .. 1 (on the beach), river: 0..1, storm: 0..1
  update(dt, { coast, river, night, storm, underwater, quake = 0, tornado = 0 }) {
    if (this.ctx.state === 'suspended') return;
    this.t += dt;
    const swell = 0.6 + 0.4 * Math.sin(this.t * 0.45);
    this.set(this.surf, (0.05 + coast * 0.22) * swell);
    this.set(this.wind, 0.02 + storm * 0.12 + (night ? 0.01 : 0));
    this.set(this.rain, storm * 0.16);
    this.set(this.stream, river * 0.06);
    this.set(this.rumble, quake * 0.9);
    this.set(this.twister, tornado * 0.35);
    this.nextBird -= dt; this.nextCricket -= dt;
    if (!night && storm < 0.3 && this.nextBird <= 0) { this.chirp(); this.nextBird = 2 + Math.random() * 6; }
    if (night && storm < 0.3 && this.nextCricket <= 0) { this.cricket(); this.nextCricket = 0.4 + Math.random() * 0.9; }
    void underwater;
  }
}
