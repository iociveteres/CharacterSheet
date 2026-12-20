// The stat block of the encounter window and the bestiary (_prd/gm_mode,
// stages 2 and 6): the sheet short, for a fight. It reuses the rolls of the
// blocks, which work on a read-only sheet too, as in the full sheet, and
// edits the fields of a fight in place: ammo, whether a shield is equipped
// and defensive, conditions, trackers, fatigue, cognition and energy; it adds
// conditions too.
// It keeps no UI state of the sheet: collapsing an item here would collapse
// it in the sheet.
import type { ComponentChildren, RefObject } from "preact";
import { MACE_PROFILE } from "../weapons/gripRules";
import { gripProperties, heldGrip } from "../weapons/melee";
import { stanceOf, stanceTitle } from "../weapons/stanceRules";
import { useLayoutEffect, useMemo, useRef } from "preact/hooks";
import { nanoid } from "nanoid";
import { signal } from "@preact/signals";
import { AutocompleteDropdown, useAutocompleteInput } from "../components/AutocompleteField";
import { nameOption } from "../components/autocompleteOptions";
import { columnsFromLayout, createAtEnd } from "../core/columns";
import { useSheet, type AutocompleteResult } from "../components/context";
import { useDropdown } from "../components/Dropdown";
import { hoverTitle } from "../components/hoverTitle";
import { Checkbox, NumberField, Select } from "../components/fields";
import { Scope } from "../components/Scope";
import { useItemIds } from "../components/useItemIds";
import { conditionFactory } from "../conditions/conditionFactory";
import {
    MELEE_PROFILES, MELEE_ROLL_COLUMNS, MELEE_STANCES, RANGED_ROLL_COLUMNS,
    SHIELD_ARMS, optionLabel, optionValue, type SkillRow,
} from "../schema/constants";
import { armourComputeds, woundsLeft, type ArmourComputeds } from "../gear/armourRules";
import { gridSpecOf } from "../core/fromJson";
import { schemaOf } from "../core/state";
import { powerPR } from "../magic/powerDamage";
import { profileRollLabel } from "../weapons/weaponDamage";
import { code, label as rollLabelOf, NAME, SPACE, type Label, type Part } from "../rollLabel";
import { statAt } from "../rolls/damage";
import { characteristicSummary, unnaturalSummary } from "../characteristics/characteristicSummary";
import { movementSummary } from "../combat/movementSummary";
import { armourTotalSummary, superArmourSummary, toughnessSummary } from "../gear/armourSummary";
import { conditionSummary } from "../conditions/conditionSummary";
import { idsInOrder } from "../core/gridOrder";
import { MOVE_COLUMNS, modeName } from "../combat/movement";
import { isArts, psychicPowers, sheetPushes } from "../magic/psychic";
import { fatigueThreshold } from "../rolls/resourceStat";
import { peekAt, numberAt, textAt, valueAt } from "../core/sync";
import {
    costText, processCost, resourceStat, techPowers, technoRule, type ResourceKey,
} from "../tech/tech";
import type { SheetSignals } from "../schema/sheet";
import { BODY_ROWS } from "../gear/Armour";
import { AttackRoll } from "../weapons/Attacks";
import { ClipField } from "../weapons/Clip";
import { rollCharacteristic } from "../characteristics/Characteristics";
import { PhenomenaRoll } from "../magic/Phenomena";
import { PsychicRoll, psychicDamageLabel } from "../magic/Powers";
import { CompensationRoll, TechRoll, techDamageLabel } from "../tech/TechnoArcana";
import { ArtsChip } from "../magic/Arts";
import { ArtsRoll } from "../magic/ArtsRoll";
import { showsPR } from "../magic/artsRules";
import { ProcessPill } from "../tech/Processes";
import { CurrentResource } from "../rolls/ResourceField";
import { modTitle, type FieldOwner } from "../rolls/ModdedField";
import { POWER_FIELD } from "../magic/Powers";
import { TECH_FIELD } from "../tech/techDamage";
import { WEAPON_FIELD } from "../weapons/weaponDamage";
import { DamageLabel } from "../rolls/rollParts";
import { Difficulty } from "../characteristics/skillParts";
import { SustainedList } from "../magic/Sustain";
import { t } from "../../i18n";

const PROFILE_LABELS = new Map(MELEE_PROFILES.map(o => [optionValue(o), optionLabel(o)]));

// The ids of the sections the viewer collapsed: the viewer's own, for every
// stat block, not the sheet's UI state, which the stat block keeps none of.
const COLLAPSED_KEY = "statblock_collapsed";

function readCollapsed(): string[] {
    try {
        const stored: unknown = JSON.parse(localStorage.getItem(COLLAPSED_KEY) ?? "[]");
        return Array.isArray(stored) ? stored.filter(t => typeof t === "string") : [];
    } catch {
        return [];
    }
}

const collapsedSections = signal<readonly string[]>(readCollapsed());

function toggleSection(id: string): void {
    const now = collapsedSections.peek();
    collapsedSections.value = now.includes(id) ? now.filter(s => s !== id) : [...now, id];
    try {
        localStorage.setItem(COLLAPSED_KEY, JSON.stringify(collapsedSections.value));
    } catch {
        // storage can be unavailable
    }
}

/**
 * A section of the block, collapsed by the button beside its title;
 * `buttons` sit at the right end of the title, where the content below never
 * moves them, and stay when it is collapsed. `id` names it in the viewer's
 * storage: the English title, which the storage held before the titles were
 * translated, so that a change of language keeps what is collapsed.
 */
function Section({ id, title, buttons, children }: {
    id: string; title: string; buttons?: preact.ComponentChildren; children: preact.ComponentChildren;
}) {
    const collapsed = collapsedSections.value.includes(id);
    return (
        <section class={collapsed ? "stat-section collapsed" : "stat-section"}>
            <div class="stat-section-title">
                <h4>{title}</h4>
                <button type="button" class="stat-section-toggle" aria-expanded={!collapsed}
                    title={collapsed ? t("sheet.statblock.expand") : t("sheet.statblock.collapse")}
                    aria-label={collapsed ? t("sheet.statblock.expandSection", { section: title }) : t("sheet.statblock.collapseSection", { section: title })}
                    onClick={() => toggleSection(id)} />
                {buttons}
            </div>
            {!collapsed && children}
        </section>
    );
}

/** The characteristics; the whole cell of one rolls its test. */
function StatCharacteristics() {
    const sheet = useSheet();
    const unnatural = (key: string) => Number(valueAt(sheet.state, `characteristics.${key}.calculatedUnnatural`)) || 0;
    return (
        <Scope dataId="characteristics" class="stat-characteristics">
            {sheet.stats.characteristics.map(({ key, label }) => (
                <Scope key={key} dataId={key} {...(sheet.preview
                    ? { class: "stat-characteristic", ...hoverTitle(() => characteristicSummary(sheet.state, key)) }
                    : {
                        class: "stat-characteristic rollable", onClick: () => rollCharacteristic(sheet, key),
                        ...hoverTitle(() => [t("sheet.statblock.testCharacteristic", { name: label }), ...characteristicSummary(sheet.state, key)]),
                    })}>
                    <label>{key}</label>
                    <span class="stat-characteristic-value">
                        <span data-id="calculatedValue">{textAt(sheet.state, `characteristics.${key}.calculatedValue`)}</span>
                        {unnatural(key) > 0 && (
                            <span data-id="calculatedUnnatural" class="stat-unnatural" {...hoverTitle(() => unnaturalSummary(sheet.state, key))}>{unnatural(key)}</span>
                        )}
                    </span>
                </Scope>
            ))}
        </Scope>
    );
}

/** The figure of the Armour block, small and read-only: each part's total with its toughness bonus and super armour. */
function StatArmour({ armour }: { armour: ArmourComputeds }) {
    const { state } = useSheet();
    return (
        <Scope dataId="armour" class="stat-armour">
            <div class="stat-armour-mask" />
            {BODY_ROWS.map((row, i) => (
                <div key={i} class="stat-armour-row">
                    {row.map(({ key, label, hits }) => {
                        const part = armour.parts[key];
                        return (
                            // The marks' own titles cover the part's where they are.
                            <span key={key} data-id={key} class="stat-armour-part" {...hoverTitle(() => armourTotalSummary(state, armour, key))}>
                                <span>{label}</span>
                                <span class="stat-armour-total">
                                    <b data-id="total">{part.total.value}</b>
                                    <span class="stat-armour-marks">
                                        <span data-id="toughnessSuper" {...hoverTitle(() => toughnessSummary(state, armour))}>{part.toughnessSuper.value}</span>
                                        <span data-id="superArmourSub" {...hoverTitle(() => superArmourSummary(armour, key))}>{part.superArmourSub.value}</span>
                                    </span>
                                </span>
                                <span class="stat-armour-hits">({hits})</span>
                            </span>
                        );
                    })}
                </div>
            ))}
        </Scope>
    );
}

/** The wounds left of the maximum, and under them the ablative wounds left, which a hit takes first. */
function StatWounds({ armour }: { armour: ArmourComputeds }) {
    const { state } = useSheet();
    const max = numberAt(state, "armour.woundsMax");
    const ablative = armour.ablativeWounds.value;
    const { left, ablativeLeft } = woundsLeft(max, ablative, numberAt(state, "armour.woundsCur"));
    return (
        <Scope dataId="armour" class="stat-wounds">
            <div><b data-id="woundsRemaining">{left}</b>{" / "}<span data-id="woundsMax">{max}</span></div>
            {/* Its line is kept empty without them, so that nothing moves when they come. */}
            <div class="stat-ablative">
                {ablative > 0 && (
                    <span data-id="ablativeWounds" title={t("sheet.statblock.ablativeTitle", { left: ablativeLeft, total: ablative })}>{t("sheet.statblock.ablative", { count: ablativeLeft })}</span>
                )}
            </div>
        </Scope>
    );
}

function StatFatigue() {
    const { state } = useSheet();
    return (
        <Scope dataId="fatigue" class="stat-fatigue">
            <NumberField field="fatigueCur" class="short" />
            {" / "}<span data-id="threshold">{fatigueThreshold(state).total}</span>
        </Scope>
    );
}

/** The armour, with the wounds, fatigue and movement beside it. */
function StatDefence() {
    const { state } = useSheet();
    const armour = useMemo(() => armourComputeds(state), [state]);
    return (
        <Section id="Armour" title={t("sheet.terms.block.armour")}>
            <div class="stat-defence">
                <StatArmour armour={armour} />
                <div class="stat-defence-side">
                    <div class="stat-pools">
                        <div class="stat-pool">
                            <h4>{t("sheet.terms.stat.wounds")}</h4>
                            <StatWounds armour={armour} />
                        </div>
                        <div class="stat-pool">
                            <h4>{t("sheet.terms.stat.fatigue")}</h4>
                            <StatFatigue />
                        </div>
                    </div>
                    <h4>{t("sheet.terms.stat.movement")}</h4>
                    <StatMovement />
                </div>
            </div>
        </Section>
    );
}

const MODES = "movement.modes.items";

/** A row per movement mode, with its name: "Land 4 8 12 24". */
function StatMovement() {
    const { state } = useSheet();
    useItemIds(MODES);
    const ids = idsInOrder(state, MODES);
    return (
        <Scope as="table" dataId="movement" class="stat-movement">
            <thead>
                <tr>
                    <th />
                    {MOVE_COLUMNS.map(c => <th key={c.key}>{c.label}</th>)}
                </tr>
            </thead>
            <tbody>
                {ids.map(id => (
                    <Scope as="tr" key={id} dataId={`modes.items.${id}`}>
                        <th class="stat-movement-name" data-id="name">{modeName(state, `${MODES}.${id}`)}</th>
                        {MOVE_COLUMNS.map(c => (
                            <td key={c.key} data-id={c.key} {...hoverTitle(() => movementSummary(state, `${MODES}.${id}`, c))}>
                                {textAt(state, `${MODES}.${id}.${c.key}`)}
                            </td>
                        ))}
                    </Scope>
                ))}
            </tbody>
        </Scope>
    );
}

/** A skill: its name, cut short with the whole on hover, and difficulty, which rolls the test labelled `label`. */
function StatSkill({ rowPath, name, label }: { rowPath: string; name: string; label: Label }) {
    return (
        <>
            <span class="stat-skill-name" title={name}>{name}</span>
            <Difficulty rowPath={rowPath} label={() => label} />
        </>
    );
}

/**
 * The label of a test of the skill `row`: a sub-skill with its group, as
 * "Navigate (Surface)"; a row of the right column by the name typed, or its group.
 */
export function statSkillLabel(state: SheetSignals, table: string, row: SkillRow, editableName: boolean, kind: string): Label {
    const group = row.groupLabel ? code(SPACE.skillGroup, row.key) : null;
    if (editableName) return rollLabelOf(textAt(state, `${table}.${row.key}.name`) || group || "", { k: kind });
    return group ? rollLabelOf(group, { t: [code(SPACE.skill, row.key)], k: kind }) : rollLabelOf(code(SPACE.skill, row.key), { k: kind });
}

const trained = (state: SheetSignals, table: string, rows: readonly SkillRow[]) => rows.filter(row => valueAt(state, `${table}.${row.key}.plus0`));

/** The trained skills of a table: plus0 and above. */
function TrainedSkills({ table, rows, editableName }: { table: string; rows: readonly SkillRow[]; editableName: boolean }) {
    const { state, kindName } = useSheet();
    return (
        <Scope dataId={table} class="stat-skill-table">
            {trained(state, table, rows).map(row => {
                const rowPath = `${table}.${row.key}`;
                // A row of the right column never named shows its group, as "Trade".
                const name = editableName ? textAt(state, `${rowPath}.name`) || row.groupLabel || "" : row.groupLabel ? `${row.groupLabel} (${row.label})` : row.label;
                return <Scope key={row.key} dataId={row.key} class="stat-skill"><StatSkill rowPath={rowPath} name={name} label={statSkillLabel(state, table, row, editableName, kindName)} /></Scope>;
            })}
        </Scope>
    );
}

function StatSkills() {
    const { state, stats } = useSheet();
    const grid = "customSkills.list.items";
    const custom = idsInOrder(state, grid).filter(id => textAt(state, `${grid}.${id}.name`) && valueAt(state, `${grid}.${id}.plus0`));
    if (!custom.length && !trained(state, "skillsLeft", stats.skillsLeft).length && !trained(state, "skillsRight", stats.skillsRight).length) return null;
    return (
        <Section id="Skills" title={t("sheet.terms.block.skills")}>
            <div class="stat-skills">
                <TrainedSkills table="skillsLeft" rows={stats.skillsLeft} editableName={false} />
                <TrainedSkills table="skillsRight" rows={stats.skillsRight} editableName />
                <Scope dataId={grid} class="stat-skill-table">
                    {custom.map(id => (
                        <Scope key={id} dataId={id} class="stat-skill">
                            <StatSkill rowPath={`${grid}.${id}`} name={textAt(state, `${grid}.${id}.name`)} label={{ n: textAt(state, `${grid}.${id}.name`) }} />
                        </Scope>
                    ))}
                </Scope>
            </div>
        </Section>
    );
}

/**
 * Damage, pen and type of the attack, melee profile or power at `itemPath`;
 * the damage label rolls the damage.
 */
function DamageLine({ owner, itemPath, label }: { owner: FieldOwner; itemPath: string; label: () => Label }) {
    const { state } = useSheet();
    const damage = statAt(state, owner.damage, itemPath, "damage").text;
    const pen = statAt(state, owner.damage, itemPath, "pen").text;
    return (
        <span class="stat-damage">
            <DamageLabel owner={owner.damage} itemPath={itemPath} label={label}>{t("sheet.termsArms.weaponField.dmg")}</DamageLabel>
            {" "}<b data-id="damage" {...hoverTitle(() => modTitle(state, owner, itemPath, "damage"))}>{damage || "—"}</b>
            {" "}{textAt(state, `${itemPath}.damageType`)}
            {pen && <> · {t("sheet.termsArms.weaponField.pen.short")} <b data-id="pen" {...hoverTitle(() => modTitle(state, owner, itemPath, "pen"))}>{pen}</b></>}
        </span>
    );
}

// The widths of the attack roll dropdowns in the sheet, more than the column of the stat block has;
// the other dropdowns are as wide as their content.
const ATTACK_DROPDOWN_WIDTHS = [[".stat-ranged", 870], [".stat-melee", 985]] as const;
const DROPDOWN_MARGIN = 8;

/**
 * Places an open dropdown under the element that holds it, or over it
 * without room below, its right edge at that element's: wider than the
 * block, it goes over the columns on the left.
 */
function placeDropdown(menu: HTMLElement): void {
    const at = menu.parentElement!.getBoundingClientRect();
    const room = innerWidth - 2 * DROPDOWN_MARGIN;
    const fixed = ATTACK_DROPDOWN_WIDTHS.find(([selector]) => menu.closest(selector))?.[1];
    // Measured at the left edge: placed further right, a dropdown without a width would shrink to the room left.
    if (fixed === undefined) Object.assign(menu.style, { left: "0px", width: "" });
    const width = Math.min(fixed ?? menu.offsetWidth, room);
    const below = at.bottom + 4;
    const top = below + menu.offsetHeight <= innerHeight - DROPDOWN_MARGIN
        ? below
        : Math.max(DROPDOWN_MARGIN, at.top - 4 - menu.offsetHeight);
    Object.assign(menu.style, {
        top: `${top}px`, left: `${Math.max(DROPDOWN_MARGIN, at.right - width)}px`,
        width: fixed === undefined ? "" : `${width}px`, maxWidth: `${room}px`,
    });
}

/**
 * Places the open dropdowns of the block: they are fixed, as the column
 * scrolls and would clip them. Some open in components of the sheet that keep
 * their state, as the phenomena, so a change of the block's elements or
 * classes tells when one opens.
 */
function usePlacedDropdowns(block: RefObject<HTMLElement>): void {
    useLayoutEffect(() => {
        const root = block.current!;
        const place = () => root.querySelectorAll<HTMLElement>(".roll-dropdown.visible").forEach(placeDropdown);
        const observer = new MutationObserver(place);
        observer.observe(root, { subtree: true, childList: true, attributes: true, attributeFilter: ["class"] });
        // A scroll of the column moves the anchors; scroll does not bubble, so it is caught on the way down.
        document.addEventListener("scroll", place, true);
        addEventListener("resize", place);
        return () => {
            observer.disconnect();
            document.removeEventListener("scroll", place, true);
            removeEventListener("resize", place);
        };
    }, []);
}

interface AttackProps {
    itemId: string;
    grid: string;
    domain: "ranged" | "melee";
}

/** The attack's name, which opens the roll dropdown of the sheet over the block when the attack has a roll. */
function StatAttack({ itemId, grid, domain }: AttackProps) {
    const { state, preview } = useSheet();
    const path = `${grid}.${itemId}`;
    const ref = useRef<HTMLDivElement>(null);
    const dropdown = useDropdown(ref);
    const name = textAt(state, `${path}.name`) || (domain === "ranged" ? t("sheet.weapons.rangedAttack") : t("sheet.weapons.meleeAttack"));
    const rollName: Part = textAt(state, `${path}.name`) || code(SPACE.name, domain === "ranged" ? NAME.rangedAttack : NAME.meleeAttack);
    const rollable = !preview && valueAt(state, `${path}.roll.testOption`) !== undefined;
    const special = textAt(state, `${path}.special`);
    const shield = domain === "melee" && valueAt(state, `${path}.group`) === "primary (shield)";

    return (
        <Scope dataId={itemId} class={`stat-attack stat-${domain}`} elRef={ref}>
            <div class="stat-attack-name">
                {rollable
                    ? <label class={dropdown.open ? "rollable active" : "rollable"} onClick={dropdown.toggle}>{name}</label>
                    : <span>{name}</span>}
                {rollable && (domain === "ranged"
                    ? <AttackRoll path={path} open={dropdown.open} close={dropdown.close} columns={RANGED_ROLL_COLUMNS} block="rangedAttacks" />
                    : <AttackRoll path={path} open={dropdown.open} close={dropdown.close} columns={MELEE_ROLL_COLUMNS} block="meleeAttacks" class="melee" />)}
            </div>
            {shield && <StatShield path={path} />}
            {domain === "ranged" ? (
                <>
                    <div class="stat-line">
                        <DamageLine owner={WEAPON_FIELD} itemPath={path} label={() => rollLabelOf(rollName)} />
                        {special && <span class="stat-special">{special}</span>}
                    </div>
                    <div class="stat-line">
                        <span>{t("sheet.termsArms.weaponField.rof.short")} {textAt(state, `${path}.rofSingle`) || "—"}/{textAt(state, `${path}.rofShort`) || "—"}/{textAt(state, `${path}.rofLong`) || "—"}</span>
                        <span class="stat-clip">{t("sheet.termsArms.weaponField.clip.short")} <ClipField /> / {textAt(state, `${path}.clipMax`)}</span>
                    </div>
                </>
            ) : <MeleeProfiles path={path} name={rollName} />}
        </Scope>
    );
}

/**
 * The shield of the melee attack at `path`: its AP, the arm that holds it and
 * whether it is equipped, which the gamemaster switches in a fight.
 */
function StatShield({ path }: { path: string }) {
    const { state } = useSheet();
    return (
        <Scope dataId="shield" class="stat-line stat-shield">
            <span>{t("sheet.statblock.shieldAp")} <b data-id="ap">{textAt(state, `${path}.shield.ap`) || "0"}</b></span>
            <label>{t("sheet.termsArms.shieldField.arm")} <Select field="arm" options={SHIELD_ARMS} /></label>
            <label>{t("sheet.gear.equipped")} <Checkbox field="equipped" class="custom" /></label>
        </Scope>
    );
}

/** A line for each profile of the melee attack at `path`. */
function MeleeProfiles({ path, name }: { path: string; name: Part }) {
    const { state } = useSheet();
    const tabs = `${path}.tabs.items`;
    // In Mordhau every profile is the one-handed Mace's (weapons/gripRules.ts).
    const mace = heldGrip(state, path).effects.mace;
    return (
        <Scope dataId="tabs.items">
            {idsInOrder(state, tabs).map(tabId => {
                const profile = mace ? MACE_PROFILE.profile : textAt(state, `${tabs}.${tabId}.profile`);
                const special = [mace ? MACE_PROFILE.special : textAt(state, `${tabs}.${tabId}.special`), ...gripProperties(state, `${tabs}.${tabId}`)]
                    .filter(Boolean).join(", ");
                return (
                    <Scope key={tabId} dataId={tabId} class="stat-line stat-profile">
                        {/* An empty profile is Other; "no" is no profile at all. */}
                        {profile !== "no" && <span class="stat-profile-name">{PROFILE_LABELS.get(profile) ?? profile}</span>}
                        <DamageLine owner={WEAPON_FIELD} itemPath={`${tabs}.${tabId}`} label={() => profileRollLabel(name, profile)} />
                        {special && <span class="stat-special">{special}</span>}
                    </Scope>
                );
            })}
        </Scope>
    );
}

/** The melee stance of the sheet, which the gamemaster switches in a fight; its effect on hover. */
function StatStance() {
    const { state } = useSheet();
    return (
        <Scope dataId="meleeAttacks" class="stat-line stat-stance">
            <label title={stanceTitle(stanceOf(state), null)}>{t("sheet.weapons.stance")} <Select field="stance" options={MELEE_STANCES} /></label>
        </Scope>
    );
}

function StatAttacks() {
    const { state } = useSheet();
    const ranged = "rangedAttacks.list.items";
    const melee = "meleeAttacks.list.items";
    const rangedIds = idsInOrder(state, ranged);
    const meleeIds = idsInOrder(state, melee);
    if (!rangedIds.length && !meleeIds.length) return null;
    return (
        <Section id="Attacks" title={t("sheet.kinds.attacks")}>
            <Scope dataId={ranged} class="stat-attacks">
                {rangedIds.map(id => <StatAttack key={id} itemId={id} grid={ranged} domain="ranged" />)}
            </Scope>
            {meleeIds.length > 0 && <StatStance />}
            <Scope dataId={melee} class="stat-attacks">
                {meleeIds.map(id => <StatAttack key={id} itemId={id} grid={melee} domain="melee" />)}
            </Scope>
        </Section>
    );
}

/**
 * A power at `path`, `id` in its grid: its name opens the roll
 * dropdown of the sheet over the block when it has a roll; then the PR its
 * damage counts or its price, and what of it counts in a fight.
 */
function StatPower({ kind, id, path }: { kind: "psychic" | "tech"; id: string; path: string }) {
    const { state, preview, terms, kindName } = useSheet();
    const ref = useRef<HTMLDivElement>(null);
    const dropdown = useDropdown(ref);
    const psychic = kind === "psychic";
    const name = textAt(state, `${path}.name`) || (psychic ? terms.psychicPower : t("sheet.termsPowers.tech.techPower"));
    const rollable = !preview && valueAt(state, `${path}.roll.testOption`) !== undefined;
    const arts = psychic && isArts(state, path);
    const Roll = psychic ? (arts ? ArtsRoll : PsychicRoll) : TechRoll;
    const owner = psychic ? POWER_FIELD : TECH_FIELD;
    const pr = psychic ? powerPR(state, path) : 0;
    const price = textAt(state, `${path}.price`);
    const action = textAt(state, `${path}.action`);
    const range = textAt(state, `${path}.range`);
    const special = textAt(state, `${path}.special`);
    const hasDamage = statAt(state, owner.damage, path, "damage").text !== "";

    return (
        <Scope dataId={id} class={`stat-power stat-${kind}`} elRef={ref}>
            <div class="stat-power-name">
                {rollable
                    ? <label class={dropdown.open ? "rollable active" : "rollable"} onClick={dropdown.toggle}>{name}</label>
                    : <span>{name}</span>}
                {/* Rendered only while open, as in the sheet. */}
                {rollable && dropdown.open && <Roll path={path} close={dropdown.close} />}
                {psychic && <ArtsChip path={path} />}
                {psychic
                    ? <span class="stat-muted" data-id="pr" title={arts
                        ? t("sheet.statblock.prTitleArts")
                        : t("sheet.statblock.prTitle")}>PR {pr}</span>
                    : price && <span class="stat-muted" data-id="price" title={t("sheet.termsPowers.tech.price")}>{price}</span>}
                {!psychic && <ProcessPill path={path} />}
            </div>
            {(action || range || hasDamage) && (
                <div class="stat-line">
                    {action && <span data-id="action">{action}</span>}
                    {range && <span data-id="range">{t("sheet.termsPowers.field.range")} {range}</span>}
                    {hasDamage && <DamageLine owner={owner} itemPath={path} label={() => (psychic ? psychicDamageLabel(state, path, kindName) : techDamageLabel(state, path))} />}
                </div>
            )}
            {special && <div class="stat-line stat-special">{special}</div>}
        </Scope>
    );
}

/** The powers of a block, tab by tab, in the Scope of the block. */
function StatPowerTabs({ kind, powers }: { kind: "psychic" | "tech"; powers: { path: string; tabId: string }[] }) {
    const tabs = [...new Set(powers.map(p => p.tabId))];
    return (
        <Scope dataId="tabs.items">
            {tabs.map(tabId => (
                <Scope key={tabId} dataId={`${tabId}.powers.items`}>
                    {powers.filter(p => p.tabId === tabId).map(({ path }) => (
                        <StatPower key={path} kind={kind} id={path.slice(path.lastIndexOf(".") + 1)} path={path} />
                    ))}
                </Scope>
            ))}
        </Scope>
    );
}

/**
 * The psychic powers under what a cast needs of the psykana bar: the current
 * PR, the most a kick adds and the sustained powers; the phenomena by the
 * title. `bar` is what the kind adds under the PR, as the mana of Pathfinder
 * Crusade, and `ways` the lines of its other ways of casting, as Arts; the
 * PR, `bar` and the phenomena show while the sheet casts by PR (showsPR).
 * `variants` starts the PR line: what the kind's casters cast by PR with.
 */
export function StatPsykana({ bar, ways, variants }: { bar?: ComponentChildren; ways?: ComponentChildren; variants?: ComponentChildren }) {
    const { state, terms } = useSheet();
    const powers = psychicPowers(state);
    const pr = showsPR(state);
    if (!powers.length) return null;
    return (
        <Section id="Psychic powers" title={terms.psychicPowers} buttons={pr && <Scope dataId="psykana"><PhenomenaRoll /></Scope>}>
            <div class="stat-powers">
                {pr && (
                    <Scope dataId="psykana" class="stat-line stat-power-bar">
                        {variants}
                        <span title={terms.currentPRTitle}>{t("sheet.termsPowers.psy.currentPR")} <b data-id="effectivePR">{numberAt(state, "psykana.effectivePR")}</b></span>
                        {sheetPushes(state) && <span title={t("sheet.statblock.maxPushTitle")}>{t("sheet.termsPowers.psy.maxPush")} <b data-id="maxPush">{numberAt(state, "psykana.maxPush")}</b></span>}
                    </Scope>
                )}
                {pr && bar}
                {ways}
                <Scope dataId="psykana">
                    <SustainedList linked={false} />
                    <StatPowerTabs kind="psychic" powers={powers} />
                </Scope>
            </div>
        </Section>
    );
}

/** The current cognition or energy, typed, its maximum and what the start of a turn restores. */
function StatResource({ label, field, max, restore }: {
    label: string; field: "currentCognition" | "currentEnergy"; max: ResourceKey; restore: ResourceKey;
}) {
    const { state } = useSheet();
    const restored = resourceStat(state, restore).total;
    return (
        <label class="stat-resource">
            {label} <CurrentResource field={field} max={s => resourceStat(s, max).total} /> / {resourceStat(state, max).total}
            {restored > 0 && <span class="stat-muted">{t("sheet.statblock.perTurn", { count: restored })}</span>}
        </label>
    );
}

/**
 * The tech powers under what an activation needs of the techno arcana bar:
 * cognition and energy and what the Processes cost a turn; the
 * Compensation Roll by the title, as the sheet has it always.
 */
export function StatTechnoArcana() {
    const { state, preview } = useSheet();
    const powers = techPowers(state);
    if (!powers.length) return null;
    // With none held too, so that the first Process moves nothing.
    const counted = technoRule(state, "processes");
    return (
        <Section id="Tech powers" title={t("sheet.statblock.techPowers")} buttons={!preview && <Scope dataId="technoArcana"><CompensationRoll /></Scope>}>
            <Scope dataId="technoArcana" class="stat-powers">
                <div class="stat-line stat-power-bar">
                    <StatResource label={t("sheet.termsPowers.resource.cognition")} field="currentCognition" max="cognitionMax" restore="cognitionRestore" />
                    <StatResource label={t("sheet.termsPowers.resource.energy")} field="currentEnergy" max="energyMax" restore="energyRestore" />
                    {counted && <span data-id="processCost" title={t("sheet.statblock.processCostTitle")}>{t("sheet.statblock.processCost", { cost: costText(processCost(state).total) })}</span>}
                </div>
                <StatPowerTabs kind="tech" powers={powers} />
            </Scope>
        </Section>
    );
}

const CONDITIONS = "conditions.list.items";

/**
 * A new condition at the end of the list, where the sheet's "+ Add" of the
 * last column puts it; picking a suggestion lays the collection's entry over it.
 */
function AddCondition() {
    const { state, autocomplete, actions } = useSheet();
    const { ids, layouts } = useItemIds(CONDITIONS);
    const inputRef = useRef<HTMLInputElement>(null);

    const add = (name: string): string => {
        const itemId = `conditions-${nanoid()}`;
        const cols = columnsFromLayout(gridSpecOf(schemaOf(state), CONDITIONS)?.columns ?? 1, layouts, ids);
        createAtEnd(actions, CONDITIONS, cols, cols.length - 1, itemId, { ...conditionFactory(), name });
        inputRef.current!.value = "";
        return `${CONDITIONS}.${itemId}`;
    };
    const pick = (result: AutocompleteResult) => {
        autocomplete?.close();
        actions.autocompleteApply(add(result.name), "conditions", result.name);
    };
    useAutocompleteInput(inputRef, "conditions", pick);

    // Preact's listener runs before the autocomplete's, which picks the active option.
    const onKeyDown = (e: KeyboardEvent) => {
        const input = e.currentTarget as HTMLInputElement;
        const s = autocomplete?.suggestions.peek();
        if (s?.input === input && s.active >= 0) return;
        if (e.key === "Enter" && input.value.trim()) {
            e.preventDefault();
            autocomplete?.close(input);
            add(input.value.trim());
        } else if (e.key === "Escape") {
            input.value = "";
        }
    };

    return (
        <div class="stat-add-condition" data-autocomplete-row>
            <input type="text" ref={inputRef} placeholder={t("sheet.statblock.addCondition")} onKeyDown={onKeyDown} />
            {autocomplete && <AutocompleteDropdown autocomplete={autocomplete} inputRef={inputRef} renderOption={nameOption} onPick={pick} />}
        </div>
    );
}

/**
 * The conditions, as the sheet's items, in a grid; the viewer who edits the
 * sheet adds them in the cell after the last, only the sheet removes them.
 */
function StatConditions() {
    const { state, canEdit } = useSheet();
    const ids = idsInOrder(state, CONDITIONS);
    if (!ids.length && !canEdit) return null;
    return (
        <Section id="Conditions" title={t("sheet.terms.block.conditions")}>
            <Scope dataId={CONDITIONS} class="stat-conditions">
                {ids.map(id => {
                    const name = textAt(state, `${CONDITIONS}.${id}.name`);
                    return (
                        <Scope key={id} dataId={id} class={valueAt(state, `${CONDITIONS}.${id}.enabled`) ? "stat-condition" : "stat-condition disabled"}>
                            <label class="stat-condition-name" {...hoverTitle(() => [name, ...conditionSummary(state, id)])}>
                                <Checkbox field="enabled" class="custom" />
                                <span>{name}</span>
                            </label>
                            <label title={t("sheet.statblock.stacksTitle")}>X:<NumberField field="stacks" class="short" min="0" /></label>
                        </Scope>
                    );
                })}
                {canEdit && <AddCondition />}
            </Scope>
        </Section>
    );
}

function StatTrackers() {
    const { state } = useSheet();
    const grid = "resourceTrackers.list.items";
    const ids = idsInOrder(state, grid);
    if (!ids.length) return null;
    return (
        <Section id="Trackers" title={t("sheet.statblock.trackers")}>
            <Scope dataId={grid} class="stat-trackers">
                {ids.map(id => (
                    <Scope key={id} dataId={id} class="stat-tracker">
                        <span>{textAt(state, `${grid}.${id}.name`)}</span>
                        <NumberField field="value" class="short" />
                    </Scope>
                ))}
            </Scope>
        </Section>
    );
}

const named = (state: SheetSignals, grid: string) => idsInOrder(state, grid).filter(id => textAt(state, `${grid}.${id}.name`));

/** Names of a list of named descriptions; the description shows on hover. */
function Chips({ grid }: { grid: string }) {
    const { state } = useSheet();
    return (
        <Scope dataId={grid} class="stat-chips">
            {named(state, grid).map(id => (
                <span key={id} data-id={id} class="stat-chip" title={textAt(state, `${grid}.${id}.description`) || undefined}>
                    {textAt(state, `${grid}.${id}.name`)}
                </span>
            ))}
        </Scope>
    );
}

function StatTraits() {
    const { state } = useSheet();
    if (!named(state, "traits.list.items").length && !named(state, "talents.list.items").length) return null;
    return (
        <Section id="Traits and talents" title={t("sheet.statblock.traitsAndTalents")}>
            <Chips grid="traits.list.items" />
            <Chips grid="talents.list.items" />
        </Section>
    );
}

/**
 * The stat block of a sheet; a section with nothing in it is left out.
 * `powers` are the sections of the powers its kind has.
 */
export function StatBlock({ powers }: { powers: ComponentChildren }) {
    const ref = useRef<HTMLDivElement>(null);
    usePlacedDropdowns(ref);
    return (
        <div class="stat-block" ref={ref}>
            <StatCharacteristics />
            <StatDefence />
            <StatSkills />
            <StatTrackers />
            <StatConditions />
            <StatAttacks />
            {powers}
            <StatTraits />
        </div>
    );
}
