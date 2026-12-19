# AeroGuard Winter — Winter Health & Air Quality Companion

> Built for **WeMakeDevs x AWS Winter Hacks** (Deadline: Dec 20, 2026)

AeroGuard Winter is a reliability-first winter safety web app that translates raw—and often stale—winter air quality, fog, and cold-wave telemetry into clear, proactive safety verdicts (**SAFE** / **CAUTION** / **AVOID OUTDOORS**), 24-hour clear-air outdoor windows, and automated **Amazon SNS** alerts for vulnerable individuals (`Elderly / Heart`, `Asthma / Respiratory`, and `General Commuter`).

---

## Problem Statement

During winter temperature inversions, PM2.5 particulates, dense fog, and cold snaps spike rapidly—especially in urban corridors like Delhi NCR. Standard AQI widgets have two critical flaws for vulnerable people:
1. **Raw numbers lack actionable context:** Knowing "PM2.5 is 118 µg/m³" does not tell an asthma patient or elderly parent *when* it is safe to take a morning walk.
2. **Silent staleness:** Free telemetry feeds periodically lag or stall. Silently showing 3-hour-old air quality numbers as "live" creates dangerous false confidence.

**AeroGuard Winter solves both** with a **Staleness Guard** (`Fresh < 30m`, `Aging 30–90m`, `Stale / Fallback` backed by Amazon DynamoDB snapshots) and an **AWS Serverless proactive alerting pipeline**.

---

## Architecture

```mermaid
flowchart LR
    U["Web User (Next.js 14 + Tailwind + Recharts)"] -->|HTTPS| APIGW["Amazon API Gateway (HTTP API v2)"]
    APIGW --> L_DASH["Lambda: getDashboard (Node.js 22)"]
    APIGW --> L_SUB["Lambda: subscriptions"]
    APIGW --> L_SPIKE["Lambda: simulateSpike (Demo)"]

    EB["Amazon EventBridge (rate: 30 minutes)"] --> L_MON["Lambda: scheduledMonitor"]

    L_DASH -->|Live AQI + Weather| OM["Open-Meteo APIs"]
    L_MON -->|Poll All Cities| OM

    L_DASH <-->|Staleness Guard & Snapshot Fallback| DDB["Amazon DynamoDB (Single-Table + GSI1)"]
    L_SUB <-->|Subscriptions & Alert Logs| DDB
    L_SPIKE <-->|Match Subs & Log Event| DDB
    L_MON <-->|Save Snapshots & Check Thresholds| DDB

    L_DASH -.->|Optional Plain-Language Note| BR["Amazon Bedrock (Deterministic Fallback)"]
    L_SUB -->|Subscribe Email/SMS| SNS["Amazon SNS Topic"]
    L_SPIKE -->|Publish Alert| SNS
    L_MON -->|Publish Spike/Cold-Wave Alert| SNS
    SNS -->|Email / SMS| R["Vulnerable User / Caregiver"]
```
## Live AWS Deployment (`ap-south-1` Mumbai)

- **Live Frontend (Vercel):** `https://your-vercel-url.vercel.app`
- **Demo Video (YouTube):** `https://youtu.be/your-video-id`
- **API Gateway Endpoint:** `POST https://z7j62uyz4i.execute-api.ap-south-1.amazonaws.com/alert`
- **Lambda Function:** `AeroGuardHandler` (handles API Gateway alert/demo events + autonomous EventBridge 6-city Open-Meteo scans)
- **DynamoDB Table:** `AeroGuardAlerts` (partition key: `id`)
- **SNS Topic:** `AeroGuardSmogAlerts` (real-time email alerts when PM2.5 ≥ 100 µg/m³)
- **EventBridge Schedule:** `AeroGuardPeriodicCheck` (`rate(30 minutes)` checking Delhi, Mumbai, Bengaluru, Chennai, Kolkata, and Hyderabad)

---

## AWS Services Used (100% Free-Tier Friendly)

| Service | Purpose | Cost Guardrail |
| :--- | :--- | :--- |
| **AWS Lambda (Node.js 22, ARM64)** | Telemetry evaluation, Staleness Guard, Alerting & Demo endpoints | Pay-per-request; 1M free requests/month |
| **Amazon API Gateway (HTTP API v2)** | Low-cost HTTPS routing & CORS for Next.js frontend | HTTP APIs are ~70% cheaper than REST APIs |
| **Amazon DynamoDB** | Single-table design (`PK`/`SK` + `GSI1` + TTL) for snapshots, subscriptions, and alert logs | `PAY_PER_REQUEST` (On-Demand), \$0 when idle |
| **Amazon EventBridge** | Scheduled polling every 30 minutes (`rate(30 minutes)`) | Free for standard scheduled rules |
| **Amazon SNS** | Proactive Email & SMS spike/cold-wave notifications | Free tier covers initial Email/HTTP & low-volume testing |
| **Amazon Bedrock (Optional)** | Plain-language winter guidance (`ENABLE_BEDROCK=true`) | Defaults to deterministic advisor (`false`) to avoid unexpected token charges |

> **Strict Cost Guardrail:** No NAT Gateways, no EC2 instances, no RDS databases, and no Application Load Balancers.

---

## Monorepo Structure

```text
.
├── backend/                 # AWS Lambda handlers (Node.js 22 / TypeScript) + Local HTTP dev runner
│   ├── scripts/             # esbuild Lambda bundler (dist/lambdas/<handler>/index.mjs)
│   └── src/
│       ├── config/          # City coordinates & vulnerability profile thresholds
│       ├── handlers/        # getDashboard, subscriptions, simulateSpike, scheduledMonitor
│       ├── services/        # Open-Meteo client, Staleness Guard, Risk Engine, SNS, Bedrock
│       ├── storage/         # Single-table DynamoDB adapter + Local file-backed adapter
│       ├── tests/           # Automated unit tests (node:test)
│       └── localServer.ts   # Local HTTP server wrapping exact Lambda handlers
├── frontend/                # Next.js 14 (App Router), TypeScript 5, Tailwind 3.4, Recharts
│   └── src/
│       ├── app/             # Layout, global styles, main page
│       ├── components/      # VerdictBanner, ConfidenceBadge, MetricsGrid, ClearAirChart, AlertsPanel
│       ├── lib/             # Typed API client
│       └── types/           # Shared frontend TypeScript models
└── infrastructure/          # AWS SAM template.yaml, samconfig.toml, & Console deployment guide
```

---

## Local Setup & Testing

### Prerequisites
- **Node.js 22+** and **npm 10+**

### 1. Start the Backend (Local Lambda Runner)
```bash
cd backend
cp .env.example .env
npm install
npm run test:dev
npm run dev
```
The backend runs at `http://localhost:4000` using local single-table JSON persistence (`.local-data/aeroguard-store.json`) and local mock SNS logging—no AWS credentials required to test locally.

### 2. Start the Frontend (Next.js 14)
In a second terminal:
```bash
cd frontend
cp .env.example .env.local
npm install
npm run dev
```
Open [http://localhost:3000](http://localhost:3000) in your browser.

### 3. Demo & Verification Flows
- **Live Telemetry & Best Outdoor Window:** Switch between `Delhi`, `Mumbai`, `Bangalore`, `Chennai`, `Kolkata`, and `Gurugram` and toggle vulnerability profiles (`Elderly / Heart`, `Asthma / Respiratory`, `General Commuter`).
- **Staleness Guard Demo:** Click **"Test Stale Guard"** in the header to simulate an upstream feed stall and verify graceful fallback to the last saved DynamoDB/local snapshot with the `Stale / Fallback` warning banner.
- **Proactive Alerting Demo:** Save an alert subscription in the bottom-left form, then click **"Simulate Smog Spike"** in the header to execute an end-to-end `API Gateway -> Lambda -> DynamoDB -> SNS` trace and inspect the Alert Dispatch Log.

---

## Deploying to AWS

See [infrastructure/DEPLOYMENT.md](infrastructure/DEPLOYMENT.md) for both **AWS SAM CLI** (`sam deploy --guided`) and **step-by-step AWS Console** deployment instructions.

---

## AI Tool Disclosure

Developed with AI-assisted coding support (Google Antigravity IDE / Gemini) for scaffolding, UI components, and tests. All AWS infrastructure (`ap-south-1`), architecture decisions, Staleness Guard logic, and end-to-end verification were implemented and tested directly.
