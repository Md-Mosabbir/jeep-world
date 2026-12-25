import styles from './menu.module.css';

interface Props {
  /** Pressed while the world was still loading: it opens by itself. */
  waiting: 'drive' | 'friends' | 'race' | null;
  started: boolean;
  onPlay(): void;
  onFriends(): void;
  onRace(): void;
  onGraphics(): void;
  onControls(): void;
}

export function HomeMenu({ waiting, started, onPlay, onFriends, onRace, onGraphics, onControls }: Props) {
  return (
    <nav className={styles.home} aria-label="Main menu">
      <h1>Jeep World</h1>
      <button type="button" className={styles.main} onClick={onPlay} autoFocus>
        {waiting === 'drive' ? 'Starting soon' : started ? 'Keep driving' : 'Drive'}
      </button>
      <button type="button" onClick={onFriends} aria-busy={waiting === 'friends'}>{waiting === 'friends' ? 'Opening soon' : 'Friends'}</button>
      <button type="button" onClick={onRace} aria-busy={waiting === 'race'}>{waiting === 'race' ? 'Opening soon' : 'Race'}</button>
      <button type="button" onClick={onGraphics}>Graphics</button>
      <button type="button" onClick={onControls}>Controls</button>
    </nav>
  );
}
