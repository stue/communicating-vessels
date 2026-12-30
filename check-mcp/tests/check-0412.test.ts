/**
 * The check 0.4.12 (filing 2026-12-15): R1 Google's deprecations page is read in both of the forms it has been served in
 * (Markdoc tables until 2026-12-14, HTML tables since 2026-12-15), one per page; R2 a refusal names the table markup it
 * looked for and the one it found; R3 an empty anchor (`<a id="…"></a>`) is not part of a row; R4 a row is compared with its
 * links reduced to their text, except a string a value is read from a link's address in (the fine-tune note); R5 a Google
 * row is confirmed cell by cell, an empty cell matching an empty cell only; R6 the read day counts in the display-name line,
 * and a route that has ended is no route.
 * No test here makes a network request: the pages are made up below, or the made-up page set in tests/fixtures/pages-min/
 * copied and edited in a scratch folder.
 */
import { describe, it, expect, afterAll } from 'vitest';
import { spawnSync } from 'node:child_process';
import { cpSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runCheck, type Finding } from '../src/engine.js';
import { ExtractSchema, type Extract } from '../src/extract.js';
import { LEDGER } from '../src/lifecycle-ledger.js';
import { renderModelFacts } from '../src/model-facts.js';
import * as check from '../src/ledger-check.mjs';
import { noRequestRead, REQUEST_URLS } from '../src/pages.js';
import type { LedgerRow } from '../src/lifecycle-types.js';

const PKG = join(dirname(fileURLToPath(import.meta.url)), '..');
const MIN = join(PKG, 'tests/fixtures/pages-min');
const GEN = join(PKG, 'scripts/build-ledger.mjs');
const ROOT = mkdtempSync(join(tmpdir(), 'check-0412-'));
afterAll(() => rmSync(ROOT, { recursive: true, force: true }));
const DEP = 'google-deprecations.html';
const text = (raw: string) => check.pageTextOf(DEP, raw);

function pagesWith(...edits: { file: string; from: string; to: string }[]): string {
  const d = mkdtempSync(join(ROOT, 'pages-'));
  cpSync(MIN, d, { recursive: true });
  for (const e of edits) {
    const f = join(d, e.file);
    const before = readFileSync(f, 'utf8');
    const after = before.replace(e.from, e.to);
    if (after === before) throw new Error(`the edit did not apply to ${e.file}: ${e.from}`);
    writeFileSync(f, after);
  }
  return d;
}
function gen(dir: string) {
  const out = join(mkdtempSync(join(ROOT, 'gen-')), 'lifecycle-ledger.ts');
  const r = spawnSync(process.execPath, [GEN, '--pages', dir, '--out', out], { encoding: 'utf8' });
  const block = (name: string) => {
    try {
      return JSON.parse(new RegExp(`export const ${name}: readonly \\w+\\[\\] = (\\[[\\s\\S]*?\\n\\]);`).exec(readFileSync(out, 'utf8'))![1]!);
    } catch {
      return undefined;
    }
  };
  return { code: r.status, err: r.stderr, rows: (block('LEDGER') ?? []) as LedgerRow[], definitions: block('LEDGER_DEFINITIONS'), sources: block('LEDGER_SOURCES') };
}

// ── one small page, in the form of 2026-12-14 and in the form of 2026-12-15 ──
// Made up in the shape of each form as served (aistudio.google.com/docs/deprecations, read 2026-12-14T15:57Z and
// 2026-12-15T10:07:30Z): the block above the title, the note above every section, a section with a caution callout and two
// tables, the first body row of each table written `<th>` in the second form, an empty replacement cell, a cell over two lines.
const AGENT_BLOCK = `> ## AI Agent Context
> - Full documentation index: https://example.invalid/llms.txt
> - A docs server: https://example.invalid/mcp
> - A setup guide: https://example.invalid/setup.md
> - Setup instructions: https://example.invalid/setup-prompt.md`;

const FORM_1214 = `${AGENT_BLOCK}

# Gemini deprecations

Already-shutdown models and agents are listed under the **Deprecated models**
and **Deprecated agents** sections.

{% callout type="note" %}
  Note: The **shutdown dates listed in the table indicate the *earliest possible
  dates* on which a model might be retired**.

{% /callout %}

## Gemini 9 models  {% id="gemini-9-models" %}

{% callout type="caution" %}
  \`gemini-nine-old\` is deprecated. Effective December 15, 2026, API requests to \`gemini-nine-old\`
  will automatically route to [\`gemini-nine\`](/docs/models/gemini-nine) at
  [Gemini Nine rates](/docs/pricing#gemini-nine).

{% /callout %}

{% table %}
  * Model
  * Release date
  * Shutdown date
  * Recommended replacement

  ---

  * \`gemini-nine\`
  * December 2, 2026
  * No shutdown date announced
  *

  ---

  * \`gemini-nine-old\`
  * May 1, 2026
  * December 15, 2026
  * \`gemini-nine\` (effective December 15, 2026, API requests to
    \`gemini-nine-old\` will automatically route to \`gemini-nine\`)
{% /table %}

### Deprecated models  {% id="gemini-9-deprecated-models" %}

{% table %}
  * Model
  * Release date
  * Shutdown date
  * Recommended replacement

  ---

  * \`gemini-eight\`
  * June 17, 2025
  * November 1, 2026
  * [\`gemini-nine\`](/docs/models/gemini-nine)
{% /table %}
`;

const cell = (tag: string, s: string) => (s === '' ? `<${tag}></${tag}>` : `<${tag}>\n\n${s}\n\n</${tag}>`);
const htmlRow = (tag: string, cells: string[]) => `<tr>\n${cells.map((c) => cell(tag, c)).join('\n')}\n</tr>`;
const htmlTable = (body: string[][], firstBodyTag = 'th') =>
  `<table>\n<thead>\n${htmlRow('th', ['Model', 'Release date', 'Shutdown date', 'Recommended replacement'])}\n</thead>\n<tbody>\n${body
    .map((r, i) => htmlRow(i === 0 ? firstBodyTag : 'td', r))
    .join('\n')}\n</tbody>\n</table>`;
const TABLE_9 = htmlTable([
  ['`gemini-nine`', 'December 2, 2026', 'No shutdown date announced', ''],
  ['`gemini-nine-old`', 'May 1, 2026', 'December 15, 2026', '`gemini-nine` (effective December 15, 2026, API requests to\n`gemini-nine-old` will automatically route to `gemini-nine`)'],
]);
const TABLE_8 = htmlTable([['`gemini-eight`', 'June 17, 2025', 'November 1, 2026', '[`gemini-nine`](/docs/models/gemini-nine)']]);

const FORM_1215 = `${AGENT_BLOCK}

# Gemini deprecations

Already-shutdown models and agents are listed under the **Deprecated models**
and **Deprecated agents** sections.

> Note: The **shutdown dates listed in the table indicate the *earliest possible
> dates* on which a model might be retired**.

## Gemini 9 models {#gemini-9-models}

> **Caution:**
>
> \`gemini-nine-old\` is deprecated. Effective December 15, 2026, API requests to \`gemini-nine-old\`
> will automatically route to [\`gemini-nine\`](/docs/models/gemini-nine) at
> [Gemini Nine rates](/docs/pricing#gemini-nine).

${TABLE_9}

### Deprecated models {#gemini-9-deprecated-models}

${TABLE_8}
`;

const read = (raw: string) => {
  const t = text(raw);
  return { rows: check.googleTableRows(t), callouts: check.googleCallouts(t), notices: check.googleNotices(t), title: check.pageTitleOf(DEP, t), misses: check.pageShapeMisses(DEP, t) };
};

describe('V6 — one page, two forms (R1)', () => {
  it('(a) the same small page in the form of 2026-12-14 and of 2026-12-15 gives the same rows, callouts, notices and title, and each is the page this version reads', () => {
    const a = read(FORM_1214);
    const b = read(FORM_1215);
    expect(a.misses).toEqual([]);
    expect(b.misses).toEqual([]);
    expect(b.rows).toEqual(a.rows);
    expect(b.callouts).toEqual(a.callouts);
    expect(b.notices).toEqual(a.notices);
    expect(b.title).toBe('Gemini deprecations');
    expect(a.title).toBe('Gemini deprecations');
    // what both read, spelled out: the headings without their ids, the label out of the caution's text, the empty cell empty
    expect(b.rows.map((r) => [r.h2, r.h3, r.cells[0]])).toEqual([
      ['Gemini 9 models', null, 'Model'],
      ['Gemini 9 models', null, '`gemini-nine`'],
      ['Gemini 9 models', null, '`gemini-nine-old`'],
      ['Gemini 9 models', 'Deprecated models', 'Model'],
      ['Gemini 9 models', 'Deprecated models', '`gemini-eight`'],
    ]);
    expect(b.rows[1]!.cells).toEqual(['`gemini-nine`', 'December 2, 2026', 'No shutdown date announced', '']);
    expect(b.callouts.map((c) => [c.h2, c.text.slice(0, 30)])).toEqual([
      [null, 'The **shutdown dates listed in'],
      ['Gemini 9 models', '`gemini-nine-old` is deprecate'],
    ]);
    expect(b.notices.notices.map((n) => n.id)).toEqual(['gemini-nine-old']);
  });

  it('(a) the made-up page set, its Google page written in the form of 2026-12-15, gives the generator the same ledger', () => {
    // the made-up page's Markdoc, written as the form of 2026-12-15 writes it, by a converter of the test's own
    const raw = readFileSync(join(MIN, DEP), 'utf8');
    const asHtml = raw
      .replace(/\{% table %\}\n([\s\S]*?)\n\{% \/table %\}/g, (_, inner: string) => {
        const rows = inner.split(/\n\s*---\s*\n/).map((r) => r.split('\n').map((l) => l.trim()).filter((l) => l.startsWith('*')).map((l) => l.replace(/^\*\s?/, '')));
        return `<table>\n<thead>\n${htmlRow('th', rows[0]!)}\n</thead>\n<tbody>\n${rows.slice(1).map((r, i) => htmlRow(i === 0 ? 'th' : 'td', r)).join('\n')}\n</tbody>\n</table>`;
      })
      .replace(/ +\{% id="([^"]+)" %\}/g, ' {#$1}');
    expect(asHtml).not.toContain('{%');
    const d = pagesWith({ file: DEP, from: raw, to: asHtml });
    const g1 = gen(MIN);
    const g2 = gen(d);
    expect(g1.code, g1.err).toBe(0);
    expect(g2.code, g2.err).toBe(0);
    expect(g2.rows).toEqual(g1.rows);
    expect(g2.definitions).toEqual(g1.definitions);
    expect(g2.rows.filter((r) => r.provider === 'google' && r.url === check.PAGE_URL.google).length).toBeGreaterThan(0);
  });

  it('(b) the first body row of a table, whose cells the form of 2026-12-15 writes `<th>`, is a row, not a second header', () => {
    const rows = check.googleTableRows(text(FORM_1215));
    const headers = rows.filter((r) => !/`/.test(r.cells[0] ?? ''));
    expect(headers.map((r) => r.cells[0])).toEqual(['Model', 'Model']); // one per table
    expect(rows.find((r) => r.cells[0] === '`gemini-nine`')?.cells).toEqual(['`gemini-nine`', 'December 2, 2026', 'No shutdown date announced', '']);
    expect(rows.find((r) => r.cells[0] === '`gemini-eight`')?.cells[2]).toBe('November 1, 2026');
  });

  it('(c) a page that holds both table markups is not the page this version reads, and the miss names both', () => {
    const both = FORM_1215.replace('### Deprecated models {#gemini-9-deprecated-models}', `### Deprecated models {#gemini-9-deprecated-models}\n\n{% table %}\n  * Model\n  * Release date\n  * Shutdown date\n  * Recommended replacement\n{% /table %}`);
    const m = read(both).misses;
    expect(m).toContain('tables in one markup, `{% table %}` (the form of 2026-12-14) or `<table>` (the form of 2026-12-15), not both (found 1 `{% table %}` and 2 `<table>`)');
  });

  it('(c) a page that holds neither table markup is not the page this version reads, and the miss says neither was found', () => {
    const neither = FORM_1214.replace(/\{% \/?table %\}/g, '');
    const m = read(neither).misses;
    expect(m[0]).toBe('a table in `{% table %}` markup (the form of 2026-12-14) or `<table>` markup (the form of 2026-12-15) (found neither)');
  });

  it('(d) the five-line `> ## AI Agent Context` block above the title is read as nothing: no row, no callout, no title', () => {
    for (const raw of [FORM_1214, FORM_1215]) {
      const r = read(raw);
      expect(r.title).toBe('Gemini deprecations');
      expect(r.callouts.some((c) => /AI Agent Context|example\.invalid/.test(c.text))).toBe(false);
      expect(r.rows.some((x) => /AI Agent Context|example\.invalid/.test(x.cells.join(' ') + (x.h2 ?? '') + (x.h3 ?? '')))).toBe(false);
      expect(r.callouts[0]!.h2).toBeNull(); // the note, which is below the title
    }
    // the block alone above a page with no title is still not a callout
    expect(check.googleCallouts(text(`${AGENT_BLOCK}\n\n${TABLE_8}\n`))).toEqual([]);
  });

  it('(e) the browser form (an HTML document with no `<table`) is not the page this version reads', () => {
    const browser = `<!doctype html><html><head><title>Gemini deprecations | Gemini API</title></head><body><main><h1>Gemini deprecations</h1><div class="devsite-table-wrapper"><div role="grid"><div role="row"><span>gemini-nine</span><span>December 2, 2026</span></div></div></div></main></body></html>`;
    const m = check.pageShapeMisses(DEP, text(browser));
    expect(m).toContain('a table in `{% table %}` markup (the form of 2026-12-14) or `<table>` markup (the form of 2026-12-15) (found neither)');
  });

  it('R2: the refusal names the markup it read the header rows in, and the shape lists both markups', () => {
    const m = read(FORM_1215.replace(/Recommended replacement/g, 'Suggested replacement')).misses;
    expect(m).toContain('a table whose header row is "Model", "Release date", "Shutdown date", "Recommended replacement" (in the `<table>` markup it holds)');
    expect(check.PAGE_SHAPES[DEP]!.expects.join(' ')).toMatch(/`\{% table %\}`[\s\S]*until 2026-12-14[\s\S]*`<table>`[\s\S]*since 2026-12-15/);
  });
});

// ── R3, R4: an anchor, a link ────────────────────────────────────────────
const LINE = '| **Jan 6, 2027**  | `tts-9`   | Deprecated | `gpt-voice-9` | Oct 1, 2026  |';
const PAGE = (line: string) => `# Deprecations\n\n## Upcoming deprecations\n\n| Shutdown date | Affected model | Status | Recommended replacement | Notice date |\n| --- | --- | --- | --- | --- |\n${line}\n`;

describe('V8 — the anchor and the link (R3, R4)', () => {
  it('(a) a table line that differs from its ledger quote only by `<a id="x"></a>` is confirmed; one that differs by a word is changed', () => {
    const anchored = LINE.replace('`tts-9`', '<a id="2026-10-01-text-to-speech-models"></a>`tts-9`');
    expect(check.quoteStands(PAGE(anchored), LINE, false, 'quote')).toBe(true);
    expect(check.quoteStands(PAGE(LINE), anchored, false, 'quote')).toBe(true);
    expect(check.quoteStands(PAGE(anchored.replace('Deprecated', 'Shut down')), LINE, false, 'quote')).toBe(false);
    // the same on a Google row and a notice: one function under every matcher
    expect(check.wordOn('x <a id="a"></a>`m` is deprecated', '`m` is deprecated')).toBe(true);
    expect(check.oneRowIn(['<a name="n"></a>`m` | May 1, 2026'], ['`m`', 'May 1, 2026'])).toBe(true);
  });

  it('(b) the generator, given a page line with an anchor, stores the quote without it', () => {
    const d = pagesWith({ file: 'openai-deprecations.md', from: '| `gpt-mini-a`   |', to: '| <a id="2099-01-14-gpt-mini-a"></a>`gpt-mini-a`   |' });
    const g = gen(d);
    expect(g.code, g.err).toBe(0);
    const r = g.rows.find((x) => x.id === 'gpt-mini-a');
    expect(r).toBeDefined();
    expect(r!.quote).not.toContain('<a ');
    expect(r!.quote).toBe(gen(MIN).rows.find((x) => x.id === 'gpt-mini-a')!.quote);
  });

  it('(b) no card line holds `<a `, even for a ledger row whose quote carries an anchor', () => {
    const r = LEDGER.find((x) => x.provider === 'openai' && x.table === 'Upcoming deprecations' && x.matchedBy === undefined)! as LedgerRow;
    const kept = r.quote;
    (r as { quote: string }).quote = kept.replace(`\`${r.id}\``, `<a id="x-${r.id}"></a>\`${r.id}\``);
    try {
      expect(r.quote).toContain('<a id=');
      const facts = renderModelFacts(r.id, { pages: noRequestRead(), today: r.readOn });
      const card = runCheck(ExtractSchema.parse({ project: { name: 't' }, callSites: [], models: [{ model: r.id, where: 'a.ts:1' }] }), { pages: noRequestRead(), today: r.readOn }).card;
      expect(facts).toContain(`\`${r.id}\``);
      for (const out of [facts, card]) expect(out).not.toContain('<a ');
    } finally {
      (r as { quote: string }).quote = kept;
    }
  });

  it('(c) a row whose link address moved (…/image-generation to …/image-generation.md) is confirmed', () => {
    const q = '| **May 12, 2026** | `dall-e-9` | [Image generation guide](https://developers.openai.com/api/docs/guides/image-generation) | Nov 14, 2025 |';
    const moved = q.replace('image-generation)', 'image-generation.md)');
    expect(check.quoteStands(PAGE(moved), q, false, 'quote')).toBe(true);
    expect(check.quoteStands(PAGE(moved.replace('Image generation guide', 'Images guide')), q, false, 'quote')).toBe(false);
  });

  it('(d) the fine-tune note, whose link address the tie is read from, is changed when that address moves', () => {
    // the list of 0.4.12: the one stored string a value is read from a link's address in
    const note =
      'Fine-tuned versions of the [legacy GPT models shut down in October 2026](https://developers.openai.com/api/docs/deprecations.md#2026-04-22-legacy-gpt-model-snapshots) followed the same shutdown schedule as their underlying base models.';
    expect(check.keepsLinks(note)).toBe(true);
    const d = { url: check.PAGE_URL.openai, quote: note };
    const pageOf = (t: string) => () => ({ ok: true as const, text: t, at: '2026-12-15T00:00:00Z' });
    expect(check.definitionState(d, pageOf(`x\n${note}\n`)).state).toBe('confirmed');
    const moved = note.replace('#2026-04-22-legacy', '#2026-05-01-legacy');
    expect(check.definitionState(d, pageOf(`x\n${moved}\n`)).state).toBe('changed');
    expect(check.quoteStands(`x\n${moved}\n`, note, false, 'note')).toBe(false);
    // a sentence with a link no value is read from is confirmed when its address moves
    const other = 'The [legacy fine-tunes endpoint shutdown](https://developers.openai.com/api/docs/deprecations.md#2023-08-22-fine-tunes-endpoint) also removed access to models trained with that endpoint.';
    expect(check.keepsLinks(other)).toBe(false);
    expect(check.definitionState({ url: d.url, quote: other }, pageOf(other.replace('deprecations.md#', 'deprecations#'))).state).toBe('confirmed');
  });
});

// ── R5, R6 ───────────────────────────────────────────────────────────────
const one = (model: string): Extract =>
  ExtractSchema.parse({ project: { name: 't' }, callSites: [], models: [{ model, where: 'src/x.py:1', platform: 'provider-api', context: 'runs' }] });
const about = (fs: Finding[], id: string) => fs.filter((f) => f.title.includes(`\`${id}\``));
const dayAfter = (iso: string) => new Date(Date.parse(`${iso}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);

describe('V9 — the three carried items (R5, R6)', () => {
  it('(a) a ledger row whose replacement cell is empty is changed when the page’s row has gained a replacement', () => {
    const quote = '`gemini-nine` | December 2, 2026 | No shutdown date announced | ';
    const r = { url: check.PAGE_URL.google, section: 'Gemini 9 models', quote };
    const pageOf = (t: string) => () => ({ ok: true as const, text: t, at: '2026-12-15T00:00:00Z' });
    expect(check.rowState(r, pageOf(text(FORM_1215))).state).toBe('confirmed');
    const gained = FORM_1215.replace('<th>\n\nNo shutdown date announced\n\n</th>\n<th></th>', '<th>\n\nNo shutdown date announced\n\n</th>\n<th>\n\n`gemini-ten`\n\n</th>');
    expect(gained).not.toBe(FORM_1215);
    expect(check.rowState(r, pageOf(text(gained))).state).toBe('changed');
    const gained1214 = FORM_1214.replace(/(\* No shutdown date announced\n\s*\*) ?\n/, '$1 `gemini-ten`\n');
    expect(gained1214).not.toBe(FORM_1214);
    expect(check.tableRowOn(text(FORM_1214), quote)).toBe(true);
    expect(check.tableRowOn(text(gained1214), quote)).toBe(false);
  });

  it('(b) the display-name line counts the read day, as ledgerLine does: a row dated the read day, a day later, carries its distance', () => {
    const r = LEDGER.find((x) => x.provider === 'openai' && x.table === 'Upcoming deprecations' && x.matchedBy === undefined)! as LedgerRow;
    const keep = { ...r };
    const m = r as unknown as Record<string, unknown>;
    m.matchedBy = 'display-name';
    m.quote = `| **Jan 14, 2099** | GPT-9 (\`${r.id}-snap\`) | Deprecated | \`gpt-mini-b\` | Oct 14, 2026 |`;
    m.alsoQuote = 'Status: Deprecated';
    m.shutdown = r.readOn;
    delete m.shutdownFloor;
    try {
      const title = about(runCheck(one(r.id), { pages: noRequestRead(), today: dayAfter(r.readOn) }).findings, r.id)[0]!.title;
      expect(title).toContain(`gives a shutdown date of ${r.readOn} (a date 1 day before this run) to \`${r.id}-snap\``);
    } finally {
      for (const k of Object.keys(m)) delete m[k];
      Object.assign(m, keep);
    }
  });

  it('(c) "no longer route to `x`" and "stopped routing API requests to `x`" are no route, and with "routes" or "rerouting" too', () => {
    for (const c of [
      '`m-2` (API requests to `m-1` no longer route to `m-3`)',
      '`m-2` (the endpoint stopped routing API requests to `m-3` on December 1, 2026)',
      '`m-2` (the endpoint no longer routes API requests to `m-3`)',
      '`m-2` (Google stopped rerouting requests to `m-3`)',
    ])
      expect(check.googleRoute(c, 'm-1'), c).toEqual({});
    // one of them beside a route said in the present is odd, as the 0.4.11 rule has it
    expect(check.googleRoute('`m-2` (requests no longer route to `m-3`; API requests automatically route to `m-2`)', 'm-1').odd).toBe('says requests route and says they do not');
    // a present route still routes
    expect(check.googleRoute('`m-2` (API requests to `m-1` route to `m-2`)', 'm-1')).toEqual({ to: 'm-2' });
  });
});

// ── Amendment A6: the count a cliff rests on ─────────────────────────────
describe('Amendment A6 — the card keeps the count a cliff rests on', () => {
  const countOf = (reason: string) => /\bn=(\d+)\b/.exec(reason)?.[1] ?? /\b(\d+) calls?\b/.exec(reason)?.[1];

  it('every cliff of the pinned catalog whose reason gives a count prints it; the pinned catalog holds no count as a field', async () => {
    const { allProfiles } = await import('@warmdrift/kgauto-compiler');
    const { cliffLine } = await import('../src/engine.js');
    let counted = 0;
    for (const p of allProfiles())
      for (const c of p.cliffs) {
        // no field of the cliff or its evidence carries a count in alpha.147 (if one appears, the engine must read it first)
        expect(Object.keys(c.evidence ?? {}).filter((k) => !['class', 'lastProbed', 'verdict', 'probeRunId'].includes(k)), p.id).toEqual([]);
        const n = countOf(c.reason);
        const d = cliffLine(p.id, c, c.threshold + 1).detail;
        if (n === undefined) {
          expect(d, p.id).not.toContain('the count its reason gives');
          continue;
        }
        counted++;
        expect(d, p.id).toContain(`, on ${n} ${n === '1' ? 'call' : 'calls'} (the count its reason gives)`);
      }
    expect(counted).toBe(3); // alpha.147, as alpha.142 and alpha.141: gpt-6.1-terra, gpt-6-luna, gpt-5.6-luna, each "1 call"
  });

  it('both wordings, and neither', async () => {
    const { cliffLine } = await import('../src/engine.js');
    const base = { metric: 'tool_count' as const, threshold: 1, action: 'force_thinking_budget_zero' as const, evidence: { class: 'probed' as const, verdict: 'confirmed' as const, lastProbed: '2026-11-12' } };
    expect(cliffLine('m', { ...base, reason: 'rejected (HTTP 400, probed 2026-11-12, n=3)' }, 2).detail).toContain(', on 3 calls (the count its reason gives)');
    expect(cliffLine('m', { ...base, reason: 'rejected (HTTP 400, tested 2026-11-12, 1 call)' }, 2).detail).toContain(', on 1 call (the count its reason gives)');
    expect(cliffLine('m', { ...base, reason: 'rejected (HTTP 400, tested 2026-11-12, 4 calls)' }, 2).detail).toContain(', on 4 calls (the count its reason gives)');
    expect(cliffLine('m', { ...base, reason: 'rejected (HTTP 400, tested 2026-11-12)' }, 2).detail).not.toContain('the count its reason gives');
  });
});

// ── Amendment A1: Google's pages at their .md address ────────────────────
describe('Amendment A1 — Google’s pages are read at their .md address', () => {
  it('(a) the run-time fetch requests the .md address for both Google pages, and no address without it', async () => {
    const { readPagesFromNetwork } = await import('../src/pages.js');
    const asked: string[] = [];
    const seam = (async (u: string) => {
      asked.push(u);
      return new Response('x', { status: 503 });
    }) as unknown as typeof fetch;
    const read = await readPagesFromNetwork({ fetchImpl: seam });
    const google = asked.filter((u) => u.includes('aistudio.google.com'));
    // the addresses requested are the ones the reader knows: each maps to its saved file name, so a page given there is read
    expect(read.pages.filter((p) => p.url.includes('aistudio.google.com')).map((p) => [p.url, p.file]).sort()).toEqual([
      ['https://aistudio.google.com/docs/changelog.md', 'google-changelog.html'],
      ['https://aistudio.google.com/docs/deprecations.md', 'google-deprecations.html'],
    ]);
    expect(google.sort()).toEqual(['https://aistudio.google.com/docs/changelog.md', 'https://aistudio.google.com/docs/deprecations.md']);
    // each row's address is the address read, and the card prints it
    const urls = new Set(LEDGER.flatMap((r) => [r.url, r.alsoUrl].filter(Boolean)));
    expect([...urls].filter((u) => u!.includes('aistudio.google.com')).sort()).toEqual(['https://aistudio.google.com/docs/changelog.md', 'https://aistudio.google.com/docs/deprecations.md']);
  });

  it('(b) the browser document is still not the page this version reads', () => {
    const browser = `<!doctype html><html><head><title>Gemini deprecations - Gemini API | Google AI Studio</title></head><body><h1>Gemini deprecations</h1><div>gemini-4-argon</div></body></html>`;
    expect(check.pageShapeMisses(DEP, text(browser))).toContain('a table in `{% table %}` markup (the form of 2026-12-14) or `<table>` markup (the form of 2026-12-15) (found neither)');
  });

  it('(c) the changelog in its markdown form passes its shape, and its rows are found as on main, at the .md address', () => {
    const f = 'google-changelog.html';
    expect(check.pageFileOf(check.PAGE_URL.googleChangelog)).toBe(f);
    const raw = readFileSync(join(MIN, f), 'utf8');
    expect(raw).not.toMatch(/<html|<body/i); // the made-up page is markdown, as Google serves the .md address
    expect(check.pageShapeMisses(f, check.pageTextOf(f, raw))).toEqual([]);
    // the made-up set's ledger: every changelog row is confirmed on its .md address
    const g = gen(MIN);
    expect(g.code, g.err).toBe(0);
    const cl = g.rows.filter((r) => r.url === check.PAGE_URL.googleChangelog || r.alsoUrl === check.PAGE_URL.googleChangelog);
    expect(cl.length).toBeGreaterThan(0);
    for (const r of cl) expect(r.url === 'https://aistudio.google.com/docs/changelog.md' || r.alsoUrl === 'https://aistudio.google.com/docs/changelog.md', r.id).toBe(true);
    const texts = new Map<string, string>();
    for (const file of readdirSync(MIN)) texts.set(file, readFileSync(join(MIN, file), 'utf8'));
    const pageOf = (url: string) => {
      const file = check.pageFileOf(url);
      return file && texts.has(file) ? { ok: true as const, text: check.pageTextOf(file, texts.get(file)!), at: '2026-12-15T23:45:47Z' } : { ok: false as const, reason: 'not in the set' };
    };
    for (const r of cl) expect(check.rowState(r, pageOf).state, r.id).toBe('confirmed');
  });

  it('the README names each address a run requests', () => {
    const readme = readFileSync(join(PKG, 'README.md'), 'utf8');
    for (const u of REQUEST_URLS) expect(readme, u).toContain(u.replace(/models\/[a-z0-9.-]+\.md$/, 'models/<id>.md'));
  });
});
