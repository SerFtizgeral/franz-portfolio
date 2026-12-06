'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { gsap } from 'gsap';
import { Menu, X } from 'lucide-react';
import RoomThree from './room-three';
import { officeThemes, defaultOfficeTheme, themeStorageKey, type OfficeTheme, type LightingMode } from './office-themes';
import ScenePanel from './scene-panel';
import MusicPlayer, { type MusicControl } from './music-player';
import { sceneObjects, type SceneObjectId } from './scene-data';

import { isBook, type BookControls, type BookId } from './book-reader';

export default function SceneExperience() {
  const music = useRef<MusicControl | null>(null);
  const [musicState, setMusicState] = useState({ playing: false, connected: false });
  const bookControls = useRef<BookControls | null>(null);
  const bookPage = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLElement | null>(null);
  const locked = useRef(false);
  const [book, setBook] = useState<BookId | null>(null);
  const [phase, setPhase] = useState<'moving' | 'open'>('moving');
  const onBookPhase = useCallback((next: 'open' | 'returned') => {
    if (next === 'open') setPhase('open');
    else {
      locked.current = false;
      setBook(null); setPhase('moving');
      requestAnimationFrame(()=> (trigger.current?.isConnected ? trigger.current : document.querySelector<HTMLButtonElement>('[aria-controls="scene-menu"]'))?.focus({preventScroll:true}));
    }
  }, []);
  const closeBook = useCallback(() => {
    setPhase('moving');
    bookControls.current?.close();
  }, []);
  useEffect(()=>{
    if (!book) return;
    if (phase === 'open') bookPage.current?.querySelector('button')?.focus({preventScroll:true});
    const key = (e: KeyboardEvent) => { if(e.key==='Escape'){e.preventDefault();closeBook();} };
    window.addEventListener('keydown',key);
    return ()=>window.removeEventListener('keydown',key);
  },[book,phase,closeBook]);
  const dialog = useRef<HTMLDialogElement>(null);
  const stage = useRef<HTMLElement>(null);
  const [activeObject, setActiveObject] = useState<SceneObjectId | null>(null);
  const [hoveredObject, setHoveredObject] = useState<SceneObjectId | null>(null);
  const [projectIndex, setProjectIndex] = useState(0);
  const [artworkIndex, setArtworkIndex] = useState(0);
  const [showHints, setShowHints] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [theme, setTheme] = useState(defaultOfficeTheme);
  useEffect(() => {
    let frame = 0;
    try {
      const saved = window.localStorage.getItem(themeStorageKey);
      const storedTheme = officeThemes.find(item => item.id === saved);
      if (storedTheme) frame = window.requestAnimationFrame(() => setTheme(storedTheme));
    } catch {
      // Keep the default theme when storage is unavailable.
    }
    return () => window.cancelAnimationFrame(frame);
  }, []);
  const [discovered, setDiscovered] = useState<SceneObjectId[]>([]);
  const [lightingMode, setLightingMode] = useState<LightingMode | null>(null);
  const activeSceneObject = sceneObjects.find(({ id }) => id === activeObject);

  useEffect(() => {
    if (!lightingMode) return;
    const timeout = window.setTimeout(() => setLightingMode(null), 2100);
    return () => window.clearTimeout(timeout);
  }, [lightingMode]);

  useEffect(() => {
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduceMotion) return;
    const context = gsap.context(() => {
          gsap.fromTo('.welcome-copy', { autoAlpha: 0, y: 16 }, { autoAlpha: 1, y: 0, duration: 0.75, delay: 0.18, ease: 'power3.out' });
      gsap.fromTo('.scene-controls', { autoAlpha: 0, y: -8 }, { autoAlpha: 1, y: 0, duration: 0.5, delay: 0.1, ease: 'power2.out' });
    }, stage);
    return () => context.revert();
  }, []);

  useEffect(() => {
    const currentDialog = dialog.current;
    if (!activeObject || !currentDialog) return;
    if (!currentDialog.open) currentDialog.showModal();
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduceMotion) return;
    const context = gsap.context(() => {
      gsap.fromTo('.object-dialog__panel', { autoAlpha: 0, y: 18, scale: 0.985 }, { autoAlpha: 1, y: 0, scale: 1, duration: 0.36, ease: 'power3.out' });
    }, currentDialog);
    return () => context.revert();
  }, [activeObject]);

  function openObject(id: SceneObjectId) {
    if (locked.current) return;
    setDiscovered((current) => current.includes(id) ? current : [...current, id]);
    if (isBook(id) && bookControls.current?.open(id)) {
      locked.current=true;
      trigger.current=document.activeElement as HTMLElement;
      setBook(id);
    } else setActiveObject(id);
    setMenuOpen(false);
  }

  function selectTheme(next: OfficeTheme) {
    setTheme(next);
    try {
      window.localStorage.setItem(themeStorageKey, next.id);
    } catch {
      // The selection still works for this visit when storage is unavailable.
    }
  }

  function closeObject() {
    if (dialog.current?.open) dialog.current.close();
    setActiveObject(null);
    setHoveredObject(null);
  }

  return (
    <main className="scene-experience">
      <section inert={!!book} className="scene-stage" ref={stage} aria-label="Francis Jeeves Julayco’s interactive office">
        <RoomThree
          bookControls={bookControls} bookPage={bookPage} onBookPhase={onBookPhase}
          onSpeakerClick={() => music.current?.activate()}
          musicState={musicState}
          theme={theme}
          hoveredObject={hoveredObject}
          showHints={showHints}
          onHoverChange={setHoveredObject}
          onActivate={openObject}
          onLightingModeChange={setLightingMode}
          pausePinturaPreview={activeObject !== null || book !== null}
        />

        <div className="scene-controls" aria-label="Office controls">
          <button className="scene-control" type="button" aria-pressed={showHints} onClick={() => setShowHints((current) => !current)}>
            Hints
          </button>
          <div className="scene-menu-wrap">
            <button
              className="scene-control"
              type="button"
              aria-expanded={menuOpen}
              aria-controls="scene-menu"
              onClick={() => setMenuOpen((current) => !current)}
            >
              {menuOpen ? 'Close' : 'Menu'} <Menu size={13} aria-hidden="true" />
            </button>
            {menuOpen && (
              <div className="scene-menu" id="scene-menu" role="group" aria-label="Office contents">
                <p className="eyebrow">Explore the office</p>
                {sceneObjects.map(({ id, label, objectName }, index) => (
                  <button type="button" key={id} onClick={() => openObject(id)}>
                    <span>0{index + 1}</span><b>{label}</b><i>{objectName}</i>
                  </button>
                ))}
                <details className="theme-picker">
                  <summary>
                    <span>Color Theme</span>
                    <span className="theme-current">{theme.label}</span>
                  </summary>
                  <fieldset>
                    <legend className="sr-only">Color Theme</legend>
                    {officeThemes.map(option => (
                      <label key={option.id}>
                        <input type="radio" name="office-theme" value={option.id}
                          checked={theme.id === option.id} onChange={() => selectTheme(option)} />
                        <span>{option.label}</span>
                        <span className="theme-swatches" aria-hidden="true">
                          {option.swatches.map(color => <i key={color} style={{ backgroundColor: color }} />)}
                        </span>
                      </label>
                    ))}
                  </fieldset>
                </details>
              </div>
            )}
          </div>
        </div>

        <div className="welcome-copy">
          <p className="eyebrow">WHERE CHAOS &amp; PENGUINS LIVE</p>
          <h1>Welcome to Gunther’s Room</h1>
          <p className="welcome-instructions">Click around and see what you find — or use the menu if you’d like Gunther to guide you.</p>
          <p className="discovery-count" aria-live="polite">{discovered.length} of {sceneObjects.length} discovered</p>
        </div>
        {lightingMode && <div className="lighting-mode-toast" role="status" aria-live="polite">{lightingMode} lighting</div>}
      </section>

      <MusicPlayer ref={music} onPlayback={(playing, connected) => setMusicState({ playing, connected })} />
      <div className="book-desk" hidden={!book}>
        <div ref={bookPage} className="book-paper" inert={phase !== 'open'} data-open={phase === 'open'} role="region" aria-labelledby="book-title">
          {book && <>
            <header><h2 id="book-title">{sceneObjects.find(o=>o.id===book)?.label}</h2>
              <button type="button" onClick={closeBook} aria-label="Close book"><X size={18}/></button></header>
            <div className="book-print"><ScenePanel objectId={book} projectIndex={projectIndex} artworkIndex={artworkIndex}
              onProjectChange={setProjectIndex} onArtworkChange={setArtworkIndex}/></div>
          </>}
        </div>
      </div>
      <dialog
        ref={dialog}
        id="object-dialog"
        className={`object-dialog${activeObject ? ` object-dialog--${activeObject}` : ''}`}
        aria-labelledby="object-dialog-title"
        onClose={(event) => {
          if (!event.currentTarget.open) setActiveObject(null);
        }}
        onClick={(event) => {
          if (event.target === event.currentTarget) closeObject();
        }}
      >
        {activeSceneObject && (
          <div className="object-dialog__panel">
            <div className="object-dialog__heading">
              <div>
                <p className="eyebrow">{activeSceneObject.id === 'contact' ? activeSceneObject.objectName : activeSceneObject.label} / FJ Studio</p>
                <h2 id="object-dialog-title">{['about', 'projects', 'resume', 'contact'].includes(activeSceneObject.id)
                  ? activeSceneObject.label : activeSceneObject.objectName}</h2>
              </div>
              <button className="dialog-close" type="button" aria-label="Close and return to the office" onClick={closeObject}>
                <X size={19} strokeWidth={1.7} aria-hidden="true" />
              </button>
            </div>
            <div className="object-dialog__body">
              <ScenePanel
                objectId={activeSceneObject.id}
                projectIndex={projectIndex}
                artworkIndex={artworkIndex}
                onProjectChange={setProjectIndex}
                onArtworkChange={setArtworkIndex}
              />
            </div>
            <div className="object-dialog__foot" aria-hidden="true"><span>FJ / ROOM 01</span><span>Close to return</span></div>
          </div>
        )}
      </dialog>
    </main>
  );
}
