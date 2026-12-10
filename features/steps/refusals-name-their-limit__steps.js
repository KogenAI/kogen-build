'use strict';
const {Given, When, Then} = require('@cucumber/cucumber');
const assert = require('node:assert/strict');
const {spawnSync} = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {judge} = require('./refusals-name-their-limit__observer');
const P = 'refusals-name-their-limit: ';

Given(P + 'the Build fixture is compiled', {timeout: 115000}, function () {
  this.dir = fs.mkdtempSync(path.join(os.tmpdir(), 'build-limit-'));
  this.binary = path.join(this.dir, 'driver');
  const args = ['build', '-o', this.binary, './features/steps/refusals-name-their-limit__driver'];
  const r = spawnSync('go', args, {encoding: 'utf8', timeout: 110000});
  assert.equal(r.status, 0, `go ${args.join(' ')} failed: ${r.error || ''}\n${r.stdout || ''}${r.stderr || ''}`);
});

When(P + 'the fixture reaches its limits', {timeout: 115000}, function () {
  this.observations = {};
  for (const [kind, max] of [['stall', 6], ['round', 2]]) {
    const dir = path.join(this.dir, kind);
    fs.mkdirSync(dir);
    const r = spawnSync(this.binary, [], {encoding: 'utf8', timeout: 52000, maxBuffer: 8 * 1024 * 1024, env: {...process.env, ROUNDLIMIT_MODE: 'external-rewrites', ROUNDLIMIT_DIR: dir, ROUNDLIMIT_MAX: String(max)}});
    assert.equal(r.status, 0, `${kind} fixture failed: ${r.error || ''}\n${r.stdout || ''}${r.stderr || ''}`);
    this.observations[kind] = JSON.parse(r.stdout);
  }
});

Then(P + 'each refusal identifies the reached limit and its value', function (table) {
  try {
    for (const row of table.hashes()) judge(this.observations[row.kind], row.kind, Number(row.value));
  } finally { fs.rmSync(this.dir, {recursive: true, force: true}); }
});
