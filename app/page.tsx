'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';

export default function Home() {
  const [authUrl, setAuthUrl] = useState('');
  const [loading, setLoading] = useState(true);
  const router = useRouter();

  // Check if already authenticated (client-side cookie check)
  useEffect(() => {
    const token = document.cookie.split(';').find(row => row.startsWith('google_access_token='))?.split('=')[1];
    if (token) {
      router.push('/dashboard');
    }
  }, [router]);

  // Fetch auth URL from server API 
  useEffect(() => {
    const fetchAuthUrl = async () => {
      try {
        const res = await fetch('/api/auth/url');
        const data = await res.json();
        if (data.error) throw new Error(data.error);
        setAuthUrl(data.url);
      } catch (err) {
        console.error('Error fetching auth URL:', err);
        alert('Failed to load login. Check your env vars.');
      } finally {
        setLoading(false);
      }
    };

    fetchAuthUrl();
  }, []);

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-100">
        <div className="text-center">Loading...</div>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-gray-100">
      <div className="text-center">
        <h1 className="text-4xl font-bold mb-4">Gmail Email Manager</h1>
        {authUrl ? (
          <a href={authUrl}>
            <button className="bg-blue-500 hover:bg-blue-700 text-white font-bold py-2 px-4 rounded">
              Login to Gmail
            </button>
          </a>
        ) : (
          <p className="text-red-500">Login setup failed. Check console.</p>
        )}
      </div>
    </div>
  );
}