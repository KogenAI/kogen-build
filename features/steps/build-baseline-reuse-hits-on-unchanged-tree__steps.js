const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {spawnSync} = require('node:child_process');

const slug = 'build-baseline-reuse-hits-on-unchanged-tree';
const fixture = path.resolve(`features/steps/${slug}__driver/reuse_test.go.txt`);
const test = 'TestBaselineReuseUnchangedTree';
const {Given, When, Then, AfterAll} = require('@cucumber/cucumber');

let dir;
let binary;

function run(command, args, options) {
  const child = spawnSync(command, args, {encoding: 'utf8', ...options});
  const output = (child.stdout || '') + (child.stderr || '');
  return {status: child.status, output, diagnostic: `${command} ${args.join(' ')}: exit ${child.status} ${child.error || ''}\n${output}`};
}

AfterAll(function () {
  if (dir) fs.rmSync(dir, {recursive: true, force: true});
});

Given(`${slug}: temporary Git fixtures`, function () {
  assert.ok(fs.statSync(fixture).isFile(), `${fixture} is missing`);
});

When(`${slug}: I run the local Go case {string}`, {timeout: 110000}, function (name) {
  assert.ok(['same', 'changed', 'variable'].includes(name), `unknown case ${name}`);
  if (!binary) {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'baseline-reuse-'));
    const overlay = path.join(dir, 'overlay.json');
    binary = path.join(dir, 'build.test');
    fs.writeFileSync(overlay, JSON.stringify({Replace: {[path.resolve('build/zz_baseline_reuse_unchanged_test.go')]: fixture}}));
    const built = run('go', ['test', '-c', '-overlay', overlay, '-o', binary, './build'], {timeout: 90000});
    assert.equal(built.status, 0, `${test} in ./build could not be compiled:\n${built.diagnostic}`);
  }
  this.reuseCase = name;
  this.reuseResult = run(binary, [`-test.run=^${test}$/^${name}$`, '-test.count=1', '-test.v', '-test.timeout=15s'],
    {cwd: path.resolve('build'), timeout: 17000});
});

function passed(world) {
  const result = world.reuseResult;
  const name = world.reuseCase;
  assert.equal(result.status, 0, `${test}/${name} in ./build failed:\n${result.diagnostic}`);
  const rows = result.output.split('\n').filter(line => line.trimStart().startsWith(`--- PASS: ${test}/${name} (`));
  assert.equal(rows.length, 1, `${test}/${name} in ./build was missing, skipped or duplicated:\n${result.diagnostic}`);
}

for (const sentence of [
  "the second Build logs baseline_reuse_receipt citing the first Build's receipt, the marker still holds one line and no receipt is added",
  'the third Build runs the check again, the marker holds two lines and reuse_shadow reports would_reuse false on a new key',
  'the second Build still logs baseline_reuse_receipt and the marker still holds one line',
]) {
  Then(`${slug}: ${sentence}`, function () {
    passed(this);
  });
}
