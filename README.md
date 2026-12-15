<picture>
  <source media="(prefers-color-scheme: dark)" srcset="https://www.unicis.tech/images/unicis-platform-logo-horizonatal.svg">
  <source media="(prefers-color-scheme: light)" srcset="https://www.unicis.tech/images/unicis-platform-logo-horizonatal.svg">
  <img alt="Unicis Platform Community Banner" src="https://www.unicis.tech/images/unicis-platform-logo-horizonatal.svg">
</picture>

# Unicis Platform — Open-Source GRC, Without the Auditor Markup

**The open-source alternative to Vanta and Drata.** Self-host it or run it as SaaS from the same Apache 2.0 codebase, with no vendor lock-in. Built for CISOs, DPOs, and compliance teams working with ISO 27001, GDPR, NIS2, SOC 2, and more, including the EU's NIS2 implementing regulation, CyFun, and ISO/IEC 42001. It also covers privacy records, risk, incidents, policies, awareness training, and a public trust page in one tool.

### ⭐ If this is useful to you, star the repo — it's the main signal that tells us to keep building.

[![GitHub stars](https://img.shields.io/github/stars/UnicisTech/unicis-platform-ce?style=social)](https://github.com/UnicisTech/unicis-platform-ce/stargazers)
[![GitHub forks](https://img.shields.io/github/forks/UnicisTech/unicis-platform-ce?style=social)](https://github.com/UnicisTech/unicis-platform-ce/fork)
![Mastodon Follow](https://img.shields.io/mastodon/follow/110267135494682486?domain=mastodon.xyz)
[![X Follow](https://img.shields.io/twitter/follow/UnicisTech)](https://twitter.com/UnicisTech)
[![Discord](https://img.shields.io/discord/1110270854824214589)](https://discord.com/invite/8TwyeD97HD)
[![License](https://img.shields.io/badge/license-Apache%202.0-blue)](https://github.com/UnicisTech/unicis-platform-ce/blob/main/LICENSE)
[![Last commit](https://img.shields.io/github/last-commit/UnicisTech/unicis-platform-ce)](https://github.com/UnicisTech/unicis-platform-ce/commits)
[![Good first issues](https://img.shields.io/github/issues/UnicisTech/unicis-platform-ce/good%20first%20issue)](https://github.com/UnicisTech/unicis-platform-ce/issues?q=is%3Aissue+is%3Aopen+label%3A%22good+first+issue%22)
<a href="https://hosted.weblate.org/engage/unicis-platform/"><img src="https://hosted.weblate.org/widget/unicis-platform/svg-badge.svg" alt="Translation status"></a>

**[🚀 Try the live demo](https://platform.unicis.tech/?mtm_campaign=GitHub)** · **[📖 Docs](https://www.unicis.tech/docs/platform/introduction?mtm_campaign=GitHub)** · **[💬 Discord](https://discord.com/invite/8TwyeD97HD)**

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="public/readme-hero-template.png">
    <source media="(prefers-color-scheme: light)" srcset="public/readme-hero-template.png">
    <img src="public/readme-hero-template.png"
         alt="Unicis Platform dashboard showing task management, cybersecurity controls, privacy modules, and compliance frameworks — all in one unified interface"
         width="100%">
  </picture>
</p>

## Why Unicis?

- **No vendor lock-in.** Apache 2.0 licensed. Fork it, self-host it, modify it.
- **One tool for the whole program.** Cybersecurity controls, risk, incidents, policies, privacy (RoPA, TIA, PIA), awareness training, endpoint assets, and a public Compliance Portal share one task and evidence model.
- **AI-native.** Ships with an [MCP server](src/mcp-server) so you can run GRC workflows from Claude, Cursor, or any MCP-compatible assistant.
- **15 framework editions mapped** and cross-referenced, with SoA export (HTML/PDF/Excel). Frameworks are available by plan; see [Plans and licensing](#-plans-and-licensing).
- **Self-host or SaaS**, same codebase and same licensing model.
- **7-language UI** (EN, FR, DE, ES, IT, JA, PT-BR).

### How we compare

Unicis is aimed at teams that would otherwise buy a compliance-automation subscription but want to own their data and their deployment. Competitor details change often; verify against each vendor's current documentation before deciding.

|                                | Unicis CE                                      | Vanta / Drata                    | CISO Assistant                        |
| ------------------------------ | ---------------------------------------------- | -------------------------------- | ------------------------------------- |
| Source and license             | Open source, Apache 2.0                        | Proprietary                      | Open source community edition, AGPLv3 |
| Self-hosting                   | ✅ Docker, your own database                   | — (hosted SaaS)                  | ✅                                    |
| Pricing                        | Free Community plan; paid plans by license key | Quote-based subscription         | Free community edition; paid Pro tier |
| MCP / AI-assistant access      | ✅ Open-source MCP server in this repo         | Vendor-hosted MCP servers        | ✅ MCP server                         |
| Framework catalog              | 15 editions, deeply cross-mapped               | Large vendor-maintained catalogs | 200+ frameworks                       |
| Statement of Applicability     | ✅ HTML/PDF/Excel export and import            | Varies by product                | See its documentation                 |
| Privacy records (RoPA/TIA/PIA) | ✅ built in                                    | Varies by product                | See its documentation                 |

If you need the widest possible framework catalog, CISO Assistant is the stronger choice today. Unicis focuses on a connected workflow: controls, risks, incidents, policies, privacy records, and a public trust page that share the same data.

### Quickstart

```bash
git clone https://github.com/UnicisTech/unicis-platform-ce.git
cd unicis-platform-ce
cp .env.example .env
docker-compose up -d
npm install && npx prisma db push && npm run dev
```

Full setup guide → [Getting Started](#-getting-started)

## 📑 Table of Contents

- [Why Unicis?](#why-unicis)
- [Quickstart](#quickstart)
- [Available Frameworks and Standards](#️-available-frameworks-and-standards)
- [Plans and licensing](#-plans-and-licensing)
- [What's New](#-whats-new)
- [Demo](#-demo)
- [MCP Server — AI Assistant Integration](#-mcp-server--ai-assistant-integration)
- [Additional Resources](#-additional-resources)
- [Built With](#️-built-with)
- [Upgrading](#-upgrading)
- [Getting Started](#-getting-started)
- [Modules](#modules)
- [Features](#-features)
- [Supported Languages](#supported-languages-)
- [Contributing](#-contributing)
- [Community](#-community)
- [License](#️-license)

## 🗄️ Available Frameworks and Standards

<p align="center">
  <img src="https://www.unicis.tech/images/frameworks/unicis-gdpr.svg" alt="Unicis GDPR" height="60">
  <img src="https://www.unicis.tech/images/frameworks/unicis-mvsp.svg" alt="MVSP" height="60" style="margin-left: 10px;">
  <img src="https://www.unicis.tech/images/frameworks/unicis-iso27k.svg" alt="Unicis ISO 27001" height="60" style="margin-left: 10px;">
  <img src="https://www.unicis.tech/images/frameworks/unicis-nist2.svg" alt="Unicis NIST 2" height="60" style="margin-left: 10px;">
  <img src="https://www.unicis.tech/images/frameworks/unicis-nis2.svg" alt="Unicis EU NIS 2" height="60" style="margin-left: 10px;">
  <img src="https://www.unicis.tech/images/frameworks/unicis-nis2-ir.svg" alt="Unicis EU NIS2 IR" height="60" style="margin-left: 10px;">
  <img src="https://www.unicis.tech/images/frameworks/unicis-cyfun.svg" alt="Unicis CyFun 2023" height="60" style="margin-left: 10px;">
  <img src="https://www.unicis.tech/images/frameworks/unicis-cis.svg" alt="Unicis CIS" height="60" style="margin-left: 10px;">
  <img src="https://www.unicis.tech/images/frameworks/unicis-c5.svg" alt="Unicis C5" height="60" style="margin-left: 10px;">
  <img src="https://www.unicis.tech/images/frameworks/unicis-soc2.svg" alt="Unicis SOC2 Type II" height="60" style="margin-left: 10px;">
  <img src="https://www.unicis.tech/images/frameworks/unicis-owasp-asvs.svg" alt="OWASP ASVS" height="60" style="margin-left: 10px;">
  <img src="https://www.unicis.tech/images/frameworks/unicis-pci-dss.svg" alt="PCI DSS" height="60" style="margin-left: 10px;">
  <img src="https://www.unicis.tech/images/frameworks/unicis-iso42k.svg" alt="ISO/IEC 42001" height="60" style="margin-left: 10px;">
</p>

- [General Data Protection Regulation - GDPR](https://www.unicis.tech/frameworks/gdpr?mtm_campaign=GitHub%20readme)
- [Minimum Viable Secure Product - MVSP](https://www.unicis.tech/frameworks/mvsp?mtm_campaign=GitHub%20readme)
- [ISO 27001:2013 & ISO 27001:2022](https://www.unicis.tech/frameworks/iso27k?mtm_campaign=GitHub%20readme)
- [NIST Cybersecurity Framework 2.0](https://www.unicis.tech/frameworks/nist-csf2?mtm_campaign=GitHub%20readme)
- [Directive (EU) 2022/2555 NIS 2](https://www.unicis.tech/frameworks/eu-nis2?mtm_campaign=GitHub%20readme)
- [EU NIS2 IR — Commission Implementing Regulation (EU) 2024/2690 with ENISA Technical Implementation Guidance](https://www.unicis.tech/frameworks/nis2-implementing-regulation?mtm_campaign=GitHub%20readme)
- [CyFun 2023 — CCB CyberFundamentals Framework 2023-03-01](https://www.unicis.tech/frameworks/cyfun?mtm_campaign=GitHub%20readme)
- [CCB CyberFundamentals Framework (CyFun) 2025](https://www.unicis.tech/frameworks/cyfun?mtm_campaign=GitHub%20readme)
- [CIS Critical Security Controls Version 8.1](https://www.unicis.tech/frameworks/cis?mtm_campaign=GitHub%20readme)
- [Criteria Catalogue C5:2020](https://www.unicis.tech/frameworks/c5?mtm_campaign=GitHub%20readme)
- [SOC2 Type II - System and Organization Controls](https://www.unicis.tech/frameworks/soc2?mtm_campaign=GitHub%20readme)
- [OWASP Application Security Verification Standard (ASVS) v5](https://www.unicis.tech/frameworks/owasp-asvs?mtm_campaign=GitHub%20readme)
- [Payment Card Industry Data Security Standard (PCI DSS v4.0.1)](https://www.unicis.tech/frameworks/pci-dss?mtm_campaign=GitHub%20readme)
- [ISO/IEC 42001:2023 — AI Management System](https://www.unicis.tech/frameworks/iso42001?mtm_campaign=GitHub%20readme)

### Coming Next

- EU Cyber Resilience Act (CRA)
- EU Digital Operational Resilience Act (DORA)
- Cloud Controls Matrix and CAIQ v4 (CSA CCM v4)
- Trusted Information Security Assessment Exchange (TISAX)
- EU AI Act
- Health Insurance Portability and Accountability Act (HIPAA)
- Custom ...

## 🔑 Plans and licensing

Unicis Platform has three plans. **Community** is free and needs no license key. **Premium** and **Ultimate** are unlocked by a license issued for your team. The same licensing model applies to self-hosted and SaaS deployments.

|                                                                        | Community        | Premium                | Ultimate        |
| ---------------------------------------------------------------------- | ---------------- | ---------------------- | --------------- |
| Users per team                                                         | 10               | 150                    | Unlimited       |
| Admins per team                                                        | 1                | 5                      | Unlimited       |
| Frameworks per team                                                    | 1 (GDPR or MVSP) | Up to 3 of 11 editions | All 15 editions |
| Tasks, RoPA, TIA, PIA, Risk Management, Awareness, SSO, SCIM, webhooks | ✅               | ✅                     | ✅              |
| REST API keys, AI chatbot                                              | —                | ✅                     | ✅              |
| Incident Management, Policy Lifecycle Management, Compliance Portal    | —                | ✅                     | ✅              |
| Audit log recording, Asset Management (Fleet)                          | —                | —                      | ✅              |

Plan limits are defined in [`lib/subscriptions.ts`](lib/subscriptions.ts) and the feature map in [`lib/licensing/features.ts`](lib/licensing/features.ts). If a license expires or becomes invalid, the team falls back to Community access. Existing data stays readable and exportable; creating or changing paid content is blocked.

### How to activate a license

Only a team **ADMIN** can manage the license.

1. Open **Settings → Settings** for your team and find the **Team license** card.
2. Copy the **Team ID** with the copy button next to it. Note the hosting type shown (Self-hosted or SaaS).
3. Request a license. Open **Billing**, choose a plan, and send the prepared request. It includes the Team ID, hosting type, plan, and billing period. For self-hosted deployments without `BILLING_EMAIL` set, this opens an email draft addressed to `billing@unicis.tech`. You can also email the Team ID and hosting type to us directly.
4. When you receive your license, activate it in the Team license card in one of two ways:
   - **Online key:** paste it into **License key** and click **Activate license**. Use **Check again** to refresh the status.
   - **Offline file:** for deployments without internet access, choose the issued file (maximum 32 KiB) and click **Import offline file**. Import a new file after each renewal or plan change.
5. To change plan or renew, activate the new key or import the new file in the same card. It replaces the previous license, including licenses activated on earlier releases.
6. The card then shows the license status, current licensed access, expiry date, and last successful check.

Notes for self-hosted deployments:

- Nothing extra needs to be configured. The release includes the Unicis issuer and public keys. `DEPLOYMENT_MODE` defaults to `selfhosted`.
- Online licenses are re-verified hourly by the background worker (`npm run worker`) and tolerate up to 72 hours of connectivity loss. Set `LICENSEGATE_ALLOW_NETWORK=false` to disable online activation and refresh, and use an offline file instead.
- The first activation creates an encrypted key file. In Docker it is at `/var/lib/unicis/license-keys.json`, so mount a persistent volume there, and mount the same volume on the worker. Back it up together with the database.
- See the [self-hosted licensing guide](docs/licensegate/README.md#self-hosted-installation) for details.

## ✨ What's New

**Team License Management** — team ADMINs can activate an online license key or import a signed offline file in Settings, copy the Team ID for a license request, and see status, expiry, and last check. Paid features follow the verified license; an expired license falls back to read-only access to paid content instead of losing data. See [How to activate a license](#how-to-activate-a-license).

**Incident Management** — record a security or privacy incident against any task: status, classification, attack type, severity, reporter, detection and handling dates, root cause, corrective and preventive actions, and legal and cross-border flags. Each report is referenced as `INC-{taskNumber}`, has its own audit history, and appears in the incident list (filters, pagination, CSV and Excel export), the task overview (INC badge), global search, and an incident panel on the Cybersecurity & compliance dashboard tab. Available through the REST API and MCP server. Premium and Ultimate plans.

**Policy Lifecycle Management** — controlled documents (policies, procedures, plans, registers) with immutable revisions, minor and major versions, approvals, periodic review, links to tasks, share links, and acknowledgement tracking. Export to Markdown, HTML, PDF, DOCX, and ODT. Available through the REST API and MCP server. Premium and Ultimate plans.

**Compliance Portal (Trust Center)** — publish a public page with your sub-processors, control status per framework, assurance level and certificates, and public policies, drawn from RoPA, TIA, CSC, and Policy Lifecycle Management. Seven languages, light and dark themes, a regenerable public link, and per-item hiding. Premium and Ultimate plans.

**New Compliance Frameworks** — EU NIS2 Commission Implementing Regulation (EU) 2024/2690 with ENISA Technical Implementation Guidance, and the CCB CyberFundamentals Framework (CyFun) 2023-03-01. Both ship with control guidance, cross-framework mappings, and are available through the REST API and MCP server.

**PeerTube in Awareness Courses** — the Interactive Awareness Program now supports PeerTube embedded videos alongside existing video sources, so self-hosted and privacy-friendly video can be used in training courses.

**Fleet Security Hardening** — Fleet enrollment and plan API routes now require an authenticated session and team permissions, enrollment completion verifies Fleet credentials and expiry, and the debug enrollments endpoint was removed. Thanks to [kta1kri](https://github.com/kta1kri) for the responsible disclosure.

**Fleet Server + Asset Management** — a dedicated Fleet Server backend for osquery device orchestration and the new Asset Management module for browsing, searching, and inspecting enrolled endpoints. Per-platform breakdowns (Windows, Linux, macOS), task analysis, and per-asset detail pages with status logs, result logs, and configuration viewer. Fully responsive on mobile. Fleet Server code is private and available exclusively for Ultimate plan users.

**Direction B Design System** — a calm, professional visual language rolled out across every module. Unified card shells, Direction B table headers, responsive tab bars, module badges, and a consistent dark mode token set throughout RPA, TIA, PIA, CSC, RM, IAP, Tasks, and Dashboard.

**Live Domain Health Dashboard** — three at-a-glance status cards above the dashboard tab switcher show real-time health for Data Protection, Cybersecurity, and Risk Management. Each card switches directly to its module tab and carries full keyboard + screen-reader support.

**WCAG 2.1 AA Accessibility** — comprehensive accessibility pass: semantic page language, ARIA tab/panel roles, mobile sidebar focus trap, chart `role="img"` labels, form error association, dynamic notification bell label, contextual icon-button labels, and 4.5:1 colour contrast on all content text.

**Webhook Delivery Status** — the webhooks table now shows a live "Last delivery" column with success ✓, pending ⏱, or failed ✗ status and timestamp for every endpoint, powered by the Svix `messageAttempt` API.

**Responsive across all modules** — every module (RPA, TIA, PIA, CSC, RM, IAP, Tasks, Comments, Dashboard, Asset Management) is tested and verified at 375 px, 768 px, and 1280 px. Toolbars wrap, tables scroll, and dialogs never overflow on mobile.

## 🎬 Demo

<p align="center">
  <img src="public/readme/unicis-demo.gif" alt="Unicis Platform walkthrough — navigating tasks, cybersecurity controls, privacy modules, and the compliance dashboard" width="100%">
</p>

<p align="center">
  <img src="public/readme/unicis-demo-new-modules-draft.gif" alt="Unicis Platform walkthrough — the new modules" width="100%">
</p>

## 🤖 MCP Server — AI Assistant Integration

The [Unicis MCP Server](src/mcp-server) is an open-source [Model Context Protocol](https://modelcontextprotocol.io/) server, now maintained in this repository at `src/mcp-server`, that connects AI assistants directly to Unicis Platform. Once configured, you can manage your entire GRC workflow through natural language in Claude, Cursor, VS Code Copilot, or any MCP-compatible client.

**Available via MCP:**

- Tasks — create, update, delete, comment, attach files, link compliance controls
- Privacy — RoPA (Article 30), Transfer Impact Assessment (TIA), Privacy Impact Assessment (PIA/DPIA)
- Cybersecurity Controls (CSC) — read and update maturity status across all supported frameworks
- Risk Management — create and manage risk records with Probability × Impact scoring
- Incident Management — read, create, update, and delete the incident report of a task (Premium and Ultimate)
- Policy Lifecycle Management — documents, revisions, approvals, task links, share links, acknowledgements, and export (Premium and Ultimate)
- API Key management

> **Get started:** [src/mcp-server](src/mcp-server)

---

## 📖 Additional Resources

- [Unicis Platform getting started documentation](https://www.unicis.tech/docs/platform/introduction?mtm_campaign=GitHub)

## 🛠️ Built With

- [SaaS-Starter-Kit](https://github.com/boxyhq/saas-starter-kit/)
- [Next.js](https://nextjs.org)
- [Tailwind CSS v4](https://tailwindcss.com) and [daisyUI v5](https://daisyui.com)
- [Shadcn](https://ui.shadcn.com)
- [Postgres](https://www.postgresql.org)
- [React](https://reactjs.org)
- [Prisma](https://www.prisma.io)
- [TypeScript](https://www.typescriptlang.org)
- [SAML Jackson](https://github.com/boxyhq/jackson) (Provides SAML SSO, Directory Sync)
- [Svix](https://www.svix.com/) (Provides Webhook Orchestration)
- [Retraced](https://github.com/retracedhq/retraced) (Provides Audit Logs Service)
- Endpoints collection (Provided by [Osquery](https://osquery.io/))
- [Resend](https://resend.com/) (Email delivery)
- [graphile-worker](https://worker.graphile.org/) (Background job queue for notification delivery)
- [OpenAPI 3.0 / Swagger UI](https://swagger.io/) (REST API documentation at `/api-docs`)
- [Bearer](https://github.com/Bearer/bearer) (Code security scanning tool (SAST))
- [Fleet Server](https://fleet.dev.unicis.tech/) (Private osquery orchestration backend for Ultimate plan)

## 🚀 Deployment

Self-host with Docker Compose using the steps in [Getting Started](#-getting-started) below, or skip infrastructure entirely with the [free trial of our cloud instance](https://platform.unicis.tech/?mtm_campaign=GitHub). One-click deploy buttons for popular PaaS platforms are on the roadmap — [let us know](https://github.com/UnicisTech/unicis-platform-ce/issues) which platform you'd like to see first.

## 🔄 Upgrading

When you pull a new release into an existing installation, apply any pending database migrations before starting the app:

```bash
git pull
npm install
npx prisma migrate deploy
```

- `npx prisma migrate deploy` applies every migration in `prisma/migrations` that hasn't run yet, in order, without prompting — this is the safe command for both local upgrades and production deployments (`npm run build` also runs it automatically, so a standard `npm run build && npm run start` upgrade already covers it).
- Check `npx prisma migrate status` first if you want to see which migrations are pending before applying them.
- A handful of releases ship a one-off data-backfill script alongside the schema migration (see `scripts/migrations/`). Check the [CHANGELOG](CHANGELOG) for the release you're upgrading to — if it calls one out, run it once after `prisma migrate deploy`, e.g. `npm run migrate:data`.
- Only use `npx prisma db push` (as in the initial setup below) for a fresh local database with no migration history to preserve — never run it against a database you want to upgrade in place, since it doesn't create or apply versioned migrations.

## ✨ Getting Started

Please follow these simple steps to get a local copy up and running.

> [!TIP]
> The fastest and easiest way to get started with Unicis Platform is through the [free trial of cloud instance available here](https://platform.unicis.tech/?mtm_campaign=GitHub).

### Prerequisites

- Node.js (Version: >=20.x)
- PostgreSQL
- NPM
- Docker compose

> [!NOTE]
> To enable web push notifications, set the `NEXT_PUBLIC_VAPID_PUBLIC_KEY` and `VAPID_PRIVATE_KEY` environment variables in your `.env` file. Generate a key pair with `npx web-push generate-vapid-keys`.
>
> **Fleet Server:** The Asset Management module requires the Fleet Server backend. Set `FLEET_API_URL`, `FLEET_API_HOST`, `FLEET_SERVICE_TOKEN`, and their `NEXT_PUBLIC_` counterparts in your `.env` file. The Fleet Server is private and available exclusively for Ultimate plan users on SaaS; for self-hosted, refer to the Fleet Server private repository.

### Development

#### 1. Setup

- [Fork](https://github.com/UnicisTech/unicis-platform-ce/fork) the repository
- Clone the repository by using this command:

```bash
git clone https://github.com/<your_github_username>/unicis-platform-ce.git
```

#### 2. Go to the project folder

```bash
cd unicis-platform-ce
```

#### 3. Install dependencies

```bash
npm install
```

#### 4. Set up your .env file

Duplicate `.env.example` to `.env`.

```bash
cp .env.example .env
```

#### 5. Create a database (Optional)

To make the process of installing dependencies easier, we offer a `docker-compose.yml` with a Postgres container.

```bash
docker-compose up -d
```

#### 6. Set up database schema

```bash
npx prisma db push
```

#### 7. Start the server

In a development environment:

```bash
npm run dev
```

#### 8. Start the notification worker

The notification system (in-app, email, and web push) relies on a background job queue powered by [graphile-worker](https://worker.graphile.org/). Run the worker process alongside the dev server in a separate terminal:

```bash
npm run worker
```

> [!NOTE]
> The worker requires the same `DATABASE_URL` used by the main application. It processes scheduled notifications such as task due-date reminders and digest emails. Without it, scheduled notifications will not be delivered.

#### Licensing for self-hosted installations

Community and Unicis-issued licenses use the platform's standard settings. A team ADMIN can activate an online key or import an offline file in Team Settings (step-by-step: [How to activate a license](#how-to-activate-a-license)). Online refresh runs in the existing worker. See the [self-hosted licensing guide](docs/licensegate/README.md#self-hosted-installation) for Docker updates and persistent key storage.

#### 9. Start the Prisma Studio

Prisma Studio is a visual editor for the data in your database.

```bash
npx prisma studio
```

#### 10. Testing

We are using [Playwright](https://playwright.dev/) to execute E2E tests. Add all tests inside the `/tests` folder.

Update `playwright.config.ts` to change the playwright configuration.

##### Install Playwright dependencies

```bash
npm run playwright:update
```

##### Run E2E tests

```bash
npm run test:e2e
```

_Note: HTML test report is generated inside the `report` folder. Currently supported browsers for test execution `chromium` and `firefox`_

##### Incident Management regression tests

The isolated incident suite covers REST permissions, concurrent module updates, the incident UI lifecycle, MCP/REST consistency, and the existing RM/RPA/TIA/PIA forms on desktop and mobile. It requires Google Chrome, the standalone MCP dependencies (`npm ci --prefix src/mcp-server`), and a disposable local PostgreSQL database whose name starts with `unicis_incident_e2e_`.

```bash
INCIDENT_E2E_DATABASE_URL='postgresql://USER:PASSWORD@localhost:5432/unicis_incident_e2e_local' npm run test:e2e:incidents
```

The suite rejects other database names and remote hosts. It applies the existing Prisma schema only to this database, creates synthetic accounts and sessions, and starts its own server on port 4109 with a separate Next.js cache. It never falls back to `DATABASE_URL`. The disposable database can be dropped after the run. Artifacts and sessions are stored in the OS temporary directory; set `INCIDENT_E2E_STATE_DIR` to choose their location. This suite runs separately from `npm run test:e2e`.

#### 11. Generate SBOM

We use [syft](https://github.com/anchore/syft) to generate the SBOMs `sbom-cyclonedx.xml` (CycloneDX) and `sbom-spdx.json` (SPDX) in the project root:

```bash
npm run sbom         # regenerate the files if the packages changed
npm run sbom:check   # exit 1 if they are out of date
```

The script ([scripts/sbom/generate-sbom.sh](scripts/sbom/generate-sbom.sh)) reads the lock files, so the result is the same on every machine, and it only rewrites the files when the package list changed. GitLab CI runs it on every merge request and commits the refreshed files to the branch (see below).

#### 12. Security scan (Bearer)

We use [Bearer](https://github.com/Bearer/bearer) for static analysis. It must report **zero findings** at every severity.

```bash
bearer scan .                                              # list findings, exit 1 if any
bearer scan . --format html --output bearer-report.html    # HTML report
```

- Fix a finding in the code first. Suppress one only when it is a false positive, with `// bearer:disable <rule_id>` and the reason on the line above.
- Log through `lib/logger.ts` (`logInfo`, `logWarn`, `logError`) instead of `console.*`: it removes tokens, emails, headers and response bodies from what is written.
- Compare secrets and tokens with `lib/safe-equal.ts`, not `===`.
- Developer tooling in `scripts/` is excluded in [bearer.yml](bearer.yml).

#### 13. GitLab CI/CD gates

Every merge request runs two extra jobs ([.gitlab-ci.yml](.gitlab-ci.yml)):

| Job           | Stage      | What it does                                                                                                                                                                                                                                                                                            |
| ------------- | ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `bearer_scan` | `security` | Scans the code, saves `bearer-report.html` as a job artifact, shows findings in the merge request security widget, prints them in the log and **fails the pipeline if there is any finding**. It also runs on the default branch. Someone has to fix the findings and push until the scan reports zero. |
| `sbom_syft`   | `sbom`     | Regenerates `sbom-cyclonedx.xml` and `sbom-spdx.json` with Syft and fails if they differ from the committed files. CI never pushes commits (GitLab Free has no project access tokens): run `npm run sbom` and commit the two files, or download them from the job's artifacts.                          |

To make the gate binding, enable **Settings > Merge requests > Pipelines must succeed** and protect `main`. Tool versions are pinned in the `BEARER_VERSION` and `SYFT_VERSION` variables.

## Modules

- [Record of Processing Activities](https://www.unicis.tech/solutions/privacy/ropa?mtm_campaign=GitHub)
- [Transfer Impact Assessment](https://www.unicis.tech/solutions/privacy/tia?mtm_campaign=GitHub)
- [Privacy Impact Assessment](https://www.unicis.tech/solutions/privacy/pia?mtm_campaign=GitHub)
- [Cybersecurity Controls](https://www.unicis.tech/solutions/cybersecurity/controls?mtm_campaign=GitHub) — including export/import of Statement of Applicability (SoA) in HTML, PDF, and Excel
- [Cybersecurity Risk Management](https://www.unicis.tech/solutions/cybersecurity/risk-management?mtm_campaign=GitHub)
- [Incident Management](https://www.unicis.tech/solutions/cybersecurity/incident-management/?mtm_campaign=GitHub) — task-linked incident reports with audit history, filters, and export (Premium and Ultimate plans)
- [Policy Lifecycle Management](https://www.unicis.tech/solutions/compliance/policy-lifecycle/?mtm_campaign=GitHub) — versioned policies and procedures with approvals, reviews, and acknowledgements (Premium and Ultimate plans)
- [Compliance Portal](https://www.unicis.tech/solutions/compliance/portal/?mtm_campaign=GitHub) — public trust page with sub-processors, control status, and policies (Premium and Ultimate plans)
- [Interactive Awareness Program](https://www.unicis.tech/solutions/compliance/awareness?mtm_campaign=GitHub) — including PeerTube embedded videos in courses
- [REST API](https://www.unicis.tech/docs/platform/introduction?mtm_campaign=GitHub) — OpenAPI 3.0 spec with Swagger UI at `/api-docs`
- [Notifications](https://www.unicis.tech/docs/platform/settings/?mtm_campaign=GitHub#notifications) — In-app, email, and web push
- [Asset Inventory Management](https://www.unicis.tech/solutions/cybersecurity/asset-inventory?mtm_campaign=GitHub) — Fleet Server backend for osquery endpoint management; browse, search, and inspect enrolled devices (Ultimate plan)
- Team License Management — activate online keys or import offline license files in Team Settings (see [Plans and licensing](#-plans-and-licensing))
- [MCP Server](src/mcp-server) — connect AI assistants (Claude, Cursor, VS Code Copilot) directly to the platform via the [Model Context Protocol](https://modelcontextprotocol.io/)

### Coming Next

- Right to Erasure Request Form
- Processor Questionnaire Checklist
- Vendor Assessment Checklist
- Benchmark Report
- Vendor Report
- KPI sparklines — trend charts on compliance score and open-risk KPI cards

## 🥇 Features

- Create account
- Sign in with Email and Password
- Sign in with Magic Link
- Sign in with SAML SSO
- Sign in with Google [[Setting up Google OAuth](https://support.google.com/cloud/answer/6158849?hl=en)]
- Sign in with GitHub [[Creating a Github OAuth App](https://docs.github.com/en/developers/apps/building-oauth-apps/creating-an-oauth-app)]
- Directory Sync (SCIM)
- Update account
- Create team
- Invite users to the team
- Manage team members
- Update team settings
- Webhooks & Events (task.created, task.commented, task.updated, task.deleted, task.due_date, file.uploaded) — with live last-delivery status per endpoint
- Notifications — in-app bell, email, and web push; per-user channel preferences
- Internationalization (see supporting languages below)
- Audit logs
- Roles and Permissions
- Dark mode
- Custom AI chatbot
- Standards and Frameworks mapping
- Mapping Matrix
- Export / import Statement of Applicability (SoA) — HTML, PDF, Excel
- REST API — OpenAPI 3.0 spec, Swagger UI at `/api-docs`
- API Key Bearer Token authentication
- Direction B Design System — unified card shell, panel headers, table typography, and tab bar across all modules
- Incident Management — incident reports per task with severity, classification, audit history, filters, and export (Premium and Ultimate)
- Policy Lifecycle Management — document revisions, approvals, periodic reviews, share links, and acknowledgements (Premium and Ultimate)
- Compliance Portal — public trust page for sub-processors, control status, and policies (Premium and Ultimate)
- Team license management — online activation, offline file import, Team ID copy, status and expiry
- Live Domain Health Row — real-time Data Protection, Cybersecurity, and Risk Management status on the dashboard
- WCAG 2.1 AA Accessibility — keyboard navigation, ARIA roles, focus management, screen-reader support, 4.5:1 colour contrast
- Fully responsive — tested at 375 px, 768 px, and 1280 px across every module and dialog

### Coming soon

- Custom Framework Support (JSON/YAML DSL)
- Jira Integration (bidirectional)
- AI Questionnaire Automation
- Continuous Control Monitoring
- Executive Dashboards & Reporting

## Supported languages 🌐

| Code | Language               | Status                  |
| ---- | ---------------------- | ----------------------- |
| `en` | English                | ✅ Complete (reference) |
| `fr` | French                 | ✅ Complete             |
| `de` | German                 | ✅ Complete             |
| `es` | Spanish                | ✅ Complete             |
| `it` | Italian                | ✅ Complete             |
| `ja` | Japanese               | ✅ Complete             |
| `pt` | Portuguese (Brazilian) | ✅ Complete             |

Users can switch the interface language at **Profile → Account → Languages** without changing the URL.

### 🌍 Contributing a Translation

We welcome new languages and corrections to existing ones. You can contribute via [Weblate](https://hosted.weblate.org/projects/unicis-platform/) (no code required) or directly via a pull request.

#### File structure

```
locales/
└── {lang}/
    ├── common.json   # All general UI strings (flat keys + nested objects)
    ├── rm.json       # Risk Management form fields and headers
    ├── rpa.json      # Record of Processing Activities labels
    ├── tia.json      # Transfer Impact Assessment labels
    ├── pia.json      # Privacy Impact Assessment fields and risk descriptions
    ├── iap.json      # Interactive Awareness Program dashboard labels
    ├── incident.json # Incident Management form, table, and dashboard labels
    ├── documentation.json  # Policy Lifecycle Management labels
    └── compliance-portal.json  # Compliance Portal settings and public page labels
```

#### Adding a new language

1. **Register the locale** — add the language code to the `locales` array in `next-i18next.config.js` and add its display name to `lib/i18n/localeLabels.ts`.
2. **Create locale files** — copy `locales/en/` into `locales/{lang}/` and translate every value.
3. **Verify** — run `node -e "JSON.parse(require('fs').readFileSync('locales/{lang}/common.json','utf8'))"` to check JSON validity.

#### Translation rules

- **Keep in English:** technical acronyms (`TIA`, `RPA`, `PIA`, `CSC`, `RM`, `IAP`, `GDPR`, `SCIM`, `SAML`, `SSO`, `API`, `UUID`, `SQL`) and brand/format names (`ISO`, `NIST`, `OWASP`, `PCI DSS`, `PDF`, `CSV`, `XLSX`, `ODS`).
- **Preserve placeholders:** `{{count}}`, `{{name}}`, `{{status}}`, and all other `{{…}}` interpolations must appear unchanged.
- **Preserve nested structure:** `common.json` contains both flat string keys and nested objects (e.g. `"statuses"`, `"task-statuses"`, `"errors"`, `"sso"`). Translate the values, never the keys.
- **Module framework content** (`locales/en/csc/*.json`) contains official control names and descriptions from ISO 27001, NIST CSF, GDPR, etc. — these are intentionally kept in English as they reference authoritative standard language.
- **Portuguese:** use Brazilian Portuguese (pt-BR) conventions.
- **Japanese:** use natural UI-register language; avoid over-formal keigo for button labels and short UI strings.

## ✨ Contributing

Thanks for taking the time to contribute! Contributions make the open-source community a fantastic place to learn, inspire, and create. Any contributions you make are greatly appreciated.

New to the codebase? Look for issues labeled [`good first issue`](https://github.com/UnicisTech/unicis-platform-ce/issues?q=is%3Aissue+is%3Aopen+label%3A%22good+first+issue%22) — small, scoped, and a good way to get oriented before tackling something bigger.

Please try to create bug reports that are:

- _Reproducible._ Include steps to reproduce the problem.
- _Specific._ Include as much detail as possible: which version, what environment, etc.
- _Unique._ Do not duplicate existing opened issues.
- _Scoped to a Single Bug._ One bug per report.

[Contributing Guide](https://github.com/UnicisTech/unicis-platform-ce/blob/main/CONTRIBUTING.md)

## 🤩 Community

Let's develop an open-source competitor to Drata, Vanta, Auditboard, Strike Graph, and Secureframe, and more.
Help us build a future GRC by [supporting us](https://www.unicis.tech/community?mtm_campaign=GitHub).

- [Discord](https://discord.com/invite/8TwyeD97HD) (For live discussion with the Open-Source Community and Unicis team)
- [X](https://twitter.com/UnicisTech) / [LinkedIn](https://www.linkedin.com/company/unicis-tech-oü/) / [Mastodon](https://mastodon.xyz/@unicis_tech) (Follow us)
- [Vimeo](https://vimeo.com/user183384852) (Watch community events and tutorials)
- [GitHub Issues](https://github.com/UnicisTech/unicis-platform-ce/issues) (Contributions, report issues, and product ideas)
- [Knowledge Hub](https://www.unicis.tech/community?mtm_campaign=GitHub) (Install, configure, maintain, and customize Unicis Platform)

## 🤝 Partners

For a growing ecosystem of consultants, MSSPs, resellers, and technology companies, we offer a [Partners program](https://www.unicis.tech/partners/).

## Star History

![Star History Chart](public/readme/star-history-2026713.png)

## 🌍 Contributors

<a href="https://github.com/UnicisTech/unicis-platform-ce/graphs/contributors">
  <img src="https://contrib.rocks/image?repo=UnicisTech/unicis-platform-ce" />
</a>

Made with [contrib.rocks](https://contrib.rocks).

## 🛡️ License

[Apache 2.0 License](https://github.com/UnicisTech/unicis-platform-ce/blob/community-edition/LICENSE)
