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
