import type { RollupReport } from "./types.js";

/** Format the rollup as a GitHub-flavored Markdown table. */
export function toMarkdown(report: RollupReport): string {
  if (report.rows.length === 0) {
    return `_No GenAI spans found._\n\nTotal cost: \`$0.00\``;
  }
  const lines: string[] = [];
  lines.push(`| date | provider | model | spans | input tokens | output tokens | cost (USD) |`);
  lines.push(`|---|---|---|---:|---:|---:|---:|`);
  for (const r of report.rows) {
    const cost = r.allUnpriced ? "—" : formatUSD(r.costUSD);
    lines.push(
      `| ${r.date} | ${r.provider} | ${r.model} | ${r.spans} | ${r.inputTokens} | ${r.outputTokens} | ${cost} |`
    );
  }
  lines.push(``);
  lines.push(
    `**Total:** ${report.totals.spans} spans · ${report.totals.inputTokens} input tokens · ${report.totals.outputTokens} output tokens · ${formatUSD(report.totals.costUSD)}`
  );
  return lines.join("\n");
}

/**
 * Emit a Kubernetes ConfigMap manifest matching the shape `llm-cost-budget-operator`
 * consumes via `spec.costSource` — a single key whose value is the accumulated USD
 * spend as a number string. By default uses key `spendUSD`; override via `key`.
 */
export function toConfigMap(report: RollupReport, name: string, opts: { namespace?: string; key?: string } = {}): string {
  const key = opts.key ?? "spendUSD";
  const ns = opts.namespace ?? "default";
  const spend = report.totals.costUSD.toFixed(2);
  return `apiVersion: v1
kind: ConfigMap
metadata:
  name: ${name}
  namespace: ${ns}
  labels:
    app.kubernetes.io/managed-by: otel-genai-rollup
data:
  ${key}: "${spend}"
`;
}

function formatUSD(n: number): string {
  const sign = n < 0 ? "-" : "";
  const abs = Math.abs(n);
  return `${sign}$${abs.toFixed(abs < 1 ? 4 : 2)}`;
}
