// The API's operation table. The document is built by the managed standard/openapi.ts from Zod schemas
// (z.toJSONSchema). `npm run openapi -w backend` writes docs/openapi.json; a test fails when it is out of date or
// when the table and the registered routes differ.
import { z } from 'zod/v4';

import { restoreInput } from './backup.js';
import { bodyInput } from './body.js';
import { checkInput } from './checks.js';
import { contentSearchQuery } from './content-search.js';
import { daySummary } from './day-summary.js';
import { exportQuery } from './export.js';
import { foodInput, searchQuery } from './foods.js';
import { intakeInput } from './intake.js';
import { labInput, labListQuery, trendQuery } from './labs.js';
import { entryEditInput, entryInput, mealDay } from './meals.js';
import { dayQuery, medicationInput } from './medications.js';
import { doneInput } from './reminders.js';
import { reportQuery } from './report.js';
import { requestKeyHeader, requestKeySchema } from './request-keys.js';
import { levelOperations } from './standard/level.js';
import { buildOpenApi, type Operation } from './standard/openapi.js';
import { symptomInput } from './symptoms.js';
import { listQuery, visitInput } from './visits.js';

// The routes that add a record take a retry key (#196, #538).
const retryKey = {
  [requestKeyHeader]: {
    description:
      'A UUID per user action. A retry with the same key and request gets the first answer and adds nothing; the same key with a different request is a 409.',
    schema: requestKeySchema,
  },
};

// #499: per-user settings (backend/src/standard/user-settings.ts).
const settingsInput = z.object({
  timeZone: z.string(),
  weightUnit: z.enum(['kg', 'lb']),
  currency: z.string().regex(/^[A-Z]{3}$/),
});
const settingsResponse = z.object({ settings: settingsInput, saved: z.boolean() });

// Every registered route must appear here exactly once (checked when building).
export const operations: Record<string, Operation> = {
  'GET /api/health': {
    summary: 'Check the server and database connection',
    status: [200, 500],
    public: true,
  },
  'GET /api/me': { summary: 'Get the signed-in user', status: [200, 401, 503] },

  'GET /api/foods': {
    summary: 'Search or list stored foods, one page at a time',
    query: searchQuery,
    status: [200, 400],
  },
  'GET /api/foods/recent': {
    summary: 'List stored foods by when they were last recorded',
    status: [200],
  },
  'POST /api/foods': {
    summary: 'Add a food',
    body: ['Food', foodInput],
    status: [201, 400],
  },
  'PUT /api/foods/:id': {
    summary: 'Replace a food',
    body: ['Food', foodInput],
    status: [200, 400, 404],
  },

  'GET /api/meals/recent': {
    summary: 'Get the last few different food items eaten on any day, newest first',
    status: [200],
  },
  'GET /api/meals/:date': {
    params: { date: z.iso.date() },
    summary: 'Get the food items eaten on a day, totals, and junk-food counts of a day',
    response: ['MealDay', mealDay],
    status: [200, 400],
  },
  'POST /api/meals/:date': {
    params: { date: z.iso.date() },
    summary: 'Add a food item to a day, from a stored food or typed in',
    body: ['MealEntry', entryInput],
    response: ['MealDay', mealDay],
    headers: retryKey,
    status: [201, 400, 404, 409],
  },
  'PATCH /api/meals/:date/entries/:id': {
    params: { date: z.iso.date() },
    summary:
      'Change the servings, the junk-food mark or the numbers (per serving) of a food item; typed calories replace an estimate',
    body: ['MealEntryEdit', entryEditInput],
    response: ['MealDay', mealDay],
    status: [200, 400, 404],
  },
  'DELETE /api/meals/:date/entries/:id': {
    params: { date: z.iso.date() },
    summary: 'Delete a food item of a day; answers with the day without it',
    response: ['MealDay', mealDay],
    status: [200, 400, 404],
  },

  'GET /api/body': {
    summary: 'List body records from `from` to `to` (YYYY-MM-DD, at most 366 days)',
    status: [200, 400],
  },
  'GET /api/body/:date': {
    params: { date: z.iso.date() },
    summary: 'Get the body record of a day',
    status: [200, 400],
  },
  'PUT /api/body/:date': {
    params: { date: z.iso.date() },
    summary: 'Save the body record of a day',
    body: ['Body', bodyInput],
    status: [200, 400],
  },
  'DELETE /api/body/:date': {
    params: { date: z.iso.date() },
    summary: 'Delete the body record of a day',
    status: [204, 400, 404],
  },

  'GET /api/intake/:date': {
    params: { date: z.iso.date() },
    summary: 'Get the caffeine (mg) counts and total of a day',
    status: [200, 400],
  },
  'POST /api/intake/:date': {
    params: { date: z.iso.date() },
    summary: 'Add one caffeine drink to a day: it adds its default mg (at most 50 per kind)',
    body: ['Intake', intakeInput],
    status: [201, 400],
  },
  'DELETE /api/intake/:date/:kind': {
    params: { date: z.iso.date() },
    summary: 'Remove the newest drink of a kind from a day; a count at 0 stays 0',
    status: [200, 400],
  },

  'GET /api/day-summary/:date': {
    params: { date: z.iso.date() },
    summary:
      'Which of meals, body, the daily check and sleep a day has, and the days in a row with all four',
    response: ['DaySummary', daySummary],
    status: [200, 400],
  },

  'GET /api/symptoms/:date': {
    params: { date: z.iso.date() },
    summary: 'List the symptom notes of a day, oldest first',
    status: [200, 400],
  },
  'POST /api/symptoms/:date': {
    params: { date: z.iso.date() },
    summary:
      'Add a symptom note to a day (1 to 500 characters, at most 50 per day); answers the day',
    body: ['Symptom', symptomInput],
    headers: retryKey,
    status: [201, 400, 409],
  },
  'PUT /api/symptoms/:date/:id': {
    params: { date: z.iso.date() },
    summary: 'Replace the text of a symptom note; answers the day',
    body: ['Symptom', symptomInput],
    status: [200, 400, 404],
  },
  'DELETE /api/symptoms/:date/:id': {
    params: { date: z.iso.date() },
    summary: 'Delete a symptom note; answers the day',
    status: [200, 400, 404],
  },

  'GET /api/checks/:date': {
    params: { date: z.iso.date() },
    summary: 'Get the daily check of a day with period rates',
    status: [200, 400],
  },
  'PUT /api/checks/:date': {
    params: { date: z.iso.date() },
    summary: 'Save the daily check of a day',
    body: ['Check', checkInput],
    status: [200, 400],
  },
  'DELETE /api/checks/:date': {
    params: { date: z.iso.date() },
    summary: 'Delete the daily check of a day',
    status: [204, 400, 404],
  },

  'GET /api/goals': { summary: 'List the goals and their changes', status: [200] },
  'GET /api/goals/days/:date': {
    params: { date: z.iso.date() },
    summary: 'Judge the goals against the records of a day',
    status: [200, 400],
  },
  // The body depends on the item (each has its own target range), so it is described here only.
  'PUT /api/goals/:item': {
    summary:
      'Set a goal (calories, protein, or sober_days) from a date: body { from: YYYY-MM-DD, target: whole number, or null to turn the goal off }',
    status: [200, 400, 404],
  },
  'DELETE /api/goals/:item/:from': {
    params: { from: z.iso.date() },
    summary: 'Remove one goal change made from a date',
    status: [204, 400, 404],
  },

  'GET /api/report': {
    summary: 'Get the week or month report around a date',
    query: reportQuery,
    status: [200, 400],
  },

  'GET /api/visits': {
    summary: 'List clinic visits, filtered by search term or date, one page at a time',
    query: listQuery,
    status: [200, 400],
  },
  'POST /api/visits': {
    summary: 'Add a clinic visit',
    body: ['Visit', visitInput],
    headers: retryKey,
    status: [201, 400, 409],
  },
  'PUT /api/visits/:id': {
    summary: 'Replace a clinic visit',
    body: ['Visit', visitInput],
    status: [200, 400, 404],
  },
  'DELETE /api/visits/:id': { summary: 'Delete a clinic visit', status: [204, 400, 404] },

  'GET /api/export': {
    summary:
      'Download my records for a date range as one CSV file per kind, or every kind in one zip',
    query: exportQuery,
    status: [200, 400],
    produces: 'text/csv',
  },

  'GET /api/backup': {
    summary:
      'Download one JSON backup of every table: { app, schemaVersion, exportedAt, tables }, each table a list of rows',
    status: [200],
    produces: 'application/json',
  },
  'POST /api/backup/restore': {
    summary:
      'Replace every table with the rows of a backup file, in one transaction; a file that is not valid, or from another schema version, changes nothing. Answers { tables } with the row count of each table',
    body: ['BackupRestore', restoreInput],
    response: ['BackupRestoreResult', z.object({ tables: z.record(z.string(), z.number().int()) })],
    status: [200, 400, 413],
  },

  'GET /api/search': {
    summary:
      'Search clinic visits, medications, lab results (names and notes only) and day notes for every word of q (1-100 characters, ignoring case); at most 20 records, newest first; answers { results } of { title, href, kind, snippet }',
    query: contentSearchQuery,
    status: [200, 400],
  },
  'GET /api/labs': {
    summary: 'List checkup and blood test results, filtered by test name, one page at a time',
    query: labListQuery,
    status: [200, 400],
  },
  'GET /api/labs/names': {
    summary: 'List the test names recorded, with their result counts and latest dates',
    status: [200],
  },
  'GET /api/labs/trend': {
    summary:
      'Get one test over time, oldest first, with the unit and reference range of each result',
    query: trendQuery,
    status: [200, 400],
  },
  'POST /api/labs': {
    summary: 'Add a test result',
    body: ['LabResult', labInput],
    headers: retryKey,
    status: [201, 400, 409],
  },
  'PUT /api/labs/:id': {
    summary: 'Replace a test result',
    body: ['LabResult', labInput],
    status: [200, 400, 404],
  },
  'DELETE /api/labs/:id': { summary: 'Delete a test result', status: [204, 400, 404] },

  'GET /api/medications': {
    summary: 'List the medicines taken on a day, or every medicine split by today',
    query: dayQuery,
    status: [200, 400],
  },
  'POST /api/medications': {
    summary: 'Add a medicine',
    body: ['Medication', medicationInput],
    headers: retryKey,
    status: [201, 400, 409],
  },
  'PUT /api/medications/:id': {
    summary: 'Replace a medicine',
    body: ['Medication', medicationInput],
    status: [200, 400, 404],
  },
  'DELETE /api/medications/:id': {
    summary: 'Delete a medicine',
    status: [204, 400, 404],
  },

  'GET /api/settings': {
    summary:
      "Read the signed-in user's time zone, weight unit and currency (saved: false until they save)",
    response: ['Settings', settingsResponse],
    status: [200],
  },
  'PUT /api/settings': {
    summary: "Save the signed-in user's time zone, weight unit and currency",
    body: ['SettingsInput', settingsInput],
    response: ['Settings', settingsResponse],
    status: [200, 400],
  },

  'GET /api/reminders': {
    summary: 'List the clinic visit and medicine reminders that are due soon',
    status: [200],
  },
  'GET /api/workout-memo/:date': {
    params: { date: z.iso.date() },
    summary:
      "Read the day's workouts from workout-memo (read-only). The answer is { state: 'ok', workouts } or { state: 'unavailable' } when workout-memo cannot be reached",
    status: [200, 400],
  },
  'POST /api/reminders/done': {
    summary: 'Mark a reminder as done',
    body: ['ReminderDone', doneInput],
    status: [204, 400, 404],
  },
  // #415: the Level menu routes come with the central module (project-standards#1268).
  ...levelOperations,
};

const statusText: Record<number, string> = {
  200: 'Success',
  201: 'Created',
  204: 'Success, no content',
  400: 'Invalid input',
  401: 'Sign-in required',
  404: 'Not found',
  409: 'Duplicate or conflict',
  413: 'Request too large',
  429: 'Too many requests',
  500: 'Server error',
  503: 'Sign-in service unavailable',
};

export const document = buildOpenApi({
  title: 'Health Log API',
  description:
    'Dates are YYYY-MM-DD (Asia/Seoul). Every error response is { error: message } with an English message.',
  errorDescription: 'English error message',
  operations,
  statusText,
});
