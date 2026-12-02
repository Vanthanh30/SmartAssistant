import test from 'node:test';
import assert from 'node:assert/strict';
import {
  outlineLeaves,
  outlineScopePayload,
  outlineSourceLabel,
} from '../src/features/learning/outlineScope.js';

const outline = {
  fingerprint: 'f'.repeat(64),
  documents: [
    { id: '1', fileName: 'Mendel.pdf' },
    { id: '2', fileName: 'QuanThe.pdf' },
  ],
  sections: [
    {
      id: 'chapter',
      children: [
        {
          id: 'shared',
          origins: [
            { documentId: '1', pageFrom: 1, pageTo: 1 },
            { documentId: '2', pageFrom: 2, pageTo: 2 },
          ],
        },
        { id: 'unique', origins: [{ documentId: '2', pageFrom: 3, pageTo: 4 }] },
      ],
    },
  ],
};
test('partial selection sends stable unit IDs and a snapshot fingerprint, with no ambiguous cross-document page range', () => {
  assert.equal(outlineLeaves(outline).length, 2);
  assert.deepEqual(outlineScopePayload(outline, ['shared']), {
    outlineFingerprint: outline.fingerprint,
    unitIds: ['shared'],
  });
  assert.deepEqual(outlineScopePayload(outline, ['shared', 'unique']), {});
  assert.equal(
    outlineSourceLabel(outline.sections[0].children[0], outline.documents),
    'Mendel.pdf · tr. 1\nQuanThe.pdf · tr. 2',
  );
  assert.equal(
    outlineSourceLabel(outline.sections[0].children[1], outline.documents),
    'QuanThe.pdf · tr. 3–4',
  );
});
