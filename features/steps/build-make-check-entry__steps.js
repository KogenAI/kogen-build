// Steps of build-make-check-entry: the root Makefile's check target runs the repository's four
// checks in order and stops at the first failure; README.md names it; .kogen/project.yaml and the
// tests stay as they are. Make runs for real, either with -n in the checkout or in a scratch
// directory outside it that holds a copy of the Makefile and fake gofmt and go programs which log
// their calls; nothing in the checkout is written. Every failure message names the command run,
// its exit status and its output.
'use strict';
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { When, Then } = require('@cucumber/cucumber');

const P = 'build-make-check-entry: ';
const ROOT = process.cwd();

// cleanEnv drops GOFLAGS and make's own variables so that only the Makefile decides them.
function cleanEnv(extra) {
  const env = Object.assign({}, process.env, extra || {});
  delete env.GOFLAGS;
  delete env.MAKEFLAGS;
  delete env.MAKELEVEL;
  delete env.MFLAGS;
  return env;
}

function sh(command, cwd, env) {
  const r = spawnSync('sh', ['-c', command], { cwd, env: cleanEnv(env), encoding: 'utf8', timeout: 60000 });
  return {
    command: `${command} (in ${cwd})`,
    status: r.status,
    signal: r.signal,
    stdout: r.stdout || '',
    stderr: r.stderr || '',
  };
}

function describe(run) {
  return `${run.command}: exit ${run.status === null ? 'signal ' + run.signal : run.status}\nstdout:\n${run.stdout}\nstderr:\n${run.stderr}`;
}

// scratch makes a temporary directory holding a copy of the Makefile when the checkout has one.
function scratch() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bmce-'));
  const makefile = path.join(ROOT, 'Makefile');
  if (fs.existsSync(makefile)) fs.copyFileSync(makefile, path.join(dir, 'Makefile'));
  return dir;
}

function removeScratch(dir) {
  fs.rmSync(dir, { recursive: true, force: true });
}

When(P + 'I run {string} in the repository root', function (command) {
  this.bmceRun = sh(command, ROOT);
});

When(P + 'I run {string} in a scratch copy of the Makefile that also holds a file named {string}', function (command, name) {
  const dir = scratch();
  try {
    fs.writeFileSync(path.join(dir, name), '');
    this.bmceRun = sh(command, dir);
  } finally {
    removeScratch(dir);
  }
});

// Fake programs: each call is appended to calls.log; the one named by FAILAT fails.
const FAKE_GO = '#!/bin/sh\necho "go $*" >> "$CALLS_LOG"\n[ "$1" = "$FAILAT" ] && exit 1\nexit 0\n';
const FAKE_GOFMT = '#!/bin/sh\necho "gofmt $*" >> "$CALLS_LOG"\n[ "$FAILAT" = gofmt ] && echo broken.go\nexit 0\n';

When(P + 'I run {string} in a scratch copy of the Makefile with fake tools, once with each of gofmt, build, vet and test failing', function (command) {
  this.bmceRuns = {};
  for (const failing of ['gofmt', 'build', 'vet', 'test']) {
    const dir = scratch();
    try {
      const bin = path.join(dir, 'fakebin');
      fs.mkdirSync(bin);
      fs.writeFileSync(path.join(bin, 'go'), FAKE_GO, { mode: 0o755 });
      fs.writeFileSync(path.join(bin, 'gofmt'), FAKE_GOFMT, { mode: 0o755 });
      const log = path.join(dir, 'calls.log');
      const run = sh(command, dir, {
        PATH: bin + path.delimiter + process.env.PATH,
        CALLS_LOG: log,
        FAILAT: failing,
      });
      run.calls = fs.existsSync(log) ? fs.readFileSync(log, 'utf8').split('\n').filter((l) => l !== '') : [];
      this.bmceRuns[failing] = run;
    } finally {
      removeScratch(dir);
    }
  }
});

Then(P + 'the run exited 0 and printed exactly these lines:', function (doc) {
  const run = this.bmceRun;
  assert.equal(run.status, 0, describe(run));
  const got = run.stdout.split('\n').filter((l) => l !== '');
  const want = doc.split('\n').filter((l) => l !== '');
  assert.deepEqual(got, want, describe(run));
});

Then(P + 'every run exited non-zero and the fake tools were called exactly as:', function (table) {
  const rows = table.hashes();
  assert.equal(rows.length, 4, 'the table must name the four failing commands');
  for (const row of rows) {
    const run = this.bmceRuns[row.failing];
    assert.ok(run, `no run for failing command ${row.failing}`);
    assert.ok(run.status !== 0, `with ${row.failing} failing make exited 0\n${describe(run)}`);
    assert.equal(run.signal, null, `with ${row.failing} failing make was killed\n${describe(run)}`);
    const want = row.calls.split(' && ').map((c) => c.trim());
    assert.deepEqual(run.calls, want, `with ${row.failing} failing the fake tools were called differently\n${describe(run)}`);
  }
});

Then(P + 'README.md has a paragraph telling the reader to run {string} before finishing a change', function (command) {
  const text = fs.readFileSync(path.join(ROOT, 'README.md'), 'utf8');
  const paragraphs = text.split(/\n[ \t]*\n/);
  const found = paragraphs.filter((p) => p.includes(command) && /\bbefore\b/i.test(p) && /\bchange\b/i.test(p));
  assert.ok(found.length > 0, `no README.md paragraph contains ${JSON.stringify(command)} together with "before" and "change"`);
});

Then(P + '.kogen\\/project.yaml has SHA-256 {string}', function (hash) {
  const bytes = fs.readFileSync(path.join(ROOT, '.kogen', 'project.yaml'));
  const got = crypto.createHash('sha256').update(bytes).digest('hex');
  assert.equal(got, hash, '.kogen/project.yaml differs from its base-commit bytes');
});

Then(P + 'no Go test file is added or modified in the working tree', function () {
  const run = sh('git status --porcelain --untracked-files=all', ROOT);
  assert.equal(run.status, 0, describe(run));
  const tests = run.stdout.split('\n').filter((l) => l !== '').filter((l) => /_test\.go\b/.test(l));
  assert.deepEqual(tests, [], `Go test files changed:\n${run.stdout}`);
});
