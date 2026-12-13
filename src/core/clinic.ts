/**
 * Clinic / doctor identity used across the app header, exports and backups.
 * Single source of truth — no hard-coded strings inside UI or export code.
 */
export const CLINIC_PROFILE = {
  doctorAr: 'حسن علي عجيل',
  doctorTitleAr: 'الدكتور',
  specialtyAr: 'اختصاص دقيق بأمراض القلب وقسطرة الشرايين',
  boardLine: 'F.I.B.M.S.(Cardiol.) - CABM(Med.) - M.B.Ch.B.',
  reportTitleEn: 'Echocardiography Report',
  reportTitleAr: 'تقرير تخطيط صدى القلب',
} as const;

export type ClinicProfile = typeof CLINIC_PROFILE;
