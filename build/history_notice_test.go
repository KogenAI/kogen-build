package build

import (
	"strings"
	"testing"
)

func TestBriefStatesHistoricalFilesRule(t *testing.T) {
	t.Parallel()
	e := newEnv(t)
	e.prov.then(e.prov.calls("write_file", map[string]any{"path": "app.txt", "content": "candidate\n"}, "finish", map[string]any{"summary": "done"}))
	a := e.build()
	if a.exit != 0 || a.err != nil {
		t.Fatalf("exit %d err %v\n%s", a.exit, a.err, a.shown())
	}
	reqs := e.prov.requests()
	if len(reqs) == 0 {
		t.Fatal("the provider received no request")
	}
	var stable string
	for _, it := range requestInput(reqs[0]) {
		m, _ := it.(map[string]any)
		if blocks, ok := m["content"].([]any); ok {
			for _, block := range blocks {
				b, _ := block.(map[string]any)
				text, _ := b["text"].(string)
				if strings.Contains(text, sharedSupportNotice) {
					stable = text
				}
			}
		}
	}
	_, after, ok := strings.Cut(stable, sharedSupportNotice+"\n\n")
	if !ok {
		t.Fatal("the stable brief lacks the shared test support paragraph")
	}
	notice, _, ok := strings.Cut(after, "\n\n")
	if !ok {
		t.Fatal("the historical notice is not its own paragraph")
	}
	for _, statement := range []string{
		"Files in another Intent's folder under .kogen/intents are never edited or deleted.",
		"Step files and drivers in features/steps named after another Intent are never edited or deleted.",
		"A new step file needs its own world key rather than a shared fixture key.",
		"The Intent's own folder under .kogen/intents and newly added files remain editable.",
	} {
		if !strings.Contains(notice, statement) {
			t.Errorf("notice lacks %q: %s", statement, notice)
		}
	}
}
