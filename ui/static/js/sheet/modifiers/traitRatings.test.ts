import { describe, expect, it } from "vitest";
import { parseTraitRating, resolveTraitRatings } from "./traitRatings";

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

    it("rejects malformed or non-finite terms without using their numeric prefixes", () => {
        for (const raw of ["", "4/", "4/2", "+4/+2", "4/+2/+1", "+-4", "1d10", ".X", "+2X-8"]) {
            expect(parseTraitRating(raw, 3, raw)).toBeNull();
        }
    });
});
