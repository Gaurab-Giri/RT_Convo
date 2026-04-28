import { createClient } from '@/utils/supabase/server'
import { redirect } from 'next/navigation'
import Sidebar from '@/components/sidebar'
import ChatArea from '@/components/chat-area'
import { Suspense } from 'react'

export default async function Home() {
  const supabase = createClient()
  const { data: { session } } = await supabase.auth.getSession()

  if (!session) {
    redirect('/login')
  }

  return (
    <div className="flex h-screen w-full overflow-hidden bg-white dark:bg-[#111b21]">
      <Suspense fallback={<div className="w-full md:w-[350px] lg:w-[420px] border-r h-full bg-[#f0f2f5] dark:bg-[#111b21] animate-pulse hidden md:block" />}>
        <Sidebar user={session.user} />
      </Suspense>
      <div className="flex-1 flex flex-col relative h-full w-full">
        <Suspense fallback={<div className="flex-1 h-full bg-[#E5DDD5] dark:bg-[#0B141A]" />}>
          <ChatArea user={session.user} />
        </Suspense>
      </div>
    </div>
  )
}
