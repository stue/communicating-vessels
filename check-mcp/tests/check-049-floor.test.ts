/**
 * The check 0.4.9, R4 — a "not before" date before the run is said as before the run, whether or not it was already past on
 * the day the page was read. No row of the ledger read 2026-12-03 reaches the case (its seven *scheduled for shutdown* floors
 * are all after the read), so two rows are planted in the ledger for this file only (a module mock, as in
 * tests/check-045-m10.test.ts): until 0.4.9 a floor already past on the read day printed "not before <date>" with nothing more.
 */
import { describe, it, expect, vi } from 'vitest';
import type { LedgerRow } from '../src/lifecycle-types.js';

const SCHEDULED: LedgerRow = {
  id: 'made-up-floor-2',
  provider: 'google',
  word: 'scheduled for shutdown',
  ourWord: 'shutdown date November 1, 2026, no deprecation word on either page',
  wordBy: 'ours',
  shutdownFloor: '2026-11-01',
  dateText: 'November 1, 2026',
  url: 'https://aistudio.google.com/docs/deprecations.md', // 0.4.12 (Amendment A1)
  readOn: '2026-12-03',
  section: 'Gemini 9 models',
  quote: '`made-up-floor-2` | May 1, 2026 | November 1, 2026 | ',
};
const DEPRECATED: LedgerRow = {
  id: 'made-up-floor-3',
  provider: 'anthropic',
  word: 'deprecated',
  pageWord: 'Deprecated',
  announced: '2026-10-01',
  shutdownFloor: '2026-11-01',
  dateText: 'Not sooner than November 1, 2026',
  url: 'https://platform.claude.com/docs/en/about-claude/model-deprecations.md',
  readOn: '2026-12-03',
  quote: '| made-up-floor-3 | Deprecated | October 1, 2026 | Not sooner than November 1, 2026 |',
};

vi.mock('../src/lifecycle-ledger.js', async (importOriginal) => {
  const real = await importOriginal<typeof import('../src/lifecycle-ledger.js')>();
  return { ...real, LEDGER: [...real.LEDGER, SCHEDULED, DEPRECATED] };
});

const titleOf = async (id: string, today: string) => {
  const { runCheck } = await import('../src/engine.js');
  const { ExtractSchema } = await import('../src/extract.js');
  const e = ExtractSchema.parse({ project: { name: 't' }, callSites: [], models: [{ model: id, where: 'a.py:1', platform: 'provider-api' }] });
  return runCheck(e, { today }).findings.find((x) => x.title.includes(`\`${id}\``))!.title;
};

describe('R4 — a floor past before the page was read still carries its distance', () => {
  it('scheduled for shutdown', async () => {
    expect(await titleOf('made-up-floor-2', '2026-12-03')).toBe("On Google's own API, `made-up-floor-2` is scheduled for shutdown not before 2026-11-01, a date 32 days before this run");
  });
  it('deprecated, with a floor', async () => {
    expect(await titleOf('made-up-floor-3', '2026-12-03')).toBe("On Anthropic's own API, `made-up-floor-3` is deprecated; shutdown not before 2026-11-01, a date 32 days before this run");
  });
  it('a floor ahead of the run is said as before', async () => {
    expect(await titleOf('made-up-floor-3', '2026-10-15')).toBe("On Anthropic's own API, `made-up-floor-3` is deprecated; shutdown not before 2026-11-01");
  });
});
