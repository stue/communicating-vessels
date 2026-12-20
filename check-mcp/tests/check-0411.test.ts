/**
 * The check 0.4.11 (filing 2026-12-11, the ledger read again from the pages): R2 a replacement cell that says requests are not
 * rerouted is not a route, read by one function (src/ledger-check.mjs googleRoute) that the generator's row reader and
 * googleNotices both call; R3 a callout that gives the shutdown date of a row with no route is that row's notice; R4 such a
 * row carries the callout as `notice` and its date as `shutdown`, and the card says no word of routing of its own; R5, R6
 * OpenAI's sentences on fine-tunes as the page writes them on 2026-12-11.
 * No test here makes a network request: the pages are the read record of this release (tests/helpers/read.ts), the page's
 * own lines quoted below (Google's deprecations page as read 2026-12-11T07:08:26Z, sha256 6c65cb95…, as htmlToText gives
 * it), or the made-up page set in tests/fixtures/pages-min/ copied and edited in a scratch folder.
 */
import { describe, it, expect, afterAll } from 'vitest';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runCheck, type Finding } from '../src/engine.js';
import { ExtractSchema, type Extract } from '../src/extract.js';
import { LEDGER, LEDGER_DEFINITIONS } from '../src/lifecycle-ledger.js';
import { renderModelFacts } from '../src/model-facts.js';
import * as check from '../src/ledger-check.mjs';
import { noRequestRead, readPagesFromDir, type PageRead } from '../src/pages.js';
import { READ } from './helpers/read.js';
import { withRows } from './helpers/rows-1211.js';
import type { LedgerRow } from '../src/lifecycle-types.js';

const PKG = join(dirname(fileURLToPath(import.meta.url)), '..');
const MIN = join(PKG, 'tests/fixtures/pages-min');
const GEN = join(PKG, 'scripts/build-ledger.mjs');
const ROOT = mkdtempSync(join(tmpdir(), 'check-0411-'));
afterAll(() => rmSync(ROOT, { recursive: true, force: true }));

const TODAY = '2026-12-11';
const one = (model: string): Extract =>
  ExtractSchema.parse({ project: { name: 't' }, callSites: [], models: [{ model, where: 'src/x.py:1', platform: 'provider-api', context: 'runs' }] });
const about = (fs: Finding[], id: string) => fs.filter((f) => f.title.includes(`\`${id}\``));
const lineOf = (id: string) => about(runCheck(one(id), { pages: READ, today: TODAY }).findings, id)[0]!;
const row = (id: string) => LEDGER.find((r) => r.id === id)! as LedgerRow & { notice?: string };

/** A scratch copy of the made-up page set, with edits applied (each must apply). */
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
  let rows: (LedgerRow & { notice?: string })[] = [];
  try {
    rows = JSON.parse(/export const LEDGER: readonly LedgerRow\[\] = (\[[\s\S]*?\n\]);/.exec(readFileSync(out, 'utf8'))![1]!);
  } catch {
    /* no ledger written */
  }
  return { code: r.status, err: r.stderr, out: r.stdout, rows, written: existsSync(out) };
}
/** A section placed on the made-up Google page, before its "## Live 9 models". */
const withSection = (section: string) => ({ file: 'google-deprecations.html', from: '## Live 9 models', to: `${section}\n## Live 9 models` });

// ── the page's own lines, read 2026-12-11 ────────────────────────────────
/** The seven replacement cells of the page that say requests route to a named model: [row id, cell, target]. */
const ROUTED: [string, string, string][] = [
  ['gemini-4-argon', '`gemini-4-carbon` (`gemini-4-argon` is deprecated. Effective December 15, 2026, API requests will automatically route to `gemini-4-carbon`. Consider `gemini-4-neon` for faster responses.)', 'gemini-4-carbon'],
  ['gemini-3.7-flash', '`gemini-3.8-flash` (`gemini-3.7-flash` is no longer available in Google AI Studio; the endpoint is not shutting down and automatically routes API requests to `gemini-3.8-flash`)', 'gemini-3.8-flash'],
  ['gemini-3.5-flash', '`gemini-3.6-flash` (`gemini-3.5-flash` is no longer available in Google AI Studio; the endpoint is not shutting down and automatically routes API requests to `gemini-3.6-flash`)', 'gemini-3.6-flash'],
  ['gemini-2.5-pro', '`gemini-3.8-flash` (`gemini-2.5-pro` is deprecated and is no longer available in Google AI Studio. Effective December 1, 2026, the endpoint automatically routes API requests to `gemini-3.8-flash`.)', 'gemini-3.8-flash'],
  ['gemini-2.5-flash', '`gemini-3.5-flash-lite` (`gemini-2.5-flash` is deprecated and is no longer available in Google AI Studio. Effective December 1, 2026, the endpoint automatically routes API requests to `gemini-3.5-flash-lite`.)', 'gemini-3.5-flash-lite'],
  ['gemini-embedding-2-preview', '`gemini-embedding-2` (effective November 6, 2026, API requests to `gemini-embedding-2-preview` route to `gemini-embedding-2`)', 'gemini-embedding-2'],
  ['gemini-omni-1.1-flash', '`gemini-omni-1.2-flash` (`gemini-omni-1.1-flash` is no longer available in Google AI Studio. Effective December 10, 2026, API requests to `gemini-omni-1.1-flash` route to `gemini-omni-1.2-flash`.)', 'gemini-omni-1.2-flash'],
];
/** The replacement cell of `lyria-realtime-exp`, markup kept. */
const LYRIA_CELL =
  'None (`lyria-realtime-exp` and the Live Music API `BidiGenerateMusic` endpoint will shut down on December 15, 2026, with no automatic rerouting. For non-real-time music generation, see [`lyria-3.5`](/docs/models/lyria-3.5) and [`lyria-3-clip-preview`](/docs/models/lyria-3-clip-preview).)';
/** Google's "## Lyria models" section as the page read 2026-12-11 writes it (htmlToText's form, markup kept). */
const LYRIA_SECTION = `## Lyria models  {% id="lyria-models" %}
{% table %}
* Model
* Release date
* Shutdown date
* Recommended replacement
---
* \`lyria-3.5\`
* September 3, 2026
* No shutdown date announced
*
{% /table %}
### Preview models  {% id="lyria-preview-models" %}
{% callout type="caution" %}
\`lyria-realtime-exp\` is deprecated and will shut down on December 15, 2026.
Starting on that date, it will no longer be available in the Gemini API or
Google AI Studio. API requests won't automatically reroute. Live Music sessions
will fail with WebSocket close errors, and REST calls to \`lyria-realtime-exp\`
will return HTTP \`4xx\` errors.
\`lyria-realtime-exp\` is the only model on the
[Live Music API](/api-reference/live-music) (\`BidiGenerateMusic\` endpoint).
Real-time streaming music generation and the Google GenAI SDK
\`live.music.connect\` methods will retire on the same date.
Remove or disable Live Music API and \`live.music.connect\` calls before December
15, 2026. For non-real-time music generation, use the
[\`lyria-3.5\`](/docs/models/lyria-3.5) or
[\`lyria-3-clip-preview\`](/docs/models/lyria-3-clip-preview) models. See
[Generate music with Lyria 3.5](/docs/music-generation).
{% /callout %}
{% table %}
* Model
* Release date
* Shutdown date
* Recommended replacement
---
* \`lyria-3-clip-preview\`
* March 25, 2026
* No shutdown date announced
*
---
* \`lyria-3-pro-preview\`
* March 25, 2026
* No shutdown date announced
* \`lyria-3.5\`
---
* \`lyria-realtime-exp\`
* May 20, 2025
* December 15, 2026
* ${LYRIA_CELL}
{% /table %}
`;
/** The callout, as googleNotices keeps it (whitespace flattened, links reduced to their text). */
const LYRIA_NOTICE =
  "`lyria-realtime-exp` is deprecated and will shut down on December 15, 2026. Starting on that date, it will no longer be available in the Gemini API or Google AI Studio. API requests won't automatically reroute. Live Music sessions will fail with WebSocket close errors, and REST calls to `lyria-realtime-exp` will return HTTP `4xx` errors. `lyria-realtime-exp` is the only model on the Live Music API (`BidiGenerateMusic` endpoint). Real-time streaming music generation and the Google GenAI SDK `live.music.connect` methods will retire on the same date. Remove or disable Live Music API and `live.music.connect` calls before December 15, 2026. For non-real-time music generation, use the `lyria-3.5` or `lyria-3-clip-preview` models. See Generate music with Lyria 3.5.";

/** A made-up section with one row whose cell says None and one callout above it (R3's stops). */
const NO_ROUTE_SECTION = (callout: string, cell = 'None (requests will fail)') => `## Lyria 9 models  {% id="lyria-9-models" %}

{% callout type="caution" %}
${callout}
{% /callout %}

{% table %}
  * Model
  * Release date
  * Shutdown date
  * Recommended replacement

  ---

  * \`lyria-mini-a\`
  * May 1, 2025
  * December 15, 2026
  * ${cell}
{% /table %}
`;
/** A made-up section with one row whose replacement cell is the one given, and no callout (R2's generator tests). */
const CELL_SECTION = (cell: string) => `## Gemini 8 models  {% id="gemini-8-models" %}

{% table %}
  * Model
  * Release date
  * Shutdown date
  * Recommended replacement

  ---

  * \`gemini-eight-a\`
  * May 1, 2026
  * December 15, 2026
  * ${cell}
{% /table %}
`;

// ── R2 — the route reading (V10) ─────────────────────────────────────────
describe('R2 — a cell that says requests are not rerouted is not a route; one function reads every cell', () => {
  it('(a) the seven routed cells of the page read 2026-12-11 keep their targets, in the function and in the bundled ledger', () => {
    for (const [id, cell, to] of ROUTED) {
      expect(check.googleRoute(cell, id), id).toEqual({ to });
      expect(row(id).routesTo, id).toBe(to);
    }
  });

  it('(b) the cell of `lyria-realtime-exp` ("with no automatic rerouting") is no route, and its row routes nowhere', () => {
    expect(check.googleRoute(LYRIA_CELL, 'lyria-realtime-exp')).toEqual({});
    expect(row('lyria-realtime-exp').routesTo).toBeUndefined();
    expect(LEDGER.filter((r) => r.routesTo !== undefined && r.routesTo === r.id)).toEqual([]);
  });

  it('(c) a made-up cell "requests are not rerouted; see `x-1`" is no route', () => {
    expect(check.googleRoute('None (requests are not rerouted; see `x-1`)', 'x-0')).toEqual({});
    for (const words of ['no rerouting', 'will not reroute', 'does not route', 'won’t automatically reroute'])
      expect(check.googleRoute(`None (requests: ${words}; see \`x-1\`)`, 'x-0'), words).toEqual({});
  });

  it('(d) a made-up cell that holds "rout" in neither read form stops the generator with its row printed', () => {
    const cell = '`gemini-eight-b` (routing for this model is under review)';
    expect(check.googleRoute(cell, 'gemini-eight-a').odd).toBeDefined();
    const g = gen(pagesWith(withSection(CELL_SECTION(cell))));
    expect(g.code).toBe(1);
    expect(g.written).toBe(false);
    expect(g.err).toContain('the replacement cell of `gemini-eight-a` under "Gemini 8 models"');
    expect(g.err).toContain(`  row: \`gemini-eight-a\` | May 1, 2026 | December 15, 2026 | ${cell}`);
  });

  it('(e) the cell of `gemini-3.7-flash` ("the endpoint is not shutting down and automatically routes API requests to …") still routes', () => {
    const [id, cell] = ROUTED.find(([i]) => i === 'gemini-3.7-flash')!;
    expect(check.googleRoute(cell, id)).toEqual({ to: 'gemini-3.8-flash' });
  });

  it('a target that is the row’s own id is refused, and stops the generator', () => {
    const cell = '`gemini-eight-a` (API requests to `gemini-eight-a` route to `gemini-eight-b`)';
    expect(check.googleRoute(cell, 'gemini-eight-a').odd).toContain("the row's own id");
    const g = gen(pagesWith(withSection(CELL_SECTION(cell))));
    expect(g.code).toBe(1);
    expect(g.err).toContain("names the row's own id `gemini-eight-a` as its route target");
  });
});

// ── R3 — the notice of a row with no route (V11) ─────────────────────────
describe('R3 — a callout that gives the shutdown date of a row with no route is that row’s notice', () => {
  it('(a) on the page read 2026-12-11 the Lyria callout is the notice of `lyria-realtime-exp` and of no other row', () => {
    const r = check.googleNotices(check.pageTextOf('google-deprecations.html', LYRIA_SECTION));
    expect(r.stops).toEqual([]);
    expect(r.notices).toEqual([{ id: 'lyria-realtime-exp', section: 'Lyria models › Preview models', notice: LYRIA_NOTICE, dated: true }]);
    // noted, never stopping: the row it names without a date, the tokens with no row on the page, the id with a row elsewhere
    expect(r.notes.join('\n')).toContain('also named by the notice under "## Lyria models › Preview models": `lyria-3-clip-preview`');
    for (const t of ['4xx', 'BidiGenerateMusic', 'live.music.connect']) expect(r.notes.join('\n')).toContain(`names \`${t}\`, which has no row on any table of the page; not read as an id`);
    expect(r.notes.join('\n')).toContain('names `lyria-3.5`, which has a row elsewhere on the page; read as named beside the row');
    // the bundled ledger: 0.4.12, read 2026-12-15, the callout is no longer on the page and the row stands under "Deprecated
    // models" (until 0.4.12 the row carried LYRIA_NOTICE, and was the only row without a route that carried a notice)
    expect(row('lyria-realtime-exp').notice).toBeUndefined();
    expect(LEDGER.filter((x) => (x as { notice?: string }).notice !== undefined && !x.routesTo).map((x) => x.id)).toEqual([]);
    expect(row('lyria-3-clip-preview').notice).toBeUndefined();
  });

  it('(a) the generator writes it onto the row on a made-up page that carries the section', () => {
    const g = gen(pagesWith(withSection(LYRIA_SECTION)));
    expect(g.code, g.err).toBe(0);
    expect(g.rows.filter((x) => x.notice !== undefined).map((x) => x.id)).toEqual(['lyria-realtime-exp']);
    expect(g.out).toContain('note: google: 1 notice(s) giving the shutdown date of a row with no route: lyria-realtime-exp');
  });

  it('(b) a made-up callout that names a row with no route and does not give that row’s date stops the generator', () => {
    const g = gen(pagesWith(withSection(NO_ROUTE_SECTION('`lyria-mini-a` is deprecated. Remove your calls to it.'))));
    expect(g.code).toBe(1);
    expect(g.written).toBe(false);
    expect(g.err).toContain('names `lyria-mini-a`, a row whose requests do not route, and gives the date of none of them with its id in one sentence');
  });

  it('(c) a made-up callout that holds the id and the row’s date in two different sentences stops it', () => {
    expect(check.noticeDates('`lyria-mini-a` is deprecated. It will shut down on December 15, 2026.', { id: 'lyria-mini-a', dateText: 'December 15, 2026' })).toBe(false);
    expect(check.noticeDates('`lyria-mini-a` is deprecated and will shut down on December 15, 2026.', { id: 'lyria-mini-a', dateText: 'December 15, 2026' })).toBe(true);
    const g = gen(pagesWith(withSection(NO_ROUTE_SECTION('`lyria-mini-a` is deprecated. It will shut down on December 15, 2026.'))));
    expect(g.code).toBe(1);
    expect(g.written).toBe(false);
    expect(g.err).toContain('gives the date of none of them with its id in one sentence');
    // the same callout with the id and the date in one sentence is the row's notice
    const ok = gen(pagesWith(withSection(NO_ROUTE_SECTION('`lyria-mini-a` is deprecated and will shut down on December 15, 2026.'))));
    expect(ok.code, ok.err).toBe(0);
    expect(ok.rows.find((x) => x.id === 'lyria-mini-a')).toMatchObject({ notice: '`lyria-mini-a` is deprecated and will shut down on December 15, 2026.', shutdown: '2026-12-15' });
  });

  it('(d) the three notices the ledger holds are byte for byte the page’s (sha256 of each, as read 2026-12-20)', () => {
    // 0.4.13: all three moved on the page read 2026-12-20 (until 0.4.13: 987c6b60…, 760d874a…, 779d898f…, as on main d75165e)
    const sha = (s: string | undefined) => createHash('sha256').update(s ?? '').digest('hex');
    expect(sha(row('gemini-4-argon').notice)).toBe('d6b4c664cf56a7cb27e1c38913c524384e151bcea6ed049ddeffe1b98522adaa');
    expect(sha(row('gemini-2.5-pro').notice)).toBe('a402cc7a56c5eba08dfafb5c7f66a6e772fbe7e93627d18b0731c38a70afb901');
    expect(sha(row('gemini-2.5-flash').notice)).toBe('367782a9f06e0d8605ce12f4217004b0ff3cff3fcd151abd6f01ef3e17dee1fb');
  });
});

// ── R4 — what the row holds, and what the card says of it ────────────────
describe('R4 — a row with a dated notice: the date is a date, the notice is quoted, no word of routing is the check’s', () => {
  it('the row: `notice` whole, `shutdown` (not `shutdownFloor`), no `routesTo`, the replacement the page’s words', () =>
    // 0.4.12: the row as read 2026-12-11 (tests/helpers/rows-1211.ts); the ledger read 2026-12-15 has no dated notice
    withRows(['lyria-realtime-exp'], () => {
      const r = row('lyria-realtime-exp');
      expect(r).toMatchObject({ word: 'deprecated', shutdown: '2026-12-15', dateText: 'December 15, 2026', replacement: 'None', replacementForm: 'text' });
      expect(r.shutdownFloor).toBeUndefined();
      expect(r.routesTo).toBeUndefined();
    }));

  it('the card: the date as a date, the notice above the row, “None” in the page’s words, and no sentence of the check’s own about routing', () =>
    // 0.4.12: the row as read 2026-12-11 (tests/helpers/rows-1211.ts); the ledger read 2026-12-15 has no dated notice
    withRows(['lyria-realtime-exp'], () => {
      const f = lineOf('lyria-realtime-exp');
      expect(f.title).toBe("On Google's own API, `lyria-realtime-exp` is deprecated and shuts down on 2026-12-15; for its replacement the page says “None”");
      expect(f.detail.startsWith(`The page's notice above the row: “${LYRIA_NOTICE}”`)).toBe(true);
      expect(f.detail).toContain(`The page's line: “${row('lyria-realtime-exp').quote.replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')}”.`);
      // what the check says in its own words, the page's quotes taken out
      const own = f.detail.replace(/“[^”]*”/g, '');
      expect(own).not.toMatch(/rout/i);
      expect(f.title).not.toMatch(/rout|lyria-3\.5|lyria-3-clip-preview/);
    }));

  it('--model-facts: the date, never "not before"; the notice; no "requests routed to"; no replacement id; no "the page has changed since"', () =>
    // 0.4.12: the row as read 2026-12-11 (tests/helpers/rows-1211.ts); the ledger read 2026-12-15 has no dated notice
    withRows(['lyria-realtime-exp'], () => {
      const out = renderModelFacts('lyria-realtime-exp', { pages: READ, today: TODAY });
      expect(out).toContain("- Google's word: **deprecated** (shutdown / discontinuation date 2026-12-15) · replacement, in the page’s words: “None”");
      expect(out).toContain(`the page's notice above the row: “${LYRIA_NOTICE}”`);
      for (const not of ['not before', 'earliest', 'requests routed to', 'replacement the page names', 'the page has changed since']) expect(out, not).not.toContain(not);
    }));
});

// ── R5, R6 — OpenAI's sentences on fine-tunes, as the page writes them on 2026-12-11 ──
describe('R5, R6 — the fine-tune sentences as the page writes them on 2026-12-11', () => {
  const def = (word: string) => LEDGER_DEFINITIONS.find((d) => d.provider === 'openai' && d.word === word)!.quote;

  it('R5: the three sentences whose link moved carry the page’s address (".md#"); the note still ties its rows by its anchor', () => {
    for (const w of ['fine-tunes of the October 2026 shutdown', 'fine-tuning training on babbage-002 and davinci-002', 'the legacy fine-tunes endpoint'])
      expect(def(w), w).toContain('https://developers.openai.com/api/docs/deprecations.md#');
    expect(check.fineTuneNoteTie(def('fine-tunes of the October 2026 shutdown'))).toEqual({ notice: '2026-04-22', month: '2026-10' });
    expect(LEDGER.filter((r) => check.fineTuneNoteTies(def('fine-tunes of the October 2026 shutdown'), r))).toHaveLength(24);
  });

  it('R6: "existing fine-tuned models" quotes the page’s present sentence', () => {
    // 0.4.13 (R2): as the page writes it read 2026-12-20, links kept; it names no API any more (until 0.4.13: "You can continue to use
    // each model ID for inference through the Chat Completions and Responses APIs until its base model shuts down.")
    expect(def('existing fine-tuned models')).toBe(
      'You can still [list the models your project can access](https://developers.openai.com/api/reference/resources/models/methods/list) and [use each fine-tuned model for inference](https://developers.openai.com/api/docs/guides/supervised-fine-tuning.md#try-using-your-fine-tuned-model) until its base model shuts down.',
    );
  });

  it('the card for a fine-tune of a tied base quotes the note again (V6), on a page that writes the sentences as the page of 2026-12-11 does', () => {
    // the made-up OpenAI page carries the four sentences as the page read 2026-12-11 writes them (R6: it moved with them)
    const pages = readPagesFromDir(MIN);
    for (const w of ['fine-tunes of the October 2026 shutdown', 'existing fine-tuned models', 'fine-tuning training on babbage-002 and davinci-002', 'the legacy fine-tunes endpoint'])
      expect(pages.definitions.get(`openai|${w}`)?.state, w).toBe('confirmed');
    for (const p of [READ, pages]) {
      const out = renderModelFacts('ft:gpt-4-0613:acme::abc123', { pages: p, today: TODAY });
      expect(out).toContain(
        "OpenAI's deprecations page: “Fine-tuned versions of the legacy GPT models shut down in October 2026 followed the same shutdown schedule as their underlying base models.”",
      );
      expect(out).not.toContain('is not on it as read in this run');
    }
  });
});

describe('Amendment A, ruling 2 — a date that is the day the page was read is not before the read', () => {
  // gpt-5's row: OpenAI's upcoming table, word Deprecated, date Dec 11, 2026, the page read 2026-12-11 (its readOn)
  const offline = noRequestRead();
  const titleOf = (id: string, pages: PageRead, today: string) => about(runCheck(one(id), { pages, today }).findings, id)[0]!.title;
  it('the row dated the read day, run on that day, says the date and neither "before this read" nor "was shut down"', () =>
    // 0.4.12: gpt-5 as read 2026-12-11 (tests/helpers/rows-1211.ts); read 2026-12-15 it is under "Past deprecations"
    withRows(['gpt-5'], () => {
      expect(row('gpt-5').readOn).toBe('2026-12-11');
      expect(row('gpt-5').shutdown).toBe('2026-12-11');
      for (const pages of [READ, offline]) {
        const t = titleOf('gpt-5', pages, '2026-12-11');
        expect(t).toBe("On OpenAI's own API, `gpt-5` is deprecated and shuts down on 2026-12-11; its page names `gpt-6.2-sol`");
        expect(t).not.toContain('before this read');
        expect(t).not.toContain('was shut down');
      }
    }));
  it('the same row run a day later says the date with its distance, and still not "was shut down"', () =>
    // 0.4.12: gpt-5 as read 2026-12-11 (tests/helpers/rows-1211.ts); read 2026-12-15 it is under "Past deprecations"
    withRows(['gpt-5'], () => {
      for (const pages of [READ, offline]) {
        const t = titleOf('gpt-5', pages, '2026-12-12');
        expect(t).toBe(
          "On OpenAI's own API, `gpt-5` is deprecated, and its page gives a shutdown date of 2026-12-11, a date 1 day before this run; its page names `gpt-6.2-sol`",
        );
        expect(t).not.toContain('before this read');
        expect(t).not.toContain('was shut down');
      }
    }));
  it('a row dated the day before the read day says what it said on main: the date, before this read', () =>
    // 0.4.12: gpt-5 as read 2026-12-11 (tests/helpers/rows-1211.ts); read 2026-12-15 it is under "Past deprecations"
    withRows(['gpt-5'], () => {
      const r = row('gpt-5');
      const kept = r.shutdown;
      r.shutdown = '2026-12-10';
      try {
        for (const today of ['2026-12-11', '2026-12-12'])
          expect(titleOf('gpt-5', READ, today)).toBe(
            "On OpenAI's own API, `gpt-5` is deprecated, with a shutdown date of 2026-12-10, before this read; its page names `gpt-6.2-sol`",
          );
      } finally {
        r.shutdown = kept;
      }
    }));
});
