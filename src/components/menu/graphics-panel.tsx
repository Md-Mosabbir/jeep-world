import { BENCH_SECONDS, suggest, type BenchResult } from '@/game/benchmark';
import { QUALITY_ORDER, type QualityName } from '@/game/scene/quality';
import styles from './menu.module.css';

const ABOUT: Record<QualityName, { label: string; text: string }> = {
  low: { label: 'Low', text: 'Fastest. Fewer pixels, no shadows, shorter view.' },
  medium: { label: 'Medium', text: 'Shadows, thicker grass, and mountains twice as far away.' },
  high: { label: 'High', text: 'The thickest grass, the furthest view and smooth edges. For strong graphics cards.' },
};

interface Props {
  quality: QualityName;
  ready: boolean;
  /** Friends are in this world right now. */
  together: boolean;
  /** The last benchmark, if one was run on this visit. */
  result: BenchResult | null;
  /** Not while friends or a race are waiting. */
  canBench: boolean;
  onBench(): void;
  onChange(q: QualityName): void;
  onBack(): void;
}

function Result({ result }: { result: BenchResult }) {
  const { quality, places, fps, low, scale } = result;
  const better = suggest(result);
  return (
    <>
      <table className={styles.bench}>
        <thead>
          <tr><th scope="col">{`${ABOUT[quality].label}, ${result.graphics}`}</th><th scope="col">Average</th><th scope="col">Slowest 1%</th><th scope="col">Picture size</th></tr>
        </thead>
        <tbody>
          {[...places, { name: 'All together', fps, low, scale }].map(p => (
            <tr key={p.name}><th scope="row">{p.name}</th><td>{`${p.fps} fps`}</td><td>{`${p.low} fps`}</td><td>{`${Math.round(p.scale * 100)}%`}</td></tr>
          ))}
        </tbody>
      </table>
      <p>
        {better === quality
          ? fps < 45
            ? `${ABOUT[quality].label} is the lightest there is. Closing other tabs and programs can help.`
            : `${ABOUT[quality].label} suits this device.`
          : QUALITY_ORDER.indexOf(better) < QUALITY_ORDER.indexOf(quality)
            ? `${ABOUT[better].label} would run more smoothly here.`
            : `There is room to spare: you could try ${ABOUT[better].label}.`}
      </p>
    </>
  );
}

export function GraphicsPanel({ quality, ready, together, result, canBench, onBench, onChange, onBack }: Props) {
  return (
    <section className={styles.panel} aria-labelledby="graphics-title">
      <h2 id="graphics-title">Graphics</h2>
      <p>
        A change builds the world again, with your jeep where it is.
        {together && ' You will leave your friends’ world and can join again.'}
      </p>
      <div className={styles.choices} role="group" aria-label="Quality">
        {QUALITY_ORDER.map(q => (
          <button key={q} type="button" aria-pressed={q === quality} disabled={!ready} onClick={() => onChange(q)}>
            {ABOUT[q].label}
            <span>{ABOUT[q].text}</span>
          </button>
        ))}
      </div>
      <h3>Benchmark</h3>
      {result ? <Result result={result} /> : <p>Drives a fixed route for {BENCH_SECONDS} seconds and tells you how smoothly this device runs it.</p>}
      <div className={styles.row}>
        <button type="button" className={styles.main} onClick={onBack} disabled={!ready}>{ready ? 'Done' : 'Building the world'}</button>
        <button type="button" onClick={onBench} disabled={!ready || !canBench}>{result ? 'Run it again' : 'Run the benchmark'}</button>
      </div>
    </section>
  );
}
