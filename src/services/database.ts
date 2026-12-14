import { openDB, deleteDB, type DBSchema, type IDBPDatabase } from 'idb';
import { parseReport, type EchoReport } from '@/core/report';

export const DATABASE_NAME = 'echo-report-studio';
export const DATABASE_VERSION = 1;

export interface SettingRecord {
  key: string;
  value: unknown;
}

interface StudioSchema extends DBSchema {
  reports: {
    key: string;
    value: EchoReport;
    indexes: {
      'by-study-date': string;
      'by-patient': string;
      'by-updated': string;
    };
  };
  settings: {
    key: string;
    value: SettingRecord;
  };
}

export type StudioDatabase = IDBPDatabase<StudioSchema>;

let databasePromise: Promise<StudioDatabase> | null = null;

export function openStudioDatabase(): Promise<StudioDatabase> {
  databasePromise ??= openDB<StudioSchema>(DATABASE_NAME, DATABASE_VERSION, {
    upgrade(database) {
      if (!database.objectStoreNames.contains('reports')) {
        const store = database.createObjectStore('reports', { keyPath: 'id' });
        store.createIndex('by-study-date', 'patient.studyDate');
        // Patient grouping is name-based; the index keeps the sorted listing fast
        // even with thousands of studies.
        store.createIndex('by-patient', 'patient.name');
        store.createIndex('by-updated', 'updatedAt');
      }
      if (!database.objectStoreNames.contains('settings')) {
        database.createObjectStore('settings', { keyPath: 'key' });
      }
    },
  });
  return databasePromise;
}

/** Test helper — closes the cached connection so a fresh database can be opened. */
export async function resetDatabaseConnection(): Promise<void> {
  if (databasePromise) {
    const db = await databasePromise.catch(() => null);
    db?.close();
    databasePromise = null;
  }
}

export async function deleteStudioDatabase(): Promise<void> {
  await resetDatabaseConnection();
  await deleteDB(DATABASE_NAME);
}

export class ReportRepository {
  constructor(private readonly db: () => Promise<StudioDatabase> = openStudioDatabase) {}

  async listReports(): Promise<EchoReport[]> {
    const db = await this.db();
    const rows = await db.getAll('reports');
    // Re-validate on read: a record written by an older build (or a partially
    // corrupt one) must never reach the UI as `undefined` fields.
    return rows.map((row) => parseReport(row)).filter((row): row is EchoReport => row !== null);
  }

  async getReport(id: string): Promise<EchoReport | null> {
    const db = await this.db();
    const row = await db.get('reports', id);
    return row ? parseReport(row) : null;
  }

  async saveReport(report: EchoReport): Promise<EchoReport> {
    const db = await this.db();
    const persisted: EchoReport = { ...report, updatedAt: new Date().toISOString() };
    await db.put('reports', persisted);
    return persisted;
  }

  async saveMany(reports: readonly EchoReport[]): Promise<number> {
    const db = await this.db();
    const tx = db.transaction('reports', 'readwrite');
    const now = new Date().toISOString();
    await Promise.all([...reports.map((report) => tx.store.put({ ...report, updatedAt: now })), tx.done]);
    return reports.length;
  }

  async deleteReport(id: string): Promise<void> {
    const db = await this.db();
    await db.delete('reports', id);
  }

  async count(): Promise<number> {
    const db = await this.db();
    return db.count('reports');
  }
}

export class SettingsRepository {
  constructor(private readonly db: () => Promise<StudioDatabase> = openStudioDatabase) {}

  async getAll(): Promise<Record<string, unknown>> {
    const db = await this.db();
    const rows = await db.getAll('settings');
    return Object.fromEntries(rows.map((row) => [row.key, row.value]));
  }

  async set(key: string, value: unknown): Promise<void> {
    const db = await this.db();
    await db.put('settings', { key, value });
  }

  async setMany(values: Record<string, unknown>): Promise<void> {
    const db = await this.db();
    const tx = db.transaction('settings', 'readwrite');
    await Promise.all([
      ...Object.entries(values).map(([key, value]) => tx.store.put({ key, value })),
      tx.done,
    ]);
  }
}
