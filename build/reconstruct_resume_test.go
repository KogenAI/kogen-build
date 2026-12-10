package build

import (
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"reflect"
	"testing"

	"github.com/KogenAI/kogen-coordinator/git"
	"github.com/KogenAI/kogen-loop/sys"
)

func TestReconstructDamagedPreservationHoldsWithoutEffects(t *testing.T) {
	for _, phase := range []string{phasePreserved, phaseFenced} {
		for _, target := range []string{"manifest.json", "evidence.json", "first receipt", "last receipt", "bindings"} {
			changes := []string{"remove", "append"}
			if target == "evidence.json" || target == "last receipt" {
				changes = append(changes, "rehash manifest")
			}
			for _, change := range changes {
				t.Run(phase+"/"+target+"/"+change, func(t *testing.T) {
					f := newReconFixture(t)
					original, code := f.run(phase)
					if code != 1 || original.State != reconInterrupted {
						t.Fatalf("setup: %d %+v", code, original)
					}
					original, code, _ = ReadReconstruction(f.checkout, problem20Item, nil)
					if code != 1 || original.State != reconInterrupted {
						t.Fatalf("setup readback: %d %+v", code, original)
					}
					read := func(path string) []byte {
						t.Helper()
						b, err := os.ReadFile(path)
						if err != nil {
							t.Fatal(err)
						}
						return b
					}
					write := func(path string, b []byte) {
						t.Helper()
						if err := os.WriteFile(path, b, 0o600); err != nil {
							t.Fatal(err)
						}
					}
					raw := read(f.evidence)
					record := recordPath(f.checkout, problem20Item, sha(raw))
					name := target
					if target == "first receipt" || target == "last receipt" {
						i := 0
						if target == "last receipt" {
							i = len(f.receipts) - 1
						}
						name = fmt.Sprintf("receipts/%02d-%s", i+1, filepath.Base(f.receipts[i]))
					}
					if target == "bindings" {
						var rec map[string]any
						if err := json.Unmarshal(read(record), &rec); err != nil {
							t.Fatal(err)
						}
						if change == "remove" {
							delete(rec, "preservation")
						} else {
							// A partial binding cannot prove the whole preservation either.
							delete(rec["preservation"].(map[string]any), "manifest.json")
						}
						b, err := json.MarshalIndent(rec, "", "  ")
						if err != nil {
							t.Fatal(err)
						}
						write(record, b)
					} else {
						path := filepath.Join(f.archive, name)
						if change == "remove" {
							if err := os.Remove(path); err != nil {
								t.Fatal(err)
							}
						} else {
							altered := append(read(path), '\n')
							write(path, altered)
							if change == "rehash manifest" {
								manifest := filepath.Join(f.archive, "manifest.json")
								var m map[string]any
								if err := json.Unmarshal(read(manifest), &m); err != nil {
									t.Fatal(err)
								}
								for _, entry := range m["files"].([]any) {
									file := entry.(map[string]any)
									if file["name"] == name {
										file["sha256"] = sha(altered)
									}
								}
								if name == "evidence.json" {
									m["evidence_sha256"] = sha(altered)
								}
								b, err := json.Marshal(m)
								if err != nil {
									t.Fatal(err)
								}
								write(manifest, b)
							}
						}
					}
					snapshot := func() map[string]string {
						t.Helper()
						files := map[string]string{record: string(read(record)), f.evidence: string(read(f.evidence))}
						for _, p := range f.receipts {
							files[p] = string(read(p))
						}
						if err := filepath.WalkDir(f.archive, func(p string, d os.DirEntry, err error) error {
							if err != nil {
								return err
							}
							if !d.IsDir() {
								files[p] = string(read(p))
							}
							return nil
						}); err != nil {
							t.Fatal(err)
						}
						return files
					}
					before := snapshot()
					// Independently exercise revalidation with the ordinary lock held, so
					// a preflight hold cannot mask a missing locked integrity check.
					lock, err := git.AcquireBuild(f.checkout, sys.New())
					if err != nil {
						t.Fatal(err)
					}
					recs, err := recordsFor(f.checkout, problem20Item)
					if err != nil {
						lock.Release()
						t.Fatal(err)
					}
					var ev reconEvidence
					if err := json.Unmarshal(raw, &ev); err != nil {
						lock.Release()
						t.Fatal(err)
					}
					h, _ := ev.eligibility(f.checkout, filepath.Dir(f.evidence), ev.Baseline.Head, false, recs[sha(raw)])
					lock.Release()
					if h == nil {
						t.Fatal("damaged preservation accepted under the Build lock")
					}
					r, code, problem := Reconstruct(sys.New(), ReconstructInput{Project: f.checkout, Evidence: f.evidence, Archive: f.archive})
					if code != 1 || problem == nil || problem.Kind != reconHeld || r.State != reconHeld || r.Reason == "" || len(r.Attempts) != 0 || len(r.Wakes) != 0 {
						t.Fatalf("not held: %d %+v %+v", code, r, problem)
					}
					back, code, _ := ReadReconstruction(f.checkout, problem20Item, nil)
					if code != 1 || !reflect.DeepEqual(back, original) || f.records() != 1 {
						t.Fatalf("hold advanced readback: %d %+v", code, back)
					}
					if !reflect.DeepEqual(before, snapshot()) {
						t.Fatal("hold changed record, archive or source bytes")
					}
				})
			}
		}
	}
}
