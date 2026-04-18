# Voice Commanded 2D CAD Floorplan Generator

This is a working local prototype for guided voice or text commanded 2D floorplan generation.

It now includes the full first-pass feature set:

1. Takes a spoken or typed room request.
2. Extracts required project context from the large prompt.
3. Asks missing questions before drawing.
4. Creates a task plan for each object and validation step.
5. Solves the geometry with deterministic rules.
6. Exports a CAD-ready `.dxf` file and a JSON scene graph.
7. Shows an end-to-end checkup for answers, rooms, doors, windows, fixtures, wall segments, dimensions, labels, warnings, and export size.
8. Shows a room schedule and CAD layer guide so the generated plan can be checked quickly.
9. Checks prompt feasibility against usable area and planned room sizes.
10. Builds room adjacency, door/window schedule, quantity takeoff, CAD block mapping, layer presets, wall cleanup notes, BIM-like spaces, drawing views, and change history.
11. Runs a local AI orchestration backend that can use OpenRouter for structured intent parsing while keeping final CAD geometry deterministic.

The default example now generates a detailed house-style floorplan with multiple bedrooms, toilets, kitchen, living room, porch, stairs, doors, windows, fixtures, aligned furniture, sockets, room tags, dimensions, a room schedule, and CAD-style layers. The main view is kept clean; electrical sockets are shown in the Electrical view instead of cluttering the architectural plan.

## Run it

```bash
npm install
npm run dev
```

Open the local URL Vite prints in the terminal.

The dev command starts both services:

- Frontend: `http://127.0.0.1:5173`
- Local CAD orchestration API: `http://127.0.0.1:5174`

To enable OpenRouter, copy `.env.local.example` to `.env.local` and set:

```text
OPENROUTER_API_KEY=your_openrouter_key
OPENROUTER_MODEL=openai/gpt-5.2
```

If the key is missing or OpenRouter fails, the app falls back to the deterministic local solver.

## Use it

Try:

```text
Design a 12 by 15 foot master bedroom with a south-facing window, a king bed in the center, two nightstands, sockets in the northeast corner, room labels, and 3 feet walking clearance.
```

Chrome is best for voice input. Typed input works in any modern browser.

## Iteration

After the plan is generated, use the iteration box for changes like:

```text
move door to east wall
```

The old door opening is repaired automatically because walls are generated as solid wall segments around the current door/window openings.

For the detailed house example, the primary door side also changes the main door geometry and regenerates the affected exterior wall segments.

## Drawing views

The preview can switch between:

- Complete
- Furniture
- Electrical
- Plumbing
- Ceiling
- Dimensions

These are view filters on the same deterministic plan. They do not create separate inconsistent plans.

The Complete view is intentionally clean. It follows the same idea as CAD display configurations: architectural, furniture, electrical, plumbing, ceiling, and dimension drawings can show different detail from the same plan.

## AI orchestration

The backend follows the research-backed pipeline:

```text
prompt -> structured scene graph -> deterministic constraint solver -> validation -> DXF
```

OpenRouter is used only as the semantic brain for questions, scene graph, constraints, and edit patch planning. It does not get final authority over CAD coordinates.

## Theme

The app has a clean ChatGPT-style workspace with a top bar, neutral panels, and a persistent light/dark mode switch. The selected theme is saved in browser local storage.

## What is research-backed here

- The included PDF recommends a deterministic pipeline: speech/text to scene graph to geometry solver to DXF.
- MDN documents the Web Speech API used for browser speech recognition: <https://developer.mozilla.org/en-US/docs/Web/API/Web_Speech_API>
- `@tarikjabiri/dxf` is used to generate real DXF text in the browser: <https://dxf.vercel.app/>
- Autodesk keeps the DXF reference archive for AutoCAD-style CAD workflows: <https://aps.autodesk.com/developer/overview/autocad-dxf-archive>
- Autodesk Architecture documentation treats walls, doors, windows, styles, dimensions, and blocks as separate architectural/documentation objects, so this prototype now separates them into layers and symbols: <https://help.autodesk.com/cloudhelp/2023/ENU/AutoCAD-Architecture/files/GUID-508C88DB-2CB7-4D0C-A60D-8D4CCC7CC5A6.htm>
- Autodesk Architecture uses display representations so objects can draw differently in plan, nominal, model, and reflected views; this is why the app separates Complete, Furniture, Electrical, Plumbing, Ceiling, and Dimension views: <https://help.autodesk.com/cloudhelp/2023/CHT/AutoCAD-Architecture/files/GUID-0E3128EA-398E-4CD1-8A4D-412027A659BC.htm>
- Autodesk notes that walls repair themselves when doors/windows/openings are removed, which is the behavior modeled here with regenerated wall segments: <https://help.autodesk.com/cloudhelp/2025/ENU/AutoCAD-Architecture/files/GUID-E7595DBB-BB79-4006-ADE5-17E4BD676110.htm>
- The Gemini shared source could not be read without Google sign-in, so it was not treated as verified input.

Important: this is not a full building-code or structural-design system. It is an MVP that proves the guided end-to-end workflow.

## Verified locally

- `npm run build`
- `npm run lint`
- Browser check at `http://127.0.0.1:5173/`
- Light and dark mode browser screenshots were verified.
- End-to-end panel showed complete required answers, 12 rooms/zones, 9 doors, 8 windows, 19 fixture/power items, 33 wall segments, 5 dimension lines, 19/19 visible labels inside, no validation warnings, and a 39 KB DXF export.
- Feature panels showed feasibility review, 18 adjacency relationships, 17 tagged openings, 286 linear feet of walls, 16 reusable CAD block mappings, 5 layer presets, 6 drawing views, 11 BIM-like spaces, and change history.
- Visual rework check: the main plan no longer shows decorative blob symbols, furniture is aligned more cleanly, and tiny CAD symbols no longer create noisy outside labels.
- Smart orchestration check: dining is clear of the `y=18` wall, the wall behind the TV is repaired, the coffee table is vertical/rotated, furniture-wall collision validation is active, and `/api/ai/generate` returns a complete plan with fallback when `OPENROUTER_API_KEY` is not set.
- Iteration check: `move door to east wall` changed the door context to east, regenerated the main door and wall segments, kept the DXF export ready, and tagged D1 as `Main entry (east)`.
