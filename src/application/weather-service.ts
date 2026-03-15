import type { Database } from "bun:sqlite"
import type { WeatherReading, ForecastDay, AggregateStats } from "../domain/weather.ts"
import type { Country } from "../domain/country.ts"
import { countryRepo } from "../infrastructure/database/country-repo.ts"
import { weatherRepo } from "../infrastructure/database/weather-repo.ts"
import { forecastRepo } from "../infrastructure/database/forecast-repo.ts"
import { aggregateRepo } from "../infrastructure/database/aggregate-repo.ts"
import { fetchCurrentAndForecast, fetchHistoricalAggregates } from "../infrastructure/api/open-meteo.ts"

export const createWeatherService = (db: Database) => {
  const countries = countryRepo(db)
  const readings = weatherRepo(db)
  const forecasts = forecastRepo(db)
  const aggregates = aggregateRepo(db)

  const getAllCountries = (): Country[] => countries.findAll()

  const searchCountries = (query: string): Country[] =>
    query.trim() === "" ? countries.findAll() : countries.search(query)

  const getCurrentWeather = async (countryCode: string): Promise<WeatherReading | null> => {
    // Return cached reading from DB if available
    const cached = readings.latestForCountry(countryCode)
    if (cached) return cached

    // Fallback: fetch live if no data in DB yet
    const country = countries.findByCode(countryCode)
    if (!country) return null

    try {
      const { reading, forecast } = await fetchCurrentAndForecast(
        country.code,
        country.latitude,
        country.longitude,
      )
      readings.insert(reading)
      forecasts.replaceForCountry(country.code, forecast)
      return reading
    } catch {
      return null
    }
  }

  const getForecast = async (countryCode: string): Promise<ForecastDay[]> => {
    const cached = forecasts.findForCountry(countryCode)
    if (cached.length > 0) return cached

    const country = countries.findByCode(countryCode)
    if (!country) return []

    try {
      const { reading, forecast } = await fetchCurrentAndForecast(
        country.code,
        country.latitude,
        country.longitude,
      )
      readings.insert(reading)
      forecasts.replaceForCountry(country.code, forecast)
      return forecast
    } catch {
      return []
    }
  }

  const getAggregates = async (
    countryCode: string,
    startYear: number,
    endYear: number,
  ): Promise<AggregateStats | null> => {
    const cached = aggregates.findCached(countryCode, startYear, endYear)
    if (cached) return cached

    const country = countries.findByCode(countryCode)
    if (!country) return null

    const stats = await fetchHistoricalAggregates(
      country.code,
      country.latitude,
      country.longitude,
      startYear,
      endYear,
    )
    aggregates.upsert(stats)
    return stats
  }

  return { getAllCountries, searchCountries, getCurrentWeather, getForecast, getAggregates }
}

export type WeatherService = ReturnType<typeof createWeatherService>
