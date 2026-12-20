/**
 * 0.4.12: six rows of the ledger as read 2026-12-11 (main 39345bd, src/lifecycle-ledger.ts), kept for the tests of rules
 * whose only bundled cases they were: the dated notice of `lyria-realtime-exp` (0.4.11 R3, R4), `gpt-5` dated its read day
 * (0.4.11 Amendment A, ruling 2) and the four rows matched by a display name (0.4.5 R6). The ledger read 2026-12-15 carries
 * none of these cases: the Lyria callout left Google's page, `gpt-5` moved under "Past deprecations", and OpenAI's page now
 * names each alias by its id. 0.4.12 (Amendment A1): the Lyria row's `url` is the .md address this version reads Google's
 * page at (on 2026-12-11 the ledger wrote it without `.md`); every other field is as read then. `withRows` puts a row back as it was for one test (sync or async) and restores the bundled row after it.
 */
import { LEDGER } from '../../src/lifecycle-ledger.js';
import type { LedgerRow } from '../../src/lifecycle-types.js';

export const ROWS_1211: Record<string, LedgerRow & { notice?: string }> = {
  // 0.4.13: as read 2026-12-15 (main ea1e426), the last bundled row whose requests routed from a date after its read day
  "gemini-4-argon": {
    "id": "gemini-4-argon",
    "provider": "google",
    "word": "deprecated",
    "pageWord": "`gemini-4-argon` is deprecated",
    "shutdown": "2026-12-15",
    "dateText": "December 15, 2026",
    "replacement": "gemini-4-carbon",
    "routesTo": "gemini-4-carbon",
    "url": "https://aistudio.google.com/docs/deprecations.md",
    "readOn": "2026-12-15",
    "section": "Gemini 4 models",
    "quote": "`gemini-4-argon` | October 13, 2026 | December 15, 2026 | `gemini-4-carbon` (`gemini-4-argon` is deprecated. Effective December 15, 2026, API requests will automatically route to `gemini-4-carbon`. Consider `gemini-4-neon` for faster responses.)",
    "notice": "`gemini-4-argon` is deprecated. Effective December 15, 2026, it will no longer be available to select in Google AI Studio. API requests to `gemini-4-argon` will automatically route to `gemini-4-carbon` at Gemini 4 Carbon rates. Update your model string to `gemini-4-carbon`, or use `gemini-4-neon` for faster responses. Review the Gemini 4 Carbon migration guide or the Gemini 4 Neon migration guide before December 15, 2026."
  },
  "lyria-realtime-exp": {
    "id": "lyria-realtime-exp",
    "provider": "google",
    "word": "deprecated",
    "pageWord": "`lyria-realtime-exp` is deprecated",
    "shutdown": "2026-12-15",
    "dateText": "December 15, 2026",
    "replacement": "None",
    "replacementForm": "text",
    "url": "https://aistudio.google.com/docs/deprecations.md",
    "readOn": "2026-12-11",
    "section": "Lyria models › Preview models",
    "quote": "`lyria-realtime-exp` | May 20, 2025 | December 15, 2026 | None (`lyria-realtime-exp` and the Live Music API `BidiGenerateMusic` endpoint will shut down on December 15, 2026, with no automatic rerouting. For non-real-time music generation, see [`lyria-3.5`](/docs/models/lyria-3.5) and [`lyria-3-clip-preview`](/docs/models/lyria-3-clip-preview).)",
    "notice": "`lyria-realtime-exp` is deprecated and will shut down on December 15, 2026. Starting on that date, it will no longer be available in the Gemini API or Google AI Studio. API requests won't automatically reroute. Live Music sessions will fail with WebSocket close errors, and REST calls to `lyria-realtime-exp` will return HTTP `4xx` errors. `lyria-realtime-exp` is the only model on the Live Music API (`BidiGenerateMusic` endpoint). Real-time streaming music generation and the Google GenAI SDK `live.music.connect` methods will retire on the same date. Remove or disable Live Music API and `live.music.connect` calls before December 15, 2026. For non-real-time music generation, use the `lyria-3.5` or `lyria-3-clip-preview` models. See Generate music with Lyria 3.5."
  },
  "gpt-5": {
    "id": "gpt-5",
    "provider": "openai",
    "word": "deprecated",
    "pageWord": "Deprecated",
    "ourWord": "Upcoming deprecations: Deprecated",
    "table": "Upcoming deprecations",
    "announced": "2026-06-11",
    "shutdown": "2026-12-11",
    "dateText": "Dec 11, 2026",
    "replacement": "gpt-6.2-sol",
    "url": "https://developers.openai.com/api/docs/deprecations.md",
    "readOn": "2026-12-11",
    "quote": "| **Dec 11, 2026** | `gpt-5`, `gpt-5-2025-08-07`                              | Deprecated | `gpt-6.2-sol`                                              | Jun 11, 2026 |"
  },
  "gpt-4o": {
    "id": "gpt-4o",
    "provider": "openai",
    "word": "deprecated",
    "pageWord": "Deprecated",
    "ourWord": "Upcoming deprecations: Deprecated",
    "table": "Upcoming deprecations",
    "announced": "2026-10-14",
    "shutdown": "2027-01-14",
    "dateText": "Jan 14, 2027",
    "replacement": "gpt-6-luna",
    "url": "https://developers.openai.com/api/docs/deprecations.md",
    "readOn": "2026-12-11",
    "quote": "| **Jan 14, 2027** | GPT-4o (`gpt-4o-2024-08-06`, `gpt-4o-2024-11-20`)        | Deprecated | `gpt-6-luna`                                               | Oct 14, 2026 |",
    "matchedBy": "display-name",
    "alsoUrl": "https://developers.openai.com/api/docs/models/gpt-4o.md",
    "alsoQuote": "Status: Deprecated",
    "alsoReadOn": "2026-12-11"
  },
  "gpt-4o-mini": {
    "id": "gpt-4o-mini",
    "provider": "openai",
    "word": "deprecated",
    "pageWord": "Deprecated",
    "ourWord": "Upcoming deprecations: Deprecated",
    "table": "Upcoming deprecations",
    "announced": "2026-10-14",
    "shutdown": "2027-01-14",
    "dateText": "Jan 14, 2027",
    "replacement": "gpt-6-luna",
    "url": "https://developers.openai.com/api/docs/deprecations.md",
    "readOn": "2026-12-11",
    "quote": "| **Jan 14, 2027** | GPT-4o mini (`gpt-4o-mini-2024-07-18`)                                                                                | Deprecated | `gpt-6-luna`                                               | Oct 14, 2026 |",
    "matchedBy": "display-name",
    "alsoUrl": "https://developers.openai.com/api/docs/models/gpt-4o-mini.md",
    "alsoQuote": "Status: Deprecated",
    "alsoReadOn": "2026-12-11"
  },
  "gpt-4.1": {
    "id": "gpt-4.1",
    "provider": "openai",
    "word": "deprecated",
    "pageWord": "Deprecated",
    "ourWord": "Upcoming deprecations: Deprecated",
    "table": "Upcoming deprecations",
    "announced": "2026-10-14",
    "shutdown": "2027-01-14",
    "dateText": "Jan 14, 2027",
    "replacement": "gpt-6-luna",
    "url": "https://developers.openai.com/api/docs/deprecations.md",
    "readOn": "2026-12-11",
    "quote": "| **Jan 14, 2027** | GPT-4.1 (`gpt-4.1-2025-04-14`)                                                                                        | Deprecated | `gpt-6-luna`                                               | Oct 14, 2026 |",
    "matchedBy": "display-name",
    "alsoUrl": "https://developers.openai.com/api/docs/models/gpt-4.1.md",
    "alsoQuote": "Status: Deprecated",
    "alsoReadOn": "2026-12-11"
  },
  "gpt-4.1-mini": {
    "id": "gpt-4.1-mini",
    "provider": "openai",
    "word": "deprecated",
    "pageWord": "Deprecated",
    "ourWord": "Upcoming deprecations: Deprecated",
    "table": "Upcoming deprecations",
    "announced": "2026-10-14",
    "shutdown": "2027-01-14",
    "dateText": "Jan 14, 2027",
    "replacement": "gpt-6-luna",
    "url": "https://developers.openai.com/api/docs/deprecations.md",
    "readOn": "2026-12-11",
    "quote": "| **Jan 14, 2027** | GPT-4.1 mini (`gpt-4.1-mini-2025-04-14`)                                                                              | Deprecated | `gpt-6-luna`                                               | Oct 14, 2026 |",
    "matchedBy": "display-name",
    "alsoUrl": "https://developers.openai.com/api/docs/models/gpt-4.1-mini.md",
    "alsoQuote": "Status: Deprecated",
    "alsoReadOn": "2026-12-11"
  }
};

/** Put each named bundled row back as it was read 2026-12-11; returns the function that restores the bundled rows (for a describe's beforeAll/afterAll). */
export function setRows(ids: string[]): () => void {
  const kept = ids.map((id) => {
    const r = LEDGER.find((x) => x.id === id && x.provider === ROWS_1211[id]!.provider) as unknown as Record<string, unknown> | undefined;
    if (!r) throw new Error(`no bundled row for ${id}`);
    const copy = { ...r };
    for (const k of Object.keys(r)) delete r[k];
    Object.assign(r, structuredClone(ROWS_1211[id]));
    return { r, copy };
  });
  return () => {
    for (const { r, copy } of kept) {
      for (const k of Object.keys(r)) delete r[k];
      Object.assign(r, copy);
    }
  };
}

/** Run `fn` with each named bundled row as it was read 2026-12-11; the bundled rows are restored after, whatever happens. */
export function withRows<T>(ids: string[], fn: () => T): T {
  const restore = setRows(ids);
  let out: T;
  try {
    out = fn();
  } catch (e) {
    restore();
    throw e;
  }
  // an async test body: the rows are restored when it settles, not when it first awaits
  if (out instanceof Promise) return out.finally(restore) as T;
  restore();
  return out;
}
