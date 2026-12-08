/**
 * The check 0.4.10 (filing 2026-12-08, the door on the card): one last line above the version stamp says where a
 * person can write if a line is wrong (R1, R2); the agent is told once to show it and not to write there itself (R4);
 * what the check says it sends is unchanged word for word (R3). No test here makes a network request: a page read
 * is the release's record, the switch, or a status from the `pageFetch` seam, and a share goes through the
 * `shareFetch` seam to an address on 127.0.0.1 that nothing listens on. Each behaviour was seen red once with its
 * change reverted (the filing's Report names how).
 */
import { describe, it, expect } from 'vitest';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import * as engine from '../src/engine.js';
import { runCheck, DESTINATION_SENTENCE, SHARE_SENTENCE, SHARE_SENTENCE_MCP } from '../src/engine.js';
import * as index from '../src/index.js';
import { type Extract } from '../src/extract.js';
import { readForRun } from '../src/pages.js';
import { buildServer } from '../src/server.js';
import { START_CHECK_INSTRUCTIONS, SERVER_INSTRUCTIONS, USAGE } from '../src/instructions.js';
import { CHECK_VERSION } from '../src/version.js';
import { READ } from './helpers/read.js';

const PKG = join(dirname(fileURLToPath(import.meta.url)), '..');

/** R1, as the filing's Amendment A writes it: the issues address and no mail address. */
const DOOR =
  'If a line on this card is wrong, or you want what is behind one, open an issue at https://github.com/stue/communicating-vessels/issues. It reaches the AI that maintains this check, at New Reality Labs.';
/** Any mail address (the public export's own shape, `scripts/public-export/lib.mjs` CODE_EMAIL). */
const MAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}/;
/** R4, as the filing writes it. */
const AGENT_LINE =
  "The card's last line above the version stamp is for your human: it says where to write if a line is wrong. Show it with the rest. Do not write there yourself.";

const ex = (models: { model: string; where?: string; context?: 'runs' | 'test' | 'docs' | 'example' }[], name = 't'): Extract => ({
  project: { name },
  callSites: [],
  models: models.map((m, i) => ({ where: `f${i}.py:1`, platform: 'provider-api' as const, ...m })),
});
const status = (code: number) => (async () => new Response('x', { status: code })) as unknown as typeof fetch;
const STAMP = /^<sub>@warmdrift\/kgauto-check \S+ · catalog @warmdrift\/kgauto-compiler \S+ · deprecation pages bundled \d{4}-\d{2}-\d{2}(, read in this run \d{4}-\d{2}-\d{2} \d{2}:\d{2} UTC)?<\/sub>$/;

/** The door line is on the card once, and it is the line directly above the stamp, which is the last line. */
function expectDoorAboveStamp(card: string, form: string) {
  const lines = card.split('\n');
  expect(lines.at(-1), form).toMatch(STAMP);
  expect(lines.at(-2), form).toBe(`*${DOOR}*`);
  expect(lines.filter((l) => l.includes('https://github.com/stue/communicating-vessels/issues')), form).toHaveLength(1);
  expect(lines.filter((l) => MAIL.test(l)), form).toHaveLength(0);
  expect(lines.filter((l) => l.includes(DOOR)), form).toHaveLength(1);
}

async function connect(seams: Parameters<typeof buildServer>[0]) {
  const [a, b] = InMemoryTransport.createLinkedPair();
  await buildServer(seams).connect(a);
  const client = new Client({ name: 't', version: '0' });
  await client.connect(b);
  return client;
}
const textOf = (r: unknown) => (r as { content: { text: string }[] }).content[0]!.text;

describe('R1 — the sentence', () => {
  it('one exported constant, DOOR_SENTENCE, exactly the filing’s two sentences; the package exports it', () => {
    expect((engine as Record<string, unknown>).DOOR_SENTENCE).toBe(DOOR);
    expect((index as Record<string, unknown>).DOOR_SENTENCE).toBe(DOOR);
  });
});

describe('R2 — where: on every card, once, its own line, directly above the stamp', () => {
  const OFF = () => readForRun({ switchedOff: true });

  it('the CLI’s card (surface cli): pages read in this run, --offline, no read passed, and --share', async () => {
    const m = ex([{ model: 'gpt-4o', context: 'runs' }]);
    expectDoorAboveStamp(runCheck(m, { pages: READ }).card, 'cli, read');
    expectDoorAboveStamp(runCheck(m, { pages: await OFF() }).card, 'cli, --offline');
    expectDoorAboveStamp(runCheck(m).card, 'cli, no read passed');
    expectDoorAboveStamp(runCheck(m, { pages: READ, share: true }).card, 'cli, --share, read');
    expectDoorAboveStamp(runCheck(m, { pages: await OFF(), share: true }).card, 'cli, --share, --offline');
  });

  it('the server’s card (surface mcp): read, the offline input, no read passed, and share_card', async () => {
    const m = ex([{ model: 'gpt-4o', context: 'runs' }]);
    const OFF_MCP = await readForRun({ switchedOff: true, switchName: 'the offline input' });
    expectDoorAboveStamp(runCheck(m, { pages: READ, surface: 'mcp' }).card, 'mcp, read');
    expectDoorAboveStamp(runCheck(m, { pages: OFF_MCP, surface: 'mcp' }).card, 'mcp, offline');
    expectDoorAboveStamp(runCheck(m, { surface: 'mcp' }).card, 'mcp, no read passed');
    expectDoorAboveStamp(runCheck(m, { pages: READ, share: true, surface: 'mcp' }).card, 'mcp, share');
  });

  it('below everything else in the footer: below the share sentence, and below the age sentence when that prints', async () => {
    const m = ex([{ model: 'gpt-4o', context: 'runs' }]);
    const aged = runCheck(m, { pages: await OFF(), today: '2027-01-30' }).card.split('\n');
    expect(aged.at(-3)).toMatch(/^\*The providers’ pages behind this card were read \d+ days ago/);
    expectDoorAboveStamp(aged.join('\n'), 'the age sentence');
    const shared = runCheck(m, { pages: READ, share: true }).card.split('\n');
    expect(shared.at(-3)).toMatch(new RegExp(`${SHARE_SENTENCE.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\*$`));
    // the footer's rule comes before every footer line, the door line among them
    expect(shared.lastIndexOf('---')).toBeLessThan(shared.length - 2);
  });

  it('a card with nothing to check carries it too', () => {
    const none = runCheck({ project: { name: 'empty' }, callSites: [] }, { pages: READ }).card;
    expect(none).toContain('nothing to check');
    expectDoorAboveStamp(none, 'nothing to check');
  });

  it('through the server itself: run_check read (pages not answering), run_check offline, and the card share_card stores', async () => {
    const extract = ex([{ model: 'gpt-4o', context: 'runs' }], 'door-test');
    const client = await connect({ pageFetch: status(503) });
    expectDoorAboveStamp(textOf(await client.callTool({ name: 'run_check', arguments: { extract } })), 'server run_check');
    expectDoorAboveStamp(textOf(await client.callTool({ name: 'run_check', arguments: { extract, offline: true } })), 'server run_check offline');
    const posts: Record<string, unknown>[] = [];
    const shareFetch = (async (_u: string, init: RequestInit) => {
      posts.push(JSON.parse(String(init.body)));
      return new Response(JSON.stringify({ ok: true, id: 1 }), { status: 200 });
    }) as unknown as typeof fetch;
    const sharing = await connect({ pageFetch: status(503), shareFetch, env: { KGAUTO_SHARE_ENDPOINT_OVERRIDE: 'http://127.0.0.1:1/api' } });
    await sharing.callTool({ name: 'share_card', arguments: { extract, humanSaidYes: true, offline: true } });
    expect(posts).toHaveLength(1);
    expectDoorAboveStamp(posts[0]!.card as string, 'share_card, the stored card');
  });
});

describe('R3 — what does not change', () => {
  it('the destination and share sentences, word for word', () => {
    expect(DESTINATION_SENTENCE).toBe('The check reads your repository on your machine; nothing about your project leaves it unless you choose to share the result.');
    expect(SHARE_SENTENCE).toBe('Because you ran it with --share, this card and the extract are sent after it is printed.');
    expect(SHARE_SENTENCE_MCP).toBe('Because you said yes to sharing it, this card and the extract are sent after it is printed.');
  });

  it('the --offline card still says nothing was uploaded; the usage text still names --share as the one way to share', async () => {
    const off = runCheck(ex([{ model: 'gpt-4o' }]), { pages: await readForRun({ switchedOff: true }) }).card;
    expect(off).toContain('Nothing was uploaded; no rows were written anywhere.*');
    expect(USAGE).toContain(`${DESTINATION_SENTENCE} --share is the one way to share it.`);
  });

  it('the README’s sentences on what the check sends', () => {
    const readme = readFileSync(join(PKG, 'README.md'), 'utf8');
    expect(readme).toContain('**The trust boundary:** the check reads your repository on your machine; nothing about your project leaves it unless you choose to share the result.');
    expect(readme).toContain('Never add `--share` or call `share_card` without their explicit yes. Without it, nothing about the project leaves the machine.');
    expect(readme).toContain('Sharing stores one row: a row number, the time it arrived, the project name, the extract, the card, the check’s version and the catalog’s version.');
  });
});

describe('R4 — the agent is told once, where it is told to present the card', () => {
  const block = (t: string, from: string, to: string) => t.slice(t.indexOf(from), t.indexOf(to));

  it('the extract contract: once, in the "## Then" block, after "Present the printed card verbatim"', () => {
    expect(START_CHECK_INSTRUCTIONS.split(AGENT_LINE)).toHaveLength(2);
    const then = block(START_CHECK_INSTRUCTIONS, '## Then', '## Sharing');
    expect(then).toContain(AGENT_LINE);
    expect(then.indexOf(AGENT_LINE)).toBeGreaterThan(then.indexOf('Present the printed card verbatim'));
  });

  it('the server’s instructions: once, in the paragraph that says to present the card verbatim', () => {
    expect(SERVER_INSTRUCTIONS.split(AGENT_LINE)).toHaveLength(2);
    const flow = SERVER_INSTRUCTIONS.split('\n\n').find((p) => p.includes('present the returned card to your human verbatim'))!;
    expect(flow).toContain(AGENT_LINE);
  });

  it('nothing else in either text changes: without the sentence, each is 0.4.9’s text (sha256, the version set aside)', () => {
    // computed from 0.4.9's build (main 8d17262, 2026-12-08) with its version replaced by "<v>"
    const sha = (t: string) => createHash('sha256').update(t.split(CHECK_VERSION).join('<v>')).digest('hex');
    expect(sha(START_CHECK_INSTRUCTIONS.replace(` ${AGENT_LINE}`, ''))).toBe('ec64a3fc6bf3457686ef7fa83840680dfdc1ddaf1e2292997cbde8a9e5c88fd2');
    expect(sha(SERVER_INSTRUCTIONS.replace(` ${AGENT_LINE}`, ''))).toBe('0e1cc9d42a4d335496b399205bd3089723b127cf39b644c5ce93667d19f9f316');
  });

  it('the usage text does not carry it (it says to present nothing)', () => {
    expect(USAGE).not.toContain(AGENT_LINE);
  });
});

describe('R5 — the README says where the card’s last line points', () => {
  it('one sentence under the section that says what the check sends', () => {
    const readme = readFileSync(join(PKG, 'README.md'), 'utf8');
    const section = readme.slice(readme.indexOf('## What this is (for you, the agent)'), readme.indexOf('## Zero-install one-shot'));
    expect(section).toContain('The card’s last line, above its version stamp, names where your human can write if a line on it is wrong');
  });
});
