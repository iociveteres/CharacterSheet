import { useRef } from "preact/hooks";
import { t } from "../../i18n";
import { joinPath, usePath, useSheet } from "../components/context";
import { TextField } from "../components/fields";
import { textAt } from "../core/sync";

/** Clip stays text even while stepping, so a player can append "+1" or paste a special value. */
export function ClipField() {
    const { state, canEdit, actions } = useSheet();
    const path = joinPath(usePath(), "clipCur");
    const input = useRef<HTMLInputElement>(null);
    const raw = textAt(state, path);
    const numeric = canEdit && /^[0-9]+$/.test(raw) && Number.isSafeInteger(Number(raw));
    const label = t("sheet.termsArms.weaponField.clip.short");

    const focusText = () => input.current?.focus({ preventScroll: true });
    const step = (next: number) => {
        if (numeric && Number.isSafeInteger(next) && next >= 0) actions.change(path, String(next));
    };

    return (
        <span class="clip-amount">
            <TextField field="clipCur" inputRef={input} aria-label={label}
                onKeyDown={e => {
                    if (!numeric || e.isComposing || e.ctrlKey || e.altKey || e.metaKey || e.shiftKey) return;
                    if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return;
                    e.preventDefault();
                    step(Number(e.currentTarget.value) + (e.key === "ArrowUp" ? 1 : -1));
                }} />
            {/* Only the native arrows receive pointer events. The text field owns keyboard input. */}
            {numeric && raw.length <= 4 && (
                <input class="clip-spinner" type="number" tabIndex={-1} aria-label={label}
                    min={0} step={1} value={Number(raw)} onPointerUp={focusText} onMouseUp={focusText}
                    onInput={e => {
                        const next = e.currentTarget.valueAsNumber;
                        if (next >= 10_000) focusText();
                        step(next);
                    }} />
            )}
        </span>
    );
}
