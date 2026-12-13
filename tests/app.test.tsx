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
    const nameInput = await screen.findByLabelText('Patient name', { selector: '#patient-name' });
    await userEvent.type(nameInput, 'Ahmad Ali');

    expect(screen.getByRole('radio', { name: /Adult general/i })).toHaveAttribute('aria-checked', 'true');
    expect(document.getElementById('field-lvef')).toBeInTheDocument();

    // Two copies of the action bar (top + end of page) intentionally exist.
    await userEvent.click(screen.getAllByRole('button', { name: 'Save' })[0]!);

    await waitFor(() => expect(screen.getByText('Report saved')).toBeInTheDocument());

    await userEvent.click(screen.getAllByRole('button', { name: /Back/ })[0]!);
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

    const exportWords = await screen.findAllByRole('button', { name: 'Export Word' });
    expect(exportWords).toHaveLength(2);
    for (const button of exportWords) expect(button).toBeDisabled();

    await userEvent.type(screen.getByLabelText('Patient name', { selector: '#patient-name' }), 'Sara');
    await waitFor(() =>
      screen
        .getAllByRole('button', { name: 'Export Word' })
        .forEach((button) => expect(button).toBeEnabled()),
    );
  });

  it('keeps save and export on one always-visible row, twice on the page', async () => {
    render(<App />);
    await waitFor(() => expect(screen.getByText('No reports yet')).toBeInTheDocument());
    await userEvent.click(
      screen.getByRole('navigation', { name: 'primary' }).querySelector('button.primary')!,
    );
    await screen.findByLabelText('Patient name', { selector: '#patient-name' });

    const toolbars = screen.getAllByRole('toolbar');
    expect(toolbars).toHaveLength(2);
    for (const toolbar of toolbars) {
      // One line: every action button lives in the same row element.
      expect(within(toolbar).getByRole('button', { name: 'Save' })).toBeInTheDocument();
      expect(within(toolbar).getByRole('button', { name: 'Export Word' })).toBeInTheDocument();
      expect(within(toolbar).getAllByRole('button', { name: /Export image/ })).toHaveLength(1);
    }
  });

  it('switches between filling the page and the plain form', async () => {
    render(<App />);
    await waitFor(() => expect(screen.getByText('No reports yet')).toBeInTheDocument());
    await userEvent.click(
      screen.getByRole('navigation', { name: 'primary' }).querySelector('button.primary')!,
    );

    // Sheet mode is the default: the printed page is editable in place.
    const sheetModes = await screen.findAllByRole('radio', { name: 'Fill on page' });
    expect(sheetModes).toHaveLength(2);
    for (const radio of sheetModes) expect(radio).toHaveAttribute('aria-checked', 'true');
    expect(screen.getAllByRole('separator')).toHaveLength(2);

    // Form mode keeps the classic controls and drops every overlay control.
    await userEvent.click(screen.getAllByRole('radio', { name: 'Form only' })[0]!);
    await waitFor(() => expect(screen.queryAllByRole('separator')).toHaveLength(0));
    expect(document.getElementById('field-lvef')).toBeInTheDocument();
    expect(screen.getByLabelText('Patient name', { selector: '#patient-name' })).toBeInTheDocument();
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
