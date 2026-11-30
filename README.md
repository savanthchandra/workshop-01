# Workshop 01

Personal holographic garage-lab for prototyping electronics projects on the laptop before building them.

## Run

```bash
npm install
npm run dev      # http://localhost:5173
npm run build    # production build in dist/
```

## Layers
1. **Shell + Armory** ✅ boot intro, hub, parts wall (60 parts), add/edit/delete, status, export/import
2. **Workbench** ✅ projects (Idea → Simulated → Built), holographic Arduino Uno, drag parts in, click pin → pin to wire, code editor, one-click export to Wokwi (diagram.json + sketch + libraries), 4 starter projects
3. Project bay: 3D turntable, exploded view (rover first)
4. Mission control + live rover control (needs Raspberry Pi 3B+)

## Data
- Seed list: `src/data/parts.ts`. 45-in-1 entries are a typical kit list marked `verify: true` (the "?" on cards): check them against your real box.
- Your edits save in the browser (localStorage keys `workshop-01` for parts, `workshop-01-bench` for projects). Use **Export** in the Armory and the Workbench to back them up as JSON, and **Import** to restore.

## Shortcuts
- Boot: `Enter` opens the shutter, `Space`/`Esc` skips. Replay with **⟲ INTRO** in the HUD.
