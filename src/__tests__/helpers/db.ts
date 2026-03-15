import type { Database } from "bun:sqlite";
import { openDatabase } from "../../infrastructure/database/schema.ts";

/** Creates a fresh in-memory SQLite database with the full schema applied. */
export const makeDb = (): Database => openDatabase(":memory:");
