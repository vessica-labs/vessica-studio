package studio

import (
	"strings"
	"testing"
)

func TestPPTXFontStacks(t *testing.T) {
	for _, tc := range []struct{ stack, want string }{
		{`"Missing Brand", Arial, sans-serif`, "Missing Brand"},
		{`"Brand, R&D", serif`, "Brand, R&amp;D"},
		{"'Brand Serif', Georgia", "Brand Serif"},
		{"serif", "Times New Roman"},
		{"monospace", "Courier New"},
		{"sans-serif", "Arial"},
		{"system-ui, Arial", "Arial"},
		{"-apple-system, BlinkMacSystemFont, Segoe UI, sans-serif", "Segoe UI"},
		{"", "Arial"},
	} {
		t.Run(tc.stack, func(t *testing.T) {
			xml := textXML(PPTXElement{Text: "Title", FontFamily: tc.stack}, 1, "Title")
			if n := strings.Count(xml, `<a:latin typeface="`+tc.want+`"/>`); n != 3 {
				t.Errorf("expected %s in run, paragraph defaults and end properties: %s", tc.want, xml)
			}
		})
	}
}
