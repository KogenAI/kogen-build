'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const prefix = 'continue-reviewed-build-after-main-moves: ';
const fixture = path.join(__dirname, 'continue-reviewed-build-after-main-moves__driver', 'witness_test.go.txt');
const test = 'TestReviewedMainMoveWitness';

function witness(reference = false) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kogen-main-move-'));
  try {
    const overlay = path.join(dir, 'overlay.json');
    const report = path.join(dir, 'witness.json');
    fs.writeFileSync(overlay, JSON.stringify({ Replace: {
      [path.resolve('build', 'reviewed_main_move_witness_test.go')]: fixture,
    } }));
    const args = ['test', '-overlay', overlay, '-count=1', '-run', `^${test}$`, './build'];
    const run = spawnSync('go', args, { encoding: 'utf8', timeout: 100000, env: {
      ...process.env, KOGEN_MAIN_MOVE_WITNESS_FILE: report, KOGEN_MAIN_MOVE_WITNESS_REFERENCE: reference ? '1' : '0',
    } });
    const detail = `go ${args.join(' ')}: required ${test}; exit ${run.status}\n${run.stdout || ''}\n${run.stderr || ''}\n${run.error || ''}`;
    assert.equal(run.status, 0, detail);
    assert.ok(fs.existsSync(report), `${detail}\nNo CLI witness was produced; ${test} did not complete.`);
    return JSON.parse(fs.readFileSync(report, 'utf8'));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

function observeLog(w, output) {
  assert.equal(w.runs?.length, 1, `expected a continuation run after main advanced to ${w.destination}; CLI exit ${w.exit}\n${w.stdout}\n${w.stderr}`);
  const { events } = w.runs[0];
  const plan = events.findIndex(e => e.event === 'check_plan' && e.base === w.destination && e.tree === w.rebased);
  assert.ok(plan >= 0, `no verification record for destination ${w.destination} and rebased tree ${w.rebased}`);
  const pass = events.findIndex((e, i) => i > plan && e.event === 'pass' && e.pass === events[plan].pass);
  assert.ok(pass > plan && events[pass].green === true, `no green pass of rebased tree ${w.rebased}\n${w.stderr}`);
  for (const name of ['acceptance', ...JSON.parse(w.held_stdout).checks.map(check => check.name)]) {
    const records = events.slice(plan + 1, pass).filter(e => e.event === 'command_result' && e.name === name);
    assert.deepEqual(records.map(({ status, output }) => ({ status, output })), [{ status: 0, output }],
      `${name} did not run on the rebased tree with the expected output`);
  }
}

function observeCLI(w, output, exit) {
  assert.doesNotMatch(w.stdout + w.stderr, /reconcile_unavailable/);
  assert.equal(w.exit, exit, `CLI exit for rebased tree ${w.rebased}\n${w.stdout}\n${w.stderr}`);
  const cli = JSON.parse(w.stdout);
  assert.equal(cli.exit_code, exit, 'JSON exit_code must match the process');
  assert.equal(cli.error, null);
  assert.equal(cli.branch, 'main');
  assert.equal(cli.tree, w.rebased);
  const expected = JSON.parse(w.held_stdout).checks.map(({ name, command }) => ({ name, command, status: 0, output }));
  assert.deepEqual(cli.checks, expected,
    'CLI must print the configured check result from the rebased tree');
  assert.equal(w.head_parent, w.destination, 'the reviewed Build must land on the new destination');
  assert.equal(w.head_tree, w.rebased, 'the landed tree must be the verified rebased tree');
}

if (require.main === module) {
  const w = witness(true);
  const output = 'candidate upstream\n';
  observeLog(w, output);
  observeCLI(w, output, 0);
  if (process.argv[2] === 'good') {
    console.log('accepted the observed green Git tree, log and CLI result');
  } else {
    const cli = JSON.parse(w.stdout);
    cli.checks[0].output = JSON.parse(w.held_stdout).checks[0].output;
    w.stdout = JSON.stringify(cli);
    assert.throws(() => observeCLI(w, output, 0), /CLI must print the configured check result from the rebased tree/);
    console.log('rejected the stale check output after accepting the rebased log');
    process.exitCode = 23;
  }
} else {
  const { Given, When, Then } = require('@cucumber/cucumber');
  Given(prefix + 'an approved fixture with a configured check and acceptance', function () {
    assert.ok(fs.statSync(fixture).isFile());
  });
  When(prefix + 'a Build is held at landing, main advances cleanly, and the operator resumes it', { timeout: 110000 }, function () {
    this.witness = witness();
  });
  Then(prefix + 'the continuation log records the new destination and a fresh green pass with output {string}', function (output) {
    observeLog(this.witness, output + '\n');
    assert.equal(this.witness.runs[0].result.resumed_from, this.witness.held_id, 'the rerun must continue the held Build');
  });
  Then(prefix + 'the CLI does not report reconcile_unavailable', function () {
    assert.doesNotMatch(this.witness.stdout + this.witness.stderr, /reconcile_unavailable/);
  });
  Then(prefix + 'the CLI reports {string} for the rebased tree and exits {int}', function (output, exit) {
    observeCLI(this.witness, output + '\n', exit);
  });
}
