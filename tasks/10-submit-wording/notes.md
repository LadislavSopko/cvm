# Feature: 10-submit-wording

## Requirements
Source: GitHub issue #14 (opened by the user, 2026-12-18), reasoned on with the user in BRAINSTORM
(2026-12-18). The user confirmed the list.

1. Every prompt of `planexecutor.ts` opens with one sentence: the task ends with one `submitTask` call,
   the result expected (`done`, or the JSON), and that text written in the chat is not the result.
2. No prompt asks for written text: no "Output", "Respond", "before responding", "Report".
3. TDDAB flow of a block: RED → GREEN → GREEN-GATE → VERIFY → UPDATE MEMORY BANK → COMMIT.
   CROSS-CHECK no longer exists under that name nor in that position (the user: it is the gate that
   closes GREEN, so it is GREEN-GATE and comes before VERIFY).
4. GREEN-GATE: the result is a JSON with one key per RED test (today's `redKeys`), each `true` or
   `false`; `true` = the test exists and is green.
5. VERIFY: the result is a JSON with one key per success criterion (`c1`, `c2`, …), each `true` or
   `false`; the prompt lists the criteria numbered. Why JSON: the user introduced the JSON step because
   models answered a one-word verdict without doing the checks; a key per item forces the check.
6. The two gates share one loop: JSON not valid or keys missing → the same gate asked again with the
   reason; at least one `false` → FIX with only the failed items, then the same gate again. The
   program computes the verdict; no model writes `passed` / `failed`.
7. Step plans: EXECUTE → VERIFY (the JSON of the criteria) → UPDATE MEMORY BANK → COMMIT.
8. `parsePlan` writes the array of the success criteria into `uplan.json`, next to the `success`
   string. The plan format does not change: the parser already extracts each `- [ ]` line.
9. FINAL REVIEW receives the PROJECT CONTEXT, runs once the final commands the mission names (the full
   suite when it names none) and submits `done`; no report.
10. `scopeBlock`: commands the success criteria name are run as written, the Regression line included;
    the scope rule applies to tests the model chooses itself.
11. Tests: the ones that pin the current wording updated; new ones for the opening sentence, the
    banned words, the order of the phases and the loop of the gates.

12. Verification in layers: `planexecutor.ts` type-checked as regular TypeScript, with the content of
    `uplan.json` typed; its scenarios in the real VM; one automated run through MCP in
    `run-all-tests.sh` (`parsePlan` tool → the real program → getTask / submitTask) — the user: "serve
    anche giro automatizzato del mcp, perché quello testa la vm della cvm"; then a real run by Claude
    on a real plan with the local build (`cvm-dbg`), and the user's run of plan 07 with the local model.
    Changed on 2026-12-18, in the review of the plan: the run in Node, with the two transcripts
    compared, is dropped. The user: it was an idea ("visto che è subset di ts, magari alcune cose si
    possono testare"), to keep only if it served; the real VM already proves the program and blocks
    01-03 close the differences the comparison would have found. The type-check stays.
13. Three easy improvements of the compiler, asked by the user ("mettile tutte e tre"): an operator
    the compiler does not handle is a compile error instead of being dropped in silence; every
    declarator of a `var` statement is compiled; `&&` and `||` short-circuit.

Choices of the agent inside the list, confirmed with the list: GREEN-GATE `true` = exists and green
(today CROSS-CHECK checks existence only); the gates ask `true`/`false` only, no evidence field per
key; GREEN-GATE is not repeated after a fix that came from VERIFY.

Out: the fixes for the move to the plugin; the release of a new cvm-server version; the runtime error
before a CC that becomes a prompt (`vm.ts`); ESLint on CVM programs (they stay ignored: the project's
rules are written for Node code, the type-check is the formal control the user asked for).

How to verify, per the issue: the same plan 07 run with the local model, same effort, before and
after, counting the standard pushes and any loop at FINAL REVIEW.

## Analysis
ANALYZE, 2026-12-18. Code-nav: LSAI `lsai_usages redKeys` returned SymbolNotFound (a property of an
object literal, not indexed) → text search used for it, low confidence flagged; the files below were
then read in full.

### What the work touches
- `apps/cvm-server/programs/planexecutor.ts` (301 lines) — the program. One `main()`, no helper
  functions (the VM has none: `packages/vm/src/lib/handlers/control.ts` CALL = not implemented), so
  the gate loop is written inline once per gate: GREEN-GATE, VERIFY (tddab), VERIFY (step) = three
  copies of the same JSON validation. Shipped as is: `apps/cvm-server/vite.config.ts:34` copies it to
  `dist/programs`.
- `packages/mcp-server/src/lib/mcp-server.ts:538-549` (single file) and `:603-613` (multi-file) —
  `parsePlan` builds `uplan.json`; `success` is joined into one string there (`b.success.map(s =>
  '- [ ] ' + s).join('\n')`), `redKeys` come from `toRedKey` (`:23`). The same mapping is written
  twice.
- `packages/mcp-server/src/lib/tddab-parser.ts:206-212, 239` — `<success>` already parsed into
  `string[]`, one item per `- [ ]` line; a block with none is a parse error. No change needed.
- `packages/mcp-server/src/lib/mcp-server.ts:44` — `SUBMIT_REMINDER` appended by `getTask` to every
  prompt ("--- When done, call submitTask with your result as requested."): the last words the model
  reads; not in the program, so the program's tests never see it.
- `docs/PLAN_FORMAT.md` (CVM-PP spec) names the phases RED→GREEN→VERIFY→CROSS-CHECK→COMMIT: to update.

### The tests, by what each one really runs
| Where | Runs | Proves |
|---|---|---|
| `packages/mcp-server/src/lib/planexecutor.spec.ts` (610 lines, Vitest) | the REAL program in a real `VMManager` + `FileStorageAdapter`, driven by scripted answers | the flow of the program: order of the phases, loops, JSON validation, wording pinned by substring |
| `packages/mcp-server/src/lib/tddab-e2e.spec.ts` | `parseTddabPlan` on `test/programs/tddab/sample-plan.md` / `sample-step-plan.md` → a uplan built BY HAND in the test → the real program | parser + program, but not the mapping of `parsePlan` |
| `packages/mcp-server/src/lib/mcp-server-parseplan.spec.ts` | the `parsePlan` tool → the content of `uplan.json` (`redKeys` included) | the mapping, alone |
| `test/programs/11-tddab/planexecutor-*.ts` (7 programs, in `run-all-tests.sh`, real MCP stdio via `test/integration/mcp-test-client.ts`) | NOT the program: hand-written look-alikes with the flow of long ago (MISSION BRIEFING, `=== "failed"`, no CROSS-CHECK, no MEMORY BANK), each writing its own `uplan.json` | VM features through the real transport (fs, JSON, CC loops, resume). Nothing about `planexecutor.ts` |

### Why this is hard to test
1. The scripted answers are routed by substrings of the prompt (`includes('CROSS-CHECK')`,
   `includes('VERIFY')`, `includes('RE-VERIFY')`, `'cross-check fix'`). The names of the phases ARE the
   routing: renaming CROSS-CHECK and dropping RE-VERIFY breaks nearly every test of the spec, not only
   the ones the issue lists. The describes "verdict parsing", "cross-check re-verify gating",
   "cross-check answer validation" test a contract that goes away: they are rewritten, not edited.
2. The driver loop is written four times in the spec (`runVerdict`, `runBlock`, `stepPrompts`, and
   inline in six tests) — testing-principles 5.1.
3. The uplan is hand-built in three test places, with three private copies of `toRedKey`
   (`planexecutor.spec.ts:12`, `tddab-e2e.spec.ts:83, :172`) besides the two in `mcp-server.ts`. A new
   field of `uplan.json` (the criteria array) is invisible to the program's tests unless copied by
   hand into each: the contract parsePlan → program is proved by no test that runs both.
4. The real program never runs through the real MCP transport in any test: `SUBMIT_REMINDER`, the
   tool results and `planexecutor.ts` are never seen together.
5. Three inline copies of the gate loop: a test on one copy says nothing of the other two; each gate
   needs its own cases (invalid JSON, missing key, null, false, extra keys, fenced, prose around).
6. What the feature is for — a weak model that calls `submitTask` instead of ending the turn — no
   automated test can prove: the tests pin strings and flow; the proof is the user's run of plan 07
   with the local model, before and after.

### Where the VM is not TypeScript (parser and VM read in full, 2026-12-18)
- `&&` / `||` are not short-circuit: `compiler/expressions/binary-expression.ts` compiles both operands,
  then `AND` / `OR` (`vm/handlers/logical.ts`) picks one. `x !== null && x.k` reads `x.k` on null →
  `PROPERTY_GET` runtime error.
- A binary or unary operator with no case is compiled to nothing (`default: break` in
  `binary-expression.ts` and `unary-expressions.ts`): `??`, `in`, bitwise, an assignment inside an
  expression (so `for (...; i = i + 1)` never updates `i`).
- `compiler/statements/variable-statement.ts` compiles `declarations[0]` only.
- `JSON.parse` of invalid text pushes `null` (`vm/handlers/strings.ts`); Node throws.
- A runtime error right before a `CC` becomes the prompt "ERROR: … How should I proceed?" (`vm.ts`).
- All variables are global (`STORE` / `LOAD` by name); `typeof` gives 'array' and 'null'; methods come
  from the fixed table `compiler/expressions/method-table.ts`; a call to any function other than `CC`,
  `fs.*`, `JSON.*`, `Object.keys`, `console.log` is the compile error "Unsupported call expression".
- Works and is what the gates need: `obj[key]` with a computed key (`ARRAY_GET` on an object ref),
  `=== true / false / undefined`, `indexOf`, `lastIndexOf`, `substring`, `push`, `join`, `length`,
  the ternary, string + number concatenation.
- The state is serialized to storage at every CC and read back (`vm-manager.ts`): heap refs survive.
- No e2e program of `test/programs` uses an unsupported operator, a second declarator or a CC / fs call
  on the right of `&&` / `||` (text search, 2026-12-18).
- The gate is red today before any change: ast-grep `no-todo-without-issue-typescript` ×5
  (`mcp-server.ts:317, :356`, `test/programs/10-regex/regex-literal-basic.ts:21`,
  `regex-literal-comprehensive.ts:63`, `99-issues/fix-domain-tests-factories.ts:19`); shellcheck ×4
  (`run-all-tests.sh:32, :33`, `run-test.sh:71`). The plan fixes them where it first meets them.

### Mindsets that apply
principles 2.1 (one implementation: the uplan mapping written twice + three test copies), 6.1 (zero
warnings in the files touched); code-principles 1.2 DRY, 3.6 (the opening sentence and each closing
are one named value), 4.10 (CROSS-CHECK code deleted, not kept); testing-principles 1.1, 1.3, 1.5
(through the program's public surface: prompts out, answers in), 3.3-3.4 (the transport level),
5.1-5.2 (one driver, one builder), 6.3. Branches: none of service-layers / data / operations bears on
a CVM program and its parser. Overlay typescript: `testing.md` is written for a frontend; Vitest and
"tests beside their code" apply.

## Inventory — capabilities and where they already live
INVENTORY, 2026-12-18. Searches by text (the items are string literals, object-literal properties and
test-local functions, which LSAI does not index — see Analysis).

1. **Run the program against scripted answers and collect the prompts.** In the project:
   `planexecutor.spec.ts` — `runVerdict`, `runBlock`, `stepPrompts` and six inline loops over
   `vm.getNext` / `vm.reportCCResult`; `tddab-e2e.spec.ts:78-160`. Four+ copies, answers routed by
   substring. → **extend into one**: a test CC (prompt in, answer out) and one driver that runs the
   program with it.
2. **Run the program as plain TypeScript.** In the project: nothing — `planexecutor.ts` is in no
   tsconfig (`apps/cvm-server/tsconfig*.json` include `src`; `test/programs/tsconfig.json` covers only
   its folder, `strict: false`) and is ignored by ESLint (`eslint.config.mjs:15`
   `'apps/cvm-server/programs/**'`). Search: `grep -n programs eslint.config.mjs
   apps/cvm-server/tsconfig*.json` → only the ignore line. Outside: `typescript` (already a dev
   dependency) transpiles the file; Node runs `main()` with `CC`, `fs`, `console` given. → **write**:
   the type-check of the file and a Node runner with the same test CC.
3. **Run the program in the real VM.** `VMManager` + `FileStorageAdapter` + `SandboxedFileSystem`, as
   `planexecutor.spec.ts:56-60` builds them. → **reuse**.
4. **Build `uplan.json` from a parsed plan.** `mcp-server.ts:538-549` (single file) and `:603-613`
   (multi-file), the same mapping twice; hand copies in `planexecutor.spec.ts:16-27`,
   `tddab-e2e.spec.ts:57-67, :84-95, :173-185`. `toRedKey` at `mcp-server.ts:23`, copied in
   `planexecutor.spec.ts:12`, `tddab-e2e.spec.ts:83, :172`. → **extract one function**, used by
   `parsePlan` and by the tests; the criteria array is added there.
5. **Split the success criteria into items.** `tddab-parser.ts:206-212` → `success: string[]`. →
   **reuse**, no change.
6. **Take a JSON object out of an answer and check its keys are true/false, inside the VM.**
   `planexecutor.ts:188-213` (indexOf / lastIndexOf / substring / JSON.parse, then the key loop). →
   **reuse the pattern**, inline in each gate (the VM has no functions).
7. **Drive the server through the real MCP stdio transport.** `test/integration/mcp-test-client.ts`
   (load a program file, start, getTask / submitTask with positional answers), run by
   `test/programs/run-all-tests.sh`. → **extend**: a plan mode — the `parsePlan` tool on a sample plan,
   the real `planexecutor.ts`, answers from the test CC.
8. **Sample plans.** `test/programs/tddab/sample-plan.md`, `sample-step-plan.md`. → **reuse**.

## Code Organization
PROPOSE, 2026-12-18.

1. **Shared.** (a) the mapping parsed plan → uplan, shared by `parsePlan` (single and multi-file) and
   every test that needs a uplan; (b) the test CC and the driver, shared by the Node run, the VM run
   and the MCP run; (c) the scenarios (which gate goes wrong, how), shared by the Node run and the VM
   run so that the two transcripts can be compared.
2. **Owners.** (a) `packages/mcp-server/src/lib/uplan.ts` — `toRedKey`, `findDuplicateRedKey`,
   `deducePlanType`, the block mapping (moved out of `mcp-server.ts`), exported from the package's
   `index.ts`. (b) `packages/mcp-server/src/lib/testing/plan-cc.ts` — the test CC and the scenario
   type; `packages/mcp-server/src/lib/testing/plan-run.ts` — the runner in the real VM and the
   type-check of a program. (c) the scenarios live in `planexecutor.spec.ts`. The MCP run stays in
   `test/integration/mcp-test-client.ts` and imports the test CC by relative path, as it already
   imports `e2e-outcome.js`.
3. **Contracts.** `buildUplan(mission, sourceFile, blocks, sourceFiles?) → Uplan` (a typed object:
   `type`, `mission`, `sourceFile(s)`, `blocks[]` with `success: string`, `successItems: string[]`,
   `redItems: string[]`, `redKeys: string[]`). Test CC: `(prompt: string) → string`. Runner:
   `runInVm(source, cc, files?) → Promise<ProgramRun>` (the prompts in order, the printed lines, the
   files written), for any CVM program. `typeCheckProgram(path) → string[]`. Nothing is injected at
   run time in production: the program reads `.cvm/uplan.json` as today, into a declared `Uplan`.
4. **Not owned here.** The grammar of the plan and the split of `<success>` — `tddab-parser.ts`. The
   VM and its limits — `@cvm/vm`. `SUBMIT_REMINDER` and the tools — `mcp-server.ts` (read by the MCP
   run, not changed). The seven look-alike programs of `test/programs/11-tddab/` — they prove the VM.
   The plugin `dev` and its `/dev:j-cvm-exec-plan`.
5. **Mechanism.** A named pipeline (code-principles 2.3) of phases inside `main()`, each ending in one
   CC; the two gates are the same step — ask the JSON, validate, compute the verdict, FIX and ask
   again — written inline per gate because the VM has no functions. The texts every prompt repeats
   (the opening sentence per result kind, the closings, the scopes) are single named values at the
   top of `main()` (code-principles 3.6).

Added after the reading of the parser and the VM, approved by the user ("mettile tutte e tre e passa
al piano"): the three compiler improvements live in `packages/parser/src/lib/compiler/` (their owner);
the test CC throws on a prompt that starts with "ERROR:"; `uplan.json` blocks also carry
`redItems` (the FIX after GREEN-GATE names the failed tests). Test support sits in
`packages/mcp-server/src/lib/testing/`, beside the existing `test-transport.ts`.

Verification in three layers, in this order: (1) `planexecutor.ts` type-checked as regular
TypeScript, `uplan.json` read into a declared type; (2) its scenarios in the real VM; (3) one full
run through MCP (`parsePlan` tool → program → getTask / submitTask).

Changed with the user on 2026-12-18, in the second review of the plan: no run in Node (requirement
12); one file `plan-run.ts`; the test CC imported by relative path; the whole end-to-end suite stays
in the success of block 03 (the user: "qui test durano poco, non è problema di ore, sto progetto è
piccolo") — a declared exception to "a block runs nothing wider than the fast commands".

## TDDAB Rules Applied
PLAN, 2026-12-18 — from `tddab-planner.md` and `overlays/typescript/tddab.md`, read in full.
1. Bottom-up, shared first: the compiler (the language the program is written in), then the uplan
   mapping, then the test harness, then the program that uses all three, then the transport run. No
   block depends on a later one, and a capability the inventory located is used, not written again.
2. RED is the contract of the block's own unit at its own level: each `- test:` line is one behaviour
   and ends with why it fails on the code as the blocks before leave it; a test that would pass
   already is not a RED.
3. A block is self-sufficient: the RED task carries the mission and the block only, so the mission
   holds what stays true for the whole run (context, shared capabilities, principles, rules, commands)
   and each intro holds the state of what that block changes, with full paths.
4. The plan decides and the executor writes: the Implementation shows files, contracts, signatures
   and the traps found in the analysis; a body appears only where it is itself a decision (the gate
   loop, the short-circuit bytecode).
5. The phases belong to the planexecutor: no block asks for a commit, a Memory Bank update or the
   whole suite; each success ends with Gate, Block tests and Regression, the commands written out.

## Status
- [x] Requirements gathered
- [x] Code analyzed
- [x] Inventory done
- [x] Organization approved
- [x] Plan reviewed
- [x] Development done (/dev:j-cvm-exec-plan)
- [x] Closed (/dev:j-close) — 2026-12-19, merged into main (6bc96d0); cvm-server 3.1.0 to release with /dev:j-release
