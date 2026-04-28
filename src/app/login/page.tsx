import { headers } from 'next/headers'
import { login, signup } from './actions'
import { createClient } from '@/utils/supabase/server'
import { redirect } from 'next/navigation'
import { MessageCircle } from 'lucide-react'

export default async function LoginPage({
  searchParams,
}: {
  searchParams: { message?: string; error?: string }
}) {
  const supabase = createClient()
  const {
    data: { session },
  } = await supabase.auth.getSession()

  if (session) {
    return redirect('/')
  }

  return (
    <div className="flex-1 flex flex-col w-full px-8 sm:max-w-md justify-center gap-2 mx-auto h-screen">
      <div className="flex flex-col space-y-2 text-center mb-8">
        <MessageCircle className="mx-auto h-12 w-12 text-green-500" />
        <h1 className="text-3xl font-bold tracking-tighter">Welcome back</h1>
        <p className="text-gray-500 dark:text-gray-400">
          Sign in to your account to continue
        </p>
      </div>

      <form className="animate-in flex-1 flex flex-col w-full justify-center gap-4 text-[#111b21] dark:text-[#d1d7db]">
        <div className="flex flex-col gap-2">
          <label className="text-md font-semibold text-gray-700 dark:text-gray-300" htmlFor="full_name">
            Full Name (Only required for Sign Up)
          </label>
          <input
            className="rounded-xl px-4 py-3 bg-gray-100 dark:bg-[#202c33] border-none focus:ring-2 focus:ring-[#00a884] outline-none transition-all"
            name="full_name"
            placeholder="John Doe"
          />
        </div>
        
        <div className="flex flex-col gap-2">
          <label className="text-md font-semibold text-gray-700 dark:text-gray-300" htmlFor="email">
            Email
          </label>
          <input
            className="rounded-xl px-4 py-3 bg-gray-100 dark:bg-gray-800 border-none focus:ring-2 focus:ring-green-500 outline-none transition-all"
            name="email"
            placeholder="you@example.com"
            required
          />
        </div>
        
        <div className="flex flex-col gap-2">
          <label className="text-md font-semibold text-gray-700 dark:text-gray-300" htmlFor="password">
            Password
          </label>
          <input
            className="rounded-xl px-4 py-3 bg-gray-100 dark:bg-gray-800 border-none focus:ring-2 focus:ring-green-500 outline-none transition-all"
            type="password"
            name="password"
            placeholder="••••••••"
            required
          />
        </div>

        <button
          formAction={login}
          className="bg-green-500 hover:bg-green-600 focus:ring-4 focus:ring-green-300 transform active:scale-95 transition-all text-white rounded-xl px-4 py-3 font-semibold mt-4 shadow-lg shadow-green-500/30"
        >
          Sign In
        </button>
        <button
          formAction={signup}
          className="border border-gray-300 dark:border-gray-700 hover:bg-gray-100 dark:hover:bg-gray-800 transform active:scale-95 transition-all text-gray-700 dark:text-gray-300 rounded-xl px-4 py-3 font-semibold mb-2"
        >
          Sign Up
        </button>

        {searchParams?.message && (
          <p className="mt-4 p-4 bg-gray-100 dark:bg-gray-800 text-foreground text-center rounded-xl font-medium">
            {searchParams.message}
          </p>
        )}
        {searchParams?.error && (
          <p className="mt-4 p-4 bg-red-100 dark:bg-red-900/30 text-red-600 dark:text-red-400 text-center rounded-xl font-medium">
            {searchParams.error}
          </p>
        )}
      </form>
    </div>
  )
}
