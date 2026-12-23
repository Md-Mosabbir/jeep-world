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
  onChange(q: QualityName): void;
  onBack(): void;
}

export function GraphicsPanel({ quality, ready, together, onChange, onBack }: Props) {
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
      <button type="button" className={styles.main} onClick={onBack} disabled={!ready}>{ready ? 'Done' : 'Building the world'}</button>
    </section>
  );
}
