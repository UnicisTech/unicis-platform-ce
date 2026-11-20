import { verifyPassword } from '@/lib/auth';
import { isBusinessEmail } from '@/lib/email/utils';
import env from '@/lib/env';
import { prisma } from '@/lib/prisma';
import { PrismaAdapter } from '@next-auth/prisma-adapter';
import { Role } from '@/generated/browser';
import { getAccount } from 'models/account';
import { getTeam } from 'models/team';
import { ensureTeamMember } from 'models/membership';
import { TeamQuotaError } from '@/lib/licensing/quotas';
import { createUser, getUser } from 'models/user';
import NextAuth, { Account, NextAuthOptions, Profile, User } from 'next-auth';
import BoxyHQSAMLProvider from 'next-auth/providers/boxyhq-saml';
import CredentialsProvider from 'next-auth/providers/credentials';
// import EmailProvider from 'next-auth/providers/email';
import GitHubProvider from 'next-auth/providers/github';
import GoogleProvider from 'next-auth/providers/google';
import { isAuthProviderEnabled } from '@/lib/auth';
import { validateRecaptcha } from '@/lib/recaptcha';
import rateLimit from '@/lib/rate-limit';
import { getIpAddress } from '@/lib/utils';
import { sessionTokenCookieName } from '@/lib/cookie';
// import { sendMagicLink } from '@/lib/email/sendMagicLink';

// @next-auth/prisma-adapter@1.0.7 (latest — next-auth v4 is maintenance-only)
// types its PrismaClient param against the default `@prisma/client` output
// location. This project generates its client to a custom path
// (see prisma/schema.prisma `output`), so it's a structurally-identical but
// nominally distinct type; cast to the adapter's own param type rather than
// widening to `any`.
const adapter = PrismaAdapter(
  prisma as unknown as Parameters<typeof PrismaAdapter>[0]
);

const providers: NextAuthOptions['providers'] = [];

const limiter = rateLimit({
  interval: 60 * 1000, // 60 seconds
  uniqueTokenPerInterval: 500, // Max 500 requests per second
});

if (isAuthProviderEnabled('credentials')) {
  providers.push(
    CredentialsProvider({
      id: 'credentials',
      credentials: {
        email: { type: 'email' },
        password: { type: 'password' },
        recaptchaToken: { type: 'text' },
      },
      async authorize(credentials, req) {
        try {
          await limiter.check(5, getIpAddress(req as any)); // 5 requests per minute for IP address
        } catch {
          throw new Error('auth-limited');
        }

        if (!credentials) {
          throw new Error('no-credentials');
        }

        const { email, password, recaptchaToken } = credentials;

        await validateRecaptcha(recaptchaToken);

        if (!email || !password) {
          return null;
        }

        const user = await getUser({ email });

        if (!user) {
          throw new Error('invalid-credentials');
        }

        if (env.confirmEmail && !user.emailVerified) {
          throw new Error('confirm-your-email');
        }

        const hasValidPassword = await verifyPassword(
          password,
          user?.password as string
        );

        if (!hasValidPassword) {
          throw new Error('invalid-credentials');
        }

        return {
          id: user.id,
          name: user.name,
          email: user.email,
        };
      },
    })
  );
}

if (isAuthProviderEnabled('github')) {
  providers.push(
    GitHubProvider({
      clientId: env.github.clientId,
      clientSecret: env.github.clientSecret,
      allowDangerousEmailAccountLinking: true,
    })
  );
}

if (isAuthProviderEnabled('google')) {
  providers.push(
    GoogleProvider({
      clientId: env.google.clientId,
      clientSecret: env.google.clientSecret,
      allowDangerousEmailAccountLinking: true,
    })
  );
}

if (isAuthProviderEnabled('saml')) {
  providers.push(
    BoxyHQSAMLProvider({
      authorization: { params: { scope: '' } },
      issuer: env.jackson.selfHosted ? env.jackson.externalUrl : env.appUrl,
      clientId: 'dummy',
      clientSecret: 'dummy',
      allowDangerousEmailAccountLinking: true,
      httpOptions: {
        timeout: 30000,
      },
    })
  );
}

// if (isAuthProviderEnabled('email')) {
//   providers.push(
//     EmailProvider({
//       sendVerificationRequest: async ({ identifier, url }) => {
//         // TODO: should be tested
//         sendMagicLink(identifier, url)
//       },
//     }),
//   );
// }

const useSecureCookie = env.appUrl.startsWith('https://');

export const authOptions: NextAuthOptions = {
  adapter,
  providers,
  pages: {
    signIn: '/auth/login',
    verifyRequest: '/auth/verify-request',
  },
  session: {
    strategy: 'jwt',
  },
  cookies: {
    sessionToken: {
      name: sessionTokenCookieName,
      options: {
        httpOnly: true,
        sameSite: 'lax',
        path: '/',
        secure: useSecureCookie,
      },
    },
  },
  secret: env.nextAuth.secret,
  callbacks: {
    async signIn({ user, account, profile }) {
      if (!user || !user.email || !account) {
        return false;
      }

      if (env.disableNonBusinessEmailSignup && !isBusinessEmail(user.email)) {
        return '/auth/login?error=allow-only-work-email';
      }

      // Login via email and password
      if (account?.provider === 'credentials') {
        return true;
      }

      const existingUser = await getUser({ email: user.email });

      // Login via email (Magic Link)
      if (account?.provider === 'email') {
        return existingUser ? true : false;
      }

      // First time users
      if (!existingUser) {
        const [firstName, lastName] = user.name?.split(' ') || ['', ''];

        const newUser = await createUser({
          name: `${user.name}`,
          firstName: firstName,
          lastName: lastName,
          email: `${user.email}`,
        });

        await linkAccount(newUser, account);

        if (account.provider === 'boxyhq-saml' && profile) {
          return linkToTeam(profile, newUser.id);
        }

        return true;
      }

      // Existing users reach here
      const linkedAccount = await getAccount({ userId: existingUser.id });

      if (!linkedAccount) {
        await linkAccount(existingUser, account);
      }

      if (account.provider === 'boxyhq-saml' && profile) {
        return linkToTeam(profile, existingUser.id);
      }

      return true;
    },

    async jwt({ token, user, trigger, session, account }) {
      if (trigger === 'update' && session?.user.name) {
        const updateUsername = { ...user, name: session.user.name };
        return { ...token, ...updateUsername };
      }

      if (user) {
        token.sub = user.id; // Dont remove I used this to sync auth with fleet api
      }

      if (account && account.access_token) {
        token.accessToken = account.access_token;
      }

      return { ...token, ...user };
    },

    async session({ session, token }) {
      if (token && session) {
        session.token = token.accessToken;
        session.user.id = token.sub as string;
      }

      return { ...session, token: token };
    },
  },
};

export default NextAuth(authOptions);

const linkToTeam = async (profile: Profile, userId: string) => {
  const team = await getTeam({
    id: profile.requested.tenant,
  });

  // Sort out roles
  const roles = profile.roles || profile.groups || [];
  let userRole: Role = team.defaultRole || Role.MEMBER;

  for (let role of roles) {
    if (env.groupPrefix) {
      role = role.replace(env.groupPrefix, '');
    }
    // Owner > Admin > Member
    if (
      role.toUpperCase() === Role.ADMIN &&
      userRole.toUpperCase() !== Role.OWNER.toUpperCase()
    ) {
      userRole = Role.ADMIN;
      continue;
    }
    if (role.toUpperCase() === Role.OWNER) {
      userRole = Role.OWNER;
      break;
    }
  }

  try {
    await ensureTeamMember(team.id, userId, userRole);
    return true;
  } catch (error) {
    if (error instanceof TeamQuotaError)
      return '/auth/login?error=team-quota-exceeded';
    throw error;
  }
};

const linkAccount = async (user: User, account: Account) => {
  if (adapter.linkAccount) {
    return await adapter.linkAccount({
      providerAccountId: account.providerAccountId,
      userId: user.id,
      provider: account.provider,
      type: 'oauth',
      scope: account.scope,
      token_type: account.token_type,
      access_token: account.access_token,
    });
  }
};
