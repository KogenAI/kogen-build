package replay

import (
	"encoding/json"
	"os"
	"os/exec"
	"path/filepath"
	"reflect"
	"strings"
	"testing"
	"time"
)

func TestCasesAndOutcome(t *testing.T) {
	var names []string
	for _, r := range cases() {
		names = append(names, r.Case+":"+r.Slug)
	}
	want := []string{"3a-run-1:studio-tests-sandbox-3a", "3a-run-2:studio-tests-sandbox-3a", "3a-eu:studio-tests-sandbox-3a", "3b:studio-tests-sandbox-3b", "4a:studio-tests-sandbox-4a"}
	if !reflect.DeepEqual(names, want) {
		t.Fatal(names)
	}
	for _, tt := range []struct{ input, outcome, reason string }{
		{`{"exit_code":0,"branch":"main","tree":"t","checks":[{},{}],"error":null}`, "green", "all 2 checks passed"},
		{`{"exit_code":0,"branch":"","tree":"","checks":[],"error":null}`, "green", "all 0 checks passed"},
		{`{"exit_code":1,"branch":"main","tree":"t","checks":[],"error":{"kind":"stuck","message":"no edits"}}`, "stuck", "stuck: no edits"},
		{" not json \n", "stuck", "no build result: not json"},
	} {
		a, b := outcome([]byte(tt.input))
		if a != tt.outcome || b != tt.reason {
			t.Fatalf("%s: %s %s", tt.input, a, b)
		}
	}
}
func TestConverted(t *testing.T) {
	dir := t.TempDir()
	run := func(args ...string) string {
		t.Helper()
		c := exec.Command("git", args...)
		c.Dir = dir
		b, e := c.CombinedOutput()
		if e != nil {
			t.Fatalf("git: %v %s", e, b)
		}
		return strings.TrimSpace(string(b))
	}
	run("init", "-q")
	run("config", "user.name", "test")
	run("config", "user.email", "test@example.com")
	os.MkdirAll(filepath.Join(dir, "test"), 0755)
	for _, f := range []string{"a_test.exs", "b_test.exs"} {
		if err := os.WriteFile(filepath.Join(dir, "test", f), []byte("old"), 0644); err != nil {
			t.Fatal(err)
		}
	}
	run("add", ".")
	run("commit", "-qm", "base")
	head := run("rev-parse", "HEAD")
	os.WriteFile(filepath.Join(dir, "test", "a_test.exs"), []byte("new"), 0644)
	run("add", ".")
	run("commit", "-qm", "change")
	files := asked("`test/a_test.exs` test/b_test.exs test/a_test.exs")
	n, err := converted(dir, head, files)
	if err != nil || n != 1 || len(files) != 2 {
		t.Fatalf("%v %d %v", files, n, err)
	}
}
func TestPayloadAndLabInputs(t *testing.T) {
	p := Payload{ID: id, Model: "gpt-6.1-terra/medium", Implementation: map[string]string{"kogen-loop": "578c35cf", "kogen-build": "bfba2e3a"}, Runs: cases()}
	b, err := json.Marshal(p)
	if err != nil {
		t.Fatal(err)
	}
	var obj map[string]any
	json.Unmarshal(b, &obj)
	if len(obj) != 4 || len(obj["runs"].([]any)) != 5 {
		t.Fatal(string(b))
	}
	doc := document("product", string(b))
	if len(doc) != 11 || doc["body"] != string(b) || doc["product_id"] != "product" {
		t.Fatal(doc)
	}
	run := labRun(time.Date(2026, 1, 1, 0, 0, 0, 0, time.UTC))
	if len(run) != 7 || run["executed_at"] != "2026-01-01T00:00:00Z" {
		t.Fatal(run)
	}
	for _, s := range []string{"gpt-6.1-terra/medium", "578c35cf", "bfba2e3a"} {
		if !strings.Contains(run["tested"].(string), s) {
			t.Fatal(run)
		}
	}
}

func TestExecuteMissingBuildAndTemporaryDirectory(t *testing.T) {
	base := t.TempDir()
	studio := filepath.Join(base, "studio")
	if err := os.Mkdir(studio, 0755); err != nil {
		t.Fatal(err)
	}
	gitRun := func(args ...string) {
		t.Helper()
		c := exec.Command("git", args...)
		c.Dir = studio
		if b, err := c.CombinedOutput(); err != nil {
			t.Fatalf("git: %v: %s", err, b)
		}
	}
	gitRun("init", "-q")
	gitRun("config", "user.name", "test")
	gitRun("config", "user.email", "test@example.com")
	for _, slug := range []string{"studio-tests-sandbox-3a", "studio-tests-sandbox-3b", "studio-tests-sandbox-4a"} {
		dir := filepath.Join(studio, ".kogen", "intents", slug)
		if err := os.MkdirAll(dir, 0755); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(filepath.Join(dir, "intent.md"), []byte("no files"), 0644); err != nil {
			t.Fatal(err)
		}
	}
	gitRun("add", ".")
	gitRun("commit", "-qm", "base")
	t.Setenv("TMPDIR", studio)
	lab := filepath.Join(base, "lab")
	if err := os.WriteFile(lab, []byte("#!/bin/sh\nexit 0\n"), 0755); err != nil {
		t.Fatal(err)
	}
	b, err := Execute(Options{Studio: studio, Build: filepath.Join(base, "missing"), EUBuild: filepath.Join(base, "missing"), Lab: lab, Workspace: "w", Product: "p"})
	if err != nil {
		t.Fatal(err)
	}
	var p Payload
	if err := json.Unmarshal(b, &p); err != nil {
		t.Fatal(err)
	}
	if len(p.Runs) != 5 {
		t.Fatal(p.Runs)
	}
	for _, r := range p.Runs {
		if r.FilesAsked != 0 || r.FilesConverted != 0 || r.Outcome != "stuck" || r.Reason != "no build result: " {
			t.Fatal(r)
		}
	}
	for _, failAt := range []string{"1", "2"} {
		log := filepath.Join(base, "calls")
		if err := os.Remove(log); err != nil && !os.IsNotExist(err) {
			t.Fatal(err)
		}
		t.Setenv("REPLAY_LAB_LOG", log)
		t.Setenv("REPLAY_LAB_FAIL", failAt)
		script := "#!/bin/sh\necho call >> \"$REPLAY_LAB_LOG\"\nn=$(wc -l < \"$REPLAY_LAB_LOG\" | tr -d ' ')\nif [ \"$n\" = \"$REPLAY_LAB_FAIL\" ]; then echo rejected >&2; exit 1; fi\n"
		if err := os.WriteFile(lab, []byte(script), 0755); err != nil {
			t.Fatal(err)
		}
		_, err := Execute(Options{Studio: studio, Build: filepath.Join(base, "missing"), EUBuild: filepath.Join(base, "missing"), Lab: lab, Workspace: "w", Product: "p"})
		if err == nil || !strings.Contains(err.Error(), "rejected") {
			t.Fatal(err)
		}
		calls, err := os.ReadFile(log)
		if err != nil || strings.Count(string(calls), "call\n") != int(failAt[0]-'0') {
			t.Fatalf("calls %q: %v", calls, err)
		}
	}
	c := exec.Command("git", "status", "--porcelain", "--untracked-files=all")
	c.Dir = studio
	if b, err := c.Output(); err != nil || len(b) != 0 {
		t.Fatalf("checkout changed: %s %v", b, err)
	}
}

func TestLabFailureOutput(t *testing.T) {
	dir := t.TempDir()
	exe := filepath.Join(dir, "lab")
	if err := os.WriteFile(exe, []byte("#!/bin/sh\necho stdout\necho stderr >&2\nexit 1\n"), 0755); err != nil {
		t.Fatal(err)
	}
	err := lab(exe, nil, "show")
	if err == nil || !strings.Contains(err.Error(), "stdout") || !strings.Contains(err.Error(), "stderr") {
		t.Fatal(err)
	}
}
