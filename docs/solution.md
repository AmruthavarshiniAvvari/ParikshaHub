\# ParikshaHub — Solution Document



&#x20; 

\*\*Project:\*\* ParikshaHub  

\*\*Author:\*\* A. Amrutha Varshini  

\*\*Stack:\*\* React, Node.js, Express, TypeScript, PostgreSQL, Prisma, RabbitMQ, Redis, MinIO



\---



\## 1. Overview



ParikshaHub is an examination management platform prototype designed around the recruitment examination workflow, from candidate registration and fee processing through centre allocation, admit-card generation, scan ingestion and answer-key-based scoring.



The system focuses on correctness under retries, worker failures, duplicate events and concurrent requests.



The implementation prioritises backend reliability and asynchronous processing rather than visual complexity.



\## 2. Requirements Derived from the Brief



The assessment describes several operational problems that the platform must address:



\- Duplicate payment callbacks and delayed gateway responses.

\- Centre capacity violations and accessibility requirements.

\- Admit-card generation interrupted by worker failures.

\- Duplicate or interrupted scan-batch uploads.

\- Revised answer keys requiring historical results to remain explainable.

\- High-volume background processing.

\- Reliable communication between independent workers and services.



The most important invariants considered during implementation are:



1\. A candidate must not be charged twice for the same payment.

2\. A centre must not exceed its configured capacity.

3\. Repeated allocation requests must not allocate multiple seats to the same candidate.

4\. Background jobs must tolerate retries and worker restarts.

5\. Previous scoring results must remain identifiable when a new answer-key version is published.

6\. Duplicate processing must not silently create duplicate business records.



\## 3. Architecture



The platform uses a modular backend with asynchronous workers.



\### Technology choices



| Component | Technology | Purpose |

|---|---|---|

| Frontend | React with Vite | Administration interface |

| Backend | Node.js, Express, TypeScript | REST APIs |

| Database | PostgreSQL | Persistent application data |

| ORM | Prisma | Database access and migrations |

| Message broker | RabbitMQ | Asynchronous event processing |

| Cache | Redis | Capacity-related caching |

| Object storage | MinIO | Admit-card and uploaded-file storage |



\### High-level architecture



```text

&#x20;                React Administration UI

&#x20;                          |

&#x20;                          v

&#x20;                   Express API

&#x20;                          |

&#x20;         +----------------+----------------+

&#x20;         |                |                |

&#x20;         v                v                v

&#x20;    PostgreSQL          Redis          RabbitMQ

&#x20;         |                                |

&#x20;         |                  +-------------+-------------+

&#x20;         |                  |             |             |

&#x20;         |                  v             v             v

&#x20;         |             Payment       Admit-card      Scan

&#x20;         |             Worker         Worker         Worker

&#x20;         |                  |             |             |

&#x20;         |                  +-------------+-------------+

&#x20;         |                                |

&#x20;         +------------------------------>|

&#x20;                                          v

&#x20;                                        MinIO



&#x20;                 Scoring Worker

&#x20;                      |

&#x20;                      v

&#x20;                 PostgreSQL

```



The diagram represents the main logical components. Not every interaction is implemented as an independent event-driven service.



\## 4. Service and Worker Boundaries



\### API



The Express API exposes route groups for:



\- Payment processing.

\- Candidate allocation.

\- Capacity management.

\- Answer-key management and scoring.



The API validates requests and coordinates database operations and background processing.



\### Payment worker



The payment worker consumes payment-success events and processes payment-related background operations.



The implementation includes duplicate callback handling, late-success recovery and event-processing safeguards.



\### Admit-card worker



The admit-card worker generates PDF admit cards and stores files in S3-compatible object storage.



The implementation has been tested for worker interruption and recovery.



\### Scan worker



The scan worker processes uploaded scan batches.



The recovery workflow handles duplicate batch delivery and restart after interrupted processing.



\### Scoring worker and scoring API



The scoring functionality supports versioned answer keys and candidate submission evaluation.



The API supports creating questions, creating and publishing answer-key versions, submitting answers and requesting rescoring.



The scoring service preserves earlier evaluation results when a new answer-key version is evaluated.



\## 5. Key Engineering Decisions



\### Decision 1: PostgreSQL as the source of truth



Persistent business records are stored in PostgreSQL. This provides transactional updates, relational integrity and unique constraints for important operations.



\### Decision 2: RabbitMQ for asynchronous work



Payment, admit-card and scan processing use durable RabbitMQ queues.



This keeps background operations separate from synchronous API requests and allows workers to process jobs independently.



\### Decision 3: Redis for capacity caching



Redis is used to reduce repeated capacity-related database reads.



The capacity implementation uses database aggregation and caching, with a short cache lifetime and invalidation support.



PostgreSQL remains the authoritative source for allocation data.



\### Decision 4: Object storage for generated files



MinIO provides S3-compatible object storage for generated admit cards and uploaded files instead of storing file contents directly in relational database records.



\### Decision 5: Idempotent processing



Duplicate callbacks and repeated requests must not create duplicate business outcomes.



The implementation uses persistent records, uniqueness constraints and duplicate-processing checks.



\### Decision 6: Versioned answer keys



Answer keys are stored as versioned records rather than being treated as fixed application code.



Evaluation results are associated with the answer-key version used to produce them. This allows earlier results to remain available after a revised key is published.



\## 6. Scenario Implementation and Verification



The following table describes the implementation and verification completed during development.



| Scenario | Status | Evidence |

|---|---|---|

| 1. Payment timeout, duplicate and late success | Implemented and tested | Payment callback integration tests and E2E workflow |

| 2. Capacity and allocation | Partially implemented and tested | Capacity checks, concurrency test and randomized invariant test |

| 3. Centre cancellation and reallocation | Not fully implemented | Not verified end to end |

| 4. Admit-card worker interruption | Implemented and tested | Worker crash and restart recovery test |

| 5. Priority regeneration after photo update | Not fully implemented | Not verified |

| 6. Downloads during bulk generation | Not fully implemented | Not verified |

| 7. Scan-batch interruption and duplicate upload | Implemented and tested | Scan worker recovery and replay test |

| 8. Human review of unreadable sheets | Not fully implemented | Not verified |

| 9. Objections and refunds | Not fully implemented | Not verified |

| 10. Revised answer-key rescoring | Implemented and tested | Versioned scoring script |

| 11. Scoring worker crash during bulk rescoring | Not fully implemented | Not verified |

| 12. Scheduled result publication and read model | Not fully implemented | Not verified |

| 13. Notification delivery fallback | Not fully implemented | Not verified |

| 14. Corrected normalisation revision | Not fully implemented | Not verified |

| 15. Late attendance events | Not fully implemented | Not verified |

| 16. Corrupt scan isolation | Not fully implemented | Not verified |

| 17. Event schema version compatibility | Not fully implemented | Not verified |

| 18. Merit-list reconstruction | Not fully implemented | Not verified |



\### Scenario 1 — Payment lifecycle



The payment workflow handles duplicate callbacks and late success callbacks.



The integration tests verify successful payment persistence, duplicate callback handling and recovery of an expired payment following a late success event.



\### Scenario 2 — Capacity and allocation



The capacity service checks available seats and uses Redis caching with PostgreSQL as the persistent source of truth.



Concurrency testing verifies that simultaneous allocation attempts do not exceed the configured capacity.



A randomized invariant test exercises allocation behaviour across multiple exams and centres.



The load test is a scaled-down API request test, not a simulation of all 900,000 applicants.



\### Scenario 4 — Admit-card recovery



The admit-card worker is tested under interruption and restart conditions. The recovery test verifies that unfinished work can be processed without creating duplicate completed records.



\### Scenario 7 — Scan-batch recovery



The scan workflow is tested with duplicate batch delivery and interruption during processing. Previously completed file work is skipped during replay.



\### Scenario 10 — Revised answer-key rescoring



The scoring implementation supports multiple answer-key versions.



The automated scenario verifies:



\- Four exam questions created.

\- First answer-key version published.

\- Candidate answers submitted.

\- First evaluation produces 2/4.

\- Revised key changes three answers and removes one question.

\- Second evaluation produces 1/3.

\- Original version-one result remains unchanged.

\- Repeated rescoring does not create duplicate results.



The test script is:



`services/api/scripts/scenario-10-rescoring.ts`



\## 7. Testing Strategy



The project includes:



\- API integration tests.

\- Payment lifecycle tests.

\- Allocation and capacity tests.

\- Concurrency tests.

\- Randomized invariant testing.

\- Load testing.

\- End-to-end payment and admit-card workflow.

\- Scan-worker recovery tests.

\- Versioned answer-key rescoring tests.



The following verification was completed during development:



\- API integration tests: 9/9 passed.

\- TypeScript build: successful.

\- Scenario 10: passed.

\- Existing payment and admit-card E2E scenario: passed.



The capacity load test is a scaled-down test and should not be interpreted as proof of production-scale performance at nine lakh applicants.



\## 8. Conflicts and Open Questions



Several requirements require policy decisions beyond the technical implementation.



\### Accessibility versus centre capacity



Accessible capacity must be treated separately from general capacity. Allocation must not assign candidates to seats that do not satisfy their declared accessibility requirements.



\### Payment callback versus status-query disagreement



A payment gateway may provide conflicting callback and status-query information. A production implementation needs a defined reconciliation policy and an auditable payment state machine.



\### Revised answer keys



A revised key must not silently overwrite previous evaluation history. Each result should retain the version that produced it.



\### Result publication



The assessment requires results to become visible at an announced time and only after all required scoring and validation have completed. This remains a production-level requirement beyond the current prototype.



\## 9. Known Limitations



The current implementation is a working prototype, not a complete production examination platform.



Known limitations include:



\- The full 900,000-candidate allocation scenario has not been executed.

\- Not all 18 assessment scenarios are implemented.

\- Complete objection processing and automated refunds are not implemented.

\- Complete result publication, normalisation and merit-list reconstruction are not implemented.

\- Notification delivery guarantees and fallback channels are not fully implemented.

\- Department notification delivery and retry handling are not fully implemented.

\- Full production observability, alerting and disaster recovery are not demonstrated.

\- A production deployment and public role-based demo environment are not included in the verified test evidence.



The tests demonstrate specific behaviours under controlled conditions; they do not establish production-scale guarantees.



\## 10. Use of AI Tools



AI tools were used as development assistance for:



\- Exploring implementation approaches.

\- Debugging TypeScript and integration-test failures.

\- Reviewing database relationships and Prisma migrations.

\- Improving test coverage.

\- Drafting and reviewing documentation.



AI-generated suggestions were checked by running the TypeScript build, automated tests, scenario scripts and end-to-end workflows.



The submitted implementation and its behaviour should be explainable and maintainable by the author.



\## 11. Conclusion



ParikshaHub demonstrates a backend-focused approach to examination management, with particular attention to payment idempotency, capacity-aware allocation, asynchronous worker recovery, scan-batch replay and versioned answer-key evaluation.



The implementation deliberately prioritises these core workflows and documents the remaining gaps rather than claiming that every assessment scenario is complete.



