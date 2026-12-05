const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {spawnSync} = require('node:child_process');

const slug = 'build-baseline-reuse-enabled';
const fixture = path.resolve(`features/steps/${slug}__driver/baseline_test.go.txt`);
const test = 'TestBaselineReceiptAcceptance';
const cases = ['green', 'pass', 'tree', 'command', 'tool', 'lockfile', 'PATH', 'failed', 'off', 'corrupt'];

function run(command, args, options) {
  const child = spawnSync(command, args, {encoding: 'utf8', ...options});
  const output = (child.stdout || '') + (child.stderr || '');
  return {status: child.status, output, diagnostic: `${command} ${args.join(' ')}: exit ${child.status} ${child.error || ''}\n${output}`};
}

function compile(dir, production = {}) {
  const overlay = path.join(dir, 'overlay.json');
  const binary = path.join(dir, 'build.test');
  fs.writeFileSync(overlay, JSON.stringify({Replace: {
    [path.resolve('build/baseline_receipt_shaping_test.go')]: fixture, ...production,
  }}));
  const built = run('go', ['test', '-c', '-overlay', overlay, '-o', binary, './build'], {timeout: 37000});
  assert.equal(built.status, 0, `${test} in ./build could not be compiled:\n${built.diagnostic}`);
  return binary;
}

function exercise(binary, selected) {
  const matcher = `^${test}$/^(${selected.join('|')})$`;
  return run(binary, [`-test.run=${matcher}`, '-test.count=1', '-test.v', '-test.timeout=15s'],
    {cwd: path.resolve('build'), timeout: 17000});
}

function passed(result, selected) {
  const label = `${test}/${selected.join(',')} in ./build`;
  assert.equal(result.status, 0, `${label} failed:\n${result.diagnostic}`);
  for (const name of selected) {
    const rows = result.output.split('\n').filter(line => line.trimStart().startsWith(`--- PASS: ${test}/${name} (`));
    assert.equal(rows.length, 1, `${test}/${name} in ./build was missing, skipped or duplicated:\n${result.diagnostic}`);
  }
}

if (require.main === module) {
  // Test the final observer against real, compiled good and bad producer overlays.
  const mode = process.argv[2];
  assert.ok(mode === 'good' || mode === 'bad');
  const controls = JSON.parse(fs.readFileSync(`.kogen/intents/${slug}/controls.json`, 'utf8'));
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'baseline-observer-'));
  try {
    const production = {};
    for (const name of Object.keys(controls.correct.files)) {
      const dest = path.join(dir, name);
      fs.mkdirSync(path.dirname(dest), {recursive: true});
      fs.copyFileSync(name, dest);
      production[path.resolve(name)] = dest;
    }
    function apply(files) {
      for (const [name, edit] of Object.entries(files)) {
        if (typeof edit === 'string') {
          fs.writeFileSync(path.join(dir, name), edit);
        } else {
          const p = run('git', ['apply', '--unsafe-paths', '-'], {cwd: dir, input: edit.patch, timeout: 3000});
          assert.equal(p.status, 0, `${name}: ${p.diagnostic}`);
        }
      }
    }
    apply(controls.correct.files);
    if (mode === 'bad') apply(controls.wrong.find(w => w.name === 'wrong saved wall time').files);
    const selected = mode === 'good' ? ['green', 'pass'] : ['green'];
    const result = exercise(compile(dir, production), selected);
    if (mode === 'good') {
      passed(result, selected);
      console.log('accepted green baseline and Verify receipts');
    } else {
      assert.equal(result.status, 1, `${test}/green had an unexpected outcome:\n${result.diagnostic}`);
      assert.match(result.output, /baseline_reuse_receipt .*want saved_wall_ms=/, `${test}/green did not reach the savings assertion:\n${result.diagnostic}`);
      assert.throws(() => passed(result, selected), `${test}/green unexpectedly passed:\n${result.diagnostic}`);
      console.log('rejected incorrect savings after a real reuse');
      process.exitCode = 1;
    }
  } finally {
    fs.rmSync(dir, {recursive: true, force: true});
  }
} else {
  const {Given, When, Then, AfterAll} = require('@cucumber/cucumber');
  let dir;
  let binary;
  AfterAll(function () {
    if (dir) fs.rmSync(dir, {recursive: true, force: true});
  });
  Given(`${slug}: temporary Git and Go check fixtures`, function () {
    assert.ok(fs.statSync(fixture).isFile(), `${fixture} is missing`);
  });
  function observe(world, selected) {
    assert.ok(selected.every(name => cases.includes(name)), `Unknown ./build selection for ${test}: ${selected}`);
    if (!binary) {
      dir = fs.mkdtempSync(path.join(os.tmpdir(), 'baseline-receipt-'));
      binary = compile(dir);
    }
    world.baselineReceiptCases = selected;
    world.baselineReceiptResult = exercise(binary, selected);
  }
  When(`${slug}: I run the local Go case {string}`, {timeout: 56000}, function (name) {
    observe(this, [name]);
  });
  When(`${slug}: I change each baseline input independently`, {timeout: 56000}, function (table) {
    observe(this, table.raw().map(([input]) => input));
  });
  for (const sentence of [
    'two Builds using echo ran >> marker leave one line; the second logs baseline_reuse_receipt with the check name, matching reuse_sha256, first log path and saved_wall_ms, no command event, no failure in baseline_checks and no new receipt',
    'the next Build on the landed tree skips the baseline command and cites the verification receipt without writing another receipt',
    'with an earlier green receipt the changed input runs the check once, emits command and reuse_shadow with would_reuse false, and emits no baseline_reuse_receipt',
    'with only a matching status-1 receipt the check runs and command_result records its actual status 1, without baseline_reuse_receipt',
    'with KOGEN_BASELINE_REUSE=off and a matching green receipt the check runs and reuse_shadow reports would_reuse true, without baseline_reuse_receipt',
    'when kogen-reuse-shadow holds a matching green line followed by corrupt data the check runs with one reuse_shadow_unavailable event with a non-empty reason and no baseline_reuse_receipt',
  ]) {
    Then(`${slug}: ${sentence}`, function () {
      passed(this.baselineReceiptResult, this.baselineReceiptCases);
    });
  }
}
