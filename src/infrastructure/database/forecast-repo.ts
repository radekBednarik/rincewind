import { Database } from "bun:sqlite"
import type { ForecastDay } from "../../domain/weather.ts"

interface ForecastRow {
  id: number
  country_code: string
  fetched_at: number
  forecast_date: string
  temp_max: number
  temp_min: number
  precipitation_sum: number
  weather_code: number
}

const rowToForecast = (row: ForecastRow): ForecastDay => ({
  id: row.id,
  countryCode: row.country_code,
  fetchedAt: row.fetched_at,
  forecastDate: row.forecast_date,
  tempMax: row.temp_max,
  tempMin: row.temp_min,
  precipitationSum: row.precipitation_sum,
  weatherCode: row.weather_code,
})

export const forecastRepo = (db: Database) => ({
  replaceForCountry: (code: string, days: ForecastDay[]): void => {
    const del = db.prepare("DELETE FROM weather_forecasts WHERE country_code = ?")
    const ins = db.prepare(`
      INSERT INTO weather_forecasts
        (country_code, fetched_at, forecast_date, temp_max, temp_min, precipitation_sum, weather_code)
      VALUES
        ($country_code, $fetched_at, $forecast_date, $temp_max, $temp_min, $precipitation_sum, $weather_code)
    `)
    const replace = db.transaction(() => {
      del.run(code)
      for (const d of days) {
        ins.run({
          $country_code: d.countryCode,
          $fetched_at: d.fetchedAt,
          $forecast_date: d.forecastDate,
          $temp_max: d.tempMax,
          $temp_min: d.tempMin,
          $precipitation_sum: d.precipitationSum,
          $weather_code: d.weatherCode,
        })
      }
    })
    replace()
  },

  findForCountry: (code: string): ForecastDay[] => {
    const rows = db.query<ForecastRow, [string]>(`
      SELECT f.*
      FROM weather_forecasts f
      INNER JOIN (
        SELECT country_code, MAX(fetched_at) as max_fetched
        FROM weather_forecasts WHERE country_code = ?
        GROUP BY country_code
      ) latest ON f.country_code = latest.country_code AND f.fetched_at = latest.max_fetched
      ORDER BY f.forecast_date ASC
    `).all(code)
    return rows.map(rowToForecast)
  },
})
