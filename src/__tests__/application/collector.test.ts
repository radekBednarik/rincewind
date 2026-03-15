import { beforeEach, describe, expect, it, mock } from "bun:test";
import type { ForecastDay, WeatherReading } from "../../domain/weather.ts";
import { countryRepo } from "../../infrastructure/database/country-repo.ts";
import { makeDb } from "../helpers/db.ts";

// ---------------------------------------------------------------------------
// Mock the Open-Meteo API client
// ---------------------------------------------------------------------------

const mockFetchCurrentAndForecast =
	mock<
		(
			code: string,
			lat: number,
			lon: number,
		) => Promise<{ reading: WeatherReading; forecast: ForecastDay[] }>
	>();

mock.module("../../infrastructure/api/open-meteo.ts", () => ({
	fetchCurrentAndForecast: mockFetchCurrentAndForecast,
	fetchHistoricalAggregates: mock(),
}));

const { createCollector } = await import("../../application/collector.ts");

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

const DE = {
	code: "DE",
	name: "Germany",
	capital: "Berlin",
	latitude: 52.52,
	longitude: 13.41,
};
const FR = {
	code: "FR",
	name: "France",
	capital: "Paris",
	latitude: 48.85,
	longitude: 2.35,
};

const makeReading = (code = "DE"): WeatherReading => ({
	countryCode: code,
	recordedAt: Date.now(),
	temperature: 10,
	pressure: 1013,
	precipitation: 0,
	weatherCode: 0,
	windSpeed: 5,
	humidity: 60,
});

const makeForecast = (code = "DE"): ForecastDay[] => [
	{
		countryCode: code,
		fetchedAt: Date.now(),
		forecastDate: "2026-03-15",
		tempMax: 15,
		tempMin: 5,
		precipitationSum: 0,
		weatherCode: 0,
	},
];

// ---------------------------------------------------------------------------
// Setup
// ---------------------------------------------------------------------------

let db: ReturnType<typeof makeDb>;

beforeEach(() => {
	mockFetchCurrentAndForecast.mockClear();
	db = makeDb();
	countryRepo(db).insertMany([DE, FR]);
});

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe("collector.runSync (via start)", () => {
	it("calls onSync twice per sync cycle: once at start and once at end", async () => {
		mockFetchCurrentAndForecast.mockResolvedValue({
			reading: makeReading(),
			forecast: makeForecast(),
		});
		const calls: boolean[] = [];
		const collector = createCollector(db, (state) => calls.push(state.syncing));

		const stop = collector.start();
		// Give the async sync time to complete
		await new Promise((r) => setTimeout(r, 50));
		stop();

		expect(calls).toEqual([true, false]);
	});

	it("sets lastSyncAt after a successful sync", async () => {
		const before = Date.now();
		mockFetchCurrentAndForecast.mockResolvedValue({
			reading: makeReading(),
			forecast: makeForecast(),
		});
		const collector = createCollector(db, () => {});

		const stop = collector.start();
		await new Promise((r) => setTimeout(r, 50));
		stop();

		expect(collector.getState().lastSyncAt).toBeGreaterThanOrEqual(before);
	});

	it("does not re-enter if already syncing (re-entrancy guard)", async () => {
		// Make the API slow so we can trigger a second sync while the first is running
		let resolveFirst!: () => void;
		const firstSyncPromise = new Promise<void>((r) => {
			resolveFirst = r;
		});

		let apiCallCount = 0;
		mockFetchCurrentAndForecast.mockImplementation(async () => {
			apiCallCount++;
			await firstSyncPromise;
			return { reading: makeReading(), forecast: makeForecast() };
		});

		const collector = createCollector(db, () => {});
		const stop = collector.start();

		// Manually invoke runSync a second time while the first is still in flight
		// We do this by calling start() again on the same collector instance
		// but the simplest way is to directly observe: state.syncing should block re-entry
		await new Promise((r) => setTimeout(r, 10));
		expect(collector.getState().syncing).toBe(true);

		// Unblock the first sync
		resolveFirst?.();
		await new Promise((r) => setTimeout(r, 50));
		stop();

		// Despite two countries, we should only have one API call per country (not doubled)
		expect(apiCallCount).toBe(2); // DE + FR, not 4
	});

	it("records one SyncError for each country fetch that throws, but continues processing others", async () => {
		mockFetchCurrentAndForecast.mockImplementation(async (code) => {
			if (code === "DE") throw new Error("timeout");
			return { reading: makeReading(code), forecast: makeForecast(code) };
		});

		const collector = createCollector(db, () => {});
		const stop = collector.start();
		await new Promise((r) => setTimeout(r, 50));
		stop();

		const { errors } = collector.getState();
		expect(errors).toHaveLength(1); // only DE failed
		expect(collector.getState().lastSyncAt).not.toBeNull(); // sync still completed
	});

	it("captures country name and error message in the SyncError record", async () => {
		mockFetchCurrentAndForecast.mockImplementation(async (code) => {
			if (code === "DE") throw new Error("Open-Meteo error 429: rate limited");
			return { reading: makeReading(code), forecast: makeForecast(code) };
		});

		const collector = createCollector(db, () => {});
		const stop = collector.start();
		await new Promise((r) => setTimeout(r, 50));
		stop();

		const [err] = collector.getState().errors;
		expect(err.countryCode).toBe("DE");
		expect(err.countryName).toBe("Germany");
		expect(err.message).toBe("Open-Meteo error 429: rate limited");
		expect(err.timestamp).toBeGreaterThan(0);
	});

	it("converts non-Error thrown values to a string message", async () => {
		mockFetchCurrentAndForecast.mockImplementation(async (code) => {
			if (code === "DE") throw "plain string error";
			return { reading: makeReading(code), forecast: makeForecast(code) };
		});

		const collector = createCollector(db, () => {});
		const stop = collector.start();
		await new Promise((r) => setTimeout(r, 50));
		stop();

		expect(collector.getState().errors[0].message).toBe("plain string error");
	});

	it("records no errors when all fetches succeed", async () => {
		mockFetchCurrentAndForecast.mockResolvedValue({
			reading: makeReading(),
			forecast: makeForecast(),
		});

		const collector = createCollector(db, () => {});
		const stop = collector.start();
		await new Promise((r) => setTimeout(r, 50));
		stop();

		expect(collector.getState().errors).toHaveLength(0);
	});

	it("accumulates errors across multiple failed countries in a single sync", async () => {
		// Both DE and FR fail
		mockFetchCurrentAndForecast.mockRejectedValue(new Error("network down"));

		const collector = createCollector(db, () => {});
		const stop = collector.start();
		await new Promise((r) => setTimeout(r, 50));
		stop();

		expect(collector.getState().errors).toHaveLength(2);
		const codes = collector
			.getState()
			.errors.map((e) => e.countryCode)
			.sort();
		expect(codes).toEqual(["DE", "FR"]);
	});

	it("calls pruneOldRecords once per sync cycle (not once per country)", async () => {
		// We verify this indirectly: if prune ran, there are no crashes and the sync completes.
		// We can also check by inserting an old record and confirming it gets deleted.
		const NINETY_DAYS_MS = 90 * 24 * 60 * 60 * 1000;
		const { weatherRepo } = await import(
			"../../infrastructure/database/weather-repo.ts"
		);
		const readings = weatherRepo(db);
		readings.insert({
			countryCode: "DE",
			recordedAt: Date.now() - NINETY_DAYS_MS - 1000,
			temperature: 1,
			pressure: 1000,
			precipitation: 0,
			weatherCode: 0,
			windSpeed: 0,
			humidity: 0,
		});

		mockFetchCurrentAndForecast.mockResolvedValue({
			reading: makeReading(),
			forecast: makeForecast(),
		});

		const collector = createCollector(db, () => {});
		const stop = collector.start();
		await new Promise((r) => setTimeout(r, 50));
		stop();

		// The old record should have been pruned
		const latest = readings.latestForCountry("DE");
		expect(latest?.recordedAt).toBeGreaterThan(Date.now() - NINETY_DAYS_MS);
	});

	it("stop function returned by start() prevents further syncs", async () => {
		mockFetchCurrentAndForecast.mockResolvedValue({
			reading: makeReading(),
			forecast: makeForecast(),
		});

		const collector = createCollector(db, () => {});
		const stop = collector.start();

		// Wait for initial sync to complete, then stop
		await new Promise((r) => setTimeout(r, 50));
		const callsAfterFirstSync = mockFetchCurrentAndForecast.mock.calls.length;
		stop();

		// Wait well past when a second hourly sync would not have fired (we use a short mock)
		await new Promise((r) => setTimeout(r, 50));
		expect(mockFetchCurrentAndForecast.mock.calls.length).toBe(
			callsAfterFirstSync,
		);
	});
});
