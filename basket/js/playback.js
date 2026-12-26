export const STEP = 40;

export class Playback {
  constructor(render, clock = {
    now: () => performance.now(),
    request: cb => requestAnimationFrame(cb),
    cancel: id => cancelAnimationFrame(id)
  }) {
    this.render = render;
    this.clock = clock;
    this.speed = 1;
    this.reset();
  }

  reset(doc = null, status = 'loading') {
    this.stop();
    this.doc = doc;
    this.ms = this.index = 0;
    this.status = doc ? 'paused' : status;
    this.render(this);
  }

  stop() {
    if (this.pending != null) this.clock.cancel(this.pending);
    this.pending = null;
  }

  get last() { return this.doc.frames.length - 1; }
  get frame() { return this.doc?.frames[this.index]; }

  advance(now) {
    this.ms = Math.min(this.last * STEP,
      this.origin + Math.max(0, now - this.started) * this.speed);
    this.index = Math.floor(this.ms / STEP);
    if (this.index === this.last) this.status = 'ended';
  }

  tick = now => {
    this.pending = null;
    if (this.status !== 'playing') return;
    const before = this.index;
    this.advance(now);
    if (before !== this.index) this.render(this);
    if (this.status === 'playing') this.pending = this.clock.request(this.tick);
  };

  play() {
    if (!this.doc || this.status === 'playing' || this.index === this.last) return;
    this.origin = this.ms;
    this.started = this.clock.now();
    this.status = 'playing';
    this.pending = this.clock.request(this.tick);
    this.render(this);
  }

  pause() {
    if (this.status !== 'playing') return;
    this.stop();
    this.advance(this.clock.now());
    if (this.status === 'playing') this.status = 'paused';
    this.render(this);
  }

  seek(index) {
    if (!this.doc || !Number.isFinite(index)) return;
    this.stop();
    this.index = Math.max(0, Math.min(this.last, Math.round(index)));
    this.ms = this.index * STEP;
    this.status = this.index === this.last ? 'ended' : 'paused';
    this.render(this);
  }

  setSpeed(rate) {
    if (![0.5, 1].includes(rate)) throw Error('Invalid speed');
    const resume = this.status === 'playing';
    this.pause();
    this.speed = rate;
    if (resume) this.play();
  }
}
