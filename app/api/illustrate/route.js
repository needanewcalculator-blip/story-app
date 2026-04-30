export const runtime = 'edge';

export async function POST(req) {
  const apiKey = process.env.OPENROUTER_API_KEY;
  if (!apiKey) {
    return Response.json({ error: 'Missing OPENROUTER_API_KEY in .env.local' }, { status: 500 });
  }

  const { scene } = await req.json();
  if (!scene || !scene.trim()) {
    return Response.json({ error: 'No scene provided' }, { status: 400 });
  }

  const prompt = `A warm children's storybook illustration in soft watercolor style with friendly characters and cozy colors. Scene: ${scene}`;

  try {
    const res = await fetch('https://openrouter.ai/api/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
        'X-Title': 'Storytime POC',
      },
      body: JSON.stringify({
        model: 'google/gemini-2.5-flash-image-preview',
        modalities: ['image', 'text'],
        messages: [{ role: 'user', content: prompt }],
      }),
    });

    if (!res.ok) {
      const txt = await res.text();
      return Response.json({ error: `OpenRouter ${res.status}: ${txt.slice(0, 300)}` }, { status: 502 });
    }

    const data = await res.json();
    const msg = data.choices?.[0]?.message;
    const img = msg?.images?.[0];
    const url = img?.image_url?.url || img?.url;

    if (!url) {
      return Response.json({ error: 'No image returned', raw: data }, { status: 502 });
    }

    return Response.json({ imageUrl: url });
  } catch (e) {
    return Response.json({ error: e.message }, { status: 500 });
  }
}
