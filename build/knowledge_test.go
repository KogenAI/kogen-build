package build

import (
	"strings"
	"testing"

	"github.com/KogenAI/kogen-coordinator/project"
)

func TestOpeningBriefIncludesOnlyBuildKnowledgeWhenPresent(t *testing.T) {
	t.Parallel()
	for _, present := range []bool{false, true} {
		name := "absent"
		if present {
			name = "present"
		}
		t.Run(name, func(t *testing.T) {
			t.Parallel()
			e := newEnv(t)
			text := "# Local principles\n\n" + strings.Repeat("Keep é and `code` verbatim.\n", 600) + "last line without newline"
			if present {
				e.write(".kogen/local/knowledge/build.md", text)
			}
			e.write(".kogen/local/knowledge/shape.md", "SHAPE-ONLY-KNOWLEDGE")
			e.write(".kogen/local/knowledge/review.md", "REVIEW-ONLY-KNOWLEDGE")
			before := e.head()
			e.prov.then(landScript(e.prov)...)
			a := e.build()
			if a.exit != 0 {
				t.Fatalf("exit %d\n%s\n%s", a.exit, a.shown(), a.errs)
			}
			if e.head() == before {
				t.Fatal("Build did not commit")
			}
			first := e.prov.requests()[0]["input"].([]any)[0].(map[string]any)
			blocks := first["content"].([]any)
			stable := blocks[0].(map[string]any)["text"].(string)
			intent := e.read(project.IntentMDPath(testSlug))
			contains(t, "stable", stable, intent)
			heading := "# Knowledge for the Build phase (.kogen/local/knowledge/build.md)\n\n"
			if present {
				contains(t, "stable", stable, "```markdown\n"+intent+"```\n\n"+heading+text+"\n\n# Acceptance feature (")
			} else if strings.Contains(stable, heading) {
				t.Fatal("absent file added a knowledge section")
			}
			for _, req := range e.prov.requests() {
				wire := jsonText(req)
				if strings.Contains(wire, "SHAPE-ONLY-KNOWLEDGE") || strings.Contains(wire, "REVIEW-ONLY-KNOWLEDGE") {
					t.Fatal("another phase's knowledge reached the provider")
				}
			}
		})
	}
}
