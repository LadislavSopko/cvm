# Spec — CVM status line: the phases of the new planexecutor

**Target:** `support/statusline/statusline.py` of the ai-agent `dev` set (installed copy:
`~/.claude/plugins/cache/ai-agent/dev/<version>/support/statusline/statusline.py`, and the copy
`install.py on user` writes in `~/.claude/`).
**Why:** cvm-server after 3.0.0 (feature 10, issue #14) changed the planexecutor's phases and the lines
it logs. The status line reads the phase from those lines and shows the wrong one in 7 of 14 cases.
Everything else the line reads is unchanged.

## 1. What does not change

- `.cvm/metadata.json` `currentExecutionId`, `.cvm/executions/<id>.json` with `programId`
  `planexecutor`, `state`, `status`, `output`, `error`;
- the program's variables `planType` (`"tddab"` | `"step"`) and `progress` (`"N/M"`);
- `.cvm/uplan.json` `blocks[].id`, `.cvm/uplan-progress.json` (the completed ids);
- completion: `state == "COMPLETED"` or `status == "complete"`.

So the bar, `N/M`, the block id, the error and the completion stay as they are. Only the phase in
brackets is wrong.

## 2. The two log protocols

### v1 — cvm-server 3.0.0 (what the status line reads today)

TDDAB: RED → GREEN → VERIFY → (FIX → RE-VERIFY)* → CROSS-CHECK → MB+COMMIT
Step: EXECUTE → VERIFY → (FIX → RE-VERIFY)* → MB+COMMIT

```
=== Block N/M: <id> - <title> ===
RED done for <id>                     | EXECUTE done for <id>
GREEN done for <id>
VERIFY result for <id>: <answer>
Fix attempt <k> for <id>
RE-VERIFY result for <id>: <answer>
CROSS-CHECK invalid for <id>: <problem>
CROSS-CHECK result for <id>: <answer> passed=<true|false>
CROSS-CHECK failed, fix attempt <k> for <id>
CROSS-CHECK re-verify failed, fix attempt <k> for <id>
Block <id> COMPLETED (n/m)
=== ALL <n> BLOCKS COMPLETED ===
```

### v2 — cvm-server after 3.0.0 (`apps/cvm-server/programs/planexecutor.ts`)

TDDAB: RED → GREEN → GREEN-GATE → VERIFY → MB → COMMIT
Step: EXECUTE → VERIFY → MB → COMMIT
A gate (GREEN-GATE, VERIFY) takes a JSON per item and the program judges it:
- answer it cannot read → the same gate again (logged `… answer not accepted …`);
- an item false → one FIX prompt, then the same gate again (logged `… failed …, fix <k>`; nothing is
  logged when the FIX is answered);
- every item true → the next phase (logged `… passed …`).
MB and COMMIT log nothing: after `VERIFY passed` the next line is `Block <id> COMPLETED`.

```
=== Block N/M: <id> - <title> ===
RED done for <id>                                  (TDDAB)
GREEN done for <id>                                (TDDAB)
GREEN-GATE answer not accepted for <id>: <reason>  (TDDAB)
GREEN-GATE failed for <id>, fix <k>                (TDDAB)
GREEN-GATE passed for <id>                         (TDDAB)
EXECUTE done for <id>                              (step)
VERIFY answer not accepted for <id>: <reason>
VERIFY failed for <id>, fix <k>
VERIFY passed for <id>
Block <id> COMPLETED (n/m)
=== ALL <n> BLOCKS COMPLETED ===
```
`SKIP block <id> (already completed)`, `Resuming: …`, `ERROR: …` exist in both and show no phase.

## 3. Which protocol — read from `.cvm/uplan.json`

The v2 `parsePlan` writes `redItems` and `successItems` in every block of `.cvm/uplan.json`
(`packages/mcp-server/src/lib/uplan.ts`); the v1 one does not, and the v2 planexecutor refuses a block
without `successItems`. The plan is always parsed by the server that executes it.

**Rule:** the first block of `uplan.json` has the key `successItems` → v2 rules; otherwise → v1
rules (today's, unchanged). The reader `read_plan` already loads the file; `Plan` gains
`protocol: Protocol` (`V1` | `V2`), and `phase_of` takes the rules of `(protocol, plan_type)`.

## 4. The v2 rules

The first rule whose prefix matches the last line that any rule knows wins (as today).

| Line starts with | Phase shown |
|---|---|
| `=== ALL ` | FINAL REVIEW |
| `Block ` | next block |
| `VERIFY answer not accepted` | VERIFY |
| `VERIFY failed` | FIX |
| `VERIFY passed` | MB+COMMIT |
| `=== Block ` | RED (TDDAB) / EXECUTE (step) |
| `RED done` | GREEN (TDDAB) |
| `GREEN done` | GREEN-GATE (TDDAB) |
| `GREEN-GATE answer not accepted` | GREEN-GATE (TDDAB) |
| `GREEN-GATE failed` | FIX (TDDAB) |
| `GREEN-GATE passed` | VERIFY (TDDAB) |
| `EXECUTE done` | VERIFY (step) |

New phase `Phase.GREEN_GATE = "GREEN-GATE"`, colour CYAN. `Phase.CROSS_CHECK` stays for v1.
After `… failed …, fix <k>` the line shows FIX until the gate answers again: the FIX and the gate
asked after it are one phase for the line (v2 logs nothing in between). Accepted.

Reference code (checked: 17/17 cases below, and a real log of an MCP run):

```python
class Protocol(Enum):
    V1 = "v1"  # cvm-server 3.0.0: VERIFY/RE-VERIFY/CROSS-CHECK
    V2 = "v2"  # after 3.0.0: GREEN-GATE and VERIFY gates in JSON

RULES_V2_COMMON: tuple[Rule, ...] = (
    Rule("=== ALL ", Phase.FINAL),
    Rule("Block ", Phase.NEXT),  # "Block <id> COMPLETED (n/m)"
    Rule("VERIFY answer not accepted", Phase.VERIFY),
    Rule("VERIFY failed", Phase.FIX),
    Rule("VERIFY passed", Phase.COMMIT),
)
RULES_V2: dict[PlanType, tuple[Rule, ...]] = {
    PlanType.TDDAB: (
        *RULES_V2_COMMON,
        Rule("=== Block ", Phase.RED),
        Rule("RED done", Phase.GREEN),
        Rule("GREEN done", Phase.GREEN_GATE),
        Rule("GREEN-GATE answer not accepted", Phase.GREEN_GATE),
        Rule("GREEN-GATE failed", Phase.FIX),
        Rule("GREEN-GATE passed", Phase.VERIFY),
    ),
    PlanType.STEP: (
        *RULES_V2_COMMON,
        Rule("=== Block ", Phase.EXECUTE),
        Rule("EXECUTE done", Phase.VERIFY),
    ),
}
# today's COMMON/RULES become RULES_V1, unchanged
```

## 5. Tests (acceptance)

`phase_of` with the log growing one line at a time; each line, the phase expected after it.

**v2 TDDAB**

| Last line | Phase |
|---|---|
| `=== Block 1/1: 01-sum - Sum ===` | RED |
| `RED done for 01-sum` | GREEN |
| `GREEN done for 01-sum` | GREEN-GATE |
| `GREEN-GATE answer not accepted for 01-sum: x` | GREEN-GATE |
| `GREEN-GATE failed for 01-sum, fix 1` | FIX |
| `GREEN-GATE passed for 01-sum` | VERIFY |
| `VERIFY answer not accepted for 01-sum: x` | VERIFY |
| `VERIFY failed for 01-sum, fix 1` | FIX |
| `VERIFY passed for 01-sum` | MB+COMMIT |
| `Block 01-sum COMPLETED (1/1)` | next block |
| `=== ALL 1 BLOCKS COMPLETED ===` | FINAL REVIEW |

**v2 step**

| Last line | Phase |
|---|---|
| `=== Block 1/1: 01-c - C ===` | EXECUTE |
| `EXECUTE done for 01-c` | VERIFY |
| `VERIFY answer not accepted for 01-c: x` | VERIFY |
| `VERIFY failed for 01-c, fix 1` | FIX |
| `VERIFY passed for 01-c` | MB+COMMIT |
| `Block 01-c COMPLETED (1/1)` | next block |

**v1** — today's behaviour, unchanged: `GREEN done` → VERIFY, `VERIFY result …: passed` →
CROSS-CHECK, `CROSS-CHECK result … passed=true` → MB+COMMIT, `Fix attempt` → FIX.

**Protocol detection**

| `.cvm/uplan.json` | Protocol |
|---|---|
| first block has `successItems` | V2 |
| blocks without `successItems` | V1 |
| missing, unreadable, no blocks | V1 (the phase falls back as today) |

A real v2 log to replay: run `bash test/programs/run-plan-scenarios.sh` in the cvm repository; each
scenario leaves its log in `test/integration/.cvm/outputs/<execution>.output` (e.g. a scenario
"GREEN-GATE: one item false…" has `GREEN-GATE failed`).

## 6. Out of scope

- Nothing changes in cvm-server for this: no version line in the log.
- No new phase for MB or COMMIT alone (v2 logs neither).
