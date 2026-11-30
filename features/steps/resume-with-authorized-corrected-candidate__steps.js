'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {Given, Then} = require('@cucumber/cucumber');
const {run} = require('./resume-with-authorized-corrected-candidate__driver/run.cjs');
const P = 'resume-with-authorized-corrected-candidate: ';
Given(P + 'the native fixture harness is available', function () {
  assert.ok(fs.existsSync(path.join(__dirname, '../../build/resume.go')));
  assert.ok(fs.existsSync(path.join(__dirname, 'resume-with-authorized-corrected-candidate__driver/fixture_test.go.txt')));
});
function check(mode) {
  return function () {
    const result = run(mode);
    assert.ok(result.ok, `TestRWACC (${mode}) did not complete and pass; ${result.command}; exit ${result.status}\n${result.output}`);
  };
}
Then(P + 'exactly the prepared corrected tree is committed once, after fresh setup, full checks and a fresh independent review, with the original run unchanged and nothing else committed', {timeout: 115000}, check('lands'));
Then(P + 'a continuation with changed approval, checkpoint, start commit, protected baseline, index or unrelated files is refused before any effect', {timeout: 115000}, check('custody'));
Then(P + 'a corrected candidate that fails an original scenario or configured check is never committed and a review repair is verified again before commit', {timeout: 115000}, check('old-green'));
Then(P + 'a correction that edits the approved Intent or protected acceptance is refused', {timeout: 115000}, check('protected'));
Then(P + 'a substituted or changed corrected tree is refused and a repeated completed continuation makes no further commit', {timeout: 115000}, check('bound'));
Then(P + 'other stop reasons are refused and the existing Resume behavior is retained', {timeout: 115000}, check('existing'));
