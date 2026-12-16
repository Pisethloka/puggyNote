import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import JSZip from "jszip";
import type { AutoBackupItem, WorkspaceData } from "@/types/notes";
import {
  checkpointDatabase,
  getBackupsDir,
  mergeSyncDatabaseFiles,
  restoreDatabaseFiles,
  type SyncMergeStats,
} from "@/lib/db";

const AUTO_BACKUP_NAME_RE = /^auto-\d{8}-\d{6}(?:-\d{1,4})?\.zip$/;
const MAX_AUTO_BACKUPS = 3;

const ALREADY_COMPRESSED_EXTS = new Set([
  ".png",
  ".jpg",
  ".jpeg",
  ".webp",
  ".gif",
  ".pdf",
  ".zip",
  ".gz",
  ".mp4",
  ".mp3",
  ".woff2",
]);

function isAlreadyCompressedFile(filename: string): boolean {
  return ALREADY_COMPRESSED_EXTS.has(path.extname(filename).toLowerCase());
}

function getLatestWorkspaceMtimeMs(dbPath: string, uploadsDir: string): number {
  let latest = 0;
  for (const candidate of [dbPath, `${dbPath}-wal`]) {
    try {
      const mtime = fs.statSync(/*turbopackIgnore: true*/ candidate).mtimeMs;
      if (mtime > latest) latest = mtime;
    } catch {
      // Ignore missing WAL/DB files
    }
  }
  try {
    for (const file of fs.readdirSync(/*turbopackIgnore: true*/ uploadsDir)) {
      const full = path.join(uploadsDir, path.basename(file));
      try {
        const st = fs.statSync(/*turbopackIgnore: true*/ full);
        if (st.isFile() && st.mtimeMs > latest) {
          latest = st.mtimeMs;
        }
      } catch {
        // Ignore unreadable file
      }
    }
  } catch {
    // Ignore missing uploads dir
  }
  return latest;
}

function formatBackupStamp(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return (
    `${date.getUTCFullYear()}${pad(date.getUTCMonth() + 1)}${pad(date.getUTCDate())}` +
    `-${pad(date.getUTCHours())}${pad(date.getUTCMinutes())}${pad(date.getUTCSeconds())}`
  );
}

export async function buildBackupZipBuffer(): Promise<Buffer> {
  const { dbPath, uploadsDir } = checkpointDatabase();
  const zip = new JSZip();

  if (fs.existsSync(dbPath)) {
    zip.file("notes.db", fs.readFileSync(dbPath));
  }

  if (fs.existsSync(uploadsDir)) {
    const uploadsFolder = zip.folder("uploads");
    for (const file of fs.readdirSync(uploadsDir)) {
      const safe = path.basename(file);
      const full = path.join(uploadsDir, safe);
      if (fs.statSync(full).isFile()) {
        uploadsFolder?.file(safe, fs.readFileSync(full), {
          compression: isAlreadyCompressedFile(safe) ? "STORE" : "DEFLATE",
        });
      }
    }
  }

  return zip.generateAsync({
    type: "nodebuffer",
    compression: "DEFLATE",
    compressionOptions: { level: 6 },
  });
}

export async function restoreFromZipBuffer(bytes: Buffer): Promise<WorkspaceData> {
  const tempDir = path.join(os.tmpdir(), `notes-restore-${crypto.randomUUID()}`);
  const tempDbPath = path.join(tempDir, "notes.db");
  const tempUploadsDir = path.join(tempDir, "uploads");

  try {
    fs.mkdirSync(tempUploadsDir, { recursive: true });
    const zip = await JSZip.loadAsync(bytes);

    const dbEntry = zip.file("notes.db");
    if (!dbEntry) {
      throw new Error("Backup archive does not contain notes.db.");
    }

    const dbBytes = await dbEntry.async("nodebuffer");
    fs.writeFileSync(tempDbPath, dbBytes);

    for (const [entryPath, zipEntry] of Object.entries(zip.files)) {
      if (zipEntry.dir) continue;
      if (!entryPath.startsWith("uploads/")) continue;
      const relName = entryPath.slice("uploads/".length);
      if (
        !relName ||
        relName.includes("/") ||
        relName.includes("\\") ||
        relName.includes("..")
      ) {
        continue;
      }
      const outFile = path.join(tempUploadsDir, path.basename(relName));
      fs.writeFileSync(outFile, await zipEntry.async("nodebuffer"));
    }

    return restoreDatabaseFiles(tempDbPath, tempUploadsDir);
  } finally {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
}

export function listAutoBackups(): AutoBackupItem[] {
  const dir = getBackupsDir();
  const entries = fs.readdirSync(dir);
  const items: AutoBackupItem[] = [];

  for (const name of entries) {
    if (!AUTO_BACKUP_NAME_RE.test(name)) continue;
    const fullPath = path.join(dir, name);
    try {
      const stat = fs.statSync(fullPath);
      if (!stat.isFile()) continue;
      items.push({
        filename: name,
        sizeBytes: stat.size,
        createdAt: stat.mtime.toISOString(),
      });
    } catch {
      // Ignore unreadable entries
    }
  }

  items.sort(
    (a, b) =>
      Date.parse(b.createdAt) - Date.parse(a.createdAt) ||
      b.filename.localeCompare(a.filename)
  );
  return items;
}

export async function createAutoBackup(): Promise<AutoBackupItem[]> {
  const dir = getBackupsDir();
  const buffer = await buildBackupZipBuffer();
  const stamp = formatBackupStamp(new Date());
  let candidate = `auto-${stamp}.zip`;
  let targetPath = path.join(dir, candidate);
  let suffix = 1;
  while (fs.existsSync(targetPath)) {
    candidate = `auto-${stamp}-${suffix}.zip`;
    targetPath = path.join(dir, candidate);
    suffix += 1;
  }
  fs.writeFileSync(targetPath, buffer);

  const all = listAutoBackups();
  for (const stale of all.slice(MAX_AUTO_BACKUPS)) {
    const stalePath = path.join(dir, stale.filename);
    try {
      if (fs.existsSync(stalePath)) {
        fs.unlinkSync(stalePath);
      }
    } catch {
      // Best-effort rotation
    }
  }

  return listAutoBackups();
}

export async function ensureAutoBackup(
  minIntervalMinutes = 60
): Promise<AutoBackupItem[]> {
  const existing = listAutoBackups();
  if (existing.length > 0) {
    const latestMs = Date.parse(existing[0].createdAt);
    if (
      Number.isFinite(latestMs) &&
      Date.now() - latestMs < minIntervalMinutes * 60_000
    ) {
      return existing;
    }
    const { dbPath, uploadsDir } = checkpointDatabase();
    const wsMtimeMs = getLatestWorkspaceMtimeMs(dbPath, uploadsDir);
    if (wsMtimeMs > 0 && wsMtimeMs <= latestMs) {
      return existing;
    }
  }
  return createAutoBackup();
}

export async function restoreAutoBackup(filename: string): Promise<WorkspaceData> {
  if (
    !AUTO_BACKUP_NAME_RE.test(filename) ||
    path.basename(filename) !== filename
  ) {
    throw new Error("Invalid automatic backup filename.");
  }
  const dir = getBackupsDir();
  const fullPath = path.join(dir, filename);
  if (!fs.existsSync(fullPath)) {
    throw new Error("Automatic backup file was not found.");
  }
  const bytes = fs.readFileSync(fullPath);
  return restoreFromZipBuffer(bytes);
}

export async function mergeFromZipBuffer(bytes: Buffer): Promise<SyncMergeStats> {
  const tempDir = path.join(os.tmpdir(), `notes-sync-${crypto.randomUUID()}`);
  const tempDbPath = path.join(tempDir, "notes.db");
  const tempUploadsDir = path.join(tempDir, "uploads");

  try {
    fs.mkdirSync(tempUploadsDir, { recursive: true });
    const zip = await JSZip.loadAsync(bytes);

    const dbEntry = zip.file("notes.db");
    if (!dbEntry) {
      throw new Error("Sync archive does not contain notes.db.");
    }

    const dbBytes = await dbEntry.async("nodebuffer");
    fs.writeFileSync(tempDbPath, dbBytes);

    for (const [entryPath, zipEntry] of Object.entries(zip.files)) {
      if (zipEntry.dir) continue;
      if (!entryPath.startsWith("uploads/")) continue;
      const relName = entryPath.slice("uploads/".length);
      if (
        !relName ||
        relName.includes("/") ||
        relName.includes("\\") ||
        relName.includes("..")
      ) {
        continue;
      }
      const outFile = path.join(tempUploadsDir, path.basename(relName));
      fs.writeFileSync(outFile, await zipEntry.async("nodebuffer"));
    }

    return mergeSyncDatabaseFiles(tempDbPath, tempUploadsDir);
  } finally {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
}
