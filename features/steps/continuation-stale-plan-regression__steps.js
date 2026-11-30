const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {spawnSync} = require('node:child_process');
const {Given, When, Then} = require('@cucumber/cucumber');

const slug = 'continuation-stale-plan-regression';
const testFile = 'build/continuation_test.go';
const production = 'build/continuation.go';
const owned = [`.kogen/intents/${slug}/`, `features/steps/${slug}__`];

// The tests build/continuation_test.go has in the verified current upstream blob.
// They are frozen here because Kogen Verify makes HEAD and the index the complete
// candidate, so HEAD:build/continuation_test.go is the candidate, not the baseline.
const upstreamTests = [
  'TestContinuationRemainingWork',
  'TestContinuationRequiresFreshAdmission',
  'TestContinuationUnknownCheckpointFacts',
];

function git(...args) {
  const p = spawnSync('git', args, {encoding: 'utf8', timeout: 60000});
  assert.equal(p.status, 0, `git ${args.join(' ')}: status=${p.status} ${p.error || ''}\n${p.stderr}`);
  return p.stdout;
}

function testNames(source) {
  return [...source.matchAll(/^func (Test\w+)\(t \*testing\.T\)/gm)].map(m => m[1]);
}

function addedTests() {
  return testNames(fs.readFileSync(testFile, 'utf8')).filter(n => !upstreamTests.includes(n));
}

function goTest(names, overlay) {
  const args = ['test'];
  if (overlay) args.push('-overlay', overlay);
  args.push('./build', '-run', `^(${names.join('|')})$`, '-count=1', '-v');
  const p = spawnSync('go', args, {encoding: 'utf8', timeout: 100000});
  return {status: p.status, diag: `go ${args.join(' ')}: status=${p.status} ${p.error || ''}\n${p.stdout}\n${p.stderr}`, out: `${p.stdout}\n${p.stderr}`};
}

function runMutated(world, description, edit) {
  const added = addedTests();
  world.added = added;
  world.description = description;
  if (added.length === 0) {
    world.result = null;
    return;
  }
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'stale-plan-'));
  const mutated = path.join(dir, 'continuation.go');
  fs.writeFileSync(mutated, edit(fs.readFileSync(production, 'utf8')));
  const overlay = path.join(dir, 'overlay.json');
  fs.writeFileSync(overlay, JSON.stringify({Replace: {[path.resolve(production)]: mutated}}));
  world.result = goTest(added, overlay);
}

function replaceOnce(source, anchor, replacement) {
  assert.ok(source.includes(anchor), `${production} no longer contains the anchor ${JSON.stringify(anchor)}; the mutation cannot be applied`);
  return source.replace(anchor, () => replacement);
}

Given(`${slug}: the project checkout has the continuation test file`, function() {
  assert.ok(fs.statSync(testFile).isFile());
  assert.ok(fs.statSync(production).isFile());
});

When(`${slug}: I list the paths changed from HEAD outside this Intent's own files`, function() {
  const out = git('status', '--porcelain', '--untracked-files=all', '-z');
  const entries = out.split('\0').filter(Boolean);
  const paths = [];
  for (let i = 0; i < entries.length; i++) {
    const code = entries[i].slice(0, 2);
    paths.push(entries[i].slice(3));
    if (code[0] === 'R' || code[0] === 'C') paths.push(entries[++i]);
  }
  this.changed = paths.filter(p => !owned.some(o => p.startsWith(o))).sort();
});

Then(`${slug}: no path other than build\\/continuation_test.go is changed`, function() {
  const others = this.changed.filter(p => p !== testFile);
  assert.deepEqual(others, [], `paths changed besides ${testFile}: ${others.join(', ')}`);
});

Then(`${slug}: the three upstream tests of build\\/continuation_test.go are all still there`, function() {
  const now = testNames(fs.readFileSync(testFile, 'utf8'));
  for (const n of upstreamTests) {
    assert.ok(now.includes(n), `${n} was removed from ${testFile}`);
  }
});

When(`${slug}: I run the tests added to build\\/continuation_test.go`, {timeout: 115000}, function() {
  this.added = addedTests();
  this.result = this.added.length === 0 ? null : goTest(this.added);
});

Then(`${slug}: at least one test was added and every added test passed`, function() {
  assert.ok(this.added.length > 0, `no new top-level Test function was added to ${testFile}`);
  assert.equal(this.result.status, 0, this.result.diag);
  for (const n of this.added) {
    assert.ok(this.result.out.includes(`--- PASS: ${n} `), `${n} did not report PASS:\n${this.result.diag}`);
  }
});

When(`${slug}: I run the added tests against production that calls the admission callback before checking the prepared evidence`, {timeout: 115000}, function() {
  runMutated(this, 'admission before evidence check', src => replaceOnce(src,
    '\tobserved, evidence, err := in.observeContinuation(ctx, s, repo.Observing(), fresh, view)\n',
    '\tif admit != nil {\n\t\t_ = admit(ctx, plan, fresh)\n\t}\n\tobserved, evidence, err := in.observeContinuation(ctx, s, repo.Observing(), fresh, view)\n'));
});

When(`${slug}: I run the added tests against production that no longer refuses a stale plan`, {timeout: 115000}, function() {
  runMutated(this, 'stale plan accepted', src => {
    let s = replaceOnce(src, '\tobserved, evidence, err := in.observeContinuation(ctx, s, repo.Observing(), fresh, view)\n\tif err != nil {\n\t\treturn err\n\t}\n\tif !reflect.DeepEqual(plan, observed) {',
      '\tobserved, evidence, _ := in.observeContinuation(ctx, s, repo.Observing(), fresh, view)\n\tif false && !reflect.DeepEqual(plan, observed) {');
    s = replaceOnce(s, '\tif admit == nil {', '\tif false {');
    return replaceOnce(s, 'if err := admit(ctx, observed, fresh); err != nil {', 'if err := error(nil); err != nil {');
  });
});

Then(`${slug}: at least one added test failed on its own assertions`, function() {
  assert.ok(this.added.length > 0, `no new top-level Test function was added to ${testFile}, so nothing could detect: ${this.description}`);
  assert.notEqual(this.result.status, 0, `the added tests still passed with production behaviour "${this.description}":\n${this.result.diag}`);
  assert.ok(!this.result.out.includes('[build failed]'), `the mutated build did not compile:\n${this.result.diag}`);
  assert.ok(this.added.some(n => this.result.out.includes(`--- FAIL: ${n} `)), `no added test reported FAIL under "${this.description}":\n${this.result.diag}`);
});
