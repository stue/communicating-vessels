/**
 * google-tool-schema — what Google does with two ordinary things in a tool's parameters
 * (filing `docs/plans/2026-12-11-googles-tools-two-things-the-lowering-passes-through-a-key-google-refuses-and-an-object-it-returns-empty-filing.md`).
 *
 * The knowledge and its measurements live here, with the advisory rule (R4), not in a
 * `ModelProfile` field. `lower.ts`'s `toGoogleTools` reads `googleToolParameters` from this
 * file, so the lowering and the advisory read one definition of the key.
 *
 * ── The evidence ─────────────────────────────────────────────────────────────
 *
 * 21 calls direct to `generativelanguage.googleapis.com/v1beta/models/{model}:generateContent`,
 * 2026-12-11 between 08:35:42Z and 08:37:58Z, function calling forced (mode ANY), one tool
 * `update_record(id, fields)` and the request "Update record r-17: set status to shipped and
 * priority to 2.", three calls a row. The record is kgauto's own, of 2026-12-11, not published.
 *
 *   1. `additionalProperties` in a tool's `parameters` is refused: HTTP 400 INVALID_ARGUMENT,
 *      `Invalid JSON payload received. Unknown name "additionalProperties" at '<where it stood>':
 *      Cannot find field.` — `'tools[0].function_declarations[0].parameters'` in the 3 calls
 *      with it at the top, `'…parameters.properties[1].value'` in the 6 with it on a parameter.
 *      gemini-3.8-flash: 3 of 3 with `additionalProperties: {type: string}` on a parameter, 3 of
 *      3 with `additionalProperties: false` at the top of the parameters; gemini-3.5-flash-lite:
 *      3 of 3 with it on a parameter.
 *   2. A parameter `{"type": "object", "description": …}` (lower-case type, no `properties` key
 *      at all, one level below the top of the parameters) is answered empty: `"fields": {}` in 3
 *      of 3 calls on gemini-3.8-flash and 3 of 3 on gemini-3.5-flash-lite, where the same
 *      parameter with `status` and `priority` declared came back filled in 3 of 3 on each.
 *
 * A second measurement, the same evening: two other codebases' own tools, called as their code
 * sends them, 2026-12-11, direct to the same endpoint, between 21:36:38Z and 21:36:59Z, three calls
 * each, no function call forced (no `toolConfig` in one, `functionCallingConfig.mode` AUTO in the
 * other). In each, an object parameter with no `properties` key, one level below the top of the
 * parameters, described in words (its type written `OBJECT` in one, `object` in the other; what is
 * left once each codebase's own code took `additionalProperties` out). The record is kgauto's own,
 * of 2026-12-11, not published.
 *
 *   3. It came back filled in every call: the one asked for as `gemini-3.5-flash` answered as
 *      `gemini-3.6-flash` (the response's `modelVersion`) 3 of 3, the one asked for as
 *      `gemini-flash-latest` answered as `gemini-3.8-flash` 3 of 3 (a second such parameter in
 *      that tool came back filled 3 of 3 too). No call of the six came back empty.
 *
 * Which of the two a given call will be is not known: the measurements differ in the forced call,
 * the models, the tools and the requests, and nothing here says which of those decides.
 *
 * Not measured, and so said as not called where an advisory names it: any other Google id; an
 * empty `properties: {}`, a type written otherwise than `object` (forced), an undeclared object
 * deeper than one level. Not measured and never named: the undeclared object
 * inside an array's `items` or an `anyOf` branch; the `parametersJsonSchema` field; the
 * OpenRouter route to a Google id; OpenAI and Anthropic with an undeclared object; the keyword
 * at any place but the top of the parameters and one level below it (the removal walks every
 * subschema keyword anyway: it is the same harmless copy).
 *
 * A third measurement, 2026-12-28 at 06:01:58Z (alpha.148, R3), direct to the same endpoint, function
 * calling forced, one tool `save(type, title)`, ten calls a row on gemini-3.5-flash-lite and on
 * gemini-4-carbon. The record is kgauto's own, not published.
 *
 *   4. `const: 'catalog_entry'` on the string parameter `type` is refused: HTTP 400, `Invalid JSON
 *      payload received. Unknown name "const" at 'tools[0].function_declarations[0].…`, 10 of 10
 *      on each. The same parameter with `enum: ['catalog_entry']` was taken (HTTP 200) and came back
 *      with that value, 10 of 10 on each.
 *
 * So a `const` that is a string goes out as the `enum` of its one value. Google's `enum` is a
 * `string array`, "Possible values of the element of Type.STRING with enum format"
 * (https://aistudio.google.com/api-reference/caching, `Schema`, read 2026-12-29T21:53Z), so a `const`
 * of any other type has no `enum` to become: it is left out, and the advisory says so. On the same
 * page `type` is "required" on a `Schema`: a string `const` with no `type` beside it gets `string`.
 * Not measured: a `const` that is the empty string.
 *
 * A later measurement on another id is a row added to the table it belongs to; the advisory
 * sentences are written from the tables.
 */

import type { BestPracticeAdvisory, ToolDefinition } from '../ir.js';

/** Stable rule codes. Written to `compile_outcome_advisories.code`. */
export const GOOGLE_TOOL_KEY_REMOVED_CODE = 'google-tool-schema-key-removed';
export const GOOGLE_TOOL_OBJECT_UNDECLARED_CODE = 'google-tool-object-without-properties';

/** The JSON-Schema keyword Google's `functionDeclarations[].parameters` refuses (measured, above). */
export const GOOGLE_REFUSED_TOOL_SCHEMA_KEY = 'additionalProperties';

export interface GoogleToolMeasurement {
  /** The model that answered (the response's `modelVersion`). */
  model: string;
  /** The id the request named, where the model that answered is another. */
  asked?: string;
  /** UTC date of the calls. */
  date: string;
  /** What the tool's parameters held, in words. */
  shape: string;
  calls: number;
  /**
   * Calls that showed what the table is about: a 400 refusal (the key table), an empty object (the
   * forced undeclared-object table), an object that came back filled (the declared table and the
   * not-forced table).
   */
  showed: number;
  /** Where the record of the calls is, in words. */
  receipts: string;
}

// alpha.141 (Amendment B 5) — where each record set is, said in words: a path in kgauto's own tree
// means nothing to a reader of the package. The tests hold the paths they re-read.
const RECORDS_FORCED = "kgauto's own records of 2026-12-11 (the forced calls), not published";
const RECORDS_OTHER_CODEBASES = "kgauto's own records of 2026-12-11 (two other codebases' own tools), not published";

const RECORDS_CONST = "kgauto's own records of 2026-12-28 (a const in a tool), not published";

/** The one undeclared-object shape that was called, in the words R3 prints. */
export const MEASURED_UNDECLARED_SHAPE =
  "an object with no `properties` key, one level below the top of a tool's parameters";

/** Fault 1 — the key refused with HTTP 400. */
export const GOOGLE_KEY_REFUSAL_MEASUREMENTS: readonly GoogleToolMeasurement[] = Object.freeze([
  { model: 'gemini-3.8-flash', date: '2026-12-11', shape: 'additionalProperties: {type: string} on a parameter', calls: 3, showed: 3, receipts: RECORDS_FORCED },
  { model: 'gemini-3.8-flash', date: '2026-12-11', shape: 'additionalProperties: false at the top of the parameters', calls: 3, showed: 3, receipts: RECORDS_FORCED },
  { model: 'gemini-3.5-flash-lite', date: '2026-12-11', shape: 'additionalProperties: {type: string} on a parameter', calls: 3, showed: 3, receipts: RECORDS_FORCED },
]);

/** Fault 3 (alpha.148) — `const` refused with HTTP 400. */
export const GOOGLE_CONST_REFUSAL_MEASUREMENTS: readonly GoogleToolMeasurement[] = Object.freeze([
  { model: 'gemini-3.5-flash-lite', date: '2026-12-28', shape: "const: 'catalog_entry' on a string parameter", calls: 10, showed: 10, receipts: RECORDS_CONST },
  { model: 'gemini-4-carbon', date: '2026-12-28', shape: "const: 'catalog_entry' on a string parameter", calls: 10, showed: 10, receipts: RECORDS_CONST },
]);

/** Fault 2 — an object parameter with no declared properties answered `{}`. */
export const GOOGLE_UNDECLARED_OBJECT_MEASUREMENTS: readonly GoogleToolMeasurement[] = Object.freeze([
  { model: 'gemini-3.8-flash', date: '2026-12-11', shape: MEASURED_UNDECLARED_SHAPE, calls: 3, showed: 3, receipts: RECORDS_FORCED },
  { model: 'gemini-3.5-flash-lite', date: '2026-12-11', shape: MEASURED_UNDECLARED_SHAPE, calls: 3, showed: 3, receipts: RECORDS_FORCED },
]);

/** The same parameter with its fields declared, the control both object rows were read against. */
export const GOOGLE_DECLARED_OBJECT_MEASUREMENTS: readonly GoogleToolMeasurement[] = Object.freeze([
  { model: 'gemini-3.8-flash', date: '2026-12-11', shape: 'the same parameter with status and priority declared', calls: 3, showed: 3, receipts: RECORDS_FORCED },
  { model: 'gemini-3.5-flash-lite', date: '2026-12-11', shape: 'the same parameter with status and priority declared', calls: 3, showed: 3, receipts: RECORDS_FORCED },
]);

/** The second undeclared-object shape that was called, in the words the advisory prints. */
export const MEASURED_UNDECLARED_NOT_FORCED_SHAPE =
  "an object parameter with no `properties` key, one level below the top of a tool's parameters, described in words " +
  '(its type written `OBJECT` in one codebase, `object` in the other)';

/**
 * An object parameter with no declared properties, in two other codebases' own tools, called as their
 * code sends them, 2026-12-11, no function call forced; `showed` counts the calls whose answer came
 * back filled. Written from the stored responses.
 */
export const GOOGLE_UNDECLARED_OBJECT_NOT_FORCED_MEASUREMENTS: readonly GoogleToolMeasurement[] = Object.freeze([
  {
    model: 'gemini-3.6-flash',
    asked: 'gemini-3.5-flash',
    date: '2026-12-11',
    shape: "an object parameter with no `properties` key, its type written 'OBJECT', one level below the top, described in words; no toolConfig",
    calls: 3,
    showed: 3,
    receipts: RECORDS_OTHER_CODEBASES,
  },
  {
    model: 'gemini-3.8-flash',
    asked: 'gemini-flash-latest',
    date: '2026-12-11',
    shape: "an object parameter with no `properties` key, its type written 'object', one level below the top, described in words; functionCallingConfig mode AUTO",
    calls: 3,
    showed: 3,
    receipts: RECORDS_OTHER_CODEBASES,
  },
]);

// ─────────────────────────────────────────────────────────────────────────
// R1 — the copy of a tool's parameters that Google is sent
// ─────────────────────────────────────────────────────────────────────────

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return v !== null && typeof v === 'object' && !Array.isArray(v);
}

// JSON-Schema keywords whose value is a schema (or, for `items`, a draft-4 array of schemas).
// Walked whether or not Google takes the keyword itself: the removal is the same copy, and none
// of these places was measured (only the top of the parameters and one level below it were).
const SCHEMA_VALUED = new Set([
  'items',
  'additionalItems',
  'contains',
  'not',
  'if',
  'then',
  'else',
  'propertyNames',
  'unevaluatedItems',
  'unevaluatedProperties',
  'contentSchema',
]);
// Keywords whose value is an array of schemas.
const SCHEMA_ARRAYS = new Set(['anyOf', 'oneOf', 'allOf', 'prefixItems']);
// Keywords whose value maps a NAME to a schema. The names are the user's own (a property may be
// called `additionalProperties`); only the schemas under them are walked. Draft-7 `dependencies`
// maps a name to a schema OR to an array of property names; an array is not a schema and is
// carried as it is.
const SCHEMA_MAPS = new Set([
  'properties',
  'patternProperties',
  '$defs',
  'definitions',
  'dependentSchemas',
  'dependencies',
]);

/** What the walk took out, by the kind of value the keyword held. */
export interface RemovedKinds {
  /** `additionalProperties: false` — the object was closed. */
  closed: number;
  /** `additionalProperties: { … }` — a schema for the values of an open map. */
  typed: number;
  /** Any other value (`true`, or something that is neither). */
  other: number;
}

/** alpha.148 (R3) — what the walk did with `const`. */
export interface ConstKinds {
  /** A string: sent as the `enum` of its one value, which says the same. */
  toEnum: number;
  /** Any other value: left out, so the model is not told the one value the place takes. */
  removed: number;
}

/** What one walk counts. */
interface Tally {
  kinds: RemovedKinds;
  consts: ConstKinds;
}

interface Stripped {
  value: unknown;
  removed: number;
}

function stripSchema(node: unknown, tally: Tally): Stripped {
  const { kinds, consts } = tally;
  if (!isPlainObject(node)) return { value: node, removed: 0 };
  // The one value the schema takes, where it is a string: it outranks an `enum` written beside it.
  const only = typeof node['const'] === 'string' ? node['const'] : undefined;
  let removed = 0;
  let changed = false;
  const copy: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(node)) {
    if (k === GOOGLE_REFUSED_TOOL_SCHEMA_KEY) {
      removed += 1;
      changed = true;
      if (v === false) kinds.closed += 1;
      else if (isPlainObject(v)) kinds.typed += 1;
      else kinds.other += 1;
      continue;
    }
    if (k === 'const') {
      changed = true;
      if (only === undefined) {
        consts.removed += 1;
        continue;
      }
      consts.toEnum += 1;
      if (!('type' in node)) copy['type'] = 'string';
      copy['enum'] = [only];
      continue;
    }
    if (k === 'enum' && only !== undefined) continue;
    let next = v;
    if ((SCHEMA_VALUED.has(k) || SCHEMA_ARRAYS.has(k)) && Array.isArray(v)) {
      const parts = v.map((x) => stripSchema(x, tally));
      if (parts.some((p, i) => p.value !== v[i])) next = parts.map((p) => p.value);
      removed += parts.reduce((n, p) => n + p.removed, 0);
    } else if (SCHEMA_VALUED.has(k)) {
      const s = stripSchema(v, tally);
      next = s.value;
      removed += s.removed;
    } else if (SCHEMA_MAPS.has(k) && isPlainObject(v)) {
      const mapCopy: Record<string, unknown> = {};
      let mapChanged = false;
      for (const [name, sub] of Object.entries(v)) {
        const s = stripSchema(sub, tally);
        mapCopy[name] = s.value;
        removed += s.removed;
        if (s.value !== sub) mapChanged = true;
      }
      if (mapChanged) next = mapCopy;
    }
    // Every other keyword's value (`default`, `enum`, `examples`, `required`, …) is
    // data, not a schema: carried as it is, whatever keys it holds.
    if (next !== v) changed = true;
    copy[k] = next;
  }
  return changed ? { value: copy, removed } : { value: node, removed: 0 };
}

/**
 * R1 — the parameters a Google request carries for one tool: the caller's schema with the
 * keyword `additionalProperties` removed wherever it is a schema keyword (the top, any nested
 * schema under `properties`, `items`, `anyOf`/`oneOf`/`allOf`, `dependencies`,
 * `dependentSchemas`, `contentSchema` and the other subschema keywords). A property NAMED
 * `additionalProperties` under `properties` is the user's own field and stays. Pure: the
 * caller's object is never changed. With nothing removed, the caller's own object is returned
 * (the request is byte-equal to the one main sent); otherwise a copy, with every other key in
 * its order. `kinds` counts the removed values by kind (R2's suggestion reads it).
 *
 * alpha.148 (R3) — `const`, at the same places and depths: a string becomes the `enum` of its one
 * value, any other value is left out; `consts` counts both. `removed` counts `additionalProperties`
 * alone, as before.
 */
export function googleToolParameters(schema: Record<string, unknown>): {
  parameters: Record<string, unknown>;
  removed: number;
  kinds: RemovedKinds;
  consts: ConstKinds;
} {
  const tally: Tally = { kinds: { closed: 0, typed: 0, other: 0 }, consts: { toEnum: 0, removed: 0 } };
  const s = stripSchema(schema, tally);
  return { parameters: s.value as Record<string, unknown>, removed: s.removed, ...tally };
}

// ─────────────────────────────────────────────────────────────────────────
// R3 — object parameters with no declared properties
// ─────────────────────────────────────────────────────────────────────────

function isObjectType(schema: Record<string, unknown>): boolean {
  return typeof schema['type'] === 'string' && schema['type'].toLowerCase() === 'object';
}

/**
 * An object declares fields when it carries a non-empty `properties`. An empty `properties: {}`
 * declares none (and is what an absent map reads as once Google parses the JSON into its
 * protobuf `Schema`, where an empty map and a missing one are the same). An object whose fields
 * come from `anyOf`/`oneOf`/`allOf` or a `$ref` was not measured, so it is not named.
 */
function declaresNothing(schema: Record<string, unknown>): boolean {
  if (['anyOf', 'oneOf', 'allOf', '$ref'].some((k) => k in schema)) return false;
  const props = schema['properties'];
  return !(isPlainObject(props) && Object.keys(props).length > 0);
}

/** One object parameter that declares no properties, and how its shape differs from the one called. */
export interface UndeclaredObjectFinding {
  /** `fields`, `patch.meta`. */
  path: string;
  /**
   * Empty when the shape is the one every empty-object call of the forced measurement used: `type:
   * 'object'` in lower case, no `properties` key at all, one level below the top of the tool's
   * parameters. Otherwise each way it differs, in words.
   */
  differs: string[];
}

/**
 * The object parameters under `properties`, at any depth of `properties`, that declare no
 * properties, each with how its shape differs from the measured one. The root is never one: a
 * tool whose parameters are `{ type: 'object', properties: {} }` takes nothing. Not walked (not
 * measured): `items`, `anyOf` branches, `$defs`.
 */
export function undeclaredObjectFindings(schema: Record<string, unknown> | undefined): UndeclaredObjectFinding[] {
  const out: UndeclaredObjectFinding[] = [];
  const walk = (node: Record<string, unknown>, prefix: string, depth: number): void => {
    const props = node['properties'];
    if (!isPlainObject(props)) return;
    for (const [name, sub] of Object.entries(props)) {
      if (!isPlainObject(sub)) continue;
      const at = prefix ? `${prefix}.${name}` : name;
      if (isObjectType(sub) && declaresNothing(sub)) {
        const differs: string[] = [];
        if (sub['type'] !== 'object') differs.push(`its type is written '${String(sub['type'])}'`);
        if (isPlainObject(sub['properties'])) differs.push('it carries an empty `properties: {}`');
        else if ('properties' in sub) differs.push('it carries a `properties` that is not an object');
        if (depth > 1) differs.push(`it sits ${depth} levels below the top of the parameters`);
        out.push({ path: at, differs });
        continue;
      }
      walk(sub, at, depth + 1);
    }
  };
  if (schema) walk(schema, '', 1);
  return out;
}

/** The paths alone (`fields`, `patch.meta`), in the order `undeclaredObjectFindings` gives them. */
export function undeclaredObjectParameters(schema: Record<string, unknown> | undefined): string[] {
  return undeclaredObjectFindings(schema).map((f) => f.path);
}

// ─────────────────────────────────────────────────────────────────────────
// The rule
// ─────────────────────────────────────────────────────────────────────────

export interface GoogleToolSchemaContext {
  /**
   * The tools the request was lowered with: in `compile()`, the working IR's tools after the
   * relevance pass, so a tool that was dropped (and never sent) is never named.
   */
  tools: ToolDefinition[] | undefined;
  /** The selected model's provider. */
  provider: string;
  /** The selected model's id. */
  target: string;
  /** The compile's route; the OpenRouter route does not use the Google lowering. */
  route?: 'direct' | 'openrouter';
}

const DOCS_URL = 'https://github.com/stue/communicating-vessels/blob/main/v2/README.md#tools';

type ModelSum = { model: string; asked?: string; date: string; calls: number; showed: number };

function sumByModel(rows: readonly GoogleToolMeasurement[]): ModelSum[] {
  const by = new Map<string, ModelSum>();
  for (const r of rows) {
    const key = `${r.model}@${r.date}@${r.asked ?? ''}`;
    const acc: ModelSum = by.get(key) ?? { model: r.model, ...(r.asked ? { asked: r.asked } : {}), date: r.date, calls: 0, showed: 0 };
    acc.calls += r.calls;
    acc.showed += r.showed;
    by.set(key, acc);
  }
  return [...by.values()];
}

function measuredOn(rows: readonly GoogleToolMeasurement[]): string {
  return sumByModel(rows)
    .map((r) => `${r.model}${r.asked ? ` (asked for as ${r.asked})` : ''} ${r.showed} of ${r.calls} on ${r.date}`)
    .join(', ');
}

function notCalledClause(rows: readonly GoogleToolMeasurement[], target: string): string {
  const measured = new Set(rows.map((r) => r.model));
  return measured.has(target)
    ? 'No other Google model was called.'
    : `${target} was not called, nor any Google model but those named.`;
}

/** The object advisory's clause on the target, read against both object measurements. */
function objectTargetClause(target: string): string {
  const calledIn = (rows: readonly GoogleToolMeasurement[]) => rows.some((r) => r.model === target || r.asked === target);
  const forced = calledIn(GOOGLE_UNDECLARED_OBJECT_MEASUREMENTS);
  const notForced = calledIn(GOOGLE_UNDECLARED_OBJECT_NOT_FORCED_MEASUREMENTS);
  if (forced && notForced) return 'No other Google model was called.';
  if (forced) return `${target} was called in the first only; no other Google model was called.`;
  if (notForced) return `${target} was called in the second only; no other Google model was called.`;
  return `${target} was not called, nor any Google model but those named.`;
}

/**
 * R2's suggestion, by what the removed keyword held: `false` (the object was closed), a schema
 * (an open map of typed values), or both. `true` alone loses nothing and adds nothing.
 */
function keySuggestion(kinds: RemovedKinds): string {
  let s = 'Nothing to change for the call to be accepted.';
  if (kinds.closed > 0) {
    s +=
      ' Where the keyword was false, Google is not told that the object is closed: if a tool relies on it to refuse ' +
      'keys it did not declare, check the arguments a Google model returns on your side.';
  }
  if (kinds.typed > 0) {
    s +=
      ' Where the keyword was a schema (an open map of typed values), Google is not told the type of the values; a ' +
      'parameter left with no declared properties is then named by google-tool-object-without-properties, which says ' +
      'what was measured of that shape.';
  }
  return s;
}

/**
 * Two advisories at most, one each per call (never one a tool), for a Google target on the
 * direct route:
 *   - R2 `google-tool-schema-key-removed` (info): the lowering left `additionalProperties` out
 *     of the tools named; since alpha.148 also, or alone, a `const` whose value is not a string. A
 *     string `const` is not named: the `enum` it goes out as says the same.
 *   - R3 `google-tool-object-without-properties` (info since alpha.141; warn before): object
 *     parameters with no declared properties, named `tool (path, path)`, with both measurements.
 * Posture-independent: both are facts about the request, not recommendations.
 */
export function advisorRuleGoogleToolSchema(ctx: GoogleToolSchemaContext): BestPracticeAdvisory[] {
  if (ctx.provider !== 'google' || ctx.route === 'openrouter') return [];
  const tools = ctx.tools ?? [];
  if (tools.length === 0) return [];
  const out: BestPracticeAdvisory[] = [];

  const kinds: RemovedKinds = { closed: 0, typed: 0, other: 0 };
  const keyed: string[] = [];
  const constLess: string[] = [];
  for (const t of tools) {
    const g = googleToolParameters(t.parameters ?? { type: 'object', properties: {} });
    if (g.consts.removed > 0) constLess.push(t.name);
    if (g.removed === 0) continue;
    keyed.push(t.name);
    kinds.closed += g.kinds.closed;
    kinds.typed += g.kinds.typed;
    kinds.other += g.kinds.other;
  }
  const said: string[] = [];
  if (keyed.length > 0) {
    said.push(
      `kgauto left the JSON-Schema keyword additionalProperties out of the parameters it sends Google for ` +
      `${keyed.length === 1 ? 'the tool' : 'the tools'} ${keyed.join(', ')}, wherever it stood. ` +
      `Google refused a tool carrying it, at the top of the parameters or on a parameter one level below, with HTTP 400 ` +
      `INVALID_ARGUMENT ("Invalid JSON payload received. Unknown name \\"additionalProperties\\"" at the place where the ` +
      `keyword stood, "Cannot find field.") in every call measured direct to its API: ` +
      `${measuredOn(GOOGLE_KEY_REFUSAL_MEASUREMENTS)}. ${notCalledClause(GOOGLE_KEY_REFUSAL_MEASUREMENTS, ctx.target)} ` +
      `Your tool definitions are not changed, and the requests kgauto writes for other providers carry the keyword as you wrote it.`,
    );
  }
  if (constLess.length > 0) {
    said.push(
      `kgauto left the JSON-Schema keyword const out of the parameters it sends Google for ` +
      `${constLess.length === 1 ? 'the tool' : 'the tools'} ${constLess.join(', ')}, wherever its value is not a string. ` +
      `Google refused a tool carrying it with HTTP 400 ("Invalid JSON payload received. Unknown name \"const\"") in every call ` +
      `measured direct to its API: ${measuredOn(GOOGLE_CONST_REFUSAL_MEASUREMENTS)}. ` +
      `${notCalledClause(GOOGLE_CONST_REFUSAL_MEASUREMENTS, ctx.target)} A const that is a string goes out as an enum of its one ` +
      `value; Google's enum holds strings only. Your tool definitions are not changed.`,
    );
  }
  if (said.length > 0) {
    out.push({
      level: 'info',
      code: GOOGLE_TOOL_KEY_REMOVED_CODE,
      message: said.join(' '),
      suggestion:
        keySuggestion(kinds) +
        (constLess.length > 0
          ? ' Where a const that is not a string was left out, Google is not told the one value the parameter takes: write it in ' +
            "the parameter's description, or set it on your side when the call comes back."
          : ''),
      docsUrl: DOCS_URL,
    });
  }

  const undeclared = tools
    .map((t) => ({ name: t.name, findings: undeclaredObjectFindings(t.parameters) }))
    .filter((t) => t.findings.length > 0);
  if (undeclared.length > 0) {
    const where = undeclared.map((t) => `${t.name} (${t.findings.map((f) => f.path).join(', ')})`).join('; ');
    const unmeasured = undeclared.flatMap((t) =>
      t.findings.filter((f) => f.differs.length > 0).map((f) => `${t.name}.${f.path} (${f.differs.join('; ')})`),
    );
    // alpha.141 (filing 2026-12-13, R3) — info, not warn: two measurements of this shape disagree.
    // In this order: what was sent and came back empty; what was sent and came back filled; that
    // kgauto does not know which a given call will be; the remedy measured in the first. No cause.
    out.push({
      level: 'info',
      code: GOOGLE_TOOL_OBJECT_UNDECLARED_CODE,
      message:
        `Tool parameters of type object with no declared properties, on a Google target: ${where}. ` +
        `Measured direct to Google's API, first with a function call forced (toolConfig mode ANY): a parameter that is ` +
        `${MEASURED_UNDECLARED_SHAPE}, came back as an empty object: ${measuredOn(GOOGLE_UNDECLARED_OBJECT_MEASUREMENTS)}. ` +
        `Second, two other codebases' own tools, called as their code sends them, no function call forced: ` +
        `${MEASURED_UNDECLARED_NOT_FORCED_SHAPE}, came back filled: ${measuredOn(GOOGLE_UNDECLARED_OBJECT_NOT_FORCED_MEASUREMENTS)}. ` +
        `kgauto does not know which of the two a given call will be. ${objectTargetClause(ctx.target)} ` +
        `In the first, the same parameter with its fields declared came back filled: ${measuredOn(GOOGLE_DECLARED_OBJECT_MEASUREMENTS)}.` +
        (unmeasured.length > 0
          ? ` Not in the shape the first measurement called, and named because it declares no fields either: ${unmeasured.join(', ')}.`
          : ''),
      suggestion:
        'Declare the fields under `properties` (measured to come back filled in the first measurement), or pass the value as a ' +
        'string (JSON text, say; not measured) and parse it on your side. kgauto does not invent fields and does not change the type.',
      recommendationType: 'prompt-fix',
      docsUrl: DOCS_URL,
    });
  }
  return out;
}
