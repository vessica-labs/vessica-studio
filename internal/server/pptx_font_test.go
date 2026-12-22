package server

import (
	"archive/zip"
	"bytes"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"strconv"
	"strings"
	"testing"
	"time"
)

func TestPPTXCaptureRealBrowserPreservesUnavailableFonts(t *testing.T) {
	if os.Getenv("VSTD_TEST_BROWSER_RENDER") != "1" {
		t.Skip("opt-in real Chromium capture")
	}
	st := testStudio(t)
	const fragment = `<section class="slide" style="font-family:'Missing Brand Sans',Arial,sans-serif">
      <div>Body <em style="font-family:'Missing Brand Serif',serif">Inline</em></div>
      <svg width="300" height="80"><text x="4" y="40" style="font-family:'Missing Brand Chart',sans-serif">Chart</text></svg>
    </section>`
	if err := os.WriteFile(st.SlidePath("demo", "0010-a", ".html"), []byte(fragment), 0600); err != nil {
		t.Fatal(err)
	}
	server := httptest.NewServer(New(st, ModeStudio).Routes())
	defer server.Close()
	client := &http.Client{Timeout: 45 * time.Second}
	for i, pass := range []string{"fresh", "cached"} {
		res, err := client.Get(server.URL + "/api/deck/demo/export.pptx?mode=editable")
		if err != nil {
			t.Fatal(err)
		}
		data, err := io.ReadAll(res.Body)
		res.Body.Close()
		if err != nil || res.StatusCode != 200 {
			t.Fatalf("%s export: %d %v %s", pass, res.StatusCode, err, data)
		}
		if got := res.Header.Get("X-VSTD-Cache-Hits"); got != strconv.Itoa(i) {
			t.Errorf("%s export returned %s cache hits", pass, got)
		}
		z, err := zip.NewReader(bytes.NewReader(data), int64(len(data)))
		if err != nil {
			t.Fatal(err)
		}
		for part, fonts := range map[string][]string{
			"ppt/slides/slide1.xml": {"Missing Brand Sans", "Missing Brand Serif", "Missing Brand Chart"},
			"ppt/theme/theme1.xml":  {"Missing Brand Sans"},
		} {
			f, err := z.Open(part)
			if err != nil {
				t.Fatal(err)
			}
			xml, err := io.ReadAll(f)
			f.Close()
			if err != nil {
				t.Fatal(err)
			}
			for _, font := range fonts {
				if !strings.Contains(string(xml), `<a:latin typeface="`+font+`"/>`) {
					t.Errorf("%s %s lost %q", pass, part, font)
				}
			}
		}
	}
}
