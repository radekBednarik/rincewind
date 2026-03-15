import type {
	AggregateStats,
	ForecastDay,
	WeatherReading,
} from "../../domain/weather.ts";

const FORECAST_BASE = "https://api.open-meteo.com/v1/forecast";
const ARCHIVE_BASE = "https://archive-api.open-meteo.com/v1/archive";

const MAX_RETRIES = 3;
const RETRY_BASE_MS = 1000;

interface ForecastResponse {
	current: {
		time: string;
		temperature_2m: number;
		pressure_msl: number;
		precipitation: number;
		weather_code: number;
		wind_speed_10m: number;
		relative_humidity_2m: number;
	};
	daily: {
		time: string[];
		temperature_2m_max: number[];
		temperature_2m_min: number[];
		precipitation_sum: number[];
		weather_code: number[];
	};
}

interface ArchiveResponse {
	daily: {
		time: string[];
		temperature_2m_mean: (number | null)[];
		pressure_msl_mean: (number | null)[];
		precipitation_sum: (number | null)[];
	};
}

const getJson = async <T>(url: string, attempt = 0): Promise<T> => {
	const resp = await fetch(url);
	if (resp.status === 429 && attempt < MAX_RETRIES) {
		const delay = RETRY_BASE_MS * 2 ** attempt;
		await Bun.sleep(delay);
		return getJson<T>(url, attempt + 1);
	}
	if (!resp.ok) {
		const body = await resp.text().catch(() => "");
		throw new Error(`Open-Meteo error ${resp.status}: ${body}`);
	}
	return resp.json() as Promise<T>;
};

export const fetchCurrentAndForecast = async (
	countryCode: string,
	lat: number,
	lon: number,
): Promise<{ reading: WeatherReading; forecast: ForecastDay[] }> => {
	const url =
		`${FORECAST_BASE}?latitude=${lat}&longitude=${lon}` +
		`&current=temperature_2m,pressure_msl,precipitation,weather_code,wind_speed_10m,relative_humidity_2m` +
		`&daily=temperature_2m_max,temperature_2m_min,precipitation_sum,weather_code` +
		`&timezone=auto&forecast_days=16`;

	const data = await getJson<ForecastResponse>(url);
	const now = Date.now();

	const reading: WeatherReading = {
		countryCode,
		recordedAt: now,
		temperature: data.current.temperature_2m ?? 0,
		pressure: data.current.pressure_msl ?? 0,
		precipitation: data.current.precipitation ?? 0,
		weatherCode: data.current.weather_code ?? 0,
		windSpeed: data.current.wind_speed_10m ?? 0,
		humidity: data.current.relative_humidity_2m ?? 0,
	};

	const forecast: ForecastDay[] = data.daily.time.map((date, i) => ({
		countryCode,
		fetchedAt: now,
		forecastDate: date,
		tempMax: data.daily.temperature_2m_max[i] ?? 0,
		tempMin: data.daily.temperature_2m_min[i] ?? 0,
		precipitationSum: data.daily.precipitation_sum[i] ?? 0,
		weatherCode: data.daily.weather_code[i] ?? 0,
	}));

	return { reading, forecast };
};

const mean = (values: number[]): number =>
	values.length === 0 ? 0 : values.reduce((s, v) => s + v, 0) / values.length;

const stddev = (values: number[], avg: number): number => {
	if (values.length === 0) return 0;
	const variance =
		values.reduce((s, v) => s + (v - avg) ** 2, 0) / values.length;
	return Math.sqrt(variance);
};

export const fetchHistoricalAggregates = async (
	countryCode: string,
	lat: number,
	lon: number,
	startYear: number,
	endYear: number,
): Promise<AggregateStats> => {
	const startDate = `${startYear}-01-01`;
	const endDate = `${endYear}-12-31`;

	const url =
		`${ARCHIVE_BASE}?latitude=${lat}&longitude=${lon}` +
		`&start_date=${startDate}&end_date=${endDate}` +
		`&daily=temperature_2m_mean,pressure_msl_mean,precipitation_sum` +
		`&timezone=auto`;

	const data = await getJson<ArchiveResponse>(url);

	const temps = data.daily.temperature_2m_mean.filter(
		(v): v is number => v !== null,
	);
	const pressures = data.daily.pressure_msl_mean.filter(
		(v): v is number => v !== null,
	);
	const precips = data.daily.precipitation_sum.filter(
		(v): v is number => v !== null,
	);

	const tempMean = mean(temps);
	const pressureMean = mean(pressures);
	const precipMean = mean(precips);

	return {
		countryCode,
		startYear,
		endYear,
		tempMean,
		tempStddev: stddev(temps, tempMean),
		pressureMean,
		pressureStddev: stddev(pressures, pressureMean),
		precipMean,
		precipStddev: stddev(precips, precipMean),
		fetchedAt: Date.now(),
	};
};
