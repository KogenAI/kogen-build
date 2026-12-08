package build

import (
	"fmt"
	"strconv"
	"strings"
	"testing"
)

// An Intent that names thousands of top-level directories cannot list every path under them
// within the bound: the index still stays bounded and its counts stay true.
func TestFileIndexVeryWideRepositoryStaysBounded(t *testing.T) {
	t.Parallel()
	var sb strings.Builder
	total := 0
	for d := 0; d < 3000; d++ {
		for f := 0; f < 20; f++ {
			fmt.Fprintf(&sb, "dir-%05d-with-a-long-name/file-%02d.txt\x00", d, f)
			total++
		}
	}
	var naming []string
	for d := 0; d < 3000; d++ {
		naming = append(naming, fmt.Sprintf("dir-%05d-with-a-long-name", d))
	}
	out := fileIndex(sb.String(), strings.Join(naming, " "))
	if len(out) > fileIndexBytes {
		t.Fatalf("index is %d bytes, want at most %d", len(out), fileIndexBytes)
	}
	if !strings.Contains(out, fmt.Sprintf("total paths: %d\n", total)) || !strings.Contains(out, "dir-00000-with-a-long-name/file-00.txt\n") {
		t.Fatalf("index lost the true total or a named path:\n%.600s", out)
	}
}

func TestFileIndexOmissionAccountingAndInputOrder(t *testing.T) {
	t.Parallel()
	var paths []string
	for i := 0; i < 1800; i++ {
		paths = append(paths,
			fmt.Sprintf("root-file-%04d.txt", i),
			fmt.Sprintf("source/direct-file-%04d.txt", i),
			fmt.Sprintf("source/nested/deeper/file-%04d.txt", i),
			fmt.Sprintf("other/nested/file-%04d.txt", i))
	}
	required := []string{"root-file-1799.txt", "source/direct-file-1799.txt", "source/nested/deeper/file-1799.txt"}
	naming := strings.Join(required, " ")
	out := fileIndex(strings.Join(paths, "\x00")+"\x00", naming)
	if len(out) > fileIndexBytes {
		t.Fatalf("index is %d bytes, want at most %d", len(out), fileIndexBytes)
	}
	reversed := make([]string, len(paths))
	for i, p := range paths {
		reversed[len(paths)-1-i] = p
	}
	if reordered := fileIndex(strings.Join(reversed, "\x00")+"\x00", naming); reordered != out {
		t.Fatal("reordering the same listing changed the complete index")
	}

	_, body, ok := strings.Cut(out, "## Listed paths\n")
	if !ok {
		t.Fatal("fixture did not produce a summarized index")
	}
	listedText, omissionText, ok := strings.Cut(body, "\n## Omitted directories\n")
	if !ok {
		t.Fatal("fixture did not produce omitted directories")
	}
	listed := map[string]bool{}
	for _, p := range strings.Split(strings.TrimSuffix(listedText, "\n"), "\n") {
		listed[p] = true
	}
	for _, p := range required {
		if !listed[p] {
			t.Errorf("named path %q is not individually listed", p)
		}
	}
	omitted := map[string]int{}
	var root, direct, nested int
	for _, p := range paths {
		if listed[p] {
			continue
		}
		omitted[p] = 0
		switch {
		case !strings.Contains(p, "/"):
			root++
		case strings.HasPrefix(p, "source/nested/"):
			nested++
		case strings.HasPrefix(p, "source/"):
			direct++
		}
	}
	if root == 0 || direct == 0 || nested == 0 {
		t.Fatalf("fixture must omit root, direct and descendant files; got %d, %d, %d", root, direct, nested)
	}
	sum := 0
	for _, line := range strings.Split(strings.TrimSuffix(omissionText, "\n"), "\n") {
		dir, countText, ok := strings.Cut(line, ": ")
		if !ok || !strings.HasSuffix(dir, "/") || !strings.HasSuffix(countText, " omitted paths") {
			t.Fatalf("invalid omission entry %q", line)
		}
		count, err := strconv.Atoi(strings.TrimSuffix(countText, " omitted paths"))
		if err != nil {
			t.Fatalf("invalid omission count in %q: %v", line, err)
		}
		covered := 0
		for p := range omitted {
			if (dir == "./" && !strings.Contains(p, "/")) || (dir != "./" && strings.HasPrefix(p, dir)) {
				omitted[p]++
				covered++
			}
		}
		if count != covered || covered == 0 {
			t.Errorf("entry %q reports %d paths, independently counted %d", dir, count, covered)
		}
		sum += count
	}
	for p, coverage := range omitted {
		if coverage != 1 {
			t.Errorf("omitted path %q is covered %d times, want exactly once", p, coverage)
		}
	}
	if sum != len(omitted) {
		t.Errorf("omission entries sum to %d, want %d", sum, len(omitted))
	}
	if !strings.Contains(out, fmt.Sprintf("omitted paths: %d\n", len(omitted))) {
		t.Errorf("reported omitted total does not match %d independently derived paths", len(omitted))
	}
}

func TestFileIndexControlCharacters(t *testing.T) {
	path := "docs/new\nline/tab\tend/return\rend/slash\\end/unit\x1fend.txt"
	ordinary := "docs/café.txt"
	out := fileIndex(path+"\x00"+ordinary+"\x00", "docs")

	cases := []struct{ name, escaped, raw string }{
		{"newline", `new\nline`, "new\nline"},
		{"tab", `tab\tend`, "tab\tend"},
		{"carriage return", `return\rend`, "return\rend"},
		{"backslash", `slash\\end`, `slash\end`},
		{"unit separator", `unit\x1fend`, "unit\x1fend"},
	}
	for _, tc := range cases {
		if !strings.Contains(out, tc.escaped) {
			t.Errorf("%s: missing escape %q in %q", tc.name, tc.escaped, out)
		}
		if strings.Contains(out, tc.raw) {
			t.Errorf("%s: raw character present in %q", tc.name, out)
		}
	}
	line := `docs/new\nline/tab\tend/return\rend/slash\\end/unit\x1fend.txt`
	if !strings.Contains(out, "\n"+line+"\n") {
		t.Errorf("escaped path is not a complete line in %q", out)
	}
	if !strings.Contains(out, "\n"+ordinary+"\n") {
		t.Errorf("ordinary path is not an unchanged complete line in %q", out)
	}
}

func TestFileIndexEmptyAccounting(t *testing.T) {
	cases := []struct {
		name, listing, path string
	}{
		{"empty", "", ""},
		{"NUL only", "\x00", ""},
		{"one path", "a\x00", "a"},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			naming := ""
			count := 0
			rows := ""
			if tc.path != "" {
				naming = tc.path
				count = 1
				rows = tc.path + "\n"
			}
			wantCompact := fmt.Sprintf("# Files\n\ntotal paths: %d\nlisted paths: %d\nomitted paths: 0\n\n%s\n\n## Listed paths\n%s", count, count, fileIndexNotice, rows)
			if got := fileIndex(tc.listing, naming); got != wantCompact {
				t.Errorf("index = %q, want %q", got, wantCompact)
			}
		})
	}
}

func TestDisplayPathBackslashNDiffersFromNewline(t *testing.T) {
	literal := displayPath(`docs/a\nb.txt`)
	newline := displayPath("docs/a\nb.txt")
	if literal == newline {
		t.Fatalf("distinct paths display the same: %q", literal)
	}
	if literal != `docs/a\\nb.txt` || newline != `docs/a\nb.txt` {
		t.Errorf("literal %q, newline %q", literal, newline)
	}
}

func TestDisplayPathEscapesBackslashWithoutControlCharacter(t *testing.T) {
	cases := []struct{ path, want string }{
		{`a\b`, `a\\b`},
		{`a\\b`, `a\\\\b`},
		{`dir\`, `dir\\`},
		{"a\\\tb", `a\\\tb`},
	}
	for _, tc := range cases {
		if got := displayPath(tc.path); got != tc.want {
			t.Errorf("displayPath(%q) = %q, want %q", tc.path, got, tc.want)
		}
	}
	out := fileIndex("a\\b\x00", "`a\\b`")
	if !strings.Contains(out, "\n"+`a\\b`+"\n") {
		t.Errorf("index does not show the escaped backslash: %q", out)
	}
}

func TestDisplayPathOrdinaryPathsUnchanged(t *testing.T) {
	for _, p := range []string{"docs/a b.txt", "docs/café/日本語.md", "x/!@#$%^&*()[]{};'\",.<>?|`~+=-_.txt", ""} {
		if got := displayPath(p); got != p {
			t.Errorf("displayPath(%q) = %q, want unchanged", p, got)
		}
	}
	for p, want := range map[string]string{"a\x00b": `a\x00b`, "a\x7fb": `a\x7fb`, "a\rb": `a\rb`} {
		if got := displayPath(p); got != want {
			t.Errorf("displayPath(%q) = %q, want %q", p, got, want)
		}
	}
}

func TestNamedPathsFollowTheIntentTextOnly(t *testing.T) {
	paths := []string{"README.md", "build/a.go", "build/sub/b.go", "docs/notes.md", "features/steps/s.js"}
	intent := "# T\n\nAcceptance:\n- features/steps/s.js\n- docs/notes.md\n\nChange (`build/`), then \"README.md\"; not buil or doc.\n\n## Tests\n- x\n"
	got := namedPaths(paths, intent)
	want := []string{"README.md", "build/a.go", "build/sub/b.go"}
	if strings.Join(got, ",") != strings.Join(want, ",") {
		t.Fatalf("named %q, want %q", got, want)
	}
}

func TestFileIndexListsAllNamedPathsWhenTheyFit(t *testing.T) {
	var listing strings.Builder
	for i := 0; i < 2000; i++ {
		fmt.Fprintf(&listing, "build/file-%04d.txt\x00", i)
	}
	out := fileIndex(listing.String(), "build")
	if !strings.Contains(out, "listed paths: 2000\n") {
		t.Fatalf("named paths omitted despite fitting: %.200s", out)
	}
}

func TestNamingResumesAfterAcceptanceList(t *testing.T) {
	out := fileIndex("accepted.txt\x00build/a.go\x00", "Acceptance:\n- accepted.txt\nChange build now.\n")
	if !strings.Contains(out, "\nbuild/a.go\n") || strings.Contains(out, "\naccepted.txt\n") {
		t.Fatalf("wrong scoped index: %s", out)
	}
}
