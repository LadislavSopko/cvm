# TDDAB Plan: Gate Scenarios
**Date:** 2026-12-18

<mission>
Plan of the planexecutor gate scenarios (packages/mcp-server/src/lib/testing/plan-scenarios.ts).
One TDDAB block with two tests and two criteria. Nothing is built: the answers are scripted.
</mission>

<block id="01-sum">
## TDDAB-1: Add a Sum Function

<intro>
Create a sum function. File: src/sum.ts + src/sum.spec.ts
</intro>

<red>
- test: sum(1, 2) returns 3
- test: sum(-1, 1) returns 0
</red>

<success>
- [ ] sum exists in src/sum.ts
- [ ] all tests pass
</success>
</block>
