'use client';

import { useState, useEffect, useRef } from 'react';

const STORAGE_KEY = 'parentstory:library:v1';

export default function Home() {
  const [childName, setChildName] = useState('');
  const [age, setAge] = useState('6-8');
  const [interests, setInterests] = useState('');
  const [topic, setTopic] = useState('');
  const [length, setLength] = useState('medium');

  const [story, setStory] = useState('');
  const [storyMeta, setStoryMeta] = useState(null); // { id, childName, ... } for the current story
  const [imageUrl, setImageUrl] = useState('');
  const [audioUrl, setAudioUrl] = useState('');

  const [loading, setLoading] = useState(false);
  const [illustrating, setIllustrating] = useState(false);
  const [narrating, setNarrating] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [error, setError] = useState('');

  const [library, setLibrary] = useState([]);
  const [libraryOpen, setLibraryOpen] = useState(false);

  const audioRef = useRef(null);

  // Load library from localStorage on mount
  useEffect(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) setLibrary(JSON.parse(raw));
    } catch {}
  }, []);

  // Persist library on change
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(library));
    } catch {}
  }, [library]);

  // Wire <audio> events to button state
  useEffect(() => {
    const a = audioRef.current;
    if (!a) return;
    const onPlay = () => setIsPlaying(true);
    const onPause = () => setIsPlaying(false);
    const onEnd = () => setIsPlaying(false);
    a.addEventListener('play', onPlay);
    a.addEventListener('pause', onPause);
    a.addEventListener('ended', onEnd);
    return () => {
      a.removeEventListener('play', onPlay);
      a.removeEventListener('pause', onPause);
      a.removeEventListener('ended', onEnd);
    };
  }, [audioUrl]);

  function resetMedia() {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
    }
    if (audioUrl?.startsWith('blob:')) URL.revokeObjectURL(audioUrl);
    setAudioUrl('');
    setIsPlaying(false);
    setImageUrl('');
  }

  function upsertLibrary(entry) {
    setLibrary((prev) => {
      const idx = prev.findIndex((e) => e.id === entry.id);
      if (idx === -1) return [entry, ...prev];
      const next = [...prev];
      next[idx] = entry;
      return next;
    });
  }

  async function generate() {
    if (!topic.trim()) { setError('What should the story be about?'); return; }
    setError('');
    resetMedia();
    setStory('');
    setStoryMeta(null);
    setLoading(true);

    const meta = {
      id: `s_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      createdAt: new Date().toISOString(),
      childName: childName.trim(),
      age,
      interests: interests.trim(),
      topic: topic.trim(),
      length,
    };

    try {
      const res = await fetch('/api/story', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...meta, childName: meta.childName, interests: meta.interests }),
      });
      if (!res.ok) {
        const txt = await res.text();
        throw new Error(txt || `Error ${res.status}`);
      }
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let acc = '';
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        const chunk = decoder.decode(value, { stream: true });
        acc += chunk;
        setStory((s) => s + chunk);
      }
      const finalEntry = { ...meta, story: acc };
      setStoryMeta(finalEntry);
      upsertLibrary(finalEntry);
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }

  async function illustrate() {
    if (!story) return;
    setError('');
    setIllustrating(true);
    try {
      const scene = story.slice(0, 500);
      const res = await fetch('/api/illustrate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ scene }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || `Error ${res.status}`);
      setImageUrl(data.imageUrl);
      if (storyMeta) {
        const updated = { ...storyMeta, imageUrl: data.imageUrl };
        setStoryMeta(updated);
        upsertLibrary(updated);
      }
    } catch (e) {
      setError(e.message);
    } finally {
      setIllustrating(false);
    }
  }

  async function narrate() {
    const a = audioRef.current;
    if (!a) return;

    // Already loaded — toggle play/pause
    if (audioUrl) {
      if (a.paused) a.play();
      else a.pause();
      return;
    }

    if (!story) return;
    setError('');
    setNarrating(true);
    try {
      const res = await fetch('/api/narrate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: story }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || `Error ${res.status}`);
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      setAudioUrl(url);
      // Play after the next tick so the <audio> element picks up the new src
      setTimeout(() => {
        if (audioRef.current) audioRef.current.play().catch(() => {});
      }, 0);
    } catch (e) {
      setError(e.message);
    } finally {
      setNarrating(false);
    }
  }

  function loadFromLibrary(entry) {
    resetMedia();
    setStory(entry.story);
    setStoryMeta(entry);
    setChildName(entry.childName || '');
    setAge(entry.age || '6-8');
    setInterests(entry.interests || '');
    setTopic(entry.topic || '');
    setLength(entry.length || 'medium');
    if (entry.imageUrl) setImageUrl(entry.imageUrl);
    setError('');
  }

  function deleteFromLibrary(id) {
    setLibrary((prev) => prev.filter((e) => e.id !== id));
    if (storyMeta?.id === id) {
      resetMedia();
      setStory('');
      setStoryMeta(null);
    }
  }

  const storyHeading = storyMeta?.childName
    ? `A story for ${storyMeta.childName}`
    : 'Your story';

  const narrateLabel = narrating
    ? 'Loading audio...'
    : audioUrl
    ? (isPlaying ? '⏸ Pause' : '▶️ Resume')
    : '🔊 Read aloud';

  return (
    <main style={styles.main}>
      <div style={styles.wrap}>
        <h1 style={styles.h1}>✨ Storytime</h1>
        <p style={styles.sub}>Personalized bedtime stories for your little one.</p>

        <div style={styles.card}>
          <div style={styles.row}>
            <div style={{ flex: 1 }}>
              <label style={styles.label}>Child&apos;s name</label>
              <input
                style={styles.input}
                value={childName}
                onChange={(e) => setChildName(e.target.value)}
                placeholder="Layla"
              />
            </div>
            <div style={{ flex: 1 }}>
              <label style={styles.label}>Age</label>
              <select style={styles.input} value={age} onChange={(e) => setAge(e.target.value)}>
                <option value="3-5">3–5 years</option>
                <option value="6-8">6–8 years</option>
                <option value="9-11">9–11 years</option>
              </select>
            </div>
          </div>

          <label style={styles.label}>Interests (optional)</label>
          <input
            style={styles.input}
            value={interests}
            onChange={(e) => setInterests(e.target.value)}
            placeholder="dinosaurs, painting, soccer"
          />

          <label style={styles.label}>What&apos;s the story about?</label>
          <textarea
            style={styles.textarea}
            value={topic}
            onChange={(e) => setTopic(e.target.value)}
            placeholder="Learning to ride a bike for the first time"
          />

          <label style={styles.label}>Length</label>
          <select style={styles.input} value={length} onChange={(e) => setLength(e.target.value)}>
            <option value="short">Short (1 min)</option>
            <option value="medium">Medium (3 min)</option>
            <option value="long">Long (5 min)</option>
          </select>

          <button style={styles.button} onClick={generate} disabled={loading}>
            {loading ? 'Dreaming up the story...' : 'Create story'}
          </button>
          {error && <p style={styles.error}>{error}</p>}
        </div>

        {story && (
          <div style={styles.card}>
            <h2 style={styles.h2}>{storyHeading}</h2>
            <div style={styles.story}>{story}</div>

            {!loading && (
              <div style={styles.actionsRow}>
                <button
                  style={{ ...styles.button, marginTop: 0, flex: 1 }}
                  onClick={narrate}
                  disabled={narrating}
                >
                  {narrateLabel}
                </button>
                <button
                  style={{ ...styles.button, marginTop: 0, flex: 1 }}
                  onClick={illustrate}
                  disabled={illustrating}
                >
                  {illustrating ? 'Painting...' : '🎨 Illustrate'}
                </button>
              </div>
            )}
            <p style={styles.hint}>Read aloud uses an AI voice (~$0.10–0.30 per story).</p>

            {imageUrl && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={imageUrl} alt="Story illustration" style={styles.image} />
            )}
            <audio ref={audioRef} src={audioUrl || undefined} preload="auto" />
          </div>
        )}

        {library.length > 0 && (
          <div style={styles.card}>
            <button
              onClick={() => setLibraryOpen((o) => !o)}
              style={styles.libToggle}
            >
              📚 Saved stories ({library.length}) {libraryOpen ? '▴' : '▾'}
            </button>
            {libraryOpen && (
              <ul style={styles.libList}>
                {library.map((e) => (
                  <li key={e.id} style={styles.libItem}>
                    <button style={styles.libLink} onClick={() => loadFromLibrary(e)}>
                      <strong>{e.childName || 'Untitled'}</strong>
                      <span style={styles.libMeta}>
                        {e.topic ? ` — ${e.topic}` : ''}
                        {' · '}
                        {new Date(e.createdAt).toLocaleDateString()}
                      </span>
                    </button>
                    <button
                      style={styles.libDelete}
                      onClick={() => deleteFromLibrary(e.id)}
                      aria-label="Delete"
                    >
                      ✕
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </div>
    </main>
  );
}

const styles = {
  main: {
    minHeight: '100vh',
    background: 'linear-gradient(135deg, #fff7ed 0%, #fce7f3 50%, #ddd6fe 100%)',
    padding: 24,
    fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
    color: '#1f2937',
  },
  wrap: { maxWidth: 720, margin: '0 auto' },
  h1: {
    fontSize: '2.4rem',
    margin: '0 0 4px',
    background: 'linear-gradient(90deg, #f97316, #7c3aed)',
    WebkitBackgroundClip: 'text',
    backgroundClip: 'text',
    color: 'transparent',
  },
  h2: { margin: '0 0 12px', fontSize: '1.3rem', color: '#7c3aed' },
  sub: { color: '#6b7280', marginBottom: 24 },
  card: {
    background: '#fff',
    borderRadius: 16,
    padding: 24,
    boxShadow: '0 8px 24px rgba(0,0,0,0.06)',
    marginBottom: 20,
  },
  label: { display: 'block', fontWeight: 600, margin: '12px 0 6px' },
  input: {
    width: '100%',
    padding: '10px 12px',
    border: '1px solid #e5e7eb',
    borderRadius: 10,
    fontSize: '1rem',
    fontFamily: 'inherit',
    boxSizing: 'border-box',
  },
  textarea: {
    width: '100%',
    padding: '10px 12px',
    border: '1px solid #e5e7eb',
    borderRadius: 10,
    fontSize: '1rem',
    fontFamily: 'inherit',
    minHeight: 70,
    resize: 'vertical',
    boxSizing: 'border-box',
  },
  row: { display: 'flex', gap: 12 },
  button: {
    background: 'linear-gradient(90deg, #f97316, #7c3aed)',
    color: 'white',
    border: 0,
    padding: '14px 24px',
    borderRadius: 10,
    fontSize: '1.05rem',
    fontWeight: 600,
    cursor: 'pointer',
    marginTop: 16,
    width: '100%',
  },
  actionsRow: { display: 'flex', gap: 12, marginTop: 20 },
  hint: { fontSize: '0.8rem', color: '#9ca3af', marginTop: 8, textAlign: 'center' },
  error: { color: '#dc2626', marginTop: 8 },
  story: { whiteSpace: 'pre-wrap', lineHeight: 1.7, fontSize: '1.1rem' },
  image: {
    width: '100%',
    borderRadius: 12,
    marginTop: 16,
    boxShadow: '0 4px 12px rgba(0,0,0,0.1)',
  },
  libToggle: {
    background: 'transparent',
    border: 0,
    fontSize: '1.05rem',
    fontWeight: 600,
    color: '#1f2937',
    cursor: 'pointer',
    padding: 0,
    width: '100%',
    textAlign: 'left',
  },
  libList: { listStyle: 'none', padding: 0, margin: '12px 0 0' },
  libItem: {
    display: 'flex',
    alignItems: 'center',
    gap: 8,
    padding: '8px 0',
    borderTop: '1px solid #f3f4f6',
  },
  libLink: {
    flex: 1,
    background: 'transparent',
    border: 0,
    cursor: 'pointer',
    textAlign: 'left',
    padding: '4px 0',
    fontSize: '0.95rem',
    color: '#1f2937',
  },
  libMeta: { color: '#6b7280', fontWeight: 400 },
  libDelete: {
    background: 'transparent',
    border: 0,
    color: '#9ca3af',
    cursor: 'pointer',
    padding: 4,
    fontSize: '1rem',
  },
};
