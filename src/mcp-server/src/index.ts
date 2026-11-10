import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import express from 'express';
import helmet from 'helmet';
import { registerTaskTools } from './tools/tasks.js';
import {
  registerComplianceTools,
  registerApiKeyTools,
} from './tools/compliance.js';
import { registerPrivacyTools } from './tools/privacy.js';
import { registerRiskTools } from './tools/risk.js';
import { registerDocumentationTools } from './tools/documentation.js';
import { registerIncidentTools } from './tools/incidents.js';

// ── Server Setup ─────────────────────────────────────────────────────────────

export const SERVER_INSTRUCTIONS = `Unicis is a GRC platform. Every tool takes the team \`slug\`; most also take a task number.

Modules and plan availability:
- Tasks, RoPA, TIA, PIA, Risk Management and Cybersecurity Controls: all plans.
- Incident Management (unicis_get_incident, unicis_create_incident, unicis_update_incident, unicis_delete_incident): Premium and Ultimate only. A Community team gets a 403 "not included in your plan"; tell the user to upgrade, do not retry.
- Policy Lifecycle Management (unicis_*_document, unicis_*_revision, approvals, share links, acknowledgements): Premium and Ultimate only, same 403 behaviour.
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

const server = new McpServer(
  {
    name: 'unicis-mcp-server',
    version: '1.0.0',
  },
  { instructions: SERVER_INSTRUCTIONS }
);

// Register all tool groups
registerTaskTools(server);
registerComplianceTools(server);
registerApiKeyTools(server);
registerPrivacyTools(server);
registerRiskTools(server);
registerDocumentationTools(server);
registerIncidentTools(server);

// ── HTTP Transport (for claude.ai web / remote access) ───────────────────────

async function runHTTP(): Promise<void> {
  const app = express();
  app.disable('x-powered-by');
  app.use(helmet());
  app.use(express.json());

  // Health check
  app.get('/health', (_req, res) => {
    res.json({ status: 'ok', server: 'unicis-mcp-server', version: '1.0.0' });
  });

  // MCP endpoint — stateless, one transport per request
  app.post('/mcp', async (req, res) => {
    const transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
      enableJsonResponse: true,
    });
    res.on('close', () => transport.close());
    await server.connect(transport);
    await transport.handleRequest(req, res, req.body);
  });

  const port = parseInt(process.env.PORT || '3000', 10);
  app.listen(port, () => {
    // The port is a number parsed from PORT.
    // bearer:disable javascript_lang_logger_leak
    console.error(`Unicis MCP server running on http://localhost:${port}/mcp`);
  });
}

// ── stdio Transport (for Claude Desktop local config) ────────────────────────

async function runStdio(): Promise<void> {
  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error('Unicis MCP server running via stdio');
}

// ── Entry Point ──────────────────────────────────────────────────────────────

const transport = process.env.TRANSPORT || 'stdio';

if (transport === 'http') {
  runHTTP().catch((err) => {
    // Only the message is written; the error object can carry request data.
    // bearer:disable javascript_lang_logger_leak
    console.error(
      'Server error:',
      err instanceof Error ? err.message : 'unknown'
    );
    process.exit(1);
  });
} else {
  runStdio().catch((err) => {
    // Only the message is written; the error object can carry request data.
    // bearer:disable javascript_lang_logger_leak
    console.error(
      'Server error:',
      err instanceof Error ? err.message : 'unknown'
    );
    process.exit(1);
  });
}
