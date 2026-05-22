# CAD FloorPlan Builder

Chat-first 2D CAD floorplan generator with deterministic geometry, editable plans, and DXF export.

## Overview

CAD FloorPlan Builder turns plain-language room requests into structured 2D floorplans. Users can type or speak a request, answer missing planning questions, inspect a generated plan, switch drawing views, iterate with follow-up commands, and export CAD-ready files.

The AI layer is used for understanding and planning. Final geometry remains deterministic so the drawing stays stable and exportable.

## Core Features

- Text and browser voice input for floorplan requests.
- Guided question flow for missing dimensions or context.
- Deterministic floorplan generation with rooms, walls, doors, windows, labels, fixtures, and dimensions.
- Template starter prompts for apartment, retail, and office plans.
- Visual plan workspace with selectable objects and measurement labels.
- Drawing view filters for complete, furniture, electrical, plumbing, ceiling, and dimensions.
- Iteration commands such as moving doors or changing layout details.
- Export preview with room count, estimated area, doors, windows, DXF, and JSON.
- Local auth and saved project history support.
- Optional AI orchestration API with deterministic local fallback.

## Architecture

```text
src/App.tsx                  Main React app and workspace UI
src/domain/floorplan.ts      Intent parsing, deterministic planning, schedules
src/domain/dxfExport.ts      DXF export
src/domain/planInsights.ts   Drawing views and visibility rules
server/                      Local orchestration/auth/project API
```

## Quick Start

```bash
npm install
npm run dev
```

The dev command starts both services:

```text
Frontend: http://127.0.0.1:5173
API:      http://127.0.0.1:5174
```

## Environment

OpenRouter is optional. Without it, the local deterministic planner still works.

```text
OPENROUTER_API_KEY=your_openrouter_key
OPENROUTER_MODEL=openai/gpt-5.2
```

## Useful Commands

```bash
npm run dev
npm run build
npm run lint
npm run test
```

## Example Prompt

```text
Design a compact 2 bedroom apartment with 2 bathrooms, an open kitchen, living room, balcony, wardrobes, labeled dimensions, and 3 feet walking clearance.
```

## Current Status

Working local prototype. The app includes starter templates, guided generation, drawing views, plan iteration, export preview, DXF export, and JSON scene graph export. It is not a structural engineering or building-code compliance system.

## Verified

```bash
npm run build
```
