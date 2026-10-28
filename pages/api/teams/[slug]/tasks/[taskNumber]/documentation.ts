import {
  documentationRoute,
  body,
  ok,
  queryString,
} from '@/lib/documentation/api';
import {
  linkDocsSchema,
  unlinkDocSchema,
} from '@/lib/validation/documentation';
import {
  getDocumentationsForTask,
  linkTaskToDocumentations,
  resolveTaskIdsByNumber,
  unlinkDocumentationFromTask,
} from 'models/documentation';
import { DocumentationError } from 'models/documentation-core';
import { isAllowed } from 'models/user';

const taskIdOf = async (teamId: string, raw: string | undefined) => {
  const taskNumber = Number(raw);
  if (!Number.isInteger(taskNumber) || taskNumber < 1) {
    throw new DocumentationError('INVALID_TASK_NUMBER', 400);
  }
  const [task] = await resolveTaskIdsByNumber(teamId, [taskNumber]);
  return task.id;
};

export default documentationRoute({
  GET: async (req, res, ctx) =>
    ok(
      res,
      await getDocumentationsForTask(
        ctx,
        await taskIdOf(ctx.teamId, queryString(req.query.taskNumber))
      )
    ),
  POST: async (req, res, ctx, member) => {
    if (!isAllowed(member.role, 'task', 'update'))
      throw new DocumentationError('FORBIDDEN', 403);
    const input = body(linkDocsSchema, req, res);
    if (!input) return;
    const taskId = await taskIdOf(
      ctx.teamId,
      queryString(req.query.taskNumber)
    );
    return ok(
      res,
      await linkTaskToDocumentations(ctx, {
        taskId,
        documentationIds: input.docIds,
      })
    );
  },
  DELETE: async (req, res, ctx, member) => {
    if (!isAllowed(member.role, 'task', 'update'))
      throw new DocumentationError('FORBIDDEN', 403);
    const input = body(unlinkDocSchema, req, res);
    if (!input) return;
    const taskId = await taskIdOf(
      ctx.teamId,
      queryString(req.query.taskNumber)
    );
    return ok(res, await unlinkDocumentationFromTask(ctx, input.docId, taskId));
  },
});
