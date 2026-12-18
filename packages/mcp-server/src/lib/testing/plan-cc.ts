// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2025-2026 Ladislav Sopko

/**
 * The test CC of the planexecutor: answers each prompt as a model that does every task would.
 * Test support only — used by the specs and by the end-to-end client.
 */

export type PlanPhase = 'RED' | 'GREEN' | 'GREEN-GATE' | 'VERIFY' | 'FIX' | 'MEMORY-BANK' | 'COMMIT' | 'EXECUTE' | 'FINAL-REVIEW';

export interface PlanTurn {
  phase: PlanPhase;
  prompt: string;
  template: string[] | undefined;
  occurrence: number;
}

export type PlanOverride = (turn: PlanTurn) => string | undefined;
export type CvmCC = (prompt: string) => string;

const DONE = 'done';
const ERROR_PREFIX = 'ERROR:';

// the headers the planexecutor writes; a new phase is one more entry here
const PHASE_MARKERS: ReadonlyArray<readonly [string, PlanPhase]> = [
  ['RED PHASE [', 'RED'],
  ['GREEN PHASE [', 'GREEN'],
  ['GREEN-GATE [', 'GREEN-GATE'],
  ['VERIFY PHASE [', 'VERIFY'],
  ['VERIFY [', 'VERIFY'],
  ['FIX PHASE [', 'FIX'],
  ['FIX [', 'FIX'],
  ['UPDATE MEMORY BANK [', 'MEMORY-BANK'],
  ['COMMIT PHASE [', 'COMMIT'],
  ['COMMIT [', 'COMMIT'],
  ['EXECUTE [', 'EXECUTE'],
  ['FINAL REVIEW:', 'FINAL-REVIEW'],
];

/** The phase of a prompt: the marker found earliest in it. */
export function phaseOf(prompt: string): PlanPhase {
  if (prompt.startsWith(ERROR_PREFIX)) {
    throw new Error(`The program reported an error instead of a task: ${prompt}`);
  }
  let found: { index: number; phase: PlanPhase } | undefined;
  for (const [marker, phase] of PHASE_MARKERS) {
    const index = prompt.indexOf(marker);
    if (index >= 0 && (found === undefined || index < found.index)) {
      found = { index, phase };
    }
  }
  if (found === undefined) {
    throw new Error(`No phase marker in the prompt: ${prompt}`);
  }
  return found.phase;
}

const isNullTemplate = (value: unknown): value is Record<string, null> =>
  typeof value === 'object' && value !== null && !Array.isArray(value) &&
  Object.keys(value).length > 0 && Object.values(value).every(v => v === null);

const parseOrUndefined = (text: string): unknown => {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
};

/** The keys of the last JSON object in the prompt whose values are all null. */
export function templateOf(prompt: string): string[] | undefined {
  let keys: string[] | undefined;
  for (const candidate of prompt.match(/\{[^{}]*\}/g) ?? []) {
    const value = parseOrUndefined(candidate);
    if (isNullTemplate(value)) {
      keys = Object.keys(value);
    }
  }
  return keys;
}

const defaultAnswer = (template: string[] | undefined): string =>
  template === undefined ? DONE : JSON.stringify(Object.fromEntries(template.map(key => [key, true])));

/** A CC that answers `done`, or the template with every value true; the override decides first. */
export function createPlanCC(override?: PlanOverride): CvmCC {
  const occurrences = new Map<PlanPhase, number>();
  return (prompt: string): string => {
    const phase = phaseOf(prompt);
    const occurrence = (occurrences.get(phase) ?? 0) + 1;
    occurrences.set(phase, occurrence);
    const template = templateOf(prompt);
    return override?.({ phase, prompt, template, occurrence }) ?? defaultAnswer(template);
  };
}
