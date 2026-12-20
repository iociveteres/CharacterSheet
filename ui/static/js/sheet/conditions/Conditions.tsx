// The Conditions block in the Characteristics dropdown and in ConditionsControl.
import { ToggleField, useCollapsible } from "../components/Collapsible";
import { joinPath, usePath, useSheet } from "../components/context";
import { Copyable } from "../components/Copyable";
import { Checkbox, NumberField } from "../components/fields";
import { DeleteButton, DragHandle } from "../components/ItemControls";
import { ItemGrid } from "../components/ItemGrid";
import { Scope } from "../components/Scope";
import { AutocompleteField } from "../components/AutocompleteField";
import { resolvePath } from "../core/sync";
import { conditionFactory } from "./conditionFactory";
import { ConditionEntries } from "../entries/ConditionEntries";
import { nameOption } from "../components/autocompleteOptions";
import { t } from "../../i18n";

const COLLECTION = "conditions";

export function ConditionItem({ itemId }: { itemId: string }) {
    const { state } = useSheet();
    const path = joinPath(usePath(), itemId);
    // As for old items: a condition without entries has nothing to show and starts collapsed.
    const { collapsed, toggle, elRef } = useCollapsible(path, {
        hasContent: () => Object.keys((resolvePath(state, `${path}.entries.items`) as object | null) ?? {}).length > 0,
    });

    return (
        <Scope dataId={itemId} class={collapsed ? "condition-item collapsed" : "condition-item"} elRef={elRef}>
            <div class="split-header" data-autocomplete-row>
                <Checkbox field="enabled" class="custom" aria-label={t("sheet.conditions.applyEffect")} />
                <ToggleField onToggle={toggle}>
                    <AutocompleteField field="name" class="long textlike" itemPath={path} collection={COLLECTION} renderOption={nameOption} />
                </ToggleField>
                <label>
                    X:<NumberField field="stacks" class="short" min="0" title={t("sheet.conditions.stacksTitle")} />
                </label>
                <DragHandle />
                <DeleteButton itemPath={path} />
            </div>
            <div class="collapsible-content">
                <ConditionEntries itemId={itemId} stacksPath={`${path}.stacks`} />
            </div>
        </Scope>
    );
}

export function Conditions() {
    return (
        <div class="conditions-section layout-column">
            <h3>{t("sheet.terms.block.conditions")}</h3>
            <div class="condition-syntax-clarification">
                {t("sheet.conditions.syntax")}
                <Copyable>▲</Copyable>
                <Copyable>▼</Copyable>
            </div>
            <ItemGrid
                dataId="conditions.list.items"
                id="conditions"
                columnClass="condition-column"
                itemClass="condition-item"
                newItem={conditionFactory}
                renderItem={id => <ConditionItem itemId={id} />}
            />
        </div>
    );
}
