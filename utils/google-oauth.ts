import { google } from 'googleapis';

const oauth2Client = new google.auth.OAuth2(
  process.env.GOOGLE_CLIENT_ID,
  process.env.GOOGLE_CLIENT_SECRET,
  process.env.NODE_ENV === 'production' 
    ? 'https://email-dashboard-delta.vercel.app/api/auth/callback' 
    : 'http://localhost:3000/api/auth/callback'
);

export default oauth2Client;