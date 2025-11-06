'use client';

import { useState } from 'react';

interface ApiResponse {
  email_address: string;
  email_deliverability: {
    status: string;  // "deliverable", "undeliverable", etc.
    status_detail: string;
    is_format_valid: boolean;
    is_smtp_valid: boolean;
    is_mx_valid: boolean;
  };
  email_quality: {
    score: string;  // e.g., "0.99"
    is_free_email: boolean;
    is_disposable: boolean;
    is_catchall: boolean;
    is_role: boolean;
    reason: string;
  };
  email_breaches: {
    total_breaches: number;
  };
  // ... other fields
}

interface VerificationResult {
  email: string;
  deliverability: string;  // e.g., "deliverable"
  quality_score: string;  // e.g., "0.99"
  is_disposable: boolean;
  is_role: boolean;
  reason: string;
  total_breaches: number;
}

interface EmailExistenceCheckerProps {
  onVerified?: (result: VerificationResult) => void;
  placeholder?: string;
  className?: string;
}

export default function EmailExistenceChecker({
  onVerified,
  placeholder = 'Enter email to verify existence',
  className = '',
}: EmailExistenceCheckerProps) {
  const [email, setEmail] = useState('');
  const [result, setResult] = useState<VerificationResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const API_KEY = process.env.NEXT_PUBLIC_ABSTRACT_EMAIL_API_KEY;
  const API_URL = `https://emailreputation.abstractapi.com/v1/?api_key=${API_KEY}&email=${encodeURIComponent(email)}`;

  const verifyEmail = async () => {
    if (!email || !API_KEY) {
      setError(API_KEY ? 'Email is required' : 'API key missing—check .env.local');
      return;
    }

    setLoading(true);
    setError('');
    setResult(null);

    try {
      const res = await fetch(API_URL);
      if (!res.ok) throw new Error(`API error: ${res.status}`);
      const apiData: ApiResponse = await res.json();

      // Parse nested response to flat result
      const parsed: VerificationResult = {
        email: apiData.email_address,
        deliverability: apiData.email_deliverability.status,
        quality_score: apiData.email_quality.score,
        is_disposable: apiData.email_quality.is_disposable,
        is_role: apiData.email_quality.is_role,
        reason: apiData.email_quality.reason,
        total_breaches: apiData.email_breaches.total_breaches,
      };

      setResult(parsed);
      onVerified?.(parsed);

      // Visual feedback
      if (parsed.deliverability === 'deliverable') {
        setError('');
      } else if (parsed.deliverability === 'undeliverable') {
        setError('Email does not exist or is invalid.');
      } else {
        setError(`Status: ${parsed.deliverability} (Score: ${parsed.quality_score})`);
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Verification failed');
      console.error('Email check error:', err);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className={`space-y-2 ${className}`}>
      <div className="flex gap-2">
        <input
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder={placeholder}
          className={`flex-1 p-2 border rounded ${
            error ? 'border-red-500' : result?.deliverability === 'deliverable' ? 'border-green-500' : 'border-gray-300'
          }`}
          disabled={loading}
        />
        <button
          onClick={verifyEmail}
          disabled={!email || loading}
          className="bg-blue-500 hover:bg-blue-700 disabled:opacity-50 text-white font-bold py-2 px-4 rounded"
        >
          {loading ? 'Checking...' : 'Verify'}
        </button>
      </div>
      {error && <p className="text-red-500 text-sm">{error}</p>}
      {result && (
        <div className="text-sm space-y-1">
          <p><strong>Score:</strong> {result.quality_score}</p>
          <p><strong>Deliverable:</strong> {result.deliverability}</p>
          {result.is_disposable && <p className="text-orange-500">Disposable/temporary email</p>}
          {result.is_role && <p className="text-yellow-500">Role-based (e.g., info@)</p>}
          <p><strong>Reason:</strong> {result.reason}</p>
          <p><strong>Breaches:</strong> {result.total_breaches}</p>
        </div>
      )}
    </div>
  );
}