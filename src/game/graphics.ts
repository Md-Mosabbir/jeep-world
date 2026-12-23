/** Which graphics quality to use: ?quality= in the address, else the player's choice, else what suits the device. */
import { isTouchScreen } from './input/touchpad';
import { isQualityName, type QualityName } from './scene/quality';

const STORE = 'jeep-world-graphics';

export function loadQuality(): QualityName {
  const asked = new URLSearchParams(location.search).get('quality');
  if (isQualityName(asked)) return asked;
  try {
    const saved = localStorage.getItem(STORE);
    if (isQualityName(saved)) return saved;
  } catch {
    /* private mode */
  }
  return isTouchScreen() ? 'low' : 'medium';
}

/** Keeps the choice in this browser, and drops ?quality= so it counts next time. */
export function saveQuality(q: QualityName): void {
  try {
    localStorage.setItem(STORE, q);
  } catch {
    /* private mode: it lasts this visit */
  }
  const url = new URL(location.href);
  if (!url.searchParams.has('quality')) return;
  url.searchParams.delete('quality');
  history.replaceState(null, '', url);
}
