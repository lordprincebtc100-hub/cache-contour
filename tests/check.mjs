import test from "node:test";
import assert from "node:assert/strict";
import { analyze, run } from "../dist/engine.js";
import { generate, reference } from "../benchmarks/reference.mjs";
const sample = [1, 2, 1, 3, 2, 1, 3];
test("input contract", () => {
  for (const bad of [
    [],
    [null],
    [Infinity],
    [1.2],
    [{}],
    new Array(1000001),
    new Array(2),
    [-1],
  ])
    assert.throws(() => analyze(bad));
  for (const k of [0, -1, 1.2, Infinity, 2147483648])
    assert.throws(() => analyze(sample, k));
  for (const text of ["null", "{", "[]", " ".repeat(32000001)])
    assert.throws(() => run(text));
});
test("differential replay and immutability", () => {
  for (let seed = 1; seed <= 500; seed++) {
    const a = generate((seed % 150) + 1, seed),
      k = (seed % 40) + 1;
    const before = structuredClone(a);
    assert.deepEqual(analyze(a, k), reference(a, k));
    assert.deepEqual(a, before);
  }
});
test("ties, boundaries, reversed order and singleton", () => {
  for (const a of [
    sample,
    [...sample].reverse(),
    [sample[0]],
    Array(101).fill(sample[0]),
  ])
    for (const k of [1, 2, 1000, 2147483647])
      assert.deepEqual(run(JSON.stringify(a), k), reference(a, k));
});
test("worker integration", async () => {
  globalThis.self = globalThis;
  await import("../dist/worker.js");
  for (const text of ["{", "[]", JSON.stringify(sample)]) {
    let result;
    globalThis.postMessage = (x) => (result = x);
    self.onmessage({ data: { text, parameter: 64 } });
    if (text.length > 2) {
      assert.equal(result.report.observations, sample.length);
      for (const [field, value] of Object.entries(reference(sample)))
        assert.equal(result.report[field], value);
    }
    else assert.ok(result.error);
  }
});

test("form lifecycle and download", async () => {
  const nodes = new Map();
  const element = () => ({
    remove() {},
    replaceChildren() {},
    append() {},
    removeAttribute(key) {
      delete this[key];
    },
  });
  globalThis.document = {
    createElement: element,
    querySelector(key) {
      if (!nodes.has(key)) nodes.set(key, element());
      return nodes.get(key);
    },
  };
  let active;
  globalThis.Worker = class {
    constructor() {
      active = this;
    }
    terminate() {}
    postMessage(msg) {
      this.message = msg;
    }
  };
  await import("../dist/app.js");
  const form = nodes.get("form"),
    submit = () => form.onsubmit({ preventDefault() {} });
  nodes.get("textarea").value = JSON.stringify(sample);
  nodes.get("#parameter").valueAsNumber = 1;
  submit();
  assert.equal(active.message.parameter, 1);
  active.onmessage({ data: { report: analyze(sample, 1) } });
  assert.equal(nodes.get("a").hidden, false);
  form.onreset();
  assert.equal(nodes.get("a").hidden, true);
  submit();
  active.onmessage({ data: { error: "Invalid" } });
  assert.equal(nodes.get("output").textContent, "Invalid");
  submit();
  const old = active;
  submit();
  old.onerror();
  assert.match(nodes.get("output").textContent, /Calculating/);
  active.onerror();
  assert.match(nodes.get("output").textContent, /unavailable/);
  globalThis.Worker = class {
    constructor() {
      throw Error("disabled");
    }
  };
  submit();
  assert.match(nodes.get("output").textContent, /Unable/);
});

test("reject decimal and exponent coercion", () => {
  for (const s of ["[1e-400]", "[9007199254740990.1]"])
    assert.throws(() => run(s), /whole numbers/);
});

test("Cache capacity and compulsory misses", () => {
  assert.deepEqual(analyze([1, 2, 1, 2], 1), { cold: 2, base: 4, double: 2, quad: 2 });
});

test("operational report includes the decision context", async () => {
  const { operationalReport } = await import("../dist/engine.js");
  const report = operationalReport("[1,2,1,2]", 1);
  assert.equal(report.missesSavedByDoubling, 2);
  assert.throws(() => operationalReport("[1e-400]", 1));
});

test("cache cost tradeoff selects four slots rather than overprovisioning", async () => {
  const { costTradeoffReport } = await import("../dist/engine.js");
  const r = costTradeoffReport("[1,2,1,3,2,1,3]", 2, {slotCostMinorUnits:10,missCostMinorUnits:100});
  assert.equal(r.baseTotalCostMinorUnits,620);
  assert.equal(r.doubleTotalCostMinorUnits,340);
  assert.equal(r.quadrupleTotalCostMinorUnits,380);
  assert.equal(r.lowestModelledCostSlots,4);
  assert.equal(r.lowestModelledCostMisses,3);
  assert.equal(r.lowestModelledCostMinorUnits,340);
  assert.equal(r.savingsVsBaseMinorUnits,280);
});
test("costly provisioned slots favor base; ties prefer smaller capacity", async () => {
  const { costTradeoffReport } = await import("../dist/engine.js");
  const text="[1,2,1,3,2,1,3]";
  assert.equal(costTradeoffReport(text,2,{slotCostMinorUnits:100,missCostMinorUnits:1}).lowestModelledCostSlots,2);
  assert.equal(costTradeoffReport(text,2,{slotCostMinorUnits:0,missCostMinorUnits:100}).lowestModelledCostSlots,4);
  assert.equal(costTradeoffReport(text,2,{slotCostMinorUnits:0,missCostMinorUnits:0}).lowestModelledCostSlots,2);
  const r = costTradeoffReport("[1,2,3,4]",1,{slotCostMinorUnits:10,missCostMinorUnits:100});
  assert.equal(r.lowestModelledCostSlots,1); // cold misses can't be improved.
});
test("cost arithmetic matches independent LRU and bigint calculations", async () => {
  const { costTradeoffReport } = await import("../dist/engine.js");
  let state=17;
  function next() {state=(1664525*state+1013904223)>>>0; return state;}
  function lru(values,capacity) {
    const entries=new Map(); let misses=0;
    for (const value of values) {
      if (entries.has(value)) entries.delete(value);
      else {misses++; if(entries.size===capacity) entries.delete(entries.keys().next().value);}
      entries.set(value,true);
    }
    return misses;
  }
  for(let i=0;i<250;i++){
    const values=Array.from({length:1+next()%60},()=>next()%15);
    const base=1+next()%10, slot=next()%1000, miss=next()%1000;
    const capacities=[base,2*base,4*base];
    const totals=capacities.map(cap=>BigInt(cap)*BigInt(slot)+BigInt(lru(values, cap))*BigInt(miss));
    const min=totals.reduce((a,b)=>a<b?a:b);
    const r=costTradeoffReport(JSON.stringify(values),base,{slotCostMinorUnits:slot,missCostMinorUnits:miss});
    assert.deepEqual([r.baseTotalCostMinorUnits,r.doubleTotalCostMinorUnits,r.quadrupleTotalCostMinorUnits],totals.map(Number));
    assert.equal(r.lowestModelledCostSlots,capacities[totals.indexOf(min)]);
    assert.equal(r.lowestModelledCostMinorUnits,Number(min));
  }
  const huge=costTradeoffReport("[1]",2147483647,{slotCostMinorUnits:1000000,missCostMinorUnits:1000000});
  assert.equal(huge.quadrupleTotalCostMinorUnits,Number(2147483647n*4n*1000000n + 1000000n));
  assert.ok(Number.isSafeInteger(huge.quadrupleTotalCostMinorUnits));
});
test("cost model rejects invalid or missing units and preserves base report", async () => {
  const { costTradeoffReport, operationalReport } = await import("../dist/engine.js");
  for (const cost of [-1, 1.5, Infinity, 1000001, "10", undefined]) {
    assert.throws(() => costTradeoffReport("[1]",2,{slotCostMinorUnits:cost,missCostMinorUnits:1}));
    assert.throws(() => costTradeoffReport("[1]",2,{slotCostMinorUnits:1,missCostMinorUnits:cost}));
  }
  assert.throws(() => costTradeoffReport("[]",2,{slotCostMinorUnits:1,missCostMinorUnits:1}));
  assert.throws(() => costTradeoffReport("[1]",0,{slotCostMinorUnits:1,missCostMinorUnits:1}));
  assert.equal("lowestModelledCostSlots" in operationalReport("[1]",2),false);
  assert.deepEqual(run("[1]",2),{cold:1,base:1,double:1,quad:1});
});
test("cache worker supports optional model and partial inputs produce error", async () => {
  globalThis.self=globalThis;
  const { handle }=await import("../dist/worker.js");
  const r=handle({text:"[1,2,1,2]",parameter:1,costs:{slotCostMinorUnits:10,missCostMinorUnits:100}});
  assert.equal(r.report.lowestModelledCostSlots,2);
  assert.ok(handle({text:"[1]",parameter:1,costs:{slotCostMinorUnits:10}}).error);
});
