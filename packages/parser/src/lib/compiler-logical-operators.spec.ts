import { describe, it, expect } from 'vitest';
import { compile } from './compiler.js';
import { OpCode, type Instruction } from './bytecode.js';

// && and || short-circuit: the right operand sits after a conditional jump, no AND / OR opcode
const indexOf = (bytecode: Instruction[], op: OpCode): number => bytecode.findIndex(inst => inst.op === op);
const count = (bytecode: Instruction[], op: OpCode): number => bytecode.filter(inst => inst.op === op).length;

describe('Compiler - Logical Operators', () => {
  describe('short-circuit shape', () => {
    it('should compile `a && b` without `OpCode.AND`, with a `JUMP_IF_FALSE` whose target is inside the bytecode', () => {
      const { bytecode } = compile('function main() {\n  var a = true;\n  var b = false;\n  var r = a && b;\n}');

      const jump = indexOf(bytecode, OpCode.JUMP_IF_FALSE);
      expect(count(bytecode, OpCode.AND)).toBe(0);
      expect(jump).toBeGreaterThanOrEqual(0);
      expect(bytecode[jump].arg).toBeGreaterThan(jump);
      expect(bytecode[jump].arg).toBeLessThanOrEqual(bytecode.length);
    });

    it('should compile `a || b` without `OpCode.OR`, with a `JUMP_IF_TRUE` whose target is inside the bytecode', () => {
      const { bytecode } = compile('function main() {\n  var a = true;\n  var b = false;\n  var r = a || b;\n}');

      const jump = indexOf(bytecode, OpCode.JUMP_IF_TRUE);
      expect(count(bytecode, OpCode.OR)).toBe(0);
      expect(jump).toBeGreaterThanOrEqual(0);
      expect(bytecode[jump].arg).toBeGreaterThan(jump);
      expect(bytecode[jump].arg).toBeLessThanOrEqual(bytecode.length);
    });
  });

  describe('AND (&&) operator', () => {
    it('should compile simple AND expression', () => {
      const source = `
        function main() {
          let result = true && false;
        }
        main();
      `;
      
      const result = compile(source);
      
      expect(result.success).toBe(true);
      expect(result.errors).toHaveLength(0);
      
      const bytecode = result.bytecode;
      expect(bytecode).toContainEqual({ op: OpCode.PUSH, arg: true });
      expect(bytecode).toContainEqual({ op: OpCode.PUSH, arg: false });
      expect(count(bytecode, OpCode.AND)).toBe(0);
      expect(count(bytecode, OpCode.JUMP_IF_FALSE)).toBe(1);
      expect(bytecode).toContainEqual({ op: OpCode.STORE, arg: 'result' });
    });

    it('should compile AND with variable operands', () => {
      const source = `
        function main() {
          let a = true;
          let b = false;
          let result = a && b;
        }
        main();
      `;
      
      const result = compile(source);
      
      expect(result.success).toBe(true);
      expect(result.errors).toHaveLength(0);
      
      const bytecode = result.bytecode;
      expect(bytecode).toContainEqual({ op: OpCode.LOAD, arg: 'a' });
      expect(bytecode).toContainEqual({ op: OpCode.LOAD, arg: 'b' });
      expect(count(bytecode, OpCode.AND)).toBe(0);
      expect(count(bytecode, OpCode.JUMP_IF_FALSE)).toBe(1);
    });

    it('should compile chained AND expressions', () => {
      const source = `
        function main() {
          let result = true && false && true;
        }
        main();
      `;
      
      const result = compile(source);
      
      expect(result.success).toBe(true);
      expect(result.errors).toHaveLength(0);
      
      const bytecode = result.bytecode;
      // Should compile as (true && false) && true
      expect(count(bytecode, OpCode.AND)).toBe(0);
      expect(count(bytecode, OpCode.JUMP_IF_FALSE)).toBe(2);
    });

    it('should compile AND in if condition', () => {
      const source = `
        function main() {
          if (true && false) {
            console.log("yes");
          }
        }
        main();
      `;
      
      const result = compile(source);
      
      expect(result.success).toBe(true);
      expect(result.errors).toHaveLength(0);
      
      const bytecode = result.bytecode;
      // one jump for the && and one for the if
      expect(count(bytecode, OpCode.AND)).toBe(0);
      expect(count(bytecode, OpCode.JUMP_IF_FALSE)).toBe(2);
    });
  });

  describe('OR (||) operator', () => {
    it('should compile simple OR expression', () => {
      const source = `
        function main() {
          let result = true || false;
        }
        main();
      `;
      
      const result = compile(source);
      
      expect(result.success).toBe(true);
      expect(result.errors).toHaveLength(0);
      
      const bytecode = result.bytecode;
      expect(bytecode).toContainEqual({ op: OpCode.PUSH, arg: true });
      expect(bytecode).toContainEqual({ op: OpCode.PUSH, arg: false });
      expect(count(bytecode, OpCode.OR)).toBe(0);
      expect(count(bytecode, OpCode.JUMP_IF_TRUE)).toBe(1);
      expect(bytecode).toContainEqual({ op: OpCode.STORE, arg: 'result' });
    });

    it('should compile OR with expressions', () => {
      const source = `
        function main() {
          let result = (5 > 3) || (2 < 1);
        }
        main();
      `;
      
      const result = compile(source);
      
      expect(result.success).toBe(true);
      expect(result.errors).toHaveLength(0);
      
      const bytecode = result.bytecode;
      expect(bytecode).toContainEqual({ op: OpCode.GT });
      expect(bytecode).toContainEqual({ op: OpCode.LT });
      expect(count(bytecode, OpCode.OR)).toBe(0);
      expect(count(bytecode, OpCode.JUMP_IF_TRUE)).toBe(1);
    });

    it('should compile mixed AND/OR expressions', () => {
      const source = `
        function main() {
          let result = true && false || true;
        }
        main();
      `;
      
      const result = compile(source);
      
      expect(result.success).toBe(true);
      expect(result.errors).toHaveLength(0);
      
      const bytecode = result.bytecode;
      // AND has higher precedence than OR: (true && false) is the left operand of ||
      const andJump = indexOf(bytecode, OpCode.JUMP_IF_FALSE);
      const orJump = indexOf(bytecode, OpCode.JUMP_IF_TRUE);
      expect(count(bytecode, OpCode.AND) + count(bytecode, OpCode.OR)).toBe(0);
      expect(andJump).toBeGreaterThanOrEqual(0);
      expect(andJump).toBeLessThan(orJump);
    });
  });

  describe('NOT (!) operator', () => {
    it('should compile NOT expression', () => {
      const source = `
        function main() {
          let result = !true;
        }
        main();
      `;
      
      const result = compile(source);
      
      expect(result.success).toBe(true);
      expect(result.errors).toHaveLength(0);
      
      const bytecode = result.bytecode;
      expect(bytecode).toContainEqual({ op: OpCode.PUSH, arg: true });
      expect(bytecode).toContainEqual({ op: OpCode.NOT });
      expect(bytecode).toContainEqual({ op: OpCode.STORE, arg: 'result' });
    });

    it('should compile NOT with variable', () => {
      const source = `
        function main() {
          let flag = false;
          let result = !flag;
        }
        main();
      `;
      
      const result = compile(source);
      
      expect(result.success).toBe(true);
      expect(result.errors).toHaveLength(0);
      
      const bytecode = result.bytecode;
      expect(bytecode).toContainEqual({ op: OpCode.LOAD, arg: 'flag' });
      expect(bytecode).toContainEqual({ op: OpCode.NOT });
    });

    it('should compile double negation', () => {
      const source = `
        function main() {
          let result = !!42;
        }
        main();
      `;
      
      const result = compile(source);
      
      expect(result.success).toBe(true);
      expect(result.errors).toHaveLength(0);
      
      const bytecode = result.bytecode;
      const notOps = bytecode.filter(inst => inst.op === OpCode.NOT);
      expect(notOps).toHaveLength(2);
    });

    it('should compile NOT in complex expression', () => {
      const source = `
        function main() {
          let result = !(true && false);
        }
        main();
      `;
      
      const result = compile(source);
      
      expect(result.success).toBe(true);
      expect(result.errors).toHaveLength(0);
      
      const bytecode = result.bytecode;
      expect(count(bytecode, OpCode.AND)).toBe(0);
      expect(count(bytecode, OpCode.JUMP_IF_FALSE)).toBe(1);
      expect(bytecode).toContainEqual({ op: OpCode.NOT });
    });
  });

  describe('Complex logical expressions', () => {
    it('should compile expression with parentheses correctly', () => {
      const source = `
        function main() {
          let result = true || (false && true);
        }
        main();
      `;
      
      const result = compile(source);
      
      expect(result.success).toBe(true);
      expect(result.errors).toHaveLength(0);
      
      // (false && true) is the right operand of ||: its jump sits between the || jump and its target
      const bytecode = result.bytecode;
      const orJump = indexOf(bytecode, OpCode.JUMP_IF_TRUE);
      const andJump = indexOf(bytecode, OpCode.JUMP_IF_FALSE);
      expect(orJump).toBeGreaterThanOrEqual(0);
      expect(andJump).toBeGreaterThan(orJump);
      expect(andJump).toBeLessThan(bytecode[orJump].arg);
    });

    it('should compile logical operators with comparisons', () => {
      const source = `
        function main() {
          let x = 5;
          let y = 10;
          let result = (x > 3) && (y < 20) || (x == y);
        }
        main();
      `;
      
      const result = compile(source);
      
      expect(result.success).toBe(true);
      expect(result.errors).toHaveLength(0);
      
      const bytecode = result.bytecode;
      expect(bytecode).toContainEqual({ op: OpCode.GT });
      expect(bytecode).toContainEqual({ op: OpCode.LT });
      expect(bytecode).toContainEqual({ op: OpCode.EQ });
      expect(count(bytecode, OpCode.AND) + count(bytecode, OpCode.OR)).toBe(0);
      expect(count(bytecode, OpCode.JUMP_IF_FALSE)).toBe(1);
      expect(count(bytecode, OpCode.JUMP_IF_TRUE)).toBe(1);
    });

    it('should compile NOT with other operators', () => {
      const source = `
        function main() {
          let result = !true || false && true;
        }
        main();
      `;
      
      const result = compile(source);
      
      expect(result.success).toBe(true);
      expect(result.errors).toHaveLength(0);
      
      // NOT has highest precedence, then AND, then OR: (!true) || (false && true)
      const bytecode = result.bytecode;
      const notIndex = indexOf(bytecode, OpCode.NOT);
      const orJump = indexOf(bytecode, OpCode.JUMP_IF_TRUE);
      const andJump = indexOf(bytecode, OpCode.JUMP_IF_FALSE);

      expect(notIndex).toBeGreaterThanOrEqual(0);
      expect(notIndex).toBeLessThan(orJump);
      expect(andJump).toBeGreaterThan(orJump);
      expect(andJump).toBeLessThan(bytecode[orJump].arg);
    });
  });

  describe('Logical operators in control flow', () => {
    it('should compile logical operators in while condition', () => {
      const source = `
        function main() {
          let i = 0;
          while (i < 10 && i != 5) {
            i = i + 1;
          }
        }
        main();
      `;
      
      const result = compile(source);
      
      expect(result.success).toBe(true);
      expect(result.errors).toHaveLength(0);
      
      const bytecode = result.bytecode;
      expect(bytecode).toContainEqual({ op: OpCode.LT });
      expect(bytecode).toContainEqual({ op: OpCode.NEQ });
      // one jump for the && and one for the loop
      expect(count(bytecode, OpCode.AND)).toBe(0);
      expect(count(bytecode, OpCode.JUMP_IF_FALSE)).toBe(2);
    });

    it('should compile nested if with logical operators', () => {
      const source = `
        function main() {
          if (true || false) {
            if (!false) {
              console.log("nested");
            }
          }
        }
        main();
      `;
      
      const result = compile(source);
      
      expect(result.success).toBe(true);
      expect(result.errors).toHaveLength(0);
      
      const bytecode = result.bytecode;
      expect(count(bytecode, OpCode.OR)).toBe(0);
      expect(count(bytecode, OpCode.JUMP_IF_TRUE)).toBe(1);
      expect(bytecode).toContainEqual({ op: OpCode.NOT });
      const jumpIfFalseOps = bytecode.filter(inst => inst.op === OpCode.JUMP_IF_FALSE);
      expect(jumpIfFalseOps.length).toBeGreaterThanOrEqual(2);
    });
  });
});