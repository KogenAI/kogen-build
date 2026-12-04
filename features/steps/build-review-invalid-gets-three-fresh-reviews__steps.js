'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {Given, Then} = require('@cucumber/cucumber');
const {run} = require('./build-review-invalid-gets-three-fresh-reviews__driver/run.cjs');
const P = 'build-review-invalid-gets-three-fresh-reviews: ';
Given(P + 'the native fixture harness is available', function () {
  assert.ok(fs.existsSync(path.join(__dirname, '../../build/review_retry.go')));
  assert.ok(fs.existsSync(path.join(__dirname, 'build-review-invalid-gets-three-fresh-reviews__driver/fixture_test.go.txt')));
});
function check(mode) {
  return function () {
    const result = run(mode);
    assert.ok(result.ok, `TestBRIG (${mode}) did not complete and pass; ${result.command}; exit ${result.status}\n${result.output}`);
  };
}
Then(P + 'the Build continues past two invalid reviews without a resume and lands after the third review approves', {timeout: 115000}, check('continue'));
Then(P + 'the Build stops at the review-only checkpoint after the fourth invalid review', {timeout: 115000}, check('bounded'));
Then(P + 'a changes verdict from the fresh review blocks the Build as before with no further automatic review', {timeout: 115000}, check('changes'));
Then(P + 'every fresh review starts from the exact green tree and each discard is logged', {timeout: 115000}, check('discard'));
Then(P + 'every approve in the log comes from a valid review and an invalid review never lands the Build', {timeout: 115000}, check('approval'));
