import { describe, it, expect } from 'vitest';
import { compile } from './compiler.js';

const wrap = (body: string) => `function main() {\n${body}\n}`;
// line 1 is `function main() {`, so the third line of the body is line 4
const OPERATOR_LINE = 4;
const UNSUPPORTED_OPERATOR = 'Unsupported operator: ';
const ASSIGNMENT_IN_EXPRESSION = 'write it as its own statement';
const NEEDS_VARIABLE = '++ and -- need a variable';

const compileBody = (lines: string[]) => compile(wrap(lines.join('\n')));

describe('compiler: unsupported operators are compile errors', () => {
  it('should fail to compile `var r = a ?? b;` with an error that names the operator `??` and its line', () => {
    const r = compileBody(['var a = 1;', 'var b = 2;', 'var r = a ?? b;']);

    expect(r.success).toBe(false);
    expect(r.errors[0].message).toContain(UNSUPPORTED_OPERATOR + '??');
    expect(r.errors[0].line).toBe(OPERATOR_LINE);
    expect(r.errors[0].character).toBeGreaterThan(0);
  });

  it('should fail to compile `var r = "k" in o;` naming `in`', () => {
    const r = compileBody(['var o = { k: 1 };', 'var r = "k" in o;']);

    expect(r.success).toBe(false);
    expect(r.errors[0].message).toContain(UNSUPPORTED_OPERATOR + 'in');
  });

  it.each(['|', '&', '^', '<<', '>>'])('should fail to compile the bitwise operator %s', (operator) => {
    const r = compileBody(['var a = 1;', `var r = a ${operator} 2;`]);

    expect(r.success).toBe(false);
    expect(r.errors[0].message).toContain(UNSUPPORTED_OPERATOR + operator);
  });

  it('should fail to compile `var r = a ** 2;` naming `**`', () => {
    const r = compileBody(['var a = 3;', 'var r = a ** 2;']);

    expect(r.success).toBe(false);
    expect(r.errors[0].message).toContain(UNSUPPORTED_OPERATOR + '**');
  });

  it('should fail to compile an assignment inside an expression `var r = (x = 1);` with a message that says an assignment is written as its own statement', () => {
    const r = compileBody(['var x = 0;', 'var r = (x = 1);']);

    expect(r.success).toBe(false);
    expect(r.errors[0].message).toContain(ASSIGNMENT_IN_EXPRESSION);
  });

  it('should fail to compile `for (i = 0; i < 3; i = i + 1) { }` with the same assignment message', () => {
    const r = compileBody(['var i = 0;', 'for (i = 0; i < 3; i = i + 1) { }']);

    expect(r.success).toBe(false);
    expect(r.errors[0].message).toContain(ASSIGNMENT_IN_EXPRESSION);
  });

  it('should fail to compile `var r = ~a;` naming `~`', () => {
    const r = compileBody(['var a = 1;', 'var r = ~a;']);

    expect(r.success).toBe(false);
    expect(r.errors[0].message).toContain(UNSUPPORTED_OPERATOR + '~');
  });

  it('should fail to compile `a[0]++;` with a message that says `++` needs a variable', () => {
    const r = compileBody(['var a = [1];', 'a[0]++;']);

    expect(r.success).toBe(false);
    expect(r.errors[0].message).toContain(NEEDS_VARIABLE);
  });
});
