import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import { rollup, rollupSpans } from "../src/rollup.js";
import { toConfigMap, toMarkdown } from "../src/format.js";
import type { OtlpExport, OtlpSpan } from "../src/types.js";

const here = fileURLToPath(new URL(".", import.meta.url));
const fixture = (name: string): OtlpExport =>
  JSON.parse(readFileSync(`${here}/../fixtures/${name}`, "utf8")) as OtlpExport;

describe("rollup", () => {
  it("groups by (date, provider, model) and sums tokens + cost", () => {
    const r = rollup(fixture("cost-annotated-spans.json"));
    expect(r.spans).toBe(4);
    // 3 spans on 2026-05-22 (openai gpt-4o-mini x2, anthropic claude x1)
    // 1 span on 2026-05-23 (openai experimental-model)
    expect(r.rows).toHaveLength(3);

    const gpt = r.rows.find((x) => x.model === "gpt-4o-mini");
    expect(gpt?.spans).toBe(2);
    expect(gpt?.inputTokens).toBe(812 + 1024);
    expect(gpt?.outputTokens).toBe(146 + 256);
    expect(gpt?.costUSD).toBeCloseTo(0.000211 + 0.000307, 6);
    expect(gpt?.allUnpriced).toBe(false);

    const exp = r.rows.find((x) => x.model === "experimental-model");
    expect(exp?.allUnpriced).toBe(true);
    expect(exp?.costUSD).toBe(0);
  });

  it("computes correct totals", () => {
    const r = rollup(fixture("cost-annotated-spans.json"));
    expect(r.totals.spans).toBe(4);
    expect(r.totals.costUSD).toBeCloseTo(0.000211 + 0.000307 + 0.0675, 6);
  });

  it("reports the time window when start times exist", () => {
    const r = rollup(fixture("cost-annotated-spans.json"));
    expect(r.window?.from).toBeDefined();
    expect(r.window?.to).toBeDefined();
    expect(r.window!.from < r.window!.to).toBe(true);
  });

  it("respects bucket=month", () => {
    const r = rollup(fixture("cost-annotated-spans.json"), { bucket: "month" });
    for (const row of r.rows) {
      expect(row.date).toMatch(/^\d{4}-\d{2}$/);
    }
    expect(r.totals.spans).toBe(4);
  });

  it("respects bucket=all", () => {
    const r = rollup(fixture("cost-annotated-spans.json"), { bucket: "all" });
    for (const row of r.rows) expect(row.date).toBe("all");
    // 3 distinct (provider, model) pairs collapsed into single buckets
    expect(r.rows).toHaveLength(3);
  });

  it("skips spans with no cost signal whatsoever", () => {
    const env: OtlpExport = {
      resourceSpans: [{ scopeSpans: [{ spans: [{ name: "noop", attributes: [] }] }] }]
    };
    expect(rollup(env).spans).toBe(0);
  });

  it("falls back to today's date when startTimeUnixNano is missing", () => {
    const span: OtlpSpan = {
      attributes: [
        { key: "gen_ai.provider.name", value: { stringValue: "openai" } },
        { key: "gen_ai.request.model", value: { stringValue: "gpt-4o" } },
        { key: "gen_ai.usage.input_tokens", value: { intValue: "10" } },
        { key: "gen_ai.usage.output_tokens", value: { intValue: "5" } },
        { key: "gen_ai.usage.cost", value: { doubleValue: 0.0001 } }
      ]
    };
    const r = rollupSpans([span]);
    expect(r.rows).toHaveLength(1);
    expect(r.rows[0].date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(r.window).toBeUndefined();
  });

  it("handles empty envelopes", () => {
    expect(rollup({}).spans).toBe(0);
    expect(rollup({ resourceSpans: [{}] }).spans).toBe(0);
    expect(rollup({ resourceSpans: [{ scopeSpans: [{}] }] }).spans).toBe(0);
  });

  it("prefers gen_ai.response.model over gen_ai.request.model", () => {
    const span: OtlpSpan = {
      startTimeUnixNano: "1747958400000000000",
      attributes: [
        { key: "gen_ai.provider.name", value: { stringValue: "openai" } },
        { key: "gen_ai.request.model", value: { stringValue: "gpt-4o" } },
        { key: "gen_ai.response.model", value: { stringValue: "gpt-4o-2024-11-20" } },
        { key: "gen_ai.usage.input_tokens", value: { intValue: "10" } },
        { key: "gen_ai.usage.output_tokens", value: { intValue: "5" } },
        { key: "gen_ai.usage.cost", value: { doubleValue: 0.0001 } }
      ]
    };
    expect(rollupSpans([span]).rows[0].model).toBe("gpt-4o-2024-11-20");
  });

  it("defaults provider/model to 'unknown' when absent", () => {
    const span: OtlpSpan = {
      startTimeUnixNano: "1747958400000000000",
      attributes: [
        { key: "gen_ai.usage.input_tokens", value: { intValue: "10" } },
        { key: "gen_ai.usage.output_tokens", value: { intValue: "5" } },
        { key: "gen_ai.usage.cost", value: { doubleValue: 0.0001 } }
      ]
    };
    const r = rollupSpans([span]);
    expect(r.rows[0].provider).toBe("unknown");
    expect(r.rows[0].model).toBe("unknown");
  });
});

describe("toMarkdown", () => {
  it("renders a table when rows are present", () => {
    const md = toMarkdown(rollup(fixture("cost-annotated-spans.json")));
    expect(md).toContain("| date |");
    expect(md).toContain("gpt-4o-mini");
    expect(md).toContain("**Total:**");
  });

  it("shows '—' for unpriced rows", () => {
    const md = toMarkdown(rollup(fixture("cost-annotated-spans.json")));
    expect(md).toContain("experimental-model");
    expect(md).toMatch(/experimental-model.*—/);
  });

  it("handles the empty case", () => {
    const md = toMarkdown({ spans: 0, rows: [], totals: { spans: 0, inputTokens: 0, outputTokens: 0, costUSD: 0 } });
    expect(md).toContain("No GenAI spans found");
  });
});

describe("toConfigMap", () => {
  it("emits a valid ConfigMap shape with spend rounded to 2dp", () => {
    const r = rollup(fixture("cost-annotated-spans.json"));
    const cm = toConfigMap(r, "llm-spend", { namespace: "finops", key: "spendUSD" });
    expect(cm).toContain("apiVersion: v1");
    expect(cm).toContain("kind: ConfigMap");
    expect(cm).toContain("name: llm-spend");
    expect(cm).toContain("namespace: finops");
    expect(cm).toContain(`spendUSD: "${r.totals.costUSD.toFixed(2)}"`);
    expect(cm).toContain("app.kubernetes.io/managed-by: otel-genai-rollup");
  });

  it("defaults namespace and key", () => {
    const cm = toConfigMap(
      { spans: 0, rows: [], totals: { spans: 0, inputTokens: 0, outputTokens: 0, costUSD: 12.5 } },
      "x"
    );
    expect(cm).toContain("namespace: default");
    expect(cm).toContain(`spendUSD: "12.50"`);
  });
});
