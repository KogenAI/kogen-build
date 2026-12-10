// Steps of kogen-build-check-all-failures: the real `make check` runs in a scratch directory that
// holds a copy of the repository's Makefile and scripts directory, with fake gofmt and go programs
// first on PATH. The fake programs log each call to calls.log and fail on request (FAILAT is a
// comma list of gofmt, build, vet, test). Nothing in the checkout is written. Every failure
// message names the command run, its exit status and its combined output.
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { When, Then } = require('@cucumber/cucumber');

const P = 'kogen-build-check-all-failures: ';
const ROOT = process.cwd();

const FAKE_GO = [
  '#!/bin/sh',
  'echo "go $*" >> "$CALLS_LOG"',
  'case ",$FAILAT," in *",$1,"*)',
  '  echo "fake go $1: stdout line"',
  '  echo "fake go $1: stderr line" >&2',
  '  exit 1;;',
  'esac',
  'exit 0',
  '',
].join('\n');

const FAKE_GOFMT = [
  '#!/bin/sh',
  'echo "gofmt $*" >> "$CALLS_LOG"',
  'case ",$FAILAT," in *,gofmt,*)',
  '  echo broken.go',
  '  echo "fake gofmt: broken.go needs formatting" >&2;;',
  'esac',
  'exit 0',
  '',
].join('\n');

function describe(run) {
  return `${run.command}: exit ${run.status === null ? 'signal ' + run.signal : run.status}\noutput:\n${run.output}`;
}

When(P + 'I run {string} in a scratch copy of the Makefile and scripts with fake tools failing: {string}', function (command, failing) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bcaf-'));
  try {
    const makefile = path.join(ROOT, 'Makefile');
    if (fs.existsSync(makefile)) fs.copyFileSync(makefile, path.join(dir, 'Makefile'));
    const scripts = path.join(ROOT, 'scripts');
    if (fs.existsSync(scripts)) fs.cpSync(scripts, path.join(dir, 'scripts'), { recursive: true });
    const bin = path.join(dir, 'fakebin');
    fs.mkdirSync(bin);
    fs.writeFileSync(path.join(bin, 'go'), FAKE_GO, { mode: 0o755 });
    fs.writeFileSync(path.join(bin, 'gofmt'), FAKE_GOFMT, { mode: 0o755 });
    const log = path.join(dir, 'calls.log');
    fs.writeFileSync(log, '');
    const env = Object.assign({}, process.env, {
      PATH: bin + path.delimiter + process.env.PATH,
      CALLS_LOG: log,
      FAILAT: failing === 'none' ? '' : failing,
    });
    delete env.GOFLAGS;
    delete env.MAKEFLAGS;
    delete env.MAKELEVEL;
    delete env.MFLAGS;
    const r = spawnSync('sh', ['-c', command + ' 2>&1'], { cwd: dir, env, encoding: 'utf8', timeout: 60000 });
    this.bcafRun = {
      command: `${command} (in ${dir}, FAILAT=${env.FAILAT})`,
      status: r.status,
      signal: r.signal,
      output: (r.stdout || '') + (r.stderr || ''),
      calls: fs.readFileSync(log, 'utf8').split('\n').filter((l) => l !== ''),
    };
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

Then(P + 'the run exited zero', function () {
  assert.equal(this.bcafRun.status, 0, 'expected exit 0\n' + describe(this.bcafRun));
});

Then(P + 'the run exited non-zero', function () {
  assert.ok(this.bcafRun.status !== 0, 'expected a non-zero exit\n' + describe(this.bcafRun));
});

// summaryOf returns the index of the single 'check summary:' line and the PASS/FAIL lines that follow it.
function summaryOf(run) {
  const lines = run.output.split('\n');
  const at = lines.reduce((acc, l, i) => (l === 'check summary:' ? acc.concat(i) : acc), []);
  assert.equal(at.length, 1, `expected exactly one "check summary:" line, found ${at.length}\n` + describe(run));
  const block = [];
  for (let i = at[0] + 1; i < lines.length && /^(PASS|FAIL) /.test(lines[i]); i++) block.push(lines[i]);
  return { lines, index: at[0], block };
}

Then(P + 'the summary block lists exactly:', function (table) {
  const want = table.hashes().map((r) => `${r.status} ${r.command}`);
  const got = summaryOf(this.bcafRun).block;
  assert.deepEqual(got, want, 'summary block differs\n' + describe(this.bcafRun));
});

Then(P + 'the fake tools were called exactly as:', function (table) {
  const want = table.hashes().map((r) => r.call.trim());
  assert.deepEqual(this.bcafRun.calls, want, 'fake tool calls differ\n' + describe(this.bcafRun));
});

Then(P + 'the output of each failed command is printed above the summary under its FAIL line:', function (table) {
  const run = this.bcafRun;
  const { lines, index, block } = summaryOf(run);
  const wantByCommand = new Map();
  for (const r of table.hashes()) {
    const c = r.command.trim();
    if (!wantByCommand.has(c)) wantByCommand.set(c, []);
    wantByCommand.get(c).push(r['output line'].trim());
  }
  const failed = block.filter((l) => l.startsWith('FAIL ')).map((l) => l.slice(5));
  const headers = lines.filter((l) => l.startsWith('== FAIL ')).map((l) => l.slice(8));
  assert.deepEqual(headers.slice().sort(), failed.slice().sort(), 'the "== FAIL" lines must name exactly the commands the summary lists as FAIL, once each\n' + describe(run));
  for (const [command, outputLines] of wantByCommand) {
    const start = lines.indexOf('== FAIL ' + command);
    assert.ok(start >= 0 && start < index, `no "== FAIL ${command}" line above the summary\n` + describe(run));
    let end = start + 1;
    while (end < index && !lines[end].startsWith('== FAIL ')) end++;
    const segment = lines.slice(start + 1, end).map((l) => l.trim());
    for (const want of outputLines) {
      assert.ok(segment.includes(want), `output line ${JSON.stringify(want)} of ${command} is not under its FAIL line above the summary\n` + describe(run));
    }
  }
});

Then(P + 'the Makefile check recipe calls a script in the scripts directory that exists', function () {
  const text = fs.readFileSync(path.join(ROOT, 'Makefile'), 'utf8');
  const m = text.match(/scripts\/[A-Za-z0-9_.\/-]+/);
  assert.ok(m, 'the Makefile does not mention a script under scripts/\n' + text);
  assert.ok(fs.statSync(path.join(ROOT, m[0])).isFile(), `${m[0]} named in the Makefile is not a file`);
});
