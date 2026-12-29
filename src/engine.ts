export type Observation = number;
export interface Batch {
  values: readonly Observation[];
  parameter?: number;
}
function integer(x: unknown): x is number {
  return typeof x === "number" && Number.isSafeInteger(x) && x >= 0;
}
function validRow(v: unknown): v is Observation {
  return integer(v);
}
export function analyze(a: readonly Observation[], k = 64) {
  if (!Array.isArray(a) || a.length === 0 || a.length > 1000000)
    throw new RangeError("Provide 1 to 1,000,000 observations");
  if (!Number.isSafeInteger(k) || k < 1 || k > 2147483647)
    throw new RangeError("Parameter must be an integer from 1 to 2147483647");
  for (let i = 0; i < a.length; i++)
    if (!validRow(a[i]))
      throw new TypeError("Invalid observation at index " + i);
  // Fenwick reuse index

  const last = new Map<number, number>(),
    tree = new Int32Array(a.length + 1);
  function mark(i: number, delta: number) {
    for (; i < tree.length; i += i & -i) tree[i] = tree[i]! + delta;
  }
  let base = 0,
    double = 0,
    quad = 0;
  for (const [i, key] of a.entries()) {
    const prior = last.get(key);
    let distance = Infinity;
    if (prior !== undefined) {
      distance = last.size;
      for (let j = prior; j > 0; j -= j & -j) distance -= tree[j]!;
      mark(prior, -1);
    }
    if (distance >= k) base++;
    if (distance >= 2 * k) double++;
    if (distance >= 4 * k) quad++;
    mark(i + 1, 1);
    last.set(key, i + 1);
  }
  return { cold: last.size, base, double, quad };
}
export type Report = ReturnType<typeof analyze>;
function parseBatch(text: string) {
  if (text.length > 32000000)
    throw new RangeError("Input exceeds 32 million characters");
  // Reject lossy coercions such as 1e-400 becoming zero or a fraction
  // near MAX_SAFE_INTEGER silently rounding to a whole number.
  if (/[.eE]/.test(text))
    throw new TypeError("Use whole numbers without decimals or exponents.");
  const values: unknown = JSON.parse(text);
  if (!Array.isArray(values)) throw new TypeError("Expected a JSON array");
  return values;
}

export function run(text: string, parameter?: number): Report {
  return analyze(parseBatch(text), parameter);
}

// Keep the core API stable while making the browser export self-describing.
export function operationalReport(text: string, parameter: number) {
  const values = parseBatch(text);
  const report = analyze(values, parameter);
  const count = values.length;
  return { ...report, observations: count, slots: parameter, baseMissPercent: 100 * report.base / count, missesSavedByDoubling: report.base - report.double, additionalSavingsAtQuadruple: report.double - report.quad };
}
