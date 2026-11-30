'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {Given, Then} = require('@cucumber/cucumber');
const {run} = require('./build-custody-before-shape-revision__driver/run.cjs');
const P = 'build-custody-before-shape-revision: ';
Given(P + 'the native fixture harness is available', function () {
  assert.ok(fs.existsSync(path.join(__dirname, '../../build/resume.go')));
  assert.ok(fs.existsSync(path.join(__dirname, 'build-custody-before-shape-revision__driver/fixture_test.go.txt')));
});
function check(mode) {
  return function () {
    const result = run(mode);
    assert.ok(result.ok, `TestBCBSR (${mode}) did not complete and pass; ${result.command}; exit ${result.status}\n${result.output}`);
  };
}
Then(P + "the read returns the stopped Build's native run ID and a supported next action", {timeout: 115000}, check('owner'));
Then(P + 'a damaged, absent, moved, re-slugged, re-rooted or label-only terminal record returns an owner or an error and never a clear', {timeout: 115000}, check('unsafe'));
Then(P + 'an unrelated slug, a different checkout, a completed lineage and a recovered lineage each return a successful clear', {timeout: 115000}, check('clear'));
Then(P + 'a separate unresolved Build keeps its own ID after another lineage completes and a moved terminal record is not evidence', {timeout: 115000}, check('lineage'));
Then(P + 'every record is byte-identical after the read, no provider request is made and it returns while the caller holds the Build lock', {timeout: 115000}, check('readonly'));
