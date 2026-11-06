import type { Prisma } from '@/generated/client';
import { runSerializableTransaction } from '@/lib/prisma-transaction';
import { purgeTeam } from '@/lib/compliance-portal/cache';

type PropertiesMutation = (
  properties: Prisma.JsonValue,
  tx: Prisma.TransactionClient
) => Prisma.InputJsonValue | Promise<Prisma.InputJsonValue>;

export const updateTaskPropertiesBySlugAndNumber = async ({
  slug,
  taskNumber,
  mutate,
}: {
  slug: string;
  taskNumber: number;
  mutate: PropertiesMutation;
}) =>
  runSerializableTransaction(async (tx) => {
    const task = await tx.task.findFirst({
      where: {
        taskNumber,
        team: { slug },
      },
      select: {
        id: true,
        properties: true,
      },
    });

    if (!task) {
      return null;
    }

    const updated = await tx.task.update({
      where: { id: task.id },
      data: { properties: await mutate(task.properties, tx) },
    });
    // RoPA/TIA data feeds the public Compliance Portal
    purgeTeam(updated.teamId);
    return updated;
  });

export const updateTaskPropertiesById = async ({
  taskId,
  mutate,
}: {
  taskId: number;
  mutate: PropertiesMutation;
}) =>
  runSerializableTransaction(async (tx) => {
    const task = await tx.task.findUnique({
      where: { id: taskId },
      select: { properties: true },
    });

    if (!task) {
      return null;
    }

    const updated = await tx.task.update({
      where: { id: taskId },
      data: { properties: await mutate(task.properties, tx) },
    });
    purgeTeam(updated.teamId);
    return updated;
  });

type TeamPropertiesMutation<Result> = (properties: Prisma.JsonValue) => {
  properties?: Prisma.InputJsonValue;
  result: Result;
};

export const updateTeamPropertiesBySlug = async <Result>({
  slug,
  mutate,
}: {
  slug: string;
  mutate: TeamPropertiesMutation<Result>;
}): Promise<Result> =>
  runSerializableTransaction(async (tx) => {
    const team = await tx.team.findUniqueOrThrow({
      where: { slug },
      select: { id: true, properties: true },
    });
    const mutation = mutate(team.properties);

    if (mutation.properties) {
      await tx.team.update({
        where: { slug },
        data: { properties: mutation.properties },
      });
      // CSC statuses feed the public Compliance Portal
      purgeTeam(team.id);
    }

    return mutation.result;
  });
