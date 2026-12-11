'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {spawnSync} = require('node:child_process');
const {Given, When, Then} = require('@cucumber/cucumber');
const p = 'release-acceptance-passes-build: ';
const fixture = path.resolve('features/steps/release-acceptance-passes-build__driver/witness_test.go.txt');
Given(p + 'an approved Build fixture and a scripted builder', function () { assert.ok(fs.statSync(fixture).isFile()); });
When(p + 'the caller commits a separate change while the builder is finishing', {timeout: 110000}, function () {
 const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kogen-release-witness-'));
 try {
  const overlay = path.join(dir,'overlay.json'), report = path.join(dir,'report.json');
  fs.writeFileSync(overlay, JSON.stringify({Replace:{[path.resolve('build/release_witness_test.go')]:fixture}}));
  const args = ['test','-overlay',overlay,'-count=1','-run','^TestReleaseMoveWitness$','./build'];
  const r = spawnSync('go', args, {encoding:'utf8',timeout:105000,env:{...process.env,RELEASE_WITNESS:report}});
  const info = `go ${args.join(' ')}: required TestReleaseMoveWitness, exit ${r.status}\n${r.stdout}\n${r.stderr}\n${r.error || ''}`;
  assert.equal(r.status,0,info); assert.ok(fs.existsSync(report), `TestReleaseMoveWitness did not produce its report; ${info}`);
  this.result = JSON.parse(fs.readFileSync(report,'utf8'));
 } finally { fs.rmSync(dir,{recursive:true,force:true}); }
});
Then(p + 'the Build exits {int} without the staged index internal error', function (code) {
 const w=this.result; const json=JSON.parse(w.stdout);
 assert.equal(w.exit,code,`exit: ${w.stdout}\n${w.stderr}`);
 assert.equal(json.exit_code,code);
 assert.notEqual(json.error?.kind,'internal_error');
 assert.doesNotMatch(json.error?.message || '',/the staged index changed/);
});
