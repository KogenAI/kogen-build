const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {Given, Then} = require('@cucumber/cucumber');

const prompt = 'build/prompts/builder.md';

// The rules of the prompt are its bullet lines ("- ...") after the "Rules:" line.
function rules(world) {
  assert.ok(world.promptText !== undefined, 'the builder prompt was not read');
  return world.promptText.split('\n').filter((line) => line.startsWith('- '));
}

function requireRule(world, label, tests) {
  const all = rules(world);
  const found = all.find((rule) => tests.every(([, re]) => re.test(rule)));
  const wanted = tests.map(([name]) => name).join(', ');
  assert.ok(found, `${prompt} has no single rule bullet ${label} (it must contain: ${wanted}); its ${all.length} rules start:\n${all.map((r) => '  ' + r.slice(0, 80)).join('\n')}`);
}

Given('build-prompt-says-how-to-edit: the builder prompt is read', function () {
  this.promptText = fs.readFileSync(path.resolve(prompt), 'utf8');
});

Then('build-prompt-says-how-to-edit: a rule says to change existing files with "write_file" and not with "sed", "perl", "tee" or "here-documents"', function () {
  requireRule(this, 'about editing', [
    ['existing files', /existing files?/i],
    ['write_file', /\bwrite_file\b/],
    ['not', /\bnot\b|\bnever\b|\binstead of\b/i],
    ['sed', /\bsed\b/],
    ['perl', /\bperl\b/],
    ['tee', /\btee\b/],
    ['here-documents', /here-?documents?/i],
  ]);
});

Then('build-prompt-says-how-to-edit: a rule says never to run the complete test suite or the whole gate and to run only focused tests', function () {
  requireRule(this, 'about testing', [
    ['never', /\bnever\b/i],
    ['complete test suite', /complete test suite/i],
    ['whole gate', /whole gate/i],
    ['focused tests', /focused tests?/i],
  ]);
});

Then('build-prompt-says-how-to-edit: a rule says not to commit, push, stash, reset or switch branches', function () {
  requireRule(this, 'about git', [
    ['do not', /\bdo not\b|\bnever\b/i],
    ['commit', /\bcommit\b/i],
    ['push', /\bpush\b/i],
    ['stash', /\bstash\b/i],
    ['reset', /\breset\b/i],
    ['switch branches', /switch branches/i],
  ]);
});

const others = [
  'Start with the relevant implementation and test owners',
  'Implement exactly what the Intent asks',
  'Approval freezes the protected baseline',
  'Editable dependency manifests and lockfiles',
  'Shared test support is not edited',
  'shell runs /bin/sh -c',
  'A figure you write into a project file',
  'Finish means the whole approved Intent',
  'When the implementation is complete, call finish',
];

Then('build-prompt-says-how-to-edit: every other original rule is still there', function () {
  const all = rules(this);
  const missing = others.filter((start) => !all.some((rule) => rule.startsWith(`- ${start}`)));
  assert.deepEqual(missing, [], `${prompt} lost these original rules (by their opening words): ${missing.join('; ')}`);
});
