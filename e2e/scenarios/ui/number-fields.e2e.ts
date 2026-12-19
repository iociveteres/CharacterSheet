import { describe, expect, it } from "vitest";
import { useTable } from "../../lib/table";

describe("numeric fields", () => {
    const t = useTable("numeric fields");

    it("steps the current wounds without moving the row, including across digit boundaries", async () => {
        const { a, b } = t;
        const path = "armour.woundsCur";
        await Promise.all([a.openNavTab("combat"), b.openNavTab("combat")]);
        const field = await a.el(path);
        await field.scrollIntoViewIfNeeded();
        const layout = () => field.evaluate(el => Array.from(el.closest(".wounds-grid")!.querySelectorAll("input, label"), node => {
            const { x, width, height } = node.getBoundingClientRect();
            return [x, width, height];
        }));
        const before = await layout();
        const box = (await field.boundingBox())!;
        await field.fill("999");
        await field.click({ position: { x: box.width - 7, y: box.height / 4 } });
        await a.expectValue(path, "1000");
        expect(await layout()).toEqual(before);
        await field.fill("9999");
        await field.press("ArrowUp");
        await b.expectValue(path, "10000");
        expect(await field.evaluate(el => getComputedStyle(el).appearance)).toBe("textfield");
        await field.press("ArrowDown");
        await a.expectValue(path, "9999");
        expect(await field.evaluate(el => getComputedStyle(el).appearance)).toBe("auto");
        expect(await layout()).toEqual(before);
    });

    it("keeps all four movement multipliers inside the dropdown", async () => {
        await t.a.openMovementModes();
        const row = await t.a.el({ sel: ".movement-mults", nth: 0 });
        expect(await row.evaluate(el => {
            const bounds = el.getBoundingClientRect();
            return Array.from(el.querySelectorAll("input")).filter(input => {
                const box = input.getBoundingClientRect();
                return box.left >= bounds.left - 1 && box.right <= bounds.right + 1;
            }).length;
        })).toBe(4);
    });
});
