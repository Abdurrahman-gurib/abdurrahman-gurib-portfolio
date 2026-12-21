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
  const offers = read('offers.json');
  const freelance = new Set(offers.freelance || []);
  const priceByKey = Object.fromEntries(offers.prices.map((x) => [x.key, x]));
  const projects = read('projects.json').map((p, i) => {
    // Projects delivered as freelance work sit with the other client projects.
    const own = freelance.has(p.slug) || freelance.has(p.parent);
    const priceKey = offers.projectPrice[p.slug] || (p.parent && offers.projectPrice[p.parent]) || null;
    return {
      ...p,
      category: own ? 'client' : p.category,
      price: priceKey ? priceByKey[priceKey] : null,
      position: i + 1,
      ref: p.ref || `AG-${String(i + 1).padStart(3, '0')}`
    };
  });
  // Screens chosen by hand for a project overview, taken from its own module pages.
  const byFile = {};
  for (const p of projects) for (const s of (p.shots || [])) if (!byFile[s.file]) byFile[s.file] = s;
  for (const [slug, pick] of Object.entries(offers.screens || {})) {
    const p = projects.find((x) => x.slug === slug);
    if (!p) continue;
    const shots = (pick.shots || []).map((f) => byFile[f]).filter(Boolean);
    if (shots.length) p.shots = shots;
    if (pick.flow && p.flow) p.flow = p.flow.map((st, i) => ({ ...st, shot: byFile[pick.flow[i]] ? pick.flow[i] : null }));
  }
  // Screens added by hand after the pipeline ran.
  for (const [slug, list] of Object.entries(offers.extraShots || {})) {
    const p = projects.find((x) => x.slug === slug);
    if (p) p.shots = (p.shots || []).concat(list.filter((s) => !(p.shots || []).some((q) => q.file === s.file)));
  }
  // The picture that stands for a project on cards: a chosen screen, else its first wide one.
  for (const p of projects) {
    const want = (offers.covers || {})[p.slug];
    const sh = p.shots || [];
    p.cover = (want && sh.find((s) => s.file === p.slug + '-' + want + '.jpg')) || sh.find((s) => !s.phone) || null;
  }
  const services = read('services.json');
  // Keep earlier and student work out of the "see it done" lists when a service has stronger examples.
  const old = new Set(projects.filter((x) => x.category === 'earlier').map((x) => x.slug));
  for (const g of services.groups) for (const it of g.items) {
    const strong = (it.seen || []).filter((k) => !old.has(k));
    if (strong.length) it.seen = strong;
  }
  cache = { profile, archive, projects, services, offers };
  return cache;
}

const CATEGORIES = [
  { key: 'client', label: 'Freelance and client projects', blurb: 'Built and delivered by me for businesses in Mauritius, from a family restaurant to the workshop, kitchens and outlets of an adventure park.' },
  { key: 'valle', label: 'Work projects, Vallé Advenature Park', blurb: 'Systems I design and build as the park\'s Lead Software Engineer. Shown with care: no operating data.' },
  { key: 'demo', label: 'Security and compliance', blurb: 'Working demonstrations on synthetic data, and security tools.' },
  { key: 'ai', label: 'AI and data', blurb: 'Applied machine learning and MSc work.' },
  { key: 'earlier', label: 'Earlier work, assignments and competitions', blurb: 'Assignments, competitions, QA automation and earlier builds, kept for the record.', archived: true }
];

module.exports = {
  profile: () => load().profile,
  archive: () => load().archive,
  projects: () => load().projects,
  services: () => load().services,
  offers: () => load().offers,
  categories: () => CATEGORIES.filter((c) => !c.archived),
  current: () => load().projects.filter((p) => p.category !== 'earlier'),
  category: (key) => CATEGORIES.find((c) => c.key === key) || null
};
