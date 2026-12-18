import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { runInVm, typeCheckProgram } from './plan-run.js';

const WORKSPACE_ROOT = resolve(process.cwd(), '../..');
const PLANEXECUTOR_PATH = resolve(WORKSPACE_ROOT, 'apps/cvm-server/programs/planexecutor.ts');
const PROMPT_LIMIT = 500;

const program = (body: string) => `function main() {\n${body}\n}`;
const answerWith = (answer: string) => () => answer;

const SMALL_PROGRAM = program([
  'var name = fs.readFile("in.txt");',
  'var first = CC("first " + name);',
  'var second = CC("second");',
  'fs.writeFile("out.txt", first + "+" + second);',
  'console.log("wrote " + first);',
].join('\n'));

describe('plan-run: runInVm', () => {
  it('should return the prompts in order, the lines printed with `console.log` and the files written', async () => {
    let n = 0;
    const run = await runInVm(SMALL_PROGRAM, () => 'a' + (++n), { 'in.txt': 'Ada' });

    expect(run.prompts).toEqual(['first Ada', 'second']);
    expect(run.output).toEqual(['wrote a1']);
    expect(run.files).toEqual({ 'in.txt': 'Ada', 'out.txt': 'a1+a2' });
  });

  it('should give the program null from `fs.readFile` for a file that is not in the files given', async () => {
    const run = await runInVm(program('var text = fs.readFile("missing.txt");\nconsole.log(text === null ? "null" : "found");'), answerWith('done'));

    expect(run.output).toEqual(['null']);
  });

  it('should reject with the compile errors of a program that does not compile', async () => {
    await expect(runInVm(program('var r = 1 ?? 2;'), answerWith('done'))).rejects.toThrow(/Compilation failed.*Unsupported operator: \?\?/);
  });

  it('should reject with the runtime error of a program that fails', async () => {
    await expect(runInVm(program('var x = null;\nconsole.log(x.k);'), answerWith('done'))).rejects.toThrow(/Cannot read property 'k' of null/);
  });

  it('should stop with an error after 500 prompts', async () => {
    await expect(runInVm(program('while (true) {\n  CC("again");\n}'), answerWith('done'))).rejects.toThrow(String(PROMPT_LIMIT));
  });
});

describe('plan-run: typeCheckProgram', () => {
  let dir = '';
  beforeAll(() => { dir = mkdtempSync(join(tmpdir(), 'cvm-typecheck-')); });
  afterAll(() => { rmSync(dir, { recursive: true, force: true }); });

  const writeProgram = (name: string, lines: string[]): string => {
    const path = join(dir, name);
    writeFileSync(path, lines.join('\n'));
    return path;
  };

  it('should report no diagnostics for apps/cvm-server/programs/planexecutor.ts under strict', () => {
    expect(typeCheckProgram(PLANEXECUTOR_PATH)).toEqual([]);
  });

  it('should report a diagnostic with its line for a program that calls a method that does not exist on a string', () => {
    const path = writeProgram('bad-method.ts', ['function main() {', '  var s = "abc";', '  var t = s.shout();', '}']);

    const diagnostics = typeCheckProgram(path);

    expect(diagnostics).toHaveLength(1);
    expect(diagnostics[0]).toMatch(/^line 3: .*shout/);
  });

  it('should report a diagnostic for a program that declares the type of its parsed data and reads a field that type does not have', () => {
    const path = writeProgram('bad-field.ts', [
      'interface Data { blocks: string[]; }',
      'function main() {',
      '  var data: Data = JSON.parse("{}");',
      '  var n = data.blokcs;',
      '}',
    ]);

    expect(typeCheckProgram(path).some(d => d.startsWith('line 4: ') && d.includes('blokcs'))).toBe(true);
  });
});
