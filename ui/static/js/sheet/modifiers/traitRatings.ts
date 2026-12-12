import { isStackExpr, resolveStackExpr } from "./entryValues";

type RatingValues = { rating?: number; bonus?: number };
type TraitRating<T> = RatingValues & { source: T };
type RatingError =
    | { error: "syntax" | "nonFinite" }
    | { error: "negativeRating" | "negativeBonus"; value: number };
type Contribution<T> = { source: T; value: number };

function ratingTerms(raw: string | null | undefined) {
    const terms = (raw ?? "").replace(/\s+/g, "").split("/");
    const rating = terms.find(term => !term.startsWith("+"));
    const bonus = terms.find(term => term.startsWith("+"))?.slice(1);
    if (terms.length !== Number(rating !== undefined) + Number(bonus !== undefined)) return null;
    if ([rating, bonus].some(term => term !== undefined && (!term || /^[+-]/.test(term) || !isStackExpr(term)))) return null;
    return { rating, bonus };
}

export function evaluateTraitRating(raw: string | null | undefined, stacks: number): RatingValues | RatingError {
    const terms = ratingTerms(raw);
    if (!terms) return { error: "syntax" };
    const rating = terms.rating === undefined ? undefined : resolveStackExpr(terms.rating, stacks);
    const bonus = terms.bonus === undefined ? undefined : resolveStackExpr(terms.bonus, stacks);
    if (!Number.isFinite(rating ?? 0) || !Number.isFinite(bonus ?? 0)) return { error: "nonFinite" };
    if (rating !== undefined && rating < 0) return { error: "negativeRating", value: rating };
    if (bonus !== undefined && bonus < 0) return { error: "negativeBonus", value: bonus };
    return { rating, bonus };
}

export function parseTraitRating<T>(raw: string | null | undefined, stacks: number, source: T): TraitRating<T> | null {
    const result = evaluateTraitRating(raw, stacks);
    return "error" in result ? null : { source, ...result };
}

/** When a pair supplies the best base, every other pair can use its bonus. */
export function resolveTraitRatings<T>(sources: readonly TraitRating<T>[], override?: Contribution<T>) {
    let base = override;
    let usedPair = -1;
    if (!override) {
        for (const { source, rating, bonus } of sources) {
            if (rating === undefined || bonus !== undefined) continue;
            if (!base || rating > base.value) base = { source, value: rating };
        }

        // Using a pair as the base costs its bonus. Keep the plain base on a tie.
        const plain = base?.value ?? 0;
        let bestGain = 0;
        for (const [i, { source, rating, bonus }] of sources.entries()) {
            if (rating === undefined || bonus === undefined) continue;
            const gain = rating - plain - bonus;
            if (gain > bestGain) {
                bestGain = gain;
                usedPair = i;
                base = { source, value: rating };
            }
        }
    }

    const bonuses: Contribution<T>[] = [];
    let total = base?.value ?? 0;
    for (const [i, { source, bonus }] of sources.entries()) {
        if (i === usedPair || bonus === undefined) continue;
        bonuses.push({ source, value: bonus });
        total += bonus;
    }
    return { total, base, bonuses };
}
