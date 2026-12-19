## 3.1.0 (2026-12-19)

### 🚀 Changed

- **planexecutor:** GREEN and VERIFY are closed by gates the program judges: GREEN-GATE (one `true`/`false` per test of the block) after GREEN, and VERIFY (one per success criterion, keys `c1`…`cN`). An answer the program cannot read is asked again with the reason; an item `false` gets a FIX naming the failed items, then the same gate. CROSS-CHECK and RE-VERIFY are gone. TDDAB: RED → GREEN → GREEN-GATE → VERIFY → MEMORY BANK → COMMIT; step: EXECUTE → VERIFY → MEMORY BANK → COMMIT (fixes [#14](https://github.com/LadislavSopko/cvm/issues/14)).
- **planexecutor:** every prompt opens with how the task ends (one `submitTask` call, with `done` or the JSON) and closes with the call to make, so agents no longer end their turn without submitting; FINAL REVIEW runs the plan's final commands once.
- **planexecutor:** a gate answer is read from the top-level JSON objects of the text: code fences, prose around it, braces in the prose and the template echoed first are accepted; two different answers are asked again.
- **plan parser:** `.cvm/uplan.json` blocks carry `redItems` and `successItems`. A plan parsed by 3.0.0 must be parsed again (`parsePlan`): the planexecutor stops with an error on a block without them.

### 🩹 Fixed

- **compiler:** operators the VM does not implement are compile errors instead of being compiled wrong in silence: `??`, `in`, the bitwise operators, `**`, `~`, an assignment inside an expression (a `for` header included), and `++`/`--` on anything but a variable. A program that used them no longer compiles.
- **compiler:** every declarator of a `var`/`let`/`const` statement is compiled (`let a = 1, b = 2`), not only the first.
- **compiler:** `&&` and `||` short-circuit as in TypeScript: the right side runs only when needed, and the result is the deciding operand.

### 🧪 Tests

- **e2e:** the real planexecutor runs through MCP (`mcp-test-client --plan=`), and 81 scenarios — right, malformed and skipped answers at each gate — run in the VM and through MCP (`--scenario=`, `test/programs/run-plan-scenarios.sh`).

## 3.0.0 (2026-10-10)

### 🚀 Changed

- **mcp:** MCP TypeScript SDK v2 — `@modelcontextprotocol/server` 2.3.1 replaces `@modelcontextprotocol/sdk` (v1); the published package depends on `@modelcontextprotocol/server` instead of `@modelcontextprotocol/sdk`.
- **mcp:** the server speaks both protocol eras over stdio through `serveStdio`: the 2025 era (`initialize`, up to 2025-11-25) as before, and the new 2026-07-28 revision (per-request `_meta` envelope, `server/discover`) for clients that negotiate it. State (programs, executions, delete confirmations) is shared across connections.
- **deps:** zod 4 (`^4.2.0`, required by the SDK v2); tool input schemas are declared as zod objects (JSON Schema 2020-12 advertised by `tools/list`).
- **mcp:** non-JSON lines on the server's stdout no longer break the stdio transport (SDK v2 behaviour); the default stdio message buffer is capped at 10 MB.
- **e2e:** the test client uses `@modelcontextprotocol/client` with automatic era negotiation (`CVM_E2E_PROTOCOL=legacy` forces the 2025 handshake).
- **ci:** GitHub Actions `actions/checkout` and `actions/setup-node` v7 (Node 24 runtime), pinned by commit SHA.

## 2.1.1 (2026-10-09)

### 🩹 Fixed

- **compiler:** unsupported constructs (`Math.*`, `Date.*`, unsupported method calls, computed property names, compound assignment to array elements, unsupported loop variable declarations) are reported as compile errors with line and column instead of silently dropping the statement or leaving a half-emitted loop; an unpatched jump is reported as an internal compiler error.
- **compiler:** `break` inside `for…of` / `for…in` no longer fails at runtime with `ITER_END: No active iterator`.
- **vm:** `slice` works with one argument (`s.slice(n)`) and on arrays (returns a new array).
- **e2e:** the test client exit code reflects load, start and execution failures, and supports `--expect-error=<text>` for intentional-error programs; the e2e suite no longer reports failing programs as passed.
- **packaging:** `bin` field fixed (no npm publish warning); stale build artifacts removed from the repository.
- **deps:** `@modelcontextprotocol/sdk` 1.17.2 → 1.32.1 (same major; Node ≥18, zod `^3.25 || ^4.0`); test transport typed for the stricter 1.32 result types.

## 2.1.0 (2026-10-09)

### 🚀 Changed

- **mcp:** `submitTask` replies according to the state the program reached: `OK. Call getTask for the next task.` while more tasks follow, `OK. Execution completed.` (or `OK. Execution completed with result: …`) at the end, `Error: …` (isError) on failure — instead of a bare `Execution resumed`.
- **mcp:** `getTask` appends `--- When done, call submitTask with your result as requested.` to every task, so agents never answer in chat.
- **vm:** `VMManager.reportCCResult` returns the `ExecutionResult` it reached.
- **planexecutor:** prompts carry a tiered test scope — focused tests while developing (RED/GREEN/FIX), the touched packages at the block gate (VERIFY/RE-VERIFY), the full suite once at FINAL REVIEW.
- **planexecutor:** moved from `test/programs/tddab/` to `apps/cvm-server/programs/` (shipped builtin `@planexecutor` unchanged).

### 🩹 Fixed

- **planexecutor:** the CROSS-CHECK prompt asks to submit the JSON via `cvm_submitTask` instead of "Respond ONLY with the completed JSON", which made agents print it in chat and stall (fixes [#11](https://github.com/LadislavSopko/cvm/issues/11)).
- **planexecutor:** the CROSS-CHECK answer is extracted from code fences or surrounding prose and validated (every required key must be `true`/`false`); invalid or incomplete answers are re-asked until valid instead of silently passing.
- **vm:** `getTask` keeps the program return value when the program completes inside `submitTask`.
- **plan parser:** red-test keys use the full normalized test text (no 40-character truncation, which made different tests collide); duplicate red tests in one block are a validation error.

## 2.0.0 (2026-07-02)

### 🚨 Breaking Changes

- **storage:** removed MongoDB storage backend; file storage only. `CVM_STORAGE_TYPE=mongodb` now throws at storage creation with a clear message pointing to file storage. The dead `@cvm/mongodb` package and `mongodb` dependency have been removed from all packages.

## 1.2.0 (2026-07-02)

### 🚀 Features

- **plan parser:** strict `<red>` / `<actions>` content validation — any non-empty line inside those sections that is not a valid `- test:` / `- action:` item is now a hard validation error with its 1-based line number, instead of being silently dropped (fixes [#10](https://github.com/LadislavSopko/cvm/issues/10)). Annotations must go after the colon.
- **skills:** add three universal, agent-agnostic skills — `cvm-plan-create`, `cvm-plan-review`, `cvm-plan-execute` — so any AI agent can author, review, and drive CVM-PP plans standalone.
- **docs:** CVM Plan Protocol (CVM-PP) specification bumped to v1.1 documenting the strict content rule and tag-placement.

### 🩹 Fixes

- **vm:** prevent sandbox escape via path prefix match — `isPathAllowed` now requires a path-separator boundary so a sibling like `/data/app-secrets` no longer matches sandbox `/data/app`.

## 1.1.0 (2026-06-02)

This was a version bump only for cvm-server to align it with other projects, there were no code changes.

# 1.0.0 (2026-06-01)

### 🚀 Features

- license migration Apache-2.0 → AGPL-3.0-or-later + commercial dual licensing (v1.0.0) ([54f3ced](https://github.com/LadislavSopko/cvm/commit/54f3ced))
- MB update before commit + benchmark-runner + version 0.16.0-next.8 ([84222a0](https://github.com/LadislavSopko/cvm/commit/84222a0))
- mission context per block (not per CC) + remove MISSION BRIEFING + version 0.16.0-next.6 ([dcb7159](https://github.com/LadislavSopko/cvm/commit/dcb7159))
- step plan support (<actions> tag) + version 0.16.0-next.5 ([5950c59](https://github.com/LadislavSopko/cvm/commit/5950c59))
- CROSS-CHECK guardrail with JSON verification + version 0.16.0-next.4 ([f67ed9f](https://github.com/LadislavSopko/cvm/commit/f67ed9f))
- server_info tool + version 0.16.0-next.3 + publish registry fix ([79c9256](https://github.com/LadislavSopko/cvm/commit/79c9256))
- multi-file TDDAB plan support + version 0.16.0-next.2 ([c316d0a](https://github.com/LadislavSopko/cvm/commit/c316d0a))
- CVM skills + publish-next target + test examples setup ([d106340](https://github.com/LadislavSopko/cvm/commit/d106340))
- planexecutor completedBlocks tracking + built-in @planexecutor loading ([c02f3b5](https://github.com/LadislavSopko/cvm/commit/c02f3b5))
- add program management tools - list, delete, restart ([0020dd3](https://github.com/LadislavSopko/cvm/commit/0020dd3))
- implement execution management tools ([f6eef56](https://github.com/LadislavSopko/cvm/commit/f6eef56))
- ⚠️  implement toString() method and implicit main() execution ([62b3992](https://github.com/LadislavSopko/cvm/commit/62b3992))
- ⚠️  add complete object support to CVM (v0.9.0) ([365225e](https://github.com/LadislavSopko/cvm/commit/365225e))
- ⚠️  implement fs.listFiles() with sandboxing and glob filtering ([693b61d](https://github.com/LadislavSopko/cvm/commit/693b61d))
- complete Phase 3 - for-of loops with break/continue support ([b8bf17b](https://github.com/LadislavSopko/cvm/commit/b8bf17b))
- implement unary operators (++, --, unary -, unary +) ([d85a30b](https://github.com/LadislavSopko/cvm/commit/d85a30b))
- implement essential string methods (substring, indexOf, split) ([3b33893](https://github.com/LadislavSopko/cvm/commit/3b33893))
- implement Phase 1 language extensions - arrays and JSON parsing ([9b6f5ba](https://github.com/LadislavSopko/cvm/commit/9b6f5ba))

### 🩹 Fixes

- persist iterator state across CC calls for for-of loops ([d529c99](https://github.com/LadislavSopko/cvm/commit/d529c99))
- package.json loading error in npx context ([7b84cf4](https://github.com/LadislavSopko/cvm/commit/7b84cf4))
- critical bin script error requiring wrong file extension ([5b1a3ab](https://github.com/LadislavSopko/cvm/commit/5b1a3ab))
- TypeScript errors and add proper stack underflow checks ([cf6943b](https://github.com/LadislavSopko/cvm/commit/cf6943b))
- MCP server now uses actual package version ([8d99d7b](https://github.com/LadislavSopko/cvm/commit/8d99d7b))

### ⚠️  Breaking Changes

- None - backward compatible with existing programs
- CVMObject.properties changed from Map<string, CVMValue> to Record<string, CVMValue> for JSON compatibility
- fs.listFiles() now returns array of absolute path strings instead of file objects

### ❤️ Thank You

- Ladislav Sopko @LadislavSopko

## 0.9.2 (2025-06-21)

### 🚀 Features

- **Universal toString() Method** - Add toString() support for all types
  - Works on strings, numbers, booleans, null, undefined, arrays, objects
  - Returns consistent string representations
  - Implemented as TO_STRING opcode

- **Implicit main() Execution** - Make main() function calls optional
  - Programs now execute automatically
  - Backward compatible with existing code
  - Simplifies program structure

### 🩹 Fixes

- Fix API.md documentation accuracy
  - Property access returns `undefined` (not `null`)
  - for-of loops snapshot only array length (not full array)

### ❤️ Thank You

- Ladislav Sopko @LadislavSopko

## 0.9.1 (2025-06-21)

### 🚀 Features

- **Universal toString() Method** - Add toString() support for all types
  - Works on strings, numbers, booleans, null, undefined, arrays, objects
  - Returns consistent string representations
  - Implemented as TO_STRING opcode

- **Implicit main() Execution** - Make main() function calls optional
  - Programs now execute automatically
  - Backward compatible with existing code
  - Simplifies program structure

### 📝 Documentation

- Sync cvm-server README with main project README
- Update copyright year to 2025
- Update API.md with toString() and optional main() documentation
- Ensure npm package has accurate documentation

### ❤️ Thank You

- Ladislav Sopko @LadislavSopko

## 0.9.0 (2025-06-21)

### 🚀 Features

- **Complete Object Support** - Full implementation of objects in CVM
  - Object literals with `{}` syntax
  - Property access (dot and bracket notation)
  - Property assignment with dynamic property creation
  - Nested objects support
  - Shorthand property syntax
  - JSON.stringify() for objects
  - Object persistence through CC (Cognitive Call) state

### 🔧 Improvements

- Migrate from Map to Record for JSON compatibility
- Complete test coverage for object operations
- Integration tests for object persistence across CC calls

### 📝 Documentation

- Fix API.md accuracy issues:
  - Property access returns `undefined` (not `null`)
  - for-of loops snapshot only array length (not full array)
  - Add type system special behaviors section

### ❤️ Thank You

- Ladislav Sopko @LadislavSopko

## 0.8.0 (2025-06-20)

### 🚀 Features

- implement additional string methods (slice, charAt, toUpperCase, toLowerCase)
- add STRING_SLICE, STRING_CHARAT, STRING_TOUPPERCASE, STRING_TOLOWERCASE opcodes
- support JavaScript-compatible slice with negative indices
- add ternary conditional operator (?:) with proper short-circuit evaluation
- implement break and continue statements for all loop types

### 🩹 Fixes

- fix string method handlers to properly detect optional arguments
- improve substring handler to match JavaScript behavior with argument validation

### ❤️ Thank You

- Ladislav Sopko @LadislavSopko

## 0.7.0 (2025-06-20)

### 🚀 Features

- implement fs.listFiles() with sandboxing and glob pattern support
- add FS_LIST_FILES opcode with waiting_fs state management
- support recursive directory listing and file filtering
- implement sandboxed file system with CVM_SANDBOX_PATHS environment variable

### 🩹 Fixes

- fix critical bug where for-of loop iterators were lost during CC calls
- add iterators field to Execution interface for state persistence
- update VMManager to save/restore iterator state across async operations

### ❤️ Thank You

- Ladislav Sopko @LadislavSopko

## 0.6.0 (2025-06-19)

### 🚀 Features

- implement all unary operators (++, --, unary -, unary +)
- add pre/post increment and decrement with proper return values
- implement unary minus for negation and unary plus for type conversion
- implement all compound assignment operators (+=, -=, *=, /=, %=)
- add smart += detection: CONCAT for strings, ADD for numbers
- support complex expressions in compound assignments (e.g., x += y * 2)

### 🩹 Fixes

- fix cvmToNumber to return 0 for empty strings (JavaScript behavior)
- improve compiler handling of compound assignments with early return

### ❤️ Thank You

- Ladislav Sopko @LadislavSopko

## 0.5.0 (2025-06-19)

### 🚀 Features

- implement essential string methods (substring, indexOf, split)
- add STRING_SUBSTRING, STRING_INDEXOF, STRING_SPLIT opcodes
- support method chaining for string operations
- handle edge cases: negative indices, empty delimiters
- implement undefined value type with full JavaScript semantics
- add PUSH_UNDEFINED opcode for undefined literals

### 🩹 Fixes

- fix LOAD opcode to return undefined for uninitialized variables (JavaScript behavior)
- improve stack handling for string method arguments

### ❤️ Thank You

- Ladislav Sopko @LadislavSopko

## 0.4.3 (2025-06-19)

### 🩹 Fixes

- fix package.json loading error in npx context by trying multiple paths
- add fallback version when package.json cannot be found

### ❤️ Thank You

- Ladislav Sopko @LadislavSopko

## 0.4.2 (2025-06-19)

### 🩹 Fixes

- republish with correct build from proper directory

### ❤️ Thank You

- Ladislav Sopko @LadislavSopko

## 0.4.1 (2025-06-19)

### 🩹 Fixes

- fix critical bin script error requiring wrong file extension (main.js instead of main.cjs)

### ❤️ Thank You

- Ladislav Sopko @LadislavSopko

## 0.4.0 (2025-06-19)

### 🚀 Features

- implement return statements from main() with program results
- implement string.length with universal LENGTH opcode for strings and arrays  
- implement all logical operators (&&, ||, !) with JavaScript-like semantics
- add comprehensive comparison operators (<=, >=, ===, !==)
- add modulo operator (%) for arithmetic operations
- create integration test infrastructure with MCP protocol

### 🩹 Fixes

- fix VM error messages to include opcode type for better debugging
- fix monorepo build artifacts and dependency management
- add VM+Compiler integration tests to catch cross-package issues

### 📝 Documentation

- add comprehensive Memory Bank documentation system
- document critical missing features discovered during testing
- create architecture understanding guide for future development

### BREAKING CHANGES

- Execution result now includes `result` field containing return value from main()

### ❤️ Thank You

- Ladislav Sopko @LadislavSopko

## 0.3.3 (2025-06-18)

### 🚀 Features  

- implement Phase 2 complete - full control flow with if/else and while loops
- add all comparison operators (==, !=, <, >, <=, >=, ===, !==)
- add all arithmetic operators (+, -, *, /, %)
- implement smart ADD/CONCAT detection for proper string concatenation
- add CompilerState infrastructure for control flow management

### 🩹 Fixes

- fix critical arithmetic bug where addition was concatenating numbers
- fix array assignment issues with proper ARRAY_SET opcode

### ❤️ Thank You

- Ladislav Sopko @LadislavSopko

## 0.3.0 (2025-06-16)

### 🚀 Features

- implement Phase 1 language extensions - arrays and JSON parsing  
- add CVMValue type system for proper type handling
- implement array operations (literals, access, push, assignment)
- add safe JSON.parse() that returns empty array on errors
- create comprehensive test infrastructure

### ❤️ Thank You

- Ladislav Sopko @LadislavSopko

## 0.2.3 (2025-06-15)

### 🩹 Fixes

- add typescript to dependencies for runtime parser ([320a207](https://github.com/LadislavSopko/cvm/commit/320a207))

### ❤️ Thank You

- Ladislav Sopko @LadislavSopko

## 0.2.2 (2025-06-15)

### 🩹 Fixes

- use .cjs extension for bin script to work with ES module package type ([2a704c1](https://github.com/LadislavSopko/cvm/commit/2a704c1))

### ❤️ Thank You

- Ladislav Sopko @LadislavSopko

## 0.2.1 (2025-06-15)

### 🩹 Fixes

- correct bin script path for published package structure ([b5a4e38](https://github.com/LadislavSopko/cvm/commit/b5a4e38))

### ❤️ Thank You

- Ladislav Sopko @LadislavSopko

## 0.2.0 (2025-06-15)

### 🚀 Features

- add API configuration structure for future REST API support ([c35e374](https://github.com/LadislavSopko/cvm/commit/c35e374))

### 🩹 Fixes

- update README with feature list and conventional commits info ([71df7ef](https://github.com/LadislavSopko/cvm/commit/71df7ef))

### ❤️ Thank You

- Ladislav Sopko @LadislavSopko