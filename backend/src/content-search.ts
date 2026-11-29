import { Router } from 'express';
import type { Pool } from 'pg';
import { z } from 'zod/v4';

// The top bar search over this app's records (project-standards docs/directory-rules.md, "Content search").
// `GET /api/search?q=` answers { results } with at most 20 records, newest first: foods, meal combos, clinic
// visits, medications, lab results and the notes of a day. A record matches when every word of the query appears,
// ignoring case, in its text. Measured values (lab values, weights, doses taken) are never looked up or returned:
// only names and notes, because medical values are sensitive (#330).

const MAX_RESULTS = 20;
const MAX_QUERY_LENGTH = 100;
const MAX_TITLE_LENGTH = 80;

const queryMessage = 'Search term must be 1 to 100 characters';
export const contentSearchQuery = z.strictObject(
  {
    q: z
      .string({ error: queryMessage })
      .trim()
      .refine((value) => value.length >= 1 && value.length <= MAX_QUERY_LENGTH, queryMessage)
      .refine(
        (value) => !value.includes('\0'),
        'Search term contains a character that is not allowed',
      ),
  },
  {
    error: (issue) =>
      issue.code === 'unrecognized_keys'
        ? 'The search request contains an unknown filter'
        : queryMessage,
  },
);

/** One ILIKE pattern per word; a backslash, % and _ in a word match literally. */
export const wordPatterns = (query: string) =>
  query
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => `%${word.replace(/[\\%_]/g, '\\$&')}%`);

// Each branch: a sort time, a title, the screen path, a snippet and the text the words are looked up in.
const BRANCHES = `
  SELECT updated_at AS recorded, 'f' || id AS key, name AS title, '/foods' AS path,
         concat_ws(' · ', 'Food', nullif(brand, ''), nullif(category, '')) AS snippet,
         concat_ws(' ', name, brand, category) AS haystack
    FROM foods
  UNION ALL
  SELECT updated_at, 'c' || id, name, '/combos', 'Combo', name
    FROM meal_combos
  UNION ALL
  SELECT updated_at, 'v' || id, clinic, '/visits', 'Clinic · ' || visit_date,
         concat_ws(' ', clinic, reason, treatment)
    FROM clinic_visits
  UNION ALL
  SELECT updated_at, 'm' || id, name, '/medications', 'Medication',
         concat_ws(' ', name, dose, directions, note)
    FROM medications
  UNION ALL
  SELECT updated_at, 'l' || id, name, '/labs', 'Lab result · ' || test_date,
         concat_ws(' ', name, note)
    FROM lab_results
  UNION ALL
  SELECT updated_at, 'd' || record_date, left(regexp_replace(memo, '\\s+', ' ', 'g'), 80),
         '/daily/' || record_date, 'Day note · ' || record_date, memo
    FROM day_checks WHERE memo IS NOT NULL AND memo <> ''
  UNION ALL
  SELECT updated_at, 'b' || record_date, left(regexp_replace(memo, '\\s+', ' ', 'g'), 80),
         '/daily/' || record_date, 'Body note · ' || record_date, memo
    FROM body_records WHERE memo IS NOT NULL AND memo <> ''`;

type Row = { title: string; path: string; snippet: string };

export function contentSearchRouter(pool: Pool) {
  const router = Router();
  router.get('/', async (req, res) => {
    const { q } = contentSearchQuery.parse(req.query);
    const { rows } = await pool.query<Row>(
      `SELECT title, path, snippet FROM (${BRANCHES}) AS records
        WHERE haystack ILIKE ALL ($1::text[])
        ORDER BY recorded DESC, key DESC LIMIT ${MAX_RESULTS}`,
      [wordPatterns(q)],
    );
    res.json({
      results: rows.map((row) => ({
        title:
          row.title.length > MAX_TITLE_LENGTH
            ? `${row.title.slice(0, MAX_TITLE_LENGTH - 1)}…`
            : row.title,
        href: row.path,
        kind: 'content',
        snippet: row.snippet,
      })),
    });
  });
  return router;
}
