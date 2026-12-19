import { describe, it, expect } from 'vitest';
import { compile } from './compiler.js';
import { OpCode } from './bytecode.js';

const wrap = (body: string) => `function main() {\n${body}\n}`;
const storedNames = (body: string): unknown[] =>
  compile(wrap(body)).bytecode.filter(i => i.op === OpCode.STORE).map(i => i.arg);

describe('compiler: every declarator of a variable statement', () => {
  it('should emit a STORE for each declarator of `var a = 1, b = 2;`, in source order', () => {
    expect(storedNames('var a = 1, b = 2;')).toEqual(['a', 'b']);
  });

  it('should emit a STORE only for the initialized declarators of `var a, b = 2, c;`', () => {
    expect(storedNames('var a, b = 2, c;')).toEqual(['b']);
  });
});
