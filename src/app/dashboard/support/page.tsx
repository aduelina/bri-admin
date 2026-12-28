
'use client';

import { FormEvent, useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { supabase } from '@/lib/supabase';

type Conversation = {
  id: string;
  customer_id: string;
  booking_id: string | null;
  subject: string;
  status: 'open' | 'in_progress' | 'resolved';
  created_at: string;
  updated_at: string;
};

type SupportMessage = {
  id: string;
  conversation_id: string;
  sender_id: string;
  sender_type: 'customer' | 'admin' | 'support_rep';
  message: string;
  created_at: string;
};

type Filter = 'all' | 'open' | 'in_progress' | 'resolved';
type UserRole = 'admin' | 'representative';

type Representative = {
  id: string;
  user_id: string;
  display_name: string;
  is_active: boolean;
};

function formatDate(value: string) {
  const date = new Date(value);

  return Number.isNaN(date.getTime())
    ? '—'
    : date.toLocaleString('en-NG', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
        hour: 'numeric',
        minute: '2-digit',
      });
}

function statusLabel(status: string) {
  if (status === 'in_progress') return 'In Progress';

  return status.charAt(0).toUpperCase() + status.slice(1);
}

function statusStyle(status: string) {
  if (status === 'resolved') {
    return 'bg-green-50 text-green-700';
  }

  if (status === 'in_progress') {
    return 'bg-blue-50 text-blue-700';
  }

  return 'bg-amber-50 text-amber-700';
}

export default function SupportInbox() {
  const router = useRouter();

  const [authorized, setAuthorized] = useState(false);
  const [checkingAccess, setCheckingAccess] = useState(true);
  const [userEmail, setUserEmail] = useState('');
  const [userRole, setUserRole] = useState<UserRole | null>(null);
  const [currentUserId, setCurrentUserId] = useState('');
  const [representativeId, setRepresentativeId] = useState('');
  const [representativeName, setRepresentativeName] = useState('');
  const [representativeNames, setRepresentativeNames] =
    useState<Record<string, string>>({});

  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [selectedId, setSelectedId] = useState('');
  const [messages, setMessages] = useState<SupportMessage[]>([]);

  const [filter, setFilter] = useState<Filter>('all');
  const [search, setSearch] = useState('');
  const [reply, setReply] = useState('');

  const [loadingConversations, setLoadingConversations] = useState(true);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [sending, setSending] = useState(false);
  const [updatingStatus, setUpdatingStatus] = useState(false);
  const [error, setError] = useState('');

  const selectedConversation =
    conversations.find((item) => item.id === selectedId) ?? null;

  const checkAccess = useCallback(async () => {
    try {
      const { data: auth, error: authError } =
        await supabase.auth.getUser();

      if (authError || !auth.user) {
        router.replace('/');
        return;
      }

      setCurrentUserId(auth.user.id);
      setUserEmail(auth.user.email ?? '');

      // Check administrator access first.
      const { data: admin, error: adminError } = await supabase
        .from('bri_admins')
        .select('user_id')
        .eq('user_id', auth.user.id)
        .maybeSingle();

      if (adminError) throw adminError;

      if (admin) {
        setUserRole('admin');

        // Administrators can see representative names in the inbox.
        const { data: reps, error: repsError } = await supabase
          .from('bri_support_representatives')
          .select('user_id, display_name');

        if (repsError) throw repsError;

        const names: Record<string, string> = {};

        (reps ?? []).forEach((rep) => {
          names[rep.user_id] = rep.display_name;
        });

        setRepresentativeNames(names);
        setAuthorized(true);
        return;
      }

      // If not an administrator, check for an active representative record.
      const { data: representative, error: repError } = await supabase
        .from('bri_support_representatives')
        .select('id, user_id, display_name, is_active')
        .eq('user_id', auth.user.id)
        .eq('is_active', true)
        .maybeSingle();

      if (repError) throw repError;

      if (!representative) {
        setError(
          'Access denied. An active Bri support representative account is required.'
        );
        setAuthorized(false);
        return;
      }

      setUserRole('representative');
      setRepresentativeId(representative.id);
      setRepresentativeName(representative.display_name);
      setAuthorized(true);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to verify your access.'
      );
    } finally {
      setCheckingAccess(false);
    }
  }, [router]);

  const loadConversations = useCallback(async (initial = false) => {
    if (!userRole) return;

    if (initial) setLoadingConversations(true);

    try {
      let query = supabase
        .from('bri_support_conversations')
        .select(
          'id, customer_id, booking_id, subject, status, created_at, updated_at'
        );

      // Representatives only load conversations assigned to their record.
      if (userRole === 'representative') {
        if (!representativeId) return;

        query = query.eq('assigned_rep_id', representativeId);
      }

      const { data, error: queryError } = await query.order(
        'updated_at',
        { ascending: false }
      );

      if (queryError) throw queryError;

      const items = (data ?? []) as Conversation[];

      setConversations(items);

      setSelectedId((current) => {
        if (current && items.some((item) => item.id === current)) {
          return current;
        }

        return items[0]?.id ?? '';
      });
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to load support conversations.'
      );
    } finally {
      if (initial) setLoadingConversations(false);
    }
  }, [userRole, representativeId]);

  const loadMessages = useCallback(async (conversationId: string) => {
    if (!conversationId) {
      setMessages([]);
      return;
    }

    const { data, error: queryError } = await supabase
      .from('bri_support_messages')
      .select(
        'id, conversation_id, sender_id, sender_type, message, created_at'
      )
      .eq('conversation_id', conversationId)
      .order('created_at', { ascending: true });

    if (queryError) {
      setError(queryError.message);
      return;
    }

    setMessages((data ?? []) as SupportMessage[]);
  }, []);

  useEffect(() => {
    void checkAccess();
  }, [checkAccess]);

  useEffect(() => {
    if (!authorized || !userRole) return;

    void loadConversations(true);

    const interval = setInterval(() => {
      void loadConversations();
    }, 10000);

    return () => clearInterval(interval);
  }, [authorized, userRole, loadConversations]);

  useEffect(() => {
    if (!authorized || !selectedId) {
      setMessages([]);
      return;
    }

    let active = true;

    const refresh = async () => {
      if (!active) return;

      setLoadingMessages(true);
      await loadMessages(selectedId);

      if (active) setLoadingMessages(false);
    };

    void refresh();

    const interval = setInterval(() => {
      void loadMessages(selectedId);
    }, 4000);

    return () => {
      active = false;
      clearInterval(interval);
    };
  }, [authorized, selectedId, loadMessages]);

  async function sendReply(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const message = reply.trim();

    if (!message || !selectedConversation || sending || !userRole) return;

    if (selectedConversation.status === 'resolved') {
      setError('This conversation is resolved and cannot receive replies.');
      return;
    }

    setSending(true);
    setError('');

    try {
      const { data: auth, error: authError } =
        await supabase.auth.getUser();

      if (authError || !auth.user) {
        throw new Error('Your session has expired. Please sign in again.');
      }

      const senderType =
        userRole === 'admin' ? 'admin' : 'support_rep';

      const { error: insertError } = await supabase
        .from('bri_support_messages')
        .insert({
          conversation_id: selectedConversation.id,
          sender_id: auth.user.id,
          sender_type: senderType,
          message,
        });

      if (insertError) throw insertError;

      setReply('');
      await loadMessages(selectedConversation.id);
      await loadConversations();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to send your reply.'
      );
    } finally {
      setSending(false);
    }
  }

  async function changeStatus(
    nextStatus: 'open' | 'in_progress' | 'resolved'
  ) {
    // Only administrators can change conversation status.
    if (
      userRole !== 'admin' ||
      !selectedConversation ||
      updatingStatus
    ) {
      return;
    }

    setUpdatingStatus(true);
    setError('');

    try {
      const { error: updateError } = await supabase
        .from('bri_support_conversations')
        .update({ status: nextStatus })
        .eq('id', selectedConversation.id);

      if (updateError) throw updateError;

      await loadConversations();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to update conversation status.'
      );
    } finally {
      setUpdatingStatus(false);
    }
  }

  async function handleSignOut() {
    await supabase.auth.signOut();
    router.replace('/');
  }

  const filteredConversations = conversations.filter((item) => {
    const matchesFilter =
      filter === 'all' || item.status === filter;

    const searchText =
      `${item.subject} ${item.customer_id} ${item.booking_id ?? ''}`.toLowerCase();

    return matchesFilter && searchText.includes(search.toLowerCase());
  });

  const openCount = conversations.filter(
    (item) => item.status === 'open'
  ).length;

  const progressCount = conversations.filter(
    (item) => item.status === 'in_progress'
  ).length;

  const resolvedCount = conversations.filter(
    (item) => item.status === 'resolved'
  ).length;

  if (checkingAccess) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#F7F9FC] text-gray-600">
        Checking Bri support access...
      </main>
    );
  }

  if (!authorized) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#F7F9FC] px-5">
        <section className="w-full max-w-md rounded-3xl bg-white p-8 text-center shadow-sm">
          <h1 className="text-3xl font-extrabold text-[#3A82E6]">
            bri admin.
          </h1>
          <p className="mt-5 text-red-700">
            {error || 'Authorized Bri support access is required.'}
          </p>
          <button
            onClick={() => router.replace('/')}
            className="mt-6 rounded-xl bg-[#3A82E6] px-6 py-3 font-bold text-white"
          >
            Back to login
          </button>
        </section>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-[#F7F9FC] text-[#0A0E17]">
      <header className="border-b border-[#E7ECF3] bg-white">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-5 py-5 sm:px-8">
          <div>
            <button
              onClick={() => {
                if (userRole === 'admin') {
                  router.push('/dashboard');
                }
              }}
              className="text-2xl font-extrabold tracking-tight text-[#3A82E6]"
            >
              bri admin.
            </button>
            <p className="mt-1 text-sm text-gray-500">
              Customer Support Inbox
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="text-right">
              <p className="max-w-56 truncate text-sm text-gray-600">
                {userRole === 'representative'
                  ? representativeName
                  : userEmail}
              </p>
              <p className="text-xs font-semibold text-[#3A82E6]">
                {userRole === 'admin'
                  ? 'Administrator'
                  : 'Support Representative'}
              </p>
            </div>

            {userRole === 'admin' && (
              <button
                onClick={() => router.push('/dashboard')}
                className="rounded-xl border border-gray-200 px-4 py-2.5 text-sm font-bold text-gray-700 hover:bg-gray-50"
              >
                Back to dashboard
              </button>
            )}

            <button
              onClick={() => void handleSignOut()}
              className="rounded-xl border border-gray-200 px-4 py-2.5 text-sm font-bold text-gray-700 hover:bg-gray-50"
            >
              Sign out
            </button>
          </div>
        </div>
      </header>

      <div className="mx-auto max-w-7xl px-5 py-8 sm:px-8">
        <div className="mb-7">
          <p className="mb-2 text-xs font-extrabold uppercase tracking-widest text-[#3A82E6]">
            Customer care
          </p>
          <h1 className="text-3xl font-extrabold">
            Support conversations
          </h1>
          <p className="mt-2 text-sm text-gray-500">
            {userRole === 'admin'
              ? 'View customer support requests and manage conversations.'
              : 'View your assigned customer conversations and respond to requests for help.'}
          </p>
        </div>

        {error && (
          <div
            role="alert"
            className="mb-5 rounded-xl border border-red-100 bg-red-50 p-4 text-sm text-red-700"
          >
            {error}
            <button
              onClick={() => setError('')}
              className="ml-3 font-bold underline"
            >
              Dismiss
            </button>
          </div>
        )}

        <div className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-3">
          {[
            { label: 'Open', value: openCount, color: 'text-amber-600' },
            { label: 'In progress', value: progressCount, color: 'text-blue-600' },
            { label: 'Resolved', value: resolvedCount, color: 'text-green-700' },
          ].map((item) => (
            <div
              key={item.label}
              className="rounded-2xl border border-[#EDF1F6] bg-white p-5"
            >
              <p className="text-sm font-semibold text-gray-500">
                {item.label}
              </p>
              <p className={`mt-3 text-3xl font-extrabold ${item.color}`}>
                {item.value}
              </p>
            </div>
          ))}
        </div>

        <div className="grid min-h-[650px] grid-cols-1 gap-5 lg:grid-cols-[360px_1fr]">
          <section className="overflow-hidden rounded-3xl border border-[#EDF1F6] bg-white">
            <div className="border-b border-gray-100 p-5">
              <div className="flex items-center justify-between gap-3">
                <h2 className="text-lg font-extrabold">Inbox</h2>
                <button
                  onClick={() => void loadConversations(true)}
                  disabled={loadingConversations}
                  className="text-sm font-bold text-[#3A82E6] disabled:opacity-50"
                >
                  {loadingConversations ? 'Loading...' : 'Refresh'}
                </button>
              </div>

              <input
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Search conversations..."
                className="mt-4 w-full rounded-xl border border-gray-200 px-4 py-3 text-sm outline-none focus:border-[#3A82E6]"
              />

              <div className="mt-3 flex flex-wrap gap-2">
                {(['all', 'open', 'in_progress', 'resolved'] as Filter[]).map(
                  (option) => (
                    <button
                      key={option}
                      onClick={() => setFilter(option)}
                      className={`rounded-lg px-3 py-2 text-xs font-bold ${
                        filter === option
                          ? 'bg-[#3A82E6] text-white'
                          : 'bg-[#F2F5F9] text-gray-600'
                      }`}
                    >
                      {option === 'all' ? 'All' : statusLabel(option)}
                    </button>
                  )
                )}
              </div>
            </div>

            <div className="max-h-[650px] overflow-y-auto">
              {loadingConversations ? (
                <p className="p-6 text-sm text-gray-500">
                  Loading conversations...
                </p>
              ) : filteredConversations.length === 0 ? (
                <div className="p-7 text-center">
                  <p className="font-bold text-gray-700">
                    No conversations found
                  </p>
                  <p className="mt-2 text-sm text-gray-500">
                    {userRole === 'representative'
                      ? 'Conversations assigned to you will appear here.'
                      : 'Customer support requests will appear here.'}
                  </p>
                </div>
              ) : (
                filteredConversations.map((item) => (
                  <button
                    key={item.id}
                    onClick={() => setSelectedId(item.id)}
                    className={`w-full border-b border-gray-100 p-5 text-left hover:bg-[#F8FAFD] ${
                      selectedId === item.id ? 'bg-[#EAF2FF]' : 'bg-white'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <p className="font-bold text-[#182235]">
                        {item.subject}
                      </p>
                      <span
                        className={`shrink-0 rounded-full px-2.5 py-1 text-[10px] font-bold ${statusStyle(item.status)}`}
                      >
                        {statusLabel(item.status)}
                      </span>
                    </div>

                    <p className="mt-2 text-xs text-gray-500">
                      Customer: {item.customer_id.slice(0, 8)}...
                    </p>

                    <p className="mt-1 text-xs text-gray-500">
                      {item.booking_id
                        ? `Trip: ${item.booking_id.slice(0, 8)}...`
                        : 'General support request'}
                    </p>

                    <p className="mt-2 text-[11px] text-gray-400">
                      Updated {formatDate(item.updated_at)}
                    </p>
                  </button>
                ))
              )}
            </div>
          </section>

          <section className="flex min-h-[650px] flex-col overflow-hidden rounded-3xl border border-[#EDF1F6] bg-white">
            {!selectedConversation ? (
              <div className="flex flex-1 flex-col items-center justify-center p-8 text-center">
                <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-[#EAF2FF]">
                  <span className="text-3xl text-[#3A82E6]">✉</span>
                </div>
                <h2 className="mt-5 text-xl font-extrabold">
                  Select a conversation
                </h2>
                <p className="mt-2 max-w-sm text-sm text-gray-500">
                  Choose a customer conversation from the inbox to read and reply.
                </p>
              </div>
            ) : (
              <>
                <div className="flex flex-wrap items-center justify-between gap-4 border-b border-gray-100 p-5">
                  <div>
                    <h2 className="font-extrabold">
                      {selectedConversation.subject}
                    </h2>
                    <p className="mt-1 text-xs text-gray-500">
                      Customer ID: {selectedConversation.customer_id}
                    </p>
                    {selectedConversation.booking_id && (
                      <p className="mt-1 text-xs text-gray-500">
                        Booking ID: {selectedConversation.booking_id}
                      </p>
                    )}
                  </div>

                  {userRole === 'admin' ? (
                    <div>
                      <label
                        htmlFor="conversation-status"
                        className="mb-1 block text-xs font-bold text-gray-500"
                      >
                        Conversation status
                      </label>
                      <select
                        id="conversation-status"
                        value={selectedConversation.status}
                        disabled={updatingStatus}
                        onChange={(event) =>
                          void changeStatus(
                            event.target.value as 'open' | 'in_progress' | 'resolved'
                          )
                        }
                        className="rounded-xl border border-gray-200 bg-white px-3 py-2 text-sm font-bold outline-none focus:border-[#3A82E6] disabled:opacity-50"
                      >
                        <option value="open">Open</option>
                        <option value="in_progress">In Progress</option>
                        <option value="resolved">Resolved</option>
                      </select>
                    </div>
                  ) : (
                    <span
                      className={`rounded-full px-3 py-2 text-xs font-bold ${statusStyle(selectedConversation.status)}`}
                    >
                      {statusLabel(selectedConversation.status)}
                    </span>
                  )}
                </div>

                <div className="flex-1 space-y-4 overflow-y-auto bg-[#F8FAFD] p-5">
                  {loadingMessages ? (
                    <p className="text-center text-sm text-gray-500">
                      Loading messages...
                    </p>
                  ) : messages.length === 0 ? (
                    <p className="py-12 text-center text-sm text-gray-500">
                      No messages in this conversation yet.
                    </p>
                  ) : (
                    messages.map((item) => {
                      const isSupport =
                        item.sender_type === 'admin' ||
                        item.sender_type === 'support_rep';

                      let senderName = 'Customer';

                      if (item.sender_type === 'admin') {
                        senderName = 'Bri Support';
                      } else if (item.sender_type === 'support_rep') {
                        senderName =
                          representativeNames[item.sender_id] ??
                          (item.sender_id === currentUserId
                            ? representativeName
                            : 'Bri Support');
                      }

                      return (
                        <div
                          key={item.id}
                          className={`flex ${isSupport ? 'justify-end' : 'justify-start'}`}
                        >
                          <div
                            className={`max-w-[85%] rounded-2xl px-4 py-3 ${
                              isSupport
                                ? 'rounded-br-md bg-[#3A82E6] text-white'
                                : 'rounded-bl-md border border-gray-100 bg-white text-[#182235]'
                            }`}
                          >
                            <p
                              className={`mb-1 text-[11px] font-bold ${
                                isSupport ? 'text-blue-100' : 'text-[#3A82E6]'
                              }`}
                            >
                              {senderName}
                            </p>
                            <p className="whitespace-pre-wrap break-words text-sm leading-6">
                              {item.message}
                            </p>
                            <p
                              className={`mt-2 text-[10px] ${
                                isSupport ? 'text-blue-100' : 'text-gray-400'
                              }`}
                            >
                              {formatDate(item.created_at)}
                            </p>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>

                <div className="border-t border-gray-100 p-5">
                  {selectedConversation.status === 'resolved' ? (
                    <div className="rounded-xl bg-green-50 p-4 text-sm text-green-800">
                      This conversation is resolved.
                      {userRole === 'admin'
                        ? ' Change its status to Open or In Progress to reply again.'
                        : ' Please contact an administrator if this conversation needs to be reopened.'}
                    </div>
                  ) : (
                    <form onSubmit={sendReply}>
                      <label
                        htmlFor="support-reply"
                        className="mb-2 block text-sm font-bold text-gray-700"
                      >
                        Reply to customer
                      </label>

                      <textarea
                        id="support-reply"
                        value={reply}
                        onChange={(event) => setReply(event.target.value)}
                        placeholder="Write your response..."
                        maxLength={2000}
                        rows={4}
                        className="w-full resize-y rounded-xl border border-gray-200 p-4 text-sm outline-none focus:border-[#3A82E6]"
                      />

                      <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
                        <span className="text-xs text-gray-400">
                          {reply.length}/2000 characters
                        </span>

                        <button
                          type="submit"
                          disabled={sending || !reply.trim()}
                          className="rounded-xl bg-[#3A82E6] px-6 py-3 text-sm font-bold text-white hover:bg-[#2B70D2] disabled:cursor-not-allowed disabled:opacity-50"
                        >
                          {sending ? 'Sending...' : 'Send reply'}
                        </button>
                      </div>
                    </form>
                  )}
                </div>
              </>
            )}
          </section>
        </div>
      </div>
    </main>
  );
}
