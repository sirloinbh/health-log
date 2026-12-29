import { Router } from 'express';
import type { Pool, PoolClient } from 'pg';
import { z } from 'zod/v4';

import { isRealDate } from './dates.js';
import { inTransaction } from './db.js';
import { fingerprintOf, oncePerKey, requestKeyOf } from './request-keys.js';
import { oneRow } from './rows.js';
import { HttpError, parseId } from './standard/http.js';
import { charCount, likePattern } from './text.js';

// Clinic visits: date, clinic, reason, treatment (#39, #378). Medical details are sensitive, so no message here ever
// repeats what was entered, and nothing in this file logs a request.

const visitPageSize = 20;

// Blank means no value; the database refuses empty text, so it is stored as null.
const optionalText = (label: string, max: number) =>
  z
    .string({ error: `${label} is not valid` })
    .trim()
    .refine((value) => charCount(value) <= max, {
      message: `${label} must be ${max} characters or fewer`,
      abort: true,
    })
    .nullable()
    .default(null)
    .transform((value) => value || null);

const requiredText = (label: string, max: number) =>
  z
    .string({ error: `Enter ${label.toLowerCase()}` })
    .trim()
    .refine((value) => value.length >= 1, `Enter ${label.toLowerCase()}`)
    .refine((value) => charCount(value) <= max, `${label} must be ${max} characters or fewer`);

export const visitInput = z
  .object(
    {
      date: z
        .string({ error: 'Choose a visit date' })
        .refine(isRealDate, 'The visit date is not valid'),
      clinic: requiredText('Clinic name', 100),
      reason: optionalText('Reason', 300),
      treatment: optionalText('Treatment', 300),
      nextVisitOn: z
        .string({ error: 'The next appointment date is not valid' })
        .refine(isRealDate, 'The next appointment date is not valid')
        .nullable()
        .default(null),
    },
    { error: 'The request body is not valid' },
  )
  .refine((visit) => !visit.nextVisitOn || visit.nextVisitOn >= visit.date, {
    message: 'The next appointment date cannot be before the visit date',
  });

type VisitInput = z.infer<typeof visitInput>;

export const listQuery = z.object({
  q: z
    .string({ error: 'The search term is not valid' })
    .trim()
    .refine((value) => charCount(value) <= 100, 'The search term must be 100 characters or fewer')
    .default(''),
  date: z
    .string({ error: 'The date is not valid' })
    .refine(isRealDate, 'The date is not valid')
    .optional(),
  offset: z
    .string({ error: 'The list offset is not valid' })
    .regex(/^\d{1,7}$/, 'The list offset is not valid')
    .transform(Number)
    .default(0),
});

type Visit = {
  id: number;
  date: string;
  clinic: string;
  reason: string | null;
  treatment: string | null;
  nextVisitOn: string | null;
};

// The newest visit first.
const visitSql = (where: string, page = '') => `
  SELECT v.id, v.visit_date AS date, v.clinic, v.reason, v.treatment,
    v.next_visit_on AS "nextVisitOn"
  FROM clinic_visits v
  ${where}
  ORDER BY v.visit_date DESC, v.id DESC
  ${page}`;

export function visitsRouter(pool: Pool) {
  const router = Router();

  const read = async (db: Pick<Pool, 'query'> | PoolClient, id: number) => {
    const { rows } = await db.query<Visit>(visitSql('WHERE v.id = $1'), [id]);
    return rows[0];
  };

  const values = (visit: VisitInput) => [
    visit.date,
    visit.clinic,
    visit.reason,
    visit.treatment,
    visit.nextVisitOn,
  ];

  // A day's visits (for the daily page), or a page of every visit, optionally searched by the
  // clinic, reason or treatment.
  router.get('/', async (req, res) => {
    const { q, date, offset } = listQuery.parse(req.query);
    if (date) {
      const { rows } = await pool.query<Visit>(visitSql('WHERE v.visit_date = $1'), [date]);
      res.json({ visits: rows, more: false });
      return;
    }
    const { rows } = await pool.query<Visit>(
      visitSql(
        `WHERE $1 = '' OR v.clinic ILIKE $2 OR v.reason ILIKE $2 OR v.treatment ILIKE $2`,
        'LIMIT $3 OFFSET $4',
      ),
      [q, likePattern(q), visitPageSize + 1, offset],
    );
    const more = rows.length > visitPageSize;
    res.json({ visits: rows.slice(0, visitPageSize), more });
  });

  router.post('/', async (req, res) => {
    const visit = visitInput.parse(req.body);
    const key = requestKeyOf(req);
    // A retry whose answer was lost gets the first answer, not a second visit (#538).
    const saved = await inTransaction(pool, (client) =>
      oncePerKey(client, key, fingerprintOf(req, visit), async () => {
        const { rows } = await client.query<{ id: number }>(
          `INSERT INTO clinic_visits (visit_date, clinic, reason, treatment, next_visit_on)
           VALUES ($1, $2, $3, $4, $5) RETURNING id`,
          values(visit),
        );
        return read(client, oneRow(rows).id);
      }),
    );
    res.status(201).json(saved);
  });

  router.put('/:id', async (req, res) => {
    const id = parseId(req.params.id, 'clinic visit');
    const visit = visitInput.parse(req.body);
    const { rowCount } = await pool.query(
      `UPDATE clinic_visits SET visit_date = $1, clinic = $2, reason = $3, treatment = $4,
         next_visit_on = $5, updated_at = now()
       WHERE id = $6`,
      [...values(visit), id],
    );
    if (!rowCount) throw new HttpError(404, 'Clinic visit record not found');
    res.json(await read(pool, id));
  });

  router.delete('/:id', async (req, res) => {
    const id = parseId(req.params.id, 'clinic visit');
    const { rowCount } = await pool.query('DELETE FROM clinic_visits WHERE id = $1', [id]);
    if (!rowCount) throw new HttpError(404, 'Clinic visit record not found');
    res.status(204).end();
  });

  return router;
}
