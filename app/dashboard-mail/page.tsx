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
  const [selectedForDeletion, setSelectedForDeletion] = useState<Set<string>>(new Set());
  const [filter, setFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [currentPageToken, setCurrentPageToken] = useState<string | null>(null);
  const [expandedNew, setExpandedNew] = useState(true);
  const [expandedOlder, setExpandedOlder] = useState(true);
  const [expandedDiscard, setExpandedDiscard] = useState(true);
  const [expandedEmailId, setExpandedEmailId] = useState<string | null>(null);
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
    setSelectedForDeletion(new Set());
    setExpandedEmailId(null);
    fetchEmails();
  };

  const moveEmail = (
    emailId: string,
    fromSection: 'newMails' | 'olderMails' | 'discardMails',
    toSection: 'newMails' | 'olderMails' | 'discardMails'
  ) => {
    if (fromSection === toSection) return;

    setMoveState(prev => {
      const newState = {
        ...prev,
        [emailId]: { section: toSection, discarded: toSection === 'discardMails' },
      };
      saveStorageState({ moves: newState, deletedIds });
      return newState;
    });
  };

  const deleteEmail = (emailId: string) => {
    if (deletedIds.includes(emailId)) return;

    setDeletedIds(prev => {
      const newDeleted = [...prev, emailId];
      const { [emailId]: _, ...newMoves } = moveState;
      setMoveState(newMoves);
      saveStorageState({ moves: newMoves, deletedIds: newDeleted });
      return newDeleted;
    });

    setSelectedForDeletion(prev => {
      const newSet = new Set(prev);
      newSet.delete(emailId);
      return newSet;
    });

    if (expandedEmailId === emailId) {
      setExpandedEmailId(null);
    }
  };

  const deleteSelectedEmails = () => {  
    if (selectedForDeletion.size === 0) return;

    const idsToDelete = Array.from(selectedForDeletion);
    setDeletedIds(prev => {
      const newDeleted = [...prev, ...idsToDelete];
      const newMoves = { ...moveState };
      idsToDelete.forEach(id => delete newMoves[id]);
      setMoveState(newMoves);
      saveStorageState({ moves: newMoves, deletedIds: newDeleted });
      return newDeleted;
    });

    setSelectedForDeletion(new Set());
    if (expandedEmailId && idsToDelete.includes(expandedEmailId)) {
      setExpandedEmailId(null);
    }
  };

  const toggleSelection = (emailId: string) => {
    setSelectedForDeletion(prev => {
      const newSet = new Set(prev);
      if (newSet.has(emailId)) {
        newSet.delete(emailId);
      } else {
        newSet.add(emailId);
      }
      return newSet;
    });
  };

  const toggleSelectAll = (emails: Email[]) => {
    const discardEmails = filteredEmails(emails, 'discardMails');
    const allSelected = discardEmails.every(email => selectedForDeletion.has(email.id));

    if (allSelected) {
      setSelectedForDeletion(prev => {
        const newSet = new Set(prev);
        discardEmails.forEach(email => newSet.delete(email.id));
        return newSet;
      });
    } else {
      setSelectedForDeletion(prev => {
        const newSet = new Set(prev);
        discardEmails.forEach(email => newSet.add(email.id));
        return newSet;
      });
    }
  };

  const toggleEmailExpand = (emailId: string) => {
    setExpandedEmailId(prev => prev === emailId ? null : emailId);
  };

  const filteredEmails = (emails: Email[], section: 'newMails' | 'olderMails' | 'discardMails') => 
    emails.filter(email => !deletedIds.includes(email.id))
      .filter(email => section === 'discardMails' || !email.discarded)
      .filter(email =>
        email.subject.toLowerCase().includes(filter.toLowerCase()) ||
        email.from.toLowerCase().includes(filter.toLowerCase())
      );

  const renderSection = (title: string, emails: Email[], sectionKey: 'newMails' | 'olderMails' | 'discardMails', expanded: boolean, setExpanded: (e: boolean) => void) => {
    const filtered = filteredEmails(emails, sectionKey);
    const count = filtered.length;
    const isDiscardSection = sectionKey === 'discardMails';
    const allSelected = isDiscardSection && filtered.length > 0 && filtered.every(email => selectedForDeletion.has(email.id));

    return (
      <div className="mb-8">
        <h2
          className="text-2xl font-bold mb-4 cursor-pointer flex justify-between items-center hover:bg-gray-200 p-2 rounded"
          onClick={() => setExpanded(!expanded)}
        >
          <span>{title} ({count})</span>
          <span className="text-xl">{expanded ? '−' : '+'}</span>
        </h2>
        {expanded && (
          <>
            {isDiscardSection && count > 0 && (
              <div className="mb-4 flex items-center gap-4 p-3 bg-gray-50 rounded">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={allSelected}
                    onChange={() => toggleSelectAll(emails)}
                    className="w-4 h-4 cursor-pointer"
                  />
                  <span className="font-medium">Select All</span>
                </label>
                {selectedForDeletion.size > 0 && (
                  <button
                    onClick={deleteSelectedEmails}
                    className="bg-red-600 hover:bg-red-800 text-white font-bold py-2 px-4 rounded"
                  >
                    Delete Selected ({selectedForDeletion.size})
                  </button>
                )}
              </div>
            )}
            <div className="space-y-2">
              {filtered.length === 0 ? (
                <p className="text-gray-500 italic">No emails match the filter.</p>
              ) : (
                filtered.map((email) => {
                  const isExpanded = expandedEmailId === email.id;
                  const emailAddress = extractEmail(email.from);
                  
                  return (
                    <div key={email.id} className="bg-white rounded shadow border-l-4 border-blue-500 mb-2">
                      <div 
                        className="p-4 cursor-pointer hover:bg-gray-50 flex items-center gap-3"
                        onClick={() => toggleEmailExpand(email.id)}
                      >
                        {isDiscardSection && (
                          <input
                            type="checkbox"
                            checked={selectedForDeletion.has(email.id)}
                            onChange={(e) => {
                              e.stopPropagation();
                              toggleSelection(email.id);
                            }}
                            onClick={(e) => e.stopPropagation()}
                            className="w-4 h-4 cursor-pointer"
                          />
                        )}
                        <div className="flex-1 flex justify-between items-center">
                          <span className="font-medium text-blue-600">{emailAddress}</span>
                          <div className="flex items-center gap-2">
                            <span className="text-sm text-gray-500">{email.date}</span>
                            <span className="text-xl text-gray-400">{isExpanded ? '−' : '+'}</span>
                          </div>
                        </div>
                      </div>
                      
                      {isExpanded && (
                        <div className="px-4 pb-4 border-t">
                          <div className="mt-3 space-y-2">
                            <div>
                              <span className="font-semibold text-sm text-gray-600">Subject:</span>
                              <p className="text-sm mt-1">{email.subject}</p>
                            </div>
                            <div>
                              <span className="font-semibold text-sm text-gray-600">Preview:</span>
                              <p className="text-sm mt-1 text-gray-700">{email.snippet}</p>
                            </div>
                          </div>
                          <div className="flex justify-end space-x-1 mt-4">
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                moveEmail(email.id, sectionKey, 'newMails');
                              }}
                              className="bg-green-500 hover:bg-green-700 text-white text-xs py-1 px-2 rounded disabled:opacity-50"
                              disabled={sectionKey === 'newMails'}
                            >
                              To New
                            </button>
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                moveEmail(email.id, sectionKey, 'olderMails');
                              }}
                              className="bg-yellow-500 hover:bg-yellow-700 text-white text-xs py-1 px-2 rounded disabled:opacity-50"
                              disabled={sectionKey === 'olderMails'}
                            >
                              To Older
                            </button>
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                moveEmail(email.id, sectionKey, 'discardMails');
                              }}
                              className="bg-red-500 hover:bg-red-700 text-white text-xs py-1 px-2 rounded disabled:opacity-50"
                              disabled={sectionKey === 'discardMails'}
                            >
                              To Discard
                            </button>
                            {isDiscardSection && (
                              <button
                                onClick={(e) => {
                                  e.stopPropagation();
                                  deleteEmail(email.id);
                                }}
                                className="bg-gray-700 hover:bg-gray-900 text-white text-xs py-1 px-2 rounded"
                              >
                                Delete
                              </button>
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </>
        )}
      </div>
    );
  };

  const pageCount = currentPageToken ? Math.floor(currentPageToken?.length / 50) + 1 : 1;
  const hasNext = !!allLoadedEmails.nextPageToken;
  const hasPrev = currentPageToken !== null;

  if (loading && allLoadedEmails.newMails.length === 0) return <div className="min-h-screen flex items-center justify-center">Loading emails...</div>;

  return (
    <div className="min-h-screen bg-gray-100 p-8">
      <div className="max-w-4xl mx-auto">
        <h1 className="text-3xl font-bold mb-6">Email Dashboard</h1>
        <div className="flex justify-between items-center mb-4">
          <button
            onClick={resetToFirstPage}
            className="bg-green-500 hover:bg-green-700 text-white font-bold py-1 px-3 rounded mr-2"
          >
            Refresh
          </button>
          <div className="text-sm text-gray-600">
            Page {pageCount} | Loaded: {allLoadedRawEmails.length} emails
          </div>
        </div>
        <div className="flex justify-center mb-4 space-x-2">
          <button
            onClick={resetToFirstPage}
            disabled={!hasPrev}
            className="bg-gray-300 hover:bg-gray-400 disabled:opacity-50 text-white font-bold py-1 px-3 rounded"
          >
            First Page
          </button>
          <button
            onClick={loadNextPage}
            disabled={!hasNext || loading}
            className="bg-blue-500 hover:bg-blue-700 disabled:opacity-50 text-white font-bold py-1 px-3 rounded"
          >
            {loading ? 'Loading...' : 'Next Page'}
          </button>
        </div>
        <input
          type="text"
          placeholder="Filter by subject or sender..."
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          className="w-full mb-6 p-2 border rounded"
        />
        {renderSection('New Mails (Last 7 Days)', allLoadedEmails.newMails, 'newMails', expandedNew, setExpandedNew)}
        {renderSection('Older Mails', allLoadedEmails.olderMails, 'olderMails', expandedOlder, setExpandedOlder)}
        {renderSection('Discarded Mails', allLoadedEmails.discardMails, 'discardMails', expandedDiscard, setExpandedDiscard)}
      </div>
    </div>
  );
}