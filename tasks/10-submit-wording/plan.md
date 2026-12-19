# TDDAB Plan: planexecutor gates in JSON, prompts that end in submitTask, and the plant to test it
**Date:** 2026-12-18

<mission>
PROJECT: CVM (Cognitive Virtual Machine), an Nx monorepo at the repository root, TypeScript 5.8, ESM
with `"moduleResolution": "nodenext"` (EVERY relative import ends in `.js`, also for a `.ts` file),
Vitest 3, Node 22 (`.nvmrc`). Packages and their one-way dependencies:
`packages/parser` (the compiler: TypeScript source → bytecode; depends on `@cvm/types`) →
`packages/vm` (the bytecode VM, `VMManager`, the sandboxed file system; depends on parser, types,
storage) → `packages/mcp-server` (the MCP tools, `parsePlan`, the plan parser; depends on vm, parser,
storage, types) → `apps/cvm-server` (the published server; its `vite.config.ts` copies
`apps/cvm-server/programs/planexecutor.ts` to `dist/programs`). `packages/integration` holds
cross-package tests and `e2e-outcome.ts`, the helper of the end-to-end client
`test/integration/mcp-test-client.ts`, which `test/programs/run-all-tests.sh` runs once per CVM
program against the built server over MCP stdio. Tests sit beside their code as `*.spec.ts`, named
`it('should ...')` inside a `describe`.

WHAT A CVM PROGRAM IS. A TypeScript file with one `function main()`. The compiler compiles ONLY the
body of `main`; the VM runs it until `CC(prompt)`, stops, and the string given to the `submitTask`
tool becomes the value `CC` returns. The state is serialized to storage at every `CC`. The VM is a
subset of TypeScript written in this repository, and these facts hold for the whole plan:
- there are no user functions: a call to anything but `CC`, `fs.readFile`, `fs.writeFile`,
  `fs.listFiles`, `JSON.parse`, `JSON.stringify`, `Object.keys`, `console.log` and the methods of
  `packages/parser/src/lib/compiler/expressions/method-table.ts` is a compile error, so all logic of
  a program is inline in `main()`;
- every variable is global to the program, whatever block declares it;
- `JSON.parse` of text that is not JSON gives `null` (it does not throw); `fs.readFile` of a missing
  file gives `null`;
- reading a property of `null` or `undefined` is a runtime error; a runtime error in the instruction
  right before a `CC` replaces the prompt with a text that starts with `ERROR:`;
- `obj[key]` with a computed key, `=== true`, `=== false`, `indexOf`, `lastIndexOf`, `substring`,
  `push`, `join`, `length`, the ternary and string + number concatenation work.

GOAL (GitHub issue #14). Models end their turn after writing text instead of calling `submitTask`,
because the prompts of `apps/cvm-server/programs/planexecutor.ts` ask for written output. Decisions,
all taken with the owner:
- every prompt opens with one sentence that says the task ends with one `submitTask` call and what
  its result is, and no prompt asks for text ("Output", "Respond", "before responding", "Report");
- a TDDAB block runs RED → GREEN → GREEN-GATE → VERIFY → UPDATE MEMORY BANK → COMMIT; a step block
  runs EXECUTE → VERIFY → UPDATE MEMORY BANK → COMMIT; the phases CROSS-CHECK and RE-VERIFY no longer
  exist;
- GREEN-GATE and VERIFY are gates with the same loop: the result is a JSON object with one key per
  item, each `true` or `false`; the PROGRAM computes the verdict; an answer that is not valid is asked
  again with the reason; an item at `false` leads to a FIX that names the failed items, then the same
  gate again. No model writes `passed` or `failed`;
- GREEN-GATE has one key per test of the block (`redKeys`); `true` = the test exists and passes.
  VERIFY has the keys `c1`, `c2`, … one per success criterion, listed numbered in the prompt;
- the verification is in layers: the program type-checked as regular TypeScript, with the content of
  `uplan.json` typed; its scenarios run in the real VM; one automated run through MCP in
  `test/programs/run-all-tests.sh`. The program is NOT run in Node: the real VM is the proof;
- the compiler refuses what it does not handle, compiles every declarator and short-circuits `&&` / `||`,
  because the program is written in that language.

The seven programs of `test/programs/11-tddab/` are hand-written look-alikes of an old executor: they
prove VM features and are NOT touched. The plugin `dev` and its commands are not part of this
repository.

PROBLEMATIC TODAY, DECLARED: `ast-grep scan` reports `no-todo-without-issue-typescript` five times
(`packages/mcp-server/src/lib/mcp-server.ts` lines 317 and 356,
`test/programs/10-regex/regex-literal-basic.ts:21`,
`test/programs/10-regex/regex-literal-comprehensive.ts:63`,
`test/programs/99-issues/fix-domain-tests-factories.ts:19`); shellcheck reports four warnings
(`test/programs/run-all-tests.sh:32`, `:33` twice, `test/programs/run-test.sh:71`). Both are removed by
this work, where it first touches those files; until then they are the only findings allowed.

## Shared Capabilities
| Capability (what it does) | Owner (path + symbol) | Consumed by |
|---|---|---|
| Report a compile error at a node | `packages/parser/src/lib/compiler/visitor-types.ts`: `CompilerContext.reportError` — EXISTS (inventory) | `packages/parser/src/lib/compiler/` |
| A unique temporary variable name | `packages/parser/src/lib/compiler-state.ts`: `CompilerState.generateTempVar` — EXISTS | `compiler/expressions/binary-expression.ts` |
| Split the success of a block into items | `packages/mcp-server/src/lib/tddab-parser.ts`: `parseTddabPlan` → `TddabBlock.success: string[]` — EXISTS (inventory) | `uplan.ts` |
| Build the content of `uplan.json` from a parsed plan | `packages/mcp-server/src/lib/uplan.ts`: `buildUplan`, `toUplanBlock`, `toRedKey`, `findDuplicateRedKey`, `deducePlanType` — NEW (moved out of `mcp-server.ts`) | `mcp-server.ts` (`parsePlan`), `planexecutor.spec.ts`, `tddab-e2e.spec.ts` |
| Run a CVM program in the real VM | `@cvm/vm`: `VMManager` (`loadProgram`, `startExecution`, `getNext`, `reportCCResult`, `getExecutionOutput`) + `@cvm/storage`: `FileStorageAdapter` — EXISTS (inventory) | `testing/plan-run.ts` |
| Run a CVM program in the VM against a test CC and collect its prompts; type-check a program | `packages/mcp-server/src/lib/testing/plan-run.ts`: `runInVm`, `typeCheckProgram` — NEW | `planexecutor.spec.ts`, `tddab-e2e.spec.ts` |
| Answer a prompt of the planexecutor as a model would | `packages/mcp-server/src/lib/testing/plan-cc.ts`: `createPlanCC`, `phaseOf`, `templateOf` — NEW | `planexecutor.spec.ts`, `tddab-e2e.spec.ts`, `test/integration/mcp-test-client.ts` |
| Drive the built server over MCP stdio | `test/integration/mcp-test-client.ts` + `packages/integration/src/e2e-outcome.ts`: `parseClientArgs`, `decideOutcome` — EXISTS (inventory) | `test/programs/run-all-tests.sh` |

## Design principles
- KISS: one gate loop, written the same way for GREEN-GATE and VERIFY; one test CC, one way to run a
  program. If a piece cannot be explained in one sentence it is too complex.
- DRY: the mapping parsed plan → uplan is written once (`uplan.ts`) and every test that needs a uplan
  calls it; the loop that drives a program is written once (`plan-run.ts`). The gate loop inside
  `planexecutor.ts` is the one repetition the VM forces (no functions): its copies are kept
  line-for-line equal.
- A capability is implemented once (principles 2.1): nothing in the Shared Capabilities table is
  written a second time; a test never rebuilds a uplan or a red key by hand.
- The base is generic (principles 3.2): `runInVm` and `typeCheckProgram` take any CVM program, not
  only the planexecutor.
- SRP: `uplan.ts` changes when the format of `uplan.json` changes; `plan-cc.ts` when the prompt format
  changes; `plan-run.ts` when the way to run a program changes; `mcp-server.ts` keeps only the tools.
- OCP: a new phase is one more entry in the phase markers of `plan-cc.ts`; the runner is not edited.
- LSP: the in-memory file system of the runner keeps the promises of `FileSystemService` (`null` for
  a missing file, `true` after a write).
- ISP: the test CC is `(prompt: string) => string`; the runner asks nothing more of it.
- DIP: the runner receives the CC and the files; the program depends only on the CVM platform (`CC`,
  `fs`, `console`, `JSON`).

## Code rules
- A RED test fails: it does not compile, because what it uses does not exist yet, or it runs and fails. Run it and read the result — do not work it out. A test that passes is not a RED: change its data (a date, an id, an input), never its assertions, run it again, and name it in the answer. Nothing is written to make a RED compile: no stand-in type, no local interface, no cast, no edit of generated code — testing-principles.md 1.1, 2.1
- The plan ends with 0 errors and 0 warnings. Nothing is pre-existing: what is problematic is declared in this mission; any other failure met during the execution — a test, a warning, the environment — is fixed in FIX with Protocol D — principles.md 6.1
- GREEN, EXECUTE and FIX: write the code, build it, run the focused tests, and fix what the compiler, the analyzers and the tests report. Do not simulate them in the reasoning: a red build costs seconds, a long reasoning costs minutes — principles.md 7.1
- Every relative import ends in `.js` — CLAUDE.md, "ESM Import Requirements".
- A file touched is left with zero warnings; no `@ts-ignore`, no `eslint-disable`, no `.skip`, no loosened config — principles.md 6.1.
- No error is swallowed: an unsupported construct is a compile error with its line and column, never bytecode that does something else — principles.md 4.2.
- A fixed value has one home: each text a prompt repeats is one named `var` at the top of `main()`, and each test reads the constant it checks from one place — code-principles.md 3.6.
- What the compiler can check is typed; no assertion that a value is there (`!`), no `any` added to pass the type-check — code-principles.md 3.3.
- Code that nothing uses is deleted, not commented out — code-principles.md 4.10.
- A test proves one behaviour, goes through the public surface (for the program: prompts out, answers in) and has one action — testing-principles.md 1.1, 1.4, 1.5.
- Test objects come from the shared builders (`buildUplan`, `createPlanCC`); a test states only the value its behaviour depends on — testing-principles.md 5.1, 5.2.
- A double replaces only what is not the subject: the model is replaced by the test CC, the disk by an in-memory file system; the VM, the storage serialization and the compiler are real — testing-principles.md 4.1, 4.2.
- Tests are Vitest `*.spec.ts` beside their code, `describe` + `it('should …')` — overlays/typescript/testing.md and the repository's convention.

## Commands
Every command runs from the repository root; one that needs another folder runs in a subshell — `(cd web && npm test)` — so the next one still starts from the root.
Node 22 is required and the shell's default may be older: start each command with
`source ~/.nvm/nvm.sh && nvm use 22 >/dev/null &&` when `node -v` is not v22.
- Gate (TypeScript): `npx nx run-many --target=typecheck --all --skip-nx-cache && npx nx run-many --target=lint --all`
- Gate (ast-grep): `ast-grep scan --globs '!externals/**' --globs '!**/src/api/**'`
- Gate (scripts): `git ls-files -z '*.sh' | xargs -0 -r shellcheck --severity=warning`
- Fast tests: `npx nx run-many --target=test --all --nxBail --skip-nx-cache -- --bail=1`
No criterion of this plan needs a running service: the end-to-end client starts the built server by itself.
</mission>

<block id="01-compiler-unsupported-operators">
## TDDAB-1: Report unsupported operators as compile errors

<intro>
Capability: refuse an operator the compiler does not handle. The inventory found nothing that does
it: `packages/parser/src/lib/compiler/expressions/binary-expression.ts` and
`packages/parser/src/lib/compiler/expressions/unary-expressions.ts` end their `switch` with
`default: break`, so `a ?? b`, `a in b`, `a | b`, an assignment inside an expression (`x = (y = 1)`,
`for (i = 0; i < 3; i = i + 1)`) and `++` on something that is not a variable compile to bytecode
that drops the operation. The handled binary operators are `+ - * / % == != < > <= >= === !== && ||`;
the handled unary ones are `! - + ++ --` on a prefix and `++ --` on a postfix, `++` / `--` only on an
identifier. Assignment as a STATEMENT (`x = 1;`, `x += 1;`, `a[i] = v;`, `o.p = v;`) is compiled by
`packages/parser/src/lib/compiler/statements/expression-statement.ts` and is not touched.
This block makes every other case a compile error through `reportError` (it throws, and
`compiler.ts` records message, line, column). It also removes the five TODO findings the mission
declares, so that the ast-grep gate is green from this block on.
Files: the two expression files above; new tests in
`packages/parser/src/lib/compiler-unsupported-operators.spec.ts`;
`packages/mcp-server/src/lib/mcp-server.ts` (two comments); three comments in `test/programs`.
Focused run: `npx nx test @cvm/parser --skip-nx-cache -- compiler-unsupported-operators.spec.ts --bail=1`.
</intro>

<red>
- test: should fail to compile `var r = a ?? b;` with an error that names the operator `??` and its line — fails now: `compile` returns success and bytecode without the operation
- test: should fail to compile `var r = "k" in o;` naming `in` — fails now: `compile` returns success
- test: should fail to compile each bitwise operator `|`, `&`, `^`, `<<`, `>>` (one parametrized test) — fails now: `compile` returns success
- test: should fail to compile `var r = a ** 2;` naming `**` — fails now: `compile` returns success
- test: should fail to compile an assignment inside an expression `var r = (x = 1);` with a message that says an assignment is written as its own statement — fails now: `compile` returns success
- test: should fail to compile `for (i = 0; i < 3; i = i + 1) { }` with the same assignment message — fails now: `compile` returns success and the loop never updates `i`
- test: should fail to compile `var r = ~a;` naming `~` — fails now: `compile` returns success
- test: should fail to compile `a[0]++;` with a message that says `++` needs a variable — fails now: `compile` returns success and emits nothing for it
</red>

### Implementation
```typescript
// packages/parser/src/lib/compiler/expressions/binary-expression.ts
// default: → reportError(node, …) instead of break. Two messages, each a single named constant in this file:
//   assignment tokens (=, +=, -=, *=, /=, %= and any other *= form: ts.SyntaxKind.FirstAssignment..LastAssignment)
//     → "Assignment inside an expression is not supported: write it as its own statement"
//   anything else → `Unsupported operator: ${ts.tokenToString(operator)}`
// Check the operator BEFORE compiling the operands, so no bytecode is emitted for a refused node.

// packages/parser/src/lib/compiler/expressions/unary-expressions.ts
// prefix and postfix default: → reportError(node, `Unsupported operator: ${ts.tokenToString(node.operator)}`)
// ++ / -- with an operand that is not an identifier → reportError(node, "++ and -- need a variable")
// (today the `if (ts.isIdentifier(...))` has no else)
```
Trap: `compileExpressionStatement` handles assignment and compound assignment itself and returns
early, so the new `default` is reached only when an assignment is nested in an expression or sits in
a `for` header.

The TODO findings, removed without changing behaviour:
- `packages/mcp-server/src/lib/mcp-server.ts:317` and `:356`: the comment becomes a statement of
  fact, "not tracked: always 0" / "not tracked", with no TODO word (there is no issue to link);
- `test/programs/10-regex/regex-literal-basic.ts:21` and
  `test/programs/10-regex/regex-literal-comprehensive.ts:63`: the comments use TODO as a noun; write
  "to-do" instead;
- `test/programs/99-issues/fix-domain-tests-factories.ts:19`: reword to "Hardcoded list, kept while
  the CVM issue this program reproduces is open".

If a test or a criterion fails, the cause is found with Protocol D — `${CLAUDE_PLUGIN_ROOT}/commands/mind-sets/debug-protocol.md`, read in full — before any change.

<success>
- [ ] An unsupported binary or unary operator, an assignment inside an expression and `++` / `--` on a non-variable are compile errors with line and column; no `default: break` is left in `binary-expression.ts` and `unary-expressions.ts`
- [ ] The handled operators and the assignment statements compile as before: the existing specs `compiler-arithmetic.spec.ts`, `compiler-comparison.spec.ts`, `compiler-new-operators.spec.ts`, `compiler-compound-assignment.spec.ts`, `compiler-array-set.spec.ts`, `compiler-unary.spec.ts` of `packages/parser/src/lib/` pass without an edit
- [ ] `ast-grep scan --globs '!externals/**' --globs '!**/src/api/**'` reports no finding
- [ ] Gate: `npx nx run-many --target=typecheck --all --skip-nx-cache && npx nx run-many --target=lint --all` · `ast-grep scan --globs '!externals/**' --globs '!**/src/api/**'` → exit 0
- [ ] Block tests: `npx nx test @cvm/parser --skip-nx-cache -- --bail=1` → all pass
- [ ] Regression: `npx nx run-many --target=test --all --nxBail --skip-nx-cache -- --bail=1` → all pass
</success>
</block>

<block id="02-compiler-all-declarators">
## TDDAB-2: Compile every declarator of a variable statement

<intro>
Capability: compile `var a = 1, b = 2;`. The inventory found it half done:
`packages/parser/src/lib/compiler/statements/variable-statement.ts` compiles
`node.declarationList.declarations[0]` only, so `b` stays undefined in silence, while
`packages/parser/src/lib/compiler/statements/for-statement.ts` already loops over every declaration
of its initializer. This block makes the variable statement do the same. A declarator without an
initializer emits nothing, as today (reading it gives undefined).
Files: `packages/parser/src/lib/compiler/statements/variable-statement.ts`; new tests in
`packages/parser/src/lib/compiler-variable-declarators.spec.ts` (bytecode) and
`packages/vm/src/lib/vm-variable-declarators.spec.ts` (compiled and executed, in the style of
`packages/vm/src/lib/vm-compiler-integration.spec.ts`: `compile` from `@cvm/parser`, then
`new VM().execute(bytecode)`).
Focused run: `npx nx test @cvm/parser --skip-nx-cache -- compiler-variable-declarators.spec.ts --bail=1`
and `npx nx test @cvm/vm --skip-nx-cache -- vm-variable-declarators.spec.ts --bail=1`.
</intro>

<red>
- test: should emit a STORE for each declarator of `var a = 1, b = 2;`, in source order — fails now: only `STORE a` is emitted
- test: should emit a STORE only for the initialized declarators of `var a, b = 2, c;` — fails now: nothing is emitted, because the first declarator has no initializer
- test: should give `b` the value 2 when `var a = 1, b = 2; console.log(b);` runs in the VM — fails now: the output is "undefined"
- test: should let a later declarator read an earlier one: `var a = 2, b = a + 1;` prints 3 — fails now: the output is "undefined"
</red>

### Implementation
```typescript
// packages/parser/src/lib/compiler/statements/variable-statement.ts
// for (const decl of node.declarationList.declarations) — initializer ? compileExpression + STORE decl.name.getText() : nothing
```

If a test or a criterion fails, the cause is found with Protocol D — `${CLAUDE_PLUGIN_ROOT}/commands/mind-sets/debug-protocol.md`, read in full — before any change.

<success>
- [ ] Every initialized declarator of a variable statement is compiled, in source order
- [ ] Gate: `npx nx run-many --target=typecheck --all --skip-nx-cache && npx nx run-many --target=lint --all` · `ast-grep scan --globs '!externals/**' --globs '!**/src/api/**'` → exit 0
- [ ] Block tests: `npx nx test @cvm/parser --skip-nx-cache -- --bail=1 && npx nx test @cvm/vm --skip-nx-cache -- --bail=1` → all pass
- [ ] Regression: `npx nx run-many --target=test --all --nxBail --skip-nx-cache -- --bail=1` → all pass
</success>
</block>

<block id="03-compiler-short-circuit">
## TDDAB-3: Short-circuit the logical operators

<intro>
Capability: `a && b` evaluates `b` only when `a` is truthy, `a || b` only when `a` is falsy, as in
TypeScript. Today `packages/parser/src/lib/compiler/expressions/binary-expression.ts` compiles both
operands and then emits `OpCode.AND` / `OpCode.OR`, whose handlers
(`packages/vm/src/lib/handlers/logical.ts`) pick one of two values already computed: `x !== null &&
x.k` reads `x.k` on null and fails with "Cannot read property", and `ok || CC("…")` always asks.
The inventory found the pieces: `OpCode.JUMP_IF_FALSE`, `OpCode.JUMP_IF_TRUE`, `OpCode.JUMP`,
`OpCode.STORE`, `OpCode.LOAD`, `CompilerState.generateTempVar()` and `CompilerState.patchJump()` —
the ternary (`compiler/expressions/conditional-expression.ts`) and the `switch`
(`compiler/statements/switch-statement.ts`) already use them. There is no DUP opcode and none is
added: the left value is kept in a temporary variable. The handlers of `AND` and `OR` and the opcodes
stay, because programs already stored keep their old bytecode.
Files: `packages/parser/src/lib/compiler/expressions/binary-expression.ts`;
`packages/parser/src/lib/compiler-logical-operators.spec.ts` and
`packages/parser/src/lib/compiler-undefined.spec.ts:78` (they assert that the bytecode contains
`OpCode.AND` / `OpCode.OR`: those assertions change to the new shape, the behaviours they name stay);
new tests in `packages/vm/src/lib/vm-short-circuit.spec.ts` (compiled with `compile` from
`@cvm/parser`, run with `new VM().execute`, as `packages/vm/src/lib/vm-logical-operators-integration.spec.ts` does).
Focused run: `npx nx test @cvm/parser --skip-nx-cache -- compiler-logical-operators.spec.ts --bail=1`
and `npx nx test @cvm/vm --skip-nx-cache -- vm-short-circuit.spec.ts --bail=1`.
</intro>

<red>
- test: should compile `a && b` without `OpCode.AND`, with a `JUMP_IF_FALSE` whose target is inside the bytecode — fails now: the bytecode contains `AND` and no jump
- test: should compile `a || b` without `OpCode.OR`, with a `JUMP_IF_TRUE` whose target is inside the bytecode — fails now: the bytecode contains `OR` and no jump
- test: should complete `var x = null; var r = x !== null && x.k; console.log(r);` printing "false" — fails now: the run ends in error "Cannot read property 'k' of null"
- test: should complete `var r = false && CC("never");` without waiting for a CC — fails now: the status is `waiting_cc`
- test: should complete `var r = true || CC("never");` without waiting for a CC — fails now: the status is `waiting_cc`
- test: should ask exactly one CC, "ask", for `var a = false && CC("never"); var b = true && CC("ask"); console.log(b);` and print the submitted value after `resume` — fails now: the first prompt is "never"
- test: should return the left value when it decides and the right one otherwise: `var x = null; console.log((x && x.k) + "|" + (x || "d"));` prints "null|d" — fails now: the run ends in error "Cannot read property 'k' of null"
- test: should evaluate the left operand exactly once and the right one not at all: `var n = 0; var r = (n++ > 5) && CC("never"); console.log(n);` prints 1 without waiting for a CC — fails now: the status is `waiting_cc`
- test: should keep the precedence of `||` over `&&` operands: `var x = null; console.log(true || x.k && x.k);` prints "true" — fails now: the run ends in error "Cannot read property 'k' of null"
- test: should chain three operands: `var x = null; console.log(x !== null && x.k && x.k.j);` prints "false" — fails now: the run ends in error
- test: should work as a loop condition with `continue` and `break` still landing on their targets: a `while (i < items.length && items[i].n > 0)` over `[{n:1},{n:2},{n:3}]` that skips the second item with `continue` ends when `i` reaches the length and prints the sum 4 — fails now: the run ends in error reading `n` of undefined at `i === 3`
</red>

### Implementation
The bytecode, which is the decision of this block:
```typescript
// packages/parser/src/lib/compiler/expressions/binary-expression.ts — before the operands are compiled
// a && b:  <a>  STORE t  LOAD t  JUMP_IF_FALSE L1  <b>  JUMP L2  L1: LOAD t  L2:
// a || b:  <a>  STORE t  LOAD t  JUMP_IF_TRUE  L1  <b>  JUMP L2  L1: LOAD t  L2:
// t = state.generateTempVar(); jumps emitted with -1 and patched with state.patchJump(index, state.currentAddress())
// JUMP_IF_FALSE / JUMP_IF_TRUE pop the value they test, which is why it is loaded again at L1.
```
The other operators keep the path "left, right, opcode". Jump targets are absolute addresses, so a
logical expression inside a loop needs no entry in the loop's `JumpContext`.

If a test or a criterion fails, the cause is found with Protocol D — `${CLAUDE_PLUGIN_ROOT}/commands/mind-sets/debug-protocol.md`, read in full — before any change.

<success>
- [ ] `&&` and `||` short-circuit; the compiler emits no `OpCode.AND` and no `OpCode.OR`; their handlers are still in `packages/vm/src/lib/handlers/logical.ts`
- [ ] The values and the truth tables the logical operators had are unchanged: `packages/vm/src/lib/vm-logical-operators-integration.spec.ts` and `packages/vm/src/lib/vm-logical-operators.spec.ts` pass without an edit
- [ ] The CVM programs of the end-to-end suite behave as before: `npx nx run-many --target=build --all && bash test/programs/run-all-tests.sh` → exit 0 (this block changes the language every one of those programs is written in, so the whole suite runs here: the owner's decision of 2026-12-18, the suite is short)
- [ ] Gate: `npx nx run-many --target=typecheck --all --skip-nx-cache && npx nx run-many --target=lint --all` · `ast-grep scan --globs '!externals/**' --globs '!**/src/api/**'` → exit 0
- [ ] Block tests: `npx nx test @cvm/parser --skip-nx-cache -- --bail=1 && npx nx test @cvm/vm --skip-nx-cache -- --bail=1` → all pass
- [ ] Regression: `npx nx run-many --target=test --all --nxBail --skip-nx-cache -- --bail=1` → all pass
</success>
</block>

<block id="04-uplan-builder">
## TDDAB-4: Build uplan.json in one place, with the items of each block

<intro>
Capability: build the content of `.cvm/uplan.json` from a parsed plan. The inventory found it written
twice in `packages/mcp-server/src/lib/mcp-server.ts` — the single-file branch of the `parsePlan` tool
(around line 538) and the multi-file branch (around line 603) — with `deducePlanType`, `toRedKey`
and `findDuplicateRedKey` at the top of the same file, and copied by hand in the tests
(`planexecutor.spec.ts:12-27`, `tddab-e2e.spec.ts:57-67, :83-95, :172-185`). Each block of the uplan
has today `id`, `title`, `intro`, `red` (the tests joined as `- <test>` lines), `redKeys`, `success`
(the criteria joined as `- [ ] <criterion>` lines) and `planRef`; the criteria and the tests as
separate items are lost in the join, although `parseTddabPlan` (`tddab-parser.ts`, not touched)
already returns them as `TddabBlock.success: string[]` and `TddabBlock.redTests: string[]`.
This block moves the mapping to `packages/mcp-server/src/lib/uplan.ts`, adds the two arrays
`successItems` and `redItems` to each block, and makes both branches of `parsePlan` call it. The
strings `red` and `success` stay as they are. The hand copies in the two spec files named above are
replaced in blocks 06 and 07, which rewrite those files; here only `tddab-e2e.spec.ts` switches to
`toUplanBlock` (its second test, "should generate correct uplan.json structure from parsed plan",
asserts the mapping it writes by hand: it now asserts the output of `buildUplan`).
Files: new `packages/mcp-server/src/lib/uplan.ts` and `packages/mcp-server/src/lib/uplan.spec.ts`;
`packages/mcp-server/src/lib/mcp-server.ts`; `packages/mcp-server/src/lib/mcp-server-parseplan.spec.ts`
(one new test); `packages/mcp-server/src/lib/tddab-e2e.spec.ts`; `packages/mcp-server/src/index.ts`
(exports); `docs/PLAN_FORMAT.md` (the two new fields in the description of `uplan.json`).
Focused run: `npx nx test @cvm/mcp-server --skip-nx-cache -- uplan.spec.ts --bail=1`.
</intro>

<red>
- test: should give each block `successItems` equal to the criteria of the parsed block, one string per criterion without the `- [ ]` prefix, in order — fails now: `uplan.ts` does not exist
- test: should give each block `redItems` equal to the tests of the parsed block and `redKeys[i]` equal to `toRedKey(redItems[i])` — fails now: `uplan.ts` does not exist
- test: should keep `red` as the `- <test>` lines and `success` as the `- [ ] <criterion>` lines, joined with a newline — fails now: `uplan.ts` does not exist
- test: should deduce `type` "step" for a plan whose blocks are all action blocks and "tddab" otherwise, mixed plans included — fails now: `uplan.ts` does not exist
- test: should write `planRef` as `See <file> lines <start>-<end>` with the file given for the block — fails now: `uplan.ts` does not exist
- test: should set `sourceFiles` only when the plan has sub-files — fails now: `uplan.ts` does not exist
- test: should return the duplicated key from `findDuplicateRedKey` for two tests that normalize to the same key, and undefined when all differ — fails now: `uplan.ts` does not export it
- test: should write `successItems` and `redItems` in the `uplan.json` the `parsePlan` tool produces for a single-file plan and for a multi-file plan (two cases of one test in `mcp-server-parseplan.spec.ts`) — fails now: the written blocks have no such fields
</red>

### Implementation
```typescript
// packages/mcp-server/src/lib/uplan.ts
import type { TddabBlock, TddabPlan } from './tddab-parser.js';

export interface UplanBlock {
  id: string; title: string; intro: string;
  red: string; redItems: string[]; redKeys: string[];
  success: string; successItems: string[];
  planRef: string;
}
export interface Uplan {
  type: 'tddab' | 'step'; mission: string; sourceFile: string; sourceFiles?: string[]; blocks: UplanBlock[];
}
export function toRedKey(test: string): string;                       // moved from mcp-server.ts, unchanged
export function findDuplicateRedKey(redTests: string[]): string | undefined;   // moved, unchanged
export function deducePlanType(blocks: { isAction: boolean }[]): 'tddab' | 'step';   // moved, unchanged
export function toUplanBlock(block: TddabBlock, refFile: string): UplanBlock;
export function buildUplan(mission: string, sourceFile: string, blocks: { block: TddabBlock; refFile: string }[], sourceFiles?: string[]): Uplan;
// one form only, no overload. A single-file caller writes:
//   buildUplan(plan.mission, plan.sourceFile, plan.blocks.map(block => ({ block, refFile: plan.sourceFile })))
```
`mcp-server.ts`: both branches of `parsePlan` build `uplanData` with `buildUplan`; the three moved
functions and the inline object literals are deleted there; the duplicate-test check and the
duplicate-block-id check stay in the tool. `isAction` is read from the `TddabBlock`, so the multi-file
branch no longer copies it into its own block type. `index.ts` exports the functions and the two
interfaces of `uplan.ts`.

If a test or a criterion fails, the cause is found with Protocol D — `${CLAUDE_PLUGIN_ROOT}/commands/mind-sets/debug-protocol.md`, read in full — before any change.

<success>
- [ ] `uplan.json` blocks carry `successItems` and `redItems`; the mapping exists once, in `packages/mcp-server/src/lib/uplan.ts`; `mcp-server.ts` holds no `toRedKey`, `findDuplicateRedKey`, `deducePlanType` and no block literal
- [ ] `docs/PLAN_FORMAT.md` describes `successItems` and `redItems`
- [ ] Gate: `npx nx run-many --target=typecheck --all --skip-nx-cache && npx nx run-many --target=lint --all` · `ast-grep scan --globs '!externals/**' --globs '!**/src/api/**'` → exit 0
- [ ] Block tests: `npx nx test @cvm/mcp-server --skip-nx-cache -- --bail=1` → all pass
- [ ] Regression: `npx nx run-many --target=test --all --nxBail --skip-nx-cache -- --bail=1` → all pass
</success>
</block>

<block id="05-program-test-harness">
## TDDAB-5: Run a CVM program in the VM against a test CC and type-check it

<intro>
Capability: run a CVM program against scripted answers and collect what it asks. The inventory found
it written four times and only for the VM — `runVerdict`, `runBlock`, `stepPrompts` and inline loops
over `vm.getNext` / `vm.reportCCResult` in `packages/mcp-server/src/lib/planexecutor.spec.ts`, and in
`packages/mcp-server/src/lib/tddab-e2e.spec.ts` — with the answers chosen by searching words in the
prompt. `apps/cvm-server/programs/planexecutor.ts` is in no tsconfig: it starts with
`/// <reference no-default-lib="true"/>`, `declare function CC(prompt: string): string;` and
`declare var fs: any;`, and it reads `uplan.json` with `var data = JSON.parse(raw);`, so no tool
checks its types and a misspelt field is `undefined` in silence.
This block writes the harness once, in `packages/mcp-server/src/lib/testing/` (test support beside
the existing `packages/mcp-server/src/lib/test-transport.ts`), and makes the program type-check, the
content of `uplan.json` included. It does NOT change what the program does: only its head (the
reference line removed, the declarations typed, the two interfaces of `uplan.json` added), the
annotation of `data`, and whatever type annotation the strict check asks for inside `main()`. The
existing specs keep their own loops until blocks 06 and 07 rewrite them.
The harness is generic: it runs any CVM program source, in the real VM only. The phase markers of `plan-cc.ts` are the
headers the planexecutor writes today and keeps: `RED PHASE [`, `GREEN PHASE [`, `VERIFY PHASE [`,
`VERIFY [`, `FIX PHASE [`, `FIX [`, `UPDATE MEMORY BANK [`, `COMMIT PHASE [`, `COMMIT [`, `EXECUTE [`,
`FINAL REVIEW:`, plus `GREEN-GATE [`, which block 06 introduces.
Files: new `packages/mcp-server/src/lib/testing/plan-cc.ts`, `plan-run.ts`, `plan-cc.spec.ts`,
`plan-run.spec.ts`; `apps/cvm-server/programs/planexecutor.ts` (declarations only).
Focused run: `npx nx test @cvm/mcp-server --skip-nx-cache -- testing/ --bail=1`.
</intro>

<red>
- test: should return the phase of a prompt from the marker that comes first in it, for each marker of the list (one parametrized test: "RED PHASE [1/2] block …" → RED, "GREEN-GATE [1/2] …" → GREEN-GATE, "VERIFY [1/1] step …" → VERIFY, "FINAL REVIEW: …" → FINAL-REVIEW, and so on) — fails now: `plan-cc.ts` does not exist
- test: should find the phase when text precedes the marker ("This task ends with … PROJECT CONTEXT: … RED PHASE [1/1] …" → RED) — fails now: `plan-cc.ts` does not exist
- test: should throw, quoting the prompt, for a prompt that starts with "ERROR:" and for one with no marker — fails now: `plan-cc.ts` does not exist
- test: should return from `templateOf` the keys of the last JSON object of the prompt whose values are all null, and undefined when the prompt has none — fails now: `plan-cc.ts` does not exist
- test: should answer "done" to a prompt without a template and the template with every value true to a prompt with one — fails now: `createPlanCC` does not exist
- test: should give the override the phase, the prompt, the template and the 1-based occurrence of that phase, use its string when it returns one and the default when it returns undefined — fails now: `createPlanCC` does not exist
- test: should return from `runInVm` the prompts in order, the lines printed with `console.log` and the files written, for a small program that reads a file, asks two CCs and writes a file — fails now: `plan-run.ts` does not exist
- test: should give the program null from `fs.readFile` for a file that is not in the files given to `runInVm` — fails now: `plan-run.ts` does not exist
- test: should reject from `runInVm` with the compile errors of a program that does not compile — fails now: `plan-run.ts` does not exist
- test: should reject from `runInVm` with the runtime error of a program that fails — fails now: `plan-run.ts` does not exist
- test: should stop `runInVm` with an error after 500 prompts — fails now: `plan-run.ts` does not exist
- test: should report no diagnostics from `typeCheckProgram` for `apps/cvm-server/programs/planexecutor.ts` under strict — fails now: `typeCheckProgram` does not exist, and the file refuses the default library
- test: should report a diagnostic with its line from `typeCheckProgram` for a program that calls a method that does not exist on a string — fails now: `typeCheckProgram` does not exist
- test: should report a diagnostic from `typeCheckProgram` for a program that declares the type of its parsed data and reads a field that type does not have — fails now: `typeCheckProgram` does not exist
</red>

### Implementation
```typescript
// packages/mcp-server/src/lib/testing/plan-cc.ts
export type PlanPhase = 'RED' | 'GREEN' | 'GREEN-GATE' | 'VERIFY' | 'FIX' | 'MEMORY-BANK' | 'COMMIT' | 'EXECUTE' | 'FINAL-REVIEW';
export interface PlanTurn { phase: PlanPhase; prompt: string; template: string[] | undefined; occurrence: number; }
export type PlanOverride = (turn: PlanTurn) => string | undefined;
export type CvmCC = (prompt: string) => string;
export function phaseOf(prompt: string): PlanPhase;                  // one table marker → phase; earliest index wins
export function templateOf(prompt: string): string[] | undefined;    // keys of the last {...} whose values are all null
export function createPlanCC(override?: PlanOverride): CvmCC;

// packages/mcp-server/src/lib/testing/plan-run.ts
export interface ProgramRun { prompts: string[]; output: string[]; files: Record<string, string>; }
export function runInVm(source: string, cc: CvmCC, files?: Record<string, string>): Promise<ProgramRun>;
export function typeCheckProgram(path: string): string[];            // "line N: message", empty when clean
```
- `runInVm`: `new VMManager(new FileStorageAdapter(<a fresh directory from mkdtemp under os.tmpdir()>), <the in-memory file system below>)`;
  `initialize`, `loadProgram` (it throws "Compilation failed: …" with the compile errors),
  `startExecution`, then `getNext` / `reportCCResult` until `completed`; each `waiting` records the
  prompt and calls the test CC; `error` rejects with its text; the 501st prompt rejects; output from
  `getExecutionOutput`; `dispose` and removal of the directory in a `finally`. The storage is the
  real one on purpose: every CC goes through the real serialization.
- The files live in one in-memory object implementing `FileSystemService`
  (`packages/vm/src/lib/file-system.ts`, exported by `@cvm/vm`), built from a copy of `files`:
  `readFile` gives `null` for a missing path, `writeFile` stores and gives `true`, `listFiles` returns
  an empty CVM array. `ProgramRun.files` is its content at the end.
- `typeCheckProgram`: `ts.createProgram([path], { noEmit: true, strict: true, target: ES2022, lib: ['lib.es2022.d.ts'], types: [] })`
  and `ts.getPreEmitDiagnostics`, from the `typescript` package `@cvm/parser` already uses. No DOM and
  no Node types, so the program's own `declare`s do not clash.
- `apps/cvm-server/programs/planexecutor.ts`, its head — no reference line, then:
  `declare function CC(prompt: string): string;`
  `declare var fs: { readFile(path: string): string | null; writeFile(path: string, content: string): boolean };`
  `declare var console: { log(message: string): void };`
  `interface UplanBlock { id: string; title: string; intro: string; red: string; redItems: string[]; redKeys: string[]; success: string; successItems: string[]; planRef: string; }`
  `interface Uplan { type?: 'tddab' | 'step' | null; mission: string; sourceFile: string; sourceFiles?: string[]; blocks: UplanBlock[]; }`
  and in `main()`: `var data: Uplan = JSON.parse(raw);`, then only the annotations the strict check
  asks for. The two interfaces say what `packages/mcp-server/src/lib/uplan.ts` writes (a CVM program
  has no imports, so the shape is declared here a second time, as types only). The CVM compiler
  ignores declarations, interfaces and type annotations: it compiles the body of `main` from the
  syntax tree.

If a test or a criterion fails, the cause is found with Protocol D — `${CLAUDE_PLUGIN_ROOT}/commands/mind-sets/debug-protocol.md`, read in full — before any change.

<success>
- [ ] `runInVm` returns the prompts, the output and the files of a program run in the real VM with the real storage; `typeCheckProgram` is clean on `apps/cvm-server/programs/planexecutor.ts`, whose `data` is declared as `Uplan` and whose declarations hold no `any`
- [ ] The behaviour of `planexecutor.ts` is unchanged: `packages/mcp-server/src/lib/planexecutor.spec.ts` and `tddab-e2e.spec.ts` pass without an edit in this block
- [ ] Gate: `npx nx run-many --target=typecheck --all --skip-nx-cache && npx nx run-many --target=lint --all` · `ast-grep scan --globs '!externals/**' --globs '!**/src/api/**'` → exit 0
- [ ] Block tests: `npx nx test @cvm/mcp-server --skip-nx-cache -- --bail=1` → all pass
- [ ] Regression: `npx nx run-many --target=test --all --nxBail --skip-nx-cache -- --bail=1` → all pass
</success>
</block>

<block id="06-planexecutor-gates">
## TDDAB-6: Gate GREEN and VERIFY with a JSON the program judges

<intro>
Capability: decide whether a block is done from an answer that cannot be given without checking.
State of `apps/cvm-server/programs/planexecutor.ts` as block 05 leaves it (typed declarations, same
flow): a TDDAB block runs RED, GREEN, VERIFY PHASE (answer `passed` / `failed`, read with
`toLowerCase().startsWith("passed")`), a loop FIX PHASE + RE-VERIFY while not passed, then
CROSS-CHECK (a JSON with one key of `block.redKeys` per test, validated, asked again as CROSS-CHECK
RETRY when not valid), then a second loop of FIX PHASE + RE-VERIFY when a test is missing, then
UPDATE MEMORY BANK and COMMIT PHASE; a step block runs EXECUTE, VERIFY, FIX + RE-VERIFY, UPDATE
MEMORY BANK, COMMIT. After the last block: FINAL REVIEW.
This block replaces that with the flow of the mission: RED → GREEN → GREEN-GATE → VERIFY → UPDATE
MEMORY BANK → COMMIT, and EXECUTE → VERIFY → UPDATE MEMORY BANK → COMMIT, with the gate loop below
for GREEN-GATE and for both VERIFYs. The JSON extraction (`indexOf("{")`, `lastIndexOf("}")`,
`substring`, `JSON.parse`) is the one the CROSS-CHECK has today and is kept. The uplan blocks carry
`redItems` and `successItems` (block 04); short-circuit `&&` / `||` work (block 03). The wording of
the other prompts, the opening sentence and FINAL REVIEW are block 07: here they stay as they are,
except that the two gates are written in their final form.
Tests: `packages/mcp-server/src/lib/planexecutor.spec.ts` is rewritten on the harness of block 05 —
every scenario runs through `runInVm`; the uplan
comes from `buildUplan` on a plan parsed by `parseTddabPlan` (a small plan text built by one helper
of the spec, never a hand-made uplan). Its describes "verdict parsing", "cross-check re-verify
gating", "cross-check submit wording and JSON extraction" and "cross-check answer validation and
re-ask" test the contract that goes away and are deleted with it; "tiered test scope in prompts"
stays, on the new phases. `packages/mcp-server/src/lib/tddab-e2e.spec.ts` drives the sample plans
with `createPlanCC` and `runInVm`. `docs/PLAN_FORMAT.md` describes the cycle with CROSS-CHECK and
RE-VERIFY (around lines 229, 267, 281-282): it is updated to the new flow, and so are the two other
documents of this repository that describe the cycle: `README.md` (around line 372) and
`skills/cvm-plan-execute/SKILL.md` (around line 39). `apps/cvm-server/CHANGELOG.md` is history and
is not touched.
Files: `apps/cvm-server/programs/planexecutor.ts`, the two spec files, `docs/PLAN_FORMAT.md`,
`README.md`, `skills/cvm-plan-execute/SKILL.md`.
Focused run: `npx nx test @cvm/mcp-server --skip-nx-cache -- planexecutor.spec.ts --bail=1`.
</intro>

<red>
- test: should ask a TDDAB block for RED, GREEN, GREEN-GATE, VERIFY, MEMORY-BANK, COMMIT in this order and end with FINAL-REVIEW — fails now: the third prompt is VERIFY PHASE; it has no JSON template, so the test CC answers "done" and the program loops on FIX and RE-VERIFY until the 500-prompt limit
- test: should ask a step block for EXECUTE, VERIFY, MEMORY-BANK, COMMIT and never for GREEN-GATE — fails now: the step VERIFY has no JSON template, so the test CC answers "done" and the program loops on FIX until the 500-prompt limit
- test: should put in the GREEN-GATE prompt a JSON template with exactly the `redKeys` of the block and the text of each test — fails now: no prompt has the GREEN-GATE marker
- test: should put in the VERIFY prompt the criteria numbered `c1:`, `c2:`, … with the text of each `successItems` entry and a JSON template with exactly those keys, for a TDDAB block and for a step block — fails now: the VERIFY prompt has no template
- test: should go from a GREEN-GATE with every key true straight to VERIFY, with no FIX — fails now: no GREEN-GATE exists
- test: should answer a GREEN-GATE with one key false by one FIX whose prompt contains the text of that test and not the text of a passing one, then ask GREEN-GATE again — fails now: no GREEN-GATE exists
- test: should answer a VERIFY with `c2` false by one FIX that contains the text of the second criterion only, then ask VERIFY again, and not ask GREEN-GATE again — fails now: VERIFY reads a word, not a JSON
- test: should ask the same gate again, with no FIX, naming the reason, for each answer that is not valid (one parametrized test, for GREEN-GATE, the TDDAB VERIFY and the step VERIFY): text without an object, `{bad`, a missing key, a key at null, a key at a string — fails now: GREEN-GATE does not exist and VERIFY takes any text as a verdict
- test: should name the missing or non-boolean keys in the prompt that asks again — fails now: only CROSS-CHECK RETRY does it
- test: should accept an all-true answer inside a json code fence, one surrounded by prose, and one with extra keys, at each of the three gates — fails now: VERIFY has no JSON
- test: should keep asking without a limit: three invalid answers then a valid one give four prompts of that gate — fails now: VERIFY has no validation
- test: should count the attempt in the header of a gate asked again ("(attempt 2)") and the fix in the header of a FIX — fails now: the headers are RE-VERIFY and CROSS-CHECK RETRY
- test: should never produce a prompt with the words CROSS-CHECK or RE-VERIFY, and never read `passed` or `failed` (a VERIFY answered "passed" is asked again as not valid) — fails now: both phases exist and "passed" ends VERIFY
- test: should print "ERROR" and complete without a prompt when a block of `uplan.json` has no `successItems` — fails now: the program does not read the field
- test: should write `.cvm/uplan-progress.json` with the id of each completed block and skip the blocks it lists on a second run — fails now: the run never completes a block: VERIFY PHASE has no JSON template, the test CC answers "done" and the program loops on FIX and RE-VERIFY until the 500-prompt limit
- test: should carry the focused scope in RED, GREEN, GREEN-GATE, EXECUTE and every FIX, and the block scope in every VERIFY — fails now: GREEN-GATE does not exist
- test: should run the three blocks of `test/programs/tddab/sample-plan.md` and the blocks of `sample-step-plan.md` to completion through `parseTddabPlan` → `buildUplan` → `runInVm` with the default test CC (`tddab-e2e.spec.ts`) — fails now: the default test CC answers "done" to VERIFY PHASE, which has no JSON template, and the run stops at the 500-prompt limit
</red>

### Implementation
The gate loop is the decision of this block. It is written inline three times — GREEN-GATE, VERIFY of
a TDDAB block, VERIFY of a step block — with these names and nothing else changed between the copies
(the header text, the item list, the key list, the scope, the fix header):
```typescript
// apps/cvm-server/programs/planexecutor.ts — one gate, inline in main()
var gateKeys = block.redKeys;          // VERIFY: built once per block: "c" + (n + 1) for each successItems entry
var gateItems = block.redItems;        // VERIFY: block.successItems
var gateAttempt = 0;
var gateFix = 0;
var gateProblem = "";
var gatePassed = false;
while (!gatePassed) {
  gateAttempt = gateAttempt + 1;
  var gateAnswer = CC(/* header with "(attempt " + gateAttempt + ")" */
    (gateProblem !== "" ? "Your previous answer was not accepted: " + gateProblem + ". " : "") +
    /* the items, the instruction, the template */ + toolsReminder + /* scope */ + submitJson);
  var gateStart = gateAnswer.indexOf("{");
  var gateEnd = gateAnswer.lastIndexOf("}");
  var gateResult = null;
  if (gateStart >= 0 && gateEnd > gateStart) {
    gateResult = JSON.parse(gateAnswer.substring(gateStart, gateEnd + 1));
  }
  gateProblem = "";
  var gateFailed = [];
  if (gateResult === null) {
    gateProblem = "no valid JSON object found in your answer";
  } else {
    var gi = 0;
    while (gi < gateKeys.length) {
      var gateValue = gateResult[gateKeys[gi]];
      if (gateValue !== true && gateValue !== false) {
        gateProblem = gateProblem + " " + gateKeys[gi];
      } else if (gateValue === false) {
        gateFailed.push(gateItems[gi]);
      }
      gi = gi + 1;
    }
    if (gateProblem !== "") {
      gateProblem = "these keys are missing or not true/false:" + gateProblem;
    }
  }
  if (gateProblem === "") {
    if (gateFailed.length === 0) {
      gatePassed = true;
    } else {
      gateFix = gateFix + 1;
      CC(/* FIX header with the fix number */ "These items failed: " + gateFailed.join(" | ") + ". " +
        "Apply Protocol D: quote exact error, isolate location, one hypothesis, one fix, verify. " +
        block.planRef + toolsReminder + scopeFocused + submitDone);
    }
  }
}
```
Every variable of the VM is global: each copy of the loop resets its variables before its `while`.
Headers (the markers `phaseOf` reads):
- `GREEN-GATE [<n/m>] block <id> (attempt <k>). ` then: "For EACH test below: find it in the actual
  test file(s) and run it. REQUIRED TESTS: <block.red> Complete this JSON — set each value to true
  (the test exists and passes) or false (missing or failing): <template>" with the focused scope;
- `VERIFY PHASE [<n/m>] block <id>: <title> (attempt <k>). ` / `VERIFY [<n/m>] step <id>: <title>
  (attempt <k>). ` then: "For EACH criterion below, check it against the actual state: run the
  commands it names and read the code with code navigation tools. A criterion you did not check
  because an earlier one failed is false. SUCCESS CRITERIA: c1: <item> c2: <item> … Complete this
  JSON — set each value to true (the criterion holds) or false (it does not): <template>" with the
  block scope;
- `FIX PHASE [<n/m>] block <id> (green-gate fix <k>). ` / `FIX PHASE [<n/m>] block <id> (verify fix
  <k>). ` / `FIX [<n/m>] step <id> (verify fix <k>). `.
The template is `{"<key>": null, …}`, built by concatenation as the CROSS-CHECK template is today.
`submitJson` names the tool as `submitTask`: " Do all checking in your tool calls. Submit ONLY the
completed JSON as your submitTask result, never as a chat message." `submitTest` is deleted.
At the start, after the missing-file check: a block without `successItems` or `redItems` prints
"ERROR: .cvm/uplan.json has no items — run parsePlan again" and returns.
`planexecutor.spec.ts`: one helper builds the plan text of a scenario (blocks with their tests and
criteria) and returns the files map with `.cvm/uplan.json` from `buildUplan`; one helper runs a
scenario with `runInVm` and returns its `ProgramRun`; the scenarios are
overrides of `createPlanCC` ("at the first GREEN-GATE set this key to false").

If a test or a criterion fails, the cause is found with Protocol D — `${CLAUDE_PLUGIN_ROOT}/commands/mind-sets/debug-protocol.md`, read in full — before any change.

<success>
- [ ] A TDDAB block runs RED, GREEN, GREEN-GATE, VERIFY, UPDATE MEMORY BANK, COMMIT and a step block EXECUTE, VERIFY, UPDATE MEMORY BANK, COMMIT; the program contains no `CROSS-CHECK`, no `RE-VERIFY`, no `startsWith("passed")` and no `submitTest`
- [ ] Every scenario of `planexecutor.spec.ts` runs through `runInVm`; the file has no loop over `vm.getNext`, no hand-made uplan and no private `toRedKey`
- [ ] `typeCheckProgram` is clean on `apps/cvm-server/programs/planexecutor.ts`
- [ ] `docs/PLAN_FORMAT.md`, `README.md` and `skills/cvm-plan-execute/SKILL.md` describe the new cycle and name neither CROSS-CHECK nor RE-VERIFY
- [ ] Gate: `npx nx run-many --target=typecheck --all --skip-nx-cache && npx nx run-many --target=lint --all` · `ast-grep scan --globs '!externals/**' --globs '!**/src/api/**'` → exit 0
- [ ] Block tests: `npx nx test @cvm/mcp-server --skip-nx-cache -- --bail=1` → all pass
- [ ] Regression: `npx nx run-many --target=test --all --nxBail --skip-nx-cache -- --bail=1` → all pass
</success>
</block>

<block id="07-planexecutor-prompt-wording">
## TDDAB-7: Open every prompt with how the task ends

<intro>
Capability: tell the model, first thing, that the task ends with a `submitTask` call. State of
`apps/cvm-server/programs/planexecutor.ts` as block 06 leaves it: the gates GREEN-GATE and VERIFY ask
for a JSON through `submitTask` and end with `submitJson`; the other prompts end with `submitDone`
(" Submit ONLY one word: done."); how a task ends is said only at the end of each prompt; RED and
EXECUTE start with `missionCtx` ("PROJECT CONTEXT: " + mission) before their header; `scopeBlock`
says "run the tests of the project(s)/package(s) this block touches, not the whole suite; the full
suite runs once at FINAL REVIEW."; FINAL REVIEW says "Run a final full test suite to confirm no
regressions. Report the final status." and does not carry the mission.
This block gives every prompt the shape: opening sentence, phase header, body, closing. It changes
texts only: no phase is added or removed and the gate loop is not touched.
Tests: `packages/mcp-server/src/lib/planexecutor.spec.ts` (block 06 rewrote it on the harness: the
helper that runs a scenario in the VM and the helper that builds a plan are there and are
used, not copied).
Files: `apps/cvm-server/programs/planexecutor.ts`, `packages/mcp-server/src/lib/planexecutor.spec.ts`.
Focused run: `npx nx test @cvm/mcp-server --skip-nx-cache -- planexecutor.spec.ts --bail=1`.
</intro>

<red>
- test: should start every prompt of a TDDAB run that fails once at each gate, and of a step run that fails once at VERIFY, with one of the two opening sentences — the `done` one for RED, GREEN, FIX, EXECUTE, MEMORY-BANK, COMMIT, FINAL-REVIEW and the JSON one for GREEN-GATE and VERIFY — fails now: the prompts start with the phase header or with PROJECT CONTEXT
- test: should put the phase header right after the opening sentence in every prompt, the PROJECT CONTEXT after the header in RED and EXECUTE — fails now: RED and EXECUTE start with PROJECT CONTEXT
- test: should produce no prompt that asks for text: none contains "respond", "before responding", "report" or "output" as a word, case-insensitive, in those two runs with a plan whose own texts do not use them — fails now: FINAL REVIEW says "Report the final status."
- test: should carry the PROJECT CONTEXT in FINAL REVIEW and ask to run once the final commands it names, the full test suite when it names none — fails now: FINAL REVIEW has no mission
- test: should keep FINAL REVIEW as the only prompt that matches `full (test )?suite`, case-insensitive — fails now: `scopeBlock` says "the full suite runs once at FINAL REVIEW" in every VERIFY
- test: should say in the block scope that commands the success criteria name are run as written, the Regression line included, and that the scope rule applies to tests the model chooses — fails now: `scopeBlock` has no such sentence
- test: should pair opening and closing: a prompt that ends with the `done` closing starts with the `done` opening, one that ends with the JSON closing starts with the JSON opening, and every prompt has one of the two pairs — fails now: no prompt has an opening
</red>

### Implementation
```typescript
// apps/cvm-server/programs/planexecutor.ts — top of main(), single named values
var endDone = "This task ends with one submitTask call whose result is the single word done. Text you write in the chat is not the result. ";
var endJson = "This task ends with one submitTask call whose result is the completed JSON object. Text you write in the chat is not the result. ";
var scopeBlock = " TEST SCOPE: run the tests of the project(s)/package(s) this block touches, not the whole suite. Commands the success criteria name are run as written, the Regression line included; the scope rule applies to tests you choose yourself.";
// every CC: endDone | endJson + header + body + closing (submitDone | submitJson)
// RED:      endDone + "RED PHASE [n/m] block id: title. " + missionCtx + "CONTEXT: " + …
// EXECUTE:  endDone + "EXECUTE [n/m] step id: title. " + missionCtx + "CONTEXT: " + …
// FINAL:    endDone + "FINAL REVIEW: All N blocks are done. " + missionCtx +
//           "Run once the final commands the PROJECT CONTEXT names under Commands; if it names none, run the full test suite. Fix what fails." + toolsReminder + submitDone
```
`scopeFocused`, `toolsReminder`, `submitDone` and `submitJson` keep their text. The two opening
sentences are exported nowhere: the spec reads them from one pair of constants of its own, declared
once at the top of the file.
If a test or a criterion fails, the cause is found with Protocol D — `${CLAUDE_PLUGIN_ROOT}/commands/mind-sets/debug-protocol.md`, read in full — before any change.

<success>
- [ ] Every prompt is: opening sentence, phase header, body, closing; no prompt asks for written text; FINAL REVIEW carries the mission and asks for no report
- [ ] `typeCheckProgram` is clean on `apps/cvm-server/programs/planexecutor.ts`
- [ ] Gate: `npx nx run-many --target=typecheck --all --skip-nx-cache && npx nx run-many --target=lint --all` · `ast-grep scan --globs '!externals/**' --globs '!**/src/api/**'` → exit 0
- [ ] Block tests: `npx nx test @cvm/mcp-server --skip-nx-cache -- --bail=1` → all pass
- [ ] Regression: `npx nx run-many --target=test --all --nxBail --skip-nx-cache -- --bail=1` → all pass
</success>
</block>

<block id="08-planexecutor-mcp-run">
## TDDAB-8: Run the real planexecutor through MCP in the end-to-end suite

<intro>
Capability: prove the chain a user runs — the `parsePlan` tool, the built-in `@planexecutor`, the
`getTask` / `submitTask` tools — on the built server. The inventory found the transport client
(`test/integration/mcp-test-client.ts`): it loads one program file with the `load` tool, starts it and
answers each `getTask` with the next of a fixed list of answers, parsed by `parseClientArgs` of
`packages/integration/src/e2e-outcome.ts` (today: a program path, the answers, and the flag
`--expect-error=`). `test/programs/run-all-tests.sh` calls it once per program from
`test/integration`, with `CVM_SANDBOX_PATHS` set to that folder; the server keeps its data in
`test/integration/.cvm`. No test runs `apps/cvm-server/programs/planexecutor.ts` through this path:
the programs of `test/programs/11-tddab/` are look-alikes and stay as they are.
This block adds a plan mode to the client: with `--plan=<plan.md>` it calls `parsePlan` on that file,
loads the real program with `loadFile` and `filePath: "@planexecutor"`, removes
`.cvm/uplan-progress.json` first, and answers with `createPlanCC()` from
`packages/mcp-server/src/lib/testing/plan-cc.ts` (imported by relative path, as the client already
imports `e2e-outcome.js`). The suite gets two entries: `test/programs/tddab/sample-plan.md` and
`test/programs/tddab/sample-step-plan.md`. The block also removes the four shellcheck warnings the
mission declares, in the two scripts it touches or sits beside.
Files: `packages/integration/src/e2e-outcome.ts` and `e2e-outcome.spec.ts`;
`test/integration/mcp-test-client.ts`; `test/programs/run-all-tests.sh`; `test/programs/run-test.sh`;
`test/programs/RUNNING_TESTS.md` (the plan mode, in one paragraph).
Focused run: `npx nx test @cvm/integration --skip-nx-cache -- e2e-outcome.spec.ts --bail=1`.
</intro>

<red>
- test: should return `planPath` from `parseClientArgs` for `--plan=tddab/sample-plan.md`, with `programPath` undefined and `responses` empty — fails now: `ClientArgs` has no `planPath` and the flag is returned as `programPath`
- test: should read `--plan=` and `--expect-error=` together, in either order, leaving `responses` empty — fails now: `--plan=…` is returned as `programPath`
- test: should return from `decideOutcome` exit code 1 with the reason "plan rejected: <text>" when the input carries a `planError` — fails now: `OutcomeInput` has no `planError`
- test: should return from `decideOutcome` exit code 1 with the reason "task error: <text>" when the input carries a `taskError` — fails now: `OutcomeInput` has no `taskError` and the result is exit code 0, "completed"
</red>

### Implementation
```typescript
// packages/integration/src/e2e-outcome.ts
export interface ClientArgs { programPath?: string; responses: string[]; expectError?: string; planPath?: string; }
// programPath is absent in plan mode: the client prints its usage and exits 1 when neither is given
export interface OutcomeInput { /* as today */ planError?: string; taskError?: string; }
// PLAN_FLAG = '--plan=' beside EXPECT_ERROR_FLAG; decideOutcome: planError → "plan rejected: …", taskError → "task error: …"

// test/integration/mcp-test-client.ts — plan mode, when args.planPath is set
// 1. rmSync('.cvm/uplan-progress.json', { force: true })
// 2. callTool parsePlan { filePath: planPath }      → isError → decideOutcome({ planError })
// 3. callTool loadFile { programId, filePath: '@planexecutor' }
// 4. start, then the existing getTask loop with: answer = cc(taskText), cc = createPlanCC()
//    createPlanCC throws on a task text that starts with "ERROR:" → decideOutcome({ taskError })
```
The getTask loop is the one the client has: the plan mode gives it a function for the next answer
instead of the list, it is not written a second time. `run-all-tests.sh`: after the `11-tddab`
entries, a section `12-planexecutor` with `run_test "--plan=../programs/tddab/sample-plan.md"` and
the step plan. shellcheck: `run-all-tests.sh:32-33` and `run-test.sh:71` — declare the variable, then
assign it on its own line, and quote the command substitution.
Trap: `run_test` takes the name and the category of an entry with `basename` and `dirname` on its
first argument, and an argument that starts with `--plan=` is read by both as an option (exit 1,
"unrecognized option"); once the assignment is on its own line, `set -e` stops the script there. In
`run_test` they are written `basename -- "$test_file" .ts` and `dirname -- "$test_file"`.

If a test or a criterion fails, the cause is found with Protocol D — `${CLAUDE_PLUGIN_ROOT}/commands/mind-sets/debug-protocol.md`, read in full — before any change.

<success>
- [ ] The end-to-end suite runs the real planexecutor on the two sample plans through `parsePlan`, `loadFile`, `getTask` and `submitTask`, and passes: `npx nx run-many --target=build --all && bash test/programs/run-all-tests.sh` → exit 0, with the two `12-planexecutor` entries PASSED in its output (this is the block's own level: the transport)
- [ ] `test/programs/RUNNING_TESTS.md` describes the plan mode
- [ ] Gate: `npx nx run-many --target=typecheck --all --skip-nx-cache && npx nx run-many --target=lint --all` · `git ls-files -z '*.sh' | xargs -0 -r shellcheck --severity=warning` · `ast-grep scan --globs '!externals/**' --globs '!**/src/api/**'` → exit 0
- [ ] Block tests: `npx nx test @cvm/integration --skip-nx-cache -- --bail=1` → all pass
- [ ] Regression: `npx nx run-many --target=test --all --nxBail --skip-nx-cache -- --bail=1` → all pass
</success>
</block>

## Execution Order
01-compiler-unsupported-operators   → no dependencies
02-compiler-all-declarators         → no dependencies
03-compiler-short-circuit           → depends on 01 (the same file, after it)
04-uplan-builder                    → no dependencies
05-program-test-harness             → no dependencies
06-planexecutor-gates               → depends on 03, 04, 05
07-planexecutor-prompt-wording      → depends on 06
08-planexecutor-mcp-run             → depends on 05, 06, 07
