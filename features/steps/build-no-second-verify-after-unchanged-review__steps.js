const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {spawnSync} = require('node:child_process');

const slug = 'build-no-second-verify-after-unchanged-review';
const fixture = path.resolve(`features/steps/${slug}__driver/unchanged_review_test.go.txt`);
const target = path.resolve('build/build_no_second_verify_shaping_test.go');
const test = 'TestVerificationAfterUnchangedReview';

function run(command, args, options) {
  const child = spawnSync(command, args, {encoding: 'utf8', ...options});
  const output = (child.stdout || '') + (child.stderr || '');
  return {status: child.status, output, diagnostic: `${command} ${args.join(' ')}: exit ${child.status} ${child.error || ''}\n${output}`};
}

// compile builds the ./build test binary with the fixture added as a test file and any production files replaced.
function compile(dir, production = {}) {
  const overlay = path.join(dir, 'overlay.json');
  const binary = path.join(dir, 'build.test');
  fs.writeFileSync(overlay, JSON.stringify({Replace: {[target]: fixture, ...production}}));
  const built = run('go', ['test', '-c', '-overlay', overlay, '-o', binary, './build'], {timeout: 100000});
  assert.equal(built.status, 0, `${test} in ./build could not be compiled:\n${built.diagnostic}`);
  return binary;
}

function exercise(binary, kind) {
  return run(binary, [`-test.run=^${test}$/^${kind}$`, '-test.count=1', '-test.v', '-test.timeout=60s'],
    {cwd: path.resolve('build'), timeout: 65000});
}

function passed(result, kind, names) {
  for (const name of names) {
    const label = `${test}/${kind}/${name}`;
    const rows = result.output.split('\n').filter(line => line.trimStart().startsWith(`--- PASS: ${label} (`));
    assert.equal(rows.length, 1, `${label} in ./build did not pass (missing, failed, skipped or duplicated):\n${result.diagnostic}`);
  }
}

if (require.main === module) {
  // Test the final observer against real, compiled correct and wrong route.go overlays.
  const mode = process.argv[2];
  assert.ok(mode === 'good' || mode === 'bad');
  const controls = JSON.parse(fs.readFileSync(`.kogen/intents/${slug}/controls.json`, 'utf8'));
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'unchanged-review-observer-'));
  try {
    const file = path.join(dir, 'build', 'route.go');
    fs.mkdirSync(path.dirname(file), {recursive: true});
    fs.copyFileSync('build/route.go', file);
    function apply(edit) {
      // The correct patch is already in place once the Build has delivered it.
      if (run('git', ['apply', '--unsafe-paths', '-R', '--check', '-'], {cwd: dir, input: edit.patch, timeout: 3000}).status === 0) return;
      const p = run('git', ['apply', '--unsafe-paths', '-'], {cwd: dir, input: edit.patch, timeout: 3000});
      assert.equal(p.status, 0, `build/route.go: ${p.diagnostic}`);
    }
    apply(controls.correct.files['build/route.go']);
    if (mode === 'bad') {
      const patch = controls.wrong.find(w => w.name === 'skips although the tree changed').files['build/route.go'];
      const p = run('git', ['apply', '--unsafe-paths', '-'], {cwd: dir, input: patch.patch, timeout: 3000});
      assert.equal(p.status, 0, `build/route.go: ${p.diagnostic}`);
    }
    const binary = compile(dir, {[path.resolve('build/route.go')]: file});
    if (mode === 'good') {
      passed(exercise(binary, 'unchanged'), 'unchanged', ['no_pass_after_review', 'commits_reviewed_tree', 'log_line']);
      passed(exercise(binary, 'changed'), 'changed', ['pass_runs_before_commit', 'no_log_line']);
      console.log('accepted unchanged and changed reviews');
    } else {
      const result = exercise(binary, 'changed');
      assert.equal(result.status, 1, `${test}/changed had an unexpected outcome:\n${result.diagnostic}`);
      assert.match(result.output, /verification passes recorded = 1; want a green second pass before the commit event/, `${test}/changed did not reach the second-pass assertion:\n${result.diagnostic}`);
      assert.throws(() => passed(result, 'changed', ['pass_runs_before_commit']));
      console.log('rejected a skipped verification after a changed tree');
      process.exitCode = 1;
    }
  } finally {
    fs.rmSync(dir, {recursive: true, force: true});
  }
} else {
  const {Given, When, Then, AfterAll} = require('@cucumber/cucumber');
  let dir;
  let binary;
  const results = {};
  AfterAll(function () {
    if (dir) fs.rmSync(dir, {recursive: true, force: true});
  });
  Given(`${slug}: a fixture Build with a scripted review`, {timeout: 110000}, function () {
    assert.ok(fs.statSync(fixture).isFile(), `${fixture} is missing`);
    if (!binary) {
      dir = fs.mkdtempSync(path.join(os.tmpdir(), 'unchanged-review-'));
      binary = compile(dir);
    }
  });
  When(`${slug}: I run the local Go case {string}`, {timeout: 70000}, function (kind) {
    assert.ok(kind === 'unchanged' || kind === 'changed', `Unknown ./build case for ${test}: ${kind}`);
    results[kind] = exercise(binary, kind);
    this.kind = kind;
  });
  function observed(world, names) {
    const kind = world.kind;
    assert.ok(results[kind], `${test}/${kind} was not run`);
    passed(results[kind], kind, names);
  }
  Then(`${slug}: the Build records exactly one verification pass, none after the review, and commits the reviewed tree`, function () {
    observed(this, ['no_pass_after_review', 'commits_reviewed_tree']);
  });
  Then(`${slug}: a second green verification pass finishes before the commit and the commit holds the tree of that pass`, function () {
    observed(this, ['pass_runs_before_commit']);
  });
  Then(`${slug}: the run log has a line saying verification after review was skipped because the tree was unchanged`, function () {
    observed(this, ['log_line']);
  });
  Then(`${slug}: the run log has no line saying verification after review was skipped`, function () {
    observed(this, ['no_log_line']);
  });
}
