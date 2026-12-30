/**
 * family-replacement — which model of a family may be named as the one to move to (alpha.148, fix passes 1 and 2).
 *
 * The one place that decides it. Read by the library (`family-resolution.ts`, for the `consumer-on-stale-model` advisory)
 * and by the daily watch that writes the same advisory (`scripts/model-version-watch.mjs`). Plain JavaScript, so that the
 * watch runs it from the source, with no build: a watch on an old `dist/` would keep an old rule. Types beside it, in
 * `family-replacement.d.mts`. No imports, no I/O.
 *
 * The rule: never a release older than the model, never one its own provider calls legacy, deprecated or retired, never one
 * under the archetype's floor. The family's own head on that archetype, where it passes; else the newest `current` model of
 * the family that does; else none.
 */

/** The provider's words for a model on its way out (`PROVIDER_LIFECYCLE_ON_THE_WAY_OUT` in profiles.ts; a test holds the two equal). */
export const RETIRING_WORDS = Object.freeze(['legacy', 'deprecated', 'retired']);

/**
 * The version a model id carries: `claude-opus-5-5` → [5, 5], `gemini-3.8-flash` → [3, 8], `gpt-6-astra` → [6, 0].
 * Undefined where the id has none (`deepseek-flash`). No profile holds a release date; inside a family this order is the
 * release order, held to the providers' own dates in tests/alpha148-stale-target.test.ts.
 */
export function versionInId(id) {
  const m = /-v?(\d{1,2})(?:[.-](\d{1,2}))?(?=-|$)/.exec(id);
  return m ? [Number(m[1]), Number(m[2] ?? 0)] : undefined;
}

/** Is `a` an earlier release than `b`, both of one family? Undefined where an id carries no version to read. */
export function isOlderInFamily(a, b) {
  const [x, y] = [versionInId(a), versionInId(b)];
  if (!x || !y) return undefined;
  return x[0] !== y[0] ? x[0] < y[0] : x[1] < y[1];
}

/** The least score a model needs on an archetype to be picked for it (`ARCHETYPE_FLOOR_DEFAULT` in compatibility.ts; a test holds the two equal). */
export const ARCHETYPE_FLOOR = 6;

/** A model's score on an archetype; 5 where it has none, 0 where no archetype is asked for. */
export function scoreOn(archetype, perf) {
  if (!archetype) return 0;
  const score = perf?.[archetype];
  return typeof score === 'number' ? score : 5;
}

export const clearsFloor = (archetype, perf) => !archetype || scoreOn(archetype, perf) >= ARCHETYPE_FLOOR;

/** `version_added` stamps, numeric per segment; the unstamped one is the older. */
export function compareStamps(a, b) {
  if (a === b) return 0;
  if (a === undefined || a === null) return -1;
  if (b === undefined || b === null) return 1;
  const sa = String(a).split(/[.\-]/);
  const sb = String(b).split(/[.\-]/);
  const n = Math.max(sa.length, sb.length);
  for (let i = 0; i < n; i++) {
    const x = sa[i];
    const y = sb[i];
    if (x === undefined) return -1;
    if (y === undefined) return 1;
    if (x === y) continue;
    const nx = /^\d+$/.test(x) ? Number(x) : NaN;
    const ny = /^\d+$/.test(y) ? Number(y) : NaN;
    if (!Number.isNaN(nx) && !Number.isNaN(ny)) return nx < ny ? -1 : 1;
    return x < y ? -1 : 1;
  }
  return 0;
}

/** A family's order on an archetype, its head first: the score, then the newer stamp, then the id. */
export const familyOrder = (archetype) => (a, b) =>
  scoreOn(archetype, b.archetypePerf) - scoreOn(archetype, a.archetypePerf) ||
  compareStamps(b.versionAdded, a.versionAdded) ||
  (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

/** Why `option` may not be named as the move from `selected`, in words; undefined when it may. Both of one family. */
export function whyNotNamed(option, selected) {
  if (option.id === selected) return 'it is the model itself';
  const word = option.words.find((w) => RETIRING_WORDS.includes(w));
  if (word) return `its provider calls it ${word}`;
  const older = isOlderInFamily(option.id, selected);
  if (older === undefined) return 'its release order cannot be read from the ids';
  return older ? 'it is an older release' : undefined;
}

/**
 * The model to name. `options` are the family's active, current models in the family's own order, its head first; each with
 * every word its provider is on record for (the brain's row and the bundle's profile can differ until a migration lands).
 * `refused` says each one that was passed over, and why.
 */
export function chooseReplacement(selected, options) {
  const refused = [];
  const passing = [];
  options.forEach((o, i) => {
    const why = whyNotNamed(o, selected) ?? (i > 0 && o.currentInBundle === false ? 'it is not `current` in the bundle' : undefined);
    if (why) refused.push({ id: o.id, why });
    else passing.push(o.id);
  });
  if (passing.length === 0) return { target: undefined, isHead: false, refused };
  if (passing[0] === options[0].id) return { target: passing[0], isHead: true, refused };
  // stable: models of one version keep the family's order
  const [target] = [...passing].sort((a, b) => (isOlderInFamily(a, b) ? 1 : isOlderInFamily(b, a) ? -1 : 0));
  return { target, isHead: false, refused };
}

/**
 * The whole decision (fix pass 4), for the library and the watch: `candidates` are the family's active, current models in any
 * order. Those under the archetype's floor go, the rest are put in the family's order, and `chooseReplacement` picks.
 */
export function replacementAmong(selected, archetype, candidates) {
  const under = candidates.filter((c) => !clearsFloor(archetype, c.archetypePerf));
  const options = candidates.filter((c) => clearsFloor(archetype, c.archetypePerf)).sort(familyOrder(archetype));
  const choice = chooseReplacement(selected, options);
  const why = (c) => ({ id: c.id, why: `it scores ${scoreOn(archetype, c.archetypePerf)} on ${archetype}, under the floor of ${ARCHETYPE_FLOOR}` });
  return { ...choice, refused: [...choice.refused, ...under.map(why)] };
}

/**
 * Archetype → the chain head that replaced another model as its head, with the words a sentence uses for it (alpha.130, B4;
 * alpha.136, R1). Read through fallback.ts by the library, which says why each word is what it is.
 */
export const CHAIN_HEAD_REPLACEMENTS = Object.freeze({
  classify: { id: 'gemini-3.5-flash-lite', replaces: 'gemini-2.5-flash', word: 'measured (golden run #55)' },
  extract: { id: 'claude-sonnet-5-5', replaces: 'claude-sonnet-4-6', word: 'measured (golden run #67)' },
  hunt: { id: 'gemini-3.8-flash', replaces: 'gemini-2.5-flash', word: 'curated, unmeasured; placed by the 2026-12-01 retirement' },
  summarize: {
    id: 'claude-haiku-5-5',
    replaces: 'gemini-2.5-flash',
    word: "measured — golden run #56, not worse on 26 of 45, below the 80 % bar, the best floor-holding record of four candidates at the lowest price; the retired head's own 12-01 replacement measured 32 %",
  },
});

/**
 * The recorded replacement of `selected` on this archetype, asked before the family is: the head that took its place, while it
 * still heads the chain (`head`, or the record where the chain was not read), and where its provider does not retire it and,
 * inside one family, it is no older release. The library asks the same in consumer-on-stale-model.ts.
 */
export function recordedReplacement(selected, archetype, { head, words, sameFamily }) {
  const r = Object.hasOwn(CHAIN_HEAD_REPLACEMENTS, archetype) ? CHAIN_HEAD_REPLACEMENTS[archetype] : undefined;
  if (!r || r.replaces !== selected || (head ?? r.id) !== r.id) return undefined;
  const option = { id: r.id, words: words(r.id) };
  const passes = sameFamily(r.id) ? whyNotNamed(option, selected) === undefined : !option.words.some((w) => RETIRING_WORDS.includes(w));
  return passes ? { target: r.id, word: r.word } : undefined;
}
