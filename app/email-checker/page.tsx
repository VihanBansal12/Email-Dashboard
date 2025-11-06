'use client';

import { useState } from 'react';
import EmailExistenceChecker from '../components/EmailExistenceChecker';  // Adjust path if needed

// Match the component's VerificationResult exactly
interface VerificationResult {
  email: string;
  deliverability: string;
  quality_score: string;
  is_disposable: boolean;
  is_role: boolean;
  reason: string;
  total_breaches: number;
}

export default function EmailCheckerPage() {
  const [results, setResults] = useState<VerificationResult[]>([]);

  return (
    <div className="min-h-screen bg-gray-100 p-8">
      <div className="max-w-2xl mx-auto">
        <h1 className="text-3xl font-bold mb-6 text-center">Email Existence Checker</h1>
        <p className="text-gray-600 mb-6 text-center">Verify if an email address exists and is deliverable.</p>
        <EmailExistenceChecker
          onVerified={(result) => {
            setResults(prev => [...prev, result]);
          }}
          className="mb-6"
        />
        {results.length > 0 && (
          <div className="space-y-4">
            <h2 className="text-xl font-bold">Recent Verifications</h2>
            {results.map((res, index) => (
              <div key={index} className="p-4 bg-white rounded shadow border-l-4 border-blue-500">
                <p><strong>{res.email}</strong> - {res.deliverability} (Score: {res.quality_score})</p>
                {res.is_disposable && <span className="text-orange-500">Disposable</span>}
                {res.is_role && <span className="text-yellow-500">Role-based</span>}
                <p><strong>Breaches:</strong> {res.total_breaches}</p>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}