import { useCallback, useLayoutEffect, useRef } from "preact/hooks";
import { t } from "../../i18n";
import { joinPath, usePath, useSheet } from "../components/context";
import { TextField } from "../components/fields";
import { textAt } from "../core/sync";

const isCount = (value: string) => /^[0-9]+$/.test(value) && Number.isSafeInteger(Number(value));

/** Clip stays text even while stepping, so a player can append "+1" or paste a special value. */
export function ClipField() {
    const { state, canEdit, actions } = useSheet();
    const path = joinPath(usePath(), "clipCur");
    const input = useRef<HTMLInputElement>(null);
    const raw = textAt(state, path);
    const numeric = canEdit && isCount(raw);
    const showArrows = numeric && raw.length <= 4;
    const label = t("sheet.termsArms.weaponField.clip.short");

    const timer = useRef<number>();
    const stop = useCallback(() => {
        window.clearTimeout(timer.current);
        window.removeEventListener("blur", stop);
    }, []);
    useLayoutEffect(() => stop, [showArrows, path, stop]);

    const step = (delta: number) => {
        // A held arrow can outlive the render that started it, including a remote edit.
        const current = textAt(state, path);
        const next = Number(current) + delta;
        if (!canEdit || !isCount(current) || !Number.isSafeInteger(next) || next < 0) return false;
        actions.change(path, String(next));
        return true;
    };

    const arrow = (delta: number, name: string) => (
        <button type="button" tabIndex={-1} aria-label={name}
            onPointerDown={e => {
                if (e.button !== 0 || !e.isPrimary) return;
                e.preventDefault();
                stop();
                input.current?.focus({ preventScroll: true });
                if (!step(delta)) return;
                const repeat = () => {
                    if (step(delta)) timer.current = window.setTimeout(repeat, 60);
                };
                window.addEventListener("blur", stop);
                timer.current = window.setTimeout(repeat, 400);
            }}
            onPointerLeave={stop} onPointerUp={stop} onPointerCancel={stop} onLostPointerCapture={stop}
            onClick={e => {
                // Assistive activation has no pointerdown. A pointer already stepped on press.
                if (e.detail === 0) step(delta);
            }} />
    );

    return (
        <span class="clip-amount">
            <TextField field="clipCur" inputRef={input} aria-label={label} onBlur={stop}
                onKeyDown={e => {
                    if (!numeric || e.isComposing || e.ctrlKey || e.altKey || e.metaKey || e.shiftKey) return;
                    if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return;
                    e.preventDefault();
                    step(e.key === "ArrowUp" ? 1 : -1);
                }} />
            {showArrows && (
                <span class="clip-spinner">
                    {arrow(1, t("sheet.weapons.clip.increase"))}
                    {arrow(-1, t("sheet.weapons.clip.decrease"))}
                </span>
            )}
        </span>
    );
}
