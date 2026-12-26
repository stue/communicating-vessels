/**
 * alpha.52 — official AI-SDK-v6 compile adapter + compile-then-discard guard.
 *
 * Until now each AI-SDK consumer (tt-intel, IC) hand-rolled this adapter in
 * its own `lib/kgauto-v2/index.ts`: `compile()` → reassemble the system param
 * per provider → extract kept tool names per provider → re-derive the history
 * cache-mark index (a copy of the compiler's own `historyCacheMarkIndex`
 * logic — drift-prone). This centralizes that boilerplate and DRYs the two
 * near-identical wrappers.
 *
 * It also closes the compile-then-discard hole. The discard pattern is:
 *
 *     const c = compileForAISDKv6(ir);            // compile runs
 *     const out = await generateText({            // …but a hand-built prompt
 *       model: getModel(otherId), prompt });      //    + a DIFFERENT model run
 *     await record({ handle: c.handle, … });      // brain row attributed to `c`
 *
 * The recorded row's `mutations_applied` / `estimated_tokens_in` /
 * `system_prompt_chars` then describe a compile that never reached the wire.
 * A library-level runtime guard could NOT catch this while the adapter lived
 * in consumer code (the consumer wrapper always reads `compile()`'s result to
 * build its own object, so any getter there is "consumed" every time,
 * regardless of whether the final caller used the wrapper output). With the
 * adapter IN the library, the object the FINAL caller reads is library-owned,
 * so consume-tracking getters on `.system` / `.model` / `.raw` detect non-use
 * and `record()` warns. See `interfaces/kgauto.md` (## Requested:
 * `compiled-output-discarded-guard`).
 *
 * The guard is OPT-IN-BY-USE: only `compileForAISDKv6` arms tracking, so
 * `call()` paths and raw `compile()` users never see a false warning.
 */

import { compile as compileImpl, type CompileOptions } from './compile.js';
import {
  registerCompile,
  armCompileConsumeTracking,
  markCompileConsumed,
} from './brain.js';
import type {
  PromptIR,
  CompileResult,
  SystemModelMessage,
  BestPracticeAdvisory,
  EffortLevel,
  MutationApplied,
} from './ir.js';

export interface CompileForAISDKv6Result {
  /**
   * Pass to `streamText`/`generateText({ model })` — the caller maps this id
   * to an AI-SDK `LanguageModel`. Reading this marks the compile "consumed"
   * (silences the compile-then-discard guard).
   */
  readonly model: string;
  /**
   * System parameter for `streamText`/`generateText({ system })`. Returns the
   * structured `SystemModelMessage[]` form when the target is Anthropic AND a
   * cacheable section exists (preserves the cache_control marker across the
   * wire); a flat concatenated string otherwise. Reading this marks
   * "consumed". (Same rule as `attachCacheControlToStreamTextInput`.)
   */
  readonly system: string | SystemModelMessage[];
  /**
   * The raw kgauto `CompileResult` — for `attachCacheControlToStreamTextInput(raw, msgs)`
   * and `probeShadow(raw.ir-equivalent, …)` paths. Reading this marks
   * "consumed" (it means you're using the compile output via the raw result).
   */
  readonly raw: CompileResult;
  /** Tool names that survived budget + relevance — filter your SDK tool map to these. */
  keptToolNames: Set<string>;
  /**
   * providerOptions for `streamText`/`generateText`. Pass it through verbatim:
   * `generateText({ ..., providerOptions: compiled.providerOptions })`.
   *
   * - `anthropic.cacheControl` — cache marker on the cacheable prefix (alpha.33).
   * - `google.thinkingConfig.thinkingBudget: 0` / `deepseek.thinking.type:
   *   'disabled'` — alpha.101. Present iff a `thinking_with_short_output`
   *   cliff fired AND the lowered wire request carries the disable. Before
   *   alpha.101 the adapter reported `cliff-thinking-zero` in
   *   `mutationsApplied` and gave the consumer nothing to put on the wire —
   *   the mutation "fired as designed" in a log line while the model kept
   *   thinking (tt-intelligence, 2026-09-01: 9 of 9 classify calls returned
   *   an empty answer at a 300-token cap). Read from the lowered request,
   *   not from the mutation list, so the adapter can only report what the
   *   wire actually carries (declares ⇒ emits).
   * - `openai.reasoningEffort: 'none'` — alpha.122. Present iff the lowered
   *   OpenAI request carries `reasoning_effort: 'none'` (today: gpt-5.6-luna
   *   offered tools — its `cliff-thinking-zero` rule, the provider's own
   *   remedy for the HTTP 400). `@ai-sdk/openai` documents `reasoningEffort`
   *   with `'none'` among its values for both the Responses and Chat APIs
   *   (ai-sdk.dev/providers/ai-sdk-providers/openai, read 2026-10-06).
   *
   * - `anthropic.thinking` / `anthropic.effort: 'low'` — alpha.134 (R2).
   *   Present iff the lowered Anthropic request carries the model's own
   *   off-switch (`lowering.thinkingOff`, sent on a `thinking_with_short_output`
   *   cliff). Read with `@ai-sdk/anthropic` 3.0.79's own source (dist/index.js,
   *   read 2026-11-15): its `thinking` schema is `adaptive` | `enabled` |
   *   `disabled` (lines 910–929), and only `enabled` / `adaptive` are put on the
   *   wire (`isThinking`, lines 3405–3426), so `thinking: { type: 'disabled' }`
   *   validates and is NOT sent; `effort` becomes `output_config.effort`
   *   (lines 3427–3431) and IS sent. Both are set for `disabled` (the switch
   *   says what kgauto means; the effort is what reaches the wire on that
   *   version). For `between_tools` (Sonnet 5.5) only `effort` is set: that
   *   version's schema has no `between_tools`, and `parseProviderOptions`
   *   throws `InvalidArgumentError: invalid anthropic provider options` on it
   *   (measured 2026-11-15 with a fake fetch through `generateText`, ai 6.0.191).
   *   alpha.146 (R5) — `effort` is the level the caller declared
   *   (`constraints.effort`), with or without the off-switch, wherever the lowered
   *   request carries it; the short-output path's `low` stands only where none was.
   *   The adapter's mutation ids say what it SETS (`thinking-off-set-disabled`,
   *   `effort-low-set`, `thinking-off-withheld-sdk`), never "sent" (Amendment B 15).
   *
   * Undefined when nothing applies.
   */
  providerOptions?: {
    anthropic?: {
      cacheControl?: { type: 'ephemeral' };
      thinking?: { type: 'disabled' | 'between_tools' };
      effort?: 'low' | 'medium' | 'high' | 'xhigh' | 'max';
    };
    google?: { thinkingConfig?: { thinkingBudget?: number } };
    deepseek?: { thinking?: { type: 'enabled' | 'disabled' } };
    openai?: { reasoningEffort?: 'none' };
  };
  /**
   * Index (into post-strip history) for the Anthropic history cache marker
   * (alpha.33). Mirror of `result.diagnostics.historyCacheMarkIndex` — no
   * consumer re-derivation needed. Undefined when no marker fires, and (since
   * alpha.55) always undefined for non-Anthropic targets: the marker is an
   * Anthropic wire concept, other providers cache prefixes implicitly. The
   * ungated value remains on `diagnostics.historyCacheMarkIndex`.
   */
  historyCacheMarkIndex?: number;
  /** Compile handle — pass to `record()` after the call. */
  handle: string;
  /**
   * Mutation ids the compiler fired (informational).
   *
   * ⚠️ alpha.78 — element type differs BY SURFACE: this adapter carries
   * `string[]` (ids), while `CompileResult`/`CallResult.mutationsApplied`
   * carry `MutationApplied[]` (objects with `description`, `rankDelta`, …).
   * Coding to one surface's type while reading the other's runtime is a
   * silent false negative (PB 2026-07-25). Use the shape-proof helpers
   * `mutationId(m)` / `hasMutation(list, 'quality-gate-measured-*')` from
   * the package root instead of `typeof` checks. Neither element type can
   * change without breaking a live consumer (tt-intel joins these ids;
   * object readers want `description`), so the divergence is documented
   * rather than unified.
   */
  mutationsApplied: string[];
  /** Best-practice advisories (alpha.6). Empty when none fired. */
  advisories: BestPracticeAdvisory[];
  /** Compiler diagnostics + the three commonly-logged top-level fields. */
  diagnostics: CompileResult['diagnostics'] & {
    targetProvider: string;
    estimatedCostUsd: number;
    fallbackChain: string[];
  };
  /** The compiled IR — pass to `probeShadow(ir, …)` in `onFinish` (alpha.48). */
  ir: PromptIR;
}

/**
 * Compile a `PromptIR` and lower it to an AI-SDK-v6 `streamText`/`generateText`
 * bundle. Replaces the hand-rolled per-consumer adapter.
 *
 * Arms the compile-then-discard guard: read `.system` / `.model` / `.raw` to
 * serve the call. If you `record()` the handle without reading any of them,
 * `record()` emits a dev-mode warning that the compile was discarded.
 */
export function compileForAISDKv6(
  ir: PromptIR,
  opts?: CompileOptions,
): CompileForAISDKv6Result {
  // Mirror the public `compile()` exit path: compile, then register so
  // record() can enrich the outcome. Then arm consume-tracking on the handle.
  const result = adaptOffSwitchMutations(compileImpl(ir, opts));
  // alpha.135 (A4) — derived before registration: the row's `effort_set` on this path is what
  // the adapter puts in `providerOptions` (its word is *set*), not the plain-fetch lowering.
  const providerOptions = deriveProviderOptions(result);
  // alpha.68 / Release A — forward the fan-out parent handle (usually undefined
  // for AI-SDK compile paths) so registerCompile derives the linkage.
  registerCompile(ir.appId, ir.intent.archetype, ir, result, opts?.parentHandle, undefined, {
    effortSet: providerOptions?.anthropic?.effort ?? providerOptions?.openai?.reasoningEffort,
  });
  armCompileConsumeTracking(result.handle);

  // ── System: structured form (Anthropic + cacheable sections) preserves the
  // cache marker; flat string otherwise. Same rule as
  // attachCacheControlToStreamTextInput() so both library paths agree. ──
  const systemMessages = result.systemMessages;
  const hasStructuredSystemCacheControl =
    result.provider === 'anthropic' &&
    systemMessages.some(
      (m) => m.providerOptions?.anthropic?.cacheControl !== undefined,
    );
  const systemValue: string | SystemModelMessage[] = hasStructuredSystemCacheControl
    ? systemMessages
    : systemMessages.map((m) => m.content).join('\n\n');

  const keptToolNames = extractKeptToolNames(result);

  const handle = result.handle;
  const diagnostics = {
    ...result.diagnostics,
    targetProvider: result.provider,
    estimatedCostUsd: result.estimatedCostUsd,
    fallbackChain: result.fallbackChain,
  };

  return {
    handle,
    // Consume-tracking getters: reading any of these flags the compile as
    // "used", silencing the discard guard at record() time.
    get model() {
      markCompileConsumed(handle, 'model');
      return result.target;
    },
    get system() {
      markCompileConsumed(handle, 'system');
      return systemValue;
    },
    get raw() {
      markCompileConsumed(handle, 'raw');
      return result;
    },
    keptToolNames,
    ...(providerOptions ? { providerOptions } : {}),
    // Provider-gated (alpha.55, IC finding): the marker is an Anthropic
    // concept — Gemini/OpenAI/DeepSeek cache prefixes implicitly, and a
    // consumer attaching Anthropic providerOptions at this index on a
    // non-Anthropic call would ship a no-op-at-best marker. The ungated value
    // stays on diagnostics.historyCacheMarkIndex for observability.
    ...(result.provider === 'anthropic' &&
    result.diagnostics.historyCacheMarkIndex !== undefined
      ? { historyCacheMarkIndex: result.diagnostics.historyCacheMarkIndex }
      : {}),
    mutationsApplied: result.mutationsApplied.map((m) => m.id),
    advisories: result.advisories ?? [],
    diagnostics,
    ir,
  };
}

/**
 * Extract the surviving tool names from the lowered request. The wire shape
 * differs per provider (Google nests under `functionDeclarations`; OpenAI
 * under `function.name`; Anthropic/DeepSeek are flat `{ name }`).
 */
function extractKeptToolNames(result: CompileResult): Set<string> {
  const names = new Set<string>();
  const tools = (result.request as { tools?: unknown }).tools;
  if (!Array.isArray(tools)) return names;
  if (result.provider === 'google') {
    for (const td of tools as Array<{ functionDeclarations?: Array<{ name?: string }> }>) {
      for (const fn of td.functionDeclarations ?? []) if (fn.name) names.add(fn.name);
    }
  } else if (result.provider === 'openai') {
    for (const t of tools as Array<{ function?: { name?: string } }>) {
      const n = t.function?.name;
      if (n) names.add(n);
    }
  } else {
    // anthropic / deepseek: flat { name }
    for (const t of tools as Array<{ name?: string }>) {
      if (t.name) names.add(t.name);
    }
  }
  return names;
}

/**
 * alpha.101 — providerOptions are derived from the LOWERED REQUEST, never from
 * the mutation list. A mutation id says a pass decided something; the wire
 * says whether that decision reached the provider. Only the second is worth
 * handing to a consumer.
 */
function deriveProviderOptions(
  result: CompileResult,
): CompileForAISDKv6Result['providerOptions'] {
  const out: NonNullable<CompileForAISDKv6Result['providerOptions']> = {};
  const req = result.request as Record<string, unknown>;

  if (result.provider === 'anthropic' && result.diagnostics.cacheableTokens > 0) {
    out.anthropic = { cacheControl: { type: 'ephemeral' } };
  }
  if (result.provider === 'anthropic') {
    // alpha.134 (R2) — read from the lowered request (declares ⇒ emits): the
    // off-switch is there only when the short-output rule fired and was not withheld.
    const type = (req.thinking as { type?: string } | undefined)?.type;
    const off = type === 'disabled' || type === 'between_tools';
    // alpha.146 (R5) — the declared level, read the same way; it takes the place of the short-output rule's 'low'.
    const effort = declaredEffortOf(result) ?? (off ? 'low' : undefined);
    if (effort) {
      out.anthropic = {
        ...(out.anthropic ?? {}),
        ...(type === 'disabled' ? { thinking: { type } } : {}),
        effort,
      };
    }
  }
  if (result.provider === 'google') {
    const budget = (req.generationConfig as { thinkingConfig?: { thinkingBudget?: unknown } } | undefined)
      ?.thinkingConfig?.thinkingBudget;
    if (budget === 0) out.google = { thinkingConfig: { thinkingBudget: 0 } };
  }
  if (result.provider === 'deepseek') {
    const thinking = req.thinking as { type?: string } | undefined;
    if (thinking?.type === 'disabled') out.deepseek = { thinking: { type: 'disabled' } };
  }
  if (result.provider === 'openai' && req.reasoning_effort === 'none') {
    out.openai = { reasoningEffort: 'none' };
  }
  return Object.keys(out).length ? out : undefined;
}

/** alpha.146 (R5) — the effort the lowered Anthropic request carries: only ever the caller's declared one. */
function declaredEffortOf(result: CompileResult): EffortLevel | undefined {
  return result.request.provider === 'anthropic' ? result.request.output_config?.effort : undefined;
}

/**
 * alpha.134 (Amendment A 2, Amendment B 15) — on the adapter path kgauto SETS
 * `providerOptions`; the consumer's installed SDK decides what reaches the
 * wire, so no adapter id says "sent". The compile lowers for the plain-fetch
 * wire and its `-sent-` ids say what THAT wire carries; this adapter rewrites
 * them to what it hands over (deriveProviderOptions):
 *   - `disabled` (Haiku 5.5, Opus 5, Sonnet 5): `thinking-off-sent-disabled` →
 *     `thinking-off-set-disabled` + `effort-low-set`. `@ai-sdk/anthropic`
 *     3.0.79 sends `effort` and drops the `thinking` field (its `isThinking`,
 *     dist/index.js 3405–3426, covers enabled / adaptive only), so with that
 *     version effort low is the setting that reaches Anthropic.
 *   - `between_tools` (Sonnet 5.5): not in 3.0.79's schema (it throws), so it
 *     cannot even be set → `thinking-off-withheld-sdk` (a decision) +
 *     `effort-low-set`.
 * No earlier id names an effort: the two mutation ids in v2/src with "effort"
 * in them, 2026-11-15, are `best_effort_profile_<id>` and
 * `thinking-off-withheld-effort`. Both new ids are ordinary mutations (a change
 * to the request kgauto hands over). The returned compile is what
 * registerCompile records, so the brain row says what the adapter handed over.
 * `raw.request` stays the plain-fetch lowering.
 * alpha.146 (R5) — with a declared effort, `effort-declared-set` stands in place
 * of `effort-low-set` and names the level.
 * (was: `thinking-off-sent-disabled` kept and `effort-low-sent`, until Amendment B.)
 */
/**
 * 2026-11-27 filing, R9 (Amendment A2) — the `@ai-sdk/anthropic` version line
 * for `thinking: { type: 'disabled' }`, beside the date it was read: 4.0.107
 * (npm `latest`) sends it (dist/index.js:4576, `sendThinking = isThinking ||
 * thinkingType === "disabled" || …`); 3.0.79 carries it only as a schema
 * literal (dist/index.js:927) and never puts it on the wire. The seat's read,
 * 2026-11-23T22:12:45Z. The `thinking-off-set-disabled` description below and
 * the call summary's clause (call.ts) say this line; a test pins both to it.
 * It names the two versions that were read, not a range. (was: `{ sendsFrom:
 * '4.0', validatesOnly: '3.x' }`, until the filing's fix pass 2.)
 */
export const AISDK_ANTHROPIC_OFF_SWITCH_LINE = { sends: '4.0.107', validatesOnly: '3.0.79', readAt: '2026-11-23' } as const;

function adaptOffSwitchMutations(result: CompileResult): CompileResult {
  if (result.provider !== 'anthropic') return result;
  const type = (result.request as { thinking?: { type?: string } }).thinking?.type;
  if (type !== 'disabled' && type !== 'between_tools') return result;
  const declared = declaredEffortOf(result);
  const level = declared ?? 'low';
  const effortSet: MutationApplied = declared
    ? {
        id: 'effort-declared-set',
        source: 'cliff_guard',
        passName: 'compile_for_aisdk',
        description: `${result.target}: set providerOptions.anthropic.effort '${declared}' (the SDK sends it as output_config.effort), the level constraints.effort declares, in place of the 'low' the short-output rule sets.`,
      }
    : {
        id: 'effort-low-set',
        source: 'cliff_guard',
        passName: 'compile_for_aisdk',
        description: `${result.target}: set providerOptions.anthropic.effort 'low' (the SDK sends it as output_config.effort), because the short-output rule fired.`,
      };
  const out: MutationApplied[] = [];
  for (const m of result.mutationsApplied) {
    if (m.id === 'thinking-off-sent-between_tools') {
      out.push({
        id: 'thinking-off-withheld-sdk',
        source: 'cliff_guard',
        passName: 'compile_for_aisdk',
        description:
          `${result.target}: thinking { type: 'between_tools' } NOT set — @ai-sdk/anthropic 3.0.79's providerOptions schema has no between_tools ` +
          `and throws on it, so the adapter sets effort '${level}' alone. Thinking stays on (adaptive).`,
      });
      out.push(effortSet);
    } else if (m.id === 'thinking-off-sent-disabled') {
      out.push({
        id: 'thinking-off-set-disabled',
        source: 'cliff_guard',
        passName: 'compile_for_aisdk',
        // 2026-11-27 filing, R9 (Amendment A2) — the line that sends it, AISDK_ANTHROPIC_OFF_SWITCH_LINE.
        // (was: "set providerOptions.anthropic.thinking { type: 'disabled' }, the model's own off-switch. Whether it
        // reaches the wire is the installed SDK's: @ai-sdk/anthropic 3.0.79 drops it (isThinking covers enabled /
        // adaptive only).", until R9; then "… @ai-sdk/anthropic 4.0 and later sends the switch; 3.x validates it and
        // does not, and the model may still think at effort low …", until fix pass 2.)
        description:
          `${result.target}: set thinking: disabled and effort ${level} for the AI SDK — @ai-sdk/anthropic 4.0.107 sends the switch; 3.0.79 validates it and does not, ` +
          (declared ? 'so the model may still think.' : 'and Claude Haiku 5.5 may still think at effort low (2 of 12 reads on 2026-11-23).'),
      });
      out.push(effortSet);
    } else {
      out.push(m);
    }
  }
  return { ...result, mutationsApplied: out };
}
