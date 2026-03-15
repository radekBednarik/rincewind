import type { Database } from "bun:sqlite"
import { countryRepo } from "../infrastructure/database/country-repo.ts"
import { weatherRepo } from "../infrastructure/database/weather-repo.ts"
import { forecastRepo } from "../infrastructure/database/forecast-repo.ts"
import { fetchCurrentAndForecast } from "../infrastructure/api/open-meteo.ts"

const HOUR_MS = 60 * 60 * 1000
const CONCURRENCY = 10

interface CollectorState {
  lastSyncAt: number | null
  syncing: boolean
  errorCount: number
}

const runBatch = async <T>(
  items: T[],
  concurrency: number,
  fn: (item: T) => Promise<void>,
): Promise<void> => {
  for (let i = 0; i < items.length; i += concurrency) {
    const batch = items.slice(i, i + concurrency)
    await Promise.allSettled(batch.map(fn))
  }
}

export const createCollector = (
  db: Database,
  onSync: (state: CollectorState) => void,
) => {
  const countries = countryRepo(db)
  const readings = weatherRepo(db)
  const forecasts = forecastRepo(db)

  const state: CollectorState = { lastSyncAt: null, syncing: false, errorCount: 0 }

  const runSync = async (): Promise<void> => {
    if (state.syncing) return
    state.syncing = true
    onSync(state)

    const all = countries.findAll()

    await runBatch(all, CONCURRENCY, async (country) => {
      try {
        const { reading, forecast } = await fetchCurrentAndForecast(
          country.code,
          country.latitude,
          country.longitude,
        )
        readings.insert(reading)
        forecasts.replaceForCountry(country.code, forecast)
      } catch {
        state.errorCount++
      }
    })

    readings.pruneOldRecords()

    state.lastSyncAt = Date.now()
    state.syncing = false
    onSync(state)
  }

  const start = (): (() => void) => {
    runSync()
    const timer = setInterval(runSync, HOUR_MS)
    return () => clearInterval(timer)
  }

  return { start, getState: () => state }
}

export type Collector = ReturnType<typeof createCollector>
export type { CollectorState }
