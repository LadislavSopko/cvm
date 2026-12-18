import { resolve } from 'path';

export interface ClientArgs {
  /** absent in plan mode */
  programPath?: string;
  responses: string[];
  expectError?: string;
  planPath?: string;
  /** a scenario name of plan-scenarios.ts, or all */
  scenario?: string;
}

export interface OutcomeInput {
  planError?: string;
  loadError?: string;
  startError?: string;
  finalText: string;
  outputFound: boolean;
  expectError?: string;
  taskError?: string;
  scenarioError?: string;
}

export interface Outcome {
  exitCode: 0 | 1;
  reason: string;
}

const EXPECT_ERROR_FLAG = '--expect-error=';
const PLAN_FLAG = '--plan=';
const SCENARIO_FLAG = '--scenario=';

export function parseClientArgs(argv: string[]): ClientArgs {
  let expectError: string | undefined;
  let planPath: string | undefined;
  let scenario: string | undefined;
  const rest: string[] = [];
  for (const arg of argv) {
    if (arg.startsWith(EXPECT_ERROR_FLAG)) {
      expectError = arg.slice(EXPECT_ERROR_FLAG.length);
    } else if (arg.startsWith(PLAN_FLAG)) {
      planPath = arg.slice(PLAN_FLAG.length);
    } else if (arg.startsWith(SCENARIO_FLAG)) {
      scenario = arg.slice(SCENARIO_FLAG.length);
    } else {
      rest.push(arg);
    }
  }
  return { programPath: rest[0], responses: rest.slice(1), expectError, planPath, scenario };
}

export function decideOutcome(input: OutcomeInput): Outcome {
  if (input.planError) {
    return { exitCode: 1, reason: `plan rejected: ${input.planError}` };
  }
  if (input.loadError) {
    return { exitCode: 1, reason: `load failed: ${input.loadError}` };
  }
  if (input.startError) {
    return { exitCode: 1, reason: `start failed: ${input.startError}` };
  }
  if (input.taskError) {
    return { exitCode: 1, reason: `task error: ${input.taskError}` };
  }
  if (input.scenarioError) {
    return { exitCode: 1, reason: `scenario failed: ${input.scenarioError}` };
  }
  if (input.finalText.startsWith('Error:')) {
    if (input.expectError && input.finalText.includes(input.expectError)) {
      return { exitCode: 0, reason: 'expected error' };
    }
    return { exitCode: 1, reason: `execution error: ${input.finalText}` };
  }
  if (input.expectError) {
    return { exitCode: 1, reason: `expected error not raised: ${input.expectError}` };
  }
  return { exitCode: 0, reason: input.outputFound ? 'completed' : 'completed (no output)' };
}

export function defaultSandboxPath(cwd: string): string {
  return resolve(cwd);
}
