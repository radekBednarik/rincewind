import type { Database } from "bun:sqlite";
import { fetchCurrentAndForecast } from "../infrastructure/api/open-meteo.ts";
import { countryRepo } from "../infrastructure/database/country-repo.ts";
import { forecastRepo } from "../infrastructure/database/forecast-repo.ts";
import { weatherRepo } from "../infrastructure/database/weather-repo.ts";

const HOUR_MS = 60 * 60 * 1000;
const CONCURRENCY = 3;
const BATCH_DELAY_MS = 500;

export interface SyncError {
	timestamp: number;
	countryCode: string;
	countryName: string;
	message: string;
}

interface CollectorState {
	lastSyncAt: number | null;
	syncing: boolean;
	errors: SyncError[];
}

const sleep = (ms: number) =>
	new Promise<void>((resolve) => setTimeout(resolve, ms));

const runBatch = async <T>(
	items: T[],
	concurrency: number,
	fn: (item: T) => Promise<void>,
): Promise<void> => {
	for (let i = 0; i < items.length; i += concurrency) {
		const batch = items.slice(i, i + concurrency);
		await Promise.allSettled(batch.map(fn));
		if (i + concurrency < items.length) {
			await sleep(BATCH_DELAY_MS);
		}
	}
};

export const createCollector = (
	db: Database,
	onSync: (state: CollectorState) => void,
) => {
	const countries = countryRepo(db);
	const readings = weatherRepo(db);
	const forecasts = forecastRepo(db);

	const state: CollectorState = {
		lastSyncAt: null,
		syncing: false,
		errors: [],
	};

	const runSync = async (): Promise<void> => {
		if (state.syncing) return;
		state.syncing = true;
		onSync(state);

		const all = countries.findAll();

		await runBatch(all, CONCURRENCY, async (country) => {
			try {
				const { reading, forecast } = await fetchCurrentAndForecast(
					country.code,
					country.latitude,
					country.longitude,
				);
				readings.insert(reading);
				forecasts.replaceForCountry(country.code, forecast);
			} catch (err) {
				state.errors.push({
					timestamp: Date.now(),
					countryCode: country.code,
					countryName: country.name,
					message: err instanceof Error ? err.message : String(err),
				});
			}
		});

		readings.pruneOldRecords();

		state.lastSyncAt = Date.now();
		state.syncing = false;
		onSync(state);
	};

	const start = (): (() => void) => {
		runSync();
		const timer = setInterval(runSync, HOUR_MS);
		return () => clearInterval(timer);
	};

	return { start, getState: () => state };
};

export type Collector = ReturnType<typeof createCollector>;
export type { CollectorState };
