'use strict';

const { Given, When, Then, After, AfterAll } = require('@cucumber/cucumber');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const RUN = ['test', '-count=1', '-v', '-run', '^TestStandaloneUsageRefusals$/^no_mode$', './cmd/kogen-build'];

let copyDir;
let originalMain;

function mainGo() {
  return path.join(copyDir, 'cmd', 'kogen-build', 'main.go');
}

function copyProject() {
  const listed = spawnSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard'], { encoding: 'utf8', timeout: 20000, maxBuffer: 64 * 1024 * 1024 });
  if (listed.error) throw listed.error;
  assert.equal(listed.status, 0, `git ls-files failed: ${listed.stderr}`);
  copyDir = fs.mkdtempSync(path.join(os.tmpdir(), 'kogen-no-mode-forms-'));
  for (const rel of listed.stdout.split('\0').filter(Boolean)) {
    const from = path.resolve(rel);
    if (!fs.existsSync(from) || !fs.statSync(from).isFile()) continue;
    const to = path.join(copyDir, rel);
    fs.mkdirSync(path.dirname(to), { recursive: true });
    fs.copyFileSync(from, to);
  }
  originalMain = fs.readFileSync(mainGo(), 'utf8');
}

function goTest(world) {
  const result = spawnSync('go', RUN, { cwd: copyDir, encoding: 'utf8', timeout: 110000 });
  if (result.error) throw result.error;
  world.testRun = { status: result.status, output: `${result.stdout}${result.stderr}` };
}

Given('cli-no-mode-complete-forms: a scratch copy of the project whose command builds', { timeout: 115000 }, function () {
  if (!copyDir) {
    copyProject();
    const built = spawnSync('go', ['build', './cmd/kogen-build'], { cwd: copyDir, encoding: 'utf8', timeout: 110000 });
    if (built.error) throw built.error;
    assert.equal(built.status, 0, `go build ./cmd/kogen-build in the scratch copy failed: ${built.stdout}${built.stderr}`);
    fs.rmSync(path.join(copyDir, 'kogen-build'), { force: true });
  }
  fs.writeFileSync(mainGo(), originalMain);
});

When('cli-no-mode-complete-forms: I remove the {string} form from the usage forms of the scratch copy', function (mode) {
  const line = /^const expectedForms = (".*")$/m.exec(originalMain);
  assert.ok(line, 'cmd/kogen-build/main.go has no single-line const expectedForms string');
  const forms = JSON.parse(line[1]).replace(/^expected /, '').split(' or ');
  const index = forms.findIndex((form) => form.startsWith(`${mode} `));
  assert.ok(index >= 0, `no usage form for mode ${mode} in: ${forms.join(' | ')}`);
  forms.splice(index, 1);
  const mutated = originalMain.replace(line[0], () => `const expectedForms = ${JSON.stringify(`expected ${forms.join(' or ')}`)}`);
  assert.notEqual(mutated, originalMain);
  fs.writeFileSync(mainGo(), mutated);
});

When('cli-no-mode-complete-forms: I run the no-mode usage refusal test in the scratch copy', { timeout: 115000 }, function () {
  goTest(this);
});

Then('cli-no-mode-complete-forms: the no-mode usage refusal test passes', function () {
  assert.equal(this.testRun.status, 0, `go ${RUN.join(' ')} exited ${this.testRun.status}:\n${this.testRun.output}`);
  assert.match(this.testRun.output, /--- PASS: TestStandaloneUsageRefusals\/no_mode/, `the no_mode case did not run:\n${this.testRun.output}`);
});

Then('cli-no-mode-complete-forms: the no-mode usage refusal test fails', function () {
  assert.notEqual(this.testRun.status, 0, `go ${RUN.join(' ')} still passed although a supported form was removed from the usage message:\n${this.testRun.output}`);
  assert.match(this.testRun.output, /--- FAIL: TestStandaloneUsageRefusals\/no_mode/, `the failure did not come from the no_mode case:\n${this.testRun.output}`);
});

After(function () {
  if (copyDir && originalMain !== undefined) fs.writeFileSync(mainGo(), originalMain);
});

AfterAll(function () {
  if (copyDir) fs.rmSync(copyDir, { recursive: true, force: true });
});
