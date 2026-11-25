const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const load = require('./helpers/load-typescript.cjs')();
const { stripPrivate, splitPrivateBlocks, togglePrivate, privateCommentBody, hasPrivate } =
  load(path.resolve('../diary/shared/diary/private.ts'));

test('a block passage disappears without leaving a gap', () => {
  const entry = '# Day\n\nPublic one.\n\n<!--private\nBought 200 shares at 31.5.\n\n| a | b |\n-->\n\nPublic two.\n';
  assert.equal(stripPrivate(entry), '# Day\n\nPublic one.\n\nPublic two.\n');
});

test('an inline passage is cut out of its sentence', () => {
  assert.equal(stripPrivate('Position is <!--private 40% --> of the account.'), 'Position is  of the account.');
});

test('several passages, CRLF line endings and loose spacing in the marker', () => {
  const entry = 'a\r\n<!-- private\r\nx\r\n-->\r\nb <!--private y--> c\r\n<!--  private\r\nz\r\n-->\r\n';
  assert.equal(stripPrivate(entry), 'a\r\nb  c\r\n');
});

test('an unclosed passage hides everything after it', () => {
  assert.equal(stripPrivate('Public.\n\n<!--private\nsecret with no end'), 'Public.\n\n');
});

test('other comments and lookalike words are left alone', () => {
  const entry = '<!-- label-ids: 1,2 -->\n<!--privateer-->\n<!--private-ish-->\ntext';
  assert.equal(stripPrivate(entry), entry);
  assert.equal(hasPrivate(entry), false);
});

test('a passage at the very top leaves no leading blank line', () => {
  assert.equal(stripPrivate('<!--private\nsecret\n-->\n\n# Day\n'), '# Day\n');
});

test('the preview is cut at block passages only', () => {
  const entry = 'Before <!--private inline --> text.\n\n<!--private\nsecret\n-->\n\nAfter.';
  assert.deepEqual(splitPrivateBlocks(entry), [
    { private: false, text: 'Before <!--private inline --> text.\n\n' },
    { private: true, text: 'secret' },
    { private: false, text: '\n\nAfter.' },
  ]);
  assert.equal(privateCommentBody('<!--private inline -->'), 'inline');
  assert.equal(privateCommentBody('<!-- label-ids: 1 -->'), null);
});

test('the button wraps whole lines as a block', () => {
  const entry = 'one\ntwo\nthree\nfour';
  const edit = togglePrivate(entry, entry.indexOf('wo'), entry.indexOf('ree'));
  assert.equal(edit.content, 'one\n<!--private\ntwo\nthree\n-->\nfour');
  assert.equal(edit.content.slice(edit.selectionStart, edit.selectionEnd), 'two\nthree');
  assert.equal(stripPrivate(edit.content), 'one\nfour');
});

test('the button wraps part of a line inline, and the cursor line when nothing is selected', () => {
  const entry = 'Position is 40% today.\nnext';
  const inline = togglePrivate(entry, entry.indexOf('40%'), entry.indexOf('40%') + 3);
  assert.equal(inline.content, 'Position is <!--private 40% --> today.\nnext');
  const line = togglePrivate(entry, 3, 3);
  assert.equal(line.content, '<!--private\nPosition is 40% today.\n-->\nnext');
});

test('pressing the button inside a passage restores the original text', () => {
  for (const [entry, start, end] of [['one\ntwo\nthree', 4, 7], ['Position is 40% today.', 12, 15], ['a --> b\nc', 0, 9]]) {
    const wrapped = togglePrivate(entry, start, end);
    assert.equal(stripPrivate(wrapped.content).includes('40%'), false);
    const restored = togglePrivate(wrapped.content, wrapped.selectionStart, wrapped.selectionStart);
    assert.equal(restored.content, entry);
  }
});

test('an arrow inside the selection cannot end the passage early', () => {
  const edit = togglePrivate('a --> b\nsecret tail', 0, 19);
  assert.equal(stripPrivate(edit.content), '');
});
