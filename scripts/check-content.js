'use strict';
// Sanity check for the content files: run with `npm run check`.
const fs = require('fs');
const path = require('path');
const content = require('../src/content');

let problems = 0;
const fail = (msg) => { problems += 1; console.error('  ' + msg); };
const slugs = new Set();

for (const p of content.projects()) {
  if (slugs.has(p.slug)) fail(`duplicate slug ${p.slug}`);
  slugs.add(p.slug);
  for (const key of ['title', 'short', 'oneLine', 'category', 'client', 'year', 'period', 'status', 'summary']) {
    if (!p[key]) fail(`${p.slug}: missing ${key}`);
  }
  if (!content.category(p.category)) fail(`${p.slug}: unknown category ${p.category}`);
  if (!(p.built || []).length) fail(`${p.slug}: nothing under "what I built"`);
  if (!(p.suitedFor || []).length) fail(`${p.slug}: nothing under "suits these businesses"`);
  for (const s of p.shots || []) {
    if (!fs.existsSync(path.join(__dirname, '..', 'public', 'img', 'shots', s.file))) fail(`${p.slug}: missing image ${s.file}`);
  }
  for (const f of p.flow || []) {
    if (f.shot && !(p.shots || []).some((s) => s.file === f.shot)) fail(`${p.slug}: flow refers to unknown image ${f.shot}`);
  }
  const known = content.profile().sectors.map((s) => s.key);
  for (const s of p.sectors || []) if (!known.includes(s)) fail(`${p.slug}: unknown sector ${s}`);
  if (/[\u2014\u2013]/.test(JSON.stringify(p))) fail(`${p.slug}: contains a long dash`);
}
for (const r of content.archive().repos) {
  if (r.case && !slugs.has(r.case)) fail(`archive: ${r.name} points to unknown case ${r.case}`);
}
console.log(`${content.projects().length} projects, ${content.archive().repos.length} repositories, ${problems} problem(s)`);
process.exit(problems ? 1 : 0);
