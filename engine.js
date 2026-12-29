function integer(x) {
    return typeof x === "number" && Number.isSafeInteger(x) && x >= 0;
}
function validRow(v) {
    return integer(v);
}
export function analyze(a, k = 64) {
    if (!Array.isArray(a) || a.length === 0 || a.length > 1000000)
        throw new RangeError("Provide 1 to 1,000,000 observations");
    if (!Number.isSafeInteger(k) || k < 1 || k > 2147483647)
        throw new RangeError("Parameter must be an integer from 1 to 2147483647");
    for (let i = 0; i < a.length; i++)
        if (!validRow(a[i]))
            throw new TypeError("Invalid observation at index " + i);
    // Fenwick reuse index
    const last = new Map(), tree = new Int32Array(a.length + 1);
    function mark(i, delta) {
        for (; i < tree.length; i += i & -i)
            tree[i] = tree[i] + delta;
    }
    let base = 0, double = 0, quad = 0;
    for (const [i, key] of a.entries()) {
        const prior = last.get(key);
        let distance = Infinity;
        if (prior !== undefined) {
            distance = last.size;
            for (let j = prior; j > 0; j -= j & -j)
                distance -= tree[j];
            mark(prior, -1);
        }
        if (distance >= k)
            base++;
        if (distance >= 2 * k)
            double++;
        if (distance >= 4 * k)
            quad++;
        mark(i + 1, 1);
        last.set(key, i + 1);
    }
    return { cold: last.size, base, double, quad };
}
function parseBatch(text) {
    if (text.length > 32000000)
        throw new RangeError("Input exceeds 32 million characters");
    // Reject lossy coercions such as 1e-400 becoming zero or a fraction
    // near MAX_SAFE_INTEGER silently rounding to a whole number.
    if (/[.eE]/.test(text))
        throw new TypeError("Use whole numbers without decimals or exponents.");
    const values = JSON.parse(text);
    if (!Array.isArray(values))
        throw new TypeError("Expected a JSON array");
    return values;
}
export function run(text, parameter) {
    return analyze(parseBatch(text), parameter);
}
// Keep the core API stable while making the browser export self-describing.
export function operationalReport(text, parameter) {
    const values = parseBatch(text);
    const report = analyze(values, parameter);
    const count = values.length;
    return { ...report, observations: count, slots: parameter, baseMissPercent: 100 * report.base / count, missesSavedByDoubling: report.base - report.double, additionalSavingsAtQuadruple: report.double - report.quad };
}
