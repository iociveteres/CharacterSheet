import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { signal, type Signal } from "@preact/signals-core";
import type { Option } from "../schema/constants";
import { act } from "preact/test-utils";
import { resolvePath } from "../core/sync";
import { online, outdated } from "../connection";
import { Checkbox, NumberField, RadioGroup, ReadonlyField, Select, TextArea, TextField, setNumber } from "./fields";
import { Scope } from "./Scope";
import { Copyable } from "./Copyable";
import { loadState, recordingActions, renderBlock, type Rendered, getDataPath, testState } from "./testUtils";

const sig = (path: string) => resolvePath(testState(), path) as Signal<unknown>;

let rendered: Rendered | null = null;
const show = (...args: Parameters<typeof renderBlock>) => (rendered = renderBlock(...args));

beforeEach(() => {
    loadState({
        characterInfo: { characterName: "Kharn" },
        conditions: {
            list: {
                items: {
                    c1: { name: "Fury", enabled: true, stacks: 2, entries: { items: { e1: { type: "skill_bonus" } } } },
                },
            },
        },
        rangedAttacks: {
            list: {
                items: {
                    r1: { roll: { aim: { selected: "half" } } },
                    r2: { roll: { aim: { selected: "full" } } },
                },
            },
        },
    });
});

afterEach(() => {
    rendered?.unmount();
    rendered = null;
});

describe("TextField", () => {
    it("shows its signal and follows it", () => {
        const { container } = show(<TextField field="characterName" class="long" />, { path: "characterInfo" });
        const input = container.querySelector("input")!;
        expect(input.value).toBe("Kharn");
        expect(input.dataset.id).toBe("characterName");
        expect(input.className).toBe("long");

        sig("characterInfo.characterName").value = "Abaddon";
        expect(input.value).toBe("Abaddon");
    });

    it("sends an edit through the actions", () => {
        const actions = recordingActions();
        const { container } = show(<TextField field="characterName" />, { path: "characterInfo", actions });
        const input = container.querySelector("input")!;
        input.value = "typed";
        input.dispatchEvent(new Event("input", { bubbles: true }));
        input.dispatchEvent(new Event("change", { bubbles: true }));
        expect(actions.scheduled).toEqual([
            [{ type: "change", path: "characterInfo.characterName", change: "typed" }, "characterInfo.characterName"],
        ]);
        expect(sig("characterInfo.characterName").value).toBe("typed");
    });

    it("is read-only when the viewer cannot edit", () => {
        const { container } = show(<TextField field="characterName" />, { path: "characterInfo", canEdit: false });
        expect(container.querySelector("input")!.readOnly).toBe(true);
    });

    it("is read-only while there is no connection", () => {
        const { container } = show(<TextField field="characterName" />, { path: "characterInfo" });
        const input = container.querySelector("input")!;
        try {
            act(() => { online.value = false; });
            expect(input.readOnly).toBe(true);
        } finally {
            act(() => { online.value = true; });
        }
        expect(input.readOnly).toBe(false);
    });

    it("is read-only once the server runs a newer bundle", () => {
        const { container } = show(<TextField field="characterName" />, { path: "characterInfo" });
        const input = container.querySelector("input")!;
        try {
            act(() => { outdated.value = true; });
            expect(input.readOnly).toBe(true);
        } finally {
            act(() => { outdated.value = false; });
        }
    });
});

describe("the data-id contract", () => {
    it("nests the data-ids of a field like its state path", () => {
        const { container } = show(
            <Scope dataId="conditions.list.items">
                <Scope dataId="c1" class="condition-item">
                    <TextField field="name" />
                    <Scope dataId="entries.items">
                        <Scope dataId="e1"><Select field="type" options={["char_bonus", "skill_bonus"]} /></Scope>
                    </Scope>
                </Scope>
            </Scope>,
        );
        const name = container.querySelector<HTMLInputElement>('[data-id="name"]')!;
        const type = container.querySelector<HTMLSelectElement>('[data-id="type"]')!;
        expect(getDataPath(name)).toBe("conditions.list.items.c1.name");
        expect(name.value).toBe("Fury");
        expect(getDataPath(type)).toBe("conditions.list.items.c1.entries.items.e1.type");
        expect(type.value).toBe("skill_bonus");
    });
});

describe("NumberField", () => {
    const numberInput = () => {
        const { container } = show(<NumberField field="stacks" />, { path: "conditions.list.items.c1" });
        return container.querySelector("input")!;
    };

    it("shows and follows its signal", () => {
        const input = numberInput();
        expect(input.type).toBe("number");
        expect(input.value).toBe("2");
        sig("conditions.list.items.c1.stacks").value = 5;
        expect(input.value).toBe("5");
    });

    it('keeps "007" that already shows the value', () => {
        const input = numberInput();
        input.value = "007";
        sig("conditions.list.items.c1.stacks").value = 7;
        expect(input.value).toBe("007");

        sig("conditions.list.items.c1.stacks").value = 3;
        expect(input.value).toBe("3");
    });

    it("reserves the full field for long numbers, including a sign or leading zeros", () => {
        const input = numberInput();
        const stacks = sig("conditions.list.items.c1.stacks");
        stacks.value = -12.5;
        expect(input.hasAttribute("data-long-number")).toBe(true);
        stacks.value = -100;
        expect(input.hasAttribute("data-long-number")).toBe(false);
        input.value = "00007";
        input.dispatchEvent(new Event("input"));
        expect(input.value).toBe("00007");
        expect(input.hasAttribute("data-long-number")).toBe(true);
        input.value = "";
        input.dispatchEvent(new Event("input"));
        expect(input.hasAttribute("data-long-number")).toBe(false);
    });

    it('keeps an unfinished "1."', () => {
        const input = numberInput();
        input.value = "1.";
        // happy-dom, like browsers, reports "1." as bad input.
        expect(input.validity.badInput).toBe(true);
        sig("conditions.list.items.c1.stacks").value = 1;
        expect(input.value).toBe("1.");
        sig("conditions.list.items.c1.stacks").value = 3;
        expect(input.value).toBe("1.");
    });

    it('does not overwrite an unfinished "-"', () => {
        const input = numberInput();
        // What a browser reports while "-" is typed.
        input.value = "";
        Object.defineProperty(input, "validity", { value: { badInput: true }, configurable: true });
        sig("conditions.list.items.c1.stacks").value = 4;
        expect(input.value).toBe("");

        Object.defineProperty(input, "validity", { value: { badInput: false }, configurable: true });
        sig("conditions.list.items.c1.stacks").value = 6;
        expect(input.value).toBe("6");
    });

    it("treats null as 0 and writes into an empty input", () => {
        const input = document.createElement("input");
        input.type = "number";
        setNumber(input, 0);
        expect(input.value).toBe("0");
        setNumber(input, null);
        expect(input.value).toBe("0");
        input.value = "";
        setNumber(input, 12);
        expect(input.value).toBe("12");
    });
});

describe("Checkbox, TextArea and Select", () => {
    it("show their signals and lock when the viewer cannot edit", () => {
        const { container } = show(
            <Scope dataId="c1">
                <Checkbox field="enabled" class="custom" />
                <Select field="nope" options={["a"]} />
            </Scope>,
            { path: "conditions.list.items", canEdit: false },
        );
        const box = container.querySelector<HTMLInputElement>('[data-id="enabled"]')!;
        expect(box.checked).toBe(true);
        expect(box.disabled).toBe(true);
        sig("conditions.list.items.c1.enabled").value = false;
        expect(box.checked).toBe(false);
        expect(container.querySelector("select")!.disabled).toBe(true);
    });

    it("a select fills its own options and keeps its value when the list changes", () => {
        const types = signal<readonly Option[]>([{ value: "char_bonus", label: "Characteristic" }, { value: "skill_bonus", label: "Skill" }]);
        const Row = ({ id }: { id: string }) => <Scope dataId={id}><Select field="type" options={types.value} /></Scope>;
        loadState({ conditions: { list: { items: { c1: { entries: { items: { e1: { type: "skill_bonus" }, e2: { type: "char_bonus" } } } } } } } });
        const { container } = show(<><Row id="e1" /><Row id="e2" /></>, { path: "conditions.list.items.c1.entries.items" });
        const select = (id: string) => container.querySelector<HTMLSelectElement>(`[data-id="${id}"] select`)!;
        const labels = (id: string) => Array.from(select(id).options, o => o.text);

        expect(labels("e1")).toEqual(["Characteristic", "Skill"]);
        expect(labels("e2")).toEqual(["Characteristic", "Skill"]);
        expect(select("e1").value).toBe("skill_bonus");
        expect(select("e2").value).toBe("char_bonus");

        act(() => { types.value = [{ value: "roll_bonus", label: "Roll" }, ...types.value]; });
        expect(labels("e1")).toEqual(["Roll", "Characteristic", "Skill"]);
        expect(select("e1").value).toBe("skill_bonus");

        sig("conditions.list.items.c1.entries.items.e1.type").value = "roll_bonus";
        expect(select("e1").value).toBe("roll_bonus");
        expect(select("e2").value).toBe("char_bonus");
    });

    it("renders select options and a textarea", () => {
        loadState({ notes: { list: { items: { n1: { description: "line\nline" } } } } });
        const { container } = show(<TextArea field="description" class="split-description" />, { path: "notes.list.items.n1" });
        expect(container.querySelector("textarea")!.value).toBe("line\nline");
    });
});

describe("RadioGroup", () => {
    it("checks the option of its signal and names the group by path", () => {
        const aim = (id: string) => (
            <Scope dataId={id}><Scope dataId="roll"><Scope dataId="aim">
                <RadioGroup field="selected" options={[{ value: "no", label: "No" }, { value: "half", label: "Half" }, { value: "full", label: "Full" }]} />
            </Scope></Scope></Scope>
        );
        const { container } = show(<>{aim("r1")}{aim("r2")}</>, { path: "rangedAttacks.list.items" });

        const radios = (id: string) => Array.from(container.querySelectorAll<HTMLInputElement>(`[data-id="${id}"] input[type=radio]`));
        expect(radios("r1").map(r => r.checked)).toEqual([false, true, false]);
        expect(radios("r2").map(r => r.checked)).toEqual([false, false, true]);
        expect(radios("r1")[0].name).toBe("rangedAttacks.list.items.r1.roll.aim.selected");
        expect(radios("r1")[0].name).not.toBe(radios("r2")[0].name);
        expect(radios("r1")[0].parentElement!.tagName).toBe("LABEL");

        sig("rangedAttacks.list.items.r1.roll.aim.selected").value = "no";
        expect(radios("r1").map(r => r.checked)).toEqual([true, false, false]);
    });
});

describe("what a field sends", () => {
    const edit = (el: HTMLInputElement | HTMLSelectElement, value: string, ...events: string[]) => {
        el.value = value;
        for (const type of events) el.dispatchEvent(new Event(type, { bubbles: true }));
    };
    const sent = (actions: ReturnType<typeof recordingActions>) => actions.scheduled.map(([msg]) => (msg as { change: unknown }).change);

    it("a number field sends numbers on input and null for an empty input", () => {
        const actions = recordingActions();
        const { container } = show(<NumberField field="stacks" />, { path: "conditions.list.items.c1", actions });
        const input = container.querySelector("input")!;
        edit(input, "12", "input", "change");
        edit(input, "-1.5", "input");
        edit(input, ".5", "input");
        edit(input, "", "input");
        expect(sent(actions)).toEqual([12, -1.5, 0.5, null]);
        expect(sig("conditions.list.items.c1.stacks").value).toBeNull();
    });

    it("a checkbox, a select and a radio button send on change only", () => {
        const actions = recordingActions();
        const { container } = show(
            <Scope dataId="c1">
                <Checkbox field="enabled" />
                <Scope dataId="entries.items"><Scope dataId="e1"><Select field="type" options={["char_bonus", "2"]} /></Scope></Scope>
            </Scope>,
            { path: "conditions.list.items", actions },
        );
        const box = container.querySelector<HTMLInputElement>('[data-id="enabled"]')!;
        box.checked = false;
        box.dispatchEvent(new Event("input", { bubbles: true }));
        box.dispatchEvent(new Event("change", { bubbles: true }));
        const select = container.querySelector("select")!;
        edit(select, "2", "input", "change");
        expect(sent(actions)).toEqual([false, "2"]);
    });

    it("a numeric select sends a number", () => {
        const actions = recordingActions();
        const { container } = show(<Select field="size" options={["0", "4"]} numeric />, { actions });
        edit(container.querySelector("select")!, "4", "change");
        expect(actions.scheduled).toEqual([[{ type: "change", path: "size", change: 4 }, "size"]]);
    });

    it("a radio button sends the value of its option", () => {
        const actions = recordingActions();
        const { container } = show(
            <RadioGroup field="selected" options={["no", "half"]} />,
            { path: "rangedAttacks.list.items.r1.roll.aim", actions },
        );
        const no = container.querySelector<HTMLInputElement>('input[value="no"]')!;
        no.checked = true;
        no.dispatchEvent(new Event("change", { bubbles: true }));
        expect(sent(actions)).toEqual(["no"]);
    });

    it("onEdit replaces sending the edit", () => {
        const actions = recordingActions();
        const edits: string[] = [];
        const { container } = show(
            <TextField field="characterName" onEdit={v => edits.push(v)} />,
            { path: "characterInfo", actions },
        );
        edit(container.querySelector("input")!, "Abaddon", "input");
        expect(edits).toEqual(["Abaddon"]);
        expect(actions.scheduled).toEqual([]);
    });
});

describe("ReadonlyField", () => {
    it("shows a computed value and cannot be focused or tabbed to", () => {
        const { container } = show(<ReadonlyField field="characterName" class="short" />, { path: "characterInfo" });
        const input = container.querySelector("input")!;
        expect(input.readOnly).toBe(true);
        expect(input.tabIndex).toBe(-1);
        expect(input.className).toBe("uneditable short");
        expect(input.value).toBe("Kharn");

        const down = new MouseEvent("mousedown", { bubbles: true, cancelable: true });
        input.dispatchEvent(down);
        expect(down.defaultPrevented).toBe(true);
    });
});

describe("Copyable", () => {
    it("copies its text and marks itself copied", async () => {
        const writeText = vi.fn(() => Promise.resolve());
        Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
        const { container } = show(<Copyable>▲</Copyable>);
        const el = container.querySelector(".copyable")!;
        el.dispatchEvent(new MouseEvent("click", { bubbles: true }));
        await Promise.resolve();
        await Promise.resolve();
        expect(writeText).toHaveBeenCalledWith("▲");
        expect(el.classList.contains("copied")).toBe(true);
    });
});
