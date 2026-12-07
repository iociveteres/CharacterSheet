// Lists of a name and a description: notes, traits, talents, mutations,
// mental disorders and diseases.
import { ToggleField, useCollapsible } from "../components/Collapsible";
import { joinPath, usePath, useSheet } from "../components/context";
import { NumberField, TextArea, TextField, hasText } from "../components/fields";
import { DeleteButton, DragHandle } from "../components/ItemControls";
import { ItemGrid } from "../components/ItemGrid";
import { Scope } from "../components/Scope";
import { AutocompleteField } from "../components/AutocompleteField";
import { t } from "../../i18n";

/** `collection` is the autocomplete of the name, if the list has one. */
export function NamedDescriptionItem({ itemId, collection }: { itemId: string; collection?: string }) {
    const { state } = useSheet();
    const path = joinPath(usePath(), itemId);
    const { collapsed, toggle, elRef } = useCollapsible(path, { hasContent: () => hasText(state, `${path}.description`) });

    return (
        <Scope dataId={itemId} class={collapsed ? "item-with-description collapsed" : "item-with-description"} elRef={elRef}>
            <div class="split-header">
                <ToggleField onToggle={toggle}>
                    {collection
                        ? <AutocompleteField field="name" itemPath={path} collection={collection} />
                        : <TextField field="name" />}
                </ToggleField>
                <DragHandle />
                <DeleteButton itemPath={path} />
            </div>
            <div class="collapsible-content">
                <TextArea field="description" class="split-description" placeholder=" " />
            </div>
        </Scope>
    );
}

interface ListProps {
    /** The grid's data-id, e.g. "talents.list.items". */
    dataId: string;
    /** DOM id of the grid, also the prefix of new item ids. */
    id: string;
    /** The collection that autocompletes a name. */
    collection?: string;
}

export function NamedDescriptionList({ dataId, id, collection }: ListProps) {
    return (
        <ItemGrid
            dataId={dataId}
            id={id}
            itemClass="item-with-description"
            renderItem={itemId => <NamedDescriptionItem itemId={itemId} collection={collection} />}
        />
    );
}

export const Notes = () => <NamedDescriptionList dataId="notes.list.items" id="notes" />;

export const Traits = () => (
    <NamedDescriptionList dataId="traits.list.items" id="traits" collection="traits" />
);

export const Talents = () => (
    <NamedDescriptionList dataId="talents.list.items" id="talents" collection="talents" />
);

export function Mutations() {
    const { kindName } = useSheet();
    return <NamedDescriptionList dataId="mutations.list.items" id="mutations"
        collection={kindName === "black_crusade" ? "mutations" : undefined} />;
}

export function Diseases() {
    const { kindName } = useSheet();
    return <NamedDescriptionList dataId="diseases.list.items" id="diseases" collection={kindName === "black_crusade" ? "diseases" : undefined} />;
}

export function MentalDisorders() {
    const { kindName } = useSheet();
    return (
        <>
            <Scope dataId="mentalDisorders" class="layout-column centered-bar item-like-height">
                <div class="layout-row">
                    <label>
                        {t("sheet.terms.stat.insanity")}:
                        <NumberField field="insanityPoints" class="short" />
                    </label>
                </div>
            </Scope>
            <NamedDescriptionList dataId="mentalDisorders.list.items" id="mental-disorders"
                collection={kindName === "black_crusade" ? "mentalDisorders" : undefined} />
        </>
    );
}
