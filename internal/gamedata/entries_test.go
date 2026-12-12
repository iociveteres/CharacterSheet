package gamedata

import (
	"bytes"
	"encoding/json"
	"reflect"
	"strings"
	"testing"

	"charactersheet.iociveteres.net/internal/models"
)

func TestToConditionEntry(t *testing.T) {
	tests := []struct {
		asset string
		want  models.ConditionEntry
	}{
		{
			`{"type":"CharacteristicBonus","name":"WS","value":"5X+5","unnatural":"1"}`,
			models.ConditionEntry{Type: "char_bonus", Name: "WS", Bonus: "5X+5", UnnaturalBonus: "1"},
		},
		{
			`{"type":"CharacteristicCap","name":"Ag","value":"30"}`,
			models.ConditionEntry{Type: "char_cap", Name: "Ag", Cap: "30"},
		},
		{
			`{"type":"CharacteristicOverride","name":"S","value":"60","unnatural":"4"}`,
			models.ConditionEntry{Type: "char_override", Name: "S", OverrideValue: "60", OverrideUnnatural: "4"},
		},
		{
			`{"type":"RollBonus","name":"BS","value":"-20"}`,
			models.ConditionEntry{Type: "roll_bonus", Name: "BS", RollBonus: "-20"},
		},
		{
			`{"type":"RollBonus","name":"W","value":"-10","except":["psychic"]}`,
			models.ConditionEntry{Type: "roll_bonus", Name: "W", RollBonus: "-10",
				DomainMode: "except", Domains: models.RollDomains{Psychic: true}},
		},
		{
			`{"type":"RollBonus","value":"10","only":["melee","ranged"]}`,
			models.ConditionEntry{Type: "roll_bonus", Name: "Any", RollBonus: "10",
				DomainMode: "only", Domains: models.RollDomains{Melee: true, Ranged: true}},
		},
		{
			`{"type":"RollBonus","value":"20","only":["compensation","techPower"],"except":[]}`,
			models.ConditionEntry{Type: "roll_bonus", Name: "Any", RollBonus: "20",
				DomainMode: "only", Domains: models.RollDomains{Compensation: true, TechPower: true}},
		},
		// A named bonus keeps its name; one without domains stays unnamed for the player to fill in.
		{
			`{"type":"RollBonus","name":"WS, BS","value":"-10","except":["ranged"]}`,
			models.ConditionEntry{Type: "roll_bonus", Name: "WS, BS", RollBonus: "-10",
				DomainMode: "except", Domains: models.RollDomains{Ranged: true}},
		},
		// Empty lists limit nothing.
		{
			`{"type":"RollBonus","name":"BS","value":"5","only":[],"except":null}`,
			models.ConditionEntry{Type: "roll_bonus", Name: "BS", RollBonus: "5"},
		},
		// Only a roll bonus has domains.
		{
			`{"type":"SkillBonus","name":"Dodge","value":"-X","only":["melee"]}`,
			models.ConditionEntry{Type: "skill_bonus", Name: "Dodge", SkillBonus: "-X"},
		},
		{
			`{"type":"SkillBonus","name":"Dodge","value":"-X"}`,
			models.ConditionEntry{Type: "skill_bonus", Name: "Dodge", SkillBonus: "-X"},
		},
		{
			`{"type":"AblativeWounds","value":"0.5X▲"}`,
			models.ConditionEntry{Type: "ablative_wounds", AblativeWounds: "0.5X▲"},
		},
		{
			`{"type":"InitiativeBonus","value":"2"}`,
			models.ConditionEntry{Type: "initiative_bonus", InitiativeBonus: "2"},
		},
		{
			`{"type":"MovementBonus","value":"-1"}`,
			models.ConditionEntry{Type: "movement_bonus", MovementBonus: "-1"},
		},
		{
			`{"type":"BonusAP","apType":"Machine","value":"2"}`,
			models.ConditionEntry{Type: "bonus_ap", APType: "machine", APValue: "2"},
		},
		{
			`{"type":"UnnaturalRating","name":"S","value":2}`,
			models.ConditionEntry{Type: "unnatural_rating", Name: "S", UnnaturalBonus: "2"},
		},
		{
			`{"type":"UnnaturalRating","name":"S, T","value":"+0.5X▲"}`,
			models.ConditionEntry{Type: "unnatural_rating", Name: "S, T", UnnaturalBonus: "+0.5X▲"},
		},
		{
			`{"type":"BonusAP","apType":"Natural","value":"2/+1"}`,
			models.ConditionEntry{Type: "bonus_ap", APType: "natural", APValue: "2/+1"},
		},
		{
			`{"type":"BonusAP","apType":"other","value":"2X"}`,
			models.ConditionEntry{Type: "bonus_ap", APType: "other", APValue: "2X"},
		},
		// Types without a name drop one the asset has: the sheet hides that field.
		{
			`{"type":"AblativeWounds","name":"W","value":"3"}`,
			models.ConditionEntry{Type: "ablative_wounds", AblativeWounds: "3"},
		},
		// Missing fields stay empty for the player to fill in.
		{
			`{"type":"CharacteristicBonus"}`,
			models.ConditionEntry{Type: "char_bonus"},
		},
		{
			`{"type":"BonusAP","value":"1"}`,
			models.ConditionEntry{Type: "bonus_ap", APValue: "1"},
		},
		{
			`{"type":"RollBonus","name":null,"value":-10}`,
			models.ConditionEntry{Type: "roll_bonus", RollBonus: "-10"},
		},
		{
			`{"type":"WeaponBonus","name":"This item","field":"balance","value":"1"}`,
			models.ConditionEntry{Type: "weapon_bonus", Name: "This item", WeaponField: "balance", WeaponBonus: "1"},
		},
		{
			`{"type":"CharacteristicCapBonus","name":"A","value":"20"}`,
			models.ConditionEntry{Type: "char_cap_bonus", Name: "A", CapBonus: "20"},
		},
	}
	for _, tt := range tests {
		t.Run(tt.asset, func(t *testing.T) {
			var a assetConditionEntry
			if err := json.Unmarshal([]byte(tt.asset), &a); err != nil {
				t.Fatal(err)
			}
			got, err := toConditionEntry(a)
			if err != nil {
				t.Fatal(err)
			}
			if got != tt.want {
				t.Errorf("got %+v, want %+v", got, tt.want)
			}
		})
	}
}

// A weapon entry without a known field fails: the sheet would read it as rng.
func TestToConditionEntryUnknownWeaponField(t *testing.T) {
	for _, field := range []string{"", "range", "Balance"} {
		a := assetConditionEntry{Type: "WeaponBonus", Name: "Melee", Field: assetString(field), Value: "1"}
		if e, err := toConditionEntry(a); err == nil {
			t.Errorf("field %q converted to %+v", field, e)
		}
	}
}

func TestToConditionEntryUnknownType(t *testing.T) {
	for _, typ := range []string{"", "Frenzy", "characteristicBonus", "ablativeWounds", "char_bonus"} {
		if e, err := toConditionEntry(assetConditionEntry{Type: typ, Name: "WS", Value: "10"}); err == nil {
			t.Errorf("type %q converted to %+v", typ, e)
		}
	}
}

func TestConditionsFromRaw(t *testing.T) {
	tests := []struct {
		name        string
		raw         string
		wantTypes   []string
		wantSkipped []string
	}{
		{name: "no field", raw: `{"name":"A"}`},
		{name: "null", raw: `{"conditions":null}`},
		{name: "empty object, as older assets write it", raw: `{"conditions":{}}`},
		{name: "empty array", raw: `{"conditions":[]}`},
		{
			name:      "keeps the order",
			raw:       `{"conditions":[{"type":"RollBonus","name":"BS","value":"-20"},{"type":"CharacteristicBonus","name":"WS","value":"5"}]}`,
			wantTypes: []string{"roll_bonus", "char_bonus"},
		},
		{
			name:        "skips an unknown type",
			raw:         `{"conditions":[{"type":"Teleport","value":"1"},{"type":"MovementBonus","value":"1"}]}`,
			wantTypes:   []string{"movement_bonus"},
			wantSkipped: []string{`entry 0: unknown type "Teleport"`},
		},
		{
			name: "skips a roll bonus with an unknown domain",
			raw: `{"conditions":[{"type":"RollBonus","name":"W","value":"-10","only":["fear"]},` +
				`{"type":"RollBonus","name":"W","value":"-10","except":["psychic","Melee"]},{"type":"MovementBonus","value":"1"}]}`,
			wantTypes:   []string{"movement_bonus"},
			wantSkipped: []string{`entry 0: unknown roll domain "fear"`, `entry 1: unknown roll domain "Melee"`},
		},
		{
			name:        "skips a roll bonus with both only and except",
			raw:         `{"conditions":[{"type":"RollBonus","value":"10","only":["melee"],"except":["psychic"]}]}`,
			wantSkipped: []string{"entry 0: both only and except"},
		},
		{
			name:        "skips an entry that is not an object",
			raw:         `{"conditions":["WS +10",{"type":"MovementBonus","value":"1"}]}`,
			wantTypes:   []string{"movement_bonus"},
			wantSkipped: []string{"entry 0: "},
		},
		{
			name:        "skips a value that is not a string",
			raw:         `{"conditions":[{"type":"MovementBonus","value":[1]}]}`,
			wantSkipped: []string{"entry 0: "},
		},
		{
			name:        "skips conditions that are not an array",
			raw:         `{"conditions":"WS +10"}`,
			wantSkipped: []string{"conditions is not an array"},
		},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			c := conditionsFromRaw(json.RawMessage(tt.raw))
			var types []string
			for _, e := range c.entries {
				types = append(types, e.Type)
			}
			if !reflect.DeepEqual(types, tt.wantTypes) {
				t.Errorf("types %v, want %v", types, tt.wantTypes)
			}
			if len(c.skipped) != len(tt.wantSkipped) {
				t.Fatalf("skipped %q, want %q", c.skipped, tt.wantSkipped)
			}
			for i, s := range c.skipped {
				if !strings.HasPrefix(s, tt.wantSkipped[i]) {
					t.Errorf("skipped[%d] = %q, want prefix %q", i, s, tt.wantSkipped[i])
				}
			}
		})
	}
}

func TestAssetConditionsGrid(t *testing.T) {
	c := conditionsFromRaw(json.RawMessage(`{"conditions":[
		{"type":"RollBonus","name":"BS","value":"-20"},
		{"type":"CharacteristicBonus","name":"WS","value":"5"},
		{"type":"AblativeWounds","value":"2"}]}`))

	g := c.grid()
	if len(g.Items) != 3 || len(g.Layouts) != 3 {
		t.Fatalf("got %d items and %d layouts, want 3", len(g.Items), len(g.Layouts))
	}
	byRow := make(map[int]string)
	for id, pos := range g.Layouts {
		if pos.ColIndex != 0 {
			t.Errorf("%s in column %d", id, pos.ColIndex)
		}
		byRow[pos.RowIndex] = g.Items[id].Type
	}
	want := map[int]string{0: "roll_bonus", 1: "char_bonus", 2: "ablative_wounds"}
	if !reflect.DeepEqual(byRow, want) {
		t.Errorf("rows %v, want %v", byRow, want)
	}

	for id := range c.grid().Items {
		if _, ok := g.Items[id]; ok {
			t.Errorf("id %s repeats between calls", id)
		}
	}
}

// entriesOf decodes the "entries" grid of a ClientJSON result.
func entriesOf(t *testing.T, raw json.RawMessage) (map[string]json.RawMessage, models.ItemGrid[models.ConditionEntry]) {
	t.Helper()
	var m map[string]json.RawMessage
	if err := json.Unmarshal(raw, &m); err != nil {
		t.Fatal(err)
	}
	var g models.ItemGrid[models.ConditionEntry]
	if err := json.Unmarshal(m["entries"], &g); err != nil {
		t.Fatalf("entries %s: %v", m["entries"], err)
	}
	return m, g
}

func TestGearAndCyberneticsClientJSON(t *testing.T) {
	gear, skipped := NewIndex[Gear]([]json.RawMessage{
		json.RawMessage(`{"name":"Flak Armour","entryType":"armour","weight":5,"conditions":[{"type":"CharacteristicCap","name":"Ag","value":"40"},{"type":"InitiativeBonus","value":"-1"}]}`),
		json.RawMessage(`{"name":"Rope","weight":1,"conditions":{}}`),
	})
	if skipped != nil {
		t.Fatal(skipped)
	}
	m, g := entriesOf(t, gear.GetByName("flak armour").ClientJSON())
	if _, ok := m["conditions"]; ok {
		t.Error("conditions is still there")
	}
	if string(m["carried"]) != "true" || string(m["weight"]) != "5" || string(m["entryType"]) != `"armour"` {
		t.Errorf("fields did not pass through: %v", m)
	}
	if len(g.Items) != 2 {
		t.Errorf("got %d entries, want 2", len(g.Items))
	}
	for _, e := range g.Items {
		if e.Type != "char_cap" && e.Type != "initiative_bonus" {
			t.Errorf("entry %+v", e)
		}
	}

	_, g = entriesOf(t, gear.GetByName("Rope").ClientJSON())
	if g.Items == nil || g.Layouts == nil || len(g.Items) != 0 {
		t.Errorf("want an empty grid, got %+v", g)
	}

	cyber, skipped := NewIndex[Cybernetics]([]json.RawMessage{
		json.RawMessage(`{"name":"Subskin Armour","conditions":[{"type":"BonusAP","apType":"machine","value":"2"}]}`),
	})
	if skipped != nil {
		t.Fatal(skipped)
	}
	m, g = entriesOf(t, cyber.GetByName("Subskin Armour").ClientJSON())
	if _, ok := m["carried"]; ok {
		t.Error("an implant got carried")
	}
	for _, e := range g.Items {
		if e != (models.ConditionEntry{Type: "bonus_ap", APType: "machine", APValue: "2"}) {
			t.Errorf("entry %+v", e)
		}
	}
}

func TestGearClientJSONMakesModsOfTheUpgrades(t *testing.T) {
	gear, skipped := NewIndex[Gear]([]json.RawMessage{
		json.RawMessage(`{"name":"Void Suit","armour":{"ap":{"head":"3"},"special":"Sealed","upgrades":"Insulated, Thermal"}}`),
		json.RawMessage(`{"name":"Rope","weight":1}`),
	})
	if skipped != nil {
		t.Fatal(skipped)
	}
	m, _ := entriesOf(t, gear.GetByName("Void Suit").ClientJSON())
	var armour models.GearArmour
	if err := json.Unmarshal(m["armour"], &armour); err != nil {
		t.Fatal(err)
	}
	if armour.AP.Head != "3" || armour.Special != "Sealed" {
		t.Errorf("armour fields did not pass through: %s", m["armour"])
	}
	if len(armour.Mods.Items) != 2 || armour.Mods.Items["mod-1"].Name != "Insulated" || armour.Mods.Items["mod-2"].Name != "Thermal" {
		t.Errorf("mods %+v", armour.Mods)
	}
	if bytes.Contains(m["armour"], []byte("upgrades")) {
		t.Errorf("upgrades is still there: %s", m["armour"])
	}

	m, _ = entriesOf(t, gear.GetByName("Rope").ClientJSON())
	if _, ok := m["armour"]; ok {
		t.Errorf("an item without armour got one: %s", m["armour"])
	}
}

func TestArmourModClientJSON(t *testing.T) {
	mods, skipped := NewIndex[ArmourMod]([]json.RawMessage{
		json.RawMessage(`{"name":"Reflective","name_ru":"Отражающая","entryType":"Reinforcement","weight":0,"conditions":[{"type":"SkillBonus","name":"Stealth","value":"-15"}]}`),
	})
	if skipped != nil {
		t.Fatal(skipped)
	}
	m, g := entriesOf(t, mods.GetByName("reflective").ClientJSON())
	if _, ok := m["conditions"]; ok {
		t.Error("conditions is still there")
	}
	if _, ok := m["carried"]; ok {
		t.Error("a mod got carried")
	}
	for _, e := range g.Items {
		if e != (models.ConditionEntry{Type: "skill_bonus", Name: "Stealth", SkillBonus: "-15"}) {
			t.Errorf("entry %+v", e)
		}
	}
	if len(g.Items) != 1 {
		t.Errorf("got %d entries, want 1", len(g.Items))
	}
}

func TestWeaponModClientJSON(t *testing.T) {
	mods, skipped := NewIndex[WeaponModEntry]([]json.RawMessage{
		json.RawMessage(`{"name":"Weighted","name_ru":"Утяжелённое","entryType":"Рукопашное","weight":0,"weightFactor":1.2,"conditions":[` +
			`{"type":"WeaponBonus","name":"This item","field":"hit","value":"-10"},` +
			`{"type":"WeaponBonus","name":"This item","field":"parry","value":"-10"},` +
			`{"type":"WeaponBonus","name":"This item","field":"aim","value":"+10"}]}`),
		json.RawMessage(`{"name":"Suspensors","weightFactor":0}`),
		json.RawMessage(`{"name":"Scope","weight":0.5}`),
	})
	if skipped != nil {
		t.Fatal(skipped)
	}
	m, g := entriesOf(t, mods.GetByName("weighted").ClientJSON())
	if _, ok := m["conditions"]; ok {
		t.Error("conditions is still there")
	}
	if string(m["weightFactor"]) != "1.2" {
		t.Errorf("weightFactor %s, want 1.2", m["weightFactor"])
	}
	want := []models.ConditionEntry{
		{Type: "weapon_bonus", Name: "This item", WeaponField: "hit", WeaponBonus: "-10"},
		{Type: "weapon_bonus", Name: "This item", WeaponField: "parry", WeaponBonus: "-10"},
	}
	if len(g.Items) != len(want) {
		t.Fatalf("got %d entries, want %d", len(g.Items), len(want))
	}
	for _, w := range want {
		found := false
		for _, e := range g.Items {
			found = found || e == w
		}
		if !found {
			t.Errorf("no entry %+v in %+v", w, g.Items)
		}
	}
	if got := mods.GetByName("weighted").skippedConditions(); len(got) != 1 || !strings.Contains(got[0], "aim") {
		t.Errorf("skipped %q, want the entry of field aim", got)
	}

	// A factor of 0 is weightless; a missing one is sent as 1, so the pick resets the factor of the mod it replaces.
	for name, factor := range map[string]string{"Suspensors": "0", "Scope": "1"} {
		m, _ := entriesOf(t, mods.GetByName(name).ClientJSON())
		if string(m["weightFactor"]) != factor {
			t.Errorf("%s: weightFactor %s, want %s", name, m["weightFactor"], factor)
		}
	}
}

func TestRangedClientJSONPutsTheUpgradesInTheDescription(t *testing.T) {
	ranged, skipped := NewIndex[Ranged]([]json.RawMessage{
		json.RawMessage(`{"name":"Hunting Rifle","special":"Reliable","description":"Long barrel.","upgrades":"+Scope, Silencer"}`),
		json.RawMessage(`{"name":"Flintlock Pistol","description":"Old.","upgrades":"–"}`),
	})
	if skipped != nil {
		t.Fatal(skipped)
	}
	for name, want := range map[string]string{
		"Hunting Rifle":    "Long barrel.\n\nUpgrades: +Scope, Silencer",
		"Flintlock Pistol": "Old.",
	} {
		var got map[string]any
		if err := json.Unmarshal(ranged.GetByName(name).ClientJSON(), &got); err != nil {
			t.Fatal(err)
		}
		if got["description"] != want {
			t.Errorf("%s: description %q, want %q", name, got["description"], want)
		}
		if _, ok := got["upgrades"]; ok {
			t.Errorf("%s: upgrades is still there", name)
		}
	}
	if !bytes.Contains(ranged.GetByName("Hunting Rifle").ClientJSON(), []byte(`"special":"Reliable"`)) {
		t.Error("special did not pass through")
	}
}
