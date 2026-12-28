export function reference(a, k = 64) {
  function replay(size) {
    const m = new Map();
    let misses = 0;
    for (const x of a) {
      if (!m.delete(x)) {
        misses++;
        if (m.size === size) m.delete(m.keys().next().value);
      }
      m.set(x, 1);
    }
    return misses;
  }
  return {
    cold: new Set(a).size,
    base: replay(k),
    double: replay(k * 2),
    quad: replay(k * 4),
  };
}
export function generate(n, seed = 17) {
  function rnd() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed % 10000;
  }
  return Array.from({ length: n }, () => rnd() % 300);
}
