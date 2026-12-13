/**
 * Counted facts of one answer (the counted-facts filing of 2026-12-11, with its Amendment).
 *
 * A golden run judges two answers with a model's sentence. Some faults a surface's owner
 * names are arithmetic on the answer: how many highlights, the longest stretch of the
 * video with no highlight, whether the last quarter holds one, how many paragraphs the
 * summary has. This module counts them, by the answer's SHAPE, never by the application
 * that wrote it (R1), so a verdict on such a surface has numbers beside it that are not
 * a model's sentence.
 *
 * Bounds (the filing's R3 and A8):
 *  - a fact never enters the judge's prompt, the verdict, the floor checks or a measured
 *    row: the harness counts after the verdicts are made and writes them only to the
 *    case row's `facts` and as tallies in the run's notes;
 *  - the facts object holds exactly the seven keys of `CountedFacts` and nothing else,
 *    counted from the answer and the video's length only. No text of the answer or of
 *    the request is kept. That list is a privacy bound a consumer agreed to: an eighth
 *    key is a new question to that consumer, not a change made here.
 *
 * Where the request is read: the IR's CURRENT TURN only (`ir.currentTurn.content`), for
 * the stated length's two forms and for the transcript's bracketed stamps. The stored
 * IRs of the one surface this rule set serves put the instructions in a section and the
 * duration line, the stop sentence and the transcript in the current turn; R1 names the
 * current turn. A section, the history and the tools are not read: an instruction that
 * quotes a stamp as an example cannot become the video's length.
 */

import type { PromptIR } from './ir.js';

/** The counted facts of one answer. Exactly these seven keys (A8); a value it cannot count is null, never 0. */
export interface CountedFacts {
  /** The number of items in the answer's `highlights` array. */
  highlights: number;
  /**
   * The longest stretch with no highlight, over the video's length, three decimals: counted
   * from 0:00 to the first highlight, between highlights, and from the last to the length
   * (R1, A4). Null when the request gives no length or a highlight's stamp does not parse.
   */
  largest_gap_share: number | null;
  /** Whether a highlight falls in the final quarter of the length (at or after 0.75 of it). Null as above. */
  last_quarter_covered: boolean | null;
  /** The summary's blocks parted by a blank line (A7). Null when the answer holds no string `summary`. */
  summary_paragraphs: number | null;
  /** The summary's non-empty lines (A7). Null as above. */
  summary_lines: number | null;
  /** Which source gave the length (A1), null when none did. */
  length_source: CountedFactsLengthSource | null;
  /**
   * The last bracketed stamp of the transcript over the length, three decimals, capped at 1
   * (A2). Null without both.
   */
  transcript_covers: number | null;
}

export type CountedFactsLengthSource = 'stated-stop' | 'stated-duration' | 'last-stamp';

/** The seven keys, in A8's order: the facts object holds these and no other. */
export const COUNTED_FACTS_KEYS = [
  'highlights',
  'largest_gap_share',
  'last_quarter_covered',
  'summary_paragraphs',
  'summary_lines',
  'length_source',
  'transcript_covers',
] as const satisfies ReadonlyArray<keyof CountedFacts>;

/** What a run's report reads a length-needing fact against: a transcript covering this share of the length or more (A2). */
export const TRANSCRIPT_COVERS_WHOLE = 0.9;

// ── the stated length (A1) and the transcript's stamps (A3) ─────────────────

/** `m:ss`, `mm:ss`, minutes past 59 (`144:12`), or `h:mm:ss`. Seconds (and minutes under hours) run 00 to 59. */
const STAMP = String.raw`(\d+):([0-5]\d)(?::([0-5]\d))?`;

/**
 * A1 (1): `The transcript below stops at <stamp>; the video runs on to <runtime> …`. The stamps
 * are written bare by the one surface that sends this sentence; a bracketed form is read the same.
 */
const STATED_STOP = new RegExp(
  String.raw`The transcript below stops at \[?${STAMP}\]?;\s*the video runs on to \[?\d+:[0-5]\d(?::[0-5]\d)?\]?`,
);
/** A1 (2): `Video duration: approximately <N> minutes`. */
const STATED_DURATION = /Video duration: approximately (\d+(?:\.\d+)?) minutes?\b/;
/**
 * A1 (3): a bracketed stamp of the transcript — one that BEGINS a line (spaces or tabs before it allowed), as
 * the consumer's own parser reads a transcript line (`^\[…\]`). A bracketed stamp inside a line (an instruction's
 * example, a note) is not the transcript's, for `last-stamp` or for `transcript_covers` (the cold read's finding 2;
 * was: any bracketed stamp anywhere in the current turn, until the mend of 2026-12-11).
 */
const BRACKETED_STAMP = new RegExp(String.raw`^[ \t]*\[${STAMP}\]`, 'gm');
/** A stamp in an answer's highlight: the whole string, trimmed. */
const ANSWER_STAMP = new RegExp(String.raw`^${STAMP}$`);

function stampSeconds(a: string, b: string, c: string | undefined): number {
  // Two parts: minutes and seconds (minutes may run past 59). Three: hours, minutes, seconds.
  return c === undefined ? Number(a) * 60 + Number(b) : Number(a) * 3600 + Number(b) * 60 + Number(c);
}

function round3(x: number): number {
  return Math.round(x * 1000) / 1000;
}

interface RequestLength {
  lengthSeconds: number | null;
  source: CountedFactsLengthSource | null;
  lastStampSeconds: number | null;
}

/**
 * The video's length as the request states it, in A1's order; a source that gives no
 * positive length (a duration line of `approximately 0 minutes` on a video under a
 * minute) falls through to the next. A form not on the list is not guessed.
 */
function requestLength(turn: string): RequestLength {
  const stop = STATED_STOP.exec(turn);
  // The stop sentence's own stamps are not the transcript's: read the stamps without it.
  const transcript = stop ? turn.slice(0, stop.index) + turn.slice(stop.index + stop[0].length) : turn;
  let lastStampSeconds: number | null = null;
  for (const m of transcript.matchAll(BRACKETED_STAMP)) {
    lastStampSeconds = stampSeconds(m[1]!, m[2]!, m[3]);
  }
  if (stop) {
    const s = stampSeconds(stop[1]!, stop[2]!, stop[3]);
    if (s > 0) return { lengthSeconds: s, source: 'stated-stop', lastStampSeconds };
  }
  const duration = STATED_DURATION.exec(turn);
  if (duration) {
    const s = Number(duration[1]) * 60;
    if (Number.isFinite(s) && s > 0) return { lengthSeconds: s, source: 'stated-duration', lastStampSeconds };
  }
  if (lastStampSeconds !== null && lastStampSeconds > 0) {
    return { lengthSeconds: lastStampSeconds, source: 'last-stamp', lastStampSeconds };
  }
  return { lengthSeconds: null, source: null, lastStampSeconds };
}

// ── the answer ─────────────────────────────────────────────────────────────

/** The answer as a JSON object, after one code fence is taken off; null when it is not one. */
function answerObject(answerText: string): Record<string, unknown> | null {
  let text = answerText.trim();
  const fenced = /^```[A-Za-z0-9_-]*[ \t]*\r?\n([\s\S]*?)\r?\n?```$/.exec(text);
  if (fenced) text = fenced[1]!.trim();
  if (!text.startsWith('{')) return null;
  try {
    const parsed: unknown = JSON.parse(text);
    return parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

/** Every highlight's stamp in seconds; null when any item's `timestamp` is not a stamp of the list (none is guessed). */
function highlightSeconds(highlights: unknown[]): number[] | null {
  const out: number[] = [];
  for (const h of highlights) {
    const ts = h !== null && typeof h === 'object' ? (h as Record<string, unknown>).timestamp : undefined;
    if (typeof ts !== 'string') return null;
    const m = ANSWER_STAMP.exec(ts.trim());
    if (!m) return null;
    out.push(stampSeconds(m[1]!, m[2]!, m[3]));
  }
  return out;
}

/**
 * The longest stretch with no highlight over the length: from 0:00 to the first, between
 * each pair, and from the last to the length (A4: both ends). A stamp past the length is
 * read at the length (the stated duration is whole minutes, rounded down, so a highlight in
 * the last minute can lie past it); no highlight at all leaves the whole length.
 */
function largestGapShare(stamps: number[], length: number): number {
  const at = stamps.map((s) => Math.min(Math.max(s, 0), length)).sort((a, b) => a - b);
  let largest = 0;
  let prev = 0;
  for (const s of at) {
    largest = Math.max(largest, s - prev);
    prev = s;
  }
  largest = Math.max(largest, length - prev);
  return round3(largest / length);
}

function summaryCounts(summary: string): { paragraphs: number; lines: number } {
  const text = summary.replace(/\r\n?/g, '\n');
  const paragraphs = text.split(/\n[ \t]*\n/).filter((b) => b.trim() !== '').length;
  const lines = text.split('\n').filter((l) => l.trim() !== '').length;
  return { paragraphs, lines };
}

/**
 * The counted facts of one answer to one request, or null when the answer is not of the
 * one rule set written (R6): *stamped highlights* — after a code fence is taken off, a
 * JSON object with a `highlights` array. Pure; never throws.
 */
export function countedFacts(ir: PromptIR, answerText: string): CountedFacts | null {
  try {
    if (typeof answerText !== 'string') return null;
    const obj = answerObject(answerText);
    if (!obj || !Array.isArray(obj.highlights)) return null;
    const highlights = obj.highlights as unknown[];

    const turn = typeof ir?.currentTurn?.content === 'string' ? ir.currentTurn.content : '';
    const { lengthSeconds, source, lastStampSeconds } = requestLength(turn);

    const stamps = highlightSeconds(highlights);
    const measurable = lengthSeconds !== null && stamps !== null;
    const summary = typeof obj.summary === 'string' ? summaryCounts(obj.summary) : null;

    return {
      highlights: highlights.length,
      largest_gap_share: measurable ? largestGapShare(stamps, lengthSeconds) : null,
      last_quarter_covered: measurable ? stamps.some((s) => s >= 0.75 * lengthSeconds) : null,
      summary_paragraphs: summary ? summary.paragraphs : null,
      summary_lines: summary ? summary.lines : null,
      length_source: source,
      transcript_covers:
        lengthSeconds !== null && lastStampSeconds !== null
          ? round3(Math.min(1, lastStampSeconds / lengthSeconds))
          : null,
    };
  } catch {
    return null;
  }
}

// ── the run's notes (R4 with A2, A5, A6) ───────────────────────────────────

/** One judged case's facts, both answers. */
export interface CaseFacts {
  current: CountedFacts | null;
  candidate: CountedFacts | null;
}

/**
 * The run's notes lines: one a fact, each a tally for each arm over the cases the fact
 * could be counted on for BOTH answers (R4). The two length-needing lines print the cases
 * whose transcript covers 0.9 of the length or more apart from those whose transcript
 * stops early (A2), and a third group, coverage not known, only when it holds a case. When
 * no fact could be counted on any case, one line says so. Tallies only: no text of an
 * answer or a request (A8).
 */
export function countedFactsNotes(cases: ReadonlyArray<CaseFacts>): string[] {
  type Pair = { current: CountedFacts; candidate: CountedFacts };
  const both: Pair[] = cases.flatMap((c) => (c.current && c.candidate ? [{ current: c.current, candidate: c.candidate }] : []));

  const tally = (pairs: Pair[], pick: (f: CountedFacts) => boolean): string =>
    `incumbent ${pairs.filter((p) => pick(p.current)).length} of ${pairs.length}, candidate ${pairs.filter((p) => pick(p.candidate)).length} of ${pairs.length}`;

  // A2 — the length-needing lines, in two groups (and a third when a case's coverage is not known).
  const grouped = (
    has: (f: CountedFacts) => boolean,
    body: (pairs: Pair[]) => string,
  ): string => {
    const pairs = both.filter((p) => has(p.current) && has(p.candidate));
    // transcript_covers is the request's, the same on both answers.
    const covers = (p: Pair) => p.current.transcript_covers;
    const whole = pairs.filter((p) => covers(p) !== null && covers(p)! >= TRANSCRIPT_COVERS_WHOLE);
    const early = pairs.filter((p) => covers(p) !== null && covers(p)! < TRANSCRIPT_COVERS_WHOLE);
    const unknown = pairs.filter((p) => covers(p) === null);
    const parts = [
      `transcript covers ${TRANSCRIPT_COVERS_WHOLE} of the length or more: ${body(whole)}`,
      `transcript stops early (under ${TRANSCRIPT_COVERS_WHOLE}): ${body(early)}`,
      ...(unknown.length > 0 ? [`transcript coverage not known: ${body(unknown)}`] : []),
    ];
    return parts.join('; ');
  };

  const QUARTER = 0.25;
  const THIRD = 1 / 3;
  const gapOver = (x: number) => (f: CountedFacts) => f.largest_gap_share !== null && f.largest_gap_share > x;
  const gap = grouped(
    (f) => f.largest_gap_share !== null,
    (pairs) => {
      const arm = (name: string, side: 'current' | 'candidate') =>
        `${name} ${pairs.filter((p) => gapOver(QUARTER)(p[side])).length} of ${pairs.length} (${pairs.filter((p) => gapOver(THIRD)(p[side])).length} over a third)`;
      return `${arm('incumbent', 'current')}, ${arm('candidate', 'candidate')}`;
    },
  );
  const lastQuarter = grouped(
    (f) => f.last_quarter_covered !== null,
    (pairs) => tally(pairs, (f) => f.last_quarter_covered === false),
  );

  // `highlights` is never null on a facts object: every case with both answers counted has it.
  const withParagraphs = both.filter((p) => p.current.summary_paragraphs !== null && p.candidate.summary_paragraphs !== null);
  const outside = (n: number | null, lo: number, hi: number) => n !== null && (n < lo || n > hi);

  if (both.length === 0) {
    return ['facts: none counted — no judged case had both answers in the stamped-highlights shape'];
  }
  return [
    `facts: largest gap over a quarter — ${gap}`,
    `facts: no highlight in the last quarter — ${lastQuarter}`,
    `facts: highlights outside 3 to 5 — ${tally(both, (f) => outside(f.highlights, 3, 5))}`,
    `facts: summary of one paragraph (blocks parted by a blank line) — ${tally(withParagraphs, (f) => f.summary_paragraphs === 1)}`,
    `facts: summary outside 2 to 3 paragraphs (blocks parted by a blank line) — ${tally(withParagraphs, (f) => outside(f.summary_paragraphs, 2, 3))}`,
  ];
}
