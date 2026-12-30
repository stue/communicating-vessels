/**
 * The check 0.4.15: a table this version does not read no longer refuses the page it stands on. R1 the known tables are read and
 * no row of the other is; R2 the run says so once for each provider, by the table's header; R3 a model the known tables do not
 * show is *not read in this run*, never judged; R4 every other refusal stands; R5 the generator, the drift script and the sweeps
 * still stop, with the header. No test here makes a network request: the pages are the made-up set in tests/fixtures/pages-min/,
 * copied and edited.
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
import { LEDGER } from '../src/lifecycle-ledger.js';
import { LEDGER_READ_ON } from '../src/lifecycle.js';
import { renderModelFacts } from '../src/model-facts.js';
import { fromRecord, noRequestRead, NOT_THE_PAGE, readPagesFromDir, readPagesFromNetwork, REQUEST_URLS, toRecord, type PageRead } from '../src/pages.js';
import type { LedgerRow } from '../src/lifecycle-types.js';
import { READ } from './helpers/read.js';

const PKG = join(dirname(fileURLToPath(import.meta.url)), '..');
const MIN = join(PKG, 'tests/fixtures/pages-min');
const ROOT = mkdtempSync(join(tmpdir(), 'check-0415-'));
afterAll(() => rmSync(ROOT, { recursive: true, force: true }));
const [A, O, G, C] = ['anthropic-deprecations.md', 'openai-deprecations.md', 'google-deprecations.html', 'google-changelog.html'] as const;
const URL_OF = { [A]: check.PAGE_URL.anthropic, [O]: check.PAGE_URL.openai, [G]: check.PAGE_URL.google };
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
/** The rows the generator writes for the made-up pages, and where it wrote them. */
const MIN_LEDGER = join(ROOT, 'lifecycle-ledger.ts');
const made = script('build-ledger.mjs', '--pages', MIN, '--out', MIN_LEDGER);
if (made.status !== 0) throw new Error(made.stderr);
const MIN_ROWS: LedgerRow[] = JSON.parse(/export const LEDGER: readonly \w+\[\] = (\[[\s\S]*?\n\]);/.exec(readFileSync(MIN_LEDGER, 'utf8'))![1]!);
const minRow = (id: string) => MIN_ROWS.find((r) => r.id === id)!;
const row = (id: string) => LEDGER.find((r) => r.id === id)! as LedgerRow;
const readOf = (dir: string, rows: readonly LedgerRow[] = MIN_ROWS): PageRead => readPagesFromDir(dir, { rows, definitions: [], urls: REQUEST_URLS });
const pageOf = (read: PageRead, file: keyof typeof URL_OF) => read.pages.find((p) => p.url === URL_OF[file])!;
const site = (...models: string[]) =>
  ExtractSchema.parse({ project: { name: 't' }, callSites: [], models: models.map((model, i) => ({ model, where: `a.ts:${i + 1}`, platform: 'provider-api', context: 'runs' })) });
const cardOf = (pages: PageRead, ...models: string[]) => runCheck(site(...models), { pages, today: TODAY });
const count = (s: string, part: string) => s.split(part).length - 1;

const HEADER = ['Tool', 'Sunset date', 'What to use'];
/** A table in the made-up page's markup, under a heading of its own unless `heading` is ''. */
const table = (heading: string, header: string[], ...rows: string[][]) =>
  `\n\n${heading ? `${heading}\n\n` : ''}{% table %}\n${[header, ...rows].map((r) => r.map((c) => `  * ${c}`).join('\n')).join('\n\n  ---\n\n')}\n{% /table %}\n`;
const pipes = (header: string[], ...rows: string[][]) => `\n\n| ${header.join(' | ')} |\n|${header.map(() => ' --- |').join('')}\n${rows.map((r) => `| ${r.join(' | ')} |`).join('\n')}\n\n`;
const html = (header: string[] | undefined, ...rows: string[][]) => {
  const tr = (tag: string, cs: string[]) => `<tr>\n${cs.map((c) => `<${tag}>\n\n${c}\n\n</${tag}>`).join('\n')}\n</tr>`;
  return `\n\n<table>\n${header ? `<thead>\n${tr('th', header)}\n</thead>\n` : ''}<tbody>\n${rows.map((r) => tr('td', r)).join('\n')}\n</tbody>\n</table>\n\n`;
};
const LAST = '  * April 1, 2026\n  * No shutdown date announced\n  * `gemini-mini-b`\n{% /table %}';
const after = (t: string): Edit => ({ file: G, from: LAST, to: LAST + t });
const TOOLS = table('## Tools', HEADER, ['`tool-9`', 'March 1, 2027', '`tool-10`']);
const OPENAI_END = '## Past deprecations';
const ANTHROPIC_END = '## Deprecation history';
const FIELD_HEADER = ['Feature or field', 'Deprecation date', 'Removal date', 'Recommended replacement'];
const JUDGED = /\b(?:gone|retired|removed|current|moved)\b/i;
const NOT_SEEN = 'the page holds a table this version does not read, and this model is in none of the tables it does read';
const SAID = (header = HEADER.join(' | ')) =>
  `Google's Gemini deprecations page holds a table this version of the check does not read, under the header “${header}”; rows it may hold are not in this run.`;

describe('R1 — a table with a header this version does not know', () => {
  const dir = pagesWith(after(TOOLS));

  it('the page is read, the header kept as the page has it, and every row the known tables hold stands', () => {
    const read = readOf(dir);
    expect(pageOf(read, G)).toMatchObject({ ok: true, tables: [HEADER] });
    for (const r of MIN_ROWS) expect(read.rows.get(r.id)!.state, r.id).toBe(readOf(MIN).rows.get(r.id)!.state);
    expect(read.rows.get('gemini-mini-a')!.state).toBe('confirmed');
    expect(pageOf(readOf(MIN), G)).not.toHaveProperty('tables');
  });

  it('the same from the network', async () => {
    const fetchImpl = (async (url: string) => new Response(readFileSync(join(dir, check.pageFileOf(url)!), 'utf8'))) as unknown as typeof fetch;
    const urls = REQUEST_URLS.filter((u) => existsSync(join(dir, check.pageFileOf(u)!)));
    const read = await readPagesFromNetwork({ fetchImpl, ledger: { rows: MIN_ROWS, definitions: [], urls } });
    expect(pageOf(read, G)).toMatchObject({ ok: true, tables: [HEADER] });
  });

  it('wherever it stands and however it is written: before the known ones, above every heading, with no header row, empty, or in another markup', () => {
    const cases: [string, Edit, string[]][] = [
      ['first under a heading of a known table', { file: G, from: '## Gemini 9 models  {% id="gemini-9-models" %}', to: `## Gemini 9 models  {% id="gemini-9-models" %}${table('', HEADER, ['`t`', 'a', 'b'])}` }, HEADER],
      ['above every heading', { file: G, from: 'A "**deprecation**"', to: `${table('', HEADER, ['`t`', 'a', 'b'])}\nA "**deprecation**"` }, HEADER],
      ['with no header row', after(table('## Tools', ['`t`', 'a', 'b'])), []],
      ['empty', after('\n\n## Tools\n\n{% table %}\n{% /table %}\n'), []],
      ['a pipe table', after(`\n\n## Tools${pipes(HEADER, ['`t`', 'a', 'b'])}`), HEADER],
      ['a pipe table in a list', after(`\n\n## Tools${pipes(HEADER, ['`t`', 'a', 'b']).replace(/^\|/gm, '  |')}`), HEADER],
    ];
    for (const [what, edit, header] of cases) {
      const read = readOf(pagesWith(edit));
      expect(pageOf(read, G), what).toMatchObject({ ok: true, tables: [header] });
      expect(read.rows.get('gemini-mini-a')!.state, what).toBe('confirmed');
    }
  });

  it('in the markup Google serves since 2026-12-15, with one header row, none, or two', () => {
    const known = html(['Model', 'Release date', 'Shutdown date', 'Recommended replacement'], ['`gemini-mini-a`', 'May 1, 2026', 'May 1, 2099', '`gemini-mini-b`']);
    const page = (t: string) => check.pageTextOf(G, `# Gemini deprecations\n\n## Gemini 9 models {#g}\n${known}\n### Deprecated models {#d}\n${known}\n## Tools {#t}\n${t}`);
    const two = html(HEADER, ['`t`', 'a', 'b']).replace('</thead>', '<tr>\n<th>\n\nSecond\n\n</th>\n</tr>\n</thead>');
    for (const [t, header] of [[html(HEADER, ['`t`', 'a', 'b']), HEADER], [html(undefined, ['Tool x', 'a', 'b']), []], [two, HEADER]] as const) {
      const p = check.pageForRun(G, page(t));
      expect(p.missing).toEqual([]);
      expect(p.tables).toEqual([header]);
      expect(p.text).not.toContain('Tools |');
    }
  });

  it('no row of it is read: not as a model, not as a quote a ledger row rests on, on any of the three pages', () => {
    const p = check.pageForRun(G, textOf(dir, G), MIN_ROWS);
    expect(p.text).not.toContain('tool-9');
    expect(p.text).not.toContain('March 1, 2027');
    expect(check.tableIds(G, p.text)).toEqual(check.tableIds(G, textOf(MIN, G)));
    // the very line a row quotes, under a header this version does not know: the row is not confirmed by it
    const line = '| **Jan 14, 2099** | `gpt-mini-a`   | Deprecated | `gpt-mini-b`            | Oct 14, 2026 |\n';
    const o = readOf(pagesWith({ file: O, from: line, to: '' }, { file: O, from: OPENAI_END, to: `## Moved\n\n| When | What | How | Next | Said |\n| --- | --- | --- | --- | --- |\n${line}\n${OPENAI_END}` }));
    expect(textOf(MIN, O)).toContain(minRow('gpt-mini-a').quote);
    expect(o.rows.get('gpt-mini-a')).toMatchObject({ state: 'unread', reason: NOT_SEEN });
  });

  it('OpenAI’s and Anthropic’s pages too: a table none of their readers takes a row from, in pipes or in HTML', () => {
    for (const [file, at] of [[O, OPENAI_END], [A, ANTHROPIC_END]] as const)
      for (const t of [pipes(HEADER, ['`t`', 'a', 'b']), html(HEADER, ['`t`', 'a', 'b'])]) {
        const read = readOf(pagesWith({ file, from: at, to: `${t}${at}` }));
        expect(pageOf(read, file), `${file}${t}`).toMatchObject({ ok: true, tables: [HEADER] });
        expect([...read.rows.values()].filter((s) => s.state === 'changed')).toEqual([]);
      }
    // indented, so no reader takes a row of it whatever its header; and under a heading whose tables are read
    const known = ['Shutdown date', 'Affected model or feature', 'Listed replacement', 'Notice date'];
    for (const [t, header] of [[pipes(known, ['a', '`t`', 'b', 'c']).replace(/^\|/gm, '  |'), known], [pipes(HEADER, ['`t`', 'a', 'b']), HEADER]] as const)
      expect(pageOf(readOf(pagesWith({ file: O, from: '### Historical notes', to: `${t}### Historical notes` })), O), t).toMatchObject({ ok: true, tables: [header] });
    // before the known table, under its own heading
    const first = readOf(pagesWith({ file: A, from: '## Model status\n', to: `## Model status\n${pipes(HEADER, ['`t`', 'a', 'b'])}` }));
    expect(pageOf(first, A)).toMatchObject({ ok: true, tables: [HEADER] });
    expect(first.rows.get('claude-mini-1')!.state).toBe('confirmed');
  });

  it('fix pass 2: OpenAI’s tables of models are known by their whole header, not by a word in a column', () => {
    const header = ['Extended shutdown date', 'Model', 'Who'];
    const line = '| **Jan 14, 2099** | `gpt-mini-a`   | Deprecated | `gpt-mini-b`            | Oct 14, 2026 |\n';
    const extended: Edit = { file: O, from: 'Fine-tuned versions of the models listed above', to: `${pipes(header, ['Mar 1, 2100', '`gpt-mini-a`', 'enterprise'])}Fine-tuned versions of the models listed above` };
    const kept = pagesWith(extended);
    const moved = pagesWith(extended, { file: O, from: line, to: '' });
    for (const dir of [kept, moved]) {
      const read = readOf(dir);
      expect(pageOf(read, O)).toMatchObject({ ok: true, tables: [header] });
      expect(count(renderModelFacts('x', { pages: read, today: TODAY }), 'under the header “Extended shutdown date | Model | Who”')).toBe(1);
      const says = 'a table header in the known columns (found "Extended shutdown date", "Model", "Who")';
      const out = join(dir, 'ledger.ts');
      const g = script('build-ledger.mjs', '--pages', dir, '--out', out);
      expect([g.status, existsSync(out)]).toEqual([1, false]);
      expect(g.stderr).toContain(says);
      const d = script('ledger-drift.mjs', '--pages', dir, '--ledger', MIN_LEDGER);
      expect(d.status).toBe(2);
      expect(d.stdout).toContain(says);
    }
    expect(readOf(kept).rows.get('gpt-mini-a')!.state).toBe('confirmed');
    expect(readOf(moved).rows.get('gpt-mini-a')).toMatchObject({ state: 'unread', reason: NOT_SEEN });
  });

  it('the tables of the two pages that name no model are known: nothing is said of them', () => {
    for (const h of [['Shutdown date', 'Affected feature or endpoint', 'Status', 'Recommended replacement', 'Notice date'], ['Endpoint', 'What changes'], ['Date', 'Update']]) {
      const x = textOf(pagesWith({ file: O, from: OPENAI_END, to: `## Feature and endpoint deprecations${pipes(h, h.map(() => 'x'))}${OPENAI_END}` }), O);
      expect(check.pageShapeMisses(O, x)).toEqual([]);
      expect(check.tablesNotRead(O, x)).toEqual([]);
    }
    const x = textOf(pagesWith({ file: A, from: ANTHROPIC_END, to: `## API parameter deprecations${pipes(['Parameter', 'Status', 'Behavior', 'Recommended replacement'], ['a', 'b', 'c', 'd'])}${ANTHROPIC_END}` }), A);
    expect(check.tablesNotRead(A, x)).toEqual([]);
    // text that is no table: a fenced block, one line with a pipe, the word "<table>"
    const none = textOf(pagesWith({ file: O, from: OPENAI_END, to: `\`\`\`\n| a | b |\n| - | - |\n\`\`\`\n\n| alone |\n\nA \`<table>\` in a sentence.\n\n${OPENAI_END}` }), O);
    expect(check.tablesNotRead(O, none)).toEqual([]);
    // pages read by their entries or sentences are not asked
    expect(check.tablesNotRead(C, `# Release notes\n${pipes(HEADER, ['a', 'b', 'c'])}`)).toEqual([]);
  });
});

describe('R2 — the run says once, by name, which table it did not read', () => {
  const read = readOf(pagesWith(after(TOOLS)));

  it('one line on a card and in a lookup, whatever the project holds; the page still counts as read', () => {
    for (const out of [cardOf(read, 'gemini-2.0-flash').card, cardOf(read, 'claude-opus-4-1-20250805').card, renderModelFacts('gemini-2.0-flash', { pages: read, today: TODAY }), renderModelFacts('no-such-model', { pages: read, today: TODAY }), renderModelFacts('ft:gpt-4o-mini:a:b:c', { pages: read, today: TODAY })]) {
      expect(count(out, SAID())).toBe(1);
      expect(count(out, 'Sunset date')).toBe(1);
      expect(out).not.toContain('tool-9');
      expect(out).not.toContain('March 1, 2027');
    }
    const ten = fromRecord({ ...toRecord(READ), pages: READ.pages.map((p) => (p.url === URL_OF[G] && p.ok ? { ...p, tables: [HEADER] } : p)) });
    const lines = renderModelFacts('gemini-2.5-flash', { pages: ten, today: TODAY }).split('\n');
    expect(lines.at(-1)).toContain('10 of 10 provider pages read in this run');
    expect(lines.at(-2)).toBe(`_${SAID()}_`);
    expect(cardOf(ten, 'gemini-2.5-flash').card).toContain(`no rows were written anywhere.*\n*${SAID()}*\n`);
  });

  it('nothing on a day with no such table, nor in a run that read no page', () => {
    for (const p of [READ, noRequestRead()]) {
      expect(cardOf(p, 'gemini-2.0-flash').card).not.toContain('does not read, ');
      expect(renderModelFacts('gemini-2.0-flash', { pages: p, today: TODAY })).not.toContain('does not read, ');
    }
  });

  it('two tables are one line; a table with no header row is said so, and its first row is not printed as one', () => {
    const say = (...t: string[]) => {
      const lines = renderModelFacts('x', { pages: readOf(pagesWith(after(t.join('')))), today: TODAY }).split('\n').filter((l) => l.includes('does not read'));
      expect(lines).toHaveLength(1);
      return lines[0];
    };
    expect(say(TOOLS, table('## More', ['A [link](/x)', '**B**'], ['`q`', 'r']))).toBe(
      "_Google's Gemini deprecations page holds 2 tables this version of the check does not read, under the headers “Tool | Sunset date | What to use” and “A link | B”; rows they may hold are not in this run._",
    );
    expect(say(TOOLS, TOOLS.replace('## Tools', '## Again'))).toContain('holds 2 tables this version of the check does not read, under the header “Tool | Sunset date | What to use”; rows they');
    const none = say(table('## Tools', ['`tool-9`', 'March 1, 2027']));
    expect(none).toBe("_Google's Gemini deprecations page holds a table this version of the check does not read, with no header row; rows it may hold are not in this run._");
  });

  it('each provider once', () => {
    const both = readOf(pagesWith(after(TOOLS), { file: O, from: OPENAI_END, to: `${pipes(['When', 'What'], ['a', 'b'])}${OPENAI_END}` }));
    const card = cardOf(both, 'gemini-2.0-flash').card;
    expect(count(card, SAID())).toBe(1);
    expect(count(card, "OpenAI's deprecations page holds a table this version of the check does not read, under the header “When | What”; rows it may hold are not in this run.")).toBe(1);
  });
});

describe('R3 — absence is never judged while such a table stands', () => {
  // no bundled Google row stands on the made-up page: each is an id its known tables do not show
  const [SHUT, LISTED, TWO_PAGES] = ['gemini-2.0-flash', 'gemini-3.6-flash', LEDGER.find((r) => r.url === URL_OF[G] && r.alsoUrl)!.id];
  const rows = [SHUT, LISTED, TWO_PAGES].map(row);
  const withTable = readOf(pagesWith(after(TOOLS)), rows);
  const without = readOf(MIN, rows);

  it('an id the known tables do not show was not read; with no such table the same id is changed, as before', () => {
    for (const id of [SHUT, LISTED]) {
      expect(without.rows.get(id)!.state).toBe('changed');
      expect(withTable.rows.get(id)).toEqual({ state: 'unread', reason: NOT_SEEN, notRead: [{ url: URL_OF[G], reason: NOT_SEEN }], read: [] });
    }
  });

  it('the card: not read in this run, the row as read on its day, and no word that judges', () => {
    const f = cardOf(withTable, SHUT).findings.find((x) => x.title.includes(SHUT))!;
    expect(f.confidence).toBe('likely');
    expect(f.title).toBe("On Google's own API, `gemini-2.0-flash` has been shut down (the earliest shutdown date the page gave was 2026-06-01); its page names `gemini-3.6-flash`");
    expect(f.detail).toContain(`This is Google's Gemini deprecations page as this version of the check read it on ${TODAY}, the day of this run; this model's row was not read in this run (${NOT_SEEN}).`);
    expect(f.basis).toBe(`Google's Gemini deprecations page as read ${TODAY}: ${URL_OF[G]}`);
    // the title and the severity are a refused page's
    const refused = cardOf(readOf(pagesWith({ file: G, from: '# Gemini deprecations', to: '# Something else' }), rows), SHUT).findings.find((x) => x.title.includes(SHUT))!;
    expect([f.title, f.severity, f.confidence, f.basis]).toEqual([refused.title, refused.severity, refused.confidence, refused.basis]);
    for (const id of [SHUT, LISTED]) {
      const line = cardOf(withTable, id).findings.find((x) => x.title.includes(id))!;
      expect(`${line.title} ${line.detail} ${line.basis}`).toContain('not read in this run');
      expect(`${line.title} ${line.detail} ${line.basis}`).not.toMatch(JUDGED);
      expect(line.title).not.toContain('the page has changed');
    }
  });

  it('a listed model is named by the heading it stood under, and the card’s first line says the row was not read', () => {
    const { card, findings } = cardOf(withTable, LISTED);
    expect(findings.find((x) => x.title.includes(LISTED))!.title).toBe("On Google's own API, `gemini-3.6-flash` has no shutdown date announced: Google's Gemini deprecations page lists it under its heading “Gemini 3 models”");
    expect(card).toContain(`Its provider does not flag it. Its row was not read in this run, so that is as the page was read on ${TODAY}.`);
    expect(cardOf(withTable, LISTED, 'claude-opus-5-6').card).toContain(`No provider flags any of them. 1 row was not read in this run, so that is as the page was read on ${TODAY}.`);
    expect(cardOf(READ, LISTED).card).not.toContain('Its row was not read');
    expect(cardOf(READ, LISTED).findings[0]!.title).toContain('among its current models');
  });

  it('the lookup: the source line says it, with the ledger’s row', () => {
    const t = renderModelFacts(SHUT, { pages: withTable, today: TODAY });
    expect(t).toContain(`- source: ${URL_OF[G]} (read ${TODAY}, the day of this lookup; not read in this run (${NOT_SEEN})) — “\`gemini-2.0-flash\` | February 5, 2025 | June 1, 2026 | \`gemini-3.6-flash\`”`);
    expect(t).not.toMatch(JUDGED);
    expect(t).not.toContain('the page has changed');
  });

  it('an id the known tables do show is judged as on any other day: its row stands, or it has changed', () => {
    const moved = (id: string) => pagesWith(after(TOOLS), { file: G, from: '  * `gemini-mini-old`\n', to: `  * \`${id}\`\n` });
    const read = readOf(moved(SHUT), rows);
    expect(read.rows.get(SHUT)!.state).toBe('changed');
    expect(cardOf(read, SHUT).findings.find((x) => x.title.includes(SHUT))!.title.startsWith(`As read on ${TODAY} (the page has changed since): `)).toBe(true);
    // the same id in the unknown table alone does not make it shown
    expect(readOf(pagesWith(after(table('## Tools', HEADER, [`\`${SHUT}\``, 'a', 'b']))), rows).rows.get(SHUT)).toMatchObject({ state: 'unread', reason: NOT_SEEN });
  });

  it('a row on two pages: the page that was read and the row that was not are each named', () => {
    const r = row(TWO_PAGES);
    const dir = pagesWith(after(TOOLS), { file: C, from: '\n## ', to: `\n${r.alsoQuote}\n\n## ` });
    const read = readOf(dir, rows);
    expect(read.rows.get(TWO_PAGES)).toMatchObject({ state: 'unread', reason: NOT_SEEN, read: [{ url: r.alsoUrl, stands: true }] });
    const f = cardOf(read, TWO_PAGES).findings.find((x) => x.title.includes(TWO_PAGES))!;
    expect(f.detail).toContain(`still says this, and this model's row on Google's Gemini deprecations page was not read (${NOT_SEEN}); for that page, this is what this version of the check read on`);
    expect(renderModelFacts(TWO_PAGES, { pages: read, today: TODAY })).toContain(`UTC; its row on Google's Gemini deprecations page not read in this run (${NOT_SEEN}), as read ${r.readOn}`);
    // and where the other page was not read either
    rmSync(join(dir, C));
    const neither = cardOf(readOf(dir, rows), TWO_PAGES).findings.find((x) => x.title.includes(TWO_PAGES))!;
    expect(neither.detail).toContain(`this model's row on Google's Gemini deprecations page was not read in this run (${NOT_SEEN}), and Google's release notes page was not read (not in the pages directory).`);
  });

  it('OpenAI’s and Anthropic’s models the same', () => {
    const o = pagesWith({ file: O, from: '| Jan 1, 2025   | `gpt-old-a`               | `gpt-mini-b`       | Jan 1, 2024  |\n', to: '' });
    expect(readOf(o).rows.get('gpt-old-a')!.state).toBe('changed');
    const both = pagesWith({ file: O, from: '| Jan 1, 2025   | `gpt-old-a`               | `gpt-mini-b`       | Jan 1, 2024  |\n', to: '' }, { file: O, from: OPENAI_END, to: `${pipes(HEADER, ['`gpt-old-a`', 'a', 'b'])}${OPENAI_END}` });
    expect(readOf(both).rows.get('gpt-old-a')).toMatchObject({ state: 'unread', reason: NOT_SEEN });
    const a = pagesWith({ file: A, from: '| claude-mini-2     | Active        | N/A          | Not sooner than May 1, 2099    |\n', to: '' }, { file: A, from: ANTHROPIC_END, to: `${pipes(HEADER, ['claude-mini-2', 'a', 'b'])}${ANTHROPIC_END}` });
    expect(readOf(a).rows.get('claude-mini-2')).toMatchObject({ state: 'unread', reason: NOT_SEEN });
    expect(readOf(a).rows.get('claude-mini-1')!.state).toBe('confirmed');
  });

  it('fix pass 2: a model a known table shows, one of whose lines stands in a table that was not read, was not read in this run and has not changed', () => {
    const LINE = 'the model is in a table this version reads, and one of its lines stands in a table it does not';
    const history: Edit = { file: A, from: '| Retirement date | Deprecated model  |', to: '| Retired on      | Deprecated model  |' };
    // a second history table keeps its header, so the page is read; the first, with a changed one, holds claude-mini-1's second line
    const second: Edit = { file: A, from: '| June 1, 2026    | `claude-mini-1`   | `claude-mini-2`         |', to: `| June 1, 2026    | \`claude-mini-1\`   | \`claude-mini-2\`         |\n\n### Another${pipes(['Retirement date', 'Deprecated model', 'Recommended replacement'], ['May 1, 2020', '`claude-mini-0`', '`claude-mini-1`'])}` };
    expect(minRow('claude-mini-1').secondRow!.quote).toContain('June 1, 2026');
    const read = readOf(pagesWith(second, history));
    expect(pageOf(read, A)).toMatchObject({ ok: true, tables: [['Retired on', 'Deprecated model', 'Recommended replacement']] });
    expect(read.rows.get('claude-mini-1')).toEqual({ state: 'unread', reason: LINE, notRead: [{ url: URL_OF[A], reason: LINE }], read: [] });
    expect(readOf(pagesWith(second)).rows.get('claude-mini-1')!.state).toBe('confirmed');
    // the same line gone from the whole page is a change, as on any other day
    const gone = pagesWith(second, history, { file: A, from: '| June 1, 2026    | `claude-mini-1`   |', to: '| June 2, 2026    | `claude-mini-1`   |' });
    expect(readOf(gone).rows.get('claude-mini-1')!.state).toBe('changed');
    // an HTML table that holds the line, cell by cell, is a table it stands in too
    const inHtml = pagesWith(second, { file: A, from: '| Retirement date | Deprecated model  | Recommended replacement |\n| --------------- | ----------------- | ----------------------- |\n| June 1, 2026    | `claude-mini-1`   | `claude-mini-2`         |\n', to: html(['Retirement date', 'Deprecated model', 'Recommended replacement'], ['June 1, 2026', '`claude-mini-1`', '`claude-mini-2`']) });
    expect(readOf(inHtml).rows.get('claude-mini-1')).toMatchObject({ state: 'unread', reason: LINE });

    // the words, on a bundled model with two rows, in a record of such a read
    const id = 'claude-opus-4-5-20251101';
    const rec = { ...toRecord(READ), pages: READ.pages.map((p) => (p.url === URL_OF[A] && p.ok ? { ...p, tables: [HEADER] } : p)), lineNotReadRows: [id] };
    const pages = fromRecord(rec);
    expect(toRecord(pages).lineNotReadRows).toEqual([id]);
    const f = cardOf(pages, id).findings.find((x) => x.title.includes(id))!;
    expect(f.confidence).toBe('likely');
    expect(f.detail).toContain(`This is Anthropic's model deprecations page as this version of the check read it on ${TODAY}, the day of this run; one of this model's lines was not read in this run (${LINE}).`);
    const t = renderModelFacts(id, { pages, today: TODAY });
    expect(t).toContain(`(read ${TODAY}, the day of this lookup; one of its lines not read in this run (${LINE}))`);
    for (const out of [`${f.title} ${f.detail} ${f.basis}`, t]) {
      expect(out).not.toMatch(/no longer|has changed|in none of the tables/);
    }
    const active = 'claude-opus-5-6';
    expect(cardOf(fromRecord({ ...rec, lineNotReadRows: [active] }), active).card).toContain(`Its provider does not flag it. One of its lines was not read in this run, so that is as the page was read on ${TODAY}.`);
  });

  it.each([
    ['its date', 'January 22, 2027', 'January 5, 2027'],
    ['its status word', '| Deprecated |', '| Retired |'],
  ])('fix pass 3: a line that is nowhere on the page is a change, whatever else was not read: %s moved', (_what, from, to) => {
    const id = 'claude-opus-4-5-20251101';
    const r = row(id);
    const HEAD = '| Retirement date | Deprecated model | Recommended replacement |';
    /** The page with the bundled row's two lines, `first` for the first, its history table's header changed. */
    const page = (first: string) =>
      pagesWith(
        { file: A, from: '| claude-mini-2     | Active', to: `${first}\n| claude-mini-2     | Active` },
        { file: A, from: ANTHROPIC_END, to: `${ANTHROPIC_END}\n\n### ${r.secondRow!.heading}\n\n${HEAD.replace('Retirement date', 'Retired on')}\n| --- | --- | --- |\n${r.secondRow!.quote}\n` },
      );
    const asRead = readOf(page(r.quote), [r]);
    expect(asRead.rows.get(id)!.state).toBe('unread');
    const first = r.quote.replace(from, to);
    expect(first).not.toBe(r.quote);
    const read = readOf(page(first), [r]);
    expect(pageOf(read, A)).toMatchObject({ ok: true, tables: [['Retired on', 'Deprecated model', 'Recommended replacement']] });
    const st = read.rows.get(id)!;
    expect(st.state).toBe('changed');
    // the line that stands in the unread table is not among those that are gone
    expect(st.state === 'changed' && st.gone.map((g) => g.what)).toEqual(['quote']);
    const f = cardOf(read, id).findings.find((x) => x.title.includes(id))!;
    expect(f.title.startsWith(`As read on ${r.readOn} (the page has changed since): `)).toBe(true);
    expect(f.detail).toContain(`Read the page before acting on the date: ${URL_OF[A]}.`);
    expect(renderModelFacts(id, { pages: read, today: TODAY })).toContain('the page has changed since — it no longer carries this line as it was read, so read the page before acting on the date');
  });

  it('fix pass 2: the same on Google’s page, where the line stands in a table with another header', () => {
    const r = minRow('gemini-mini-c');
    expect(r.secondRow!.heading).toBe('Live 9 models');
    const cells = ['`gemini-mini-c`', 'April 1, 2026', 'No shutdown date announced', '`gemini-mini-b`'];
    const dir = pagesWith(after(table('## Tools', [...HEADER, 'Note'], cells)), { file: G, from: '  * `gemini-mini-c`\n  * April 1, 2026', to: '  * `gemini-mini-z`\n  * April 1, 2026' });
    expect(readOf(dir).rows.get('gemini-mini-c')).toMatchObject({ state: 'unread', reason: 'the model is in a table this version reads, and one of its lines stands in a table it does not' });
  });

  it('a row matched by a display name is shown by the snapshots its cell names', () => {
    const r = MIN_ROWS.find((x) => x.matchedBy === 'display-name')!;
    const extra: Edit = { file: O, from: OPENAI_END, to: `${pipes(HEADER, ['a', 'b', 'c'])}${OPENAI_END}` };
    const cell = r.quote.split('|')[2]!.trim();
    expect(cell).toContain('(`');
    expect(readOf(pagesWith(extra, { file: O, from: `${cell} | Deprecated`, to: `${cell} | Legacy` })).rows.get(r.id)!.state).toBe('changed');
    expect(readOf(pagesWith(extra, { file: O, from: `${cell} | Deprecated`, to: '`gpt-other` | Deprecated' })).rows.get(r.id)).toMatchObject({ state: 'unread', reason: NOT_SEEN });
  });

  it('the footer counts the lines that rest on a page that did not answer, and not these', () => {
    const o = row('gpt-4o-mini');
    const read = readOf(pagesWith(after(TOOLS)), [row(SHUT), o]);
    const pages = read.pages.map((p) => (p.url === URL_OF[O] ? { url: p.url, file: p.file, ok: false as const, reason: 'HTTP 503' } : p.ok ? p : { url: p.url, file: p.file, ok: true as const, at: `${TODAY}T00:00:00Z` }));
    const part = fromRecord({ how: 'record', pages, changedRows: [], changedDefinitions: [], notSeenRows: [SHUT] });
    expect(cardOf(part, SHUT).card).toContain('1 did not answer; no line on this card rests on it.');
    expect(cardOf(part, SHUT, o.id).card).toContain('1 did not answer; its line says so.');
  });

  it('kept in a record and read back', () => {
    const rec = toRecord(withTable);
    expect(rec.notSeenRows).toEqual([SHUT, LISTED, TWO_PAGES].filter((id) => withTable.rows.get(id)!.state === 'unread'));
    expect(fromRecord(JSON.parse(JSON.stringify(rec)), { rows, definitions: [], urls: REQUEST_URLS }).rows.get(SHUT)).toEqual(withTable.rows.get(SHUT));
    expect(toRecord(READ)).not.toHaveProperty('notSeenRows');
  });
});

describe('R4 — every other refusal stands', () => {
  const refused = (dir: string, says?: string, file: keyof typeof URL_OF = G) => {
    const p = pageOf(readOf(dir), file);
    expect(p).toMatchObject({ ok: false, reason: NOT_THE_PAGE });
    if (says) expect((p as { missing: string[] }).missing.join('\n')).toContain(says);
  };

  it('a page whose title changed, with the table and without it', () => {
    const title: Edit = { file: G, from: '# Gemini deprecations', to: '# Gemini lifecycles' };
    refused(pagesWith(title), 'the title "Gemini deprecations"');
    refused(pagesWith(title, after(TOOLS)), 'the title "Gemini deprecations"');
  });

  it('a known table with a changed header: one of the tables of models, whatever the change', () => {
    const head = '  * Model\n  * Release date\n  * Shutdown date\n  * Recommended replacement\n';
    const at = '## Live 9 models  {% id="live-9-models" %}\n\n{% table %}\n';
    for (const h of [
      ['Model', 'Release date', 'Retirement date', 'Recommended replacement'],
      ['Model', 'Shutdown date', 'Release date', 'Recommended replacement'],
      ['Model', 'Release date', 'Shutdown date'],
      ['Model name', 'Release date', 'Shutdown date', 'Recommended replacement'],
      ['Name', 'Launched', 'Ends', 'Use instead'],
    ])
      refused(pagesWith({ file: G, from: at + head, to: at + h.map((c) => `  * ${c}\n`).join('') }), h.map((c) => `"${c}"`).join(', '));
    // by its header alone, where it stands beside a known table under the same heading, or under a new one
    const near = table('## Elsewhere', ['Model', 'Release date', 'Retirement date', 'Recommended replacement'], ['`x-1`', 'a', 'b', 'c']);
    refused(pagesWith(after(near)), '"Retirement date"');
    // a table of another kind of thing in the same columns is a new table, and is read past
    expect(pageOf(readOf(pagesWith(after(table('## Tools', ['Tool', 'Release date', 'Shutdown date', 'Recommended replacement'], ['`x-1`', 'a', 'b', 'c'])))), G).ok).toBe(true);
    expect(pageOf(readOf(pagesWith(after(table('## Tools', ['Model', 'What changes', 'When'], ['`x-1`', 'a', 'b'])))), G).ok).toBe(true);
  });

  it('fix pass 1: Google’s table of features and fields with a changed header does not refuse the page: it names no model, so it is a table not read', () => {
    const fields = (h: string[]) => after(table('### Deprecated features and fields', h, ['`Agent.x`', 'a', 'b', 'c']));
    const known = readOf(pagesWith(fields(FIELD_HEADER)));
    expect(pageOf(known, G)).not.toHaveProperty('tables');
    for (const h of [['Feature', ...FIELD_HEADER.slice(1)], [...FIELD_HEADER.slice(0, 2), 'Shutdown date', 'Recommended replacement'], [...FIELD_HEADER, 'Notes'], FIELD_HEADER.slice(0, 3)]) {
      const dir = pagesWith(fields(h));
      const read = readOf(dir, [...MIN_ROWS, row('gemini-2.0-flash')]);
      expect(pageOf(read, G), h.join()).toMatchObject({ ok: true, tables: [h] });
      expect(read.rows.get('gemini-mini-a')!.state).toBe('confirmed');
      const t = renderModelFacts('gemini-2.0-flash', { pages: read, today: TODAY });
      expect(count(t, SAID(h.join(' | ')))).toBe(1);
      expect(t).not.toContain('Agent.x');
      expect(read.rows.get('gemini-2.0-flash')).toMatchObject({ state: 'unread', reason: NOT_SEEN });
      // R5: the generator still stops on it
      expect(check.pageShapeMisses(G, textOf(dir, G))).toEqual([`a table header in the known columns (found ${h.map((c) => `"${c}"`).join(', ')})`]);
    }
  });

  it('a known table with a changed header, on OpenAI’s and Anthropic’s pages', () => {
    refused(pagesWith({ file: O, from: '| Shutdown date    | Affected model |', to: '| Ends             | Affected model |' }), 'a table under "## Upcoming deprecations"', O);
    refused(pagesWith({ file: A, from: '| Current state |', to: '| State         |' }), 'a table under "## Model status"', A);
    refused(pagesWith({ file: A, from: '| Deprecated model  |', to: '| Model             |' }), 'a table under "## Deprecation history"', A);
  });

  it('a field header inside a table of models', () => {
    const inside: Edit = { file: G, from: '  * `gemini-mini-old`\n', to: `${FIELD_HEADER.map((c) => `  * ${c}`).join('\n')}\n\n  ---\n\n  * \`gemini-mini-old\`\n` };
    refused(pagesWith(inside), '"Feature or field"');
    refused(pagesWith(inside, after(TOOLS)), '"Feature or field"');
  });

  it('a row a known table cannot parse', () => {
    refused(pagesWith({ file: G, from: '  * `gemini-mini-old`\n', to: '  * Session replay\n' }, after(TOOLS)), '"Session replay"');
    refused(pagesWith({ file: O, from: '| `gpt-mini-a`   | Deprecated |', to: '| `gpt-mini-a`   | — |' }), 'a "Status" word', O);
  });

  it('a page that answers with another status than 200, or holds no table it knows', async () => {
    const fetchImpl = (async () => new Response(readFileSync(join(MIN, G), 'utf8'), { status: 503 })) as unknown as typeof fetch;
    const read = await readPagesFromNetwork({ fetchImpl, ledger: { rows: MIN_ROWS, definitions: [], urls: [URL_OF[G]] } });
    expect(read.pages[0]).toMatchObject({ ok: false, reason: 'HTTP 503' });
    const d = pagesWith();
    writeFileSync(join(d, G), `# Gemini deprecations\n${TOOLS}\n### Deprecated models\n`);
    refused(d, 'a table whose header row is "Model"');
  });
});

describe('R5 — the generator, the drift script and the sweeps still stop, with the header printed', () => {
  const says = 'a table header in the known columns (found "Tool", "Sunset date", "What to use")';
  const cases: [string, Edit][] = [
    [G, after(TOOLS)],
    [O, { file: O, from: OPENAI_END, to: `${pipes(HEADER, ['`t`', 'a', 'b'])}${OPENAI_END}` }],
    [A, { file: A, from: ANTHROPIC_END, to: `${pipes(HEADER, ['`t`', 'a', 'b'])}${ANTHROPIC_END}` }],
  ];

  it('on each of the three pages', async () => {
    // @ts-expect-error — a plain .mjs without declarations
    const { sweep, exitCode } = await import('../scripts/table-sweep.mjs');
    for (const [file, edit] of cases) {
      const dir = pagesWith(edit);
      expect(check.pageShapeMisses(file, textOf(dir, file))).toEqual([says]);
      const out = join(dir, 'ledger.ts');
      const g = script('build-ledger.mjs', '--pages', dir, '--out', out);
      expect([g.status, existsSync(out)]).toEqual([1, false]);
      expect(g.stderr).toContain(`${file} is not the page this version reads — it lacks ${says}`);
      const d = script('ledger-drift.mjs', '--pages', dir, '--ledger', MIN_LEDGER);
      expect(d.status).toBe(2);
      expect(d.stdout).toContain(`which is not the page this version reads (it lacks ${says})`);
      const s = sweep(dir, { runCheck, pages: readOf(dir) });
      expect(exitCode(s)).toBe(2);
      expect(s.stops).toEqual([`${file} is not the page this version reads — it lacks ${says}`]);
      const w = script('page-word-sweep.mjs', '--pages', dir, '--ledger', MIN_LEDGER);
      expect(w.stdout + w.stderr).toContain(says);
    }
  });

  it('on the made-up pages as they are, none stops', () => {
    expect(script('ledger-drift.mjs', '--pages', MIN, '--ledger', MIN_LEDGER).stdout).toContain('0 rows moved');
    for (const f of [A, O, G]) expect(check.tablesNotRead(f, textOf(MIN, f))).toEqual([]);
  });
});
