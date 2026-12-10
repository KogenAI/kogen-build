'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const {Given, When, Then, AfterAll} = require('@cucumber/cucumber');
const D = require('./verify-preserved-archives-before-resuming__driver/run.cjs');
const O = require('./verify-preserved-archives-before-resuming__observer.js');
const P = 'verify-preserved-archives-before-resuming: ';
Given(P + 'the standalone reconstruction command is built', {timeout: 110000}, function () { D.build(); });
When(P + 'I resume each recorded phase with these archive changes:', {timeout: 110000}, function (table) {
  this.damaged = [];
  for (const phase of ['preserved', 'fenced']) {
    for (const row of table.hashes()) this.damaged.push(D.resumeCase(phase, row['archived file'], row.change));
  }
});
Then(P + 'every damaged archive is held before any attempt or wake is created', function () {
  const failures = [];
  for (const r of this.damaged) {
    try { O.held(r); } catch (e) { failures.push(`${r.phase}/${r.target}/${r.change}: ${e.message}`); }
  }
  assert.deepEqual(failures, [], failures.join('\n'));
});
When(P + 'I resume intact archives from these recorded phases:', {timeout: 60000}, function (table) {
  this.intact = table.raw().flat().map(phase => D.resumeCase(phase));
});
Then(P + 'each intact reconstruction advances without restarting an earlier phase', function () { this.intact.forEach(O.created); });
Given(P + 'the project check configuration exists', function () { assert.ok(fs.existsSync('.kogen/project.yaml')); });
Then(P + 'the configured checks enforced by native verification are:', function (table) {
  const text = fs.readFileSync('.kogen/project.yaml', 'utf8');
  const checks = [...text.matchAll(/- name: ([^\n]+)\n\s+run: '((?:[^']|'')*)'/g)].map(m => ({name: m[1].trim(), command: m[2].replace(/''/g, "'")}));
  assert.deepEqual(checks, table.hashes(), 'actual success of these checks is required by the native configured-check gate');
});
AfterAll(function () { D.cleanup(); });
