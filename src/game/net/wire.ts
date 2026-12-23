/** How messages travel. The game uses WebRTC (peer-wire.ts); tests use a wire inside one program. */
import type { Msg } from './protocol';

export interface Link {
  /** The friend code at the other end. */
  readonly code: string;
  send(m: Msg): void;
  close(): void;
  onMessage(fn: (data: unknown) => void): void;
  /** Called once, when either side ends it. */
  onClose(fn: () => void): void;
}

export interface Wire {
  /** Rejects when nobody with that code is online. */
  call(code: string): Promise<Link>;
  onCall(fn: (link: Link) => void): void;
  close(): void;
}
