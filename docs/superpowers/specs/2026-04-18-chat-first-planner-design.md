# Chat-First Planner UI Redesign

## Summary

Redesign the current CAD planner UI from a three-column workspace into a minimal chat-first product. The app should feel closer to Codex: one main conversation surface, one primary input, one follow-up question at a time, and a separate but lightweight plan viewing mode.

## Goals

- Make the app easy for non-technical users.
- Keep the interface visually quiet and focused.
- Ask follow-up questions one at a time instead of showing a full questionnaire.
- Keep plan generation and export available without exposing too much internal system detail.
- Preserve voice input, deterministic plan generation, drawing views, and export.

## Non-Goals

- Do not redesign the geometry engine or AI orchestration pipeline in this change.
- Do not remove deterministic generation, validations, or export support.
- Do not build a dashboard, inspector-heavy workspace, or split-screen editor.

## Chosen Direction

Use a single-screen chat app with a `View Plan` toggle.

Why:

- It keeps the interface minimal.
- It matches the user's request for a Codex-like experience.
- It keeps the plan available without forcing the screen into a heavy multi-panel layout.
- It supports a natural sequence: prompt -> clarification -> plan -> refinement.

## User Experience

### 1. Main Chat Mode

The default screen is a chat-first workspace.

- A compact top bar shows the product name, mode switch, theme toggle, and core actions.
- The main body is a centered conversation area.
- The input composer sits at the bottom and supports typing and voice.
- The app should not show dense analysis panels, schedules, checkup cards, or inspector stacks by default.

The chat should feel like a single-purpose tool, not a data dashboard.

### 2. Question Flow

If the prompt is missing required context, the app should ask one question at a time.

- Questions appear in a floating bottom sheet above the input composer.
- Only one active question is visible at once.
- Question copy must be short and plain.
- Optional helper text can explain why the answer matters.
- Required questions block full generation until answered.
- Non-required questions may be skipped.

This replaces the current visible list of many questions shown at once.

### 3. Plan Generation

Once enough context is collected:

- The app generates the plan.
- The conversation reflects the outcome in short, readable messages.
- The user can switch to `View Plan`.

The system should avoid dumping internal diagnostics into the primary chat surface.

### 4. View Plan Mode

`View Plan` is a dedicated reading mode for the generated drawing.

- The plan becomes the main focus.
- Chat remains visible only as a slim history strip.
- A small top bar remains visible for `Back to Chat`, view switching, and export.
- The mode should stay clean and stable on desktop and mobile.

The plan view should not include the current full inspector experience.

### 5. Editing / Refinement

Refinement should happen through the same chat flow.

- The user edits by typing or speaking a follow-up instruction.
- The app processes it as a conversational command.
- Separate large iteration panels should be removed from the main layout.

## Information Architecture

### Primary Surfaces

1. Top bar
2. Chat thread
3. Composer
4. Floating question sheet
5. Plan view
6. Slim history strip in plan mode

### Secondary Content

Secondary details like checkup, schedules, validations, or internal planning details should be either:

- summarized briefly inside the chat when relevant, or
- deferred to smaller expandable details later if needed.

They should not dominate the first screen.

## Component Plan

### App Shell

Responsible for:

- theme
- active mode (`chat` or `plan`)
- top-level state wiring

### Chat Thread

Responsible for:

- showing user messages
- showing short assistant responses
- showing progress state while planning/generating

### Composer

Responsible for:

- text entry
- voice trigger
- send/apply action

### Floating Question Sheet

Responsible for:

- showing exactly one active question
- answer input
- continue / skip behavior
- required-state enforcement

### Plan View

Responsible for:

- drawing preview
- view selection
- export actions
- preserving context with a slim history strip

## Data Flow

1. User submits a prompt through the composer.
2. Existing parsing/orchestration determines known context and missing requirements.
3. If required context is missing, the UI opens the floating question sheet for the next unanswered question.
4. Each answer updates the same answer map already used by the generation flow.
5. When required answers are complete, generation runs.
6. The resulting plan is shown through the existing drawing pipeline.
7. Later edits flow back through the same conversational input instead of a separate iteration region.

## Error Handling

- If voice input is unavailable, keep typed input active and explain that briefly.
- If backend AI is unavailable, keep deterministic fallback active and say so in plain language.
- If required answers are missing, keep the user in the question flow instead of generating a weak plan.
- If generation fails, show one short message with the next useful action.

Avoid exposing technical noise unless it directly helps the user recover.

## Visual Direction

- Very low contrast chrome.
- Minimal borders.
- Tight, clean spacing.
- No dashboard card grid.
- No decorative graphics.
- Rounded corners must stay small.
- The main visual priority is the conversation in chat mode and the drawing in plan mode.

The UI should feel calm, direct, and operational.

## Migration From Current UI

Remove or heavily reduce:

- three-column layout
- visible question list
- separate iteration panel
- large inspector sidebar
- many stacked readiness and analysis sections in the first view

Keep and adapt:

- existing plan preview
- drawing view filters
- export actions
- voice input
- theme support
- current plan generation state and answer map

## Testing

### Functional Checks

- User can submit a prompt from the main composer.
- Missing required inputs appear one by one in the floating bottom sheet.
- Required questions prevent premature generation.
- Non-required questions can be skipped.
- Plan mode opens and closes correctly.
- Plan mode retains a slim history strip.
- Export still works.
- Voice input still works where supported.
- Iteration still works through the same chat composer.

### Visual Checks

- Main screen stays minimal on desktop and mobile.
- Bottom sheet does not hide or break the composer.
- Text fits correctly at all supported sizes.
- Plan mode top bar remains stable and does not cover the drawing improperly.

## Risks

- Too much legacy diagnostic content may leak back into the main UI and break the minimal design.
- Keeping chat history visible in plan mode must stay subtle; otherwise the screen becomes crowded again.
- Reusing current state without clear message modeling may produce awkward conversation output.

## Implementation Notes

- Favor small new UI components over extending the current monolithic screen further.
- Keep domain logic mostly unchanged.
- Refactor toward presentation boundaries: shell, chat, question sheet, plan mode.
- Reuse existing state and generation functions where possible.

## Open Questions

- Whether secondary technical details should later move into collapsible drawers or a separate advanced mode.
- Whether the first assistant response should echo a short interpreted summary before asking the first question.
