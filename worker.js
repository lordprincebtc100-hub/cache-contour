import { costTradeoffReport, operationalReport } from "./engine.js";
export function handle({ text, parameter, costs }) {
    try {
        return { report: costs === undefined ? operationalReport(text, parameter) : costTradeoffReport(text, parameter, costs) };
    }
    catch (e) {
        return {
            error: e instanceof SyntaxError
                ? "Invalid JSON. Check brackets and commas."
                : e instanceof Error
                    ? e.message
                    : "Analysis failed",
        };
    }
}
self.onmessage = (event) => self.postMessage(handle(event.data));
