import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '@/ui/App';
import { deleteStudioDatabase } from '@/services/database';
import { setPlatform } from '@/platform';
import type { PlatformAdapter } from '@/platform/types';

/**
 * Whole-tree smoke test: mounts the real application exactly as `main.tsx` does.
 * This is the closest verification to launching the packaged app that the
 * sandbox supports (no browser/emulator is available here).
 */
function installPlatform(): { exported: Uint8Array[] } {
  const exported: Uint8Array[] = [];
  const platform: PlatformAdapter = {
    kind: 'browser',
    saveExport: vi.fn(async (_name: string, bytes: Uint8Array) => {
      exported.push(bytes);
      return { location: 'Downloads' };
    }),
    saveBackup: vi.fn(async () => ({ location: 'Downloads' })),
    pickFile: vi.fn(async () => null),
  };
  setPlatform(platform);
  return { exported };
}

describe('App', () => {
  beforeEach(async () => {
    await deleteStudioDatabase();
    installPlatform();
  });

  afterEach(async () => {
    setPlatform(null);
    await deleteStudioDatabase();
  });

  it('mounts and shows the empty archive with a call to action', async () => {
    render(<App />);
    await waitFor(() => expect(screen.getByText('No reports yet')).toBeInTheDocument());
    // Both the top navigation and the empty state offer the action.
    expect(screen.getAllByRole('button', { name: 'New report' }).length).toBeGreaterThanOrEqual(1);
    expect(screen.getByRole('navigation', { name: 'primary' })).toBeInTheDocument();
    expect(screen.getByRole('searchbox', { name: 'Search' })).toBeInTheDocument();
  });

  it('creates a report, saves it and lists the patient in the archive', async () => {
    render(<App />);
    await waitFor(() => expect(screen.getByText('No reports yet')).toBeInTheDocument());

    await userEvent.click(
      screen.getByRole('navigation', { name: 'primary' }).querySelector('button.primary')!,
    );

    // Editor is up: patient form + filter presets + parameter inputs.
    const nameInput = await screen.findByLabelText('Patient name');
    await userEvent.type(nameInput, 'Ahmad Ali');

    expect(screen.getByRole('radio', { name: /Adult general/i })).toHaveAttribute('aria-checked', 'true');
    expect(document.getElementById('field-lvef')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() => expect(screen.getByText('Report saved')).toBeInTheDocument());

    await userEvent.click(screen.getByRole('button', { name: /Back/ }));
    const patientList = await screen.findByRole('complementary', { name: 'Patients' });
    await waitFor(() =>
      expect(within(patientList).getByRole('button', { name: /Ahmad Ali/ })).toBeInTheDocument(),
    );
  });

  it('switches the UI to Arabic and flips the document direction', async () => {
    render(<App />);
    await waitFor(() => expect(screen.getByText('No reports yet')).toBeInTheDocument());

    await userEvent.click(screen.getByRole('button', { name: 'Settings' }));
    await userEvent.click(screen.getByRole('radio', { name: 'العربية' }));

    await waitFor(() => expect(document.documentElement.dir).toBe('rtl'));
    expect(document.documentElement.lang).toBe('ar');
    expect(screen.getByRole('button', { name: 'تقرير جديد' })).toBeInTheDocument();
  });

  it('protects the export buttons until a patient name is entered', async () => {
    render(<App />);
    await waitFor(() => expect(screen.getByText('No reports yet')).toBeInTheDocument());
    await userEvent.click(
      screen.getByRole('navigation', { name: 'primary' }).querySelector('button.primary')!,
    );

    const exportWord = await screen.findByRole('button', { name: 'Export Word' });
    expect(exportWord).toBeDisabled();

    await userEvent.type(screen.getByLabelText('Patient name'), 'Sara');
    await waitFor(() => expect(exportWord).toBeEnabled());
  });

  it('shows live severity feedback while typing a measurement', async () => {
    render(<App />);
    await waitFor(() => expect(screen.getByText('No reports yet')).toBeInTheDocument());
    await userEvent.click(
      screen.getByRole('navigation', { name: 'primary' }).querySelector('button.primary')!,
    );

    // The label element also carries the reference-range text, so the input is
    // addressed through its stable id.
    await screen.findByRole('heading', { name: /Right heart/i });
    const input = document.getElementById('field-pasp')!;
    expect(input).toBeInTheDocument();
    await userEvent.type(input, '70');

    // The badge appears both in the worksheet and in the side-by-side preview.
    await waitFor(() => expect(screen.getAllByText('Severely abnormal').length).toBeGreaterThan(0));
    expect(input).toHaveAttribute('aria-invalid', 'true');
  });
});
