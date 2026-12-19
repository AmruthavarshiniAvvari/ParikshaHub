# ParikshaHub

A distributed examination management platform built using React, TypeScript, Node.js, PostgreSQL, RabbitMQ, Redis and S3-compatible storage.

## Features

- Candidate registration and examination allocation
- Capacity-aware seat allocation
- Accessible and general seat management
- Payment callback processing
- RabbitMQ event-driven communication
- Background payment processing
- Automated admit-card PDF generation
- Redis capacity caching
- React administration dashboard
- Automated integration and end-to-end tests

## Technology Stack

- Frontend: React, TypeScript, Vite
- Backend: Node.js, Express, TypeScript
- Database: PostgreSQL, Prisma
- Message Broker: RabbitMQ
- Cache: Redis
- Object Storage: S3-compatible storage
- Infrastructure: Docker Compose

## Setup

Start infrastructure from the project root:

    docker compose up -d

Configure services/api/.env with:

    DATABASE_URL="postgresql://pariksha:pariksha_dev@localhost:5432/parikshahub?schema=public"
    PORT=4000
    REDIS_URL="redis://localhost:6379"

Initialize the API from services/api:

    npm install
    npx prisma generate
    npx prisma migrate deploy
    npx tsx prisma/seed.ts
    npm run dev

Start the payment worker from workers/payment-worker:

    npm install
    npm run dev

Start the admit-card worker from workers/admit-card-worker:

    npm install
    npm run dev

Start the frontend from apps/web:

    npm install
    npm run dev

Frontend: http://localhost:5173
API: http://localhost:4000

## Testing

From services/api:

    npm run build
    npm test
    npm run scenario
    npx tsx scripts/concurrency-test.ts
    npx tsx scripts/randomized-invariant-test.ts
    npx tsx scripts/cache-invalidation-test.ts
    npx tsx scripts/load-test.ts

## Architecture

The API manages candidates, payments and examination allocation. PostgreSQL stores application data. RabbitMQ handles event-driven communication between background workers.

The payment worker processes successful payments. The admit-card worker generates PDF admit cards and stores them in S3-compatible storage.

Redis caches examination capacity information. Cache invalidation occurs after successful allocation. PostgreSQL remains the source of truth.

## Deployment

This assessment version runs locally using Docker Compose. Public deployment is not provided.
