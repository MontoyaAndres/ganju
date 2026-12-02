import { GetServerSideProps, GetServerSidePropsContext } from 'next';
import { utils } from '@ganju/utils';
import type { PlanLimits } from '@ganju/utils';

import { safeNext, signInHref } from './next';

/**
 * What the organization is entitled to, as `getAuthMe` puts it in page props.
 *
 * Declared here rather than in a page or a view because this is the function
 * that produces it, and both of those consume it.
 */
export interface Plan {
  plan: string;
  limits: PlanLimits;
  trialing?: boolean;
  trialEndsAt?: string | null;
  // Without a plan the org can build, but its bots, MCP and Assistant are off.
  noPlan?: boolean;
  // Without a plan: whether its checkout would start with a trial.
  trialAvailable?: boolean;
  // When Free stops, while the organization is still on Free.
  freeEndsAt?: string | null;
}

const getMe = async (context: GetServerSidePropsContext) => {
  const { req } = context;

  const cookies = req.headers.cookie;

  const me = await utils.fetcher({
    url: '/me',
    config: {
      credentials: 'include',
      headers: {
        cookie: cookies
      }
    },
    ssrContext: context
  });

  if (me && !me?.error) {
    return me;
  }

  return null;
};

const getOrganizations = async (context: GetServerSidePropsContext) => {
  const { req } = context;

  const cookies = req.headers.cookie;

  const organizations = await utils.fetcher({
    url: '/organization',
    config: {
      credentials: 'include',
      headers: {
        cookie: cookies
      }
    },
    ssrContext: context
  });

  if (organizations && !organizations?.error) {
    return organizations;
  }

  return null;
};

const getPlan = async (
  context: GetServerSidePropsContext,
  organizationId: string
) => {
  const plan = await utils.fetcher({
    url: `/organization/${organizationId}/plan`,
    config: {
      credentials: 'include',
      headers: {
        cookie: context.req.headers.cookie
      }
    },
    ssrContext: context
  });

  if (plan && !plan?.error) {
    return plan;
  }

  return null;
};

interface OrganizationSummary {
  id: string;
  isMember: boolean;
  projects: { id: string; role: string | null }[];
}

const channelsOf = (organizationId: string, projectId: string) =>
  `/organization/${organizationId}/project/${projectId}/channels`;

// Where a support member belongs instead of the page they asked for: their
// project's conversations. Null for anyone who may see the page.
const supportRedirect = async (
  context: GetServerSidePropsContext
): Promise<string | null> => {
  const { params, resolvedUrl } = context;
  const organizationId = typeof params?.id === 'string' ? params.id : null;
  const projectId =
    typeof params?.projectId === 'string' ? params.projectId : null;
  const path = resolvedUrl.split('?')[0];

  if (organizationId && projectId) {
    if (path.endsWith('/channels')) return null;
    const me = await utils.fetcher({
      url: `/organization/${organizationId}/project/${projectId}/me`,
      config: {
        credentials: 'include',
        headers: { cookie: context.req.headers.cookie }
      },
      ssrContext: context
    });
    return me?.role === utils.constants.USER_ROLE_SUPPORT
      ? channelsOf(organizationId, projectId)
      : null;
  }

  // Organization pages: only for someone with more than support somewhere.
  const organizations = (await getOrganizations(context)) as
    OrganizationSummary[] | null;
  if (!organizations) return null;
  const inScope = organizationId
    ? organizations.filter(org => org.id === organizationId)
    : organizations;
  const supportOnly =
    inScope.length > 0 &&
    inScope.every(
      org =>
        !org.isMember &&
        org.projects.length > 0 &&
        org.projects.every(
          project => project.role === utils.constants.USER_ROLE_SUPPORT
        )
    );
  if (!supportOnly) return null;
  const org = inScope[0];
  return channelsOf(org.id, org.projects[0].id);
};

const getAuthMe: GetServerSideProps = async context => {
  const {
    req,
    res,
    params,
    query,
    locale,
    defaultLocale = utils.constants.LANGUAGE_EN
  } = context;

  const cookies = req.headers.cookie;

  if (!cookies) {
    return {
      props: {},
      redirect: {
        permanent: false,
        destination: signInHref(context.resolvedUrl)
      }
    };
  }

  const organizationId = typeof params?.id === 'string' ? params.id : null;

  const [me, plan] = await Promise.all([
    getMe(context),
    organizationId ? getPlan(context, organizationId) : Promise.resolve(null)
  ]);

  // The link page isn't an organization page: anyone signed in may use it.
  const destination =
    me && organizationId ? await supportRedirect(context) : null;
  if (destination) {
    return { props: {}, redirect: { permanent: false, destination } };
  }

  if (me) {
    return {
      props: {
        params: params || null,
        query: query || null,
        locale: locale || defaultLocale,
        auth: me?.user || null,
        plan: plan || null
      }
    };
  }

  return {
    props: {},
    redirect: {
      permanent: false,
      destination: signInHref(context.resolvedUrl)
    }
  };
};

const getAuthOrganizations = async (context: GetServerSidePropsContext) => {
  const {
    req,
    res,
    params,
    query,
    locale,
    defaultLocale = utils.constants.LANGUAGE_EN
  } = context;

  const cookies = req.headers.cookie;

  if (!cookies) {
    return {
      props: {},
      redirect: {
        permanent: false,
        destination: '/'
      }
    };
  }

  const me = await getMe(context);

  if (me) {
    const destination = await supportRedirect(context);
    if (destination) {
      return { props: {}, redirect: { permanent: false, destination } };
    }
    const organizations = await getOrganizations(context);

    return {
      props: {
        params: params || null,
        query: query || null,
        locale: locale || defaultLocale,
        auth: me?.user || null,
        organizations: organizations || []
      }
    };
  }

  return {
    props: {},
    redirect: {
      permanent: false,
      destination: '/'
    }
  };
};

const redirectIfAuthenticated: GetServerSideProps = async context => {
  const { req } = context;

  const cookies = req.headers.cookie;

  if (!cookies) {
    return { props: {} };
  }

  const me = await getMe(context);

  if (me) {
    return {
      props: {},
      redirect: {
        permanent: false,
        destination: safeNext(context.query.next) ?? '/organization'
      }
    };
  }

  return { props: {} };
};

export const ssr = {
  getAuthMe,
  getAuthOrganizations,
  redirectIfAuthenticated
};
