package roomws

import (
	"encoding/json"
	"fmt"
	"reflect"
	"testing"
	"testing/fstest"

	"charactersheet.iociveteres.net/internal/gamedata"
	"charactersheet.iociveteres.net/internal/models"
)

func TestOverlayObject(t *testing.T) {
	tests := []struct {
		name, base, top, want string
		wantErr               bool
	}{
		{
			name: "entry fields win, the rest comes from the base",
			base: `{"stacks":1,"enabled":true,"name":"old"}`,
			top:  `{"name":"Stunned","entries":{"items":{"e1":{"type":"char_bonus"}}}}`,
			want: `{"enabled":true,"entries":{"items":{"e1":{"type":"char_bonus"}}},"name":"Stunned","stacks":1}`,
		},
		{name: "null base", base: `null`, top: `{"name":"A"}`, want: `{"name":"A"}`},
		{name: "base is not an object", base: `[1]`, top: `{}`, wantErr: true},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			got, err := overlayObject(json.RawMessage(tt.base), json.RawMessage(tt.top))
			if tt.wantErr {
				if err == nil {
					t.Fatalf("want an error, got %s", got)
				}
				return
			}
			if err != nil {
				t.Fatal(err)
			}
			if string(got) != tt.want {
				t.Errorf("got %s, want %s", got, tt.want)
			}
		})
	}
}

func TestConditionsCollection(t *testing.T) {
	idx, skipped := gamedata.NewIndex[gamedata.Condition]([]json.RawMessage{
		json.RawMessage(`{"name":"Blinded","name_ru":"Ослепление","conditions":[{"type":"RollBonus","name":"BS","value":"-30"}]}`),
	})
	if skipped != nil {
		t.Fatal(skipped)
	}
	g := &gamedata.Catalog{Conditions: idx}

	got, err := searchCollection(g, "conditions", "ослеп")
	if err != nil {
		t.Fatal(err)
	}
	if want := `[{"name":"Blinded","name_ru":"Ослепление"}]`; string(got) != want {
		t.Errorf("search got %s, want %s", got, want)
	}

	changes, ok := getClientJSON(g, "conditions", "Blinded")
	if !ok {
		t.Fatal("Blinded not found")
	}
	var cond struct {
		Name    string `json:"name"`
		Entries struct {
			Items map[string]struct {
				Type      string `json:"type"`
				RollBonus string `json:"rollBonus"`
			} `json:"items"`
		} `json:"entries"`
	}
	if err := json.Unmarshal(changes, &cond); err != nil {
		t.Fatal(err)
	}
	if cond.Name != "Blinded" || len(cond.Entries.Items) != 1 {
		t.Errorf("apply got %s", changes)
	}
	for _, e := range cond.Entries.Items {
		if e.Type != "roll_bonus" || e.RollBonus != "-30" {
			t.Errorf("entry %+v", e)
		}
	}
}

func TestNamedDescriptionCollections(t *testing.T) {
	catalogs := gamedata.LoadFS(fstest.MapFS{
		"assets/diseases.json":         {Data: []byte(`[{"name":"Nurgle's Rot","name_ru":"Гниль Нургла","description":"Симптомы и лечение","page":471}]`)},
		"assets/mental_disorders.json": {Data: []byte(`[{"name":"Phobia","name_ru":"Фобия","description":"Тест W+0","roll":{"min":74,"max":77}}]`)},
	})
	bc, pf := catalogs[models.KindBlackCrusade], catalogs[models.KindPathfinderCrusade]
	for _, tt := range []struct {
		collection, en, ru, wantSearch, wantApply string
	}{
		{"diseases", "rot", "ГНиЛЬ", `[{"name":"Nurgle's Rot","name_ru":"Гниль Нургла"}]`, `{"name":"Nurgle's Rot","description":"Симптомы и лечение"}`},
		{"mentalDisorders", "phob", "ФОБ", `[{"name":"Phobia","name_ru":"Фобия"}]`, `{"name":"Phobia","description":"Тест W+0"}`},
	} {
		t.Run(tt.collection, func(t *testing.T) {
			for _, query := range []string{tt.en, tt.ru} {
				got, err := searchCollection(bc, tt.collection, query)
				if err != nil || string(got) != tt.wantSearch {
					t.Errorf("search %q = %s, %v; want %s", query, got, err, tt.wantSearch)
				}
				got, err = searchCollection(pf, tt.collection, query)
				if err != nil || string(got) != "[]" {
					t.Errorf("Pathfinder search %q = %s, %v; want []", query, got, err)
				}
			}
			var entries []gamedata.CollectionEntry
			if err := json.Unmarshal([]byte(tt.wantSearch), &entries); err != nil {
				t.Fatal(err)
			}
			if got, ok := getClientJSON(bc, tt.collection, entries[0].Name); !ok || string(got) != tt.wantApply {
				t.Errorf("apply = %s, %v; want %s", got, ok, tt.wantApply)
			}
		})
	}
}

func TestMutationAutocomplete(t *testing.T) {
	catalogs := gamedata.LoadFS(fstest.MapFS{
		"assets/mutations.json": {Data: []byte(`[
			{"name":"Wings (Fly)","name_ru":"Крылья (Мухи)","aliases":["Fly Wings","Крылья Мухи"],"description":"Flyer (A.b)"},
			{"name":"Infernal Squire (Nurgle)","name_ru":"Инфернальный Оруженосец (Нургл)","description":"Plaguebearer"},
			{"name":"Infernal Squire (Khorne)","name_ru":"Инфернальный Оруженосец (Кхорн)","description":"Bloodletter"},
			{"name":"Face of Tzeentch","name_ru":"Лик Тзинча","description":"Deceive and Scrutiny","conditions":[
				{"type":"SkillBonus","name":"Deceive","value":10},
				{"type":"SkillBonus","name":"Scrutiny","value":10}
			]}
		]`)},
	})
	bc := catalogs[models.KindBlackCrusade]
	for _, query := range []string{"Fly Wings", "КРЫЛЬЯ МУХИ", "Крылья (Мухи)"} {
		got, err := searchCollection(bc, "mutations", query)
		if want := `[{"name":"Wings (Fly)","name_ru":"Крылья (Мухи)"}]`; err != nil || string(got) != want {
			t.Errorf("search %q = %s, %v; want %s", query, got, err, want)
		}
	}
	pf := catalogs[models.KindPathfinderCrusade]
	if got, err := searchCollection(pf, "mutations", "wings"); err != nil || string(got) != "[]" {
		t.Errorf("Pathfinder search = %s, %v; want []", got, err)
	}
	raw, found := getClientJSON(bc, "mutations", "Infernal Squire (Khorne)")
	var squire map[string]any
	want := map[string]any{
		"name": "Infernal Squire (Khorne)", "description": "Bloodletter",
		"entries": map[string]any{"items": map[string]any{}, "layouts": map[string]any{}},
	}
	if !found || json.Unmarshal(raw, &squire) != nil || !reflect.DeepEqual(squire, want) {
		t.Errorf("apply to the sheet = %s, %v", raw, found)
	}
	if got, err := searchCollection(bc, "mutations", "Лик Тзинча"); err != nil || string(got) != `[{"name":"Face of Tzeentch","name_ru":"Лик Тзинча"}]` {
		t.Errorf("search with conditions = %s, %v", got, err)
	}
	got, ok := getClientJSON(bc, "mutations", "Face of Tzeentch")
	var gift models.Mutation
	if !ok || json.Unmarshal(got, &gift) != nil || len(gift.ConditionEntries.Items) != 2 {
		t.Fatalf("apply with conditions = %s, %v", got, ok)
	}
	for id, entry := range gift.ConditionEntries.Items {
		pos, laidOut := gift.ConditionEntries.Layouts[id]
		if !laidOut || pos.ColIndex != 0 || pos.RowIndex < 0 || pos.RowIndex > 1 {
			t.Fatalf("entry at %v: %+v", pos, entry)
		}
		want := []string{"Deceive", "Scrutiny"}[pos.RowIndex]
		if entry.Type != "skill_bonus" || entry.Name != want || entry.SkillBonus != "10" {
			t.Errorf("entry at %v = %+v, want %s +10", pos, entry, want)
		}
	}
}

func TestMutationAutocompleteRanksExactAliasBeforePrefixes(t *testing.T) {
	var entries []json.RawMessage
	for i := 1; i <= 20; i++ {
		entries = append(entries, json.RawMessage(fmt.Sprintf(`{"name":"Blood Substitution %d"}`, i)))
	}
	entries = append(entries, json.RawMessage(`{"name":"Vampiric Addiction (Blood)","aliases":["Blood"]}`))
	data, err := json.Marshal(entries)
	if err != nil {
		t.Fatal(err)
	}
	catalogs := gamedata.LoadFS(fstest.MapFS{"assets/mutations.json": {Data: data}})
	got, err := searchCollection(catalogs[models.KindBlackCrusade], "mutations", "Blood")
	if err != nil {
		t.Fatal(err)
	}
	var results []gamedata.CollectionEntry
	if err := json.Unmarshal(got, &results); err != nil {
		t.Fatal(err)
	}
	if len(results) != 10 || results[0].Name != "Vampiric Addiction (Blood)" {
		t.Fatalf("want 10 results starting with Vampiric Addiction (Blood), got %s", got)
	}
	for i, entry := range results[1:] {
		if want := fmt.Sprintf("Blood Substitution %d", i+1); entry.Name != want {
			t.Errorf("result %d = %q, want %q", i+2, entry.Name, want)
		}
	}
}

// gamedata.Load leaves a collection whose asset file is missing, or was
// skipped as malformed, as a nil index.
func TestCollectionsWithoutAsset(t *testing.T) {
	g := gamedata.LoadFS(fstest.MapFS{"assets/placeholder.json": {Data: []byte(`[]`)}})[models.KindBlackCrusade]
	for _, c := range []string{"advancements", "conditions", "gear", "cybernetics", "diseases", "melee", "mentalDisorders", "mutations", "psychicPowers", "ranged", "techPowers", "materials", "inlays", "enchantments", "talents", "traits", "powerShields"} {
		got, err := searchCollection(g, c, "a")
		if err != nil || string(got) != "[]" {
			t.Errorf("%s: search got %s, %v", c, got, err)
		}
		if _, ok := getClientJSON(g, c, "a"); ok {
			t.Errorf("%s: apply found an entry", c)
		}
	}
	// The client gets a validation error.
	if got, err := searchCollection(g, "spells", "a"); err == nil {
		t.Errorf("spells: search got %s", got)
	}
}

// An Arts spell of the autocomplete, «Delude (Bard)», is a spell entry with
// the Arts type in its Subtypes, a level and its test as text, no roll
// (_prd/pathfinder_gamedata/spells.md). The sheet builds the roll from the
// test into the new item it sends; the apply lays the entry over that item,
// so the roll stays the sheet's and the content keeps all the fields.
func TestArtsSpellApply(t *testing.T) {
	idx, skipped := gamedata.NewIndex[gamedata.PsychicPower]([]json.RawMessage{
		json.RawMessage(`{"name":"Delude (Bard)","subtypes":"Иллюзия, Arts (Bard)","level":1,"psychotest":"Deceive(F) -10 vs W +0","sustained":"Свободное действие"}`),
	})
	if skipped != nil {
		t.Fatal(skipped)
	}
	entry, ok := getClientJSON(&gamedata.Catalog{PsychicPowers: idx}, "psychicPowers", "Delude (Bard)")
	if !ok {
		t.Fatal("Delude (Bard) not found")
	}
	base := `{"name":"","subtypes":"","level":0,"prepared":false,"sustain":{"copies":0,"pr":0,"free":false},` +
		`"roll":{"testOption":"o1","modifier":-10,"effectivePR":0,"kickPR":0,"safe":false,"skill":"deceive","characteristic":"F",` +
		`"extra1":{"name":"","value":0,"enabled":false}}}`
	merged, err := overlayObject(json.RawMessage(base), entry)
	if err != nil {
		t.Fatal(err)
	}

	var power models.PsychicPower
	if err := json.Unmarshal(merged, &power); err != nil {
		t.Fatal(err)
	}
	if power.Name != "Delude (Bard)" || power.Subtypes != "Иллюзия, Arts (Bard)" || power.Level != 1 || power.Psychotest != "Deceive(F) -10 vs W +0" {
		t.Errorf("spell %+v", power)
	}
	if power.Roll == nil {
		t.Fatalf("no roll in %s", merged)
	}
	want := models.PsychicPowerRoll{TestOption: "o1", Modifier: -10, Skill: "deceive", Characteristic: "F"}
	if *power.Roll != want {
		t.Errorf("roll %+v, want the sheet's %+v", *power.Roll, want)
	}

	out, err := json.Marshal(power)
	if err != nil {
		t.Fatal(err)
	}
	var back map[string]json.RawMessage
	if err := json.Unmarshal(out, &back); err != nil {
		t.Fatal(err)
	}
	if string(back["level"]) != "1" || string(back["sustain"]) != `{"copies":0,"pr":0,"free":false}` {
		t.Errorf("content %s", out)
	}
}

// kindAssets has a Black Crusade catalog in the root and a Pathfinder one
// without talents.
var kindAssets = fstest.MapFS{
	"assets/psychic_powers.json":                    {Data: []byte(`[{"name":"Fearful Aura","type":"Telepathy"}]`)},
	"assets/talents.json":                           {Data: []byte(`[{"name":"Ambidextrous"}]`)},
	"assets/pathfinder_crusade/psychic_powers.json": {Data: []byte(`[{"name":"Fear","type":"Иллюзия"}]`)},
	"assets/pathfinder_crusade/materials.json": {Data: []byte(`[{"name":"Mithral","entryType":"Металл"},
		{"name":"Oak","entryType":"Дерево"},{"name":"Quartz","entryType":"Инкрустация","capacityBonus":1}]`)},
}

func resultNames(t *testing.T, msg map[string]any) []string {
	t.Helper()
	results, ok := msg["results"].([]any)
	if !ok {
		t.Fatalf("no results in %v", msg)
	}
	names := []string{}
	for _, r := range results {
		names = append(names, r.(map[string]any)["name"].(string))
	}
	return names
}

func TestAutocompleteSearchesTheSheetKind(t *testing.T) {
	b := newBestiaryPages(t)
	b.server.Gamedata = gamedata.LoadFS(kindAssets)
	tab := b.dial(ownerID)

	tests := []struct {
		name, kind, collection, query string
		want                          []string
	}{
		// Clients loaded before the kinds send none.
		{"no kind is black crusade", "", "psychicPowers", "fear", []string{"Fearful Aura"}},
		{"black crusade", "black_crusade", "psychicPowers", "fear", []string{"Fearful Aura"}},
		{"pathfinder finds its own spells only", "pathfinder_crusade", "psychicPowers", "fear", []string{"Fear"}},
		{"black crusade talents", "black_crusade", "talents", "amb", []string{"Ambidextrous"}},
		{"pathfinder without the file", "pathfinder_crusade", "talents", "amb", []string{}},
		// The sheet lists them as a select would; the gems are the inlays'.
		{"an empty query lists all materials", "pathfinder_crusade", "materials", "", []string{"Mithral", "Oak"}},
	}
	for i, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			eventID := string(rune('a' + i))
			msg, _ := json.Marshal(map[string]string{
				"type": "autocomplete", "eventID": eventID, "kind": tt.kind, "collection": tt.collection, "query": tt.query,
			})
			tab.send(string(msg))
			got := resultNames(t, tab.expect("autocompleteResult", eventID))
			if !reflect.DeepEqual(got, tt.want) {
				t.Errorf("got %q, want %q", got, tt.want)
			}
		})
	}

	tab.send(`{"type":"autocomplete","eventID":"z","kind":"warhammer","collection":"psychicPowers","query":"fear"}`)
	expectRefused(t, tab, "z")
}

func TestAutocompleteApplyTakesTheSheetKind(t *testing.T) {
	b := newBestiaryPages(t)
	b.server.Gamedata = gamedata.LoadFS(kindAssets)
	tab := b.dial(ownerID)

	tab.send(`{"type":"autocompleteApply","eventID":"a1","sheetID":"40","path":"psykana.powers.items.p1","kind":"pathfinder_crusade","collection":"psychicPowers","name":"Fear","base":{}}`)
	msg := tab.expect("autocompleteApplied", "a1")
	if changes, _ := msg["changes"].(map[string]any); changes["type"] != "Иллюзия" {
		t.Errorf("got %v, want the Pathfinder entry", msg)
	}

	tab.send(`{"type":"autocompleteApply","eventID":"a2","sheetID":"40","path":"psykana.powers.items.p1","kind":"pathfinder_crusade","collection":"psychicPowers","name":"Fearful Aura","base":{}}`)
	if resp := tab.expect("response", "a2"); resp["OK"] != false || resp["code"] != "not_found" {
		t.Errorf("got %v, want the Black Crusade entry not found", resp)
	}

	tab.send(`{"type":"autocompleteApply","eventID":"a3","sheetID":"40","path":"psykana.powers.items.p1","kind":"warhammer","collection":"psychicPowers","name":"Fear","base":{}}`)
	expectRefused(t, tab, "a3")
}

// The sheet builds a spell's roll from its test text when it is picked, so the
// search hands the text over.
func TestPsychicPowerSearchHasPsychotest(t *testing.T) {
	g := gamedata.LoadFS(fstest.MapFS{
		"assets/psychic_powers.json": {Data: []byte(`[{"name":"Terrify","psychotest":"W–20 vs W+0"},{"name":"Telepathy"}]`)},
	})[models.KindBlackCrusade]

	got, err := searchCollection(g, "psychicPowers", "te")
	if err != nil {
		t.Fatal(err)
	}
	if want := `[{"name":"Terrify","type":"","psychotest":"W–20 vs W+0"},{"name":"Telepathy","type":""}]`; string(got) != want {
		t.Errorf("search got %s, want %s", got, want)
	}
}
