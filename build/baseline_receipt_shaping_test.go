package build

import (
	"bytes"
	"context"
	"encoding/json"
	"os"
	"os/exec"
	"path/filepath"
	"reflect"
	"strings"
	"testing"

	"github.com/KogenAI/kogen-coordinator/project"
	"github.com/KogenAI/kogen-executor/executor"
	"github.com/KogenAI/kogen-verification/verify"
)

const receiptAcceptanceCheck = "fixture-check"
const receiptAcceptanceCommand = "echo ran >> marker"

type observedBaselineReceipt struct {
	Key    string `json:"key"`
	Name   string `json:"name"`
	Status *int   `json:"status"`
	WallMS *int64 `json:"wall_ms"`
	Source string `json:"source"`
	Log    string `json:"log"`
}

func receiptAcceptanceFixture(t *testing.T, command string) (*env, string) {
	t.Helper()
	e := newEnv(t, func(c *project.Config) {
		c.Checks = []project.Check{{Name: receiptAcceptanceCheck, Run: command}}
	})
	e.useExecutor("")
	e.write(".gitignore", ".kogen/local/\n/marker\n/mix.lock\n")
	e.run("git", "add", ".gitignore")
	e.run("git", "commit", "-qm", "ignore local fixture outputs")
	e.approve()
	// Git and the fixture acceptance script's utilities, but no real language tools.
	bin := t.TempDir()
	for _, name := range []string{"git", "grep", "cp"} {
		exe, err := exec.LookPath(name)
		if err != nil {
			t.Fatal(err)
		}
		if err := os.Symlink(exe, filepath.Join(bin, name)); err != nil {
			t.Fatal(err)
		}
	}
	tool := filepath.Join(bin, "elixir")
	writeFile(t, tool, "#!/bin/sh\nprintf 'Elixir 1.0\n'\n", 0o755)
	e.extraEnv = []string{"PATH=" + bin, "KOGEN_BASELINE_REUSE=", "KOGEN_ATTEMPT_ID=first"}
	e.write("mix.lock", "fixture lock v1\n")
	return e, tool
}

func receiptAcceptanceBuild(t *testing.T, e *env, finish bool) string {
	t.Helper()
	e.approve()
	existing := e.runIDs()
	f := newFakeExecutor(t, externalWritesApp("candidate\n", executor.Usage{}))
	if !finish {
		f.startErr = executor.Fail(executor.ReasonUnavailable, "fixture stop after baseline")
	}
	a := e.build(withExecutor(f, nil))
	if finish && (a.exit != 0 || a.err != nil) || !finish && (a.exit != 1 || a.err != nil || !strings.Contains(a.shown(), "executor/unavailable: fixture stop after baseline")) {
		t.Fatalf("Build did not reach the intended endpoint: %d %v\n%s\n%s", a.exit, a.err, a.shown(), a.errs)
	}
	if e.prov.count() != 0 {
		t.Fatal("fixture contacted a provider")
	}
	ids := e.runIDs()
	if len(ids) != len(existing)+1 {
		t.Fatalf("Build created runs %v from %v; expected one new run", ids, existing)
	}
	for _, id := range ids {
		if !contains2(existing, id) {
			return id
		}
	}
	t.Fatal("Build did not create a new run")
	return ""
}

func receiptAcceptanceBaseline(t *testing.T, e *env, command string) string {
	t.Helper()
	s, _, _ := e.session()
	run, err := StartRun(e.root)
	if err != nil {
		t.Fatal(err)
	}
	a := &Attempt{State: State{Root: e.root, Start: e.head(), Run: run, Config: &project.Config{
		Checks: []project.Check{{Name: receiptAcceptanceCheck, Run: command}},
	}}, s: s, deps: e.deps()}
	if err := a.recordBaseline(context.Background()); err != nil {
		t.Fatal(err)
	}
	want := []verify.CommandResult{{Name: receiptAcceptanceCheck, Command: command}}
	if !reflect.DeepEqual(a.CheckBaseline, want) {
		t.Fatalf("CheckBaseline = %+v, want %+v", a.CheckBaseline, want)
	}
	return run.ID
}

func receiptAcceptanceStore(t *testing.T, e *env) ([]byte, []observedBaselineReceipt) {
	t.Helper()
	raw, err := os.ReadFile(filepath.Join(e.root, ".git", "kogen-reuse-shadow"))
	if err != nil {
		t.Fatal(err)
	}
	var rows []observedBaselineReceipt
	for _, line := range bytes.Split(bytes.TrimSuffix(raw, []byte("\n")), []byte("\n")) {
		var r observedBaselineReceipt
		if err := json.Unmarshal(line, &r); err != nil || r.Status == nil || r.WallMS == nil || !hex64.MatchString(r.Key) {
			t.Fatalf("invalid fixture receipt %q: %v", line, err)
		}
		rows = append(rows, r)
	}
	return raw, rows
}

func receiptAcceptanceOne(t *testing.T, events []map[string]any, name string) map[string]any {
	t.Helper()
	ev := eventsNamed(events, name)
	if len(ev) != 1 {
		t.Fatalf("%s: got %v, want one event", name, ev)
	}
	return ev[0]
}

func receiptAcceptanceRan(t *testing.T, events []map[string]any, command string, status int) {
	t.Helper()
	cmd := receiptAcceptanceOne(t, events, "command")
	if cmd["name"] != receiptAcceptanceCheck || cmd["command"] != command || cmd["before_change"] != true {
		t.Fatalf("unexpected baseline command: %v", cmd)
	}
	r := receiptAcceptanceOne(t, events, "command_result")
	if r["name"] != receiptAcceptanceCheck || r["status"] != float64(status) {
		t.Fatalf("command result %v, want real exit status %d", r, status)
	}
	if reused := eventsNamed(events, "baseline_reuse_receipt"); len(reused) != 0 {
		t.Fatalf("executed baseline logged reuse: %v", reused)
	}
}

func receiptAcceptanceMarker(t *testing.T, e *env, runs int) {
	t.Helper()
	if marker, want := e.read("marker"), strings.Repeat("ran\n", runs); marker != want {
		t.Fatalf("marker = %q, want %q", marker, want)
	}
}

func receiptAcceptanceHit(t *testing.T, e *env, id string, seed observedBaselineReceipt) {
	t.Helper()
	events := e.events(id)
	hit := receiptAcceptanceOne(t, events, "baseline_reuse_receipt")
	want := map[string]any{
		"event": "baseline_reuse_receipt", "name": receiptAcceptanceCheck,
		"reuse_sha256": seed.Key, "receipt": seed.Log, "saved_wall_ms": float64(*seed.WallMS),
	}
	for k, v := range want {
		if hit[k] != v {
			t.Fatalf("baseline_reuse_receipt %v, want %s=%v", hit, k, v)
		}
	}
	for _, kind := range []string{"command", "command_result"} {
		if got := eventsNamed(events, kind); len(got) != 0 {
			t.Fatalf("unexpected %s event for reused baseline: %v", kind, got)
		}
	}
	base := receiptAcceptanceOne(t, events, "baseline_checks")
	times, ok := base["timings"].([]any)
	if base["checks"] != float64(1) || !reflect.DeepEqual(base["failing"], []any{}) || !ok || len(times) != 1 {
		t.Fatalf("baseline_checks does not include the passing check: %v", base)
	}
	row, ok := times[0].(map[string]any)
	if !ok || row["name"] != receiptAcceptanceCheck {
		t.Fatalf("baseline_checks does not list %q: %v", receiptAcceptanceCheck, times)
	}
	rows := checkRows(t, e.result(id))
	if len(rows) != 1 || rows[0]["name"] != receiptAcceptanceCheck || rows[0]["command"] != receiptAcceptanceCommand {
		t.Fatalf("wrong CheckBaseline result: %v", rows)
	}
	expectSide(t, rows[0], "before", "passed", 0, "")
}

func TestBaselineReceiptAcceptance(t *testing.T) {
	for _, kind := range []string{"green", "pass"} {
		t.Run(kind, func(t *testing.T) {
			e, _ := receiptAcceptanceFixture(t, receiptAcceptanceCommand)
			first := receiptAcceptanceBuild(t, e, kind == "pass")
			before, receipts := receiptAcceptanceStore(t, e)
			count, source := 1, "baseline"
			if kind == "pass" {
				count, source = 2, "pass"
			}
			if len(receipts) != count {
				t.Fatalf("first Build receipts = %+v, want %d", receipts, count)
			}
			seed := receipts[len(receipts)-1]
			if seed.Log != e.runPath(first, "log.jsonl") || seed.Source != source || *seed.Status != 0 {
				t.Fatalf("first Build did not write the green %s receipt: %+v", source, seed)
			}
			receiptAcceptanceMarker(t, e, 1)
			// Verification ignores the session identity, not the real inputs to the check.
			e.extraEnv = append(e.extraEnv, "KOGEN_ATTEMPT_ID=second")
			second := receiptAcceptanceBuild(t, e, false)
			receiptAcceptanceMarker(t, e, 1)
			receiptAcceptanceHit(t, e, second, seed)
			after, _ := receiptAcceptanceStore(t, e)
			if !bytes.Equal(before, after) {
				t.Fatal("reused check changed the receipt file")
			}
		})
	}

	for _, kind := range []string{"tree", "command", "tool", "lockfile", "PATH"} {
		t.Run(kind, func(t *testing.T) {
			command := receiptAcceptanceCommand
			e, tool := receiptAcceptanceFixture(t, command)
			receiptAcceptanceBaseline(t, e, command)
			_, seed := receiptAcceptanceStore(t, e)
			if len(seed) != 1 || *seed[0].Status != 0 {
				t.Fatalf("missing matching green seed: %+v", seed)
			}
			receiptAcceptanceMarker(t, e, 1)
			switch kind {
			case "tree":
				e.write("app.txt", "changed source\n")
			case "command":
				command += "; :"
			case "tool":
				writeFile(t, tool, "#!/bin/sh\nprintf 'Elixir 2.0\n'\n", 0o755)
			case "lockfile":
				e.write("mix.lock", "fixture lock v2\n")
			case "PATH":
				e.extraEnv[0] += string(os.PathListSeparator) + t.TempDir()
			}
			id := receiptAcceptanceBaseline(t, e, command)
			receiptAcceptanceMarker(t, e, 2)
			ev := e.events(id)
			receiptAcceptanceRan(t, ev, command, 0)
			shadow := receiptAcceptanceOne(t, ev, "reuse_shadow")
			if shadow["would_reuse"] != false || shadow["reuse_sha256"] == seed[0].Key {
				t.Fatalf("changed %s did not miss the old key %s: %v", kind, seed[0].Key, shadow)
			}
		})
	}

	for _, kind := range []string{"failed", "off", "corrupt"} {
		t.Run(kind, func(t *testing.T) {
			command, status := receiptAcceptanceCommand, 0
			if kind == "failed" {
				command += "; exit 1"
				status = 1
			}
			e, _ := receiptAcceptanceFixture(t, command)
			if kind == "off" {
				// The switch is a stable session variable in the pinned key. Seed with
				// the same switch value so the second Build has a real matching hit.
				e.extraEnv = append(e.extraEnv, "KOGEN_BASELINE_REUSE=off")
			}
			first := receiptAcceptanceBuild(t, e, false)
			receiptAcceptanceRan(t, e.events(first), command, status)
			raw, receipts := receiptAcceptanceStore(t, e)
			if len(receipts) != 1 || *receipts[0].Status != status {
				t.Fatalf("fixture wanted precisely one status-%d receipt: %+v", status, receipts)
			}
			if kind == "corrupt" {
				// Leave the matching green line intact before the corrupt suffix.
				e.write(".git/kogen-reuse-shadow", string(raw)+"not a JSON receipt\n")
			}
			second := receiptAcceptanceBuild(t, e, false)
			receiptAcceptanceMarker(t, e, 2)
			events := e.events(second)
			receiptAcceptanceRan(t, events, command, status)
			if kind == "corrupt" {
				ev := receiptAcceptanceOne(t, events, "reuse_shadow_unavailable")
				reason, ok := ev["reason"].(string)
				if !ok || strings.TrimSpace(reason) == "" {
					t.Fatalf("unavailable shadow lacks a reason: %v", ev)
				}
			} else {
				shadow := receiptAcceptanceOne(t, events, "reuse_shadow")
				if shadow["reuse_sha256"] != receipts[0].Key || shadow["would_reuse"] != (kind == "off") {
					t.Fatalf("%s: wrong shadow observation for matching key: %v", kind, shadow)
				}
				if kind == "off" && shadow["receipt"] != e.runPath(first, "log.jsonl") {
					t.Fatalf("switch shadow receipt %v, want the first Build's log", shadow)
				}
			}
		})
	}
}
