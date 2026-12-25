import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { chmod, mkdir, mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createReviewPackCommand } from '../src/eval/review-pack-command.ts';
import { SUITES } from '../src/eval/suites.ts';

const hash = (s) => createHash('sha256').update(s).digest('hex');

test('creates a private pack from two matching completed runs and refuses overwrite', async () => {
  const root = await mkdtemp(join(tmpdir(), 'u4-pack-'));
  try {
    const source = JSON.stringify({question:'How many?',answer:'#### 2'}) + '\n';
    const benchmark = {id:'gsm8k-200',version:'2',source_sha256:hash(source),prompt_version:'gsm8k-2',split:'test',items:1};
    const manifest = JSON.stringify(benchmark);
    const prompt = SUITES[benchmark.id].items(source, 1)[0].messages;
    const transcript = (model) => [{type:'header',benchmark:benchmark.id,benchmark_version:'2',source_sha256:benchmark.source_sha256,prompt_version:benchmark.prompt_version,split:'test',model,served_model:model,runtime:'other',runtime_version:'1',format:'other',quantization:'unknown',max_tokens:2048},{type:'item',index:0,prompt_sha256:hash(JSON.stringify(prompt)),reply:'2',correct:true},{type:'complete',date:'2026-01-01'}].map(JSON.stringify).join('\n')+'\n';
    const files = {manifest, source, a:transcript('model-a'), b:transcript('model-b')};
    for (const [name,content] of Object.entries(files)) await writeFile(join(root,name), content);
    const args = ['--manifest',join(root,'manifest'),'--manifest-sha256',hash(manifest),'--source',join(root,'source'),'--a',join(root,'a'),'--b',join(root,'b'),'--out','review.json'];
    const directory = join(root,'.agent','evals');
    await mkdir(directory,{recursive:true});
    await chmod(directory,0o777);
    await assert.rejects(createReviewPackCommand(args,root), /unsafe/i);
    await chmod(directory,0o755); // as earlier runners created it
    const path = await createReviewPackCommand(args,root);
    assert.equal((await stat(directory)).mode & 0o777, 0o700);
    const pack = JSON.parse(await readFile(path,'utf8'));
    assert.equal(pack.items[0].prompt_sha256,hash(JSON.stringify(prompt)));
    assert.deepEqual(pack.items[0].replies,['2','2']);
    await assert.rejects(createReviewPackCommand(args,root));
    const bad = args.slice(); bad[bad.length-1] = '../escape.json';
    await assert.rejects(createReviewPackCommand(bad,root), /name|output/i);
  } finally { await rm(root,{recursive:true,force:true}); }
});
