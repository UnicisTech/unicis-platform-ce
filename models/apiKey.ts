import { prisma } from '@/lib/prisma';
import { createHash, randomBytes } from 'crypto';

interface CreateApiKeyParams {
  name: string;
  teamId: string;
}

export const hashApiKey = (apiKey: string) => {
  return createHash('sha256').update(apiKey).digest('hex');
};

export const generateUniqueApiKey = () => {
  const apiKey = randomBytes(16).toString('hex');

  return [hashApiKey(apiKey), apiKey];
};

export const createApiKey = async (params: CreateApiKeyParams) => {
  const { name, teamId } = params;

  const [hashedKey, apiKey] = generateUniqueApiKey();

  await prisma.apiKey.create({
    data: {
      name,
      hashedKey: hashedKey,
      team: { connect: { id: teamId } },
    },
  });

  return apiKey;
};

export const fetchApiKeys = async (teamId: string) => {
  return prisma.apiKey.findMany({
    where: {
      teamId,
    },
    select: {
      id: true,
      name: true,
      teamId: true,
      createdAt: true,
      updatedAt: true,
      expiresAt: true,
      lastUsedAt: true,
    },
  });
};

export const findApiKeyByHash = async (hashedKey: string) => {
  return prisma.apiKey.findUnique({
    where: { hashedKey },
    include: { team: true },
  });
};

export const deleteApiKey = async (id: string, teamId: string) => {
  return prisma.apiKey.deleteMany({
    where: {
      id,
      teamId,
    },
  });
};
