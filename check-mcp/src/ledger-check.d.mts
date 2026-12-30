export declare function oneRowIn(pageRows: string[], cells: string[]): boolean;
export declare function replacementForm(cell: string): 'ids-in-text' | 'text' | undefined;
export declare function quoteOn(text: string, quote: string): boolean;
/** 0.4.12 (R3, R4): empty anchors removed; the one form every matcher compares in; the compare that keeps addresses. */
export declare function unanchored(s: string): string;
export declare function matchForm(s: string, o?: { links?: boolean }): string;
export declare function quoteOnWithLinks(text: string, quote: string): boolean;
export declare function keepsLinks(quote: string): boolean;
/** 0.4.12 (R5): a Google table row by its cells; (R4) a definition's sentence. */
export declare function tableRowOn(text: string, quote: string): boolean;
export declare function definitionOn(text: string, quote: string): boolean;
/** 0.4.7 (R1): the one link strip, and the comparison of a pageWord with a page's text. */
export declare function unlinked(s: string): string;
export declare function wordOn(text: string, word: string): boolean;
export declare function pageWordMisses(
  rows: readonly { id: string; provider: string; url: string; pageWord?: string; pageWordUrl?: string; alsoUrl?: string }[],
  textOf: (url: string) => string | undefined,
): string[];
/** 0.4.7 (R2): the page's whole sentence around a match in a flattened text. */
export declare function sentenceAround(flatText: string, index: number, length: number): string;
/** 0.4.7 (R4): what OpenAI's note on fine-tunes ties it to, read from the note. */
export declare function fineTuneNoteTie(note: string): { notice: string; month: string } | undefined;
export declare function fineTuneNoteTies(note: string, row: { provider: string; table?: string; announced?: string; shutdown?: string }): boolean;
export declare const PAGE_URL: {
  anthropic: string;
  openai: string;
  openaiModel: (id: string) => string;
  google: string;
  googleChangelog: string;
  googleModel: (id: string) => string;
  deepseekUpdates: string;
  deepseekFirstApiCall: string;
};
export declare function pageFileOf(url: string): string | undefined;
export declare function htmlToText(html: string): string;
export declare function googlePageRows(dep: string): string[];
export declare function googleTableRows(dep: string): { h2: string | null; h3: string | null; cells: string[] }[];
/** 0.4.14 (R1): the page table by table, each said to be a table of models, a known table that names none, or neither; and the model tables' rows. */
export declare function googleTables(dep: string): { kind: 'models' | 'fields' | undefined; rows: { h2: string | null; h3: string | null; cells: string[] }[] }[];
export declare function googleModelRows(dep: string): { h2: string | null; h3: string | null; cells: string[] }[];
export declare function googleRowCells(r: { cells: string[] }): string[];
export declare function pageTextOf(file: string, raw: string): string;
/** 0.4.12 (R1, R2): Google's page in either form, and the table markups it holds. */
export declare function googlePageText(raw: string): string;
export declare function googleTableMarkups(dep: string): { markdoc: number; html: number; heads: number[] };
/** 0.4.8 (R1, R2): Google's callouts, and the notice each routed row carries. */
export declare function googleCallouts(dep: string): { h2: string | null; h3: string | null; text: string }[];
export declare function noticeHolds(notice: string, row: { routesTo?: string; dateText?: string }): boolean;
/** 0.4.9 (R2): a notice the generator keeps — its row's target and its date, or its target and no date. */
export declare function noticeKept(notice: string, row: { routesTo?: string; dateText?: string }): boolean;
/** 0.4.11 (R2): a Google replacement cell's route — `{ to }`, `{}` (no route word, or only negated), or `{ odd }` (the generator stops). */
export declare function googleRoute(cell: string, id: string): { to?: string; odd?: string };
/** 0.4.13: does the page's own sentence limit the row's route to requests from existing projects? */
export declare function routesExistingProjectsOnly(row: { id: string; quote: string; notice?: string; routesTo?: string }): boolean;
/** 0.4.14 (R6): the words that may limit a routed row's route, in a form this version does not read. */
export declare function routeLimitUnread(row: { id: string; quote: string; notice?: string; routesTo?: string }): string | undefined;
/** 0.4.11 (R3): a callout's sentences, and whether one of them gives the row's id with its date cell (a date). */
export declare function calloutSentences(text: string): string[];
export declare function noticeDates(notice: string, row: { id: string; dateText?: string }): boolean;
/** 0.4.11 (R3): `dated` marks the notice of a row with no route, which gives its shutdown date with its id in one sentence. */
export declare function googleNotices(dep: string): { notices: { id: string; section: string; notice: string; dated?: true }[]; stops: string[]; notes: string[] };

/** 0.4.6 (R6): the generator's table parsers, exported. */
export declare function anthropicStatusRows(text: string): { id: string; state: string; dep: string; ret: string; line: string }[];
export declare function anthropicHistoryRows(text: string): { id: string; qualifier?: string; retirementText: string; replacement: string; note: string | null; section: string | null; line: string }[];
export declare function openaiTableRows(text: string): { part: 'upcoming' | 'past'; section: string | null; header: string[]; cells: string[]; line: string }[];
export declare function openaiColumns(header: string[]): { date: number; model: number; replacement: number; notice: number; status: number };
export declare const TABLE_ID: RegExp;
/** 0.4.13 (R3): the one reading of a table's model cell, and the cells a generator stops on. */
export declare function modelCell(cell: string | undefined): { shape: 'none' | 'one' | 'qualified' | 'list' | 'including' | 'display' | 'unknown'; ids: string[]; qualifier?: string };
export declare function modelCellStops(file: string, text: string): string[];
export declare function tableIds(file: string, text: string): { id: string; table: string; line: string; kind: 'model' | 'feature' }[];

export interface PageShape {
  expects: string[];
  /** 0.4.15: `text` without the tables this version does not read, `whole` with them. */
  misses(text: string, file?: string, whole?: string): string[];
  /** 0.4.4 (R6): the page's own title, read where the page writes it. */
  title(text: string): string | undefined;
  /** 0.4.4 (R6): the title this version expects of the page (part of its shape). */
  expectedTitle(file: string): string | undefined;
  /** 0.4.4 (R6): the card's name for the page, made from its title. */
  name(title: string): string;
}
export declare const PAGE_SHAPES: Record<string, PageShape>;
export declare const OPENAI_MODEL_TITLE: Record<string, string>;
export declare function pageShapeOf(file: string): PageShape | undefined;
/** 0.4.15 (R5): what the generator, the drift script and the sweeps ask; a table this version does not read is a miss. */
export declare function pageShapeMisses(file: string, text: string): string[];
/** 0.4.15 (R1): the tables of a page that this version does not read, each by its header as the page has it ([] when it has none), its first row and its lines. */
export declare function tablesNotRead(file: string, text: string): { header: string[]; first: string[]; rows: string[][]; h2: string | null; h3: string | null; from: number; to: number }[];
/** 0.4.15 (R1, R4): a page as a run of the check reads it — its text without those tables, and their headers — or the pieces of its shape it lacks. */
export declare function pageForRun(file: string, text: string, rows?: readonly { url: string; quote: string; section?: string }[]): { missing: string[]; text: string; tables: string[][]; whole: string };
export declare function pageTitleOf(file: string, text: string): string | undefined;
export declare function pageNameOf(file: string, title: string | undefined): string;

export interface QuotedRow {
  url: string;
  quote: string;
  section?: string;
  note?: string;
  alsoUrl?: string;
  alsoQuote?: string;
  /** 0.4.7 (R3): the page's second row for the id, checked like the first. */
  secondRow?: { quote: string };
  /** 0.4.8 (R5): the notice above the row, checked on the row's page like its quote. */
  notice?: string;
  /** 0.4.15 (R3): the row was matched by its cell's display name, so the page shows the model by the snapshots of that cell. */
  matchedBy?: string;
}
export interface RowTest {
  url: string;
  quote: string;
  what: 'quote' | 'notice' | 'second' | 'note' | 'also' | 'definition';
  table: boolean;
}
export declare function isGoogleTableRow(r: QuotedRow): boolean;
export declare function rowTests(r: QuotedRow): RowTest[];
/** 0.4.14 (R6): the headings a row keeps that its line no longer sits under (the drift script's question). */
export declare function headingMisses(
  r: QuotedRow & { table?: string; entryHeading?: string; alsoHeading?: string; secondRow?: { quote: string; heading?: string } },
  textOf: (url: string) => string | undefined,
): { what: 'row' | 'second' | 'also'; url: string; heading: string; now: string[] }[];
export declare function rowPages(r: QuotedRow): string[];
export declare function quoteStands(text: string, quote: string, table: boolean, what?: RowTest['what']): boolean;

/** 0.4.15 (R3): why a row was not read in a run that read its page, in the card's words. */
export declare const ROW_NOT_SEEN: string;
export declare const LINE_NOT_READ: string;
/** 0.4.15 (R3): which part of a model was not read, by the reason; undefined when the page itself was not. */
export declare function modelPartNotRead(reason: string): 'row' | 'line' | undefined;
/** 0.4.15: `tables`, the headers of the page's tables this version does not read, which `text` is without; `whole`, the text with them. */
export type PageAnswer = { ok: true; text: string; at: string; tables?: string[][]; whole?: string } | { ok: false; reason: string };
/** 0.4.4 (R4): a page a row rests on that was read in this run, and whether it still carries its part of the row. */
export interface PageReadForRow {
  url: string;
  at: string;
  stands: boolean;
}
/** 0.4.4 (R4): a page a row rests on that was not read in this run, and why. */
export interface PageNotReadForRow {
  url: string;
  reason: string;
}
export type RowState =
  | { state: 'confirmed'; at: string; read?: PageReadForRow[] }
  | { state: 'changed'; at: string; gone: RowTest[]; read?: PageReadForRow[] }
  | { state: 'unread'; reason: string; notRead?: PageNotReadForRow[]; read?: PageReadForRow[] };
export declare function rowState(r: QuotedRow, pageOf: (url: string) => PageAnswer): RowState;
export declare function definitionState(d: { url: string; quote: string }, pageOf: (url: string) => PageAnswer): RowState;
