# #447 Use the shared StatCard for the report stats

Part of project-standards#1177 (second round, owner decision: keep the kit, give the boxes an icon and a footnote).

## Change

| File                           | Content                                                                                                                                                                                                          |
| ------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `frontend/src/report.tsx`      | `Stat` renders the kit `StatCard`; the sample and the change text form the footnote. One-off `lucide-react` icons (Flame, Wine, Cigarette, Utensils, BedDouble) because the shared icon map has no such meanings |
| `frontend/src/report.test.tsx` | The helper finds the card by `data-slot="stat"` instead of a `dt`                                                                                                                                                |
