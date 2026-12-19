# ParikshaHub

**A distributed examination management platform** built with React, TypeScript, Node.js, PostgreSQL, RabbitMQ, Redis and S3-compatible object storage.

ParikshaHub demonstrates how examination workflows can be managed through REST APIs, database-backed allocation, asynchronous background workers and recoverable processing.

## Key Features

- Candidate registration and examination allocation.
- Capacity-aware allocation with accessible and general seat management.
- Payment intent creation and payment callback processing.
- Duplicate payment callback protection and late-success recovery.
- RabbitMQ-based asynchronous communication.
- Automated admit-card PDF generation.
- Redis-based examination capacity caching.
- Scan-batch processing with recovery and idempotent replay.
- Versioned answer keys and examination rescoring.
- React administration dashboard.
- Integration, concurrency, recovery and end-to-end tests.

## Technology Stack

| Component | Technology |
|---|---|
| Frontend | React, TypeScript, Vite |
| Backend | Node.js, Express, TypeScript |
| Database | PostgreSQL, Prisma |
| Message broker | RabbitMQ |
| Cache | Redis |
| Object storage | MinIO / S3-compatible storage |
| Infrastructure | Docker Compose |

## Architecture

```text
             React Frontend
                    |
                    v
             Express REST API
                    |
          +---------+---------+
          |         |         |
          v         v         v
      PostgreSQL  Redis    RabbitMQ
                              |
                    +---------+---------+
                    |         |         |
                    v         v         v
                 Payment  Admit-card   Scan
                  Worker    Worker    Worker
                    |
                    v
               Background
               Processing

          MinIO / S3-compatible storage
             Stores generated files
```

The API handles examination operations, payments, candidate allocation and scoring. PostgreSQL is the primary persistent data store, while Redis is used for capacity caching.

RabbitMQ separates background processing from synchronous API operations. Dedicated worker directories handle payment processing, admit-card generation, scan-batch processing and scoring-related functionality.

## Engineering Highlights

### 1. Payment Lifecycle

- Validates payment callback requests.
- Handles duplicate callbacks without creating duplicate payment records.
- Supports late-success recovery after payment expiration.
- Uses an outbox-based event publishing approach.

### 2. Capacity and Concurrency

- Implements capacity-aware candidate allocation.
- Separates accessible and general seat capacity.
- Uses database indexing and Redis caching for capacity queries.
- Includes concurrency and randomized invariant tests.

### 3. Background Processing and Recovery

- Tests admit-card worker interruption and restart.
- Tests scan-batch recovery after partial processing.
- Supports replay without reprocessing completed scan files in the tested scenario.

### 4. Versioned Answer Keys and Rescoring

- Creates versioned answer keys.
- Supports publishing answer-key versions.
- Stores results separately for each submission and answer-key version.
- Preserves previous results when a newer version is used for rescoring.
- Prevents duplicate result creation during repeated rescoring.

## Repository Structure

```text
ParikshaHub/
├── apps/
│   └── web/
├── services/
│   └── api/
│       ├── prisma/
│       ├── src/
│       ├── tests/
│       └── scripts/
├── workers/
│   ├── admit-card-worker/
│   ├── payment-worker/
│   ├── scan-worker/
│   └── scoring-worker/
├── infra/
├── simulators/
├── tests/
├── docs/
├── docker-compose.yml
└── README.md
```

## Local Setup

### Prerequisites

- Node.js and npm
- Docker Desktop with Docker Compose
- Git

### 1. Clone the repository

```bash
git clone https://github.com/AmruthavarshiniAvvari/ParikshaHub.git
cd ParikshaHub
```

### 2. Start infrastructure

```bash
docker compose up -d
docker compose ps
```

The Docker Compose environment provides PostgreSQL, RabbitMQ, Redis and MinIO.

### 3. Configure the API

Create `services/api/.env` using the project's environment configuration.

Example local database and cache settings:

```env
DATABASE_URL="postgresql://pariksha:pariksha_dev@localhost:5432/parikshahub?schema=public"
PORT=4000
REDIS_URL="redis://localhost:6379"
```

Configure any additional required service credentials and object-storage settings according to the project configuration. Do not commit real secrets.

### 4. Initialize and start the API

```powershell
cd services/api
npm install
npx prisma generate
npx prisma migrate deploy
npx tsx prisma/seed.ts
npm run dev
```

API: `http://localhost:4000`

Health check: `http://localhost:4000/health`

### 5. Start background workers

Use separate terminals for the workers.

Payment worker:

```powershell
cd workers/payment-worker
npm install
npm run dev
```

Admit-card worker:

```powershell
cd workers/admit-card-worker
npm install
npm run dev
```

Scan and scoring worker directories are also included in the project. Their runtime configuration should be checked against their respective package scripts.

### 6. Start the frontend

```powershell
cd apps/web
npm install
npm run dev
```

Frontend: `http://localhost:5173`

## Testing and Verification

Run API tests from `services/api`:

```powershell
npm run build
npm test
```

Additional scenario scripts:

```powershell
npm run scenario
npx tsx scripts/concurrency-test.ts
npx tsx scripts/randomized-invariant-test.ts
npx tsx scripts/cache-invalidation-test.ts
npx tsx scripts/load-test.ts
npx tsx scripts/scenario-10-rescoring.ts
```

Run the end-to-end scenario with the API and required infrastructure services running.

### Verified Results

The following results were observed during local assessment testing:

| Test | Observed result |
|---|---|
| API integration tests | 9/9 passed |
| End-to-end scenario | Passed |
| Concurrency test | 7 successful allocations, 8 capacity rejections |
| Admit-card recovery | Crash and restart scenario passed |
| Scan-batch recovery | Partial processing and replay scenario passed |
| Versioned rescoring | Scenario 10 passed; earlier result preserved |
| API build | Successful |

The concurrency test used 15 allocation attempts against a capacity of 7. Results from local load tests are environment-dependent and should not be interpreted as production capacity guarantees.

## Technical Documentation

Additional project documentation is available in the `docs/` directory:

- [Architecture](docs/architecture.md)
- [Solution Design](docs/solution.md)
- [OpenAPI Specification](docs/openapi.yaml)
- [Event Architecture](docs/events.md)
- [Operations Guide](docs/operations.md)
- [Test Results](docs/test-results.md)

## Current Scope and Limitations

ParikshaHub is an assessment prototype intended to demonstrate backend engineering, distributed processing, data consistency and recovery approaches.

- The project is configured for local execution using Docker Compose.
- Public production deployment is not provided.
- Large-scale capacity testing with 900,000 persisted allocation records has not been completed.
- Not all assessment scenarios are fully implemented or verified.
- Production-grade monitoring, alerting, backup automation and deployment pipelines remain future improvements.

## Author

**A. Amrutha Varshini**

GitHub: [AmruthavarshiniAvvari](https://github.com/AmruthavarshiniAvvari)
