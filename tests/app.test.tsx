import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '@/ui/App';
import { deleteStudioDatabase } from '@/services/database';
import { setPlatform } from '@/platform';
import type { PlatformAdapter } from '@/platform/types';

/** Helper: type the patient's name and age straight onto the printed sheet. */
async function fillPatientIdentity(name: string, age: string): Promise<void> {
  await userEvent.type(screen.getByLabelText('Patient name', { selector: '.sheet-cell' }), name);
  await userEvent.type(screen.getByLabelText('Age'), age);
}

/**
 * Whole-tree smoke test: mounts the real application exactly as `main.tsx` does.
 * This is the closest verification to launching the packaged app that the
 * sandbox supports (no browser/emulator is available here).
 */
function installPlatform(kind: 'browser' | 'desktop' = 'browser'): {
  exported: Uint8Array[];
  print: ReturnType<typeof vi.fn>;
} {
  const exported: Uint8Array[] = [];
  const print = vi.fn(async () => undefined);
  const platform: PlatformAdapter = {
    kind,
    saveExport: vi.fn(async (_name: string, bytes: Uint8Array) => {
      exported.push(bytes);
      return { location: 'Downloads' };
    }),
    saveBackup: vi.fn(async () => ({ location: 'Downloads' })),
    pickFile: vi.fn(async () => null),
    print,
  };
  setPlatform(platform);
  return { exported, print };
}

describe('App', () => {
  beforeEach(async () => {
    await deleteStudioDatabase();
    installPlatform();
  });

  afterEach(async () => {
    vi.restoreAllMocks();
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

  it('creates a report and lists the patient after print saves it', async () => {
    const { print } = installPlatform();
    render(<App />);
    await waitFor(() => expect(screen.getByText('No reports yet')).toBeInTheDocument());

    await userEvent.click(
      screen.getByRole('navigation', { name: 'primary' }).querySelector('button.primary')!,
    );

    // The page itself is the only editor — there is no form workspace.
    expect(screen.getByLabelText('Patient name', { selector: '.sheet-cell' })).toBeInTheDocument();
    expect(document.getElementById('patient-name')).toBeNull();
    expect(document.getElementById('field-lvef')).toBeNull();

    await fillPatientIdentity('Ahmad Ali', '54');

    // Printing saves automatically — there is no Save button anywhere.
    expect(screen.queryByRole('button', { name: 'Save' })).toBeNull();
    await userEvent.click(screen.getAllByRole('button', { name: 'Print' })[0]!);

    await waitFor(() => expect(screen.getByText('Report saved')).toBeInTheDocument());
    expect(print).toHaveBeenCalledOnce();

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

  it('alerts instead of printing until the patient name and age are written', async () => {
    const { print } = installPlatform();
    render(<App />);
    await waitFor(() => expect(screen.getByText('No reports yet')).toBeInTheDocument());
    await userEvent.click(
      screen.getByRole('navigation', { name: 'primary' }).querySelector('button.primary')!,
    );

    // The buttons stay pressable — pressing them early explains what is missing.
    const prints = await screen.findAllByRole('button', { name: 'Print' });
    expect(prints).toHaveLength(1);
    for (const button of prints) expect(button).toBeEnabled();
    await userEvent.click(prints[0]!);
    expect(await screen.findByRole('alertdialog')).toHaveTextContent('Enter the patient name and age first.');
    expect(print).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button', { name: 'OK' }));

    await userEvent.click(screen.getAllByRole('button', { name: /Export image/ })[0]!);
    expect(await screen.findByRole('alertdialog')).toBeInTheDocument();
    expect(print).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button', { name: 'OK' }));

    // A name alone is not enough — the age counts too.
    await userEvent.type(screen.getByLabelText('Patient name', { selector: '.sheet-cell' }), 'Sara');
    await userEvent.click(screen.getAllByRole('button', { name: 'Print' })[0]!);
    expect(await screen.findByRole('alertdialog')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'OK' }));
    expect(print).not.toHaveBeenCalled();

    await userEvent.type(screen.getByLabelText('Age'), '33');
    await userEvent.click(screen.getAllByRole('button', { name: 'Print' })[0]!);
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(print).toHaveBeenCalledOnce();
  });

  it('keeps print and export in the one merged top-bar toolbar', async () => {
    render(<App />);
    await waitFor(() => expect(screen.getByText('No reports yet')).toBeInTheDocument());
    await userEvent.click(
      screen.getByRole('navigation', { name: 'primary' }).querySelector('button.primary')!,
    );
    await screen.findByLabelText('Patient name', { selector: '.sheet-cell' });

    // The editor actions live in the top bar: exactly one toolbar, no second
    // row under the page.
    const toolbars = screen.getAllByRole('toolbar');
    expect(toolbars).toHaveLength(1);
    expect(toolbars[0]!.closest('.topbar')).not.toBeNull();
    const toolbar = within(toolbars[0]!);
    expect(toolbar.getByRole('button', { name: 'Print' })).toBeInTheDocument();
    expect(toolbar.getAllByRole('button', { name: /Export image/ })).toHaveLength(1);
    expect(toolbar.queryByRole('button', { name: 'Save' })).toBeNull();
    expect(toolbar.getByRole('button', { name: /Back/ })).toBeInTheDocument();
  });

  it('keeps stored and fresh reports editable after several reports have been saved', async () => {
    const { print } = installPlatform();
    render(<App />);
    await waitFor(() => expect(screen.getByText('No reports yet')).toBeInTheDocument());

    // First report: fill it and print (which saves it).
    await userEvent.click(
      screen.getByRole('navigation', { name: 'primary' }).querySelector('button.primary')!,
    );
    await fillPatientIdentity('First Patient', '40');
    await userEvent.click(screen.getAllByRole('button', { name: 'Print' })[0]!);
    await waitFor(() => expect(screen.getByText('Report saved')).toBeInTheDocument());
    expect(print).toHaveBeenCalledOnce();

    // Back to the archive, then reopen the stored report and keep editing it.
    await userEvent.click(screen.getAllByRole('button', { name: /Back/ })[0]!);
    const patientList = await screen.findByRole('complementary', { name: 'Patients' });
    expect(patientList).toBeInTheDocument();
    await userEvent.click(document.querySelector<HTMLButtonElement>('.study-main')!);
    const name = await screen.findByLabelText('Patient name', { selector: '.sheet-cell' });
    await userEvent.type(name, ' Jr');
    await waitFor(() => expect(name).toHaveValue('First Patient Jr'));

    const report = screen.getByLabelText('Report');
    report.append(document.createTextNode('Normal study.'));
    fireEvent.input(report);
    await waitFor(() => expect(report.textContent).toBe('Normal study.'));

    // A brand-new report in the same session stays editable too.
    await userEvent.click(
      screen.getByRole('navigation', { name: 'primary' }).querySelector('button.primary')!,
    );
    const fresh = await screen.findByLabelText('Patient name', { selector: '.sheet-cell' });
    await userEvent.type(fresh, 'Second Patient');
    await waitFor(() => expect(fresh).toHaveValue('Second Patient'));
  });

  it('on Windows writes the name in Arabic and folds every digit field to Latin', async () => {
    installPlatform('desktop');
    render(<App />);
    await waitFor(() => expect(screen.getByText('No reports yet')).toBeInTheDocument());
    await userEvent.click(
      screen.getByRole('navigation', { name: 'primary' }).querySelector('button.primary')!,
    );
    await screen.findByLabelText('Patient name', { selector: '.sheet-cell' });

    // The entry direction is fixed, not content-derived.
    expect(screen.getByLabelText('Patient name', { selector: '.sheet-cell' })).toHaveAttribute('dir', 'rtl');
    expect(screen.getByLabelText('Age')).toHaveAttribute('dir', 'ltr');
    expect(screen.getByLabelText('Report')).toHaveAttribute('dir', 'ltr');
    expect(screen.getByLabelText('Conclusion')).toHaveAttribute('dir', 'ltr');

    // Arabic-Indic digits are folded to Latin digits as they are typed.
    fireEvent.change(screen.getByLabelText('Age'), { target: { value: '٥٤' } });
    expect(screen.getByLabelText('Age')).toHaveValue('54');
    fireEvent.change(screen.getByLabelText('LVEF'), { target: { value: '٣٦' } });
    expect(screen.getByLabelText('LVEF')).toHaveValue('36');

    // And the conclusion answers from the fixed phrase list.
    const conclusion = screen.getByLabelText('Conclusion');
    fireEvent.focus(conclusion);
    conclusion.append(document.createTextNode('N'));
    fireEvent.input(conclusion);
    expect(screen.getByRole('listbox', { name: 'Word suggestions' })).toBeInTheDocument();
  });

  it('opens directly on the editable sheet with its fill-in fields', async () => {
    render(<App />);
    await waitFor(() => expect(screen.getByText('No reports yet')).toBeInTheDocument());
    await userEvent.click(
      screen.getByRole('navigation', { name: 'primary' }).querySelector('button.primary')!,
    );

    // No read-only preview inside the editing grid — the page itself is the
    // editor (a hidden painted copy exists only for the printer).
    expect(document.querySelector('.editor-grid [data-testid="sheet-image"]')).toBeNull();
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
  });

  it('preserves the complete Arabic patient name after editing another field', async () => {
    render(<App />);
    await screen.findByText('No reports yet');
    await userEvent.click(screen.getByRole('navigation').querySelector('button.primary')!);
    const name = await screen.findByLabelText('Patient name', { selector: '.sheet-cell' });
    const full = 'حيدر كرار جاسم';
    await userEvent.type(name, 'حيدر كرار ');
    fireEvent.compositionStart(name);
    fireEvent.input(name, { target: { value: full }, isComposing: true });
    // Some Android keyboards commit the final composition into the input but
    // omit compositionend when focus moves to another field.
    await userEvent.click(screen.getByLabelText('Age'));
    expect(name).toHaveValue(full);
    expect(name).toHaveAttribute('autocorrect', 'off');
    // The same input keeps the name across a view switch and back.
    await userEvent.click(screen.getByRole('button', { name: 'Settings' }));
    await userEvent.click(screen.getByText('Resume report'));
    expect(screen.getByLabelText('Patient name', { selector: '.sheet-cell' })).toHaveValue(full);
  });

  it('deletes the selected Arabic ending including marks on desktop', async () => {
    // The interception is a Windows-shell behaviour: it must stay off on
    // Android, where the IME misreports selections around compositions.
    installPlatform('desktop');
    render(<App />);
    await screen.findByText('No reports yet');
    await userEvent.click(screen.getByRole('navigation').querySelector('button.primary')!);
    const field = (await screen.findByLabelText('Patient name', {
      selector: '.sheet-cell',
    })) as HTMLInputElement;
    fireEvent.change(field, { target: { value: 'حسن عليّ' } });
    field.setSelectionRange(4, 7, 'backward');
    fireEvent(
      field,
      new InputEvent('beforeinput', { inputType: 'deleteContentBackward', bubbles: true, cancelable: true }),
    );
    expect(field).toHaveValue('حسن ');
    expect(field.selectionStart).toBe(4);
  });

  it('outside desktop leaves Arabic selection deletes to the keyboard', async () => {
    render(<App />);
    await screen.findByText('No reports yet');
    await userEvent.click(screen.getByRole('navigation').querySelector('button.primary')!);
    const field = (await screen.findByLabelText('Patient name', {
      selector: '.sheet-cell',
    })) as HTMLInputElement;
    fireEvent.change(field, { target: { value: 'حسن عليّ' } });
    field.setSelectionRange(4, 7, 'backward');
    fireEvent(
      field,
      new InputEvent('beforeinput', { inputType: 'deleteContentBackward', bubbles: true, cancelable: true }),
    );
    // Not intercepted: the Android keyboard owns the deletion.
    expect(field).toHaveValue('حسن عليّ');
  });
});
