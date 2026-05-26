#!/usr/bin/env node
import { readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

import { rollup } from "./rollup.js";
import { toConfigMap, toMarkdown } from "./format.js";
import type { OtlpExport, RollupOptions } from "./types.js";

type Format = "json" | "md" | "configmap";

interface Args {
  input?: string;
  out?: string;
  format: Format;
  bucket: RollupOptions["bucket"];
  configMapName?: string;
  configMapNamespace?: string;
  configMapKey?: string;
  help: boolean;
}

const FORMATS: Format[] = ["json", "md", "configmap"];
const BUCKETS: NonNullable<RollupOptions["bucket"]>[] = ["day", "month", "all"];

function parseArgs(argv: string[]): Args {
  const args: Args = { format: "json", bucket: "day", help: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "-h" || a === "--help") args.help = true;
    else if (a === "--out") args.out = argv[++i];
    else if (a === "--format") {
      const v = argv[++i] as Format;
      if (!FORMATS.includes(v)) throw new Error(`--format must be one of: ${FORMATS.join(", ")}`);
      args.format = v;
    } else if (a === "--bucket") {
      const v = argv[++i] as NonNullable<RollupOptions["bucket"]>;
      if (!BUCKETS.includes(v)) throw new Error(`--bucket must be one of: ${BUCKETS.join(", ")}`);
      args.bucket = v;
    } else if (a === "--configmap-name") args.configMapName = argv[++i];
    else if (a === "--configmap-namespace") args.configMapNamespace = argv[++i];
    else if (a === "--configmap-key") args.configMapKey = argv[++i];
    else if (!a.startsWith("-")) args.input = a;
    else throw new Error(`Unknown option: ${a}`);
  }
  return args;
}

const HELP = `otel-genai-rollup — aggregate OTel GenAI spans (with cost) into a daily summary

Usage:
  otel-genai-rollup <export.json> [--format json|md|configmap]
                                  [--bucket day|month|all]
                                  [--configmap-name NAME --configmap-namespace NS --configmap-key KEY]
                                  [--out FILE]

Input:
  OTLP/JSON export — the shape produced by llm-cost-span-exporter (or any OTel
  pipeline emitting GenAI spans with the cost extension attribute).

Outputs:
  json       — full rollup report with per-(date, provider, model) rows + totals
  md         — GitHub-flavored Markdown table
  configmap  — Kubernetes ConfigMap manifest that llm-cost-budget-operator
               consumes via spec.costSource (data.spendUSD = "1234.56")`;

export function run(argv: string[]): number {
  let args: Args;
  try {
    args = parseArgs(argv);
  } catch (e) {
    process.stderr.write(`${(e as Error).message}\n`);
    return 2;
  }
  if (args.help || !args.input) {
    process.stdout.write(`${HELP}\n`);
    return args.help ? 0 : 2;
  }

  let payload: OtlpExport;
  try {
    payload = JSON.parse(readFileSync(args.input, "utf8")) as OtlpExport;
  } catch (e) {
    process.stderr.write(`error reading input: ${(e as Error).message}\n`);
    return 2;
  }

  const report = rollup(payload, { bucket: args.bucket });

  let out: string;
  if (args.format === "json") {
    out = JSON.stringify(report, null, 2);
  } else if (args.format === "md") {
    out = toMarkdown(report);
  } else {
    if (!args.configMapName) {
      process.stderr.write(`--format configmap requires --configmap-name\n`);
      return 2;
    }
    out = toConfigMap(report, args.configMapName, {
      namespace: args.configMapNamespace,
      key: args.configMapKey
    });
  }

  if (args.out) writeFileSync(args.out, `${out}\n`, "utf8");
  else process.stdout.write(`${out}\n`);
  return 0;
}

const invokedDirectly =
  process.argv[1] !== undefined &&
  import.meta.url === pathToFileURL(process.argv[1]).href;

if (invokedDirectly) {
  try {
    process.exit(run(process.argv.slice(2)));
  } catch (e) {
    process.stderr.write(`fatal: ${(e as Error).message}\n`);
    process.exit(2);
  }
}
