# Step Plan: Gate Scenarios
**Date:** 2026-12-18

<mission>
Plan of the planexecutor gate scenarios (packages/mcp-server/src/lib/testing/plan-scenarios.ts).
One step block with two actions and two criteria. Nothing is changed: the answers are scripted.
</mission>

<block id="01-cleanup">
## Step-1: Remove the Old Config

<intro>
Remove the legacy config file.
</intro>

<actions>
- action: Delete config/legacy.json
- action: Remove its import from src/config.ts
</actions>

<success>
- [ ] config/legacy.json is gone
- [ ] the build still passes
</success>
</block>
