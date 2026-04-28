'use client'

import { User } from '@supabase/supabase-js'
import { Search, MessageSquare, LogOut, Plus, Users, ArrowLeft, Loader2 } from 'lucide-react'
import { ThemeToggle } from './theme-toggle'
import { createClient } from '@/utils/supabase/client'
import { useRouter, useSearchParams } from 'next/navigation'
import { useState, useEffect, useCallback } from 'react'

type Conversation = {
  id: string
  type: string
  name: string
  created_at: string
}

export default function Sidebar({ user }: { user: User }) {
  const router = useRouter()
  const searchParams = useSearchParams()
  const currentChatId = searchParams.get('chat_id')
  const supabase = createClient()
  
  const [conversations, setConversations] = useState<Conversation[]>([])
  const [loading, setLoading] = useState(true)
  
  // Search state
  const [isSearching, setIsSearching] = useState(false)
  const [searchQuery, setSearchQuery] = useState('')
  const [searchResults, setSearchResults] = useState<any[]>([])
  const [isCreating, setIsCreating] = useState(false)

  const fetchConversations = useCallback(async () => {
    if (process.env.NEXT_PUBLIC_SUPABASE_URL?.includes('mock') || !process.env.NEXT_PUBLIC_SUPABASE_URL) {
      setLoading(false)
      return
    }
    try {
      const { data: convos } = await supabase
        .from('conversations')
        .select('*')
        .order('created_at', { ascending: false })
        
      if (convos) {
        setConversations(convos as Conversation[])
      }
    } catch(err) {
      console.error(err)
    }
    setLoading(false)
  }, [supabase])

  useEffect(() => {
    fetchConversations()
  }, [fetchConversations])

  const handleLogout = async () => {
    await supabase.auth.signOut()
    router.refresh()
  }

  // --- Search & Create Logic ---
  const handleSearch = async (query: string) => {
    setSearchQuery(query)
    if (!query.trim()) {
      setSearchResults([])
      return
    }
    // Search users by email or display_name
    const { data } = await supabase
      .from('users')
      .select('id, email, display_name, avatar_url')
      .ilike('email', `%${query}%`)
      .neq('id', user.id)
      .limit(10)
      
    if (data) setSearchResults(data)
  }

  const startChatWithUser = async (otherUser: any) => {
    setIsCreating(true)
    try {
      // Step 1: INSERT into conversations, get back the id
      const { data: newConvo, error: convoErr } = await supabase.from('conversations')
        .insert({ type: 'direct', name: `Chat with ${otherUser.display_name || otherUser.email.split('@')[0]}` })
        .select().single()
        
      if (convoErr) {
        console.error("Conversations Insert Error:", JSON.stringify(convoErr, null, 2))
        alert(`Supabase Conversation Error: ${convoErr.message || JSON.stringify(convoErr)}`)
        setIsCreating(false)
        return
      }
        
      if (newConvo) {
        // Step 2: INSERT into conversation_members with current user id
        const { error: member1Err } = await supabase.from('conversation_members').insert({ 
          conversation_id: newConvo.id, 
          user_id: user.id 
        })
        
        if (member1Err) {
          console.error("Member 1 Insert Error:", JSON.stringify(member1Err, null, 2))
          alert(`Supabase Member 1 Error: ${member1Err.message || JSON.stringify(member1Err)}`)
        }
        
        // Step 3: INSERT into conversation_members with other user id
        const { error: member2Err } = await supabase.from('conversation_members').insert({ 
          conversation_id: newConvo.id, 
          user_id: otherUser.id 
        })
        
        if (member2Err) {
          console.error("Member 2 Insert Error:", JSON.stringify(member2Err, null, 2))
          alert(`Supabase Member 2 Error: ${member2Err.message || JSON.stringify(member2Err)}`)
        }
        
        // Step 4: Set the active conversation and open chat window
        setConversations([newConvo, ...conversations])
        setIsSearching(false)
        router.push(`/?chat_id=${newConvo.id}`)
      }
    } catch (err: any) {
      console.error("Error creating chat:", err)
      alert(`Runtime Exception: ${err.message || JSON.stringify(err)}`)
    }
    setIsCreating(false)
  }

  const createGroupChat = async () => {
    const input = window.prompt("Enter Group Chat Name:")
    if (!input) return
    setIsCreating(true)
    try {
      const { data: convo, error: convoErr } = await supabase.from('conversations').insert({ type: 'group', name: input }).select().single()
      
      if (convoErr) {
        console.error("Group Conversation Insert Error:", JSON.stringify(convoErr, null, 2))
        alert(`Supabase Group Error: ${convoErr.message || JSON.stringify(convoErr)}`)
        setIsCreating(false)
        return
      }

      if (convo) {
        const { error: memberErr } = await supabase.from('conversation_members').insert({ 
          conversation_id: convo.id, 
          user_id: user.id 
        })
        
        if (memberErr) {
           console.error("Group Member Insert Error:", JSON.stringify(memberErr, null, 2))
           alert(`Supabase Group Member Error: ${memberErr.message || JSON.stringify(memberErr)}`)
        } else {
           setConversations([convo, ...conversations])
           router.push(`/?chat_id=${convo.id}`)
        }
      }
    } catch(err: any) { 
      console.error(err)
      alert(`Runtime Exception: ${err.message}`)
    }
    setIsCreating(false)
  }

  return (
    <div className={`w-full md:w-[350px] lg:w-[420px] h-full flex flex-col border-r border-[#d1d7db] dark:border-[#202c33] bg-white dark:bg-[#111b21] z-10 shrink-0 ${currentChatId ? 'hidden md:flex' : 'flex'}`}>
      
      {/* Search Header View vs Default Header View */}
      {isSearching ? (
        <div className="h-[108px] bg-green-600 dark:bg-[#202C33] flex flex-col justify-end pb-4 px-4 shadow-sm z-20 transition-all">
          <div className="flex items-center gap-4 text-white">
            <button onClick={() => { setIsSearching(false); setSearchQuery(''); setSearchResults([]) }} className="p-1 hover:bg-white/20 rounded-full transition-colors">
              <ArrowLeft className="w-6 h-6" />
            </button>
            <span className="font-semibold text-[18px]">New Chat</span>
          </div>
        </div>
      ) : (
        <div className="h-[60px] px-4 flex items-center justify-between bg-[#f0f2f5] dark:bg-[#202c33]">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-full bg-[#dfe5e7] dark:bg-[#374248] flex items-center justify-center overflow-hidden">
              <UserIcon className="w-6 h-6 text-gray-500 dark:text-gray-400" />
            </div>
            <span className="font-semibold text-gray-800 dark:text-gray-200">Chats</span>
          </div>
          <div className="flex items-center gap-1">
            <ThemeToggle />
            <button onClick={createGroupChat} className="p-2 rounded-full hover:bg-black/5 dark:hover:bg-white/5 transition-colors active:scale-95" title="New Group Chat">
              <Users className="w-5 h-5 text-[#54656f] dark:text-[#aebac1]" />
            </button>
            <button onClick={() => setIsSearching(true)} className="p-2 rounded-full hover:bg-black/5 dark:hover:bg-white/5 transition-colors active:scale-95" title="New Chat">
              <MessageSquare className="w-5 h-5 text-[#54656f] dark:text-[#aebac1]" />
            </button>
            <button className="p-2 rounded-full hover:bg-black/5 dark:hover:bg-white/5 transition-colors active:scale-95" title="Logout" onClick={handleLogout}>
              <LogOut className="w-5 h-5 text-[#54656f] dark:text-[#aebac1]" />
            </button>
          </div>
        </div>
      )}

      {/* Main Area: Either Search Results or Chat List */}
      <div className="flex-1 overflow-y-auto w-full">
        {isSearching ? (
          <div>
            <div className="p-2 border-b border-[#f0f2f5] dark:border-[#202c33] bg-white dark:bg-[#111b21]">
              <div className="bg-[#f0f2f5] dark:bg-[#202c33] rounded-lg flex items-center px-4 py-2 gap-2">
                <Search className="w-4 h-4 text-gray-500" />
                <input 
                  autoFocus
                  type="text" 
                  value={searchQuery}
                  onChange={(e) => handleSearch(e.target.value)}
                  placeholder="Search user by email..." 
                  className="bg-transparent border-none outline-none w-full text-[15px] dark:text-[#d1d7db] placeholder:text-[#8696a0]"
                />
              </div>
            </div>
            
            <div className="flex flex-col">
              {searchResults.length === 0 && searchQuery.length > 0 && (
                <div className="p-6 text-center text-gray-500 dark:text-[#8696a0]">
                  No users found matching &quot;{searchQuery}&quot;
                </div>
              )}
              {searchResults.map(u => (
                <div key={u.id} onClick={() => startChatWithUser(u)} className="flex items-center gap-3 p-3 hover:bg-[#f5f6f6] dark:hover:bg-[#202c33] cursor-pointer transition-colors border-b border-[#f0f2f5] dark:border-[#202c33]/50">
                  <div className="w-12 h-12 rounded-full bg-blue-500 flex items-center justify-center text-white shrink-0 font-bold">
                    {u.display_name?.charAt(0)?.toUpperCase() || u.email?.charAt(0)?.toUpperCase() || '?'}
                  </div>
                  <div className="flex-1 min-w-0 flex flex-col justify-center">
                    <div className="flex justify-between items-center mb-1">
                      <h3 className="text-[#111b21] dark:text-[#e9edef] font-normal text-[16px] truncate">{u.display_name || u.email}</h3>
                    </div>
                    <p className="text-[#667781] dark:text-[#8696a0] text-[13px] truncate">{u.email}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        ) : (
          /* Normal Chat List */
          <div className="flex flex-col">
            <div className="p-2 border-b border-[#f0f2f5] dark:border-[#202c33]">
              <div className="bg-[#f0f2f5] dark:bg-[#202c33] rounded-lg flex items-center px-4 py-2 gap-2">
                <Search className="w-4 h-4 text-gray-500" />
                <input type="text" placeholder="Search or start new chat" className="bg-transparent border-none outline-none w-full text-[15px] dark:text-[#d1d7db]" />
              </div>
            </div>

            {loading ? (
              <div className="flex items-center justify-center p-8">
                <Loader2 className="w-6 h-6 animate-spin text-green-600" />
              </div>
            ) : conversations.length === 0 ? (
              <div className="flex flex-col items-center justify-center h-40 text-gray-500 dark:text-[#8696a0] p-4 text-center">
                <p>No conversations yet.</p>
                <p className="text-sm mt-2">Click the chat icon to find users!</p>
              </div>
            ) : (
              conversations.map((convo) => (
                <div 
                  key={convo.id}
                  onClick={() => router.push(`/?chat_id=${convo.id}`)}
                  className={`flex items-center gap-3 p-3 cursor-pointer transition-colors ${currentChatId === convo.id ? 'bg-[#f0f2f5] dark:bg-[#2a3942]' : 'hover:bg-[#f5f6f6] dark:hover:bg-[#202c33]'}`}
                >
                  <div className="w-12 h-12 rounded-full bg-green-500 flex items-center justify-center text-white shrink-0 font-bold">
                    {convo.name ? convo.name.charAt(0).toUpperCase() : '#'}
                  </div>
                  <div className="flex-1 min-w-0 border-b border-[#f0f2f5] dark:border-[#202c33]/50 pb-3 flex flex-col justify-center translate-y-1.5">
                    <div className="flex justify-between items-center mb-1">
                      <h3 className="text-[#111b21] dark:text-[#e9edef] font-normal text-[16px] truncate">{convo.name || "Unknown Chat"}</h3>
                    </div>
                    <p className="text-[#667781] dark:text-[#8696a0] text-[13px] truncate">Active conversation...</p>
                  </div>
                </div>
              ))
            )}
          </div>
        )}
      </div>

      {isCreating && (
        <div className="absolute inset-0 bg-white/50 dark:bg-[#111b21]/50 backdrop-blur-sm z-50 flex items-center justify-center">
           <Loader2 className="w-8 h-8 animate-spin text-green-600" />
        </div>
      )}
    </div>
  )
}

function UserIcon({ className }: { className?: string }) {
  return (
    <svg className={className} fill="currentColor" viewBox="0 0 24 24">
      <path d="M12 12c2.21 0 4-1.79 4-4s-1.79-4-4-4-4 1.79-4 4 1.79 4 4 4zm0 2c-2.67 0-8 1.34-8 4v2h16v-2c0-2.66-5.33-4-8-4z"/>
    </svg>
  )
}
