# ParikshaHub Test Results

## 1. API Build

Command: npm run build

Result: Passed.

## 2. Integration Tests

Command: npm test

Result: 8 tests passed.

Verified:
- API health endpoint
- Payment callback validation
- Successful payment persistence
- Duplicate payment prevention
- Candidate allocation
- Idempotent allocation
- Capacity-full rejection

## 3. End-to-End Scenario

Command: npm run scenario

Result: Passed.

Verified payment processing, RabbitMQ event delivery, admit-card generation, storage upload and candidate status update.

## 4. Concurrency Test

Command: npx tsx scripts/concurrency-test.ts

Result: Passed.

- 15 concurrent allocation requests
- 7 successful allocations
- 8 expected capacity rejections
- No duplicate allocations
- Seat capacity and accessibility rules verified

## 5. Randomized Invariant Test

Command: npx tsx scripts/randomized-invariant-test.ts

Result: Passed.

- 3 examination scenarios
- 43 successful allocations
- 29 expected capacity rejections
- Capacity and seat-type invariants verified

## 6. Redis Cache Invalidation

Command: npx tsx scripts/cache-invalidation-test.ts

Result: Passed.

Verified cache invalidation after allocation and subsequent Redis cache reads.

## 7. Load Test

Command: npx tsx scripts/load-test.ts

Local test results:
- Requests: 300
- Concurrency: 20
- Successful responses: 300
- Errors: 0
- Throughput: 817.74 requests/second
- Average latency: 23.70 ms
- P95 latency: 60.67 ms
- P99 latency: 69.03 ms

These are local development measurements, not production performance guarantees.

## 8. Frontend Build

Command: npm run build

Result: Passed.
