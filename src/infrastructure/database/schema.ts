import { Database } from "bun:sqlite";

export const createSchema = (db: Database): void => {
	db.exec(`
    CREATE TABLE IF NOT EXISTS countries (
      code      TEXT PRIMARY KEY,
      name      TEXT NOT NULL,
      capital   TEXT NOT NULL DEFAULT '',
      latitude  REAL NOT NULL,
      longitude REAL NOT NULL
    );

    CREATE TABLE IF NOT EXISTS weather_readings (
      id           INTEGER PRIMARY KEY AUTOINCREMENT,
      country_code TEXT    NOT NULL REFERENCES countries(code),
      recorded_at  INTEGER NOT NULL,
      temperature  REAL,
      pressure     REAL,
      precipitation REAL,
      weather_code INTEGER,
      wind_speed   REAL,
      humidity     INTEGER
    );

    CREATE INDEX IF NOT EXISTS idx_readings_country_time
      ON weather_readings(country_code, recorded_at DESC);

    CREATE TABLE IF NOT EXISTS weather_forecasts (
      id             INTEGER PRIMARY KEY AUTOINCREMENT,
      country_code   TEXT NOT NULL REFERENCES countries(code),
      fetched_at     INTEGER NOT NULL,
      forecast_date  TEXT NOT NULL,
      temp_max       REAL,
      temp_min       REAL,
      precipitation_sum REAL,
      weather_code   INTEGER
    );

    CREATE INDEX IF NOT EXISTS idx_forecasts_country
      ON weather_forecasts(country_code, fetched_at DESC);

    CREATE TABLE IF NOT EXISTS historical_cache (
      id              INTEGER PRIMARY KEY AUTOINCREMENT,
      country_code    TEXT    NOT NULL,
      start_year      INTEGER NOT NULL,
      end_year        INTEGER NOT NULL,
      temp_mean       REAL,
      temp_stddev     REAL,
      pressure_mean   REAL,
      pressure_stddev REAL,
      precip_mean     REAL,
      precip_stddev   REAL,
      fetched_at      INTEGER NOT NULL,
      UNIQUE(country_code, start_year, end_year)
    );
  `);
};

export const openDatabase = (path: string): Database => {
	const db = new Database(path, { create: true });
	db.exec("PRAGMA journal_mode = WAL;");
	db.exec("PRAGMA foreign_keys = ON;");
	createSchema(db);
	return db;
};
