# Changelog

## v0.1.0 — 2026-05-26

- Initial release: aggregate cost-annotated OTel GenAI spans (the shape `llm-cost-span-exporter` produces) into daily, per-(provider, model) rollups.
- Library API: `rollup(envelope, opts)` / `rollupSpans(spans, opts)` returning a `RollupReport` with rows + totals + observed time window.
- Output formatters: `toMarkdown(report)` (GitHub-flavored table) and `toConfigMap(report, name, opts)` emitting a Kubernetes ConfigMap manifest in the exact shape `llm-cost-budget-operator` consumes via `spec.costSource` (one key with the accumulated USD spend as a number string).
- CLI (`otel-genai-rollup <export.json>`) with `--format json|md|configmap`, `--bucket day|month|all`, ConfigMap name/namespace/key flags, `--out FILE`.
- Closes the GenAI FinOps pipeline (lane #2): normalizer → exporter → validator → **rollup** → budget operator.
- Node 20/22 CI (lint, typecheck, coverage, build, demo, `npm audit`), AGPL-3.0-or-later, Dependabot.
