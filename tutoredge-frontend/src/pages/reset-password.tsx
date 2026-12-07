import React, { useState, useEffect } from 'react';
import { useRouter } from 'next/router';
import Link from 'next/link';

import Button from '@/components/ui/Button';
import PasswordInput from '@/components/ui/PasswordInput';
import NavBar from '@/components/navbar/NavBar';
import Footer from '@/components/landing/Footer';
import apiClient from '@/lib/apiClient';

const ResetPasswordPage = () => {
  const router = useRouter();
  const rawToken = router.query.token;
  const token = Array.isArray(rawToken) ? rawToken[0] : rawToken;

  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!router.isReady) return;
    if (!token) {
      setError('Invalid or expired reset link');
    } else {
      setError('');
    }
  }, [router.isReady, token]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!token) {
      return setError('Invalid or expired reset link');
    }

    if (password.length < 6) {
      return setError('Password must be at least 6 characters long');
    }

    if (password !== confirmPassword) {
      return setError('Passwords do not match');
    }

    setLoading(true);
    setError('');

    try {
      await apiClient.post('/auth/reset-password', {
        token,
        newPassword: password,
      });

      router.push('/login?reset=success');
    } catch (err: any) {
      setError(
        err?.response?.data?.message ||
          err?.response?.data?.error ||
          err?.message ||
          'Reset failed'
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col bg-gradient-to-b from-purple-50 via-blue-50 to-white">
      <NavBar />

      <div className="flex flex-1 items-center justify-center px-4 py-12">
        <div className="w-full max-w-md rounded-3xl bg-white p-8 shadow-2xl">
          <h2 className="text-2xl font-bold text-center text-purple-600">
            Reset Password
          </h2>

          <p className="text-center text-gray-600 mt-2 mb-6">
            Create a new password for your account
          </p>

          <form onSubmit={handleSubmit} className="space-y-4">
            <PasswordInput
              label="New Password"
              placeholder="Minimum 6 characters"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />

            <PasswordInput
              label="Confirm Password"
              placeholder="Re-enter new password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
            />

            {error && (
              <div className="rounded-xl bg-red-50 border border-red-200 p-3 text-sm text-red-700 text-center">
                {error}
              </div>
            )}

            <Button
              type="submit"
              disabled={loading || !token}
              className="h-12 w-full rounded-xl bg-purple-600 text-white hover:bg-purple-700"
            >
              {loading ? 'Resetting...' : 'Reset Password'}
            </Button>

            <div className="text-center pt-2">
              <Link
                href="/forgot-password"
                className="text-sm font-medium text-purple-600 hover:underline"
              >
                Request a new reset link
              </Link>
            </div>
          </form>
        </div>
      </div>

      <Footer />
    </div>
  );
};

export default ResetPasswordPage;
