# otel-genai-rollup

Aggregate cost-annotated OpenTelemetry GenAI spans into daily, per-(provider, model) rollups. Closes the GenAI FinOps pipeline: from raw spans → spend ConfigMap consumed by [`llm-cost-budget-operator`](https://github.com/mizcausevic-dev/llm-cost-budget-operator).

> Status: v0.1.0 — Node 20/22 supported, library + CLI.

## Pipeline

```
raw provider logs
  └── [agent-trace-normalizer]      ──▶ canonical usage records
        └── [llm-cost-span-exporter] ──▶ OTLP/JSON GenAI spans (with cost extension attrs)
              └── [otel-genai-validator] ──▶ semconv conformance
              └── [otel-genai-rollup]    ──▶ daily ConfigMap / Markdown summary
                    └── [llm-cost-budget-operator] ──▶ K8s budget posture
```

## CLI

```
npx otel-genai-rollup <export.json> [--format json|md|configmap]
                                    [--bucket day|month|all]
                                    [--configmap-name NAME --configmap-namespace NS --configmap-key KEY]
                                    [--out FILE]
```

**Markdown table:**

```
$ otel-genai-rollup spans.json --format md
| date       | provider  | model         | spans | input tokens | output tokens | cost (USD) |
|------------|-----------|---------------|------:|-------------:|--------------:|-----------:|
| 2026-05-22 | anthropic | claude-opus-4-7 |   1 |         2500 |           400 |     $0.07  |
| 2026-05-22 | openai    | gpt-4o-mini   |     2 |         1836 |           402 |     $0.0005 |
| 2026-05-23 | openai    | experimental-model | 1 |         500 |           120 |     —      |

**Total:** 4 spans · 4836 input tokens · 922 output tokens · $0.07
```

**Kubernetes ConfigMap** (what `llm-cost-budget-operator` reads):

```
$ otel-genai-rollup spans.json --format configmap --configmap-name llm-spend --configmap-namespace finops
apiVersion: v1
kind: ConfigMap
metadata:
  name: llm-spend
  namespace: finops
  labels:
    app.kubernetes.io/managed-by: otel-genai-rollup
data:
  spendUSD: "0.07"
```

That ConfigMap is exactly the shape declared by an `LLMCostBudget`:

```yaml
apiVersion: finops.kineticgain.dev/v1alpha1
kind: LLMCostBudget
spec:
  monthlyLimitUSD: "1500.00"
  costSource:
    configMapName: llm-spend
    key: spendUSD
  warnThresholdPercent: 80
```

## Library

```ts
import { rollup, toMarkdown, toConfigMap } from "otel-genai-rollup";

const report = rollup(otlp); // OTLP/JSON envelope
console.log(report.totals.costUSD);   // 0.0680
console.log(report.rows[0].model);    // "claude-opus-4-7"
console.log(toMarkdown(report));
console.log(toConfigMap(report, "llm-spend", { namespace: "finops" }));
```

## What it reads

The rollup expects spans annotated with the OTel GenAI semantic conventions plus the cost extension attributes emitted by `llm-cost-span-exporter`:

| Attribute | Used for |
|---|---|
| `gen_ai.provider.name` | group key |
| `gen_ai.response.model` / `gen_ai.request.model` | group key (response preferred) |
| `gen_ai.usage.input_tokens` / `output_tokens` | summed per group |
| `gen_ai.usage.cost` | summed per group |
| `gen_ai.usage.cost_unpriced` | row-level "—" marker |
| `gen_ai.usage.cost_currency` | currency code (default `USD`) |
| `span.startTimeUnixNano` | UTC date bucket |

Spans with no cost signal at all are dropped (they're not part of the FinOps surface).

## Develop

```
npm install
npm run lint && npm run typecheck && npm run coverage && npm run build
npm run demo
```

## License

[AGPL-3.0-or-later](LICENSE)
