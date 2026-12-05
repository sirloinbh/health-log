# #426 Share the medication and lab result screens

- New shared pieces: `record-form.tsx` (`RecordField`, `RecordDialogActions`), `use-record-save.ts` (the save, with the Enter-while-saving guard and the failure notice), `use-record-page.ts` (the words about a read, focus after a dialog or a delete, the 404-tolerant delete and the list reload) and `record-page.tsx` (`RecordNotice` with the Try again button).
- `medications.tsx` (523 lines) is now the page (about 175 lines) plus `medication-dialog.tsx` and `medication-card.tsx`; `labs.tsx` (523 lines) is the page plus `lab-dialog.tsx` and `lab-card.tsx`. The text modules `med-text.ts` and `lab-text.ts` are unchanged.
- No behavior change; `medications.test.tsx`, `clinic.test.tsx` and `labs.test.tsx` run unchanged.
