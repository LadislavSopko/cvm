#!/usr/bin/env node
/**
 * MCP test client for CVM using the official SDK
 *
 * Three modes (see test/programs/RUNNING_TESTS.md and test/programs/tddab/README.md):
 * - <program.ts> [answers…]   a CVM program, answered with the fixed list
 * - --plan=<plan.md>          the real planexecutor on a plan, answered as a model that does every task
 * - --scenario=<name>|all     the planexecutor scenarios of plan-scenarios.ts, each checked against its phases
 */

import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';
import { readFileSync, rmSync } from 'fs';
import { join } from 'path';
import { parseClientArgs, decideOutcome, defaultSandboxPath, ClientArgs, Outcome } from '../../packages/integration/src/e2e-outcome.js';
import { createPlanCC } from '../../packages/mcp-server/src/lib/testing/plan-cc.js';
import { SCENARIO_PLAN_DIR, checkScenario, findScenarios, type PlanScenario } from '../../packages/mcp-server/src/lib/testing/plan-scenarios.js';

const PROGRESS_PATH = '.cvm/uplan-progress.json';
// the client runs from test/integration
const SCENARIO_PLANS = join('../..', SCENARIO_PLAN_DIR);

type NextAnswer = (taskText: string) => string;

interface Loaded {
  planError?: string;
  loadError?: string;
}

interface Run {
  executionId: string;
  finalText: string;
  prompts: string[];
  startError?: string;
  taskError?: string;
}

// the text of the first content item of a tool result
const firstText = (content: unknown): string => {
  const first: unknown = Array.isArray(content) ? content[0] : undefined;
  return typeof first === 'object' && first !== null && 'text' in first && typeof first.text === 'string' ? first.text : '';
};

// the answers of a plain program: the next of the fixed list
const answersFromList = (responses: string[]): NextAnswer => {
  let responseIndex = 0;
  return () => {
    if (responseIndex >= responses.length) {
      throw new Error('No more responses available for CC prompt');
    }
    return responses[responseIndex++];
  };
};

class CVMMcpTestClient {
  private client: Client;
  private transport: StdioClientTransport;
  private runs = 0;

  constructor() {
    const clientOptions = process.env.CVM_E2E_PROTOCOL === 'legacy' ? {} : { versionNegotiation: { mode: 'auto' as const } };
    this.client = new Client({ name: 'cvm-test-client', version: '1.0.0' }, clientOptions);

    // Connect to CVM server via stdio
    // Run server from current directory (test/integration)
    this.transport = new StdioClientTransport({
      command: 'node',
      args: ['../../apps/cvm-server/dist/main.cjs'],
      env: {
        ...process.env,
        CVM_STORAGE: 'file',
        CVM_DATA_DIR: '.cvm',
        CVM_LOG_LEVEL: process.env.CVM_LOG_LEVEL || 'info',
        CVM_SANDBOX_PATHS: process.env.CVM_SANDBOX_PATHS || defaultSandboxPath(process.cwd())
      }
    });
  }

  async connect(): Promise<void> {
    await this.client.connect(this.transport);
    console.log(`✓ Connected to CVM server\n✓ Protocol era: ${this.client.getProtocolEra()} (${this.client.getNegotiatedProtocolVersion()})\n`);
  }

  private async textOf(name: string, args: Record<string, unknown>): Promise<{ text: string; isError: boolean }> {
    const result = await this.client.callTool({ name, arguments: args });
    const text = firstText(result.content);
    return { text, isError: result.isError === true || text.startsWith('Error:') };
  }

  private nextId(prefix: string): string {
    this.runs = this.runs + 1;
    return `${prefix}-${Date.now()}-${this.runs}`;
  }

  private async loadProgram(programPath: string, programId: string): Promise<Loaded> {
    console.log(`Loading program: ${programPath}`);
    const load = await this.textOf('load', { programId, source: readFileSync(programPath, 'utf-8') });
    if (load.isError) {
      console.error('✗ Program load failed:', load.text);
      return { loadError: load.text };
    }
    console.log('✓ Program loaded:', load.text, '\n');
    return {};
  }

  // the real planexecutor on a plan, from a clean progress file
  private async loadPlan(planPath: string, programId: string, log: boolean): Promise<Loaded> {
    rmSync(PROGRESS_PATH, { force: true });
    const parsed = await this.textOf('parsePlan', { filePath: planPath });
    if (parsed.isError) {
      console.error('✗ Plan rejected:', parsed.text);
      return { planError: parsed.text };
    }
    const load = await this.textOf('loadFile', { programId, filePath: '@planexecutor' });
    if (load.isError) {
      console.error('✗ Program load failed:', load.text);
      return { loadError: load.text };
    }
    if (log) {
      console.log(`✓ Plan parsed: ${planPath}\n✓ Program loaded: ${load.text}\n`);
    }
    return {};
  }

  // start an execution and answer each task until it ends
  private async execute(programId: string, nextAnswer: NextAnswer, log: boolean): Promise<Run> {
    const executionId = this.nextId('exec');
    const start = await this.textOf('start', { programId, executionId });
    if (start.isError) {
      console.error('✗ Execution start failed:', start.text);
      return { executionId, finalText: '', prompts: [], startError: start.text };
    }
    if (log) {
      console.log('✓ Execution started:', start.text, '\n');
    }
    const prompts: string[] = [];
    for (;;) {
      const taskText = (await this.textOf('getTask', { executionId })).text;
      if (taskText === 'Execution completed' || taskText.startsWith('Execution completed with result:')) {
        if (log) {
          console.log('✓ Execution completed successfully!\n');
        }
        return { executionId, finalText: taskText, prompts };
      }
      if (taskText.startsWith('Error:')) {
        console.error('✗ Execution error:', taskText);
        return { executionId, finalText: taskText, prompts };
      }
      prompts.push(taskText);
      let response: string;
      try {
        response = nextAnswer(taskText);
      } catch (err) {
        const taskError = err instanceof Error ? err.message : String(err);
        console.error('✗ Task error:', taskError);
        return { executionId, finalText: taskText, prompts, taskError };
      }
      const submitted = await this.textOf('submitTask', { executionId, result: response });
      if (log) {
        console.log(`CC Prompt: "${taskText}"\nResponding: "${response}"\n✓ Response submitted: ${submitted.text}\n`);
      }
    }
  }

  private async outputFound(executionId: string): Promise<boolean> {
    // Check output file in test/integration/.cvm/outputs/
    const outputPath = join(process.cwd(), '.cvm/outputs', `${executionId}.output`);
    console.log(`Checking output file: ${outputPath}`);
    // Give it a moment to write
    await new Promise(resolve => setTimeout(resolve, 500));
    try {
      const output = readFileSync(outputPath, 'utf-8');
      console.log(`\n=== Program Output ===\n${output}\n===================\n\n✓ Output file verified!`);
      return true;
    } catch {
      console.log('(no output file: program printed nothing)');
      return false;
    }
  }

  async runTest({ programPath, responses, expectError, planPath, scenario }: ClientArgs): Promise<Outcome> {
    console.log('=== CVM MCP Test Client ===\n');
    try {
      if (scenario !== undefined) {
        return await this.runScenarios(scenario);
      }
      const programId = this.nextId('test');
      const loaded = planPath !== undefined
        ? await this.loadPlan(planPath, programId, true)
        : await this.loadProgram(programPath ?? '', programId);
      if (loaded.planError !== undefined || loaded.loadError !== undefined) {
        return decideOutcome({ ...loaded, finalText: '', outputFound: false, expectError });
      }
      const run = await this.execute(programId, planPath !== undefined ? createPlanCC() : answersFromList(responses), true);
      if (run.startError !== undefined || run.taskError !== undefined) {
        return decideOutcome({ startError: run.startError, taskError: run.taskError, finalText: run.finalText, outputFound: false, expectError });
      }
      return decideOutcome({ finalText: run.finalText, outputFound: await this.outputFound(run.executionId), expectError });
    } finally {
      await this.cleanup();
    }
  }

  // each scenario: the planexecutor on its plan, answered by its override, prompts checked against its phases;
  // the run stops at the first scenario that fails (testing-principles 6.3)
  private async runScenarios(name: string): Promise<Outcome> {
    const scenarios = findScenarios(name);
    if (scenarios.length === 0) {
      return decideOutcome({ scenarioError: `no scenario named "${name}"`, finalText: '', outputFound: false });
    }
    for (const scenario of scenarios) {
      const problem = await this.scenarioProblem(scenario);
      if (problem !== undefined) {
        console.log(`✗ ${scenario.name} — ${problem}`);
        return decideOutcome({ scenarioError: `${scenario.name}: ${problem}`, finalText: '', outputFound: false });
      }
      console.log(`✓ ${scenario.name}`);
    }
    console.log(`\nScenarios: ${scenarios.length}/${scenarios.length} passed`);
    return decideOutcome({ finalText: 'Execution completed', outputFound: true });
  }

  // what is wrong with one scenario's run; undefined when its prompts are as it says
  private async scenarioProblem(scenario: PlanScenario): Promise<string | undefined> {
    const programId = this.nextId('scenario');
    const loaded = await this.loadPlan(join(SCENARIO_PLANS, scenario.plan), programId, false);
    const loadProblem = loaded.planError ?? loaded.loadError;
    if (loadProblem !== undefined) {
      return loadProblem;
    }
    const run = await this.execute(programId, createPlanCC(scenario.override), false);
    return run.startError ?? run.taskError ??
      (run.finalText.startsWith('Error:') ? run.finalText : checkScenario(scenario, run.prompts));
  }

  async cleanup(): Promise<void> {
    await this.transport.close();
    console.log('\n✓ Disconnected from server');
  }
}

// Run test if called directly
const clientArgs = parseClientArgs(process.argv.slice(2));

if (clientArgs.programPath === undefined && clientArgs.planPath === undefined && clientArgs.scenario === undefined) {
  console.error('Usage: mcp-test-client.ts <program.ts> [response1] [response2] ...');
  console.error('       mcp-test-client.ts --plan=<plan.md>');
  console.error('       mcp-test-client.ts --scenario=<name>|all');
  console.error('Example: mcp-test-client.ts test.ts "Alice" "25"');
  process.exit(1);
}

const client = new CVMMcpTestClient();

client.connect()
  .then(() => client.runTest(clientArgs))
  .then((outcome) => {
    console.log(`${outcome.exitCode === 0 ? '✓' : '✗'} Outcome: ${outcome.reason}`);
    process.exit(outcome.exitCode);
  })
  .catch((err) => {
    console.error('Test failed:', err);
    process.exit(1);
  });
