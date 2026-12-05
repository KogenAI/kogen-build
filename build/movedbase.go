package build

import (
	"context"
	"fmt"
	"os"
	"path/filepath"
	"regexp"
	"strings"

	"github.com/KogenAI/kogen-coordinator/git"
	"github.com/KogenAI/kogen-coordinator/route"
	"github.com/KogenAI/kogen-loop/provider"
	"github.com/KogenAI/kogen-loop/sys"
	"github.com/KogenAI/kogen-verification/verify"
)

// cleanReplayTree replays the reviewed delta from the recorded old start commit onto the
// observed destination commit with Git's three-way merge semantics, without touching the
// checkout: a disposable commit carries the saved candidate tree with the old start as its
// parent, and merge-tree writes the merged tree. It returns that tree only when the replay is
// clean; a conflict (or any Git failure) yields ok false, so the Build stays held. The objects
// are written wherever env directs them, so a preflight can decide eligibility in its private
// object view without leaving anything in the checkout.
func cleanReplayTree(repo *git.Repo, env []string, base, dest, candidate string) (string, bool) {
	identity := append(append([]string{}, env...), "GIT_AUTHOR_NAME=Kogen", "GIT_AUTHOR_EMAIL=kogen@example.invalid", "GIT_COMMITTER_NAME=Kogen", "GIT_COMMITTER_EMAIL=kogen@example.invalid")
	ctl, err := repo.OKEnv(identity, "-c", "commit.gpgsign=false", "commit-tree", candidate, "-p", base, "-m", "kogen reviewed candidate")
	if err != nil {
		return "", false
	}
	out, err := repo.OKEnv(env, "merge-tree", "--write-tree", "--merge-base="+base, dest, strings.TrimSpace(ctl))
	if err != nil {
		return "", false
	}
	tree := strings.TrimSpace(out)
	if i := strings.IndexByte(tree, '\n'); i >= 0 {
		tree = tree[:i]
	}
	if !objectID(tree) {
		return "", false
	}
	return tree, true
}

// resumeMovedBase continues a definite commit_failed Build whose destination branch tip moved
// and whose reviewed candidate replays cleanly onto it. The preflight already decided the
// replay is clean and kept every custody check; here the destination identity is rechecked, the
// replay is materialized in the checkout, and the same Build lineage runs fresh verification,
// independent review and the commit on the rebased tree. It never starts a builder round.
func (b *Attempt) resumeMovedBase(ctx context.Context, ev resumeEvidence) error {
	id := *b.Parent
	// Recheck the destination identity before applying the replay; if it moved again the
	// ordinary landing guards refuse.
	branch, branchErr := b.repo.OK("rev-parse", "--symbolic-full-name", "HEAD")
	if b.repo.Head() != ev.dest || branchErr != nil || strings.TrimSpace(branch) != ev.branch {
		return refuse(id, "HEAD moved or uncertain commit; inspect git log", "")
	}
	old := b.Start
	rebased, ok := cleanReplayTree(b.repo, nil, old, ev.dest, ev.doc.Candidate)
	if !ok || rebased != ev.rebased {
		return refuse(id, "the reviewed candidate no longer replays cleanly onto the destination", "")
	}
	// Recheck custody immediately before materializing without changing the user index.
	if err := b.indexIntact(); err != nil {
		return refuse(id, "index/staged custody changed", "")
	}
	candidate, err := snapshotTree(b.repo, old, nil)
	if err != nil || candidate != ev.doc.Candidate {
		return refuse(id, "candidate contents changed", "")
	}
	if err := b.checkMovedReplay(ev.doc.Candidate, rebased); err != nil {
		return refuse(id, err.Error(), "")
	}
	if _, err := b.repo.RestoreTree(ev.doc.Candidate, rebased); err != nil {
		return err
	}
	tree, err := snapshotTree(b.repo, ev.dest, nil)
	if err != nil {
		return err
	}
	if tree != rebased {
		return refuse(id, "the replayed checkout is not the reviewed rebased tree", "")
	}
	b.Start = ev.dest
	if b.StartTree, err = b.repo.Resolve(ev.dest + "^{tree}"); err != nil {
		return err
	}
	// The continuation verifies the rebased tree fresh, then reviews and commits it. A
	// tree-agnostic checkpoint keeps the saved evidence valid across the new base, and no
	// earlier check result or green pass authorizes anything on it.
	b.Continuation = Continuation{Stage: StageBuilderVerify}
	b.CheckResults = nil
	b.freshCorrection = true
	if err := b.Track(); err != nil {
		return err
	}
	b.Run.Event(map[string]any{"event": "moved_base", "parent": id, "old_start": old,
		"destination": ev.dest, "rebased_tree": rebased})
	return b.runMovedBaseCycle(ctx)
}

// runMovedBaseCycle drives the rebased tree through fresh setup, the whole original acceptance
// and configured checks, a fresh independent review, verification of any review repair, and the
// commit. Like the corrected-candidate continuation it never starts a builder round: a red
// rebased candidate stops the continuation unlanded with its new verification result.
func (b *Attempt) runMovedBaseCycle(ctx context.Context) error {
	if err := b.repo.CheckCommitMsg(b.s, b.intent.Title, b.Slug); err != nil {
		return err
	}
	if err := b.BaselineIntact(); err != nil {
		return err
	}
	if err := b.readiness().Setup(ctx, b.s, b.Root, false); err != nil {
		return err
	}
	if err := verify.RequireTools(b.s, b.deps.Tools, b.Root, b.Config, true); err != nil {
		return err
	}
	if err := b.BaselineIntact(); err != nil {
		return err
	}
	if err := provider.RequireLogin(b.s.Getenv("HOME"), buildRoles(b.Config)); err != nil {
		return err
	}
	feedback, landed, err := route.Cycle(ctx, steps{b}, false)
	if err != nil {
		return err
	}
	if !landed {
		return sys.Fail("verification", "moved_base_red",
			"the rebased candidate failed fresh verification and stays uncommitted:\n"+feedback, 1)
	}
	return nil
}

// checkMovedReplay refuses protected upstream drift and collisions with ignored checkout files.
func (b *Attempt) checkMovedReplay(from, to string) error {
	paths, err := b.observedChanges(from, to)
	if err != nil {
		return err
	}
	entries, err := b.repo.TreeEntries(from)
	if err != nil {
		return err
	}
	tracked := map[string]bool{}
	for _, e := range entries {
		tracked[e.Path] = true
	}
	for _, p := range paths {
		if strings.HasPrefix(p, ".kogen/") || b.BaselineDigests[p] != "" || matchesProtect(p, b.Config.Protect) {
			return fmt.Errorf("destination changes approved or protected path %s", p)
		}
		if tracked[p] {
			continue
		}
		for q := p; q != "."; q = filepath.Dir(q) {
			info, err := os.Lstat(filepath.Join(b.Root, q))
			if os.IsNotExist(err) {
				continue
			}
			if err != nil {
				return err
			}
			if q == p || !info.IsDir() {
				return fmt.Errorf("destination replay collides with checkout path %s", q)
			}
		}
	}
	return nil
}

// matchesProtect uses the project baseline's supported glob and folder semantics, including
// paths newly introduced by the destination that are not yet in the checkout's baseline.
func matchesProtect(path string, patterns []string) bool {
	for _, entry := range patterns {
		pat := strings.TrimRight(entry, "/")
		if strings.HasPrefix(path, pat+"/") {
			return true
		}
		var re strings.Builder
		re.WriteString("^")
		for i := 0; i < len(pat); {
			switch {
			case strings.HasPrefix(pat[i:], "**/"):
				re.WriteString("(?:.*/)?")
				i += 3
			case strings.HasPrefix(pat[i:], "**"):
				re.WriteString(".*")
				i += 2
			case pat[i] == '*':
				re.WriteString("[^/]*")
				i++
			case pat[i] == '?':
				re.WriteString("[^/]")
				i++
			default:
				re.WriteString(regexp.QuoteMeta(pat[i : i+1]))
				i++
			}
		}
		re.WriteString("$")
		if regexp.MustCompile(re.String()).MatchString(path) {
			return true
		}
	}
	return false
}
