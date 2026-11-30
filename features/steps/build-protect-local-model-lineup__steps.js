'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {spawnSync} = require('node:child_process');
const {Given, When, Then, AfterAll} = require('@cucumber/cucumber');
const helper = 'features/steps/build-protect-local-model-lineup__driver/lineup_test.go.txt';
let dir, binary;
function compile() {
  if (binary) return;
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'protect-local-lineup-'));
  const overlay = path.join(dir, 'overlay.json');
  const target = path.join(dir, 'build.test');
  fs.writeFileSync(overlay, JSON.stringify({Replace: {
    [path.resolve('build/zz_protect_local_lineup_acceptance_test.go')]: path.resolve(helper)
  }}));
  const args = ['test', '-c', '-overlay', overlay, '-o', target, './build'];
  const p = spawnSync('go', args, {encoding: 'utf8', timeout: 100000});
  assert.equal(p.status, 0, `go ${args.join(' ')}: ${p.status} ${p.error || ''}\n${p.stdout}\n${p.stderr}`);
  binary = target;
}
Given('build-protect-local-model-lineup: the Build fixture with a valid per-machine lineup is available', function() {
  assert.ok(fs.statSync(helper).isFile());
});
When('build-protect-local-model-lineup: I run the Build fixture with this input:', {timeout: 115000}, function(text) {
  compile();
  const output = path.join(dir, 'output.json');
  fs.rmSync(output, {force: true});
  const args = ['-test.run=^TestProtectLocalLineupFixture$', '-test.count=1', '-test.timeout=60s'];
  const p = spawnSync(binary, args, {encoding: 'utf8', timeout: 70000, env: {...process.env, PROTECT_LOCAL_LINEUP_INPUT: text, PROTECT_LOCAL_LINEUP_OUTPUT: output}});
  const diag = `TestProtectLocalLineupFixture: ${binary} ${args.join(' ')}: exit ${p.status}; ${p.error || ''}\n${p.stdout}\n${p.stderr}`;
  assert.equal(p.status, 0, diag);
  assert.ok(fs.existsSync(output), `${diag}\nTestProtectLocalLineupFixture produced no observation`);
  this.observed = JSON.parse(fs.readFileSync(output, 'utf8'));
});
Then('build-protect-local-model-lineup: the Build is refused with baseline_changed naming {string} and lands nothing', function(file) {
  const o = this.observed;
  const diag = JSON.stringify(o, null, 1);
  assert.equal(o.exit, 1, `exit\n${diag}`);
  assert.ok(o.shown.includes('candidate/baseline_changed:'), `baseline_changed\n${diag}`);
  assert.ok(o.shown.includes(file), `changed path ${file}\n${diag}`);
  assert.equal(o.commits, '0', `commits\n${diag}`);
  assert.equal(o.verified, false, `a verification summary was shown\n${diag}`);
});
Then('build-protect-local-model-lineup: the Build lands one commit that contains the candidate', function() {
  const o = this.observed;
  const diag = JSON.stringify(o, null, 1);
  assert.equal(o.exit, 0, `exit\n${diag}`);
  assert.equal(o.commits, '1', `commits\n${diag}`);
  assert.equal(o.app, 'candidate\n', `app.txt\n${diag}`);
});
Then('build-protect-local-model-lineup: the team lineup file still has its committed bytes', function() {
  const o = this.observed;
  const diag = JSON.stringify(o, null, 1);
  assert.ok(o.team && o.teamHead, `team lineup bytes were not observed\n${diag}`);
  assert.equal(o.team.trim(), o.teamHead.trim(), `team lineup\n${diag}`);
  assert.ok(!o.team.includes('edited by the Build'), `team lineup kept the Build's edit\n${diag}`);
});
AfterAll(function() { if (dir) fs.rmSync(dir, {recursive: true, force: true}); });
