import APIKeysContainer from '@/components/apiKey/APIKeysContainer';
import { GetServerSidePropsContext } from 'next';
import { serverSideTranslations } from 'next-i18next/serverSideTranslations';
import { getSession } from '@/lib/session';
import { getApiKeyMembership } from '@/lib/api-keys/access';
import { isAllowed } from '@/lib/permissions';
import env from '@/lib/env';

const APIKeys = ({ teamFeatures }) => {
  return <APIKeysContainer teamFeatures={teamFeatures} />;
};

export async function getServerSideProps(context: GetServerSidePropsContext) {
  const { locale, req, res, query } = context;

  if (!env.teamFeatures.apiKey) return { notFound: true as const };
  const session = await getSession(req, res);
  const slug = query.slug;
  if (
    !session?.user?.id ||
    typeof slug !== 'string' ||
    !slug ||
    slug.length > 256
  )
    return { notFound: true as const };
  const member = await getApiKeyMembership(session.user.id, slug);
  if (!member || !isAllowed(member.role, 'team_api_key', 'read'))
    return { notFound: true as const };

  return {
    props: {
      ...(locale
        ? await serverSideTranslations(locale, ['documentation', 'common'])
        : {}),
      teamFeatures: env.teamFeatures,
    },
  };
}

export default APIKeys;
