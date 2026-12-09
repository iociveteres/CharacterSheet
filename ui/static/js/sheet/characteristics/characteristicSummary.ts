// What makes up a characteristic and a skill's difficulty, line by line, for
// their titles (components/hoverTitle.ts); the values counted as
// characteristicComputeds.ts counts them, each entry named by its condition or item.
import { ROLL_DOMAINS } from "../schema/constants";
import type { SheetSignals } from "../schema/sheet";
import { calculateSkillAdvancement, fatiguePenalty, skillRowName } from "./difficulty";
import { normalizeSkillName } from "./skillNames";
import { resolveStackExpr } from "../modifiers/entryValues";
import { signed } from "../components/format";
import { characteristicCaps } from "./caps";
import { collectEntries, type Entry, type EntryRef } from "../modifiers/entries";
import { characteristicEntries as entriesOn, characteristicOverride, unnaturalRating } from "./characteristicRules";
import { resolvePath } from "../core/sync";
import { t } from "../../i18n";

type EntryField = Exclude<keyof Entry, "type" | "domains">;
type SkillRow = SheetSignals["skillsLeft"][string];
type CustomSkill = SheetSignals["customSkills"]["list"]["items"][string];

const num = (s: { value: unknown } | undefined) => Number(s?.value) || 0;
const sourceName = ({ source }: EntryRef) => String(source.name?.value || "—");
const valueOf = ({ entry, stacks }: EntryRef, field: EntryField) => resolveStackExpr(entry[field]?.value, stacks);

/** "Rage +10" for each entry whose `field` adds something. */
export const addedLines = (refs: readonly EntryRef[], field: EntryField) =>
    refs.flatMap(ref => (valueOf(ref, field) ? [`${sourceName(ref)} ${signed(valueOf(ref, field))}`] : []));

/** What sets `field` in place of the permanent value: the highest override that fills it. */
function overrideLine(override: NonNullable<ReturnType<typeof characteristicOverride>>): string {
    return t("sheet.characteristics.summary.sets", { source: sourceName(override.source), value: override.value });
}

/** The rolls a roll bonus of a mode counts in, as "only Ranged, Psy". */
function domainsOf({ entry }: EntryRef): string {
    const mode = entry.domainMode?.value;
    const domains = ROLL_DOMAINS.filter(d => entry.domains?.[d.value]?.value).map(d => d.label);
    if (!mode || !domains.length) return "";
    const params = { domains: domains.join(", ") };
    return `, ${mode === "only" ? t("sheet.characteristics.summary.onlyOn", params) : t("sheet.characteristics.summary.notOn", params)}`;
}

/**
 * What the tests on `key` add to its value: fatigue and the roll bonuses; an
 * ordinary test, as of a skill, counts no bonus "only" for some rolls.
 */
function testLines(state: SheetSignals, key: string, ordinary: boolean): string[] {
    const fatigue = fatiguePenalty(state, key);
    const rolls = entriesOn(state, "roll_bonus", key)
        .filter(ref => valueOf(ref, "rollBonus") && !(ordinary && ref.entry.domainMode?.value === "only"));
    return [
        ...(fatigue ? [`${t("sheet.terms.stat.fatigue")} ${signed(-fatigue)}`] : []),
        ...rolls.map(ref => `${sourceName(ref)} ${signed(valueOf(ref, "rollBonus"))}${domainsOf(ref)}`),
    ];
}

/** The characteristic `key`: its permanent value or override, the bonuses and caps, then what its tests add. */
export function characteristicSummary(state: SheetSignals, key: string): string[] {
    const char = state.characteristics?.[key];
    if (!char) return [];
    const tests = testLines(state, key, false);
    const override = characteristicOverride(entriesOn(state, "char_override", key), "overrideValue");
    return [
        `${key} ${char.calculatedValue.value}`,
        override ? overrideLine(override) : t("sheet.characteristics.summary.permanent", { value: num(char.value) }),
        ...addedLines(entriesOn(state, "char_bonus", key), "bonus"),
        ...characteristicCaps(state, key).map(cap => `${t("sheet.characteristics.summary.atMost", { source: sourceName(cap.ref), total: cap.total })}${cap.raises.length
            ? ` (${[cap.base, ...cap.raises.map(r => `${signed(r.value)} ${r.source}`)].join(" ")})`
            : ""}`),
        ...(tests.length ? [t("sheet.characteristics.summary.testsAt", { value: char.valueForRolls.value }), ...tests] : []),
    ];
}

/** The unnatural characteristic `key` and the successes it adds. */
export function unnaturalSummary(state: SheetSignals, key: string): string[] {
    const char = state.characteristics?.[key];
    if (!char) return [];
    const successes = num(char.bonusSuccesses);
    const { total, override, base, bonuses } = unnaturalRating(state, key);
    return [
        t("sheet.characteristics.summary.unnatural", { key, value: total })
            + (successes ? `: ${t("sheet.characteristics.summary.successes", { count: successes, signed: signed(successes) })}` : ""),
        override ? overrideLine(override) : base?.source
            ? `${sourceName(base.source)} (${base.value})`
            : t("sheet.characteristics.summary.permanent", { value: base?.value ?? 0 }),
        ...bonuses.flatMap(({ source, value }) => source && value ? [`${sourceName(source)} ${signed(value)}`] : []),
    ];
}

/** The difficulty of the skill row or custom skill at `rowPath`, as skillDifficulty counts it. */
export function skillSummary(state: SheetSignals, rowPath: string): string[] {
    const skill = resolvePath(state, rowPath) as SkillRow | CustomSkill | undefined;
    if (!skill) return [];
    const name = rowPath.startsWith("customSkills.") ? skill.name?.value : skillRowName(skill as SkillRow, rowPath.slice(rowPath.lastIndexOf(".") + 1));
    const charKey = skill.characteristic?.value || "WS";
    const char = state.characteristics?.[charKey];
    const value = num(char?.valueForRolls);
    const advances = (["plus0", "plus10", "plus20", "plus30"] as const).filter(k => skill[k]?.value).length;
    const skillName = normalizeSkillName(name);
    const bonuses = skillName ? collectEntries(state, "skill_bonus", e => normalizeSkillName(e.name?.value) === skillName) : [];
    return [
        `${t("common.difficulty")} ${num(skill.difficulty)}`,
        `${charKey} ${num(char?.calculatedValue)}`,
        ...testLines(state, charKey, true),
        // calculateTestDifficulty counts no more than 100.
        ...(value > 100 ? [t("sheet.characteristics.summary.counts100", { value })] : []),
        advances
            ? t("sheet.characteristics.summary.advances", { value: signed(calculateSkillAdvancement(advances)) })
            : t("sheet.characteristics.summary.untrained", { value: signed(calculateSkillAdvancement(advances)) }),
        ...(num(skill.miscBonus) ? [t("sheet.characteristics.summary.misc", { value: signed(num(skill.miscBonus)) })] : []),
        ...addedLines(bonuses, "skillBonus"),
    ];
}
