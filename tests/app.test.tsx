import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '@/ui/App';
import { deleteStudioDatabase } from '@/services/database';
import { setPlatform } from '@/platform';
import type { PlatformAdapter } from '@/platform/types';

/** Helper: switch the editor to the mode requested by its action-bar radio. */
async function switchMode(name: 'Form only' | 'Fill on page'): Promise<void> {
  const radios = await screen.findAllByRole('radio', { name });
  await userEvent.click(radios[0]!);
}

/** Helper: type the patient name through the form workspace. */
async function fillPatientName(name: string): Promise<void> {
  await switchMode('Form only');
  const input = await screen.findByLabelText('Patient name', { selector: '#patient-name' });
  await userEvent.type(input, name);
}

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
    saveToArchive: vi.fn(async (_name: string, bytes: Uint8Array) => {
      exported.push(bytes);
      return { location: 'Archive' };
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
    expect(screen.queryByRole('searchbox')).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Search' }));
    expect(screen.getByRole('searchbox', { name: 'Search' })).toBeInTheDocument();
  });

  it('creates a report, saves it and lists the patient in the archive', async () => {
    render(<App />);
    await waitFor(() => expect(screen.getByText('No reports yet')).toBeInTheDocument());

    await userEvent.click(
      screen.getByRole('navigation', { name: 'primary' }).querySelector('button.primary')!,
    );

    expect(await screen.findByLabelText('Patient name')).toBeInTheDocument();
    expect(document.getElementById('field-lvef')).toBeNull();

    // The form workspace still holds every control it always had.
    await fillPatientName('Ahmad Ali');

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

    const prints = await screen.findAllByRole('button', { name: 'Print' });
    expect(prints).toHaveLength(2);
    for (const button of prints) expect(button).toBeDisabled();

    await fillPatientName('Sara');
    await waitFor(() =>
      screen.getAllByRole('button', { name: 'Print' }).forEach((button) => expect(button).toBeEnabled()),
    );
  });

  it('keeps save and export on one always-visible row, twice on the page', async () => {
    render(<App />);
    await waitFor(() => expect(screen.getByText('No reports yet')).toBeInTheDocument());
    await userEvent.click(
      screen.getByRole('navigation', { name: 'primary' }).querySelector('button.primary')!,
    );
    await screen.findByLabelText('Patient name');

    const toolbars = screen.getAllByRole('toolbar');
    expect(toolbars).toHaveLength(2);
    for (const toolbar of toolbars) {
      // One line: every action button lives in the same row element.
      expect(within(toolbar).getByRole('button', { name: 'Save' })).toBeInTheDocument();
      expect(within(toolbar).getByRole('button', { name: 'Print' })).toBeInTheDocument();
      expect(within(toolbar).getAllByRole('button', { name: /Export image/ })).toHaveLength(1);
    }
  });

  it('opens directly on the editable sheet and offers form editing', async () => {
    render(<App />);
    await waitFor(() => expect(screen.getByText('No reports yet')).toBeInTheDocument());
    await userEvent.click(
      screen.getByRole('navigation', { name: 'primary' }).querySelector('button.primary')!,
    );

    expect(screen.queryByRole('radio', { name: 'Page image' })).toBeNull();
    // No read-only preview inside the editing grid — the page itself is the
    // editor (a hidden painted copy exists only for the printer).
    expect(document.querySelector('.editor-grid [data-testid="sheet-image"]')).toBeNull();
    for (const radio of await screen.findAllByRole('radio', { name: 'Fill on page' }))
      expect(radio).toHaveAttribute('aria-checked', 'true');
    await waitFor(() => expect(screen.getAllByRole('separator')).toHaveLength(2));
    expect(screen.getByLabelText('Patient name', { selector: '.sheet-cell' })).toBeInTheDocument();
    // Still no side panel: editing happens on the page itself.
    expect(document.getElementById('field-lvef')).toBeNull();

    const name = screen.getByLabelText('Patient name', { selector: '.sheet-cell' });
    await userEvent.type(name, 'أحمد علي');
    await userEvent.type(screen.getByLabelText('Age'), '٥٤');
    // The referring physician is never pre-filled: it starts empty.
    const doctor = screen.getByLabelText('Referring physician');
    expect(doctor).toHaveValue('');
    await userEvent.clear(doctor);
    await userEvent.type(doctor, 'Dr Ali');
    const date = (screen.getByLabelText('Study date') as HTMLInputElement).value;
    await userEvent.click(screen.getByRole('button', { name: 'Settings' }));
    await userEvent.click(screen.getByText('Resume report'));
    expect(screen.getByLabelText('Study date')).toHaveValue(date);
    expect(screen.getByLabelText('Referring physician')).toHaveValue('Dr Ali');
    expect(screen.getByLabelText('Age')).toHaveValue('٥٤');
    // Form mode keeps the classic controls and drops every overlay control.
    await switchMode('Form only');
    await waitFor(() => expect(screen.queryAllByRole('separator')).toHaveLength(0));
    expect(document.getElementById('field-lvef')).toBeInTheDocument();
    expect(screen.getByLabelText('Patient name', { selector: '#patient-name' })).toHaveValue('أحمد علي');
  });

  it('preserves the complete Arabic patient name after editing another field and changing modes', async () => {
    render(<App />);
    await screen.findByText('No reports yet');
    await userEvent.click(screen.getByRole('navigation').querySelector('button.primary')!);
    const name = await screen.findByLabelText('Patient name');
    const full = 'حيدر كرار جاسم';
    await userEvent.type(name, 'حيدر كرار ');
    fireEvent.compositionStart(name);
    fireEvent.input(name, { target: { value: full }, isComposing: true });
    // Some Android keyboards commit the final composition into the input but
    // omit compositionend when focus moves to another field.
    await userEvent.click(screen.getByLabelText('Age'));
    expect(name).toHaveValue(full);
    expect(name).toHaveAttribute('autocorrect', 'off');
    await switchMode('Form only');
    expect(document.getElementById('patient-name')).toHaveValue(full);
    await switchMode('Fill on page');
    expect(screen.getByLabelText('Patient name')).toHaveValue(full);
  });
  it('deletes the selected Arabic ending including marks and keeps the change after switching modes', async () => {
    render(<App />);
    await screen.findByText('No reports yet');
    await userEvent.click(screen.getByRole('navigation').querySelector('button.primary')!);
    const field = (await screen.findByLabelText('Patient name')) as HTMLInputElement;
    fireEvent.change(field, { target: { value: 'حسن عليّ' } });
    field.setSelectionRange(4, 7, 'backward');
    fireEvent(
      field,
      new InputEvent('beforeinput', { inputType: 'deleteContentBackward', bubbles: true, cancelable: true }),
    );
    expect(field).toHaveValue('حسن ');
    expect(field.selectionStart).toBe(4);
    await switchMode('Form only');
    expect(document.getElementById('patient-name')).toHaveValue('حسن ');
  });
  it('shows live severity feedback while typing a measurement', async () => {
    render(<App />);
    await waitFor(() => expect(screen.getByText('No reports yet')).toBeInTheDocument());
    await userEvent.click(
      screen.getByRole('navigation', { name: 'primary' }).querySelector('button.primary')!,
    );

    // The worksheet lives in the form workspace; the default view is the page.
    await switchMode('Form only');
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
