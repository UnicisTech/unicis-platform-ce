import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { registerTaskTools } from './tools/tasks.js';
import {
  registerComplianceTools,
  registerApiKeyTools,
} from './tools/compliance.js';
import { registerPrivacyTools } from './tools/privacy.js';
import { registerRiskTools } from './tools/risk.js';

/** Registration is independent of transport startup and never caches a plan. */
export function createMcpServer(): McpServer {
  const server = new McpServer({ name: 'unicis-mcp-server', version: '1.0.0' });
  registerTaskTools(server);
  registerComplianceTools(server);
  registerApiKeyTools(server);
  registerPrivacyTools(server);
  registerRiskTools(server);
  return server;
}
