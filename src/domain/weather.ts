export interface WeatherReading {
  id?: number
  countryCode: string
  recordedAt: number    // Unix timestamp
  temperature: number   // °C
  pressure: number      // hPa sea-level
  precipitation: number // mm
  weatherCode: number   // WMO code
  windSpeed: number     // km/h
  humidity: number      // %
}

export interface ForecastDay {
  id?: number
  countryCode: string
  fetchedAt: number
  forecastDate: string  // YYYY-MM-DD
  tempMax: number       // °C
  tempMin: number       // °C
  precipitationSum: number // mm
  weatherCode: number
}

export interface AggregateStats {
  countryCode: string
  startYear: number
  endYear: number
  tempMean: number
  tempStddev: number
  pressureMean: number
  pressureStddev: number
  precipMean: number
  precipStddev: number
  fetchedAt: number
}

// WMO Weather Interpretation Codes
export const WMO_DESCRIPTIONS: Record<number, string> = {
  0: "Clear sky",
  1: "Mainly clear",
  2: "Partly cloudy",
  3: "Overcast",
  45: "Fog",
  48: "Icy fog",
  51: "Light drizzle",
  53: "Moderate drizzle",
  55: "Dense drizzle",
  56: "Light freezing drizzle",
  57: "Heavy freezing drizzle",
  61: "Slight rain",
  63: "Moderate rain",
  65: "Heavy rain",
  66: "Light freezing rain",
  67: "Heavy freezing rain",
  71: "Slight snowfall",
  73: "Moderate snowfall",
  75: "Heavy snowfall",
  77: "Snow grains",
  80: "Slight showers",
  81: "Moderate showers",
  82: "Violent showers",
  85: "Slight snow showers",
  86: "Heavy snow showers",
  95: "Thunderstorm",
  96: "Thunderstorm w/ hail",
  99: "Thunderstorm w/ heavy hail",
}

export const wmoDescription = (code: number): string =>
  WMO_DESCRIPTIONS[code] ?? `Code ${code}`
