# #379 Merge the Clinic and Medication menus and pages into one

- Issue: [#379](https://github.com/sirloinbh/health-log/issues/379)
- Branch: `feat/379-merge-clinic-medication`

## Purpose

The main menu has one `Clinic` item. Its page (`/visits`) lists the visits and the medicines. The separate `Medication` menu item and page are gone.

## Changes

- `frontend/src/clinic.tsx`: new `ClinicPage`: the one `h1` "Clinic", then the visits section and the medicines section.
- `frontend/src/visits.tsx`, `frontend/src/medications.tsx`: both are now sections of that page. Their own title became an `h2` ("Visits", "Medications"); the medicine groups became `h3`. Add, edit, delete and the retry button are unchanged; focus after a delete or a retry goes to the section title.
- `frontend/src/app.tsx`: the `Medication` item and route are removed. The old address `/medications` redirects to `/visits` and keeps the query, so a visit's `?visit=<id>&date=<date>` link still opens the add-medicine dialog.
- Links: the visit card's "record what was prescribed" link, the Daily record's "View medication records" link and the reminders' "Medication records" link now point to the Clinic page.
- Medication fields are not changed (the card says so).

## Verification

- `npm run typecheck`, `eslint`, `prettier --check`: pass.
- Frontend tests (`vitest run`): pass, including the new `clinic.test.tsx` (one menu item, both sections, redirect of the old address, the visit link opening the dialog). The medicine tests that opened the old page alone now render the section on its own.
- `npm run check` and `knip`: see the PR.

## Limits

- The medicines section loads the recent visits for its link choice, so the Clinic page asks `/api/visits` twice (the list and the recent ones). No new endpoint.
