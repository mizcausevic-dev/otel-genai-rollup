# Security Policy

`otel-genai-rollup` is a pure-transform library and CLI: it reads OTLP/JSON spans and emits a JSON, Markdown, or Kubernetes ConfigMap rollup. No network listener, no remote fetch, no execution of user-supplied code.

The input may include trace metadata that's sensitive in your environment (model names, token counts, prompt content if your exporter records it). The rollup itself does not include prompt or completion text — only the aggregate token counts and the cost number — but be deliberate about where you store the input file and the report.

## Supported versions

Only the latest tagged release is supported.

## Reporting a vulnerability

Please use GitHub Security Advisories for private disclosure:

- [Open a security advisory](https://github.com/mizcausevic-dev/otel-genai-rollup/security/advisories/new)

Do not file public issues for security reports.
