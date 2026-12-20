// The root of a sheet: the sheet context, the controls (Delete Mode, Toggle
// Descs and the buttons of the sheet's kind) and the layout of the kind.
import { render, type ComponentType } from "preact";
import { useRef } from "preact/hooks";
import { SheetContext, type SheetEnv } from "./components/context";
import type { SheetInstance } from "./instance";
import type { Autocomplete } from "./autocomplete";
import type { SheetUiState } from "./core/ui";
import { writable } from "./connection";
import { t } from "../i18n";

// Items whose inputs Enter walks through.
const ENTER_ITEMS = ".item-with-description, .custom-skill, .ranged-attack, .melee-attack, .experience-item, .psychic-power, .tech-power, .gear-item";

/** Enter in an input of an item moves the focus to the item's next field. */
function focusNextField(ui: SheetUiState, e: KeyboardEvent): void {
    const field = e.target;
    if (e.key !== "Enter" || e.shiftKey || !(field instanceof HTMLInputElement)) return;
    const item = field.closest(ENTER_ITEMS);
    if (!item) return;
    e.preventDefault();

    const fields = Array.from(item.querySelectorAll<HTMLElement>('input:not([readonly], [disabled], [tabindex="-1"]), textarea'));
    const next = fields[fields.indexOf(field) + 1];
    if (!next) return;

    // A collapsed item hides its description: expand it and focus once it has rendered.
    const collapsible = ui.collapsibleContaining(next);
    if (!collapsible) {
        next.focus();
        return;
    }
    if (next.classList.contains("split-description")) collapsible.collapsed.value = false;
    setTimeout(() => next.focus(), 0);
}

export interface SheetProps {
    env: SheetEnv;
    Layout: ComponentType;
    Controls?: ComponentType;
}

export function Sheet({ env, Layout, Controls }: SheetProps) {
    const container = useRef<HTMLDivElement>(null);

    // Only CSS reads the class, so the sheet does not re-render for it.
    const toggleDeletionMode = () => container.current?.classList.toggle("deletion-mode");

    const toggleAll = () => {
        // An open dropdown of the controls covers the tab, so it takes the toggle.
        const panel = container.current?.querySelector('.controls-dropdown')
            ?? container.current?.querySelector('.radiotab[name="toggle"]:checked + .tablabel + .panel');
        if (panel) env.ui.toggleDescriptions(panel);
    };

    return (
        <SheetContext.Provider value={env}>
            <div ref={container} class="container" onKeyDown={e => focusNextField(env.ui, e)}>
                <div class="wrapper">
                    <div class="controls-block">
                        {env.editable.value && writable.value && (
                            <button class="toggle-delete-mode" id="toggle-delete-mode" title={t("sheet.view.deleteModeTitle")}
                                onClick={toggleDeletionMode}>
                                {t("sheet.view.deleteMode")}
                            </button>
                        )}
                        <button class="toggle-descriptions" id="toggle-descriptions" title={t("sheet.view.toggleDescriptionsTitle")} onClick={toggleAll}>
                            {t("sheet.view.toggleDescriptions")}
                        </button>
                        {Controls && <Controls />}
                    </div>
                    <Layout />
                </div>
            </div>
        </SheetContext.Provider>
    );
}

/** Renders a sheet of `env` with `Layout` into `root`; returns what unmounts it. */
export function renderSheet(root: Element | ShadowRoot, env: SheetEnv, Layout: ComponentType, Controls?: ComponentType): () => void {
    render(<Sheet env={env} Layout={Layout} Controls={Controls} />, root);
    return () => render(null, root);
}

/**
 * Renders `sheet` with the layout of its kind into `root`; returns what
 * unmounts it. The sheet outlives its view: dispose() is its owner's call.
 */
export function mountSheet(sheet: SheetInstance, root: Element | ShadowRoot, autocomplete: Autocomplete | null): () => void {
    const { kind } = sheet;
    return renderSheet(root, { ...sheet, stats: kind.stats, terms: kind.terms, castCost: kind.castCost, preparation: kind.preparation, gearItemParts: kind.gearItemParts, autocomplete }, kind.Layout, kind.Controls);
}

/** Renders the stat block of `sheet`'s kind into `root`; returns what unmounts it. */
export function mountStatBlock(sheet: SheetInstance, root: Element | ShadowRoot, autocomplete: Autocomplete | null, preview = false): () => void {
    const { kind } = sheet;
    const env: SheetEnv = { ...sheet, stats: kind.stats, terms: kind.terms, castCost: kind.castCost, preparation: kind.preparation, gearItemParts: kind.gearItemParts, autocomplete, preview };
    render(<SheetContext.Provider value={env}><kind.StatBlock /></SheetContext.Provider>, root);
    return () => render(null, root);
}
