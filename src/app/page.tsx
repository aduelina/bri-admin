
'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { supabase } from '@/lib/supabase';

export default function AdminLogin() {
  const router = useRouter();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');

  async function handleLogin(
    e: React.FormEvent<HTMLFormElement>
  ) {
    e.preventDefault();

    if (loading) return;

    setLoading(true);
    setErrorMessage('');

    try {
      const { data, error } =
        await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        });

      if (error) throw error;

      if (!data.user) {
        throw new Error('Unable to verify your account.');
      }

      // First, check whether this account is an administrator.
      const { data: admin, error: adminError } =
        await supabase
          .from('bri_admins')
          .select('user_id')
          .eq('user_id', data.user.id)
          .maybeSingle();

      if (adminError) throw adminError;

      if (admin) {
        router.replace('/dashboard');
        return;
      }

      // If not an administrator, check for an active support representative.
      const { data: representative, error: repError } =
        await supabase
          .from('bri_support_representatives')
          .select('id, display_name, is_active')
          .eq('user_id', data.user.id)
          .eq('is_active', true)
          .maybeSingle();

      if (repError) throw repError;

      if (representative) {
        router.replace('/dashboard/support');
        return;
      }

      // Neither an administrator nor an active representative.
      await supabase.auth.signOut();

      throw new Error(
        'Access denied. This account is not registered as a Bri administrator or active support representative.'
      );
    } catch (error) {
      setErrorMessage(
        error instanceof Error
          ? error.message
          : 'Login failed. Please try again.'
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#F7F9FC] px-5 py-10">
      <div className="w-full max-w-md">

        {/* BRAND */}
        <div className="mb-10 text-center">
          <h1 className="text-5xl font-extrabold tracking-tight text-[#3A82E6]">
            bri admin.
          </h1>

          <p className="mt-3 text-sm text-gray-500">
            Secure operations dashboard
          </p>
        </div>

        {/* LOGIN CARD */}
        <div className="rounded-3xl border border-gray-100 bg-white p-8 shadow-sm sm:p-10">

          <h2 className="text-2xl font-extrabold text-[#0A0E17]">
            Welcome back.
          </h2>

          <p className="mt-2 text-sm leading-6 text-gray-500">
            Sign in to access your Bri operations or customer support workspace.
          </p>

          <form
            onSubmit={handleLogin}
            className="mt-8 space-y-5"
          >

            {/* EMAIL */}
            <div>
              <label
                htmlFor="email"
                className="mb-2 block text-sm font-semibold text-gray-700"
              >
                Email address
              </label>

              <input
                id="email"
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(e) =>
                  setEmail(e.target.value)
                }
                placeholder="Enter your email"
                className="w-full rounded-xl border border-gray-200 bg-white px-4 py-3.5 text-gray-900 outline-none transition focus:border-[#3A82E6] focus:ring-2 focus:ring-blue-100"
              />
            </div>

            {/* PASSWORD */}
            <div>
              <label
                htmlFor="password"
                className="mb-2 block text-sm font-semibold text-gray-700"
              >
                Password
              </label>

              <input
                id="password"
                type="password"
                autoComplete="current-password"
                required
                value={password}
                onChange={(e) =>
                  setPassword(e.target.value)
                }
                placeholder="Enter your password"
                className="w-full rounded-xl border border-gray-200 bg-white px-4 py-3.5 text-gray-900 outline-none transition focus:border-[#3A82E6] focus:ring-2 focus:ring-blue-100"
              />
            </div>

            {/* ERROR MESSAGE */}
            {errorMessage && (
              <div
                role="alert"
                className="rounded-xl border border-red-100 bg-red-50 px-4 py-3 text-sm text-red-700"
              >
                {errorMessage}
              </div>
            )}

            {/* LOGIN BUTTON */}
            <button
              type="submit"
              disabled={loading}
              className="w-full rounded-xl bg-[#3A82E6] px-5 py-4 font-bold text-white transition hover:bg-[#2B70D2] disabled:cursor-not-allowed disabled:opacity-60"
            >
              {loading
                ? 'Signing in...'
                : 'Sign in to Bri'}
            </button>
          </form>

          <p className="mt-7 text-center text-xs text-gray-400">
            Authorized Bri administrators and support representatives only.
          </p>
        </div>

        {/* FOOTER */}
        <p className="mt-7 text-center text-xs text-gray-400">
          © 2026 Bri. All rights reserved.
        </p>

      </div>
    </main>
  );
}
