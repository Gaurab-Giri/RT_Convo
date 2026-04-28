import { NextResponse } from 'next/server'
import { GoogleGenAI } from '@google/genai'

export async function POST(req: Request) {
  let promptText = ''
  try {
    const body = await req.json()
    promptText = body.prompt as string
    
    if (!promptText) return NextResponse.json({ error: 'No prompt string allocated.' }, { status: 400 })

    if (!process.env.ANAM_API_KEY) {
      console.warn("Generating Mock Offline Video Response due to missing Anam API Key.")
      return NextResponse.json({ 
        url: 'https://www.w3schools.com/html/mov_bbb.mp4', 
        id: 'fallback-mock-123',
        message: 'No ANAM_API_KEY provided. Returning mocked URL natively.'
      })
    }

    const anamRes = await fetch("https://api.anam.ai/v1/videos", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${process.env.ANAM_API_KEY}`
      },
      body: JSON.stringify({ text: promptText })
    })

    if (!anamRes.ok) {
       const err = await anamRes.text()
       throw new Error(`Anam REST API Rejected Request: ${err}`)
    }

    const data = await anamRes.json()
    // Resolves successfully returning JSON blob directly mapped to Video ID / stream route.
    return NextResponse.json({ 
      url: data.url || `https://api.anam.ai/v1/videos/${data.id}/stream`, 
      id: data.id 
    })

  } catch(e: any) {
    console.error("Explicit Anam Video Generation Fallback Engine Caught Exception:", e)
    
    // Explicit Fallback Logic executing Gemini Flash text pipeline beautifully.
    if (!process.env.GEMINI_API_KEY) return NextResponse.json({ error: "ALL API KEYS MISSING." }, { status: 500 })
    
    try {
       const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY })
       const response = await ai.models.generateContent({
         model: "gemini-1.5-flash",
         contents: promptText || "Hello.",
         config: {
           systemInstruction: "You are the AI fallback response agent. The user attempted to generate a 3D Avatar video but the server crashed. Reply directly with a helpful text response.",
           maxOutputTokens: 500
         }
       })

       const fallbackText = response.text || "Fallback error occurred."
       return NextResponse.json({ fallbackText, isFallback: true })
    } catch(geminiErr: any) {
        return NextResponse.json({ error: geminiErr.message }, { status: 500 })
    }
  }
}
