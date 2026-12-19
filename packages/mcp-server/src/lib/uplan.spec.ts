import { describe, it, expect } from 'vitest';
import { parseTddabPlan, type TddabPlan } from './tddab-parser.js';
import { buildUplan, deducePlanType, findDuplicateRedKey, toRedKey, toUplanBlock } from './uplan.js';

const PLAN_FILE = 'plan.md';
const SUB_FILE = 'sub/02-more.md';

interface BlockSpec { id: string; items: string[]; criteria: string[]; isAction?: boolean }

const DEFAULT_BLOCK: BlockSpec = { id: '01-one', items: ['first test', 'second test'], criteria: ['first criterion', 'second criterion'] };

// the test builder: a plan text with the given blocks, parsed by the real parser
const parsedPlan = (blocks: BlockSpec[] = [DEFAULT_BLOCK]): TddabPlan => {
  const text = ['# Plan', '', '<mission>', 'Mission text.', '</mission>', ''];
  for (const b of blocks) {
    const tag = b.isAction ? 'actions' : 'red';
    const prefix = b.isAction ? 'action' : 'test';
    text.push(`<block id="${b.id}">`, `## ${b.id}`, '', '<intro>', `Intro of ${b.id}.`, '</intro>', '', `<${tag}>`);
    text.push(...b.items.map(item => `- ${prefix}: ${item}`));
    text.push(`</${tag}>`, '', '<success>', ...b.criteria.map(c => `- [ ] ${c}`), '</success>', '</block>', '');
  }
  const result = parseTddabPlan(text.join('\n'), PLAN_FILE);
  if (result.plan === null) {
    throw new Error('test plan does not parse: ' + JSON.stringify(result.errors));
  }
  return result.plan;
};

const singleFileUplan = (plan: TddabPlan) =>
  buildUplan(plan.mission, plan.sourceFile, plan.blocks.map(block => ({ block, refFile: plan.sourceFile })));

describe('uplan', () => {
  it('should give each block `successItems` equal to the criteria of the parsed block, one string per criterion without the `- [ ]` prefix, in order', () => {
    const uplan = singleFileUplan(parsedPlan());

    expect(uplan.blocks[0].successItems).toEqual(DEFAULT_BLOCK.criteria);
  });

  it('should give each block `redItems` equal to the tests of the parsed block and `redKeys[i]` equal to `toRedKey(redItems[i])`', () => {
    const block = singleFileUplan(parsedPlan()).blocks[0];

    expect(block.redItems).toEqual(DEFAULT_BLOCK.items);
    expect(block.redKeys).toEqual(block.redItems.map(toRedKey));
  });

  it('should keep `red` as the `- <test>` lines and `success` as the `- [ ] <criterion>` lines, joined with a newline', () => {
    const block = singleFileUplan(parsedPlan()).blocks[0];

    expect(block.red).toBe('- first test\n- second test');
    expect(block.success).toBe('- [ ] first criterion\n- [ ] second criterion');
  });

  it.each([
    ['step', [{ ...DEFAULT_BLOCK, isAction: true }, { ...DEFAULT_BLOCK, id: '02-two', isAction: true }]],
    ['tddab', [DEFAULT_BLOCK, { ...DEFAULT_BLOCK, id: '02-two' }]],
    ['tddab', [DEFAULT_BLOCK, { ...DEFAULT_BLOCK, id: '02-two', isAction: true }]],
  ] as const)('should deduce `type` %s for the blocks given (all action, all test, mixed)', (expected, blocks) => {
    const uplan = singleFileUplan(parsedPlan([...blocks]));

    expect(uplan.type).toBe(expected);
    expect(deducePlanType(parsedPlan([...blocks]).blocks)).toBe(expected);
  });

  it('should write `planRef` as `See <file> lines <start>-<end>` with the file given for the block', () => {
    const block = parsedPlan().blocks[0];

    expect(toUplanBlock(block, SUB_FILE).planRef).toBe(`See ${SUB_FILE} lines ${block.startLine}-${block.endLine}`);
  });

  it('should set `sourceFiles` only when the plan has sub-files', () => {
    const plan = parsedPlan();
    const blocks = plan.blocks.map(block => ({ block, refFile: SUB_FILE }));

    expect(singleFileUplan(plan)).not.toHaveProperty('sourceFiles');
    expect(buildUplan(plan.mission, PLAN_FILE, blocks, [PLAN_FILE, SUB_FILE]).sourceFiles).toEqual([PLAN_FILE, SUB_FILE]);
  });

  it('should return the duplicated key from `findDuplicateRedKey` for two tests that normalize to the same key, and undefined when all differ', () => {
    expect(findDuplicateRedKey(['adds one!', 'Adds one'])).toBe('adds_one');
    expect(findDuplicateRedKey(['adds one', 'adds two'])).toBeUndefined();
  });
});
