import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';  // Note: 'next/headers' for both get/set in v16
import oauth2Client from '@/utils/google-oauth';

export async function GET(request: Request) {
  const url = new URL(request.url);
  const code = url.searchParams.get('code');
  const error = url.searchParams.get('error');

  if (error || !code) {
    return NextResponse.json({ error: 'Authentication failed' }, { status: 400 });
  }

  try {
    const { tokens } = await oauth2Client.getToken(code);
    oauth2Client.setCredentials(tokens);

    const cookieStore = await cookies();  // <-- Add 'await' here
    cookieStore.set('google_access_token', tokens.access_token!, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      path: '/',
      maxAge: 3600,  // 1 hour
    });

    const redirectUrl = new URL('/dashboard', request.url);
    return NextResponse.redirect(redirectUrl);
  } catch (err) {
    console.error('OAuth callback error:', err);
    return NextResponse.json({ error: 'Failed to exchange code' }, { status: 500 });
  }
}