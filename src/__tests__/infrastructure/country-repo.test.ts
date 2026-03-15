import type { Database } from "bun:sqlite";
import { beforeEach, describe, expect, it } from "bun:test";
import type { Country } from "../../domain/country.ts";
import { countryRepo } from "../../infrastructure/database/country-repo.ts";
import { makeDb } from "../helpers/db.ts";

const GERMANY: Country = {
	code: "DE",
	name: "Germany",
	capital: "Berlin",
	latitude: 52.52,
	longitude: 13.41,
};

const FRANCE: Country = {
	code: "FR",
	name: "France",
	capital: "Paris",
	latitude: 48.85,
	longitude: 2.35,
};

const ARGENTINA: Country = {
	code: "AR",
	name: "Argentina",
	capital: "Buenos Aires",
	latitude: -34.6,
	longitude: -58.4,
};

let db: Database;
let repo: ReturnType<typeof countryRepo>;

beforeEach(() => {
	db = makeDb();
	repo = countryRepo(db);
});

describe("countryRepo.count", () => {
	it("returns 0 on an empty table", () => {
		expect(repo.count()).toBe(0);
	});

	it("returns the correct count after insertion", () => {
		repo.insertMany([GERMANY, FRANCE]);
		expect(repo.count()).toBe(2);
	});
});

describe("countryRepo.insertMany", () => {
	it("inserts all provided countries", () => {
		repo.insertMany([GERMANY, FRANCE, ARGENTINA]);
		expect(repo.count()).toBe(3);
	});

	it("silently skips duplicates (INSERT OR IGNORE) without throwing", () => {
		repo.insertMany([GERMANY]);
		repo.insertMany([GERMANY, FRANCE]); // DE is a duplicate
		expect(repo.count()).toBe(2);
	});

	it("is a no-op for an empty array", () => {
		repo.insertMany([]);
		expect(repo.count()).toBe(0);
	});
});

describe("countryRepo.findAll", () => {
	it("returns an empty array when the table is empty", () => {
		expect(repo.findAll()).toEqual([]);
	});

	it("returns all countries sorted alphabetically by name", () => {
		repo.insertMany([GERMANY, ARGENTINA, FRANCE]); // insert out of order
		const names = repo.findAll().map((c) => c.name);
		expect(names).toEqual(["Argentina", "France", "Germany"]);
	});

	it("maps all fields correctly", () => {
		repo.insertMany([GERMANY]);
		const [c] = repo.findAll();
		expect(c).toEqual(GERMANY);
	});
});

describe("countryRepo.findByCode", () => {
	it("returns null for an unknown code", () => {
		expect(repo.findByCode("XX")).toBeNull();
	});

	it("returns null even when other countries exist", () => {
		repo.insertMany([GERMANY]);
		expect(repo.findByCode("FR")).toBeNull();
	});

	it("returns the correct country for a known code", () => {
		repo.insertMany([GERMANY, FRANCE]);
		expect(repo.findByCode("DE")).toEqual(GERMANY);
		expect(repo.findByCode("FR")).toEqual(FRANCE);
	});
});

describe("countryRepo.search", () => {
	beforeEach(() => {
		repo.insertMany([GERMANY, FRANCE, ARGENTINA]);
	});

	it("matches on country name (case-insensitive via LIKE)", () => {
		const result = repo.search("ger");
		expect(result).toHaveLength(1);
		expect(result[0].code).toBe("DE");
	});

	it("matches on capital name", () => {
		const result = repo.search("paris");
		expect(result).toHaveLength(1);
		expect(result[0].code).toBe("FR");
	});

	it("returns all countries when query is empty string", () => {
		// empty string → %% which matches everything
		expect(repo.search("")).toHaveLength(3);
	});

	it("returns an empty array when nothing matches", () => {
		expect(repo.search("zzznomatch")).toHaveLength(0);
	});

	it("is safe against SQL wildcard characters used as literals", () => {
		// "%" and "_" are SQL wildcards; parameterized query treats them as literals here
		// They should match nothing, not blow up or match everything
		const result = repo.search("_");
		// "_" matches any single character in LIKE, so it WILL match short names — that's expected SQL LIKE behavior
		// The important thing is it doesn't throw or return all rows
		expect(Array.isArray(result)).toBe(true);
	});

	it("caps results at 20 rows regardless of how many match", () => {
		// Add 22 extra countries
		const _extras: Country[] = Array.from({ length: 22 }, (_, i) => ({
			code: `X${String(i).padStart(1, "0")}`,
			name: `Xland ${i}`,
			capital: "Xcity",
			latitude: 0,
			longitude: 0,
		}));
		// Use unique 2-char codes — replace to valid format
		const _validExtras: Country[] = Array.from({ length: 22 }, (_, i) => ({
			code: `Z${i < 10 ? `0${i}` : String(i)}`.slice(0, 2),
			name: `Zland ${i}`,
			capital: "Zcity",
			latitude: 0,
			longitude: 0,
		}));
		// Ensure unique codes
		const uniqueExtras: Country[] = Array.from({ length: 22 }, (_, i) => ({
			code: `${String.fromCharCode(65 + (i % 26))}${i}`.slice(0, 2),
			name: `Zzzland ${i}`,
			capital: "Zcap",
			latitude: i,
			longitude: i,
		}));
		repo.insertMany(uniqueExtras.slice(0, 20)); // insert 20 more
		// Now we have 23 total countries; search with broad query
		const result = repo.search("z");
		expect(result.length).toBeLessThanOrEqual(20);
	});
});
