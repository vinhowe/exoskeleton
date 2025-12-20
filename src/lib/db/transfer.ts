import { getSqlocal, resetDb } from "$lib/db/client";

export const DEFAULT_DB_NAME = "database.sqlite3";

function safeFilename(input: string): string {
	return input.replaceAll(/[^a-zA-Z0-9._-]/g, "_");
}

function downloadBlob(blob: Blob, filename: string): void {
	const url = URL.createObjectURL(blob);
	try {
		const a = document.createElement("a");
		a.href = url;
		a.download = filename;
		a.rel = "noopener";
		document.body.appendChild(a);
		a.click();
		a.remove();
	} finally {
		// Give the browser a tick to begin the download before revoking.
		setTimeout(() => URL.revokeObjectURL(url), 0);
	}
}

export async function exportDatabaseFile(
	name: string = DEFAULT_DB_NAME
): Promise<File> {
	const sqlocal = await getSqlocal(name);
	return await sqlocal.getDatabaseFile();
}

/**
 * Downloads the current SQLite database file (OPFS-persisted via SQLocal).
 */
export async function downloadDatabaseBackup(
	name: string = DEFAULT_DB_NAME
): Promise<void> {
	const file = await exportDatabaseFile(name);
	const stamp = new Date().toISOString().slice(0, 19).replaceAll(":", "-");
	const base = safeFilename(name.replace(/(\.sqlite3|\.sqlite)$/i, ""));
	const filename = `${base}-${stamp}.sqlite3`;
	downloadBlob(file, filename);
}

/**
 * Overwrites the current database file with the provided SQLite file.
 *
 * NOTE: Callers should generally reload the page after this, since various
 * app-level stores/cache may hold old connections/state.
 */
export async function importDatabaseBackup(
	file: File,
	name: string = DEFAULT_DB_NAME
): Promise<void> {
	const sqlocal = await getSqlocal(name);
	await sqlocal.overwriteDatabaseFile(file);
	await resetDb(name);
}
