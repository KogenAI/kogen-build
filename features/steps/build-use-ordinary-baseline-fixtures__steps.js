'use strict';

const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const { createHash } = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const slug = 'build-use-ordinary-baseline-fixtures';
const prefix = slug + ': ';
const source = 'build/baseline_cache_test.go';
const controlData = `.kogen/intents/${slug}/observer.json`;
const names = [
  'TestBaselineCacheTreeAndCustody', 'TestBaselinePerBaseEligibility', 'TestBaselinePerBaseIdentity',
  'TestBaselineComparisonPassingOutput', 'TestBaselinePerBaseFailures', 'TestBaselinePerBaseCustody',
];
const filter = '^(' + names.join('|') + ')$';
const command = `go test -count=1 -v ./build -run '${filter}'`;

function runTests() {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), slug + '-'));
  try {
    const trace = path.join(temp, 'git.trace');
    const run = spawnSync('go', ['test', '-count=1', '-v', './build', '-run', filter], {
      encoding: 'utf8', env: { ...process.env, GIT_TRACE: trace }, timeout: 100000,
      maxBuffer: 4 * 1024 * 1024,
    });
    return { ...run, command, trace: fs.existsSync(trace) ? fs.readFileSync(trace, 'utf8') : '' };
  } finally {
    fs.rmSync(temp, { recursive: true, force: true });
  }
}

function expectPass(run, required) {
  const text = run.stdout || '';
  for (const name of required) {
    const results = [...text.matchAll(new RegExp(`^--- (PASS|FAIL|SKIP): ${name} \\(.*\\)\\r?$`, 'gm'))].map(match => match[1]);
    assert.ok(results.length === 1 && results[0] === 'PASS',
      `${name}: expected one passing result from ${run.command}; observed ${results.join(', ') || 'no result'} (exit ${run.status}).\n${text}\n${run.stderr || ''}\n${run.error || ''}`);
  }
}

function expectOrdinary(run) {
  const context = `${names.join(', ')}: ${run.command} (exit ${run.status})`;
  const output = `\n${run.stdout || ''}\n${run.stderr || ''}\n${run.error || ''}`;
  assert.ok(run.status === 0 && !run.error, `${context} did not complete successfully.${output}`);
  assert.match(run.trace, /trace: built-in: git init\b/, `${context}: Git tracing did not observe fixture setup${output}`);
  const adds = run.trace.split('\n').filter(line => /trace: built-in: git worktree\b.*\badd\b/.test(line));
  assert.equal(adds.length, 0, `${context}: baseline cache tests invoked git worktree add; use ordinary disposable repositories${output}`);
}

function span(text, start, end, name) {
  const begin = text.indexOf(start);
  const finish = begin < 0 ? -1 : text.indexOf(end, begin + start.length);
  assert.ok(begin >= 0 && finish > begin, `${name}: missing preserved control in ${source} (${start.trim()})`);
  return text.slice(begin, finish + end.length);
}

// Inline controls have no individual Go summary row. Check the retained
// intervals against 5e4b938 fingerprints without needing its Git history.
function expectPreserved(digests, candidate) {
  const sections = [
    ...[names[0], names[1], names[3], names[4]].map(name => [name, `func ${name}(`, '\n}\n', name]),
    [names[2], '\n\tchanged := func() {', '\n}\n', 'changed-input controls'],
    [names[5], '\n\tcommon := filepath.Join(root, ".git", "kogen-baselines")', '\n\t\tt.Fatal("persisted secret")\n\t}', 'private-record control'],
    [names[5], '\n\t// Race readers against publication.', '\n}', 'concurrent-publication and invalid-record controls'],
  ];
  for (const [name, start, end, label] of sections) {
    const retained = span(candidate, start, end, name).replace(/\bchild\((?:root|other)\)/g, 'child(fixture)');
    const got = createHash('sha256').update(retained).digest('hex');
    assert.equal(got, digests[label], `${name}: changed ${label} in ${source}`);
  }
}

if (require.main === module) {
  // The known-good sample is actual Go output from the unchanged repository.
  const mode = process.argv[2];
  const fixture = JSON.parse(fs.readFileSync(process.argv[3], 'utf8'));
  const original = fs.readFileSync(source, 'utf8');
  if (mode === 'good') {
    expectPass(fixture.good, [names[0], names[1]]);
    expectPreserved(fixture.digests, original);
    expectOrdinary(fixture.good);
    console.log('accepted');
  } else if (mode === 'bad') {
    assert.throws(() => expectPass(fixture.good, [names[2]]), /TestBaselinePerBaseIdentity: .*no result/);
    const weakened = original.replace('hit == fresh', 'hit && fresh');
    assert.throws(() => expectPreserved(fixture.digests, weakened), /changed concurrent-publication and invalid-record controls/);
    assert.throws(() => expectOrdinary(fixture.bad), /invoked git worktree add/);
    console.log('rejected');
    process.exitCode = 1;
  } else {
    throw new Error('expected observer control mode good or bad');
  }
} else {
  const { When, Then } = require('@cucumber/cucumber');
  // Share the exact same uncached Go invocation across this feature's scenarios.
  let nativeRun;
  When(prefix + 'I run the selected baseline cache tests with go test -count=1 -v and Git tracing',
    { timeout: 110000 }, function () { this.baselineFixturesRun = (nativeRun ??= runTests()); });
  Then(prefix + '{string} each pass in the Go output', function (tests) {
    expectPass(this.baselineFixturesRun, tests.split(', '));
  });
  Then(prefix + 'the original cache control assertions are unchanged', function () {
    const { digests } = JSON.parse(fs.readFileSync(controlData, 'utf8'));
    expectPreserved(digests, fs.readFileSync(source, 'utf8'));
  });
  Then(prefix + 'the run creates no linked worktrees', function () {
    expectOrdinary(this.baselineFixturesRun);
  });
}
