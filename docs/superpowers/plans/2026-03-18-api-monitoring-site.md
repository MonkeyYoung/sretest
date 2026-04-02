# API Monitoring Site Plan

## Scope

Build a full-stack monitoring dashboard in `/home/monkey/superpowers/apitest` for configured HTTP APIs. Version one focuses on:

- Availability monitoring
- Latency monitoring
- Configurable methods, headers, auth, body, and assertions
- Dashboard, monitor list, monitor detail, and configuration form

## File Map

- `package.json`: workspace scripts and shared tooling
- `.env.example`: documented runtime variables
- `packages/server`: probe scheduler, API endpoints, metrics aggregation
- `packages/web`: React dashboard and monitor management UI

## Steps

1. Scaffold workspace, strict TypeScript, linting, and runtime scripts.
2. Write failing backend tests for monitor storage, probe execution, and metrics aggregation.
3. Implement minimal server code to satisfy tests and expose REST endpoints.
4. Write failing frontend tests for dashboard rendering and monitor form flow.
5. Implement dashboard pages and wire them to the server API.
6. Run `npm test`, `npm run build`, and `npm run lint`.
