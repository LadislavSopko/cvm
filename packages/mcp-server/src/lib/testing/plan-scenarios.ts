// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2025-2026 Ladislav Sopko

/**
 * The scenarios of the planexecutor: how a model can answer a gate (right, wrong, malformed, skipped),
 * and what the program must ask next. Written once; run in the VM by planexecutor.spec.ts and through
 * MCP by test/integration/mcp-test-client.ts (--scenario=). How to run and extend them:
 * test/programs/tddab/README.md.
 */

import { phaseOf, type PlanOverride, type PlanPhase } from './plan-cc.js';

/** The folder of the scenario plans, from the repository root. */
export const SCENARIO_PLAN_DIR = 'test/programs/tddab';

/** What the program says when it asks a gate again. */
export const NOT_ACCEPTED = 'Your previous answer was not accepted';
/** What a FIX says before the failed items. */
export const ITEMS_FAILED = 'These items failed: ';

export interface PlanScenario {
  name: string;
  /** a plan of SCENARIO_PLAN_DIR */
  plan: string;
  override?: PlanOverride;
  /** the phases of the prompts, in order */
  phases: PlanPhase[];
  /** text the prompt at that index must hold */
  contains?: Array<{ prompt: number; text: string }>;
}

type Answer = (template: string[]) => string;

export const allTrue = (template: string[]): Record<string, boolean> =>
  Object.fromEntries(template.map(key => [key, true]));

/** the template with the keys at these indexes false, the others true */
export const falseAt = (...indexes: number[]): Answer => template =>
  JSON.stringify(Object.fromEntries(template.map((key, i) => [key, !indexes.includes(i)])));

/** at these occurrences of a phase, answer with what `answer` builds from the template */
export const answerAt = (phase: PlanPhase, occurrences: number[], answer: Answer): PlanOverride =>
  turn => turn.phase === phase && occurrences.includes(turn.occurrence) ? answer(turn.template ?? []) : undefined;

const TDDAB_PHASES: PlanPhase[] = ['RED', 'GREEN', 'GREEN-GATE', 'VERIFY', 'MEMORY-BANK', 'COMMIT', 'FINAL-REVIEW'];
const STEP_PHASES: PlanPhase[] = ['EXECUTE', 'VERIFY', 'MEMORY-BANK', 'COMMIT', 'FINAL-REVIEW'];

interface Gate {
  label: string;
  phase: PlanPhase;
  plan: string;
  base: PlanPhase[];
  /** the texts the gate asks about, in the order of its keys (as in the plan file) */
  items: string[];
}

const GATES: Gate[] = [
  { label: 'GREEN-GATE', phase: 'GREEN-GATE', plan: 'gate-plan.md', base: TDDAB_PHASES,
    items: ['sum(1, 2) returns 3', 'sum(-1, 1) returns 0'] },
  { label: 'TDDAB VERIFY', phase: 'VERIFY', plan: 'gate-plan.md', base: TDDAB_PHASES,
    items: ['sum exists in src/sum.ts', 'all tests pass'] },
  { label: 'step VERIFY', phase: 'VERIFY', plan: 'gate-step-plan.md', base: STEP_PHASES,
    items: ['config/legacy.json is gone', 'the build still passes'] },
];

const json = (template: string[]): string => JSON.stringify(allTrue(template));

/** right answers in a shape a model often gives: the gate passes at once */
const ACCEPTED: Record<string, Answer> = {
  'inside a json code fence': t => '```json\n' + JSON.stringify(allTrue(t), null, 2) + '\n```',
  'surrounded by prose': t => 'I checked every item. ' + json(t) + ' All of them hold.',
  'with extra keys': t => JSON.stringify({ ...allTrue(t), notes: 'checked' }),
  'followed by prose with braces': t => json(t) + ' (checked in {the spec file})',
  'preceded by prose with braces': t => 'I ran {npm test} first. ' + json(t),
  'after the template echoed': t => 'Template: ' + JSON.stringify(Object.fromEntries(t.map(k => [k, null]))) + ' Answer: ' + json(t),
};

/** answers the program cannot read: the same gate is asked again, with the reason */
const REJECTED: Record<string, Answer> = {
  'empty': () => '',
  'the word done': () => 'done',
  'the word passed': () => 'passed',
  'the word true': () => 'true',
  'an array': t => JSON.stringify(t.map(() => true)),
  'numbers 1 and 0': t => JSON.stringify(Object.fromEntries(t.map(k => [k, 1]))),
  'strings "true"': t => JSON.stringify(Object.fromEntries(t.map(k => [k, 'true']))),
  'keys in upper case': t => JSON.stringify(Object.fromEntries(t.map(k => [k.toUpperCase(), true]))),
  'the template unchanged': t => JSON.stringify(Object.fromEntries(t.map(k => [k, null]))),
  'a missing key': t => JSON.stringify(allTrue(t.slice(1))),
  'a key at null': t => JSON.stringify({ ...allTrue(t), [t[0]]: null }),
  'the answer nested in another object': t => JSON.stringify({ result: allTrue(t) }),
  'single quotes': t => json(t).split('"').join("'"),
  'a trailing comma': t => json(t).replace('}', ',}'),
  'two different answers': t => json(t) + ' or maybe ' + falseAt(0)(t),
};

const after = (base: PlanPhase[], phase: PlanPhase, extra: PlanPhase[]): PlanPhase[] => {
  const at = base.indexOf(phase) + 1;
  return [...base.slice(0, at), ...extra, ...base.slice(at)];
};

const gateScenarios = (gate: Gate): PlanScenario[] => {
  const gateAt = gate.base.indexOf(gate.phase);
  const first = (answer: Answer) => answerAt(gate.phase, [1], answer);
  return [
    { name: `${gate.label}: all true`, plan: gate.plan, phases: gate.base },
    ...Object.entries(ACCEPTED).map(([kind, answer]) => ({
      name: `${gate.label}: accepts a right answer ${kind}`, plan: gate.plan, override: first(answer), phases: gate.base,
    })),
    ...Object.entries(REJECTED).map(([kind, answer]) => ({
      name: `${gate.label}: asks again after ${kind}`, plan: gate.plan, override: first(answer),
      phases: after(gate.base, gate.phase, [gate.phase]),
      contains: [{ prompt: gateAt + 1, text: NOT_ACCEPTED }],
    })),
    {
      name: `${gate.label}: one item false gives one FIX naming it, then the gate again`, plan: gate.plan,
      override: first(falseAt(1)), phases: after(gate.base, gate.phase, ['FIX', gate.phase]),
      contains: [{ prompt: gateAt + 1, text: `${ITEMS_FAILED}${gate.items[1]}.` }],
    },
    {
      name: `${gate.label}: every item false gives one FIX naming all of them`, plan: gate.plan,
      override: first(falseAt(0, 1)), phases: after(gate.base, gate.phase, ['FIX', gate.phase]),
      contains: [{ prompt: gateAt + 1, text: `${ITEMS_FAILED}${gate.items.join(' | ')}.` }],
    },
    {
      name: `${gate.label}: false twice gives two FIX`, plan: gate.plan,
      override: answerAt(gate.phase, [1, 2], falseAt(0)), phases: after(gate.base, gate.phase, ['FIX', gate.phase, 'FIX', gate.phase]),
    },
    {
      name: `${gate.label}: keeps asking without a limit`, plan: gate.plan,
      override: answerAt(gate.phase, [1, 2, 3], () => 'not a JSON'), phases: after(gate.base, gate.phase, [gate.phase, gate.phase, gate.phase]),
    },
  ];
};

export const SCENARIOS: PlanScenario[] = [
  ...GATES.flatMap(gateScenarios),
  {
    // RED answered "done" without writing the tests: the gate asks for each test, an honest model says false
    name: 'skipped tests: GREEN-GATE all false gives a FIX naming every test, and VERIFY is not asked before it passes',
    plan: 'gate-plan.md', override: answerAt('GREEN-GATE', [1], falseAt(0, 1)),
    phases: ['RED', 'GREEN', 'GREEN-GATE', 'FIX', 'GREEN-GATE', 'VERIFY', 'MEMORY-BANK', 'COMMIT', 'FINAL-REVIEW'],
    contains: [{ prompt: 3, text: `${ITEMS_FAILED}sum(1, 2) returns 3 | sum(-1, 1) returns 0.` }],
  },
  {
    // a criterion not checked counts as false: the FIX names it and only VERIFY is asked again
    name: 'skipped verification: VERIFY c2 false gives a FIX naming the second criterion, VERIFY again, no GREEN-GATE again',
    plan: 'gate-plan.md', override: answerAt('VERIFY', [1], falseAt(1)),
    phases: ['RED', 'GREEN', 'GREEN-GATE', 'VERIFY', 'FIX', 'VERIFY', 'MEMORY-BANK', 'COMMIT', 'FINAL-REVIEW'],
    contains: [{ prompt: 4, text: `${ITEMS_FAILED}all tests pass.` }],
  },
  {
    name: 'three blocks of sample-plan.md run in order',
    plan: 'sample-plan.md',
    phases: [...TDDAB_PHASES.slice(0, 6), ...TDDAB_PHASES.slice(0, 6), ...TDDAB_PHASES],
  },
];

/** What is wrong with the prompts of a scenario run; undefined when they are as the scenario says. */
export function checkScenario(scenario: PlanScenario, prompts: string[]): string | undefined {
  const phases = prompts.map(phaseOf);
  if (phases.join(',') !== scenario.phases.join(',')) {
    return `phases: expected ${scenario.phases.join(' ')}; got ${phases.join(' ')}`;
  }
  for (const { prompt, text } of scenario.contains ?? []) {
    if (!prompts[prompt].includes(text)) {
      return `prompt ${prompt} (${phases[prompt]}) does not contain: ${text}`;
    }
  }
  return undefined;
}

export function findScenarios(name: string): PlanScenario[] {
  return name === 'all' ? SCENARIOS : SCENARIOS.filter(s => s.name === name);
}
