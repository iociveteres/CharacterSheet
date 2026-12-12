import { describe, expect, it } from "vitest";
import { evaluateTraitRating, parseTraitRating, resolveTraitRatings } from "./traitRatings";

describe("trait ratings", () => {
    const resolve = (...values: string[]) => resolveTraitRatings(values.flatMap(value =>
        parseTraitRating(value, 3, value) ?? []));

    it("picks one base and the other pair's bonus", () => {
        expect(resolve("8/+4", "7/+4")).toEqual({
            total: 12, base: { source: "8/+4", value: 8 }, bonuses: [{ source: "7/+4", value: 4 }],
        });
        expect(resolve("4", "2/+1", "+0.5X▲").total).toBe(7);
        expect(resolve("2/+1").total).toBe(2);
        expect(resolve("+1/2").total).toBe(2);
    });

    it("keeps the plain rating on a tie and spends only the winning pair's bonus", () => {
        expect(resolve("8/+4", "4")).toEqual({
            total: 8, base: { source: "4", value: 4 }, bonuses: [{ source: "8/+4", value: 4 }],
        });
        expect(resolve("8/+4", "7/+1", "7/+1")).toEqual({
            total: 12, base: { source: "7/+1", value: 7 },
            bonuses: [{ source: "8/+4", value: 4 }, { source: "7/+1", value: 1 }],
        });
    });

    it.each(["", "4/", "4/2", "+4/+2", "4/+2/+1", "+-4", "1d10", ".X", "+.X", " . x ", "2/+.X"])(
        "rejects malformed rating %j in validation and calculation", raw => {
            expect(evaluateTraitRating(raw, 3)).toEqual({ error: "syntax" });
            expect(parseTraitRating(raw, 3, raw)).toBeNull();
        },
    );

    it.each([
        ["X", 3, undefined],
        ["+0.5X▲", undefined, 2],
        ["2/+1", 2, 1],
        [".5X", 1, undefined],
        ["1.X", 3, undefined],
    ])("accepts rating %j in validation and calculation", (raw, rating, bonus) => {
        expect(evaluateTraitRating(raw, 3)).toEqual({ rating, bonus });
        expect(parseTraitRating(raw, 3, raw)).toEqual({ source: raw, rating, bonus });
    });

    it("checks the calculated value at the actual stack count", () => {
        const raw = "4/+2X-8";
        expect(evaluateTraitRating(raw, 3)).toEqual({ error: "negativeBonus", value: -2 });
        expect(parseTraitRating(raw, 3, raw)).toBeNull();
        expect(parseTraitRating(raw, 5, raw)?.bonus).toBe(2);
    });
});
