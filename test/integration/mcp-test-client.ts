#!/usr/bin/env node
/**
 * MCP test client for CVM using the official SDK
 */

import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';
import { readFileSync, rmSync } from 'fs';
import { join } from 'path';
import { parseClientArgs, decideOutcome, defaultSandboxPath, ClientArgs, Outcome } from '../../packages/integration/src/e2e-outcome.js';
import { createPlanCC } from '../../packages/mcp-server/src/lib/testing/plan-cc.js';

const PROGRESS_PATH = '.cvm/uplan-progress.json';

type NextAnswer = (taskText: string) => string;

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

  async runTest({ programPath, responses, expectError, planPath }: ClientArgs): Promise<Outcome> {
    console.log('=== CVM MCP Test Client ===\n');

    try {
      const programId = 'test-' + Date.now();
      let nextAnswer: NextAnswer;
      let load: { text: string; isError: boolean };

      if (planPath !== undefined) {
        // plan mode: the real planexecutor on the plan, answered as a model would
        rmSync(PROGRESS_PATH, { force: true });
        console.log(`Parsing plan: ${planPath}`);
        const parsed = await this.textOf('parsePlan', { filePath: planPath });
        if (parsed.isError) {
          console.error('✗ Plan rejected:', parsed.text);
          return decideOutcome({ planError: parsed.text, finalText: '', outputFound: false, expectError });
        }
        console.log('✓ Plan parsed:', parsed.text);
        load = await this.textOf('loadFile', { programId, filePath: '@planexecutor' });
        nextAnswer = createPlanCC();
      } else {
        console.log(`Loading program: ${programPath}`);
        load = await this.textOf('load', { programId, source: readFileSync(programPath ?? '', 'utf-8') });
        nextAnswer = answersFromList(responses);
      }
      const loadText = load.text;
      if (load.isError) {
        console.error('✗ Program load failed:', loadText);
        return decideOutcome({ loadError: loadText, finalText: '', outputFound: false, expectError });
      }
      console.log('✓ Program loaded:', loadText);
      console.log();

      // Start execution
      const executionId = 'exec-' + Date.now();
      console.log(`Starting execution: ${executionId}`);
      const startResult = await this.client.callTool({
        name: 'start',
        arguments: { programId, executionId }
      });
      const startText = firstText(startResult.content);
      if (startResult.isError || startText.startsWith('Error:')) {
        console.error('✗ Execution start failed:', startText);
        return decideOutcome({ startError: startText, finalText: '', outputFound: false, expectError });
      }
      console.log('✓ Execution started:', startText);
      console.log();

      // Process CC calls
      let done = false;
      let finalText = '';

      while (!done) {
        const taskResult = await this.client.callTool({
          name: 'getTask',
          arguments: { executionId }
        });
        
        const taskText = firstText(taskResult.content);

        if (taskText === 'Execution completed' || taskText.startsWith('Execution completed with result:')) {
          console.log('✓ Execution completed successfully!\n');
          finalText = taskText;
          done = true;
        } else if (taskText.startsWith('Error:')) {
          console.error('✗ Execution error:', taskText);
          finalText = taskText;
          done = true;
        } else {
          // Must be a CC prompt
          console.log(`CC Prompt: "${taskText}"`);
          
          let response: string;
          try {
            response = nextAnswer(taskText);
          } catch (err) {
            const taskError = err instanceof Error ? err.message : String(err);
            console.error('✗ Task error:', taskError);
            return decideOutcome({ taskError, finalText: taskText, outputFound: false, expectError });
          }
          console.log(`Responding: "${response}"`);
          
          const submitResult = await this.client.callTool({
            name: 'submitTask',
            arguments: { executionId, result: response }
          });
          console.log('✓ Response submitted:', firstText(submitResult.content));
          console.log();
        }
      }

      // Check output file in test/integration/.cvm/outputs/
      const outputPath = join(process.cwd(), '.cvm/outputs', `${executionId}.output`);
      console.log(`Checking output file: ${outputPath}`);
      
      // Give it a moment to write
      await new Promise(resolve => setTimeout(resolve, 500));
      
      let outputFound = false;
      try {
        const output = readFileSync(outputPath, 'utf-8');
        outputFound = true;
        console.log('\n=== Program Output ===');
        console.log(output);
        console.log('===================\n');
        console.log('✓ Output file verified!');
      } catch {
        console.log('(no output file: program printed nothing)');
      }

      return decideOutcome({ finalText, outputFound, expectError });

    } finally {
      await this.cleanup();
    }
  }

  async cleanup(): Promise<void> {
    await this.transport.close();
    console.log('\n✓ Disconnected from server');
  }
}

// Run test if called directly
const args = process.argv.slice(2);

const clientArgs = parseClientArgs(args);

if (clientArgs.programPath === undefined && clientArgs.planPath === undefined) {
  console.error('Usage: mcp-test-client.ts <program.ts> [response1] [response2] ...');
  console.error('       mcp-test-client.ts --plan=<plan.md>');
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