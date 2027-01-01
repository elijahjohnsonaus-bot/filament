import { execFileSync as run } from 'node:child_process';
import { readFileSync } from 'node:fs';
try { console.log(run('node', ['scan.mjs', '--dir', 'out', '--no-postage'], { encoding: 'utf8', maxBuffer: 1e8 })); } catch (e) { console.log(e.stdout, e.stderr); }
run('git', ['config', 'user.name', 'scratch']); run('git', ['config', 'user.email', 'scratch@users.noreply.github.com']);
const blob = run('git', ['hash-object', '-w', 'out/prices.json'], { encoding: 'utf8' }).trim();
const tree = run('git', ['mktree'], { input: `100644 blob ${blob}\tprices.json\n`, encoding: 'utf8' }).trim();
const sha = run('git', ['commit-tree', tree, '-m', 'Scratch result'], { encoding: 'utf8' }).trim();
console.log(run('git', ['push', '-qf', 'origin', `${sha}:refs/heads/data-next`], { encoding: 'utf8' }), 'pushed', sha);
