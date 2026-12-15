import { TEXT_INPUT_GUARD, usePatientName } from '@/ui/hooks/usePatientName';
import type { PatientInfo } from '@/core/report';
import type { ValidationErrors } from '@/core/report';
import { t, type Language } from '@/ui/i18n';

export interface PatientFormProps {
  readonly patient: PatientInfo;
  readonly language: Language;
  readonly errors: ValidationErrors;
  readonly onChange: (patch: Partial<PatientInfo>) => void;
}

export function PatientForm({ patient, language, errors, onChange }: PatientFormProps): JSX.Element {
  return (
    <div className="patient-form">
      <Field
        id="patient-name"
        label={t('patientName', language)}
        value={patient.name}
        onChange={(value) => onChange({ name: value })}
        error={errors['patient.name'] ? t('requiredField', language) : undefined}
        autoFocus
      />
      <Field
        id="patient-age"
        label={t('age', language)}
        value={patient.age}
        onChange={(value) => onChange({ age: value })}
        error={errors['patient.age'] ? t('invalidAge', language) : undefined}
        inputMode="numeric"
        width="narrow"
      />
      <Field
        id="patient-date"
        label={t('date', language)}
        type="date"
        value={patient.studyDate}
        onChange={(value) => onChange({ studyDate: value })}
        error={errors['patient.studyDate'] ? t('requiredField', language) : undefined}
      />
      <Field
        id="patient-referrer"
        label={t('referredBy', language)}
        value={patient.referredBy}
        onChange={(value) => onChange({ referredBy: value })}
      />
      <Field
        id="patient-file"
        label={t('fileNumber', language)}
        value={patient.fileNumber}
        onChange={(value) => onChange({ fileNumber: value })}
        width="narrow"
      />
    </div>
  );
}

interface FieldProps {
  readonly id: string;
  readonly label: string;
  readonly value: string;
  readonly onChange: (value: string) => void;
  readonly type?: 'text' | 'date';
  readonly error?: string;
  readonly inputMode?: 'text' | 'numeric' | 'decimal';
  readonly width?: 'narrow' | 'wide';
  readonly autoFocus?: boolean;
}

function Field({
  id,
  label,
  value,
  onChange,
  type = 'text',
  error,
  inputMode,
  width,
  autoFocus,
}: FieldProps): JSX.Element {
  const nameProps = usePatientName(id === 'patient-name' ? value : '');
  return (
    <div className={`form-field${width === 'narrow' ? ' is-narrow' : ''}${error ? ' has-error' : ''}`}>
      <label htmlFor={id}>{label}</label>
      <input
        dir="auto"
        {...TEXT_INPUT_GUARD}
        {...(id === 'patient-name' ? nameProps : {})}
        id={id}
        style={id === 'patient-age' ? { textAlign: 'right' } : undefined}
        type={type}
        value={value}
        inputMode={inputMode}
        autoFocus={autoFocus}
        onChange={(event) => onChange(event.currentTarget.value)}
        onBlur={id === 'patient-name' ? (event) => onChange(event.currentTarget.value) : undefined}
        aria-invalid={Boolean(error)}
        aria-describedby={error ? `${id}-error` : undefined}
      />
      {error ? (
        <span className="field-error" id={`${id}-error`} role="alert">
          {error}
        </span>
      ) : null}
    </div>
  );
}
