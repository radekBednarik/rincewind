import { describe, expect, it, mock } from "bun:test";
import { fetchAllCountries } from "../../infrastructure/api/rest-countries.ts";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

type Entry = {
	cca2: string;
	independent?: boolean;
	name: { common: string };
	capital?: string[];
	capitalInfo?: { latlng?: [number, number] };
	latlng?: [number, number];
};

// biome-ignore lint/suspicious/noExplicitAny: test-only fetch mock
const setFetch = (fn: any) => {
	global.fetch = fn as typeof fetch;
};

const mockFetch = (entries: Entry[]) => {
	setFetch(mock(() => Promise.resolve(new Response(JSON.stringify(entries)))));
};

const DE: Entry = {
	cca2: "DE",
	independent: true,
	name: { common: "Germany" },
	capital: ["Berlin"],
	capitalInfo: { latlng: [52.52, 13.41] },
	latlng: [51.0, 9.0],
};

const FR: Entry = {
	cca2: "FR",
	independent: true,
	name: { common: "France" },
	capital: ["Paris"],
	capitalInfo: { latlng: [48.85, 2.35] },
	latlng: [46.0, 2.0],
};

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe("fetchAllCountries", () => {
	it("throws when the API returns a non-200 status", async () => {
		setFetch(
			mock(() => Promise.resolve(new Response("error", { status: 503 }))),
		);
		await expect(fetchAllCountries()).rejects.toThrow("503");
	});

	it("filters out non-independent entries", async () => {
		mockFetch([
			DE,
			{ ...FR, independent: false },
			{
				...FR,
				cca2: "XX",
				name: { common: "Territory" },
				independent: undefined,
			},
		]);
		const result = await fetchAllCountries();

		expect(result).toHaveLength(1);
		expect(result[0].code).toBe("DE");
	});

	it("prefers capitalInfo.latlng over the country centroid latlng", async () => {
		mockFetch([DE]); // capitalInfo.latlng = [52.52, 13.41], latlng = [51, 9]
		const [country] = await fetchAllCountries();

		expect(country.latitude).toBe(52.52);
		expect(country.longitude).toBe(13.41);
	});

	it("falls back to latlng when capitalInfo.latlng is absent", async () => {
		const entry: Entry = {
			...DE,
			capitalInfo: {}, // no latlng
		};
		mockFetch([entry]);
		const [country] = await fetchAllCountries();

		expect(country.latitude).toBe(51.0);
		expect(country.longitude).toBe(9.0);
	});

	it("falls back to latlng when capitalInfo itself is absent", async () => {
		const entry: Entry = { ...DE, capitalInfo: undefined };
		mockFetch([entry]);
		const [country] = await fetchAllCountries();

		expect(country.latitude).toBe(51.0);
		expect(country.longitude).toBe(9.0);
	});

	it("drops entries where both coordinate sources are missing", async () => {
		const noCoords: Entry = {
			cca2: "XX",
			independent: true,
			name: { common: "Nowhere" },
			capitalInfo: {},
			latlng: undefined,
		};
		mockFetch([DE, noCoords]);
		const result = await fetchAllCountries();

		expect(result).toHaveLength(1);
		expect(result[0].code).toBe("DE");
	});

	it("uses an empty string for capital when the capital array is absent", async () => {
		const entry: Entry = { ...DE, capital: undefined };
		mockFetch([entry]);
		const [country] = await fetchAllCountries();

		expect(country.capital).toBe("");
	});

	it("uses an empty string for capital when the capital array is empty", async () => {
		const entry: Entry = { ...DE, capital: [] };
		mockFetch([entry]);
		const [country] = await fetchAllCountries();

		expect(country.capital).toBe("");
	});

	it("returns countries sorted alphabetically by name", async () => {
		mockFetch([
			{ ...FR, name: { common: "Zambia" } },
			{ ...DE, name: { common: "Albania" } },
			{ ...FR, cca2: "MX", name: { common: "Mexico" } },
		]);
		const result = await fetchAllCountries();

		expect(result.map((c) => c.name)).toEqual(["Albania", "Mexico", "Zambia"]);
	});

	it("maps all fields correctly for a standard entry", async () => {
		mockFetch([DE]);
		const [country] = await fetchAllCountries();

		expect(country.code).toBe("DE");
		expect(country.name).toBe("Germany");
		expect(country.capital).toBe("Berlin");
		expect(country.latitude).toBe(52.52);
		expect(country.longitude).toBe(13.41);
	});
});
