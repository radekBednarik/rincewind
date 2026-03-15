import type { Database } from "bun:sqlite";
import type { Country } from "../../domain/country.ts";

interface CountryRow {
	code: string;
	name: string;
	capital: string;
	latitude: number;
	longitude: number;
}

const rowToCountry = (row: CountryRow): Country => ({
	code: row.code,
	name: row.name,
	capital: row.capital,
	latitude: row.latitude,
	longitude: row.longitude,
});

export const countryRepo = (db: Database) => ({
	count: (): number => {
		const row = db
			.query<{ count: number }, []>("SELECT COUNT(*) as count FROM countries")
			.get();
		return row?.count ?? 0;
	},

	insertMany: (countries: Country[]): void => {
		const stmt = db.prepare(`
      INSERT OR IGNORE INTO countries (code, name, capital, latitude, longitude)
      VALUES ($code, $name, $capital, $latitude, $longitude)
    `);
		const insertAll = db.transaction((rows: Country[]) => {
			for (const c of rows) {
				stmt.run({
					$code: c.code,
					$name: c.name,
					$capital: c.capital,
					$latitude: c.latitude,
					$longitude: c.longitude,
				});
			}
		});
		insertAll(countries);
	},

	findAll: (): Country[] => {
		const rows = db
			.query<CountryRow, []>(
				"SELECT code, name, capital, latitude, longitude FROM countries ORDER BY name",
			)
			.all();
		return rows.map(rowToCountry);
	},

	findByCode: (code: string): Country | null => {
		const row = db
			.query<CountryRow, [string]>(
				"SELECT code, name, capital, latitude, longitude FROM countries WHERE code = ?",
			)
			.get(code);
		return row ? rowToCountry(row) : null;
	},

	search: (query: string): Country[] => {
		const pattern = `%${query}%`;
		const rows = db
			.query<CountryRow, [string, string]>(
				"SELECT code, name, capital, latitude, longitude FROM countries WHERE name LIKE ? OR capital LIKE ? ORDER BY name LIMIT 20",
			)
			.all(pattern, pattern);
		return rows.map(rowToCountry);
	},
});
