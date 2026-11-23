import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import {
  apiDeleteWithBody,
  apiGet,
  apiGetText,
  apiPost,
  apiPut,
} from '../services/api.js';

/**
 * Policy Hub (Policy Lifecycle Management) tools. Rules (spec 14):
 *  - no tool can create or confirm an acknowledgement (a human action)
 *  - publish, archive and revoke require an explicit `confirm: true`
 *  - a tool fails clearly when nothing was written
 *  - the permission matrix is enforced by the platform API, not here
 */

const slugArg = z.string().describe("Team slug, e.g. 'unicis'");
const docArg = z.string().uuid().describe('Document id');
const revisionArg = z.string().uuid().describe('Revision id');

const LIFECYCLE = `Lifecycle: a revision moves DRAFT -> IN_REVIEW -> VALIDATED -> PUBLISHED. A MINOR revision may be published directly (no approval, existing acknowledgements stay valid) unless the team requires approval for minor revisions. A MAJOR revision must be approved by every assigned approver before publishing and asks everyone to acknowledge again. An author cannot approve their own revision when segregation of duties is on. Published content is never edited: saving creates a new revision.`;

const ok = (text: string) => ({ content: [{ type: 'text' as const, text }] });
const fail = (text: string) => ({
  isError: true as const,
  content: [{ type: 'text' as const, text }],
});
const json = (value: unknown) => ok(JSON.stringify(value, null, 2));

const base = (slug: string) => `/api/teams/${slug}/documentation`;

const readOnly = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: false,
};
const write = {
  readOnlyHint: false,
  destructiveHint: false,
  idempotentHint: false,
  openWorldHint: false,
};
const destructive = { ...write, destructiveHint: true };

type DocSummary = {
  id: string;
  title: string;
  type: string;
  classification: string;
  status: string;
  version: number;
  reviewDate: string | null;
  reviewOverdue: boolean;
};

export function registerDocumentationTools(server: McpServer): void {
  server.registerTool(
    'unicis_list_documents',
    {
      title: 'List Documents',
      description: `List Policy Hub documents (policies, procedures, plans, registers...). Members only see published documents; drafts and in-review revisions are hidden from them.\n\n${LIFECYCLE}`,
      inputSchema: z
        .object({
          slug: slugArg,
          type: z
            .enum([
              'POLICY',
              'PROCEDURE',
              'PROCESS',
              'PLAN',
              'REGISTER',
              'RECORD',
              'REPORT',
              'TEMPLATE',
            ])
            .optional(),
          classification: z
            .enum(['PUBLIC', 'INTERNAL', 'CONFIDENTIAL', 'RESTRICTED'])
            .optional(),
          status: z.enum(['DRAFT', 'PUBLISHED', 'ARCHIVED']).optional(),
          search: z.string().optional(),
          page: z.number().int().min(1).optional(),
        })
        .strict(),
      annotations: readOnly,
    },
    async ({ slug, ...filters }) => {
      const qs = new URLSearchParams();
      Object.entries(filters).forEach(
        ([k, v]) => v !== undefined && qs.set(k, String(v))
      );
      const data = await apiGet<{
        items: DocSummary[];
        total: number;
        page: number;
        pageSize: number;
      }>(`${base(slug)}?${qs.toString()}`);
      if (!data.items.length)
        return ok('No documents match the given filters.');
      const lines = data.items.map(
        (d) =>
          `- ${d.title} (${d.type}, v${d.version}) — ${d.status}, ${d.classification}${d.reviewOverdue ? ', REVIEW OVERDUE' : ''}\n  id: ${d.id}`
      );
      return ok(
        `${data.total} documents (page ${data.page}, ${data.pageSize} per page)\n\n${lines.join('\n')}`
      );
    }
  );

  server.registerTool(
    'unicis_get_document',
    {
      title: 'Get Document',
      description:
        'Get a document with its current revision (open draft for editors, otherwise the published one), or a chosen revision.',
      inputSchema: z
        .object({
          slug: slugArg,
          docId: docArg,
          revisionId: revisionArg.optional(),
        })
        .strict(),
      annotations: readOnly,
    },
    async ({ slug, docId, revisionId }) => {
      const doc = await apiGet<Record<string, unknown>>(
        `${base(slug)}/${docId}`
      );
      if (revisionId) {
        const revision = await apiGet(
          `${base(slug)}/${docId}/revisions/${revisionId}`
        );
        return json({ ...doc, selectedRevision: revision });
      }
      return json(doc);
    }
  );

  server.registerTool(
    'unicis_list_revisions',
    {
      title: 'List Revisions',
      description:
        'List revisions with status, kind (MINOR/MAJOR), author and changelog.',
      inputSchema: z.object({ slug: slugArg, docId: docArg }).strict(),
      annotations: readOnly,
    },
    async ({ slug, docId }) =>
      json(await apiGet(`${base(slug)}/${docId}/revisions`))
  );

  server.registerTool(
    'unicis_diff_revisions',
    {
      title: 'Diff Revisions',
      description:
        'Line and word level differences of title and content between two revisions.',
      inputSchema: z
        .object({
          slug: slugArg,
          docId: docArg,
          from: revisionArg,
          to: revisionArg,
        })
        .strict(),
      annotations: readOnly,
    },
    async ({ slug, docId, from, to }) =>
      json(await apiGet(`${base(slug)}/${docId}/diff?from=${from}&to=${to}`))
  );

  server.registerTool(
    'unicis_create_document',
    {
      title: 'Create Document',
      description: `Create a draft document, optionally from a template (empty, information-security-policy, incident-report, vulnerability-report, acceptable-use-policy, access-control-policy, backup-recovery-policy, data-protection-policy, incident-response-procedure, business-continuity-plan, supplier-security-policy, change-management-procedure, data-retention-policy, cryptography-policy). Owner/Admin only.\n\n${LIFECYCLE}`,
      inputSchema: z
        .object({
          slug: slugArg,
          title: z.string().min(1).max(200),
          templateKey: z.string().optional(),
          type: z
            .enum([
              'POLICY',
              'PROCEDURE',
              'PROCESS',
              'PLAN',
              'REGISTER',
              'RECORD',
              'REPORT',
              'TEMPLATE',
            ])
            .optional(),
          classification: z
            .enum(['PUBLIC', 'INTERNAL', 'CONFIDENTIAL', 'RESTRICTED'])
            .optional(),
          language: z
            .enum(['en', 'fr', 'de', 'es', 'it', 'ja', 'pt'])
            .optional(),
        })
        .strict(),
      annotations: write,
    },
    async ({ slug, ...body }) => {
      const doc = await apiPost<{ id?: string; slug?: string }>(
        base(slug),
        body
      );
      if (!doc?.id)
        return fail(
          'The platform did not confirm that the document was created.'
        );
      return ok(`Created draft document "${body.title}" (id: ${doc.id}).`);
    }
  );

  server.registerTool(
    'unicis_create_revision',
    {
      title: 'Create Revision',
      description: `Save new content as a revision. Fails when nothing changed. A MAJOR revision needs a changelog and must be approved before publishing. Pass baseVersionNumber to detect concurrent edits.\n\n${LIFECYCLE}`,
      inputSchema: z
        .object({
          slug: slugArg,
          docId: docArg,
          title: z.string().min(1).max(200),
          content: z
            .string()
            .describe('Markdown content in the document language'),
          changelog: z.string().optional(),
          kind: z.enum(['MINOR', 'MAJOR']).default('MINOR'),
          baseVersionNumber: z.number().int().positive().optional(),
        })
        .strict(),
      annotations: write,
    },
    async ({ slug, docId, ...body }) => {
      const result = await apiPost<{
        unchanged: boolean;
        revision: { id?: string; versionNumber?: number } | null;
      }>(`${base(slug)}/${docId}/revisions`, body);
      if (result.unchanged || !result.revision) {
        return fail(
          'Nothing was written: the content is identical to the current revision.'
        );
      }
      return ok(
        `Saved revision v${result.revision.versionNumber} (${body.kind}). id: ${result.revision.id}`
      );
    }
  );

  server.registerTool(
    'unicis_set_classification',
    {
      title: 'Set Classification',
      description:
        'Set the classification (PUBLIC, INTERNAL, CONFIDENTIAL, RESTRICTED). Moving away from PUBLIC switches public visibility off; CONFIDENTIAL revokes open links; RESTRICTED revokes all share links.',
      inputSchema: z
        .object({
          slug: slugArg,
          docId: docArg,
          classification: z.enum([
            'PUBLIC',
            'INTERNAL',
            'CONFIDENTIAL',
            'RESTRICTED',
          ]),
        })
        .strict(),
      annotations: write,
    },
    async ({ slug, docId, classification }) => {
      await apiPut(`${base(slug)}/${docId}`, { classification });
      return ok(`Classification set to ${classification}.`);
    }
  );

  server.registerTool(
    'unicis_assign_approvers',
    {
      title: 'Assign Approvers',
      description:
        'Replace the approvers and auditors of a document with the given user ids. Users with the AUDITOR team role cannot be approvers.',
      inputSchema: z
        .object({
          slug: slugArg,
          docId: docArg,
          approverIds: z.array(z.string().uuid()),
          auditorIds: z.array(z.string().uuid()).default([]),
        })
        .strict(),
      annotations: write,
    },
    async ({ slug, docId, approverIds, auditorIds }) => {
      const result = await apiPut<unknown[]>(
        `${base(slug)}/${docId}/approvers`,
        { approverIds, auditorIds }
      );
      return ok(
        `Assigned ${approverIds.length} approvers and ${auditorIds.length} auditors (${result.length} saved).`
      );
    }
  );

  server.registerTool(
    'unicis_submit_for_approval',
    {
      title: 'Submit For Approval',
      description: `Send a draft revision to its assigned approvers. Needs at least one approver other than the author and a changelog.\n\n${LIFECYCLE}`,
      inputSchema: z
        .object({
          slug: slugArg,
          docId: docArg,
          revisionId: revisionArg,
          changelog: z.string().optional(),
        })
        .strict(),
      annotations: write,
    },
    async ({ slug, docId, revisionId, changelog }) => {
      const r = await apiPost<{ status?: string }>(
        `${base(slug)}/${docId}/revisions/${revisionId}/submit`,
        { changelog }
      );
      if (r?.status !== 'IN_REVIEW')
        return fail(
          `The revision was not moved to review (status: ${r?.status ?? 'unknown'}).`
        );
      return ok('Submitted for approval. Status: IN_REVIEW.');
    }
  );

  server.registerTool(
    'unicis_decide_approval',
    {
      title: 'Decide Approval',
      description:
        'Approve or request changes on a revision in review. Assigned approvers only; a comment is required to request changes. Authors cannot approve their own revision.',
      inputSchema: z
        .object({
          slug: slugArg,
          docId: docArg,
          revisionId: revisionArg,
          decision: z.enum(['APPROVED', 'REJECTED']),
          comment: z.string().optional(),
        })
        .strict(),
      annotations: write,
    },
    async ({ slug, docId, revisionId, decision, comment }) => {
      const r = await apiPost<{ status: string }>(
        `${base(slug)}/${docId}/revisions/${revisionId}/decision`,
        { decision, comment }
      );
      return ok(
        `Decision recorded (${decision}). Revision status: ${r.status}.`
      );
    }
  );

  server.registerTool(
    'unicis_publish_revision',
    {
      title: 'Publish Revision',
      description: `Publish a VALIDATED revision, or a MINOR draft when minor revisions need no approval. A major revision cannot be published until all approvers approved. Requires confirm: true.\n\n${LIFECYCLE}`,
      inputSchema: z
        .object({
          slug: slugArg,
          docId: docArg,
          revisionId: revisionArg,
          confirm: z.boolean().describe('Must be true to publish'),
        })
        .strict(),
      annotations: destructive,
    },
    async ({ slug, docId, revisionId, confirm }) => {
      if (confirm !== true)
        return fail(
          'Publishing requires confirm: true. Nothing was published.'
        );
      const r = await apiPost<{ published?: boolean; versionNumber?: number }>(
        `${base(slug)}/${docId}/revisions/${revisionId}/publish`,
        { confirm: true }
      );
      if (!r?.published)
        return fail('The platform did not confirm publication.');
      return ok(`Published v${r.versionNumber}.`);
    }
  );

  server.registerTool(
    'unicis_archive_document',
    {
      title: 'Archive Document',
      description:
        'Archive a document: no new revisions or share links, active share links are revoked and visibility becomes PRIVATE. Requires confirm: true.',
      inputSchema: z
        .object({ slug: slugArg, docId: docArg, confirm: z.boolean() })
        .strict(),
      annotations: destructive,
    },
    async ({ slug, docId, confirm }) => {
      if (confirm !== true)
        return fail('Archiving requires confirm: true. Nothing was archived.');
      await apiPost(`${base(slug)}/${docId}/archive`, { confirm: true });
      return ok('Document archived.');
    }
  );

  server.registerTool(
    'unicis_link_document_to_tasks',
    {
      title: 'Link Document To Tasks',
      description:
        'Link a document to one or many tasks (by task number). Already linked tasks are skipped.',
      inputSchema: z
        .object({
          slug: slugArg,
          docId: docArg,
          taskNumbers: z.array(z.number().int().positive()).min(1).max(200),
        })
        .strict(),
      annotations: write,
    },
    async ({ slug, docId, taskNumbers }) => {
      const r = await apiPost<{ created: number; skipped: number }>(
        `${base(slug)}/${docId}/tasks`,
        { taskNumbers }
      );
      if (r.created === 0)
        return fail(
          `Nothing was written: all ${r.skipped} tasks were already linked.`
        );
      return ok(`Linked ${r.created} tasks, ${r.skipped} were already linked.`);
    }
  );

  server.registerTool(
    'unicis_link_task_to_documents',
    {
      title: 'Link Task To Documents',
      description: 'Link a task to one or many documents.',
      inputSchema: z
        .object({
          slug: slugArg,
          taskNumber: z.number().int().positive(),
          docIds: z.array(z.string().uuid()).min(1).max(200),
        })
        .strict(),
      annotations: write,
    },
    async ({ slug, taskNumber, docIds }) => {
      const r = await apiPost<{ created: number; skipped: number }>(
        `/api/teams/${slug}/tasks/${taskNumber}/documentation`,
        { docIds }
      );
      if (r.created === 0)
        return fail(
          `Nothing was written: all ${r.skipped} documents were already linked.`
        );
      return ok(
        `Linked ${r.created} documents, ${r.skipped} were already linked.`
      );
    }
  );

  server.registerTool(
    'unicis_unlink_document_from_task',
    {
      title: 'Unlink Document From Task',
      description:
        'Remove a manual (REFERENCE) link. System links created by approval or review workflows cannot be removed.',
      inputSchema: z
        .object({
          slug: slugArg,
          docId: docArg,
          taskNumber: z.number().int().positive(),
        })
        .strict(),
      annotations: write,
    },
    async ({ slug, docId, taskNumber }) => {
      const r = await apiDeleteWithBody<{ removed: number }>(
        `${base(slug)}/${docId}/tasks`,
        { taskNumber }
      );
      if (!r?.removed) return fail('Nothing was removed.');
      return ok('Link removed.');
    }
  );

  server.registerTool(
    'unicis_list_document_tasks',
    {
      title: 'List Document Tasks',
      description:
        'Tasks linked to a document (give docId), or documents linked to a task (give taskNumber).',
      inputSchema: z
        .object({
          slug: slugArg,
          docId: docArg.optional(),
          taskNumber: z.number().int().positive().optional(),
        })
        .strict()
        .refine((v) => !!v.docId !== !!v.taskNumber, {
          message: 'Give exactly one of docId or taskNumber',
        }),
      annotations: readOnly,
    },
    async ({ slug, docId, taskNumber }) =>
      json(
        docId
          ? await apiGet(`${base(slug)}/${docId}/tasks`)
          : await apiGet(`/api/teams/${slug}/tasks/${taskNumber}/documentation`)
      )
  );

  server.registerTool(
    'unicis_create_share_link',
    {
      title: 'Create Share Link',
      description:
        'Create an OPEN link (Public/Internal documents) or a ROSTER link (up to Confidential). Restricted documents cannot be shared. The URL is shown once. Acknowledgements are a human action through the emailed link; this tool cannot create or confirm one.',
      inputSchema: z
        .object({
          slug: slugArg,
          docId: docArg,
          mode: z.enum(['OPEN', 'ROSTER']),
          revisionId: revisionArg.nullable().optional(),
          expiresAt: z.string().datetime().nullable().optional(),
        })
        .strict(),
      annotations: write,
    },
    async ({ slug, docId, ...body }) => {
      const link = await apiPost<{ id?: string; url?: string }>(
        `${base(slug)}/${docId}/share-links`,
        body
      );
      if (!link?.id)
        return fail('The platform did not confirm that the link was created.');
      return ok(
        `Share link created (id: ${link.id}).${link.url ? `\nURL (shown once): ${link.url}` : ''}`
      );
    }
  );

  server.registerTool(
    'unicis_revoke_share_link',
    {
      title: 'Revoke Share Link',
      description:
        'Revoke a share link immediately. Acknowledgements already collected are kept. Requires confirm: true.',
      inputSchema: z
        .object({
          slug: slugArg,
          docId: docArg,
          shareLinkId: z.string().uuid(),
          confirm: z.boolean(),
        })
        .strict(),
      annotations: destructive,
    },
    async ({ slug, docId, shareLinkId, confirm }) => {
      if (confirm !== true)
        return fail('Revoking requires confirm: true. Nothing was revoked.');
      const r = await apiDeleteWithBody<{ revoked?: boolean }>(
        `${base(slug)}/${docId}/share-links`,
        { shareLinkId, confirm: true }
      );
      if (!r?.revoked)
        return fail('The platform did not confirm the revocation.');
      return ok('Share link revoked.');
    }
  );

  server.registerTool(
    'unicis_list_acknowledgements',
    {
      title: 'List Acknowledgements',
      description:
        'Acknowledgement status and evidence (name, email, version, source, timestamps, content hash). Owner, Admin and Auditor only.',
      inputSchema: z
        .object({
          slug: slugArg,
          docId: docArg,
          status: z.enum(['pending', 'confirmed', 'expired']).optional(),
          source: z.enum(['LINK_OPEN', 'LINK_ROSTER', 'IN_APP']).optional(),
          version: z.number().int().positive().optional(),
        })
        .strict(),
      annotations: readOnly,
    },
    async ({ slug, docId, ...filters }) => {
      const qs = new URLSearchParams();
      Object.entries(filters).forEach(
        ([k, v]) => v !== undefined && qs.set(k, String(v))
      );
      return json(
        await apiGet(`${base(slug)}/${docId}/acknowledgements?${qs.toString()}`)
      );
    }
  );

  server.registerTool(
    'unicis_export_document',
    {
      title: 'Export Document',
      description:
        'Export a revision. md and html are returned as text; pdf, docx and odt are binary, so a download URL path is returned instead. The footer shows only the export date and version.',
      inputSchema: z
        .object({
          slug: slugArg,
          docId: docArg,
          revisionId: revisionArg.optional(),
          format: z.enum(['pdf', 'docx', 'odt', 'md', 'html']),
        })
        .strict(),
      annotations: readOnly,
    },
    async ({ slug, docId, revisionId, format }) => {
      const qs = new URLSearchParams({
        format,
        ...(revisionId ? { revisionId } : {}),
      }).toString();
      const path = `${base(slug)}/${docId}/export?${qs}`;
      if (format === 'md' || format === 'html')
        return ok(await apiGetText(path));
      return ok(
        `Binary ${format.toUpperCase()} export. Download with your API key from: ${path}`
      );
    }
  );
}
