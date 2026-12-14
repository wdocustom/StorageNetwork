# Sheds and coops: the 3D interactive build guide

Strategy and phasing. Written alongside the first building plans PDF (Dec 2026).

## What exists now

The engine that the guide sits on is already built and tested:

- **`buildSteps(spec, framing, lines)`** (`src/lib/structures/build-steps.ts`) splits the build into ordered steps:
  - site and foundation
  - floor frame and subfloor
  - each wall, bearing walls first
  - cap plates
  - roof framing, gable ends and overhangs
  - roofing and siding
  - doors and windows
  - loft, ramp, barn doors, coop fittings and run
  - finish

  Each step says:
  - what to do
  - what to check (square, plumb, level, with the real diagonals)
  - the **member ids it adds** (`adds`)
  - its parts by cut-list mark
  - the materials it uses
  - the drawing sheet that shows it

  The tests confirm that every framing member is added by exactly one step for every preset, the walk-in and the tractor.
- **`cutList(members)`** (`drawings.ts`) gives every piece a mark (A, B, … AA). The guide, the PDF and the cut list share the same marks.
- **The building plans PDF** (`plans-pdf.ts`):
  - cover
  - floor plan
  - floor framing
  - one sheet per wall
  - roof section with rafter cuts
  - one page per build step (the 3D frame with that step's pieces in yellow)
  - cut list
  - materials

  It is downloaded from the unlocked design page (`/designs/<token>`).
- **Step wording** (`step-writer.ts`, `app/actions/structure-plans.ts`):
  - Gemini rewords each step and adds one tip.
  - The gate keeps a rewrite only if it carries exactly the step's numbers and marks.
  - Otherwise the engine's text stands, so the model can never change a measurement.
- **The 3D frame** (`StructureViewport3D`, `meshes.ts`) already draws every member by id, and has the framing view and tap-to-select.

So the guide is mostly presentation: a step list driving which members are visible, highlighted or ghosted in the viewport we already have.

## The guide, as the user sees it

Same feel as the tote-rack and custom builder guides (`BuilderGuide.tsx`), for consistency across the site:

- **One step at a time.**
  - The pieces this step adds drop into place, outlined in yellow.
  - Everything built before is solid.
  - Everything still to come is hidden.
- **The step card.**
  - Content:
    - the title
    - numbered instructions
    - the check (diagonals, plumb), with a "Done" tick
    - the tip
    - the parts by mark and length, with a tap to highlight that piece in 3D
    - the materials
  - Placement: beside the model on wide screens, as a bottom sheet on a phone, sized so the model stays in view.
- **The camera frames each step.**
  - It shows the floor from above.
  - It shows a wall from outside.
  - It shows the roof from a three-quarter view high up.
  - It tweens between steps. The user can turn it freely; "Recenter" goes back to the step's view.
- **Tap a piece** for its mark, size and cut (birdsmouth, plumb cut and angle). The same pick logic as the designer.
- **Layout mode on wall steps.** The plates lie flat with the stud marks shown, before the wall stands up. This mirrors the wall sheet.
- **Progress saved per design** (localStorage keyed by token), so a builder can pick up where they left off on site. "Step 7 of 22" in the header.
- **Works offline once loaded.** Everything is computed in the browser from the spec, so there are no network calls during the build.
- **A camera button** for "my progress" photos, reusing `snapshot.ts` and the watermark.

Entry points:
- "Open the 3D build guide" on `/designs/<token>`
- the plans PDF's cover (link plus QR code)
- each step page's footer ("See this step in 3D" deep-links to `?step=wall-front`)

## How it's built

| Piece | Source |
| --- | --- |
| Steps, parts, checks | `buildSteps`, unchanged. The guide and the PDF can't disagree. |
| Wording and tips | The cached `writePlanSteps(token)`, the same as the PDF; the engine's text while it loads |
| Visible set at step *n* | Union of `adds` for steps 0..n; highlight = `adds[n]` |
| Meshes | `meshes.ts` instanced by role, plus a per-instance color/visibility attribute (no remounts between steps) |
| Camera per step | Derived from the bounding box of `adds[n]` plus the phase: walls look from outside the wall's normal, floor from above, roof at three-quarter high |
| Skin steps (roofing, siding) | `buildSurfaces` slabs, faded in. The framing goes x-ray under them |
| Exploded view | Push each member out from the step's centroid; frame only |

New code, roughly:
1. `src/lib/structures/guide.ts` (pure, tested)
   - `visibleAt(steps, n)`
   - `stepCamera(spec, framing, step)`
   - `stepFocus`
2. `src/components/structures/StructureGuide.tsx`
   - the viewport in guide mode, plus the step card
   - deep links with `?step=`
3. `/designs/<token>/build` route
   - a paid design only
   - progress in localStorage
4. PDF additions
   - a QR code to the guide on the cover
   - "See this step in 3D" on each step page

## Where Gemini helps, and where it doesn't

The rule from the tote-rack engine holds: **the engine owns every number; the model only writes words around them, and a check enforces it.**

- **Now:** step wording and one tip per step. It is gated, cached per spec, and falls back to the engine.
- **Next:**
  - "Ask about this step": a question box on the step card.
    - The model gets the step's own facts (instructions, parts, checks) and the design's headline.
    - Its answer is gated the same way: no new measurements, and "check your local code" for anything structural.
    - Rate-limited per token.
- **Later:**
  - Photo check. The builder snaps their wall, and the model compares it with the step's picture for obvious misses (missing king stud, header on the wrong side).
  - Advisory only, and clearly labeled.
- **Never:**
  - spans, sizes, counts or cut angles from the model
  - anything that replaces `validateStructure`

**Billing:** the connected Gemini project's prepaid credits were depleted when this was written. The plans still download (in the engine's words) until they are topped up.

## Phasing

1. **Shipped with this doc:**
   - the plans PDF
   - the build-steps engine
   - the step wording gate
2. **Guide v1 (shipped, `/designs/<token>/build`):**
   - step-through with highlight, ghosting and per-step camera
   - the step card
   - progress saved
   - deep links from the PDF
   - phone first: one hand, the bottom sheet, big next/back buttons
   - also shipped:
     - tap a part to find it in blue, or tap a piece in 3D for its mark and cut
     - the walls go see-through for inside work (nests, roosts, a loft)
     - "See this step in 3D" on every step page of the plans, and a code to scan for the guide on the cover
   - code: `lib/structures/guide.ts` (tested), `components/structures/StructureGuide.tsx`
3. **Guide v2 (shipped: drop-in, walls framed flat then stood up, pull apart, "Ask about this step"; progress photos per step, kept on the device):**
   - wall layout mode
   - exploded view
   - tap-for-cut detail
   - progress photos
   - "Ask about this step"
4. **For builders** (designer access or subscription; shipped: the guide at `/plans/structures/build/<project id>`, the plans from the project panel, and the crew view: steps the builder marks done show on the customer's project page, `structure_projects.build_done`, `lib/structures/build-progress.ts`):
   - the same guide and plans for their customers' designs from the project panel
   - a crew view with checkboxes per step that the homeowner can follow
5. **The custom builder's guide, brought level (shipped):**
   - the step open last and the steps done are kept on the device, under a key made from the plan's steps (an edited design starts fresh)
   - "All steps" with done ticks and photo counts
   - tap a part in a step to find its pieces in blue
   - progress photos per step, the same code as this guide (`components/guide/StepPhotos.tsx`)
   - code: `lib/builder/guide.ts`, `lib/guide-progress.ts` (both tested)

## Open questions for the product

- Is the guide part of the design unlock ($39 list, $25 on sale) (like the plans), or a step up? Today the plans come with the unlock.
- Should the step pages in the PDF carry the per-step tip only when Gemini wrote one? They do today: no tip, no "Tip" heading.
