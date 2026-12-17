# Unite4AI API (Cloudflare Worker)

Hono + TypeScript edge API for registry search and verification metadata.

## Endpoints

| Route | Description |
|-------|-------------|
| `GET /api/health` | Liveness check (`{ ok: true, ... }`) |
| `POST /api/vitals` | Accepts browser vitals and returns 204; stores nothing |
| `GET /api/v1/models` | List models (`?q=`, `?domain=`, `?min_openness=`) |
| `GET /api/v1/models/:id` | Model detail |
| `GET /api/v1/datasets` | List datasets |
| `GET /api/v1/datasets/:id` | Dataset detail |
| `GET /api/v1/search?q=` | Search models + datasets |
| `GET /api/v1/artifacts/:key` | Small eval bundles; returns 503 unless an `ARTIFACTS` R2 binding is configured |
| `POST /api/v1/verify/sha256` | Verify command metadata |

## Local development

```bash
cd apps/api
bun run sync:d1          # refresh registry snapshot from markdown content
bun run dev              # wrangler dev, serving the snapshot
```

## Deploy

`bun run deploy` regenerates the snapshot, then deploys. Route the worker to `https://unite4ai.com/api/*`.

With no D1 binding in `wrangler.toml` (the default), the worker serves registry data from the bundled `registry-snapshot.json`. To serve from D1 instead:

1. Create the database: `wrangler d1 create unite4ai-registry`
2. Uncomment the `[[d1_databases]]` block in `wrangler.toml` and set its `database_id`
3. Apply migrations: `wrangler d1 migrations apply unite4ai-registry --remote`
4. Load the cards: `bun run sync:d1:remote` (upserts every model and dataset, removes rows whose card is gone)
5. Deploy: `bun run deploy`

For a local D1, use `--local` in step 3 and `bun run sync:d1 -- --local` in step 4.

The `Sync registry to D1` workflow regenerates the snapshot on pushes to `main` that change `apps/web/src/content/**` or `packages/**`. It syncs the remote D1 database only when the repository variable `CF_D1_SYNC_ENABLED` is `true`.

## Cost

Free tier: 100k requests/day on Cloudflare Workers.
