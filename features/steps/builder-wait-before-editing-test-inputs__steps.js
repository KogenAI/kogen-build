'use strict';

const assert = require('node:assert/strict');
const {Given, Then} = require('@cucumber/cucumber');
const {capture, guidanceIssue} = require('./builder-wait-before-editing-test-inputs__driver/check.cjs');

Given('builder-wait-before-editing-test-inputs: the deterministic fixture captures native and external Build openings', {timeout: 115000}, function () {
  this.candidateCheckOpenings = capture();
});

Then('builder-wait-before-editing-test-inputs: both Build openings contain this focused-check passage:', function (passage) {
  const issue = guidanceIssue(this.candidateCheckOpenings, passage);
  assert.equal(issue, null, issue);
});
