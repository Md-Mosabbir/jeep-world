const KEYS = [
  ['WASD', 'drive'],
  ['Shift', 'boost'],
  ['Space', 'brake'],
  ['R', 'roll'],
  ['P', 'autopilot'],
  ['M', 'sound'],
  ['F', 'full screen'],
] as const;

export function KeyHints() {
  return (
    <p className="stage-keys">
      {KEYS.map(([key, does]) => (
        <span key={key}>
          <kbd>{key}</kbd> {does}
        </span>
      ))}
    </p>
  );
}
