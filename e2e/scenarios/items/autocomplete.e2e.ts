// Picking an entry of a collection in a name field replaces the
// item with the entry laid over a new item, for both players and the stored
// sheet. The queries need the collections of internal/gamedata/assets.
import { beforeAll, describe, expect, it } from "vitest";
import { config } from "../../lib/config";
import type { Player } from "../../lib/player";
import { addItem, grid, openTab, showGrid, tabIds } from "../../lib/sheet";
import { useTable } from "../../lib/table";
import { eventually } from "../../lib/wait";

interface Case {
    collection: string;
    grid: string;
    query: string;
    /** A text field set before the pick: afterwards it has the entry's value or none. */
    stale?: string;
    /** What the player clicks in the item to show the stale field, as ✎ of the grips. */
    editStale?: string;
    /** The rollDefaults key of the roll the new item starts with. */
    roll?: string;
    /** An attack or a power starts tested on the first test option of its block. */
    tested?: boolean;
    /** The entry picked and what its Magic test sets in the roll (magic/spellRoll.ts). */
    fromTest?: { entry: string; roll: object };
    /** A rulebook effect present in the selected description. */
    descriptionIncludes?: string;
}

const CASES: Case[] = [
    { collection: "talents", grid: "talents", query: "Comb", stale: "description" },
    { collection: "traits", grid: "traits", query: "Amor", stale: "description" },
    { collection: "powerShields", grid: "powerShields", query: "Refr", stale: "description" },
    { collection: "gear", grid: "gear", query: "Gamb", stale: "description" },
    { collection: "cybernetics", grid: "cybernetics", query: "Bion", stale: "description" },
    { collection: "conditions", grid: "conditions", query: "Frenz" },
    { collection: "diseases", grid: "diseases", query: "Nurgle's Rot", stale: "description" },
    { collection: "mentalDisorders", grid: "mentalDisorders", query: "Phobia", stale: "description" },
    { collection: "mutations", grid: "mutations", query: "Крылья Мухи", stale: "description", descriptionIncludes: "Flyer (A.b)" },
    { collection: "mutations", grid: "mutations", query: "Infernal Squire (Nurgle)", stale: "description", descriptionIncludes: "Чумоноса" },
    { collection: "advancements", grid: "experienceLog", query: "WS +" },
    { collection: "ranged", grid: "rangedAttacks", query: "Flin", stale: "special", roll: "rangedAttack", tested: true },
    { collection: "melee", grid: "meleeAttacks", query: "Warh", stale: "grip", editStale: ".grip-edit", roll: "meleeAttack", tested: true },
    { collection: "psychicPowers", grid: "psychicPowers", query: "Spar", stale: "subtypes", roll: "psychicPower", tested: true,
        // W+40: the W option, the first one, at +40.
        fromTest: { entry: "Spark", roll: { modifier: 40 } } },
    { collection: "techPowers", grid: "techPowers", query: "Volt", stale: "subtypes", roll: "techPower", tested: true },
];

/**
 * Ids of a one-column grid of an entry in the order the sheet shows them
 * (columnsFromLayout): by row, then by id. Melee tabs of the collections come
 * without layouts, so their order is that of their random ids.
 */
const byLayout = (grid: { items: object; layouts?: { [id: string]: { rowIndex: number } } }) => {
    const row = (id: string) => grid.layouts?.[id]?.rowIndex ?? Infinity;
    return Object.keys(grid.items).sort((p, q) => row(p) - row(q) || (p < q ? -1 : p > q ? 1 : 0));
};

describe.skipIf(!config.gamedata)("autocomplete", () => {
    const t = useTable("autocomplete");
    let rollDefaults: any;

    beforeAll(async () => {
        rollDefaults = (await t.a.sheetState()).rollDefaults;
    });

    for (const c of CASES) {
        it(`${c.collection}: ${c.query} fills the item for both players and after a reload`, async () => {
            const { a, b } = t;
            const item = await addItem(a, await showGrid(a, grid(c.grid)));
            const stale = c.stale && `${item}.${c.stale}`;
            if (c.editStale) await a.click({ path: item, sel: c.editStale });
            if (stale) await a.write(stale, "e2e stale");
            if (c.grid === "gear") await a.write(`${item}.quantity`, 12);

            await a.clearRecords();
            await a.click(`${item}.name`);
            await a.page.keyboard.type(c.query);
            const query = await a.waitSent(m => m.type === "autocomplete", "the query");
            expect(query).toMatchObject({ collection: c.collection, query: c.query });
            const result = await a.waitReceived(m => m.type === "autocompleteResult" && m.eventID === query.eventID, "the results");
            expect(result.results.length, "results").toBeGreaterThan(0);

            await eventually(() => a.count({ sel: ".autocomplete-dropdown" }), n => expect(n, "the dropdown").toBe(1));
            const dropdown = await a.el({ sel: ".autocomplete-dropdown" });
            expect(await dropdown.evaluate((el, path) => {
                const anchor = el.parentElement!;
                return anchor.classList.contains("autocomplete-anchor")
                    && window.__e2e.pathOf(anchor.previousElementSibling!) === path;
            }, `${item}.name`), "the dropdown is in the anchor next to the field").toBe(true);

            expect(await dropdown.evaluate(el => {
                const row = el.closest(".split-header")!.getBoundingClientRect();
                const menu = el.getBoundingClientRect();
                return Math.max(Math.abs(menu.left - row.left), Math.abs(menu.right - row.right));
            }), "the dropdown spans the header").toBeLessThan(1);
            if (c.grid === "gear") {
                await a.page.keyboard.press("ArrowDown");
                await a.page.keyboard.press("Enter");
            } else {
                await a.click({ sel: ".autocomplete-dropdown .autocomplete-option", nth: 0 });
            }
            const picked = result.results[0].name;
            const apply = await a.waitSent(m => m.type === "autocompleteApply", "autocompleteApply");
            if (c.fromTest) expect(picked, "the entry of fromTest").toBe(c.fromTest.entry);
            const roll = c.roll && { ...rollDefaults[c.roll], ...(c.tested && { testOption: "test-option-1" }), ...c.fromTest?.roll };
            const base = roll ? { roll }
                : c.grid === "gear" ? { carried: true, quantity: 12 }
                    : c.grid === "conditions" ? { enabled: true, stacks: 1 } : {};
            expect(apply).toMatchObject({ path: item, collection: c.collection, name: picked, base });
            expect(await a.count({ sel: ".autocomplete-dropdown" }), "closed").toBe(0);

            const applied = await a.waitReceived(m => m.type === "autocompleteApplied" && m.path === item, "autocompleteApplied");
            const entry = applied.changes;
            expect(entry.name).toBe(picked);
            if (c.descriptionIncludes) expect(entry.description).toContain(c.descriptionIncludes);
            await b.waitReceived(m => m.type === "autocompleteApplied" && m.path === item, "autocompleteApplied");

            const check = async (p: Player, when: string) => {
                await showGrid(p, grid(c.grid));
                await p.expectValue(`${item}.name`, picked);
                if (c.grid === "gear") await p.expectValue(`${item}.quantity`, "12");
                if (stale && await p.exists(stale)) expect(await p.read(stale), `${p.name} ${when}: ${c.stale}`).toBe(String(entry[c.stale!] ?? ""));
                if (c.collection === "melee") {
                    const tabs = `${item}.tabs.items`;
                    // Melee adds the Strength bonus, which the collection's damage leaves out.
                    for (const profile of Object.values(entry.tabs.items) as any[]) {
                        expect(Object.values(profile.damageMods.items), `${when}: modifiers of ${profile.profile}`).toEqual([{ expr: "S.b", enabled: true }]);
                    }
                    expect(await tabIds(p, tabs), `${p.name} ${when}: profile tabs`).toEqual(byLayout(entry.tabs));
                    expect(await openTab(p, tabs), `${p.name} ${when}: the first tab is open`).toBe(byLayout(entry.tabs)[0]);
                }
                if (c.collection === "gear" || c.collection === "conditions") {
                    expect((await p.layout(`${item}.entries.items`)).flat(), `${p.name} ${when}: entries`).toEqual(byLayout(entry.entries));
                }
            };
            await check(a, "now");
            await check(b, "now");

            const stored = await a.exported(t.sheet);
            const [top, ...rest] = item.split(".");
            expect(rest.reduce((node: any, key) => node?.[key], stored[top]), "stored item").toEqual(entry);
            await a.reload();
            await check(a, "after a reload");
        });
    }

    it("counts a mutation's entries, syncs edits and replaces its entries on another pick", async () => {
        const { a, b } = t;
        const checkPerception = async (value: string) => {
            for (const p of [a, b]) {
                await p.openNavTab("player");
                await p.expectValue("characteristics.P.calculatedValue", value);
            }
        };
        await a.openNavTab("player");
        await a.write("characteristics.P.value", "40");
        await checkPerception("40");

        const mutations = grid("mutations");
        const item = await addItem(a, await showGrid(a, mutations));
        const pick = async (query: string) => {
            await showGrid(a, mutations);
            await a.clearRecords();
            await a.click(`${item}.name`);
            await a.page.keyboard.press("Control+a");
            await a.page.keyboard.type(query);
            await eventually(() => a.count({ sel: ".autocomplete-dropdown" }), n => expect(n).toBe(1));
            await a.click({ sel: ".autocomplete-dropdown .autocomplete-option", nth: 0 });
            return (await a.waitReceived(m => m.type === "autocompleteApplied" && m.path === item, "mutation applied")).changes;
        };

        const withEffect = await pick("Глаза-Стебельки");
        const [entryId] = byLayout(withEffect.entries);
        const entriesPath = `${item}.entries.items`;
        const entry = `${entriesPath}.${entryId}`;
        await checkPerception("50");
        await showGrid(a, mutations);
        await a.write(`${entry}.bonus`, "15");
        await checkPerception("55");
        await a.reload();
        await checkPerception("55");

        const withoutEffect = await pick("Крылья Мухи");
        expect(withoutEffect.entries).toEqual({ items: {}, layouts: {} });
        await checkPerception("40");

        await showGrid(a, mutations);
        await a.click({ sel: `[data-id="${item.split(".").at(-1)}"] .add-first-condition` });
        const [manualId] = (await a.layout(entriesPath)).flat();
        await a.write(`${entriesPath}.${manualId}.name`, "P");
        await a.write(`${entriesPath}.${manualId}.bonus`, "5X");
        await checkPerception("45");
    });
});
