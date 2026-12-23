package studio

import (
	"encoding/base64"
	"encoding/json"
	"fmt"
	"github.com/skip2/go-qrcode"
	"github.com/vessica-labs/vessica-studio/internal/library"
	"log"
	"net/url"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"sync"
)

// Build and delivery extraction must use identical engine-owned style blocks.
// Expand embedded CSS here, before any tenant content enters the player.
func playerWithEmbeddedCSS() ([]byte, error) {
	player, err := templates.ReadFile("templates/player.html")
	if err != nil {
		return nil, err
	}
	css, err := templates.ReadFile("templates/annotations.css")
	if err != nil {
		return nil, err
	}
	return []byte(strings.Replace(string(player), "/*VSTD:ANNOTATION-CSS*/", string(css), 1)), nil
}

// Build assembles a deck: the engine's embedded player + theme.css +
// deck.css + slide fragments -> decks/<deck>/build/index.html. Returns the
// output path.
//
// The player (HUD markup, chrome styling, and all runtime JS) is the
// engine-owned control plane, identical for every theme — themes contribute
// presentation only (theme.css + deck.css). A themes/<theme>/player.html on
// disk is ignored with a warning; per-theme players are how the HUD used to
// drift.
//
// Player template markers:
//
//	<!--VSTD:TITLE-->   deck title
//	<!--VSTD:THEME-->   <style> theme.css + deck.css </style>
//	<!--VSTD:SLIDES-->  concatenated fragments (each stamped data-vstd="id")
//	/*VSTD:META*/null/*:VSTD*/  runtime metadata JSON
func (s *Studio) Build(deck string) (string, error) {
	return s.BuildWithAudienceURL(deck, nil)
}

// BuildWithAudienceURL supplies host-owned sharing context without changing source files.
// A nil URL preserves standalone behavior; an empty URL disables hosted sharing.
func (s *Studio) BuildWithAudienceURL(deck string, audienceURL *string) (string, error) {
	if audienceURL != nil && *audienceURL != "" {
		u, e := url.Parse(*audienceURL)
		if e != nil || u.Scheme != "https" || u.Host == "" || u.User != nil || u.Fragment != "" || len(*audienceURL) > 2048 {
			return "", fmt.Errorf("invalid audience URL")
		}
	}
	meta, err := s.LoadDeckMeta(deck)
	if err != nil {
		return "", err
	}
	themeDir := s.ThemeDir(meta.Theme)
	player, err := playerWithEmbeddedCSS()
	if err != nil {
		return "", fmt.Errorf("embedded player: %w", err)
	}
	if _, err := os.Stat(filepath.Join(themeDir, "player.html")); err == nil {
		warnThemePlayerOnce(meta.Theme)
	}
	themeCSS, err := os.ReadFile(filepath.Join(themeDir, "theme.css"))
	if err != nil {
		return "", fmt.Errorf("theme %q: %w", meta.Theme, err)
	}
	deckCSS, _ := os.ReadFile(filepath.Join(s.DeckDir(deck), "deck.css"))

	ids, err := s.SlideIDs(deck)
	if err != nil {
		return "", err
	}
	if len(ids) == 0 {
		return "", fmt.Errorf("deck %q has no slides", deck)
	}
	var slides strings.Builder
	for index, id := range ids {
		frag, _, err := s.ReadSlide(deck, id)
		if err != nil {
			return "", err
		}
		if index == 0 && audienceURL != nil && *audienceURL != "" {
			frag = ensureAudienceShare(frag)
		}
		frag = prioritizeSlideAssets(frag, index == 0)
		slides.WriteString(stampFragment(ensurePagePill(frag), id))
		slides.WriteString("\n")
	}

	hashes, _ := s.HashSlides(deck)
	rt := map[string]any{
		"deck": deck, "title": meta.Title, "slides": ids, "theme": meta.Theme,
		// per-slide fragment hashes at build time — the player sends these
		// back as X-VSTD-Base-Hash on fragment PUTs so a stale tab can never
		// silently overwrite work that landed on disk after it loaded
		"hashes": hashes,
		"realtime": map[string]string{
			"model": s.Config.OpenAI.RealtimeModel,
			"base":  s.Config.OpenAI.BaseURL,
		},
	}
	if s.Config.FollowDeck != "" && s.Config.PublicHost != "" {
		rt["follow_url"] = strings.TrimRight(s.Config.PublicHost, "/") + "/follow"
	}
	if audienceURL != nil {
		rt["audience_url"] = *audienceURL
		if *audienceURL != "" {
			png, e := qrcode.Encode(*audienceURL, qrcode.Medium, 640)
			if e != nil {
				return "", e
			}
			rt["audience_qr"] = "data:image/png;base64," + base64.StdEncoding.EncodeToString(png)
		}
		rt["follow_url"] = *audienceURL
	}
	manifest, err := library.Load(filepath.Join(s.Root, "library"))
	if err != nil {
		return "", err
	}
	rt["bundles"] = manifest.Bundles
	rtJSON, _ := json.Marshal(rt)

	bundleJS, err := templates.ReadFile("templates/bundles.js")
	if err != nil {
		return "", err
	}
	bundleDownloadJS, err := templates.ReadFile("templates/bundle-download.js")
	if err != nil {
		return "", err
	}
	exportDownloadJS, err := templates.ReadFile("templates/export-download.js")
	if err != nil {
		return "", err
	}
	avatarJS, err := templates.ReadFile("templates/avatar.js")
	if err != nil {
		return "", err
	}
	player = []byte(strings.Replace(string(player), "/*VSTD:AVATAR*/", string(avatarJS), 1))
	presenterJS, err := templates.ReadFile("templates/presenter.js")
	if err != nil {
		return "", err
	}
	player = []byte(strings.Replace(string(player), "/*VSTD:PRESENTER*/", string(presenterJS), 1))
	liveJS, err := templates.ReadFile("templates/live.js")
	if err != nil {
		return "", err
	}
	decisionsJS, err := templates.ReadFile("templates/decisions.js")
	if err != nil {
		return "", err
	}
	voiceJS, err := templates.ReadFile("templates/voice.js")
	if err != nil {
		return "", err
	}
	contextJS, err := templates.ReadFile("templates/presentation-context.js")
	if err != nil {
		return "", err
	}
	briefJS, err := templates.ReadFile("templates/brief.js")
	if err != nil {
		return "", err
	}
	player = []byte(strings.Replace(string(player), "/*VSTD:LIVE*/", string(liveJS)+"\n"+string(decisionsJS)+"\n"+string(voiceJS)+"\n"+string(contextJS)+"\n"+string(briefJS), 1))
	hostedJS, err := templates.ReadFile("templates/hosted-apps.js")
	if err != nil {
		return "", err
	}
	player = []byte(strings.Replace(string(player), "/*VSTD:HOSTED-APPS*/", string(hostedJS), 1))
	filmstripJS, err := templates.ReadFile("templates/filmstrip.js")
	if err != nil {
		return "", err
	}
	player = []byte(strings.Replace(string(player), "/*VSTD:FILMSTRIP*/", string(filmstripJS), 1))
	slideEditJS, err := templates.ReadFile("templates/slide-edit.js")
	if err != nil {
		return "", err
	}
	player = []byte(strings.Replace(string(player), "/*VSTD:SLIDE-EDIT*/", string(slideEditJS), 1))
	textEditJS, err := templates.ReadFile("templates/text-edit.js")
	if err != nil {
		return "", err
	}
	player = []byte(strings.Replace(string(player), "/*VSTD:TEXT-EDIT*/", string(textEditJS), 1))
	for _, asset := range []struct{ marker, path string }{
		{"/*VSTD:ANNOTATIONS*/", "templates/annotations.js"},
		{"/*VSTD:TITLE-EDITOR*/", "templates/title-editor.js"},
	} {
		content, err := templates.ReadFile(asset.path)
		if err != nil {
			return "", err
		}
		player = []byte(strings.Replace(string(player), asset.marker, string(content), 1))
	}
	out := strings.Replace(string(player), "/*VSTD:BUNDLES*/", string(bundleDownloadJS)+"\n"+string(bundleJS), 1)
	out = strings.Replace(out, "/*VSTD:EXPORTS*/", string(exportDownloadJS), 1)
	out = strings.ReplaceAll(out, "<!--VSTD:TITLE-->", htmlEscape(meta.Title))
	out = strings.ReplaceAll(out, "<!--VSTD:THEME-->",
		"<style id=\"vstd-presentation-styles\">\n"+string(themeCSS)+"\n/* deck overrides */\n"+string(deckCSS)+"\n</style>")
	out = strings.Replace(out, "<!--VSTD:SLIDES-->", slides.String(), 1)
	out = strings.Replace(out, "/*VSTD:META*/null/*:VSTD*/", string(rtJSON), 1)

	buildDir := filepath.Join(s.DeckDir(deck), "build")
	if err := os.MkdirAll(buildDir, 0o755); err != nil {
		return "", err
	}
	outPath := filepath.Join(buildDir, "index.html")
	if err := os.WriteFile(outPath, []byte(out), 0o644); err != nil {
		return "", err
	}
	return outPath, nil
}

// warnThemePlayerOnce logs the ignored-player deprecation once per theme —
// Build runs on every deck GET, so an unconditional log would flood serve
// output.
var themePlayerWarned sync.Map

func warnThemePlayerOnce(theme string) {
	if _, seen := themePlayerWarned.LoadOrStore(theme, true); !seen {
		log.Printf("theme %q: player.html is ignored — the player is engine-owned now; theme customization lives in theme.css (delete the file to silence this)", theme)
	}
}

var sectionTagRe = regexp.MustCompile(`<section\s`)
var pagePillClassRe = regexp.MustCompile(`class\s*=\s*["'][^"']*\bpgpill\b[^"']*["']`)
var imageTagRe = regexp.MustCompile(`(?is)<img\b[^>]*>`)
var sourceTagRe = regexp.MustCompile(`(?is)<source\b[^>]*>`)
var srcAttrRe = regexp.MustCompile(`(?i)(\s)src(\s*=\s*)("[^"]*"|'[^']*'|[^\s>]+)`)
var srcsetAttrRe = regexp.MustCompile(`(?i)(\s)srcset(\s*=\s*)("[^"]*"|'[^']*'|[^\s>]+)`)

func prioritizeSlideAssets(frag string, eager bool) string {
	frag = imageTagRe.ReplaceAllStringFunc(frag, func(tag string) string {
		if eager {
			return addImageLoadingHints(tag, "eager", "high")
		}
		tag = srcsetAttrRe.ReplaceAllString(tag, `${1}data-vstd-srcset${2}${3}`)
		tag = srcAttrRe.ReplaceAllString(tag, `${1}data-vstd-src${2}${3}`)
		return addImageLoadingHints(tag, "lazy", "low")
	})
	if !eager {
		frag = sourceTagRe.ReplaceAllStringFunc(frag, func(tag string) string {
			return srcsetAttrRe.ReplaceAllString(tag, `${1}data-vstd-srcset${2}${3}`)
		})
	}
	return frag
}

func addImageLoadingHints(tag, loading, priority string) string {
	lower := strings.ToLower(tag)
	attrs := ""
	if !strings.Contains(lower, " loading=") {
		attrs += ` loading="` + loading + `"`
	}
	if !strings.Contains(lower, " fetchpriority=") {
		attrs += ` fetchpriority="` + priority + `"`
	}
	if !strings.Contains(lower, " decoding=") {
		attrs += ` decoding="async"`
	}
	return strings.TrimSuffix(strings.TrimSuffix(tag, ">"), "/") + attrs + ">"
}

func ensureAudienceShare(frag string) string {
	if strings.Contains(frag, "data-vstd-audience-qr") || strings.Contains(frag, "data-vstd-audience-share") {
		return frag
	}
	i := strings.LastIndex(strings.ToLower(frag), "</section>")
	if i < 0 {
		return frag
	}
	block := `<div class="vstd-audience-share" data-vstd-audience-share data-vstd-generated="audience-share"><img data-vstd-audience-qr alt="QR code to view this presentation"><span>View this presentation</span><strong data-vstd-audience-url></strong></div>`
	return frag[:i] + block + frag[i:]
}

// ensurePagePill makes slide numbering an engine guarantee instead of
// requiring every author (or agent) to remember presentation chrome. Existing
// pills are preserved so custom placement and styling remain intact.
func ensurePagePill(frag string) string {
	if pagePillClassRe.MatchString(frag) {
		return frag
	}
	i := strings.LastIndex(strings.ToLower(frag), "</section>")
	if i < 0 {
		return frag
	}
	prefix := ""
	if i > 0 && frag[i-1] != '\n' {
		prefix = "\n"
	}
	return frag[:i] + prefix + `  <div class="pgpill" data-vstd-generated="page-number" aria-label="Slide number"></div>` + "\n" + frag[i:]
}

// stampFragment injects data-vstd="<id>" into the first <section> tag so the
// player can map DOM sections back to fragment files for save-back.
func stampFragment(frag, id string) string {
	if strings.Contains(frag, `data-vstd="`) {
		return regexp.MustCompile(`data-vstd="[^"]*"`).ReplaceAllString(frag, `data-vstd="`+id+`"`)
	}
	return sectionTagRe.ReplaceAllString(frag, `<section data-vstd="`+id+`" `)
}

func htmlEscape(s string) string {
	r := strings.NewReplacer("&", "&amp;", "<", "&lt;", ">", "&gt;")
	return r.Replace(s)
}
