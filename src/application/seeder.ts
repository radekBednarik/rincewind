import type { Database } from "bun:sqlite";
import { fetchAllCountries } from "../infrastructure/api/rest-countries.ts";
import { countryRepo } from "../infrastructure/database/country-repo.ts";

export const seedCountriesIfEmpty = async (db: Database): Promise<number> => {
	const repo = countryRepo(db);
	const existing = repo.count();
	if (existing > 0) return existing;

	const countries = await fetchAllCountries();
	repo.insertMany(countries);
	return countries.length;
};
