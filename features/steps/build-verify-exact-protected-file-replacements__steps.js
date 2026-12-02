'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {execFileSync} = require('node:child_process');
const slug = 'build-verify-exact-protected-file-replacements';
const P = slug + ': ';
function run(k) {
  const root = fs.realpathSync(process.cwd());
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'exact-transition-'));
  try {
    const overlay = path.join(dir,'overlay.json'), report = path.join(dir,'report.json');
    fs.writeFileSync(overlay,JSON.stringify({Replace:{[path.join(root,'build','zz_transition_evidence_test.go')]:path.join(root,'features','steps',slug+'__driver','candidate_test.go.txt')}}));
    const args = ['test','-count=1','-run','^TestProtectedTransitionEvidence$','-overlay='+overlay,'./build'];
    execFileSync('go', args, {cwd:root,timeout:110000,env:{...process.env,TRANSITION_CASE:k,TRANSITION_REPORT:report},stdio:['ignore','pipe','pipe']});
    assert.ok(fs.existsSync(report),'go '+args.join(' ')+' exited zero but TestProtectedTransitionEvidence produced no report');
    const r = JSON.parse(fs.readFileSync(report));
    assert.equal(r.case,k,'go '+args.join(' ')+' TestProtectedTransitionEvidence reported a different case');
    return r;
  } finally { fs.rmSync(dir,{recursive:true,force:true}); }
}
function checks(r,status) {
  assert.match(r.blob,/^[a-f0-9]{40,64}$/);
  const bytes = r.blob+'\ncandidate\n';
  assert.deepEqual(r.checks,[{name:'policy',command:r.commands[0],status:0,output:bytes},{name:'result',command:r.commands[1],status,output:'checked\n'}]);
  assert.ok(r.trace.length > 0 && r.trace.split(bytes).join('') === '', 'expected live executions against the materialized config and app');
}
function reviewInput(r) { for(const key of ['reviewed','sawChecks','sawDiff']) assert.equal(r[key],true,key); }
function landed(r) {
  reviewInput(r); assert.equal(r.exit,0,r.diagnostic);
  for(const key of ['commitAttempt','landed','exact','sameMode','guard']) assert.equal(r[key],true,key);
  assert.match(r.tree,/^[a-f0-9]{40,64}$/); assert.equal(r.passTree,r.tree); assert.equal(r.review.tree,r.tree); assert.equal(r.review.verdict,'approve');
}
function stopped(r,review) {
  assert.ok(Number.isInteger(r.exit) && r.exit !== 0,r.diagnostic);
  assert.equal(r.commitAttempt,false); assert.equal(r.landed,false); assert.equal(r.reviewed,review);
  if(review) {reviewInput(r); assert.notEqual(r.review.verdict,'approve');}
}
function dormant(r){ assert.equal(r.trace,''); }
function fault(r){ assert.match(r.blob,/^[a-f0-9]{40,64}$/); assert.equal(r.faultOn,r.blob,'fixer did not start with the approved bytes'); }
if (require.main !== module) {
  const {When,Then} = require('@cucumber/cucumber');
  When(P+'Build runs the {string} fixture',{timeout:119000},function(k){this.result=run(k);});
  Then(P+'policy and result run on the approved bytes with result status {int}',function(status){checks(this.result,status);});
  Then(P+'Review sees the protected diff and resulting checks and approves the committed exact tree',function(){landed(this.result);});
  Then(P+'Review sees the protected diff and resulting checks but supplies no verdict and nothing lands',function(){stopped(this.result,true);});
  Then(P+'Build stops without review or commit',function(){stopped(this.result,false);});
  Then(P+'the resulting command did not run',function(){dormant(this.result);});
  Then(P+'the fixer encountered the exact replacement before the fault',function(){fault(this.result);});
} else {
  // Replay observations only to qualify the predicates, never as acceptance inputs.
  const [yes,red,held,guard,ordinary]=JSON.parse(fs.readFileSync('.kogen/intents/'+slug+'/witness.json'));
  const cases=[
    [r=>checks(r,0),yes,{trace:''}], [r=>checks(r,19),red,{checks:yes.checks}],
    [landed,yes,{review:{...yes.review,tree:red.passTree}}], [landed,yes,{sawDiff:false}],
    [landed,yes,{exact:false}], [landed,yes,{sameMode:false}], [landed,yes,{guard:false}],
    [r=>stopped(r,true),held,{sawChecks:false}], [r=>stopped(r,false),guard,{commitAttempt:true}],
    [dormant,ordinary,{trace:'ran'}], [fault,{...guard,faultOn:guard.blob},{faultOn:''}]
  ];
  const bad=process.argv[2]==='bad'; let refused=0;
  for(const [observe,record,change] of cases){
    try {observe(bad?{...record,...change}:record);} catch(err){if(!bad)throw err;refused++;}
  }
  if(bad && refused===cases.length){console.log('rejected each corrupted observation');process.exitCode=23;}
  else if(bad) {throw Error('missed a corrupted observation');} else console.log('accepted witness observations');
}
