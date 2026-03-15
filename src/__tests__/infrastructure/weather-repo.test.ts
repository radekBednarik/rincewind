import type { Database } from "bun:sqlite";
import { beforeEach, describe, expect, it } from "bun:test";
import type { WeatherReading } from "../../domain/weather.ts";
import { countryRepo } from "../../infrastructure/database/country-repo.ts";
import { weatherRepo } from "../../infrastructure/database/weather-repo.ts";
import { makeDb } from "../helpers/db.ts";

const NINETY_DAYS_MS = 90 * 24 * 60 * 60 * 1000;

const seed = (db: Database) => {
	countryRepo(db).insertMany([
		{
			code: "DE",
			name: "Germany",
			capital: "Berlin",
			latitude: 52.52,
			longitude: 13.41,
		},
	]);
};

const makeReading = (
	overrides: Partial<WeatherReading> = {},
): WeatherReading => ({
	countryCode: "DE",
	recordedAt: Date.now(),
	temperature: 10,
	pressure: 1013,
	precipitation: 0,
	weatherCode: 0,
	windSpeed: 5,
	humidity: 60,
	...overrides,
});

let db: Database;
let repo: ReturnType<typeof weatherRepo>;

beforeEach(() => {
	db = makeDb();
	seed(db);
	repo = weatherRepo(db);
});

describe("weatherRepo.latestForCountry", () => {
	it("returns null when no readings exist for the country", () => {
		expect(repo.latestForCountry("DE")).toBeNull();
	});

	it("returns null for a country code that does not exist", () => {
		repo.insert(makeReading());
		expect(repo.latestForCountry("XX")).toBeNull();
	});

	it("returns the single reading when only one exists", () => {
		const r = makeReading({ temperature: 15 });
		repo.insert(r);
		const result = repo.latestForCountry("DE");
		expect(result?.temperature).toBe(15);
	});

	it("returns the reading with the highest recordedAt, not insertion order", () => {
		const now = Date.now();
		// Insert newer first, then older — should still return the newest
		repo.insert(makeReading({ recordedAt: now, temperature: 99 }));
		repo.insert(makeReading({ recordedAt: now - 5000, temperature: 1 }));
		repo.insert(makeReading({ recordedAt: now - 3000, temperature: 2 }));

		const result = repo.latestForCountry("DE");
		expect(result?.temperature).toBe(99);
		expect(result?.recordedAt).toBe(now);
	});
});

describe("weatherRepo.pruneOldRecords", () => {
	it("returns 0 when the table is empty", () => {
		expect(repo.pruneOldRecords()).toBe(0);
	});

	it("returns 0 when all records are within the 90-day window", () => {
		const recent = Date.now() - 10_000; // 10 seconds ago
		repo.insert(makeReading({ recordedAt: recent }));
		expect(repo.pruneOldRecords()).toBe(0);
	});

	it("deletes records older than 90 days", () => {
		const old = Date.now() - NINETY_DAYS_MS - 1000; // 1 second past the cutoff
		repo.insert(makeReading({ recordedAt: old }));
		expect(repo.pruneOldRecords()).toBe(1);
		expect(repo.latestForCountry("DE")).toBeNull();
	});

	it("keeps records exactly at the 90-day boundary (cutoff is exclusive)", () => {
		// The cutoff is (now - 90 days); a record at exactly that timestamp is at the boundary.
		// Since we use < in the query, a record AT the cutoff is kept.
		// We can't test exact millisecond timing, but we can test that a recent record survives.
		const justInside = Date.now() - NINETY_DAYS_MS + 5000; // 5 s inside the window
		repo.insert(makeReading({ recordedAt: justInside }));
		expect(repo.pruneOldRecords()).toBe(0);
		expect(repo.latestForCountry("DE")).not.toBeNull();
	});

	it("deletes only old records and keeps recent ones", () => {
		const now = Date.now();
		repo.insert(makeReading({ recordedAt: now - 1_000, temperature: 1 })); // recent
		repo.insert(
			makeReading({ recordedAt: now - NINETY_DAYS_MS - 1_000, temperature: 2 }),
		); // old
		repo.insert(
			makeReading({ recordedAt: now - NINETY_DAYS_MS - 2_000, temperature: 3 }),
		); // old

		const deleted = repo.pruneOldRecords();

		expect(deleted).toBe(2);
		const remaining = repo.latestForCountry("DE");
		expect(remaining?.temperature).toBe(1);
	});

	it("returns the correct change count matching the number of deleted rows", () => {
		const old = Date.now() - NINETY_DAYS_MS - 1000;
		repo.insert(makeReading({ recordedAt: old }));
		repo.insert(makeReading({ recordedAt: old - 1000 }));
		repo.insert(makeReading({ recordedAt: old - 2000 }));

		expect(repo.pruneOldRecords()).toBe(3);
	});
});
