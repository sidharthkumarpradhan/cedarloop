# CedarLoop

**Lease renewals and income recertifications for affordable housing, without the chase.**

CedarLoop is a compliance tracker for a fictional 24-unit affordable housing property, Cedar Loop Apartments. It watches lease end dates and recertification documents, drafts reminders on time, and gives each resident a private page showing exactly what is still needed. Claude helps draft follow-ups, but staff approve every message, and nothing about eligibility is ever decided by software.

Capstone project by Sidharth Pradhan.

> All residents, units and figures in this project are fictional sample data.

## Try it

Open the live site and choose **Sign in as Compliance Manager** or sign in as one of the five residents. No password is needed. Each visitor gets their own copy of the sample data, stored only in their browser, and **Reset demo data** restores it at any time.

## What it does

| Area | What staff and residents get |
|---|---|
| **Dashboard** | Every unit with lease end date, days left, recertification due date, document progress, file status and color-coded flags. Search, filters and "files need attention" counts. |
| **Renewal Tracker** | A fixed rule turns each lease end date into a reminder: 90-Day (61–90 days), 60-Day (31–60), 30-Day (30 or less). Each reminder creates exactly one draft notice. A lease within 30 days that is still Not Started or Notice Sent is flagged **No Response**. |
| **Recertification Checklist** | Three documents per unit. File status follows fixed rules: **Missing Documents** if any document is Requested, **Waiting on Staff** if any is Submitted by Resident, **Ready for Staff Review** when all are Received. Only the Compliance Manager can approve a file, and nothing is approved automatically. **Overdue** and **Over Income Limit – Staff to review** flags are shown for staff, never decided. |
| **AI Follow-Up** | Claude drafts a short reminder for any unit with missing documents, and drafts replies to pasted resident questions. If a question is about eligibility, income or whether the resident can stay, Claude answers only "Needs Staff Review" and no reply is created. Every draft waits for staff to edit and approve. |
| **Resident page** | A friendly checklist: lease end date, recertification due date, their own documents with a **Mark as Submitted** button, and only the notices staff have approved. |

## How it is built

```
public/
  index.html    the whole app: HTML, CSS and JavaScript in one file, no build step
  runtime.js    the demo runtime: local data store, demo sign-in, privacy rules, Claude client
api/
  claude.js     Vercel serverless function that relays requests to Claude through the Vercel AI Gateway
tests/          automated tests (Playwright + axe-core)
vercel.json     security headers and function settings
```

The app talks to three services through one small interface, `claude.use(name)`:

* **`db`**: a document store (collections of JSON documents with live updates)
* **`user`**: who is signed in and whether they are staff
* **`sample`**: Claude

CedarLoop was first built as a claude.ai artifact, where the platform provides those services, with claude.ai sign-in and a shared database. For this public website, `runtime.js` provides the same three services, so the app code is identical in both places.

### Privacy model

The same rules apply in both versions, and they are enforced in the data layer, not just hidden on screen:

* **Staff** (Compliance Manager) can read and change all records.
* **A resident** can read and write only their own resident record. That record holds their unit, lease end date, recertification due date, document names and statuses, and approved notices. It never holds income, income limits, drafts, staff notes or anything about other units.
* A resident can only change a document from **Requested** to **Submitted by Resident**. Staff decide everything else.

### Claude safeguards

* The follow-up and resident-question prompts are fixed in the app, and Claude receives only the resident's first name, the unit, the documents still marked Requested, and the due date. Income is never sent.
* A reply of "Needs Staff Review", however it is formatted, is saved for staff with the note "Eligibility question: staff must decide." No reply is created.
* If a draft mentions income, eligibility or qualifying anyway, CedarLoop holds it as **Needs Staff Review** instead of a draft.
* A Needs Staff Review notice can only be approved after staff write their own message.
* The server function adds its own system prompt repeating these rules. It accepts same-origin POST requests only, limits message size and answer length, rate-limits each visitor, and never exposes upstream error details.

## Run it locally

```bash
npx serve public          # or any static file server
```

Open the printed address. The AI features need the `/api/claude` function, so use `vercel dev` to run them locally.

## Tests

```bash
cd tests
npm install
npx playwright install chromium
npm test
```

| Test file | What it checks |
|---|---|
| `api.test.js` | 14 unit tests for the Claude function: validation, same-origin check, rate limit, both Claude connections, error handling, no client-supplied system prompts |
| `suite.js` | 82 functional tests: every rule above, reminder cut-offs day by day, no duplicate notices across tabs, approvals, AI flows including Claude errors, privacy, sign-in states, XSS escaping, empty database |
| `standalone.js` | 28 end-to-end tests of the public demo: demo sign-in, data seeded relative to today, privacy rules on the real runtime, AI endpoint, reset, live updates across tabs |
| `a11y.js` | axe-core WCAG 2.1 A/AA audit of every page in light and dark themes |
| `resp.js` | No sideways scrolling on phone, tablet, laptop and wide screens |

## Deploy on Vercel

1. Import this repository in Vercel. No framework preset or build command is needed: `public/` is served as static files, and `api/claude.js` becomes a serverless function.
2. Connect Claude, in either of two ways (set them in **Project Settings → Environment Variables**, never in code):
   * **Anthropic API key:** set `ANTHROPIC_API_KEY`. Optional `ANTHROPIC_MODEL` (default `claude-sonnet-4-5`).
   * **Vercel AI Gateway:** leave `ANTHROPIC_API_KEY` unset. On Vercel the function signs in with the project's OIDC token automatically. Claude models on the AI Gateway need AI Gateway credit on the Vercel team. Optional `CEDARLOOP_MODEL` (default `anthropic/claude-sonnet-5`) and `AI_GATEWAY_API_KEY`.
3. Redeploy after changing environment variables. Every push to `master` deploys to production.

## Limits and next steps

This public site is a **demo**: sign-in is one click, and data lives in each visitor's browser. Using it for a real property would need:

* real accounts and a shared database with the same privacy rules, for example Supabase Auth with row-level security;
* screens for staff to add and edit units, residents, leases and documents;
* secure document upload for residents;
* an audit trail recording which staff member approved or changed each record;
* a legal and privacy review before storing real residents' income data.
