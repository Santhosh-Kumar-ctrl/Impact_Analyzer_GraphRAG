# Frontend and Deployment Implementation Plan

## Goal

Turn the existing policy RAG and knowledge-graph CLI into a web application with a
React frontend, FastAPI backend, and a Docker Compose deployment that can later be
hosted on AWS.

## Target Stack

| Component | Technology | Responsibility |
|---|---|---|
| Frontend | React, TypeScript, Vite, Tailwind CSS | Chat and application UI |
| Graph visualization | React Flow | Interactive knowledge graph |
| Backend API | FastAPI, Pydantic | HTTP endpoints, validation, orchestration |
| Vector database | ChromaDB | Document embeddings and retrieval |
| Graph database | Neo4j | Entities, relationships, and impact analysis |
| Model runtime | Ollama | Local embeddings and supported local models |
| Containers | Docker Compose | Local and deployment service orchestration |
| Reverse proxy | Nginx | Serve the frontend and route API requests |
| Deployment | AWS | Host the application and persistent services |

## Phase 1 — Backend API

### Confirmed API contract

- The API is stateless: the client sends recent user/assistant history with each
  chat request; conversations are not persisted by the backend.
- `POST /api/chat` returns the answer, classification, source excerpts, and
  optional structured impact details in one response.

### Tasks

- [x] Separate reusable RAG and graph operations from the interactive CLI in
  `Retrieval.py`; keep the CLI usable while the API is introduced.
- [x] Create a FastAPI application with startup/shutdown handling for shared
  clients and connections.
- [x] Define Pydantic request and response models for chat history, answers,
  source excerpts, impact details, and health status.
- [x] Add `GET /api/health` for service health.
- [x] Add `POST /api/chat` to classify and route general, vector, and graph queries.
- [x] Return optional structured impact details through the chat response.
- [x] Return useful errors when upstream services fail; avoid
  returning secrets or internal stack traces.
- [x] Add API tests for request validation, general queries, document retrieval,
  graph routing, and dependency failures.
- [x] Verify endpoint behavior and schemas through FastAPI's Swagger/OpenAPI
  endpoints.

### Completion checks

- [x] The API starts independently of the CLI.
- [x] A general query is answered without vector retrieval.
- [x] A policy question retrieves document context.
- [x] An impact question uses Neo4j when graph retrieval is enabled.
- [x] Swagger documents request/response models and health status.

## Phase 2 — Frontend

### Tasks

- [x] Create a React + TypeScript + Vite frontend in a dedicated directory
  (for example, `frontend/`).
- [x] Configure Tailwind CSS and a consistent layout for desktop and mobile.
- [x] Build a dashboard shell with navigation for Chat, Knowledge Graph, and
  Documents.
- [x] Implement a chat interface with message history, loading/error states, and
  rendering for normal and impact-analysis responses.
- [x] Connect the frontend to FastAPI using a single API client and typed
  request/response interfaces.
- [x] Configure Vite's development proxy to route API requests to FastAPI.

### Completion checks

- [x] The frontend runs locally and can send a chat message to the API.
- [x] Responses and API errors are displayed clearly.
- [x] The UI works at desktop and mobile viewport sizes.

## Phase 3 — Advanced Functionality

### Tasks

- [x] Add a graph API response that exposes only the nodes and edges needed by
  the visualization.
- [x] Render the knowledge graph with React Flow; support selecting a node and
  viewing its properties and connected entities.
- [x] Add document upload and management endpoints, with file validation,
  clear status reporting, and a defined ingestion workflow.
- [x] Add frontend document upload/list/status views.
- [x] Add streaming responses using Server-Sent Events (SSE) unless requirements
  later justify a bidirectional WebSocket connection.
- [x] Retain stateless conversation behavior: history is sent with requests and
  is not persisted because cross-restart conversations are not required.

### Completion checks

- [x] Graph data displayed by React Flow comes from the API, not hard-coded sample data.
- [x] Uploaded documents report ingestion success or a visible failure.
- [x] Streaming can be cancelled or completed cleanly by the client.
- [x] Conversation persistence behavior is documented; persistence remains disabled.

## Phase 4 — Containerization

### Tasks

- [x] Add a backend Dockerfile and a frontend build that produces static assets.
- [x] Configure Nginx to serve the frontend and proxy `/api/` requests to FastAPI.
- [x] Update Docker Compose for the backend, frontend/Nginx, ChromaDB, Neo4j,
  and Ollama. Treat the Ollama model-pull job as an optional initialization
  service, not an additional user-facing application service.
- [x] Use service health checks and dependency readiness; do not rely only on
  container start order.
- [x] Keep ChromaDB, Neo4j, and Ollama data in persistent volumes.
- [x] Keep database/model ports private to the Compose network unless there is
  a deliberate local-development need to publish them.
- [x] Add an environment-variable example and document required secrets without
  committing `.env` or credentials.
- [x] Test clean five-service Compose startup, restart, and shutdown. An isolated
  Compose run confirmed all five services became healthy, the frontend and API
  were reachable, and the uploaded document remained after restart.

### Completion checks

- [x] The frontend is reachable through Nginx and `/api` reaches FastAPI.
- [x] All five runtime services start and become healthy using Compose.
- [ ] ChromaDB, Neo4j, Ollama, and document data remain after restarting the
  Compose stack. Document persistence was verified; data persistence for the
  three service databases was not separately seeded and verified.
- [x] A fresh clone can be configured from documented example settings.

## Phase 5 — AWS Deployment

### Tasks

- [ ] Choose the AWS hosting model (for example, a single EC2 host for an initial
  deployment or a managed container platform for a later scale-out).
- [ ] Decide where persistent ChromaDB, Neo4j, and Ollama data will live and how
  it will be backed up before deploying.
- [ ] Configure DNS, HTTPS certificates, and Nginx or an AWS-managed ingress.
- [ ] Store API keys and database credentials in an AWS secrets service rather
  than in images, source control, or plain deployment files.
- [ ] Restrict network access: expose only the required web entry point; do not
  expose Neo4j, ChromaDB, or Ollama publicly.
- [ ] Configure health checks, logs, resource limits, restart behavior, and
  monitoring/alerts.
- [ ] Add authentication and authorization before making the application
  publicly available.
- [ ] Test deployment, upgrades, rollback, persistence, and backup restoration.

### Completion checks

- The application is reachable over HTTPS using the intended domain.
- Secrets are injected securely and are absent from repository history and logs.
- Database/model services are not directly reachable from the public internet.
- Backups and a recovery procedure have been verified.

## Suggested Execution Order

Complete and verify each phase before starting the next. Keep existing CLI
behavior working during Phase 1, use the API contract to drive Phase 2, and
defer AWS-specific choices until the local Compose stack is stable.
