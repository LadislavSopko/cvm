# Planexecutor plans and scenarios

The plans of this folder drive the real planexecutor (`apps/cvm-server/programs/planexecutor.ts`):

| Plan | Used by |
|---|---|
| `sample-plan.md`, `sample-step-plan.md` | `run-all-tests.sh` (`--plan=`), `tddab-e2e.spec.ts`, scenario "three blocks of sample-plan.md" |
| `gate-plan.md` (1 TDDAB block, 2 tests, 2 criteria) | the gate scenarios of GREEN-GATE and of the TDDAB VERIFY |
| `gate-step-plan.md` (1 step block, 2 actions, 2 criteria) | the gate scenarios of the step VERIFY |

## The scenarios

`packages/mcp-server/src/lib/testing/plan-scenarios.ts` lists, once, how a model can answer and what
the program must ask next. For each gate (GREEN-GATE, TDDAB VERIFY, step VERIFY):

- every key true → the next phase;
- a right answer in a shape models often give (code fence, prose around, extra keys, prose with
  braces before or after, the template echoed first) → accepted at once;
- an answer the program cannot read (empty, `done`, `passed`, `true`, an array, `1`/`0`, `"true"`,
  keys in upper case, the template unchanged, a missing key, a key at null, the answer nested in
  another object, single quotes, a trailing comma, two different answers) → the same gate again,
  with "Your previous answer was not accepted" and the reason, and no FIX;
- one item false, every item false, false twice → one FIX per false answer, naming the failed items,
  then the same gate;
- invalid three times → asked four times (no limit).

Plus: skipped tests (RED answered without tests: GREEN-GATE all false → FIX naming every test,
VERIFY only after it passes), skipped verification (VERIFY `c2` false → FIX naming the second
criterion, VERIFY again, GREEN-GATE not asked again) and the three blocks of `sample-plan.md`.

Each scenario states the phases of all the prompts, in order, and text some prompts must hold;
`checkScenario` compares them with a run.

## Run them

From the repository root, with Node 22 (`source ~/.nvm/nvm.sh && nvm use 22`):

```bash
# in the real VM, a few seconds, no build needed
npx nx test @cvm/mcp-server --skip-nx-cache -- planexecutor.spec.ts -t scenarios

# through MCP on the built server: parsePlan, loadFile @planexecutor, getTask, submitTask
bash test/programs/run-plan-scenarios.sh            # all of them (builds first)
bash test/programs/run-plan-scenarios.sh "GREEN-GATE: asks again after the word passed"   # one, by name
```

The MCP run prints one line per scenario and ends with `Scenarios: N/N passed`. It stops at the
first scenario that fails, prints it with `✗` and what differs, and exits 1; fix it and run again. `run-all-tests.sh` runs all of them as the entry
`--scenario=all` of its `12-planexecutor` section.

## Add a scenario

1. Add it to `SCENARIOS` (or to `ACCEPTED` / `REJECTED`, which apply to every gate) in
   `plan-scenarios.ts`: a name, a plan of this folder, an override built with `answerAt` and
   `falseAt`, the expected phases, and optionally `contains`.
2. Run it in the VM, then through MCP, as above. A new plan goes in this folder.

When the planexecutor changes its phases or texts, the scenarios that no longer match say which
prompt differs.
