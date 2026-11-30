'use strict';

const { Given, When, Then, After, AfterAll } = require('@cucumber/cucumber');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const TEST_FILE = 'cmd/kogen-build/main_test.go';
const MAIN_FILE = 'cmd/kogen-build/main.go';
const RUN = ['test', '-count=1', '-v', '-run', '^TestStandaloneUsageRefusals$/^no_mode$', './cmd/kogen-build'];

let copyDir;
let originalMain;

function mainGo() {
  return path.join(copyDir, MAIN_FILE);
}

function copyProject() {
  const listed = spawnSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard'], { encoding: 'utf8', timeout: 20000, maxBuffer: 64 * 1024 * 1024 });
  if (listed.error) throw listed.error;
  assert.equal(listed.status, 0, `git ls-files failed: ${listed.stderr}`);
  copyDir = fs.mkdtempSync(path.join(os.tmpdir(), 'kogen-complete-forms-'));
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

function formsOf(source) {
  const line = /^const expectedForms = (".*")$/m.exec(source);
  assert.ok(line, `${MAIN_FILE} has no single-line const expectedForms string`);
  const forms = JSON.parse(line[1]).replace(/^expected /, '').split(' or ');
  return { line: line[0], forms };
}

function writeForms(line, forms) {
  const mutated = originalMain.replace(line, () => `const expectedForms = ${JSON.stringify(`expected ${forms.join(' or ')}`)}`);
  assert.notEqual(mutated, originalMain, 'the mutation did not change the usage forms');
  fs.writeFileSync(mainGo(), mutated);
}

function formIndex(forms, mode) {
  const index = forms.findIndex((form) => form.startsWith(`${mode} `));
  assert.ok(index >= 0, `no usage form for mode ${mode} in: ${forms.join(' | ')}`);
  return index;
}

function blobOf(file) {
  const result = spawnSync('git', ['hash-object', file], { encoding: 'utf8', timeout: 20000 });
  if (result.error) throw result.error;
  assert.equal(result.status, 0, `git hash-object ${file} failed: ${result.stderr}`);
  return result.stdout.trim();
}

Given('pin-complete-standalone-cli-forms: a scratch copy of the project whose command builds', { timeout: 115000 }, function () {
  if (!copyDir) {
    copyProject();
    const built = spawnSync('go', ['build', './cmd/kogen-build'], { cwd: copyDir, encoding: 'utf8', timeout: 110000 });
    if (built.error) throw built.error;
    assert.equal(built.status, 0, `go build ./cmd/kogen-build in the scratch copy failed: ${built.stdout}${built.stderr}`);
    fs.rmSync(path.join(copyDir, 'kogen-build'), { force: true });
  }
  fs.writeFileSync(mainGo(), originalMain);
});

When('pin-complete-standalone-cli-forms: I remove the {string} form from the usage forms of the scratch copy', function (mode) {
  const { line, forms } = formsOf(originalMain);
  forms.splice(formIndex(forms, mode), 1);
  writeForms(line, forms);
});

When('pin-complete-standalone-cli-forms: I move the {string} option from the {string} form to the {string} form in the usage forms of the scratch copy', function (option, from, to) {
  const { line, forms } = formsOf(originalMain);
  const fromIndex = formIndex(forms, from);
  const toIndex = formIndex(forms, to);
  assert.ok(forms[fromIndex].includes(` ${option}`), `the ${from} form lacks ${option}: ${forms[fromIndex]}`);
  forms[fromIndex] = forms[fromIndex].replace(` ${option}`, '');
  forms[toIndex] = `${forms[toIndex]} ${option}`;
  writeForms(line, forms);
});

When('pin-complete-standalone-cli-forms: I run the no-mode usage refusal test in the scratch copy', { timeout: 115000 }, function () {
  goTest(this);
});

Then('pin-complete-standalone-cli-forms: the no-mode usage refusal test passes', function () {
  assert.equal(this.testRun.status, 0, `go ${RUN.join(' ')} exited ${this.testRun.status}:\n${this.testRun.output}`);
  assert.match(this.testRun.output, /--- PASS: TestStandaloneUsageRefusals\/no_mode/, `the no_mode case did not run:\n${this.testRun.output}`);
});

Then('pin-complete-standalone-cli-forms: the no-mode usage refusal test fails', function () {
  assert.notEqual(this.testRun.status, 0, `go ${RUN.join(' ')} still passed although the usage message was mutated:\n${this.testRun.output}`);
  assert.match(this.testRun.output, /--- FAIL: TestStandaloneUsageRefusals\/no_mode/, `the failure did not come from the no_mode case:\n${this.testRun.output}`);
});

Then('pin-complete-standalone-cli-forms: the usage test file is the Git blob {string}', function (blob) {
  assert.equal(blobOf(TEST_FILE), blob, `${TEST_FILE} is not the expected Git blob`);
});

Then('pin-complete-standalone-cli-forms: the production command file is unchanged from HEAD', function () {
  const head = spawnSync('git', ['rev-parse', `HEAD:${MAIN_FILE}`], { encoding: 'utf8', timeout: 20000 });
  if (head.error) throw head.error;
  assert.equal(head.status, 0, `git rev-parse HEAD:${MAIN_FILE} failed: ${head.stderr}`);
  assert.equal(blobOf(MAIN_FILE), head.stdout.trim(), `${MAIN_FILE} differs from HEAD`);
});

After(function () {
  if (copyDir && originalMain !== undefined) fs.writeFileSync(mainGo(), originalMain);
});

AfterAll(function () {
  if (copyDir) fs.rmSync(copyDir, { recursive: true, force: true });
});
