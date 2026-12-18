# CVM Plan Protocol (CVM-PP) Specification

**Status:** Stable · **Audience:** plan authors and tool builders (e.g. external plan
generators that want to emit CVM-executable plans) · **Protocol version:** 1.1

The **CVM Plan Protocol (CVM-PP)** is the Markdown plan format that CVM understands. The
promise is simple: **if you have a plan written in CVM-PP form, CVM knows how to drive an
agent through it** — validate it, compile it, and hand it to an AI agent one task at a
time, with no further transformation.

This document is the **contract** for CVM-PP. The CVM `parsePlan` tool accepts exactly
this grammar. If you generate plans programmatically, target CVM-PP and your output runs
as-is.

---

## 1. Overview

A **plan** is a Markdown file describing a piece of work as an ordered list of
**blocks**. Each block is an atomic, independently verifiable unit.

CVM does **not** execute the work itself. It turns a plan into a sequence of
**checkpoints** and hands them to an AI agent (Claude) **one task at a time** — the agent
is the one that drives itself through the plan, doing the actual work for each task and
reporting back. CVM holds all the loop / retry / resume / progress state, so the agent
can follow a long plan one step at a time without keeping the whole plan in its context.
Think of it as a guide rope (or GPS): CVM says "do this next", the agent does it,
CVM advances.

Two pieces consume the format:

1. **`parsePlan`** — a validator/compiler. It reads the Markdown, validates it against
   this grammar, and writes a compiled artifact `.cvm/uplan.json` (the "universal
   plan"). On any violation it fails with `line N: message` errors and writes nothing.
2. **`planexecutor`** — the runtime program. It reads `.cvm/uplan.json` and walks the
   blocks, emitting one phase task at a time to the AI agent (via CVM's `CC()`
   checkpoints) and advancing as the agent reports each task done. The agent does the
   work; `planexecutor` just sequences the tasks and keeps state.

There are **two plan shapes**:

- **Single-file** — mission and all blocks in one `.md` file.
- **Multi-file** — an *index* file holds the mission and a `<files>` list; each listed
  sub-file holds only blocks. Blocks are merged in file order.

There are **two plan types**, auto-detected (you do not declare it):

- **`tddab`** — test-driven blocks (use `<red>`). Default.
- **`step`** — action blocks (use `<actions>`). Selected only when **every** block is an
  action block.

---

## 2. Lexical rules

- Encoding: UTF-8 Markdown.
- Tags are matched **after trimming leading/trailing whitespace** on a line. Indentation
  does not matter, but a tag must be the first non-whitespace token on its line.
- All container tags (`<mission>`, `<intro>`, `<red>`, `<actions>`, `<success>`,
  `<block>`, `<files>`) may be written **inline** (`<tag>content</tag>` on one line) or
  **multiline** (open tag, content lines, close tag on its own line). `<mission>` and
  `<intro>` support both forms; list tags are normally multiline.
- Inside `<red>` and `<actions>` tags, every non-empty line **must** match the item
  pattern (`- test:` / `- action:`). A non-empty line that does not match is a **hard
  validation error** (see §4.6); only blank / whitespace-only lines are allowed between
  items. Other list tags (`<files>`, `<success>`) still ignore non-matching lines.
- Markdown outside the recognized tags (prose, `###` headings, fenced code blocks) is
  ignored by the parser but is preserved in the source file and reachable by the
  executor via `planRef` (§6).

---

## 3. Grammar (EBNF-style)

```
plan            = single_file_plan | index_plan ;

single_file_plan= mission , { block }+ ;          (* at least one block *)

index_plan      = mission , files_list ;          (* blocks live in sub-files *)
sub_file        = { block }+ ;                     (* no mission required *)

mission         = "<mission>" , text , "</mission>" ;       (* non-empty *)

files_list      = "<files>" , { "- " , filename }+ , "</files>" ;

block           = block_open ,
                  [ title ] ,
                  intro ,
                  ( red | actions ) ,
                  success ,
                  "</block>" ;

block_open      = '<block id="' , block_id , '">' ;
block_id        = digit , digit , "-" , kebab ;             (* see §4.3 *)

title           = "## TDDAB-" , number , ": " , text ;      (* optional *)
intro           = "<intro>" , text , "</intro>" ;           (* non-empty *)

red             = "<red>" , { "- test: " , text }+ , "</red>" ;
actions         = "<actions>" , { "- action: " , text }+ , "</actions>" ;

success         = "<success>" , { "- [ ] " , text }+ , "</success>" ;
```

> Note: the EBNF shows logical structure. The parser is line-oriented. Prose and code
> outside list tags are ignored, but inside `<red>` / `<actions>` every non-empty line
> must be a valid item — an unparseable line there is a hard error (§4.6, §8).

---

## 4. Element reference

### 4.1 `<mission>` (required, except in sub-files)
Free-form, multiline text describing the overall goal, tech stack, rules, and files to
touch. It is injected as `PROJECT CONTEXT:` into every block prompt, so make it useful
standalone context.

- **Required** in single-file plans and in the index of a multi-file plan.
- Must be **non-empty**.
- In multi-file **sub-files** the mission is **not required** and, if present, is
  **silently ignored** — the index mission is authoritative.

### 4.2 `<files>` (multi-file mode only)
Presence of a `<files>` tag in a file switches `parsePlan` to multi-file mode and marks
that file as the index.

```
<files>
- 01-parser.md
- 02-services.md
</files>
```

- Each entry is a `- filename` line (relative to the index file's directory).
- **File order = execution order.**
- Blank lines / non-`-` lines inside the tag are ignored.

### 4.3 `<block id="...">` (one or more)
The unit of execution.

- `id` **must** match `^\d{2}-[a-z0-9]+(-[a-z0-9]+)*$` — two digits, a hyphen, then
  kebab-case. Examples: `01-parser`, `02-task-store`, `10-final-cycle`.
- `id` **must be globally unique** across the whole plan (across all sub-files in
  multi-file mode). A duplicate is a hard error.
- A block must be closed with `</block>`.

### 4.4 `## TDDAB-N: Title` (optional but recommended)
A heading inside the block matching `## TDDAB-<number>: <title>` sets the block title
(used in logs and phase prompts). If absent, the title is empty. The `N` is cosmetic —
ordering comes from block position/file order, not from this number.

### 4.5 `<intro>` (required)
Per-block context: what this block is about, which files to modify, which test file,
dependencies on other blocks. Injected as `CONTEXT:` into the block's prompts. Must be
non-empty.

### 4.6 `<red>` vs `<actions>` (exactly one required)
This choice picks the block's nature.

**`<red>`** — for test-driven blocks. Each item is the description of a failing test to
write first:
```
<red>
- test: parseFilesTag returns empty array if no files tag
- test: duplicate block id across files returns an error
</red>
```

**`<actions>`** — for non-test "do this" steps:
```
<actions>
- action: run the database migration
- action: update the changelog
</actions>
```

Rules:
- A block must have **either** `<red>` **or** `<actions>`, with **at least one** item.
- **Strict content rule.** Inside `<red>` every non-empty line must match `- test:` and
  inside `<actions>` every non-empty line must match `- action:`. Any non-empty line that
  does not match is a **hard validation error** reported with its 1-based line number
  (e.g. `Block "X" has unparseable line in red at line N: "..."`); no `uplan.json` is
  written. Blank / whitespace-only lines are permitted between items. This makes the
  contents a strict contract — you cannot interleave prose or code inside these tags;
  put such detail in the `### Implementation` body instead (reachable via `planRef`, §6).

**Tag placement — annotations go AFTER the colon.** Any tag/annotation (e.g.
`@local-only`) must appear in the item text, **after** the `:`, never between the word
`test`/`action` and the colon. A tag before the colon breaks the item pattern and, prior
to CVM-PP v1.1, was silently dropped while `parsePlan` still reported `valid:true`
(GitHub issue #10). It is now a hard error.

```
WRONG — tag before the colon (does not match `- test:`, hard error):
- test @local-only: register happy path

CORRECT — tag after the colon (parses as a normal test item):
- test: register happy path @local-only — needs a live DB
```

### 4.7 `<success>` (required)
The acceptance checklist. Each item is an unchecked Markdown checkbox:
```
<success>
- [ ] parseFilesTag exported and returns correct list
- [ ] all tests pass: npx nx test mcp-server
</success>
```
- At least one `- [ ]` item is required.
- These become the **VERIFY** criteria — the executor asks the agent to prove each one
  against the actual code with file:line evidence before the block can pass.

---

## 5. Plan type detection (`tddab` vs `step`)

You do **not** declare the type. `parsePlan` derives it:

| Blocks present                         | Resulting type |
|----------------------------------------|----------------|
| at least one `<red>` block             | `tddab`        |
| **all** blocks are `<actions>` blocks  | `step`         |

Consequences:
- A plan with mixed `<red>` and `<actions>` blocks is classified as **`tddab`** as a
  whole (the executor still runs each block by its own nature where relevant). If you
  want a pure `step` plan, make every block an `<actions>` block.
- `tddab` blocks get the full RED → GREEN → GREEN-GATE → VERIFY → COMMIT cycle and
  commit with `feat:`. `step` blocks get EXECUTE → VERIFY → COMMIT and commit with
  `chore:`.

---

## 6. Compiled output: `.cvm/uplan.json`

`parsePlan` writes this artifact (backing up any previous one to `.bak`). You normally
do not produce it directly, but understanding it clarifies what the parser keeps:

```jsonc
{
  "type": "tddab",                       // or "step"
  "mission": "PROJECT: …",               // full mission text
  "sourceFile": "/abs/path/plan.md",     // index (or the single file)
  "sourceFiles": ["/abs/index.md", …],   // multi-file only: all source paths
  "blocks": [
    {
      "id": "01-parser",
      "title": "Make Mission Optional in Parser",
      "intro": "…",                      // full intro text
      "red": "- test: …\n- test: …",     // joined item lines (test OR action)
      "redItems": ["…", "…"],            // the same items, one string each
      "redKeys": ["parsetddabplan_with_…", …],  // normalized keys, see below
      "success": "- [ ] …\n- [ ] …",     // joined checklist
      "successItems": ["…", "…"],        // the same criteria, one string each, without "- [ ]"
      "planRef": "See /abs/01-parser.md lines 3-51"  // back-pointer to source
    }
  ]
}
```

Key points:
- **`planRef`** is how detail survives. The parser keeps only the structured items; the
  full `### Implementation` prose, code snippets, etc. stay in the source file and the
  executor is told to read them via `planRef`. **Put rich implementation guidance in the
  block body** — it is not lost, it is referenced.
- **`redItems`** and **`successItems`** carry the items of `red` and `success` one by one,
  in order, so the executor can name a single test or criterion. `redKeys[i]` is the key of
  `redItems[i]`.
- **`redKeys`** are derived from each `red`/`action` item by: strip non-alphanumeric
  (keep spaces), trim, collapse spaces to `_`, lowercase (no truncation). They are
  the keys of the executor's GREEN-GATE, which confirms each test exists and passes.
  Two red tests of one block that normalize to the same key are a validation error.

---

## 7. Execution model (what authors should know)

For each block, in order, `planexecutor` hands the agent these tasks one at a time (the
agent does the work and reports back after each; CVM advances only on the agent's reply):

**`tddab` block:**
1. **RED** — write only the failing tests from `<red>`.
2. **GREEN** — implement the minimum to pass; reads `planRef` for detail.
3. **GREEN-GATE** — for each test (`redKeys`): does it exist and pass?
4. **VERIFY** — check each `<success>` criterion (`c1`, `c2`, …) against the real state.
5. **UPDATE MEMORY BANK**, then **COMMIT** (`feat: <title>`).

**`step` block:**
1. **EXECUTE** the `<actions>`.
2. **VERIFY** `<success>` (`c1`, `c2`, …).
3. **UPDATE MEMORY BANK**, then **COMMIT** (`chore: <title>`).

**Gates.** GREEN-GATE and VERIFY are answered with the JSON template the task gives —
one key per item, each `true` or `false` — and the executor decides. An answer that is not
valid (no object, a key missing, a value that is not `true`/`false`) is asked again with the
reason. A key at `false` leads to a **FIX** that names the failed items, then the same gate
again, until every key is `true`.

**Resume:** completed block ids are appended to `.cvm/uplan-progress.json`; on restart
those blocks are skipped. Delete that file to re-run from scratch.

Design implications for authors:
- Blocks should be **independently verifiable** and **ordered by dependency** (a block
  may depend on earlier ones; say so in `<intro>`).
- `<success>` items must be **objectively checkable** (the agent must be able to point at
  code/tests). Vague criteria stall the FIX loop.
- `<red>`/`<actions>` items should be **specific enough to write directly**.

---

## 8. Validation rules (hard errors)

`parsePlan` rejects the plan (no `uplan.json` written) on any of:

| Condition | Message (shape) |
|-----------|-----------------|
| No `<mission>` (when required) | `Missing <mission> tag` |
| Empty `<mission>` | `<mission> tag is empty` |
| `id` not `NN-kebab-case` | `Block id "X" must be NN-kebab-case format` |
| Duplicate `id` | `Duplicate block id "X"` |
| Block never closed | `Block "X" never closed with </block>` |
| Missing/empty `<intro>` | `Block "X" missing <intro> tag` / `has empty <intro>` |
| Missing `<red>`/`<actions>` | `Block "X" missing <red> or <actions> tag` |
| `<red>`/`<actions>` with no items | `Block "X" has <red>/<actions> but no "- test:"/"- action:" lines` |
| Unparseable line inside `<red>` | `Block "X" has unparseable line in red at line N: "..."` |
| Unparseable line inside `<actions>` | `Block "X" has unparseable line in actions at line N: "..."` |
| Missing `<success>` | `Block "X" missing <success> tag` |
| `<success>` with no `- [ ]` items | `Block "X" has <success> but no "- [ ]" items` |
| No blocks at all (when required) | `No <block> tags found` |
| (multi-file) sub-file not found | `Sub-file not found: F` |
| (multi-file) duplicate id across files | `Duplicate block id "X" in F` |

Errors are reported with 1-based line numbers.

---

## 9. Complete examples

### 9.1 Single-file `tddab` plan

```markdown
# TDDAB Plan: Add slug helper

<mission>
PROJECT: Add a slug() helper to packages/util.
TECH STACK: TypeScript, Vitest. Tests: npx nx test util.
RULES: pure function, no deps.
</mission>

<block id="01-slug-basic">
## TDDAB-1: Basic slugify

<intro>
Add slug(s: string): string in packages/util/src/lib/slug.ts.
Test file: packages/util/src/lib/slug.spec.ts.
</intro>

<red>
- test: slug("Hello World") returns "hello-world"
- test: slug("  A  B ") trims and collapses spaces
</red>

### Implementation
Lowercase, trim, replace non-alphanumerics with single hyphens.

<success>
- [ ] slug() exported from slug.ts
- [ ] both tests pass: npx nx test util -- slug
</success>
</block>
```

### 9.2 Multi-file plan

**`index.md`**
```markdown
# Plan: Feature X

<mission>
PROJECT: Build feature X across parser and services layers.
</mission>

<files>
- 01-parser.md
- 02-services.md
</files>
```

**`01-parser.md`** (no mission)
```markdown
# Parser Layer

<block id="01-parse-token">
## TDDAB-1: Tokenizer
<intro>Add tokenizer in parser.ts. Test: parser.spec.ts.</intro>
<red>
- test: tokenize("a b") returns ["a","b"]
</red>
<success>
- [ ] tokenize exported and test passes
</success>
</block>
```

### 9.3 `step` plan (all actions)

```markdown
# Step Plan: Release prep

<mission>
PROJECT: Prepare the 1.2.0 release.
</mission>

<block id="01-bump-version">
## TDDAB-1: Bump version
<intro>Update package.json version to 1.2.0.</intro>
<actions>
- action: set version to 1.2.0 in package.json
- action: update CHANGELOG.md with the 1.2.0 section
</actions>
<success>
- [ ] package.json shows 1.2.0
- [ ] CHANGELOG has a 1.2.0 entry dated today
</success>
</block>
```

---

## 10. Authoring checklist (for generators)

- [ ] Exactly one `<mission>` (single-file) or one mission in the index (multi-file).
- [ ] Every block id is `NN-kebab-case` and globally unique.
- [ ] Every block has a non-empty `<intro>`.
- [ ] Every block has `<red>` (≥1 `- test:`) **or** `<actions>` (≥1 `- action:`).
- [ ] Every block has `<success>` with ≥1 `- [ ]` item, all objectively checkable.
- [ ] Blocks ordered by dependency; cross-block deps stated in `<intro>`.
- [ ] Rich implementation detail placed in the block body (reachable via `planRef`).
- [ ] For a pure `step` plan, **all** blocks use `<actions>`.
- [ ] Inside `<red>`/`<actions>`, every non-empty line is a valid `- test:`/`- action:`
      item; annotations go after the colon (§4.6).
- [ ] Validate with `parsePlan` before shipping; fix any `line N:` errors.

---

## 11. Changelog

### v1.1

- **Strict `<red>` / `<actions>` content.** Any non-empty line inside `<red>` or
  `<actions>` that is not a valid `- test:` / `- action:` item is now a hard validation
  error carrying its 1-based line number, instead of being silently dropped. Blank /
  whitespace-only lines remain permitted. Fixes GitHub issue #10, where a line with a tag
  before the colon (`- test @local-only: ...`) was dropped while `parsePlan` still
  reported `valid:true`. Annotations must go **after** the colon (§4.6).

### v1.0

- Initial CVM-PP specification.
