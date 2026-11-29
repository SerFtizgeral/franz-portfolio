'use client';
import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';

type Controller = { play(): void; pause(): void; destroy(): void; addListener(name: string, callback: (event: { data: { isPaused: boolean; isBuffering: boolean; playingURI: string } }) => void): void };
type SpotifyAPI = { createController(element: HTMLElement, options: object, callback: (controller: Controller) => void): void };
declare global { interface Window { onSpotifyIframeApiReady?: (api: SpotifyAPI) => void } }
export type MusicControl = { activate(): void };
export default forwardRef<MusicControl, { onPlayback: (playing: boolean, connected: boolean) => void }>(function MusicPlayer({ onPlayback }, ref) {
  const audio = useRef<HTMLAudioElement | null>(null);
  const embed = useRef<HTMLDivElement>(null);
  const controller = useRef<Controller | null>(null);
  const started = useRef(false), ended = useRef(false), ready = useRef(false), attempted = useRef(false);
  const [open, setOpen] = useState(false), [loaded, setLoaded] = useState(false), [status, setStatus] = useState('Ready to connect');
  const [playing, setPlaying] = useState(false);
  const onPlaybackRef = useRef(onPlayback); onPlaybackRef.current = onPlayback;
  const tryPlay = () => {
    if (!ended.current || !ready.current || attempted.current) return;
    attempted.current = true;
    controller.current?.play();
    setStatus('Press Play Music if playback does not start.');
  };
  useImperativeHandle(ref, () => ({ activate() {
    setOpen(true);
    if (started.current) return;
    started.current = true;
    setLoaded(true);
    setStatus('Connecting…');
    const sound = audio.current;
    if (!sound) return;
    void sound.play().catch(() => { started.current = false; setStatus('Could not play the connection sound. Tap the speaker to retry.'); });
  }}));
  useEffect(() => {
    if (!loaded || !embed.current) return;
    let disposed = false;
    window.onSpotifyIframeApiReady = api => {
      if (disposed || !embed.current) return;
      api.createController(embed.current, { uri: 'spotify:playlist:64s4gq8bBEUu45GiLNIJNJ', width: '100%', height: 352 }, instance => {
        if (disposed) { instance.destroy(); return; }
        controller.current = instance;
        instance.addListener('ready', () => { ready.current = true; tryPlay(); });
        instance.addListener('playback_update', event => {
          const active = !!event.data.playingURI && !event.data.isPaused && !event.data.isBuffering;
          setPlaying(active); onPlaybackRef.current(active, ended.current);
          if (active) setStatus('Playing');
          else if (ended.current) setStatus('Use the Spotify controls to play music.');
        });
      });
    };
    const script = document.createElement('script');
    script.src = 'https://open.spotify.com/embed/iframe-api/v1'; script.async = true;
    script.onerror = () => { if (!disposed) setStatus('Spotify could not load. Open the playlist using the link below.'); };
    document.body.appendChild(script);
    return () => { disposed = true; delete window.onSpotifyIframeApiReady; script.remove(); controller.current?.destroy(); controller.current = null; };
  // The player is created once, after the first interaction.
  }, [loaded]);
  useEffect(() => {
    const sound = audio.current;
    return () => { sound?.pause(); };
  }, []);
  return <>
    <audio ref={audio} preload="none" src={`${(process.env.NEXT_PUBLIC_BASE_PATH ?? '').replace(/\/$/, '')}/media/bluetooth-connected.mp3`}
      onEnded={() => { ended.current = true; onPlaybackRef.current(false, true); setStatus('Connecting to Spotify…'); tryPlay(); }}
      onError={() => { started.current = false; setStatus('Connection sound could not be loaded. Tap the speaker to retry.'); }} />
    <aside className="music-panel" hidden={!open} aria-label="Music player">
      <header><strong>Office music</strong><button type="button" onClick={() => setOpen(false)} aria-label="Close music controls">×</button></header>
      <p role="status">{status}</p>
      <div className="music-embed" hidden={!ended.current} inert={!ended.current}><div ref={embed} /></div>
      {ended.current && <div className="music-actions"><button type="button" onClick={() => controller.current?.play()}>Play Music</button>{playing && <button type="button" onClick={() => controller.current?.pause()}>Pause</button>}</div>}
      <a href="https://open.spotify.com/playlist/64s4gq8bBEUu45GiLNIJNJ" target="_blank" rel="noreferrer">Open playlist on Spotify ↗</a>
    </aside>
  </>;
});
