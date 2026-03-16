# AEGIS-X — Autonomous Deepfake Detection Engine

**Live:** [aegis.nestlink.dev](https://aegis.nestlink.dev)

AEGIS-X is a real-time synthetic media detection platform. It accepts images, videos, and audio from social media platforms, runs them through trained ML models, anchors results on a blockchain, and returns a structured verdict with visualizations — all driven by a multi-agent AI system powered by **Amazon Nova 2 Lite**.

---

## How It Works

### 1. Multi-Agent Pipeline (Aegis Agents)

When a post is submitted, four specialized agents execute in sequence:

| Agent | Role |
|-------|------|
| **Aegis-M** | Media Analysis — runs Swin-FFT / Video Swin / Wav2Vec2 models, returns confidence score and verdict |
| **Aegis-B** | Blockchain Anchoring — hashes content (SHA-256), submits to Ganache, records TX hash and block number |
| **Aegis-R** | Response Generation — produces one concise paragraph with verdict, author, blockchain info, and embedded chart images |
| **Aegis-V** | Orchestrator — sequences the agents, handles failures, logs all events |

All agents use **Amazon Nova 2 Lite** (`nova-2-lite-v1`) via [`langchain-amazon-nova`](https://pypi.org/project/langchain-amazon-nova/). Nova 2 Lite is a fast, cost-efficient reasoning model that handles tool-calling, context retention, and structured output generation.

### 2. ML Detection Models

Three models handle different media types:

| Model | File | Detects |
|-------|------|---------|
| **Swin-FFT Synthetic Detector** | `app/models/swin_fft_synthetic_detector.keras` | AI-generated images (Swin Transformer + FFT frequency analysis) |
| **Video Swin Transformer Detector** | `app/models/video_swin_transformer_detector.keras` | Deepfake videos (temporal + spatial artifact detection) |
| **Wav2Vec2 Audio Detector** | `app/models/wav2vec2_audio_detector.keras` | Synthetic/cloned audio (Wav2Vec2 feature extraction) |

Training notebooks are in `models/`:
- `models/image_synthetic_detection.ipynb`
- `models/video_synthetic_detection.ipynb`
- `models/wav2vec2_audio_detection.py`

Datasets are not included due to size.

### 3. Blockchain Anchoring

Each unique piece of content is anchored **once** (by content hash) to a local Ganache blockchain node via a Solidity smart contract (`contracts/VerificationRegistry.sol`). This preserves the originality record of the first poster. The contract is deployed at `0x5992990e76CC5D32D08F66Fe7cC2F598955bbC8c`.

Ganache runs in Docker — see `docker-compose.yml`.

### 4. Visualizations

After analysis, three charts are generated and saved as static PNGs:
- Confidence bar chart
- Feature radar chart
- Prediction pie chart

These are served from `/static/visualizations/` and embedded directly in the agent's markdown response.

---

## Setup

### Prerequisites

- Python 3.12+
- PostgreSQL (local, port 5432)
- Docker (for Ganache blockchain node)
- [`uv`](https://docs.astral.sh/uv/) package manager

### Install

```bash
git clone <repo>
uv sync
```

### Configure

```bash
cp .env.example .env
# Fill in: NOVA_API_KEY, POSTGRES_PASSWORD, and blockchain keys
```

### Docker services (Ganache only for dev)

The dev `docker-compose.yml` runs two services:
- **Ganache** — local Ethereum node on `localhost:8545` (required)
- **PostgreSQL** — available on `localhost:5433`, but the app defaults to your **local** PostgreSQL on `5432`

```bash
# Start Ganache (and optionally the Docker Postgres)
docker compose up -d ganache

# Or start everything in Docker:
docker compose up -d
```

> If you use the Docker PostgreSQL, update `.env`:
> `POSTGRES_PORT=5433` and `PSQL_URI=postgresql+asyncpg://postgres:<pass>@localhost:5433/aegis_x`

You can also use the convenience script which starts Docker services and waits for them to be healthy:

```bash
./scripts/start-dev.sh
```

### Deploy the smart contract

```bash
# Requires Node.js
npm install --prefix contracts
node contracts/deploy.js
# Copy the printed address into .env → BLOCKCHAIN_CONTRACT_ADDRESS
```

### Database migrations

```bash
uv run alembic upgrade head
```

### Run

```bash
uv run fastapi dev app/main.py --port 8005
```

API docs at `http://127.0.0.1:8005/docs`.

### Production

```bash
docker compose -f docker-compose.prod.yml up -d
```

The prod compose runs the full stack: PostgreSQL, Redis, Ganache, the API, and an optional Nginx reverse proxy.

---

## Project Structure

```
app/
  aegis_agents/       # Multi-agent system (Aegis-M, B, R, V)
    core/             # Config, orchestrator, registry
    nodes/            # Agent node implementations
    tools/            # LangChain tools (visualization, blockchain, media)
  blockchain/         # Web3 client, contract interaction, routes
  db/models/          # SQLModel ORM models
  middleware/         # Rate limiting, file validation
  routes/             # FastAPI route handlers
  schemas/            # Pydantic request/response schemas
  services/           # Pipeline, visualization, cleanup services
  models/             # Trained .keras model files
contracts/            # Solidity contract + deployment script
models/               # Training notebooks
static/visualizations # Generated chart PNGs (served as static files)
alembic/              # DB migrations
```

---

## Tech Stack

- **FastAPI** — async REST API
- **Amazon Nova 2 Lite** — LLM backbone for all agents (`langchain-amazon-nova`)
- **LangChain / LangGraph** — agent orchestration and tool-calling
- **TensorFlow / Keras** — image and video detection models
- **PyTorch / Transformers** — Wav2Vec2 audio detection
- **Web3.py** — Ethereum/Ganache blockchain interaction
- **SQLModel + asyncpg** — async PostgreSQL ORM
- **Alembic** — database migrations
