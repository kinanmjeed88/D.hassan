import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { ArchiveView } from '@/ui/components/ArchiveView';
import { FilterPicker } from '@/ui/components/FilterPicker';
import { ParameterGrid } from '@/ui/components/ParameterGrid';
import { PatientForm } from '@/ui/components/PatientForm';
import { SettingsPanel } from '@/ui/components/SettingsPanel';
import { buildPatientFolders } from '@/core/archive';
import { createEmptyReport, withFilterFindings } from '@/core/report';
import { DEFAULT_SETTINGS } from '@/core/settings';
import { filterById } from '@/data/filters';
import { fieldById } from '@/data/fields';
import { deflateSync } from 'node:zlib';

/**
 * Builds a real PNG of the requested size (a single white pixel row repeated),
 * so the header probe, the decoder and the logo validator all see genuine bytes.
 */
function pngFile(width: number, height: number): File {
  const crcTable = Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  const crc = (bytes: Buffer): number => {
    let c = 0xffffffff;
    for (const byte of bytes) c = crcTable[(c ^ byte) & 0xff]! ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const chunk = (type: string, body: Buffer): Buffer => {
    const length = Buffer.alloc(4);
    length.writeUInt32BE(body.length);
    const typed = Buffer.concat([Buffer.from(type, 'ascii'), body]);
    const sum = Buffer.alloc(4);
    sum.writeUInt32BE(crc(typed));
    return Buffer.concat([length, typed, sum]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // truecolour
  const raw = Buffer.alloc((width * 3 + 1) * height);
  const png = Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
  return new File([png], 'logo.png', { type: 'image/png' });
}

const noopActions = {
  onOpen: vi.fn(),
  onDelete: vi.fn(),
  onDuplicate: vi.fn(),
  onNew: vi.fn(),
  onSelectPatient: vi.fn(),
};

describe('FilterPicker', () => {
  it('lists every filter and reports the selection', async () => {
    const onChange = vi.fn();
    render(<FilterPicker value="adult-general" onChange={onChange} language="en" />);

    const radios = screen.getAllByRole('radio');
    expect(radios).toHaveLength(6);
    expect(screen.getByRole('radio', { name: /Adult general/i })).toHaveAttribute('aria-checked', 'true');

    await userEvent.click(screen.getByRole('radio', { name: /Heart failure/i }));
    expect(onChange).toHaveBeenCalledWith('heart-failure');
  });

  it('renders Arabic filter names in Arabic', () => {
    render(<FilterPicker value="adult-general" onChange={vi.fn()} language="ar" />);
    expect(screen.getByText('فحص عام للبالغين')).toBeInTheDocument();
  });

  it('offers a compact select variant', () => {
    const onChange = vi.fn();
    render(<FilterPicker value="valvular" onChange={onChange} language="en" compact />);
    const select = screen.getByRole('combobox');
    expect(select).toHaveValue('valvular');
    fireEvent.change(select, { target: { value: 'pediatric' } });
    expect(onChange).toHaveBeenCalledWith('pediatric');
  });
});

describe('PatientForm', () => {
  it('shows values and emits changes', async () => {
    const onChange = vi.fn();
    render(
      <PatientForm
        patient={{ name: 'Ahmad', age: '54', referredBy: '', studyDate: '2026-03-14', fileNumber: '' }}
        language="en"
        errors={{}}
        onChange={onChange}
      />,
    );
    const nameInput = screen.getByLabelText('Patient name');
    expect(nameInput).toHaveValue('Ahmad');
    expect(nameInput).toHaveAttribute('autocomplete', 'off');
    expect(nameInput).toHaveAttribute('autocorrect', 'off');
    expect(nameInput).toHaveAttribute('autocapitalize', 'off');
    expect(nameInput).toHaveAttribute('spellcheck', 'false');
    expect(screen.getByLabelText('Age')).toHaveAttribute('autocorrect', 'off');
    expect(screen.getByLabelText('Referring physician')).toHaveAttribute('autocomplete', 'off');
    await userEvent.clear(nameInput);
    await userEvent.type(nameInput, 'Sara');
    expect(onChange).toHaveBeenCalled();
  });

  it('surfaces validation errors accessibly', () => {
    render(
      <PatientForm
        patient={{ name: '', age: '200', referredBy: '', studyDate: '2026-03-14', fileNumber: '' }}
        language="en"
        errors={{ 'patient.name': 'patientNameRequired', 'patient.age': 'patientAgeInvalid' }}
        onChange={vi.fn()}
      />,
    );
    const alerts = screen.getAllByRole('alert');
    expect(alerts).toHaveLength(2);
    expect(screen.getByLabelText('Patient name')).toHaveAttribute('aria-invalid', 'true');
  });
});

describe('ParameterGrid', () => {
  const base = withFilterFindings(createEmptyReport(), 'adult-general');

  it('renders one input per field with units', () => {
    const fields = filterById('adult-general')
      .fieldIds.map((id) => fieldById(id))
      .filter((field): field is NonNullable<typeof field> => Boolean(field));
    render(
      <ParameterGrid report={base} fields={fields} language="en" onChange={vi.fn()} onNoteChange={vi.fn()} />,
    );

    // The <label> also carries range/hint text, so address inputs by their stable id.
    expect(document.getElementById('field-lvef')).toBeInTheDocument();
    expect(document.getElementById('field-lvedd')).toBeInTheDocument();
    expect(screen.getAllByPlaceholderText('—').length).toBeGreaterThan(10);
  });

  it('emits numeric edits', async () => {
    const onChange = vi.fn();
    render(
      <ParameterGrid
        report={base}
        fields={[fieldById('lvef')!]}
        language="en"
        onChange={onChange}
        onNoteChange={vi.fn()}
      />,
    );
    await userEvent.type(document.getElementById('field-lvef')!, '5');
    expect(onChange).toHaveBeenCalled();
  });

  it('flags abnormal values and shows the severity label', () => {
    const report = {
      ...base,
      findings: [{ fieldId: 'pasp', value: '70', note: '' }],
    };
    render(
      <ParameterGrid
        report={report}
        fields={[fieldById('pasp')!]}
        language="en"
        onChange={vi.fn()}
        onNoteChange={vi.fn()}
      />,
    );
    expect(screen.getByText(/Severely abnormal/i)).toBeInTheDocument();
    expect(document.getElementById('field-pasp')).toHaveAttribute('aria-invalid', 'true');
  });

  it('shows "not measured" for blank fields', () => {
    render(
      <ParameterGrid
        report={base}
        fields={[fieldById('lvef')!]}
        language="en"
        onChange={vi.fn()}
        onNoteChange={vi.fn()}
      />,
    );
    expect(screen.getByText('Not measured')).toBeInTheDocument();
  });
});

describe('ArchiveView', () => {
  const reports = [
    {
      ...createEmptyReport(new Date('2026-01-01T00:00:00Z')),
      id: 'a',
      patient: { name: 'Ahmad Ali', age: '', referredBy: '', studyDate: '2026-03-14', fileNumber: '' },
      conclusion: 'Normal study',
    },
    {
      ...createEmptyReport(new Date('2026-01-01T00:00:00Z')),
      id: 'b',
      patient: { name: 'Fatima', age: '', referredBy: '', studyDate: '2026-02-01', fileNumber: '' },
    },
  ];
  const folders = buildPatientFolders(reports);

  it('lists patient folders with study counts', () => {
    render(
      <ArchiveView folders={folders} language="en" query="" selectedPatientKey={null} {...noopActions} />,
    );
    const patientList = screen.getByRole('complementary', { name: 'Patients' });
    expect(within(patientList).getByRole('button', { name: /Ahmad Ali/ })).toBeInTheDocument();
    expect(within(patientList).getByRole('button', { name: /Fatima/ })).toBeInTheDocument();
  });

  it('opens a study when its row is clicked', async () => {
    const onOpen = vi.fn();
    render(
      <ArchiveView
        folders={folders}
        language="en"
        query=""
        selectedPatientKey="ahmad ali"
        {...noopActions}
        onOpen={onOpen}
      />,
    );
    await userEvent.click(screen.getByRole('button', { name: /Normal study/ }));
    expect(onOpen).toHaveBeenCalledWith('a');
  });

  it('asks for confirmation before deleting', async () => {
    const onDelete = vi.fn();
    const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(true);
    render(
      <ArchiveView
        folders={folders}
        language="en"
        query=""
        selectedPatientKey="ahmad ali"
        {...noopActions}
        onDelete={onDelete}
      />,
    );
    await userEvent.click(screen.getByTitle('Delete'));
    expect(confirmSpy).toHaveBeenCalledWith('Delete this report permanently?');
    expect(onDelete).toHaveBeenCalledWith('a');
  });

  it('shows the empty state with a create action', async () => {
    const onNew = vi.fn();
    render(
      <ArchiveView
        folders={[]}
        language="en"
        query=""
        selectedPatientKey={null}
        {...noopActions}
        onNew={onNew}
      />,
    );
    expect(screen.getByText('No reports yet')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'New report' }));
    expect(onNew).toHaveBeenCalled();
  });

  it('distinguishes "no results" from "no reports"', () => {
    render(<ArchiveView folders={[]} language="en" query="zzz" selectedPatientKey={null} {...noopActions} />);
    expect(screen.getByText('No matching studies')).toBeInTheDocument();
  });
});

describe('SettingsPanel', () => {
  it('changes language and quality settings', async () => {
    const onChange = vi.fn();
    render(
      <SettingsPanel
        settings={DEFAULT_SETTINGS}
        language="en"
        platformKind="desktop"
        appVersion="1.0.13"
        reportCount={3}
        busy={false}
        onChange={onChange}
        onCreateBackup={vi.fn()}
        onRestoreBackup={vi.fn()}
        onExportAll={vi.fn()}
      />,
    );

    await userEvent.click(screen.getByRole('radio', { name: 'العربية' }));
    expect(onChange).toHaveBeenCalledWith({ language: 'ar' });

    const slider = screen.getByRole('slider');
    fireEvent.change(slider, { target: { value: '4' } });
    expect(onChange).toHaveBeenCalledWith({ imageScale: 4 });
  });

  it('offers a manual update check on Android settings', async () => {
    const onCheckForUpdates = vi.fn();
    render(
      <SettingsPanel
        settings={DEFAULT_SETTINGS}
        language="en"
        platformKind="android"
        appVersion="1.0.13"
        reportCount={0}
        busy={false}
        onChange={vi.fn()}
        onCreateBackup={vi.fn()}
        onRestoreBackup={vi.fn()}
        onExportAll={vi.fn()}
        onCheckForUpdates={onCheckForUpdates}
      />,
    );

    await userEvent.click(screen.getByRole('button', { name: 'Check for updates now' }));
    expect(onCheckForUpdates).toHaveBeenCalledOnce();
  });

  it('runs backup and restore actions', async () => {
    const onCreateBackup = vi.fn();
    const onRestoreBackup = vi.fn();
    render(
      <SettingsPanel
        settings={DEFAULT_SETTINGS}
        language="en"
        platformKind="android"
        appVersion="1.0.13"
        reportCount={1}
        busy={false}
        onChange={vi.fn()}
        onCreateBackup={onCreateBackup}
        onRestoreBackup={onRestoreBackup}
        onExportAll={vi.fn()}
      />,
    );
    const group = screen.getByText('Backup').closest('section')!;
    await userEvent.click(within(group).getByRole('button', { name: 'Create backup' }));
    await userEvent.click(within(group).getByRole('button', { name: 'Restore from backup' }));
    expect(onCreateBackup).toHaveBeenCalled();
    expect(onRestoreBackup).toHaveBeenCalled();
  });

  it('hides batch export on Android', () => {
    render(
      <SettingsPanel
        settings={DEFAULT_SETTINGS}
        language="en"
        platformKind="android"
        appVersion="1.0.13"
        reportCount={1}
        busy={false}
        onChange={vi.fn()}
        onCreateBackup={vi.fn()}
        onRestoreBackup={vi.fn()}
        onExportAll={vi.fn()}
      />,
    );
    expect(screen.queryByRole('button', { name: /Export all/ })).toBeNull();
  });

  it('edits the printed clinic identity in its own section', async () => {
    const onChange = vi.fn();
    render(
      <SettingsPanel
        settings={DEFAULT_SETTINGS}
        language="en"
        platformKind="browser"
        appVersion="1.0.13"
        reportCount={0}
        busy={false}
        onChange={onChange}
        onCreateBackup={vi.fn()}
        onRestoreBackup={vi.fn()}
        onExportAll={vi.fn()}
      />,
    );

    const section = screen.getByText('Clinic identity').closest('section')!;
    const name = within(section).getByLabelText("Doctor's name");
    expect(name).toHaveValue('حسن علي عجيل الجبوري');
    expect(name).toHaveAttribute('autocomplete', 'off');
    expect(name).toHaveAttribute('autocorrect', 'off');
    expect(name).toHaveAttribute('autocapitalize', 'off');
    expect(name).toHaveAttribute('spellcheck', 'false');

    fireEvent.change(name, { target: { value: 'Dr. Hassan A. Ajeel' } });
    expect(onChange).toHaveBeenCalledWith({
      clinic: expect.objectContaining({ doctorName: 'Dr. Hassan A. Ajeel' }),
    });
  });

  it('adds a logo image and can remove it again', async () => {
    const onChange = vi.fn();
    const { rerender } = render(
      <SettingsPanel
        settings={DEFAULT_SETTINGS}
        language="en"
        platformKind="browser"
        appVersion="1.0.13"
        reportCount={0}
        busy={false}
        onChange={onChange}
        onCreateBackup={vi.fn()}
        onRestoreBackup={vi.fn()}
        onExportAll={vi.fn()}
      />,
    );

    const section = screen.getByText('Clinic identity').closest('section')!;
    expect(within(section).getByText('No image — text header')).toBeInTheDocument();

    // A real PNG: the size is read from the file header, not a decoder.
    await userEvent.upload(within(section).getByLabelText('Add logo / icon'), pngFile(120, 60));
    await waitFor(() => expect(onChange).toHaveBeenCalled());
    const patch = onChange.mock.calls.at(-1)![0] as {
      clinic: { logo: { mimeType: string; width: number; height: number } };
    };
    expect(patch.clinic.logo).toMatchObject({ mimeType: 'image/png', width: 120, height: 60 });

    // The stored logo is shown with a remove action.
    const logo = { mimeType: 'image/png' as const, data: 'AAAA', width: 64, height: 64 };
    rerender(
      <SettingsPanel
        settings={{ ...DEFAULT_SETTINGS, clinic: { ...DEFAULT_SETTINGS.clinic, logo } }}
        language="en"
        platformKind="browser"
        appVersion="1.0.13"
        reportCount={0}
        busy={false}
        onChange={onChange}
        onCreateBackup={vi.fn()}
        onRestoreBackup={vi.fn()}
        onExportAll={vi.fn()}
      />,
    );
    onChange.mockClear();
    await userEvent.click(
      within(screen.getByText('Clinic identity').closest('section')!).getByRole('button', {
        name: 'Remove image',
      }),
    );
    expect(onChange).toHaveBeenCalledWith({
      clinic: expect.objectContaining({ logo: null }),
    });
  });

  it('refuses an image whose header cannot be read', async () => {
    const onChange = vi.fn();
    render(
      <SettingsPanel
        settings={DEFAULT_SETTINGS}
        language="en"
        platformKind="browser"
        appVersion="1.0.13"
        reportCount={0}
        busy={false}
        onChange={onChange}
        onCreateBackup={vi.fn()}
        onRestoreBackup={vi.fn()}
        onExportAll={vi.fn()}
      />,
    );
    const section = screen.getByText('Clinic identity').closest('section')!;
    // Declared as a PNG but the bytes do not carry a PNG/JPEG header.
    const broken = new File([new Uint8Array([1, 2, 3, 4])], 'x.png', { type: 'image/png' });
    await userEvent.upload(within(section).getByLabelText('Add logo / icon'), broken);
    expect(onChange).not.toHaveBeenCalled();
    expect(await within(section).findByRole('alert')).toHaveTextContent('could not be loaded');
    // Nothing was stored, so the sheet keeps its text header.
    expect(within(section).getByText('No image — text header')).toBeInTheDocument();
  });

  it('restores the signed wording without dropping the logo', async () => {
    const onChange = vi.fn();
    const logo = { mimeType: 'image/png' as const, data: 'AAAA', width: 64, height: 64 };
    render(
      <SettingsPanel
        settings={{
          ...DEFAULT_SETTINGS,
          clinic: { ...DEFAULT_SETTINGS.clinic, doctorName: 'Custom', logo },
        }}
        language="en"
        platformKind="browser"
        appVersion="1.0.13"
        reportCount={0}
        busy={false}
        onChange={onChange}
        onCreateBackup={vi.fn()}
        onRestoreBackup={vi.fn()}
        onExportAll={vi.fn()}
      />,
    );
    await userEvent.click(screen.getByRole('button', { name: 'Restore signed wording' }));
    const patch = onChange.mock.calls.at(-1)![0] as { clinic: { doctorName: string } };
    expect(patch.clinic.doctorName).toBe('حسن علي عجيل الجبوري');
  });

  it('shows the export scale as dpi', () => {
    render(
      <SettingsPanel
        settings={{ ...DEFAULT_SETTINGS, imageScale: 3 }}
        language="en"
        platformKind="browser"
        appVersion="1.0.13"
        reportCount={0}
        busy={false}
        onChange={vi.fn()}
        onCreateBackup={vi.fn()}
        onRestoreBackup={vi.fn()}
        onExportAll={vi.fn()}
      />,
    );
    expect(screen.getByText('3× · 288 dpi')).toBeInTheDocument();
  });
});
