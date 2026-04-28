'use client'

import { User } from '@supabase/supabase-js'
import { Send, Smile, Paperclip, MoreVertical, ArrowLeft, Bot, Phone, Video, Mic, MicOff, VideoOff, PhoneOff, Check, X, Loader2, Sparkles, Wand2 } from 'lucide-react'
import { useState, useEffect, useRef } from 'react'
import { useSearchParams, useRouter } from 'next/navigation'
import { createClient } from '@/utils/supabase/client'
import { format } from 'date-fns'

interface Message {
  id: string;
  conversation_id: string;
  sender_id: string;
  content: string;
  created_at: string;
  is_ai_reply?: boolean;
}

const PEER_CONFIG = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
    { urls: 'stun:stun2.l.google.com:19302' },
    { urls: 'stun:stun3.l.google.com:19302' },
    { urls: 'stun:stun4.l.google.com:19302' }
  ]
}

export default function ChatArea({ user }: { user: User }) {
  const searchParams = useSearchParams()
  const router = useRouter()
  const chatId = searchParams.get('chat_id')
  
  const [message, setMessage] = useState('')
  const [messages, setMessages] = useState<Message[]>([])
  const [loading, setLoading] = useState(false)
  const [typing, setTyping] = useState(false)
  const [isOnline, setIsOnline] = useState(false)
  
  const [aiMode, setAiMode] = useState(false)
  const [aiPrompt, setAiPrompt] = useState('You are a helpful AI assistant replying naturally on behalf of the user.')
  const [aiVideoMode, setAiVideoMode] = useState(false)
  const [showAiSettings, setShowAiSettings] = useState(false)
  
  const [showAnamModal, setShowAnamModal] = useState(false)
  const [anamPrompt, setAnamPrompt] = useState('')
  const [anamPreviewUrl, setAnamPreviewUrl] = useState('')
  const [isAnamGenerating, setIsAnamGenerating] = useState(false)
  const [anamError, setAnamError] = useState('')
  
  const [callStatus, setCallStatus] = useState<'idle' | 'calling' | 'receiving' | 'connected'>('idle')
  const [isVideoCall, setIsVideoCall] = useState(false)
  const [incomingCallData, setIncomingCallData] = useState<any>(null)
  const [callDuration, setCallDuration] = useState(0)
  const [isAudioMuted, setIsAudioMuted] = useState(false)
  const [isVideoMuted, setIsVideoMuted] = useState(false)

  const supabase = createClient()
  const messagesEndRef = useRef<HTMLDivElement>(null)
  
  const localVideoRef = useRef<HTMLVideoElement>(null)
  const remoteVideoRef = useRef<HTMLVideoElement>(null)
  
  const pcRef = useRef<RTCPeerConnection | null>(null)
  const localStreamRef = useRef<MediaStream | null>(null)
  const sigChannelRef = useRef<any>(null)
  const durationIntervalRef = useRef<any>(null)
  
  const pendingCandidates = useRef<RTCIceCandidateInit[]>([])
  const isRemoteDescriptionSet = useRef(false)

  useEffect(() => {
    const fetchProfile = async () => {
      const { data } = await supabase.from('users').select('ai_mode, ai_prompt, ai_video_mode').eq('id', user.id).single()
      if (data) {
        setAiMode(data.ai_mode || false)
        if (data.ai_prompt) setAiPrompt(data.ai_prompt)
        setAiVideoMode(data.ai_video_mode || false)
      }
    }
    fetchProfile()
  }, [supabase, user.id])

  useEffect(() => {
    if (!chatId) return
    
    setLoading(true)
    const fetchMessages = async () => {
      if (process.env.NEXT_PUBLIC_SUPABASE_URL?.includes('mock') || !process.env.NEXT_PUBLIC_SUPABASE_URL) {
        setLoading(false)
        return
      }
      try {
        const { data } = await supabase.from('messages').select('*').eq('conversation_id', chatId).order('created_at', { ascending: true })
        if (data) setMessages(data)
      } catch (err) {
        console.error("Fetch messages failed", err)
      }
      setLoading(false)
      scrollToBottom()
    }
    
    fetchMessages()

    if (process.env.NEXT_PUBLIC_SUPABASE_URL?.includes('mock') || !process.env.NEXT_PUBLIC_SUPABASE_URL) return;

    const channel = supabase.channel(`realtime:messages:${chatId}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages', filter: `conversation_id=eq.${chatId}` }, (payload) => {
        const newMsg = payload.new as Message
        setMessages(prev => {
          if (prev.find(m => m.id === newMsg.id)) return prev
          return [...prev, newMsg]
        })
        setTimeout(() => scrollToBottom(), 100)
      }).subscribe()

    const typingChannel = supabase.channel(`typing:${chatId}`).on('broadcast', { event: 'typing' }, (payload) => {
      if (payload.payload.user_id !== user.id) setTyping(payload.payload.isTyping)
    }).subscribe()

    const presenceChannel = supabase.channel(`presence:${chatId}`).on('presence', { event: 'sync' }, () => {
      const state = presenceChannel.presenceState()
      const onlineUsers = Object.values(state).flat()
      setIsOnline(onlineUsers.some((u: any) => u.user_id !== user.id))
    }).subscribe(async (status) => {
      if (status === 'SUBSCRIBED') await presenceChannel.track({ user_id: user.id, online_at: new Date().toISOString() })
    })

    const sigChannel = supabase.channel(`webrtc:${chatId}`)
    sigChannelRef.current = sigChannel
    
    sigChannel.on('broadcast', { event: 'signal' }, async (payload) => {
      const data = payload.payload
      if (data.senderId === user.id) return

      try {
        if (data.type === 'offer') {
          console.log("Received offer via Supabase Realtime")
          setIncomingCallData(data)
          setIsVideoCall(data.isVideo)
          setCallStatus('receiving')

        } else if (data.type === 'answer') {
          console.log("On receiving answer -> setRemoteDescription(answer)")
          if (pcRef.current) {
             await pcRef.current.setRemoteDescription(new RTCSessionDescription(data.answer))
             isRemoteDescriptionSet.current = true
             await processPendingCandidates(pcRef.current)
          }
          setCallStatus('connected')
          startDurationTimer()

        } else if (data.type === 'ice-candidate') {
          console.log("ICE candidate received via Supabase Realtime")
          if (pcRef.current) {
            if (isRemoteDescriptionSet.current) {
              await pcRef.current.addIceCandidate(new RTCIceCandidate(data.candidate)).catch(e => console.error("addIceError", e))
            } else {
              pendingCandidates.current.push(data.candidate)
            }
          }
        } else if (data.type === 'end') {
          cleanWebRTC()
        }
      } catch (exceptionErr) {
        console.error("WebRTC Exception: ", exceptionErr)
      }
    }).subscribe()

    return () => { 
      supabase.removeChannel(channel)
      supabase.removeChannel(typingChannel) 
      supabase.removeChannel(presenceChannel)
      supabase.removeChannel(sigChannel)
      cleanWebRTC()
    }
  }, [chatId, supabase, user.id])

  const processPendingCandidates = async (pc: RTCPeerConnection) => {
    if (pendingCandidates.current.length > 0) {
      for (const c of pendingCandidates.current) {
         await pc.addIceCandidate(new RTCIceCandidate(c)).catch(e => console.error(e))
      }
      pendingCandidates.current = []
    }
  }

  const scrollToBottom = () => setTimeout(() => messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' }), 100)

  const sendSignal = (payload: any) => {
    sigChannelRef.current?.send({ type: 'broadcast', event: 'signal', payload: { ...payload, senderId: user.id } })
  }

  const createPeerConnection = () => {
    pendingCandidates.current = []
    isRemoteDescriptionSet.current = false
    
    const pc = new RTCPeerConnection(PEER_CONFIG)
    
    pc.onicecandidate = (e) => {
      if (e.candidate) {
        // Send candidate via Supabase Realtime
        sendSignal({ type: 'ice-candidate', candidate: e.candidate })
      }
    }
    
    pc.onconnectionstatechange = () => {
      console.log("Connection state: " + pc.connectionState)
    }
    
    pc.ontrack = (e) => {
      console.log("Remote stream attached")
      if (remoteVideoRef.current && e.streams && e.streams.length > 0) {
        remoteVideoRef.current.srcObject = e.streams[0]
        remoteVideoRef.current.play().catch(console.error)
      }
    }
    
    pcRef.current = pc
    return pc
  }

  const getUserMediaDesktopAndMobile = async (videoRequired: boolean) => {
    // Exact request constraints including iOS specific parameters
    const stream = await navigator.mediaDevices.getUserMedia({ 
      video: { facingMode: 'user' }, 
      audio: true 
    })
    if (!videoRequired) {
      const vidTrack = stream.getVideoTracks()[0]
      if (vidTrack) vidTrack.enabled = false 
    }
    return stream
  }

  const startCall = async (video: boolean) => {
    setCallStatus('calling')
    setIsVideoCall(video)
    
    try {
      // Step 1: getUserMedia
      const stream = await getUserMediaDesktopAndMobile(video)
      localStreamRef.current = stream
      
      // Local binding with strict play
      if (localVideoRef.current) {
        localVideoRef.current.srcObject = stream
        localVideoRef.current.play().catch(console.error)
      }

      // Step 2: create RTCPeerConnection with peerConfig
      const pc = createPeerConnection()
      
      // Step 3: add track explicit passing array
      stream.getTracks().forEach(track => pc.addTrack(track, stream))
      
      // Step 5: createOffer setLocalDescription
      console.log("Creating offer...")
      const offer = await pc.createOffer()
      await pc.setLocalDescription(offer)
      
      // Step 6: send offer
      console.log("Offer created, sending...")
      sendSignal({ type: 'offer', offer, isVideo: video })
      
    } catch (e: any) {
      console.error(e)
      alert("System could not securely access Microphone/Camera streams.")
      cleanWebRTC()
    }
  }

  const acceptCall = async () => {
    try {
      // Step 2: getUserMedia
      const stream = await getUserMediaDesktopAndMobile(incomingCallData.isVideo)
      localStreamRef.current = stream
      
      if (localVideoRef.current) {
        localVideoRef.current.srcObject = stream
        localVideoRef.current.play().catch(console.error)
      }
      
      // Step 3: create PC
      const pc = createPeerConnection()
      
      // Step 4: addTrack explicitly loop bounds
      stream.getTracks().forEach(track => pc.addTrack(track, stream))
      
      // Step 6: setRemoteDescription
      console.log("Received offer, creating answer...")
      await pc.setRemoteDescription(new RTCSessionDescription(incomingCallData.offer))
      isRemoteDescriptionSet.current = true
      
      await processPendingCandidates(pc)
      
      // Step 7: createAnswer setLocalDescription
      const answer = await pc.createAnswer()
      await pc.setLocalDescription(answer)
      
      // Step 8: send answer
      sendSignal({ type: 'answer', answer })
      
      setCallStatus('connected')
      startDurationTimer()
      
    } catch(err) {
      console.error(err)
      alert("Hardware layer explicitly denied Camera or Microphone streaming natively.")
      cleanWebRTC()
    }
  }

  const endCall = () => {
    sendSignal({ type: 'end' })
    cleanWebRTC()
  }

  const cleanWebRTC = () => {
    if (pcRef.current) {
      pcRef.current.close()
      pcRef.current = null
    }
    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach(t => t.stop())
      localStreamRef.current = null
    }
    setCallStatus('idle')
    setIncomingCallData(null)
    setCallDuration(0)
    setIsAudioMuted(false)
    setIsVideoMuted(false)
    if (durationIntervalRef.current) clearInterval(durationIntervalRef.current)
  }

  const startDurationTimer = () => {
    setCallDuration(0)
    if (durationIntervalRef.current) clearInterval(durationIntervalRef.current)
    durationIntervalRef.current = setInterval(() => {
      setCallDuration(prev => prev + 1)
    }, 1000)
  }

  const toggleMute = () => {
    if (localStreamRef.current) {
      const audioTrack = localStreamRef.current.getAudioTracks()[0]
      if (audioTrack) {
         audioTrack.enabled = !audioTrack.enabled
         setIsAudioMuted(!audioTrack.enabled)
      }
    }
  }

  const toggleVideo = () => {
    if (localStreamRef.current) {
      const videoTrack = localStreamRef.current.getVideoTracks()[0]
      if (videoTrack) {
         videoTrack.enabled = !videoTrack.enabled
         setIsVideoMuted(!videoTrack.enabled)
      }
    }
  }

  const formatDuration = (seconds: number) => {
    const m = Math.floor(seconds / 60)
    const s = seconds % 60
    return `${m}:${s.toString().padStart(2, '0')}`
  }

  // Anam & AI logic preserved exactly securely ...
  const openAnamModal = () => {
    setShowAnamModal(true)
    setAnamPreviewUrl('')
    setAnamError('')
    const lastMsgContent = messages[messages.length - 1]?.content || ''
    setAnamPrompt(lastMsgContent ? `Respond to this context visually: "${lastMsgContent}"` : 'Explain briefly how endpoints securely tunnel to external servers.')
  }

  const generateAnamVideo = async () => {
    setIsAnamGenerating(true)
    setAnamError('')
    try {
      const res = await fetch('/api/ai/generate-video', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt: anamPrompt })
      })
      const data = await res.json()
      
      if (!res.ok || data.error) throw new Error(data.error || 'Server logic execution failed.')

      if (data.isFallback) {
        sendDirectMessagePayload(data.fallbackText, true)
        setShowAnamModal(false)
      } else {
        setAnamPreviewUrl(data.url)
      }
    } catch(err: any) {
      console.error(err)
      setAnamError(`Generation Exception Handled: ${err.message}`)
    }
    setIsAnamGenerating(false)
  }

  const sendGeneratedVideo = async () => {
    sendDirectMessagePayload(`[Anam AI Inline Rendered URL: ${anamPreviewUrl}] \n${anamPrompt}`, true)
    setShowAnamModal(false)
    setAnamPreviewUrl('')
  }

  const sendDirectMessagePayload = async (contentString: string, forceAiTag = false) => {
    await supabase.from('messages').insert({
      conversation_id: chatId,
      sender_id: user.id,
      content: contentString,
      is_ai_reply: forceAiTag
    })
  }

  const sendMessage = async (e?: React.FormEvent) => {
    e?.preventDefault()
    if (!message.trim() || !chatId) return
    
    const content = message.trim()
    setMessage('') 
    
    const optimisticMsg: Message = { id: Math.random().toString(), conversation_id: chatId, sender_id: user.id, content, created_at: new Date().toISOString() }
    setMessages(p => [...p, optimisticMsg])
    scrollToBottom()

    if (!process.env.NEXT_PUBLIC_SUPABASE_URL?.includes('mock')) {
       supabase.channel(`typing:${chatId}`).send({ type: 'broadcast', event: 'typing', payload: { user_id: user.id, isTyping: false } }).catch(() => {})
    }
    
    await supabase.from('messages').insert({ conversation_id: chatId, sender_id: user.id, content })
  }

  const saveAiSettings = async () => {
    await supabase.from('users').update({ ai_mode: aiMode, ai_prompt: aiPrompt, ai_video_mode: aiVideoMode }).eq('id', user.id)
    setShowAiSettings(false)
  }

  const renderMessageContent = (msg: Message) => {
    if (msg.content.includes('[Anam AI Video Triggered:')) {
      const match = msg.content.match(/\[Anam AI Video Triggered: (.*?)\](.*)/)
      if (match) {
        const videoId = match[1]
        const text = match[2]
        return (
          <div className="flex flex-col gap-2 relative mt-1 min-w-[200px]">
             <video controls autoPlay className="w-full rounded-lg max-h-64 object-cover bg-black">
               <source src={`https://api.anam.ai/v1/videos/${videoId}/stream`} type="video/mp4" />
             </video>
             <span className="leading-relaxed whitespace-pre-wrap">{text.trim()}</span>
          </div>
        )
      }
    }
    
    if (msg.content.includes('[Anam AI Inline Rendered URL:')) {
       const urlMatch = msg.content.match(/\[Anam AI Inline Rendered URL: (.*?)\]/)
       const remainder = msg.content.replace(/\[Anam AI Inline Rendered URL: (.*?)\]/, '')
       if (urlMatch) {
         return (
          <div className="flex flex-col gap-2 relative mt-1 min-w-[200px]">
            <video controls autoPlay className="w-full rounded-lg max-h-64 object-cover bg-black">
               <source src={urlMatch[1]} type="video/mp4" />
            </video>
            <span className="leading-relaxed whitespace-pre-wrap">{remainder.trim()}</span>
          </div>
         )
       }
    }
    return <span className="break-words leading-relaxed whitespace-pre-wrap">{msg.content}</span>
  }

  if (!chatId) {
    return (
      <div className="hidden md:flex flex-1 flex-col h-full bg-[#f0f2f5] dark:bg-[#222E35] relative z-0 items-center justify-center border-l w-full">
        <div className="text-center p-10 bg-white dark:bg-[#111A20] rounded-3xl shadow-sm border max-w-md">
           <h2 className="text-3xl font-light text-gray-800 dark:text-gray-200 mb-4 tracking-tight">RT Convo for Web</h2>
           <p className="text-gray-500 text-[15px]">Select a conversation to start messaging.</p>
        </div>
      </div>
    )
  }

  return (
    <div className={`flex-1 flex col h-full bg-[#E5DDD5] dark:bg-[#0B141A] relative z-0 ${!chatId ? 'hidden md:flex' : 'flex flex-col'} w-full`}>
      <div className="absolute inset-0 opacity-[0.06] pointer-events-none" style={{ backgroundImage: 'url("https://web.whatsapp.com/img/bg-chat-tile-dark_a4be512e7195b6b733d9110b408f075d.png")', backgroundRepeat: 'repeat' }} />
           
      {showAiSettings && (
         <div className="absolute inset-0 bg-black/60 z-50 flex items-center justify-center p-4 backdrop-blur-sm">
            <div className="bg-white dark:bg-[#202c33] rounded-2xl w-full max-w-md p-6 shadow-2xl relative border">
               <button onClick={() => setShowAiSettings(false)} className="absolute top-4 right-4 text-gray-500 p-2"><X /></button>
               <h2 className="text-xl font-semibold mb-6 flex items-center gap-2"><Bot /> Bot Settings</h2>
               <div className="space-y-6">
                 <label className="flex items-center justify-between cursor-pointer p-3 border rounded-xl">
                    <span className="font-medium">Enable AI</span>
                    <input type="checkbox" checked={aiMode} onChange={(e) => setAiMode(e.target.checked)} className="ml-2 w-4 h-4" />
                 </label>
                 <textarea value={aiPrompt} onChange={(e) => setAiPrompt(e.target.value)} className="w-full bg-gray-50 rounded-xl p-4 min-h-[120px] outline-none border resize-none" />
                 <label className="flex items-start gap-4 p-3 border rounded-xl cursor-pointer">
                    <input type="checkbox" checked={aiVideoMode} onChange={(e) => setAiVideoMode(e.target.checked)} className="mt-1 w-4 h-4" />
                    <span className="font-medium text-sm">Force Anam.ai Video</span>
                 </label>
                 <button onClick={saveAiSettings} className="w-full bg-[#00a884] text-white rounded-xl py-3 font-bold flex justify-center"><Check className="mr-2"/> Save</button>
               </div>
            </div>
         </div>
      )}

      {showAnamModal && (
        <div className="absolute inset-0 bg-black/80 z-[100] flex items-center justify-center p-4 backdrop-blur-md">
          <div className="bg-white dark:bg-[#1E2A30] rounded-2xl w-full max-w-lg p-6 relative border flex flex-col gap-4">
            <button onClick={() => setShowAnamModal(false)} className="absolute top-4 right-4 text-gray-500"><X /></button>
            <h2 className="text-xl font-bold flex items-center gap-2"><Sparkles /> AI Video Generator</h2>
            {!anamPreviewUrl ? (
              <>
                <textarea value={anamPrompt} onChange={(e) => setAnamPrompt(e.target.value)} className="w-full bg-gray-50 rounded-lg p-3 min-h-[120px] outline-none border resize-none" />
                {anamError && <div className="text-red-500 bg-red-50 p-2 text-sm rounded">{anamError}</div>}
                <button onClick={generateAnamVideo} disabled={isAnamGenerating || !anamPrompt.trim()} className="w-full py-3 rounded-xl bg-purple-600 text-white font-bold flex justify-center">
                  {isAnamGenerating ? <Loader2 className="animate-spin" /> : 'Generate Video'}
                </button>
              </>
            ) : (
              <>
                <video src={anamPreviewUrl} controls autoPlay playsInline className="w-full rounded-xl bg-black max-h-64 object-contain" />
                <div className="flex gap-2">
                   <button onClick={() => setAnamPreviewUrl('')} className="flex-1 py-3 rounded-lg bg-gray-200 text-gray-700 font-bold">Discard</button>
                   <button onClick={sendGeneratedVideo} className="flex-[2] py-3 rounded-lg bg-purple-600 text-white font-bold flex justify-center"><Send className="mr-2"/> Send</button>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      <div className="flex flex-col z-20 shadow-sm w-full relative bg-white dark:bg-[#202C33]">
        <div className="h-[60px] px-4 flex items-center justify-between">
          <div className="flex items-center gap-2 md:gap-4">
            <button onClick={() => router.push('/')} className="md:hidden"><ArrowLeft className="w-6 h-6 text-gray-500" /></button>
            <div className="w-10 h-10 rounded-full bg-green-500 text-white flex items-center justify-center font-bold relative">#</div>
            <div className="min-w-0">
              <div className="font-semibold text-[16px]">Active Chat</div>
              <div className="text-[13px] text-gray-500">{typing ? 'typing...' : (isOnline ? 'online' : 'offline')}</div>
            </div>
          </div>
          <div className="flex items-center gap-1">
            <button onClick={() => startCall(false)} className="p-2 rounded-full hover:bg-gray-100"><Phone className="w-5 h-5 text-gray-500" /></button>
            <button onClick={() => startCall(true)} className="p-2 rounded-full hover:bg-gray-100"><Video className="w-5 h-5 text-gray-500" /></button>
            <button onClick={() => setShowAiSettings(true)} className="px-4 py-2 ml-1 rounded-full border border-gray-200 text-xs font-bold text-gray-600 flex gap-2"><Bot className="w-4 h-4"/> AI MODE: {aiMode ? 'ON' : 'OFF'}</button>
          </div>
        </div>
      </div>

      {callStatus !== 'idle' && (
        <div className="absolute inset-0 z-[60] bg-[#111B21]/95 backdrop-blur-xl flex flex-col items-center justify-center p-6 text-white text-center">
          
          <div className="absolute top-8 left-0 w-full z-20">
             <div className="w-20 h-20 rounded-full bg-[#00a884] mx-auto flex items-center justify-center mb-4"><Phone className="w-8 h-8"/></div>
             {callStatus === 'connected' && <p className="font-bold tracking-widest">{formatDuration(callDuration)}</p>}
             <p className="font-medium text-lg mt-2 opacity-80">{callStatus === 'receiving' ? 'Incoming Call...' : (callStatus === 'calling' ? 'Calling...' : '')}</p>
          </div>

          <div className="relative w-full max-w-5xl h-3/4 flex items-center justify-center rounded-3xl overflow-hidden mt-8 bg-black">
            {callStatus === 'connected' ? (
              <>
                 <video ref={remoteVideoRef} autoPlay playsInline className={`w-full h-full object-cover ${!isVideoCall && 'hidden'}`} />
                 {!isVideoCall && <div className="absolute inset-0 flex items-center justify-center"><Phone className="w-20 h-20 text-white/10" /></div>}
                 
                 <div className={`absolute bottom-6 right-6 w-1/4 max-w-[150px] rounded-2xl overflow-hidden border-2 border-white/20 z-30 ${!isVideoCall && 'hidden'}`}>
                    <video ref={localVideoRef} autoPlay playsInline muted className="w-full aspect-[3/4] object-cover scale-x-[-1] bg-black/50" />
                 </div>
              </>
            ) : (
               <div className="h-full w-full flex justify-center items-center">
                  <Loader2 className="w-16 h-16 animate-spin text-white/20" />
               </div>
            )}
          </div>

          {callStatus === 'receiving' && (
            <div className="absolute bottom-20 flex gap-8 z-40">
               <button onClick={endCall} className="w-16 h-16 rounded-full bg-red-500 flex items-center justify-center"><PhoneOff className="w-8 h-8"/></button>
               <button onClick={acceptCall} className="w-16 h-16 rounded-full bg-[#00a884] flex items-center justify-center animate-pulse"><Phone className="w-8 h-8"/></button>
            </div>
          )}

          {(callStatus === 'connected' || callStatus === 'calling') && (
            <div className="absolute bottom-12 flex items-center gap-6 z-40 bg-black/50 px-8 py-4 rounded-[40px] border border-white/10">
               <button onClick={toggleMute} className={`p-4 rounded-full ${isAudioMuted ? 'bg-red-500' : 'bg-white/10'}`}>{isAudioMuted ? <MicOff /> : <Mic />}</button>
               <button onClick={endCall} className="px-8 py-4 rounded-full bg-red-500 font-bold flex items-center gap-2"><PhoneOff /> END</button>
               {isVideoCall && (
                 <button onClick={toggleVideo} className={`p-4 rounded-full ${isVideoMuted ? 'bg-red-500' : 'bg-white/10'}`}>{isVideoMuted ? <VideoOff /> : <Video />}</button>
               )}
            </div>
          )}
        </div>
      )}

      {/* Chat History Core rendered cleanly */}
      <div className="flex-1 overflow-y-auto p-4 z-10 flex flex-col gap-1.5 custom-scrollbar">
        {loading ? <div className="mx-auto mt-4"><Loader2 className="animate-spin text-green-500 w-8 h-8" /></div> : messages.map((msg) => {
            const isMe = msg.sender_id === user.id
            return (
              <div key={msg.id} className={`flex ${isMe ? 'justify-end' : 'justify-start'} w-full`}>
                <div className={`relative px-3 py-2 text-[14.5px] shadow-sm max-w-[85%] border ${isMe ? 'bg-[#d9fdd3] dark:bg-[#005c4b] text-[#111b21] dark:text-[#e9edef] rounded-l-xl rounded-br-none rounded-tr-xl' : 'bg-white dark:bg-[#202c33] rounded-r-xl rounded-bl-none rounded-tl-xl'}`}>
                  <div className="flex items-end gap-2 flex-wrap">
                      {renderMessageContent(msg)}
                      <div className="flex items-center gap-1 opacity-[0.85] ml-auto pt-1 float-right shrink-0">
                        {msg.is_ai_reply && <span className="text-[9px] font-bold text-[#00a884] bg-black/5 px-1 rounded">AI</span>}
                        <span className="text-[11px] leading-none mb-[1px]">{msg.created_at ? format(new Date(msg.created_at), 'h:mm a') : ''}</span>
                        {isMe && <Check className="w-3 h-3 ml-0.5 opacity-80" />}
                      </div>
                  </div>
                </div>
              </div>
            )
          })}
        <div ref={messagesEndRef} />
      </div>

      <form onSubmit={sendMessage} className="min-h-[62px] px-3 md:px-4 py-3 bg-[#f0f2f5] dark:bg-[#202c33] flex items-center gap-2 lg:gap-3 z-10">
        <button type="button" className="text-[#54656f] p-2"><Smile className="w-6 h-6" /></button>
        <button type="button" className="text-[#54656f] p-2"><Paperclip className="w-6 h-6" /></button>
        <button onClick={openAnamModal} type="button" className="p-2 text-[#00a884] bg-[#00a884]/10 rounded-full"><Video className="w-5 h-5 fill-current opacity-80" /></button>
        
        <div className="flex-1 bg-white dark:bg-[#2a3942] rounded-2xl flex items-center px-4">
          <input type="text" value={message} onChange={(e) => { setMessage(e.target.value); supabase.channel(`typing:${chatId}`).send({ type: 'broadcast', event: 'typing', payload: { user_id: user.id, isTyping: e.target.value.length > 0 } }).catch(() => {}) }} placeholder="Type a message..." className="w-full py-3.5 bg-transparent border-none outline-none text-[15px]"/>
        </div>
        
        <button type="submit" disabled={!message.trim()} className={`p-3.5 rounded-full shrink-0 ${message.trim() ? 'bg-[#00a884] text-white' : 'bg-gray-200 text-gray-500'}`}>
          <Send className="w-[18px] h-[18px] ml-0.5" />
        </button>
      </form>
    </div>
  )
}
