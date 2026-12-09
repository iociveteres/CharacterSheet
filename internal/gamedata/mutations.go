package gamedata

import "encoding/json"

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
	return withEntries(m.NamedDescription.ClientJSON(), m.conditions, nil)
}

type MutationIndex = Index[Mutation, *Mutation]
