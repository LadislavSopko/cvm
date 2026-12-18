import { describe, it, expect } from 'vitest';
import { parseTddabPlan } from './tddab-parser.js';
import { buildUplan } from './uplan.js';
import { createPlanCC, phaseOf } from './testing/plan-cc.js';
import { runInVm } from './testing/plan-run.js';
import { readFileSync } from 'fs';
import { resolve } from 'path';

const WORKSPACE_ROOT = resolve(process.cwd(), '../..');
const SAMPLE_PLAN_PATH = resolve(WORKSPACE_ROOT, 'test/programs/tddab/sample-plan.md');
const SAMPLE_STEP_PLAN_PATH = resolve(WORKSPACE_ROOT, 'test/programs/tddab/sample-step-plan.md');
const EXECUTOR_PATH = resolve(WORKSPACE_ROOT, 'apps/cvm-server/programs/planexecutor.ts');

describe('TDDAB E2E Pipeline', () => {
  it('should parse sample-plan.md correctly with 3 blocks', () => {
    const planMd = readFileSync(SAMPLE_PLAN_PATH, 'utf-8');
    const result = parseTddabPlan(planMd, 'sample-plan.md');

    expect(result.valid).toBe(true);
    expect(result.plan).not.toBeNull();
    expect(result.plan!.blocks).toHaveLength(3);
    expect(result.plan!.blocks[0].id).toBe('01-greeting');
    expect(result.plan!.blocks[1].id).toBe('02-farewell');
    expect(result.plan!.blocks[2].id).toBe('03-summary');
    expect(result.plan!.mission).toContain('E2E validation');
  });

  it('should generate correct uplan.json structure from parsed plan', () => {
    const planMd = readFileSync(SAMPLE_PLAN_PATH, 'utf-8');
    const result = parseTddabPlan(planMd, 'sample-plan.md');
    const plan = result.plan!;

    const uplanData = buildUplan(plan.mission, plan.sourceFile, plan.blocks.map(block => ({ block, refFile: plan.sourceFile })));

    expect(uplanData.blocks).toHaveLength(3);
    expect(uplanData.blocks[0].id).toBe('01-greeting');
    expect(typeof uplanData.blocks[0].red).toBe('string');
    expect(typeof uplanData.blocks[0].success).toBe('string');
    expect(uplanData.blocks[0].red).toContain('- greet("World")');
    expect(uplanData.blocks[0].success).toContain('- [ ] greet function exists');
    expect(uplanData.blocks[0].planRef).toMatch(/^See sample-plan\.md lines \d+-\d+$/);
  });

  it.each([
    [SAMPLE_PLAN_PATH, 'sample-plan.md', 3],
    [SAMPLE_STEP_PLAN_PATH, 'sample-step-plan.md', 2],
  ])('should run every block of %s to completion through parseTddabPlan, buildUplan and runInVm with the default test CC', async (path, name, blockCount) => {
    const plan = parseTddabPlan(readFileSync(path, 'utf-8'), name).plan;
    if (plan === null) {
      throw new Error(name + ' does not parse');
    }
    const uplan = buildUplan(plan.mission, plan.sourceFile, plan.blocks.map(block => ({ block, refFile: plan.sourceFile })));

    const { prompts } = await runInVm(readFileSync(EXECUTOR_PATH, 'utf-8'), createPlanCC(), { '.cvm/uplan.json': JSON.stringify(uplan) });

    expect(prompts.filter(p => phaseOf(p) === 'COMMIT')).toHaveLength(blockCount);
    expect(phaseOf(prompts[prompts.length - 1])).toBe('FINAL-REVIEW');
  });
});
