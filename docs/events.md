\# ParikshaHub Event Architecture



\## Overview



ParikshaHub uses RabbitMQ to support asynchronous background processing. This keeps background tasks separate from the main API request flow.



\## Message Queues



| Queue | Purpose |

|---|---|

| `payment.success.queue` | Processes successful payment events. |

| `admit-card.generate.queue` | Handles admit-card generation requests. |

| `scan.batch.upload.queue` | Handles scan-batch upload processing. |



\## Event Flow



1\. The API or an application component initiates an operation.

2\. A message is published to the relevant RabbitMQ queue.

3\. The corresponding worker consumes the message.

4\. The worker performs its background task.

5\. Processing results are reflected in the application's persistent data or file storage, as applicable.



\## Worker Responsibilities



\- \*\*Payment worker:\*\* Processes successful payment events.

\- \*\*Admit-card worker:\*\* Generates and stores admit-card files.

\- \*\*Scan worker:\*\* Processes uploaded scan batches and supports recovery from interrupted processing.



\## Reliability and Recovery



The project includes tested recovery scenarios for background processing:



\- Admit-card generation was tested for worker interruption and restart.

\- Scan-batch processing was tested for partial completion, restart, and replay without duplicating completed file processing.

\- Payment callback handling includes duplicate-event protection and late-success recovery.



\## Design Considerations



\- Background processing avoids making every operation dependent on a single synchronous API request.

\- Persistent application data is maintained in PostgreSQL.

\- RabbitMQ provides message-based communication between application components and workers.

\- MinIO is used for object/file storage.



\## Current Scope



The queues and worker responsibilities listed above describe the implemented project structure. This document does not claim that every event has a dead-letter queue, guaranteed delivery configuration, or production monitoring unless separately configured and verified.



