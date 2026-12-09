package gamedata

import (
	"encoding/json"
	"slices"
	"testing"
)

func TestIndexSearchRanksNameMatches(t *testing.T) {
	idx, skipped := NewIndex[NamedDescription]([]json.RawMessage{
		json.RawMessage(`{"name":"Cold Blood"}`),
		json.RawMessage(`{"name":"Blood Moon"}`),
		json.RawMessage(`{"name":"Vampiric Addiction (Blood)","aliases":["Bloodthirst","Blood"]}`),
		json.RawMessage(`{"name":"Blood Pact","aliases":["Blood"]}`),
		json.RawMessage(`{"name":"Life Essence","name_ru":"Blood"}`),
		json.RawMessage(`{"name":"Coagulation","name_ru":"Blood flow"}`),
		json.RawMessage(`{"name":"Blood","name_ru":"Blood","aliases":["Blood"]}`),
		json.RawMessage(`{"name":"Leech Ritual","aliases":["Bloodletting"]}`),
		json.RawMessage(`{"name":"Vital Fluid","aliases":["Pure Blood"]}`),
		json.RawMessage(`{"name":"Smoke"}`),
	})
	if len(skipped) != 0 {
		t.Fatal(skipped)
	}

	var got []string
	for _, entry := range idx.Search("  bLoOd  ", 10) {
		got = append(got, entry.Name)
	}
	want := []string{
		"Blood", "Life Essence", "Vampiric Addiction (Blood)", "Blood Pact",
		"Blood Moon", "Coagulation", "Leech Ritual", "Cold Blood", "Vital Fluid",
	}
	if !slices.Equal(got, want) {
		t.Errorf("Search = %q, want %q", got, want)
	}
}
