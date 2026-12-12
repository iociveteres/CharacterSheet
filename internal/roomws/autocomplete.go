package roomws

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"reflect"
	"strconv"
	"strings"

	"charactersheet.iociveteres.net/internal/gamedata"
	"charactersheet.iociveteres.net/internal/models"
)

type autocompleteMsg struct {
	Type       string `json:"type"`
	EventID    string `json:"eventID"`
	Collection string `json:"collection"` // e.g. "advancements"
	// Kind is the sheet's kind, whose catalog is searched.
	Kind   string `json:"kind,omitempty"`
	Query  string `json:"query"`
	Filter string `json:"filter,omitempty"` // optional; collection-specific subtype filter
}

// catalog returns the catalog of a sheet kind. An empty kind is Black
// Crusade: clients loaded before kinds came to the autocomplete send none.
func (app *Server) catalog(kind string) (*gamedata.Catalog, error) {
	k, err := models.ParseSheetKind(kind)
	if err != nil {
		return nil, err
	}
	if c := app.Gamedata[k]; c != nil {
		return c, nil
	}
	return &gamedata.Catalog{}, nil
}

func (app *Server) autocompleteQueryHandler(ctx context.Context, client *Client, hub *Hub, raw []byte) {
	var msg autocompleteMsg
	if err := json.Unmarshal(raw, &msg); err != nil {
		hub.ReplyToClient(client, app.wsClientError("", "validation", http.StatusBadRequest))
		return
	}

	if app.Gamedata == nil {
		hub.ReplyToClient(client, app.wsClientError(msg.EventID, "not_found", http.StatusNotFound))
		return
	}

	g, err := app.catalog(msg.Kind)
	if err != nil {
		hub.ReplyToClient(client, app.wsClientError(msg.EventID, "validation", http.StatusBadRequest))
		return
	}

	resultsJSON, err := searchCollection(g, msg.Collection, msg.Query)
	if err != nil {
		hub.ReplyToClient(client, app.wsClientError(msg.EventID, "validation", http.StatusBadRequest))
		return
	}

	type response struct {
		Type       string          `json:"type"`
		EventID    string          `json:"eventID"`
		Collection string          `json:"collection"`
		Results    json.RawMessage `json:"results"`
	}

	b, err := json.Marshal(response{
		Type:       "autocompleteResult",
		EventID:    msg.EventID,
		Collection: msg.Collection,
		Results:    resultsJSON,
	})
	if err != nil {
		hub.ReplyToClient(client, app.wsServerError(
			fmt.Errorf("marshal autocomplete response: %w", err), msg.EventID, "internal",
		))
		return
	}

	hub.ReplyToClient(client, b)
}

type autocompleteApplyMsg struct {
	Type       string `json:"type"`
	EventID    string `json:"eventID"`
	SheetID    string `json:"sheetID"`
	Path       string `json:"path"`
	Collection string `json:"collection"`
	Kind       string `json:"kind,omitempty"`
	Name       string `json:"name"`
	// Base is the new item a Preact block starts from. With it the item is
	// replaced by the collection entry laid over base, so fields the entry
	// lacks start over instead of keeping their values.
	Base json.RawMessage `json:"base,omitempty"`
	// Rating is the X of the Natural Weapons trait a melee entry is a profile
	// of, put into its damage as a modifier (gamedata.Melee.RatedJSON).
	Rating string `json:"rating,omitempty"`
}

// overlayObject returns the JSON object base with the top-level keys of top
// written over it, as jsonb || merges them.
func overlayObject(base, top json.RawMessage) (json.RawMessage, error) {
	var merged map[string]json.RawMessage
	if err := json.Unmarshal(base, &merged); err != nil {
		return nil, fmt.Errorf("base: %w", err)
	}
	var fields map[string]json.RawMessage
	if err := json.Unmarshal(top, &fields); err != nil {
		return nil, fmt.Errorf("changes: %w", err)
	}
	if merged == nil {
		merged = make(map[string]json.RawMessage, len(fields))
	}
	for k, v := range fields {
		merged[k] = v
	}
	return json.Marshal(merged)
}

func (app *Server) autocompleteApplyHandler(ctx context.Context, client *Client, hub *Hub, raw []byte) {
	var msg autocompleteApplyMsg
	if err := json.Unmarshal(raw, &msg); err != nil {
		hub.ReplyToClient(client, app.wsClientError("", "validation", http.StatusBadRequest))
		return
	}

	sheetID, err := strconv.Atoi(msg.SheetID)
	if err != nil {
		hub.ReplyToClient(client, app.wsClientError(msg.EventID, "validation", http.StatusBadRequest))
		return
	}

	path := models.ParseJSONBPath(msg.Path)
	if len(path) == 0 {
		hub.ReplyToClient(client, app.wsClientError(msg.EventID, "validation", http.StatusBadRequest))
		return
	}

	if app.Gamedata == nil {
		hub.ReplyToClient(client, app.wsClientError(msg.EventID, "not_found", http.StatusNotFound))
		return
	}

	g, err := app.catalog(msg.Kind)
	if err != nil {
		hub.ReplyToClient(client, app.wsClientError(msg.EventID, "validation", http.StatusBadRequest))
		return
	}

	changesJSON, ok := getClientJSON(g, msg.Collection, msg.Name)
	if ok && msg.Collection == "melee" && msg.Rating != "" {
		changesJSON = g.Melee.GetByName(msg.Name).RatedJSON(msg.Rating)
	}
	if !ok {
		hub.ReplyToClient(client, app.wsClientError(msg.EventID, "not_found", http.StatusNotFound))
		return
	}

	audience, ok := app.sheetAudience(ctx, client, hub, sheetID, msg.EventID)
	if !ok {
		return
	}
	if err := autocompleteShape(path, msg.Base); err != nil {
		app.logOffShape(msg.Type, sheetID, err)
	}

	var version int
	if len(msg.Base) > 0 {
		changesJSON, err = overlayObject(msg.Base, changesJSON)
		if err != nil {
			hub.ReplyToClient(client, app.wsClientError(msg.EventID, "validation", http.StatusBadRequest))
			return
		}
		version, err = app.Models.CharacterSheets.ChangeField(ctx, client.userID, sheetID, path, changesJSON)
	} else {
		version, err = app.Models.CharacterSheets.ApplyBatch(ctx, client.userID, sheetID, path, changesJSON)
	}
	if app.wsModelError(hub, client, err, msg.EventID, "autocompleteApply batch") {
		return
	}

	app.DebugLog.Printf("autocompleteApply: sheet=%d path=%s kind=%s collection=%s name=%s", sheetID, msg.Path, msg.Kind, msg.Collection, msg.Name)

	type batchBroadcast struct {
		Type    string          `json:"type"`
		EventID string          `json:"eventID"`
		SheetID string          `json:"sheetID"`
		Path    string          `json:"path"`
		Changes json.RawMessage `json:"changes"`
		Version int             `json:"version"`
	}

	broadcast, err := json.Marshal(batchBroadcast{
		Type:    "autocompleteApplied",
		EventID: msg.EventID,
		SheetID: msg.SheetID,
		Path:    msg.Path,
		Changes: changesJSON,
		Version: version,
	})
	if err != nil {
		hub.ReplyToClient(client, app.wsServerError(fmt.Errorf("marshal batch broadcast: %w", err), msg.EventID, "internal"))
		return
	}

	hub.BroadcastToUsers(nil, audience.Viewers, broadcast)
}

func searchCollection(g *gamedata.Catalog, collection, query string) (json.RawMessage, error) {
	switch collection {
	case "advancements":
		if g.Advancements == nil {
			return emptyJSONArray, nil
		}
		return json.Marshal(g.Advancements.Search(query, 10))
	case "conditions":
		if g.Conditions == nil {
			return emptyJSONArray, nil
		}
		return json.Marshal(g.Conditions.Search(query, 10))
	case "gear":
		if g.Gear == nil {
			return emptyJSONArray, nil
		}
		return json.Marshal(g.Gear.Search(query, 10))
	case "armourMods":
		if g.ArmourMods == nil {
			return emptyJSONArray, nil
		}
		return json.Marshal(g.ArmourMods.Search(query, 10))
	case "cybernetics":
		if g.Cybernetics == nil {
			return emptyJSONArray, nil
		}
		return json.Marshal(g.Cybernetics.Search(query, 10))
	case "diseases":
		if g.Diseases == nil {
			return emptyJSONArray, nil
		}
		return json.Marshal(g.Diseases.Search(query, 10))
	case "melee":
		if g.Melee == nil {
			return emptyJSONArray, nil
		}
		return json.Marshal(g.Melee.Search(query, 10))
	case "mentalDisorders":
		if g.MentalDisorders == nil {
			return emptyJSONArray, nil
		}
		return json.Marshal(g.MentalDisorders.Search(query, 10))
	case "mutations":
		if g.Mutations == nil {
			return emptyJSONArray, nil
		}
		return json.Marshal(g.Mutations.Search(query, 10))
	case "psychicPowers":
		if g.PsychicPowers == nil {
			return emptyJSONArray, nil
		}
		return json.Marshal(g.PsychicPowers.Search(query, 10))
	case "ranged":
		if g.Ranged == nil {
			return emptyJSONArray, nil
		}
		return json.Marshal(g.Ranged.Search(query, 10))
	case "weaponMods":
		if g.WeaponMods == nil {
			return emptyJSONArray, nil
		}
		return json.Marshal(g.WeaponMods.Search(query, 10))
	case "techPowers":
		if g.TechPowers == nil {
			return emptyJSONArray, nil
		}
		return json.Marshal(g.TechPowers.Search(query, 10))
	case "materials":
		if g.Materials == nil {
			return emptyJSONArray, nil
		}
		// An empty query lists them all: the sheet shows them as a select would.
		if strings.TrimSpace(query) == "" {
			return json.Marshal(g.Materials.All())
		}
		return json.Marshal(g.Materials.Search(query, 10))
	case "inlays":
		if g.Inlays == nil {
			return emptyJSONArray, nil
		}
		return json.Marshal(g.Inlays.Search(query, 10))
	case "enchantments":
		if g.Enchantments == nil {
			return emptyJSONArray, nil
		}
		return json.Marshal(g.Enchantments.Search(query, 10))
	default:
		idx, ok := g.Collections[collection]
		if !ok {
			return nil, fmt.Errorf("unknown collection %q", collection)
		}
		if idx == nil {
			return emptyJSONArray, nil
		}
		return json.Marshal(idx.Search(query, 10))
	}
}

func getClientJSON(g *gamedata.Catalog, collection, name string) (json.RawMessage, bool) {
	switch collection {
	case "advancements":
		e := g.Advancements.GetByName(name)
		if e == nil {
			return nil, false
		}
		return e.ClientJSON(), true
	case "conditions":
		e := g.Conditions.GetByName(name)
		if e == nil {
			return nil, false
		}
		return e.ClientJSON(), true
	case "gear":
		e := g.Gear.GetByName(name)
		if e == nil {
			return nil, false
		}
		return e.ClientJSON(), true
	case "armourMods":
		e := g.ArmourMods.GetByName(name)
		if e == nil {
			return nil, false
		}
		return e.ClientJSON(), true
	case "cybernetics":
		e := g.Cybernetics.GetByName(name)
		if e == nil {
			return nil, false
		}
		return e.ClientJSON(), true
	case "diseases":
		e := g.Diseases.GetByName(name)
		if e == nil {
			return nil, false
		}
		return e.ClientJSON(), true
	case "melee":
		e := g.Melee.GetByName(name)
		if e == nil {
			return nil, false
		}
		return e.ClientJSON(), true
	case "mentalDisorders":
		e := g.MentalDisorders.GetByName(name)
		if e == nil {
			return nil, false
		}
		return e.ClientJSON(), true
	case "mutations":
		e := g.Mutations.GetByName(name)
		if e == nil {
			return nil, false
		}
		return e.ClientJSON(), true
	case "psychicPowers":
		e := g.PsychicPowers.GetByName(name)
		if e == nil {
			return nil, false
		}
		return e.ClientJSON(), true
	case "ranged":
		e := g.Ranged.GetByName(name)
		if e == nil {
			return nil, false
		}
		return e.ClientJSON(), true
	case "weaponMods":
		e := g.WeaponMods.GetByName(name)
		if e == nil {
			return nil, false
		}
		return e.ClientJSON(), true
	case "techPowers":
		e := g.TechPowers.GetByName(name)
		if e == nil {
			return nil, false
		}
		return e.ClientJSON(), true
	case "materials":
		e := g.Materials.GetByName(name)
		if e == nil {
			return nil, false
		}
		return e.ClientJSON(), true
	case "inlays":
		e := g.Inlays.GetByName(name)
		if e == nil {
			return nil, false
		}
		return e.ClientJSON(), true
	case "enchantments":
		e := g.Enchantments.GetByName(name)
		if e == nil {
			return nil, false
		}
		return e.ClientJSON(), true
	default:
		idx, ok := g.Collections[collection]
		if !ok || idx == nil {
			return nil, false
		}
		e := idx.GetByName(name)
		if e == nil {
			return nil, false
		}
		return e.ClientJSON(), true
	}
}

var emptyJSONArray = json.RawMessage(`[]`)

// autocompleteShape checks where an entry goes: with a base, the base is
// written whole at the path; without, the entry merges into the object there.
// The entry itself comes from the server's catalog.
func autocompleteShape(path []string, base json.RawMessage) error {
	if len(base) > 0 {
		return models.CheckSheetValue(path, base)
	}
	t, err := models.CheckSheetPath(path)
	if err != nil {
		return err
	}
	if k := t.Kind(); k != reflect.Struct && k != reflect.Map {
		return &models.SheetShapeError{Path: strings.Join(path, "."), Reason: fmt.Sprintf("an entry merged into a %s", k)}
	}
	return nil
}
