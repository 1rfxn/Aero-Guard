# AeroGuard Winter — AWS Serverless Deployment Guide

This deployment uses **100% AWS Free Tier / Serverless** services:
- **Amazon API Gateway (HTTP API v2)**
- **AWS Lambda (Node.js 22, ARM64 Graviton2)**
- **Amazon DynamoDB (Single-Table, On-Demand)**
- **Amazon EventBridge (30-minute scheduled rule)**
- **Amazon SNS (Email/SMS alerts)**
- **Optional:** Amazon Bedrock (`EnableBedrock=true`, falls back cleanly to deterministic guidance when `false`)

> **Cost Guardrail:** Zero NAT Gateways, zero EC2 instances, zero RDS databases, and zero Application Load Balancers. Idle monthly cost is \$0.00.

---

## Option A: Automated Deployment with AWS SAM CLI (Recommended)

### 1. Build the Lambda Bundles
```powershell
cd backend
npm install
npm run build
```
This compiles TypeScript and bundles each handler into `backend/dist/lambdas/<handler>/index.mjs` (~25–40 KB each).

### 2. Deploy the Stack
```powershell
cd ../infrastructure
sam deploy --guided
```
Accept the defaults in `samconfig.toml` (region `ap-south-1` or your preferred region). At the end, note the `ApiEndpointUrl` output (e.g., `https://abc123.execute-api.ap-south-1.amazonaws.com`).

### 3. Connect the Frontend
In `frontend/.env.local`:
```env
NEXT_PUBLIC_API_BASE_URL=https://abc123.execute-api.ap-south-1.amazonaws.com
```
Deploy `/frontend` to **AWS Amplify Hosting** (Free Tier) or **Vercel** (Free Tier) or run locally against your live AWS backend!

---

## Option B: Step-by-Step AWS Console Setup (No SAM CLI Required)

1. **Create DynamoDB Table**
   - Table name: `aeroguard-winter-prod`
   - Partition key: `PK` (String), Sort key: `SK` (String)
   - Capacity mode: **On-demand**
   - Add Global Secondary Index: Index name `GSI1`, Partition key `GSI1PK` (String), Sort key `GSI1SK` (String)
   - Enable TTL on attribute `expiresAt`

2. **Create Amazon SNS Topic**
   - Type: **Standard**, Name: `aeroguard-alerts-prod`
   - Copy the Topic ARN. Optionally subscribe your own email in the Console and confirm the verification email for your demo video.

3. **Create 4 AWS Lambda Functions** (`Node.js 22.x`, `arm64`, `256 MB`, `15s` timeout)
   - Zip each folder inside `backend/dist/lambdas/<name>/` (`index.mjs` at zip root) and set Handler to `index.handler`:
     - `aeroguard-get-dashboard`
     - `aeroguard-subscriptions`
     - `aeroguard-simulate-spike`
     - `aeroguard-scheduled-monitor`
   - Set Environment Variables on all 4 functions:
     - `STORAGE_MODE=aws`
     - `SNS_MODE=aws`
     - `DYNAMODB_TABLE=aeroguard-winter-prod`
     - `SNS_TOPIC_ARN=<your-topic-arn>`
     - `ENABLE_BEDROCK=false`
   - Attach IAM permissions for DynamoDB (`GetItem`, `PutItem`, `UpdateItem`, `DeleteItem`, `Query` on the table & `/index/GSI1`) and SNS (`Publish`, `Subscribe` on your Topic ARN).

4. **Create Amazon API Gateway (HTTP API)**
   - Add CORS: Allow Origin `*`, Methods `GET, POST, DELETE, OPTIONS`, Headers `Content-Type, Authorization`.
   - Map routes:
     - `GET /api/dashboard`, `GET /api/health`, `GET /api/meta` -> `aeroguard-get-dashboard`
     - `POST /api/alerts/subscribe`, `GET /api/alerts/subscriptions`, `DELETE /api/alerts/subscriptions/{id}`, `GET /api/alerts/history` -> `aeroguard-subscriptions`
     - `POST /api/simulate-spike` -> `aeroguard-simulate-spike`

5. **Create EventBridge Schedule**
   - In **Amazon EventBridge -> Rules** (or Scheduler), create a recurring rate schedule `rate(30 minutes)` targeting `aeroguard-scheduled-monitor`.
