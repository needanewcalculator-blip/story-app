export const runtime = 'edge';

export async function POST(req) {
  const apiKey = process.env.OPENROUTER_API_KEY;
  if (!apiKey) {
    return Response.json({ error: 'Missing OPENROUTER_API_KEY' }, { status: 500 });
  }

  const { text } = await req.json();
  if (!text || !text.trim()) {
    return Response.json({ error: 'No text to narrate' }, { status: 400 });
  }

  const userPrompt = `Read this children's bedtime story aloud in a warm, calm, gentle voice with a slow, soothing pace. Do not add any commentary — only narrate the story exactly as written:\n\n${text}`;

  try {
    const res = await fetch('https://openrouter.ai/api/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
        'X-Title': 'Storytime POC',
      },
      body: JSON.stringify({
        model: 'openai/gpt-4o-audio-preview',
        modalities: ['text', 'audio'],
        audio: { voice: 'shimmer', format: 'mp3' },
        messages: [{ role: 'user', content: userPrompt }],
      }),
    });

    if (!res.ok) {
      const txt = await res.text();
      return Response.json({ error: `OpenRouter ${res.status}: ${txt.slice(0, 400)}` }, { status: 502 });
    }

    const data = await res.json();
    const audioB64 = data.choices?.[0]?.message?.audio?.data;
    if (!audioB64) {
      return Response.json({ error: 'No audio in response', raw: data }, { status: 502 });
    }

    // Decode base64 to bytes and return as audio/mpeg
    const binary = atob(audioB64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);

    return new Response(bytes, {
      headers: {
        'Content-Type': 'audio/mpeg',
        'Cache-Control': 'no-store',
      },
    });
  } catch (e) {
    return Response.json({ error: e.message }, { status: 500 });
  }
}
