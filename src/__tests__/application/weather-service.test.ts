import { beforeEach, describe, expect, it, mock } from "bun:test";
import type {
	AggregateStats,
	ForecastDay,
	WeatherReading,
} from "../../domain/weather.ts";
import { countryRepo } from "../../infrastructure/database/country-repo.ts";
import { forecastRepo } from "../../infrastructure/database/forecast-repo.ts";
import { weatherRepo } from "../../infrastructure/database/weather-repo.ts";
import { makeDb } from "../helpers/db.ts";

// ---------------------------------------------------------------------------
// Mocked API modules
// ---------------------------------------------------------------------------

const mockFetchCurrentAndForecast =
	mock<
		(
			code: string,
			lat: number,
			lon: number,
		) => Promise<{ reading: WeatherReading; forecast: ForecastDay[] }>
	>();

const mockFetchHistoricalAggregates =
	mock<
		(
			code: string,
			lat: number,
			lon: number,
			sy: number,
			ey: number,
		) => Promise<AggregateStats>
	>();

mock.module("../../infrastructure/api/open-meteo.ts", () => ({
	fetchCurrentAndForecast: mockFetchCurrentAndForecast,
	fetchHistoricalAggregates: mockFetchHistoricalAggregates,
}));

const { createWeatherService } = await import(
	"../../application/weather-service.ts"
);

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

const makeReading = (
	overrides: Partial<WeatherReading> = {},
): WeatherReading => ({
	countryCode: "DE",
	recordedAt: Date.now(),
	temperature: 12,
	pressure: 1013,
	precipitation: 0,
	weatherCode: 0,
	windSpeed: 5,
	humidity: 60,
	...overrides,
});

const makeForecastDay = (
	overrides: Partial<ForecastDay> = {},
): ForecastDay => ({
	countryCode: "DE",
	fetchedAt: Date.now(),
	forecastDate: "2026-03-15",
	tempMax: 15,
	tempMin: 5,
	precipitationSum: 0,
	weatherCode: 0,
	...overrides,
});

const makeStats = (): AggregateStats => ({
	countryCode: "DE",
	startYear: 2000,
	endYear: 2020,
	tempMean: 10,
	tempStddev: 2,
	pressureMean: 1012,
	pressureStddev: 5,
	precipMean: 1.5,
	precipStddev: 2,
	fetchedAt: Date.now(),
});

// ---------------------------------------------------------------------------
// Setup
// ---------------------------------------------------------------------------

let service: ReturnType<typeof createWeatherService>;
let db: ReturnType<typeof makeDb>;

beforeEach(() => {
	mockFetchCurrentAndForecast.mockClear();
	mockFetchHistoricalAggregates.mockClear();
	db = makeDb();
	countryRepo(db).insertMany([DE]);
	service = createWeatherService(db);
});

// ---------------------------------------------------------------------------
// searchCountries
// ---------------------------------------------------------------------------

describe("weatherService.searchCountries", () => {
	it("delegates to findAll when the query is an empty string", () => {
		const result = service.searchCountries("");
		expect(result).toHaveLength(1);
		expect(result[0].code).toBe("DE");
	});

	it("delegates to findAll when the query is whitespace-only", () => {
		const result = service.searchCountries("   ");
		expect(result).toHaveLength(1);
	});

	it("delegates to search (not findAll) for a non-empty query", () => {
		const result = service.searchCountries("ger");
		expect(result).toHaveLength(1);
		expect(result[0].code).toBe("DE");
	});

	it("returns an empty array when the query matches nothing", () => {
		expect(service.searchCountries("zzznomatch")).toHaveLength(0);
	});
});

// ---------------------------------------------------------------------------
// getCurrentWeather
// ---------------------------------------------------------------------------

describe("weatherService.getCurrentWeather", () => {
	it("returns the cached DB reading without calling the API", async () => {
		const reading = makeReading({ temperature: 42 });
		weatherRepo(db).insert(reading);

		const result = await service.getCurrentWeather("DE");

		expect(mockFetchCurrentAndForecast).not.toHaveBeenCalled();
		expect(result?.temperature).toBe(42);
	});

	it("falls back to the API when no DB reading exists, then persists the result", async () => {
		const reading = makeReading({ temperature: 99 });
		mockFetchCurrentAndForecast.mockResolvedValueOnce({
			reading,
			forecast: [makeForecastDay()],
		});

		const result = await service.getCurrentWeather("DE");

		expect(mockFetchCurrentAndForecast).toHaveBeenCalledTimes(1);
		expect(result?.temperature).toBe(99);
		// Verify it was persisted — a second call without clearing the mock should hit the DB
		mockFetchCurrentAndForecast.mockClear();
		const cached = await service.getCurrentWeather("DE");
		expect(mockFetchCurrentAndForecast).not.toHaveBeenCalled();
		expect(cached?.temperature).toBe(99);
	});

	it("returns null for an unknown country code", async () => {
		const result = await service.getCurrentWeather("XX");
		expect(result).toBeNull();
		expect(mockFetchCurrentAndForecast).not.toHaveBeenCalled();
	});

	it("swallows API errors and returns null instead of throwing", async () => {
		mockFetchCurrentAndForecast.mockRejectedValueOnce(new Error("timeout"));

		const result = await service.getCurrentWeather("DE");

		expect(result).toBeNull();
	});
});

// ---------------------------------------------------------------------------
// getForecast
// ---------------------------------------------------------------------------

describe("weatherService.getForecast", () => {
	it("returns cached DB forecast without calling the API", async () => {
		const days = [makeForecastDay({ forecastDate: "2026-03-15", tempMax: 20 })];
		forecastRepo(db).replaceForCountry("DE", days);

		const result = await service.getForecast("DE");

		expect(mockFetchCurrentAndForecast).not.toHaveBeenCalled();
		expect(result).toHaveLength(1);
		expect(result[0].tempMax).toBe(20);
	});

	it("falls back to the API when no forecast is cached", async () => {
		const days = [makeForecastDay()];
		mockFetchCurrentAndForecast.mockResolvedValueOnce({
			reading: makeReading(),
			forecast: days,
		});

		const result = await service.getForecast("DE");

		expect(mockFetchCurrentAndForecast).toHaveBeenCalledTimes(1);
		expect(result).toHaveLength(1);
	});

	it("returns an empty array (not null) for an unknown country", async () => {
		const result = await service.getForecast("XX");
		expect(result).toEqual([]);
	});

	it("returns an empty array (not null) when the API throws", async () => {
		mockFetchCurrentAndForecast.mockRejectedValueOnce(
			new Error("network error"),
		);

		const result = await service.getForecast("DE");

		expect(result).toEqual([]);
	});
});

// ---------------------------------------------------------------------------
// getAggregates
// ---------------------------------------------------------------------------

describe("weatherService.getAggregates", () => {
	it("returns cached aggregate stats without calling the archive API", async () => {
		// Insert a fresh cache entry directly
		const { aggregateRepo } = await import(
			"../../infrastructure/database/aggregate-repo.ts"
		);
		aggregateRepo(db).upsert(makeStats());

		const result = await service.getAggregates("DE", 2000, 2020);

		expect(mockFetchHistoricalAggregates).not.toHaveBeenCalled();
		expect(result?.tempMean).toBe(10);
	});

	it("calls the archive API on a cache miss and persists the result", async () => {
		const stats = makeStats();
		mockFetchHistoricalAggregates.mockResolvedValueOnce(stats);

		const result = await service.getAggregates("DE", 2000, 2020);

		expect(mockFetchHistoricalAggregates).toHaveBeenCalledTimes(1);
		expect(result?.tempMean).toBe(10);

		// Second call should be served from cache
		mockFetchHistoricalAggregates.mockClear();
		await service.getAggregates("DE", 2000, 2020);
		expect(mockFetchHistoricalAggregates).not.toHaveBeenCalled();
	});

	it("returns null for an unknown country without calling the API", async () => {
		const result = await service.getAggregates("XX", 2000, 2020);
		expect(result).toBeNull();
		expect(mockFetchHistoricalAggregates).not.toHaveBeenCalled();
	});
});
