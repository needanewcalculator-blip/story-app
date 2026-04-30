export const runtime = 'edge';

const lengthMap = {
  short: '150-200 words',
  medium: '400-500 words',
  long: '800-900 words',
};

export async function POST(req) {
  const { topic, age, length, childName, interests } = await req.json();
  const apiKey = process.env.OPENROUTER_API_KEY;
  if (!apiKey) {
    return new Response('Missing OPENROUTER_API_KEY in .env.local', { status: 500 });
  }

  const name = (childName || '').trim();
  const ints = (interests || '').trim();

  const audience = name
    ? `for ${name}, who is ${age} years old`
    : `for a child aged ${age}`;

  const interestLine = ints
    ? `Weave in their interests where it feels natural (don't force every one): ${ints}.`
    : '';

  const nameHint = name
    ? `${name} should be the main character; use their name throughout.`
    : '';

  const prompt = `Write a warm, age-appropriate bedtime-style story ${audience}. Topic: "${topic}". ${nameHint} ${interestLine} Length: about ${lengthMap[length] || lengthMap.medium}. Use simple language, a clear beginning/middle/end, and a gentle positive lesson. Give the story a short title on the first line.`;

  const upstream = await fetch('https://openrouter.ai/api/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
      'X-Title': 'Storytime POC',
    },
    body: JSON.stringify({
      model: 'anthropic/claude-3.5-haiku',
      stream: true,
      messages: [
        { role: 'system', content: 'You are a kind, imaginative storyteller for children.' },
        { role: 'user', content: prompt },
      ],
    }),
  });

  if (!upstream.ok || !upstream.body) {
    const txt = await upstream.text();
    return new Response(`OpenRouter error ${upstream.status}: ${txt.slice(0, 300)}`, { status: 500 });
  }

  const stream = new ReadableStream({
    async start(controller) {
      const reader = upstream.body.getReader();
      const decoder = new TextDecoder();
      const encoder = new TextEncoder();
      let buf = '';
      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buf += decoder.decode(value, { stream: true });
          const lines = buf.split('\n');
          buf = lines.pop();
          for (const line of lines) {
            const t = line.trim();
            if (!t.startsWith('data:')) continue;
            const data = t.slice(5).trim();
            if (data === '[DONE]') continue;
            try {
              const json = JSON.parse(data);
              const delta = json.choices?.[0]?.delta?.content;
              if (delta) controller.enqueue(encoder.encode(delta));
            } catch {}
          }
        }
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: { 'Content-Type': 'text/plain; charset=utf-8' },
  });
}
