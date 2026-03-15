import type { Country } from "../../domain/country.ts"

const URL = "https://restcountries.com/v3.1/all?fields=name,capital,capitalInfo,latlng,cca2,independent"

interface RestCountryEntry {
  cca2: string
  independent?: boolean
  name: { common: string }
  capital?: string[]
  capitalInfo?: { latlng?: [number, number] }
  latlng?: [number, number]
}

export const fetchAllCountries = async (): Promise<Country[]> => {
  const resp = await fetch(URL)
  if (!resp.ok) throw new Error(`REST Countries API error: ${resp.status}`)

  const data: RestCountryEntry[] = await resp.json()

  return data
    .filter((e) => e.independent === true)
    .map((e): Country | null => {
      const lat = e.capitalInfo?.latlng?.[0] ?? e.latlng?.[0]
      const lon = e.capitalInfo?.latlng?.[1] ?? e.latlng?.[1]

      if (lat == null || lon == null) return null

      return {
        code: e.cca2,
        name: e.name.common,
        capital: e.capital?.[0] ?? "",
        latitude: lat,
        longitude: lon,
      }
    })
    .filter((c): c is Country => c !== null)
    .sort((a, b) => a.name.localeCompare(b.name))
}
