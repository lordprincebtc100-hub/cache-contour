# Cache Size Comparison

[Open the calculator](https://lordprincebtc100-hub.github.io/cache-contour/) · [Technical design](docs/ARCHITECTURE.md)

## Would more storage save repeated trips?

Think of a desk with room for only a few files. If a file is on the desk, you can use it immediately. Otherwise you have to fetch it from a cabinet. Computers use a similar shortcut called a cache.

## How it works

Give each file a number and list those numbers in the order you used the files. When the desk is full, the file you have gone longest without using makes way for the next one. The tool works out how often you would need the cabinet with three different desk sizes.

## Try it in your browser

1. Copy `[1,2,1,3,2,1,3]` into the box, including the square brackets.
2. Set base capacity to 2 items.
3. Select **Analyze**. Your browser does the calculation on your device.

**Reading the report** — Base shows 6 trips with two spaces. Double and Quad each show 3 trips with four and eight spaces. Cold shows the 3 first visits to different files. Those visits already count in each total.

Four spaces work just as well as eight for this list. The comparison assumes every file takes one space, nothing expires and the desk starts empty.

Choose **Download JSON** to save a copy of the results as a text file, or **Clear** to start again.

---

## Cache capacity and compulsory misses

Alternating between two keys produces four misses with a one-slot cache. Two slots reduce this to the two initial misses. Four slots offer no further benefit.

[Calculation](src/engine.ts) · [Regression test](tests/check.mjs) · [Related work: Peak Traffic Finder](https://github.com/lordprincebtc100-hub/burst-ledger) · [Portfolio](https://github.com/lordprincebtc100-hub/data-analysis-portfolio)

## Developer quickstart

Install Node.js 24 and run from the repository root.

```sh
npm ci
npm test
python3 -m http.server 8080 --bind 127.0.0.1 --directory dist
```

Open http://127.0.0.1:8080 in a modern browser. On Windows use `py -3` for Python. Paste `[1,2,1,3,2,1,3]` and choose **Analyze** with default settings. Expect `{"cold": 3, "base": 3, "double": 3, "quad": 3}`. Download the report as JSON or clear the form.

## Contract

Numeric object IDs in access order. Use nonnegative JavaScript safe integers. Base capacity (items) defaults to 64. Use an integer from 1 through 2,147,483,647. Supply 1 through 1,000,000 entries and at most 32 million characters to the text interface. Send integer literals without decimals or exponents. JSON numbers are parsed as IEEE 754 doubles before validation.

Keep one marker per distinct key at its latest position. A prefix query through the old marker counts keys no newer than that access. Subtract from distinct keys to count intervening distinct objects. A distance at least capacity means eviction. Move the marker after querying. Report cold misses separately and include them in each miss count at base, twice and four times base. O(n log n) time and O(n) memory. Assumes equal object sizes, cold start and no TTL. A single small cache may be cheaper to simulate directly.

## Integration

```js
import { analyze } from "./dist/engine.js"
console.log(analyze([1,2,1,3,2,1,3]))
```

Use `run(text)` for JSON. Invalid inputs throw synchronously. Both functions leave caller arrays unchanged. Use `npm run build` before importing. The package exports the engine and its declarations.

**Batch pipeline** — feed a single JSON array from an export job. The optional argument overrides the default parameter where applicable.

```sh
node examples/batch.mjs < batch.json > report.json
```

**Observability pipeline** — extract `objectId` from each newline-delimited JSON record and emit Prometheus text samples at default settings. Use one independent batch per invocation. Stage the output in a temporary file and rename on success for a node_exporter textfile collector.

```sh
node examples/telemetry.mjs < events.ndjson > report.tmp && mv report.tmp report.prom
```

Example events.ndjson

```jsonl
{"objectId": 1}
{"objectId": 2}
{"objectId": 1}
{"objectId": 3}
{"objectId": 2}
{"objectId": 1}
{"objectId": 3}
```

## Benchmark

Run `npm run bench`. This snapshot uses 50,000 synthetic observations, seed 17, default settings, five warmups and 31 timed calls per isolated Node process. Throughput uses median time. Peak resident memory includes the runtime, input generation and warmups. The engine validates input while the independent reference assumes valid data. Parsing and rendering are excluded. Hardware and scheduler load affect these numbers.

v24.22.3 linux x64 INTEL(R) XEON(R) PLATINUM 8573C

| Method | Median ms | p95 ms | Rows/s | Peak RSS MiB |
|---|---:|---:|---:|---:|
| Fenwick reuse index | 84.945 | 141.902 | 588619 | 46.5 |
| Three Map LRU replays | 100.161 | 154.427 | 499195 | 42.8 |

## Deployment and maintenance

Run `npm run build` and publish only `dist/` on an HTTPS static host with JavaScript MIME types and module workers enabled. [Live application](https://lordprincebtc100-hub.github.io/cache-contour/). GitHub Pages publishes the root of main on push. Run `npm test` and commit the refreshed root HTML, JavaScript and CSS alongside source changes. CI checks those files on three operating systems. Branch publishing runs independently of CI. The manual deploy job is for installations configured with GitHub Actions as the Pages source. See [architecture](docs/ARCHITECTURE.md), [contributing](CONTRIBUTING.md), [security](SECURITY.md) and [MIT license](LICENSE).

## Release and privacy

Assumes equal-size entries with no expiration and an empty starting cache. See the [deployment, data handling and recovery checklist](RELEASE.md).

## Operational report

Compare misses saved at each capacity step. Quadruple savings are incremental over double capacity. The baseline model counts accesses equally.

### Optional cache cost tradeoff
Supply both the fixed cost of one provisioned slot over the trace's period and the additional cost of one missed access, in the same currency's minor unit (e.g. pence or cents). Each integer must be 0–1,000,000. For the trace `[1,2,1,3,2,1,3]`, base capacity 2, slot cost 10 and miss cost 100, the modelled totals for 2, 4 and 8 slots are 620, 340 and 380 minor units: choose 4 out of these three scenarios, with a 280-unit savings versus base. Totals include all compulsory misses. With costlier slots or cheaper misses, the smallest cache can be preferable. Equal totals choose the smallest capacity. Leave both cost fields empty for the original analysis.

The simple model is provisioned slots × slot cost + misses × additional miss cost, for a single comparable trace period and currency. Do not double-count costs; it assumes equal-size objects, cold-start LRU, no TTL and a constant marginal cost of every miss. It is not a cloud bill, future cost guarantee, latency/capacity promise, or globally optimal cache configuration. Validate the estimated inputs and representative production-like trace before deciding. Node users can call `costTradeoffReport(text, baseSlots, { slotCostMinorUnits: 10, missCostMinorUnits: 100 })`; original `run`, `analyze`, and `operationalReport` are unchanged. Integer totals are exact under the documented bounds. The browser JSON export includes the observation count. The existing run and analyze functions retain their original result shape.
