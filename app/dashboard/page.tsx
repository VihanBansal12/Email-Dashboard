'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';

interface Email {
  id: string;
  from: string;
  subject: string;
  date: string;
  snippet: string;
  discarded?: boolean;
  originalSection?: 'newMails' | 'olderMails' | 'discardMails';
}

interface EmailsData {
  newMails: Email[];
  olderMails: Email[];
  discardMails: Email[];
  nextPageToken: string | null;
}

interface MoveState {
  [id: string]: { section: 'newMails' | 'olderMails' | 'discardMails'; discarded: boolean };
}

interface StorageState {
  moves: MoveState;
  deletedIds: string[];
}

export default function Dashboard() {
  const [data, setData] = useState<EmailsData>({ newMails: [], olderMails: [], discardMails: [], nextPageToken: null });
  const [allLoadedEmails, setAllLoadedEmails] = useState<EmailsData>({ newMails: [], olderMails: [], discardMails: [], nextPageToken: null });
  const [allLoadedRawEmails, setAllLoadedRawEmails] = useState<Email[]>([]);
  const [moveState, setMoveState] = useState<MoveState>({});
  const [deletedIds, setDeletedIds] = useState<string[]>([]);
  const [filter, setFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [currentPageToken, setCurrentPageToken] = useState<string | null>(null);
  const [expandedNew, setExpandedNew] = useState(true);
  const [expandedOlder, setExpandedOlder] = useState(true);
  const [expandedDiscard, setExpandedDiscard] = useState(true);
  const router = useRouter();

  const STORAGE_KEY = 'email-moves';
  const loadStorageState = (): StorageState => {
    if (typeof window === 'undefined') return { moves: {}, deletedIds: [] };
    try {
      const stored = localStorage.getItem(STORAGE_KEY);
      return stored ? JSON.parse(stored) : { moves: {}, deletedIds: [] };
    } catch {
      return { moves: {}, deletedIds: [] };
    }
  };

  const saveStorageState = (state: StorageState) => {
    if (typeof window === 'undefined') return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (err) {
      console.error('Failed to save state:', err);
    }
  };

  const extractEmail = (fromString: string): string => {
    const emailMatch = fromString.match(/<(.+?)>/);
    return emailMatch ? emailMatch[1] : fromString;
  };

  const reCategorize = () => {
    if (allLoadedRawEmails.length === 0) return;

    const categorized: EmailsData = { newMails: [], olderMails: [], discardMails: [], nextPageToken: allLoadedEmails.nextPageToken };

    allLoadedRawEmails.forEach(email => {
      if (deletedIds.includes(email.id)) return;

      const override = moveState?.[email.id];
      let targetSection: 'newMails' | 'olderMails' | 'discardMails';
      if (override) {
        targetSection = override.section;
      } else {
        targetSection = email.originalSection!;
      }
      const updatedEmail = {
        ...email,
        discarded: override ? override.discarded : false,
      };
      categorized[targetSection].push(updatedEmail);
    });

    setAllLoadedEmails(categorized);
    setData(categorized);
  };

  useEffect(() => {
    const loaded = loadStorageState();
    setMoveState(loaded.moves);
    setDeletedIds(loaded.deletedIds || []);
  }, []);

  useEffect(() => {
    reCategorize();
  }, [allLoadedRawEmails, moveState, deletedIds]);

  useEffect(() => {
    fetchEmails();
  }, []);

  const fetchEmails = async (token: string | null = null) => {
    setLoading(true);
    try {
      const url = token ? `/api/emails?pageToken=${token}` : '/api/emails';
      const res = await fetch(url);
      if (res.status === 401) {
        router.push('/');
        return;
      }
      const json = await res.json();
      console.log('API Response:', json);
      if (json.error) throw new Error(json.error);

      const formatWithSection = (emails: Email[], section: 'newMails' | 'olderMails' | 'discardMails') =>
        emails.map(email => ({
          ...email,
          date: new Date(email.date).toLocaleDateString(),
          discarded: false,
          originalSection: section,
        }));

      const batchNew = formatWithSection(json.newMails, 'newMails');
      const batchOlder = formatWithSection(json.olderMails, 'olderMails');
      const batchDiscard = formatWithSection(json.discardMails, 'discardMails');

      const batchRaw = [...batchNew, ...batchOlder, ...batchDiscard].filter(email => !deletedIds.includes(email.id));

      console.log('Email IDs and Dates:', batchRaw.map(email => ({
        id: email.id,
        from: email.from,
        date: email.date
      })));

      setAllLoadedRawEmails(prev => token ? [...prev, ...batchRaw] : batchRaw);

      setAllLoadedEmails(prev => ({
        ...prev,
        nextPageToken: json.nextPageToken || null,
      }));

      setCurrentPageToken(token);
    } catch (err) {
      console.error(err);
      alert('Error fetching emails');
    } finally {
      setLoading(false);
    }
  };

  const loadNextPage = () => {  
    if (allLoadedEmails.nextPageToken) {
      fetchEmails(allLoadedEmails.nextPageToken);
    }
  };

  const resetToFirstPage = () => {
    setAllLoadedRawEmails([]);
    setAllLoadedEmails({ newMails: [], olderMails: [], discardMails: [], nextPageToken: null });
    setCurrentPageToken(null);
    fetchEmails();
  };

  const filteredEmails = (emails: Email[], section: 'newMails' | 'olderMails' | 'discardMails') => 
    emails.filter(email => !deletedIds.includes(email.id))
      .filter(email => section === 'discardMails' || !email.discarded)
      .filter(email =>
        email.from.toLowerCase().includes(filter.toLowerCase())
      );

  const getUniqueEmailAddresses = (emails: Email[], section: 'newMails' | 'olderMails' | 'discardMails'): Array<{email: string, ids: string[]}> => {
    const filtered = filteredEmails(emails, section);
    const emailMap = new Map<string, string[]>();
    
    filtered.forEach(email => {
      const emailAddress = extractEmail(email.from);
      if (!emailMap.has(emailAddress)) {
        emailMap.set(emailAddress, []);
      }
      emailMap.get(emailAddress)!.push(email.id);
    });
    
    return Array.from(emailMap.entries())
      .map(([email, ids]) => ({ email, ids }))
      .sort((a, b) => a.email.localeCompare(b.email));
  };

  const moveAllEmailsFromAddress = (
    emailIds: string[],
    fromSection: 'newMails' | 'olderMails' | 'discardMails',
    toSection: 'newMails' | 'olderMails' | 'discardMails'
  ) => {
    if (fromSection === toSection) return;

    setMoveState(prev => {
      const newState = { ...prev };
      emailIds.forEach(id => {
        newState[id] = { section: toSection, discarded: toSection === 'discardMails' };
      });
      saveStorageState({ moves: newState, deletedIds });
      return newState;
    });
  };

  const deleteAllEmailsFromAddress = (emailIds: string[]) => {
    setDeletedIds(prev => {
      const newDeleted = [...prev, ...emailIds];
      const newMoves = { ...moveState };
      emailIds.forEach(id => delete newMoves[id]);
      setMoveState(newMoves);
      saveStorageState({ moves: newMoves, deletedIds: newDeleted });
      return newDeleted;
    });
  };

  const renderSection = (title: string, emails: Email[], sectionKey: 'newMails' | 'olderMails' | 'discardMails', expanded: boolean, setExpanded: (e: boolean) => void) => {
    const uniqueEmails = getUniqueEmailAddresses(emails, sectionKey);
    const totalEmailCount = filteredEmails(emails, sectionKey).length;
    const uniqueCount = uniqueEmails.length;
    const isDiscardSection = sectionKey === 'discardMails';

    const sectionColors = {
      newMails: 'from-emerald-500 to-teal-600',
      olderMails: 'from-amber-500 to-orange-600',
      discardMails: 'from-rose-500 to-red-600'
    };

    const borderColors = {
      newMails: 'border-emerald-400',
      olderMails: 'border-amber-400',
      discardMails: 'border-rose-400'
    };

    return (
      <div className="mb-6">
        <div
          className={`bg-gradient-to-r ${sectionColors[sectionKey]} text-white rounded-lg shadow-md cursor-pointer transition-all duration-200 hover:shadow-lg`}
          onClick={() => setExpanded(!expanded)}
        >
          <div className="p-4 flex justify-between items-center">
            <div>
              <h2 className="text-xl font-bold">{title}</h2>
              <div className="text-sm opacity-90 mt-1">
                {totalEmailCount} emails · {uniqueCount} unique addresses
              </div>
            </div>
            <div className="flex items-center gap-3">
              <div className="bg-white bg-opacity-20 rounded-full px-3 py-1 text-black font-semibold">
                {totalEmailCount}
              </div>
              <div className="text-2xl font-light">
                {expanded ? '−' : '+'}
              </div>
            </div>
          </div>
        </div>
        <div className={`overflow-hidden transition-all duration-500 ease-in-out ${expanded ? 'max-h-[10000px] opacity-100' : 'max-h-0 opacity-0'}`}>
          <div className="mt-2 bg-white rounded-lg shadow-sm border border-gray-200 p-4">
            {uniqueEmails.length === 0 ? (
              <p className="text-gray-500 italic text-center py-8">No email addresses match the filter.</p>
            ) : (
              <div className="space-y-2">
                {uniqueEmails.map(({ email, ids }, index) => (
                  <div 
                    key={index} 
                    className={`p-4 border-l-4 ${borderColors[sectionKey]} bg-gradient-to-r from-gray-50 to-white rounded-r-lg hover:shadow-md transition-all duration-150`}
                  >
                    <div className="flex items-start gap-3">
                      <span className="text-xs font-bold text-gray-400 pt-1.5 min-w-[28px]">#{index + 1}</span>
                      <div className="flex-1">
                        <div className="flex flex-col sm:flex-row sm:justify-between sm:items-center gap-3">
                          <div className="flex-1">
                            <div className="font-semibold text-gray-900 break-all">{email}</div>
                            <div className="flex items-center gap-2 mt-1">
                              <span className="text-xs text-gray-500 bg-gray-100 px-2 py-0.5 rounded-full">
                                {ids.length} email{ids.length > 1 ? 's' : ''}
                              </span>
                              {(() => {
                                const today = new Date().toLocaleDateString();
                                const hasTodayEmail = ids.some(id => {
                                  const emailObj = allLoadedRawEmails.find(e => e.id === id);
                                  return emailObj?.date === today;
                                });
                                if (hasTodayEmail) {
                                  return (
                                    <span className="bg-blue-500 text-white text-[10px] px-2 py-0.5 rounded-full font-semibold animate-pulse">
                                      Today
                                    </span>
                                  );
                                }
                                return null;
                              })()}
                            </div>
                          </div>
                          <div className="flex flex-wrap gap-2">
                            <button
                              onClick={() => moveAllEmailsFromAddress(ids, sectionKey, 'newMails')}
                              className="bg-emerald-500 hover:bg-emerald-600 text-white text-xs font-medium py-1.5 px-3 rounded-md shadow-sm transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                              disabled={sectionKey === 'newMails'}
                            >
                              New
                            </button>
                            <button
                              onClick={() => moveAllEmailsFromAddress(ids, sectionKey, 'olderMails')}
                              className="bg-amber-500 hover:bg-amber-600 text-white text-xs font-medium py-1.5 px-3 rounded-md shadow-sm transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                              disabled={sectionKey === 'olderMails'}
                            >
                              Older
                            </button>
                            <button
                              onClick={() => moveAllEmailsFromAddress(ids, sectionKey, 'discardMails')}
                              className="bg-rose-500 hover:bg-rose-600 text-white text-xs font-medium py-1.5 px-3 rounded-md shadow-sm transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                              disabled={sectionKey === 'discardMails'}
                            >
                              Discard
                            </button>
                            {isDiscardSection && (
                              <button
                                onClick={() => deleteAllEmailsFromAddress(ids)}
                                className="bg-gray-700 hover:bg-gray-800 text-white text-xs font-medium py-1.5 px-3 rounded-md shadow-sm transition-colors"
                              >
                                Delete
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    );
  };

  const pageCount = currentPageToken ? Math.floor(currentPageToken?.length / 50) + 1 : 1;
  const hasNext = !!allLoadedEmails.nextPageToken;
  const hasPrev = currentPageToken !== null;

  if (loading && allLoadedEmails.newMails.length === 0) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-blue-50 to-indigo-100 flex items-center justify-center">
        <div className="text-center">
          <div className="animate-spin rounded-full h-16 w-16 border-b-4 border-blue-600 mx-auto mb-4"></div>
          <div className="text-xl font-semibold text-gray-700">Loading emails...</div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-blue-50 via-indigo-50 to-purple-50">
      <div className="max-w-5xl mx-auto px-4 py-8">
        <div className="bg-white rounded-xl shadow-lg p-6 mb-6">
          <h1 className="text-4xl font-bold bg-gradient-to-r from-blue-600 to-purple-600 bg-clip-text text-transparent mb-6">
            Email Dashboard
          </h1>
          
          <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 mb-6">
            <button
              onClick={resetToFirstPage}
              className="bg-gradient-to-r from-emerald-500 to-teal-600 hover:from-emerald-600 hover:to-teal-700 text-white font-semibold py-2 px-5 rounded-lg shadow-md transition-all duration-200 hover:shadow-lg"
            >
              🔄 Refresh
            </button>
            <div className="flex items-center gap-3 text-sm text-gray-600 bg-gray-50 px-4 py-2 rounded-lg">
              <span className="font-semibold">Page {pageCount}</span>
              <span className="text-gray-400">|</span>
              <span>Loaded: <span className="font-semibold text-blue-600">{allLoadedRawEmails.length}</span> emails</span>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row justify-center gap-3 mb-6">
            <button
              onClick={resetToFirstPage}
              disabled={!hasPrev}
              className="bg-gray-200 hover:bg-gray-300 disabled:opacity-40 disabled:cursor-not-allowed text-gray-700 font-semibold py-2 px-5 rounded-lg shadow-sm transition-all duration-200"
            >
              ⏮ First Page
            </button>
            <button
              onClick={loadNextPage}
              disabled={!hasNext || loading}
              className="bg-gradient-to-r from-blue-500 to-indigo-600 hover:from-blue-600 hover:to-indigo-700 disabled:opacity-40 disabled:cursor-not-allowed text-white font-semibold py-2 px-5 rounded-lg shadow-md transition-all duration-200 hover:shadow-lg"
            >
              {loading ? '⏳ Loading...' : 'Next Page ⏭'}
            </button>
          </div>

          <div className="relative">
            <input
              type="text"
              placeholder="🔍 Filter by email address..."
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
              className="w-full p-3 pl-4 border-2 border-gray-200 rounded-lg focus:border-blue-500 focus:outline-none transition-colors shadow-sm"
            />
          </div>
        </div>

        <div className="space-y-4">
          {renderSection('📬 New Mails (Last 7 Days)', allLoadedEmails.newMails, 'newMails', expandedNew, setExpandedNew)}
          {renderSection('📧 Older Mails', allLoadedEmails.olderMails, 'olderMails', expandedOlder, setExpandedOlder)}
          {renderSection('🗑️ Discarded Mails', allLoadedEmails.discardMails, 'discardMails', expandedDiscard, setExpandedDiscard)}
        </div>
      </div>
    </div>
  );
}