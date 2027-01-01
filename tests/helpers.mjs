// Atrapa localStorage. quota ogranicza łączną liczbę znaków, jak w przeglądarce.
export function createFakeStorage({ quota = Infinity } = {}) {
  const data = new Map();
  return {
    data,
    getItem: (key) => (data.has(key) ? data.get(key) : null),
    setItem(key, value) {
      let size = key.length + value.length;
      for (const [k, v] of data) if (k !== key) size += k.length + v.length;
      if (size > quota) throw new Error('QuotaExceededError');
      data.set(key, value);
    },
    removeItem: (key) => data.delete(key),
  };
}

// Atrapa Web Locks z jedną blokadą; release() odpowiada zamknięciu karty.
export function createFakeLocks() {
  let held = false;
  const queue = [];
  const grant = (callback) => {
    held = true;
    return callback({});
  };
  return {
    async request(name, ...args) {
      const callback = args.pop();
      if (!held) return grant(callback);
      if (args[0]?.ifAvailable) return callback(null);
      return new Promise((resolve) => {
        queue.push(() => resolve(grant(callback)));
      });
    },
    release() {
      held = false;
      queue.shift()?.();
    },
  };
}

// Ubiega się o zapis i zwraca listę otrzymanych sygnałów: active, waiting, unavailable.
export async function claim(session, locks) {
  const events = [];
  session.claimWriter(
    {
      onActive: () => events.push('active'),
      onWaiting: () => events.push('waiting'),
      onUnavailable: () => events.push('unavailable'),
    },
    locks,
  );
  await settle();
  return events;
}

export const settle = () => new Promise((resolve) => setImmediate(resolve));
