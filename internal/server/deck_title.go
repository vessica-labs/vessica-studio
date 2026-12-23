package server

import (
	"encoding/json"
	"fmt"
	"net/http"
	"strings"
)

func (s *Server) handleDeckTitle(w http.ResponseWriter, r *http.Request) {
	var input struct{ Title string }
	err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 4096)).Decode(&input)
	title := strings.TrimSpace(input.Title)
	if err != nil || title == "" || len([]rune(title)) > 200 {
		jsonErr(w, fmt.Errorf("a title of 1–200 characters is required"), 400)
		return
	}
	if err := s.St.RenameDeck(r.PathValue("deck"), title); err != nil {
		jsonErr(w, err, 500)
		return
	}
	writeJSON(w, map[string]string{"title": title})
}
