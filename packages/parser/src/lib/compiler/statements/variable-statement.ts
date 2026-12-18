// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2025-2026 Ladislav Sopko

import * as ts from 'typescript';
import { OpCode } from '../../bytecode.js';
import { StatementVisitor } from '../visitor-types.js';

export const compileVariableStatement: StatementVisitor<ts.VariableStatement> = (
  node,
  state,
  { compileExpression }
) => {
  // every declarator, in source order; one without an initializer emits nothing
  for (const decl of node.declarationList.declarations) {
    if (decl.initializer) {
      compileExpression(decl.initializer);
      state.emit(OpCode.STORE, decl.name.getText());
    }
  }
};
