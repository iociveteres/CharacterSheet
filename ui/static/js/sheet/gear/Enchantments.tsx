// The enchantments of a gear item in Pathfinder Crusade (gear/enchantmentRules.ts):
// a line of chips like the mods, before them, with the capacity they take of
// the item's. The open one shows its levels as chips with their capacity; a
// click on one copies its text, special and entries over the enchantment's.
import { t } from "../../i18n";
import { AutocompleteField } from "../components/AutocompleteField";
import { joinPath, usePath, useSheet } from "../components/context";
import { NumberField, TextArea, TextField } from "../components/fields";
import { Scope } from "../components/Scope";
import { chipText, capacityUsed, levelBatch, levelIds, type Enchantment } from "./enchantmentRules";
import { capacityTitle, itemCapacity } from "./materialRules";
import type { GearItem } from "../schema/sheet";
import { resolvePath } from "../core/sync";
import { ItemEntries } from "../entries/ConditionEntries";
import { ChipRow } from "./Mods";
import type { Adding } from "../components/kindParts";

const ENCHANTMENT_TITLES = {
    add: t("sheet.gear.enchantment.add"),
    adding: t("sheet.gear.enchantment.adding"),
    delete: t("sheet.gear.enchantment.delete"),
};

const enchantmentAt = (path: string) => resolvePath(useSheet().state, path) as Enchantment;

/** `Cap.` and the levels to choose from; an own enchantment, without levels, takes its capacity typed. */
function CapBlock({ path }: { path: string }) {
    const { canEdit, actions } = useSheet();
    const enchantment = enchantmentAt(path);
    const ids = levelIds(enchantment);
    const chosen = enchantment.level.value;
    return (
        <span class="cap-block">
            <span class="cap-label">{t("sheet.termsPf.gear.capacity.short")}</span>
            {ids.length === 0 && <NumberField field="capacity" class="short textlike" placeholder="—" />}
            {ids.map(id => {
                const level = enchantment.levels.items[id];
                return (
                    <button key={id} type="button" class={id === chosen ? "level-chip selected" : "level-chip"} disabled={!canEdit}
                        title={level.text.value} onClick={() => actions.batch(path, levelBatch(id, level))}>
                        {level.capacity.value}
                    </button>
                );
            })}
        </span>
    );
}

function EnchantmentDetails({ itemId, weapon }: { itemId: string; weapon: boolean }) {
    const path = joinPath(usePath(), itemId);
    // Special goes to the attacks of a weapon; another item shows it only when it has one.
    const special = weapon || !!enchantmentAt(path).special.value;
    return (
        <Scope dataId={itemId} class="mod-details">
            <div class="mod-header" data-autocomplete-row>
                <AutocompleteField field="name" class="mod-name textlike" placeholder={t("common.name")} itemPath={path} collection="enchantments" />
                <CapBlock path={path} />
            </div>
            <TextArea field="description" class="mod-description" placeholder=" " />
            {special && (
                <label class="ench-special">{`${t("sheet.termsArms.weaponField.special")}:`}
                    <TextField field="special" class="textlike" placeholder="—" />
                </label>
            )}
            <ItemEntries itemId={itemId} itemPath={path} framed={false} />
        </Scope>
    );
}

/** The enchantments of the gear item at `path`, which must be the enclosing path. */
export function Enchantments({ path, adding, setAdding }: { path: string } & Adding) {
    const { state } = useSheet();
    const item = resolvePath(state, path) as GearItem;
    const capacity = itemCapacity(item);
    const used = capacityUsed(item);
    const over = used > capacity.total;
    const label = (
        <>{`${t("sheet.termsPf.gear.enchantment.short")} `}<span class={over ? "ench-cap over" : "ench-cap"} title={capacityTitle(item)}>{used}/{capacity.total}</span>:</>
    );
    const weapon = item.gearType?.value === "weapon";
    return (
        <ChipRow dataId="enchantments.items" class="ench-mods" label={label} collection="enchantments" titles={ENCHANTMENT_TITLES} idPrefix="ench"
            adding={adding} setAdding={setAdding}
            chipText={p => chipText(resolvePath(state, p) as Enchantment)}
            details={id => <EnchantmentDetails key={id} itemId={id} weapon={weapon} />} />
    );
}
