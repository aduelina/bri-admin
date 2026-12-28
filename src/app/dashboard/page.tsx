
'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { supabase } from '@/lib/supabase';

type Application = {
  id: string;
  driver_id: string;
  status: string;
  submitted_at: string;
  review_notes: string | null;
};

type Profile = {
  id: string;
  full_name: string;
  email: string;
  phone: string;
  vehicle_type: string;
};

type Vehicle = {
  driver_id: string;
  make: string;
  model: string;
  plate_number: string;
  service_type: string;
};

type DriverRow = Application & {
  profile?: Profile;
  vehicle?: Vehicle;
};

type Filter = 'all' | 'pending' | 'approved' | 'rejected';

function displayDate(value: string) {
  const date = new Date(value);

  return Number.isNaN(date.getTime())
    ? '—'
    : date.toLocaleDateString('en-NG', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      });
}

function displayStatus(status: string) {
  return status.replace(/_/g, ' ').replace(/\b\w/g, (letter) =>
    letter.toUpperCase()
  );
}

function statusClass(status: string) {
  if (status === 'approved') return 'bg-green-50 text-green-700';
  if (status === 'rejected') return 'bg-red-50 text-red-700';
  return 'bg-amber-50 text-amber-700';
}

export default function AdminDashboard() {
  const router = useRouter();

  const [rows, setRows] = useState<DriverRow[]>([]);
  const [filter, setFilter] = useState<Filter>('all');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [error, setError] = useState('');
  const [adminEmail, setAdminEmail] = useState('');
  const [authorized, setAuthorized] = useState(false);

  const loadDashboard = useCallback(async (initial = false) => {
    if (initial) setLoading(true);
    else setRefreshing(true);

    setError('');

    try {
      const { data: auth, error: authError } =
        await supabase.auth.getUser();

      if (authError || !auth.user) {
        router.replace('/');
        return;
      }

      const { data: admin, error: adminError } = await supabase
        .from('bri_admins')
        .select('user_id')
        .eq('user_id', auth.user.id)
        .maybeSingle();

      if (adminError) throw adminError;

      if (!admin) {
        setAuthorized(false);
        setRows([]);
        setError(
          'Access denied. This account is not a Bri administrator.'
        );
        return;
      }

      setAuthorized(true);
      setAdminEmail(auth.user.email ?? 'Administrator');

      const { data: applications, error: appsError } = await supabase
        .from('driver_applications')
        .select('id,driver_id,status,submitted_at,review_notes')
        .order('submitted_at', { ascending: false });

      if (appsError) throw appsError;

      const apps = (applications ?? []) as Application[];

      if (apps.length === 0) {
        setRows([]);
        return;
      }

      const ids = [...new Set(apps.map((app) => app.driver_id))];

      const [profilesResult, vehiclesResult] = await Promise.all([
        supabase
          .from('driver_profiles')
          .select('id,full_name,email,phone,vehicle_type')
          .in('id', ids),

        supabase
          .from('driver_vehicles')
          .select('driver_id,make,model,plate_number,service_type')
          .in('driver_id', ids),
      ]);

      if (profilesResult.error) throw profilesResult.error;
      if (vehiclesResult.error) throw vehiclesResult.error;

      const profiles = new Map(
        ((profilesResult.data ?? []) as Profile[]).map((item) => [
          item.id,
          item,
        ])
      );

      const vehicles = new Map(
        ((vehiclesResult.data ?? []) as Vehicle[]).map((item) => [
          item.driver_id,
          item,
        ])
      );

      setRows(
        apps.map((app) => ({
          ...app,
          profile: profiles.get(app.driver_id),
          vehicle: vehicles.get(app.driver_id),
        }))
      );
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to load driver applications.'
      );
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [router]);

  useEffect(() => {
    void loadDashboard(true);
  }, [loadDashboard]);

  async function handleLogout() {
    if (signingOut) return;

    setSigningOut(true);

    const { error: logoutError } = await supabase.auth.signOut();

    if (logoutError) {
      setError(logoutError.message);
      setSigningOut(false);
      return;
    }

    router.replace('/');
  }

  const pending = rows.filter((row) =>
    ['pending', 'submitted', 'under_review'].includes(row.status)
  ).length;

  const approved = rows.filter(
    (row) => row.status === 'approved'
  ).length;

  const rejected = rows.filter(
    (row) => row.status === 'rejected'
  ).length;

  const filteredRows = rows.filter(
    (row) =>
      filter === 'all' ||
      (filter === 'pending'
        ? ['pending', 'submitted', 'under_review'].includes(row.status)
        : row.status === filter)
  );

  if (loading) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#F7F9FC] text-gray-600">
        Checking Bri administrator access and loading applications...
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
            {error || 'Administrator access is required.'}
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
            <h1 className="text-3xl font-extrabold tracking-tight text-[#3A82E6]">
              bri admin.
            </h1>

            <p className="mt-1 text-sm text-gray-500">
              Driver operations dashboard
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <span
              className="max-w-56 truncate text-sm text-gray-500"
              title={adminEmail}
            >
              {adminEmail}
            </span>

            <button
              onClick={handleLogout}
              disabled={signingOut}
              className="rounded-xl border border-gray-200 px-4 py-2.5 text-sm font-bold text-gray-700 hover:bg-gray-50 disabled:opacity-50"
            >
              {signingOut ? 'Signing out...' : 'Log out'}
            </button>
          </div>
        </div>
      </header>

      <div className="mx-auto max-w-7xl px-5 py-8 sm:px-8">
        <div className="mb-7 flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="mb-2 text-xs font-extrabold uppercase tracking-widest text-[#3A82E6]">
              Overview
            </p>

            <h2 className="text-3xl font-extrabold">
              Driver applications
            </h2>

            <p className="mt-2 text-sm text-gray-500">
              Review application activity from your Bri Driver app.
            </p>
          </div>

          <div className="flex flex-wrap gap-3">
            <button
              onClick={() => router.push('/dashboard/support')}
              className="rounded-xl bg-[#3A82E6] px-5 py-3 text-sm font-bold text-white hover:bg-[#2B70D2]"
            >
              Customer Support
            </button>

            <button
              onClick={() => router.push('/dashboard/live-drivers')}
              className="rounded-xl border border-[#3A82E6] bg-white px-5 py-3 text-sm font-bold text-[#3A82E6] hover:bg-[#E8F1FD]"
            >
              Live Drivers Map
            </button>

            <button
              onClick={() => router.push('/dashboard/promotions')}
              className="rounded-xl border border-[#3A82E6] bg-white px-5 py-3 text-sm font-bold text-[#3A82E6] hover:bg-[#E8F1FD]"
            >
              Promotions & Offers
            </button>

            <button
              onClick={() => router.push('/dashboard/announcements')}
              className="rounded-xl border border-[#3A82E6] bg-white px-5 py-3 text-sm font-bold text-[#3A82E6] hover:bg-[#E8F1FD]"
            >
              Service Announcements
            </button>

            <button
              onClick={() => void loadDashboard()}
              disabled={refreshing}
              className="rounded-xl bg-[#3A82E6] px-5 py-3 text-sm font-bold text-white hover:bg-[#2B70D2] disabled:opacity-60"
            >
              {refreshing ? 'Refreshing...' : 'Refresh data'}
            </button>
          </div>
        </div>

        {error && (
          <div
            role="alert"
            className="mb-5 rounded-xl border border-red-100 bg-red-50 p-4 text-sm text-red-700"
          >
            {error}
          </div>
        )}

        <div className="mb-8 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {[
            {
              label: 'Total applications',
              value: rows.length,
              color: 'text-[#3A82E6]',
            },
            {
              label: 'Pending approval',
              value: pending,
              color: 'text-amber-600',
            },
            {
              label: 'Approved',
              value: approved,
              color: 'text-green-700',
            },
            {
              label: 'Rejected',
              value: rejected,
              color: 'text-red-600',
            },
          ].map((stat) => (
            <div
              key={stat.label}
              className="rounded-3xl border border-[#EDF1F6] bg-white p-6"
            >
              <p className="text-sm font-semibold text-gray-500">
                {stat.label}
              </p>

              <p className={`mt-4 text-4xl font-extrabold ${stat.color}`}>
                {stat.value}
              </p>
            </div>
          ))}
        </div>

        <section className="overflow-hidden rounded-3xl border border-[#EDF1F6] bg-white">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-gray-100 p-6">
            <div>
              <h3 className="text-xl font-extrabold">Applications</h3>

              <p className="mt-1 text-sm text-gray-500">
                Live records from Supabase
              </p>
            </div>

            <div
              className="flex flex-wrap gap-2"
              aria-label="Filter applications"
            >
              {(['all', 'pending', 'approved', 'rejected'] as Filter[]).map(
                (option) => (
                  <button
                    key={option}
                    onClick={() => setFilter(option)}
                    aria-pressed={filter === option}
                    className={`rounded-xl px-4 py-2 text-sm font-bold capitalize ${
                      filter === option
                        ? 'bg-[#3A82E6] text-white'
                        : 'bg-[#F2F5F9] text-gray-600 hover:bg-[#E7ECF3]'
                    }`}
                  >
                    {option}
                  </button>
                )
              )}
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full min-w-[850px] text-left text-sm">
              <thead className="bg-[#F8FAFD] text-xs uppercase tracking-wide text-gray-500">
                <tr>
                  <th className="px-6 py-4">Driver</th>
                  <th className="px-6 py-4">Vehicle</th>
                  <th className="px-6 py-4">Service</th>
                  <th className="px-6 py-4">Submitted</th>
                  <th className="px-6 py-4">Status</th>
                  <th className="px-6 py-4">Action</th>
                </tr>
              </thead>

              <tbody className="divide-y divide-gray-100">
                {filteredRows.map((row) => (
                  <tr key={row.id} className="hover:bg-[#FAFCFF]">
                    <td className="px-6 py-5">
                      <p className="font-bold">
                        {row.profile?.full_name || 'Profile unavailable'}
                      </p>

                      <p className="mt-1 text-xs text-gray-500">
                        {row.profile?.email || '—'}
                      </p>
                    </td>

                    <td className="px-6 py-5">
                      <p className="font-semibold capitalize">
                        {row.profile?.vehicle_type || '—'}
                      </p>

                      <p className="mt-1 text-xs text-gray-500">
                        {[row.vehicle?.make, row.vehicle?.model]
                          .filter(Boolean)
                          .join(' ') || '—'}
                      </p>
                    </td>

                    <td className="px-6 py-5 capitalize text-gray-600">
                      {row.vehicle?.service_type?.replace(/_/g, ' ') || '—'}
                    </td>

                    <td className="px-6 py-5 text-gray-600">
                      {displayDate(row.submitted_at)}
                    </td>

                    <td className="px-6 py-5">
                      <span
                        className={`inline-block rounded-full px-3 py-1.5 text-xs font-bold ${statusClass(
                          row.status
                        )}`}
                      >
                        {displayStatus(row.status)}
                      </span>
                    </td>

                    <td className="px-6 py-5">
                      <button
                        onClick={() =>
                          router.push(`/dashboard/drivers/${row.id}`)
                        }
                        className="rounded-xl bg-[#E8F1FD] px-4 py-2 font-bold text-[#3A82E6] hover:bg-blue-100"
                      >
                        Review
                      </button>
                    </td>
                  </tr>
                ))}

                {filteredRows.length === 0 && (
                  <tr>
                    <td
                      colSpan={6}
                      className="px-6 py-14 text-center text-gray-500"
                    >
                      {rows.length === 0
                        ? 'No driver applications have been submitted yet.'
                        : 'No applications match this filter.'}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>

        <p className="mt-5 text-center text-xs text-gray-400">
          Open an application to review driver details, documents, and approval status.
        </p>
      </div>
    </main>
  );
}
