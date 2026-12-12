package gamedata

import (
	"encoding/json"
	"strings"

	"charactersheet.iociveteres.net/internal/models"
)

// NamedDescription is a rulebook entry that fills a name and a description.
type NamedDescription struct {
	CollectionEntry
	Description string   `json:"description"`
	Aliases     []string `json:"aliases,omitempty"`
}

func (e *NamedDescription) initRaw(raw json.RawMessage) {
	e.CollectionEntry.initRaw(raw)
	for _, alias := range e.Aliases {
		e.aliasesLower = append(e.aliasesLower, strings.ToLower(alias))
	}
}

// MarshalJSON sends the names in search results. The description is fetched on pick.
func (e NamedDescription) MarshalJSON() ([]byte, error) {
	return json.Marshal(e.CollectionEntry)
}

func (e *NamedDescription) ClientJSON() json.RawMessage {
	out, _ := json.Marshal(models.NamedDescription{Name: e.Name, Description: e.Description})
	return out
}

type NamedDescriptionIndex = Index[NamedDescription, *NamedDescription]
