export type Language = 'en' | 'ar';

type Dictionary = Record<string, { en: string; ar: string }>;

/**
 * UI strings. Clinical parameter labels live in the field catalogue; only
 * interface chrome is translated here so a new language never risks the
 * correctness of a printed report.
 */
export const STRINGS: Dictionary = {
  appName: { en: 'Echo Report Studio', ar: 'استوديو تقارير الإيكو' },
  doctorName: { en: 'Dr. Hassan Ali Ajeel Al-Jubouri', ar: 'الدكتور حسن علي عجيل الجبوري' },
  specialty: { en: 'Consultant Interventional Cardiology', ar: 'اختصاص دقيق بأمراض القلب وقسطرة الشرايين' },
  newReport: { en: 'New report', ar: 'تقرير جديد' },
  archive: { en: 'Archive', ar: 'الأرشيف' },
  search: { en: 'Search', ar: 'بحث' },
  searchPlaceholder: { en: 'Search patient, date, conclusion…', ar: 'ابحث بالاسم أو التاريخ أو الاستنتاج…' },
  filter: { en: 'Filter', ar: 'الفلتر' },
  filters: { en: 'Study filters', ar: 'فلاتر الفحص' },
  patient: { en: 'Patient', ar: 'المريض' },
  patientName: { en: 'Patient name', ar: 'اسم المريض' },
  age: { en: 'Age', ar: 'العمر' },
  referredBy: { en: 'Referring physician', ar: 'الطبيب المرسل' },
  date: { en: 'Study date', ar: 'تاريخ الفحص' },
  fileNumber: { en: 'File number', ar: 'رقم الملف' },
  parameters: { en: 'Parameter values', ar: 'قيم القياسات' },
  narrative: { en: 'Report', ar: 'التقرير' },
  conclusion: { en: 'Conclusion', ar: 'الاستنتاج' },
  print: { en: 'Print', ar: 'طباعة' },
  printHint: {
    en: 'Saves the file to the archive automatically, then opens printing.',
    ar: 'يحفظ الملف تلقائياً في الأرشيف ثم يفتح الطباعة.',
  },
  exportImage: { en: 'Export image', ar: 'تصدير صورة' },
  save: { en: 'Save', ar: 'حفظ' },
  saved: { en: 'Saved', ar: 'تم الحفظ' },
  saving: { en: 'Saving…', ar: 'جارٍ الحفظ…' },
  unsaved: { en: 'Unsaved changes', ar: 'تغييرات غير محفوظة' },
  delete: { en: 'Delete', ar: 'حذف' },
  duplicate: { en: 'Duplicate', ar: 'نسخ' },
  open: { en: 'Open', ar: 'فتح' },
  back: { en: 'Back', ar: 'رجوع' },
  settings: { en: 'Settings', ar: 'الإعدادات' },
  backup: { en: 'Backup', ar: 'النسخ الاحتياطي' },
  createBackup: { en: 'Create backup', ar: 'إنشاء نسخة احتياطية' },
  restoreBackup: { en: 'Restore from backup', ar: 'استعادة من نسخة احتياطية' },
  language: { en: 'Language', ar: 'اللغة' },
  imageQuality: { en: 'Image quality', ar: 'جودة الصورة' },
  patientFolders: { en: 'Patients', ar: 'المرضى' },
  studies: { en: 'studies', ar: 'دراسة' },
  noReports: { en: 'No reports yet', ar: 'لا توجد تقارير بعد' },
  noReportsHint: { en: 'Create your first echocardiography report.', ar: 'أنشئ أول تقرير إيكو.' },
  noResults: { en: 'No matching studies', ar: 'لا توجد نتائج مطابقة' },
  normal: { en: 'Normal', ar: 'طبيعي' },
  abnormal: { en: 'Abnormal', ar: 'غير طبيعي' },
  notMeasured: { en: 'Not measured', ar: 'لم يُقس' },
  confirmDelete: { en: 'Delete this report permanently?', ar: 'هل تريد حذف هذا التقرير نهائياً؟' },
  exportSuccess: { en: 'Saved to', ar: 'تم الحفظ في' },
  exportFailed: { en: 'Export failed', ar: 'فشل التصدير' },
  backupSuccess: { en: 'Backup created', ar: 'تم إنشاء النسخة الاحتياطية' },
  restoreSuccess: { en: 'Reports restored', ar: 'تمت استعادة التقارير' },
  restoreFailed: { en: 'Restore failed', ar: 'فشل الاستعادة' },
  restoreWarning: {
    en: 'Reports with the same ID will be overwritten.',
    ar: 'سيتم استبدال التقارير التي تحمل المعرّف نفسه.',
  },
  requiredField: { en: 'Required', ar: 'مطلوب' },
  invalidNumber: { en: 'Enter a number', ar: 'أدخل رقماً' },
  invalidAge: { en: 'Age must be 0–130', ar: 'العمر يجب أن يكون 0–130' },
  menu: { en: 'Menu', ar: 'القائمة' },
  darkMode: { en: 'Dark mode', ar: 'الوضع الليلي' },
  exportBatch: { en: 'Export all (Word)', ar: 'تصدير الكل (Word)' },
  settingsHint: {
    en: 'Settings are stored on this device and included in backups.',
    ar: 'تُحفظ الإعدادات على هذا الجهاز وتُضمّن في النسخ الاحتياطي.',
  },
  archiveHint: {
    en: 'Reports are filed per patient, then grouped by study month.',
    ar: 'تُحفظ التقارير لكل مريض وتُجمع حسب شهر الفحص.',
  },
  lastSaved: { en: 'Last saved', ar: 'آخر حفظ' },
  showAll: { en: 'All patients', ar: 'كل المرضى' },
  expandAll: { en: 'Expand all', ar: 'توسيع الكل' },
  collapseAll: { en: 'Collapse all', ar: 'طي الكل' },
  shareSheet: { en: 'Share', ar: 'مشاركة' },
  openFolder: { en: 'Open folder', ar: 'فتح المجلد' },
  documentTitle: { en: 'Echocardiography report', ar: 'تقرير تخطيط صدى القلب' },
  fillMode: { en: 'Fill mode', ar: 'طريقة الملء' },

  modeSheet: { en: 'Fill on page', ar: 'الكتابة على الصفحة' },
  modeForm: { en: 'Form only', ar: 'النموذج فقط' },
  boxHeight: { en: 'Height', ar: 'الارتفاع' },
  clinicIdentity: { en: 'Clinic identity', ar: 'بيانات الطبيب والترويسة' },
  clinicIdentityHint: {
    en: 'Printed on every report and export',
    ar: 'تُطبع على كل تقرير وكل تصدير',
  },
  chooseLogo: { en: 'Add logo / icon', ar: 'إضافة صورة أو أيقونة' },
  replaceLogo: { en: 'Replace image', ar: 'تغيير الصورة' },
  removeLogo: { en: 'Remove image', ar: 'إزالة الصورة' },
  logoHint: {
    en: 'PNG or JPG, up to 1.4 MB. Printed centred above the header.',
    ar: 'PNG أو JPG بحد أقصى 1.4 ميغابايت. تُطبع في وسط أعلى الترويسة.',
  },
  restoreIdentityDefaults: {
    en: 'Restore signed wording',
    ar: 'استعادة النص الأصلي',
  },
  formatting: { en: 'Text formatting', ar: 'تنسيق النص' },
  formatBold: { en: 'Bold (Ctrl+B)', ar: 'غامق (Ctrl+B)' },
  formatUnderline: { en: 'Underline (Ctrl+U)', ar: 'تحته خط (Ctrl+U)' },
  formatEnlarge: { en: 'Enlarge selected text', ar: 'تكبير النص المحدد' },
  formatShrink: { en: 'Shrink selected text', ar: 'تصغير النص المحدد' },
  formatClear: { en: 'Clear formatting', ar: 'إزالة التنسيق' },
  formatCut: { en: 'Cut (Ctrl+X)', ar: 'قص (Ctrl+X)' },
  formatCopy: { en: 'Copy (Ctrl+C)', ar: 'نسخ (Ctrl+C)' },
  formatPaste: { en: 'Paste (Ctrl+V)', ar: 'لصق (Ctrl+V)' },
  formatDismiss: { en: 'Hide the editing bar', ar: 'إخفاء شريط التحرير' },
  suggestions: { en: 'Word suggestions', ar: 'اقتراحات الكلمات' },
  selectToFormat: {
    en: 'Select a word or a sentence, then use the formatting buttons.',
    ar: 'حدّد كلمة أو جملة ثم استخدم أزرار التنسيق.',
  },
  signatureLabel: { en: 'Signature', ar: 'التوقيع' },
  reportPlaceholder: {
    en: 'Type the report here…',
    ar: 'اكتب التقرير هنا…',
  },
  conclusionPlaceholder: { en: 'Conclusion…', ar: 'الاستنتاج…' },
};

export function t(key: keyof typeof STRINGS, language: Language): string {
  const entry = STRINGS[key];
  if (!entry) return String(key);
  return entry[language];
}

export function isRtl(language: Language): boolean {
  return language === 'ar';
}
