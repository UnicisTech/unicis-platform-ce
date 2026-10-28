import {
  documentationRoute,
  body,
  ok,
  queryString,
} from '@/lib/documentation/api';
import {
  linkTasksSchema,
  unlinkTaskSchema,
} from '@/lib/validation/documentation';
import {
  findVisibleDocument,
  linkDocumentationToTasks,
  listTasksForDocumentation,
  resolveTaskIdsByNumber,
  unlinkDocumentationFromTask,
} from 'models/documentation';
import { DocumentationError } from 'models/documentation-core';
import { isAllowed } from 'models/user';

// Linking is a task edit: documentation:read plus the existing task:update.
const assertTaskEdit = (role: Parameters<typeof isAllowed>[0]) => {
  if (!isAllowed(role, 'task', 'update')) {
    throw new DocumentationError('FORBIDDEN', 403);
  }
};

export default documentationRoute({
  GET: async (req, res, ctx) =>
    ok(
      res,
      await listTasksForDocumentation(ctx, queryString(req.query.docId)!)
    ),
  POST: async (req, res, ctx, member) => {
    assertTaskEdit(member.role);
    const input = body(linkTasksSchema, req, res);
    if (!input) return;
    const docId = queryString(req.query.docId)!;
    await findVisibleDocument(ctx, docId);
    const tasks = await resolveTaskIdsByNumber(ctx.teamId, input.taskNumbers);
    return ok(
      res,
      await linkDocumentationToTasks(ctx, {
        documentationId: docId,
        taskIds: tasks.map((t) => t.id),
      })
    );
  },
  DELETE: async (req, res, ctx, member) => {
    assertTaskEdit(member.role);
    const input = body(unlinkTaskSchema, req, res);
    if (!input) return;
    const [task] = await resolveTaskIdsByNumber(ctx.teamId, [input.taskNumber]);
    return ok(
      res,
      await unlinkDocumentationFromTask(
        ctx,
        queryString(req.query.docId)!,
        task.id
      )
    );
  },
});
