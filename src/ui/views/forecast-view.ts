import {
  BoxRenderable,
  TextRenderable,
  TextTableRenderable,
  ScrollBoxRenderable,
  fg as fgChunk,
} from "@opentui/core"
import type { TextChunk } from "@opentui/core"
import type { CliRenderer } from "@opentui/core"
import type { WeatherService } from "../../application/weather-service.ts"
import type { ForecastDay } from "../../domain/weather.ts"
import { wmoDescription } from "../../domain/weather.ts"
import { createCountrySelector } from "../components/country-selector.ts"
import type { Country } from "../../domain/country.ts"

const COLORS = {
  bg: "#1a1e2e",
  border: "#3a4070",
  title: "#7aa2f7",
  label: "#6b7399",
  header: "#9ece6a",
  value: "#c0c8e8",
  tempHigh: "#f7768e",
  tempLow: "#7dcfff",
  precip: "#7aa2f7",
  warning: "#e0af68",
  error: "#f7768e",
}

const formatDate = (d: string): string => {
  const date = new Date(d + "T00:00:00")
  return date.toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" })
}

const formatTemp = (t: number) => `${t.toFixed(1)}°C`
const formatPrecip = (p: number) => `${p.toFixed(1)} mm`

export const createForecastView = (renderer: CliRenderer, service: WeatherService) => {
  const container = new BoxRenderable(renderer, {
    id: "forecast-view",
    width: "100%",
    flexGrow: 1,
    flexDirection: "row",
    backgroundColor: COLORS.bg,
  })

  // Left panel: country selector
  const leftPanel = new BoxRenderable(renderer, {
    id: "fv-left",
    width: 38,
    flexDirection: "column",
    borderStyle: "single",
    border: true,
    borderColor: COLORS.border,
    title: " Countries ",
    backgroundColor: COLORS.bg,
  })

  // Right panel: forecast table
  const rightPanel = new BoxRenderable(renderer, {
    id: "fv-right",
    flexGrow: 1,
    flexDirection: "column",
    borderStyle: "single",
    border: true,
    borderColor: COLORS.border,
    title: " 16-Day Forecast ",
    backgroundColor: COLORS.bg,
  })

  const placeholderText = new TextRenderable(renderer, {
    id: "fv-placeholder",
    content: "Select a country to view the 16-day forecast.",
    fg: COLORS.label,
    margin: 1,
  })

  const loadingText = new TextRenderable(renderer, {
    id: "fv-loading",
    content: "Loading forecast...",
    fg: COLORS.warning,
    margin: 1,
    visible: false,
  })

  const errorText = new TextRenderable(renderer, {
    id: "fv-error",
    content: "",
    fg: COLORS.error,
    margin: 1,
    visible: false,
  })

  const scrollBox = new ScrollBoxRenderable(renderer, {
    id: "fv-scroll",
    flexGrow: 1,
    scrollY: true,
    viewportCulling: true,
    visible: false,
  })

  const forecastTable = new TextTableRenderable(renderer, {
    id: "fv-table",
    width: "100%",
    showBorders: true,
    outerBorder: true,
    borderStyle: "single",
    borderColor: COLORS.border,
    cellPadding: 1,
    fg: COLORS.value,
  })

  scrollBox.add(forecastTable)

  rightPanel.add(placeholderText)
  rightPanel.add(loadingText)
  rightPanel.add(errorText)
  rightPanel.add(scrollBox)

  const cell = (text: string, color: string): TextChunk[] => [fgChunk(color)(text)]

  const HEADER_ROW: TextChunk[][] = [
    cell("Date", COLORS.header),
    cell("Max °C", COLORS.header),
    cell("Min °C", COLORS.header),
    cell("Precip mm", COLORS.header),
    cell("Condition", COLORS.header),
  ]

  const showForecast = (country: Country, days: ForecastDay[]) => {
    loadingText.visible = false
    errorText.visible = false
    placeholderText.visible = false

    const dataRows: TextChunk[][][] = days.map((d) => [
      cell(formatDate(d.forecastDate), COLORS.value),
      cell(formatTemp(d.tempMax), COLORS.tempHigh),
      cell(formatTemp(d.tempMin), COLORS.tempLow),
      cell(formatPrecip(d.precipitationSum), COLORS.precip),
      cell(wmoDescription(d.weatherCode), COLORS.value),
    ])

    forecastTable.content = [HEADER_ROW, ...dataRows]
    scrollBox.scrollTo(0)
    scrollBox.visible = true
    rightPanel.title = ` Forecast: ${country.name} `
  }

  const selector = createCountrySelector(renderer, service, {
    onCountrySelected: async (country: Country) => {
      placeholderText.visible = false
      errorText.visible = false
      loadingText.content = `Loading forecast for ${country.name}...`
      loadingText.visible = true
      scrollBox.visible = false

      const days = await service.getForecast(country.code)
      loadingText.visible = false

      if (days.length === 0) {
        errorText.content = `No forecast data available for ${country.name}.`
        errorText.visible = true
        return
      }
      showForecast(country, days)
    },
  })

  leftPanel.add(selector.container)
  container.add(leftPanel)
  container.add(rightPanel)

  const focusables = [selector.searchInput, selector.countryList, scrollBox]
  const activate = () => selector.focusSearch()

  return { container, focusables, activate }
}

export type ForecastView = ReturnType<typeof createForecastView>
