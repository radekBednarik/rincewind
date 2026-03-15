import type { Database } from "bun:sqlite";
import { beforeEach, describe, expect, it } from "bun:test";
import type { ForecastDay } from "../../domain/weather.ts";
import { countryRepo } from "../../infrastructure/database/country-repo.ts";
import { forecastRepo } from "../../infrastructure/database/forecast-repo.ts";
import { makeDb } from "../helpers/db.ts";

const makeDay = (overrides: Partial<ForecastDay> = {}): ForecastDay => ({
	countryCode: "DE",
	fetchedAt: Date.now(),
	forecastDate: "2026-03-15",
	tempMax: 15,
	tempMin: 5,
	precipitationSum: 1.2,
	weatherCode: 61,
	...overrides,
});

let db: Database;
let repo: ReturnType<typeof forecastRepo>;

beforeEach(() => {
	db = makeDb();
	countryRepo(db).insertMany([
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
	]);
	repo = forecastRepo(db);
});

describe("forecastRepo.findForCountry", () => {
	it("returns an empty array when no forecasts exist", () => {
		expect(repo.findForCountry("DE")).toEqual([]);
	});

	it("returns rows ordered by forecast_date ascending", () => {
		const fetchedAt = Date.now();
		repo.replaceForCountry("DE", [
			makeDay({ forecastDate: "2026-03-17", fetchedAt }),
			makeDay({ forecastDate: "2026-03-15", fetchedAt }),
			makeDay({ forecastDate: "2026-03-16", fetchedAt }),
		]);
		const dates = repo.findForCountry("DE").map((d) => d.forecastDate);
		expect(dates).toEqual(["2026-03-15", "2026-03-16", "2026-03-17"]);
	});

	it("returns only the latest batch when multiple fetches exist", () => {
		const t1 = Date.now() - 10_000; // older fetch
		const t2 = Date.now(); // latest fetch

		repo.replaceForCountry("DE", [
			makeDay({ forecastDate: "2026-03-15", fetchedAt: t1, tempMax: 10 }),
		]);
		// Second fetch replaces everything
		repo.replaceForCountry("DE", [
			makeDay({ forecastDate: "2026-03-15", fetchedAt: t2, tempMax: 20 }),
			makeDay({ forecastDate: "2026-03-16", fetchedAt: t2, tempMax: 22 }),
		]);

		const results = repo.findForCountry("DE");
		expect(results).toHaveLength(2);
		expect(results[0].tempMax).toBe(20); // newer batch
	});

	it("does not return forecasts belonging to a different country", () => {
		const fetchedAt = Date.now();
		repo.replaceForCountry("FR", [makeDay({ countryCode: "FR", fetchedAt })]);
		expect(repo.findForCountry("DE")).toEqual([]);
	});
});

describe("forecastRepo.replaceForCountry", () => {
	it("atomically replaces all rows — old rows are gone after replace", () => {
		const t1 = Date.now() - 5000;
		const t2 = Date.now();

		repo.replaceForCountry("DE", [
			makeDay({ forecastDate: "2026-03-15", fetchedAt: t1 }),
			makeDay({ forecastDate: "2026-03-16", fetchedAt: t1 }),
		]);
		repo.replaceForCountry("DE", [
			makeDay({ forecastDate: "2026-04-01", fetchedAt: t2 }),
		]);

		const results = repo.findForCountry("DE");
		expect(results).toHaveLength(1);
		expect(results[0].forecastDate).toBe("2026-04-01");
	});

	it("with an empty array deletes all forecasts for the country", () => {
		repo.replaceForCountry("DE", [makeDay()]);
		repo.replaceForCountry("DE", []); // wipe

		expect(repo.findForCountry("DE")).toEqual([]);
	});

	it("only replaces forecasts for the specified country, leaving others intact", () => {
		const fetchedAt = Date.now();
		repo.replaceForCountry("DE", [makeDay({ fetchedAt })]);
		repo.replaceForCountry("FR", [makeDay({ countryCode: "FR", fetchedAt })]);

		// Now wipe DE
		repo.replaceForCountry("DE", []);

		expect(repo.findForCountry("DE")).toHaveLength(0);
		expect(repo.findForCountry("FR")).toHaveLength(1);
	});

	it("maps all ForecastDay fields correctly through the round-trip", () => {
		const day: ForecastDay = {
			countryCode: "DE",
			fetchedAt: 1741900000000,
			forecastDate: "2026-03-16",
			tempMax: 18.5,
			tempMin: 7.3,
			precipitationSum: 3.14,
			weatherCode: 80,
		};
		repo.replaceForCountry("DE", [day]);
		const [result] = repo.findForCountry("DE");

		expect(result.forecastDate).toBe("2026-03-16");
		expect(result.tempMax).toBe(18.5);
		expect(result.tempMin).toBe(7.3);
		expect(result.precipitationSum).toBe(3.14);
		expect(result.weatherCode).toBe(80);
	});
});
