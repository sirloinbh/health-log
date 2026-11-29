# 405 Apply the UI spec and the shared icon map

Part of sirloinbh/project-standards#1221. Compared with design-system v1.1.0 `docs/ui-spec.md` (icons, element rules, type scale). Managed files (`components/ui`, `components/layout`, `sign-in.tsx`, `lib/apps.ts` and the other delivered ones) are not edited here.

## Differences fixed

- Icons: 13 files imported `lucide-react` icons for meanings the shared map covers. They now come from `lib/icons`: `PreviousIcon`/`NextIcon` (Daily record, Report), `DownloadIcon` (Export), `AddIcon`/`RemoveIcon` (Intake, Meals, Medications, Labs, Clinic, Quick entry), `EditIcon`/`DeleteIcon` (Meals, Medications, Labs, Symptoms, Clinic), `ConfirmIcon` (Reminders), and the menu items `DayLogIcon` (Daily record), `DashboardIcon`, `SettingsIcon`. One-off icons (`FlaskConical`, `Stethoscope`, `Zap`, `Pill`) stay on `lucide-react`.
- Form fields: the Labs and Medications dialogs and the lab trend card each carried a copy of the field classes (raw `text-base`, a fixed `h-9`, no touch height) on a bare `<select>` and `<textarea>`. They now use the shared `NativeSelect` and `Textarea` (40px on a pointer screen, 48px on touch).
- Type scale: the report and sleep numbers used a raw `text-xl font-semibold`; they use the `text-stat` token.
- Spacing: `py-0.5` (half step) in the daily bars table and the reminder badges is `py-1`.

## Not changed

- `sign-in.tsx` (managed) imports `LogOutIcon` from `lucide-react` and `lib/apps.ts` (generated) imports `NotebookPen`; both need a central fix before the icon check is switched on.
- Chart strokes (`strokeWidth` 1 and 1.5 in `daily-bars.tsx` and `lab-trend-card.tsx`) are chart lines, not icons.
- Screenshots: no visual test shows these screens.

## Verification

- `eslint` with a temporary local config that adds `iconImportConfig()` (not committed; `eslint.config.mjs` is managed): no report in the app's own files except the managed `sign-in.tsx` and the generated `lib/apps.ts`.
- Format, lint, typecheck, frontend tests and the standards check (see the PR).
