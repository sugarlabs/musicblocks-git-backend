import Database from 'better-sqlite3';
import path from 'path';

import fs from 'fs';

// SQLITE_PATH env var overrides for production (e.g. Sunjammer / Docker volume).
// Locally it falls back to Gitbased/projects.sqlite (the sibling folder).
const dbPath = process.env.SQLITE_PATH
    || path.resolve(__dirname, '../../../projects.sqlite');

// Ensure the parent directory exists (e.g. /var/lib/musicblocks on a fresh volume)
const dbDir = path.dirname(dbPath);
if (!fs.existsSync(dbDir)) {
    fs.mkdirSync(dbDir, { recursive: true });
}

// fileMustExist: false — creates the DB file on first boot if the migration
// hasn't run yet. The migration will populate real project data later.
const db = new Database(dbPath, {
    fileMustExist: false,
    verbose: process.env.SQLITE_VERBOSE === '1' ? console.log : undefined,
});

db.pragma('foreign_keys = ON');
db.pragma('journal_mode = WAL');
db.pragma('busy_timeout = 5000');

// The migration script has already created the projects table, the
// projects_fts FTS5 virtual table, and the synchronisation triggers
// (projects_ai, projects_au, projects_ad). We do NOT recreate them here
// to avoid column-mismatch or duplicate-trigger errors.
const ensureProjectsTableExists = () => {
    // Create a minimal projects table if the migration hasn't run yet.
    // The migration will later populate this with real data (INSERT OR REPLACE).
    // This allows the backend to boot cleanly on a fresh Docker volume.
    db.exec(`
        CREATE TABLE IF NOT EXISTS projects (
            repoName    TEXT PRIMARY KEY,
            title       TEXT NOT NULL DEFAULT '',
            description TEXT NOT NULL DEFAULT '',
            author      TEXT NOT NULL DEFAULT '',
            tags        TEXT NOT NULL DEFAULT '',
            likes       INTEGER NOT NULL DEFAULT 0,
            downloads   INTEGER NOT NULL DEFAULT 0,
            visible     INTEGER NOT NULL DEFAULT 1,
            createdAt   TEXT NOT NULL DEFAULT (datetime('now')),
            updatedAt   TEXT NOT NULL DEFAULT (datetime('now')),
            githubUrl   TEXT NOT NULL DEFAULT '',
            planetId    TEXT,
            hashedKey   TEXT NOT NULL DEFAULT '',
            projectName TEXT NOT NULL DEFAULT '',
            theme       TEXT NOT NULL DEFAULT 'default',
            creatorName TEXT NOT NULL DEFAULT '',
            hasThumbnail  INTEGER NOT NULL DEFAULT 0,
            isMigrated    INTEGER NOT NULL DEFAULT 0,
            isMusicBlocks INTEGER NOT NULL DEFAULT 1
        );
    `);
    ensureProjectColumns(db);
};

// Columns the controllers read and write (see services/projectColumns.ts and
// controllers/createProject.ts) that the first version of the minimal table
// above did not have. Without them, POST /create fails with "table projects
// has no column named projectName" after the GitHub repo is already created,
// and GET /projects fails, on any volume the migration hasn't run on yet.
// Adding them to an existing table keeps volumes that booted with the old
// minimal table working; a migrated table already has them, so nothing changes.
export const PROJECT_COLUMN_DEFAULTS: Record<string, string> = {
    projectName: "TEXT NOT NULL DEFAULT ''",
    theme: "TEXT NOT NULL DEFAULT 'default'",
    creatorName: "TEXT NOT NULL DEFAULT ''",
    hasThumbnail: "INTEGER NOT NULL DEFAULT 0",
    isMigrated: "INTEGER NOT NULL DEFAULT 0",
    isMusicBlocks: "INTEGER NOT NULL DEFAULT 1",
};

export const ensureProjectColumns = (database: Database.Database) => {
    const existing = new Set(
        (database.prepare(`PRAGMA table_info(projects)`).all() as { name: string }[]).map(c => c.name)
    );
    for (const [name, definition] of Object.entries(PROJECT_COLUMN_DEFAULTS)) {
        if (!existing.has(name)) {
            database.exec(`ALTER TABLE projects ADD COLUMN ${name} ${definition}`);
        }
    }
};

const initializeIndexes = () => {
    db.exec(`
        CREATE INDEX IF NOT EXISTS idx_projects_visible_created_at
            ON projects(visible, createdAt DESC);
        CREATE INDEX IF NOT EXISTS idx_projects_visible_updated_at
            ON projects(visible, updatedAt DESC, repoName ASC);
        CREATE INDEX IF NOT EXISTS idx_projects_visible_likes
            ON projects(visible, likes DESC);
        CREATE INDEX IF NOT EXISTS idx_projects_visible_downloads
            ON projects(visible, downloads DESC);
    `);
};

const initializeLikes = () => {
    db.exec(`
        CREATE TABLE IF NOT EXISTS project_likes (
            repoName TEXT NOT NULL,
            userId TEXT NOT NULL,
            createdAt TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
            PRIMARY KEY (repoName, userId),
            FOREIGN KEY (repoName) REFERENCES projects(repoName) ON DELETE CASCADE
        );
    `);
};

const initializeThumbnails = () => {
    // Two-table schema produced by the Python thumbnail migration pipeline.
    // thumbnails stores one row per unique PNG blob (deduplicated by sha256).
    // project_thumbnails maps planet_id → sha256_hash (classification = 'real'
    // means a real blob is present; blank/placeholder rows have sha256_hash = NULL).
    // Using CREATE TABLE IF NOT EXISTS so this is safe on a fully-migrated DB.
    db.exec(`
        CREATE TABLE IF NOT EXISTS thumbnails (
            sha256_hash          TEXT PRIMARY KEY,
            png_data             BLOB NOT NULL,
            width                INTEGER,
            height               INTEGER,
            file_size            INTEGER NOT NULL,
            first_seen_planet_id TEXT,
            created_at           TEXT DEFAULT (datetime('now')),
            updated_at           TEXT DEFAULT (datetime('now'))
        );

        CREATE TABLE IF NOT EXISTS project_thumbnails (
            planet_id      TEXT PRIMARY KEY,
            sha256_hash    TEXT,
            classification TEXT NOT NULL CHECK(classification IN ('real','blank','placeholder')),
            classified_at  TEXT DEFAULT (datetime('now')),
            updated_at     TEXT DEFAULT (datetime('now')),
            FOREIGN KEY (sha256_hash) REFERENCES thumbnails(sha256_hash) ON UPDATE CASCADE
        );

        CREATE INDEX IF NOT EXISTS idx_project_thumbnails_hash
            ON project_thumbnails(sha256_hash);
    `);
};

ensureProjectsTableExists();
initializeIndexes();
initializeLikes();
initializeThumbnails();

console.log(`[db] Connected to ${dbPath}`);

export default db;
