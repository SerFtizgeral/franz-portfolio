# Francis Jeeves Julayco — Interactive portfolio office

A single-screen 3D portfolio scene for Francis Jeeves Julayco. The office is the interface: click the wall art, corkboard, bookshelf objects, or telephone to open the related portfolio content, then close the panel to return to the room.

## Run locally

```bash
npm install
npm run dev
```

Open the local URL printed by Next.js. The project exports a static site to `out/` with `npm run build`. Set `NEXT_PUBLIC_BASE_PATH` when building for a subpath deployment.

## Explore the office

- Top bookshelf compartment: introduction and experience
- Second bookshelf compartment: the three featured projects
- Picture frames: artwork viewer
- Chessboard: Pintura and its video teaser
- Books in the second compartment from the bottom of the tallest cabinet open the résumé PDF preview.
- Other skills books open the skills and tools panel.
- The telephone opens email and social profiles.

The 3D objects respond to pointer and touch input. The Hints control reveals object names, while Menu provides a keyboard friendly object list. Press Escape or use the close button to return to the office. Dialog content scrolls when needed; the scene itself stays fixed to the viewport. Reduced motion disables the scene entrance and ambience.

Choose **Menu ? Color Theme** to preview and select a room palette. The office remembers your selection on this browser. The floor lamp independently cycles through Morning, Noon, Evening, and Night in every theme.

## Gunther

Gunther explores the floor on his own. His energy, happiness, curiosity, tiredness, and attention influence a Yuka state machine that chooses between exploring, watching, playing, and resting. Night makes him seek a resting spot sooner. Hover to see his name, or click, tap, or focus the pet and press Enter or Space to greet him. Waking a sleeping Gunther starts a gentle stretch.

All decisions run locally. The walkable area leaves clearance around the cabinet and adapts to the visible floor and mobile welcome text. React Three Fiber drives the existing Three.js renderer and pauses it in hidden tabs. Reduced motion keeps Gunther in place. His GLB contains head and eye pivots and wing morphs, with no skeleton or authored animation clips. His waddle articulates the existing feet in step with traveled distance.

The character adapts Fraser Gray’s *Penguin!* with rounder proportions, larger eyes, articulated head and eye pivots, and flipper poses. [Original model](https://sketchfab.com/3d-models/penguin-96f822d917c54d7f932e4d2e61074fa2) · [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)

## Project structure

- `app/page.tsx` mounts the single scene experience.
- `app/scene-experience.tsx` manages the HUD, discovery state, and contextual dialogs.
- `app/room-three.tsx` builds and renders the Three.js office, object raycasting, and responsive 3D layouts.
- `app/office-themes.ts` defines the six architectural palettes and the four time-of-day lighting presets.
- `app/room-surfaces.ts` builds the window light mask, wood grain, and ambient occlusion maps.
- `app/scene-data.ts` maps portfolio objects to scene coordinates.
- `app/gunther-ai.ts` models pet needs and decisions, and `app/gunther-floor.ts` routes him around the furniture.
- `app/gunther.ts` animates the character in `public/models/gunther.glb`.
- `app/scene-panel.tsx` renders object specific portfolio content.
- `app/content.js` stores the existing project, experience, artwork, skills, and contact details.
- `public/media/` contains the portfolio’s existing artwork, fonts, and Pintura teaser.

## Scene asset credits

The bookshelf uses SFM Telephone by G=, scaled and rotated to fit. [Original telephone model](https://sketchfab.com/3d-models/sfm-telephone-90ea20bab1aa41c9a537f80c5b9ea287)

The telephone model is licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).

## Checks

```bash
npm run lint
npm run typecheck
npm run build
```

The reading corner adapts geometry and textures from Renend Studio’s [Vintage Living Room Furniture Pack](https://sketchfab.com/3d-models/vintage-living-room-furniture-pack-game-ready-1c30b758a8624600818547d4634b47ad), licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The office uses a reduced mesh set, resized textures, and a warmer material finish.
