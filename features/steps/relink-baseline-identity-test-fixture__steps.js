'use strict';
const { Given, Then } = require('@cucumber/cucumber');
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert');

const TEST_FILE = 'build/baseline_cache_test.go';
const TEST_NAME = 'TestBaselinePerBaseIdentity';

function functionBody(src, label) {
  const start = src.indexOf('func ' + TEST_NAME + '(');
  assert.ok(start >= 0, label + ': func ' + TEST_NAME + ' not found in ' + TEST_FILE);
  const end = src.indexOf('\n}\n', start);
  assert.ok(end > start, label + ': end of func ' + TEST_NAME + ' not found');
  return src.slice(start, end + 3);
}

function currentBody() {
  return functionBody(fs.readFileSync(path.join(process.cwd(), TEST_FILE), 'utf8'), 'working tree');
}

function headBody() {
  const r = spawnSync('git', ['show', 'HEAD:' + TEST_FILE], { cwd: process.cwd(), encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  assert.strictEqual(r.status, 0, 'git show HEAD:' + TEST_FILE + ' failed: ' + r.stderr);
  return functionBody(r.stdout, 'HEAD');
}

function changedPaths() {
  const r = spawnSync('git', ['status', '--porcelain', '--untracked-files=all'], { cwd: process.cwd(), encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  assert.strictEqual(r.status, 0, 'git status failed: ' + r.stderr);
  const changed = [];
  for (const line of r.stdout.split('\n').filter(Boolean)) {
    for (const p of line.slice(3).split(' -> ')) {
      if (p.startsWith('.kogen/') || p.startsWith('features/steps/relink-baseline-identity-test-fixture__')) continue;
      changed.push(p);
    }
  }
  return changed;
}

Given('relink-baseline-identity-test-fixture: the repository checkout', function () {
  assert.ok(fs.existsSync(path.join(process.cwd(), TEST_FILE)), TEST_FILE + ' is missing');
});

// Passes on the pristine source: the existing guard, failure text, common child
// invocation, assertion messages, absence of skips and the test-file-only scope
// are checked directly, without launching Go.
Then('relink-baseline-identity-test-fixture: the equality guard, failure text and common child invocation are preserved', function () {
  const body = currentBody();
  assert.match(body, /if one == two \{\s*t\.Fatal\("executable bytes ignored"\)\s*\}/, 'the one == two failure "executable bytes ignored" is missing');
  assert.strictEqual((body.match(/exec\.Command\(childPath,/g) || []).length, 1, TEST_NAME + ' must start the child from childPath in exactly one place');
  assert.ok(body.includes('"-test.run=^' + TEST_NAME + '$", "-test.v"'), 'child arguments changed');
  assert.ok(body.includes('"BASELINE_ID_CHILD="+root'), 'child environment changed');
  assert.ok(body.includes('"identity-test"'), 'child path name changed');
  for (const pattern of [/\bt\.Skip/, /runtime\.GOOS/, /runtime\.GOARCH/, /testing\.Short\(\)/]) {
    assert.ok(!pattern.test(body), TEST_NAME + ' contains a skip or platform condition matching ' + pattern);
  }
  const messages = [...headBody().matchAll(/\bt\.(?:Fatalf?|Errorf?)\(\s*("(?:[^"\\]|\\.)*")/g)].map((m) => m[1]);
  assert.ok(messages.length > 0, 'no assertion messages found at HEAD');
  for (const message of messages) {
    assert.ok(body.includes(message), 'assertion message ' + message + ' is missing from ' + TEST_NAME);
  }
  const outside = changedPaths().filter((p) => p !== TEST_FILE);
  assert.deepStrictEqual(outside, [], 'paths other than ' + TEST_FILE + ' differ from HEAD: ' + JSON.stringify(outside));
});

// Fails on the pristine source, which still appends a byte and never re-links.
Then('relink-baseline-identity-test-fixture: the second executable is a Go re-link with a distinct linker build ID moved into the same path with no appended bytes', function () {
  const body = currentBody();
  assert.match(body, /exec\.Command\(\s*"go",\s*"test",\s*"-c",\s*"-ldflags=-buildid=[^"\s=][^"\s]*",\s*"-o",\s*\w+\s*\)/,
    TEST_NAME + ' does not re-link with go test -c and a nonempty -ldflags=-buildid= value');
  assert.match(body, /os\.Rename\(\s*\w+,\s*childPath\s*\)/, TEST_NAME + ' does not move the re-linked binary into childPath');
  assert.ok(!/append\(.*\bbinary\b/.test(body), TEST_NAME + ' still builds an executable by appending to the executable bytes');
  assert.strictEqual((body.match(/os\.WriteFile\(childPath, binary, 0755\)/g) || []).length, 1, TEST_NAME + ' must write the unmodified executable bytes to childPath once');
  assert.strictEqual((body.match(/runChild\(\)/g) || []).length, 2, 'runChild must run exactly twice');
  const first = body.indexOf('runChild()');
  const rename = body.indexOf('os.Rename(');
  assert.ok(first >= 0 && rename > first && rename < body.lastIndexOf('runChild()'), 'the move must happen between the two runs');
});
