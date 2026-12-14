import { fireEvent, render, screen, within } from '@testing-library/react';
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

  it('runs backup and restore actions', async () => {
    const onCreateBackup = vi.fn();
    const onRestoreBackup = vi.fn();
    render(
      <SettingsPanel
        settings={DEFAULT_SETTINGS}
        language="en"
        platformKind="android"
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

  it('shows the export scale as dpi', () => {
    render(
      <SettingsPanel
        settings={{ ...DEFAULT_SETTINGS, imageScale: 3 }}
        language="en"
        platformKind="browser"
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
