// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2025-2026 Ladislav Sopko

import * as ts from 'typescript';
import { OpCode } from '../../bytecode.js';
import { ExpressionVisitor } from '../visitor-types.js';

const ASSIGNMENT_IN_EXPRESSION = 'Assignment inside an expression is not supported: write it as its own statement';
const UNSUPPORTED_OPERATOR = 'Unsupported operator: ';

const BINARY_OPCODES: Partial<Record<ts.SyntaxKind, OpCode>> = {
  [ts.SyntaxKind.PlusToken]: OpCode.ADD, // the VM decides number or string at run time
  [ts.SyntaxKind.MinusToken]: OpCode.SUB,
  [ts.SyntaxKind.AsteriskToken]: OpCode.MUL,
  [ts.SyntaxKind.SlashToken]: OpCode.DIV,
  [ts.SyntaxKind.PercentToken]: OpCode.MOD,
  [ts.SyntaxKind.EqualsEqualsToken]: OpCode.EQ,
  [ts.SyntaxKind.ExclamationEqualsToken]: OpCode.NEQ,
  [ts.SyntaxKind.LessThanToken]: OpCode.LT,
  [ts.SyntaxKind.GreaterThanToken]: OpCode.GT,
  [ts.SyntaxKind.LessThanEqualsToken]: OpCode.LTE,
  [ts.SyntaxKind.GreaterThanEqualsToken]: OpCode.GTE,
  [ts.SyntaxKind.EqualsEqualsEqualsToken]: OpCode.EQ_STRICT,
  [ts.SyntaxKind.ExclamationEqualsEqualsToken]: OpCode.NEQ_STRICT,
};

// && skips its right operand when the left one is falsy, || when it is truthy
const SHORT_CIRCUIT_JUMPS: Partial<Record<ts.SyntaxKind, OpCode>> = {
  [ts.SyntaxKind.AmpersandAmpersandToken]: OpCode.JUMP_IF_FALSE,
  [ts.SyntaxKind.BarBarToken]: OpCode.JUMP_IF_TRUE,
};

const isAssignment = (kind: ts.SyntaxKind): boolean =>
  kind >= ts.SyntaxKind.FirstAssignment && kind <= ts.SyntaxKind.LastAssignment;

export const compileBinaryExpression: ExpressionVisitor<ts.BinaryExpression> = (
  node,
  state,
  { compileExpression, reportError }
) => {
  const operator = node.operatorToken.kind;

  // a && b:  <a> STORE t  LOAD t  JUMP_IF_FALSE L1  <b>  JUMP L2  L1: LOAD t  L2:
  // a || b:  the same with JUMP_IF_TRUE. The jump pops the value it tests, so L1 loads it again.
  const skipJump = SHORT_CIRCUIT_JUMPS[operator];
  if (skipJump !== undefined) {
    const leftValue = state.generateTempVar();
    compileExpression(node.left);
    state.emit(OpCode.STORE, leftValue);
    state.emit(OpCode.LOAD, leftValue);
    const toLeft = state.emit(skipJump, -1);
    compileExpression(node.right);
    const toEnd = state.emit(OpCode.JUMP, -1);
    state.patchJump(toLeft, state.currentAddress());
    state.emit(OpCode.LOAD, leftValue);
    state.patchJump(toEnd, state.currentAddress());
    return;
  }

  const opcode = BINARY_OPCODES[operator];

  // refused before the operands are compiled, so no bytecode is emitted for the node
  if (opcode === undefined) {
    if (isAssignment(operator)) {
      return reportError(node, ASSIGNMENT_IN_EXPRESSION);
    }
    return reportError(node, UNSUPPORTED_OPERATOR + ts.tokenToString(operator));
  }

  compileExpression(node.left);
  compileExpression(node.right);
  state.emit(opcode);
};
