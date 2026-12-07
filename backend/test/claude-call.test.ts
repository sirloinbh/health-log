import assert from 'node:assert/strict';
import { test } from 'node:test';

import type Anthropic from '@anthropic-ai/sdk';

import { claudeEstimator, estimateModel, parseEstimate } from '../src/claude-call.js';

const json =
  '{"calories": 500, "carbs": 80.126, "protein": 12, "fat": 14, "sugars": 4, "sodium": 1800}';

test('the reply is read from the JSON object, with numbers rounded to two decimals', () => {
  assert.deepEqual(parseEstimate(json), {
    calories: 500,
    carbs: 80.13,
    protein: 12,
    fat: 14,
    sugars: 4,
    sodium: 1800,
  });
  // Text or a code block around the object does not matter.
  assert.equal(parseEstimate('Here you go:\n```json\n' + json + '\n```')?.calories, 500);
});

test('a reply that is not the five-plus-one numbers is refused', () => {
  assert.equal(parseEstimate('no idea'), null);
  assert.equal(parseEstimate('{"calories": 1}'), null);
  assert.equal(parseEstimate(json.replace('500', '"500"')), null);
  assert.equal(parseEstimate(json.replace('500', '-5')), null);
  assert.equal(parseEstimate('{ not json }'), null);
});

test('the estimator sends the food as data and returns the parsed numbers', async () => {
  const requests: unknown[] = [];
  const client = {
    messages: {
      create: async (request: unknown) => {
        requests.push(request);
        return { content: [{ type: 'text', text: json }] };
      },
    },
  } as unknown as Anthropic;
  const estimate = await claudeEstimator(client)('라면');
  assert.equal(estimate.sodium, 1800);
  const sent = requests[0] as { model: string; messages: { content: string }[] };
  assert.equal(sent.model, estimateModel);
  assert.equal(sent.messages[0]!.content, JSON.stringify({ food: '라면' }));
});

test('an unreadable reply or a failing call rejects', async () => {
  const unreadable = {
    messages: { create: async () => ({ content: [{ type: 'text', text: 'sorry' }] }) },
  } as unknown as Anthropic;
  await assert.rejects(claudeEstimator(unreadable)('라면'), /could not be read/);
  const failing = {
    messages: {
      create: async () => {
        throw new Error('overloaded');
      },
    },
  } as unknown as Anthropic;
  await assert.rejects(claudeEstimator(failing)('라면'), /overloaded/);
});

test('without the key the estimator rejects at once', async () => {
  const saved = process.env['ANTHROPIC_API_KEY'];
  delete process.env['ANTHROPIC_API_KEY'];
  try {
    await assert.rejects(claudeEstimator()('라면'), /ANTHROPIC_API_KEY is not set/);
  } finally {
    if (saved !== undefined) process.env['ANTHROPIC_API_KEY'] = saved;
  }
});
