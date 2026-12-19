\# ParikshaHub Operations Guide



\## 1. Prerequisites



Install the following tools:



\- Node.js and npm

\- Docker Desktop with Docker Compose

\- Git

\- PostgreSQL-compatible Prisma setup

\- A code editor



\## 2. Start Infrastructure



From the project root:



```powershell

docker compose up -d

docker compose ps

```



The Compose environment provides:



\- PostgreSQL — relational database

\- RabbitMQ — message broker

\- Redis — caching

\- MinIO — object storage



\## 3. Configure the API



Configure the required environment variables using the project's environment template.



Do not commit real passwords, tokens, or secrets to Git.



Install dependencies and apply database migrations:



```powershell

cd services\\api

npm install

npx prisma migrate deploy

```



\## 4. Build and Test



From `services\\api`:



```powershell

npm run build

npm test

```



Start the API:



```powershell

npm run dev

```



The API runs locally on port 4000 in the current development configuration.



\## 5. Verify API Health



Open:



```text

http://localhost:4000/health

```



A healthy response indicates that the API can connect to PostgreSQL.



\## 6. Run Background Workers



Each worker is maintained separately under the `workers` directory.



Install its dependencies and use the development or start script defined in that worker's `package.json`.



Ensure RabbitMQ and other required infrastructure services are running before starting workers.



\## 7. End-to-End Verification



From the API directory, run:



```powershell

npm run scenario

```



This scenario verifies the main flow involving API health, candidate allocation, payment processing, and admit-card generation.



\## 8. Operational Considerations



\- Keep infrastructure services running while testing API and worker flows.

\- Check worker logs when background jobs do not complete.

\- Verify database records and object storage when investigating processing failures.

\- Do not expose environment secrets in logs, screenshots, or source control.

\- Restart failed workers only after checking their processing state.



\## 9. Current Limitations



This is an assessment prototype and local development setup. It is not presented as a production deployment.



Production operations would additionally require deployment automation, centralized logging, monitoring and alerting, backup and restore procedures, security hardening, and capacity testing at the target scale.



