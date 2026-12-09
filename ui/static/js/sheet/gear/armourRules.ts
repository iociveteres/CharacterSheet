// The armour of the body parts: what gear, shields and entries add to each,
// the totals and the wounds. Only the Armour block shows it, so the block
// builds these computeds when it mounts; a total and the breakdown under it
// come from the same ones.
import { computed, type ReadonlySignal, type Signal } from "@preact/signals-core";
import { t } from "../../i18n";
import { BODY_PARTS, type BodyPartKey } from "../schema/constants";
import type { SheetSignals } from "../schema/sheet";
import { resolveStackExpr } from "../modifiers/entryValues";
import { parseTraitRating, resolveTraitRatings } from "../modifiers/traitRatings";
import { signed } from "../components/format";
import { characteristicBonus } from "../characteristics/characteristicRules";
import { collectEntries, sumEntryField } from "../modifiers/entries";
import { isBroken, materialOf } from "./materialRules";
import type { GearItem } from "../schema/sheet";
import { armourQualityAp, qualityName, shieldQualityAp } from "./quality";

/**
 * Parse defenseSectors string like "T+A1+L1+(A2+L2+H)"
 * Returns which body part IDs receive AP, split by always vs defensive-only.
 */
export function parseDefenseSectors(str: string | null | undefined, arm: string): { alwaysParts: Set<string>; defensiveParts: Set<string> } {
    const sameArm = arm === 'left' ? 'leftArm' : 'rightArm';
    const sameLeg = arm === 'left' ? 'leftLeg' : 'rightLeg';
    const otherArm = arm === 'left' ? 'rightArm' : 'leftArm';
    const otherLeg = arm === 'left' ? 'rightLeg' : 'leftLeg';

    const codeMap: { [code: string]: string } = { T: 'body', A1: sameArm, L1: sameLeg, A2: otherArm, L2: otherLeg, H: 'head' };

    const s = (str ?? '').replace(/\s/g, '');
    const alwaysParts = new Set<string>();
    const defensiveParts = new Set<string>();

    for (const match of s.matchAll(/\(([^)]+)\)/g)) {
        for (const code of match[1].split('+')) {
            const part = codeMap[code];
            if (part) defensiveParts.add(part);
        }
    }
    for (const code of s.replace(/\([^)]+\)/g, '').split('+').filter(Boolean)) {
        const part = codeMap[code];
        if (part) alwaysParts.add(part);
    }

    return { alwaysParts, defensiveParts };
}

type GearArmour = GearItem["armour"];
type MeleeAttack = SheetSignals["meleeAttacks"]["list"]["items"][string];

const num = (s: { value: unknown } | undefined) => Number(s?.value) || 0;
const nameOf = (item: { name: Signal<string> }) => String(item.name?.value || "—");

// The field of a gear item's armour that covers each body part.
const GEAR_FIELD: { readonly [P in BodyPartKey]: GearLocation } = {
    head: "head", body: "torso", leftArm: "arms", rightArm: "arms", leftLeg: "legs", rightLeg: "legs",
};

/** The AP typed in a location of a gear item's armour; null when it does not cover it ("-" or empty). */
function ownAp(armour: GearArmour | undefined, location: GearLocation, kind: "ap" | "superAp"): number | null {
    const raw = armour?.[kind]?.[location]?.value;
    if (raw === undefined || raw === null || raw === "-" || raw === "") return null;
    const n = parseInt(String(raw), 10);
    return Number.isNaN(n) ? null : n;
}

export type GearLocation = keyof GearArmour["ap"];

export interface GearApTotal {
    own: number;
    total: number;
    /** The material or Broken changes it, even when the total comes out as the own value. */
    modified: boolean;
    /** How the total is made up, for its title. */
    lines: string[];
}

/**
 * The AP of a gear item's armour on `location`: its own plus its material's
 * and +1 of Best.Q, halved (rounded down) while it is broken, never below 0. Super armour is
 * only its own. Null when the item does not cover the location.
 */
export function gearApTotal(item: GearItem, location: GearLocation, kind: "ap" | "superAp" = "ap"): GearApTotal | null {
    const own = ownAp(item.armour, location, kind);
    if (own === null) return null;
    const lines = [`${own} ${String(item.name?.value || t("sheet.gear.own"))}`];
    if (kind === "superAp") return { own, total: own, modified: false, lines };
    let total = own;
    const material = materialOf(item);
    if (material?.ap) {
        total += material.ap;
        lines.push(`${signed(material.ap)} ${material.name}`);
    }
    const quality = armourQualityAp(item);
    if (quality) {
        total += quality;
        lines.push(`${signed(quality)} ${qualityName("Best")}`);
    }
    if (isBroken(item)) {
        total = Math.floor(total / 2);
        lines.push(`÷ 2 ${t("sheet.termsPf.gear.broken")}`);
    }
    total = Math.max(0, total);
    const modified = lines.length > 1;
    lines.push(`= ${total}`);
    return { own, total, modified, lines };
}

/** The AP of a gear item's armour on the part; null when it does not cover it. */
const gearAp = (item: GearItem, part: BodyPartKey, kind: "ap" | "superAp") => gearApTotal(item, GEAR_FIELD[part], kind)?.total ?? null;

/**
 * The AP the shield of the melee attack at `attackPath` gives the part, with
 * +1 of a Best.Q linked item; null unless it is an equipped shield covering
 * it. Its zones in brackets cover only in the Defensive stance.
 */
function shieldAp(state: SheetSignals, attackPath: string, attack: MeleeAttack, part: BodyPartKey, defensive: boolean): number | null {
    const shield = attack.shield;
    if (attack.group?.value !== "primary (shield)" || !shield?.equipped?.value) return null;
    const { alwaysParts, defensiveParts } = parseDefenseSectors(shield.defenseSectors?.value, shield.arm?.value ?? "left");
    if (alwaysParts.has(part) || (defensive && defensiveParts.has(part))) return num(shield.ap) + (shieldQualityAp(state, attackPath)?.add ?? 0);
    return null;
}

export type ApSource = { name: string | null; apType: string; ap: number };

const AP_CATEGORIES = [
    { apType: "daemonic", field: "daemonicValue", stacks: false },
    { apType: "natural", field: "naturalArmourValue", stacks: false },
    { apType: "machine", field: "machineValue", stacks: false },
    { apType: "other", field: "otherArmourValue", stacks: true },
] as const;

type ApCategory = (typeof AP_CATEGORIES)[number];
type CategoryAp = { ap: number; sources: ApSource[] };

function categoryAp(state: SheetSignals, { apType, field, stacks }: ApCategory): CategoryAp {
    const manual: ApSource = { name: null, apType, ap: num(state.armour?.[field]) };
    const entries: ApSource[] = collectEntries(state, "bonus_ap")
        .filter(({ entry }) => (entry.apType?.value || "natural") === apType)
        .map(({ entry, stacks: n, source }) => ({ name: nameOf(source), apType, ap: resolveStackExpr(entry.apValue?.value, n) }));
    if (stacks) {
        return {
            ap: entries.reduce((sum, s) => sum + s.ap, manual.ap),
            sources: [...entries, manual].filter(s => s.ap),
        };
    }
    const ratings = collectEntries(state, "armour_trait_rating")
        .filter(({ entry }) => entry.apType?.value === apType)
        .flatMap(({ entry, stacks, source }) => parseTraitRating<string | null>(entry.apValue?.value, stacks, nameOf(source)) ?? []);
    const bases = [manual, ...entries].map(s => ({ source: s.name, rating: s.ap }));
    const result = resolveTraitRatings([...bases, ...ratings]);
    return {
        ap: result.total,
        sources: [...(result.base ? [result.base] : []), ...result.bonuses]
            .filter(({ value }) => value !== 0)
            .map(({ source, value }) => ({ name: source, apType, ap: value })),
    };
}

export type GearPiece = { name: string; ap: number | null; superAp: number | null };
export type Shield = { name: string; ap: number };

function bodyPartComputeds(state: SheetSignals, part: BodyPartKey, toughnessBase: ReadonlySignal<number>, categoriesAp: ReadonlySignal<number>, daemonic: ReadonlySignal<number>) {
    const own = () => state.armour?.[part];
    const pieces = computed((): GearPiece[] => {
        return Object.values(state.gear?.list?.items ?? {})
            .filter(item => item.gearType?.value === "armour" && item.equipped?.value)
            .map(item => ({ name: nameOf(item), ap: gearAp(item, part, "ap"), superAp: gearAp(item, part, "superAp") }))
            .filter(p => p.ap !== null || p.superAp !== null);
    });
    const shields = computed((): Shield[] => {
        const defensive = state.meleeAttacks?.stance?.value === "defensive";
        return Object.entries(state.meleeAttacks?.list?.items ?? {})
            .map(([id, attack]) => ({ name: nameOf(attack), ap: shieldAp(state, `meleeAttacks.list.items.${id}`, attack, part, defensive) }))
            .filter((s): s is Shield => s.ap !== null);
    });
    // Worn armour gear replaces the part's own armour and super armour; the best piece counts.
    const best = (kind: "ap" | "superAp") => {
        const values = pieces.value.map(p => p[kind]).filter((n): n is number => n !== null);
        return values.length ? Math.max(...values) : null;
    };
    const gearArmour = computed(() => best("ap"));
    const sum = computed(() => (gearArmour.value ?? num(own()?.armourValue)) + num(own()?.extra1Value) + num(own()?.extra2Value));

    return {
        pieces,
        shields,
        gearArmour,
        sum,
        total: computed(() => sum.value + shields.value.reduce((t, s) => t + s.ap, 0) + toughnessBase.value + categoriesAp.value),
        toughnessSuper: computed(() => toughnessBase.value + daemonic.value),
        superArmourSub: computed(() => best("superAp") ?? num(own()?.superArmour)),
    };
}

export type BodyPartComputeds = ReturnType<typeof bodyPartComputeds>;

/** The wounds left of the maximum and of the ablative wounds, which a hit takes first. */
export function woundsLeft(max: number, ablative: number, taken: number): { left: number; ablativeLeft: number } {
    return { left: max - Math.max(0, taken - ablative), ablativeLeft: Math.min(ablative, Math.max(0, ablative - taken)) };
}

export type ArmourComputeds = ReturnType<typeof armourComputeds>;

/** The armour computeds of the sheet. */
export function armourComputeds(state: SheetSignals) {
    const toughnessBase = computed(() => {
        return characteristicBonus(state, "T");
    });
    const categories = Object.fromEntries(AP_CATEGORIES.map(c => [c.apType, computed(() => categoryAp(state, c))])) as
        { [T in ApCategory["apType"]]: ReadonlySignal<CategoryAp> };
    const bodyArmour = computed(() => categories.natural.value.ap >= categories.machine.value.ap
        ? categories.natural.value
        : categories.machine.value);
    const daemonic = computed(() => categories.daemonic.value.ap);
    const categoriesAp = computed(() => bodyArmour.value.ap + categories.other.value.ap + daemonic.value);
    const ablativeWounds = computed(() => sumEntryField(state, "ablative_wounds", "ablativeWounds"));

    return {
        toughnessBase,
        natural: categories.natural,
        machine: categories.machine,
        daemonic: categories.daemonic,
        misc: computed(() => [...categories.daemonic.value.sources, ...bodyArmour.value.sources, ...categories.other.value.sources]),
        ablativeWounds,
        woundsRemaining: computed(() => num(state.armour?.woundsMax) + ablativeWounds.value - num(state.armour?.woundsCur)),
        parts: Object.fromEntries(BODY_PARTS.map(({ key }) => [key, bodyPartComputeds(state, key, toughnessBase, categoriesAp, daemonic)])) as
            { [P in BodyPartKey]: BodyPartComputeds },
    };
}
