
'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { supabase } from '@/lib/supabase';

type Promotion = {
  id: string;
  title: string;
  message: string;
  discount_code: string | null;
  status: string;
  scheduled_at: string | null;
  sent_at: string | null;
  created_at: string;
};

function getLocalDateTime() {
  const date = new Date();
  date.setMinutes(date.getMinutes() - date.getTimezoneOffset());
  return date.toISOString().slice(0, 16);
}

export default function PromotionsPage() {
  const router = useRouter();

  const [title, setTitle] = useState('');
  const [message, setMessage] = useState('');
  const [discountCode, setDiscountCode] = useState('');
  const [sendType, setSendType] = useState<'now' | 'schedule'>('now');
  const [scheduledAt, setScheduledAt] = useState('');

  const [promotions, setPromotions] = useState<Promotion[]>([]);
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  async function loadPromotions() {
    const { data, error } = await supabase
      .from('bri_promotions')
      .select('*')
      .order('created_at', { ascending: false });

    if (error) {
      setError(error.message);
    } else {
      setPromotions((data ?? []) as Promotion[]);
    }
  }

  useEffect(() => {
    async function initialize() {
      const { data: auth } = await supabase.auth.getUser();

      if (!auth.user) {
        router.replace('/');
        return;
      }

      const { data: admin, error: adminError } = await supabase
        .from('bri_admins')
        .select('user_id')
        .eq('user_id', auth.user.id)
        .maybeSingle();

      if (adminError || !admin) {
        router.replace('/dashboard');
        return;
      }

      await loadPromotions();
      setLoading(false);
    }

    void initialize();
  }, [router]);

  async function createPromotion() {
    if (!title.trim() || !message.trim()) {
      setError('Please enter a promotion title and message.');
      return;
    }

    if (
      sendType === 'schedule' &&
      (!scheduledAt || new Date(scheduledAt).getTime() <= Date.now())
    ) {
      setError('Please choose a future date and time.');
      return;
    }

    if (sending) return;

    setSending(true);
    setError('');
    setNotice('');

    try {
      const { data: auth } = await supabase.auth.getUser();

      if (!auth.user) {
        throw new Error('Please log in again.');
      }

      const promotionData = {
        title: title.trim(),
        message: message.trim(),
        discount_code: discountCode.trim() || null,
        audience: 'all',
        status: sendType === 'now' ? 'draft' : 'scheduled',
        scheduled_at:
          sendType === 'schedule'
            ? new Date(scheduledAt).toISOString()
            : null,
        created_by: auth.user.id,
      };

      const { data: promotion, error: createError } = await supabase
        .from('bri_promotions')
        .insert(promotionData)
        .select()
        .single();

      if (createError) throw createError;

      if (sendType === 'now') {
        const { data: count, error: sendError } = await supabase.rpc(
          'bri_send_promotion',
          { p_promotion_id: promotion.id }
        );

        if (sendError) {
          throw new Error(
            `Promotion saved as a draft, but sending failed: ${sendError.message}`
          );
        }

        setNotice(
          `Promotion sent successfully! ${count} customer notification(s) added to the queue.`
        );
      } else {
        setNotice(
          `Promotion scheduled successfully for ${new Date(
            scheduledAt
          ).toLocaleString()}.`
        );
      }

      setTitle('');
      setMessage('');
      setDiscountCode('');
      setScheduledAt('');
      setSendType('now');

      await loadPromotions();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong.');
      await loadPromotions();
    } finally {
      setSending(false);
    }
  }

  if (loading) {
    return (
      <main className="min-h-screen flex items-center justify-center bg-[#F7F9FC]">
        Loading Promotions & Offers...
      </main>
    );
  }

  const scheduledPromotions = promotions.filter(
    (promotion) => promotion.status === 'scheduled'
  );

  return (
    <main className="min-h-screen bg-[#F7F9FC] text-[#0A0E17]">
      <header className="border-b bg-white px-5 py-5 sm:px-8">
        <div className="mx-auto flex max-w-7xl items-center justify-between">
          <div>
            <h1 className="text-3xl font-extrabold text-[#3A82E6]">
              bri admin.
            </h1>
            <p className="text-sm text-gray-500">Promotions & Offers</p>
          </div>

          <button
            onClick={() => router.push('/dashboard')}
            className="rounded-xl border px-4 py-2 text-sm font-bold hover:bg-gray-50"
          >
            Back to Dashboard
          </button>
        </div>
      </header>

      <div className="mx-auto max-w-7xl space-y-8 px-5 py-8 sm:px-8">
        <div>
          <p className="text-xs font-extrabold uppercase tracking-widest text-[#3A82E6]">
            Customer engagement
          </p>
          <h2 className="mt-2 text-3xl font-extrabold">
            Promotions & Offers
          </h2>
          <p className="mt-2 text-sm text-gray-500">
            Create special offers and send them to Bri customers.
          </p>
        </div>

        {error && (
          <div
            role="alert"
            className="rounded-xl bg-red-50 p-4 text-sm text-red-700"
          >
            {error}
          </div>
        )}

        {notice && (
          <div
            role="status"
            className="rounded-xl bg-green-50 p-4 text-sm text-green-700"
          >
            {notice}
          </div>
        )}

        <section className="rounded-3xl border border-[#EDF1F6] bg-white p-6 sm:p-8">
          <h3 className="text-xl font-extrabold">Create a promotion</h3>
          <p className="mt-1 text-sm text-gray-500">
            Choose whether to send your promotion now or schedule it for later.
          </p>

          <div className="mt-6 space-y-5">
            <div>
              <label className="mb-2 block text-sm font-bold">
                Promotion title
              </label>
              <input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Special weekend offer!"
                maxLength={80}
                className="w-full rounded-xl border border-gray-200 px-4 py-3 outline-none focus:border-[#3A82E6]"
              />
            </div>

            <div>
              <label className="mb-2 block text-sm font-bold">
                Message
              </label>
              <textarea
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                placeholder="Tell customers about your special offer..."
                rows={4}
                maxLength={250}
                className="w-full rounded-xl border border-gray-200 px-4 py-3 outline-none focus:border-[#3A82E6]"
              />
              <p className="mt-1 text-right text-xs text-gray-400">
                {message.length}/250
              </p>
            </div>

            <div>
              <label className="mb-2 block text-sm font-bold">
                Discount code (optional)
              </label>
              <input
                value={discountCode}
                onChange={(e) => setDiscountCode(e.target.value)}
                placeholder="e.g. BRI15"
                maxLength={40}
                className="w-full rounded-xl border border-gray-200 px-4 py-3 outline-none focus:border-[#3A82E6]"
              />
            </div>

            <div>
              <label className="mb-2 block text-sm font-bold">
                When should this promotion be sent?
              </label>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <button
                  type="button"
                  onClick={() => setSendType('now')}
                  className={`rounded-xl border p-4 text-left ${
                    sendType === 'now'
                      ? 'border-[#3A82E6] bg-[#F2F6FC]'
                      : 'border-gray-200 bg-white'
                  }`}
                >
                  <span className="block font-bold">Send Now</span>
                  <span className="mt-1 block text-xs text-gray-500">
                    Send the promotion immediately.
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setSendType('schedule')}
                  className={`rounded-xl border p-4 text-left ${
                    sendType === 'schedule'
                      ? 'border-[#3A82E6] bg-[#F2F6FC]'
                      : 'border-gray-200 bg-white'
                  }`}
                >
                  <span className="block font-bold">Schedule Promotion</span>
                  <span className="mt-1 block text-xs text-gray-500">
                    Choose a future date and time.
                  </span>
                </button>
              </div>
            </div>

            {sendType === 'schedule' && (
              <div>
                <label className="mb-2 block text-sm font-bold">
                  Scheduled date and time
                </label>
                <input
                  type="datetime-local"
                  value={scheduledAt}
                  min={getLocalDateTime()}
                  onChange={(e) => setScheduledAt(e.target.value)}
                  className="w-full rounded-xl border border-gray-200 px-4 py-3 outline-none focus:border-[#3A82E6]"
                />
                <p className="mt-2 text-xs text-gray-500">
                  The promotion will be checked and sent automatically when
                  this time arrives. Times are based on your local device time.
                </p>
              </div>
            )}

            <div className="rounded-xl bg-[#F2F6FC] p-4 text-sm text-gray-600">
              <strong>Audience:</strong> All customers who have enabled
              promotional notifications.
            </div>

            <button
              onClick={createPromotion}
              disabled={
                sending ||
                !title.trim() ||
                !message.trim() ||
                (sendType === 'schedule' && !scheduledAt)
              }
              className="w-full rounded-xl bg-[#3A82E6] px-6 py-4 font-bold text-white hover:bg-[#2B70D2] disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto"
            >
              {sending
                ? 'Processing...'
                : sendType === 'now'
                ? 'Send to Customers'
                : 'Schedule Promotion'}
            </button>
          </div>
        </section>

        <section className="overflow-hidden rounded-3xl border border-[#EDF1F6] bg-white">
          <div className="border-b p-6">
            <h3 className="text-xl font-extrabold">
              Scheduled Promotions ({scheduledPromotions.length})
            </h3>
            <p className="mt-1 text-sm text-gray-500">
              Promotions waiting for their scheduled sending time.
            </p>
          </div>

          {scheduledPromotions.length === 0 ? (
            <p className="p-8 text-center text-sm text-gray-500">
              No upcoming promotions.
            </p>
          ) : (
            <div className="divide-y divide-gray-100">
              {scheduledPromotions.map((promotion) => (
                <div key={promotion.id} className="p-6">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <h4 className="font-bold">{promotion.title}</h4>
                    <span className="rounded-full bg-blue-50 px-3 py-1 text-xs font-bold text-blue-700">
                      Scheduled
                    </span>
                  </div>

                  <p className="mt-2 text-sm text-gray-600">
                    {promotion.message}
                  </p>

                  {promotion.discount_code && (
                    <p className="mt-2 text-xs text-gray-500">
                      Discount code: {promotion.discount_code}
                    </p>
                  )}

                  {promotion.scheduled_at && (
                    <p className="mt-2 text-xs font-bold text-[#3A82E6]">
                      Scheduled for:{' '}
                      {new Date(promotion.scheduled_at).toLocaleString()}
                    </p>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="overflow-hidden rounded-3xl border border-[#EDF1F6] bg-white">
          <div className="border-b p-6">
            <h3 className="text-xl font-extrabold">Promotion history</h3>
            <p className="mt-1 text-sm text-gray-500">
              All previously created campaigns.
            </p>
          </div>

          {promotions.length === 0 ? (
            <p className="p-8 text-center text-sm text-gray-500">
              No promotions created yet.
            </p>
          ) : (
            <div className="divide-y divide-gray-100">
              {promotions.map((promotion) => (
                <div key={promotion.id} className="p-6">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <h4 className="font-bold">{promotion.title}</h4>

                    <span
                      className={`rounded-full px-3 py-1 text-xs font-bold capitalize ${
                        promotion.status === 'sent'
                          ? 'bg-green-50 text-green-700'
                          : promotion.status === 'scheduled'
                          ? 'bg-blue-50 text-blue-700'
                          : 'bg-gray-100 text-gray-600'
                      }`}
                    >
                      {promotion.status}
                    </span>
                  </div>

                  <p className="mt-2 text-sm text-gray-600">
                    {promotion.message}
                  </p>

                  {promotion.discount_code && (
                    <p className="mt-2 text-xs text-gray-500">
                      Discount code: {promotion.discount_code}
                    </p>
                  )}

                  {promotion.scheduled_at && (
                    <p className="mt-2 text-xs text-gray-500">
                      Scheduled for:{' '}
                      {new Date(promotion.scheduled_at).toLocaleString()}
                    </p>
                  )}

                  {promotion.sent_at && (
                    <p className="mt-2 text-xs text-green-700">
                      Sent: {new Date(promotion.sent_at).toLocaleString()}
                    </p>
                  )}

                  <p className="mt-2 text-xs text-gray-400">
                    Created: {new Date(promotion.created_at).toLocaleString()}
                  </p>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
