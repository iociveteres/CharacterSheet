// The characteristics of a sheet as the rules count them.
import type { SheetSignals } from "../schema/sheet";
import { characteristicsOf, collectEntries, type EntryRef } from "../modifiers/entries";
import { resolveStackExpr } from "../modifiers/entryValues";
import { parseTraitRating, resolveTraitRatings } from "../modifiers/traitRatings";

export function calculateCharacteristicBase(characteristicValue: number, unnaturalValue: number): number {
    return Math.floor(Math.min(characteristicValue, 100) / 10) + unnaturalValue
}

export function calculateBonusSuccesses(unnaturalValue: number | string): number {
    return Math.floor((parseInt(String(unnaturalValue), 10) || 0) / 2);
}

/** Bonus successes of a test on characteristic `key`. */
export function bonusSuccessesOf(state: SheetSignals, key: string): number {
    return calculateBonusSuccesses(state.characteristics?.[key]?.calculatedUnnatural?.value ?? 0);
}

/** The characteristics of the sheet, by key. */
export const characteristicKeys = (state: SheetSignals): string[] => Object.keys(state.characteristics ?? {});

export function characteristicEntries(state: SheetSignals, type: string, key: string) {
    return collectEntries(state, type, entry => characteristicsOf(state, entry.name?.value).keys.has(key));
}

export function characteristicOverride(refs: readonly EntryRef[], field: "overrideValue" | "overrideUnnatural") {
    let best: { source: EntryRef; value: number } | undefined;
    for (const ref of refs) {
        const raw = ref.entry[field]?.value;
        if (String(raw ?? "").trim() === "") continue;
        const value = resolveStackExpr(raw, ref.stacks);
        if (!best || value > best.value) best = { source: ref, value };
    }
    return best;
}

export function unnaturalRating(state: SheetSignals, key: string) {
    const manual = parseInt(String(state.characteristics?.[key]?.unnatural?.value ?? ""), 10) || 0;
    const override = characteristicOverride(characteristicEntries(state, "char_override", key), "overrideUnnatural");
    const ratings = characteristicEntries(state, "unnatural_rating", key).flatMap(ref =>
        parseTraitRating(ref.entry.unnaturalBonus?.value, ref.stacks, ref) ?? []);
    const bonuses = characteristicEntries(state, "char_bonus", key).map(ref => ({
        source: ref,
        bonus: resolveStackExpr(ref.entry.unnaturalBonus?.value, ref.stacks),
    }));
    return { ...resolveTraitRatings<EntryRef | null>([{ source: null, rating: manual }, ...ratings, ...bonuses], override), override };
}

/**
 * The bonus of characteristic `key` (S.b, I.b): its tens and its unnatural; 0
 * for none. `plus` changes the characteristic first, as the quality of a tech
 * power's hardware does its I. Reactive.
 */
export function characteristicBonus(state: SheetSignals, key: string, plus = 0): number {
    const char = state.characteristics?.[key];
    return char ? calculateCharacteristicBase((Number(char.calculatedValue?.value) || 0) + plus, Number(char.calculatedUnnatural?.value) || 0) : 0;
}
