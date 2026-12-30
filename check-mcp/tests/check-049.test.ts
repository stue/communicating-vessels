/**
 * The check 0.4.9 (filing 2026-12-03, row 11): the ledger re-read after the pages moved on 1 December. R2 a page whose shape
 * changed is read as narrowly as it changed (Google's callouts for the routed Gemini 2.5 ids stay under their "## " heading
 * while their rows moved under "### Deprecated models", and they give no date); R3 a row whose word is the check's reading
 * of its date says so on the card; R4 a date before the run is never said as if it were ahead; R5 the notice is the page's,
 * whole, and the row is printed beside it as it is; R6 Anthropic's notice period is quoted as the page now says it.
 * No test here makes a network request: the pages are the read record of this release (tests/helpers/read.ts), a read
 * switched off as `--offline` switches it, or the made-up page set in tests/fixtures/pages-min/ copied and edited in a scratch
 * folder. The page lines below are the provider's own, as read 2026-12-03T13:02:50Z.
 */
import { describe, it, expect, afterAll } from 'vitest';
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runCheck, type Finding } from '../src/engine.js';
import { ExtractSchema, type Extract } from '../src/extract.js';
import { LEDGER, LEDGER_DEFINITIONS } from '../src/lifecycle-ledger.js';
import { renderModelFacts } from '../src/model-facts.js';
import { noRequestRead, type PageRead } from '../src/pages.js';
import * as check from '../src/ledger-check.mjs';
import { READ } from './helpers/read.js';
import { withRows } from './helpers/rows-1211.js';
import type { LedgerRow } from '../src/lifecycle-types.js';

const PKG = join(dirname(fileURLToPath(import.meta.url)), '..');
const MIN = join(PKG, 'tests/fixtures/pages-min');
const GEN = join(PKG, 'scripts/build-ledger.mjs');
const ROOT = mkdtempSync(join(tmpdir(), 'check-049-'));
afterAll(() => rmSync(ROOT, { recursive: true, force: true }));

const TODAY = '2026-12-03';
const OFFLINE: PageRead = noRequestRead();
const one = (model: string): Extract =>
  ExtractSchema.parse({ project: { name: 't' }, callSites: [], models: [{ model, where: 'src/x.py:1', platform: 'provider-api', context: 'runs' }] });
const about = (fs: Finding[], id: string) => fs.filter((f) => f.title.includes(`\`${id}\``));
const lineOf = (id: string, pages: PageRead = READ, today = TODAY) => about(runCheck(one(id), { pages, today }).findings, id)[0]!;
const row = (id: string) => LEDGER.find((r) => r.id === id)! as LedgerRow & { notice?: string };

/** Google's "## Gemini 2.5 Pro models" section as the page read 2026-12-03 writes it (its first row only), markup kept. */
const PRO_SECTION = (o: { date?: string } = {}) => `## Gemini 2.5 Pro models  {% id="gemini-2.5-pro-models" %}
{% callout type="caution" %}
\`gemini-2.5-pro\` is deprecated and is no longer available to select in Google AI
Studio. API requests to \`gemini-2.5-pro\` automatically route to the replacement
model, [\`gemini-3.8-flash\`](/docs/models/gemini-3.8-flash), at
[Gemini 3.8 Flash rates](/docs/pricing#gemini-3.8-flash). Update your model
string to \`gemini-3.8-flash\` and review the breaking API changes in the
[Gemini 3.8 Flash migration guide](/docs/whats-new-gemini-3.8#migrate-to-gemini-3-8-flash)${o.date ? ` before ${o.date}` : ''}.
{% /callout %}
### Deprecated models  {% id="gemini-2.5-pro-deprecated-models" %}
{% table %}
* Model
* Release date
* Shutdown date
* Recommended replacement
---
* \`gemini-2.5-pro\`
* June 17, 2025
* December 1, 2026
* \`gemini-3.8-flash\` (\`gemini-2.5-pro\` is deprecated and is no longer available in Google AI Studio. Effective December 1, 2026, the endpoint automatically routes API requests to \`gemini-3.8-flash\`.)
{% /table %}
`;
const PRO_NOTICE =
  '`gemini-2.5-pro` is deprecated and is no longer available to select in Google AI Studio. API requests to `gemini-2.5-pro` automatically route to the replacement model, `gemini-3.8-flash`, at Gemini 3.8 Flash rates. Update your model string to `gemini-3.8-flash` and review the breaking API changes in the Gemini 3.8 Flash migration guide.';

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
  return { code: r.status, err: r.stderr, rows, written: existsSync(out) };
}
const proSection = (o?: Parameters<typeof PRO_SECTION>[0]) => ({ file: 'google-deprecations.html', from: '## Live 9 models', to: `${PRO_SECTION(o)}\n## Live 9 models` });

// ── R2 — the page's new shape, read as narrowly as it changed ────────────
describe('R2 — a callout under a "## " heading reads the tables of that section; a notice may give no date', () => {
  it('the page’s own lines: the callout under "## Gemini 2.5 Pro models" is the notice of the row under its "### Deprecated models"', () => {
    const r = check.googleNotices(check.pageTextOf('google-deprecations.html', PRO_SECTION()));
    expect(r.stops).toEqual([]);
    expect(r.notices).toEqual([{ id: 'gemini-2.5-pro', section: 'Gemini 2.5 Pro models › Deprecated models', notice: PRO_NOTICE }]);
  });

  it('the generator writes it onto the row, whose section is its own heading path', () => {
    const g = gen(pagesWith(proSection()));
    expect(g.code, g.err).toBe(0);
    const r = g.rows.find((x) => x.id === 'gemini-2.5-pro')!;
    expect(r).toMatchObject({ routesTo: 'gemini-3.8-flash', section: 'Gemini 2.5 Pro models › Deprecated models', notice: PRO_NOTICE });
    expect(g.rows.filter((x) => x.notice !== undefined).map((x) => x.id)).toEqual(['gemini-2.5-pro']);
  });

  it('a notice that names a date other than its row’s still stops the generator', () => {
    const g = gen(pagesWith(proSection({ date: 'December 2, 2026' })));
    expect(g.code).toBe(1);
    expect(g.written).toBe(false);
    expect(g.err).toContain('and its date "December 1, 2026"');
    expect(g.err).toContain('before December 2, 2026');
  });

  it('a notice that gives its row’s date as before is kept (the shape of 2026-11-25)', () => {
    const g = gen(pagesWith(proSection({ date: 'December 1, 2026' })));
    expect(g.code, g.err).toBe(0);
    expect(g.rows.find((x) => x.id === 'gemini-2.5-pro')!.notice).toContain('before December 1, 2026.');
  });

  it('a callout under a "### " heading still reads that table only: an id whose row is in the "## " table stops it', () => {
    const g = gen(
      pagesWith({
        file: 'google-deprecations.html',
        from: '### Deprecated models\n',
        to: '### Deprecated models\n\n{% callout type="caution" %}\n  `gemini-mini-a` is deprecated.\n{% /callout %}\n',
      }),
    );
    expect(g.code).toBe(1);
    expect(g.written).toBe(false);
    expect(g.err).toContain('under "## Gemini 9 models › Deprecated models" names `gemini-mini-a`');
  });

  it('a callout under a "## " heading does not reach another "## " section: an id whose row is there stops it', () => {
    const g = gen(
      pagesWith({
        file: 'google-deprecations.html',
        from: '## Live 9 models  {% id="live-9-models" %}\n',
        to: '## Live 9 models  {% id="live-9-models" %}\n\n{% callout type="caution" %}\n  `gemini-mini-old` is deprecated.\n{% /callout %}\n',
      }),
    );
    expect(g.code).toBe(1);
    expect(g.err).toContain('`gemini-mini-old`, which has no row in that section\'s table');
  });

  it('noticeKept: the target and the row’s date, or the target and no date; never another date, never without the target', () => {
    const r = { routesTo: 'gemini-3.8-flash', dateText: 'December 1, 2026' };
    expect(check.noticeKept(PRO_NOTICE, r)).toBe(true);
    expect(check.noticeHolds(PRO_NOTICE, r)).toBe(false);
    expect(check.noticeKept(`${PRO_NOTICE} Effective December 1, 2026.`, r)).toBe(true);
    expect(check.noticeKept(`${PRO_NOTICE} Effective December 2, 2026.`, r)).toBe(false);
    expect(check.noticeKept(PRO_NOTICE.replaceAll('`gemini-3.8-flash`', 'Gemini 3.8 Flash'), r)).toBe(false);
  });
});

// ── R5 — the notice, whole, and the row beside it ────────────────────────
describe('R5 — the three notices of the page read 2026-12-03, whole; the row printed beside a notice that gives no date', () => {
  it('the bundled ledger carries them as the page writes them, links reduced to their text', () => {
    // 0.4.13: the page read 2026-12-20 adds two sentences on the billing of grounding to both Gemini 2.5 notices; without them
    // the Pro notice is the one read 2026-12-03 (until 0.4.13 the two were equal)
    const GROUNDING =
      ' Grounding with Google Search and Grounding with Google Maps also switch from per-prompt to per-query billing, and one prompt can run several queries. See Counting billed search queries.';
    for (const id of ['gemini-2.5-pro', 'gemini-2.5-flash']) expect(row(id).notice, id).toContain(GROUNDING);
    expect(row('gemini-2.5-pro').notice!.replace(GROUNDING, '')).toBe(PRO_NOTICE);
    expect(row('gemini-2.5-flash').notice).toContain('`gemini-2.5-flash-lite` is not deprecated and remains available through the API until further notice.');
    expect(row('gemini-4-argon').notice).toContain('from existing projects automatically route to `gemini-4-carbon` at Gemini Carbon rates. New projects cannot call `gemini-4-argon`.'); // 0.4.13 (until 0.4.13: "Effective December 15, 2026, it will no longer be available to select in Google AI Studio.")
    // 0.4.11 (R3): and a fourth, the notice of `lyria-realtime-exp`, a row with no route (until 0.4.11: 3)
    // 0.4.12: the page read 2026-12-15 no longer carries the Lyria callout: three again (until 0.4.12: 4)
    expect(LEDGER.filter((r) => r.notice !== undefined)).toHaveLength(3);
  });

  it('gemini-2.5-flash: the notice in the present tense, then the row with its own date, nothing reconciled', () => {
    const f = lineOf('gemini-2.5-flash');
    expect(f.detail).toBe(`The page's notice above the row: “${row('gemini-2.5-flash').notice}” The page's line: “${row('gemini-2.5-flash').quote}”.`);
    expect(f.detail).toContain('automatically route to the replacement model');
    expect(f.detail).toContain('Effective December 1, 2026, the endpoint automatically routes API requests');
  });

  it('gemini-4-argon: a notice that gives its row’s date and target is printed alone, as in 0.4.8', () => {
    const f = lineOf('gemini-4-argon');
    expect(f.detail).toBe(`The page's notice above the row: “${row('gemini-4-argon').notice}”`);
  });

  it('--model-facts: the price line quotes the notice’s sentence that names the rates, which no longer says "billed at"', () => {
    const out = renderModelFacts('gemini-2.5-flash', { pages: READ, today: TODAY });
    expect(out).toContain(
      "(the catalog's figure for this id); the notice quoted above says: “API requests to `gemini-2.5-flash` automatically route to the replacement model, `gemini-3.5-flash-lite`, at Gemini 3.5 Flash-Lite rates.”",
    );
    expect(out).toContain(" · the page's line: “`gemini-2.5-flash` | June 17, 2025 | December 1, 2026 |");
  });

  it('--model-facts: a notice that says "billed at" is still read by that sentence (the shape of 2026-11-25)', () => {
    const r = row('gemini-2.5-pro');
    const was = r.notice;
    try {
      r.notice = 'Effective December 1, 2026, all API requests to `gemini-2.5-pro` will automatically route to `gemini-3.8-flash` and be billed at Gemini 3.8 Flash rates. Review the breaking API changes.';
      expect(renderModelFacts('gemini-2.5-pro', { pages: OFFLINE, today: TODAY })).toContain(
        'the notice quoted above says: “Effective December 1, 2026, all API requests to `gemini-2.5-pro` will automatically route to `gemini-3.8-flash` and be billed at Gemini 3.8 Flash rates.”',
      );
    } finally {
      r.notice = was;
    }
  });
});

// ── R3 — the check's reading of a date, said on the card ────────────────
describe('R3 — the four image rows of Dec 1, 2026: under "Past deprecations", a date and no status, the word the check’s', () => {
  const IMAGES = ['gpt-image-1-mini', 'gpt-image-1.5', 'gpt-image-1.5-2025-12-16', 'chatgpt-image-latest'];
  it('the ledger: each in the past table, no status cell, `wordBy: date`', () => {
    for (const id of IMAGES) {
      expect(row(id), id).toMatchObject({ provider: 'openai', table: 'Past deprecations', word: 'shut down', wordBy: 'date', shutdown: '2026-12-01', pageWord: 'Past deprecations' });
      expect(row(id).quote, id).not.toContain('Deprecated');
    }
  });

  it('the card says the row gives a date and no status, where the date falls from the run, and whose the word is', () => {
    for (const [today, when] of [
      ['2026-12-03', 'is 2 days before this run'],
      ['2026-12-01', 'is the day of this run'],
    ] as const) {
      const f = lineOf('gpt-image-1-mini', READ, today);
      expect(f.title).toBe("On OpenAI's own API, `gpt-image-1-mini` was shut down on 2026-12-01; its page names `gpt-image-2.6-sunburst` or `gpt-image-2.6-flare`");
      expect(f.detail).toContain(
        `Its row sits under the page's heading “Past deprecations” and gives a shutdown date and no status: the date, 2026-12-01, ${when}, and “shut down” is this check's reading of it.`,
      );
    }
  });

  it('a row whose word is the page’s does not carry that sentence', () => {
    // 0.4.12: `tts-1`, an upcoming row whose word is its Status cell (until 0.4.12 `gpt-5`, which the page read 2026-12-15 lists
    // under "Past deprecations", a date and no status, so its word is now the check's reading)
    expect(row('tts-1')).toMatchObject({ table: 'Upcoming deprecations', pageWord: 'Deprecated' });
    expect(lineOf('tts-1').detail).not.toContain("this check's reading");
    expect(lineOf('gemini-2.5-flash').detail).not.toContain("this check's reading");
  });

  it('--model-facts says the same, as before', () => {
    expect(renderModelFacts('gpt-image-1-mini', { pages: READ, today: TODAY })).toContain(
      "- this check's word, read from the date on OpenAI's deprecations page: **shut down** (announced 2026-06-02; shut down 2026-12-01)",
    );
  });
});

// ── R4 — a date before the run is said as before the run ────────────────
describe('R4 — every line about a date, read with the date in the past', () => {
  // 0.4.12: gpt-5 as read 2026-12-11 (tests/helpers/rows-1211.ts); read 2026-12-15 it is under "Past deprecations"
  it('gpt-5: on 2026-12-03 the card says it shuts down on 2026-12-11; on 2026-12-12 it gives the date and its distance', () =>
    withRows(['gpt-5'], () => {
      expect(lineOf('gpt-5').title).toBe("On OpenAI's own API, `gpt-5` is deprecated and shuts down on 2026-12-11; its page names `gpt-6.2-sol`");
      expect(lineOf('gpt-5', READ, '2026-12-12').title).toBe(
        "On OpenAI's own API, `gpt-5` is deprecated, and its page gives a shutdown date of 2026-12-11, a date 1 day before this run; its page names `gpt-6.2-sol`",
      );
    }));

  // 0.4.13: gemini-4-argon as read 2026-12-15 (tests/helpers/rows-1211.ts); read 2026-12-20 its date is before the read
  it('gemini-4-argon: "from 2026-12-15" before the day, its distance after it', () =>
    withRows(['gemini-4-argon'], () => {
      expect(lineOf('gemini-4-argon').title).toBe("On Google's own API, `gemini-4-argon` is deprecated; from 2026-12-15 its requests route to `gemini-4-carbon`");
      expect(lineOf('gemini-4-argon', READ, '2026-12-16').title).toBe(
        "On Google's own API, `gemini-4-argon` is deprecated; its page gives 2026-12-15, a date 1 day before this run, as the day its requests route to `gemini-4-carbon`",
      );
    }));

  it('gemini-2.5-flash and gemini-2.5-pro: the date is before the read, so the requests are said to be routed', () => {
    expect(lineOf('gemini-2.5-flash').title).toBe("On Google's own API, `gemini-2.5-flash` is deprecated; its requests are routed to `gemini-3.5-flash-lite`");
    expect(lineOf('gemini-2.5-pro').title).toBe("On Google's own API, `gemini-2.5-pro` is deprecated; its requests are routed to `gemini-3.8-flash`");
  });

  it('claude-sonnet-4-5-20250929: Retired on the page, said in the past', () => {
    const f = lineOf('claude-sonnet-4-5-20250929');
    expect(f.title).toBe("On Anthropic's own API, `claude-sonnet-4-5-20250929` was retired on 2026-11-30; its page names `claude-sonnet-5-6`"); // 0.4.14: read 2026-12-29 (until 0.4.14: `claude-sonnet-5-5`)
    expect(row('claude-sonnet-4-5-20250929')).toMatchObject({ word: 'retired', pageWord: 'Retired' });
  });

  it('--model-facts: a date the row looks forward to that is before the lookup says so; one ahead says nothing more', () => {
    expect(renderModelFacts('gemini-2.5-flash', { pages: READ, today: TODAY })).toContain(
      "- Google's word: **deprecated** (shutdown / discontinuation date 2026-12-01, a date 2 days before this lookup)",
    );
    // 0.4.12: gpt-5 as read 2026-12-11 (tests/helpers/rows-1211.ts)
    withRows(['gpt-5'], () => {
      expect(renderModelFacts('gpt-5', { pages: READ, today: TODAY })).toContain('(announced 2026-06-11; shutdown / discontinuation date 2026-12-11) ·');
      expect(renderModelFacts('gpt-5', { pages: READ, today: '2026-12-11' })).toContain('(announced 2026-06-11; shutdown / discontinuation date 2026-12-11) ·');
      expect(renderModelFacts('gpt-5', { pages: READ, today: '2026-12-12' })).toContain(
        '(announced 2026-06-11; shutdown / discontinuation date 2026-12-11, a date 1 day before this lookup) ·',
      );
    });
    expect(renderModelFacts('claude-haiku-4-5-20251001', { pages: READ, today: TODAY })).toContain(
      "- Anthropic's word: **active** (not before 2026-10-15, a date 49 days before this lookup)",
    );
    // a date already in the past tense is not given a distance
    expect(renderModelFacts('claude-sonnet-4-5-20250929', { pages: READ, today: TODAY })).toContain(
      "- Anthropic's word: **retired** (announced 2026-09-30; retired 2026-11-30) ·",
    );
  });
});

// ── R6 — Anthropic's notice period, as the page now says it ─────────────
describe('R6 — the notice-period sentence is the page’s of 2026-12-03', () => {
  const NOW = 'For publicly released models, Anthropic gives at least 60 days’ notice before retirement.';
  const OLD = 'Anthropic notifies customers with active deployments for models with upcoming retirements';
  it('the ledger carries the new sentence and not the old', () => {
    expect(LEDGER_DEFINITIONS.find((d) => d.provider === 'anthropic' && d.word === 'notice period')?.quote).toBe(NOW);
    expect(JSON.stringify(LEDGER_DEFINITIONS)).not.toContain(OLD);
  });

  it('an Active row near its date quotes it', () => {
    const f = about(runCheck(one('claude-opus-4-6'), { pages: READ, today: '2027-01-01' }).findings, 'claude-opus-4-6')[0]!;
    expect(f.detail).toContain(`says “${NOW}”`);
  });

  it('a page without it stops the generator, naming the definition', () => {
    const g = gen(pagesWith({ file: 'anthropic-deprecations.md', from: NOW, to: 'Anthropic gives notice before retirement.' }));
    expect(g.code).not.toBe(0);
    expect(g.written).toBe(false);
    expect(g.err).toContain('definition for anthropic "notice period" not found');
  });
});
