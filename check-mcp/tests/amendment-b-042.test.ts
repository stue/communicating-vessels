/**
 * Amendment B of the 0.4.2 filing (the seat, 2026-11-14T22:50Z, from the cold read of b3fe174).
 * B1 — a `listed` line says what the model is, by the heading its row sits under on Google's page
 * (the row's `section`), not where it is listed. Run first against b3fe174's code and seen red.
 */
import { describe, it, expect } from 'vitest';
import { runCheck } from '../src/engine.js';
import type { Extract } from '../src/extract.js';
import { LEDGER } from '../src/lifecycle-ledger.js';

const ex = (model: string): Extract => ({ project: { name: 't' }, callSites: [{ id: 's0', model, platform: 'provider-api' }] });
const listedLine = (id: string) => runCheck(ex(id)).findings.find((f) => f.title.includes(`\`${id}\``) && f.title.includes('no shutdown date announced'));

describe('B1 — the listed line says what the model is', () => {
  it('a row in a family’s main table: "among its current models"', () => {
    // 0.4.9: `gemini-4-neon` (until 0.4.9 `gemini-4-argon`, which the page read 2026-12-03 routes to `gemini-4-carbon`)
    expect(listedLine('gemini-4-neon')?.title).toBe(
      "On Google's own API, `gemini-4-neon` has no shutdown date announced: Google's Gemini deprecations page lists it among its current models",
    );
  });

  it('a row under Preview models: "among its preview models", with the replacement clause as before', () => {
    expect(listedLine('gemini-3.1-flash-live-preview')?.title).toBe(
      "On Google's own API, `gemini-3.1-flash-live-preview` has no shutdown date announced: Google's Gemini deprecations page lists it among its preview models; its page names `gemini-4-live`",
    );
  });

  it('a row under Preview agents: "among its preview agents"', () => {
    expect(listedLine('deep-research-preview-04-2026')?.title).toBe(
      "On Google's own API, `deep-research-preview-04-2026` has no shutdown date announced: Google's Gemini deprecations page lists it among its preview agents",
    );
  });

  it('every listed row: the phrase follows its section heading, the line is info, and no line says "is listed on"', () => {
    const listed = LEDGER.filter((r) => r.word === 'listed');
    const by: Record<string, number> = {};
    for (const r of listed) {
      const h3 = r.section?.split(' › ')[1];
      const want = h3 === undefined ? 'current models' : /^Preview models/.test(h3) ? 'preview models' : /^Preview agents/.test(h3) ? 'preview agents' : `?${h3}`;
      by[want] = (by[want] ?? 0) + 1;
      const f = listedLine(r.id);
      expect(f?.title, r.id).toContain(`: Google's Gemini deprecations page lists it among its ${want}`);
      expect(f?.title, r.id).not.toContain('is listed on');
      expect(f?.severity, r.id).toBe('info');
    }
    // 0.4.5: Google's page read 2026-11-20T05:02:18Z lists two more (`gemini-4-neon`, `models/genie-4`; until 0.4.5: 20)
    // 0.4.9: the page read 2026-12-03: `gemini-4-live` and `gemini-4-live-translate` added, `gemini-4-argon` no longer listed (it routes): 23
    // 0.4.11: the page read 2026-12-11: `gemini-transcribe-live-1`, `gemini-transcribe-1` and `gemini-nano-banana-3` added (26);
    // `lyria-realtime-exp` no longer listed among the preview models (its callout gives its shutdown date: deprecated; 8)
    // 0.4.12: the page read 2026-12-15: `lyria-4` and `gemini-decision-2` added (28)
    expect(by).toEqual({ 'current models': 28, 'preview models': 8, 'preview agents': 3 });
  });
});
