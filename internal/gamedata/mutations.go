package gamedata

import (
	"encoding/json"

	"charactersheet.iociveteres.net/internal/models"
)

// Mutation is an autocomplete entry for a mutation or a patron gift.
type Mutation struct {
	NamedDescription
	conditions assetConditions
}

func (m *Mutation) initRaw(raw json.RawMessage) {
	m.NamedDescription.initRaw(raw)
	m.conditions = conditionsFromRaw(raw)
}

func (m *Mutation) skippedConditions() []string { return m.conditions.skipped }

func (m *Mutation) ClientJSON() json.RawMessage {
	out, _ := json.Marshal(models.Mutation{
		Name:             m.Name,
		Description:      m.Description,
		ConditionEntries: m.conditions.grid(),
	})
	return out
}

type MutationIndex = Index[Mutation, *Mutation]
