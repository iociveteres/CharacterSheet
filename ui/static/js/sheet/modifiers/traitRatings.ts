import { isStackExpr, resolveStackExpr } from "./entryValues";

type TraitRating<T> = { source: T; rating?: number; bonus?: number };
type Contribution<T> = { source: T; value: number };

function ratingTerms(raw: string | null | undefined) {
    const terms = (raw ?? "").replace(/\s+/g, "").split("/");
    const rating = terms.find(term => !term.startsWith("+"));
    const bonus = terms.find(term => term.startsWith("+"))?.slice(1);
    if (terms.length !== Number(rating !== undefined) + Number(bonus !== undefined)) return null;
    // The shared stack grammar matches a bare decimal point as a coefficient, which resolves to NaN.
    if ([rating, bonus].some(term => term !== undefined && (!term || /^(?:[+-]|\.x)/i.test(term) || !isStackExpr(term)))) return null;
    return { rating, bonus };
}

export function isTraitRating(raw: string): boolean {
    return ratingTerms(raw) !== null;
}

export function parseTraitRating<T>(raw: string | null | undefined, stacks: number, source: T): TraitRating<T> | null {
    const terms = ratingTerms(raw);
    if (!terms) return null;
    const rating = terms.rating === undefined ? undefined : resolveStackExpr(terms.rating, stacks);
    const bonus = terms.bonus === undefined ? undefined : resolveStackExpr(terms.bonus, stacks);
    if ((rating !== undefined && (!Number.isFinite(rating) || rating < 0))
        || (bonus !== undefined && (!Number.isFinite(bonus) || bonus < 0))) return null;
    return { source, rating, bonus };
}

/** When a pair supplies the best base, every other pair can use its bonus. */
export function resolveTraitRatings<T>(sources: readonly TraitRating<T>[], override?: Contribution<T>) {
    let base = override;
    const bonuses: Contribution<T>[] = [];
    const pairs: { source: T; rating: number; bonusIndex: number }[] = [];
    for (const { source, rating, bonus } of sources) {
        if (rating !== undefined && bonus !== undefined) {
            pairs.push({ source, rating, bonusIndex: bonuses.length });
        } else if (rating !== undefined && !override && (!base || rating > base.value)) {
            base = { source, value: rating };
        }
        if (bonus !== undefined) bonuses.push({ source, value: bonus });
    }

    let bestGain = 0;
    let usedPair: (typeof pairs)[number] | undefined;
    if (!override) {
        for (const pair of pairs) {
            const gain = pair.rating - (base?.value ?? 0) - bonuses[pair.bonusIndex].value;
            if (gain > bestGain) {
                bestGain = gain;
                usedPair = pair;
            }
        }
    }
    if (usedPair) {
        base = { source: usedPair.source, value: usedPair.rating };
        bonuses.splice(usedPair.bonusIndex, 1);
    }
    return { total: bonuses.reduce((total, { value }) => total + value, base?.value ?? 0), base, bonuses };
}
