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
        scriptSrc: ["'self'"],
        fontSrc: ["'self'"],
        frameAncestors: ["'none'"],
        formAction: ["'self'"]
      }
    },
    crossOriginEmbedderPolicy: false
  })
);
app.use(compression());
app.use(express.urlencoded({ extended: false, limit: '20kb' }));

const week = 7 * 24 * 3600 * 1000;
app.use(express.static(path.join(__dirname, 'public'), { maxAge: week }));
app.use('/fonts/archivo', express.static(path.join(__dirname, 'node_modules/@fontsource-variable/archivo/files'), { maxAge: week * 8, immutable: true }));
app.use('/fonts/plex-mono', express.static(path.join(__dirname, 'node_modules/@fontsource/ibm-plex-mono/files'), { maxAge: week * 8, immutable: true }));

/* ---------- helpers shared with the views ---------- */

app.use((req, res, next) => {
  res.locals.site = SITE_URL;
  res.locals.profile = content.profile();
  res.locals.categories = content.categories();
  res.locals.services = content.services();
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

/* ---------- pages ---------- */

app.get('/', track, wrap(async (req, res) => {
  const projects = await db.listProjects();
  res.render('home', {
    featured: projects.filter((p) => p.featured),
    groups: groupByCategory(projects),
    total: projects.length,
    bySlug: Object.fromEntries(projects.map((p) => [p.slug, p])),
    archiveCount: content.archive().repos.length
  });
}));

app.get('/work', track, wrap(async (req, res) => {
  const category = content.category(req.query.type) ? req.query.type : null;
  const all = await db.listProjects();
  const sectors = [...new Set(all.flatMap((p) => p.sectors || []))].sort();
  const sector = sectors.includes(req.query.sector) ? req.query.sector : null;
  const projects = await db.listProjects({ category, sector });
  res.render('work', {
    title: 'Work register',
    description: 'Every project, with what was built, how it flows and which businesses it suits.',
    groups: groupByCategory(projects),
    count: projects.length,
    total: all.length,
    sectors,
    active: { category, sector }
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
    parent: project.parent ? all.find((x) => x.slug === project.parent) || null : null,
    modules: (project.modules || []).map((m) => all.find((x) => x.slug === m)).filter(Boolean),
    prev: i > 0 ? all[i - 1] : null,
    next: i >= 0 && i < all.length - 1 ? all[i + 1] : null
  });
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

app.get('/archive', track, (req, res) => {
  res.render('archive', {
    title: 'Repository archive',
    description: 'The full list of repositories behind the work on this site.',
    archive: content.archive()
  });
});

app.get('/contact', track, wrap(async (req, res) => {
  const projects = await db.listProjects();
  res.render('contact', {
    title: 'Start a conversation',
    description: 'Tell me about your business and what you need built.',
    projects,
    form: { project_slug: typeof req.query.about === 'string' ? req.query.about : '' },
    errors: {},
    sent: req.query.sent === '1',
    dbReady: db.status().ready,
    stamp: Date.now()
  });
}));

const enquiryLimit = rateLimit({ windowMs: 60 * 60 * 1000, limit: 6, standardHeaders: true, legacyHeaders: false });

app.post('/contact', enquiryLimit, wrap(async (req, res) => {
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

  const projects = await db.listProjects();
  if (form.project_slug && !projects.some((p) => p.slug === form.project_slug)) form.project_slug = '';

  if (!Object.keys(errors).length) {
    try {
      await db.saveEnquiry(form);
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
    enquiries: await db.listEnquiries(),
    visits: await db.visitSummary(),
    dbStatus: db.status()
  });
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

app.get('/robots.txt', (req, res) => {
  res.type('text/plain').send(`User-agent: *\nDisallow: /desk\nSitemap: ${SITE_URL}/sitemap.xml\n`);
});

app.get('/sitemap.xml', wrap(async (req, res) => {
  const projects = await db.listProjects();
  const urls = ['/', '/services', '/work', '/about', '/archive', '/contact', ...projects.map((p) => `/work/${p.slug}`)];
  res.type('application/xml').send(
    `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n` +
      urls.map((u) => `  <url><loc>${SITE_URL}${u}</loc></url>`).join('\n') +
      '\n</urlset>\n'
  );
}));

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
