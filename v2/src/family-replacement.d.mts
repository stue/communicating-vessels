export declare const RETIRING_WORDS: readonly string[];
export declare function versionInId(id: string): readonly [number, number] | undefined;
export declare function isOlderInFamily(a: string, b: string): boolean | undefined;

export declare const ARCHETYPE_FLOOR: number;

export type Scores = Partial<Record<string, number>> | null | undefined;
export declare function scoreOn(archetype: string | undefined, perf: Scores): number;
export declare function clearsFloor(archetype: string | undefined, perf: Scores): boolean;
export declare function compareStamps(a: string | null | undefined, b: string | null | undefined): number;
export interface Ordered {
  id: string;
  archetypePerf?: Scores;
  versionAdded?: string | null;
}
export declare function familyOrder(archetype: string | undefined): (a: Ordered, b: Ordered) => number;

export interface ReplacementOption {
  id: string;
  /** Each lifecycle word its provider is on record for, where one is: the brain's row, the bundle's profile. */
  words: ReadonlyArray<string | null | undefined>;
  /** False keeps it from taking the head's place. */
  currentInBundle?: boolean;
}

export declare function whyNotNamed(option: ReplacementOption, selected: string): string | undefined;
export declare function chooseReplacement(
  selected: string,
  options: readonly ReplacementOption[],
): { target: string | undefined; isHead: boolean; refused: Array<{ id: string; why: string }> };
export declare function replacementAmong(
  selected: string,
  archetype: string | undefined,
  candidates: ReadonlyArray<ReplacementOption & Ordered>,
): { target: string | undefined; isHead: boolean; refused: Array<{ id: string; why: string }> };
export declare const CHAIN_HEAD_REPLACEMENTS: Readonly<
  Record<'classify' | 'extract' | 'hunt' | 'summarize', { id: string; replaces: string; word: string }>
>;
export declare function recordedReplacement(
  selected: string,
  archetype: string,
  ask: { head?: string; words: (id: string) => ReadonlyArray<string | null | undefined>; sameFamily: (id: string) => boolean },
): { target: string; word: string } | undefined;
