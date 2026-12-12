package gamedata

import (
	"bytes"
	"encoding/json"
	"fmt"
	"strings"
)

// indexable is the constraint for Index type parameters.
// CollectionEntry satisfies it; types embedding CollectionEntry inherit satisfaction.
type indexable interface {
	initRaw(json.RawMessage)
	ClientJSON() json.RawMessage
	getLowerName() string
	matchName(string) nameMatch
}

// CollectionEntry is the base entry type for simple name-searchable collections.
// Used directly as Index[CollectionEntry, *CollectionEntry] when no extra
// display fields are needed.
type CollectionEntry struct {
	Name   string `json:"name"`
	NameRu string `json:"name_ru,omitempty"`

	raw          json.RawMessage
	nameLower    string
	nameRuLower  string
	aliasesLower []string
}

func (e *CollectionEntry) initRaw(raw json.RawMessage) {
	e.raw = raw
	e.nameLower = strings.ToLower(e.Name)
	e.nameRuLower = strings.ToLower(e.NameRu)
}

func (e *CollectionEntry) ClientJSON() json.RawMessage { return e.raw }
func (e *CollectionEntry) getLowerName() string        { return e.nameLower }
func (e *CollectionEntry) entryName() string           { return e.Name }

type nameMatch uint8

const (
	exactNameMatch nameMatch = iota
	exactTranslationMatch
	exactAliasMatch
	prefixNameMatch
	substringNameMatch
	noNameMatch
)

func (e *CollectionEntry) matchName(query string) nameMatch {
	switch query {
	case e.nameLower:
		return exactNameMatch
	case e.nameRuLower:
		return exactTranslationMatch
	}

	match := min(partialNameMatch(e.nameLower, query), partialNameMatch(e.nameRuLower, query))
	for _, alias := range e.aliasesLower {
		if alias == query {
			return exactAliasMatch
		}
		if match != prefixNameMatch {
			match = min(match, partialNameMatch(alias, query))
		}
	}
	return match
}

func partialNameMatch(name, query string) nameMatch {
	switch {
	case strings.HasPrefix(name, query):
		return prefixNameMatch
	case strings.Contains(name, query):
		return substringNameMatch
	default:
		return noNameMatch
	}
}

// Index is a generic name-searchable collection.
// T is the entry value type (CollectionEntry or a struct embedding it).
// PT is the pointer type (*T) satisfying indexable — the standard Go generics
// pattern for methods on pointer receivers.
//
// Simple collections:    Index[CollectionEntry, *CollectionEntry]
// Rich collections:      Index[Advancement, *Advancement]
type Index[T any, PT interface {
	*T
	indexable
}] struct {
	data []T
}

// NewIndex builds an index from raw JSON entries. An entry that is not an
// object or doesn't decode is left out and described in skipped; the index
// always holds the rest.
func NewIndex[T any, PT interface {
	*T
	indexable
}](raws []json.RawMessage) (idx *Index[T, PT], skipped []error) {
	data := make([]T, 0, len(raws))
	for i, raw := range raws {
		// null decodes into a zero entry without an error, and withEntries
		// can't add "entries" to a raw that is not an object.
		if t := bytes.TrimSpace(raw); len(t) == 0 || t[0] != '{' {
			skipped = append(skipped, fmt.Errorf("entry %d: not an object: %.80s", i, raw))
			continue
		}
		var zero T
		pt := PT(&zero)
		if err := json.Unmarshal(raw, pt); err != nil {
			skipped = append(skipped, fmt.Errorf("entry %d: %w", i, err))
			continue
		}
		pt.initRaw(raw)
		data = append(data, zero)
	}
	return &Index[T, PT]{data: data}, skipped
}

// GetByName returns the first entry whose Name matches exactly (case-insensitive).
// A nil index, whose asset file is missing, has no entries.
func (idx *Index[T, PT]) GetByName(name string) *T {
	if idx == nil {
		return nil
	}
	n := strings.ToLower(strings.TrimSpace(name))
	for i := range idx.data {
		if PT(&idx.data[i]).getLowerName() == n {
			return &idx.data[i]
		}
	}
	return nil
}

// All returns every entry, in the order of the asset file.
func (idx *Index[T, PT]) All() []T {
	if idx == nil {
		return nil
	}
	return idx.data
}

// Search returns up to limit case-insensitive matches. Exact names, translations
// and aliases rank above prefix and substring matches, in that order.
// Ties follow the order of the asset file.
func (idx *Index[T, PT]) Search(query string, limit int) []T {
	if idx == nil {
		return nil
	}
	if limit <= 0 {
		limit = 10
	}
	q := strings.ToLower(strings.TrimSpace(query))
	if q == "" {
		return nil
	}

	var matches [noNameMatch][]T
	for i := range idx.data {
		rank := PT(&idx.data[i]).matchName(q)
		if rank != noNameMatch && len(matches[rank]) < limit {
			matches[rank] = append(matches[rank], idx.data[i])
		}
	}

	var results []T
	for _, group := range matches {
		results = append(results, group[:min(len(group), limit-len(results))]...)
		if len(results) == limit {
			break
		}
	}
	return results
}

// Type aliases for cleaner usage at call sites.
type CollectionIndex = Index[CollectionEntry, *CollectionEntry]
