import { SQLocalDrizzle } from "sqlocal/drizzle";
import { drizzle, type SqliteRemoteDatabase } from "drizzle-orm/sqlite-proxy";
import {
	task,
	timeBlock,
	plannedBlock,
	efficiencyBlock,
	note,
	appState,
	issue,
	issueComment,
	experiment,
	experimentRevision,
	commitment,
	dailyCheckin,
	iterationReview,
} from "$lib/schema";
import { MIGRATIONS } from "./migrations";

type DbEntry = {
	sqlocal: SQLocalDrizzle;
	db: SqliteRemoteDatabase;
};

const dbCache = new Map<string, DbEntry>();

async function bootstrap(name: string): Promise<DbEntry> {
	let resolveReady: (() => void) | undefined;
	const ready = new Promise<void>((resolve) => {
		resolveReady = resolve;
	});

	const instance = new SQLocalDrizzle({
		databasePath: name,
		onConnect: () => {
			resolveReady?.();
		},
	});

	await ready;
	const db = drizzle(instance.driver);

	// Run migrations using PRAGMA user_version
	await runMigrations(instance);

	return { sqlocal: instance, db };
}

async function runMigrations(sqlocal: SQLocalDrizzle): Promise<void> {
	// Get current schema version using sqlocal's sql template
	const versionResult = (await sqlocal.sql`PRAGMA user_version`) as {
		user_version: number;
	}[];
	let currentVersion = versionResult[0]?.user_version ?? 0;

	console.log(
		`[migrations] Current schema version: ${currentVersion}, latest: ${MIGRATIONS.length}`
	);

	// // Sanity-check the schema matches what the app expects.
	// // If a user has an old/incompatible DB file but a higher user_version,
	// // queries will fail with "no such table/column". In that case we rebuild.
	// try {
	// 	const tables = (await sqlocal.sql`
	// 		SELECT name FROM sqlite_master WHERE type='table'
	// 	`) as { name: string }[];
	// 	const tableNames = new Set(tables.map((t) => t.name));
	// 	const hasTaskEstimate = tableNames.has("task_estimate");
	// 	const hasTask = tableNames.has("task");
	// 	let hasDueDay = false;
	// 	let hasInboxOrder = false;
	// 	if (hasTask) {
	// 		const info = (await sqlocal.sql`PRAGMA table_info(task)`) as {
	// 			name: string;
	// 		}[];
	// 		const cols = new Set(info.map((c) => c.name));
	// 		hasDueDay = cols.has("due_day");
	// 		hasInboxOrder = cols.has("inbox_order");
	// 	}

	// 	const expectedLatest = MIGRATIONS.length;
	// 	const looksIncompatible =
	// 		!hasTask ||
	// 		!hasTaskEstimate ||
	// 		!hasDueDay ||
	// 		(expectedLatest >= 4 && !hasInboxOrder);

	// 	if (looksIncompatible) {
	// 		console.warn(
	// 			"[migrations] Detected incompatible DB schema; rebuilding database file"
	// 		);
	// 		await sqlocal.deleteDatabaseFile();
	// 		currentVersion = 0;
	// 	}
	// } catch (err) {
	// 	console.warn(
	// 		"[migrations] Schema check failed; rebuilding database file",
	// 		err
	// 	);
	// 	await sqlocal.deleteDatabaseFile();
	// 	currentVersion = 0;
	// }

	if (currentVersion >= MIGRATIONS.length) {
		console.log("[migrations] Schema is up to date");
		return;
	}

	// Run pending migrations
	for (let v = currentVersion; v < MIGRATIONS.length; v++) {
		const migration = MIGRATIONS[v];
		console.log(`[migrations] Applying v${v} → v${v + 1}: ${migration.name}`);

		try {
			// SQLocal's underlying sqlite-wasm `db.exec()` supports multi-statement SQL.
			// IMPORTANT: don't naive-split on ';' because semicolons can appear in comments/strings.
			await sqlocal.driver(migration.sql, [], "run");

			// Update version after successful migration
			await sqlocal.driver(`PRAGMA user_version = ${v + 1}`, [], "run");
			console.log(`[migrations] Successfully applied v${v + 1}`);
		} catch (err) {
			console.error(
				`[migrations] Failed to apply v${v + 1} (${migration.name})`
			);
			console.error(
				"[migrations] Offending migration SQL (raw):\n",
				migration.sql
			);
			throw err;
		}
	}

	console.log(
		`[migrations] All migrations complete, now at v${MIGRATIONS.length}`
	);
}

export type DbClient = {
	db: SqliteRemoteDatabase;
	transaction: SQLocalDrizzle["transaction"];
	/**
	 * Low-level SQLocal handle for operations like DB file import/export.
	 * Prefer using `db` + `transaction` for normal app queries.
	 */
	sqlocal: SQLocalDrizzle;
};

export async function getDbClient(
	name = "database.sqlite3"
): Promise<DbClient> {
	const cached = dbCache.get(name);
	if (cached)
		return {
			db: cached.db,
			transaction: cached.sqlocal.transaction.bind(cached.sqlocal),
			sqlocal: cached.sqlocal,
		};
	const entry = await bootstrap(name);
	dbCache.set(name, entry);
	return {
		db: entry.db,
		transaction: entry.sqlocal.transaction.bind(entry.sqlocal),
		sqlocal: entry.sqlocal,
	};
}

/** @deprecated Use getDbClient instead for proper transaction support */
export async function getDb(
	name = "database.sqlite3"
): Promise<SqliteRemoteDatabase> {
	const client = await getDbClient(name);
	return client.db;
}

export async function resetDb(name = "database.sqlite3"): Promise<void> {
	dbCache.delete(name);
}

/**
 * Returns the underlying SQLocal instance for low-level operations like
 * export/import of the DB file.
 */
export async function getSqlocal(
	name = "database.sqlite3"
): Promise<SQLocalDrizzle> {
	const cached = dbCache.get(name);
	if (cached) return cached.sqlocal;
	const entry = await bootstrap(name);
	dbCache.set(name, entry);
	return entry.sqlocal;
}

export const tables = {
	task,
	timeBlock,
	plannedBlock,
	efficiencyBlock,
	note,
	appState,
	issue,
	issueComment,
	experiment,
	experimentRevision,
	commitment,
	dailyCheckin,
	iterationReview,
};
