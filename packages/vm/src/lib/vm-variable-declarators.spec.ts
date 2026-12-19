import { describe, it, expect } from 'vitest';
import { VM } from './vm.js';
import { compile } from '@cvm/parser';

const run = (body: string) => new VM().execute(compile(`function main() {\n${body}\n}`).bytecode);

describe('VM + compiler: every declarator of a variable statement', () => {
  it('should give `b` the value 2 when `var a = 1, b = 2; console.log(b);` runs in the VM', () => {
    const state = run('var a = 1, b = 2;\nconsole.log(b);');

    expect(state.status).toBe('complete');
    expect(state.output).toEqual(['2']);
  });

  it('should let a later declarator read an earlier one: `var a = 2, b = a + 1;` prints 3', () => {
    const state = run('var a = 2, b = a + 1;\nconsole.log(b);');

    expect(state.status).toBe('complete');
    expect(state.output).toEqual(['3']);
  });
});
