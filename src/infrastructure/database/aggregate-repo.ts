import { Database } from "bun:sqlite"
import type { AggregateStats } from "../../domain/weather.ts"

interface AggregateRow {
  id: number
  country_code: string
  start_year: number
  end_year: number
  temp_mean: number
  temp_stddev: number
  pressure_mean: number
  pressure_stddev: number
  precip_mean: number
  precip_stddev: number
  fetched_at: number
}

const rowToStats = (row: AggregateRow): AggregateStats => ({
  countryCode: row.country_code,
  startYear: row.start_year,
  endYear: row.end_year,
  tempMean: row.temp_mean,
  tempStddev: row.temp_stddev,
  pressureMean: row.pressure_mean,
  pressureStddev: row.pressure_stddev,
  precipMean: row.precip_mean,
  precipStddev: row.precip_stddev,
  fetchedAt: row.fetched_at,
})

const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000

export const aggregateRepo = (db: Database) => ({
  findCached: (code: string, startYear: number, endYear: number): AggregateStats | null => {
    const cutoff = Date.now() - SEVEN_DAYS_MS
    const row = db.query<AggregateRow, [string, number, number, number]>(`
      SELECT * FROM historical_cache
      WHERE country_code = ? AND start_year = ? AND end_year = ? AND fetched_at > ?
    `).get(code, startYear, endYear, cutoff)
    return row ? rowToStats(row) : null
  },

  upsert: (stats: AggregateStats): void => {
    db.prepare(`
      INSERT INTO historical_cache
        (country_code, start_year, end_year, temp_mean, temp_stddev,
         pressure_mean, pressure_stddev, precip_mean, precip_stddev, fetched_at)
      VALUES
        ($country_code, $start_year, $end_year, $temp_mean, $temp_stddev,
         $pressure_mean, $pressure_stddev, $precip_mean, $precip_stddev, $fetched_at)
      ON CONFLICT(country_code, start_year, end_year) DO UPDATE SET
        temp_mean = excluded.temp_mean,
        temp_stddev = excluded.temp_stddev,
        pressure_mean = excluded.pressure_mean,
        pressure_stddev = excluded.pressure_stddev,
        precip_mean = excluded.precip_mean,
        precip_stddev = excluded.precip_stddev,
        fetched_at = excluded.fetched_at
    `).run({
      $country_code: stats.countryCode,
      $start_year: stats.startYear,
      $end_year: stats.endYear,
      $temp_mean: stats.tempMean,
      $temp_stddev: stats.tempStddev,
      $pressure_mean: stats.pressureMean,
      $pressure_stddev: stats.pressureStddev,
      $precip_mean: stats.precipMean,
      $precip_stddev: stats.precipStddev,
      $fetched_at: stats.fetchedAt,
    })
  },
})
