import type { CacheCosts } from "./engine.js";
import { costTradeoffReport, operationalReport } from "./engine.js";
export type RequestData = { text: string; parameter: number; costs?: CacheCosts };
export type Reply = { report: ReturnType<typeof operationalReport> | ReturnType<typeof costTradeoffReport> } | { error: string };
export function handle({ text, parameter, costs }: RequestData): Reply {
  try {
    return { report: costs === undefined ? operationalReport(text, parameter) : costTradeoffReport(text, parameter, costs) };
  } catch (e) {
    return {
      error:
        e instanceof SyntaxError
          ? "Invalid JSON. Check brackets and commas."
          : e instanceof Error
            ? e.message
            : "Analysis failed",
    };
  }
}
self.onmessage = (event: MessageEvent<RequestData>) =>
  self.postMessage(handle(event.data));
