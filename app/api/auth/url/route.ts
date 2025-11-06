import { NextResponse } from 'next/server';
import oauth2Client from '@/utils/google-oauth';

const scope = ['https://www.googleapis.com/auth/gmail.readonly'];

export async function GET() {
  try {
    const authorizationUrl = oauth2Client.generateAuthUrl({
      access_type: 'offline',
      scope,
      prompt: 'consent',
    });

    return NextResponse.json({ url: authorizationUrl });
  } catch (error) {
    console.error('Error generating auth URL:', error);
    return NextResponse.json({ error: 'Failed to generate auth URL' }, { status: 500 });
  }
}