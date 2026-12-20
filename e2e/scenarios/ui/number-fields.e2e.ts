import { describe, expect, it } from "vitest";
import { addItem, grid, showGrid } from "../../lib/sheet";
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

    it("syncs Clip as text across arrow steps, manual edits and a reload", async () => {
        const { a, b } = t;
        const attack = await addItem(a, await showGrid(a, grid("rangedAttacks")));
        const path = `${attack}.clipCur`;
        await b.openNavTab("combat");
        await a.write(`${attack}.clipMax`, "24");
        await a.write(path, "11");
        await b.expectValue(path, "11");
        const clip = await a.el(path);
        const capacity = await a.el(`${attack}.clipMax`);
        const width = () => clip.evaluate(el => el.getBoundingClientRect().width);
        const before = await width();
        const up = await a.el({ path: attack, sel: 'button[aria-label="Increase remaining ammunition"]' });
        expect(await a.count({ path: attack, sel: ".clip-amount input" })).toBe(1);
        await up.click();
        await b.expectValue(path, "12");
        expect(await clip.evaluate(el => el.matches(":focus"))).toBe(true);
        for (const key of ["Tab", "Enter"]) {
            await clip.press(key);
            await expect.poll(() => capacity.evaluate(el => el.matches(":focus")), { message: key }).toBe(true);
        }
        await up.hover();
        await a.page.mouse.down();
        try {
            await expect.poll(async () => Number(await clip.inputValue())).toBeGreaterThan(13);
            await a.page.keyboard.press("Tab");
        } finally {
            await a.page.mouse.up();
        }
        expect(await capacity.evaluate(el => el.matches(":focus"))).toBe(true);
        const held = await clip.inputValue();
        await b.expectValue(path, held);
        await clip.fill("11");
        await up.click();
        await a.page.keyboard.type("+1");
        await b.expectValue(path, "12+1");
        expect(await width()).toBe(before);
        expect(await b.count({ path: attack, sel: ".clip-amount button" })).toBe(0);
        await clip.press("ArrowDown");
        await a.expectValue(path, "12+1");
        await a.reload();
        await a.openNavTab("combat");
        await a.expectValue(path, "12+1");
        await a.expectValue(`${attack}.clipMax`, "24");
    });

    it("reserves the same spinner space for a power's modifier and PR fields", async () => {
        const { a } = t;
        const power = await addItem(a, await showGrid(a, grid("psychicPowers")));
        await a.openRoll(power);
        for (const field of ["modifier", "effectivePR", "kickPR"]) {
            const input = await a.el(`${power}.roll.${field}`);
            expect(await input.evaluate(el => {
                const style = getComputedStyle(el);
                return [style.textAlign, style.paddingLeft, style.paddingRight];
            }), field).toEqual(["right", "0px", "0px"]);
        }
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
