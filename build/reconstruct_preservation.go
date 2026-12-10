package build

import (
	"fmt"
	"path/filepath"
)

// preservationFiles names the complete preserved layout independently of the mutable manifest.
func (e *reconEvidence) preservationFiles(dir, digest string) map[string]string {
	files := map[string]string{"manifest.json": "", "evidence.json": digest}
	for i, r := range e.prior(dir).Receipts {
		files[fmt.Sprintf("receipts/%02d-%s", i+1, filepath.Base(r.Path))] = r.CopySHA256
	}
	return files
}

// bindPreservation is used only before the first durable preservation record. Evidence and
// receipt hashes come from the proved inputs; the manifest's own bytes are bound as well.
func (e *reconEvidence) bindPreservation(archive, dir, digest string) (map[string]string, error) {
	files := e.preservationFiles(dir, digest)
	for name, expected := range files {
		data, err := readBounded(filepath.Join(archive, name))
		if err != nil {
			return nil, err
		}
		actual := sha(data)
		if expected != "" && actual != expected {
			return nil, fmt.Errorf("the archived bytes differ from the expected bytes: %s", name)
		}
		files[name] = actual
	}
	return files, nil
}

// verifyPreservation never learns expected hashes from the archive or repairs old records.
func (e *reconEvidence) verifyPreservation(rec *reconstructionRecord, dir string) error {
	files := e.preservationFiles(dir, rec.EvidenceSHA256)
	for name := range files {
		expected := rec.Preservation[name]
		if expected == "" {
			return fmt.Errorf("missing preservation binding for %s", name)
		}
		data, err := readBounded(filepath.Join(rec.Report.Archive, name))
		if err != nil {
			return err
		}
		if sha(data) != expected {
			return fmt.Errorf("the archived bytes differ from the preservation binding: %s", name)
		}
	}
	return nil
}
