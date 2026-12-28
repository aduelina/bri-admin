
'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { supabase } from '@/lib/supabase';

type Announcement = {
  id: string;
  title: string;
  body: string;
  audience: 'customers' | 'drivers' | 'both';
  created_at: string;
};

type SendResult = {
  success?: boolean;
  customers_queued?: number;
  drivers_queued?: number;
};

export default function ServiceAnnouncementsPage() {
  const router = useRouter();

  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [audience, setAudience] = useState<'customers' | 'drivers' | 'both'>('both');
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [errorMessage, setErrorMessage] = useState('');
  const [successMessage, setSuccessMessage] = useState('');

  const loadAnnouncements = useCallback(async () => {
    const { data, error } = await supabase
      .from('bri_service_announcements')
      .select('id, title, body, audience, created_at')
      .order('created_at', { ascending: false });

    if (error) throw error;

    setAnnouncements((data || []) as Announcement[]);
  }, []);

  useEffect(() => {
    let active = true;

    async function initialize() {
      try {
        const { data: { user }, error: authError } =
          await supabase.auth.getUser();

        if (authError) throw authError;

        if (!user) {
          router.replace('/');
          return;
        }

        const { data: admin, error: adminError } = await supabase
          .from('bri_admins')
          .select('user_id')
          .eq('user_id', user.id)
          .maybeSingle();

        if (adminError) throw adminError;

        if (!admin) {
          router.replace('/dashboard');
          return;
        }

        const { data, error } = await supabase
          .from('bri_service_announcements')
          .select('id, title, body, audience, created_at')
          .order('created_at', { ascending: false });

        if (error) throw error;

        if (active) {
          setAnnouncements((data || []) as Announcement[]);
        }
      } catch (error) {
        if (active) {
          setErrorMessage(
            error instanceof Error
              ? error.message
              : 'Unable to load announcements.'
          );
        }
      } finally {
        if (active) setLoading(false);
      }
    }

    initialize();

    return () => {
      active = false;
    };
  }, [router]);

  async function handleSend(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();

    if (sending) return;

    const cleanTitle = title.trim();
    const cleanBody = body.trim();

    if (!cleanTitle || !cleanBody) {
      setErrorMessage('Please enter both a title and a message.');
      return;
    }

    if (cleanTitle.length > 100 || cleanBody.length > 1000) {
      setErrorMessage('The title or message exceeds its character limit.');
      return;
    }

    const audienceLabel =
      audience === 'both'
        ? 'customers and drivers'
        : audience;

    const confirmed = window.confirm(
      `Send this announcement to ${audienceLabel}? This will create an in-app notification for every eligible recipient.`
    );

    if (!confirmed) return;

    setSending(true);
    setErrorMessage('');
    setSuccessMessage('');

    try {
      const { data, error } = await supabase.rpc(
        'bri_send_service_announcement',
        {
          p_title: cleanTitle,
          p_body: cleanBody,
          p_audience: audience,
        }
      );

      if (error) throw error;

      const result = data as SendResult;

      if (!result?.success) {
        throw new Error('The announcement could not be confirmed as sent.');
      }

      const customerCount = result.customers_queued ?? 0;
      const driverCount = result.drivers_queued ?? 0;

      setSuccessMessage(
        `Announcement saved successfully. ${customerCount} customer notification(s) and ${driverCount} driver notification(s) added to the notification queue.`
      );

      setTitle('');
      setBody('');

      await loadAnnouncements();
    } catch (error) {
      setErrorMessage(
        error instanceof Error
          ? error.message
          : 'Unable to send announcement. Please try again.'
      );
    } finally {
      setSending(false);
    }
  }

  const audienceName = (value: string) => {
    if (value === 'customers') return 'Customers';
    if (value === 'drivers') return 'Drivers';
    return 'Customers and Drivers';
  };

  if (loading) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#F7F9FC]">
        <p className="text-sm font-medium text-gray-500">
          Loading announcements...
        </p>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-[#F7F9FC] px-5 py-8 sm:px-8">
      <div className="mx-auto max-w-5xl">

        <button
          onClick={() => router.push('/dashboard')}
          className="mb-6 text-sm font-semibold text-[#3A82E6] hover:underline"
        >
          ← Back to Dashboard
        </button>

        <div className="mb-8">
          <p className="text-sm font-semibold text-[#3A82E6]">
            BRI ADMIN
          </p>

          <h1 className="mt-2 text-3xl font-extrabold text-[#0A0E17]">
            Service Announcements
          </h1>

          <p className="mt-2 text-sm text-gray-500">
            Send important Bri service updates to customers, drivers, or both.
          </p>
        </div>

        <section className="rounded-3xl border border-gray-100 bg-white p-6 shadow-sm sm:p-8">
          <h2 className="text-xl font-extrabold text-[#0A0E17]">
            Create announcement
          </h2>

          <p className="mt-2 text-sm text-gray-500">
            Announcements are saved to notification history, including for recipients without an enabled push token.
          </p>

          <form onSubmit={handleSend} className="mt-7 space-y-6">

            <div>
              <label
                htmlFor="announcement-title"
                className="mb-2 block text-sm font-semibold text-gray-700"
              >
                Announcement title
              </label>

              <input
                id="announcement-title"
                type="text"
                maxLength={100}
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Scheduled service maintenance"
                className="w-full rounded-xl border border-gray-200 px-4 py-3 text-gray-900 outline-none focus:border-[#3A82E6] focus:ring-2 focus:ring-blue-100"
              />

              <p className="mt-1 text-right text-xs text-gray-400">
                {title.length}/100
              </p>
            </div>

            <div>
              <label
                htmlFor="announcement-body"
                className="mb-2 block text-sm font-semibold text-gray-700"
              >
                Message
              </label>

              <textarea
                id="announcement-body"
                required
                maxLength={1000}
                rows={5}
                value={body}
                onChange={(e) => setBody(e.target.value)}
                placeholder="Write the important service update..."
                className="w-full resize-y rounded-xl border border-gray-200 px-4 py-3 text-gray-900 outline-none focus:border-[#3A82E6] focus:ring-2 focus:ring-blue-100"
              />

              <p className="mt-1 text-right text-xs text-gray-400">
                {body.length}/1000
              </p>
            </div>

            <div>
              <label
                htmlFor="announcement-audience"
                className="mb-2 block text-sm font-semibold text-gray-700"
              >
                Send to
              </label>

              <select
                id="announcement-audience"
                value={audience}
                onChange={(e) =>
                  setAudience(e.target.value as 'customers' | 'drivers' | 'both')
                }
                className="w-full rounded-xl border border-gray-200 bg-white px-4 py-3 text-gray-900 outline-none focus:border-[#3A82E6] focus:ring-2 focus:ring-blue-100"
              >
                <option value="customers">Customers only</option>
                <option value="drivers">Drivers only</option>
                <option value="both">Customers and Drivers</option>
              </select>
            </div>

            {errorMessage && (
              <div
                role="alert"
                className="rounded-xl border border-red-100 bg-red-50 px-4 py-3 text-sm text-red-700"
              >
                {errorMessage}
              </div>
            )}

            {successMessage && (
              <div
                role="status"
                className="rounded-xl border border-green-100 bg-green-50 px-4 py-3 text-sm text-green-700"
              >
                {successMessage}
              </div>
            )}

            <button
              type="submit"
              disabled={sending}
              className="w-full rounded-xl bg-[#3A82E6] px-5 py-4 font-bold text-white transition hover:bg-[#2B70D2] disabled:cursor-not-allowed disabled:opacity-60 sm:w-auto"
            >
              {sending ? 'Sending announcement...' : 'Send Announcement'}
            </button>
          </form>
        </section>

        <section className="mt-8 rounded-3xl border border-gray-100 bg-white p-6 shadow-sm sm:p-8">
          <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-xl font-extrabold text-[#0A0E17]">
                Announcement history
              </h2>
              <p className="mt-1 text-sm text-gray-500">
                Previously created service announcements.
              </p>
            </div>

            <button
              onClick={async () => {
                setErrorMessage('');
                try {
                  await loadAnnouncements();
                } catch (error) {
                  setErrorMessage(
                    error instanceof Error
                      ? error.message
                      : 'Unable to refresh history.'
                  );
                }
              }}
              className="rounded-xl border border-gray-200 px-4 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-50"
            >
              Refresh history
            </button>
          </div>

          {announcements.length === 0 ? (
            <div className="rounded-2xl bg-gray-50 px-5 py-10 text-center">
              <p className="font-semibold text-gray-700">
                No announcements yet.
              </p>
              <p className="mt-2 text-sm text-gray-500">
                Announcements you send will appear here.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {announcements.map((item) => (
                <article
                  key={item.id}
                  className="rounded-2xl border border-gray-100 p-5"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <h3 className="font-bold text-[#0A0E17]">
                      {item.title}
                    </h3>

                    <span className="rounded-full bg-blue-50 px-3 py-1 text-xs font-semibold text-[#3A82E6]">
                      {audienceName(item.audience)}
                    </span>
                  </div>

                  <p className="mt-3 whitespace-pre-wrap text-sm leading-6 text-gray-600">
                    {item.body}
                  </p>

                  <p className="mt-4 text-xs text-gray-400">
                    {new Date(item.created_at).toLocaleString()}
                  </p>
                </article>
              ))}
            </div>
          )}
        </section>

      </div>
    </main>
  );
}
