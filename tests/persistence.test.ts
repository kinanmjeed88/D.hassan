import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ReportRepository, SettingsRepository, deleteStudioDatabase } from '@/services/database';
import { createEmptyReport, withFilterFindings } from '@/core/report';
import { normaliseSettings, DEFAULT_SETTINGS, settingsToRecord } from '@/core/settings';

describe('ReportRepository', () => {
  beforeEach(async () => {
    await deleteStudioDatabase();
  });

  afterEach(async () => {
    await deleteStudioDatabase();
  });

  it('stores, reads and counts reports', async () => {
    const repo = new ReportRepository();
    const report = withFilterFindings(createEmptyReport(new Date('2026-01-01T00:00:00Z')), 'adult-general');
    await repo.saveReport(report);

    expect(await repo.count()).toBe(1);
    const fetched = await repo.getReport(report.id);
    expect(fetched?.id).toBe(report.id);
    expect(await repo.listReports()).toHaveLength(1);
  });

  it('stamps updatedAt on save', async () => {
    const repo = new ReportRepository();
    const report = {
      ...createEmptyReport(new Date('2026-01-01T00:00:00Z')),
      updatedAt: '2020-01-01T00:00:00.000Z',
    };
    const saved = await repo.saveReport(report);
    expect(saved.updatedAt).not.toBe('2020-01-01T00:00:00.000Z');
    expect(Date.parse(saved.updatedAt)).toBeGreaterThan(Date.parse('2020-01-01T00:00:00.000Z'));
  });

  it('updates an existing report in place (no duplicates)', async () => {
    const repo = new ReportRepository();
    const report = createEmptyReport();
    await repo.saveReport(report);
    await repo.saveReport({ ...report, conclusion: 'Updated' });
    const all = await repo.listReports();
    expect(all).toHaveLength(1);
    expect(all[0]!.conclusion).toBe('Updated');
  });

  it('bulk-saves for restore operations', async () => {
    const repo = new ReportRepository();
    const reports = Array.from({ length: 25 }, () => createEmptyReport());
    expect(await repo.saveMany(reports)).toBe(25);
    expect(await repo.count()).toBe(25);
  });

  it('deletes by id and tolerates missing ids', async () => {
    const repo = new ReportRepository();
    const report = createEmptyReport();
    await repo.saveReport(report);
    await repo.deleteReport(report.id);
    await expect(repo.deleteReport('does-not-exist')).resolves.toBeUndefined();
    expect(await repo.count()).toBe(0);
  });

  it('returns null for an unknown id', async () => {
    expect(await new ReportRepository().getReport('nope')).toBeNull();
  });

  it('survives a database reopen (data is durable)', async () => {
    const report = { ...createEmptyReport(), conclusion: 'Durable' };
    await new ReportRepository().saveReport(report);
    // A fresh repository instance opens the same database.
    const reopened = await new ReportRepository().listReports();
    expect(reopened[0]!.conclusion).toBe('Durable');
  });
});

describe('SettingsRepository', () => {
  beforeEach(async () => {
    await deleteStudioDatabase();
  });

  afterEach(async () => {
    await deleteStudioDatabase();
  });

  it('persists individual and bulk settings', async () => {
    const repo = new SettingsRepository();
    await repo.set('language', 'ar');
    await repo.setMany({ imageScale: 4, imageFormat: 'jpg' });
    expect(await repo.getAll()).toEqual({ language: 'ar', imageScale: 4, imageFormat: 'jpg' });
  });

  it('starts empty', async () => {
    expect(await new SettingsRepository().getAll()).toEqual({});
  });
});

describe('normaliseSettings', () => {
  it('falls back to defaults for junk input', () => {
    expect(normaliseSettings(null)).toEqual(DEFAULT_SETTINGS);
    expect(normaliseSettings('nope')).toEqual(DEFAULT_SETTINGS);
    expect(normaliseSettings({ language: 'fr' }).language).toBe('en');
  });

  it('clamps the export scale into range', () => {
    expect(normaliseSettings({ imageScale: 99 }).imageScale).toBe(4);
    expect(normaliseSettings({ imageScale: 0 }).imageScale).toBe(1);
    expect(normaliseSettings({ imageScale: '2.5' }).imageScale).toBe(2.5);
    expect(normaliseSettings({ imageScale: 'abc' }).imageScale).toBe(DEFAULT_SETTINGS.imageScale);
  });

  it('drops unknown keys and coerces booleans strictly', () => {
    const settings = normaliseSettings({ language: 'ar', evil: true, autoSaveOnExport: 'yes' });
    expect(settings.language).toBe('ar');
    expect(settings.autoSaveOnExport).toBe(true);
    expect(Object.keys(settings)).not.toContain('evil');
  });

  it('round-trips through settingsToRecord', () => {
    const settings = normaliseSettings({ language: 'ar', imageScale: 2 });
    expect(normaliseSettings(settingsToRecord(settings))).toEqual(settings);
  });
});
