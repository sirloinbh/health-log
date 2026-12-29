import { Router } from 'express';
import type { Pool } from 'pg';
import { z } from 'zod/v4';

import { parseDate } from './dates.js';
import { type Db, inTransaction, snapshotRead } from './db.js';
import { fingerprintOf, oncePerKey, requestKeyOf } from './request-keys.js';
import { oneRow } from './rows.js';
import { HttpError, parseId } from './standard/http.js';
import { charCount } from './text.js';

// Symptom notes: short notes on a pain or symptom of a day (#380). Medical details are sensitive, so no message here
// repeats what was entered, and nothing in this file logs a request.

const maxNote = 500;
// Far above any real day; stops a script from filling the table.
const maxPerDay = 50;

export const symptomInput = z.object(
  {
    note: z
      .string({ error: 'Enter the symptom' })
      .trim()
      .refine((value) => value.length >= 1, 'Enter the symptom')
      .refine(
        (value) => charCount(value) <= maxNote,
        `The note must be ${maxNote} characters or fewer`,
      ),
  },
  { error: 'The request body is not valid' },
);

type Row = { id: number; note: string; createdAt: Date; updatedAt: Date };

/** One day's notes, oldest first, as the screen shows them. */
const readDay = async (db: Db, date: string) => {
  const { rows } = await db.query<Row>(
    `SELECT id, note, created_at AS "createdAt", updated_at AS "updatedAt"
     FROM symptom_notes WHERE note_date = $1 ORDER BY id`,
    [date],
  );
  return { date, notes: rows };
};

export function symptomsRouter(pool: Pool) {
  const router = Router();

  router.get('/:date', async (req, res) => {
    const date = parseDate(req.params.date);
    res.json(await inTransaction(pool, (client) => readDay(client, date), { setup: snapshotRead }));
  });

  router.post('/:date', async (req, res) => {
    const date = parseDate(req.params.date);
    const input = symptomInput.parse(req.body);
    const key = requestKeyOf(req);
    // A retry whose answer was lost gets the first answer, not a second note (#538).
    const day = await inTransaction(pool, (client) =>
      oncePerKey(client, key, fingerprintOf(req, input), async () => {
        // Adds of one day take turns, so the limit below holds when two arrive together.
        await client.query("SELECT pg_advisory_xact_lock(hashtext('symptoms:' || $1::text))", [
          date,
        ]);
        const { rows } = await client.query<{ count: number }>(
          'SELECT count(*) AS count FROM symptom_notes WHERE note_date = $1',
          [date],
        );
        if (oneRow(rows).count >= maxPerDay) {
          throw new HttpError(409, `A day can hold at most ${maxPerDay} symptom notes`);
        }
        await client.query('INSERT INTO symptom_notes (note_date, note) VALUES ($1, $2)', [
          date,
          input.note,
        ]);
        return readDay(client, date);
      }),
    );
    res.status(201).json(day);
  });

  router.put('/:date/:id', async (req, res) => {
    const date = parseDate(req.params.date);
    const id = parseId(req.params.id, 'symptom note');
    const { note } = symptomInput.parse(req.body);
    const day = await inTransaction(pool, async (client) => {
      const { rowCount } = await client.query(
        'UPDATE symptom_notes SET note = $1, updated_at = now() WHERE id = $2 AND note_date = $3',
        [note, id, date],
      );
      if (!rowCount) throw new HttpError(404, 'Symptom note not found');
      return readDay(client, date);
    });
    res.json(day);
  });

  router.delete('/:date/:id', async (req, res) => {
    const date = parseDate(req.params.date);
    const id = parseId(req.params.id, 'symptom note');
    const day = await inTransaction(pool, async (client) => {
      const { rowCount } = await client.query(
        'DELETE FROM symptom_notes WHERE id = $1 AND note_date = $2',
        [id, date],
      );
      if (!rowCount) throw new HttpError(404, 'Symptom note not found');
      return readDay(client, date);
    });
    res.json(day);
  });

  return router;
}
