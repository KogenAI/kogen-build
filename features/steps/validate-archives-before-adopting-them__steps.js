'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {Given, When, Then, AfterAll} = require('@cucumber/cucumber');
const D = require('./validate-archives-before-adopting-them__driver/run.cjs');
const O = require('./validate-archives-before-adopting-them__observer.js');
const P = 'validate-archives-before-adopting-them: ';

Given(P + 'the standalone reconstruction command is built', {timeout: 110000}, function () { D.build(); });
When(P + 'I adopt matching-manifest archives with these archived-byte changes:', {timeout: 110000}, function (table) {
  this.adoptions = table.hashes().map(row => ({...D.adoption(row['archived file'], row.change), label: `${row['archived file']}: ${row.change}`}));
});
Then(P + 'every candidate is held before reconstruction advances with no attempt or wake', function () {
  const failures = [];
  for (const r of this.adoptions) {
    try { O.held(r.run, r.back, r.before, r.after); }
    catch (e) { failures.push(`${r.label}: ${e.message}`); }
  }
  assert.deepEqual(failures, [], failures.join('\n'));
});
When(P + 'I adopt an archive with all expected evidence and receipt bytes', {timeout: 45000}, function () { this.complete = D.adoption(); });
Then(P + 'reconstruction proceeds to a durable created attempt and wake without changing the archive', function () {
  const r = this.complete;
  O.created(r.run, r.back, r.before, r.after, r.expected);
});
Given(P + 'the project check configuration exists', function () {
  assert.ok(fs.existsSync(path.resolve('.kogen/project.yaml')));
});
Then(P + 'the mandatory native verification checks remain configured as:', function (table) {
  const text = fs.readFileSync('.kogen/project.yaml', 'utf8');
  const checks = [...text.matchAll(/- name: ([^\n]+)\n\s+run: '((?:[^']|'')*)'/g)].map(m => ({name: m[1].trim(), command: m[2].replace(/''/g, "'")}));
  assert.deepEqual(checks, table.hashes(), 'native verification must run the existing checks; their actual results are enforced by the configured check gate');
});
AfterAll(function () { D.cleanup(); });
