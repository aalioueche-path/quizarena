# Architecture Decision Records

## ADR-1 — Server-side attempt state and concurrency

**Context:** Quiz answers and deadlines are sensitive to tampering. **Decision:** Store `started_at`, `expires_at`, status, and selected options in PostgreSQL; submit is guarded by an atomic conditional update and deadline check. The database unique constraint prevents one user taking the same quiz twice. **Alternatives:** Client-only timers or optimistic locking alone were rejected because they can be bypassed and do not prevent parallel submissions. **Consequences:** The server is authoritative and the attempt remains auditable, but submission logic must keep transaction boundaries and time calculations consistent.

## ADR-2 — External Open Trivia DB integration

**Context:** The project requires a free question-source integration. **Decision:** Call Open Trivia DB from a backend service with URL decoding, an 8-second timeout, a 10-minute in-memory cache, strict result validation, and a 502 response for service failures. **Alternatives:** Direct frontend calls were rejected due to CORS/secrets concerns and lack of cache/control; persistent caching was postponed for MVP simplicity. **Consequences:** Import remains resilient and fast for repeated requests, while a distributed deployment could require a shared Redis cache later.

## ADR-3 — Free-tier deployment and access control

**Context:** The final application must run on free services. **Decision:** Deploy React on Vercel, FastAPI on Render, and PostgreSQL on Neon/Supabase. JWT authorization and ownership checks remain in the API; CORS is restricted to configured origins. **Alternatives:** Storing uploaded files on Render was rejected because disk is ephemeral. **Consequences:** A cold start can add delay, handled with a frontend wait message and a `/health` endpoint; environment variables must be configured in each platform without secrets in Git.
