import type { Msg } from '../../src/game/net/protocol';
import type { Link, Wire } from '../../src/game/net/wire';

/** Joins rooms inside one program. Messages go through JSON, as they do on the real line, and arrive a tick later. */
export class Exchange {
  private readonly online = new Map<string, (l: Link) => void>();

  open(code: string): Wire {
    this.online.set(code, () => {});
    const links: Link[] = [];
    return {
      onCall: fn => void this.online.set(code, l => (links.push(l), fn(l))),
      call: async to => {
        await Promise.resolve();
        const ring = this.online.get(to);
        if (!ring) throw new Error('offline');
        const [mine, theirs] = pair(to, code);
        links.push(mine);
        ring(theirs);
        return mine;
      },
      close: () => {
        this.online.delete(code);
        links.forEach(l => l.close());
      },
    };
  }
}

function pair(a: string, b: string): [Link, Link] {
  let open = true;
  const ends: (() => void)[] = [];
  const make = (code: string) => {
    const hear: ((d: unknown) => void)[] = [];
    return { code, hear };
  };
  const [x, y] = [make(a), make(b)];
  const link = (self: typeof x, other: typeof y): Link => ({
    code: self.code,
    send: (m: Msg) => {
      if (!open) return;
      const text = JSON.stringify(m);
      queueMicrotask(() => other.hear.forEach(fn => fn(JSON.parse(text))));
    },
    close: () => {
      if (!open) return;
      open = false;
      queueMicrotask(() => ends.forEach(fn => fn()));
    },
    onMessage: fn => void self.hear.push(fn),
    onClose: fn => void ends.push(fn),
  });
  return [link(x, y), link(y, x)];
}

export const settle = () => new Promise(r => setTimeout(r, 0));
