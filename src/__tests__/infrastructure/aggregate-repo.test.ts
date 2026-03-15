import type { Database } from "bun:sqlite";
import { beforeEach, describe, expect, it } from "bun:test";
import type { AggregateStats } from "../../domain/weather.ts";
import { aggregateRepo } from "../../infrastructure/database/aggregate-repo.ts";
import { makeDb } from "../helpers/db.ts";

const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;

const makeStats = (
	overrides: Partial<AggregateStats> = {},
): AggregateStats => ({
	countryCode: "DE",
	startYear: 2000,
	endYear: 2020,
	tempMean: 10.5,
	tempStddev: 2.1,
	pressureMean: 1012.3,
	pressureStddev: 8.4,
	precipMean: 1.8,
	precipStddev: 2.5,
	fetchedAt: Date.now(),
	...overrides,
});

let db: Database;
let repo: ReturnType<typeof aggregateRepo>;

beforeEach(() => {
	db = makeDb();
	repo = aggregateRepo(db);
});

describe("aggregateRepo.findCached", () => {
	it("returns null when no record exists", () => {
		expect(repo.findCached("DE", 2000, 2020)).toBeNull();
	});

	it("returns null for a different country even when data exists", () => {
		repo.upsert(makeStats({ countryCode: "DE" }));
		expect(repo.findCached("FR", 2000, 2020)).toBeNull();
	});

	it("returns null for a different year range even when country matches", () => {
		repo.upsert(makeStats({ startYear: 2000, endYear: 2020 }));
		expect(repo.findCached("DE", 1990, 2020)).toBeNull();
		expect(repo.findCached("DE", 2000, 2019)).toBeNull();
	});

	it("returns the cached record when it is within the 7-day TTL", () => {
		const stats = makeStats({ fetchedAt: Date.now() - 1000 }); // 1 second ago
		repo.upsert(stats);
		const result = repo.findCached("DE", 2000, 2020);

		expect(result).not.toBeNull();
		expect(result?.tempMean).toBe(10.5);
	});

	it("returns null when the cached record is older than 7 days (TTL expired)", () => {
		const stale = makeStats({ fetchedAt: Date.now() - SEVEN_DAYS_MS - 1000 });
		repo.upsert(stale);
		expect(repo.findCached("DE", 2000, 2020)).toBeNull();
	});

	it("returns null at exactly the TTL boundary (cutoff is exclusive)", () => {
		// fetchedAt = now - 7 days exactly → cutoff = now - 7 days → fetched_at > cutoff is false
		const stale = makeStats({ fetchedAt: Date.now() - SEVEN_DAYS_MS });
		repo.upsert(stale);
		// At the exact boundary the record is expired
		expect(repo.findCached("DE", 2000, 2020)).toBeNull();
	});
});

describe("aggregateRepo.upsert", () => {
	it("inserts a new row when the key does not exist", () => {
		repo.upsert(makeStats());
		const result = repo.findCached("DE", 2000, 2020);
		expect(result).not.toBeNull();
	});

	it("updates all stat columns on a conflicting key (ON CONFLICT DO UPDATE)", () => {
		repo.upsert(makeStats({ tempMean: 5.0, fetchedAt: Date.now() - 1000 }));
		repo.upsert(makeStats({ tempMean: 99.9, fetchedAt: Date.now() }));

		const result = repo.findCached("DE", 2000, 2020);
		expect(result?.tempMean).toBe(99.9);
	});

	it("updates fetched_at on re-upsert, refreshing the TTL", () => {
		const old = Date.now() - SEVEN_DAYS_MS - 1000; // stale
		repo.upsert(makeStats({ fetchedAt: old }));

		// After re-upsert with a fresh timestamp, the cache should be valid again
		repo.upsert(makeStats({ fetchedAt: Date.now() }));
		expect(repo.findCached("DE", 2000, 2020)).not.toBeNull();
	});

	it("stores different year ranges for the same country independently", () => {
		repo.upsert(makeStats({ startYear: 1980, endYear: 2000, tempMean: 8.0 }));
		repo.upsert(makeStats({ startYear: 2000, endYear: 2020, tempMean: 12.0 }));

		expect(repo.findCached("DE", 1980, 2000)?.tempMean).toBe(8.0);
		expect(repo.findCached("DE", 2000, 2020)?.tempMean).toBe(12.0);
	});

	it("round-trips all numeric fields without precision loss", () => {
		const stats = makeStats({
			tempMean: 10.123456,
			tempStddev: 0.000001,
			pressureMean: 1013.25,
			pressureStddev: 99.999,
			precipMean: 0.0,
			precipStddev: 0.0,
		});
		repo.upsert(stats);
		const result = repo.findCached("DE", 2000, 2020);

		expect(result).not.toBeNull();
		expect(result?.tempMean).toBeCloseTo(10.123456, 5);
		expect(result?.tempStddev).toBeCloseTo(0.000001, 6);
		expect(result?.pressureMean).toBeCloseTo(1013.25, 2);
	});
});
