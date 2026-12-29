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

/**
 * Compare the three existing equal-size, cold-start LRU capacity scenarios
 * using an explicitly user-supplied fixed cost model for this trace period.
 * Unit costs share one currency's minor unit (e.g. penny or cent).
 */
export type CacheCosts = {
  slotCostMinorUnits: number;
  missCostMinorUnits: number;
};
export function costTradeoffReport(text: string, parameter: number, costs: CacheCosts) {
  const { slotCostMinorUnits, missCostMinorUnits } = costs;
  for (const cost of [slotCostMinorUnits, missCostMinorUnits]) {
    if (!integer(cost) || cost > 1000000)
      throw new RangeError("Provide both unit costs as whole minor currency units from 0 to 1000000");
  }
  const report = operationalReport(text, parameter);
  const capacities = [parameter, 2 * parameter, 4 * parameter];
  const misses = [report.base, report.double, report.quad];
  // Maximum allowed slots (4*2147483647), observations (1e6), and
  // unit cost (1e6) bound each integer total below MAX_SAFE_INTEGER.
  const totals = capacities.map((slots, i) => slots * slotCostMinorUnits + misses[i]! * missCostMinorUnits);
  let best = 0;
  for (let i = 1; i < totals.length; i++) {
    // Equal total cost chooses the smaller capacity.
    if (totals[i]! < totals[best]!) best = i;
  }
  return {
    ...report,
    slotCostMinorUnits,
    missCostMinorUnits,
    doubleSlots: capacities[1]!,
    quadrupleSlots: capacities[2]!,
    baseTotalCostMinorUnits: totals[0]!,
    doubleTotalCostMinorUnits: totals[1]!,
    quadrupleTotalCostMinorUnits: totals[2]!,
    lowestModelledCostSlots: capacities[best]!,
    lowestModelledCostMinorUnits: totals[best]!,
    lowestModelledCostMisses: misses[best]!,
    savingsVsBaseMinorUnits: totals[0]! - totals[best]!,
  };
}
