// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2025-2026 Ladislav Sopko

/**
 * Runs a CVM program in the real VM, with the real storage, against a test CC; type-checks a program.
 * Test support only.
 */

import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as ts from 'typescript';
import { createCVMArray, type CVMValue } from '@cvm/types';
import { VMManager, type FileSystemService } from '@cvm/vm';
import { FileStorageAdapter } from '@cvm/storage';
import type { CvmCC } from './plan-cc.js';

export interface ProgramRun {
  prompts: string[];
  output: string[];
  files: Record<string, string>;
}

const PROMPT_LIMIT = 500;
const PROGRAM_ID = 'program';
const EXECUTION_ID = 'run';

/** The disk of the program, in memory. */
class MemoryFileSystem implements FileSystemService {
  constructor(readonly files: Record<string, string>) {}

  listFiles(): CVMValue {
    return createCVMArray([]);
  }

  readFile(filePath: string): string | null {
    return Object.prototype.hasOwnProperty.call(this.files, filePath) ? this.files[filePath] : null;
  }

  writeFile(filePath: string, content: string): boolean {
    this.files[filePath] = content;
    return true;
  }
}

export async function runInVm(source: string, cc: CvmCC, files: Record<string, string> = {}): Promise<ProgramRun> {
  const storageDir = await mkdtemp(join(tmpdir(), 'cvm-run-'));
  const fileSystem = new MemoryFileSystem({ ...files });
  const vm = new VMManager(new FileStorageAdapter(storageDir), fileSystem);
  try {
    await vm.initialize();
    await vm.loadProgram(PROGRAM_ID, source);
    await vm.startExecution(PROGRAM_ID, EXECUTION_ID);
    const prompts: string[] = [];
    let result = await vm.getNext(EXECUTION_ID);
    while (result.type === 'waiting') {
      if (prompts.length === PROMPT_LIMIT) {
        throw new Error(`The program asked more than ${PROMPT_LIMIT} prompts; the last: ${prompts[prompts.length - 1]}`);
      }
      const prompt = result.message ?? '';
      prompts.push(prompt);
      result = await vm.reportCCResult(EXECUTION_ID, cc(prompt));
    }
    if (result.type === 'error') {
      throw new Error(result.error ?? 'The program ended in an error without a message');
    }
    return { prompts, output: await vm.getExecutionOutput(EXECUTION_ID), files: fileSystem.files };
  } finally {
    await vm.dispose();
    await rm(storageDir, { recursive: true, force: true });
  }
}

/** The diagnostics of a CVM program checked as strict TypeScript, as "line N: message"; empty when clean. */
export function typeCheckProgram(path: string): string[] {
  const program = ts.createProgram([path], {
    noEmit: true,
    strict: true,
    target: ts.ScriptTarget.ES2022,
    lib: ['lib.es2022.d.ts'],
    types: [],
  });
  return ts.getPreEmitDiagnostics(program).map(diagnostic => {
    const message = ts.flattenDiagnosticMessageText(diagnostic.messageText, '\n');
    if (diagnostic.file === undefined || diagnostic.start === undefined) {
      return message;
    }
    const { line } = diagnostic.file.getLineAndCharacterOfPosition(diagnostic.start);
    return `line ${line + 1}: ${message}`;
  });
}
