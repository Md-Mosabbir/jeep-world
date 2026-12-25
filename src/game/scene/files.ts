/** The files the scene needs. Asked for as soon as the game's first script runs, so that they arrive along with the code and not after it. */
const get = (url: URL) =>
  fetch(url).then(
    r => (r.ok ? r.arrayBuffer() : null),
    () => null,
  );
const FILES = {
  jeep: () => get(new URL('./assets/jeep.bin', import.meta.url)),
  plants: () => get(new URL('./assets/plants.bin', import.meta.url)),
  skins: () => get(new URL('./assets/plants.webp', import.meta.url)),
  town: () => get(new URL('./assets/town.bin', import.meta.url)),
  boards: () => get(new URL('./assets/boards.png', import.meta.url)),
};
export type FileName = keyof typeof FILES;
const asked = new Map<FileName, Promise<ArrayBuffer | null>>();

/** Null when it can't be had: the scene then does without. */
export function file(name: FileName): Promise<ArrayBuffer | null> {
  let p = asked.get(name);
  if (!p) {
    p = FILES[name]().catch(() => null);
    asked.set(name, p);
    // Another try the next time.
    void p.then(b => b || asked.delete(name));
  }
  return p;
}

/** Asks for all of them. `told` hears the share that has arrived, along with `code`, the scene's own scripts. */
export function askForFiles(code: Promise<unknown>, told: (share: number) => void): void {
  // The scripts are about as much as all the files together.
  const waits: [Promise<unknown>, number][] = [[code, 5], ...(Object.keys(FILES) as FileName[]).map((n): [Promise<unknown>, number] => [file(n), 1])];
  const all = waits.reduce((sum, [, w]) => sum + w, 0);
  let here = 0;
  for (const [p, w] of waits)
    p.then(
      () => told((here += w) / all),
      () => {},
    );
}
