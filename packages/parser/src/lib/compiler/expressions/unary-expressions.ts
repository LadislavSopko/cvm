// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2025-2026 Ladislav Sopko

import * as ts from 'typescript';
import { OpCode } from '../../bytecode.js';
import { ExpressionVisitor } from '../visitor-types.js';

const UNSUPPORTED_OPERATOR = 'Unsupported operator: ';
const NEEDS_VARIABLE = '++ and -- need a variable';

export const compilePrefixUnaryExpression: ExpressionVisitor<ts.PrefixUnaryExpression> = (
  node,
  state,
  { compileExpression, reportError }
) => {
  switch (node.operator) {
    case ts.SyntaxKind.ExclamationToken:
      compileExpression(node.operand);
      state.emit(OpCode.NOT);
      break;
    case ts.SyntaxKind.MinusToken:
      compileExpression(node.operand);
      state.emit(OpCode.UNARY_MINUS);
      break;
    case ts.SyntaxKind.PlusToken:
      compileExpression(node.operand);
      state.emit(OpCode.UNARY_PLUS);
      break;
    case ts.SyntaxKind.PlusPlusToken:
    case ts.SyntaxKind.MinusMinusToken:
      if (!ts.isIdentifier(node.operand)) {
        return reportError(node, NEEDS_VARIABLE);
      }
      state.emit(OpCode.PUSH, node.operand.text);
      // false = pre-increment / pre-decrement
      state.emit(node.operator === ts.SyntaxKind.PlusPlusToken ? OpCode.INC : OpCode.DEC, false);
      break;
    default:
      return reportError(node, UNSUPPORTED_OPERATOR + ts.tokenToString(node.operator));
  }
};

export const compilePostfixUnaryExpression: ExpressionVisitor<ts.PostfixUnaryExpression> = (
  node,
  state,
  { reportError }
) => {
  if (!ts.isIdentifier(node.operand)) {
    return reportError(node, NEEDS_VARIABLE);
  }
  // a postfix operator is always ++ or --; true = post-increment / post-decrement
  state.emit(OpCode.PUSH, node.operand.text);
  state.emit(node.operator === ts.SyntaxKind.PlusPlusToken ? OpCode.INC : OpCode.DEC, true);
};
