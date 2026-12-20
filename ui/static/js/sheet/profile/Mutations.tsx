import { AutocompleteField } from "../components/AutocompleteField";
import { ToggleField, useCollapsible } from "../components/Collapsible";
import { DeleteButton, DragHandle } from "../components/ItemControls";
import { ItemGrid } from "../components/ItemGrid";
import { Scope } from "../components/Scope";
import { joinPath, usePath, useSheet } from "../components/context";
import { TextArea, hasText } from "../components/fields";
import { resolvePath } from "../core/sync";
import { ItemEntries } from "../entries/ConditionEntries";
import { NamedDescriptionItem } from "./NamedDescriptions";

function MutationItem({ itemId }: { itemId: string }) {
    const { state } = useSheet();
    const path = joinPath(usePath(), itemId);
    const { collapsed, toggle, elRef } = useCollapsible(path, {
        hasContent: () => hasText(state, `${path}.description`)
            || Object.keys(resolvePath(state, `${path}.entries.items`) ?? {}).length > 0,
    });

    return (
        <Scope dataId={itemId} class={collapsed ? "item-with-description collapsed" : "item-with-description"} elRef={elRef}>
            <div class="split-header" data-autocomplete-row>
                <ToggleField onToggle={toggle}>
                    <AutocompleteField field="name" itemPath={path} collection="mutations" />
                </ToggleField>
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

export function Mutations() {
    const { kindName } = useSheet();
    return (
        <ItemGrid
            dataId="mutations.list.items"
            id="mutations"
            itemClass="item-with-description"
            renderItem={itemId => kindName === "black_crusade" ? <MutationItem itemId={itemId} /> : <NamedDescriptionItem itemId={itemId} />}
        />
    );
}
