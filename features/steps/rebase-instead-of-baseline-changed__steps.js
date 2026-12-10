const { Given, When, Then, setDefaultTimeout } = require('@cucumber/cucumber');
const { runWitness, checkClean, checkConflict } = require('./rebase-instead-of-baseline-changed__driver/observe.cjs');

setDefaultTimeout(115000);
Given('rebase-instead-of-baseline-changed: a Build with an independently advancing base', function () {});
When('rebase-instead-of-baseline-changed: the base advances without a conflict during the Build', function () {
  this.witness = runWitness('clean');
});
When('rebase-instead-of-baseline-changed: the base advances with a conflict during the Build', function () {
  this.witness = runWitness('conflict');
});
Then('rebase-instead-of-baseline-changed: the candidate lands on the moved base with fresh checks and no new builder round', function (expected) {
  checkClean(this.witness, JSON.parse(expected));
});
Then('rebase-instead-of-baseline-changed: the attempt stops with a clear conflict reason', function () {
  checkConflict(this.witness);
});
