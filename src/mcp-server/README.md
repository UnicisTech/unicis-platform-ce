<picture>
  <source media="(prefers-color-scheme: dark)" srcset="https://www.unicis.tech/images/unicis-platform-logo-horizonatal.svg">
  <source media="(prefers-color-scheme: light)" srcset="https://www.unicis.tech/images/unicis-platform-logo-horizonatal.svg">
  <img alt="Unicis Platform Community Banner" src="https://www.unicis.tech/images/unicis-platform-logo-horizonatal.svg">
</picture>

# Unicis MCP Server

[![License](https://img.shields.io/badge/License-Apache%202.0-blue.svg)](../../LICENSE)
![X (formerly Twitter) Follow](https://img.shields.io/twitter/follow/UnicisTech)
[![Static Badge](https://img.shields.io/badge/LinkedIn-Unicis%20Tech-blue?logo=LinkedIn)](https://www.linkedin.com/company/unicis-tech-oü/)
[![Discord](https://img.shields.io/discord/1110270854824214589)](https://discord.com/invite/8TwyeD97HD)

An [MCP (Model Context Protocol)](https://modelcontextprotocol.io/) server that connects AI assistants — Claude, Cursor, VS Code Copilot, and any other MCP-compatible client — directly to the [Unicis Platform](https://unicis.tech) GRC. Manage tasks, privacy records, cybersecurity controls, risk registers, and file attachments through natural language.

> This server lives at `src/mcp-server` inside the [unicis-platform](https://github.com/UnicisTech/unicis-platform-ce) monorepo. It's a standalone Node.js package with its own `package.json`/`tsconfig.json` — it talks to the platform over its public REST API and does not share a build with the Next.js app.

---

## ✨ Available Tools

> **Plans.** Incident Management and Policy Lifecycle Management require the Premium or Ultimate plan; on Community the platform API answers 403 and the tools report that the module is not included in the plan. The Compliance Portal (also Premium and Ultimate) has no MCP tools yet. The server sends these rules to the client as MCP `instructions` (`SERVER_INSTRUCTIONS` in `src/index.ts`), so keep both in sync.

### Tasks

Tasks are the core unit of work in Unicis. Each task can carry compliance data (cybersecurity controls, RoPA, TIA, PIA, Risk) as embedded properties.

| Tool                          | Description                                                                                           |
| ----------------------------- | ----------------------------------------------------------------------------------------------------- |
| `unicis_list_tasks`           | List all tasks for a team with optional status/priority filters                                       |
| `unicis_get_task`             | Get full details of a single task including attachments and linked module data                        |
| `unicis_create_task`          | Create a base task with title, status, priority, due date and description; assign controls separately |
| `unicis_update_task`          | Update task fields: title, status, priority, due date, description                                    |
| `unicis_delete_task`          | Permanently delete a task                                                                             |
| `unicis_update_task_controls` | Add, remove, or replace the compliance controls linked to a task                                      |
| `unicis_add_comment`          | Post a comment on a task                                                                              |
| `unicis_list_attachments`     | List all file attachments on a task                                                                   |
| `unicis_add_attachment`       | Upload a file attachment to a task by local file path                                                 |
| `unicis_remove_attachment`    | Remove a file attachment from a task by attachment ID                                                 |

**Task status values:** `todo` · `inprogress` · `done`  
**Task priority values:** `low` · `medium` · `high`

---

### Privacy — Record of Processing Activities (RoPA)

The RoPA module implements Article 30 GDPR record-keeping. Each task can carry one RoPA record stored as a 6-step procedure.

| Tool                 | Description                              |
| -------------------- | ---------------------------------------- |
| `unicis_get_ropa`    | Get the RoPA record linked to a task     |
| `unicis_set_ropa`    | Create or update a RoPA record on a task |
| `unicis_delete_ropa` | Remove the RoPA record from a task       |

**RoPA 6-step structure:**

| Step                       | Contents                                                                                                                                                                                                                                                                     |
| -------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `[0]` Stakeholders         | `reviewDate`, `controller`, `dpo`                                                                                                                                                                                                                                            |
| `[1]` Purpose & Categories | `purpose`, `category[]`, `datasubject[]`, `retentionperiod`, `specialcategory[]`, `commentsretention`                                                                                                                                                                        |
| `[2]` Recipients           | `recipientType`, `recipientdetails`                                                                                                                                                                                                                                          |
| `[3]` Transfer             | `datatransfer`, `recipient`, `country`, `guarantee[]`                                                                                                                                                                                                                        |
| `[4]` TOMs                 | `toms[]` — valid values: `traceabilitymeasures`, `softwareprotectionmeasures`, `databackup`, `dataencryption`, `useraccesscontrol`, `controlofprocessors`, `mvsp`, `securitycert`, `othermeasures`                                                                           |
| `[5]` DPIA Screening       | boolean flags: `involveProfiling`, `useAutomated`, `involveSurveillance`, `processedSpecialCategories`, `isBigData`, `dataSetsCombined`, `multipleControllers`, `imbalanceInRelationship`, `innovativeTechnologyUsed`, `transferredOutside`, `rightsRestricted`, `piaNeeded` |

---

### Privacy — Transfer Impact Assessment (TIA)

The TIA module assesses data transfer risk under GDPR Chapter V (third-country transfers). Each task can carry one TIA record.

| Tool                | Description                             |
| ------------------- | --------------------------------------- |
| `unicis_get_tia`    | Get the TIA record linked to a task     |
| `unicis_set_tia`    | Create or update a TIA record on a task |
| `unicis_delete_tia` | Remove the TIA record from a task       |

**Key TIA fields include:** transfer scenario, data exporter/importer details, country of import, encryption in transit, transfer mechanism, lawful access risk, surveillance laws, self-reporting obligations, and an overall transfer risk conclusion.

---

### Privacy — Privacy Impact Assessment (PIA / DPIA)

The PIA module implements a structured DPIA under GDPR Article 35, using a 5-step Probability × Impact quantitative framework.

| Tool                | Description                             |
| ------------------- | --------------------------------------- |
| `unicis_get_pia`    | Get the PIA record linked to a task     |
| `unicis_set_pia`    | Create or update a PIA record on a task |
| `unicis_delete_pia` | Remove the PIA record from a task       |

**PIA 5-step structure:**

| Step    | Contents                                                                                                                                                                 |
| ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `step0` | Data processing necessity: `isDataProcessingNecessary` (`necessary`/`unnecessary`), `isProportionalToPurpose` (`proportional`/`not_proportional`), free-text assessments |
| `step1` | Confidentiality & Integrity: `confidentialityRiskProbability` × `confidentialityRiskSecurity` + free-text assessment                                                     |
| `step2` | Availability: `availabilityRiskProbability` × `availabilityRiskSecurity` + free-text assessment                                                                          |
| `step3` | Transparency: `transparencyRiskProbability` × `transparencyRiskSecurity` + free-text assessment                                                                          |
| `step4` | Corrective measures (optional): `guarantees`, `securityMeasures`, `securityCompliance`, `dealingWithResidualRisk`, `supervisoryAuthorityInvolvement`                     |

**Probability scale:** `rare` · `unlikely` · `possible` · `probable` · `severe`  
**Impact scale:** `insignificant` · `minor` · `moderate` · `major` · `extreme`  
**Residual risk options:** `acceptable` · `acceptable_with_conditions` · `not_acceptable`

---

### Cybersecurity Controls (CSC)

The CSC module maps tasks to controls across major security frameworks. Statuses follow a 0–6 maturity scale.

| Tool                       | Description                                      |
| -------------------------- | ------------------------------------------------ |
| `unicis_get_csc_statuses`  | Get all control statuses for a team by framework |
| `unicis_update_csc_status` | Update a single control's maturity status        |

**Supported frameworks:**

| Framework ID       | Full Name          |
| ------------------ | ------------------ |
| `iso-2022`         | ISO/IEC 27001:2022 |
| `iso-2013`         | ISO/IEC 27001:2013 |
| `mvsp`             | MVSP               |
| `nistcsfv2`        | NIST CSF v2        |
| `eunis2`           | EU NIS2            |
| `eunis2_2024_2690` | EU NIS2 IR         |
| `ccb_cff_2023`     | CyFun 2023         |
| `ccb_cff_2025`     | CyFun 2025         |
| `gdpr`             | GDPR               |
| `cisv81`           | CIS CSC v8.1       |
| `soc2v2`           | SOC2 v2            |
| `c5_2020`          | C5 2020            |
| `owasp_asvs_v5`    | OWASP ASVS v5      |
| `pcidss_v401`      | PCI DSS v4.0.1     |
| `iso42001`         | ISO/IEC 42001:2023 |

**CSC status values (maturity scale):**

| Value                       | Maturity Level                |
| --------------------------- | ----------------------------- |
| `unknown`                   | 0 — Unknown                   |
| `not-applicable`            | — Not Applicable              |
| `not-performed`             | 1 — Not Performed             |
| `performed-informally`      | 2 — Performed Informally      |
| `planned`                   | 3 — Planned                   |
| `well-defined`              | 4 — Well Defined              |
| `quantitatively-controlled` | 5 — Quantitatively Controlled |
| `continuously-improving`    | 6 — Continuously Improving    |

---

### Risk Management

The Risk Management module maintains an asset-level risk register. Each task can hold one risk record with raw and treated probability × impact scores.

| Tool                 | Description                                                                         |
| -------------------- | ----------------------------------------------------------------------------------- |
| `unicis_get_risk`    | Get the risk record linked to a task                                                |
| `unicis_set_risk`    | Create or update a risk entry on a task                                             |
| `unicis_delete_risk` | Remove the risk record from a task                                                  |
| `unicis_list_risks`  | List all tasks with risk records across a team, sorted by descending raw risk score |

**Risk record fields include:** risk name, asset owner, raw probability (1–5), raw impact (1–5), risk treatment plan, treatment cost, treatment status, treated probability, treated impact.

---

### Policy Lifecycle Management (Policy Lifecycle Management)

Controlled documents (policies, procedures, plans, registers) with immutable revisions, approvals, task links, share links and export. The platform API enforces the permission matrix: Members see published revisions only, Auditors see everything, Owner and Admin write.

**Lifecycle.** A revision moves `DRAFT → IN_REVIEW → VALIDATED → PUBLISHED`. A **minor** revision may be published directly (existing acknowledgements stay valid). A **major** revision must be approved by every assigned approver before it can be published and asks everyone to acknowledge again. An author cannot approve their own revision. Published content is never edited: saving creates a new revision.

| Tool                               | Description                                                                               |
| ---------------------------------- | ----------------------------------------------------------------------------------------- |
| `unicis_list_documents`            | List documents with type, classification, status and search filters                       |
| `unicis_get_document`              | Get a document with its current revision, or a chosen revision                            |
| `unicis_list_revisions`            | List revisions with status, kind (MINOR/MAJOR), author and changelog                      |
| `unicis_diff_revisions`            | Line and word level diff of two revisions                                                 |
| `unicis_create_document`           | Create a draft document, optionally from one of 14 templates (Owner/Admin)                |
| `unicis_create_revision`           | Save new content as a revision; fails when nothing changed                                |
| `unicis_set_classification`        | Set PUBLIC, INTERNAL, CONFIDENTIAL or RESTRICTED                                          |
| `unicis_assign_approvers`          | Assign approvers and auditors (AUDITOR-role users cannot approve)                         |
| `unicis_submit_for_approval`       | Send a draft revision to its approvers                                                    |
| `unicis_decide_approval`           | Approve or request changes (assigned approvers; a comment is required to request changes) |
| `unicis_publish_revision`          | Publish a validated or minor revision — **requires `confirm: true`**                      |
| `unicis_archive_document`          | Archive a document and revoke its links — **requires `confirm: true`**                    |
| `unicis_link_document_to_tasks`    | Link a document to one or many tasks                                                      |
| `unicis_link_task_to_documents`    | Link a task to one or many documents                                                      |
| `unicis_unlink_document_from_task` | Remove a manual link (system approval/review links cannot be removed)                     |
| `unicis_list_document_tasks`       | Tasks of a document, or documents of a task                                               |
| `unicis_create_share_link`         | Create an OPEN or ROSTER link (the URL is shown once)                                     |
| `unicis_revoke_share_link`         | Revoke a share link — **requires `confirm: true`**                                        |
| `unicis_list_acknowledgements`     | Acknowledgement status and evidence (Owner, Admin, Auditor)                               |
| `unicis_export_document`           | Export a revision as md or html (text); pdf, docx and odt return the download path        |

No tool can create or confirm an acknowledgement: that is a human action through the emailed link (or in the app). A tool that writes nothing fails with an error instead of reporting success.

**Example**

```text
Create a draft "Access Control Policy" from the access-control-policy template in team acme,
assign Priya as approver, submit it for approval, and publish it once approved.
```

### Incident Management

Each task can carry one flat incident report, identified as `INC-{taskNumber}`.

| Tool                     | Description                                                              |
| ------------------------ | ------------------------------------------------------------------------ |
| `unicis_get_incident`    | Read a report, or return `report: null` when none is linked              |
| `unicis_create_incident` | Create a report using the complete `report`; fails if one already exists |
| `unicis_update_incident` | Update only the fields supplied in `changes`                             |
| `unicis_delete_incident` | Remove the report while retaining its task and history                   |

All four tools accept `slug` and `taskNumber`. Creation additionally requires `report` with `Status`, `Classification`, `AttackType`, `Severity`, `ReporterId`, `DateOfDetection`, `Description` and `Scope`. Use a current team member's **User ID** as `ReporterId`. Dates use `YYYY-MM-DD`; detection cannot be in the future (UTC), and handling cannot precede detection. Asset names allow 200 characters; description fields allow 2000. Suspected unlawful acts and cross-border impact require details when enabled.

To change only the asset, call `unicis_update_incident` with:

```json
{
  "slug": "your-team",
  "taskNumber": 1,
  "changes": { "AssetName": "Updated asset" }
}
```

Omitted fields and boolean flags remain unchanged. Send an empty string to clear an optional text or handling-date field. Required fields cannot be cleared. `changes: {}` is a validated no-op that adds no audit entry.

Both operations use `/api/teams/{slug}/tasks/{taskNumber}/incident`: `POST` accepts `{ "nextReport": { ... } }` for creation only (409 if a report exists), while `PATCH` accepts `{ "changes": { ... } }` for update only (404 if no report exists). The API merges a patch with the current database report inside its transaction, validates the complete result and current reporter membership, and builds audit history from persisted state. Concurrent edits to different fields are preserved; concurrent edits to the same field use the last committed value. Clients do not supply previous values or audit metadata. Repeated unchanged updates and deletions do not duplicate history.

The previous `unicis_set_incident` tool has been replaced by the separate create/update tools. Rebuild the standalone MCP package and restart the client/server process to refresh the tool list.

---

### API Keys

| Tool                    | Description                                                                             |
| ----------------------- | --------------------------------------------------------------------------------------- |
| `unicis_list_api_keys`  | List all API keys for a team (names and IDs — tokens are never returned after creation) |
| `unicis_create_api_key` | Create a new named API key — the token is returned **once only**, store it immediately  |

### Licensed access

The platform checks the current verified team license on each paid operation. Framework status/control mutations need the tier assigned to that framework; API-key creation requires Premium or Ultimate. An existing API key does not bypass these checks, and the MCP process does not cache a plan. License loss preserves authorized base tasks, privacy/risk operations, historical controls and API-key metadata. A deployment can still disable API-key authentication independently.

`LICENSE_REQUIRED` tool errors identify the required tier. Activate or renew the team's license in the platform, then retry the operation; MCP does not automatically retry mutations or activate licenses. Ordinary authorization failures remain distinct. Create a base task first, then call `unicis_update_task_controls` to assign controls. Nonempty legacy `controls` arguments to task creation are rejected before a task is created.

All calls use the configured `API_BEARER_TOKEN` and its team ADMIN context, rather than individual MCP-user permissions. This licensing integration does not change HTTP ingress authentication or the existing transport deployment model.

---

## ⚠️ Not Yet Supported

The following Unicis Platform module is **not yet accessible via MCP**:

| Module                                   | Status                                                                                                                                                                                            |
| ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **IAP — Interactive Awareness Training** | Not yet supported. The awareness program module (course assignments, completion tracking, quiz results, learner reports) does not currently have MCP tool coverage. Planned for a future release. |

---

## 🚀 Setup

### Prerequisites

- Node.js 18+
- A Unicis Platform API key — generate one at **Team Settings → API Keys**

### Install & Build

```bash
cd src/mcp-server
npm install
npm run build
```

### Environment Variables

| Variable           | Required | Description                                                   |
| ------------------ | -------- | ------------------------------------------------------------- |
| `API_BASE_URL`     | ✅       | Your Unicis instance URL, e.g. `https://platform.unicis.tech` |
| `API_BEARER_TOKEN` | ✅       | API key from Team Settings                                    |
| `TRANSPORT`        | optional | `stdio` (default) or `http`                                   |
| `PORT`             | optional | HTTP port when using `http` transport (default: `3000`)       |

---

## 🖥️ Mode 1: Claude Desktop — stdio (local)

Edit `~/Library/Application Support/Claude/claude_desktop_config.json` (macOS) or `%APPDATA%\Claude\claude_desktop_config.json` (Windows):

```json
{
  "mcpServers": {
    "unicis": {
      "command": "node",
      "args": [
        "/absolute/path/to/unicis-platform/src/mcp-server/dist/index.js"
      ],
      "env": {
        "API_BEARER_TOKEN": "your-api-key",
        "API_BASE_URL": "https://platform.unicis.tech"
      }
    }
  }
}
```

Restart Claude Desktop — all `unicis_*` tools will appear automatically.

---

## 🌐 Mode 2: Remote HTTP server (claude.ai web / Cursor / VS Code)

Run the server in HTTP mode on a VPS or your own host:

```bash
TRANSPORT=http \
API_BEARER_TOKEN=your-api-key \
API_BASE_URL=https://platform.unicis.tech \
npm start
```

Then point your MCP client at the server. For Claude Desktop connecting to a remote endpoint via `mcp-remote`:

```json
{
  "mcpServers": {
    "unicis": {
      "command": "npx",
      "args": [
        "-y",
        "mcp-remote",
        "https://mcp.unicis.tech/mcp",
        "--header",
        "Authorization: Bearer your-api-key"
      ]
    }
  }
}
```

> **Tip:** Host behind an nginx reverse proxy at `mcp.unicis.tech` for a clean public URL.

---

## 🛠️ Development

```bash
# Install dependencies
npm install

# Build TypeScript
npm run build

# Check package types plus integration types with the platform's compiler
npm run check-types

# Inspect tools interactively with the MCP Inspector
npx @modelcontextprotocol/inspector \
  -e API_BASE_URL=https://platform.unicis.tech \
  -e API_BEARER_TOKEN=your-key \
  -e TRANSPORT=stdio \
  node dist/index.js
```

From the platform repository root, `npm run test:licensing-mcp` runs the isolated MCP/API/worker licensing integration suite. It requires matching `DATABASE_URL` and `LICENSEGATE_TEST_DATABASE_URL` pointing to an initialized disposable PostgreSQL database on `127.0.0.1`, named `licensegate_test_*`. It creates/deletes its own fixtures and uses no live issuer, email or Fleet service. See [licensing test setup](../../docs/licensegate/licensegate-contract-v1.en.md#isolated-storage-tests).

### Project structure

```
src/
├── index.ts              # HTTP/stdio transport entry point
├── server.ts             # MCP server factory and tool registration
├── services/
│   └── api.ts            # Typed API client (apiGet / apiPost / apiPut / apiPatch / apiDelete)
└── tools/
    ├── tasks.ts           # Task CRUD, comments, attachments, controls
    ├── compliance.ts      # CSC statuses, API key management
    ├── privacy.ts         # RoPA, TIA, PIA tools
    ├── risk.ts            # Risk management tools
    └── incidents.ts       # Incident create, partial update, read and delete
```

---

## 📖 Additional Resources

- [Unicis Platform documentation](https://www.unicis.tech/docs/platform/introduction)
- [Unicis Platform REST API (Swagger UI)](https://platform.unicis.tech/api-docs)
- [MCP specification](https://modelcontextprotocol.io/)
- [Model Context Protocol SDK (TypeScript)](https://github.com/modelcontextprotocol/typescript-sdk)

---

## ✨ Contributing

Contributions are welcome! Please read [CONTRIBUTING.md](CONTRIBUTING.md) before opening a pull request.

- Bug reports should be **reproducible**, **specific**, and **scoped to a single issue**.
- New tools must include typed Zod input schemas and match the Unicis Platform REST API exactly.
- Open a GitHub issue first for any significant new feature.

Please follow our [Code of Conduct](CODE_OF_CONDUCT.md) in all community interactions.

---

## 🤝 Community

- [Discord](https://discord.com/invite/8TwyeD97HD) — live discussion with the open-source community and Unicis team
- [X / Twitter](https://twitter.com/UnicisTech) · [LinkedIn](https://www.linkedin.com/company/unicis-tech-oü/) · [Mastodon](https://mastodon.xyz/@unicis_tech)
- [GitHub Issues](https://github.com/UnicisTech/unicis-mcp-server/issues) — bug reports, feature requests

---

## 🛡️ License

[Apache 2.0 License](LICENSE)
