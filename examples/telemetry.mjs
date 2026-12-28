import { createInterface } from "node:readline";
import { analyze } from "../dist/engine.js";
const rows = [];
for await (const line of createInterface({ input: process.stdin })) {
  if (rows.length === 1000000)
    throw new RangeError("Split input into independent batches");
  rows.push(JSON.parse(line).objectId);
}
for (const [key, value] of Object.entries(analyze(rows)))
  console.log("cache_contour_" + key + " " + value);
