/** Loads the Rapier engine once. Await this before making a PhysicsWorld. */
import RAPIER from '@dimforge/rapier3d-compat';

let ready: Promise<void> | null = null;

export function loadRapier(): Promise<void> {
  return (ready ??= RAPIER.init());
}

export { RAPIER };
