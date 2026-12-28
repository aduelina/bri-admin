
'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { supabase } from '@/lib/supabase';

export default function AdminLogin() {
  const router = useRouter();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [successMessage, setSuccessMessage] = useState('');
  const [recoveryMode, setRecoveryMode] = useState(false);

  useEffect(() => {
    const checkRecovery = async () => {
      const { data: { session } } =
        await supabase.auth.getSession();

      if (session) {
        setRecoveryMode(true);
      }
    };

    checkRecovery();

    const { data: listener } =
      supabase.auth.onAuthStateChange((event) => {
        if (event === 'PASSWORD_RECOVERY') {
          setRecoveryMode(true);
          setErrorMessage('');
          setSuccessMessage('');
        }
      });

    return () => {
      listener.subscription.unsubscribe();
    };
  }, []);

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

  async function handlePasswordReset(
    e: React.FormEvent<HTMLFormElement>
  ) {
    e.preventDefault();

    if (loading) return;

    if (password.length < 8) {
      setErrorMessage('Your password must be at least 8 characters.');
      return;
    }

    if (password !== confirmPassword) {
      setErrorMessage('Your passwords do not match.');
      return;
    }

    setLoading(true);
    setErrorMessage('');
    setSuccessMessage('');

    try {
      const { error } = await supabase.auth.updateUser({
        password,
      });

      if (error) throw error;

      await supabase.auth.signOut();

      setPassword('');
      setConfirmPassword('');
      setRecoveryMode(false);
      setSuccessMessage(
        'Your password has been updated. You can now sign in.'
      );
    } catch (error) {
      setErrorMessage(
        error instanceof Error
          ? error.message
          : 'Unable to update your password.'
      );
    } finally {
      setLoading(false);
    }
  }

  async function handleForgotPassword() {
    if (!email.trim()) {
      setErrorMessage('Enter your email address first.');
      return;
    }

    setLoading(true);
    setErrorMessage('');
    setSuccessMessage('');

    try {
      const { error } =
        await supabase.auth.resetPasswordForEmail(
          email.trim(),
          {
            redirectTo: `${window.location.origin}/`,
          }
        );

      if (error) throw error;

      setSuccessMessage(
        'If an account exists for this email, a password reset link has been sent.'
      );
    } catch (error) {
      setErrorMessage(
        error instanceof Error
          ? error.message
          : 'Unable to send the reset link.'
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#F7F9FC] px-5 py-10">
      <div className="w-full max-w-md">

        <div className="mb-10 text-center">
          <h1 className="text-5xl font-extrabold tracking-tight text-[#3A82E6]">
            bri admin.
          </h1>
          <p className="mt-3 text-sm text-gray-500">
            Secure operations dashboard
          </p>
        </div>

        <div className="rounded-3xl border border-gray-100 bg-white p-8 shadow-sm sm:p-10">

          {recoveryMode ? (
            <>
              <h2 className="text-2xl font-extrabold text-[#0A0E17]">
                Set a new password.
              </h2>

              <p className="mt-2 text-sm leading-6 text-gray-500">
                Choose a new password for your Bri account.
              </p>

              <form
                onSubmit={handlePasswordReset}
                className="mt-8 space-y-5"
              >
                <div>
                  <label htmlFor="new-password" className="mb-2 block text-sm font-semibold text-gray-700">
                    New password
                  </label>
                  <input
                    id="new-password"
                    type="password"
                    autoComplete="new-password"
                    minLength={8}
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="At least 8 characters"
                    className="w-full rounded-xl border border-gray-200 bg-white px-4 py-3.5 text-gray-900 outline-none focus:border-[#3A82E6] focus:ring-2 focus:ring-blue-100"
                  />
                </div>

                <div>
                  <label htmlFor="confirm-password" className="mb-2 block text-sm font-semibold text-gray-700">
                    Confirm new password
                  </label>
                  <input
                    id="confirm-password"
                    type="password"
                    autoComplete="new-password"
                    required
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Enter the password again"
                    className="w-full rounded-xl border border-gray-200 bg-white px-4 py-3.5 text-gray-900 outline-none focus:border-[#3A82E6] focus:ring-2 focus:ring-blue-100"
                  />
                </div>

                {errorMessage && (
                  <div role="alert" className="rounded-xl border border-red-100 bg-red-50 px-4 py-3 text-sm text-red-700">
                    {errorMessage}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full rounded-xl bg-[#3A82E6] px-5 py-4 font-bold text-white hover:bg-[#2B70D2] disabled:opacity-60"
                >
                  {loading ? 'Updating password...' : 'Save new password'}
                </button>
              </form>
            </>
          ) : (
            <>
              <h2 className="text-2xl font-extrabold text-[#0A0E17]">
                Welcome back.
              </h2>

              <p className="mt-2 text-sm leading-6 text-gray-500">
                Sign in to access your Bri operations or customer support workspace.
              </p>

              <form onSubmit={handleLogin} className="mt-8 space-y-5">
                <div>
                  <label htmlFor="email" className="mb-2 block text-sm font-semibold text-gray-700">
                    Email address
                  </label>
                  <input
                    id="email"
                    type="email"
                    autoComplete="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="Enter your email"
                    className="w-full rounded-xl border border-gray-200 bg-white px-4 py-3.5 text-gray-900 outline-none focus:border-[#3A82E6] focus:ring-2 focus:ring-blue-100"
                  />
                </div>

                <div>
                  <label htmlFor="password" className="mb-2 block text-sm font-semibold text-gray-700">
                    Password
                  </label>
                  <input
                    id="password"
                    type="password"
                    autoComplete="current-password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter your password"
                    className="w-full rounded-xl border border-gray-200 bg-white px-4 py-3.5 text-gray-900 outline-none focus:border-[#3A82E6] focus:ring-2 focus:ring-blue-100"
                  />
                </div>

                {errorMessage && (
                  <div role="alert" className="rounded-xl border border-red-100 bg-red-50 px-4 py-3 text-sm text-red-700">
                    {errorMessage}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full rounded-xl bg-[#3A82E6] px-5 py-4 font-bold text-white hover:bg-[#2B70D2] disabled:opacity-60"
                >
                  {loading ? 'Signing in...' : 'Sign in to Bri'}
                </button>
              </form>

              <button
                type="button"
                onClick={handleForgotPassword}
                disabled={loading}
                className="mt-5 w-full text-center text-sm font-semibold text-[#3A82E6] hover:underline disabled:opacity-60"
              >
                Forgot password?
              </button>
            </>
          )}

          {errorMessage && !recoveryMode && (
            <div role="alert" className="mt-4 rounded-xl border border-red-100 bg-red-50 px-4 py-3 text-sm text-red-700">
              {errorMessage}
            </div>
          )}

          {successMessage && (
            <div role="status" className="mt-4 rounded-xl border border-green-100 bg-green-50 px-4 py-3 text-sm text-green-700">
              {successMessage}
            </div>
          )}

          {!recoveryMode && (
            <p className="mt-7 text-center text-xs text-gray-400">
              Authorized Bri administrators and support representatives only.
            </p>
          )}
        </div>

        <p className="mt-7 text-center text-xs text-gray-400">
          © 2026 Bri. All rights reserved.
        </p>
      </div>
    </main>
  );
}
