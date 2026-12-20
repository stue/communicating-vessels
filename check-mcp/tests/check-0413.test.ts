/**
 * The check 0.4.13: R1, R4 the ledger read 2026-12-20, its three new Google rows among them; R2 OpenAI's sentence on existing
 * fine-tuned models as the page now writes it; R3 a table's model cell read by one function for the id that is the model, a
 * parenthesised code span after it kept as the page's qualifier, and an unknown form of the cell a stop; R7 an empty anchor in
 * the model cell of Anthropic's two tables; and a route the page limits to existing projects, printed with that limit.
 * No test here makes a network request: the pages are the made-up set in tests/fixtures/pages-min/, copied and edited.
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
import { lookupLedger, resolveId } from '../src/lifecycle.js';
import { renderModelFacts } from '../src/model-facts.js';
import type { LedgerRow } from '../src/lifecycle-types.js';
import { READ } from './helpers/read.js';

const PKG = join(dirname(fileURLToPath(import.meta.url)), '..');
const MIN = join(PKG, 'tests/fixtures/pages-min');
const ROOT = mkdtempSync(join(tmpdir(), 'check-0413-'));
afterAll(() => rmSync(ROOT, { recursive: true, force: true }));
const [A, O, G] = ['anthropic-deprecations.md', 'openai-deprecations.md', 'google-deprecations.html'] as const;
const TODAY = '2026-12-20';

/** The made-up page set with edits, each of which must apply. */
function pagesWith(...edits: { file: string; from: string; to: string }[]): string {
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

// ── R3 — one reading of a model cell ─────────────────────────────────────
describe('R3 — a model cell is read for the id that is the model', () => {
  it('each form the pages read 2026-12-20 hold, as that page writes it', () => {
    expect(check.modelCell('`gemini-live-duplex-1` (`v1beta`)')).toEqual({ shape: 'qualified', ids: ['gemini-live-duplex-1'], qualifier: 'v1beta' });
    expect(check.modelCell('`gemini-live-1`')).toEqual({ shape: 'one', ids: ['gemini-live-1'] });
    expect(check.modelCell('[`genie-4`](/docs/models/genie-4)')).toEqual({ shape: 'one', ids: ['genie-4'] });
    expect(check.modelCell('`code-davinci-002` (base GPT models)')).toEqual({ shape: 'one', ids: ['code-davinci-002'] });
    expect(check.modelCell('New fine-tuning training on `babbage-002`')).toEqual({ shape: 'one', ids: ['babbage-002'] });
    expect(check.modelCell('`gpt-4o`, `gpt-4o-2024-08-06`, `gpt-4o-2024-11-20`')).toEqual({ shape: 'list', ids: ['gpt-4o', 'gpt-4o-2024-08-06', 'gpt-4o-2024-11-20'] });
    expect(check.modelCell('`gpt-4-0125-preview` (including `gpt-4-turbo-preview` and `gpt-4-turbo-preview-completions`, which point to this snapshot)')).toEqual({
      shape: 'including',
      ids: ['gpt-4-0125-preview', 'gpt-4-turbo-preview', 'gpt-4-turbo-preview-completions'],
    });
    expect(check.modelCell('Agent Builder')).toEqual({ shape: 'none', ids: [] });
    expect(check.modelCell(undefined)).toEqual({ shape: 'none', ids: [] });
    // the form of OpenAI's page until 2026-12-15
    expect(check.modelCell('GPT-4o (`gpt-4o-2024-08-06`, `gpt-4o-2024-11-20`)')).toEqual({ shape: 'display', ids: ['gpt-4o-2024-08-06', 'gpt-4o-2024-11-20'] });
  });

  it('a qualifier is found behind a link and an empty anchor, and with words after it', () => {
    for (const c of ['[`m-1`](/docs/models/m-1) (`v1beta`)', '<a id="x"></a>`m-1` (`v1beta`)', '`m-1`\n(`v1beta`)', '`m-1` (`v1beta`) Historical price $1.00 / 1M tokens'])
      expect(check.modelCell(c), c).toEqual({ shape: 'qualified', ids: ['m-1'], qualifier: 'v1beta' });
  });

  it('two code spans in any other form: unknown, every span kept', () => {
    for (const c of ['`m-1` `m-2`', '`m-1` (`v1beta`, `v1alpha`)', '`m-1` and `m-2`', '`m-1` (formerly `m-0`)', '`m-1` (`v1beta`), `m-2`', 'Preview of `m-1` and `m-2`']) {
      const r = check.modelCell(c);
      expect(r.shape, c).toBe('unknown');
      expect(r.qualifier, c).toBeUndefined();
      expect(r.ids.length, c).toBeGreaterThan(1);
    }
  });

  const qualified = { file: G, from: '* `gemini-mini-a`\n', to: '* `gemini-mini-a` (`v1beta`)\n' };

  it('the table sweep’s ids (tableIds): the id, never the qualifier, on each provider’s tables', () => {
    const g = check.tableIds(G, textOf(pagesWith(qualified), G));
    expect(g.map((t) => t.id)).toEqual(['gemini-mini-a', 'gemini-mini-c', 'gemini-mini-old', 'gemini-mini-c']);
    expect(g[0]!.line).toContain('`gemini-mini-a` (`v1beta`) | May 1, 2026');
    const o = check.tableIds(O, textOf(pagesWith({ file: O, from: '| `gpt-mini-a`   |', to: '| `gpt-mini-a` (`v1beta`) |' }), O)).map((t) => t.id);
    expect(o).toContain('gpt-mini-a');
    expect(o).not.toContain('v1beta');
    const a = check.tableIds(A, textOf(pagesWith({ file: A, from: '| `claude-mini-1`   |', to: '| `claude-mini-1` (`v1beta`) |' }), A)).map((t) => t.id);
    expect(a).toEqual(['claude-mini-1', 'claude-mini-2', 'claude-mini-1']);
  });

  it('the generator: one row for the id, the qualifier kept on it as the page writes it, none for the qualifier', () => {
    const g = gen(
      pagesWith(
        qualified,
        { file: O, from: '| `gpt-mini-a`   |', to: '| `gpt-mini-a` (`2099-01`) |' },
        { file: A, from: '| June 1, 2026    | `claude-mini-1`   | `claude-mini-2`         |', to: '| June 1, 2026    | `claude-mini-1`   | `claude-mini-2`         |\n| June 1, 2025    | `claude-mini-0` (`v0`) | `claude-mini-2` |' },
      ),
    );
    expect(g.code, g.err).toBe(0);
    const of = (id: string) => g.rows.find((r) => r.id === id);
    expect(of('gemini-mini-a')).toMatchObject({ qualifier: 'v1beta', shutdownFloor: '2099-05-01' });
    expect(of('gemini-mini-a')!.quote).toBe('`gemini-mini-a` (`v1beta`) | May 1, 2026 | May 1, 2099 | `gemini-mini-b`');
    expect(of('gpt-mini-a')).toMatchObject({ qualifier: '2099-01', replacement: 'gpt-mini-b' });
    expect(of('claude-mini-0')).toMatchObject({ qualifier: 'v0', replacement: 'claude-mini-2' });
    for (const q of ['v1beta', '2099-01', 'v0']) expect(of(q), q).toBeUndefined();
    expect(gen(MIN).rows.filter((r) => 'qualifier' in r)).toEqual([]);
  });

  it('the generator stops on a model cell of an unknown form, with the cell and its row, and writes no ledger', () => {
    for (const [edit, says] of [
      [{ file: G, from: '* `gemini-mini-a`\n', to: '* `gemini-mini-a` (formerly `gemini-mini-z`)\n' }, 'the model cell "`gemini-mini-a` (formerly `gemini-mini-z`)" under "## Gemini 9 models"'],
      // a Google row is one model's: a list, read for its first id alone until 0.4.13, stops too
      [{ file: G, from: '* `gemini-mini-old`\n', to: '* `gemini-mini-old`, `gemini-mini-older`\n' }, 'the model cell "`gemini-mini-old`, `gemini-mini-older`" under "## Gemini 9 models › Deprecated models"'],
      [{ file: O, from: '| `gpt-mini-a`   |', to: '| `gpt-mini-a` or `gpt-mini-z` |' }, 'the model cell "`gpt-mini-a` or `gpt-mini-z`" under "## Upcoming deprecations"'],
      [{ file: O, from: '| `gpt-old-a`               |', to: '| `gpt-old-a` `gpt-old-z` |' }, 'the model cell "`gpt-old-a` `gpt-old-z`" under "## Past deprecations"'],
      [{ file: A, from: '| claude-mini-2     | Active ', to: '| claude-mini-2 (`v1beta`) | Active ' }, 'the model cell "claude-mini-2 (`v1beta`)" under "## Model status"'],
      [{ file: A, from: '| `claude-mini-1`   |', to: '| `claude-mini-1`, `claude-mini-0` |' }, 'the model cell "`claude-mini-1`, `claude-mini-0`" under "## Deprecation history"'],
    ] as const) {
      const d = pagesWith(edit);
      expect(check.modelCellStops(edit.file, textOf(d, edit.file)), says).toHaveLength(1);
      const g = gen(d);
      expect(g.code, says).toBe(1);
      expect(g.written, says).toBe(false);
      expect(g.err).toContain(`stop: ${edit.file}: ${says} is not a shape this version reads\n  row: `);
      expect(g.err).toContain('No ledger written.');
    }
    for (const f of [A, O, G]) expect(check.modelCellStops(f, textOf(MIN, f)), f).toEqual([]);
  });

  it('an OpenAI cell that names a feature first is no model cell: its ids are the sweep’s, as before, and it does not stop', () => {
    const t = textOf(pagesWith({ file: O, from: '| `gpt-old-a`               |', to: '| Fine-tuning on `gpt-old-a` and `gpt-old-b` |' }), O);
    expect(check.modelCellStops(O, t)).toEqual([]);
    expect(check.tableIds(O, t).filter((x) => x.kind === 'feature').map((x) => x.id)).toEqual(['gpt-old-a', 'gpt-old-b']);
  });

  it('a callout: its row is found by the cell’s id, and the qualifier it names is not an id of the page', () => {
    const page = (callout: string) =>
      textOf(
        pagesWith(
          { file: G, from: '* `gemini-mini-a`\n  * May 1, 2026\n  * May 1, 2099\n  * `gemini-mini-b`\n', to: '* `gemini-mini-a` (`v1beta`)\n  * May 1, 2026\n  * May 1, 2099\n  * None\n' },
          { file: G, from: '## Gemini 9 models  {% id="gemini-9-models" %}\n', to: `## Gemini 9 models  {% id="gemini-9-models" %}\n\n{% callout type="caution" %}\n${callout}\n{% /callout %}\n` },
        ),
        G,
      );
    const r = check.googleNotices(page('`gemini-mini-a` on `v1beta` will shut down on May 1, 2099.'));
    expect(r.stops).toEqual([]);
    expect(r.notices.map((n) => [n.id, n.dated])).toEqual([['gemini-mini-a', true]]);
    expect(r.notes).toEqual(['google: the notice under "## Gemini 9 models" names `v1beta`, which has no row on any table of the page; not read as an id']);
  });

  it('the drift script: a row gone from its page is not shown the row whose qualifier carries its id', () => {
    const dir = pagesWith({ file: G, from: '* `gemini-mini-a`\n', to: '* `gemini-mini-b` (`gemini-mini-a`)\n' });
    const d = script('ledger-drift.mjs', '--pages', dir, '--ledger', gen(MIN).out);
    expect(d.status, d.stdout + d.stderr).toBe(1);
    expect(d.stdout).toContain('MOVED google gemini-mini-a');
    expect(d.stdout).not.toContain('page now: `gemini-mini-b` (`gemini-mini-a`) |');
    // on OpenAI's page, the lines naming the id then stand in page order: the one that carries it as a qualifier is not put first
    const o = script(
      'ledger-drift.mjs',
      '--pages',
      pagesWith({ file: O, from: 'Deprecated | `gpt-mini-b`            |', to: 'Deprecated | `gpt-old-a`             |' }, { file: O, from: '| `gpt-old-a`               |', to: '| `gpt-old-z` (`gpt-old-a`) |' }),
      '--ledger',
      gen(MIN).out,
    );
    const now = o.stdout.split('MOVED openai gpt-old-a')[1]!.split('\n').filter((l) => l.startsWith('  page now: '));
    expect(now[0]).toContain('| `gpt-mini-a` | Deprecated | `gpt-old-a` |');
    expect(now[1]).toContain('| `gpt-old-z` (`gpt-old-a`) |');
    // the same page with the row back under its own id shows it
    const back = script('ledger-drift.mjs', '--pages', pagesWith({ file: G, from: '* `gemini-mini-a`\n', to: '* `gemini-mini-a` (`v1beta`)\n' }), '--ledger', gen(MIN).out);
    expect(back.stdout).toContain('page now: `gemini-mini-a` (`v1beta`) | May 1, 2026 | May 1, 2099 | `gemini-mini-b` (Gemini 9 models)');
  });
});

// ── R1, R4 — the rows of the page read 2026-12-20 ────────────────────────
describe('R1, R4 — the ledger read 2026-12-20', () => {
  const NEW = [
    ['gemini-helium', '`gemini-helium` | December 18, 2026 | No shutdown date announced | ', 'Gemini 4 models'],
    ['gemini-live-1', '`gemini-live-1` | December 16, 2026 | No shutdown date announced | ', 'Live API models'],
    ['gemini-live-duplex-1', '`gemini-live-duplex-1` (`v1beta`) | December 16, 2026 | No shutdown date announced | ', 'Live API models'],
  ] as const;
  const site = (model: string) => ExtractSchema.parse({ project: { name: 't' }, callSites: [], models: [{ model, where: 'a.ts:1', platform: 'provider-api', context: 'runs' }] });

  it('three new rows, as the page has them: listed, no shutdown date, no replacement; one carries a qualifier', () => {
    for (const [id, quote, section] of NEW) {
      expect(row(id), id).toMatchObject({ provider: 'google', word: 'listed', pageWord: 'No shutdown date announced', quote, section });
      for (const k of ['shutdown', 'shutdownFloor', 'replacement', 'routesTo', 'notice'] as const) expect(row(id)[k], `${id} ${k}`).toBeUndefined();
    }
    expect(LEDGER.filter((r) => r.qualifier !== undefined).map((r) => [r.id, r.qualifier])).toEqual([['gemini-live-duplex-1', 'v1beta']]);
  });

  it('a card and a lookup print each under the page’s words, with its line and release date, never as a flag and never "not recognised"', () => {
    for (const [id, quote] of NEW) {
      const r = runCheck(site(id), { pages: READ, today: TODAY });
      const lines = r.findings.filter((f) => f.title.includes(`\`${id}\``));
      expect(lines, id).toHaveLength(1);
      expect(lines[0], id).toMatchObject({ severity: 'info', confidence: 'certain' });
      expect(lines[0]!.title).toBe(`On Google's own API, \`${id}\` has no shutdown date announced: Google's Gemini deprecations page lists it among its current models`);
      expect(lines[0]!.detail).toContain(`The page's line: “${quote.replace(/ \| $/, '')}”.`);
      expect(r.card).toContain(`0 AI call sites and 1 model id: \`${id}\`. Its provider does not flag it.`);
      const facts = renderModelFacts(id, { pages: READ, today: TODAY });
      expect(facts).toContain("- Google's Gemini deprecations page lists it: **no shutdown date announced**\n");
      expect(facts).toContain(`“${quote.replace(/ \| $/, '')}”`);
      for (const t of [r.card, facts]) expect(t).not.toContain('not recognised');
    }
  });

  it('`v1beta` is no model id: no row, and a lookup says it was not recognised', () => {
    expect(LEDGER.some((r) => r.id === 'v1beta')).toBe(false);
    expect(renderModelFacts('v1beta', { pages: READ, today: TODAY })).toContain('`v1beta` was not recognised');
  });

  it('the four live ids name `gemini-live-1`, which the ledger finds as a row of its own', () => {
    for (const id of ['gemini-3.8-live', 'gemini-3.8-live-extended-thinking', 'gemini-3.1-flash-live-preview', 'gemini-2.5-flash-native-audio-preview-12-2025']) {
      expect(row(id).replacement, id).toBe('gemini-live-1');
      expect(lookupLedger(resolveId(row(id).replacement!)).row, id).toBe(row('gemini-live-1'));
    }
    expect(row('gemini-2.5-flash-native-audio-preview-12-2025').shutdownFloor).toBe('2027-03-31');
  });

  it('gemini-4-argon: the lookup prints the notice whole, the sentence on new projects included', () => {
    const t = renderModelFacts('gemini-4-argon', { pages: READ, today: TODAY });
    expect(t).toContain(`the page's notice above the row: “${row('gemini-4-argon').notice}”`);
    expect(t).toContain('New projects cannot call `gemini-4-argon`.');
    expect(t).not.toContain('the page has changed');
  });
});

// ── a route the page limits to existing projects ─────────────────────────
describe('a route the page limits to existing projects is printed with that limit', () => {
  const site = (model: string) => ExtractSchema.parse({ project: { name: 't' }, callSites: [], models: [{ model, where: 'a.ts:1', platform: 'provider-api', context: 'runs' }] });
  const titleOf = (id: string, today = TODAY) => runCheck(site(id), { pages: READ, today }).findings.find((f) => f.title.includes(`\`${id}\``))!.title;
  const factsOf = (id: string, today = TODAY) => renderModelFacts(id, { pages: READ, today });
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
  const PRO = 'gemini-2.5-pro';
  const line = (words: string) => `\`${PRO}\` | June 17, 2025 | December 1, 2026 | \`gemini-3.8-flash\` (${words})`;
  const LIMITED = `Effective December 1, 2026, API requests to \`${PRO}\` from existing projects automatically route to \`gemini-3.8-flash\`.`;

  it('gemini-4-argon: the title and the lookup name the limit, and neither says it of every request', () => {
    expect(titleOf('gemini-4-argon')).toBe("On Google's own API, `gemini-4-argon` is deprecated; requests from existing projects are routed to `gemini-4-carbon`");
    const t = factsOf('gemini-4-argon');
    expect(t).toContain(' · requests from existing projects are routed to `gemini-4-carbon`\n');
    expect(t).not.toContain('requests routed to:');
  });

  it('the rows of the bundled ledger it is said of: one', () => {
    expect(LEDGER.filter(check.routesExistingProjectsOnly).map((r) => r.id)).toEqual(['gemini-4-argon']);
    // every other routed row is said as before
    for (const r of LEDGER.filter((x) => x.routesTo && x.id !== 'gemini-4-argon')) {
      expect(factsOf(r.id), r.id).toContain(` · requests routed to: ${r.routesTo}`);
      expect(titleOf(r.id), r.id).not.toContain('existing projects');
    }
  });

  it('another id, worded that way in its row alone or in its notice alone: the same', () => {
    for (const fields of [{ quote: line(LIMITED), notice: undefined }, { notice: LIMITED }, { notice: `The endpoint automatically routes API requests from existing projects to \`gemini-3.8-flash\`.` }, { notice: `API requests from existing projects to \`${PRO}\` will automatically route to \`gemini-3.8-flash\`.` }])
      withRow(PRO, fields, () => {
        expect(titleOf(PRO)).toBe("On Google's own API, `gemini-2.5-pro` is deprecated; requests from existing projects are routed to `gemini-3.8-flash`");
        expect(factsOf(PRO)).toContain(' · requests from existing projects are routed to `gemini-3.8-flash`');
      });
  });

  it('every form of the line: a date ahead, a date passed since the read, and a row whose word is the route’s', () => {
    const on = "On Google's own API, `gemini-2.5-pro`";
    const ahead = { quote: line(LIMITED), shutdown: '2027-02-01' };
    withRow(PRO, ahead, () => {
      expect(titleOf(PRO)).toBe(`${on} is deprecated; from 2027-02-01 requests from existing projects route to \`gemini-3.8-flash\``);
      expect(factsOf(PRO)).toContain(' · from 2027-02-01 requests from existing projects route to `gemini-3.8-flash`');
      expect(titleOf(PRO, '2027-02-03')).toBe(`${on} is deprecated; its page gives 2027-02-01, a date 2 days before this run, as the day requests from existing projects route to \`gemini-3.8-flash\``);
    });
    withRow(PRO, { quote: line(LIMITED), word: 'rerouted' }, () => expect(titleOf(PRO)).toBe(`${on} has requests from existing projects routed to \`gemini-3.8-flash\``));
    withRow(PRO, { ...ahead, word: 'rerouted' }, () => {
      expect(titleOf(PRO)).toBe(`${on} has requests from existing projects routed to \`gemini-3.8-flash\` from 2027-02-01`);
      expect(titleOf(PRO, '2027-02-03')).toBe(`${on}: its page gives 2027-02-01, a date 2 days before this run, as the day requests from existing projects route to \`gemini-3.8-flash\``);
    });
  });

  it('"existing projects" said of anything but the route to the row’s target does not limit it', () => {
    const was = [titleOf(PRO), factsOf(PRO).split('\n').find((l) => l.includes('requests routed to:'))];
    expect(was[0]).toBe("On Google's own API, `gemini-2.5-pro` is deprecated; its requests are routed to `gemini-3.8-flash`");
    const route = `API requests to \`${PRO}\` automatically route to \`gemini-3.8-flash\``;
    for (const words of [
      `Existing projects keep their quota. ${route}.`,
      `${route}. Requests from existing projects are billed at the old rates.`,
      `${route}, and requests from existing projects keep their price.`,
      `Requests from existing projects are billed as before, and ${route}.`,
      `${route}. Requests from existing projects do not route to \`gemini-3.8-flash\` before June.`,
      `${route}. The endpoint no longer routes API requests from existing projects to \`gemini-3.8-flash\`.`,
      `${route}. API requests from existing projects route to \`gemini-3.8-pro\`.`,
      `${route}. API requests to \`gemini-2.5-ultra\` from existing projects route to \`gemini-3.8-flash\`.`,
      `${route}. API requests from existing projects to \`gemini-2.5-ultra\` route to \`gemini-3.8-flash\`.`,
    ])
      withRow(PRO, { quote: line(words), notice: words }, () => {
        expect(check.routesExistingProjectsOnly(row(PRO)), words).toBe(false);
        expect(titleOf(PRO), words).toBe(was[0]);
        expect(factsOf(PRO), words).toContain(was[1]!);
      });
  });
});

// ── R2 — the sentence on existing fine-tuned models ──────────────────────
describe('R2 — OpenAI’s sentence on existing fine-tuned models', () => {
  it('it names no API, and nothing the check prints for a fine-tune says one', () => {
    const d = LEDGER_DEFINITIONS.find((x) => x.word === 'existing fine-tuned models')!;
    expect(check.unlinked(d.quote)).toBe('You can still list the models your project can access and use each fine-tuned model for inference until its base model shuts down.');
    for (const base of ['gpt-4o-mini-2024-07-18', 'gpt-4-0613', 'gpt-4.1-2025-04-14', 'gpt-3.5-turbo-0125']) {
      const t = renderModelFacts(`ft:${base}:acme::abc123`, { pages: READ, today: TODAY });
      expect(t).not.toMatch(/Chat Completions and Responses/);
      expect(t).not.toContain(check.unlinked(d.quote)); // read and checked, not printed
    }
  });
});

// ── R7 — an empty anchor in Anthropic's tables ───────────────────────────
describe('R7 — an empty anchor in a model cell of Anthropic’s tables is not part of the row', () => {
  const plain = textOf(MIN, A);
  it('the status table: the same row, its line without the anchor', () => {
    const t = plain.replace('| claude-mini-1     |', '| <a id="2026-05-01-claude-mini-1"></a>claude-mini-1     |');
    expect(t).not.toBe(plain);
    expect(check.anthropicStatusRows(plain).map((r) => r.id)).toEqual(['claude-mini-1', 'claude-mini-2']);
    expect(check.anthropicStatusRows(t)).toEqual(check.anthropicStatusRows(plain));
  });
  it('the history table: the same row, its line without the anchor', () => {
    const t = plain.replace('| `claude-mini-1`   |', '| <a id="2026-05-01-claude-mini-1"></a>`claude-mini-1`   |');
    expect(t).not.toBe(plain);
    expect(check.anthropicHistoryRows(plain).map((r) => r.id)).toEqual(['claude-mini-1']);
    expect(check.anthropicHistoryRows(t)).toEqual(check.anthropicHistoryRows(plain));
  });
});
