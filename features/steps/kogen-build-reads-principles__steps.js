const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {spawnSync} = require('node:child_process');
const {Given, When, Then} = require('@cucumber/cucumber');

const slug = 'kogen-build-reads-principles';
const helper = `features/steps/${slug}__driver/fixture_test.go.txt`;

// The texts of the three knowledge files the fixture writes under .kogen/local/knowledge/.
const texts = {
  build: '# Rules for this Build\n\n- KNOWLEDGE-BUILD-RULE-4417: keep the fixture tidy.\n\n## Check results\n\n- KNOWLEDGE-BUILD-LAST-LINE-9082\n',
  shape: '# Shape only\n\n- KNOWLEDGE-SHAPE-ONLY-5521\n',
  review: '# Review only\n\n- KNOWLEDGE-REVIEW-ONLY-6630\n',
};

let dir = null;
let binary = null;

// compile builds the build package's test binary once, with the fixture added as a test file.
function compile() {
  if (binary) return;
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'build-knowledge-'));
  const overlay = path.join(dir, 'overlay.json');
  binary = path.join(dir, 'build.test');
  fs.writeFileSync(overlay, JSON.stringify({Replace: {
    [path.resolve('build/knowledge_acceptance_test.go')]: path.resolve(helper),
  }}));
  const args = ['test', '-c', '-overlay', overlay, '-o', binary, './build'];
  const built = spawnSync('go', args, {encoding: 'utf8', timeout: 100000});
  assert.equal(built.status, 0, `go ${args.join(' ')}: status=${built.status} ${built.error || ''}\n${built.stdout}\n${built.stderr}`);
}

// runTest runs one named fixture test of the compiled binary and reads back what it recorded.
function runTest(world, name) {
  compile();
  const out = path.join(dir, name + '.dir');
  fs.mkdirSync(out, {recursive: true});
  const args = ['-test.run', `^${name}$`, '-test.count=1', '-test.v', '-test.timeout=100s'];
  const env = {...process.env, KNOWLEDGE_RESULT_DIR: out, KNOWLEDGE_TEXT_BUILD: texts.build, KNOWLEDGE_TEXT_SHAPE: texts.shape, KNOWLEDGE_TEXT_REVIEW: texts.review};
  const p = spawnSync(binary, args, {encoding: 'utf8', timeout: 110000, cwd: path.resolve('build'), env});
  const diag = `${name}: ${binary} ${args.join(' ')}: status=${p.status} ${p.error || ''}\n${p.stdout}\n${p.stderr}`;
  assert.equal(p.status, 0, diag);
  assert.ok(p.stdout.includes(`--- PASS: ${name} `), `${name} was absent, skipped or did not pass:\n${diag}`);
  const read = (file) => {
    const f = path.join(out, file);
    assert.ok(fs.existsSync(f), `${name} did not write ${file}:\n${diag}`);
    return fs.readFileSync(f, 'utf8');
  };
  // The provider's first request as text blocks; the blocks are separated by a NUL line.
  world.blocks = read('first-request.txt').split('\n\x00\n');
  world.allRequests = read('all-requests.txt');
  world.intent = read('intent.txt');
  world.exit = read('exit.txt').trim();
  world.headMoved = read('head-moved.txt').trim();
  world.diag = diag;
}

// A heading names the knowledge for the Build phase: a Markdown heading line with "knowledge" and "Build phase".
const buildHeading = /^#{1,6}[ \t].*knowledge.*\bBuild phase\b/im;
const anyKnowledgeHeading = /^#{1,6}[ \t].*knowledge/im;

Given(`${slug}: the focused Go fixture is available`, function () {
  assert.ok(fs.statSync(helper).isFile());
});

When(`${slug}: Build runs against the scripted provider in a repository whose build.md knowledge file exists`, {timeout: 115000}, function () {
  runTest(this, 'TestKnowledgeBuildWithFile');
});

When(`${slug}: Build runs against the scripted provider in a repository without a build.md knowledge file`, {timeout: 115000}, function () {
  runTest(this, 'TestKnowledgeBuildWithoutFile');
});

When(`${slug}: Build runs against the scripted provider in a repository where shape.md and review.md knowledge files sit beside build.md`, {timeout: 115000}, function () {
  runTest(this, 'TestKnowledgeBuildBesideOtherFiles');
});

Then(`${slug}: the provider input holds the full text of build.md under a heading naming it the knowledge for the Build phase`, function () {
  const block = this.blocks.find((b) => buildHeading.test(b));
  assert.ok(block, `no block of the provider input has a heading naming the knowledge for the Build phase (a Markdown heading with "knowledge" and "Build phase")\n${this.diag}`);
  const at = block.search(buildHeading);
  assert.ok(block.slice(at).includes(texts.build), `the full text of build.md does not follow the heading in the provider input; the text was:\n${texts.build}\nthe block from the heading on:\n${block.slice(at).slice(0, 1200)}`);
});

Then(`${slug}: the provider input holds the Intent`, function () {
  assert.ok(this.blocks.some((b) => b.includes(this.intent)), `the provider input does not hold the full Intent text:\n${this.intent}`);
});

Then(`${slug}: the provider input has no heading naming knowledge for the Build phase`, function () {
  const lines = this.blocks.flatMap((b) => b.split('\n')).filter((l) => anyKnowledgeHeading.test(l));
  assert.deepEqual(lines, [], `the provider input has a knowledge heading although build.md does not exist: ${lines.join(' | ')}`);
});

Then(`${slug}: Build completed and committed`, function () {
  assert.equal(this.exit, '0', `Build exit status ${this.exit}, want 0\n${this.diag}`);
  assert.equal(this.headMoved, 'yes', 'the Build made no commit');
});

Then(`${slug}: the provider input holds the text of build.md`, function () {
  assert.ok(this.allRequests.includes(texts.build), `the provider input lacks the text of build.md:\n${texts.build}`);
});

Then(`${slug}: the provider input holds none of the text of shape.md or review.md`, function () {
  for (const name of ['shape', 'review']) {
    for (const line of texts[name].split('\n').filter((l) => l.trim() !== '')) {
      assert.ok(!this.allRequests.includes(line), `the provider input holds the line ${JSON.stringify(line)} of ${name}.md`);
    }
  }
});
