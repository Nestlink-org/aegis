# AEGIS-X

Autonomous AI protection layer for real-time deepfake detection across social media platforms. AI agents verify content authenticity as it's uploaded, with blockchain-anchored proof of analysis.

## What It Does

- Detects synthetic/manipulated media (images, video, audio) using a 4-stage AI pipeline
- Simulates X (Twitter) and TikTok feeds with per-post AEGIS-X verification badges
- Anchors content hashes on Ethereum for tamper-proof records
- Lets users query the AI agent for natural-language explanations of detection results

## Tech Stack

- React 19 + TanStack Start (SSR)
- TanStack Router (file-based routing)
- TanStack Query (data fetching & polling)
- Tailwind CSS v4
- TypeScript
- Vite

## Routes

| Path | Description |
|------|-------------|
| `/` | Welcome page with animated headline and Amazon Nova branding |
| `/dashboard` | Main interface — upload, agent workflow, social feeds, verification details |

## Backend

Expects a FastAPI backend running at `http://127.0.0.1:8005`. See [`endpoints.md`](./endpoints.md) for the full API reference.

**Pipeline flow:**
```
Upload → Aegis-M (media analysis) → Aegis-B (blockchain anchor) → Aegis-R (response generation)
```

## Getting Started

```bash
pnpm install
pnpm dev        # http://localhost:3000
```

```bash
pnpm build
pnpm preview
```

## Environment

The backend base URL is set in `src/lib/api.ts`. Update `BASE_URL` if your backend runs on a different port.

```ts
export const BASE_URL = 'http://127.0.0.1:8005'
```

CORS must allow `http://localhost:3000` on the backend side (configurable via `CORS_ORIGINS` in the backend `.env`).
