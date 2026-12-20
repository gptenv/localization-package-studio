# Localization Package Studio

A multilingual subtitle delivery review service for media teams. Check track timing, reading speed, language coverage and required asset names. Convert and retime SRT or WebVTT, compare tracks, and export normalized WebVTT plus a CSV findings report.

## Run

Node 22 or newer is required. Run `npm ci`, `npm test` and `npm run build`. Deploy a dedicated Worker with `npx wrangler deploy worker.mjs --name localization-package-studio --compatibility-date 2026-12-20 --compatibility-flag nodejs_compat` after authenticating Wrangler. No storage bindings are required.

## Hosted endpoint

The [preview service](https://localization-package-studio-gptenv-x402-catalog.defcronyke.workers.dev/) runs on a Cloudflare version URL. The account reached its Worker creation limit, so the dedicated Worker could not be created. This URL may expire under version retention. The [MCP endpoint](https://localization-package-studio-gptenv-x402-catalog.defcronyke.workers.dev/mcp) provides eight tools.

## Free and paid

The free browser preview and MCP inspection accept up to two tracks. Individual parsing, auditing, conversion, comparison, temporal alignment and timing estimation are available as tools. A report for up to 12 tracks is US$3 at `POST /v1/delivery-report` via x402 USDC on Base. The report includes normalized WebVTT and a findings CSV. Send JSON with `tracks` containing `language` and `text`, plus optional `expectedLanguages`, `assets`, `requiredAssets`, `thresholds` and `tolerance` in milliseconds.

Comparisons match cue positions. Split or merged cues need human review. Asset checks compare supplied filenames and do not inspect media contents. No audio transcription or translation is performed.

Stripe checkout uses `POST /v1/checkout` with the report input, then `POST /v1/stripe-report` with the same input and the `stripe-checkout-session` header. Configure `STUDIO_STRIPE_SECRET_KEY` for the desired Stripe account first. Manual payment instructions are at `/payments` and require manual matching and delivery. No payment has been verified on this deployment.

## License

MIT. See LICENSE.
