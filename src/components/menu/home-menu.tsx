import styles from './menu.module.css';

interface Props {
  ready: boolean;
  started: boolean;
  onPlay(): void;
  onFriends(): void;
  onRace(): void;
  onGraphics(): void;
  onControls(): void;
}

export function HomeMenu({ ready, started, onPlay, onFriends, onRace, onGraphics, onControls }: Props) {
  return (
    <nav className={styles.home} aria-label="Main menu">
      <h1>Jeep World</h1>
      <button type="button" className={styles.main} onClick={onPlay} disabled={!ready} autoFocus>
        {!ready ? 'Loading the world' : started ? 'Keep driving' : 'Drive'}
      </button>
      <button type="button" onClick={onFriends} disabled={!ready}>Friends</button>
      <button type="button" onClick={onRace} disabled={!ready}>Race</button>
      <button type="button" onClick={onGraphics}>Graphics</button>
      <button type="button" onClick={onControls}>Controls</button>
    </nav>
  );
}
