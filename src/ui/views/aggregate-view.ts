import {
  BoxRenderable,
  TextRenderable,
  TextTableRenderable,
  InputRenderable,
  InputRenderableEvents,
  fg as fgChunk,
} from "@opentui/core"
import type { TextChunk } from "@opentui/core"
import type { CliRenderer } from "@opentui/core"
import type { WeatherService } from "../../application/weather-service.ts"
import type { AggregateStats } from "../../domain/weather.ts"
import { createCountrySelector } from "../components/country-selector.ts"
import type { Country } from "../../domain/country.ts"

const COLORS = {
  bg: "#1a1e2e",
  inputBg: "#252840",
  inputFocusBg: "#2e3350",
  border: "#3a4070",
  title: "#7aa2f7",
  label: "#6b7399",
  header: "#9ece6a",
  value: "#c0c8e8",
  accent: "#bb9af7",
  warning: "#e0af68",
  error: "#f7768e",
}

const CURRENT_YEAR = new Date().getFullYear()

const fmt2 = (n: number) => n.toFixed(2)
const fmtTemp = (mean: number, std: number) => `${fmt2(mean)}°C  ±${fmt2(std)}`
const fmtPressure = (mean: number, std: number) => `${fmt2(mean)} hPa  ±${fmt2(std)}`
const fmtPrecip = (mean: number, std: number) => `${fmt2(mean)} mm  ±${fmt2(std)}`

export const createAggregateView = (renderer: CliRenderer, service: WeatherService) => {
  const container = new BoxRenderable(renderer, {
    id: "aggregate-view",
    width: "100%",
    flexGrow: 1,
    flexDirection: "row",
    backgroundColor: COLORS.bg,
  })

  // Left panel: country selector
  const leftPanel = new BoxRenderable(renderer, {
    id: "av-left",
    width: 38,
    flexDirection: "column",
    borderStyle: "single",
    border: true,
    borderColor: COLORS.border,
    title: " Countries ",
    backgroundColor: COLORS.bg,
  })

  // Right panel: aggregates display
  const rightPanel = new BoxRenderable(renderer, {
    id: "av-right",
    flexGrow: 1,
    flexDirection: "column",
    borderStyle: "single",
    border: true,
    borderColor: COLORS.border,
    title: " Historical Aggregates ",
    backgroundColor: COLORS.bg,
    padding: 1,
  })

  // Year range controls
  const yearRangeBox = new BoxRenderable(renderer, {
    id: "av-year-box",
    width: "100%",
    flexDirection: "row",
    alignItems: "center",
    gap: 2,
    marginBottom: 1,
  })

  const startYearLabel = new TextRenderable(renderer, {
    id: "av-start-label",
    content: "Start year:",
    fg: COLORS.label,
  })

  const startYearInput = new InputRenderable(renderer, {
    id: "av-start-year",
    width: 6,
    value: "1940",
    backgroundColor: COLORS.inputBg,
    focusedBackgroundColor: COLORS.inputFocusBg,
    maxLength: 4,
  })

  const endYearLabel = new TextRenderable(renderer, {
    id: "av-end-label",
    content: "End year:",
    fg: COLORS.label,
  })

  const endYearInput = new InputRenderable(renderer, {
    id: "av-end-year",
    width: 6,
    value: String(CURRENT_YEAR - 1),
    backgroundColor: COLORS.inputBg,
    focusedBackgroundColor: COLORS.inputFocusBg,
    maxLength: 4,
  })

  const calcHint = new TextRenderable(renderer, {
    id: "av-hint",
    content: "(press Enter to calculate)",
    fg: COLORS.label,
  })

  yearRangeBox.add(startYearLabel)
  yearRangeBox.add(startYearInput)
  yearRangeBox.add(endYearLabel)
  yearRangeBox.add(endYearInput)
  yearRangeBox.add(calcHint)

  const placeholderText = new TextRenderable(renderer, {
    id: "av-placeholder",
    content: "Select a country and set a year range, then press Enter.",
    fg: COLORS.label,
    marginTop: 1,
  })

  const loadingText = new TextRenderable(renderer, {
    id: "av-loading",
    content: "Fetching historical data...",
    fg: COLORS.warning,
    marginTop: 1,
    visible: false,
  })

  const errorText = new TextRenderable(renderer, {
    id: "av-error",
    content: "",
    fg: COLORS.error,
    marginTop: 1,
    visible: false,
  })

  const resultsBox = new BoxRenderable(renderer, {
    id: "av-results",
    width: "100%",
    flexDirection: "column",
    visible: false,
  })

  const resultsTitle = new TextRenderable(renderer, {
    id: "av-results-title",
    content: "",
    fg: COLORS.title,
    marginBottom: 1,
  })

  const cell = (text: string, color: string): TextChunk[] => [fgChunk(color)(text)]

  const HEADER_ROW: TextChunk[][] = [
    cell("Variable", COLORS.header),
    cell("Mean", COLORS.header),
    cell("Std Dev", COLORS.header),
    cell("Note", COLORS.header),
  ]

  const statsTable = new TextTableRenderable(renderer, {
    id: "av-stats-table",
    width: "100%",
    showBorders: true,
    outerBorder: true,
    borderStyle: "single",
    borderColor: COLORS.border,
    cellPadding: 1,
    fg: COLORS.value,
  })

  const cacheNote = new TextRenderable(renderer, {
    id: "av-cache-note",
    content: "",
    fg: COLORS.label,
    marginTop: 1,
  })

  resultsBox.add(resultsTitle)
  resultsBox.add(statsTable)
  resultsBox.add(cacheNote)

  rightPanel.add(yearRangeBox)
  rightPanel.add(placeholderText)
  rightPanel.add(loadingText)
  rightPanel.add(errorText)
  rightPanel.add(resultsBox)

  let selectedCountry: Country | null = null

  const showResults = (country: Country, stats: AggregateStats) => {
    loadingText.visible = false
    errorText.visible = false
    placeholderText.visible = false

    resultsTitle.content =
      `${country.name}  |  ${stats.startYear}–${stats.endYear}  (daily averages)`

    statsTable.content = [
      HEADER_ROW,
      [
        cell("Temperature", COLORS.value),
        cell(fmt2(stats.tempMean) + "°C", COLORS.accent),
        cell("±" + fmt2(stats.tempStddev) + "°C", COLORS.label),
        cell("Daily mean temperature", COLORS.label),
      ],
      [
        cell("Air Pressure", COLORS.value),
        cell(fmt2(stats.pressureMean) + " hPa", COLORS.accent),
        cell("±" + fmt2(stats.pressureStddev) + " hPa", COLORS.label),
        cell("Daily mean sea-level pressure", COLORS.label),
      ],
      [
        cell("Precipitation", COLORS.value),
        cell(fmt2(stats.precipMean) + " mm", COLORS.accent),
        cell("±" + fmt2(stats.precipStddev) + " mm", COLORS.label),
        cell("Daily precipitation sum", COLORS.label),
      ],
    ]

    const age = Math.round((Date.now() - stats.fetchedAt) / 60000)
    cacheNote.content =
      age < 2
        ? "Data freshly fetched from Open-Meteo archive (ERA5)."
        : `Cached result from ${age} min ago. Cache expires after 7 days.`

    resultsBox.visible = true
    rightPanel.title = ` Aggregates: ${country.name} `
  }

  const calculate = async () => {
    if (!selectedCountry) {
      placeholderText.content = "Please select a country first."
      placeholderText.visible = true
      return
    }

    const startYear = parseInt(startYearInput.value, 10)
    const endYear = parseInt(endYearInput.value, 10)

    if (isNaN(startYear) || isNaN(endYear)) {
      errorText.content = "Invalid year values. Please enter 4-digit years."
      errorText.visible = true
      placeholderText.visible = false
      resultsBox.visible = false
      return
    }

    if (startYear > endYear) {
      errorText.content = "Start year must be before or equal to end year."
      errorText.visible = true
      placeholderText.visible = false
      resultsBox.visible = false
      return
    }

    if (endYear > CURRENT_YEAR - 1) {
      errorText.content = `End year must be ${CURRENT_YEAR - 1} or earlier (archive has a ~5-day delay).`
      errorText.visible = true
      placeholderText.visible = false
      resultsBox.visible = false
      return
    }

    placeholderText.visible = false
    errorText.visible = false
    resultsBox.visible = false
    loadingText.content = `Fetching data for ${selectedCountry.name} (${startYear}–${endYear})...`
    loadingText.visible = true

    const stats = await service.getAggregates(selectedCountry.code, startYear, endYear)
    loadingText.visible = false

    if (!stats) {
      errorText.content = `Failed to fetch historical data for ${selectedCountry.name}.`
      errorText.visible = true
      return
    }

    showResults(selectedCountry, stats)
  }

  // Trigger calculation on Enter in either year input
  startYearInput.on(InputRenderableEvents.ENTER, calculate)
  endYearInput.on(InputRenderableEvents.ENTER, calculate)

  const selector = createCountrySelector(renderer, service, {
    onCountrySelected: (country: Country) => {
      selectedCountry = country
      rightPanel.title = ` Historical Aggregates: ${country.name} `
      placeholderText.content = `Country: ${country.name}. Set year range and press Enter.`
      placeholderText.visible = true
      resultsBox.visible = false
      errorText.visible = false
      loadingText.visible = false
    },
  })

  leftPanel.add(selector.container)
  container.add(leftPanel)
  container.add(rightPanel)

  const focusables = [
    selector.searchInput,
    selector.countryList,
    startYearInput,
    endYearInput,
  ]

  const activate = () => selector.focusSearch()

  return { container, focusables, activate }
}

export type AggregateView = ReturnType<typeof createAggregateView>
