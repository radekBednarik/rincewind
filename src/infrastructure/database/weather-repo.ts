import { Database } from "bun:sqlite"
import type { WeatherReading } from "../../domain/weather.ts"

interface WeatherRow {
  id: number
  country_code: string
  recorded_at: number
  temperature: number
  pressure: number
  precipitation: number
  weather_code: number
  wind_speed: number
  humidity: number
}

const rowToReading = (row: WeatherRow): WeatherReading => ({
  id: row.id,
  countryCode: row.country_code,
  recordedAt: row.recorded_at,
  temperature: row.temperature,
  pressure: row.pressure,
  precipitation: row.precipitation,
  weatherCode: row.weather_code,
  windSpeed: row.wind_speed,
  humidity: row.humidity,
})

const NINETY_DAYS_MS = 90 * 24 * 60 * 60 * 1000

export const weatherRepo = (db: Database) => ({
  insert: (reading: WeatherReading): void => {
    db.prepare(`
      INSERT INTO weather_readings
        (country_code, recorded_at, temperature, pressure, precipitation, weather_code, wind_speed, humidity)
      VALUES
        ($country_code, $recorded_at, $temperature, $pressure, $precipitation, $weather_code, $wind_speed, $humidity)
    `).run({
      $country_code: reading.countryCode,
      $recorded_at: reading.recordedAt,
      $temperature: reading.temperature,
      $pressure: reading.pressure,
      $precipitation: reading.precipitation,
      $weather_code: reading.weatherCode,
      $wind_speed: reading.windSpeed,
      $humidity: reading.humidity,
    })
  },

  latestForCountry: (code: string): WeatherReading | null => {
    const row = db.query<WeatherRow, [string]>(`
      SELECT * FROM weather_readings
      WHERE country_code = ?
      ORDER BY recorded_at DESC
      LIMIT 1
    `).get(code)
    return row ? rowToReading(row) : null
  },

  pruneOldRecords: (): number => {
    const cutoff = Date.now() - NINETY_DAYS_MS
    const result = db.prepare(
      "DELETE FROM weather_readings WHERE recorded_at < ?"
    ).run(cutoff)
    return result.changes
  },
})
