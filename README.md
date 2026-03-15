# weather-tui

A terminal UI weather app showing current conditions, 16-day forecasts, and historical climate aggregates for every independent nation on Earth.

No API keys required — uses the free [Open-Meteo](https://open-meteo.com) and [REST Countries](https://restcountries.com) APIs.

---

## Usage

**Prerequisite:** [Bun](https://bun.sh) must be installed.

```sh
bun start          # run the app
bun dev            # dev mode with auto-restart on file changes
```

On first run, the app automatically creates a local `weather.db` SQLite database, seeds country data, and begins syncing live weather for all countries in the background. No manual setup needed.

### Keyboard shortcuts

| Key | Action |
|---|---|
| `F1` / `F2` / `F3` | Jump to Current / Forecast / Aggregates tab |
| `Tab` / `Shift+Tab` | Cycle focus between panels |
| `↑` / `↓` | Navigate country list |
| Type to search | Filter countries by name |
| `Ctrl+E` | Toggle error log overlay |
| `Ctrl+C` | Quit |

### Build a standalone binary

```sh
bun run build      # outputs ./weather-tui
```

---

## Development

### Tests

```sh
bun test                                         # all tests
bun test src/__tests__/domain/                   # a specific layer
bun test --test-name-pattern "pattern"           # filter by name
```

### Lint & format

```sh
bunx biome check --write .    # lint + format + organize imports (run before committing)
bunx biome check .            # check only (CI mode)
```

### Project structure

```
src/
├── domain/          # pure types and logic — no I/O
├── application/     # use cases (collector, weather service, seeder)
├── infrastructure/  # SQLite repos and HTTP API clients
└── ui/              # TUI components and tab views
```

Layers depend strictly downward: `UI → Application → Domain`. Infrastructure implements interfaces defined by Application. See [AGENTS.md](./AGENTS.md) for full architecture and contribution guidelines.
