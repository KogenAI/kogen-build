// Qualify the final observer with real reference/old Build witnesses. The conflict
// diagnostic is substituted only for this observer control, not a product result.
const assert = require('node:assert/strict');
const {runWitness, checkClean, checkConflict} = require('./observe.cjs');
const expected = {app:'candidate\n', upstream:'upstream\n', check_log:['baseline:original','candidate:original','candidate:upstream']};
const clean = runWitness('reference');
const conflict = runWitness('conflict');
const out = JSON.parse(conflict.stdout);
out.error = {category:'candidate',kind:'rebase_conflict',message:'rebase conflict in app.txt'};
conflict.stdout = JSON.stringify(out);
checkClean(clean, expected);
checkConflict(conflict);
if (process.argv[2] === 'good') { console.log('observer good'); process.exit(0); }
if (process.argv[2] !== 'bad') throw Error('expected good or bad');
const copy = x => structuredClone(x);
const variants = [
  () => { const x=copy(clean); x.parent=x.start; checkClean(x,expected); },
  () => { const x=copy(clean); x.upstream=''; checkClean(x,expected); },
  () => { const x=copy(clean); x.app='lost\n'; checkClean(x,expected); },
  () => { const x=copy(clean); x.check_log.pop(); checkClean(x,expected); },
  () => { const x=copy(clean); x.events.push({event:'provider_attempt',provider:{role:'build'}}); checkClean(x,expected); },
  () => { const x=copy(conflict); const o=JSON.parse(x.stdout); o.error.kind='baseline_changed'; o.error.message='baseline changed'; x.stdout=JSON.stringify(o); checkConflict(x); },
  () => { const x=copy(conflict); x.head='unexpected-commit'; checkConflict(x); }
];
for (const test of variants) assert.throws(test, 'observer accepted a bad witness');
console.log('observer bad rejected');
process.exit(1);
