import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parseTddabPlan } from './tddab-parser.js';
import { buildUplan, toRedKey, type Uplan } from './uplan.js';
import { createPlanCC, phaseOf, templateOf, type PlanOverride, type PlanPhase } from './testing/plan-cc.js';
import { runInVm, type ProgramRun } from './testing/plan-run.js';
import { NOT_ACCEPTED, SCENARIOS, SCENARIO_PLAN_DIR, allTrue, answerAt, checkScenario } from './testing/plan-scenarios.js';

const WORKSPACE_ROOT = resolve(process.cwd(), '../..');
const EXECUTOR_SOURCE = readFileSync(resolve(WORKSPACE_ROOT, 'apps/cvm-server/programs/planexecutor.ts'), 'utf-8');

const UPLAN_PATH = '.cvm/uplan.json';
const PROGRESS_PATH = '.cvm/uplan-progress.json';
const MISSION = 'Test mission for planexecutor verification.';
const KEYS_PROBLEM = 'these keys are missing or not true/false:';
const FOCUSED = 'run ONLY the tests you are writing or touching now';
const BLOCK_SCOPE = 'run the tests of the project(s)/package(s) this block touches';
const BLOCK_SCOPE_RULE = 'Commands the success criteria name are run as written, the Regression line included; the scope rule applies to tests you choose yourself.';
const END_DONE = 'This task ends with one submitTask call whose result is the single word done. Text you write in the chat is not the result. ';
const END_JSON = 'This task ends with one submitTask call whose result is the completed JSON object. Text you write in the chat is not the result. ';
const SUBMIT_DONE = ' Submit ONLY one word: done.';
const SUBMIT_JSON = ' Submit ONLY the completed JSON as your submitTask result, never as a chat message.';
const FINAL_COMMANDS = 'Run once the final commands the PROJECT CONTEXT names under Commands; if it names none, run the full test suite.';
const HEADER = /^((RED PHASE|GREEN PHASE|GREEN-GATE|VERIFY PHASE|VERIFY|FIX PHASE|FIX|UPDATE MEMORY BANK|COMMIT PHASE|COMMIT|EXECUTE) \[|FINAL REVIEW:)/;
const ASKS_FOR_TEXT = /\b(respond|before responding|report|output)\b/i;
const FULL_SUITE = /full (test )?suite/i;
const JSON_PHASES: PlanPhase[] = ['GREEN-GATE', 'VERIFY'];

interface BlockSpec { id: string; items: string[]; criteria: string[]; isAction?: boolean }

const TDDAB_BLOCK: BlockSpec = {
  id: '01-greeting',
  items: ['prints the greeting', 'prints the name'],
  criteria: ['the greeting is printed', 'the name is printed'],
};
const SECOND_TDDAB_BLOCK: BlockSpec = { ...TDDAB_BLOCK, id: '02-farewell' };
const STEP_BLOCK: BlockSpec = {
  id: '01-cleanup',
  items: ['remove the old file'],
  criteria: ['the old file is gone', 'the build still passes'],
  isAction: true,
};

// the plan text of a scenario, parsed by the real parser and mapped by the real builder
const uplanOf = (blocks: BlockSpec[]): Uplan => {
  const text = ['# Plan', '', '<mission>', MISSION, '</mission>', ''];
  for (const b of blocks) {
    const tag = b.isAction ? 'actions' : 'red';
    const prefix = b.isAction ? 'action' : 'test';
    text.push(`<block id="${b.id}">`, `## ${b.id}`, '', '<intro>', `Intro of ${b.id}.`, '</intro>', '', `<${tag}>`);
    text.push(...b.items.map(item => `- ${prefix}: ${item}`));
    text.push(`</${tag}>`, '', '<success>', ...b.criteria.map(c => `- [ ] ${c}`), '</success>', '</block>', '');
  }
  const result = parseTddabPlan(text.join('\n'), 'plan.md');
  if (result.plan === null) {
    throw new Error('test plan does not parse: ' + JSON.stringify(result.errors));
  }
  const plan = result.plan;
  return buildUplan(plan.mission, plan.sourceFile, plan.blocks.map(block => ({ block, refFile: plan.sourceFile })));
};

const planFiles = (blocks: BlockSpec[]): Record<string, string> => ({ [UPLAN_PATH]: JSON.stringify(uplanOf(blocks)) });

const run = (blocks: BlockSpec[], override?: PlanOverride): Promise<ProgramRun> =>
  runInVm(EXECUTOR_SOURCE, createPlanCC(override), planFiles(blocks));

const phases = (prompts: string[]): PlanPhase[] => prompts.map(phaseOf);

const withFalse = (key: string) => (template: string[]): string => JSON.stringify({ ...allTrue(template), [key]: false });

const firstKey = toRedKey(TDDAB_BLOCK.items[0]);
const secondKey = toRedKey(TDDAB_BLOCK.items[1]);

const GATES: ReadonlyArray<readonly [string, PlanPhase, BlockSpec]> = [
  ['GREEN-GATE', 'GREEN-GATE', TDDAB_BLOCK],
  ['TDDAB VERIFY', 'VERIFY', TDDAB_BLOCK],
  ['step VERIFY', 'VERIFY', STEP_BLOCK],
];

describe('planexecutor', () => {
  it('should include project context in first block prompt', async () => {
    const { prompts } = await run([TDDAB_BLOCK]);

    expect(prompts[0]).toContain('PROJECT CONTEXT');
    expect(prompts[0]).toContain(MISSION);
    expect(phaseOf(prompts[0])).toBe('RED');
  });

  it('should complete without CC prompts when uplan.json is missing', async () => {
    const { prompts, output } = await runInVm(EXECUTOR_SOURCE, createPlanCC());

    expect(prompts).toEqual([]);
    expect(output.some(line => line.startsWith('ERROR'))).toBe(true);
  });

  describe('flow', () => {
    it('should ask a TDDAB block for RED, GREEN, GREEN-GATE, VERIFY, MEMORY-BANK, COMMIT in this order and end with FINAL-REVIEW', async () => {
      const { prompts } = await run([TDDAB_BLOCK]);

      expect(phases(prompts)).toEqual(['RED', 'GREEN', 'GREEN-GATE', 'VERIFY', 'MEMORY-BANK', 'COMMIT', 'FINAL-REVIEW']);
    });

    it('should ask a step block for EXECUTE, VERIFY, MEMORY-BANK, COMMIT and never for GREEN-GATE', async () => {
      const { prompts } = await run([STEP_BLOCK]);

      expect(phases(prompts)).toEqual(['EXECUTE', 'VERIFY', 'MEMORY-BANK', 'COMMIT', 'FINAL-REVIEW']);
    });

    it('should print "ERROR" and complete without a prompt when a block of uplan.json has no successItems', async () => {
      const uplan = uplanOf([TDDAB_BLOCK]);
      const withoutItems = { ...uplan, blocks: uplan.blocks.map(({ successItems: _dropped, ...rest }) => rest) };

      const { prompts, output } = await runInVm(EXECUTOR_SOURCE, createPlanCC(), { [UPLAN_PATH]: JSON.stringify(withoutItems) });

      expect(prompts).toEqual([]);
      expect(output.some(line => line.startsWith('ERROR'))).toBe(true);
    });

    it('should write .cvm/uplan-progress.json with the id of each completed block and skip the blocks it lists on a second run', async () => {
      const blocks = [TDDAB_BLOCK, SECOND_TDDAB_BLOCK];
      const first = await run(blocks);
      const resumed = await runInVm(EXECUTOR_SOURCE, createPlanCC(), { ...planFiles(blocks), [PROGRESS_PATH]: JSON.stringify([TDDAB_BLOCK.id]) });

      expect(first.files[PROGRESS_PATH]).toBe(JSON.stringify([TDDAB_BLOCK.id, SECOND_TDDAB_BLOCK.id]));
      const resumedRed = resumed.prompts.filter(p => phaseOf(p) === 'RED');
      expect(resumedRed).toHaveLength(1);
      expect(resumedRed[0]).toContain(SECOND_TDDAB_BLOCK.id);
    });
  });

  describe('gate prompts', () => {
    it('should put in the GREEN-GATE prompt a JSON template with exactly the redKeys of the block and the text of each test', async () => {
      const { prompts } = await run([TDDAB_BLOCK]);
      const gate = prompts.find(p => phaseOf(p) === 'GREEN-GATE') ?? '';

      expect(templateOf(gate)).toEqual([firstKey, secondKey]);
      TDDAB_BLOCK.items.forEach(item => expect(gate).toContain(item));
    });

    it.each([
      ['TDDAB', TDDAB_BLOCK],
      ['step', STEP_BLOCK],
    ])('should put in the VERIFY prompt of a %s block the criteria numbered c1:, c2: and a JSON template with exactly those keys', async (_kind, block) => {
      const { prompts } = await run([block]);
      const verify = prompts.find(p => phaseOf(p) === 'VERIFY') ?? '';

      expect(verify).toContain(`c1: ${block.criteria[0]}`);
      expect(verify).toContain(`c2: ${block.criteria[1]}`);
      expect(templateOf(verify)).toEqual(['c1', 'c2']);
    });
  });

  describe('gate loop', () => {
    it('should go from a GREEN-GATE with every key true straight to VERIFY, with no FIX', async () => {
      const { prompts } = await run([TDDAB_BLOCK]);
      const gate = phases(prompts).indexOf('GREEN-GATE');

      expect(phaseOf(prompts[gate + 1])).toBe('VERIFY');
      expect(phases(prompts)).not.toContain('FIX');
    });

    it('should answer a GREEN-GATE with one key false by one FIX whose prompt contains the text of that test and not the text of a passing one, then ask GREEN-GATE again', async () => {
      const { prompts } = await run([TDDAB_BLOCK], answerAt('GREEN-GATE', [1], withFalse(secondKey)));
      const gate = phases(prompts).indexOf('GREEN-GATE');
      const fix = prompts[gate + 1];

      expect(phases(prompts).slice(gate, gate + 4)).toEqual(['GREEN-GATE', 'FIX', 'GREEN-GATE', 'VERIFY']);
      expect(fix).toContain(TDDAB_BLOCK.items[1]);
      expect(fix).not.toContain(TDDAB_BLOCK.items[0]);
    });

    it('should answer a VERIFY with c2 false by one FIX that contains the text of the second criterion only, then ask VERIFY again, and not ask GREEN-GATE again', async () => {
      const { prompts } = await run([TDDAB_BLOCK], answerAt('VERIFY', [1], withFalse('c2')));
      const verify = phases(prompts).indexOf('VERIFY');
      const fix = prompts[verify + 1];

      expect(phases(prompts).slice(verify, verify + 4)).toEqual(['VERIFY', 'FIX', 'VERIFY', 'MEMORY-BANK']);
      expect(fix).toContain(TDDAB_BLOCK.criteria[1]);
      expect(fix).not.toContain(TDDAB_BLOCK.criteria[0]);
      expect(phases(prompts).filter(p => p === 'GREEN-GATE')).toHaveLength(1);
    });

    const INVALID_ANSWERS: ReadonlyArray<readonly [string, (template: string[]) => string]> = [
      ['text without an object', () => 'all checks done'],
      ['{bad', () => '{bad'],
      ['a missing key', template => JSON.stringify(allTrue(template.slice(1)))],
      ['a key at null', template => JSON.stringify({ ...allTrue(template), [template[0]]: null })],
      ['a key at a string', template => JSON.stringify({ ...allTrue(template), [template[0]]: 'true' })],
    ];
    const INVALID_CASES = GATES.flatMap(([gateName, phase, block]) =>
      INVALID_ANSWERS.map(([answerName, answer]) => [gateName, answerName, phase, block, answer] as const));

    it.each(INVALID_CASES)('should ask the %s again, with no FIX, naming the reason, for %s', async (_gate, _answer, phase, block, answer) => {
      const { prompts } = await run([block], answerAt(phase, [1], answer));
      const gate = phases(prompts).indexOf(phase);

      expect(phaseOf(prompts[gate + 1])).toBe(phase);
      expect(prompts[gate + 1]).toContain(NOT_ACCEPTED);
      expect(phases(prompts)).not.toContain('FIX');
    });

    it('should name the missing or non-boolean keys in the prompt that asks again', async () => {
      const { prompts } = await run([TDDAB_BLOCK], answerAt('GREEN-GATE', [1], () => JSON.stringify({ [firstKey]: 'yes' })));
      const reasked = prompts.filter(p => phaseOf(p) === 'GREEN-GATE')[1];

      expect(reasked).toContain(`${KEYS_PROBLEM} ${firstKey} ${secondKey}`);
    });

    const ACCEPTED_ANSWERS: ReadonlyArray<readonly [string, (template: string[]) => string]> = [
      ['inside a json code fence', template => '```json\n' + JSON.stringify(allTrue(template), null, 2) + '\n```'],
      ['surrounded by prose', template => 'I checked every item. ' + JSON.stringify(allTrue(template)) + ' All of them hold.'],
      ['with extra keys', template => JSON.stringify({ ...allTrue(template), extra: false })],
    ];
    const ACCEPTED_CASES = GATES.flatMap(([gateName, phase, block]) =>
      ACCEPTED_ANSWERS.map(([answerName, answer]) => [answerName, gateName, phase, block, answer] as const));

    it.each(ACCEPTED_CASES)('should accept an all-true answer %s at the %s', async (_answer, _gate, phase, block, answer) => {
      const { prompts } = await run([block], answerAt(phase, [1], answer));

      expect(phases(prompts).filter(p => p === phase)).toHaveLength(1);
      expect(phases(prompts)).not.toContain('FIX');
    });

    it('should keep asking without a limit: three invalid answers then a valid one give four prompts of that gate', async () => {
      const { prompts } = await run([TDDAB_BLOCK], answerAt('VERIFY', [1, 2, 3], () => 'not a JSON'));

      expect(phases(prompts).filter(p => p === 'VERIFY')).toHaveLength(4);
    });

    it('should count the attempt in the header of a gate asked again and the fix in the header of a FIX', async () => {
      const { prompts } = await run([TDDAB_BLOCK], answerAt('GREEN-GATE', [1, 2], withFalse(firstKey)));
      const gates = prompts.filter(p => phaseOf(p) === 'GREEN-GATE');
      const fixes = prompts.filter(p => phaseOf(p) === 'FIX');

      expect(gates.map((p, i) => p.includes(`(attempt ${i + 1})`))).toEqual([true, true, true]);
      expect(fixes.map((p, i) => p.includes(`(green-gate fix ${i + 1})`))).toEqual([true, true]);
    });

    it('should never produce a prompt with the words CROSS-CHECK or RE-VERIFY, and never read passed or failed', async () => {
      const override: PlanOverride = turn =>
        answerAt('GREEN-GATE', [1], withFalse(firstKey))(turn) ?? answerAt('VERIFY', [1], () => 'passed')(turn);

      const { prompts } = await run([TDDAB_BLOCK], override);
      const verify = phases(prompts).indexOf('VERIFY');

      expect(prompts.filter(p => p.includes('CROSS-CHECK') || p.includes('RE-VERIFY'))).toEqual([]);
      expect(phaseOf(prompts[verify + 1])).toBe('VERIFY');
      expect(prompts[verify + 1]).toContain(NOT_ACCEPTED);
    });
  });

  describe('tiered test scope in prompts', () => {
    const FOCUSED_PHASES: PlanPhase[] = ['RED', 'GREEN', 'GREEN-GATE', 'EXECUTE', 'FIX'];

    it('should carry the focused scope in RED, GREEN, GREEN-GATE, EXECUTE and every FIX, and the block scope in every VERIFY', async () => {
      const tddab = await run([TDDAB_BLOCK], turn =>
        answerAt('GREEN-GATE', [1], withFalse(firstKey))(turn) ?? answerAt('VERIFY', [1], withFalse('c1'))(turn));
      const step = await run([STEP_BLOCK], answerAt('VERIFY', [1], withFalse('c2')));
      const prompts = [...tddab.prompts, ...step.prompts];

      expect(phases(prompts).filter(p => p === 'FIX')).toHaveLength(3);
      prompts.filter(p => FOCUSED_PHASES.includes(phaseOf(p))).forEach(p => expect(p).toContain(FOCUSED));
      prompts.filter(p => phaseOf(p) === 'VERIFY').forEach(p => expect(p).toContain(BLOCK_SCOPE));
    });

  });

  describe('prompt wording', () => {
    // a TDDAB run that fails once at each gate and a step run that fails once at VERIFY
    const failingRuns = async (): Promise<string[]> => {
      const tddab = await run([TDDAB_BLOCK], turn =>
        answerAt('GREEN-GATE', [1], withFalse(firstKey))(turn) ?? answerAt('VERIFY', [1], withFalse('c2'))(turn));
      const step = await run([STEP_BLOCK], answerAt('VERIFY', [1], withFalse('c1')));
      return [...tddab.prompts, ...step.prompts];
    };

    it('should start every prompt with the done opening, or with the JSON opening for GREEN-GATE and VERIFY', async () => {
      const prompts = await failingRuns();

      prompts.forEach(p => expect(p.startsWith(JSON_PHASES.includes(phaseOf(p)) ? END_JSON : END_DONE)).toBe(true));
    });

    it('should put the phase header right after the opening sentence in every prompt, the PROJECT CONTEXT after the header in RED and EXECUTE', async () => {
      const prompts = await failingRuns();
      const afterOpening = (p: string) => p.substring((p.startsWith(END_JSON) ? END_JSON : END_DONE).length);

      prompts.forEach(p => expect(afterOpening(p)).toMatch(HEADER));
      prompts.filter(p => ['RED', 'EXECUTE'].includes(phaseOf(p)))
        .forEach(p => expect(afterOpening(p).indexOf('PROJECT CONTEXT')).toBeGreaterThan(0));
    });

    it('should produce no prompt that asks for text', async () => {
      const prompts = await failingRuns();

      expect(prompts.filter(p => ASKS_FOR_TEXT.test(p))).toEqual([]);
    });

    it('should carry the PROJECT CONTEXT in FINAL REVIEW and ask to run once the final commands it names, the full test suite when it names none', async () => {
      const { prompts } = await run([TDDAB_BLOCK]);
      const final = prompts[prompts.length - 1];

      expect(final).toContain(`PROJECT CONTEXT: ${MISSION}`);
      expect(final).toContain(FINAL_COMMANDS);
    });

    it('should keep FINAL REVIEW as the only prompt that matches full (test )?suite', async () => {
      const prompts = await failingRuns();

      expect(prompts.filter(p => FULL_SUITE.test(p)).map(phaseOf)).toEqual(['FINAL-REVIEW', 'FINAL-REVIEW']);
    });

    it('should say in the block scope that commands the success criteria name are run as written and that the scope rule applies to tests the model chooses', async () => {
      const prompts = await failingRuns();
      const verifies = prompts.filter(p => phaseOf(p) === 'VERIFY');

      expect(verifies).toHaveLength(4);
      verifies.forEach(p => expect(p).toContain(BLOCK_SCOPE_RULE));
    });

    it('should pair opening and closing in every prompt', async () => {
      const prompts = await failingRuns();
      const pairOf = (p: string) =>
        p.endsWith(SUBMIT_DONE) ? (p.startsWith(END_DONE) ? 'done' : 'unpaired') :
          p.endsWith(SUBMIT_JSON) ? (p.startsWith(END_JSON) ? 'json' : 'unpaired') : 'no closing';

      expect(prompts.filter(p => !['done', 'json'].includes(pairOf(p))).map(pairOf)).toEqual([]);
    });
  });

  describe('scenarios (also run through MCP by the end-to-end suite)', () => {
    it.each(SCENARIOS.map(scenario => [scenario.name, scenario] as const))('%s', async (_name, scenario) => {
      const plan = parseTddabPlan(readFileSync(resolve(WORKSPACE_ROOT, SCENARIO_PLAN_DIR, scenario.plan), 'utf-8'), scenario.plan).plan;
      if (plan === null) {
        throw new Error(scenario.plan + ' does not parse');
      }
      const uplan = buildUplan(plan.mission, plan.sourceFile, plan.blocks.map(block => ({ block, refFile: plan.sourceFile })));

      const { prompts } = await runInVm(EXECUTOR_SOURCE, createPlanCC(scenario.override), { [UPLAN_PATH]: JSON.stringify(uplan) });

      expect(checkScenario(scenario, prompts)).toBeUndefined();
    });
  });
});
