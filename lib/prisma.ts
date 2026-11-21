import 'dotenv/config';

import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../prisma/generated/client';

const createPrismaClient = () =>
  new PrismaClient({
    // The installed adapter normalizes timestamptz offsets as UTC; require UTC
    // on every connection so license deadlines/clock floors keep their instant.
    adapter: new PrismaPg({
      connectionString: process.env.DATABASE_URL!,
      options: '-c timezone=UTC',
    }),
    log: ['error'],
    omit: {
      teamLicense: { keyCiphertext: true, verifiedToken: true },
    },
  });

declare global {
  // allow global `var` declarations
  var prisma: ReturnType<typeof createPrismaClient> | undefined;
}

export const prisma = global.prisma || createPrismaClient();

if (process.env.NODE_ENV !== 'production') global.prisma = prisma;
