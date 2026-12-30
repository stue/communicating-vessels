/**
 * The ledger generator's checks (Amendment B, ruling 3; tested since Amendment C), shared by
 * scripts/build-ledger.mjs, which writes the ledger, scripts/ledger-drift.mjs (0.4.2, R2), which
 * asks of a saved set of pages whether each row's quoted line is still on them, and (0.4.3, R1) the
 * shipped check's run-time read (src/pages.ts). One matcher, three callers. Plain JavaScript in the
 * package's source, so the scripts import it without a build and the bundle carries it.
 *
 *  - tableRowOn (0.4.12, R5; until 0.4.12 oneRowIn): a row built from a Google table is accepted only if ONE of the
 *    page's own rows has the same cells, one by one — a row stitched from two page rows is refused, and an empty cell
 *    matches an empty cell only.
 *  - quoteOn: any other row's quote must be on the page it cites (0.4.12, R3, R4: in matchForm — empty anchors removed,
 *    links reduced to their text, whitespace flattened — on both sides).
 *  - pageShapeMisses (0.4.3, R3): what this version expects of each page's shape; a page that misses
 *    a piece is not the page this version reads.
 *  - rowState (0.4.3, R1): a ledger row against a set of pages — confirmed, changed or unread.
 */
const flat = (s) => s.replace(/\s+/g, ' ').trim();

/**
 * 0.4.12 (R3): an empty anchor — an `<a>` element with an `id` or a `name` and no text (`<a id="2026-10-01-…"></a>`, which
 * OpenAI's page put into the model cell of its table lines by 2026-12-14) — is the page's own address for a row, not its
 * words: removed from a page's text and from a quote alike, by `matchForm`, and from a line the generator stores.
 * @param {string} s
 */
export function unanchored(s) {
  return s.replace(/<a\s+(?:(?:id|name)\s*=\s*(?:"[^"]*"|'[^']*')\s*)+>\s*<\/a>/gi, '');
}

/**
 * 0.4.12 (R3, R4): the one form every matcher compares a page's text and a quote in — empty anchors removed, each markdown
 * link reduced to its text (`unlinked`), whitespace flattened. `links: true` keeps the links' addresses: only for a stored
 * string the generator read a value from a link's address in (`keepsLinks`), so an address that moves is still a change.
 * The last page text is kept, so a page is reduced once for the rows that are checked against it.
 * @param {string} s  @param {{ links?: boolean }} [o]
 */
export function matchForm(s, o = {}) {
  const key = o.links ? 'links' : 'text';
  const memo = MATCH_MEMO[key];
  if (memo.in === s) return memo.out;
  const a = unanchored(s);
  const out = flat(o.links ? a : unlinked(a));
  if (s.length > 2000) {
    memo.in = s;
    memo.out = out;
  }
  return out;
}
const MATCH_MEMO = { links: { in: undefined, out: '' }, text: { in: undefined, out: '' } };

/**
 * @param {string[]} pageRows the page's rows, as text  @param {string[]} cells the cells of one ledger row
 * 0.4.12: no longer how a Google row is confirmed (that is `tableRowOn`, cell by cell, R5); kept for its callers' tests.
 */
export function oneRowIn(pageRows, cells) {
  return pageRows.some((row) => {
    const seg = matchForm(row);
    let at = 0;
    for (const c of cells) {
      const i = seg.indexOf(matchForm(c), at);
      if (i === -1) return false;
      at = i + matchForm(c).length;
    }
    return true;
  });
}

/**
 * @param {string} text the page's text  @param {string} quote a row's quote
 * 0.4.12 (R3, R4): both sides in `matchForm` — empty anchors removed and links reduced to their text, as `wordOn` has
 * reduced links since 0.4.7 (until 0.4.12 only whitespace was flattened, so an anchor added to a line, or a link whose
 * address moved, read as a changed line).
 */
export function quoteOn(text, quote) {
  return matchForm(text).includes(matchForm(quote));
}

/**
 * 0.4.12 (R4, the exception): `quoteOn` with each link's address kept, for a stored string a value was read from a link's
 * address in (`keepsLinks`).
 * @param {string} text  @param {string} quote
 */
export function quoteOnWithLinks(text, quote) {
  return matchForm(text, { links: true }).includes(matchForm(quote, { links: true }));
}

/**
 * 0.4.7 (R1): a markdown link `[text](url)` reduced to its text — the one link strip, applied the same way to a page's
 * text and to a string compared with it (`wordOn`), and to a quote the card prints. A string cut inside a link (one that
 * begins at the link's text, "`id`](/docs/…) is deprecated") loses the link's dangling end the same way.
 * @param {string} s
 */
export function unlinked(s) {
  return s.replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/\]\([^)\s]*\)/g, '');
}

/**
 * 0.4.7 (R1, Amendment A7): is a row's `pageWord` on a page's text? The generator's own `quoteOn` (whitespace flattened)
 * with the link strip on both sides, then a substring test. The generator stops on a row whose `pageWord` fails it, and
 * scripts/page-word-sweep.mjs counts with it.
 * @param {string} text the page's text, as pageTextOf gives it  @param {string} word
 */
export function wordOn(text, word) {
  return quoteOn(unlinked(text), unlinked(word));
}

/**
 * 0.4.7 (R1): every row whose `pageWord` is not on the page it names — its own page, or the page `pageWordUrl` names —
 * in words; [] when every one is. `textOf(url)` gives a page's text as pageTextOf gives it (undefined: not in the set).
 * The generator stops on any; a row with no `pageWord` is not a miss.
 * @param {{ id: string, provider: string, url: string, pageWord?: string, pageWordUrl?: string, alsoUrl?: string }[]} rows
 * @param {(url: string) => string | undefined} textOf
 */
export function pageWordMisses(rows, textOf) {
  const out = [];
  for (const r of rows) {
    if (r.pageWord === undefined) continue;
    const url = r.pageWordUrl ?? r.url;
    if (r.pageWordUrl !== undefined && r.pageWordUrl !== r.alsoUrl) {
      out.push(`${r.provider} ${r.id}: its pageWord is said to be on ${r.pageWordUrl}, which is not a page the row rests on`);
      continue;
    }
    const text = textOf(url);
    if (text === undefined) out.push(`${r.provider} ${r.id}: ${url} is not in the page set, so its pageWord cannot be checked`);
    else if (!wordOn(text, r.pageWord)) out.push(`${r.provider} ${r.id}: its pageWord ${JSON.stringify(r.pageWord)} is not on ${url}`);
  }
  return out;
}

/**
 * 0.4.7 (R2): the page's whole sentence around a match in a flattened text, verbatim: from the end of the sentence or the
 * start of the list item before it, to the first full stop after it that ends a sentence (a "." before a space or the end).
 * A full stop inside a link's address or a version ("3.7") does not end it.
 * @param {string} flatText whitespace already flattened  @param {number} index  @param {number} length
 */
export function sentenceAround(flatText, index, length) {
  let start = 0;
  for (const m of flatText.slice(0, index).matchAll(/\.(?=\s)|(?:^|\s)\*\s/g)) start = m.index + m[0].length;
  const end = /\.(?=\s|$)/g;
  end.lastIndex = index + length;
  const e = end.exec(flatText);
  return flatText.slice(start, e ? e.index + 1 : flatText.length).trim();
}

/**
 * 0.4.7 (R4, Amendment A5): what OpenAI's note on fine-tunes of the legacy GPT models names, read from the note itself:
 * the date its link ends on ("#2026-04-22-legacy-gpt-model-snapshots": the notice date of the rows it means) and the month
 * its words give ("shut down in October 2026"), as `{ notice: 'YYYY-MM-DD', month: 'YYYY-MM' }`; undefined when the
 * note gives either one no more.
 * @param {string} note the note as the page writes it, its link kept
 */
export function fineTuneNoteTie(note) {
  const notice = /\]\([^)]*#(\d{4}-\d{2}-\d{2})-[^)]*\)/.exec(note)?.[1];
  const m = /shut down in ([A-Z][a-z]+) (\d{4})/.exec(note);
  const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
  const mo = m ? MONTHS.indexOf(m[1].toLowerCase()) + 1 : 0;
  if (!notice || !mo) return undefined;
  return { notice, month: `${m[2]}-${String(mo).padStart(2, '0')}` };
}

/**
 * 0.4.12 (R4, the exception): is this a stored string the generator reads a value from a link's address in? Such a string is
 * compared with its links' addresses kept (`quoteOnWithLinks`), so a tie that moves is a change. On the ledger of 0.4.12 one
 * string is: OpenAI's note on fine-tunes of the legacy GPT models, whose link's address gives `fineTuneNoteTie` its notice
 * date. No other field of the ledger is read from an address.
 * @param {string} quote
 */
export function keepsLinks(quote) {
  return fineTuneNoteTie(quote) !== undefined;
}

/**
 * Does the note tie this row? An OpenAI row of the past table whose notice date (`announced`) is the date the note's link
 * names and whose shutdown date falls in the month its words name — on the page of 2026-11-25, exactly the twelve rows shut
 * down on Oct 23, 2026 with the notice date Apr 22, 2026 (the month alone would add `gpt-5.4-cyber`, notice Sep 11, 2026).
 * @param {string} note  @param {{ provider: string, table?: string, announced?: string, shutdown?: string }} row
 */
export function fineTuneNoteTies(note, row) {
  const tie = fineTuneNoteTie(note);
  return (
    !!tie &&
    row.provider === 'openai' &&
    row.table === 'Past deprecations' &&
    row.announced === tie.notice &&
    (row.shutdown ?? '').startsWith(`${tie.month}-`)
  );
}

/**
 * 0.4.2 Amendment A2: what a replacement cell holds, read from the page's own code marks.
 *  - undefined: model ids only (in backticks), joined by commas, "or", "and" — the card says "its page names".
 *  - 'ids-in-text': ids inside a sentence — the card quotes the cell whole.
 *  - 'text': no id at all, only words — the card quotes it, and never calls it a name.
 * @param {string} cell the raw cell, backticks and links as on the page
 * @returns {'ids-in-text' | 'text' | undefined}
 */
export function replacementForm(cell) {
  const raw = cell.replace(/\[([^\]]+)\]\([^)]*\)/g, '$1');
  const ID = /^[a-z0-9][a-z0-9.:-]*$/i;
  const ids = [...raw.matchAll(/`([^`]+)`/g)].map((m) => m[1]).filter((t) => ID.test(t));
  const rest = raw
    .replace(/`([^`]+)`/g, (m, t) => (ID.test(t) ? ' ' : m))
    .replace(/[,;]|\b(or|and)\b/g, ' ')
    .trim();
  if (rest === '') return undefined;
  return ids.length ? 'ids-in-text' : 'text';
}

/** The pages the generator reads: each source URL and the file name it is saved under in --pages <dir>. */
export const PAGE_URL = {
  anthropic: 'https://platform.claude.com/docs/en/about-claude/model-deprecations.md',
  openai: 'https://developers.openai.com/api/docs/deprecations.md',
  openaiModel: (id) => `https://developers.openai.com/api/docs/models/${id}.md`,
  // 0.4.12 (Amendment A1): Google's pages at their `.md` address. On 2026-12-15 Google gave a request with the check's own
  // user-agent the browser document at …/docs/deprecations (text/html, no table) and the markdown at …/docs/deprecations.md
  // (text/markdown, the tables), while the drift script's request (Node's user-agent) was given the markdown at the address
  // without `.md`; at the `.md` address the check, the generator and the drift script read the same bytes. No header is
  // added to the request. The saved files keep their names (google-deprecations.html, google-changelog.html).
  google: 'https://aistudio.google.com/docs/deprecations.md',
  googleChangelog: 'https://aistudio.google.com/docs/changelog.md',
  /** 0.4.3 (R6): a Google model page — requested by the generator only, for a changelog row's id; never at run time. 0.4.12: at its `.md` address. */
  googleModel: (id) => `https://aistudio.google.com/docs/models/${id}.md`,
  deepseekUpdates: 'https://api-docs.deepseek.com/updates',
  /**
   * 0.4.4 (R6): the page titled "Your First API Call" — DeepSeek's quick-start page, which carries the sentence two rows
   * quote and /updates does not (read 2026-11-17T23:17:08Z). Named by its title.
   * 0.4.6 (R1): read at the address that serves it, the docs' root. On 2026-11-24 /news and /news/ answered 404 ("Page Not
   * Found | DeepSeek API Docs") and the root answered 200 with this page (until 0.4.5: https://api-docs.deepseek.com/news).
   */
  deepseekFirstApiCall: 'https://api-docs.deepseek.com/',
};

/** The saved file name for a source URL, or undefined for a URL the generator does not read. */
export function pageFileOf(url) {
  const fixed = {
    [PAGE_URL.anthropic]: 'anthropic-deprecations.md',
    [PAGE_URL.openai]: 'openai-deprecations.md',
    [PAGE_URL.google]: 'google-deprecations.html',
    [PAGE_URL.googleChangelog]: 'google-changelog.html',
    [PAGE_URL.deepseekUpdates]: 'deepseek-updates.html',
    [PAGE_URL.deepseekFirstApiCall]: 'deepseek-first-api-call.html',
  };
  if (fixed[url]) return fixed[url];
  const m = /^https:\/\/developers\.openai\.com\/api\/docs\/models\/([a-z0-9.-]+)\.md$/.exec(url);
  return m ? `openai-model-${m[1]}.md` : undefined;
}

/** A saved HTML page as the generator reads it: scripts and styles dropped, block ends as newlines, tags removed. */
export function htmlToText(html) {
  let t = html.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/g, '');
  t = t.replace(/<\/(tr|p|h\d|li|div)>/g, '\n').replace(/<[^>]+>/g, '');
  t = t
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&#x27;/g, "'")
    .replace(/&nbsp;/g, ' ');
  return t
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
    .join('\n');
}

// ── 0.4.12 (R1): Google's page in its two forms ─────────────────────────
// Until 2026-12-14 Google served its deprecations page to a request that is not a browser's as Markdoc: `{% table %}` …
// `{% /table %}` with "* " cell lines and "---" between rows, `{% callout type="caution" %}` … `{% /callout %}`, headings as
// `## Gemini 4 models  {% id="gemini-4-models" %}`. Since 2026-12-15 it serves markdown with HTML tables: `<table><thead>
// <tr><th>` … `</table>`, each cell's text on lines of its own between the tags, the first body row's cells written `<th>`;
// a callout as a blockquote under a heading whose first line is a label (`> **Caution:**`); headings as
// `## Gemini 4 models {#gemini-4-models}`. Which form a page is in is decided by the table markup it holds. A page in the
// form of 2026-12-15 is written in the form of 2026-12-14's markup before htmlToText (`googlePageText`), so every reader
// below reads one form; each table it rewrites is marked `form="html"`, so the shape check can say which markup it found.

/** The table markup of the form of 2026-12-15, as it opens a table. */
const HTML_TABLE = /<table[\s>]/i;

/** A heading's own text: its Markdoc id (`{% id="…" %}`, the form of 2026-12-14) or its markdown id (`{#…}`, 2026-12-15) removed. */
const headingText = (s) => s.replace(/\{%.*%\}/, '').replace(/\{#[^}]*\}/, '').trim();

/** One HTML cell's text: the lines between its tags, each trimmed, the empty ones dropped, joined by a space. */
const htmlCellText = (inner) =>
  inner
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
    .join(' ');

/**
 * One HTML table of the form of 2026-12-15, in the form of 2026-12-14's markup: its `<thead>` row first (the header row), then
 * its `<tbody>` rows, each cell a "* " line, "---" between rows. A body row is a row whether its cells are `<td>` or `<th>`.
 * The table's opening line says the markup it came from and how many rows its `<thead>` held (`head="1"`).
 * @param {string} table the `<table>` … `</table>` markup
 */
function htmlTableAsMarkdoc(table) {
  const rowsOf = (s) => [...s.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)].map((m) => [...m[1].matchAll(/<(t[hd])\b[^>]*>([\s\S]*?)<\/\1>/gi)].map((c) => htmlCellText(c[2])));
  const head = rowsOf(/<thead\b[^>]*>([\s\S]*?)<\/thead>/i.exec(table)?.[1] ?? '');
  const bodies = [...table.matchAll(/<tbody\b[^>]*>([\s\S]*?)<\/tbody>/gi)].map((m) => m[1]);
  const body = bodies.length ? bodies.flatMap(rowsOf) : rowsOf(table.replace(/<thead\b[^>]*>[\s\S]*?<\/thead>/i, ''));
  const rows = [...head, ...body].map((cells) => cells.map((c) => `* ${c}`).join('\n'));
  return `\n{% table form="html" head="${head.length}" %}\n${rows.join('\n---\n')}\n{% /table %}\n`;
}

/**
 * The blockquotes of a page of the form of 2026-12-15 below its title, each as a callout of the form of 2026-12-14
 * (`{% callout form="html" %}` … `{% /callout %}`), its lines without their "> ". A blockquote above the page's "# " title —
 * on 2026-12-15 a block addressed to AI agents — is left as it is, and no reader below reads it.
 * @param {string} text
 */
function blockquotesAsCallouts(text) {
  const out = [];
  let titled = false;
  let open = false;
  for (const ln of text.split('\n')) {
    if (!open && /^# /.test(ln)) titled = true;
    const quoted = titled && /^>/.test(ln);
    if (quoted && !open) {
      out.push('{% callout form="html" %}');
      open = true;
    }
    if (!quoted && open) {
      out.push('{% /callout %}');
      open = false;
    }
    out.push(quoted ? ln.replace(/^>\s?/, '') : ln);
  }
  if (open) out.push('{% /callout %}');
  return out.join('\n');
}

/**
 * 0.4.12 (R1): Google's deprecations page as every reader reads it. A page whose tables are HTML (the form of 2026-12-15) has
 * its tables and its callouts written in the form of 2026-12-14's markup, then goes through htmlToText as that form always
 * has; a page with no HTML table goes through htmlToText alone. A page that holds both markups, or neither, is read the same
 * way and is not the page this version reads (`PAGE_SHAPES`, which names what it found).
 * @param {string} raw the page as served
 */
export function googlePageText(raw) {
  if (!HTML_TABLE.test(raw)) return htmlToText(raw);
  const tables = raw.replace(/<table[\s>][\s\S]*?<\/table>/gi, (t) => htmlTableAsMarkdoc(t));
  return htmlToText(blockquotesAsCallouts(tables));
}

/** 0.4.12 (R2): the table markups a page (as googlePageText gives it) holds: `markdoc` tables and `html` ones, and each html table's `<thead>` row count. */
export function googleTableMarkups(dep) {
  const opens = dep.split('\n').filter((l) => l.startsWith('{% table'));
  const html = opens.filter((l) => /form="html"/.test(l));
  return {
    markdoc: opens.filter((l) => l === '{% table %}').length,
    html: html.length,
    heads: html.map((l) => Number(/head="(\d+)"/.exec(l)?.[1] ?? 0)),
  };
}

/** Google's deprecations page (as htmlToText gives it): its own rows, the text between consecutive `---` separator lines. */
export function googlePageRows(dep) {
  return dep.split(/\n---\n|\{% \/?table\b[^%]*%\}/).map((s) => s.replace(/\s+/g, ' '));
}

/** The header rows of Google's tables of models (and agents): each row under one is a model's. */
const GOOGLE_MODEL_HEADERS = [
  ['Model', 'Release date', 'Shutdown date', 'Recommended replacement'],
  ['Agent', 'Release date', 'Shutdown date', 'Recommended replacement'],
];
/**
 * 0.4.14 (R1): the header row of Google's table of deprecated features and fields (first read 2026-12-29, one row,
 * `Agent.base_environment`): a table this version knows, whose rows name no model.
 */
const GOOGLE_FIELD_HEADERS = [['Feature or field', 'Deprecation date', 'Removal date', 'Recommended replacement']];
const sameColumns = (a, b) => a.length === b.length && a.every((c, i) => c.toLowerCase() === b[i].toLowerCase());

/**
 * 0.4.14 (R1): the one place that says which of Google's tables are tables of models, by the table's header row: 'models';
 * 'fields', a known table that names no model; undefined, a header in neither list: a table this version does not read
 * (0.4.15: `tablesNotRead`; until 0.4.15 the page was refused on it, in a run of the check too).
 * @param {string[]} header the table's first row
 */
const googleTableKind = (header) =>
  GOOGLE_MODEL_HEADERS.some((h) => sameColumns(header, h)) ? 'models' : GOOGLE_FIELD_HEADERS.some((h) => sameColumns(header, h)) ? 'fields' : undefined;

/**
 * 0.4.14 (R1): Google's deprecations page, table by table: { kind, rows } — `rows` its header row first, each { h2, h3, cells }.
 * 0.4.15: a table with no row at all is not among them.
 */
export function googleTables(dep) {
  return googleTableBlocks(dep).flatMap(({ kind, rows }) => (rows.length ? [{ kind, rows }] : []));
}

/**
 * 0.4.15 (R1): every table markup on Google's page: { kind, rows, h2, h3, from, to, head } — `from` and `to` its first and last line
 * in the text, `head` how many rows its `<thead>` held (undefined for the markup of 2026-12-14), `rows` [] for an empty table.
 */
function googleTableBlocks(dep) {
  const lines = dep.split('\n');
  let h2 = null;
  let h3 = null;
  let table = null;
  let from = 0;
  let cur = [];
  const tables = [];
  const endRow = () => {
    if (cur.length) table.push({ h2, h3, cells: cur });
    cur = [];
  };
  for (const [i, ln] of lines.entries()) {
    if (ln.startsWith('## ')) {
      h2 = headingText(ln.slice(3));
      h3 = null;
      continue;
    }
    if (ln.startsWith('### ')) {
      h3 = headingText(ln.slice(4));
      continue;
    }
    if (ln.startsWith('{% table')) {
      table = [];
      from = i;
      cur = [];
      continue;
    }
    if (table === null) continue;
    if (ln.startsWith('{% /table')) {
      endRow();
      const head = /head="(\d+)"/.exec(lines[from])?.[1];
      tables.push({ kind: table.length ? googleTableKind(table[0].cells) : undefined, rows: table, h2, h3, from, to: i, head: head === undefined ? undefined : Number(head) });
      table = null;
      continue;
    }
    if (ln === '---') {
      endRow();
      continue;
    }
    if (ln.startsWith('*')) cur.push(ln.replace(/^\*\s?/, '').trim());
    else if (cur.length) cur[cur.length - 1] += ' ' + ln;
  }
  return tables;
}

/** Google's deprecations page tables, row by row, whatever the table: { h2, h3, cells }. Not a source of model ids: `googleModelRows` is. */
export function googleTableRows(dep) {
  return googleTables(dep).flatMap((t) => t.rows);
}

/**
 * 0.4.14 (R1): the rows of Google's tables of models, their header rows among them: what every reader of a model's row reads (the
 * generator, the notices, the model-cell stops, the table sweep, the drift script, a row's confirmation in a run). Until 0.4.14
 * each read `googleTableRows`, every table's rows.
 */
export function googleModelRows(dep) {
  return googleTables(dep).flatMap((t) => (t.kind === 'models' ? t.rows : []));
}

// ── 0.4.8 (R1, R2): the notice above a routed row ───────────────────────
// Google's page prints a `{% callout %}` block under some "## " headings, above that section's table. Two of them, on the
// page read 2026-11-25 and again 2026-11-27, name a row whose requests route to another model and say what the row does
// not: that the requests are billed at the new model's rates, that the API has breaking changes, that access is limited.

/**
 * 0.4.12 (R1): a callout's label, which is not part of its text: the first line of a blockquote of the form of 2026-12-15
 * (`**Caution:**`), or the word that opens a callout of either form (`Note: The **shutdown dates …`).
 */
const CALLOUT_LABEL = /^(?:\*\*(?:Caution|Note|Warning|Important|Tip|Success):\*\*|(?:Caution|Note|Warning|Important|Tip|Success):)\s*/;

/**
 * Every callout on Google's page (as googlePageText gives it): { h2, h3, text } — `text` flattened, links reduced to their
 * text, its label (0.4.12: `**Caution:**`, `Note:`) not part of it.
 */
export function googleCallouts(dep) {
  const out = [];
  let h2 = null;
  let h3 = null;
  let cur = null;
  for (const ln of dep.split('\n')) {
    if (cur === null && ln.startsWith('## ')) {
      h2 = headingText(ln.slice(3));
      h3 = null;
      continue;
    }
    if (cur === null && ln.startsWith('### ')) {
      h3 = headingText(ln.slice(4));
      continue;
    }
    if (cur === null && /^\{% callout\b/.test(ln)) {
      cur = [];
      continue;
    }
    if (cur !== null && /^\{% \/callout %\}/.test(ln)) {
      out.push({ h2, h3, text: unlinked(flat(cur.join(' '))).replace(CALLOUT_LABEL, '') });
      cur = null;
      continue;
    }
    if (cur !== null) cur.push(ln);
  }
  return out;
}

/**
 * Does a notice hold its row's route target (in code marks) and its row's date as the page writes it? The generator stops
 * on a notice that does not (R2); the card quotes the row beside a notice that does not (R3).
 * @param {string} notice  @param {{ routesTo?: string, dateText?: string }} row
 */
export function noticeHolds(notice, row) {
  const n = flat(notice);
  return !!row.routesTo && !!row.dateText && n.includes(`\`${row.routesTo}\``) && n.includes(flat(row.dateText));
}

/** A date as Google's page writes one ("December 1, 2026"). */
const GOOGLE_DATE = /\b(?:January|February|March|April|May|June|July|August|September|October|November|December) \d{1,2}, \d{4}\b/;
/** A date cell that is a date and nothing else. */
const GOOGLE_DATE_CELL = new RegExp(`^${GOOGLE_DATE.source}$`);

// ── 0.4.11 (R2): does a replacement cell route? ─────────────────────────
// The one reading of a Google replacement cell's route: the generator's row reader and googleNotices both call it. Until
// 0.4.11 each read `/rout/i` alone, so "with no automatic rerouting" (the cell of `lyria-realtime-exp`, read 2026-12-11)
// was a route, and its target the first code-marked token of the cell: the row's own id.

/** The route word itself negated: "no automatic rerouting", "no rerouting", "won't automatically reroute", "will not reroute", "not rerouted", "does not route". */
// 0.4.12 (R6): and a route that has ended — "no longer route(s) to", "stopped routing … to", "stops rerouting" (until 0.4.12
// "no longer" and "stopped" were not read as negating, so each was a route to `x`).
const ROUTE_NEGATED =
  /\b(?:(?:no|not|never|won['’]t|doesn['’]t|don['’]t|isn['’]t|aren['’]t|cannot|can['’]t)\s+(?:longer\s+)?|(?:stopped|stops|stop|ceased|ceases)\s+)(?:(?:be|being|automatic|automatically)\s+)*(?:re)?rout\w*/gi;
/**
 * Requests said to route to a named model, in the forms the seven routed cells of the page read 2026-12-11 use: "API
 * requests will automatically route to `x`", "automatically routes API requests to `x`", "the endpoint automatically routes
 * API requests to `x`", "API requests to `id` route to `x`" (and "is automatically routing API requests to `x`", the form of
 * 2026-12-03).
 */
const ROUTE_SAID = /\b(?:route|routes|routing)(?:\s+API\s+requests)?\s+to\s+`[^`]+`/i;

/**
 * 0.4.11 (R2): a Google replacement cell's route. `{ to }` when the cell says requests route to a named model, the target
 * being the first code-marked token of the cell (as until 0.4.11); `{}` when it holds no route word, or holds it only negated
 * ("with no automatic rerouting"); `{ odd }`, in words, when it holds a route word in neither form, in both, or names the
 * row's own id as the target — the generator stops on it with the row printed. A "not" that governs another verb of the
 * sentence ("the endpoint is not shutting down and automatically routes API requests to …") does not negate the route.
 * @param {string} cell the replacement cell as the page writes it  @param {string} id the row's own id
 * @returns {{ to?: string, odd?: string }}
 */
export function googleRoute(cell, id) {
  const c = flat(unlinked(cell ?? ''));
  if (!/rout/i.test(c)) return {};
  const masked = c.replace(ROUTE_NEGATED, (m) => ' '.repeat(m.length));
  const negated = masked !== c;
  const said = ROUTE_SAID.test(masked);
  if (negated && !said && !/rout/i.test(masked)) return {};
  if (negated) return { odd: 'says requests route and says they do not' };
  if (!said) return { odd: 'holds the word "rout…" in neither form this version reads (requests route to a named model; the route word negated)' };
  const to = /`([^`]+)`/.exec(cell)?.[1];
  if (to === undefined) return { odd: 'says requests route and names no model in code marks' };
  if (to === id) return { odd: `names the row's own id \`${id}\` as its route target` };
  return { to };
}

/** Adverbs and auxiliaries that may stand between a route's subject and its verb; never a negation. */
const ROUTE_AUX = '(?:(?:will|are|be|being|now|currently|automatically)\\s+)*';
/** The ids requests are said to go to, in code marks, joined by commas, "and" or "or". */
const ROUTE_IDS = '`[^`]+`(?:(?:,| and|, and| or)\\s+`[^`]+`)*';
/**
 * The two forms of a sentence that limits a route to existing projects: "API requests to `x` from existing projects automatically
 * route to `y`" (Google's page read 2026-12-20; "from existing projects to `x`" is read too), and "routes API requests from
 * existing projects to `y`" (the verb first, as the page's other routed cells have it). The phrase stands between the requests and
 * the route, so one said of anything else is no match.
 */
const ROUTE_LIMITED = [
  new RegExp(`\\brequests(?:\\s+to\\s+(?<ids>${ROUTE_IDS}))?\\s+from\\s+existing\\s+projects(?:\\s+to\\s+(?<after>${ROUTE_IDS}))?\\s+${ROUTE_AUX}(?:re)?route[sd]?\\s+to\\s+(?:the replacement model,\\s+)?\`(?<to>[^\`]+)\``, 'gi'),
  new RegExp(`\\b(?:re)?rout(?:e|es|ing)\\s+(?:API\\s+)?requests(?:\\s+to\\s+(?<ids>${ROUTE_IDS}))?\\s+from\\s+existing\\s+projects\\s+to\\s+(?:the replacement model,\\s+)?\`(?<to>[^\`]+)\``, 'gi'),
];

/**
 * 0.4.13: does the page limit this row's route to existing projects? When its words, in the row's line or in the notice above it,
 * say in the sentence that states the route that the requests routed to the row's target are those "from existing projects". Read
 * from the page's words, never from the id; a negated route, another target, or other ids named as the requests' is no match. The
 * card's title and `--model-facts` then name the limit where they say where the requests route.
 * @param {{ id: string, quote: string, notice?: string, routesTo?: string }} row
 */
export function routesExistingProjectsOnly(row) {
  if (!row.routesTo) return false;
  return [row.quote, row.notice ?? ''].some((s) => {
    const t = matchForm(s).replace(ROUTE_NEGATED, (m) => ' '.repeat(m.length));
    return ROUTE_LIMITED.some((re) =>
      [...t.matchAll(re)].some(({ groups: g }) => g.to === row.routesTo && [g.ids, g.after].every((ids) => ids === undefined || ids.includes(`\`${row.id}\``))),
    );
  });
}

/**
 * 0.4.14 (R6): the words of a routed row (its line, or the notice above it) that may limit its route and are in no form
 * `routesExistingProjectsOnly` reads: "existing projects", "existing customers" or "new projects"; undefined when there are
 * none, when the limit is read, and for a row that does not route. The generator stops on one, so a route is never said of
 * every request where the page may limit it.
 * @param {{ id: string, quote: string, notice?: string, routesTo?: string }} row
 */
export function routeLimitUnread(row) {
  if (!row.routesTo || routesExistingProjectsOnly(row)) return undefined;
  const t = matchForm(`${row.quote} ${row.notice ?? ''}`).replace(/\*\*/g, '');
  return /\b(?:existing projects|existing customers|new projects)\b/i.exec(t)?.[0].toLowerCase();
}

/**
 * 0.4.11 (R3): the sentences of a callout's text (flattened): split after a full stop, a "!" or a "?" that a space follows,
 * so the full stop of a version ("3.5") or of an address does not end one.
 * @param {string} text
 */
export function calloutSentences(text) {
  return flat(text).split(/(?<=[.!?])\s+/);
}

/**
 * 0.4.11 (R3): does the callout give this row's date with its id, as the page writes both, in one sentence? The id in code
 * marks and the date cell (a date and nothing else) inside the same sentence of the callout.
 * @param {string} notice  @param {{ id: string, dateText?: string }} row
 */
export function noticeDates(notice, row) {
  const d = flat((row.dateText ?? '').replace(/\*\*/g, ''));
  if (!GOOGLE_DATE_CELL.test(d)) return false;
  return calloutSentences(notice).some((s) => s.includes(`\`${row.id}\``) && s.includes(d));
}

/**
 * 0.4.9 (R2): may the generator keep this notice on its row? It gives the row's route target (in code marks), and either
 * the row's date as the page writes it (noticeHolds) or no date at all. On the page read 2026-12-03 both notices of the
 * routed Gemini 2.5 ids say in the present tense that the requests route, and name no date; a notice that names another
 * date than its row's still stops the generator. The card quotes the row beside any notice that does not hold its date
 * (noticeHolds), so the date is printed from the row.
 * @param {string} notice  @param {{ routesTo?: string, dateText?: string }} row
 */
export function noticeKept(notice, row) {
  if (noticeHolds(notice, row)) return true;
  return !!row.routesTo && flat(notice).includes(`\`${row.routesTo}\``) && !GOOGLE_DATE.test(flat(notice));
}

/**
 * R1, R2: the notices of Google's page, read from its callouts and its tables — `notices`, one per routed row a callout
 * names: { id, section, notice }; `stops`, a callout this version does not read, in words with its text and its rows; and
 * `notes`, what was read and not written. A callout that names no id is no row's notice. A callout under a section heading
 * is the notice of each row of the table under the same heading that it names and whose requests route (the replacement
 * cell says so); an id it names that is a route target of one of those rows is read as the target. Stops: a callout above
 * every section that names an id; an id with no row under the callout's heading and not a route target there; a callout
 * that names rows of which none routes; a notice that does not hold its row's target and date; a row named by two callouts.
 * 0.4.11 (R3): a callout that names rows of which none routes is the notice of each of them whose date it gives with its id
 * in one sentence (noticeDates), marked `dated: true`; it stops only when it is the notice of none of them. In such a
 * callout an id with no row under its heading does not stop it: it is noted (no row on any table: not an id; a row
 * elsewhere: named beside the row).
 * @param {string} dep the page's text, as pageTextOf gives it
 */
export function googleNotices(dep) {
  const tables = googleModelRows(dep).filter((r) => /`/.test(r.cells[0] ?? ''));
  const notices = [];
  const stops = [];
  const notes = [];
  const lineOf = (r) => googleRowCells(r).join(' | ');
  for (const c of googleCallouts(dep)) {
    const ids = [...new Set([...c.text.matchAll(/`([^`]+)`/g)].map((m) => m[1]).filter((t) => TABLE_ID.test(t)))];
    if (ids.length === 0) continue;
    const where = c.h2 === null ? 'above every "## " heading' : `under "## ${c.h2}${c.h3 ? ` › ${c.h3}` : ''}"`;
    if (c.h2 === null) {
      stops.push(`a callout ${where} names ${ids.map((i) => `\`${i}\``).join(', ')}; this version reads a notice under a section heading only\n  notice: ${c.text}`);
      continue;
    }
    // 0.4.9 (R2): a callout under a "## " heading with no "### " above it reads the tables of its whole "## " section: its
    // own table first, then those under its "### " headings. On the page read 2026-12-03 the callouts for `gemini-2.5-pro`
    // and `gemini-2.5-flash` stay under "## Gemini 2.5 Pro models" and "## Gemini 2.5 Flash models" while their rows moved
    // under "### Deprecated models" of the same section. A callout under a "### " heading reads that table only, as before.
    const own = tables.filter((r) => r.h2 === c.h2 && (r.h3 ?? null) === c.h3);
    const section = c.h3 === null ? [...own, ...tables.filter((r) => r.h2 === c.h2 && r.h3 !== null)] : own;
    // 0.4.13 (R3): a row is a callout's by its model cell's ids (until 0.4.13 by any code span of the cell, a qualifier too)
    const rowOf = (id) => section.find((r) => modelCell(r.cells[0]).ids.includes(id));
    // 0.4.11 (R2): the one route reading (until 0.4.11 `/rout/i`, so a cell that says requests are not rerouted routed)
    const idOf = (r) => modelCell(r.cells[0]).ids[0] ?? '';
    const routeOf = (r) => googleRoute(r.cells[3] ?? '', idOf(r)).to;
    const named = ids.map((id) => ({ id, r: rowOf(id) })).filter((x) => x.r);
    const routed = named.filter((x) => routeOf(x.r));
    const targets = new Set(section.map(routeOf).filter(Boolean));
    const stray = ids.filter((id) => !rowOf(id) && !targets.has(id));
    const rowsText = named.map((x) => `\n  row: ${lineOf(x.r)}`).join('');
    // 0.4.11 (R3): a callout that names rows of its section, none of which routes, is the notice of each of them whose date
    // cell is a date and whose id stands with that date in one sentence of the callout; of no other row. A code-marked token
    // with no row on any table of the page is not an id; an id with a row elsewhere on the page is one the page names beside
    // the row; both are noted, neither stops. A callout that is by this rule the notice of none of the rows it names stops.
    if (routed.length === 0 && named.length > 0) {
      const dated = named.filter((x) => noticeDates(c.text, { id: x.id, dateText: x.r.cells[2] ?? '' }));
      if (dated.length === 0) {
        stops.push(
          `a callout ${where} names ${named.map((x) => `\`${x.id}\``).join(', ')}, a row whose requests do not route, and gives the date of none of them with its id in one sentence; this version reads a notice above a routed row, or one that gives the shutdown date of a row with no route\n  notice: ${c.text}${rowsText}`,
        );
        continue;
      }
      for (const { id, r } of dated) {
        if (notices.some((n) => n.id === id)) {
          stops.push(`\`${id}\` is named by a second callout ${where}; this version reads one notice per row\n  notice: ${c.text}`);
          continue;
        }
        notices.push({ id, section: r.h3 ? `${r.h2} › ${r.h3}` : r.h2, notice: c.text, dated: true });
      }
      for (const { id } of named.filter((x) => !dated.includes(x)))
        notes.push(`google: also named by the notice ${where}: \`${id}\`, a row of that table whose shutdown date the notice does not give with its id in one sentence; it is not that row's notice`);
      // 0.4.11 (Amendment A, ruling 4): R3's "on a table of the page" is read as "the model id of a row" (a row's first
      // cell), not any cell: `BidiGenerateMusic` stands in Lyria's replacement cell and is still not an id
      const onTables = new Set(tables.flatMap((r) => modelCell(r.cells[0]).ids));
      for (const id of stray)
        notes.push(
          onTables.has(id)
            ? `google: the notice ${where} names \`${id}\`, which has a row elsewhere on the page; read as named beside the row, not as its notice`
            : `google: the notice ${where} names \`${id}\`, which has no row on any table of the page; not read as an id`,
        );
      continue;
    }
    if (stray.length)
      stops.push(
        `a callout ${where} names ${stray.map((i) => `\`${i}\``).join(', ')}, ${stray.length === 1 ? 'which has no row in that section\'s table and is no row\'s route target there' : 'which have no row in that section\'s table and are no row\'s route target there'}\n  notice: ${c.text}${rowsText}`,
      );
    // a callout that names no row of its section (0.4.11: one that names rows, none routed, is read above)
    if (routed.length === 0) continue;
    for (const { id, r } of routed) {
      const to = routeOf(r);
      if (!noticeKept(c.text, { routesTo: to, dateText: r.cells[2] ?? '' })) {
        stops.push(`the notice ${where} names \`${id}\` and does not give its row's route target \`${to}\` and its date "${flat(r.cells[2] ?? '')}" (or, 0.4.9, the target and no date)\n  notice: ${c.text}\n  row: ${lineOf(r)}`);
        continue;
      }
      if (notices.some((n) => n.id === id)) {
        stops.push(`\`${id}\` is named by a second callout ${where}; this version reads one notice per row\n  notice: ${c.text}`);
        continue;
      }
      // 0.4.9 (R2): the section is the row's own (until 0.4.9 the callout's, which was the same)
      notices.push({ id, section: r.h3 ? `${r.h2} › ${r.h3}` : r.h2, notice: c.text });
    }
    for (const { id } of named.filter((x) => !routeOf(x.r)))
      notes.push(`google: the notice ${where} also names \`${id}\`, a row of that table whose requests do not route; it is not that row's notice`);
  }
  return { notices, stops, notes };
}

// ── 0.4.6 (R6): the generator's table parsers, exported ─────────────────
// scripts/build-ledger.mjs reads every table row through these (until 0.4.6 the same loops were inline in it), and
// scripts/table-sweep.mjs reads the ids of each provider's tables through them, never through the ledger.

/** Anthropic's "## Model status" table, row by row, as the generator reads it: { id, state, dep, ret, line }. */
export function anthropicStatusRows(text) {
  const out = [];
  let inTable = false;
  // 0.4.12 (R3): a line's empty anchors are not part of it, so the generator stores its quote without them
  for (const ln of unanchored(text).split('\n')) {
    if (ln.startsWith('## Model status')) inTable = true;
    else if (ln.startsWith('## ') && inTable) inTable = false;
    if (!inTable) continue;
    const m = /^\|\s*(claude-[a-z0-9.-]+)\s*\|\s*([A-Za-z]+)\s*\|\s*([^|]+?)\s*\|\s*([^|]+?)\s*\|\s*$/.exec(ln);
    if (!m) continue;
    out.push({ id: m[1], state: m[2], dep: m[3], ret: m[4], line: ln.trim() });
  }
  return out;
}

/**
 * Anthropic's "## Deprecation history" tables, row by row in page order, as the generator reads them:
 * { id, qualifier, retirementText, replacement, note, section, line } — `replacement` the cell without its code marks: one id, or
 * (0.4.14, R4) several joined by commas and "or", in the page's order, as an OpenAI row keeps them ("claude-opus-5-6 or
 * claude-opus-5-5"); `section` the "### " heading above the row, `note` the
 * "This model was / These models were retired <date>." sentence under that heading, when there is one.
 */
export function anthropicHistoryRows(text) {
  const out = [];
  let section = null;
  let note = null;
  let inHistory = false;
  for (const ln of unanchored(text).split('\n')) {
    if (ln.startsWith('## Deprecation history')) inHistory = true;
    else if (ln.startsWith('## ') && inHistory) inHistory = false;
    if (!inHistory) continue;
    if (ln.startsWith('### ')) {
      section = ln.slice(4).trim();
      note = null;
      continue;
    }
    const nm = /(This model was|These models were) retired ([A-Z][a-z]+ \d{1,2}, \d{4})\./.exec(ln);
    if (nm) note = nm[0];
    // 0.4.13 (R3): the model cell through modelCell, so a qualifier after the id is kept as one
    const rm = /^\|\s*([^|]+?)\s*\|\s*(`[^`]+`(?:\s*\(\s*`[^`]+`\s*\))?)\s*\|\s*(`[^`]+`(?:(?:, or|,| or) `[^`]+`)*)\s*\|\s*$/.exec(ln);
    if (!rm) continue;
    const { shape, ids, qualifier } = modelCell(rm[2]);
    // 0.4.14 (R6): a cell of a form modelCell does not know is left out here, so the generator stops on its line (modelCellStops)
    if (shape === 'unknown') continue;
    out.push({ id: ids[0], ...(qualifier ? { qualifier } : {}), retirementText: rm[1], replacement: rm[3].replace(/`/g, ''), note, section, line: ln.trim() });
  }
  return out;
}

/** The part of OpenAI's page a line stands in, from the line and the part above it: 'upcoming', 'past', or null where no table is read. */
function openaiPart(ln, part) {
  if (ln.startsWith('## Upcoming deprecations')) return 'upcoming';
  if (ln.startsWith('## Past deprecations')) return 'past';
  if (ln.startsWith('### Plain-text aliases')) return null;
  return ln.startsWith('## ') && !/deprecations/i.test(ln) ? null : part;
}

/**
 * OpenAI's deprecations tables (under "## Upcoming deprecations" and "## Past deprecations"), each data row as the
 * generator reads it: { part, section, header, cells, line } — `header` the table's column names in lower case,
 * `section` the "###"/"####" heading above the table, if any.
 */
export function openaiTableRows(text) {
  const out = [];
  let part = null;
  let section = null;
  let header = null;
  // 0.4.12 (R3): OpenAI's page puts an empty anchor into the model cell of a table line (`<a id="…"></a>\`tts-1\``, read
  // 2026-12-14); the line and its cells are read without it, so a cell still begins with its id and the generator stores
  // the line without it
  for (const ln of unanchored(text).split('\n')) {
    part = openaiPart(ln, part);
    if (!part) continue;
    if (ln.startsWith('### ') || ln.startsWith('#### ')) {
      section = ln.replace(/^#+\s*/, '').trim();
      header = null;
      continue;
    }
    if (!ln.startsWith('|')) {
      header = null;
      continue;
    }
    const cells = ln.split(/(?<!\\)\|/).slice(1, -1).map((c) => c.replace(/\\\|/g, '|').trim());
    if (cells.every((c) => /^-+$/.test(c))) continue;
    if (!header) {
      header = cells.map((c) => c.toLowerCase());
      continue;
    }
    out.push({ part, section, header, cells, line: ln.trim() });
  }
  return out;
}

// ── 0.4.13 (R3): a model cell, read for the id that is the model ────────
/** A cell that opens with the model's display name, its snapshots in a parenthesis ("GPT-4o (`gpt-4o-2024-08-06`, …"): the name. */
const DISPLAY_CELL = /^([A-Z][A-Za-z0-9.\- ]*?) \(`/;

/**
 * 0.4.13 (R3): the one reading of a table's model cell, shared by every place that takes ids from one (the generator, the
 * notices, `tableIds` for the table sweep and the second rows, the drift script). `shape` says what the cell is:
 *  - 'none': no code span (a header cell, "Agent Builder");
 *  - 'one': one code span, whatever text stands beside it;
 *  - 'qualified': a code span followed by a parenthesis that holds one code span and nothing else
 *    ("`gemini-live-duplex-1` (`v1beta`)", Google's page read 2026-12-20): the first is the id; the second is the page's
 *    `qualifier` of it, never an id (until 0.4.13 `tableIds` gave both as ids, so the table sweep called `v1beta` a model
 *    this check does not recognise);
 *  - 'list': code spans joined by commas ("`gpt-5`, `gpt-5-2025-08-07`");
 *  - 'including': an id, then the ids the page says it includes ("`gpt-4-0125-preview` (including `…` and `…`, which …)");
 *  - 'display': a display name and its snapshots in a parenthesis, joined by commas;
 *  - 'unknown': two code spans or more in any other form; `ids` is every span, so nothing on the page goes unsaid, and the
 *    generator stops on it (`modelCellStops`).
 * Links are reduced to their text and empty anchors removed first.
 * @param {string} cell the cell as the page writes it
 * @returns {{ shape: 'none' | 'one' | 'qualified' | 'list' | 'including' | 'display' | 'unknown', ids: string[], qualifier?: string }}
 */
export function modelCell(cell) {
  const c = flat(unlinked(unanchored(cell ?? '')));
  const ids = [...c.matchAll(/`([^`]+)`/g)].map((m) => m[1]);
  if (ids.length === 0) return { shape: 'none', ids };
  if (ids.length === 1) return { shape: 'one', ids };
  // 0.4.14 (R6): a parenthesised span that begins with the id is a snapshot of it, not a qualifier ("`gpt-x` (`gpt-x-2027-01-01`)"):
  // unknown, so the generator stops (until 0.4.14 the snapshot was dropped without a word)
  if (/^`[^`]+` ?\( ?`[^`]+` ?\)[^`]*$/.test(c) && !ids[1].startsWith(ids[0])) return { shape: 'qualified', ids: [ids[0]], qualifier: ids[1] };
  if (/^`[^`]+`(?: ?, ?`[^`]+`)+$/.test(c)) return { shape: 'list', ids };
  if (/^`[^`]+` ?\(including `[^`]+`(?:(?:,| and|, and) `[^`]+`)*[^`]*\)$/.test(c)) return { shape: 'including', ids };
  if (DISPLAY_CELL.test(c) && /^[^`]*`[^`]+`(?: ?, ?`[^`]+`)+\)[^`]*$/.test(c)) return { shape: 'display', ids };
  return { shape: 'unknown', ids };
}

/** 0.4.13 (R3): does an OpenAI cell name a model (an id or a display name first), not a feature ("Fine-tuning on `ada`")? */
const namesModel = (cell) => cell.startsWith('`') || DISPLAY_CELL.test(cell);

/**
 * 0.4.13 (R3): the rows of a provider's tables whose model cell is not a shape this version reads, in words; [] when every one
 * is. The generator stops on any, as it does on a state word it does not know, so a row is never read for the wrong id and
 * never dropped without a word. A Google or an Anthropic row is one model's, so a cell of several ids is not known there;
 * an Anthropic row its two parsers did not take at all is one of these too.
 * @param {string} file the saved file name  @param {string} text the page's text, as pageTextOf gives it
 * @returns {string[]}
 */
export function modelCellStops(file, text) {
  const out = [];
  const add = (cell, table, line) => out.push(`the model cell "${cell}" under "${table}" is not a shape this version reads\n  row: ${line}`);
  if (file === 'google-deprecations.html') {
    for (const r of googleModelRows(text))
      if (!['none', 'one', 'qualified'].includes(modelCell(r.cells[0]).shape)) add(r.cells[0], `## ${r.h2 ?? ''}${r.h3 ? ` › ${r.h3}` : ''}`, googleRowCells(r).join(' | '));
  } else if (file === 'openai-deprecations.md') {
    for (const r of openaiTableRows(text)) {
      const c = openaiColumns(r.header);
      const cell = c.date === -1 || c.model === -1 ? '' : (r.cells[c.model] ?? '');
      if (namesModel(cell) && modelCell(cell).shape === 'unknown') add(cell, r.part === 'upcoming' ? '## Upcoming deprecations' : '## Past deprecations', r.line);
    }
  } else if (file === 'anthropic-deprecations.md') {
    for (const [heading, column, read] of [
      ['Model status', 'API model name', anthropicStatusRows(text)],
      ['Deprecation history', 'Deprecated model', anthropicHistoryRows(text)],
    ]) {
      const lines = new Set(read.map((r) => r.line));
      for (const t of mdTables((mdSection(unanchored(text), heading) ?? []).map((l) => l.trim()))) {
        const i = t.header.findIndex((h) => h.toLowerCase() === column.toLowerCase());
        if (i === -1) continue;
        t.lines.forEach((l, k) => {
          if (!lines.has(l)) add(t.rows[k][i] ?? '', `## ${heading}`, l);
        });
      }
    }
  }
  return out;
}

/** The columns of an OpenAI deprecations table the generator reads, by index (-1 when the table has none). */
export function openaiColumns(header) {
  return {
    date: header.findIndex((h) => h.includes('shutdown date')),
    model: header.findIndex((h) => /model|system/.test(h) && !/price|replacement|substitute/.test(h)),
    replacement: header.findIndex((h) => /replacement|substitute/.test(h)),
    notice: header.findIndex((h) => h.includes('notice date')),
    status: header.findIndex((h) => h === 'status'),
  };
}

/** A model id as the generator accepts one from a table cell's code marks. */
export const TABLE_ID = /^[a-z0-9][a-z0-9.:-]*$/i;

/**
 * Every model id on a provider's deprecation tables, row by row, read by the parsers above (never from the ledger):
 * { id, table, line, kind } — the ids as `modelCell` reads the cell (0.4.13, R3), `table` the table in words; `kind` 'model' for a model cell the generator writes rows
 * from, 'feature' for an id inside an OpenAI cell the generator skips as not a model ("New fine-tuning training on
 * `babbage-002`"). Pages with no tables (the release notes, DeepSeek's pages, the model pages) give none.
 * @param {string} file the saved file name  @param {string} text the page's text, as pageTextOf gives it
 */
export function tableIds(file, text) {
  const out = [];
  if (file === 'anthropic-deprecations.md') {
    for (const r of anthropicStatusRows(text)) out.push({ id: r.id, table: '## Model status', line: r.line, kind: 'model' });
    for (const r of anthropicHistoryRows(text)) out.push({ id: r.id, table: `## Deprecation history${r.section ? ` › ${r.section}` : ''}`, line: r.line, kind: 'model' });
  } else if (file === 'openai-deprecations.md') {
    for (const r of openaiTableRows(text)) {
      const c = openaiColumns(r.header);
      if (c.date === -1 || c.model === -1) continue;
      const cell = r.cells[c.model] ?? '';
      const model = namesModel(cell);
      const ids = modelCell(cell).ids.filter((id) => TABLE_ID.test(id));
      const table = `${r.part === 'upcoming' ? '## Upcoming deprecations' : '## Past deprecations'}${r.section ? ` › ${r.section}` : ''}`;
      for (const id of ids) out.push({ id, table, line: r.line, kind: model ? 'model' : 'feature' });
    }
  } else if (file === 'google-deprecations.html') {
    for (const r of googleModelRows(text)) {
      const { ids } = modelCell(r.cells[0]);
      const table = `## ${r.h2 ?? ''}${r.h3 ? ` › ${r.h3}` : ''}`;
      for (const id of ids) out.push({ id, table, line: googleRowCells(r).join(' | '), kind: 'model' });
    }
  }
  return out;
}

/** The four cells of a Google table row that a ledger row quotes, in order (model, the second column, shutdown, replacement). */
export function googleRowCells(r) {
  return [r.cells[0], r.cells[1] ?? '', r.cells[2] ?? '', r.cells[3] ?? ''];
}

/**
 * A saved page's text as every caller checks against it: HTML through htmlToText, markdown as it is.
 * 0.4.12 (R1): Google's deprecations page through googlePageText, which reads it in either of its two forms (until 0.4.12
 * through htmlToText, which removes every tag, and with them the tables of the form of 2026-12-15).
 */
export function pageTextOf(file, raw) {
  if (file === 'google-deprecations.html') return googlePageText(raw);
  return file.endsWith('.html') ? htmlToText(raw) : raw;
}

// ── 0.4.3 (R3): the shape this version expects of each page ─────────────
// Derived from the ten pages as fetched for the 0.4.3 build (2026-11-16T22:54:38–41Z). Each entry
// names the pieces the generator reads a row from: a table's column names, the headings its rows sit
// under, a non-empty status word. A page that misses any piece is not the page this version reads —
// the generator stops on it, and the run-time read treats it as unread (a consent page, a login page,
// another page's body, or a rewrite of the page).

const mdCells = (ln) =>
  ln
    .split(/(?<!\\)\|/)
    .slice(1, -1)
    .map((c) => c.replace(/\\\|/g, '|').trim());
const isSeparator = (cells) => cells.length > 0 && cells.every((c) => /^:?-+:?$/.test(c));
/** The markdown section under `## <heading>` (to the next `## `), as lines; undefined when the heading is absent. */
function mdSection(text, heading) {
  const lines = text.split('\n');
  const i = lines.findIndex((l) => l.trim() === `## ${heading}`);
  if (i === -1) return undefined;
  const out = [];
  for (const l of lines.slice(i + 1)) {
    if (l.startsWith('## ')) break;
    out.push(l);
  }
  return out;
}
/** Every markdown table in some lines: { header, rows, lines } — `lines` the rows as written (0.4.13). */
function mdTables(lines) {
  const tables = [];
  let cur = null;
  for (const l of lines) {
    if (!l.startsWith('|')) {
      cur = null;
      continue;
    }
    const cells = mdCells(l);
    if (isSeparator(cells)) continue;
    if (!cur) {
      cur = { header: cells, rows: [], lines: [] };
      tables.push(cur);
    } else {
      cur.rows.push(cells);
      cur.lines.push(l);
    }
  }
  return tables;
}
const cols = (c) => c.map((x) => `"${x}"`).join(', ');
/** The miss for a table header, or a row in a header's place, that this version does not know, in words. */
const headerMiss = (cells) => `a table header in the known columns (found ${cells.length ? cols(cells) : 'none'})`;

/** A markdown section whose first table has exactly these columns; `status` names a column every row must fill with a word. */
function mdTableExpect(text, heading, columns, status) {
  const sec = mdSection(text, heading);
  if (!sec) return [`the heading "## ${heading}"`];
  const t = mdTables(sec)[0];
  if (!t || !sameColumns(t.header, columns)) return [`a table under "## ${heading}" with the columns ${cols(columns)}`];
  if (t.rows.length === 0) return [`a row in the table under "## ${heading}"`];
  if (status !== undefined) {
    const i = columns.indexOf(status);
    if (t.rows.some((r) => !/^[A-Za-z][A-Za-z ]*$/.test((r[i] ?? '').replace(/\*\*/g, '').trim())))
      return [`a "${status}" word on every row of the table under "## ${heading}"`];
  }
  return [];
}

// ── 0.4.4 (R6): each page's own title, read where the page writes it ────
/** A markdown page's front-matter `title:` (Anthropic's page carries its title there and has no "# " heading). */
const frontMatterTitle = (text) => (text.startsWith('---\n') ? /^title:[ \t]*(.+?)[ \t]*$/m.exec(text.slice(4, text.indexOf('\n---', 4)))?.[1] : undefined);
/** The page's first "# " heading (OpenAI's markdown pages; Google's pages, as htmlToText gives them). */
const firstHeading = (text) => /^# (.+?)\s*$/m.exec(text)?.[1];
/** The page's <title>, which htmlToText leaves as the first line (DeepSeek's pages). */
const firstLine = (text) => text.split('\n')[0];
const DEEPSEEK_SUFFIX = / \| DeepSeek API Docs$/;
/** The title this version expects of each OpenAI model page it reads, by the model id in its address (read 2026-11-17T23:17:08Z). */
export const OPENAI_MODEL_TITLE = { 'gpt-4o': 'GPT-4o', 'gpt-4o-mini': 'GPT-4o mini', 'gpt-4.1': 'GPT-4.1', 'gpt-4.1-mini': 'GPT-4.1 mini' };
const modelIdOf = (file) => /^openai-model-([a-z0-9.-]+)\.md$/.exec(file)?.[1];
/** The miss for a title that is not the one expected, in words. */
const titleMiss = (expected, got) => (got === expected ? [] : [`the title "${expected}" (found ${got === undefined ? 'none' : `"${got}"`})`]);

/**
 * What this version expects of each page, in words (for the report and a refusal), and the check.
 * Keys are the saved file names (pageFileOf); `openai-model-*.md` stands for each OpenAI model page.
 *
 * 0.4.4 (R6): each entry also says where the page writes its title (`title`), the title it expects (part of
 * the shape: a page whose title changed is not the page this version reads), and how the card names the page
 * (`name`, made from the title the ledger's source list carries: the title itself, or a plain description
 * that does not contradict it).
 */
export const PAGE_SHAPES = {
  'anthropic-deprecations.md': {
    expects: [
      'the title "Model deprecations" (its front matter)',
      'under "## Model status", a table with the columns "API model name", "Current state", "Deprecated", "Tentative retirement date", a state word on every row',
      'under "## Deprecation history", a table with the columns "Retirement date", "Deprecated model", "Recommended replacement"',
    ],
    title: frontMatterTitle,
    expectedTitle: () => 'Model deprecations',
    name: (t) => `${t.toLowerCase()} page`,
    misses(text) {
      const m = mdTableExpect(text, 'Model status', ['API model name', 'Current state', 'Deprecated', 'Tentative retirement date'], 'Current state');
      const sec = mdSection(text, 'Deprecation history');
      const h = !sec
        ? ['the heading "## Deprecation history"']
        : mdTables(sec).some((t) => sameColumns(t.header, ['Retirement date', 'Deprecated model', 'Recommended replacement']))
          ? []
          : ['a table under "## Deprecation history" with the columns "Retirement date", "Deprecated model", "Recommended replacement"'];
      return [...titleMiss('Model deprecations', frontMatterTitle(text)), ...m, ...h];
    },
  },
  'openai-deprecations.md': {
    expects: [
      'the title "Deprecations" (its "# " heading)',
      'under "## Upcoming deprecations", a table with the columns "Shutdown date", "Affected model", "Status", "Recommended replacement", "Notice date", a status word on every row',
      'under "## Past deprecations", a table with the columns "Shutdown date", "Affected model or feature", "Listed replacement", "Notice date"',
    ],
    title: firstHeading,
    expectedTitle: () => 'Deprecations',
    name: (t) => `${t.toLowerCase()} page`,
    misses(text) {
      return [
        ...titleMiss('Deprecations', firstHeading(text)),
        ...mdTableExpect(text, 'Upcoming deprecations', OPENAI_READ[0], 'Status'),
        ...mdTableExpect(text, 'Past deprecations', OPENAI_READ[1]),
      ];
    },
  },
  'openai-model-*.md': {
    expects: [
      'the title the model\'s own page carries (its "# " heading: GPT-4o, GPT-4o mini, GPT-4.1, GPT-4.1 mini)',
      'Amendment B1, 0.4.4 (R5): exactly one "Model ID:" line, and it is "Model ID: `<id>`" for the model the URL names (<id> = the URL\'s last segment without ".md")',
      'a "Status: <word>" line',
    ],
    title: firstHeading,
    expectedTitle: (file) => OPENAI_MODEL_TITLE[modelIdOf(file)],
    name: (t) => `model page for ${t}`,
    misses(text, file = '') {
      const out = [];
      const id = modelIdOf(file);
      const expected = OPENAI_MODEL_TITLE[id];
      if (expected === undefined) out.push(`a model page this version reads (${file || 'no file'} is not one)`);
      else out.push(...titleMiss(expected, firstHeading(text)));
      // Amendment B1: the page is the page asked for — its own id line names the model the URL names. Another deprecated
      // model's page has the same shape and the same "Status: Deprecated", and must not confirm this model's rows.
      // 0.4.4 (R5): and there is exactly one such line — a page with two is not judged by the first.
      const lines = [...text.matchAll(/^Model ID:.*$/gm)].map((m) => m[0]);
      const ids = lines.map((l) => /^Model ID: `([^`]+)`\s*$/.exec(l)?.[1]);
      if (!id || lines.length !== 1 || ids[0] !== id)
        out.push(
          `exactly one "Model ID: \`${id ?? '<id>'}\`" line (found ${
            lines.length === 0 ? 'none' : lines.map((l, i) => (ids[i] === undefined ? `"${l}"` : `\`${ids[i]}\``)).join(' and ')
          })`,
        );
      if (!/^Status: [A-Za-z]/m.test(text)) out.push('a "Status: <word>" line');
      return out;
    },
  },
  'google-deprecations.html': {
    expects: [
      'the title "Gemini deprecations" (its "# " heading)',
      // 0.4.12 (R2): the markup is named, so the next change of form is read from a refusal alone
      'its tables in one markup: `{% table %}` … `{% /table %}` with "* " cell lines (the form served until 2026-12-14), or `<table>` … `</table>` with one header row in each `<thead>` (the form served since 2026-12-15); never both',
      'tables whose header row is "Model | Release date | Shutdown date | Recommended replacement" (or "Agent | …" with the same three columns after it), at least one of the first; and (0.4.14) a table whose header row is "Feature or field | Deprecation date | Removal date | Recommended replacement", which names no model',
      'a "## " heading over every table',
      'a "### Deprecated models" heading',
      '0.4.15: a table with any other header is not read; it stops the generator and the drift script, and a run of the check reads the rest of the page, unless the table is one of models with its header changed',
    ],
    title: firstHeading,
    expectedTitle: () => 'Gemini deprecations',
    name: (t) => `${t} page`,
    misses(text, _file, whole = text) {
      // 0.4.15 (R1): `text` is the page without the tables this version does not read (`pageShapeMisses`, `pageForRun`)
      const tables = googleTables(text);
      const out = [...titleMiss('Gemini deprecations', firstHeading(text))];
      // 0.4.12 (R1, R2): which table markup the page holds decides its form; both, or neither, is not this page
      // (0.4.15: of the tables this version reads; of every table when it reads none, so the refusal still names the markup)
      const m = googleTableMarkups(tables.length ? text : whole);
      const found = `found ${m.markdoc} \`{% table %}\` and ${m.html} \`<table>\``;
      if (m.markdoc && m.html) out.push(`tables in one markup, \`{% table %}\` (the form of 2026-12-14) or \`<table>\` (the form of 2026-12-15), not both (${found})`);
      else if (!m.markdoc && !m.html) out.push(`a table in \`{% table %}\` markup (the form of 2026-12-14) or \`<table>\` markup (the form of 2026-12-15) (found neither)`);
      else if (m.heads.some((n) => n !== 1))
        out.push(`one header row in the \`<thead>\` of every \`<table>\` (found ${m.heads.map((n) => `${n}`).join(', ')} across ${m.html} tables)`);
      const markup = m.html && !m.markdoc ? ' (in the `<table>` markup it holds)' : m.markdoc && !m.html ? ' (in the `{% table %}` markup it holds)' : '';
      if (!tables.some((t) => sameColumns(t.rows[0].cells, GOOGLE_MODEL_HEADERS[0])))
        out.push(`a table whose header row is ${cols(GOOGLE_MODEL_HEADERS[0])}${markup}`);
      // 0.4.14 (R1): in a table of models a row with no code mark in its first cell is its header or is odd (a table whose own
      // header is in neither list is `tablesNotRead`'s to say)
      const odd = tables.flatMap((t) => (t.kind === 'models' ? t.rows.filter((r) => !/`/.test(r.cells[0] ?? '')) : [])).find((r) => googleTableKind(r.cells) !== 'models');
      if (odd) out.push(headerMiss(odd.cells));
      if (tables.length === 0 || tables.some((t) => !t.rows[0].h2)) out.push('a "## " heading over every table');
      if (!/^### Deprecated models/m.test(text)) out.push('a "### Deprecated models" heading');
      return out;
    },
  },
  'google-changelog.html': {
    expects: ['the title "Release notes" (its "# " heading)', 'dated "## <Month> <D>, <YYYY>" headings', 'a "**Model updates:**" label under one of them'],
    title: firstHeading,
    expectedTitle: () => 'Release notes',
    name: (t) => `${t.toLowerCase()} page`,
    misses(text) {
      const out = [...titleMiss('Release notes', firstHeading(text))];
      if (!/^## [A-Z][a-z]+ \d{1,2},? \d{4}/m.test(text)) out.push('a dated "## <Month> <D>, <YYYY>" heading');
      if (!/^\*\*Model updates:\*\*/m.test(text)) out.push('a "**Model updates:**" label');
      return out;
    },
  },
  'deepseek-updates.html': {
    expects: ['the title "Change Log | DeepSeek API Docs" (its <title>)', '"Date: YYYY-MM-DD" entry headings'],
    title: firstLine,
    expectedTitle: () => 'Change Log | DeepSeek API Docs',
    name: (t) => t.replace(DEEPSEEK_SUFFIX, '').toLowerCase(),
    misses(text) {
      const out = [...titleMiss('Change Log | DeepSeek API Docs', firstLine(text))];
      if (!/^Date: \d{4}-\d{2}-\d{2}/m.test(text)) out.push('a "Date: YYYY-MM-DD" entry heading');
      return out;
    },
  },
  'deepseek-first-api-call.html': {
    expects: ['the title "Your First API Call | DeepSeek API Docs" (its <title>; the page served at https://api-docs.deepseek.com/)', 'the parameter table\'s "base_url (OpenAI)" row'],
    title: firstLine,
    expectedTitle: () => 'Your First API Call | DeepSeek API Docs',
    name: (t) => `“${t.replace(DEEPSEEK_SUFFIX, '')}” page`,
    misses(text) {
      const out = [...titleMiss('Your First API Call | DeepSeek API Docs', firstLine(text))];
      if (!text.includes('base_url (OpenAI)')) out.push('the parameter table\'s "base_url (OpenAI)" row');
      return out;
    },
  },
};

/** The shape entry for a saved file name, or undefined for a file this version does not read. */
export function pageShapeOf(file) {
  return PAGE_SHAPES[file] ?? (/^openai-model-[a-z0-9.-]+\.md$/.test(file) ? PAGE_SHAPES['openai-model-*.md'] : undefined);
}

/**
 * The pieces of its expected shape a page misses, in words; [] when it is the page this version reads.
 * 0.4.15 (R5): what the generator, the drift script and the sweeps ask. A table this version does not read is a miss, its header
 * printed, so each of them stops the day one appears; a run of the check asks `pageForRun` and reads on.
 * @param {string} file the saved file name  @param {string} text the page's text, as pageTextOf gives it
 */
export function pageShapeMisses(file, text) {
  const s = pageShapeOf(file);
  if (!s) return [`a file this version reads (${file} is not one)`];
  const other = tablesNotRead(file, text);
  return [...s.misses(withoutTables(text, other), file, text), ...other.map((t) => headerMiss(t.first))];
}

// ── 0.4.15: a table this version does not read, beside the ones it does ──

/** Anthropic's tables that are read, each by the heading it stands under. */
const ANTHROPIC_READ = { 'Model status': ['API model name', 'Current state', 'Deprecated', 'Tentative retirement date'], 'Deprecation history': ['Retirement date', 'Deprecated model', 'Recommended replacement'] };
/** OpenAI's two tables of models, under "## Upcoming deprecations" and "## Past deprecations": what the page's shape asks for, and the only two that are read. */
const OPENAI_READ = [
  ['Shutdown date', 'Affected model', 'Status', 'Recommended replacement', 'Notice date'],
  ['Shutdown date', 'Affected model or feature', 'Listed replacement', 'Notice date'],
];
/** The headers of the tables on Anthropic's and OpenAI's pages that this version knows and that name no model (read 2026-12-29). */
const NO_MODEL_HEADERS = {
  'anthropic-deprecations.md': [['Parameter', 'Status', 'Behavior', 'Recommended replacement']],
  'openai-deprecations.md': [
    ['Shutdown date', 'Affected feature or endpoint', 'Status', 'Recommended replacement', 'Notice date'],
    ['Endpoint', 'What changes'],
    ['Date', 'Update'],
  ],
};
/** Is a pipe table one this version knows: one its rows are read from, or one that names no model? None is on Google's page. */
function knownPipeTable(file, header, h2, part) {
  if ((NO_MODEL_HEADERS[file] ?? []).some((h) => sameColumns(header, h))) return true;
  if (file === 'anthropic-deprecations.md') return ANTHROPIC_READ[h2] !== undefined && sameColumns(header, ANTHROPIC_READ[h2]);
  // by its whole header: openaiColumns finds a date and a model by a word in a column, which a new table may have too
  // ("Extended shutdown date | Model | Who"); every reader is given the page without the tables that are not known here
  return file === 'openai-deprecations.md' && part !== null && OPENAI_READ.some((h) => sameColumns(header, h));
}

/**
 * 0.4.15 (R1): the tables of a page that this version does not read: { header, first, rows, h2, h3, from, to } — `header` its
 * header row's cells as the page has them, [] when the table has none; `first` its first row's cells, a header or not; `rows`
 * every row's cells; `from` and `to` its lines in the text. On the three pages whose rows are read from tables (Google's, OpenAI's and Anthropic's deprecations
 * pages); [] on every other page, which is read by its entries or its sentences. A table in a markup the page's reader does not
 * read (a pipe table on Google's page, an HTML table on the other two) is one of them, whatever its header.
 * @param {string} file the saved file name  @param {string} text the page's text, as pageTextOf gives it
 */
export function tablesNotRead(file, text) {
  const google = file === 'google-deprecations.html';
  if (!google && file !== 'openai-deprecations.md' && file !== 'anthropic-deprecations.md') return [];
  const out = [];
  // a first row that opens with a code mark is a row, not a header; so is every row of an HTML table with no `<thead>` row
  const add = (rows, head, at) => {
    const first = rows[0] ?? [];
    out.push({ header: head === 0 || /^`/.test(first[0] ?? '') ? [] : first, first, rows, ...at });
  };
  const blocks = google ? googleTableBlocks(text) : [];
  for (const b of blocks) if (b.kind === undefined) add(b.rows.map((r) => r.cells), b.head, { h2: b.h2, h3: b.h3, from: b.from, to: b.to });
  const lines = text.split('\n');
  let h2 = null;
  let h3 = null;
  let part = null;
  let fenced = false;
  for (let i = 0; i < lines.length; i++) {
    const block = blocks.find((b) => b.from === i);
    if (block) {
      i = block.to;
      continue;
    }
    const ln = unanchored(lines[i]);
    if (/^\s*(```|~~~)/.test(ln)) fenced = !fenced;
    if (fenced) continue;
    part = openaiPart(ln, part);
    if (ln.startsWith('## ')) {
      h2 = headingText(ln.slice(3));
      h3 = null;
    } else if (ln.startsWith('### ')) h3 = headingText(ln.slice(4));
    if (!google && HTML_TABLE.test(ln)) {
      const to = lines.findIndex((l, k) => k >= i && /<\/table>/i.test(l));
      if (to === -1) continue; // the word "<table>" in a sentence
      const markup = htmlTableAsMarkdoc(lines.slice(i, to + 1).join('\n'));
      const rows = markup.split('\n---\n').map((r) => r.split('\n').filter((l) => l.startsWith('* ')).map((l) => l.slice(2)));
      add(rows, Number(/head="(\d+)"/.exec(markup)?.[1] ?? 0), { h2, h3, from: i, to });
      i = to;
      continue;
    }
    if (!/^[\s>]*\|/.test(ln)) continue;
    let to = i;
    while (/^[\s>]*\|/.test(lines[to + 1] ?? '')) to++;
    // one line alone is no table; an indented or a quoted one is not read by any reader
    if (to > i) {
      const rows = lines.slice(i, to + 1).map((l) => mdCells(unanchored(l).replace(/^[\s>]+/, ''))).filter((c) => !isSeparator(c));
      if (!ln.startsWith('|') || !knownPipeTable(file, rows[0] ?? [], h2, part)) add(rows, undefined, { h2, h3, from: i, to });
    }
    i = to;
  }
  return out.sort((a, b) => a.from - b.from);
}

/** A page's text with those tables' lines taken out, so no reader takes a row, a notice or a date from one, or finds a quote in it. */
function withoutTables(text, tables) {
  if (tables.length === 0) return text;
  return text
    .split('\n')
    .map((l, i) => (tables.some((t) => i >= t.from && i <= t.to) ? '' : l))
    .join('\n');
}

/**
 * 0.4.15 (R4): is a table of Google's page that this version does not read a table of models with its header changed? A page with
 * one is refused, as before. It is when
 *  - it stands where the ledger's rows say a table of models stands and none stands there now; or
 *  - its header still opens as a table of models does ("Model", "Agent") and holds at least half of that header's columns in
 *    their places.
 * The table of features and fields names no model: with its header changed it is a table this version does not read, and no more.
 * On the other two pages the table that changed is the one the page's shape asks for by its columns, which is then missing.
 */
function knownTableChanged(t, tables, sections) {
  const at = (x) => `${x.h2 ?? ''}${x.h3 ? ` › ${x.h3}` : ''}`;
  if (sections.has(at(t)) && !tables.some((k) => k.kind === 'models' && at(k.rows[0]) === at(t))) return true;
  const half = (known) => known.filter((c, i) => c.toLowerCase() === (t.header[i] ?? '').toLowerCase()).length * 2 >= known.length;
  return GOOGLE_MODEL_HEADERS.some((h) => h[0].toLowerCase() === (t.header[0] ?? '').toLowerCase() && half(h));
}

/**
 * 0.4.15 (R1, R4): a page as a run of the check reads it: { missing, text, tables, whole } — `missing` the pieces of its shape it lacks
 * (the page is then not read, as before); else `text` the page without the tables this version does not read and `tables` their
 * headers, each as the page has it; `whole` the page with them, asked only whether a line that is not on `text` stands in one.
 * @param {string} file the saved file name  @param {string} text the page's text, as pageTextOf gives it
 * @param {readonly object[]} [rows] the ledger's rows: where they say Google's tables of models stand
 */
export function pageForRun(file, text, rows = []) {
  const s = pageShapeOf(file);
  if (!s) return { missing: pageShapeMisses(file, text), text, tables: [], whole: text };
  const other = tablesNotRead(file, text);
  let changed = [];
  if (file === 'google-deprecations.html' && other.length) {
    // a second row keeps the last heading above it alone, so it says a place only when that is a "## " heading of the page
    const sections = new Set(rows.filter(isGoogleTableRow).flatMap((r) => [r.section, ...(r.secondRow ? [r.secondRow.heading] : [])]));
    const tables = googleTables(text);
    changed = other.filter((t) => knownTableChanged(t, tables, sections));
  }
  const known = withoutTables(text, other);
  return { missing: [...s.misses(known, file, text), ...changed.map((t) => headerMiss(t.first))], text: known, tables: other.map((t) => t.header), whole: text };
}

/** 0.4.4 (R6): the page's own title, read where that page writes it; undefined for a file this version does not read. */
export function pageTitleOf(file, text) {
  return pageShapeOf(file)?.title(text);
}

/** 0.4.4 (R6): how the card names a page, from the title the ledger's source list carries (the provider's name goes before it). */
export function pageNameOf(file, title) {
  const s = pageShapeOf(file);
  return s && title ? s.name(title) : 'page';
}

// ── 0.4.3 (R1): one row against a set of pages ──────────────────────────

/** Is a ledger row a table row of Google's deprecations page (checked as ONE page row, cell by cell in order)? */
export const isGoogleTableRow = (r) => r.url === PAGE_URL.google && r.section !== undefined;

/**
 * Every quote a row rests on: its quote on its url, its note on the same page, its alsoQuote on its alsoUrl.
 * 0.4.7 (R3, Amendment A4): and its second row on its url, by the same check as its first, so a moved second row is a
 * changed row — never an unchecked quote inside a Certain line.
 */
export function rowTests(r) {
  const tests = [{ url: r.url, quote: r.quote, what: 'quote', table: isGoogleTableRow(r) }];
  // 0.4.8 (R5): the notice above the row, on the row's own page, read with the link strip (it is kept as `unlinked` gives it)
  if (r.notice) tests.push({ url: r.url, quote: r.notice, what: 'notice', table: false });
  if (r.secondRow) tests.push({ url: r.url, quote: r.secondRow.quote, what: 'second', table: isGoogleTableRow(r) });
  if (r.note) tests.push({ url: r.url, quote: r.note, what: 'note', table: false });
  if (r.alsoUrl && r.alsoQuote) tests.push({ url: r.alsoUrl, quote: r.alsoQuote, what: 'also', table: false });
  return tests;
}

/**
 * Is the quote on the page's text, by the generator's own check for that kind of row? 0.4.8 (R5): a notice (`what`
 * 'notice') by `wordOn`, the link strip on both sides, as it was written.
 */
export function quoteStands(text, quote, table, what) {
  if (what === 'notice') return wordOn(text, quote);
  // 0.4.12 (R5): a Google table row by its cells, one by one (until 0.4.12 `oneRowIn`, a substring test per cell, under which
  // an empty cell matched any cell); (R4) a string read for a link's address, with its addresses
  if (table) return tableRowOn(text, quote);
  return keepsLinks(quote) ? quoteOnWithLinks(text, quote) : quoteOn(text, quote);
}

/**
 * 0.4.12 (R5): is a Google table row's quote (its four cells joined by " | ") one row of the page? It is when one of the
 * page's table rows has the same cells, one by one, each in `matchForm` (empty anchors removed, links reduced to their text,
 * whitespace flattened): an empty cell matches an empty cell only, so a row whose replacement cell was empty is changed
 * when the page's row has gained a replacement. Until 0.4.12 each cell had only to be found, in order, inside one page row.
 * @param {string} text the page's text, as pageTextOf gives it  @param {string} quote
 */
export function tableRowOn(text, quote) {
  if (TABLE_MEMO.text !== text) {
    TABLE_MEMO.text = text;
    TABLE_MEMO.rows = new Set(googleModelRows(text).map((r) => googleRowCells(r).map((c) => matchForm(c)).join(' | ')));
  }
  return TABLE_MEMO.rows.has(quote.split(' | ').map((c) => matchForm(c)).join(' | '));
}
/** The last page's rows in `matchForm`, so a page is read once for the rows checked against it. */
const TABLE_MEMO = { text: undefined, rows: new Set() };

/**
 * 0.4.12 (R4): is a definition's sentence on its page? `quoteOn`, links reduced to their text, except a sentence a value is
 * read from a link's address in (`keepsLinks`: the fine-tune note), compared with its addresses.
 * @param {string} text  @param {string} quote
 */
export function definitionOn(text, quote) {
  return keepsLinks(quote) ? quoteOnWithLinks(text, quote) : quoteOn(text, quote);
}

/**
 * 0.4.14 (R6): the headings a ledger row keeps that its line does not sit under on its page any more — a Google row's section
 * and an OpenAI row's table, a second row's heading, and the date heading of a release-notes entry: { what, url, heading, now },
 * `now` the headings the same line sits under. [] when each stands. A line that is not on its page is `rowTests`' to say, not a
 * heading's. The drift script alone asks this: a run of the check compares lines, never headings.
 * @param {object} r a ledger row  @param {(url: string) => string | undefined} textOf the page's text, as pageTextOf gives it
 */
export function headingMisses(r, textOf) {
  const out = [];
  const add = (what, url, heading, now) => {
    if (now.length && !now.includes(heading)) out.push({ what, url, heading, now: [...new Set(now)] });
  };
  /** The headings a table line sits under ("Gemini 4 models › Deprecated models"), each time it is on the page. */
  const paths = (quote) => {
    const text = textOf(r.url);
    return text === undefined ? [] : (tableHeadings(pageFileOf(r.url), text).get(matchForm(quote)) ?? []);
  };
  if (isGoogleTableRow(r)) add('row', r.url, r.section, paths(r.quote));
  if (r.table) add('row', r.url, r.table, paths(r.quote).map((p) => p.split(' › ')[0]));
  if (r.secondRow) add('second', r.url, r.secondRow.heading, paths(r.secondRow.quote).map((p) => p.split(' › ').at(-1)));
  for (const [what, url, heading, quote] of [
    ['row', r.url, r.entryHeading, r.quote],
    ['also', r.alsoUrl, r.alsoHeading, r.alsoQuote],
  ]) {
    const text = heading === undefined ? undefined : textOf(url);
    if (text !== undefined) add(what, url, heading, text.split(/^## /m).slice(1).filter((e) => quoteOn(e, quote)).map((e) => headingText(e.split('\n')[0])));
  }
  return out;
}
/** Each table line of a page, in `matchForm`, with the headings it sits under; the last page's kept, so a page is read once for its rows. */
function tableHeadings(file, text) {
  if (HEADING_MEMO.text !== text) {
    HEADING_MEMO.text = text;
    HEADING_MEMO.by = new Map();
    for (const t of tableIds(file, text)) {
      const k = matchForm(t.line);
      HEADING_MEMO.by.set(k, [...(HEADING_MEMO.by.get(k) ?? []), t.table.replace(/^## /, '')]);
    }
  }
  return HEADING_MEMO.by;
}
const HEADING_MEMO = { text: undefined, by: new Map() };

/** 0.4.15 (R3): why a row was not read in a run that read its page, in the card's words. */
export const ROW_NOT_SEEN = 'the page holds a table this version does not read, and this model is in none of the tables it does read';

/** 0.4.15 (R3): the same, for a model that a known table shows and one of whose lines stands in a table that was not read. */
export const LINE_NOT_READ = 'the model is in a table this version reads, and one of its lines stands in a table it does not';

/**
 * 0.4.15 (R3): what of a model was not read, by the reason: its row, or one of its lines, on a page that was read. Undefined for
 * every other reason: the page itself was not read.
 * @param {string} reason
 */
export function modelPartNotRead(reason) {
  return reason === ROW_NOT_SEEN ? 'row' : reason === LINE_NOT_READ ? 'line' : undefined;
}

/**
 * 0.4.15 (R3): does a quote that is not on the page without its unread tables stand on the whole page: as a row of one of those
 * tables, cell by cell, or in its text?
 */
function inUnreadTable(file, whole, t) {
  if (UNREAD_MEMO.text !== whole) {
    UNREAD_MEMO.text = whole;
    UNREAD_MEMO.rows = new Set(tablesNotRead(file, whole).flatMap((x) => x.rows).flatMap((c) => [cellsForm(c), cellsForm(googleRowCells({ cells: c }))]));
  }
  const cells = t.table ? t.quote.split(' | ') : t.quote.startsWith('|') ? mdCells(unanchored(t.quote)) : undefined;
  return (cells !== undefined && UNREAD_MEMO.rows.has(cellsForm(cells))) || quoteStands(whole, t.quote, t.table, t.what);
}
const cellsForm = (cells) => cells.map((c) => matchForm(c ?? '')).join(' | ');
/** The last page's unread rows, so a page is read once for the rows checked against it. */
const UNREAD_MEMO = { text: undefined, rows: new Set() };

/** 0.4.15 (R3): do a page's known tables show a row's model — its id, or a snapshot its cell names where the row was matched by a display name? */
function idShown(file, text, r) {
  if (SHOWN_MEMO.text !== text) {
    SHOWN_MEMO.text = text;
    SHOWN_MEMO.ids = new Set(tableIds(file, text).filter((t) => t.kind === 'model').map((t) => t.id));
  }
  const named = r.matchedBy === 'display-name' ? r.quote.split(/(?<!\\)\|/).filter((c) => DISPLAY_CELL.test(c.trim())).flatMap((c) => modelCell(c).ids) : [];
  return [r.id, ...named].some((id) => SHOWN_MEMO.ids.has(id));
}
/** The last page's ids, so a page is read once for the rows checked against it. */
const SHOWN_MEMO = { text: undefined, ids: new Set() };

/** The pages a row rests on, each once, in order: its own page, then its second page when that is another page. */
export function rowPages(r) {
  return [...new Set(rowTests(r).map((t) => t.url))];
}

/**
 * One row against the pages: `pageOf(url)` answers `{ ok: true, text, at }` for a page read as the page
 * this version knows, or `{ ok: false, reason }`. A row is unread when any page it rests on is unread
 * (the drift script's "not checked"); else changed when a quote is not on its page; else confirmed.
 *
 * 0.4.4 (R4): every state also says, page by page, which of the row's pages were read in this run (`read`:
 * the time, and whether that page still carries its part of the row) and which were not (`notRead`, with the
 * reason), so the card can name the page that was not read. `reason` stays the first unread page's reason.
 *
 * 0.4.15 (R3): a page read beside a table this version does not read (`tables` in its answer) is never read for an absence. A row
 * whose line is not on it, and whose id is in none of its known tables, was not read in this run: its page is among `notRead`,
 * with `ROW_NOT_SEEN` as the reason. Nor was a row read whose id a known table shows and whose missing lines all stand in a table
 * that is not read (`LINE_NOT_READ`; `whole` in the page's answer). Any other id a known table shows is judged as on any other
 * day: a line of it that is nowhere on the page is a change, and `gone` holds those lines alone.
 * @returns {{ state: 'confirmed', at: string, read: object[] } | { state: 'changed', at: string, gone: object[], read: object[] } | { state: 'unread', reason: string, notRead: object[], read: object[] }}
 */
export function rowState(r, pageOf) {
  const tests = rowTests(r);
  const urls = rowPages(r);
  const answers = urls.map((url) => {
    const p = pageOf(url);
    if (!p.ok) return { url, p };
    const off = tests.filter((t) => t.url === url && !quoteStands(p.text, t.quote, t.table, t.what));
    if (off.length && p.tables?.length) {
      const file = pageFileOf(url);
      if (!idShown(file, p.text, r)) return { url, p: { ok: false, reason: ROW_NOT_SEEN } };
      if (off.every((t) => inUnreadTable(file, p.whole ?? p.text, t))) return { url, p: { ok: false, reason: LINE_NOT_READ } };
    }
    return { url, p, stands: off.length === 0 };
  });
  const read = answers.filter((a) => a.p.ok).map((a) => ({ url: a.url, at: a.p.at, stands: a.stands }));
  const notRead = answers.filter((a) => !a.p.ok).map((a) => ({ url: a.url, reason: a.p.reason }));
  if (notRead.length) return { state: 'unread', reason: notRead[0].reason, notRead, read };
  const at = pageOf(r.url).at;
  const gone = tests.filter((t) => {
    const p = pageOf(t.url);
    return !quoteStands(p.text, t.quote, t.table, t.what) && !(p.tables?.length && inUnreadTable(pageFileOf(t.url), p.whole ?? p.text, t));
  });
  return gone.length ? { state: 'changed', at, gone, read } : { state: 'confirmed', at, read };
}

/** A definition the card quotes, against the pages: confirmed, changed or unread, as a row. */
export function definitionState(d, pageOf) {
  const p = pageOf(d.url);
  if (!p.ok) return { state: 'unread', reason: p.reason };
  // 0.4.12 (R4): the fine-tune note with its link's address, every other sentence with its links reduced to their text
  return definitionOn(p.text, d.quote) ? { state: 'confirmed', at: p.at } : { state: 'changed', at: p.at, gone: [{ url: d.url, quote: d.quote, what: 'definition' }] };
}
