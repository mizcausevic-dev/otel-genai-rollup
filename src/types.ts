// Read cost-annotated OTel GenAI spans (the shape llm-cost-span-exporter produces)
// and aggregate them into daily, per-model rollups.

export type OtlpAttrValue =
  | { stringValue: string }
  | { intValue: string }
  | { doubleValue: number }
  | { boolValue: boolean };

export interface OtlpAttribute {
  key: string;
  value: OtlpAttrValue;
}

export interface OtlpSpan {
  name?: string;
  kind?: number;
  startTimeUnixNano?: string;
  endTimeUnixNano?: string;
  attributes?: OtlpAttribute[];
}

export interface OtlpExport {
  resourceSpans?: Array<{
    scopeSpans?: Array<{
      spans?: OtlpSpan[];
    }>;
  }>;
}

/** One row of the rollup, keyed by (date, provider, model). */
export interface RollupRow {
  /** UTC date in YYYY-MM-DD form, derived from the span's startTimeUnixNano. */
  date: string;
  provider: string;
  model: string;
  /** Spans contributing to this row. */
  spans: number;
  inputTokens: number;
  outputTokens: number;
  /** Sum of `gen_ai.usage.cost` across spans in the group. Currency from the first span. */
  costUSD: number;
  /** True iff every span in the group had `gen_ai.usage.cost_unpriced = true`. */
  allUnpriced: boolean;
  /** Currency code observed (default "USD"). */
  currency: string;
}

export interface RollupReport {
  spans: number;
  rows: RollupRow[];
  totals: {
    spans: number;
    inputTokens: number;
    outputTokens: number;
    costUSD: number;
  };
  /** ISO range of startTimeUnixNano across spans, when any span had a start time. */
  window?: { from: string; to: string };
}

export interface RollupOptions {
  /** Override the date bucket — defaults to UTC YYYY-MM-DD from startTimeUnixNano. */
  bucket?: "day" | "month" | "all";
}
