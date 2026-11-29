import { describe, expect, test } from 'vitest';

import { type Draft, draftOf, readDraft, tooLong } from './visit-form';
import type { Visit } from './visit-text';

// Made-up values only: no real visit belongs in tests.
const draft = (fields: Partial<Draft> = {}): Draft => ({
  date: '2026-03-15',
  clinic: '가상의원',
  reason: '',
  treatment: '',
  nextVisitOn: '',
  ...fields,
});

const range = 'Records can be kept from 2000-01-01 to 2099-12-31';

describe('readDraft gives the first reason a visit cannot be sent', () => {
  test.each<[rule: string, form: Draft, reason: string]>([
    ['the visit date is missing', draft({ date: '' }), 'Choose a visit date'],
    ['the visit date is not a real day', draft({ date: '2026-02-30' }), 'Choose a visit date'],
    [
      'the visit date is before the daily range',
      draft({ date: '1999-12-31' }),
      `Visit date: ${range}`,
    ],
    [
      'the visit date is after the daily range',
      draft({ date: '2100-01-01' }),
      `Visit date: ${range}`,
    ],
    ['the clinic name is blank', draft({ clinic: '   ' }), 'Enter the clinic name'],
    [
      'the clinic name is over 100 characters',
      draft({ clinic: '🏥'.repeat(101) }),
      'Clinic name must be 100 characters or fewer',
    ],
    [
      'the reason is over 300 characters',
      draft({ reason: '가'.repeat(301) }),
      'Reason must be 300 characters or fewer',
    ],
    [
      'the treatment is over 300 characters',
      draft({ treatment: '가'.repeat(301) }),
      'Treatment must be 300 characters or fewer',
    ],
    [
      'the next appointment is not a real day',
      draft({ nextVisitOn: '2026-04-31' }),
      'The next appointment date is not valid',
    ],
    [
      'the next appointment is after the daily range',
      draft({ nextVisitOn: '2100-01-01' }),
      `Next appointment: ${range}`,
    ],
    [
      'the next appointment is before the visit',
      draft({ nextVisitOn: '2026-03-14' }),
      'The next appointment date cannot be before the visit date',
    ],
  ])('%s', (_rule, form, reason) => {
    expect(readDraft(form)).toBe(reason);
  });
});

describe('readDraft builds the request body from a valid form', () => {
  test('text is sent as typed and a blank appointment as null', () => {
    expect(readDraft(draft({ reason: '가상 기침', treatment: '가상 주사' }))).toEqual({
      date: '2026-03-15',
      clinic: '가상의원',
      reason: '가상 기침',
      treatment: '가상 주사',
      nextVisitOn: null,
    });
  });

  test.each<[edge: string, form: Draft]>([
    ['an appointment on the visit day', draft({ nextVisitOn: '2026-03-15' })],
    [
      'the first and last days of the range',
      draft({ date: '2000-01-01', nextVisitOn: '2099-12-31' }),
    ],
    ['a clinic name of exactly 100 characters', draft({ clinic: '🏥'.repeat(100) })],
    ['a reason of exactly 300 characters', draft({ reason: '가'.repeat(300) })],
    ['spaces around a full-length name do not count', draft({ clinic: ` ${'가'.repeat(100)} ` })],
  ])('%s is accepted', (_edge, form) => {
    expect(typeof readDraft(form)).toBe('object');
  });
});

test('tooLong names the first field over its limit, counting characters, not UTF-16 units', () => {
  expect(tooLong([['Name', '🏥'.repeat(10), 10]])).toBeNull();
  expect(
    tooLong([
      ['First', 'ab', 1],
      ['Second', 'abc', 1],
    ]),
  ).toBe('First must be 1 characters or fewer');
});

test('draftOf fills the form from a saved visit, or starts blank on the given day', () => {
  const visit: Visit = {
    id: 7,
    date: '2026-03-10',
    clinic: '가상피부과',
    reason: '가상 기침',
    treatment: null,
    nextVisitOn: null,
  };
  expect(draftOf(visit, '2026-03-15')).toEqual({
    date: '2026-03-10',
    clinic: '가상피부과',
    reason: '가상 기침',
    treatment: '',
    nextVisitOn: '',
  });
  expect(draftOf(null, '2026-03-15')).toEqual(draft({ clinic: '' }));
});
