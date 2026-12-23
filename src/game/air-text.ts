/** Turns the air-time score into the words the HUD shows. */
import type { AirView } from './scene/airscore';

export interface AirText {
  kind: 'air' | 'hot' | 'wiped' | 'best' | 'done';
  title: string;
  points: string;
  detail: string;
}

const TIER_NAMES = ['Hop', 'Big air', 'Sky high', 'Orbit'];
const fmt = (n: number) => n.toLocaleString('en-US');
const tierName = (tier: number) => TIER_NAMES[tier] ?? 'Air';

/** `perfectNow` is true just after a perfect roll. Returns null when there is nothing to show. */
export function airText(v: AirView, perfectNow: boolean): AirText | null {
  if (v.phase === 'air' || v.phase === 'landing') {
    const rolls = v.rolls === 1 ? '1 roll' : v.rolls > 1 ? `${v.rolls} rolls` : '';
    return {
      kind: v.tier >= 1 ? 'hot' : 'air',
      title: tierName(v.tier),
      points: `+${fmt(v.points)}`,
      detail: perfectNow ? 'Perfect roll' : [`${v.time.toFixed(1)} s`, rolls].filter(Boolean).join(', '),
    };
  }
  const r = v.phase === 'result' ? v.result : null;
  if (!r) return null;
  if (r.wiped) return { kind: 'wiped', title: 'Wiped out', points: '+0', detail: `Best ${fmt(v.best)}` };
  return {
    kind: r.points >= v.best && r.points > 0 ? 'best' : 'done',
    title: tierName(r.tier),
    points: `+${fmt(r.points)}`,
    detail: `${r.clean ? 'Clean landing' : 'Landed'}, best ${fmt(v.best)}`,
  };
}
