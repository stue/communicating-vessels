/**
 * The check 0.4.14: R1 Google's table of deprecated features and fields is a table this version knows, and none of its rows is
 * a model; R3 a routed row whose cell opens with its target and goes on in sentences; R4 a replacement cell of Anthropic's
 * with two ids joined by "or"; R5 OpenAI's sentence that its self-serve fine-tuning API shut down, on a fine-tune's card; R6 the
 * six items carried from 0.4.13. No test here makes a network request: the pages are the made-up set in
 * tests/fixtures/pages-min/, copied and edited.
 */
import { describe, it, expect, afterAll } from 'vitest';
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runCheck } from '../src/engine.js';
import { ExtractSchema } from '../src/extract.js';
import * as check from '../src/ledger-check.mjs';
import { LEDGER, LEDGER_DEFINITIONS } from '../src/lifecycle-ledger.js';
import { LEDGER_READ_ON } from '../src/lifecycle.js';
import { renderModelFacts } from '../src/model-facts.js';
import { fromRecord, noRequestRead, readPagesFromDir } from '../src/pages.js';
import type { LedgerRow } from '../src/lifecycle-types.js';
import { READ, RECORD } from './helpers/read.js';

const PKG = join(dirname(fileURLToPath(import.meta.url)), '..');
const MIN = join(PKG, 'tests/fixtures/pages-min');
const ROOT = mkdtempSync(join(tmpdir(), 'check-0414-'));
afterAll(() => rmSync(ROOT, { recursive: true, force: true }));
const [A, O, G, C] = ['anthropic-deprecations.md', 'openai-deprecations.md', 'google-deprecations.html', 'google-changelog.html'] as const;
const TODAY = LEDGER_READ_ON;

type Edit = { file: string; from: string; to: string };
/** The made-up page set with edits, each of which must apply. */
function pagesWith(...edits: Edit[]): string {
  const d = mkdtempSync(join(ROOT, 'pages-'));
  cpSync(MIN, d, { recursive: true });
  for (const e of edits) {
    const before = readFileSync(join(d, e.file), 'utf8');
    const after = before.replace(e.from, () => e.to);
    if (after === before) throw new Error(`the edit did not apply to ${e.file}: ${e.from}`);
    writeFileSync(join(d, e.file), after);
  }
  return d;
}
const textOf = (dir: string, file: string) => check.pageTextOf(file, readFileSync(join(dir, file), 'utf8'));
const script = (name: string, ...args: string[]) => spawnSync(process.execPath, [join(PKG, 'scripts', name), ...args], { encoding: 'utf8' });
function gen(dir: string) {
  const out = join(mkdtempSync(join(ROOT, 'gen-')), 'lifecycle-ledger.ts');
  const r = script('build-ledger.mjs', '--pages', dir, '--out', out);
  const rows: LedgerRow[] = existsSync(out) ? JSON.parse(/export const LEDGER: readonly \w+\[\] = (\[[\s\S]*?\n\]);/.exec(readFileSync(out, 'utf8'))![1]!) : [];
  return { code: r.status, err: r.stderr, rows, out, written: existsSync(out) };
}
const row = (id: string) => LEDGER.find((r) => r.id === id)! as LedgerRow;
const site = (...models: string[]) =>
  ExtractSchema.parse({ project: { name: 't' }, callSites: [], models: models.map((model, i) => ({ model, where: `a.ts:${i + 1}`, platform: 'provider-api', context: 'runs' })) });
/** A bundled row with some fields replaced for one test, and put back. */
function withRow(id: string, fields: Partial<LedgerRow>, fn: () => void) {
  const r = row(id) as unknown as Record<string, unknown>;
  const was = { ...r };
  Object.assign(r, fields);
  try {
    fn();
  } finally {
    for (const k of Object.keys(r)) delete r[k];
    Object.assign(r, was);
  }
}
const count = (s: string, part: string) => s.split(part).length - 1;

// ── R1 — a table that names no model ─────────────────────────────────────
const FIELD_HEADER = ['Feature or field', 'Deprecation date', 'Removal date', 'Recommended replacement'];
/** A table in the made-up page's markup, under a heading of its own. */
const table = (heading: string, header: string[], ...rows: string[][]) =>
  `\n\n### ${heading}\n\n{% table %}\n${[header, ...rows].map((r) => r.map((c) => `  * ${c}`).join('\n')).join('\n\n  ---\n\n')}\n{% /table %}\n`;
const LAST = '  * April 1, 2026\n  * No shutdown date announced\n  * `gemini-mini-b`\n{% /table %}';
const after = (t: string): Edit => ({ file: G, from: LAST, to: LAST + t });
const FIELDS = table(
  'Deprecated features and fields  {% id="fields" %}',
  FIELD_HEADER,
  ['`Agent.base_environment` (`v1beta`)', 'December 22, 2026', 'January 15, 2027', '`Agent.environment` for single-user stateful agents, or [Agent templates](/docs/custom-agents#agent-templates).'],
  // shapes that would each be read, or stop the generator, in a table of models
  ['`gemini-field-1`', 'December 22, 2026', 'January 15, 2027', '`gemini-mini-b`'],
  ['`gemini-field-2` and `gemini-field-3`', 'December 22, 2026', 'January 15, 2027', 'requests reroute somewhere'],
  ['Session replay', 'December 22, 2026', 'January 15, 2027', ''],
);

describe('R1 — Google’s table of features and fields is known, and names no model', () => {
  const dir = pagesWith(after(FIELDS));
  const t = textOf(dir, G);

  it('the page is the page this version reads', () => {
    expect(t).toContain('Agent.base_environment');
    expect(check.pageShapeMisses(G, t)).toEqual([]);
    const read = readPagesFromDir(dir, { rows: [], definitions: [], urls: [check.PAGE_URL.google] });
    expect(read.pages.map((p) => p.ok)).toEqual([true]);
  });

  it('the same table in the markup Google serves since 2026-12-15, its body cells `<th>`', () => {
    const cells = (tag: string, cs: string[]) => `<tr>\n${cs.map((c) => `<${tag}>\n\n${c}\n\n</${tag}>`).join('\n')}\n</tr>`;
    const html = (header: string[], ...body: string[][]) => `<table>\n<thead>\n${cells('th', header)}\n</thead>\n<tbody>\n${body.map((b) => cells('th', b)).join('\n')}\n</tbody>\n</table>`;
    const page = (header: string[]) =>
      check.googlePageText(
        `# Gemini deprecations\n\n## Managed agents {#managed-agents}\n\n${html(['Model', 'Release date', 'Shutdown date', 'Recommended replacement'], ['`gemini-mini-a`', 'May 1, 2026', 'May 1, 2099', '`gemini-mini-b`'])}\n\n### Deprecated models {#d}\n\n### Deprecated features and fields {#managed-agents-deprecated-fields}\n\n${html(header, ['`Agent.base_environment` (`v1beta`)', 'December 22, 2026', 'January 15, 2027', '`Agent.environment`'])}\n`,
      );
    expect(check.pageShapeMisses(G, page(FIELD_HEADER))).toEqual([]);
    expect(check.tableIds(G, page(FIELD_HEADER)).map((x) => x.id)).toEqual(['gemini-mini-a']);
    expect(check.pageShapeMisses(G, page(['Feature or field', 'Deprecation date', 'Removal date', 'Replacement']))).toEqual([
      'a table header in the known columns (found "Feature or field", "Deprecation date", "Removal date", "Replacement")',
    ]);
  });

  it('any other header still refuses the page, by name: a third made-up one, one column changed, one column more, the columns in another order', () => {
    for (const h of [
      ['Tool', 'Sunset date', 'Notes', 'Owner'],
      ['Feature or field', 'Deprecation date', 'Shutdown date', 'Recommended replacement'],
      [...FIELD_HEADER, 'Notes'],
      FIELD_HEADER.slice(0, 3),
      ['Deprecation date', 'Feature or field', 'Removal date', 'Recommended replacement'],
    ]) {
      const d = pagesWith(after(FIELDS + table('Another table', h, ['`x-1`', 'a', 'b', 'c'])));
      const says = `a table header in the known columns (found ${h.map((c) => `"${c}"`).join(', ')})`;
      expect(check.pageShapeMisses(G, textOf(d, G)), says).toEqual([says]);
      const g = gen(d);
      expect(g.code).toBe(1);
      expect(g.written).toBe(false);
      expect(g.err).toContain(says);
    }
  });

  it('a table with no header row refuses the page; a row in words refuses a table of models, as before', () => {
    const none = pagesWith(after(table('No header', ['`x-1`', 'May 1, 2026', 'May 1, 2099', '`x-2`'])));
    expect(check.pageShapeMisses(G, textOf(none, G))).toEqual(['a table header in the known columns (found "`x-1`", "May 1, 2026", "May 1, 2099", "`x-2`")']);
    const words = pagesWith({ file: G, from: '  * `gemini-mini-old`\n', to: '  * Session replay\n' });
    expect(check.pageShapeMisses(G, textOf(words, G))).toEqual(['a table header in the known columns (found "Session replay", "May 1, 2024", "May 1, 2025", "`gemini-mini-b`")']);
  });

  it('fix pass 1: the rows of a table with an unknown header are never read as models', () => {
    const x = textOf(pagesWith(after(table('Another table', ['Tool', 'Sunset date', 'Notes', 'Owner'], ['`tool-9`', 'May 1, 2026', 'May 1, 2099', '']))), G);
    expect(check.googleTables(x).at(-1)!.kind).toBeUndefined();
    expect(check.googleModelRows(x)).toEqual(check.googleModelRows(textOf(MIN, G)));
    expect(check.tableIds(G, x).map((r) => r.id)).not.toContain('tool-9');
  });

  it('fix pass 1: the field header inside a table of models refuses the page', () => {
    const x = textOf(pagesWith({ file: G, from: '  * `gemini-mini-old`\n', to: `${FIELD_HEADER.map((c) => `  * ${c}`).join('\n')}\n\n  ---\n\n  * \`gemini-mini-old\`\n` }), G);
    expect(check.pageShapeMisses(G, x)).toEqual([`a table header in the known columns (found ${FIELD_HEADER.map((c) => `"${c}"`).join(', ')})`]);
  });

  it('one function says which tables are model tables', () => {
    expect(check.googleTables(t).map((x) => x.kind)).toEqual(['models', 'models', 'models', 'fields']);
    expect(check.googleModelRows(t)).toEqual(check.googleModelRows(textOf(MIN, G)));
    const agents = textOf(pagesWith(after(table('Preview agents', ['Agent', 'Release date', 'Shutdown date', 'Recommended replacement'], ['`agent-9`', 'May 1, 2026', 'May 1, 2099', '']))), G);
    expect(check.googleTables(agents).at(-1)!.kind).toBe('models');
    expect(check.tableIds(G, agents).map((x) => x.id)).toContain('agent-9');
  });

  it('the generator: the ledger of the page without the table, and no stop for its cells', () => {
    const g = gen(dir);
    expect(g.code, g.err).toBe(0);
    expect(g.rows).toEqual(gen(MIN).rows);
  });

  it('the sweep’s ids, the model-cell stops, the notices and a row’s confirmation read no row of it', () => {
    expect(check.tableIds(G, t)).toEqual(check.tableIds(G, textOf(MIN, G)));
    expect(check.modelCellStops(G, t)).toEqual([]);
    expect(check.tableRowOn(t, '`gemini-field-1` | December 22, 2026 | January 15, 2027 | `gemini-mini-b`')).toBe(false);
    expect(check.tableRowOn(t, '`gemini-mini-a` | May 1, 2026 | May 1, 2099 | `gemini-mini-b`')).toBe(true);
    // a callout under the table's heading that names a cell of it: no row of a model table is found for it
    const n = check.googleNotices(textOf(pagesWith(after(FIELDS.replace('{% table %}', '{% callout type="caution" %}\n`gemini-field-1` will be removed on January 15, 2027.\n{% /callout %}\n\n{% table %}'))), G));
    expect(n.notices).toEqual([]);
    expect(n.stops).toHaveLength(1);
    expect(n.stops[0]).toContain('names `gemini-field-1`, which has no row in that section\'s table');
  });

  it('the generator’s second rows: an id that stands in a table of models and in that one has one row', () => {
    const d = pagesWith(after(table('Deprecated features and fields', FIELD_HEADER, ['`gemini-mini-a`', 'December 22, 2026', 'January 15, 2027', ''])));
    const r = gen(d).rows.find((x) => x.id === 'gemini-mini-a')!;
    expect(r).toBeDefined();
    expect(r.secondRow).toBeUndefined();
  });

  it('the drift script: a model gone from its table is not shown a row of that one as its row', () => {
    const d = pagesWith({ file: G, from: '  * `gemini-mini-a`\n', to: '  * `gemini-mini-z`\n' }, after(table('Deprecated features and fields', FIELD_HEADER, ['`gemini-mini-a`', 'December 22, 2026', 'January 15, 2027', ''])));
    const r = script('ledger-drift.mjs', '--pages', d, '--ledger', gen(MIN).out);
    expect(r.status, r.stdout + r.stderr).toBe(1);
    expect(r.stdout).toContain('MOVED google gemini-mini-a');
    expect(r.stdout).not.toContain('page now: `gemini-mini-a` | December 22, 2026');
  });

  it('an id that stands only in that table is not recognised', () => {
    expect(LEDGER.some((r) => /base_environment|Agent\.environment/.test(r.id))).toBe(false);
    const facts = renderModelFacts('Agent.base_environment', { pages: READ, today: TODAY });
    expect(facts).toContain('`Agent.base_environment` was not recognised');
    const c = runCheck(site('Agent.base_environment'), { pages: READ, today: TODAY }).card;
    expect(c).toContain('`Agent.base_environment` was not recognised');
  });
});

// ── R2, R3, R4 — the ledger's moved rows ─────────────────────────────────
describe('R3 — a routed row whose replacement cell opens with its target and goes on in sentences', () => {
  const SAYS =
    '`gemini-mini-b`\n\n    `gemini-mini-a` is deprecated and no longer available in the studio. The endpoint stays active and automatically routes API requests to\n    `gemini-mini-b`. Automatic routing introduces two changes:\n\n    *   Requests ending with a `model` turn fail with an HTTP `400` error.\n    *   `top_k` is ignored.\n\n    Review [the guide](/docs/guide).';
  it('the replacement is the target alone; the row is quoted whole', () => {
    // in the markup of 2026-12-15 a cell's lines are one cell, bullets and all
    const inner = readFileSync(join(MIN, G), 'utf8').replace(/ +\{% id="([^"]+)" %\}/g, ' {#$1}');
    const html = inner.replace(/\{% table %\}\n([\s\S]*?)\n\{% \/table %\}/g, (_, b: string) => {
      const rows = b.split(/\n\s*---\s*\n/).map((r) => r.split('\n').map((l) => l.trim()).filter((l) => l.startsWith('*')).map((l) => l.replace(/^\*\s?/, '')));
      if (rows[1]![0] === '`gemini-mini-a`') [rows[1]![2], rows[1]![3]] = ['N/A', SAYS];
      const tr = (tag: string, cs: string[]) => `<tr>\n${cs.map((c) => `<${tag}>\n\n${c}\n\n</${tag}>`).join('\n')}\n</tr>`;
      return `<table>\n<thead>\n${tr('th', rows[0]!)}\n</thead>\n<tbody>\n${rows.slice(1).map((r) => tr('td', r)).join('\n')}\n</tbody>\n</table>`;
    });
    const g = gen(pagesWith({ file: G, from: readFileSync(join(MIN, G), 'utf8'), to: html }));
    expect(g.code, g.err).toBe(0);
    const r = g.rows.find((x) => x.id === 'gemini-mini-a')!;
    expect(r).toMatchObject({ word: 'deprecated', routesTo: 'gemini-mini-b', replacement: 'gemini-mini-b', dateText: 'N/A' });
    expect(r.replacementForm).toBeUndefined();
    expect(r.notice).toBeUndefined();
    expect(r.quote.replace(/\s+/g, ' ')).toContain('fail with an HTTP `400` error. * `top_k` is ignored.');
  });
  it('fix pass 1: a second id after the target stops the generator, with the row; the row’s own id there does not', () => {
    const routed = (cell: string) => gen(pagesWith({ file: G, from: '  * May 1, 2099\n  * `gemini-mini-b`\n', to: `  * May 1, 2099\n  * ${cell}\n` }));
    const SAID = '`gemini-mini-a` is deprecated. The endpoint automatically routes API requests to `gemini-mini-b`.';
    for (const cell of [
      `\`gemini-mini-b\` \`gemini-mini-c\` ${SAID}`, // a second id in a paragraph of its own
      `\`gemini-mini-b\` or \`gemini-mini-c\` ${SAID}`,
      '`gemini-mini-b` or `gemini-mini-c` (API requests automatically route to `gemini-mini-b`)',
      '`gemini-mini-b` (or `gemini-mini-c`; API requests automatically route to `gemini-mini-b`)',
      `\`gemini-mini-b\` or a later model. ${SAID}`,
      '`gemini-mini-b` The endpoint automatically routes API requests to `gemini-mini-b`.',
    ]) {
      const g = routed(cell);
      expect(g.code, cell).toBe(1);
      expect(g.written, cell).toBe(false);
      expect(g.err, cell).toContain('the replacement cell of `gemini-mini-a` under "Gemini 9 models" opens with its route target `gemini-mini-b` and goes on in a form this version does not read');
      expect(g.err, cell).toContain('row: `gemini-mini-a` | May 1, 2026 | May 1, 2099 | `gemini-mini-b`');
    }
    for (const cell of [`\`gemini-mini-b\` ${SAID}`, `\`gemini-mini-b\` (${SAID})`, '`gemini-mini-b` (API requests automatically route to `gemini-mini-b`)']) {
      const g = routed(cell);
      expect(g.code, g.err).toBe(0);
      expect(g.rows.find((x) => x.id === 'gemini-mini-a'), cell).toMatchObject({ routesTo: 'gemini-mini-b', replacement: 'gemini-mini-b' });
    }
  });
  it('fix pass 1: the same on an id’s second row', () => {
    const g = gen(pagesWith({ file: G, from: LAST, to: LAST.replace('  * `gemini-mini-b`\n', '  * `gemini-mini-b` or `gemini-mini-d` (API requests automatically route to `gemini-mini-b`)\n') }));
    expect(g.code).toBe(1);
    expect(g.err).toContain('the replacement cell of `gemini-mini-c` under "Live 9 models" opens with its route target `gemini-mini-b`');
    // and a second row in the form that is read keeps the target alone
    const ok = gen(pagesWith({ file: G, from: LAST, to: LAST.replace('  * `gemini-mini-b`\n', '  * `gemini-mini-b` `gemini-mini-c` is deprecated. The endpoint automatically routes API requests to `gemini-mini-b`.\n') }));
    expect(ok.code, ok.err).toBe(0);
    expect(ok.rows.find((x) => x.id === 'gemini-mini-c')!.secondRow).toMatchObject({ heading: 'Live 9 models', replacement: 'gemini-mini-b' });
  });
  it('gemini-3.5-flash: deprecated, its requests routed, and no sentence in place of a name', () => {
    expect(row('gemini-3.5-flash')).toMatchObject({ word: 'deprecated', routesTo: 'gemini-3.6-flash', replacement: 'gemini-3.6-flash' });
    expect(row('gemini-3.5-flash').replacementForm).toBeUndefined();
    const f = runCheck(site('gemini-3.5-flash'), { pages: READ, today: TODAY }).findings.find((x) => x.title.includes('`gemini-3.5-flash`'))!;
    expect(f.title).toBe("On Google's own API, `gemini-3.5-flash` is deprecated; its requests are routed to `gemini-3.6-flash`");
    expect(renderModelFacts('gemini-3.5-flash', { pages: READ, today: TODAY })).toContain(' · replacement the page names: `gemini-3.6-flash` · requests routed to: gemini-3.6-flash\n');
  });
});

describe('R4 — a replacement cell with two ids joined by "or" prints both, in the page’s order', () => {
  const HIST = '| June 1, 2026    | `claude-mini-1`   | `claude-mini-2`         |';
  it('Anthropic’s history rows: every id kept, in the form OpenAI’s rows have had', () => {
    for (const [cell, want] of [
      ['`claude-mini-3` or `claude-mini-2`', 'claude-mini-3 or claude-mini-2'],
      ['`claude-mini-4`, `claude-mini-3`, or `claude-mini-2`', 'claude-mini-4, claude-mini-3, or claude-mini-2'],
      ['`claude-mini-2`', 'claude-mini-2'],
    ] as const) {
      const d = pagesWith({ file: A, from: HIST, to: `| June 1, 2026    | \`claude-mini-1\`   | ${cell} |` });
      expect(check.anthropicHistoryRows(textOf(d, A)).map((r) => r.replacement), cell).toEqual([want]);
      const g = gen(d);
      expect(g.code, g.err).toBe(0);
      const r = g.rows.find((x) => x.id === 'claude-mini-1')!;
      expect(r.replacement, cell).toBe(want);
      expect(r.replacementForm, cell).toBeUndefined();
      expect(r.secondRow?.replacement, cell).toBe(want);
    }
  });
  it('a cell in any other form still stops the generator', () => {
    for (const cell of ['`claude-mini-3` and `claude-mini-2`', '`claude-mini-3` `claude-mini-2`', '`claude-mini-3` or a newer model', 'None']) {
      const g = gen(pagesWith({ file: A, from: HIST, to: `| June 1, 2026    | \`claude-mini-1\`   | ${cell} |` }));
      expect(g.code, cell).toBe(1);
      expect(g.err, cell).toContain('No ledger written.');
    }
  });
  it('Opus 4.5 names two, each in its own code span, on the card and in the lookup; Sonnet 4.5 one', () => {
    const says = (id: string) => [runCheck(site(id), { pages: READ, today: TODAY }).findings.find((f) => f.title.includes(id))!.title, renderModelFacts(id, { pages: READ, today: TODAY })];
    for (const id of ['claude-opus-4-5', 'claude-opus-4-5-20251101']) {
      const [title, facts] = says(id);
      expect(title).toMatch(/; its page names `claude-opus-5-6` or `claude-opus-5-5`$/);
      expect(facts).toContain('replacement the page names: `claude-opus-5-6` or `claude-opus-5-5`');
      expect(facts).not.toContain('the page has changed');
    }
    const [title, facts] = says('claude-sonnet-4-5');
    expect(title).toMatch(/; its page names `claude-sonnet-5-6`$/);
    expect(facts).toContain('replacement the page names: `claude-sonnet-5-6`\n');
  });
});

// ── R5 — the self-serve fine-tuning API ──────────────────────────────────
describe('R5 — a fine-tune’s card says that OpenAI’s self-serve fine-tuning API shut down', () => {
  const WORD = 'self-serve fine-tuning';
  const SAID =
    "OpenAI's deprecations page: “The self-serve fine-tuning API and the Fine-tuning tab in the dashboard shut down on December 15, 2026, ahead of the original January 6, 2027 cutoff for new jobs.”";
  const GONE = "The sentence this version read on OpenAI's deprecations page about self-serve fine-tuning is not on it as read in this run.";
  const changed = fromRecord({ ...RECORD, changedDefinitions: [`openai|${WORD}`] });
  const FT = 'ft:gpt-4o-2024-08-06:acme::abc123';

  it('the sentence is the page’s, kept with the others and checked on the page', () => {
    const d = LEDGER_DEFINITIONS.find((x) => x.word === WORD)!;
    expect(d).toMatchObject({ provider: 'openai', url: check.PAGE_URL.openai });
    expect(d.quote).toContain('shut down on **December 15, 2026**');
    const g = gen(pagesWith({ file: O, from: 'shut down on **December 15, 2026**', to: 'shut down on **December 16, 2026**' }));
    expect(g.code).toBe(1);
    expect(g.err).toContain(`definition for openai "${WORD}" not found on ${O}`);
  });

  it('every kind of base OpenAI has: after the sentence the line prints today, once, and nothing else of the line changes', () => {
    for (const [base, before] of [
      ['gpt-4o-2024-08-06', 'as their underlying base models.”'],
      ['gpt-3.5-turbo-0125', 'as their underlying base models.”'],
      ['gpt-4-0314', "This check quotes no sentence of OpenAI's about fine-tunes of this model."],
      ['gpt-6-luna', "This check quotes no sentence of OpenAI's about fine-tunes of this model."],
    ] as const) {
      const id = `ft:${base}:acme::abc123`;
      const r = runCheck(site(id), { pages: READ, today: TODAY });
      const f = r.findings.find((x) => x.title.includes(id))!;
      expect(f.detail, base).toContain(`${before} ${SAID} Its limits and price were not checked`);
      expect(count(r.card, SAID), base).toBe(1);
      expect(f.confidence, base).toBe('likely');
      expect(f.title, base).not.toContain('self-serve');
      expect(count(renderModelFacts(id, { pages: READ, today: TODAY }), SAID), base).toBe(1);
    }
    // the base no page flags stays unflagged
    const luna = runCheck(site('ft:gpt-6-luna:acme::abc123'), { pages: READ, today: TODAY });
    expect(luna.findings[0]).toMatchObject({ severity: 'info' });
    expect(luna.card).toContain('Its provider does not flag it.');
  });

  it('a card with several fine-tunes says it once, on the first line the card prints of them', () => {
    const r = runCheck(site(FT, 'ft:gpt-4-0314:acme::x', 'ft:gpt-6-luna:acme::y', 'gpt-4o-2024-08-06'), { pages: READ, today: TODAY });
    expect(count(r.card, SAID)).toBe(1);
    const about = r.findings.filter((f) => f.title.includes('is a fine-tune of'));
    expect(about).toHaveLength(3);
    expect(about.map((f) => f.detail.includes(SAID))).toEqual([true, false, false]);
    for (const f of about) {
      expect(f.detail).not.toMatch(/ {2}/);
      expect(f.detail).toContain('Its limits and price were not checked');
    }
  });

  it('no other card prints it: a model of OpenAI’s, a fine-tune whose base nobody lists, another provider’s id in that form', () => {
    for (const id of ['gpt-4o-2024-08-06', 'gpt-6-luna', 'ft:made-up-base-9:acme::x1', 'ft:gemini-2.5-flash:acme::x1', 'ft:claude-opus-4-5-20251101:acme::x1', 'gemini-2.5-flash']) {
      expect(runCheck(site(id), { pages: READ, today: TODAY }).card, id).not.toContain('self-serve');
      expect(renderModelFacts(id, { pages: READ, today: TODAY }), id).not.toContain('self-serve');
    }
  });

  it('a run in which the page no longer says it says so; a run that read no page quotes it as read', () => {
    const c = runCheck(site(FT), { pages: changed, today: TODAY }).card;
    expect(count(c, GONE)).toBe(1);
    expect(c).not.toContain('ahead of the original January 6, 2027');
    expect(count(runCheck(site(FT, 'ft:gpt-4-0314:acme::x'), { pages: changed, today: TODAY }).card, GONE)).toBe(1);
    expect(runCheck(site(FT), { pages: noRequestRead(), today: TODAY }).card).toContain(SAID);
  });

  it('fix pass 1: a run that did not read OpenAI’s page does not say the sentence was read in it', () => {
    const unread = fromRecord({ ...RECORD, pages: RECORD.pages.map((p) => (p.url === check.PAGE_URL.openai ? { url: p.url, ok: false as const, reason: 'HTTP 503' } : p)) });
    for (const pages of [noRequestRead(), unread, undefined]) {
      const f = runCheck(site('ft:gpt-6-luna:acme::abc123'), { pages, today: TODAY }).findings[0]!;
      expect(f.detail).toContain(SAID);
      expect(f.basis).toContain(`; OpenAI's deprecations page, for the sentence on self-serve fine-tuning, as read ${LEDGER_READ_ON}: ${check.PAGE_URL.openai}`);
      expect(`${f.detail} ${f.basis}`).not.toMatch(/read in this run/);
    }
    expect(runCheck(site('ft:gpt-6-luna:acme::abc123'), { pages: READ, today: TODAY }).findings[0]!.basis).toMatch(/self-serve fine-tuning, read in this run \(\d{4}-\d{2}-\d{2} \d{2}:\d{2} UTC\): /);
  });

  it('the basis names the page the sentence is on, where the line does not rest on it', () => {
    const f = runCheck(site('ft:gpt-6-luna:acme::abc123'), { pages: READ, today: TODAY }).findings[0]!;
    expect(f.basis).toContain(check.PAGE_URL.openai);
    const two = runCheck(site(FT, 'ft:gpt-6-luna:acme::y'), { pages: READ, today: TODAY }).findings.filter((x) => x.title.includes('is a fine-tune of'));
    expect(two[1]!.basis).toBe("the catalog's record of the base model, and the providers' pages this check reads");
  });
});

// ── R6 — the six carried items ───────────────────────────────────────────
describe('R6 (1) — a parenthesised span that begins with the id is not its qualifier', () => {
  it('the cell is of an unknown form, and the generator stops on it with the cell and its row, on each provider’s tables', () => {
    expect(check.modelCell('`gpt-x` (`gpt-x-2027-01-01`)')).toEqual({ shape: 'unknown', ids: ['gpt-x', 'gpt-x-2027-01-01'] });
    expect(check.modelCell('`gpt-x` (`x-2027-01-01`)').shape).toBe('qualified');
    for (const [edit, cell] of [
      [{ file: O, from: '| `gpt-mini-a`   |', to: '| `gpt-mini-a` (`gpt-mini-a-2099-01-01`) |' }, '`gpt-mini-a` (`gpt-mini-a-2099-01-01`)'],
      [{ file: G, from: '  * `gemini-mini-a`\n', to: '  * `gemini-mini-a` (`gemini-mini-a-001`)\n' }, '`gemini-mini-a` (`gemini-mini-a-001`)'],
      [{ file: A, from: '| `claude-mini-1`   |', to: '| `claude-mini-1` (`claude-mini-1-20260101`) |' }, '`claude-mini-1` (`claude-mini-1-20260101`)'],
    ] as const) {
      const g = gen(pagesWith(edit));
      expect(g.code, cell).toBe(1);
      expect(g.written, cell).toBe(false);
      expect(g.err).toContain(`stop: ${edit.file}: the model cell "${cell}"`);
    }
  });
});

describe('R6 (2) — a routed row that speaks of existing or new projects in a form this version does not read stops the generator', () => {
  const routed = (words: string): Edit => ({ file: G, from: '  * May 1, 2099\n  * `gemini-mini-b`\n', to: `  * May 1, 2099\n  * \`gemini-mini-b\` (${words})\n` });
  const ROUTE = 'API requests to `gemini-mini-a` automatically route to `gemini-mini-b`';
  it('each wording that is not read stops, with the words and the row', () => {
    for (const words of [
      `For existing projects, ${ROUTE}`,
      `${ROUTE} for existing projects`,
      `Traffic from existing projects: ${ROUTE}`,
      `API requests to \`gemini-mini-a\` from existing customers automatically route to \`gemini-mini-b\``,
      `${ROUTE}. New projects cannot call it.`,
      `${ROUTE} for **existing** projects`,
    ]) {
      const g = gen(pagesWith(routed(words)));
      expect(g.code, words).toBe(1);
      expect(g.written, words).toBe(false);
      expect(g.err, words).toMatch(/stop: google gemini-mini-a: its requests route to `gemini-mini-b`, and its words hold "(existing projects|existing customers|new projects)" in a form this version does not read/);
      expect(g.err, words).toContain('row: `gemini-mini-a` | May 1, 2026');
    }
  });
  it('the notice above the row is read too', () => {
    const above = (words: string): Edit => ({ file: G, from: '## Gemini 9 models  {% id="gemini-9-models" %}\n', to: `## Gemini 9 models  {% id="gemini-9-models" %}\n\n{% callout type="caution" %}\n${words}\n{% /callout %}\n` });
    const bad = gen(pagesWith(routed(ROUTE), above(`${ROUTE}. New projects cannot use it.`)));
    expect(bad.code).toBe(1);
    expect(bad.err).toContain('"new projects"');
    expect(gen(pagesWith(routed(ROUTE), above(`${ROUTE}.`))).code).toBe(0);
  });
  it('a limit that is read, a route with no such words, and a row that does not route: no stop', () => {
    for (const e of [
      routed('API requests to `gemini-mini-a` from existing projects automatically route to `gemini-mini-b`. New projects cannot call `gemini-mini-a`.'),
      routed(ROUTE),
      { file: G, from: '  * May 1, 2099\n  * `gemini-mini-b`\n', to: '  * May 1, 2099\n  * `gemini-mini-b` (new projects cannot call it)\n' },
    ])
      expect(gen(pagesWith(e)).code, e.to).toBe(0);
    for (const r of LEDGER) expect(check.routeLimitUnread(r), r.id).toBeUndefined();
  });
});

describe('R6 (3) — "the replacement model," before the target of a limited route', () => {
  const PRO = 'gemini-2.5-pro';
  it('both orders of the sentence, in the wording of Google’s 2.5 notices', () => {
    for (const notice of [
      `API requests to \`${PRO}\` from existing projects automatically route to the replacement model, \`gemini-3.8-flash\`, at Gemini 3.8 Flash rates.`,
      'The endpoint automatically routes API requests from existing projects to the replacement model, `gemini-3.8-flash`, at Gemini 3.8 Flash rates.',
    ])
      withRow(PRO, { notice }, () => {
        expect(check.routesExistingProjectsOnly(row(PRO)), notice).toBe(true);
        expect(renderModelFacts(PRO, { pages: READ, today: TODAY })).toContain(' · requests from existing projects are routed to `gemini-3.8-flash`');
      });
  });
});

describe('R6 (4) — the drift check compares the heading a row sits under', () => {
  const ledger = gen(MIN).out;
  const drift = (...e: Edit[]) => script('ledger-drift.mjs', '--pages', pagesWith(...e), '--ledger', ledger);
  it('nothing moved: 0 rows', () => {
    const r = script('ledger-drift.mjs', '--pages', MIN, '--ledger', ledger);
    expect(r.status, r.stdout + r.stderr).toBe(0);
    expect(r.stdout).toMatch(/\n0 rows moved — \d+ rows checked of \d+\n$/);
  });
  it('a renamed heading moves the rows under it, once each, and prints the heading the page has now', () => {
    const r = drift({ file: G, from: '## Gemini 9 models  {%', to: '## Gemini 9 and 10 models  {%' });
    expect(r.status).toBe(1);
    expect(r.stdout).toContain('MOVED google gemini-mini-a — ');
    expect(r.stdout).toContain('  ledger heading (read 2026-11-16): Gemini 9 models\n  page now, heading: Gemini 9 and 10 models\n');
    expect(r.stdout).toContain('  ledger heading (read 2026-11-16): Gemini 9 models › Deprecated models\n  page now, heading: Gemini 9 and 10 models › Deprecated models\n');
    expect(r.stdout).toMatch(/\n3 rows moved \(google 3\) — /);
  });
  it('a second row’s heading, an OpenAI row’s table, a release-notes entry’s date', () => {
    const second = drift({ file: G, from: '## Live 9 models  {%', to: '## Live models  {%' });
    expect(second.stdout).toContain('  ledger heading, second row (read 2026-11-16): Live 9 models\n  page now, heading: Live models\n');
    expect(second.stdout).toMatch(/\n1 row moved \(google 1\) — /);
    const line = '| Jan 1, 2025   | `gpt-old-a`               | `gpt-mini-b`       | Jan 1, 2024  |\n';
    // 0.4.15 (fix pass 2): under one of the two headers OpenAI's tables of models have; by any other the drift script now stops on
    // the table (until 0.4.15 here: "Shutdown date | Affected model | Notice | Date")
    const past = drift(
      { file: O, from: line, to: '' },
      { file: O, from: '\nFine-tuned versions of the models listed above', to: `\n| Shutdown date | Affected model or feature | Listed replacement | Notice date |\n| --- | --- | --- | --- |\n${line}\nFine-tuned versions of the models listed above` },
    );
    expect(past.stdout).toContain('MOVED openai gpt-old-a — ');
    expect(past.stdout).toContain('  ledger heading (read 2026-11-16): Past deprecations\n  page now, heading: Upcoming deprecations\n');
    const notes = drift({ file: C, from: '## February 18, 2025', to: '## February 19, 2025' });
    expect(notes.stdout).toContain('MOVED google gemini-1.0-pro — ');
    expect(notes.stdout).toMatch(/ {2}ledger heading \(read 2026-11-16\): February 18, 2025\n {2}page now, heading: February 19, 2025/);
    // the entry that introduced the id, under another date
    const intro = drift({ file: C, from: '## December 13 2023', to: '## December 14 2023' });
    expect(intro.stdout).toContain(`  ledger heading, also ${check.PAGE_URL.googleChangelog} (read 2026-11-16): December 13 2023\n  page now, heading: December 14 2023\n`);
    expect(intro.stdout).toMatch(/\n2 rows moved \(google 2\) — /);
  });
  it('a row whose line moved is said by its line, not by its heading too', () => {
    const r = drift({ file: G, from: '  * May 1, 2099\n', to: '  * May 2, 2099\n' }, { file: G, from: '## Gemini 9 models  {%', to: '## Gemini 10 models  {%' });
    const mine = r.stdout.split('MOVED google gemini-mini-a')[1]!.split('MOVED')[0]!;
    expect(mine).toContain('page now: `gemini-mini-a` | May 1, 2026 | May 2, 2099');
    expect(mine).not.toContain('ledger heading');
  });
  it('a run of the check itself does not: a renamed heading leaves its rows confirmed', () => {
    const r = { url: check.PAGE_URL.google, section: 'Another heading', quote: '`gemini-mini-a` | May 1, 2026 | May 1, 2099 | `gemini-mini-b`' };
    expect(check.rowState(r, () => ({ ok: true, text: textOf(MIN, G), at: '2026-12-29T00:00:00Z' })).state).toBe('confirmed');
  });
});

describe('R6 (5) — the lookup says a limited route’s date as the title does', () => {
  const PRO = 'gemini-2.5-pro';
  const quote = `\`${PRO}\` | June 17, 2025 | February 1, 2027 | \`gemini-3.8-flash\` (Effective February 1, 2027, API requests to \`${PRO}\` from existing projects automatically route to \`gemini-3.8-flash\`.)`;
  const facts = (today: string) => renderModelFacts(PRO, { pages: READ, today });
  const title = (today: string) => runCheck(site(PRO), { pages: READ, today }).findings.find((f) => f.title.includes(`\`${PRO}\``))!.title;
  it('ahead, on the day, passed since the read, and passed before it', () => {
    withRow(PRO, { quote, shutdown: '2027-02-01' }, () => {
      for (const day of ['2027-01-30', '2027-02-01']) {
        expect(facts(day), day).toContain(' · from 2027-02-01 requests from existing projects route to `gemini-3.8-flash`\n');
        expect(title(day), day).toContain('from 2027-02-01 requests from existing projects route to `gemini-3.8-flash`');
      }
      expect(facts('2027-02-03')).toContain(' · its page gives 2027-02-01, a date 2 days before this lookup, as the day requests from existing projects route to `gemini-3.8-flash`\n');
      expect(title('2027-02-03')).toContain('its page gives 2027-02-01, a date 2 days before this run, as the day requests from existing projects route to `gemini-3.8-flash`');
      expect(facts('2027-02-03')).not.toContain('are routed to');
    });
    withRow(PRO, { quote, shutdown: '2026-12-01' }, () => expect(facts(TODAY)).toContain(' · requests from existing projects are routed to `gemini-3.8-flash`\n'));
  });
});

describe('R6 (6) — a heading and a token that is not an id', () => {
  it('gemini-4-argon sits under its section’s "Deprecated models"', () => {
    expect(row('gemini-4-argon').section).toBe('Gemini 4 models › Deprecated models');
  });
  it('an OpenAI model cell with a token that is not an id: the ids are written, the token is not', () => {
    const d = pagesWith({ file: O, from: '| `gpt-mini-a`   |', to: '| `gpt-mini-a`, `/v1/answers`, `gpt-mini-a-2099-01-14` |' });
    const g = gen(d);
    expect(g.code, g.err).toBe(0);
    const ids = g.rows.filter((r) => r.quote.includes('/v1/answers')).map((r) => r.id);
    expect(ids).toEqual(['gpt-mini-a', 'gpt-mini-a-2099-01-14']);
    expect(check.tableIds(O, textOf(d, O)).map((t) => t.id)).not.toContain('/v1/answers');
  });
});
