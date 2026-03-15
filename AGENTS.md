# AGENTS.md — Rincewind / weather-tui

Guidance for agentic coding agents working in this repository.

## Project Overview

`weather-tui` is a terminal UI weather application built with:
- **Bun** — runtime, bundler, and test runner (no Node.js)
- **`@opentui/core`** — terminal rendering (TUI framework)
- **Bun SQLite** (`bun:sqlite`) — local data persistence
- **Open-Meteo API** — current weather, 16-day forecasts, ERA5 historical archives
- **REST Countries API** — seed data for all independent nations
- **Biome** — linting and formatting (no ESLint, no Prettier)

The sole project lives in `weather-tui/`. All commands below assume you are inside that directory.

---

## Repository Structure

```
weather-tui/
├── src/
│   ├── index.ts                  # Entry point
│   ├── domain/                   # Pure domain types and logic (no dependencies)
│   ├── application/              # Use cases: collector, seeder, weather-service
│   ├── infrastructure/
│   │   ├── api/                  # Open-Meteo and REST Countries HTTP clients
│   │   └── database/             # SQLite repositories and schema
│   ├── ui/
│   │   ├── app.ts
│   │   ├── components/           # Reusable TUI components
│   │   └── views/                # Tab views: current, forecast, aggregate
│   └── __tests__/                # Tests mirror the src/ layer structure
├── biome.json                    # Linter + formatter config
├── tsconfig.json
└── package.json
```

---

## Commands

Run all commands from inside `weather-tui/`.

### Run / Dev

```sh
bun run src/index.ts          # Run the app
bun --watch src/index.ts      # Dev mode with auto-restart
```

### Testing

```sh
bun test                                                    # Run all tests
bun test src/__tests__/domain/weather.test.ts               # Run a single test file
bun test --test-name-pattern "pattern"                      # Run tests by name pattern
bun test src/__tests__/infrastructure/                      # Run a directory of tests
```

### Lint / Format

```sh
bunx biome check --write .    # Lint + format + organize imports (preferred)
bunx biome lint .             # Lint only
bunx biome format --write .   # Format only
bunx biome check .            # Check without writing (CI mode)
```

Run `bunx biome check --write .` before committing to ensure the code is clean.

---

## TypeScript

- **Strict mode** is enabled (`"strict": true` in tsconfig).
- **No build step** — Bun executes TypeScript directly; `"noEmit": true`.
- **Module resolution**: `"bundler"` with `"allowImportingTsExtensions": true`.
- All imports must use explicit `.ts` extensions:
  ```ts
  import { createWeatherService } from "./weather-service.ts"
  ```
- Use `import type` for type-only imports:
  ```ts
  import type { WeatherReading } from "../domain/weather.ts"
  ```
- Never use barrel `index.ts` re-export files — import modules directly.

---

## Code Style

### Formatting (enforced by Biome)

- **Indentation**: tabs (not spaces)
- **Quotes**: double quotes (`"`)
- **Import organization**: automatic via Biome assist — do not manually sort

### Functions and Classes

- **No classes** — use factory functions returning plain objects:
  ```ts
  export const createWeatherRepo = (db: Database) => ({
    insert: (reading: WeatherReading) => { ... },
    findLatest: (countryCode: string) => { ... },
  })
  ```
- Export types derived from factory return types:
  ```ts
  export type WeatherRepo = ReturnType<typeof createWeatherRepo>
  ```
- Prefer arrow functions for simple helpers:
  ```ts
  const formatTemp = (t: number) => `${t.toFixed(1)}°C`
  ```
- Use early returns over nested conditions:
  ```ts
  if (!reading) return null
  // ... rest of function
  ```
- Keep functions under 50 lines; split files over 200 lines.

### Constants and Magic Values

- Extract magic values as named constants at the top of the file:
  ```ts
  const HOUR_MS = 60 * 60 * 1000
  const CACHE_TTL_DAYS = 7
  ```
- Group UI colour constants into a `COLORS` object at the top of UI files.

---

## Naming Conventions

| Entity | Convention | Example |
|---|---|---|
| Variables / functions | camelCase | `fetchWeather`, `countryCode` |
| Interfaces / types | PascalCase | `WeatherReading`, `CountryRepo` |
| Constants | SCREAMING_SNAKE_CASE | `HOUR_MS`, `MAX_CONCURRENCY` |
| Files | kebab-case | `weather-service.ts`, `country-repo.ts` |
| DB column names (raw rows) | snake_case | `country_code`, `recorded_at` |
| Internal DB row interfaces | PascalCase + `Row` suffix | `WeatherRow`, `ForecastRow` |

---

## Architecture Rules

The codebase follows a strict layered architecture. Respect the dependency direction:

```
Domain → (no dependencies)
Application → Domain
Infrastructure → Domain, Application interfaces
UI → Application, Domain
```

- **Domain** (`src/domain/`): pure types and logic only — no I/O, no framework imports.
- **Application** (`src/application/`): orchestrates use cases using domain types and injected infrastructure.
- **Infrastructure** (`src/infrastructure/`): implements repos and API clients; accepts `db: Database` via dependency injection.
- **UI** (`src/ui/`): renders state; calls application layer only; never touches infrastructure directly.

Do not mix layers. Database queries belong in `infrastructure/database/`, not in application or UI code.

---

## Database Conventions

- Each repository is a factory function: `(db: Database) => ({ method, ... })`
- Raw SQL row interfaces are defined internally with snake_case columns:
  ```ts
  interface WeatherRow { country_code: string; temp_c: number; recorded_at: number }
  ```
- Mapper functions convert rows to domain types:
  ```ts
  const rowToReading = (row: WeatherRow): WeatherReading => ({ ... })
  ```
- Parameterized queries use the `$param` prefix syntax:
  ```ts
  db.query("SELECT * FROM readings WHERE country_code = $code").get({ $code: code })
  ```
- Use transactions for bulk operations and atomic replace patterns.

---

## Error Handling

- Return explicit `null` (not `undefined`) for "not found" results from repos.
- Use `?? 0` null-coalescing for optional numeric fields from external APIs.
- No raw `any` in production code. Use `biome-ignore` with a comment only in tests when unavoidable:
  ```ts
  // biome-ignore lint/suspicious/noExplicitAny: test-only mock
  ```
- Async errors should propagate naturally via `async/await`; avoid swallowing errors silently.

---

## Testing Patterns

Tests use Bun's built-in test runner (`bun:test`). No Jest, no Vitest.

```ts
import { describe, it, expect, beforeEach, mock } from "bun:test"
```

- **Structure**: `describe` → `it` — use plain English sentences for test names.
- **Database**: each test gets a fresh in-memory SQLite via a `makeDb()` helper from `src/__tests__/helpers/db.ts`.
- **Mocking modules**: use `mock.module(...)` before a dynamic `await import(...)`:
  ```ts
  mock.module("../infrastructure/api/open-meteo.ts", () => ({ fetchWeather: mockFn }))
  const { createCollector } = await import("../application/collector.ts")
  ```
- **Typed mocks**: annotate mock generics explicitly: `mock<() => Promise<Reading[]>>()`
- **Fixtures**: use factory functions accepting `Partial<T>` for test data:
  ```ts
  const makeReading = (overrides: Partial<WeatherReading> = {}): WeatherReading => ({
    countryCode: "US", tempC: 20, ...overrides,
  })
  ```
- Tests mirror the `src/` directory layout inside `src/__tests__/`.
