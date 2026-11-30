'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {Given, Then} = require('@cucumber/cucumber');
const {run} = require('./recover-advises-shape-revision__driver/run.cjs');
const P = 'recover-advises-shape-revision: ';
Given(P + 'the native recovery fixture harness is available', function () {
  assert.ok(fs.existsSync(path.join(__dirname, '../../build/recover.go')));
  assert.ok(fs.existsSync(path.join(__dirname, 'recover-advises-shape-revision__driver/fixture_test.go.txt')));
});
function check(mode) {
  return function () {
    const result = run(mode);
    assert.ok(result.ok, `TestRASR (${mode}) did not complete and pass; ${result.command}; exit ${result.status}\n${result.output}`);
  };
}
Then(P + 'the output has one line that is exactly the shape revision command with the original full contract hash and the shell-quoted correction file and checkout', {timeout: 115000}, check('line'));
Then(P + 'the output has no standalone refine command', {timeout: 115000}, check('norefine'));
Then(P + 'the guidance after the Preserved line is the shape revision command, the fresh approval commands and the build command with the context file, in that order', {timeout: 115000}, check('guidance'));
Then(P + 'the archive, receipt, restored checkout, index and ignored files are as before and a second recovery is refused without advising a revision', {timeout: 115000}, check('custody'));
