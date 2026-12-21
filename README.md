# Abdurrahman Gurib: work register

The portfolio of Abdurrahman Noor-Ul-Haqq Gurib, software engineer in Surinam, Mauritius.

It is laid out as a work register, the kind of ruled ledger a bank keeps. Every project is an entry with a reference, and every entry answers the same questions a client asks:

- What did the business need?
- What was built?
- How does it flow, screen by screen?
- Which kinds of business would it suit?
- Is it live, and can I open it?

## What is in it

| Page | What it does |
| --- | --- |
| `/` | Introduction, contact card with QR code, selected work, how an engagement runs, work by line of business, the full register |
| `/work` | Every entry, filtered by type of work and by line of business |
| `/work/:slug` | One case study: brief, what was built, the flow with screenshots, quality and upkeep, who it suits, its own QR code |
| `/about` | Experience, education, certifications and recognition |
| `/archive` | Every repository behind the work, public and private |
| `/contact` | Enquiry form saved to PostgreSQL, plus a QR code that saves the contact card |
| `/desk` | Private list of enquiries and page views, behind a password |
| `/qr.svg`, `/qr.png`, `/qr/:slug.svg` | QR codes generated on the server |
| `/contact.vcf` | Contact card |

Printing a case study gives a clean PDF that can be sent to a client.

## How it is built

- Node.js 22 and Express 5, pages rendered on the server with EJS. No client-side JavaScript.
- PostgreSQL holds the projects as JSONB, the enquiries and a simple count of page views. The schema is created on start.
- The files in `data/` are the source for the projects. They are loaded into the database on each start, and they are also the fallback: if the database cannot be reached the site still renders from the files and only the enquiry form is paused.
- QR codes come from the `qrcode` package, so they always point at the address the site is served from.
- Fonts are served from the site itself. Nothing is loaded from a third party, and the content security policy allows only the site's own files.
- Enquiries are rate limited, checked on the server and protected by a hidden field and a timing check against automated posts.

```
server.js            routes
src/db.js            PostgreSQL: schema, seed, queries, fallback
src/content.js       reads the files in data/
data/profile.json    who I am, experience, how I work
data/projects.json   the case studies
data/archive.json    the repository list
views/               EJS templates
public/              stylesheet, screenshots, CV
render.yaml          Render Blueprint: web service and database
```

## Run it locally

```bash
npm install
cp .env.example .env      # set DATABASE_URL, or leave it out to run from the files
npm start                 # http://localhost:3000
npm run check             # checks the content files
```

## Environment

| Variable | Purpose |
| --- | --- |
| `DATABASE_URL` | PostgreSQL connection string |
| `DB_SCHEMA` | Schema the tables live in, default `portfolio` |
| `SITE_URL` | Public address, used for QR codes and links. On Render the service address is used when this is not set |
| `ADMIN_USER`, `ADMIN_PASSWORD` | Sign-in for `/desk`. With no password set, `/desk` does not exist |

## Deployment

`render.yaml` describes one web service and one PostgreSQL database on Render. Pushing to `main` redeploys.

## A note on what is shown

Systems built for an employer or a client are described here, but their code is private and their operating data is never shown. Screenshots come from public sites, from demonstration data, or from my own projects.

## Contact

abdurrahmangurib@gmail.com

## Site assistant, search and back office

The "Ask about my work" assistant answers from the content of this site. Set `OPENAI_API_KEY` (and optionally `OPENAI_MODEL`) in the environment to have the OpenAI API write the answers; without it the assistant answers from a keyword match. Every question, every search and every enquiry (with up to four attached files) is kept in PostgreSQL and listed at `/desk`, with the service and projects each one points to.

## Prices, packages and search pages

`data/offers.json` holds the starting prices, the three packages, the steps of a project, the questions and answers, the French page and the service pages under `/for/...`. Change a number there and the pricing page, project pages, assistant, `llms.txt` and the structured data for search engines all follow. The one-page PDF at `public/files/Abdurrahman-Gurib-Services.pdf` is a print of `/card`.
