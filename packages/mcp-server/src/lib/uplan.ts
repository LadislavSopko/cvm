// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2025-2026 Ladislav Sopko

import type { TddabBlock } from './tddab-parser.js';

/** One block of `.cvm/uplan.json`, as the planexecutor reads it. */
export interface UplanBlock {
  id: string;
  title: string;
  intro: string;
  red: string;
  redItems: string[];
  redKeys: string[];
  success: string;
  successItems: string[];
  planRef: string;
}

/** The content of `.cvm/uplan.json`. */
export interface Uplan {
  type: 'tddab' | 'step';
  mission: string;
  sourceFile: string;
  sourceFiles?: string[];
  blocks: UplanBlock[];
}

/** A parsed block and the plan file its lines belong to. */
export interface UplanSource {
  block: TddabBlock;
  refFile: string;
}

export function toRedKey(test: string): string {
  return test.replace(/[^a-zA-Z0-9 ]/g, '').trim().replace(/ +/g, '_').toLowerCase();
}

export function findDuplicateRedKey(redTests: string[]): string | undefined {
  const seen = new Set<string>();
  for (const t of redTests) {
    const key = toRedKey(t);
    if (seen.has(key)) return key;
    seen.add(key);
  }
  return undefined;
}

export function deducePlanType(blocks: { isAction: boolean }[]): 'tddab' | 'step' {
  const hasAction = blocks.some(b => b.isAction);
  const hasTest = blocks.some(b => !b.isAction);
  if (hasAction && !hasTest) return 'step';
  return 'tddab';
}

export function toUplanBlock(block: TddabBlock, refFile: string): UplanBlock {
  return {
    id: block.id,
    title: block.title,
    intro: block.intro,
    red: block.redTests.map(t => '- ' + t).join('\n'),
    redItems: [...block.redTests],
    redKeys: block.redTests.map(toRedKey),
    success: block.success.map(s => '- [ ] ' + s).join('\n'),
    successItems: [...block.success],
    planRef: `See ${refFile} lines ${block.startLine}-${block.endLine}`,
  };
}

export function buildUplan(mission: string, sourceFile: string, blocks: UplanSource[], sourceFiles?: string[]): Uplan {
  return {
    type: deducePlanType(blocks.map(b => b.block)),
    mission,
    sourceFile,
    ...(sourceFiles ? { sourceFiles } : {}),
    blocks: blocks.map(b => toUplanBlock(b.block, b.refFile)),
  };
}
