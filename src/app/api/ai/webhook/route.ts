import { NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { GoogleGenAI } from '@google/genai'

export async function POST(req: Request) {
  try {
    const payload = await req.json()
    const record = payload.record

    if (payload.type !== 'INSERT' || !record || record.is_ai_reply) {
      return NextResponse.json({ message: 'Ignored payload' })
    }

    const supabaseAdmin = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
    )

    // Lookup recipient of this message
    const { data: members } = await supabaseAdmin.from('conversation_members')
      .select('user_id')
      .eq('conversation_id', record.conversation_id)
      .neq('user_id', record.sender_id)

    if (!members || members.length === 0) return NextResponse.json({ message: 'No recipient mapping' })

    const recipientId = members[0].user_id

    // Check if recipient has AI Mode ON
    const { data: recipient } = await supabaseAdmin.from('users')
      .select('ai_mode, ai_prompt, ai_video_mode')
      .eq('id', recipientId)
      .single()

    if (!recipient || !recipient.ai_mode) {
      return NextResponse.json({ message: 'Recipient is not actively using AI Auto-Reply' })
    }

    // AI mode is enabled! Retrieve historical context locally
    const { data: messages } = await supabaseAdmin.from('messages')
      .select('*')
      .eq('conversation_id', record.conversation_id)
      .order('created_at', { ascending: true })
      .limit(10)

    const geminiHistory = messages?.map(m => ({
      role: m.sender_id === recipientId ? 'model' : 'user', // We are pretending to be the recipient (model)
      parts: [{ text: String(m.content) }]
    })) || []

    const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY || '' })
    
    // Generate Gemini Response natively!
    const aiRes = await ai.models.generateContent({
      model: "gemini-1.5-flash",
      contents: geminiHistory,
      config: {
        systemInstruction: recipient.ai_prompt || "You are a helpful AI assistant replying beautifully on behalf of the user.",
        maxOutputTokens: 1024,
      }
    })

    let finalContent = aiRes.text || "Hello!"

    // If recipient strictly forces Video avatars globally, generate Anam logic here
    if (recipient.ai_video_mode && process.env.ANAM_API_KEY) {
      try {
        const anamRes = await fetch("https://api.anam.ai/v1/videos", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Authorization": `Bearer ${process.env.ANAM_API_KEY}`
          },
          body: JSON.stringify({ text: finalContent.substring(0, 500) })
        })
        if (anamRes.ok) {
          const anamData = await anamRes.json()
          finalContent = `[Anam AI Video Triggered: ${anamData.id || Math.random().toString()}] ${finalContent}`
        }
      } catch (e) {
        console.error("Anam API failure on Webhook fallback to text cleanly.", e)
      }
    }

    // Insert payload into table directly completing loop!
    await supabaseAdmin.from('messages').insert({
      conversation_id: record.conversation_id,
      sender_id: recipientId,
      content: finalContent,
      is_ai_reply: true,
      type: 'ai'
    })

    return NextResponse.json({ success: true, ai_mode_triggered: true })
  } catch(e) {
    console.error("Webhook processing logic error natively handled:", e)
    return NextResponse.json({ error: 'System Exception' }, { status: 500 })
  }
}
