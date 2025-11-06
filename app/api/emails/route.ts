import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { google, gmail_v1 } from 'googleapis';
import pLimit from 'p-limit';

interface Email {
  id: string;
  from: string;
  subject: string;
  date: Date;
  snippet: string;
  autoSubmitted?: string;
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const pageToken = searchParams.get('pageToken');

  const cookieStore = await cookies();
  const accessToken = cookieStore.get('google_access_token')?.value;

  if (!accessToken) {
    return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });
  }

  const oauth2Client = new google.auth.OAuth2();
  oauth2Client.setCredentials({ access_token: accessToken });

  const gmail = google.gmail({ version: 'v1', auth: oauth2Client });

  try {
    // Step 1: Fetch list of message IDs (fast + lightweight)
    const listRes = await gmail.users.messages.list({
      userId: 'me',
      q: 'in:inbox',
      maxResults: 50,
      pageToken: pageToken || undefined,
    });

    const listData: gmail_v1.Schema$ListMessagesResponse = listRes.data;
    const messages = listData.messages || [];

    if (messages.length === 0) {
      return NextResponse.json({
        newMails: [],
        olderMails: [],
        discardMails: [],
        nextPageToken: null,
      });
    }

    // Step 2: Limit concurrency (avoid 429 Too Many Requests)
    const limit = pLimit(10); // up to 10 parallel Gmail calls

    // Step 3: Fetch all metadata in parallel (super fast)
    const emailPromises = messages.map(msg =>
      limit(async () => {
        const msgRes = await gmail.users.messages.get({
          userId: 'me',
          id: msg.id!,
          format: 'metadata',
          metadataHeaders: ['From', 'Subject', 'Date', 'Auto-Submitted'],
        });

        const msgData: gmail_v1.Schema$Message = msgRes.data;
        const headers = msgData.payload?.headers || [];

        const from = headers.find(h => h.name === 'From')?.value || 'Unknown';
        const subject = headers.find(h => h.name === 'Subject')?.value || 'No Subject';
        const dateStr = headers.find(h => h.name === 'Date')?.value || new Date().toUTCString();
        const date = new Date(dateStr);
        const autoSubmitted = headers.find(h => h.name === 'Auto-Submitted')?.value || '';
        const snippet = msgData.snippet || '';

        return { id: msg.id!, from, subject, date, snippet, autoSubmitted };
      })
    );

    const emails: Email[] = await Promise.all(emailPromises);

    // Step 4: Discard logic (delivery failures, bounces)
    const isDiscard = (email: Email) => {
      const lowerSubject = email.subject.toLowerCase();
      return (
        lowerSubject.includes('address not found') ||
        lowerSubject.includes('delivery status notification (failure)') ||
        lowerSubject.includes('undelivered mail returned to sender')
      );
    };

    const discardMails = emails.filter(isDiscard);

    // Step 5: Auto-generated detection
    const isAutomated = (email: Email) =>
      (email.autoSubmitted ?? '').toLowerCase().startsWith('auto-');

    const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);

    const nonDiscards = emails.filter(e => !isDiscard(e));
    const recentNonDiscards = nonDiscards.filter(e => e.date > sevenDaysAgo);
    const olderNonDiscards = nonDiscards.filter(e => e.date <= sevenDaysAgo);

    const newMails = recentNonDiscards.filter(e => !isAutomated(e));
    const olderMails = olderNonDiscards.concat(
      recentNonDiscards.filter(e => isAutomated(e))
    );

    // Step 6: Return categorized result
    return NextResponse.json({
      newMails,
      olderMails,
      discardMails,
      nextPageToken: listData.nextPageToken || null,
    });

  } catch (err) {
    console.error('Error fetching emails:', err);
    return NextResponse.json({ error: 'Failed to fetch emails' }, { status: 500 });
  }
}
