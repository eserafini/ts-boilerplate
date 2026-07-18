# ts-boilerplate

Reusable TypeScript backend boilerplate with an **event-sourced core**, built on
**Clean Architecture** and **Domain-Driven Design**. It ships the reusable
foundation only — no aggregates, no domain — so any new project starts from a
consistent, opinionated structure. It mirrors the architecture of
`beconfident-api`: **KurrentDB** as the event store and **PostgreSQL** for read
models.

## Stack

- **Runtime:** Node 22+ (ESM, `nodenext`, explicit `.js` import extensions)
- **Language:** TypeScript strict (`exactOptionalPropertyTypes`,
  `noUncheckedIndexedAccess`, `verbatimModuleSyntax`)
- **Transport:** Express 5 (REST), hardened with Helmet + configurable CORS,
  correlation-id middleware, per-IP rate limiting, proxy-aware
- **Event store:** KurrentDB (`@kurrent/kurrentdb-client`) — source of truth
- **Read models:** PostgreSQL (`pg`, raw SQL, no ORM) — projections
- **Validation:** Zod (value objects, request boundaries)
- **Logging:** Pino + `pino-http` (one structured line per request)
- **Ops:** liveness/readiness health probes + graceful shutdown on
  `SIGTERM`/`SIGINT`
- **Tests:** Vitest, co-located `*.test.ts`
- **Lint/format:** ESLint (flat config, layering enforced) + Prettier
- **Tooling:** Node pinned via `.nvmrc`, CI via GitHub Actions, Git hooks via
  Husky (lint-staged + commitlint)

## Architecture

Clean architecture with an event-sourced core. Dependencies point inward:
`api/http` → `application` → `domain`; side effects (DB, HTTP, time) live at the
edges in `infrastructure`. The domain never imports `application` or
`infrastructure`.

Arrows are compile-time dependencies (who imports whom); `infrastructure`
implements the ports the inner layers declare, so it depends on them, not the
other way around.

```mermaid
flowchart LR
  C[HTTP clients] --> R[api/http: routers + middlewares]
  R --> A[application: services + sagas]
  A --> D[domain: aggregates + event sourcing]
  I[infrastructure: adapters, projections, runners] --> A
  I --> D
  D <--> ES[(KurrentDB — event store)]
  ES -. subscriptions .-> I
  I <--> M[(PostgreSQL — read models)]
```

## Modules

Top-level map of `src/` (source of truth for wiring is `main.ts`):

| Directory           | Responsibility                                                                                                                                                                                                                                                                                 |
| ------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `domain/`           | Business rules, aggregates, and **event sourcing** (`eventSourcedAggregate.ts`, `aggregate.ts`, `event.ts`, `eventEvolutions.ts`, `contracts.ts`). `index.ts` is the barrel outer layers import as `../domain`                                                                                 |
| `domain/shared/`    | Cross-cutting primitives: `result`, `logger`, `clock`, `vo/valueObject`                                                                                                                                                                                                                        |
| `domain/<context>/` | A bounded context: its aggregate(s), events, repository interface                                                                                                                                                                                                                              |
| `application/`      | Use cases per context, sagas (`saga.ts` interface + concrete `*Saga.ts`), and the `subscription.ts` interest port (`EventFilter` / `SubscriptionStart`)                                                                                                                                        |
| `infrastructure/`   | Adapters: KurrentDB event store, Postgres pool, **projections** + `ProjectionManager` (`persistence/projection.ts`), saga runner + `SagaManager` (`messaging/saga.ts`), subscription delivery (`persistence/subscription/`), in-memory event bus (`messaging/eventbus/`), logger, repositories |
| `api/http/`         | Express app (Helmet + CORS), routers, health probes, HTTP error mapping — depends on application/domain only                                                                                                                                                                                   |
| `migrations/`       | `.sql` files for read-model tables, applied in order at boot                                                                                                                                                                                                                                   |

## Event sourcing

- **Write model** — events are the source of truth, stored in **KurrentDB**.
  `EventStore` has two implementations: `KurrentDBEventStore` (persistent) and
  `InMemoryEventStore` (tests / quick local runs).
- **Read model** — PostgreSQL projection tables, built by **projections** that
  consume events through a `Subscription` (see the delivery note below).
- **Optimistic concurrency** — `expectedVersion` on append maps to a KurrentDB
  stream state (`NO_STREAM` for a fresh aggregate). A stale writer is rejected
  with `StreamRevisionMismatchError`, which the repository turns into an
  `AggregateVersionMismatchError`. Wrap a read-modify-save in
  `withAggregateConcurrencyRetry` to re-run it against the fresh revision
  instead of taking a distributed lock.
- **Aggregate pattern** — mutate state only through `recordThat('EventType', data)`;
  `apply(event)` is the single place that touches state; repositories rehydrate via
  `rehydrate(events)`.
- **Two aggregate bases** — `EventSourcedAggregate` (default: history is the source
  of truth) and `Aggregate` (a sibling for CRUD/config-like entities whose past
  states you never replay; it dirty-tracks `props` via a `Proxy` and exposes
  `changes()`). Pick one per aggregate; both are imported by direct path, not from
  the `domain` barrel.
- **Stream naming** — `{AggregateType}-{aggregateId}`.
- **Schema evolution** — every event carries a `version`; bump it in
  `eventEvolutions.ts` and add an upcaster on the read path when an event's shape
  changes.

> **Delivery — same shape as `beconfident-api`.** A **projection** (read-side
> adapter, `infrastructure/persistence/projection.ts`) and a **saga**
> (application orchestration, `application/saga.ts`) are plain objects driven by
> a `ProjectionManager` / `SagaManager` (both infrastructure) over a
> `Subscription` port. Production uses **KurrentDB
> persistent subscriptions** (`KurrentPersistentSubscription`) exactly like
> beconfident-api: durable, replayable, server-side checkpoints, explicit
> ack/nack (`park` a `DomainError`, `retry` a transient one). For dev and tests
> there is a zero-broker `InMemorySubscription` fed by the `InMemoryEventBus`
> that the repository publishes to. Swapping delivery is a wiring change in
> `main.ts` — pick a `SubscriptionFactory` — and never touches domain or
> application code.

## Running locally

### Prerequisites

- Node 22+ and npm
- Docker (for KurrentDB + PostgreSQL)

### Setup

```bash
cp .env.example .env
docker compose up -d          # KurrentDB on :2113, PostgreSQL on :5432
npm install
```

> On Apple Silicon the default KurrentDB image runs under emulation; if it is
> unstable, switch to an arm64 build (see the note in `docker-compose.yml`).

### Run

```bash
npm run dev                    # watch mode (tsx); runs read-model migrations, then serves
npm run build && npm start     # compiled build
npm run typecheck              # tsc, sources + tests
npm run lint                   # ESLint: layering + import order (npm run lint:fix to fix)
npm run format                 # Prettier write (format:check verifies)
```

CI (`.github/workflows/ci.yml`) runs `format:check`, `lint`, `typecheck`,
`build` and `test` on every push/PR, on the Node version pinned in `.nvmrc`.

## Operations

- **Health probes** (`api/http/routes/healthRouter.ts`):
  - `GET /health` — **liveness**: the process is up. Cheap and dependency-free.
  - `GET /health/ready` — **readiness**: every injected `HealthIndicator` (e.g.
    a Postgres `SELECT 1`) is reachable. Returns `503` with per-dependency
    detail if any is down, so a load balancer stops routing until the app can
    serve. Indicators are injected in `main.ts`, so the router never imports
    infrastructure.
- **Graceful shutdown** (`infrastructure/lifecycle/gracefulShutdown.ts`): on
  `SIGTERM`/`SIGINT` the HTTP server stops accepting connections, then resources
  (the Postgres pool, and any KurrentDB client you wire in) are released in
  order, then the process exits. A hard timeout forces exit if a resource hangs.
- **CORS**: `CORS_ORIGINS` is a comma-separated allowlist (empty = no
  cross-origin access; `*` reflects any origin, dev only). Secure by default;
  logs a warning if left empty in production.
- **Correlation id** (`api/http/middlewares/requestId.ts`): every request gets
  an `X-Request-Id` — a valid inbound one is reused (traces span services),
  otherwise a UUID is minted. It is echoed in the response and threaded into
  error logs.
- **Request logging** (`infrastructure/logger/httpLogger.ts`): `pino-http`
  emits one structured line per request/response, reusing the same
  `X-Request-Id` (via `genReqId`) and pino instance, mapping 5xx→`error` /
  4xx→`warn`, redacting `authorization`/`cookie`, and skipping health probes.
  The `requestId` middleware is intentionally kept: `pino-http` alone neither
  validates an untrusted inbound id nor echoes the response header — it just
  consumes the id the middleware resolves, so app logs, request logs and the
  client all share one id.
- **Rate limiting** (`api/http/middlewares/rateLimit.ts`): per-IP limiter
  (`express-rate-limit`) mounted below the health routes. Tune via
  `RATE_LIMIT_WINDOW_MS` / `RATE_LIMIT_MAX` (`0` disables it). The default store
  is in-process — back it with a shared store (e.g. Redis) for multiple
  replicas.
- **Behind a proxy**: set `TRUST_PROXY` (bool, hop count, or preset like
  `loopback`) so `req.ip`/`req.protocol` and rate limiting see the real client.
- **Structured errors**: `DomainError` carries an optional machine-readable
  `code` and serialisable `details` (and the native `cause` chain); the error
  middleware surfaces them in the JSON body and logs 4xx at `warn`, 5xx at
  `error`.

## Docker

A multi-stage `Dockerfile` builds a slim production image (install → compile →
prune dev deps → runtime). It runs as the non-root `node` user under **tini**,
which forwards `SIGTERM` so the graceful-shutdown hook runs on stop.

```bash
docker build -t ts-boilerplate .
docker run --rm -p 3000:3000 --env-file .env ts-boilerplate
```

`docker-compose.yml` remains for local infrastructure (KurrentDB + PostgreSQL);
the image above is the app itself, for a registry/orchestrator.

## Testing

| Command                 | What it runs                                              |
| ----------------------- | --------------------------------------------------------- |
| `npm test`              | All unit tests (Vitest, single run)                       |
| `npm run test:watch`    | Vitest in watch mode                                      |
| `npm run test:coverage` | Unit tests with a coverage report (`@vitest/coverage-v8`) |

Unit tests are co-located as `*.test.ts` next to the code they cover and rely only
on the in-memory adapters (`InMemoryEventStore`, `InMemoryEventBus`) — no running
infrastructure. Cover a `KurrentDBEventStore` with an integration test (e.g.
`testcontainers`) against the `EventStore` contract.

## Adding a new aggregate

Take a `billing` context with an `Invoice` aggregate as an example.

1. **Events** — `src/domain/billing/events.ts`

```ts
import type { Event } from '../event.js'

export type InvoiceIssued = Event<
  'InvoiceIssued',
  { id: string; amountCents: number }
>
export type InvoicePaid = Event<'InvoicePaid', { paidAt: string }>
export type InvoiceEvent = InvoiceIssued | InvoicePaid
```

2. **Aggregate** — `src/domain/billing/invoice.ts` (methods return `DomainResult`; invariants live here)

```ts
import { EventSourcedAggregate } from '../eventSourcedAggregate.js'
import { DomainError, error, ok, type DomainResult } from '../shared/index.js'
import type { InvoiceEvent } from './events.js'

export type InvoiceState = { id: string; amountCents: number; paid: boolean }

export class Invoice extends EventSourcedAggregate<InvoiceState, InvoiceEvent> {
  static issue(params: {
    id: string
    amountCents: number
  }): DomainResult<Invoice> {
    if (params.amountCents <= 0) {
      return error(new DomainError('Invoice amount must be positive'))
    }
    const invoice = new Invoice({ aggregateId: params.id })
    invoice.recordThat('InvoiceIssued', params)
    return ok(invoice)
  }

  pay(): DomainResult<Invoice> {
    if (this.state.paid) {
      return error(new DomainError('Invoice already paid'))
    }
    this.recordThat('InvoicePaid', { paidAt: new Date().toISOString() })
    return ok(this)
  }

  protected override apply(event: InvoiceEvent): void {
    switch (event.type) {
      case 'InvoiceIssued':
        this.state = {
          id: event.data.id,
          amountCents: event.data.amountCents,
          paid: false,
        }
        break
      case 'InvoicePaid':
        this.state = { ...this.state, paid: true }
        break
    }
  }
}
```

3. **Repository interface** — `src/domain/billing/invoiceRepository.ts`

```ts
import type { EventSourcedAggregateRepository } from '../contracts.js'
import type { Invoice } from './invoice.js'

export interface InvoiceRepository extends EventSourcedAggregateRepository<Invoice> {}
```

4. **Repository implementation** — `src/infrastructure/persistence/repositories/eventstoreInvoiceRepository.ts`
   extends `AbstractEventStoreRepository` (writes/reads the Kurrent stream) and takes
   the Postgres `pool` to add read-model lookups (e.g. `findByNumber`).

5. **Projection** — implement `Projection`
   (`infrastructure/persistence/projection.ts`) that writes to an
   `invoices_read_model` Postgres table (add its migration under `migrations/`)
   and register it on the `ProjectionManager`. It is a read-side adapter, so it
   lives in `infrastructure`. Implement a `Saga` (interface in
   `application/saga.ts`, concrete in `application/billing/`) registered on the
   `SagaManager` instead when reacting across aggregates.

6. **Application service** — `src/application/billing/` orchestrates the use case
   (load via repository, call the aggregate method, save).

7. **Wire it up** in `src/main.ts`: create the `KurrentDBEventStore` from
   `config.eventStoreConnectionString` + repository, then register the
   projection/saga on a `ProjectionManager` / `SagaManager` built from a
   `SubscriptionFactory` (`kurrentSubscriptionFactory` in prod,
   `inMemorySubscriptionFactory` in dev), and expose the service through a router.

## Conventions

- Aggregates carry **no** `Aggregate` suffix (`class Invoice`, not `InvoiceAggregate`).
- Concrete implementations use a **technology prefix**, never `Impl`/`Imp`
  (`KurrentDBEventStore`, `EventstoreInvoiceRepository`, `InMemoryEventBus`).
- Domain methods return `DomainResult`; throw only for truly exceptional cases. The
  interface layer lets errors bubble to the central error middleware.
- Prefer string unions over `enum`. No `any` in new code — `unknown` + narrowing.
- Events are named in the past tense and carry a version in metadata.
- Layering is enforced by ESLint (`import-x/no-restricted-paths`): `domain`
  imports nothing outward, `application` imports `domain` only, `api` never
  imports `infrastructure` adapters.
- Read-side **projections live in `infrastructure`** (`persistence/projection.ts`) —
  they build query models and hold no business rules; **sagas live in
  `application`** (`saga.ts` + concrete `*Saga.ts`) — they orchestrate across
  aggregates. The subscription/runner/manager machinery is infrastructure; the
  application only declares its `EventFilter`.
- **Commits:** Conventional Commits, enforced by commitlint on `commit-msg`
  (types: `feat`, `fix`, `perf`, `refactor`, `revert`, `docs`, `chore`, `test`,
  `ci`, `style`, `build`). Git hooks are managed by Husky and installed on
  `npm install` (`prepare`): `pre-commit` runs lint-staged (ESLint `--fix` +
  Prettier on staged files), `commit-msg` runs commitlint.
- **Config:** one Zod schema in `config.ts` validates env at boot; production-only
  guards reject dev-only infrastructure (localhost hosts, non-TLS event store).
