import {
  BoxRenderable,
  InputRenderable,
  SelectRenderable,
  TextRenderable,
  InputRenderableEvents,
  SelectRenderableEvents,
  type SelectOption,
} from "@opentui/core"
import type { CliRenderer } from "@opentui/core"
import type { Country } from "../../domain/country.ts"
import type { WeatherService } from "../../application/weather-service.ts"

const COLORS = {
  bg: "#1a1e2e",
  inputBg: "#252840",
  inputFocusBg: "#2e3350",
  selectBg: "#1a1e2e",
  selectFocusBg: "#252840",
  selectedBg: "#3b5998",
  selectedText: "#ffffff",
  text: "#c0c8e8",
  dimText: "#6b7399",
  border: "#3a4070",
}

export interface CountrySelectorCallbacks {
  onCountrySelected: (country: Country) => void
}

export const createCountrySelector = (
  renderer: CliRenderer,
  service: WeatherService,
  callbacks: CountrySelectorCallbacks,
) => {
  // Root container
  const container = new BoxRenderable(renderer, {
    id: "country-selector",
    width: "100%",
    flexDirection: "column",
    paddingX: 1,
    paddingTop: 1,
  })

  // Label
  const label = new TextRenderable(renderer, {
    id: "cs-label",
    content: "Search country:",
    fg: COLORS.dimText,
    marginBottom: 1,
  })

  // Search input
  const searchInput = new InputRenderable(renderer, {
    id: "cs-input",
    width: "100%",
    placeholder: "Type to filter countries...",
    backgroundColor: COLORS.inputBg,
    focusedBackgroundColor: COLORS.inputFocusBg,
    maxLength: 80,
  })

  // Country list
  const countryList = new SelectRenderable(renderer, {
    id: "cs-list",
    width: "100%",
    height: 8,
    backgroundColor: COLORS.selectBg,
    focusedBackgroundColor: COLORS.selectFocusBg,
    selectedBackgroundColor: COLORS.selectedBg,
    selectedTextColor: COLORS.selectedText,
    textColor: COLORS.text,
    showDescription: true,
    descriptionColor: COLORS.dimText,
    wrapSelection: false,
    showScrollIndicator: true,
  })

  const allCountries = service.getAllCountries()

  const toOptions = (countries: Country[]): SelectOption[] =>
    countries.map((c) => ({
      name: c.name,
      description: c.capital ? `Capital: ${c.capital}` : "",
      value: c.code,
    }))

  countryList.options = toOptions(allCountries)

  searchInput.on(InputRenderableEvents.INPUT, (value: string) => {
    const filtered = service.searchCountries(value)
    countryList.options = toOptions(filtered)
    countryList.setSelectedIndex(0)
  })

  countryList.on(SelectRenderableEvents.ITEM_SELECTED, (_: number, option: SelectOption) => {
    const country = allCountries.find((c) => c.code === option.value)
    if (country) callbacks.onCountrySelected(country)
  })

  container.add(label)
  container.add(searchInput)
  container.add(countryList)

  const focusSearch = () => searchInput.focus()
  const focusList = () => countryList.focus()

  return { container, focusSearch, focusList, searchInput, countryList }
}

export type CountrySelector = ReturnType<typeof createCountrySelector>
