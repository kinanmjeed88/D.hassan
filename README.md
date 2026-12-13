# Echo Report Studio — Dr. Hassan Ali Ajeel

تطبيق تقارير تخطيط صدى القلب (Echocardiography) للدكتور **حسن علي عجيل**، يعمل على **أندرويد (APK)** و**ويندوز (برنامج مكتبي)** من قاعدة شيفرة واحدة، ويُبنى بالكامل عبر **GitHub Actions**.

An offline-first echocardiography reporting studio shared by an **Android app** and a **Windows desktop program**. One TypeScript core, two native shells, zero runtime network calls.

---

## Features / الميزات

| Requirement                                      | Implementation                                                                                                                                                                                                                                                                      |
| ------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Filter-driven worksheet** (المطلوب: نظام فلتر) | Six clinical presets (`adult-general`, `heart-failure`, `valvular`, `pediatric`, `post-op`, `constrained`). A filter selects the parameters, their reference ranges, the severity grading and the summary box of the printed report. Measurements survive filter switching.         |
| **Word export**                                  | A real `.docx` (OOXML) that reproduces the doctor's template: centred clinic identity, patient grid, `Parameter Values` box, `Report` narrative, `Conclusion`, signature block. Tested by unzipping the produced package.                                                           |
| **Very high-resolution image**                   | The report is laid out once (`computeReportLayout`) and painted to canvas at 1×–4× (96–384 dpi; 3× ≈ 288 dpi A4). PNG (lossless) or JPEG. Same layout object drives the on-screen preview, so preview == export.                                                                    |
| **Store everything + backup**                    | Every report, finding and setting is persisted in IndexedDB. One-click **backup** produces a `.zip` containing `manifest.json` + one JSON file per report under `Patient/Year/Month/`, plus all settings. Restore validates the archive and refuses corrupt or future-format files. |
| **Patient files, by date, with search**          | The archive files reports into patient folders (diacritic/hamza-insensitive grouping), then by study month with the newest first. Search runs across name, referrer, file number, date, conclusion and notes with AND semantics.                                                    |
| **Built through GitHub**                         | Three workflows: `ci.yml` (verify), `android.yml` (APK), `desktop.yml` (NSIS installer + portable exe). Artefacts are uploaded to every run.                                                                                                                                        |

Additional: bilingual UI (English / العربية with RTL), live severity grading per measurement, "export every report" batch on desktop, auto-save before export, privacy switch to omit the patient name from file names.

---

## Architecture

```
src/
  core/          platform-free domain logic (100% unit tested)
    types.ts          field & filter contracts
    severity.ts       parsing + ASE-based severity grading
    report.ts         report model, validation, defensive parsing
    archive.ts        patient folders, month grouping, search
    backup.ts         zip backup writer / validating reader
    paths.ts          safe cross-platform file names
    settings.ts       clamped settings model
    docx/             .docx generator (docx library)
    render/           resolution-independent layout + canvas painter
  data/          clinical catalogue: 30 parameters, 6 filters
  services/      IndexedDB repositories, high-DPI image export
  platform/      adapter boundary → browser / Capacitor(Android) / Electron(Windows)
  ui/            React components, i18n, state hook
electron/        Windows shell (contextIsolation, no nodeIntegration)
tests/           140 unit / integration / whole-app tests
```

The rule that keeps this maintainable: **`src/core` never imports a platform API.** The UI, the Word writer, the canvas painter and both shells only speak to `core`; binary generation and persistence are injected, which is why the whole flow is testable without Electron, Android or a real canvas.

### Security posture

- Electron: `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`, preload exposes a fixed 6-method bridge, external navigation and `window.open` blocked, batch writes path-traversal guarded.
- Renderer CSP: no remote scripts, no external fonts, no analytics — nothing leaves the device.
- Android: files are written to app-private `Documents/EchoReportStudio` (no broad storage permission) and handed to the OS share sheet.

---

## Local development

```bash
npm ci                 # install
npm run dev            # vite dev server on 0.0.0.0:5173
npm run verify         # typecheck + lint + format + tests + build
npm test               # 140 tests
```

> `npm ci` needs `ELECTRON_SKIP_BINARY_DOWNLOAD=1` in a network-restricted sandbox; CI downloads Electron normally.

### Windows program

```bash
npm run desktop:start  # build + launch the Electron shell
npm run desktop:dist   # build NSIS installer + portable exe into release/
```

### Android APK

```bash
npm run build
npx cap add android
npx cap sync android
cd android && ./gradlew assembleDebug   # → app/build/outputs/apk/debug/app-debug.apk
```

Requires JDK 21 and the Android SDK. CI performs exactly this sequence.

---

## Clinical reference data

Reference ranges follow ASE/EACVI adult chamber quantification (2015) and the 2017 diastolic-function update: LVEF ≥52 %, LVEDD ≤52 mm (women)/≤58 mm (men), IVSd 6–10 mm, LA ≤40 mm, PASP ≤30 mmHg, TAPSE ≥17 mm, aortic-valve area >1.5 cm² (mild) / 1.0–1.5 cm² (moderate) / <1.0 cm² (severe). All values are editable in `src/data/fields.ts` — that file is the single source of truth for labels, units, ranges and hints.

**This is a documentation aid.** Every printed report must be reviewed and signed by the treating physician; the app never auto-generates a diagnosis.

---

## CI/CD

| Workflow          | Trigger   | Output                                                                                       |
| ----------------- | --------- | -------------------------------------------------------------------------------------------- |
| `CI`              | push / PR | typecheck, lint, format check, 140 tests, production build + artefact checks                 |
| `Android APK`     | push / PR | debug APK, verified to contain `AndroidManifest.xml`, `assets/public/index.html`, the banner |
| `Windows Desktop` | push / PR | NSIS installer + portable exe, size-verified                                                 |

Builds are **unsigned**: no code-signing certificate is provisioned for this repository, so Windows SmartScreen will warn on first run and Android will require "install from unknown sources".

---

## Data & privacy

All data stays on the device (IndexedDB). Backups are plain `.zip` of `.json` files — no encryption is applied, so store them on controlled media. Deleting the app's data or uninstalling removes the local archive; **take a backup first**.
