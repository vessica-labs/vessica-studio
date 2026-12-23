package studio

import (
	"fmt"
	"os"
	"path/filepath"

	"gopkg.in/yaml.v3"
)

// RenameDeck changes only the displayed title, keeping paths and slide content intact.
func (s *Studio) RenameDeck(deck, title string) error {
	return s.editDeckField(deck, "title", title)
}

// Keep extension fields, comments and omitted defaults intact when editing a
// single property. The server holds the content lock across this operation.
func (s *Studio) editDeckField(deck, key string, value any) error {
	if !ValidDeckName(deck) {
		return fmt.Errorf("invalid deck name %q", deck)
	}
	path := filepath.Join(s.DeckDir(deck), "deck.yaml")
	data, err := os.ReadFile(path)
	if err != nil {
		return err
	}
	var doc, replacement yaml.Node
	if err := yaml.Unmarshal(data, &doc); err != nil {
		return err
	}
	if len(doc.Content) == 0 {
		doc = yaml.Node{Kind: yaml.DocumentNode, Content: []*yaml.Node{{Kind: yaml.MappingNode}}}
	}
	root := doc.Content[0]
	if root.Kind != yaml.MappingNode {
		return fmt.Errorf("invalid deck metadata")
	}
	if err := root.Decode(&DeckMeta{}); err != nil {
		return err
	}
	if err := replacement.Encode(value); err != nil {
		return err
	}
	var existing *yaml.Node
	for i := 0; i < len(root.Content); i += 2 {
		if root.Content[i].Value == key {
			existing = root.Content[i+1]
			break
		}
	}
	if existing != nil {
		replacement.HeadComment, replacement.LineComment, replacement.FootComment = existing.HeadComment, existing.LineComment, existing.FootComment
		replacement.Anchor = existing.Anchor
		*existing = replacement
	} else {
		root.Content = append(root.Content, &yaml.Node{Kind: yaml.ScalarNode, Value: key}, &replacement)
	}
	data, err = yaml.Marshal(&doc)
	if err != nil {
		return err
	}
	return writeCloudFile(path, data, 0o644)
}
