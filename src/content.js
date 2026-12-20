'use strict';

const fs = require('fs');
const path = require('path');

const dir = path.join(__dirname, '..', 'data');

function read(name) {
  return JSON.parse(fs.readFileSync(path.join(dir, name), 'utf8'));
}

let cache = null;

function load() {
  if (cache) return cache;
  const profile = read('profile.json');
  const archive = read('archive.json');
  const projects = read('projects.json').map((p, i) => ({
    ...p,
    position: i + 1,
    ref: p.ref || `AG-${String(i + 1).padStart(3, '0')}`
  }));
  const services = read('services.json');
  cache = { profile, archive, projects, services };
  return cache;
}

const CATEGORIES = [
  { key: 'client', label: 'Freelance builds', blurb: 'Built by me, on my own account, for local businesses.' },
  { key: 'valle', label: 'Vallé Advenature Park', blurb: 'Systems I design and build as the park\'s Lead Software Engineer. Shown with care: no operating data.' },
  { key: 'demo', label: 'Security and compliance', blurb: 'Working demonstrations on synthetic data, and security tools.' },
  { key: 'ai', label: 'AI, data and 3D', blurb: 'Applied machine learning, MSc work and a 3D build.' },
  { key: 'earlier', label: 'Hackathons and earlier work', blurb: 'Competitions, QA automation and earlier builds.' }
];

module.exports = {
  profile: () => load().profile,
  archive: () => load().archive,
  projects: () => load().projects,
  services: () => load().services,
  categories: () => CATEGORIES,
  category: (key) => CATEGORIES.find((c) => c.key === key) || null
};
