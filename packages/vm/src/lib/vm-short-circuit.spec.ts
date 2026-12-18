import { describe, it, expect } from 'vitest';
import { compile } from '@cvm/parser';
import { VM } from './vm.js';

const compileMain = (body: string) => {
  const result = compile(`function main() {\n${body}\n}`);
  expect(result.errors).toEqual([]);
  return result.bytecode;
};
const run = (body: string) => new VM().execute(compileMain(body));

describe('VM + compiler: && and || short-circuit', () => {
  it('should complete `var x = null; var r = x !== null && x.k; console.log(r);` printing "false"', () => {
    const state = run('var x = null;\nvar r = x !== null && x.k;\nconsole.log(r);');

    expect(state.status).toBe('complete');
    expect(state.output).toEqual(['false']);
  });

  it('should complete `var r = false && CC("never");` without waiting for a CC', () => {
    const state = run('var r = false && CC("never");');

    expect(state.status).toBe('complete');
  });

  it('should complete `var r = true || CC("never");` without waiting for a CC', () => {
    const state = run('var r = true || CC("never");');

    expect(state.status).toBe('complete');
  });

  it('should ask exactly one CC, "ask", for `var a = false && CC("never"); var b = true && CC("ask"); console.log(b);` and print the submitted value after `resume`', () => {
    const vm = new VM();
    const bytecode = compileMain('var a = false && CC("never");\nvar b = true && CC("ask");\nconsole.log(b);');

    const asked = vm.execute(bytecode);
    const done = vm.resume(asked, 'answer', bytecode);

    expect(asked.status).toBe('waiting_cc');
    expect(asked.ccPrompt).toBe('ask');
    expect(done.status).toBe('complete');
    expect(done.output).toEqual(['answer']);
  });

  it('should return the left value when it decides and the right one otherwise: `var x = null; console.log((x && x.k) + "|" + (x || "d"));` prints "null|d"', () => {
    const state = run('var x = null;\nconsole.log((x && x.k) + "|" + (x || "d"));');

    expect(state.status).toBe('complete');
    expect(state.output).toEqual(['null|d']);
  });

  it('should evaluate the left operand exactly once and the right one not at all: `var n = 0; var r = (n++ > 5) && CC("never"); console.log(n);` prints 1 without waiting for a CC', () => {
    const state = run('var n = 0;\nvar r = (n++ > 5) && CC("never");\nconsole.log(n);');

    expect(state.status).toBe('complete');
    expect(state.output).toEqual(['1']);
  });

  it('should keep the precedence of `||` over `&&` operands: `var x = null; console.log(true || x.k && x.k);` prints "true"', () => {
    const state = run('var x = null;\nconsole.log(true || x.k && x.k);');

    expect(state.status).toBe('complete');
    expect(state.output).toEqual(['true']);
  });

  it('should chain three operands: `var x = null; console.log(x !== null && x.k && x.k.j);` prints "false"', () => {
    const state = run('var x = null;\nconsole.log(x !== null && x.k && x.k.j);');

    expect(state.status).toBe('complete');
    expect(state.output).toEqual(['false']);
  });

  it('should work as a loop condition with `continue` and `break` still landing on their targets', () => {
    const state = run([
      'var items = [{ n: 1 }, { n: 2 }, { n: 3 }];',
      'var i = 0;',
      'var sum = 0;',
      'while (i < items.length && items[i].n > 0) {',
      '  i = i + 1;',
      '  if (i === 2) {',
      '    continue;',
      '  }',
      '  sum = sum + items[i - 1].n;',
      '  if (i > 10) {',
      '    break;',
      '  }',
      '}',
      'console.log(sum);',
    ].join('\n'));

    expect(state.status).toBe('complete');
    expect(state.output).toEqual(['4']);
  });
});
