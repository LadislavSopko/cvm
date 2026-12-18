import { describe, it, expect } from 'vitest';
import { parseClientArgs, decideOutcome, defaultSandboxPath } from './e2e-outcome.js';
import { resolve } from 'path';

describe('e2e client outcome', () => {
  it('parseClientArgs separates program path, CC responses and the expect-error flag in any position', () => {
    expect(parseClientArgs(['prog.ts', 'a', '--expect-error=Boom', 'b'])).toEqual({
      programPath: 'prog.ts',
      responses: ['a', 'b'],
      expectError: 'Boom'
    });
    expect(parseClientArgs(['--expect-error=Invalid regular expression', 'prog.ts'])).toEqual({
      programPath: 'prog.ts',
      responses: [],
      expectError: 'Invalid regular expression'
    });
    expect(parseClientArgs(['prog.ts', 'x'])).toEqual({ programPath: 'prog.ts', responses: ['x'], expectError: undefined });
  });

  it('decideOutcome returns exit code 1 when the program failed to load', () => {
    const o = decideOutcome({ loadError: 'Error: Compilation failed: Unsupported statement', finalText: '', outputFound: false });
    expect(o.exitCode).toBe(1);
    expect(o.reason).toContain('load failed');
  });

  it('decideOutcome returns exit code 1 when the execution ends with an Error text and no error is expected', () => {
    const o = decideOutcome({ finalText: 'Error: ITER_END: No active iterator', outputFound: true });
    expect(o.exitCode).toBe(1);
    expect(o.reason).toContain('execution error');
  });

  it('decideOutcome returns exit code 0 when the execution error contains the expected error text', () => {
    const o = decideOutcome({
      finalText: 'Error: Invalid regular expression: /[unclosed/: Unterminated character class',
      outputFound: true,
      expectError: 'Invalid regular expression'
    });
    expect(o.exitCode).toBe(0);
    expect(o.reason).toBe('expected error');
  });

  it('decideOutcome returns exit code 1 when an expected error is not raised', () => {
    const o = decideOutcome({ finalText: 'Execution completed', outputFound: true, expectError: 'Invalid regular expression' });
    expect(o.exitCode).toBe(1);
    expect(o.reason).toContain('expected error not raised');
  });

  it('decideOutcome returns exit code 0 when the execution completed without an output file', () => {
    const o = decideOutcome({ finalText: 'Execution completed with result: 42', outputFound: false });
    expect(o.exitCode).toBe(0);
    expect(o.reason).toBe('completed (no output)');
  });

  it('decideOutcome returns exit code 0 for a completed execution with output', () => {
    const o = decideOutcome({ finalText: 'Execution completed', outputFound: true });
    expect(o.exitCode).toBe(0);
    expect(o.reason).toBe('completed');
  });

  it('should return planPath from parseClientArgs for --plan=, with programPath undefined and responses empty', () => {
    expect(parseClientArgs(['--plan=tddab/sample-plan.md'])).toEqual({
      programPath: undefined,
      responses: [],
      expectError: undefined,
      planPath: 'tddab/sample-plan.md'
    });
  });

  it.each([
    [['--plan=p.md', '--expect-error=Boom']],
    [['--expect-error=Boom', '--plan=p.md']],
  ])('should read --plan= and --expect-error= together in either order: %j', (argv) => {
    expect(parseClientArgs(argv)).toEqual({ programPath: undefined, responses: [], expectError: 'Boom', planPath: 'p.md' });
  });

  it('should return from decideOutcome exit code 1 with the reason "plan rejected: <text>" when the input carries a planError', () => {
    const o = decideOutcome({ planError: 'line 3: Block "01" missing <intro> tag', finalText: '', outputFound: false });
    expect(o).toEqual({ exitCode: 1, reason: 'plan rejected: line 3: Block "01" missing <intro> tag' });
  });

  it('should return from decideOutcome exit code 1 with the reason "task error: <text>" when the input carries a taskError', () => {
    const o = decideOutcome({ taskError: 'No phase marker in the prompt: hello', finalText: '', outputFound: false });
    expect(o).toEqual({ exitCode: 1, reason: 'task error: No phase marker in the prompt: hello' });
  });

  it('should return the scenario name from parseClientArgs for --scenario=', () => {
    expect(parseClientArgs(['--scenario=all'])).toEqual({ programPath: undefined, responses: [], scenario: 'all' });
  });

  it('should return from decideOutcome exit code 1 with the reason "scenario failed: <text>" when the input carries a scenarioError', () => {
    const o = decideOutcome({ scenarioError: 'GREEN-GATE: all true: phases: expected RED; got GREEN', finalText: 'Execution completed', outputFound: true });
    expect(o).toEqual({ exitCode: 1, reason: 'scenario failed: GREEN-GATE: all true: phases: expected RED; got GREEN' });
  });

  it('defaultSandboxPath resolves the given working directory', () => {
    expect(defaultSandboxPath('test/integration')).toBe(resolve('test/integration'));
    expect(defaultSandboxPath('/tmp/x/../y')).toBe('/tmp/y');
  });
});
