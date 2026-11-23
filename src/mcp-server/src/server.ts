import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { registerTaskTools } from './tools/tasks.js';
import {
  registerComplianceTools,
  registerApiKeyTools,
} from './tools/compliance.js';
import { registerPrivacyTools } from './tools/privacy.js';
import { registerRiskTools } from './tools/risk.js';
import { registerDocumentationTools } from './tools/documentation.js';
import { registerIncidentTools } from './tools/incidents.js';

const SERVER_INSTRUCTIONS = `Unicis is a GRC platform. Every tool takes the team \`slug\`; most also take a task number.

Modules and plan availability:
- Tasks, RoPA, TIA, PIA, Risk Management and Cybersecurity Controls: all plans.
- Incident Management: team members with task read access can read existing reports with unicis_get_incident. Creating, updating and deleting reports require a verified Premium or Ultimate entitlement.
- Policy Lifecycle Management (unicis_*_document, unicis_*_revision, approvals, share links, acknowledgements): verified Premium or Ultimate required. If paid access is denied, direct the user to team licensing.
- Compliance Portal (public trust page built from RoPA, TIA, CSC and published public policies): Premium and Ultimate only. It has no MCP tools yet. Direct users to Team settings > Compliance Portal.

Incident Management rules:
- One flat report per task, referenced as INC-{taskNumber}. Create fails with 409 if a report exists; update fails with 404 if none exists. Call unicis_get_incident first when unsure.
- ReporterId is a current team member's User ID, not a TeamMember ID. Dates are YYYY-MM-DD; detection cannot be in the future (UTC).
- unicis_update_incident sends only the fields in "changes". An empty string clears an optional text or handling-date field. Required fields cannot be cleared.

Policy Lifecycle rules:
- Revisions are immutable. A revision moves DRAFT > IN_REVIEW > VALIDATED > PUBLISHED. A MAJOR revision needs approval from every assigned approver; an author cannot approve their own revision. A MINOR revision may be published directly.
- Publishing, archiving and revoking a share link need confirm: true. Ask the user before setting it.
- No tool can create or confirm an acknowledgement. That is a human action.

General:
- Permissions follow the caller's team role: Auditors read only, Members cannot write documents, Owner and Admin can write.
- Never invent IDs. List or get first. A tool that writes nothing returns an error, so report it rather than claiming success.`;

/** Registration is independent of transport startup and never caches a plan. */
export function createMcpServer(): McpServer {
  const server = new McpServer(
    { name: 'unicis-mcp-server', version: '1.0.0' },
    { instructions: SERVER_INSTRUCTIONS }
  );
  registerTaskTools(server);
  registerComplianceTools(server);
  registerApiKeyTools(server);
  registerPrivacyTools(server);
  registerRiskTools(server);
  registerDocumentationTools(server);
  registerIncidentTools(server);
  return server;
}
