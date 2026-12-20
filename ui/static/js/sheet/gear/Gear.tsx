// Gear and cybernetic implants. Both carry condition entries: an equipped
// gear item and every implant add them to the character (kinds/computed.ts).
import type { VNode } from "preact";
import { useState } from "preact/hooks";
import { t } from "../../i18n";
import { useComputed } from "@preact/signals";
import { ToggleField, useCollapsible } from "../components/Collapsible";
import { joinPath, usePath, useSheet } from "../components/context";
import { Checkbox, NumberField, ReadonlyField, Select, TextArea, TextField, hasText } from "../components/fields";
import { DeleteButton, DragHandle } from "../components/ItemControls";
import { ItemGrid } from "../components/ItemGrid";
import { useItemIds } from "../components/useItemIds";
import { Scope } from "../components/Scope";
import { TotalOrOwn } from "../components/TotalOrOwn";
import { AutocompleteField } from "../components/AutocompleteField";
import { GEAR_TYPES, QUALITIES } from "../schema/constants";
import { newItemOf } from "../schema/newItem";
import { gearItem, type GearItem, type SheetSignals } from "../schema/sheet";
import { gearApTotal, type GearLocation } from "./armourRules";
import { gearMods, gearWeight } from "./gearItem";
import { enchantmentsOf } from "./enchantmentRules";
import { capacityTitle, hasMaterial } from "./materialRules";
import { qualityTitle } from "./quality";
import { resolvePath, valueAt } from "../core/sync";
import { AddConditionButton, ItemEntries } from "../entries/ConditionEntries";
import { Mods } from "./Mods";
import type { Adding } from "../components/kindParts";

const ARMOUR_LOCATIONS = ["head", "torso", "arms", "legs"] as const;

/** The AP of a location with the material's and Broken (gear/armourRules.ts), the own AP on focus. */
function ApCell({ itemPath, location }: { itemPath: string; location: GearLocation }) {
    const { state } = useSheet();
    const ap = gearApTotal(resolvePath(state, itemPath) as GearItem, location);
    return (
        <TotalOrOwn total={ap?.modified ? ap.total : null} title={ap?.lines.join("\n") ?? ""} totalId={`${location}Total`} class="ap-total"
            own={props => <TextField field={location} {...props} />} />
    );
}

function ArmourRow({ dataId, label, itemPath }: { dataId: "ap" | "superAp"; label: string; itemPath: string }) {
    return (
        <Scope as="tr" dataId={dataId}>
            <td class="row-label">{label}</td>
            {ARMOUR_LOCATIONS.map(loc => (
                <td key={loc}>{dataId === "ap" ? <ApCell itemPath={itemPath} location={loc} /> : <TextField field={loc} />}</td>
            ))}
        </Scope>
    );
}

/**
 * The armour of the item, and in the same frame its enchantments, before the
 * armour's mods, and the add line of both: the enchantments are the item's,
 * outside the armour's path.
 */
function GearArmour({ itemPath, enchantments, mods, addLine }: {
    itemPath: string;
    enchantments: VNode | null;
    mods: Adding;
    addLine: VNode | null;
}) {
    return (
        <fieldset class="gear-armour-fields">
            <legend>{t("sheet.termsArms.gearType.armour")}</legend>
            <Scope dataId="armour">
                <table class="gear-armour-table">
                    <thead>
                        <tr>
                            <th></th><th>{t("sheet.gear.location.head")}</th><th>{t("sheet.gear.location.torso")}</th>
                            <th>{t("sheet.gear.location.arms")}</th><th>{t("sheet.gear.location.legs")}</th>
                        </tr>
                    </thead>
                    <tbody>
                        <ArmourRow dataId="ap" label="AP" itemPath={itemPath} />
                        <ArmourRow dataId="superAp" label={t("sheet.termsArms.armour.superArmour.short")} itemPath={itemPath} />
                    </tbody>
                </table>
                <div class="layout-row">
                    <label class="gear-armour-special">{`${t("sheet.termsArms.weaponField.special")}:`}
                        <TextField field="special" />
                    </label>
                </div>
            </Scope>
            {enchantments}
            <Scope dataId="armour">
                <Mods collection="armourMods" weight entries {...mods} />
            </Scope>
            {addLine}
        </fieldset>
    );
}

/**
 * The weight of the item at `path`: while its material or mods change it,
 * the total (gearItem.ts gearWeight), the own weight to edit on focus.
 */
function GearWeight({ path }: { path: string }) {
    const { state } = useSheet();
    const item = resolvePath(state, path) as GearItem;
    const { own, factors, mods, total } = gearWeight(item);
    const title = [
        `${own} ${String(item.name?.value || t("sheet.gear.own"))}`,
        ...factors.map(f => `× ${f.factor} ${f.source}`),
        ...(mods ? [t("sheet.gear.weightMods", { weight: mods })] : []),
        `= ${total}`,
    ].join("\n");
    return (
        <TotalOrOwn total={factors.length || mods ? total : null} title={title} totalId="weightTotal" class="short textlike weight-total"
            own={props => <NumberField field="weight" {...props} placeholder={t("sheet.termsArms.weaponField.weight.short")} class="short textlike" />} />
    );
}

function GearQuantity({ item, path }: { item: GearItem; path: string }) {
    const { actions } = useSheet();
    const label = t("sheet.gear.quantity");
    const title = useComputed(() => `${label}: ${item.quantity.value}`);
    return (
        <NumberField field="quantity" class="short gear-quantity" min={0} step={1} inputMode="numeric"
            aria-label={label} title={title}
            onEdit={n => {
                if (n !== null && n >= 0 && Number.isSafeInteger(n)) actions.change(`${path}.quantity`, n);
            }}
            onBlur={e => { e.currentTarget.value = String(item.quantity.peek()); }} />
    );
}

// Like the old items: they start collapsed without a description.
const startsCollapsedWithout = (state: SheetSignals, path: string) => () => !hasText(state, `${path}.description`);
const hasEntries = (state: SheetSignals, path: string) =>
    Object.keys((resolvePath(state, `${path}.entries.items`) as object | null) ?? {}).length > 0;
const hasMods = (state: SheetSignals, path: string) => {
    const item = resolvePath(state, path) as GearItem;
    return gearMods(item).length > 0 || enchantmentsOf(item).length > 0;
};

type AddingRow = "enchantments" | "mods" | null;

/** The attacks of a weapon item (weapons/LinkedAttacks.tsx): its row, and ＋ attack for the add line while the row is hidden. */
export interface WeaponAttacks {
    row: VNode | null;
    addButton: VNode | null;
}

/**
 * The layout's hook for the attacks of a weapon item: they are made with the
 * weapons' factories, which gear doesn't import. Called for every item, as
 * hooks are; shown only on weapons.
 */
export type UseWeaponAttacks = (itemId: string) => WeaponAttacks;

function GearItemView({ itemId, useAttacks }: { itemId: string; useAttacks: UseWeaponAttacks }) {
    const { state, canEdit, gearItemParts: parts } = useSheet();
    const path = joinPath(usePath(), itemId);
    const { collapsed, toggle, elRef } = useCollapsible(path, {
        hasContent: () => hasText(state, `${path}.description`) || hasEntries(state, path) || hasMods(state, path),
        startsCollapsed: startsCollapsedWithout(state, path),
    });
    const gearType = valueAt(state, `${path}.gearType`);
    const armour = gearType === "armour";
    const weapon = gearType === "weapon";
    const item = resolvePath(state, path) as GearItem;

    // An empty row of chips shows only while it adds one; its ＋ is in the add line.
    const [adding, setAdding] = useState<AddingRow>(null);
    const addingTo = (row: AddingRow): Adding => ({ adding: adding === row, setAdding: on => setAdding(on ? row : null) });
    const [materialOpen, setMaterialOpen] = useState(false);
    const attacks = useAttacks(itemId);
    const qualityHint = useComputed(() => qualityTitle(item)).value;
    const enchantmentIds = useItemIds(`${path}.enchantments.items`).ids;
    const modIds = useItemIds(`${path}.${armour ? "armour" : "weapon"}.mods.items`).ids;
    const entryIds = useItemIds(`${path}.entries.items`).ids;

    const addButtons = canEdit ? [
        weapon && attacks.addButton,
        parts && !armour && !weapon && !materialOpen && !hasMaterial(item) && (
            <button key="material" type="button" class="add-line-button" data-id="addMaterial" onClick={() => setMaterialOpen(true)}>{t("sheet.gear.addMaterial")}</button>
        ),
        parts && enchantmentIds.length === 0 && adding !== "enchantments" && (
            <button key="enchantment" type="button" class="add-line-button" data-id="addEnchantment"
                title={`${t("sheet.gear.enchantment.add")}\n${capacityTitle(item)}`} onClick={() => setAdding("enchantments")}>{t("sheet.gear.addEnchantment")}</button>
        ),
        (armour || weapon) && modIds.length === 0 && adding !== "mods" && (
            <button key="mod" type="button" class="add-line-button" data-id="addMod" onClick={() => setAdding("mods")}>{t("sheet.gear.addMod")}</button>
        ),
        // Armour has its line in its frame, and ＋ condition under it.
        !armour && entryIds.length === 0 && <AddConditionButton key="condition" itemId={itemId} itemPath={path} />,
    ].filter(Boolean) : [];
    const addLine = addButtons.length ? <div class="gear-add-line" data-id="addLine">{addButtons}</div> : null;
    const enchantments = parts ? <parts.Enchantments path={path} {...addingTo("enchantments")} /> : null;

    return (
        <Scope dataId={itemId} class={collapsed ? "gear-item item-with-description collapsed" : "gear-item item-with-description"} elRef={elRef}>
            <div class="split-header" data-autocomplete-row>
                <GearQuantity item={item} path={path} />
                <ToggleField onToggle={toggle}>
                    <AutocompleteField field="name" class="long" itemPath={path} collection="gear"
                        base={() => ({ ...newItemOf(gearItem), quantity: item.quantity.peek() })} />
                </ToggleField>
                <Select field="quality" options={QUALITIES} class="quality-select" title={qualityHint} />
                <label>
                    <GearWeight path={path} />
                </label>
                <DragHandle />
                <DeleteButton itemPath={path} />
            </div>

            <div class="collapsible-content">
                <div class="layout-row centered-content gear-flags">
                    <Select field="gearType" options={GEAR_TYPES} />
                    <label>{t("sheet.gear.carried")}
                        <Checkbox field="carried" class="custom" />
                    </label>
                    <label>{t("sheet.gear.equipped")}
                        <Checkbox field="equipped" class="custom" />
                    </label>
                    {parts && <parts.Flags path={path} />}
                </div>
                {parts && <parts.Material path={path} open={materialOpen} setOpen={setMaterialOpen} />}

                {armour && <GearArmour itemPath={path} enchantments={enchantments} mods={addingTo("mods")} addLine={addLine} />}
                {weapon && attacks.row}
                {!armour && enchantments}
                {weapon && <Scope dataId="weapon"><Mods collection="weaponMods" weight factor entries {...addingTo("mods")} /></Scope>}
                {!armour && addLine}

                <ItemEntries itemId={itemId} itemPath={path} addButton={armour} />

                <TextArea field="description" class="split-description" placeholder=" " />
            </div>
        </Scope>
    );
}

export function Gear({ useAttacks }: { useAttacks: UseWeaponAttacks }) {
    return (
        <ItemGrid
            dataId="gear.list.items"
            id="gear"
            itemClass="gear-item"
            renderItem={id => <GearItemView itemId={id} useAttacks={useAttacks} />}
        />
    );
}

function CyberneticImplant({ itemId }: { itemId: string }) {
    const { state } = useSheet();
    const path = joinPath(usePath(), itemId);
    const { collapsed, toggle, elRef } = useCollapsible(path, {
        hasContent: () => hasText(state, `${path}.description`) || hasEntries(state, path),
        startsCollapsed: startsCollapsedWithout(state, path),
    });

    return (
        <Scope dataId={itemId} class={collapsed ? "item-with-description collapsed" : "item-with-description"} elRef={elRef}>
            <div class="split-header" data-autocomplete-row>
                <ToggleField onToggle={toggle}>
                    <AutocompleteField field="name" itemPath={path} collection="cybernetics" />
                </ToggleField>
                <Select field="quality" options={QUALITIES} class="quality-select" />
                <DragHandle />
                <DeleteButton itemPath={path} />
            </div>
            <div class="collapsible-content">
                <ItemEntries itemId={itemId} itemPath={path} />
                <TextArea field="description" class="split-description" placeholder=" " />
            </div>
        </Scope>
    );
}

export function Cybernetics() {
    return (
        <ItemGrid
            dataId="cybernetics.list.items"
            id="cybernetics"
            itemClass="item-with-description"
            renderItem={id => <CyberneticImplant itemId={id} />}
        />
    );
}

export function CarryWeight() {
    return (
        <Scope dataId="carryWeightAndEncumbrance" id="weight-bar" class="layout-column centered-bar">
            <div class="layout-row">
                <label>S.b+T.b:</label>
                <NumberField field="carryWeightBase" class="short" />
                <label>{`${t("sheet.terms.stat.encumbrance")}:`}</label>
                <ReadonlyField field="encumbrance" type="number" class="short" />
            </div>
            <div class="layout-row">
                <label>{`${t("sheet.terms.stat.carryWeight")}:`}</label>
                <ReadonlyField field="carryWeight" type="number" class="short" />
                <label>{`${t("sheet.terms.stat.liftWeight")}:`}</label>
                <ReadonlyField field="liftWeight" type="number" class="short" />
                <label>{`${t("sheet.terms.stat.pushWeight")}:`}</label>
                <ReadonlyField field="pushWeight" type="number" class="short" />
            </div>
        </Scope>
    );
}
