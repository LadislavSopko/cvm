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
  [ts.SyntaxKind.AmpersandAmpersandToken]: OpCode.AND,
  [ts.SyntaxKind.BarBarToken]: OpCode.OR,
};

const isAssignment = (kind: ts.SyntaxKind): boolean =>
  kind >= ts.SyntaxKind.FirstAssignment && kind <= ts.SyntaxKind.LastAssignment;

export const compileBinaryExpression: ExpressionVisitor<ts.BinaryExpression> = (
  node,
  state,
  { compileExpression, reportError }
) => {
  const operator = node.operatorToken.kind;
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
