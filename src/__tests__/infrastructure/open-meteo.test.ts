import { describe, expect, it, mock } from "bun:test";
import {
	fetchCurrentAndForecast,
	fetchHistoricalAggregates,
} from "../../infrastructure/api/open-meteo.ts";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

// biome-ignore lint/suspicious/noExplicitAny: test-only fetch mock
const setFetch = (fn: any) => {
	global.fetch = fn as typeof fetch;
};

const mockFetch = (body: unknown, status = 200) => {
	const response = new Response(JSON.stringify(body), {
		status,
		headers: { "Content-Type": "application/json" },
	});
	setFetch(mock(() => Promise.resolve(response)));
};

const mockFetchError = (status: number, text = "bad request") => {
	const response = new Response(text, { status });
	setFetch(mock(() => Promise.resolve(response)));
};

const FORECAST_PAYLOAD = {
	current: {
		time: "2026-03-15T12:00",
		temperature_2m: 12.5,
		pressure_msl: 1013.2,
		precipitation: 0.4,
		weather_code: 61,
		wind_speed_10m: 18.0,
		relative_humidity_2m: 74,
	},
	daily: {
		time: ["2026-03-15", "2026-03-16"],
		temperature_2m_max: [15.0, 16.5],
		temperature_2m_min: [5.0, 6.0],
		precipitation_sum: [1.2, 0.0],
		weather_code: [61, 0],
	},
};

const ARCHIVE_PAYLOAD = (overrides?: {
	temperature_2m_mean?: (number | null)[];
	pressure_msl_mean?: (number | null)[];
	precipitation_sum?: (number | null)[];
}) => ({
	daily: {
		time: ["2020-01-01", "2020-01-02", "2020-01-03"],
		temperature_2m_mean: [10, 20, 30],
		pressure_msl_mean: [1000, 1010, 1020],
		precipitation_sum: [0, 5, 10],
		...overrides,
	},
});

// ---------------------------------------------------------------------------
// fetchCurrentAndForecast
// ---------------------------------------------------------------------------

describe("fetchCurrentAndForecast", () => {
	it("maps API response fields to WeatherReading correctly", async () => {
		mockFetch(FORECAST_PAYLOAD);
		const { reading } = await fetchCurrentAndForecast("DE", 52.5, 13.4);

		expect(reading.countryCode).toBe("DE");
		expect(reading.temperature).toBe(12.5);
		expect(reading.pressure).toBe(1013.2);
		expect(reading.precipitation).toBe(0.4);
		expect(reading.weatherCode).toBe(61);
		expect(reading.windSpeed).toBe(18.0);
		expect(reading.humidity).toBe(74);
		expect(reading.recordedAt).toBeGreaterThan(0);
	});

	it("maps daily arrays to ForecastDay[] in order", async () => {
		mockFetch(FORECAST_PAYLOAD);
		const { forecast } = await fetchCurrentAndForecast("DE", 52.5, 13.4);

		expect(forecast).toHaveLength(2);
		expect(forecast[0].forecastDate).toBe("2026-03-15");
		expect(forecast[0].tempMax).toBe(15.0);
		expect(forecast[0].tempMin).toBe(5.0);
		expect(forecast[0].precipitationSum).toBe(1.2);
		expect(forecast[0].weatherCode).toBe(61);
		expect(forecast[1].forecastDate).toBe("2026-03-16");
		expect(forecast[1].tempMax).toBe(16.5);
	});

	it("defaults null current fields to 0 instead of crashing", async () => {
		mockFetch({
			current: {
				time: "2026-03-15T12:00",
				temperature_2m: null,
				pressure_msl: null,
				precipitation: null,
				weather_code: null,
				wind_speed_10m: null,
				relative_humidity_2m: null,
			},
			daily: {
				time: [],
				temperature_2m_max: [],
				temperature_2m_min: [],
				precipitation_sum: [],
				weather_code: [],
			},
		});
		const { reading } = await fetchCurrentAndForecast("DE", 52.5, 13.4);

		expect(reading.temperature).toBe(0);
		expect(reading.pressure).toBe(0);
		expect(reading.precipitation).toBe(0);
		expect(reading.weatherCode).toBe(0);
		expect(reading.windSpeed).toBe(0);
		expect(reading.humidity).toBe(0);
	});

	it("defaults null daily array entries to 0", async () => {
		mockFetch({
			current: FORECAST_PAYLOAD.current,
			daily: {
				time: ["2026-03-15"],
				temperature_2m_max: [null],
				temperature_2m_min: [null],
				precipitation_sum: [null],
				weather_code: [null],
			},
		});
		const { forecast } = await fetchCurrentAndForecast("DE", 52.5, 13.4);

		expect(forecast[0].tempMax).toBe(0);
		expect(forecast[0].tempMin).toBe(0);
		expect(forecast[0].precipitationSum).toBe(0);
		expect(forecast[0].weatherCode).toBe(0);
	});

	it("includes lat/lon in the request URL", async () => {
		let capturedUrl = "";
		setFetch(
			mock((url: string) => {
				capturedUrl = url;
				return Promise.resolve(new Response(JSON.stringify(FORECAST_PAYLOAD)));
			}),
		);

		await fetchCurrentAndForecast("DE", 52.52, 13.41);

		expect(capturedUrl).toContain("latitude=52.52");
		expect(capturedUrl).toContain("longitude=13.41");
	});

	it("throws on a non-200 HTTP response, including the status code", async () => {
		// Return a fresh Response on every call so the body can be read after retries.
		// Mock Bun.sleep to a no-op so the exponential backoff doesn't slow the test.
		const originalSleep = Bun.sleep;
		Bun.sleep = mock(() => Promise.resolve()) as typeof Bun.sleep;
		setFetch(
			mock(() =>
				Promise.resolve(new Response("rate limited", { status: 429 })),
			),
		);
		try {
			await expect(fetchCurrentAndForecast("DE", 52.5, 13.4)).rejects.toThrow(
				"Open-Meteo error 429",
			);
		} finally {
			Bun.sleep = originalSleep;
		}
	});

	it("throws on 500 even when the response body cannot be read", async () => {
		const response = new Response(null, { status: 500 });
		// biome-ignore lint/suspicious/noExplicitAny: test-only override
		(response as any).text = () => Promise.reject(new Error("stream error"));
		setFetch(mock(() => Promise.resolve(response)));

		await expect(fetchCurrentAndForecast("DE", 52.5, 13.4)).rejects.toThrow(
			"Open-Meteo error 500",
		);
	});
});

// ---------------------------------------------------------------------------
// fetchHistoricalAggregates — math and null-filtering
// ---------------------------------------------------------------------------

describe("fetchHistoricalAggregates", () => {
	it("computes correct mean for temperature, pressure and precipitation", async () => {
		// temps [10, 20, 30] → mean = 20
		// pressures [1000, 1010, 1020] → mean = 1010
		// precips [0, 5, 10] → mean = 5
		mockFetch(ARCHIVE_PAYLOAD());
		const stats = await fetchHistoricalAggregates("DE", 52.5, 13.4, 2020, 2020);

		expect(stats.tempMean).toBeCloseTo(20);
		expect(stats.pressureMean).toBeCloseTo(1010);
		expect(stats.precipMean).toBeCloseTo(5);
	});

	it("computes correct population stddev", async () => {
		// temps [10, 20, 30]: variance = ((10-20)²+(20-20)²+(30-20)²)/3 = 200/3 ≈ 66.67 → σ ≈ 8.165
		mockFetch(ARCHIVE_PAYLOAD());
		const stats = await fetchHistoricalAggregates("DE", 52.5, 13.4, 2020, 2020);

		expect(stats.tempStddev).toBeCloseTo(Math.sqrt(200 / 3));
	});

	it("returns zero mean and stddev when all values are null (e.g. ERA5 gap)", async () => {
		mockFetch(
			ARCHIVE_PAYLOAD({
				temperature_2m_mean: [null, null, null],
				pressure_msl_mean: [null, null, null],
				precipitation_sum: [null, null, null],
			}),
		);
		const stats = await fetchHistoricalAggregates("DE", 52.5, 13.4, 2020, 2020);

		expect(stats.tempMean).toBe(0);
		expect(stats.tempStddev).toBe(0);
		expect(stats.pressureMean).toBe(0);
		expect(stats.pressureStddev).toBe(0);
		expect(stats.precipMean).toBe(0);
		expect(stats.precipStddev).toBe(0);
	});

	it("excludes nulls from the computation — mixed arrays use only non-null values", async () => {
		// non-null temps: [10, 30] → mean = 20, σ = 10
		mockFetch(
			ARCHIVE_PAYLOAD({
				temperature_2m_mean: [10, null, 30],
			}),
		);
		const stats = await fetchHistoricalAggregates("DE", 52.5, 13.4, 2020, 2020);

		expect(stats.tempMean).toBeCloseTo(20);
		expect(stats.tempStddev).toBeCloseTo(10);
	});

	it("returns zero stddev when there is only one non-null value", async () => {
		mockFetch(ARCHIVE_PAYLOAD({ temperature_2m_mean: [null, 42, null] }));
		const stats = await fetchHistoricalAggregates("DE", 52.5, 13.4, 2020, 2020);

		expect(stats.tempMean).toBeCloseTo(42);
		expect(stats.tempStddev).toBe(0);
	});

	it("builds the archive URL with correct date range for the given years", async () => {
		let capturedUrl = "";
		setFetch(
			mock((url: string) => {
				capturedUrl = url;
				return Promise.resolve(new Response(JSON.stringify(ARCHIVE_PAYLOAD())));
			}),
		);

		await fetchHistoricalAggregates("DE", 52.5, 13.4, 1980, 2000);

		expect(capturedUrl).toContain("start_date=1980-01-01");
		expect(capturedUrl).toContain("end_date=2000-12-31");
		expect(capturedUrl).toContain("latitude=52.5");
		expect(capturedUrl).toContain("longitude=13.4");
	});

	it("sets countryCode, startYear and endYear from arguments", async () => {
		mockFetch(ARCHIVE_PAYLOAD());
		const stats = await fetchHistoricalAggregates("FR", 48.8, 2.3, 1990, 2000);

		expect(stats.countryCode).toBe("FR");
		expect(stats.startYear).toBe(1990);
		expect(stats.endYear).toBe(2000);
	});

	it("throws on non-200 from the archive endpoint", async () => {
		mockFetchError(503, "service unavailable");
		await expect(
			fetchHistoricalAggregates("DE", 52.5, 13.4, 2020, 2020),
		).rejects.toThrow("Open-Meteo error 503");
	});
});
