// The computeds of characteristics and skills: final values with overrides,
// bonuses and caps, and the difficulty of standard and custom skills.
import { computed } from "@preact/signals-core";
import { calculateBonusSuccesses, characteristicOverride, unnaturalRating } from "./characteristicRules";
import { characteristicCaps, lowestCap } from "./caps";
import { fatiguePenalty, skillDifficulty, skillRowName } from "./difficulty";
import { characteristicsOf, collectEntries, type Entry } from "../modifiers/entries";
import { resolveStackExpr } from "../modifiers/entryValues";
import { addItemComputeds } from "../core/state";
import type { SheetSignals } from "../schema/sheet";

type Characteristic = SheetSignals["characteristics"][string];
type CustomSkill = SheetSignals["customSkills"]["list"]["items"][string];

function attachCharacteristic(state: SheetSignals, key: string) {
    const char: Characteristic | undefined = state.characteristics?.[key];
    if (!char) return;

    const charFilter = (e: Entry) => characteristicsOf(state, e.name?.value).keys.has(key);

    char.calculatedValue = computed(() => {
        const override = characteristicOverride(collectEntries(state, 'char_override', charFilter), "overrideValue");
        const base = override?.value ?? (parseInt(char.value?.value, 10) || 0);

        let bonus = 0;
        for (const { entry, stacks } of collectEntries(state, 'char_bonus', charFilter)) {
            bonus += resolveStackExpr(entry.bonus?.value, stacks);
        }
        const cap = lowestCap(characteristicCaps(state, key));
        const raw = base + bonus;
        return cap ? Math.min(raw, cap.total) : raw;
    });

    char.calculatedUnnatural = computed(() => unnaturalRating(state, key).total);

    // An ordinary test counts the entries of all rolls and those "except" some;
    // domainRollBonus adjusts it for a roll of a domain.
    char.rollBonus = computed(() => {
        return collectEntries(state, 'roll_bonus', e => charFilter(e) && e.domainMode?.value !== 'only')
            .reduce((acc, { entry, stacks }) =>
                acc + resolveStackExpr(entry.rollBonus?.value, stacks), 0) - fatiguePenalty(state, key);
    });

    char.valueForRolls = computed(() =>
        char.calculatedValue.value + char.rollBonus.value
    );

    char.bonusSuccesses = computed(() =>
        calculateBonusSuccesses(char.calculatedUnnatural.value)
    );
}

function attachStandardSkill(state: SheetSignals, skillId: string, mapName: 'skillsLeft' | 'skillsRight') {
    const sk = state[mapName]?.[skillId];
    if (!sk || sk.difficulty) return;

    sk.difficulty = computed(() =>
        skillDifficulty(state, sk, sk.characteristic?.value || "WS", skillRowName(sk, skillId)));
}

function attachCustomSkill(state: SheetSignals, sk: CustomSkill) {
    sk.difficulty = computed(() => skillDifficulty(state, sk, sk.characteristic?.value || "WS", sk.name?.value));
}

export function attachCharacteristicComputeds(state: SheetSignals): void {
    for (const key of Object.keys(state.characteristics ?? {})) attachCharacteristic(state, key);
    for (const id of Object.keys(state.skillsLeft ?? {})) attachStandardSkill(state, id, 'skillsLeft');
    for (const id of Object.keys(state.skillsRight ?? {})) attachStandardSkill(state, id, 'skillsRight');
    addItemComputeds(state, { 'customSkills.list.items': attachCustomSkill });
}
