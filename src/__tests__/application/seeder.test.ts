import { beforeEach, describe, expect, it, mock } from "bun:test";
import type { Country } from "../../domain/country.ts";
import { countryRepo } from "../../infrastructure/database/country-repo.ts";
import { makeDb } from "../helpers/db.ts";

// ---------------------------------------------------------------------------
// We test seedCountriesIfEmpty using a real in-memory DB for the repo layer
// and a mocked fetchAllCountries for the network layer.
// ---------------------------------------------------------------------------

const COUNTRIES: Country[] = [
	{
		code: "DE",
		name: "Germany",
		capital: "Berlin",
		latitude: 52.52,
		longitude: 13.41,
	},
	{
		code: "FR",
		name: "France",
		capital: "Paris",
		latitude: 48.85,
		longitude: 2.35,
	},
];

const mockFetchAllCountries = mock(() => Promise.resolve(COUNTRIES));

mock.module("../../infrastructure/api/rest-countries.ts", () => ({
	fetchAllCountries: mockFetchAllCountries,
}));

// Import AFTER mock.module to pick up the mocked version
const { seedCountriesIfEmpty } = await import("../../application/seeder.ts");

describe("seedCountriesIfEmpty", () => {
	beforeEach(() => {
		mockFetchAllCountries.mockClear();
	});

	it("does not call fetchAllCountries when the DB already has countries", async () => {
		const db = makeDb();
		// Pre-seed the DB directly
		countryRepo(db).insertMany(COUNTRIES);

		const count = await seedCountriesIfEmpty(db);

		expect(mockFetchAllCountries).not.toHaveBeenCalled();
		expect(count).toBe(COUNTRIES.length);
	});

	it("calls fetchAllCountries and inserts when the table is empty", async () => {
		const db = makeDb();

		const count = await seedCountriesIfEmpty(db);

		expect(mockFetchAllCountries).toHaveBeenCalledTimes(1);
		expect(count).toBe(COUNTRIES.length);
		// Verify the rows were actually inserted
		expect(countryRepo(db).count()).toBe(COUNTRIES.length);
	});

	it("returns the number of fetched countries, not the pre-existing count", async () => {
		const db = makeDb(); // empty

		const count = await seedCountriesIfEmpty(db);

		expect(count).toBe(COUNTRIES.length);
	});

	it("propagates errors thrown by fetchAllCountries", async () => {
		const db = makeDb();
		mockFetchAllCountries.mockImplementationOnce(() =>
			Promise.reject(new Error("network failure")),
		);

		await expect(seedCountriesIfEmpty(db)).rejects.toThrow("network failure");
	});
});
