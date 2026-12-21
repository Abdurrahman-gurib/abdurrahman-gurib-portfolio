'use strict';

const path = require('path');
const crypto = require('crypto');
const express = require('express');
const helmet = require('helmet');
const compression = require('compression');
const rateLimit = require('express-rate-limit');
const QRCode = require('qrcode');

const db = require('./src/db');
const content = require('./src/content');
const chat = require('./src/chat');
const fs = require('fs');
const multer = require('multer');

const app = express();
const PORT = process.env.PORT || 3000;
const SITE_URL = (process.env.SITE_URL || process.env.RENDER_EXTERNAL_URL || `http://localhost:${PORT}`).replace(/\/$/, '');
const ADMIN_USER = process.env.ADMIN_USER || 'abdurrahman';
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || '';

app.set('trust proxy', 1);
app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));
app.disable('x-powered-by');

app.use(
  helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        imgSrc: ["'self'", 'data:'],
        styleSrc: ["'self'"],
        scriptSrc: ["'self'", 'https://plausible.io'],
        connectSrc: ["'self'", 'https://plausible.io'],
        fontSrc: ["'self'"],
        frameAncestors: ["'none'"],
        formAction: ["'self'"]
      }
    },
    crossOriginEmbedderPolicy: false
  })
);
app.use(compression());
if (process.env.PREVIEW) app.use((req, res, next) => { res.set('X-Robots-Tag', 'noindex, nofollow'); next(); });
app.use(express.urlencoded({ extended: false, limit: '20kb' }));

const week = 7 * 24 * 3600 * 1000;
/* A short fingerprint of the stylesheet, script and mark goes into their addresses, so a browser never pairs a new page with old files. */
const ASSET_V = crypto.createHash('sha1').update(['public/css/site.css', 'public/js/site.js', 'public/img/mark.svg'].map((f) => fs.readFileSync(path.join(__dirname, f))).join('')).digest('hex').slice(0, 10);
app.use((req, res, next) => { res.locals.v = ASSET_V; next(); });
app.use(express.static(path.join(__dirname, 'public'), { maxAge: week }));
app.use('/fonts/archivo', express.static(path.join(__dirname, 'node_modules/@fontsource-variable/archivo/files'), { maxAge: week * 8, immutable: true }));
app.use('/fonts/instrument-serif', express.static(path.join(__dirname, 'node_modules/@fontsource/instrument-serif/files'), { maxAge: week * 8, immutable: true }));
app.use('/fonts/plex-mono', express.static(path.join(__dirname, 'node_modules/@fontsource/ibm-plex-mono/files'), { maxAge: week * 8, immutable: true }));

/* ---------- helpers shared with the views ---------- */

app.use((req, res, next) => {
  res.locals.site = SITE_URL;
  res.locals.statsDomain = !process.env.PREVIEW && /^https:/.test(SITE_URL) ? new URL(SITE_URL).host : null;
  res.locals.profile = content.profile();
  res.locals.categories = content.categories();
  res.locals.services = content.services();
  res.locals.chatAi = chat.enabled();
  res.locals.path = req.path;
  res.locals.year = new Date().getFullYear();
  res.locals.title = null;
  res.locals.description = null;
  next();
});

function track(req, res, next) {
  const ua = req.get('user-agent') || '';
  if (!/bot|crawl|spider|render|uptime|monitor|curl|wget/i.test(ua)) db.countVisit(req.path);
  next();
}

const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

function groupByCategory(projects) {
  return content
    .categories()
    .map((c) => ({ ...c, items: projects.filter((p) => p.category === c.key) }))
    .filter((g) => g.items.length);
}

/* ---------- offers, pricing and pages written for search and answer engines ---------- */

const money = (n) => 'Rs ' + Number(n).toLocaleString('en-US');
const frMoney = (n) => 'Rs ' + Number(n).toLocaleString('en-US').replace(/,/g, ' ');
const ld = (obj) => JSON.stringify(obj).replace(/</g, '\\u003c');

function businessLd() {
  const p = content.profile();
  const o = content.offers();
  return {
    '@type': 'ProfessionalService',
    '@id': SITE_URL + '/#business',
    name: p.shortName + ', freelance software engineer',
    description: p.metaDescription,
    url: SITE_URL + '/',
    image: SITE_URL + '/img/abdurrahman-gurib-portrait.jpg',
    logo: SITE_URL + '/img/mark.svg',
    telephone: p.phone.replace(/\s+/g, ''),
    email: p.email,
    priceRange: 'Rs 1,500 to Rs 250,000 and above',
    currenciesAccepted: 'MUR',
    address: { '@type': 'PostalAddress', addressLocality: 'Surinam', addressRegion: 'Savanne', addressCountry: 'MU' },
    geo: { '@type': 'GeoCoordinates', latitude: -20.51, longitude: 57.51 },
    areaServed: [{ '@type': 'Country', name: 'Mauritius' }, { '@type': 'AdministrativeArea', name: 'Rodrigues' }],
    knowsLanguage: ['en', 'fr', 'mfe', 'ar'],
    sameAs: [p.github],
    founder: { '@id': SITE_URL + '/#person' },
    hasOfferCatalog: {
      '@type': 'OfferCatalog',
      name: 'Software, web and IT services',
      itemListElement: o.prices.map((x) => ({
        '@type': 'Offer',
        name: x.name,
        description: x.line,
        url: SITE_URL + '/pricing#' + x.key,
        priceSpecification: { '@type': 'PriceSpecification', minPrice: x.from, priceCurrency: 'MUR' }
      }))
    }
  };
}

function personLd() {
  const p = content.profile();
  return {
    '@type': 'Person',
    '@id': SITE_URL + '/#person',
    name: p.name,
    alternateName: p.shortName,
    jobTitle: 'Freelance software engineer',
    url: SITE_URL + '/about',
    image: SITE_URL + '/img/abdurrahman-gurib-portrait.jpg',
    address: { '@type': 'PostalAddress', addressLocality: 'Surinam', addressCountry: 'MU' },
    knowsLanguage: ['en', 'fr', 'mfe', 'ar'],
    sameAs: [p.github]
  };
}

const faqLd = (items) => ({
  '@type': 'FAQPage',
  mainEntity: items.map((f) => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } }))
});

const crumbLd = (trail) => ({
  '@type': 'BreadcrumbList',
  itemListElement: trail.map((t, i) => ({ '@type': 'ListItem', position: i + 1, name: t[0], item: SITE_URL + t[1] }))
});

function graph(...nodes) {
  return ld({
    '@context': 'https://schema.org',
    '@graph': [
      businessLd(),
      personLd(),
      { '@type': 'WebSite', '@id': SITE_URL + '/#site', url: SITE_URL + '/', name: content.profile().shortName, inLanguage: 'en', publisher: { '@id': SITE_URL + '/#business' }, potentialAction: { '@type': 'SearchAction', target: SITE_URL + '/search?q={query}', 'query-input': 'required name=query' } },
      ...nodes.filter(Boolean)
    ]
  });
}

app.use((req, res, next) => {
  res.locals.offers = content.offers();
  res.locals.money = money;
  res.locals.jsonld = graph();
  res.locals.lang = 'en';
  next();
});

app.get('/pricing', track, wrap(async (req, res) => {
  const all = await db.listProjects();
  const o = content.offers();
  const faq = [0, 1, 4, 5, 6, 7].map((i) => o.faq[i]);
  res.render('pricing', {
    title: 'Prices for websites, POS and business software in Mauritius',
    description: 'Starting prices in rupees: website from Rs 25,000, booking from Rs 45,000, point of sale from Rs 55,000, restaurant system from Rs 90,000, garage system from Rs 120,000. Three packages by size of business.',
    bySlug: Object.fromEntries(all.map((p) => [p.slug, p])),
    faq,
    jsonld: graph(faqLd(faq), crumbLd([['Home', '/'], ['Pricing', '/pricing']]))
  });
}));

app.get('/how-i-work', track, (req, res) => {
  res.render('process', {
    title: 'How a project runs, from first call to support',
    description: 'A free first call, a written fixed price, a 40 percent deposit, a working version every week, training for your staff and support after launch.',
    jsonld: graph(crumbLd([['Home', '/'], ['How I work', '/how-i-work']]))
  });
});

app.get('/faq', track, (req, res) => {
  const o = content.offers();
  res.render('faq', {
    title: 'Questions businesses ask before hiring a developer in Mauritius',
    description: 'Straight answers on cost, timing, payment, ownership of code and data, support and what can be connected to the tools you already use.',
    faq: o.faq,
    jsonld: graph(faqLd(o.faq), crumbLd([['Home', '/'], ['Questions', '/faq']]))
  });
});

app.get('/for/:slug', track, wrap(async (req, res, next) => {
  const o = content.offers();
  const page = o.landings.find((l) => l.slug === req.params.slug);
  if (!page) return next();
  const all = await db.listProjects();
  const price = o.prices.find((x) => x.key === page.price);
  const faq = page.faq.map((i) => o.faq[i]).filter(Boolean);
  res.render('landing', {
    title: page.title,
    description: page.answer.slice(0, 300),
    page,
    price,
    faq,
    projects: page.projects.map((s) => all.find((p) => p.slug === s)).filter(Boolean),
    others: o.landings.filter((l) => l.slug !== page.slug),
    jsonld: graph(
      {
        '@type': 'Service',
        name: page.title,
        description: page.answer,
        serviceType: price.name,
        provider: { '@id': SITE_URL + '/#business' },
        areaServed: { '@type': 'Country', name: 'Mauritius' },
        url: SITE_URL + '/for/' + page.slug,
        offers: { '@type': 'Offer', priceCurrency: 'MUR', priceSpecification: { '@type': 'PriceSpecification', minPrice: price.from, priceCurrency: 'MUR' } }
      },
      faqLd(faq),
      crumbLd([['Home', '/'], ['Services', '/services'], [page.title, '/for/' + page.slug]])
    )
  });
}));

app.get('/fr', track, wrap(async (req, res) => {
  const all = await db.listProjects();
  const o = content.offers();
  res.render('fr', {
    lang: 'fr',
    title: o.fr.title,
    description: o.fr.description,
    fr: o.fr,
    frMoney,
    picks: ['volcan-restaurant', 'valle-garage', 'valle-fnb-connect', 'valle-park-website-booking', 'valle-wave', 'valle-connect'].map((s) => all.find((p) => p.slug === s)).filter(Boolean)
  });
}));

app.get('/card', (req, res) => {
  res.set('X-Robots-Tag', 'noindex');
  res.render('card', { title: 'Services and prices on one page' });
});

app.get('/llms.txt', wrap(async (req, res) => {
  const p = content.profile();
  const o = content.offers();
  const all = await db.listProjects();
  const top = all.filter((x) => !x.parent && x.category !== 'earlier');
  const out = [
    `# ${p.shortName}, freelance software engineer in Mauritius`,
    '',
    `> ${p.name} is a freelance software engineer based in Surinam, Mauritius. He builds websites, online booking, point of sale, restaurant, garage, fuel, tyre and fleet management systems, staff tools, mobile apps and WhatsApp or AI assistants, and does security checks, networks and CCTV, for businesses of any size. Prices are fixed in writing. Contact: WhatsApp or phone ${p.phone}, ${SITE_URL}/contact.`,
    '',
    'Languages: English, French, Mauritian Creole, Arabic. Area served: all of Mauritius and Rodrigues, remote work abroad.',
    '',
    '## Starting prices (Mauritian rupees)',
    ...o.prices.map((x) => `- ${x.name}: from ${money(x.from)}${x.unit === 'one off' ? '' : ' ' + x.unit}. ${x.line}`),
    '',
    '## Packages',
    ...o.packages.map((k) => `- ${k.name}: from ${money(k.from)}, ${k.time}. ${k.who}`),
    '',
    '## Key pages',
    `- [Pricing](${SITE_URL}/pricing): packages and the full price list`,
    `- [Services](${SITE_URL}/services): every service in detail`,
    `- [How I work](${SITE_URL}/how-i-work): first call, proposal, deposit, weekly versions, training, support`,
    `- [Questions](${SITE_URL}/faq): cost, timing, payment, ownership, support`,
    `- [Work](${SITE_URL}/work): ${all.filter((x) => x.category !== 'earlier').length} projects with screenshots`,
    `- [Contact](${SITE_URL}/contact): enquiry form with file upload`,
    `- [En français](${SITE_URL}/fr)`,
    '',
    '## Services by need',
    ...o.landings.map((l) => `- [${l.title}](${SITE_URL}/for/${l.slug}): ${l.answer}`),
    '',
    '## Projects',
    ...top.map((x) => `- [${x.short}](${SITE_URL}/work/${x.slug}): ${x.oneLine}`),
    '',
    '## Questions and answers',
    ...o.faq.flatMap((f) => [`### ${f.q}`, f.a, ''])
  ];
  res.type('text/plain; charset=utf-8').send(out.join('\n'));
}));


app.get('/robots.txt', (req, res) => {
  const bots = ['GPTBot', 'OAI-SearchBot', 'ChatGPT-User', 'ClaudeBot', 'Claude-User', 'Claude-SearchBot', 'PerplexityBot', 'Perplexity-User', 'Google-Extended', 'Applebot-Extended', 'Bingbot', 'Googlebot'];
  res.type('text/plain').send(
    `User-agent: *\nAllow: /\nDisallow: /desk\nDisallow: /search\nDisallow: /card\n\n` +
      bots.map((b) => `User-agent: ${b}\nAllow: /\nDisallow: /desk\n`).join('\n') +
      `\nSitemap: ${SITE_URL}/sitemap.xml\n`
  );
});

app.get('/sitemap.xml', wrap(async (req, res) => {
  const projects = await db.listProjects();
  const o = content.offers();
  const today = new Date().toISOString().slice(0, 10);
  const urls = [
    ['/', '1.0'], ['/pricing', '0.9'], ['/services', '0.9'], ['/how-i-work', '0.8'], ['/faq', '0.8'], ['/work', '0.8'], ['/contact', '0.8'], ['/fr', '0.8'], ['/about', '0.6'], ['/archive', '0.3'],
    ...o.landings.map((l) => ['/for/' + l.slug, '0.9']),
    ...projects.map((p) => [`/work/${p.slug}`, p.category === 'earlier' ? '0.2' : p.parent ? '0.5' : '0.7'])
  ];
  res.type('application/xml').send(
    `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n` +
      urls.map(([u, pr]) => `  <url><loc>${SITE_URL}${u}</loc><lastmod>${today}</lastmod><priority>${pr}</priority></url>`).join('\n') +
      '\n</urlset>\n'
  );
}));

/* ---------- pages ---------- */

app.get('/', track, wrap(async (req, res) => {
  const projects = (await db.listProjects()).filter((p) => p.category !== 'earlier');
  res.render('home', {
    featured: projects.filter((p) => p.featured),
    showcase: content.offers().showcase.map((x) => ({ label: x.label, p: projects.find((p) => p.slug === x.slug) })).filter((x) => x.p),
    groups: groupByCategory(projects),
    total: projects.length,
    bySlug: Object.fromEntries(projects.map((p) => [p.slug, p])),
    archiveCount: content.archive().repos.length
  });
}));

app.get('/work', track, wrap(async (req, res) => {
  const category = content.category(req.query.type) ? req.query.type : null;
  const everything = await db.listProjects();
  const all = category === 'earlier' ? everything : everything.filter((p) => p.category !== 'earlier');
  const sectors = [...new Set(all.flatMap((p) => p.sectors || []))].sort();
  const sector = sectors.includes(req.query.sector) ? req.query.sector : null;
  let projects = (await db.listProjects({ category, sector })).filter((p) => category === 'earlier' || p.category !== 'earlier');
  const allServices = content.services().groups.flatMap((g) => g.items);
  const service = allServices.find((x) => x.key === req.query.service) || null;
  if (service) {
    const want = new Set(service.seen || []);
    projects = all.filter((p) => want.has(p.slug) || want.has(p.parent));
  }
  res.render('work', {
    allServices,
    service,
    title: 'Work register',
    description: 'Every project, with what was built, how it flows and which businesses it suits.',
    groups: groupByCategory(projects),
    count: projects.length,
    total: all.length,
    sectors,
    active: service ? { category: null, sector: null } : { category, sector }
  });
}));

app.get('/work/:slug', track, wrap(async (req, res, next) => {
  const project = await db.getProject(req.params.slug);
  if (!project) return next();
  const all = await db.listProjects();
  const i = all.findIndex((p) => p.slug === project.slug);
  res.render('case', {
    title: project.title,
    description: project.summary,
    p: project,
    cat: content.category(project.category),
    jsonld: graph(
      {
        '@type': 'CreativeWork',
        name: project.title,
        headline: project.short,
        description: project.summary,
        url: SITE_URL + '/work/' + project.slug,
        creator: { '@id': SITE_URL + '/#person' },
        dateCreated: String(project.year),
        keywords: (project.stack || []).concat(project.sectors || []).join(', '),
        image: (project.shots || []).slice(0, 3).map((x) => SITE_URL + '/img/shots/' + x.file)
      },
      crumbLd([['Home', '/'], ['Work', '/work'], [project.short, '/work/' + project.slug]])
    ),
    parent: project.parent ? all.find((x) => x.slug === project.parent) || null : null,
    modules: (project.modules || []).map((m) => all.find((x) => x.slug === m)).filter(Boolean),
    prev: i > 0 ? all[i - 1] : null,
    next: i >= 0 && i < all.length - 1 ? all[i + 1] : null
  });
}));

/* ---------- search ---------- */

app.get('/search', track, wrap(async (req, res) => {
  const q = String(req.query.q || '').replace(/\s+/g, ' ').trim().slice(0, 80);
  const terms = q.toLowerCase().split(' ').filter((t) => t.length > 1);
  const hit = (text) => { const hay = String(text || '').toLowerCase(); return terms.reduce((n, t) => n + (hay.includes(t) ? 1 : 0), 0); };
  const rank = (list, strong, weak) => list.map((x) => ({ x, n: hit(strong(x)) * 3 + hit(weak(x)) })).filter((r) => r.n > 0).sort((a, b) => b.n - a.n).map((r) => r.x);
  const sv = content.services();
  const found = { projects: [], services: [], industries: [] };
  if (terms.length) {
    found.projects = rank(await db.listProjects(), (p) => p.title + ' ' + p.short, (p) => [p.oneLine, p.summary, (p.sectors || []).join(' '), (p.suitedFor || []).join(' '), (p.stack || []).join(' ')].join(' ')).slice(0, 24);
    found.services = rank(sv.groups.flatMap((g) => g.items), (i) => i.title, (i) => i.line + ' ' + i.points.map((x) => x.t + ' ' + x.d).join(' '));
    found.industries = rank(sv.industries, (i) => i.name, (i) => i.need + ' ' + i.offers.join(' '));
    db.saveChat({ session: 'search', question: q, answer: `${found.projects.length} projects, ${found.services.length} services, ${found.industries.length} business types`, mode: 'search', page: '/search' });
  }
  res.set('X-Robots-Tag', 'noindex');
  res.render('search', { title: q ? `Search: ${q}` : 'Search', description: 'Search the services and projects on this site.', q, found, any: found.projects.length + found.services.length + found.industries.length > 0 });
}));

app.get('/services', track, wrap(async (req, res) => {
  const projects = await db.listProjects();
  res.render('services', {
    title: 'Services',
    description: 'Websites, mobile apps, point of sale, payment gateways, reconciliation, e-invoicing, ERP integration, data migration, AI, WhatsApp automation, IoT, cyber security, networks, CCTV, laptop repair and training in Mauritius.',
    bySlug: Object.fromEntries(projects.map((p) => [p.slug, p]))
  });
}));

app.get('/about', track, (req, res) => {
  res.render('about', {
    title: 'About',
    description: 'Background, experience, education and certifications of Abdurrahman Noor-Ul-Haqq Gurib.'
  });
});

app.get('/archive', track, wrap(async (req, res) => {
  const earlier = (await db.listProjects()).filter((p) => p.category === 'earlier');
  res.render('archive', {
    earlier,
    title: 'Repository archive',
    description: 'Earlier work, assignments and competitions, and the full list of repositories behind the work on this site.',
    archive: content.archive()
  });
}));

app.get('/contact', track, wrap(async (req, res) => {
  const projects = await db.listProjects();
  res.render('contact', {
    title: 'Start a conversation',
    description: 'Tell me about your business and what you need built.',
    projects,
    form: {
      project_slug: typeof req.query.about === 'string' ? req.query.about : '',
      message: typeof req.query.looking === 'string' && req.query.looking.trim() ? (req.query.est === '1' ? `I would like a quote for: ${req.query.looking.trim().slice(0, 600)}. ` : `I was looking for "${req.query.looking.trim().slice(0, 120)}" on your site and could not find it. `) : ''
    },
    errors: {},
    sent: req.query.sent === '1',
    dbReady: db.status().ready,
    stamp: Date.now()
  });
}));

/* ---------- site assistant ---------- */

const chatLimit = rateLimit({ windowMs: 10 * 60 * 1000, limit: 24, standardHeaders: true, legacyHeaders: false, message: { reply: 'That is a lot of questions in a short time. Please write to Abdurrahman directly on WhatsApp or by email.' } });

app.post('/api/chat', chatLimit, express.json({ limit: '12kb' }), wrap(async (req, res) => {
  res.set('Cache-Control', 'no-store');
  const history = chat.parse(req.body);
  if (!history) return res.status(400).json({ reply: 'Please type a question.' });
  const answer = await chat.ask(history);
  const session = /^[a-z0-9]{8,40}$/.test(String(req.body.session || '')) ? req.body.session : 'unknown';
  const page = typeof req.body.page === 'string' && req.body.page.startsWith('/') ? req.body.page : '';
  db.saveChat({ session, question: history[history.length - 1].content, answer: answer.reply, mode: answer.mode, page });
  res.json(answer);
}));

const enquiryLimit = rateLimit({ windowMs: 60 * 60 * 1000, limit: 6, standardHeaders: true, legacyHeaders: false });

/* Attachments: a few documents or pictures, checked by type and by their first bytes, kept in the database. */
const FILE_TYPES = {
  jpg: ['image/jpeg', [0xff, 0xd8, 0xff]], jpeg: ['image/jpeg', [0xff, 0xd8, 0xff]],
  png: ['image/png', [0x89, 0x50, 0x4e, 0x47]], webp: ['image/webp', [0x52, 0x49, 0x46, 0x46]],
  pdf: ['application/pdf', [0x25, 0x50, 0x44, 0x46]],
  docx: ['application/vnd.openxmlformats-officedocument.wordprocessingml.document', [0x50, 0x4b]],
  xlsx: ['application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', [0x50, 0x4b]],
  pptx: ['application/vnd.openxmlformats-officedocument.presentationml.presentation', [0x50, 0x4b]]
};
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024, files: 4, fields: 20, fieldSize: 20 * 1024 } }).array('files', 4);
const takeFiles = (req, res, next) => upload(req, res, (err) => {
  if (err) { req.uploadError = err.code === 'LIMIT_FILE_SIZE' ? 'One of the files is larger than 5 MB.' : 'Up to 4 files can be attached.'; req.files = []; req.body = req.body || {}; }
  next();
});
function checkFiles(files) {
  const out = [];
  for (const f of files || []) {
    const name = Buffer.from(f.originalname, 'latin1').toString('utf8').replace(/[^\w .()-]/g, '_').slice(-120);
    const type = FILE_TYPES[(name.split('.').pop() || '').toLowerCase()];
    if (!type || !type[1].every((b, i) => f.buffer[i] === b)) return { error: 'Attachments can be pictures (JPG, PNG, WebP), PDF, Word, Excel or PowerPoint files.' };
    out.push({ name, mime: type[0], size: f.size, data: f.buffer });
  }
  return { files: out };
}

app.post('/contact', enquiryLimit, takeFiles, wrap(async (req, res) => {
  const b = req.body || {};
  const clean = (v, max) => String(v || '').replace(/\s+/g, ' ').trim().slice(0, max);
  const form = {
    name: clean(b.name, 120),
    email: clean(b.email, 160),
    company: clean(b.company, 160),
    phone: clean(b.phone, 40),
    business_type: clean(b.business_type, 80),
    need: clean(b.need, 80),
    message: String(b.message || '').trim().slice(0, 4000),
    project_slug: clean(b.project_slug, 80)
  };

  // Quiet drop for automated posts: hidden field filled, or sent within two seconds.
  const tooFast = Date.now() - Number(b.stamp || 0) < 2000;
  if (b.website || tooFast) return res.redirect(303, '/contact?sent=1');

  const errors = {};
  if (form.name.length < 2) errors.name = 'Please give your name.';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(form.email)) errors.email = 'Please give an email address I can reply to.';
  if (form.message.length < 15) errors.message = 'A few lines about what you need will help me reply properly.';

  const checked = checkFiles(req.files);
  if (req.uploadError || checked.error) errors.files = req.uploadError || checked.error;

  const projects = await db.listProjects();
  if (form.project_slug && !projects.some((p) => p.slug === form.project_slug)) form.project_slug = '';

  if (!Object.keys(errors).length) {
    try {
      const saved = await db.saveEnquiry(form);
      await db.saveFiles(saved.id, checked.files).catch((err) => console.error('files not saved:', err.message));
      return res.redirect(303, '/contact?sent=1');
    } catch (err) {
      errors.form = 'Your message could not be saved just now. Please email or WhatsApp me directly using the details on this page.';
    }
  }

  res.status(422).render('contact', {
    title: 'Start a conversation',
    description: null,
    projects,
    form,
    errors,
    sent: false,
    dbReady: db.status().ready,
    stamp: Date.now()
  });
}));

/* ---------- QR codes and contact card ---------- */

const qrOptions = { type: 'svg', margin: 1, errorCorrectionLevel: 'M', color: { dark: '#16181d', light: '#0000' } };

async function sendQr(res, text) {
  const svg = await QRCode.toString(text, qrOptions);
  res.set('Cache-Control', 'public, max-age=86400').type('image/svg+xml').send(svg);
}

app.get('/qr.svg', wrap((req, res) => sendQr(res, SITE_URL + '/')));

app.get('/qr/card.svg', wrap((req, res) => sendQr(res, SITE_URL + '/contact.vcf')));

app.get('/qr/:slug.svg', wrap(async (req, res, next) => {
  const project = await db.getProject(req.params.slug);
  if (!project) return next();
  return sendQr(res, `${SITE_URL}/work/${project.slug}`);
}));

app.get('/qr.png', wrap(async (req, res) => {
  const png = await QRCode.toBuffer(SITE_URL + '/', { width: 1024, margin: 2, errorCorrectionLevel: 'M', color: { dark: '#16181d', light: '#ffffff' } });
  res.set('Cache-Control', 'public, max-age=86400').type('image/png').send(png);
}));

app.get('/contact.vcf', (req, res) => {
  const p = content.profile();
  const lines = [
    'BEGIN:VCARD',
    'VERSION:3.0',
    `N:${p.vcard.family};${p.vcard.given};;;`,
    `FN:${p.name}`,
    `TITLE:${p.role}`,
    `TEL;TYPE=CELL:${p.phone.replace(/\s/g, '')}`,
    `EMAIL;TYPE=INTERNET:${p.email}`,
    `ADR;TYPE=WORK:;;${p.vcard.locality};;;;${p.vcard.country}`,
    `URL:${SITE_URL}`,
    `NOTE:Software engineer. Portfolio: ${SITE_URL}`,
    'END:VCARD'
  ];
  res.set('Content-Disposition', 'attachment; filename="abdurrahman-gurib.vcf"').type('text/vcard').send(lines.join('\r\n'));
});

/* ---------- private view of enquiries ---------- */

function adminOnly(req, res, next) {
  if (!ADMIN_PASSWORD) return res.status(404).render('404', { title: 'Not found' });
  const header = req.get('authorization') || '';
  const [user, pass] = Buffer.from(header.replace(/^Basic\s+/i, ''), 'base64').toString().split(/:(.*)/s);
  const same = (a, b) => {
    const x = crypto.createHash('sha256').update(String(a || '')).digest();
    const y = crypto.createHash('sha256').update(String(b || '')).digest();
    return crypto.timingSafeEqual(x, y);
  };
  if (same(user, ADMIN_USER) && same(pass, ADMIN_PASSWORD)) return next();
  res.set('WWW-Authenticate', 'Basic realm="Enquiries", charset="UTF-8"').status(401).send('Sign in required.');
}

const adminLimit = rateLimit({ windowMs: 15 * 60 * 1000, limit: 60 });

app.get('/desk', adminLimit, adminOnly, wrap(async (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.render('desk', {
    title: 'Enquiries',
    enquiries: (await db.listEnquiries()).map((e) => Object.assign(e, { hint: chat.suggest([e.need, e.business_type, e.message].filter(Boolean).join(' ')) })),
    chats: (await db.listChats()).map((c) => Object.assign(c, { hint: chat.suggest(c.question) })),
    visits: await db.visitSummary(),
    dbStatus: db.status()
  });
}));

app.get('/desk/files/:id', adminLimit, adminOnly, wrap(async (req, res, next) => {
  const f = await db.getFile(Number(req.params.id) || 0);
  if (!f) return next();
  res.set({ 'Content-Type': f.mime, 'Content-Disposition': `attachment; filename="${f.name.replace(/"/g, '')}"`, 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'no-store' });
  res.send(f.data);
}));

app.post('/desk/enquiries/:id', adminLimit, adminOnly, wrap(async (req, res) => {
  await db.setHandled(Number(req.params.id), req.body.handled === '1');
  res.redirect(303, '/desk');
}));

/* ---------- plumbing ---------- */

app.get('/healthz', (req, res) => {
  const s = db.status();
  res.json({ ok: true, database: s.ready ? 'connected' : 'fallback', projects: content.projects().length });
});

app.use((req, res) => {
  res.status(404).render('404', { title: 'Not found' });
});

app.use((err, req, res, next) => {
  console.error(err);
  if (res.headersSent) return next(err);
  res.status(500).render('404', { title: 'Something went wrong', failed: true });
});

db.init().finally(() => {
  app.listen(PORT, () => {
    const s = db.status();
    console.log(`Portfolio listening on ${PORT} (${SITE_URL}); database: ${s.ready ? 'connected' : 'fallback, ' + s.error}`);
  });
  // If the database was not reachable at boot, keep trying quietly.
  setInterval(() => {
    if (!db.status().ready && db.status().configured) db.init();
  }, 5 * 60 * 1000).unref();
});
