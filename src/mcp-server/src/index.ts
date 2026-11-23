import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import express from 'express';
import helmet from 'helmet';
import { createMcpServer } from './server.js';

// ── Server Setup ─────────────────────────────────────────────────────────────

const server = createMcpServer();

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
