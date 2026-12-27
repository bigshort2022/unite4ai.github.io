import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, symlink, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { readPreferenceRecords } from '../src/read-preferences.ts';

test('rejects non-record files, links and oversized records without reading them', async () => {
  const root = await mkdtemp(join(tmpdir(), 'u4-pref-'));
  try {
    await mkdir(join(root, 'preferences'));
    await writeFile(join(root, 'preferences', 'large.json'), ' '.repeat(16385));
    await symlink('/etc/passwd', join(root, 'preferences', 'link.json'));
    await writeFile(join(root, 'preferences', 'bad.txt'), 'private');
    const {records,errors} = await readPreferenceRecords(root);
    assert.equal(records.length, 0);
    assert.equal(errors.length, 3);
    assert.ok(errors.every((error) => !error.includes('private')));
  } finally { await rm(root,{recursive:true,force:true}); }
});

test('missing optional preference directory yields empty inventory', async () => {
  const root = await mkdtemp(join(tmpdir(), 'u4-pref-'));
  try { assert.deepEqual(await readPreferenceRecords(root), {records:[],errors:[]}); }
  finally { await rm(root,{recursive:true,force:true}); }
});
