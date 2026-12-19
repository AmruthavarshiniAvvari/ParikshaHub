# ParikshaHub Architecture

## 1. Overview

ParikshaHub is a distributed examination management platform. It uses a React frontend, a Node.js API, PostgreSQL, RabbitMQ, Redis and S3-compatible object storage.

## 2. Main Components

- React dashboard: Provides capacity monitoring, payment callback and candidate allocation interfaces.
- Express API: Handles requests, validation, payment processing and seat allocation.
- PostgreSQL: Stores candidates, examinations, centres, payments, allocations and admit-card records.
- RabbitMQ: Delivers events to background workers.
- Payment worker: Processes successful payment events.
- Admit-card worker: Generates PDF admit cards and uploads them to object storage.
- Redis: Caches examination capacity information.
- S3-compatible storage: Stores generated admit-card PDFs.

## 3. Payment and Admit-card Flow

1. Candidate payment callback reaches the API.
2. Payment information is stored in PostgreSQL.
3. An outbox event records the successful payment.
4. The API dispatcher publishes the event to RabbitMQ.
5. The payment worker consumes and processes the event.
6. Eligible candidates are queued for admit-card generation.
7. The admit-card worker generates a PDF.
8. The PDF is uploaded to S3-compatible storage.
9. The admit-card record and candidate status are updated in PostgreSQL.

## 4. Seat Allocation

- Allocation runs inside a serializable database transaction.
- Existing allocations are checked to support idempotency.
- Centre capacity is checked before assigning a seat.
- Accessible candidates receive accessible seats.
- Other candidates receive general seats.
- Capacity conflicts are retried.
- Redis capacity cache is invalidated after successful allocation.

## 5. Reliability

- Outbox events support reliable event publishing.
- Processed-event records prevent duplicate event processing.
- Database transactions protect allocation consistency.
- Workers reconnect when RabbitMQ becomes unavailable.
- Redis failures fall back to PostgreSQL.
- PostgreSQL remains the source of truth.
