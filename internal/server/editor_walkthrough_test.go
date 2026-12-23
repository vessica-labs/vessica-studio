package server

import (
	"fmt"
	"net/http/httptest"
	"os"
	"os/exec"
	"testing"
)

// Opt in with VSTD_BROWSER_TESTS=1 and Playwright on Node's module path.
func TestEditorWalkthrough(t *testing.T) {
	if os.Getenv("VSTD_BROWSER_TESTS") != "1" {
		t.Skip("requires Playwright")
	}
	st := testStudio(t)
	for i := 1; i <= 6; i++ {
		id := fmt.Sprintf("%04d-slide", i)
		title := fmt.Sprintf("Slide %d", i)
		if i == 4 {
			title = "Team is well positioned to lead on agentic AI"
		}
		html := fmt.Sprintf(`<section class="slide"><div class="s-title" style="position:absolute;left:66px;top:54px;font-size:42px">%s</div><div class="s-lead" style="position:absolute;left:66px;top:130px;font-size:24px">Integration lets teams rethink how they work</div><span class="pgpill">%d</span></section>`, title, i)
		if err := os.WriteFile(st.SlidePath("demo", id, ".html"), []byte(html), 0600); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(st.SlidePath("demo", id, ".md"), []byte("# "+title+"\n\n## Edit requests\n\n## Log\n"), 0600); err != nil {
			t.Fatal(err)
		}
	}
	srv := httptest.NewServer(New(st, ModeStudio).Routes())
	defer srv.Close()
	cmd := exec.Command("node", "testdata/editor-walkthrough.cjs", srv.URL+"/d/demo/")
	if out, err := cmd.CombinedOutput(); err != nil {
		t.Fatalf("%s: %v", out, err)
	} else {
		t.Log(string(out))
	}
}
