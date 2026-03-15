import {
  BoxRenderable,
  TextRenderable,
  TextTableRenderable,
  fg as fgChunk,
} from "@opentui/core"
import type { TextChunk } from "@opentui/core"
import type { CliRenderer } from "@opentui/core"
import type { WeatherService } from "../../application/weather-service.ts"
import type { WeatherReading } from "../../domain/weather.ts"
import { wmoDescription } from "../../domain/weather.ts"
import { createCountrySelector } from "../components/country-selector.ts"
import type { Country } from "../../domain/country.ts"

const COLORS = {
  bg: "#1a1e2e",
  cardBg: "#252840",
  border: "#3a4070",
  title: "#7aa2f7",
  label: "#6b7399",
  value: "#c0c8e8",
  accent: "#9ece6a",
  warning: "#e0af68",
  error: "#f7768e",
  wind: "#73daca",
  humidity: "#7dcfff",
}

const formatTemp = (t: number) => `${t.toFixed(1)}°C`
const formatPressure = (p: number) => `${p.toFixed(1)} hPa`
const formatPrecip = (p: number) => `${p.toFixed(1)} mm`
const formatWind = (w: number) => `${w.toFixed(1)} km/h`
const formatHumidity = (h: number) => `${h}%`

export const createCurrentView = (renderer: CliRenderer, service: WeatherService) => {
  const container = new BoxRenderable(renderer, {
    id: "current-view",
    width: "100%",
    flexGrow: 1,
    flexDirection: "row",
    backgroundColor: COLORS.bg,
  })

  // Left panel: country selector
  const leftPanel = new BoxRenderable(renderer, {
    id: "cv-left",
    width: 38,
    flexDirection: "column",
    borderStyle: "single",
    border: true,
    borderColor: COLORS.border,
    title: " Countries ",
    backgroundColor: COLORS.bg,
  })

  // Right panel: weather card
  const rightPanel = new BoxRenderable(renderer, {
    id: "cv-right",
    flexGrow: 1,
    flexDirection: "column",
    borderStyle: "single",
    border: true,
    borderColor: COLORS.border,
    title: " Current Weather ",
    backgroundColor: COLORS.bg,
    padding: 1,
  })

  const placeholderText = new TextRenderable(renderer, {
    id: "cv-placeholder",
    content: "Select a country to view current weather.",
    fg: COLORS.label,
  })

  const weatherCard = new BoxRenderable(renderer, {
    id: "cv-card",
    width: "100%",
    flexDirection: "column",
    visible: false,
  })

  const countryTitle = new TextRenderable(renderer, {
    id: "cv-country-title",
    content: "",
    fg: COLORS.title,
    marginBottom: 1,
  })

  const dataTable = new TextTableRenderable(renderer, {
    id: "cv-table",
    width: "100%",
    showBorders: false,
    outerBorder: false,
    cellPadding: 1,
    fg: COLORS.value,
  })

  const loadingText = new TextRenderable(renderer, {
    id: "cv-loading",
    content: "Loading weather data...",
    fg: COLORS.warning,
    visible: false,
  })

  const errorText = new TextRenderable(renderer, {
    id: "cv-error",
    content: "",
    fg: COLORS.error,
    visible: false,
  })

  weatherCard.add(countryTitle)
  weatherCard.add(dataTable)

  rightPanel.add(placeholderText)
  rightPanel.add(weatherCard)
  rightPanel.add(loadingText)
  rightPanel.add(errorText)

  const showLoading = (country: Country) => {
    placeholderText.visible = false
    weatherCard.visible = false
    errorText.visible = false
    loadingText.content = `Loading weather for ${country.name}...`
    loadingText.visible = true
  }

  const showError = (msg: string) => {
    placeholderText.visible = false
    weatherCard.visible = false
    loadingText.visible = false
    errorText.content = msg
    errorText.visible = true
  }

  const showWeather = (country: Country, reading: WeatherReading) => {
    loadingText.visible = false
    errorText.visible = false
    placeholderText.visible = false

    countryTitle.content = `${country.name}  (${country.capital || country.code})`
    rightPanel.title = " Current Weather "

    const cell = (text: string, color: string): TextChunk[] => [fgChunk(color)(text)]

    const rows: [string, string][] = [
      ["Temperature", formatTemp(reading.temperature)],
      ["Feels like", formatTemp(reading.temperature)],
      ["Condition", wmoDescription(reading.weatherCode)],
      ["Pressure", formatPressure(reading.pressure)],
      ["Precipitation", formatPrecip(reading.precipitation)],
      ["Wind speed", formatWind(reading.windSpeed)],
      ["Humidity", formatHumidity(reading.humidity)],
      ["Updated", new Date(reading.recordedAt).toLocaleTimeString()],
    ]

    dataTable.content = rows.map(([label, value]) => [
      cell(label, COLORS.label),
      cell(value, COLORS.value),
    ])

    weatherCard.visible = true
  }

  const selector = createCountrySelector(renderer, service, {
    onCountrySelected: async (country: Country) => {
      showLoading(country)
      const reading = await service.getCurrentWeather(country.code)
      if (!reading) {
        showError(`No weather data available for ${country.name}.`)
        return
      }
      showWeather(country, reading)
    },
  })

  leftPanel.add(selector.container)
  container.add(leftPanel)
  container.add(rightPanel)

  const focusables = [selector.searchInput, selector.countryList]

  const activate = () => selector.focusSearch()

  return { container, focusables, activate }
}

export type CurrentView = ReturnType<typeof createCurrentView>
