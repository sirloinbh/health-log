// The AI tools of Health Log (project-standards#711, ADR-0017). shared-ai lists and calls them over
// /internal/tools; standard/tools.ts checks the signed call, the scope, and writes the audit row.
import { z } from 'zod/v4';

import { isRealDate } from './dates.js';
import type { Db } from './db.js';
import { mealsOfDay } from './meals.js';
import { serviceDate } from './standard/http.js';
import { defineTool } from './standard/tools.js';
import { todaySummary } from './today-summary.js';

// One day per call, so a tool cannot return the whole history.
const listMealsInput = z.object({
  date: z
    .string({ error: 'Choose a date' })
    .refine(isRealDate, 'The date is not valid (use YYYY-MM-DD)'),
});

export const tools = [
  defineTool({
    name: 'today_summary',
    description:
      "Today's figures of this app for the home screen: a headline, up to 4 label/value pairs, whether anything was recorded, and the app path to open. Counts only; no food names or notes.",
    input: z.object({ date: z.iso.date().optional() }),
    access: 'read',
    action: 'read',
    entity: 'summary',
    run: async ({ date }, { db }: { db: Db }) => ({
      result: await todaySummary(db, date ?? serviceDate()),
    }),
  }),
  defineTool({
    name: 'list_meals',
    description:
      "List what was eaten on one day (date as YYYY-MM-DD): each food item (no meal slot) with its servings and nutrients, the nutrient totals of the day, and the junk food counts of the day's week and month.",
    input: listMealsInput,
    access: 'read',
    action: 'read',
    entity: 'meal_entry',
    run: async ({ date }, { db }: { db: Db }) => ({ result: await mealsOfDay(db, date) }),
  }),
];
