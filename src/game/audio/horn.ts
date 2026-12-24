/**
 * A car horn: two notes together, as real ones have, each a pair of slightly
 * detuned sawtooths, squeezed and filtered into a brassy sound. It holds for
 * as long as it is wanted. One of these per horn that can be heard.
 */
import type { Synth } from './synth';

/** F sharp and A sharp below the middle of the piano's right hand: a common pair on cars. */
const NOTES = [370, 466];

export class Horn {
  private made: { gain: GainNode; pan: StereoPannerNode; filter: BiquadFilterNode; oscs: OscillatorNode[] } | null = null;

  /** `tune` moves both notes, so a friend's horn can be told from one's own. */
  constructor(private readonly synth: Synth, private readonly tune = 1) {}

  set(level: number, pan = 0, pace = 1): void {
    const ctx = this.synth.ctx;
    if (!ctx || (!this.made && level <= 0)) return;
    const m = (this.made ??= this.make(ctx));
    const t = ctx.currentTime;
    // Quick on, quick off: a horn has no tail.
    m.gain.gain.setTargetAtTime(level, t, level > 0 ? 0.012 : 0.03);
    m.pan.pan.setTargetAtTime(Math.max(-1, Math.min(1, pan)), t, 0.05);
    // Far off, only its middle comes through.
    m.filter.frequency.setTargetAtTime(1300 + 9000 * level, t, 0.05);
    m.oscs.forEach((o, i) => o.frequency.setTargetAtTime(NOTES[i >> 1]! * this.tune * (i % 2 ? 1.004 : 1) * (0.55 + 0.45 * pace), t, 0.03));
  }

  stop(): void {
    this.made?.oscs.forEach(o => o.stop());
    this.made?.pan.disconnect();
    this.made = null;
  }

  private make(ctx: AudioContext) {
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 1300;
    // The trumpet of the horn: a bump where it is loudest.
    const bell = ctx.createBiquadFilter();
    bell.type = 'peaking';
    bell.frequency.value = 1500;
    bell.Q.value = 0.9;
    bell.gain.value = 9;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    const pan = ctx.createStereoPanner();
    const oscs = NOTES.flatMap(f => [f, f * 1.004]).map(f => {
      const o = ctx.createOscillator();
      o.type = 'sawtooth';
      o.frequency.value = f * this.tune;
      o.connect(bell);
      o.start();
      return o;
    });
    bell.connect(filter).connect(gain).connect(pan).connect(this.synth.master!);
    return { gain, pan, filter, oscs };
  }
}
