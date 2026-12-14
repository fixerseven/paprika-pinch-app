import { dbPath, openDb } from "../src/lib/db";

const db = openDb(dbPath());
console.log("Database is up to date.");
db.close();
