/**
 * execute() — fire a CompiledRequest at the right provider, normalize the
 * response shape across providers.
 *
 * This is what call() composes with compile() to own the network round-trip.
 * Pure-fetch consumers stop reinventing per-provider parsing.
 *
 * Error classification follows L-061: 429/5xx/timeout/model_not_found are
 * retryable; auth/validation are terminal. The orchestrator (call.ts) walks
 * fallbackChain on retryable; surfaces terminal immediately.
 */

import type {
  ApiKeys,
  CompiledRequest,
  NormalizedResponse,
  NormalizedTokens,
  ProviderOverrides,
  ToolCall,
} from './ir.js';
import { PROVIDER_ENV_KEYS, resolveProviderKey } from './env.js';
import {
  classifyThrownFetchError,
  isAuthSignatureBody,
  isBillingExhaustedBody,
  isThinkingSignatureMessage,
  classifyFallback,
  failureOfStopReason,
  failureOfToolCalls,
  modelRejectsKind,
  refusalOfNativeStop,
  splitToolCalls,
  stopDetailsIn,
  type AnsweredFailure,
  type FallbackClass,
  streamAnthropic,
  streamOpenAILike,
  streamGoogle,
  googleUsageTokens,
} from './streaming.js';
import { anthropicBetaFor, mergeThinkingOverride, readInputTransformations } from './request-shapes.js';

export interface ExecuteOptions {
  apiKeys?: ApiKeys;
  fetchImpl?: typeof fetch;
  providerOverrides?: ProviderOverrides;
  /**
   * alpha.34. When supplied AND the chosen provider supports streaming, the
   * execute() per-provider branch switches to SSE wire format and invokes
   * `onChunk(delta)` once per text-delta event. Single-shot behavior
   * preserved when omitted (current consumers unaffected). Wired from
   * `CallOptions.onChunk` by `call()` after gating on `profile.streaming`
   * and `!opts.noStream`.
   */
  onChunk?: (chunk: string) => void;
  /**
   * alpha.78 — abort signal for the provider fetch. call() composes
   * `AbortSignal.timeout(attemptTimeoutMs)` with the caller's own
   * `CallOptions.abortSignal`; direct execute() consumers may pass anything.
   * TimeoutError reasons classify retryable `timeout` (chain walks);
   * AbortError reasons classify terminal `aborted` (caller cancelled).
   */
  signal?: AbortSignal;
  /**
   * alpha.78 — per-chunk stall bound, streaming paths only (see
   * StreamingOptions.stallTimeoutMs). Ignored on non-streaming requests,
   * where `signal` carries the total attempt bound instead.
   */
  stallTimeoutMs?: number;
}

export interface ExecuteOk {
  ok: true;
  status: number;
  response: NormalizedResponse;
}

export interface ExecuteErr extends AnsweredFailure {
  ok: false;
  status: number;
  errorType: 'retryable' | 'terminal';
  errorCode: string;
  message: string;
  raw: unknown;
  /** KG-18 step 1 (alpha.111) — which of the five words this failure is: balance / quota / outage / refusal / quality. */
  fallbackClass?: FallbackClass;
  /** KG-18 step 1 — the provider's own name for the limit that fired, when it gave one (Google quota_id, OpenAI error.code, Anthropic error.type). */
  quotaId?: string;
  /**
   * alpha.66 — real token usage when the failure is a SYNTHESIZED
   * structured-output contract violation, or (alpha.146) an Anthropic 200 whose
   * stop reason is `refusal` or `schema_enforcement_failed`, or (alpha.147) an OpenAI-shaped
   * 200 whose `native_finish_reason` is `refusal`, or (alpha.148) a 200 with a tool
   * call that was cut or does not parse, `max_tokens_on_tool_call` (the provider returned 200 with
   * usage; the response just violated the contract). Absent on transport-
   * level failures (4xx/5xx/network) where no usage exists. Lets the
   * brain's failure rows carry true `tokens_in` for the cliff class —
   * PB's 2026-05-18 `chain-walk-on-structured-output-parse-failed` ask 4
   * (tokens_in=0 on a 72s parse-fail made diagnosis ambiguous).
   */
  tokens?: { input: number; output: number; thinking?: number };
  /**
   * alpha.140 — true when no request left the process: the provider's key is missing, so the
   * executor returned before any fetch. `call()` writes such an attempt with `reached: false`.
   */
  notSent?: true;
}

export type ExecuteResult = ExecuteOk | ExecuteErr;

const ANTHROPIC_URL = 'https://api.anthropic.com/v1/messages';
const OPENAI_URL = 'https://api.openai.com/v1/chat/completions';
const DEEPSEEK_URL = 'https://api.deepseek.com/chat/completions';
// alpha.65 — both verified against provider docs 2026-07-18 (L-081 step zero).
const ZAI_URL = 'https://api.z.ai/api/paas/v4/chat/completions';
const MOONSHOT_URL = 'https://api.moonshot.ai/v1/chat/completions';
// alpha.92 — the OpenRouter gateway route (execute-leg contract 2026-08-26).
const OPENROUTER_URL = 'https://openrouter.ai/api/v1/chat/completions';

export async function execute(
  request: CompiledRequest,
  opts: ExecuteOptions = {},
): Promise<ExecuteResult> {
  const merged = applyOverrides(request, opts.providerOverrides);
  const result = await executeOn(merged, opts);
  return result.ok ? result : withoutKeys(result, merged.provider, opts);
}

async function executeOn(merged: CompiledRequest, opts: ExecuteOptions): Promise<ExecuteResult> {
  switch (merged.provider) {
    case 'anthropic':
      return executeAnthropic(merged as Extract<CompiledRequest, { provider: 'anthropic' }>, opts);
    case 'google':
      return executeGoogle(merged as Extract<CompiledRequest, { provider: 'google' }>, opts);
    case 'openai':
      return executeOpenAI(merged as Extract<CompiledRequest, { provider: 'openai' }>, opts);
    case 'deepseek':
      return executeDeepSeek(merged as Extract<CompiledRequest, { provider: 'deepseek' }>, opts);
    case 'zai':
      return executeOpenAICompatible(
        merged as Extract<CompiledRequest, { provider: 'zai' }>,
        opts,
        { provider: 'zai', url: ZAI_URL, missingKeyMessage: 'ZAI_API_KEY missing' },
      );
    case 'moonshot':
      return executeOpenAICompatible(
        merged as Extract<CompiledRequest, { provider: 'moonshot' }>,
        opts,
        { provider: 'moonshot', url: MOONSHOT_URL, missingKeyMessage: 'MOONSHOT_API_KEY missing' },
      );
    case 'openrouter':
      return executeOpenAICompatible(
        merged as Extract<CompiledRequest, { provider: 'openrouter' }>,
        opts,
        { provider: 'openrouter', url: OPENROUTER_URL, missingKeyMessage: 'OPENROUTER_API_KEY missing' },
      );
    default: {
      const _exhaustive: never = merged;
      throw new Error(`execute(): no executor for provider: ${JSON.stringify(_exhaustive)}`);
    }
  }
}

// ─────────────────────────────────────────────────────────────────────────
// ANTHROPIC
// ─────────────────────────────────────────────────────────────────────────

async function executeAnthropic(
  request: Extract<CompiledRequest, { provider: 'anthropic' }>,
  opts: ExecuteOptions,
): Promise<ExecuteResult> {
  const apiKey = resolveProviderKey('anthropic', { apiKeys: opts.apiKeys });
  if (!apiKey) {
    return terminalError(401, 'auth', 'ANTHROPIC_API_KEY missing');
  }

  if (opts.onChunk) {
    return reclassifyStreamed(
      await streamAnthropic(request, apiKey, {
        onChunk: opts.onChunk,
        fetchImpl: opts.fetchImpl,
        signal: opts.signal,
        stallTimeoutMs: opts.stallTimeoutMs,
      }),
    );
  }

  const { provider: _provider, ...body } = request;
  const fetchFn = opts.fetchImpl ?? fetch;
  // alpha.132 (R3a) — the binding control needs its beta header, read off the
  // FINAL body (kgauto's lowering or the consumer's own override).
  const beta = anthropicBetaFor(body as Record<string, unknown>);

  let res: Response;
  let json: unknown;
  try {
    res = await fetchFn(ANTHROPIC_URL, {
      method: 'POST',
      headers: {
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01',
        'content-type': 'application/json',
        ...(beta ? { 'anthropic-beta': beta } : {}),
      },
      body: JSON.stringify(body),
      signal: opts.signal,
    });
    json = await res.json().catch(() => ({}));
  } catch (err) {
    const c = classifyThrownFetchError(err);
    return { ok: false, status: 0, errorType: c.errorType, errorCode: c.errorCode, message: c.message, raw: null };
  }

  if (!res.ok) return classifyHttpError(res.status, json);
  const response = normalizeAnthropic(json);
  // alpha.146 (R1, R2) — a refusal and a schema stop arrive as a 200 and are not an answer.
  const stopDetails = (json as { stop_details?: unknown } | null)?.stop_details;
  return (
    failureOfStopReason(request.model, res.status, response, stopDetails) ??
    failureOfToolCalls(res.status, response) ?? { ok: true, status: res.status, response }
  );
}

function normalizeAnthropic(raw: unknown): NormalizedResponse {
  const r = raw as {
    content?: Array<{ type: string; text?: string; id?: string; name?: string; input?: Record<string, unknown> }>;
    usage?: {
      input_tokens?: number;
      output_tokens?: number;
      cache_read_input_tokens?: number;
      cache_creation_input_tokens?: number;
    };
    model?: string;
    stop_reason?: string;
  };

  const text = (r.content ?? [])
    .filter((b) => b.type === 'text' && typeof b.text === 'string')
    .map((b) => b.text!)
    .join('');

  const toolCalls: ToolCall[] = (r.content ?? [])
    .filter((b) => b.type === 'tool_use' && b.name && b.id)
    .map((b) => ({ id: b.id!, name: b.name!, args: b.input ?? {} }));

  const tokens: NormalizedTokens = {
    input: r.usage?.input_tokens ?? 0,
    output: r.usage?.output_tokens ?? 0,
    total: (r.usage?.input_tokens ?? 0) + (r.usage?.output_tokens ?? 0),
    cached: r.usage?.cache_read_input_tokens,
    cacheCreated: r.usage?.cache_creation_input_tokens,
  };

  // alpha.105 — the model the provider SAYS served the call. Anthropic returns
  // the resolved id (`claude-sonnet-5-2026…`); recorded verbatim, compared by
  // `servedModelDiffers()` in call.ts, never rewritten.
  const servedModel = typeof r.model === 'string' ? r.model : undefined;
  // alpha.132 (R3b) — the thinking blocks the API dropped, verbatim; absent when the body has no array.
  const inputTransformations = readInputTransformations(raw);
  return {
    text,
    structuredOutput: null,
    toolCalls,
    tokens,
    finishReason: r.stop_reason,
    servedModel,
    ...(inputTransformations ? { inputTransformations } : {}),
    raw,
  };
}

// ─────────────────────────────────────────────────────────────────────────
// GOOGLE (Gemini)
// ─────────────────────────────────────────────────────────────────────────

async function executeGoogle(
  request: Extract<CompiledRequest, { provider: 'google' }>,
  opts: ExecuteOptions,
): Promise<ExecuteResult> {
  const apiKey = resolveProviderKey('google', { apiKeys: opts.apiKeys });
  if (!apiKey) {
    return terminalError(401, 'auth', 'GOOGLE_API_KEY/GEMINI_API_KEY missing');
  }

  // alpha.130 (R6) — the Google stream helper, handed opts.onChunk exactly as
  // the Anthropic and OpenAI-compatible paths hand theirs. (was: single-shot
  // whatever onChunk said, so no Google row carried ttft_ms, until alpha.130.)
  if (opts.onChunk) {
    const streamed = await streamGoogle(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(request.model)}:streamGenerateContent?alt=sse`,
      request,
      apiKey,
      {
        onChunk: opts.onChunk,
        fetchImpl: opts.fetchImpl,
        signal: opts.signal,
        stallTimeoutMs: opts.stallTimeoutMs,
      },
    );
    // An HTTP error body is classified by THIS module's classifier — the one the
    // single-shot Google path uses — through the rule every stream site reads
    // (alpha.131, `reclassifyStreamed`; was: this block's own copy of the condition).
    return reclassifyStreamed(streamed);
  }

  const { provider: _provider, model, ...body } = request;
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
  const fetchFn = opts.fetchImpl ?? fetch;

  let res: Response;
  let json: unknown;
  try {
    res = await fetchFn(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
      signal: opts.signal,
    });
    json = await res.json().catch(() => ({}));
  } catch (err) {
    const c = classifyThrownFetchError(err);
    return { ok: false, status: 0, errorType: c.errorType, errorCode: c.errorCode, message: c.message, raw: null };
  }

  if (!res.ok) return classifyHttpError(res.status, json);
  const response = normalizeGoogle(json);
  return failureOfToolCalls(res.status, response) ?? { ok: true, status: res.status, response };
}

function normalizeGoogle(raw: unknown): NormalizedResponse {
  const r = raw as {
    candidates?: Array<{
      content?: { parts?: Array<{ text?: string; functionCall?: { name?: string; args?: Record<string, unknown> } }> };
      finishReason?: string;
    }>;
    modelVersion?: string;
    usageMetadata?: {
      promptTokenCount?: number;
      candidatesTokenCount?: number;
      totalTokenCount?: number;
      cachedContentTokenCount?: number;
      thoughtsTokenCount?: number;
    };
  };

  const candidate = r.candidates?.[0];
  const parts = candidate?.content?.parts ?? [];
  const text = parts
    .filter((p) => typeof p.text === 'string')
    .map((p) => p.text!)
    .join('');

  const toolCalls: ToolCall[] = parts
    .filter((p) => p.functionCall?.name)
    .map((p, i) => ({
      id: `gemini-call-${i}`,
      name: p.functionCall!.name!,
      args: p.functionCall!.args ?? {},
    }));

  const tokens = googleUsageTokens(r.usageMetadata ?? {});

  // alpha.105 — Google reports the served model as `modelVersion`.
  const servedModel = typeof r.modelVersion === 'string' ? r.modelVersion : undefined;
  return { text, structuredOutput: null, toolCalls, tokens, finishReason: candidate?.finishReason, servedModel, raw };
}

// ─────────────────────────────────────────────────────────────────────────
// OPENAI
// ─────────────────────────────────────────────────────────────────────────

async function executeOpenAI(
  request: Extract<CompiledRequest, { provider: 'openai' }>,
  opts: ExecuteOptions,
): Promise<ExecuteResult> {
  const apiKey = resolveProviderKey('openai', { apiKeys: opts.apiKeys });
  if (!apiKey) {
    return terminalError(401, 'auth', 'OPENAI_API_KEY missing');
  }

  if (opts.onChunk) {
    return reclassifyStreamed(
      await streamOpenAILike(OPENAI_URL, request, apiKey, 'openai', {
        onChunk: opts.onChunk,
        fetchImpl: opts.fetchImpl,
        signal: opts.signal,
        stallTimeoutMs: opts.stallTimeoutMs,
      }),
    );
  }

  const { provider: _provider, ...body } = request;
  const fetchFn = opts.fetchImpl ?? fetch;

  let res: Response;
  let json: unknown;
  try {
    res = await fetchFn(OPENAI_URL, {
      method: 'POST',
      headers: { authorization: `Bearer ${apiKey}`, 'content-type': 'application/json' },
      body: JSON.stringify(body),
      signal: opts.signal,
    });
    json = await res.json().catch(() => ({}));
  } catch (err) {
    const c = classifyThrownFetchError(err);
    return { ok: false, status: 0, errorType: c.errorType, errorCode: c.errorCode, message: c.message, raw: null };
  }

  if (!res.ok) return classifyHttpError(res.status, json);
  return openAILikeResult(request.model, res.status, json);
}

// ─────────────────────────────────────────────────────────────────────────
// DEEPSEEK (OpenAI-compatible)
// ─────────────────────────────────────────────────────────────────────────

async function executeDeepSeek(
  request: Extract<CompiledRequest, { provider: 'deepseek' }>,
  opts: ExecuteOptions,
): Promise<ExecuteResult> {
  const apiKey = resolveProviderKey('deepseek', { apiKeys: opts.apiKeys });
  if (!apiKey) {
    return terminalError(401, 'auth', 'DEEPSEEK_API_KEY missing');
  }

  if (opts.onChunk) {
    return reclassifyStreamed(
      await streamOpenAILike(DEEPSEEK_URL, request, apiKey, 'deepseek', {
        onChunk: opts.onChunk,
        fetchImpl: opts.fetchImpl,
        signal: opts.signal,
        stallTimeoutMs: opts.stallTimeoutMs,
      }),
    );
  }

  const { provider: _provider, ...body } = request;
  const fetchFn = opts.fetchImpl ?? fetch;

  let res: Response;
  let json: unknown;
  try {
    res = await fetchFn(DEEPSEEK_URL, {
      method: 'POST',
      headers: { authorization: `Bearer ${apiKey}`, 'content-type': 'application/json' },
      body: JSON.stringify(body),
      signal: opts.signal,
    });
    json = await res.json().catch(() => ({}));
  } catch (err) {
    const c = classifyThrownFetchError(err);
    return { ok: false, status: 0, errorType: c.errorType, errorCode: c.errorCode, message: c.message, raw: null };
  }

  if (!res.ok) return classifyHttpError(res.status, json);
  return openAILikeResult(request.model, res.status, json);
}

// ─────────────────────────────────────────────────────────────────────────
// Z.AI + MOONSHOT (OpenAI-compatible, Bearer auth)
// ─────────────────────────────────────────────────────────────────────────

async function executeOpenAICompatible(
  request: Extract<CompiledRequest, { provider: 'zai' | 'moonshot' | 'openrouter' }>,
  opts: ExecuteOptions,
  spec: { provider: 'zai' | 'moonshot' | 'openrouter'; url: string; missingKeyMessage: string },
): Promise<ExecuteResult> {
  const apiKey = resolveProviderKey(spec.provider, { apiKeys: opts.apiKeys });
  if (!apiKey) {
    return terminalError(401, 'auth', spec.missingKeyMessage);
  }

  if (opts.onChunk) {
    return reclassifyStreamed(
      await streamOpenAILike(spec.url, request, apiKey, spec.provider, {
        onChunk: opts.onChunk,
        fetchImpl: opts.fetchImpl,
        signal: opts.signal,
        stallTimeoutMs: opts.stallTimeoutMs,
      }),
    );
  }

  const { provider: _provider, ...body } = request;
  const fetchFn = opts.fetchImpl ?? fetch;

  let res: Response;
  let json: unknown;
  try {
    res = await fetchFn(spec.url, {
      method: 'POST',
      headers: { authorization: `Bearer ${apiKey}`, 'content-type': 'application/json' },
      body: JSON.stringify(body),
      signal: opts.signal,
    });
    json = await res.json().catch(() => ({}));
  } catch (err) {
    const c = classifyThrownFetchError(err);
    return { ok: false, status: 0, errorType: c.errorType, errorCode: c.errorCode, message: c.message, raw: null };
  }

  if (!res.ok) return classifyHttpError(res.status, json);
  return openAILikeResult(request.model, res.status, json);
}

/**
 * alpha.147 (R2) — an OpenAI-shaped 200: an answer, or the refusal its `native_finish_reason` says it is, or
 * (alpha.148, R2) a tool call that was cut or whose arguments do not parse.
 */
function openAILikeResult(model: string, status: number, json: unknown): ExecuteResult {
  const response = normalizeOpenAILike(json);
  const choice = (json as { choices?: Array<{ native_finish_reason?: unknown; message?: unknown }> } | null)?.choices?.[0];
  return (
    refusalOfNativeStop(model, status, response, choice?.native_finish_reason, stopDetailsIn(choice, choice?.message, json)) ??
    failureOfToolCalls(status, response, openAIToolCalls(json).unparsed) ??
    { ok: true, status, response }
  );
}

/** The tool calls of an OpenAI-shaped body: those whose arguments parse, and the names of those whose arguments do not (alpha.148, R2). */
function openAIToolCalls(raw: unknown): ReturnType<typeof splitToolCalls> {
  const r = raw as { choices?: Array<{ message?: { tool_calls?: Array<{ id?: string; function?: { name?: string; arguments?: unknown } }> } }> } | null;
  return splitToolCalls(
    (r?.choices?.[0]?.message?.tool_calls ?? [])
      .filter((tc) => tc.function?.name)
      .map((tc, i) => ({ id: tc.id ?? `tc-${i}`, name: tc.function!.name!, args: tc.function?.arguments })),
  );
}

function normalizeOpenAILike(raw: unknown): NormalizedResponse {
  const r = raw as {
    model?: string;
    choices?: Array<{
      message?: {
        content?: string | null;
        tool_calls?: Array<{ id?: string; function?: { name?: string; arguments?: unknown } }>;
      };
      finish_reason?: string;
    }>;
    usage?: {
      prompt_tokens?: number;
      completion_tokens?: number;
      total_tokens?: number;
      prompt_tokens_details?: { cached_tokens?: number };
    };
  };

  const choice = r.choices?.[0];
  const text = choice?.message?.content ?? '';
  // alpha.92 — a gateway names the serving host on the response (OpenRouter:
  // top-level `provider` = "Venice", "StreamLake", …). Captured verbatim;
  // absent on direct vendor responses. Dropping it would be the L-073
  // silent-drop at birth.
  const routeHost = typeof (raw as { provider?: unknown })?.provider === 'string'
    ? ((raw as { provider: string }).provider)
    : undefined;

  const { toolCalls } = openAIToolCalls(raw);

  const u = r.usage ?? {};
  const tokens: NormalizedTokens = {
    input: u.prompt_tokens ?? 0,
    output: u.completion_tokens ?? 0,
    total: u.total_tokens ?? (u.prompt_tokens ?? 0) + (u.completion_tokens ?? 0),
    cached: u.prompt_tokens_details?.cached_tokens,
  };

  // alpha.105 — OpenAI-compatible bodies carry `model`; on a gateway it is the
  // id the gateway resolved (`deepseek/deepseek-v4-flash` on OpenRouter). This
  // is the field the 2026-07-07 gateway stance said the integration point
  // would diff, and through alpha.104 nothing read it.
  const servedModel = typeof r.model === 'string' ? r.model : undefined;
  return { text, structuredOutput: null, toolCalls, tokens, finishReason: choice?.finish_reason, routeHost, servedModel, raw };
}

// ─────────────────────────────────────────────────────────────────────────
// HELPERS
// ─────────────────────────────────────────────────────────────────────────

/** What stands where an error quoted a provider key. */
const MASKED_KEY = '[masked]';
/** A line or piece of a key shorter than this is masked only as part of the whole key. */
const KEY_PIECE_MIN_CHARS = 8;
/** What can stand between two pieces of a key where a text quotes it: whitespace, or its JSON or URL escape, or nothing. */
const KEY_GAP = '(?:\\s|\\\\+(?:[nrtvf]|u[0-9a-fA-F]{4})|%[0-9a-fA-F]{2}|\\+)*';
const KEY_FIELD = /^(?:x[-_])?(?:goog[-_])?api[-_]?key$|^authorization$/i;

type KeySources = Pick<ExecuteOptions, 'apiKeys' | 'providerOverrides'>;

/** Every provider key this call could have used: `apiKeys`, each environment name kgauto reads, a key field of an override. */
function keysOf(opts: KeySources): string[] {
  const found: unknown[] = Object.values(opts.apiKeys ?? {});
  const env = typeof process !== 'undefined' && process.env ? process.env : {};
  for (const names of Object.values(PROVIDER_ENV_KEYS)) for (const name of names) found.push(env[name]);
  const walk = (v: unknown, depth: number): void => {
    if (!v || typeof v !== 'object' || depth > 4) return;
    for (const [field, value] of Object.entries(v)) {
      if (typeof value === 'string') { if (KEY_FIELD.test(field)) found.push(value.replace(/^\s*Bearer\s+/i, '')); }
      else walk(value, depth + 1);
    }
  };
  walk(opts.providerOverrides, 0);
  return [...new Set(found.filter((k): k is string => typeof k === 'string').map((k) => k.trim()).filter((k) => k.length > 0))];
}

/** A run of key characters as a text may spell it: as it is, inside a JSON string, or URL-encoded. */
function spellings(run: string): string {
  const forms = [run, JSON.stringify(run).slice(1, -1)];
  try { forms.push(encodeURIComponent(run)); } catch { /* a lone surrogate has no URL form */ }
  return `(?:${[...new Set(forms)].map((f) => f.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})`;
}

/**
 * alpha.147 (R9) — `text` with every provider key it quotes replaced by `[masked]`: each key whole, however its line breaks
 * are spelled, and each of its lines and unbroken pieces of eight characters or more. A key shorter than that is masked
 * where it stands by itself, not inside a longer word. A text that quotes no key comes back as it was. Called after an
 * error is classified, so what an error is recognised as never depends on it, and before any text is cut.
 */
export function maskKeys(text: string, opts: KeySources): string {
  const parts: Array<{ length: number; source: string }> = [];
  for (const key of keysOf(opts)) {
    const runs = [key, ...key.split(/[\r\n\u2028\u2029]+/), ...key.split(/\s+/)].map((r) => r.trim());
    for (const run of new Set(runs)) {
      if (run.length < KEY_PIECE_MIN_CHARS && run !== key) continue;
      const source = run.split(/\s+/).map(spellings).join(KEY_GAP);
      parts.push({ length: run.length, source: run.length < KEY_PIECE_MIN_CHARS ? `(?<![A-Za-z0-9_-])${source}(?![A-Za-z0-9_-])` : source });
    }
  }
  if (parts.length === 0) return text;
  parts.sort((a, b) => b.length - a.length);
  return text.replace(new RegExp(parts.map((p) => p.source).join('|'), 'g'), MASKED_KEY);
}

/**
 * alpha.147 (R9) — a failure as it leaves `execute()`: its message, the limit's name and a refusal's words without a key,
 * and, where the key of the provider asked holds whitespace, a sentence that says so. Not said where the provider
 * answered 200, since that key was taken. `raw` is the provider's own body, as before; `call()` hands it on
 * to nobody.
 */
function withoutKeys(err: ExecuteErr, provider: CompiledRequest['provider'], opts: ExecuteOptions): ExecuteErr {
  const mask = (t: string): string => maskKeys(t, opts);
  const maskOrNull = (t: string | null): string | null => (t === null ? null : mask(t));
  const brokenKey = err.status !== 200 && /\s/.test(resolveProviderKey(provider, { apiKeys: opts.apiKeys }) ?? '');
  return {
    ...err,
    message: mask(err.message) + (brokenKey ? ` [kgauto: the key for ${provider} holds whitespace or a line break]` : ''),
    ...(err.quotaId !== undefined ? { quotaId: mask(err.quotaId) } : {}),
    ...(err.refusal ? { refusal: { category: maskOrNull(err.refusal.category), explanation: maskOrNull(err.refusal.explanation) } } : {}),
  };
}

/**
 * Shallow-merge providerOverrides into the request matching its provider.
 * Per-provider keys are independent — overrides for 'google' don't touch an
 * 'anthropic' request.
 *
 * alpha.137 (R1) — exported: this is the request as `execute()` sends it, and
 * `call()`'s truncation-retry check reads the output cap through this same
 * function, so the check and the wire cannot read two different requests.
 */
export function applyOverrides(request: CompiledRequest, overrides?: ProviderOverrides): CompiledRequest {
  if (!overrides) return request;
  const layer = overrides[request.provider];
  if (!layer) return request;
  let merged = { ...request, ...layer } as CompiledRequest;
  // alpha.146 (R5) — `output_config` is merged a level down on Anthropic: a caller's `format` keeps the declared
  // effort beside it, and a caller's `effort` wins.
  if (request.provider === 'anthropic' && request.output_config && layer.output_config && typeof layer.output_config === 'object') {
    merged = { ...merged, output_config: { ...request.output_config, ...layer.output_config } } as CompiledRequest;
  }
  // alpha.132 (R3a) — `thinking` is merged, not replaced, on Anthropic: an
  // adaptive override keeps kgauto's block_binding; an override that sets its
  // own block_binding (or another type) wins whole (mergeThinkingOverride).
  if (request.provider === 'anthropic' && 'thinking' in layer) {
    const thinking = mergeThinkingOverride((request as { thinking?: unknown }).thinking, (layer as { thinking?: unknown }).thinking);
    return { ...merged, thinking } as CompiledRequest;
  }
  return merged;
}

/**
 * alpha.137 (R1) — the output cap a request carries, in its provider's own
 * field: Anthropic `max_tokens`, Google `generationConfig.maxOutputTokens`,
 * OpenAI `max_completion_tokens` (or the older `max_tokens` a caller may still
 * send), the OpenAI-compatible providers `max_tokens`. `undefined` = the
 * request names no cap (the provider's default applies). Read it on
 * `applyOverrides(request, overrides)` for the cap as sent.
 */
export function outputCapOf(request: CompiledRequest): number | undefined {
  const num = (v: unknown): number | undefined => (typeof v === 'number' && Number.isFinite(v) ? v : undefined);
  const r = request as Record<string, unknown>;
  switch (request.provider) {
    case 'anthropic':
      return num(r.max_tokens);
    case 'google': {
      const gc = r.generationConfig;
      return gc && typeof gc === 'object' ? num((gc as Record<string, unknown>).maxOutputTokens) : undefined;
    }
    case 'openai':
      return num(r.max_completion_tokens) ?? num(r.max_tokens);
    default:
      return num(r.max_tokens);
  }
}

/**
 * alpha.137 (R1) — the output cap the CALLER set: the cap field in the
 * `providerOverrides` layer for this request's provider, read by the same
 * field rule as `outputCapOf`. `undefined` when the caller set none (a Google
 * `generationConfig` override without `maxOutputTokens` sets none).
 */
export function callerOutputCap(request: CompiledRequest, overrides?: ProviderOverrides): number | undefined {
  const layer = overrides?.[request.provider];
  if (!layer) return undefined;
  return outputCapOf({ ...layer, provider: request.provider } as CompiledRequest);
}

/**
 * alpha.131 (R4) — one rule for every stream call site. `streaming.ts` keeps its own
 * `classifyHttpError` (for direct callers of the helpers), which has no "no longer available"
 * branch and no `classifyFallback`; so a stream result carrying an HTTP error — `!ok`, an
 * error status and the error body (`raw` non-null) — is classified HERE, by the classifier the
 * single-shot path uses, and a streamed delisting walks the chain as a single-shot one does.
 * Anything else (a thrown fetch, a stall, an abort: status 0, raw null; a 200) is returned
 * as the stream said it. (was: the Google path only, alpha.130; the Anthropic, OpenAI, DeepSeek
 * and OpenAI-compatible stream paths returned the stream's own verdict, until alpha.131.)
 * Either term alone decides today — every status-0 return in `streaming.ts` carries `raw: null` —
 * so the status and `raw !== null` are redundant with each other, and both are kept as the stated
 * contract (a helper that one day returns a body with no status, or a status with no body, is not
 * re-classified on half the evidence). alpha.146 — an HTTP error is a status of 400 or more: a refusal and a
 * schema stop are failures of a 200, already named by the stream helper. (was: `status > 0`, until alpha.146.)
 */
function reclassifyStreamed(streamed: ExecuteResult): ExecuteResult {
  if (!streamed.ok && streamed.status >= 400 && streamed.raw !== null) {
    return classifyHttpError(streamed.status, streamed.raw);
  }
  return streamed;
}

function classifyHttpError(status: number, body: unknown): ExecuteErr {
  const message = extractErrorMessage(body) ?? `HTTP ${status}`;
  const err = classifyHttpErrorInner(status, body, message);
  // KG-18 step 1 — the class rides beside errorCode; the row keeps both (fallback_reason's six
  // values are untouched; this is the second axis the wall reads).
  const { fallbackClass, quotaId } = classifyFallback(status, body, message);
  return { ...err, ...(fallbackClass ? { fallbackClass } : {}), ...(quotaId ? { quotaId } : {}) };
}

function classifyHttpErrorInner(status: number, body: unknown, message: string): ExecuteErr {

  // alpha.77 — billing exhaustion FIRST (spans 400/402/403/429; see
  // isBillingExhaustedBody in streaming.ts, the shared derivation). Terminal
  // for the PROVIDER, walkable for the call: call() treats it like the
  // auth-walk and skips every same-provider sibling.
  if (isBillingExhaustedBody(status, body, message)) {
    return { ok: false, status, errorType: 'terminal', errorCode: 'billing_exhausted', message, raw: body };
  }
  // alpha.132 (R3c) — the prefix-check 400 has its own name and is walkable:
  // call() re-sends the same target once with the thinking blocks stripped,
  // then walks the chain as for any other failure.
  if (status === 400 && isThinkingSignatureMessage(message)) {
    return { ok: false, status, errorType: 'retryable', errorCode: 'thinking_prefix_mismatch', message, raw: body };
  }
  // alpha.146 (R3) — a 400 about this one model's request rules: the model is out for the call, the chain goes on.
  const modelRejects = status === 400 ? modelRejectsKind(message) : undefined;
  if (modelRejects) {
    return { ok: false, status, errorType: 'retryable', errorCode: 'model_rejects_request', message, raw: body, modelRejects };
  }
  // 429: rate limit — retryable
  if (status === 429) {
    return { ok: false, status, errorType: 'retryable', errorCode: 'rate_limit', message, raw: body };
  }
  // 408: timeout — retryable
  if (status === 408) {
    return { ok: false, status, errorType: 'retryable', errorCode: 'timeout', message, raw: body };
  }
  // 5xx: server error — retryable
  if (status >= 500) {
    return { ok: false, status, errorType: 'retryable', errorCode: 'server_error', message, raw: body };
  }
  // 404: model_not_found / deprecated — retryable (L-061)
  if (status === 404) {
    return { ok: false, status, errorType: 'retryable', errorCode: 'model_not_found', message, raw: body };
  }
  // alpha.91 — a provider delisting a model for the caller's account cohort
  // can arrive as 400, not 404, and Google's wording ("no longer available
  // to new users") contains none of the classic deprecation terms. Keyed on
  // the message so the chain walks past it whatever status it rode in on.
  // (tt-intel TT-49, 2026-08-26: both gemini-2.5-pro and -flash-lite refused
  // with exactly this phrasing while the docs page still said Stable.)
  if (status >= 400 && status < 500 && isModelUnavailableMessage(message)) {
    return { ok: false, status, errorType: 'retryable', errorCode: 'model_not_found', message, raw: body };
  }
  // 401, 403: auth — terminal
  if (status === 401 || status === 403) {
    return { ok: false, status, errorType: 'terminal', errorCode: 'auth', message, raw: body };
  }
  // 400: usually validation — terminal (don't loop on consumer mistakes).
  // But an auth-signature body is a key failure wearing a 400 (Google),
  // and must classify as auth so the chain can walk cross-provider.
  if (status === 400) {
    if (isAuthSignatureBody(body, message)) {
      return { ok: false, status, errorType: 'terminal', errorCode: 'auth', message, raw: body };
    }
    return { ok: false, status, errorType: 'terminal', errorCode: 'invalid_request', message, raw: body };
  }
  // Other 4xx — terminal
  return { ok: false, status, errorType: 'terminal', errorCode: 'unknown', message, raw: body };
}

/**
 * Provider wordings that mean "this model will never serve THIS caller" —
 * delistings and retirements that arrive on statuses other than 404. Kept
 * deliberately narrow: a match reroutes the call to the next chain target,
 * so a false positive here would mask a real validation error.
 */
export function isModelUnavailableMessage(message: string | undefined): boolean {
  if (!message) return false;
  return /no longer (available|supported)|not available to new users|has been (deprecated|retired|discontinued|shut ?down)/i.test(
    message,
  );
}

function extractErrorMessage(body: unknown): string | undefined {
  if (!body || typeof body !== 'object') return undefined;
  const b = body as Record<string, unknown>;
  // Anthropic: { type: 'error', error: { type, message } }
  if (b.error && typeof b.error === 'object') {
    const e = b.error as Record<string, unknown>;
    if (typeof e.message === 'string') return e.message;
  }
  // Some providers nest message at top
  if (typeof b.message === 'string') return b.message;
  return undefined;
}

/** The missing-key failure, returned before any fetch: nothing was sent (alpha.140, `notSent`). */
function terminalError(status: number, code: string, message: string): ExecuteErr {
  return { ok: false, status, errorType: 'terminal', errorCode: code, message, raw: null, notSent: true };
}

function retryableError(status: number, code: string, message: string, raw: unknown): ExecuteErr {
  return { ok: false, status, errorType: 'retryable', errorCode: code, message, raw };
}

// Exposed for unit tests.
export const _internal = {
  normalizeAnthropic,
  normalizeGoogle,
  normalizeOpenAILike,
  classifyHttpError,
  applyOverrides,
};
