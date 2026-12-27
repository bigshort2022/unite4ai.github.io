// Writes the synthetic wall image and test-pattern video to a folder (default .synthetic/, gitignored).
import { mkdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { generateTestPatternVideo, generateWallImage } from '../src/lib/media/synthetic.ts';

const out = resolve(process.argv[2] ?? '.synthetic');
await mkdir(out, { recursive: true });
const wall = generateWallImage();
await writeFile(join(out, 'wall.png'), wall.png);
await writeFile(join(out, 'wall.truth.json'), `${JSON.stringify(wall.truth, null, 2)}\n`);
await writeFile(join(out, 'pattern.y4m'), generateTestPatternVideo().y4m);
console.log(`wrote synthetic media to ${out}`);
