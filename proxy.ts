import { getToken } from 'next-auth/jwt';
import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import picomatch from 'picomatch/posix';

// Add routes that don't require authentication
const unAuthenticatedRoutes = [
  '/api/hello',
  '/api/health',
  '/api/auth/**',
  '/api/oauth/**',
  '/api/scim/v2.0/**',
  '/auth/**',
  '/invitations/*',
  '/api/invitations/*',
  '/terms-condition',
  // Policy Hub: signer pages (token in path) and the public policy page
  '/d/**',
  '/api/public/**',
  '/policies/**',
  // Compliance Portal: public, plan and enabled state are checked per request
  '/compliance/**',
  '/api/compliance/**',
];

const isUnauthenticatedRoute = picomatch(unAuthenticatedRoutes);

export default async function proxy(req: NextRequest) {
  const { pathname } = req.nextUrl;

  // Bypass routes that don't require authentication
  if (isUnauthenticatedRoute(pathname)) {
    return NextResponse.next();
  }

  const token = await getToken({
    req,
  });

  // No token, redirect to signin page
  if (!token) {
    const url = new URL('/auth/login', req.url);
    url.searchParams.set('callbackUrl', encodeURI(req.url));

    return NextResponse.redirect(url);
  }

  // All good, let the request through
  return NextResponse.next();
}

export const config = {
  //matcher: ['/((?!_next/static|_next/image|favicon.ico).*)'],
  matcher: ['/account/:path*', '/teams/:path*', '/tia', '/tasks'],
};
