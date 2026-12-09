const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {spawnSync} = require('node:child_process');
const {Given, Then} = require('@cucumber/cucumber');

const slug = 'builder-brief-warns-historical-files';
const helper = `features/steps/${slug}__driver/fixture_test.go.txt`;
const testName = 'TestAcceptanceHistoryNoticeBrief';

let dir = null;
let binary = null;

// compile builds the build package's test binary once, with the fixture added as a test file.
function compile() {
  if (binary) return;
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'history-notice-'));
  const overlay = path.join(dir, 'overlay.json');
  const out = path.join(dir, 'build.test');
  fs.writeFileSync(overlay, JSON.stringify({Replace: {
    [path.resolve('build/history_notice_acceptance_test.go')]: path.resolve(helper),
  }}));
  const args = ['test', '-c', '-overlay', overlay, '-o', out, './build'];
  const built = spawnSync('go', args, {encoding: 'utf8', timeout: 100000});
  assert.equal(built.status, 0, `go ${args.join(' ')}: status=${built.status} ${built.error || ''}\n${built.stdout}\n${built.stderr}`);
  binary = out;
}

// The fixture runs one scripted native Build and writes the first builder request and the shared
// test support notice of the brief into a folder; the files are read back.
Given(`${slug}: the opening brief of a scripted Build is recorded`, {timeout: 115000}, function () {
  assert.ok(fs.statSync(helper).isFile(), `${helper} is missing`);
  compile();
  const out = path.join(dir, 'result');
  fs.mkdirSync(out, {recursive: true});
  const args = ['-test.run', `^${testName}$`, '-test.count=1', '-test.v', '-test.timeout=100s'];
  const p = spawnSync(binary, args, {encoding: 'utf8', timeout: 110000, cwd: path.resolve('build'), env: {...process.env, HISTORY_NOTICE_RESULT_DIR: out}});
  const diag = `${testName}: ${binary} ${args.join(' ')}: status=${p.status} ${p.error || ''}\n${p.stdout}\n${p.stderr}`;
  assert.equal(p.status, 0, diag);
  assert.ok(fs.existsSync(path.join(out, 'blocks.json')) && fs.existsSync(path.join(out, 'shared-notice.txt')), `${testName} wrote no result; the test was absent or skipped:\n${diag}`);
  this.blocks = JSON.parse(fs.readFileSync(path.join(out, 'blocks.json'), 'utf8'));
  this.shared = fs.readFileSync(path.join(out, 'shared-notice.txt'), 'utf8');
});

// sentences returns the sentences of the paragraph that follows the shared test support notice
// inside the text block that carries it: the brief's stable part ends with that notice and the new
// notice, so a notice kept in the dynamic part (another block) or elsewhere is not found there.
function sentences(world) {
  assert.ok(world.blocks !== undefined, 'the opening brief was not recorded');
  const carrying = world.blocks.filter((b) => b.includes(world.shared));
  assert.equal(carrying.length, 1, `${carrying.length} text blocks of the first builder request carry the shared test support notice, want 1 (of ${world.blocks.length} blocks)`);
  const block = carrying[0];
  assert.equal(block.split(world.shared).length - 1, 1, 'the brief carries the shared test support notice more than once');
  const after = block.slice(block.indexOf(world.shared) + world.shared.length).replace(/^\s+/, '');
  const paragraph = after.split('\n\n')[0];
  assert.ok(paragraph !== '' && !paragraph.startsWith('#'), `the text right after the shared test support notice in the stable brief is not a notice paragraph but ${JSON.stringify(paragraph.slice(0, 120))}`);
  world.paragraph = paragraph;
  return paragraph.split(/(?<=\.)\s+(?=[A-Z])/);
}

function requireSentence(world, label, tests) {
  const all = sentences(world);
  const found = all.find((s) => tests.every(([, test]) => test(s)));
  assert.ok(found, `the paragraph right after the shared test support notice has no single sentence ${label} (it must contain: ${tests.map(([n]) => n).join(', ')}); the paragraph is:\n${world.paragraph}`);
}

const never = ['never', (s) => /\bnever\b/i.test(s)];
const edited = ['edited', (s) => /\bedit/i.test(s)];

Then(`${slug}: the notice right after the shared test support notice says that files in another Intent's folder under {string} are never edited or deleted`, function (folder) {
  requireSentence(this, 'about another Intent\'s folder', [
    ['another Intent', (s) => s.includes('another Intent')],
    [folder, (s) => s.includes(folder)],
    never, edited,
  ]);
});

Then(`${slug}: the notice right after the shared test support notice says that step files and drivers in {string} named after another Intent are never edited or deleted`, function (folder) {
  requireSentence(this, 'about step files and drivers', [
    [folder, (s) => s.includes(folder)],
    ['step files', (s) => /step files/i.test(s)],
    ['drivers', (s) => /drivers/i.test(s)],
    ['named after another Intent', (s) => s.includes('named after another Intent')],
    never, edited,
  ]);
});

Then(`${slug}: the notice right after the shared test support notice says that a new step file uses its own world key and not the shared fixture key`, function () {
  requireSentence(this, 'about the world key', [
    ['new step file', (s) => /new step files?/i.test(s)],
    ['own world key', (s) => s.includes('own world key')],
    ['shared fixture key', (s) => s.includes('shared fixture key')],
  ]);
});

Then(`${slug}: the notice right after the shared test support notice says that the Intent's own folder under {string} and newly added files remain editable`, function (folder) {
  requireSentence(this, 'about the Intent\'s own folder and new files', [
    ['own folder', (s) => s.includes('own folder')],
    [folder, (s) => s.includes(folder)],
    ['newly added files', (s) => s.includes('newly added files')],
    ['editable', (s) => /\beditable\b/.test(s)],
  ]);
});
