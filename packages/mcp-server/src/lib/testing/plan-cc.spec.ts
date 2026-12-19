import { describe, it, expect } from 'vitest';
import { createPlanCC, phaseOf, templateOf, type PlanTurn } from './plan-cc.js';

const TEMPLATE_PROMPT = 'GREEN-GATE [1/1] block 01-a. Complete this JSON: {"first": null, "second": null} Submit it.';

describe('plan-cc: the test CC of the planexecutor', () => {
  it.each([
    ['RED PHASE [1/2] block 01-a: A.', 'RED'],
    ['GREEN PHASE [1/2] block 01-a: A.', 'GREEN'],
    ['GREEN-GATE [1/2] block 01-a (attempt 1).', 'GREEN-GATE'],
    ['VERIFY PHASE [1/2] block 01-a: A.', 'VERIFY'],
    ['VERIFY [1/1] step 01-a: A.', 'VERIFY'],
    ['FIX PHASE [1/2] block 01-a (verify fix 1).', 'FIX'],
    ['FIX [1/1] step 01-a (verify fix 1).', 'FIX'],
    ['UPDATE MEMORY BANK [1/2] block 01-a: A.', 'MEMORY-BANK'],
    ['COMMIT PHASE [1/2] block 01-a: A.', 'COMMIT'],
    ['COMMIT [1/1] step 01-a: A.', 'COMMIT'],
    ['EXECUTE [1/1] step 01-a: A.', 'EXECUTE'],
    ['FINAL REVIEW: All 2 blocks are done.', 'FINAL-REVIEW'],
  ])('should return the phase of "%s" from the marker that comes first in it', (prompt, phase) => {
    expect(phaseOf(prompt)).toBe(phase);
  });

  it('should find the phase when text precedes the marker', () => {
    const prompt = 'This task ends with one submitTask call. PROJECT CONTEXT: the mission. RED PHASE [1/1] block 01-a: A.';

    expect(phaseOf(prompt)).toBe('RED');
  });

  it.each([
    'ERROR: Cannot read property k of null. How should I proceed?',
    'A prompt with no marker at all.',
  ])('should throw, quoting the prompt, for "%s"', (prompt) => {
    expect(() => phaseOf(prompt)).toThrow(prompt);
  });

  it.each([
    [TEMPLATE_PROMPT, ['first', 'second']],
    ['VERIFY [1/1] step 01-a. Old {"a": null} then {"b": null, "c": null} and data {"x": 1}.', ['b', 'c']],
    ['RED PHASE [1/1] block 01-a: no object here.', undefined],
  ])('should return from `templateOf` the keys of the last all-null JSON object of "%s"', (prompt, keys) => {
    expect(templateOf(prompt)).toEqual(keys);
  });

  it.each([
    ['RED PHASE [1/1] block 01-a: A.', 'done'],
    [TEMPLATE_PROMPT, JSON.stringify({ first: true, second: true })],
  ])('should answer "%s" with the default answer', (prompt, answer) => {
    expect(createPlanCC()(prompt)).toBe(answer);
  });

  it('should give the override the phase, the prompt, the template and the 1-based occurrence of that phase, use its string when it returns one and the default when it returns undefined', () => {
    const turns: PlanTurn[] = [];
    const cc = createPlanCC(turn => {
      turns.push(turn);
      return turn.phase === 'GREEN-GATE' && turn.occurrence === 2 ? 'custom' : undefined;
    });

    const answers = ['RED PHASE [1/1] block 01-a: A.', TEMPLATE_PROMPT, TEMPLATE_PROMPT].map(cc);

    expect(answers).toEqual(['done', JSON.stringify({ first: true, second: true }), 'custom']);
    expect(turns.map(t => [t.phase, t.occurrence])).toEqual([['RED', 1], ['GREEN-GATE', 1], ['GREEN-GATE', 2]]);
    expect(turns[1]).toEqual({ phase: 'GREEN-GATE', prompt: TEMPLATE_PROMPT, template: ['first', 'second'], occurrence: 1 });
  });
});
