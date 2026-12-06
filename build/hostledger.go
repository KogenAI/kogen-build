package build

import (
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"os"
	"path/filepath"

	"github.com/KogenAI/kogen-coordinator/project"
)

// The host ledger: a passed check outlives its Build. Each green record is one small file under
// the Kogen data home (HOME/.kogen/check-ledger/<checkout>/<key>.json), named by the same key as
// the Build ledger (check name, command, tree, environment), so a later Build on this host and
// checkout finds it. A red result is never written, and a record is trusted only when its own
// fields match the key asked for.

// hostLedgerPath is the file of a key for this checkout, empty when there is no data home.
func (b *Attempt) hostLedgerPath(key string) string {
	home := b.s.Getenv("HOME")
	if home == "" {
		return ""
	}
	checkout := sha256.Sum256([]byte(b.Root))
	return filepath.Join(home, ".kogen", "check-ledger", hex.EncodeToString(checkout[:8]), key+".json")
}

// hostKeyer is the Verification reuse key of a command on tree. It adds what the tree hash
// cannot see (ignored lockfiles, tool versions); the switch KOGEN_BASELINE_REUSE=off and an
// unavailable reuse shadow turn the host ledger off, and every key is then empty.
func (b *Attempt) hostKeyer(tree string) func(command string) string {
	if tree == "" || b.s.Getenv("KOGEN_BASELINE_REUSE") == "off" || b.reuseShadowOff() {
		return func(string) string { return "" }
	}
	if b.hostKeys.tree != tree {
		b.hostKeys.tree, b.hostKeys.key = tree, newReuseSnapshot(b.s, b.deps.Tools, tree, b.Root).Key
	}
	return b.hostKeys.key
}

// hostLedgerFind is the host record of a check on exactly this command, tree and environment,
// written under the same Verification key; an empty snapshot key finds nothing.
func (b *Attempt) hostLedgerFind(c project.Check, tree, environment, snapshot string) (checkResult, bool) {
	key := checkKey(c.Name, c.Run, tree, environment)
	path := b.hostLedgerPath(key)
	if path == "" || snapshot == "" {
		return checkResult{}, false
	}
	raw, err := os.ReadFile(path)
	var r hostRecord
	if err != nil || json.Unmarshal(raw, &r) != nil {
		return checkResult{}, false
	}
	if r.Key != key || r.Name != c.Name || r.Command != c.Run || r.Tree != tree || r.Environment != environment || r.Snapshot != snapshot {
		return checkResult{}, false
	}
	return r.checkResult, true
}

// hostRecord is a stored record with the Verification key it was written under.
type hostRecord struct {
	checkResult
	Snapshot string `json:"snapshot"`
}

// hostLedgerWrite stores a passed record atomically; a failure only loses the reuse.
func (b *Attempt) hostLedgerWrite(r checkResult, snapshot string) {
	path := b.hostLedgerPath(r.Key)
	raw, err := json.Marshal(hostRecord{r, snapshot})
	if path == "" || snapshot == "" || err != nil || os.MkdirAll(filepath.Dir(path), 0o700) != nil {
		return
	}
	f, err := os.CreateTemp(filepath.Dir(path), ".record-")
	if err != nil {
		return
	}
	_, err = f.Write(raw)
	if cerr := f.Close(); err == nil {
		err = cerr
	}
	if err == nil {
		err = os.Rename(f.Name(), path)
	}
	if err != nil {
		os.Remove(f.Name())
	}
}
