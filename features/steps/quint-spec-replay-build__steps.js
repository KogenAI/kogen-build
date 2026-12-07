const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {spawnSync} = require('node:child_process');
const {Given, When, Then, AfterAll} = require('@cucumber/cucumber');

const slug = 'quint-spec-replay-build';
const fixture = path.resolve(`features/steps/${slug}__driver/replay_test.go.txt`);
const subtests = {
  TestReplayLand: [],
  TestReplayRefused: ['omitted', 'divergent', 'red'],
  TestReplayRepair: [],
  TestReplayRetry: [],
  TestReplayHistory: ['edit', 'modelfree'],
};

function run(command, args, options) {
  const child = spawnSync(command, args, {encoding: 'utf8', ...options});
  const output = (child.stdout || '') + (child.stderr || '');
  return {status: child.status, output, diagnostic: `${command} ${args.join(' ')}: exit ${child.status} ${child.error || ''}\n${output}`};
}

let dir;
let binary;
let outcome;
AfterAll(function () {
  if (dir) fs.rmSync(dir, {recursive: true, force: true});
});

function compile() {
  if (binary) return;
  assert.ok(fs.statSync(fixture).isFile(), `${fixture} is missing`);
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'replay-build-'));
  const overlay = path.join(dir, 'overlay.json');
  const out = path.join(dir, 'build.test');
  fs.writeFileSync(overlay, JSON.stringify({Replace: {[path.resolve('build/quint_spec_replay_shaping_test.go')]: fixture}}));
  const built = run('go', ['test', '-c', '-overlay', overlay, '-o', out, './build'], {timeout: 90000});
  assert.equal(built.status, 0, `the replay cases could not be compiled in ./build:\n${built.diagnostic}`);
  binary = out;
}

// All five cases run once, in parallel, in one invocation: the whole acceptance has a 120 s limit.
function exerciseAll() {
  if (outcome) return;
  const matcher = `^(${Object.keys(subtests).join('|')})$`;
  outcome = run(binary, [`-test.run=${matcher}`, '-test.count=1', '-test.v', '-test.timeout=85s'], {cwd: path.resolve('build'), timeout: 100000});
}

function passed(test) {
  const result = outcome;
  const names = subtests[test].length ? subtests[test].map(s => `${test}/${s}`) : [test];
  const lines = result.output.split('\n').map(line => line.trim());
  for (const name of names) {
    const failed = lines.filter(line => line.startsWith(`--- FAIL: ${name} (`));
    assert.equal(failed.length, 0, `${name} failed in ./build:\n${result.diagnostic}`);
    const rows = lines.filter(line => line.startsWith(`--- PASS: ${name} (`));
    assert.equal(rows.length, 1, `${name} in ./build was missing, skipped or duplicated (go test -run in ./build):\n${result.diagnostic}`);
  }
}

Given(`${slug}: the Build tests and the replay fixtures compile`, {timeout: 95000}, function () {
  compile();
});

When(`${slug}: I run the Go case {string}`, {timeout: 105000}, function (name) {
  assert.ok(name in subtests, `unknown replay case ${name}`);
  exerciseAll();
  this.replayCase = name;
});

for (const [sentence, test] of [
  ['the enrolled fixture lands one commit holding the replayed code, spec and driver bytes with both paths replayed, history untouched and the independent and active checks run', 'TestReplayLand'],
  ['the omitted path, the divergent replay and the red maintained model are each refused by name and leave HEAD unchanged', 'TestReplayRefused'],
  ['the resumed Build shows the same reviewer the replay mismatch of its repair and only the repaired tree lands', 'TestReplayRepair'],
  ['an intact retry commits the saved tree once while missing or changed replay evidence leaves HEAD unchanged', 'TestReplayRetry'],
  ['the history edit is refused with approved bytes unchanged and the model-free fixture lands without a model directory', 'TestReplayHistory'],
]) {
  Then(`${slug}: ${sentence}`, function () {
    assert.equal(this.replayCase, test, `case ${test} was not the case that ran`);
    passed(test);
  });
}
