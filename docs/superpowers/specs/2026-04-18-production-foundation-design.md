# Production Foundation Design

## Summary

Harden the current CAD voice floorplan prototype into a production-ready foundation for an internet-facing product. The system must support authenticated users, private saved project history, enterprise-sized prompts, safer AI orchestration, validated structured plans, and export paths that can be used with AutoCAD.

This spec covers the first sub-project only: production foundation. It intentionally does not try to solve every future feature in one pass.

## Goals

- Support public internet deployment.
- Require user accounts for generation, saved history, and export.
- Keep Vercel preview support while designing for VPS production.
- Put all AI access behind the server.
- Add real security controls: auth, authorization, validation, rate limiting, logging, and fail-safe behavior.
- Make orchestration stateful and traceable instead of loose helper calls.
- Persist private projects, plan versions, and export artifacts.
- Make exports come from validated structured plan data, not raw chat output.

## Non-Goals

- Do not add Google OAuth or Apple login in v1.
- Do not redesign the chat-first UI again in this sub-project.
- Do not replace the deterministic geometry engine with LLM-owned geometry.
- Do not build a full microservice platform from day one.
- Do not make DXF the internal source of truth.

## Chosen Direction

Use a clean three-part product boundary:

1. Frontend app
2. Backend API and orchestration service
3. Database and file storage

This is the right middle ground.

- It is much stronger than patching the current thin Express API in place.
- It is much simpler than jumping straight into many services and queues.
- It supports Vercel preview now and VPS production later without locking the architecture to one platform.

## Product Context

The current codebase is still prototype-grade.

- The frontend is a Vite/React app.
- The backend is a thin Express server.
- The server calls OpenRouter directly.
- There is no user auth.
- There is no ownership enforcement.
- There is no durable database state.
- There are no production-grade rate limits or request validation layers.

The production foundation must correct those gaps first before broader orchestration sophistication or deeper AutoCAD workflows are added.

## Deployment Model

### Preview

- Frontend deployed on Vercel
- Preview API environment
- Preview database
- Preview secrets

### Production

- Frontend and backend deployed to VPS
- Production database
- Production file storage
- Production secrets

### Rule

Preview and production must share the same application architecture and API contract. Only environment configuration should change.

## Architecture

### 1. Frontend App

Responsible for:

- login and signup
- chat-first prompt flow
- one-at-a-time follow-up questions
- project list and private history
- plan viewing
- export actions

The frontend must never call OpenRouter or any AI provider directly.

### 2. Backend API

Responsible for:

- authentication
- authorization
- request validation
- rate limiting
- orchestration state handling
- project and history persistence
- plan generation and validation
- export creation
- logging and audit events

The backend is the only system that may call AI providers.

### 3. Database and File Storage

Responsible for:

- user records
- sessions
- projects
- plan versions
- conversation turns
- clarification answers
- export artifacts
- audit events

## Backend Module Split

The backend can start as one codebase, but it must have clear internal boundaries.

### Auth Module

- signup
- login
- password hashing
- session or token issuance
- session verification

### Project Module

- create project
- rename project
- load project
- save project
- list user history
- list plan versions

### Chat and Orchestration Module

- accept prompt input
- store request context
- ask one follow-up question at a time
- save the question and answer trail
- call the AI provider safely
- merge AI semantic output with deterministic planning

### Planning Engine

- deterministic geometry generation
- layout constraints
- fit checks
- opening placement against walls
- validation and repair
- structured plan output

### Export Module

- DXF generation
- export metadata
- artifact storage
- export retrieval

### Security and Ops Module

- validation
- rate limiting
- CORS and origin rules
- security headers
- structured logging
- health checks
- abuse controls

## Orchestration Design

Production orchestration must behave like a state machine, not a loose set of helper calls.

### States

- `draft`
- `awaiting_answer`
- `planning`
- `validating`
- `needs_revision`
- `ready`
- `exported`
- `failed`

### Flow

1. Intake validated prompt and project context
2. Extract known constraints
3. Detect missing required information
4. Ask one follow-up question at a time
5. Save each answer
6. Run semantic planning through AI
7. Run deterministic geometry generation
8. Run validation checks
9. Repair if safely possible
10. Save the resulting plan version and metadata

### Boundary Rule

The AI may produce:

- summaries
- assumptions
- room and object intent
- missing questions
- semantic tasks
- patch suggestions

The AI may not become the final owner of exact geometry.

The deterministic planning engine remains the source of truth for:

- room placement
- wall geometry
- openings
- dimensions
- final structured plan state

This boundary is required to avoid hidden prompt state, inconsistent geometry, and unreliable exports.

## Security Design

### Authentication

v1 uses email and password only.

- strong password hashing
- protected routes for generation, history, and export
- preview and production secrets kept separate

### Authorization

Every project, plan version, and export artifact must be owned by a user. Every protected read or write must verify ownership server-side.

### Input Validation

Validate every API request on the server.

Enforce separate limits for:

- prompt size
- follow-up answer size
- project title size
- request body size
- orchestration runtime
- export request size

### Prompt Size Policy

Support enterprise-sized prompts in v1.

- prompt limit: up to 4000 words
- body size limit: separate hard technical limit
- follow-up answers: limited, but generous

Prompt size limits must not constrain internal planning, validation, or repair passes. Internal planning depth is a system-side responsibility, not a user text limit.

### Rate Limiting

Apply separate limits by endpoint class:

- signup and login
- plan generation
- follow-up question/answer orchestration
- export creation

Use:

- IP-based limits before login
- user-based limits after login

Auth endpoints must have the strictest controls.

### Network and Header Security

- strict CORS allowlist
- HTTPS in preview and production
- security headers
- trusted origin checks
- no secrets in the frontend bundle

### Logging and Audit

Log:

- auth events
- generation requests
- validation failures
- export events
- permission denials
- abnormal orchestration failures

Logs must include request IDs and avoid leaking secrets.

### Failure Behavior

Fail closed.

- invalid auth -> deny
- invalid input -> reject
- invalid ownership -> deny
- AI provider failure -> safe fallback or structured failure
- invalid plan -> do not export

## Data Model

Persist the following records:

- `User`
- `Session`
- `Project`
- `PlanVersion`
- `ConversationTurn`
- `ClarificationAnswer`
- `ExportArtifact`
- `AuditEvent`

### Plan Version Contract

Each saved plan version should include:

- source prompt
- collected answers
- orchestration summary
- assumptions
- structured plan data
- validation results
- export readiness state
- created export references

This makes the system replayable, reviewable, and auditable.

## Export Design

DXF is an output format, not the source of truth.

The internal source of truth must be a structured plan object that includes:

- rooms
- walls
- openings
- fixtures
- furniture
- dimensions
- layers and tags
- validation state

Exports should be generated from that structured object into:

- DXF for AutoCAD import
- JSON plan package for reload/rebuild workflows

This keeps AutoCAD export stable even when the conversational layer changes.

## Validation Pipeline

Before a plan can be marked ready or exported, the backend must run a mandatory validation pass.

Checks include:

- room fit
- object bounds
- wall alignment
- opening placement against walls
- collision and overlap checks
- dimension consistency
- impossible-request detection
- export readiness

If issues are repairable, the system may repair and record what changed.

If issues are not repairable, the plan must move to `needs_revision` instead of silently producing a bad drawing.

## Anti-Breakage Rules

This project must explicitly defend against AI-assisted code drift and maintainability collapse.

Required rules:

1. No feature merge without tests for the touched flow
2. Shared API and orchestration types live in one place
3. API request and response shapes are validated and versionable
4. AI output cannot bypass deterministic validation
5. Export code cannot read raw chat text directly
6. Saved plan versions must remain re-loadable and re-exportable
7. CI must run lint, tests, build, and dependency/security checks

## Research Notes

The design is aligned with recent external guidance:

- OWASP Top 10:2025 continues to emphasize broken access control, security misconfiguration, supply chain failures, injection, authentication failures, logging failures, and exceptional-condition handling as core production risks.
- NIST SSDF continues to support upfront secure design, validation, and secure development lifecycle controls.
- DORA 2025 reports that AI acts as an amplifier of existing organizational strengths and weaknesses rather than a substitute for good engineering discipline.
- GitClear 2025 reports rising code cloning and short-term churn in AI-assisted development, which supports stronger boundaries and anti-breakage rules.
- Veracode 2025 reports that AI-generated code still fails security checks often enough that review and validation cannot be optional.
- NCSC published on 24 March 2026 that AI-produced code currently poses serious risks for many organizations even while offering long-term opportunity, which supports a guarded architecture rather than a prompt-only build style.

## Testing Expectations

### Functional

- signup and login work
- protected routes reject anonymous access
- users can only access their own projects
- prompt submission persists correctly
- follow-up question flow is saved and replayable
- valid plans become ready
- invalid plans move to revision state
- exports are created only from validated plans

### Security

- auth endpoints enforce rate limits
- API rejects malformed bodies
- ownership checks prevent cross-user access
- secrets stay server-side
- preview and production environment separation is verified

### Reliability

- AI failure does not corrupt saved project state
- retries and failure states are observable
- old plan versions can be reloaded
- old plan versions can be re-exported

## Risks

- Trying to harden the prototype without introducing clearer boundaries will preserve current failure modes.
- Letting AI own geometry would make plan behavior unpredictable and export quality unstable.
- Treating DXF as the internal truth would make iteration and validation much harder.
- Supporting large prompts without strict validation, rate limits, and timeouts would create abuse and cost risks.

## Follow-On Work

This foundation spec intentionally prepares for later sub-projects:

1. codebase anti-drift improvements
2. deeper agent orchestration sophistication
3. stronger AutoCAD export workflow

Those should build on this foundation instead of bypassing it.

## Open Questions

- Exact auth storage pattern: secure server sessions vs short-lived access tokens plus refresh flow
- Exact database choice for preview and production
- Exact storage choice for export artifacts
- Exact VPS runtime stack for the production backend
