package gamedata

import (
	"encoding/json"

	"charactersheet.iociveteres.net/internal/models"
)

// NamedDescription is an entry from the diseases or mental disorders catalog.
type NamedDescription struct {
	CollectionEntry
	Description string `json:"description"`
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
