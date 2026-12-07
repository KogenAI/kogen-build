package build

import (
	"path"
	"slices"
	"strings"

	"github.com/KogenAI/kogen-loop/sys"
)

// historyChanged lists the approved historical files of the start commit that the candidate tree
// edits or deletes: every file of another Intent's folder, and the step files and drivers named
// after another Intent in features/steps. Files the Build adds are not edits.
func (b *Attempt) historyChanged(tree string) ([]string, error) {
	changed, err := b.repo.Changed(b.Start, tree)
	if err != nil || len(changed) == 0 {
		return nil, err
	}
	listing, err := b.repo.OK("ls-tree", "-r", "--name-only", "-z", b.Start, "--", ".kogen/intents", "features/steps")
	if err != nil {
		return nil, err
	}
	var slugs, tracked []string
	for _, p := range strings.Split(listing, "\x00") {
		if p == "" {
			continue
		}
		tracked = append(tracked, p)
		if rest, ok := strings.CutPrefix(p, ".kogen/intents/"); ok {
			if slug, _, ok := strings.Cut(rest, "/"); ok && slug != b.Slug && !slices.Contains(slugs, slug) {
				slugs = append(slugs, slug)
			}
		}
	}
	historical := func(p string) bool {
		if rest, ok := strings.CutPrefix(p, ".kogen/intents/"); ok {
			slug, _, _ := strings.Cut(rest, "/")
			return slug != b.Slug
		}
		rest, ok := strings.CutPrefix(p, "features/steps/")
		if !ok {
			return false
		}
		name, _, _ := strings.Cut(rest, "/")
		name = path.Base(name)
		for _, slug := range slugs {
			if strings.HasPrefix(name, slug+"__") || strings.HasPrefix(name, strings.ReplaceAll(slug, "-", "_")+"_") {
				return true
			}
		}
		return false
	}
	var out []string
	for _, p := range changed {
		if historical(p) && slices.Contains(tracked, p) {
			out = append(out, p)
		}
	}
	return out, nil
}

// historyIntact refuses a candidate that edits an approved historical Intent file or step file.
func (b *Attempt) historyIntact(tree string) error {
	paths, err := b.historyChanged(tree)
	if err != nil {
		return err
	}
	if len(paths) > 0 {
		return sys.Fail("candidate", "history_changed", "the Build changed approved historical files: "+strings.Join(paths, ", ")+
			"; nothing was committed; discard the edits", 1)
	}
	return nil
}
