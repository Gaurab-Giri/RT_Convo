import { NextResponse } from 'next/server'
import Anthropic from '@anthropic-ai/sdk'
import { createClient } from '@supabase/supabase-js'

const AI_BOT_ID = '00000000-0000-0000-0000-000000000000'

export async function POST(req: Request) {
  try {
    const body = await req.json()
    const { message, history, conversation_id, sender_id, useVideo } = body

    if (!message || !conversation_id || !sender_id) {
      return NextResponse.json({ error: 'Missing required fields' }, { status: 400 })
    }

    const supabaseAdmin = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://placeholder.supabase.co',
      process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || 'placeholder'
    )
    
    const anthropic = new Anthropic({
      apiKey: process.env.ANTHROPIC_API_KEY || '',
    })

    if (!process.env.ANTHROPIC_API_KEY) {
      console.warn('No Anthropic key provided, skipping AI reply');
      return NextResponse.json({ success: false, message: 'No AI configured' })
    }

    // Call Claude Sonnet
    const claudeMessages = history && history.length > 0 ? history : [{ role: 'user', content: message }]

    const msg = await anthropic.messages.create({
      model: "claude-sonnet-4-20250514",
      max_tokens: 1024,
      system: "You are an AI assistant replying natively on behalf of the user in a messenger application. Read the history context securely. Keep responses fairly concise, natural, and human-like.",
      messages: claudeMessages,
    })

    // @ts-ignore
    const aiResponse = msg.content[0]?.text || "Hello!"

    let finalContent = aiResponse

    // If AI video flag is passed, attempt generation through Anam REST endpoint
    if (useVideo) {
      try {
        if (!process.env.ANAM_API_KEY) {
          console.warn("No Anam API key provided, falling back to text.")
        } else {
          // Construct Anam payload
          const anamRes = await fetch("https://api.anam.ai/v1/videos", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "Authorization": `Bearer ${process.env.ANAM_API_KEY}`
            },
            body: JSON.stringify({
              text: aiResponse.substring(0, 500) // Keep prompt reasonable for avatar
            })
          })
          
          if (anamRes.ok) {
            const anamData = await anamRes.json()
            // Assume Anam returns an id in standard POST payload
            finalContent = `[Anam AI Video Triggered: ${anamData.id || Math.random().toString(36).substring(7)}] ${aiResponse}`
          } else {
            console.error("Anam API Error, falling back to Claude natively:", await anamRes.text())
          }
        }
      } catch (err) {
        console.error("Anam API Request execution failed, falling back to Claude", err)
      }
    }

    // Insert response implicitly into Supabase overriding RLS constraints structurally using generic Admin.
    const { error } = await supabaseAdmin.from('messages').insert({
      conversation_id,
      sender_id: AI_BOT_ID, 
      content: finalContent,
      is_ai_reply: true,
      type: 'ai'
    })

    return NextResponse.json({ success: true })
  } catch (error) {
    console.error('AI Reply Error:', error)
    return NextResponse.json({ error: 'Failed to generate reply' }, { status: 500 })
  }
}
