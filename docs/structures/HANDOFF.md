# Structures plans: sheds and chicken coops in 3D

Handoff brief for Claude Code, working in `wdocustom/StorageNetwork`.

**What this is.** A new parametric plans product inside the existing plans store. A buyer designs a shed or a chicken coop in 3D, sees it priced live, buys a plan set for that exact design, and gets framing drawings, a cut list, a materials list and a step-by-step build guide.

**Scope.** The design engine, the 3D designer, the plan outputs, and wiring into the platform's existing buy → access → PDF flow. Marketing pages, landing copy and SEO are **out of scope** for now.

**Reference prototype.** `docs/structures/prototype.html` is a single-file working mock-up (plain three.js r128, no build step). Open it in a browser to see the intended behaviour. Treat it as a **behavioural spec only**: do not port its code. It works in feet, builds geometry imperatively, uses made-up prices, and simplifies the framing in the ways listed in §9.

---

## 0. Kickoff prompt (paste this into Claude Code)

> Read `CLAUDE.md`, then `docs/structures/HANDOFF.md` end to end, then open `docs/structures/prototype.html` to see the target behaviour.
>
> Before writing code, study how the platform already does parametric plans:
> - the Custom Builder engine in `src/lib/builder/` (scene, catalog, plan, plan-pdf, units)
> - its views in `src/components/builder/`
> - plan purchase and access: `src/app/api/plans/*`, `src/app/plans/access`, `src/lib/server/plan-device.ts`, the plan-purchase branches (`metadata.type`) of `src/app/api/webhooks/stripe/route.ts`
> - migrations 126, 151 and 155
>
> Then reply with a short implementation plan for **Phase 1 only** (§7), listing the files you will add or change and any place where this brief conflicts with what you found in the code. Wait for my OK before starting. Ship each phase as its own branch and PR, following CLAUDE.md.

---

## 1. What the platform already gives us (reuse, don't rebuild)

Found by reading the repo at `83f9ce9`:

| Need | Existing piece to reuse | Notes |
|---|---|---|
| Stack | Next.js 15 app router, React 19, `@react-three/fiber` + `drei`, three 0.170, Tailwind, Supabase, Stripe, jsPDF, Resend, Vercel AI SDK (Google/Groq) | Deploys to Cloudflare via OpenNext as well as Vercel. Keep the engine free of Node-only APIs. |
| Geometry conventions | `src/lib/builder/scene.ts` | Inches; X right, Y up from floor, Z toward viewer; piece center + XYZ Euler degrees; pure functions, no three.js. **Use the same conventions.** |
| Stock / material catalog | `src/lib/builder/catalog.ts` | Data-driven stocks (`lumber`, `sheet`, `hardware`) with `stockLengths`. Extend it or add a parallel structures catalog with 8–20 ft lengths, treated lumber, OSB, siding, roofing. |
| Cut list packing | `src/lib/builder/plan.ts` | Packs lumber onto boards and nests plywood with kerf. Check whether it scales to ~1,500 members and 16–20 ft stock; reuse or extract the packer rather than writing a second one. |
| 3D look | `components/builder/PieceBody`, `components/visualizer/woodTextures.ts`, `woodCanvas.ts` | Same lumber/plywood materials and lighting as the rest of the plans. Scene drawn at 1/48 scale. |
| Step snapshots for PDF | `PlanSnapshots` (used by `BuilderPlan.tsx`, `BuilderGuide.tsx`) | 3D renders per build step. |
| PDF workbook | `src/lib/builder/plan-pdf.ts`, `src/lib/diy-pdf-generator.ts` | Black cover with yellow stripe, US Letter, kicker + headline sections. The plan set must look like it belongs to this family. |
| Buyers without accounts | Migrations 126 (`public_plan_purchases`), 151 (`plan_buyer_devices` / `plan_access_codes`), `src/lib/server/plan-device.ts` | Buyer = email + `access_token` link + per-device gate. |
| Saved designs | Migration 155 `builder_designs` (scene jsonb + version column, stats, thumbnail, share slug) | Mirror this shape for structure designs. |
| Checkout | `src/app/api/plans/checkout/route.ts`, `src/lib/stripe/embedded-checkout.ts`, webhook `metadata.type` branches, promoter attribution cookie, `plan-splits.ts` | Add a new `metadata.type`. |
| Retail prices / store links | `src/lib/plan-retail-prices.ts`, `src/lib/plan-product-links.ts` | Use for the materials list instead of hard-coded prices. |
| AI | `src/lib/ai-provider.ts` (`generateTextWithFallback`, `getChatModel`), `src/app/api/build-assistant` (classify → compute → answer with `generateObject` + zod), `src/lib/rate-limit.ts` | Same pattern for the design assistant. No tool-calling APIs; that's the established pattern. |
| "Build it for me" | `src/components/plans/BuildItForMe.tsx`, `app/actions/plan-build-request` | Route a finished shed or coop design to a local installer. Phase 8. |

Repo rules from `CLAUDE.md`: push a branch **and** open the PR in the same step; diagnose root cause before fixing bugs.

---

## 2. Architecture

```
src/lib/structures/              pure, client-safe, no React, no three.js
  spec.ts          StructureSpec zod schema, SPEC_VERSION, defaults, presets, migrate()
  rules/           engineering data tables (see §5), each with a source comment
    spans.ts       joist / rafter / header span tables
    coop.ts        per-bird space, roost, nest, vent rules
  framing/         spec → members
    floor.ts  walls.ts  openings.ts  roof-gable.ts  roof-lean.ts  roof-gambrel.ts
    coop.ts   run.ts   loft.ts
  members.ts       Member type + toScene(): emit builder-compatible ScenePiece[]
  validate.ts      errors (block purchase) and warnings (shown)
  takeoff.ts       lumber packing, sheet layouts, roofing, siding, fasteners, hardware
  pricing.ts       takeoff × price source (retail prices + region factor)
  drawings/        SVG generators: plan, wall framing, roof framing, elevations, sections, details
  steps.ts         ordered build sequence with member ids per step (drives snapshots)
  plan.ts          buildStructurePlan(spec) → everything above, one call
  *.test.ts        vitest, next to each module

src/components/structures/       React
  StructureDesigner.tsx   layout: viewport + inspector + output tabs
  StructureViewport3D.tsx R3F canvas; InstancedMesh per stock; finished / x-ray / framing
  Inspector/*             size, roof, openings, finishes, coop fittings, run
  outputs/*               materials, cut list, drawings, guide
  AssistantPanel.tsx

src/app/plans/structures/        routes (names are a suggestion, see §8)
  page.tsx                 designer, ?kind=shed|coop
  d/[id]/page.tsx          saved design
  access/...               reuse /plans/access if it can take a design-bound purchase

src/app/api/structures/
  designs/route.ts         save / load (service role)
  checkout/route.ts        embedded checkout, metadata.type = 'structure_plan'
  assistant/route.ts       spec-patch assistant
supabase/migrations/195_structure_plans.sql
```

### Core decisions

1. **The spec is the only saved thing.** A `StructureSpec` (zod, versioned) is a short parametric description: kind, footprint, roof, openings, finishes, coop fittings. Members, takeoff, drawings and steps are all derived from it, the way the Custom Builder derives everything from its scene. Store `spec` + `spec_version`; write `migrate(spec)` from day one.
2. **The framing engine emits real members.** Each member has: id, stock, role (`floor-joist`, `king-stud`, `header`, `rafter`…), assembly (`wall:front`, `roof`, `floor`, `run`), cut length, end cuts (square / plumb angle / birdsmouth seat depth), position and rotation in builder conventions. `toScene()` turns them into `ScenePiece[]`, so the existing 3D materials and snapshot code can draw them, and a design could later be opened in the Custom Builder.
3. **Sheet goods and finishes are surfaces, not pieces.** Subfloor, wall sheathing/siding, roof sheathing and roofing are laid out as panels on each surface (with real seams, cut-outs for openings and offcut reuse), not estimated by area.
4. **Purchases freeze the spec.** A purchase stores a copy of the spec it was bought for. The buyer can keep editing; each new version they render as a plan counts against a revision allowance (the prototype's model was "3 versions").
5. **Pure and fast.** `buildStructurePlan(spec)` must run in the browser for live preview (target under 50 ms for a 12×16 shed) and on the server behind the access check for the paid outputs. Move it to a Web Worker if it doesn't hit the budget.
6. **Free vs paid.** Free: 3D, live total, overall stats. Paid: wall framing drawings, cut list detail, rafter templates, PDF. Gate on the server; don't ship paid outputs to unpaid clients.

---

## 3. StructureSpec (starting point; refine in Phase 1)

```ts
type Kind = 'shed' | 'coop';
interface StructureSpec {
  version: number;
  kind: Kind;
  width: number;            // in, across the gable / slope direction
  depth: number;            // in
  wallHeight: number;       // in, top of subfloor to top of double plate
  foundation: 'skids' | 'blocks' | 'gravel-skids' | 'slab' | 'piers' | 'legs';
  floor: { joist: 'auto' | StockId; spacing: 12 | 16 | 24; subfloor: 'ply-3/4-tg' | 'ply-5/8' | 'none' };
  walls: { stud: '2x4' | '2x6'; spacing: 16 | 24; siding: SidingId; housewrap: boolean };
  roof: {
    style: 'gable' | 'lean-to' | 'gambrel' | 'saltbox';
    pitch: number;            // rise per 12; gambrel uses lower/upper pair
    gambrel?: { lowerPitch: number; upperPitch: number; kneeRatio: number };
    framing: 'rafters' | 'trusses';
    eaveOverhang: number; rakeOverhang: number;
    sheathing: 'osb-7/16' | 'ply-1/2';
    covering: 'asphalt' | 'metal' | 'none';
    ridgeVent: boolean;
  };
  openings: Opening[];       // see below
  loft?: { depth: number; side: 'front' | 'back' | 'both' };
  ramp?: { wall: WallId; width: number };
  finishes: { siding: string; roof: string; trim: string };
  coop?: CoopSpec;
  site: { snowLoadPsf: 0 | 20 | 30 | 40 | 50; windMph?: number; region: string };
}
interface Opening {
  id: string;
  type: 'door-prehung' | 'door-double' | 'door-barn-sitebuilt' | 'rollup' | 'window' | 'transom'
      | 'vent-gable' | 'pop-door' | 'cleanout' | 'egg-door';
  wall: 'front' | 'back' | 'left' | 'right';
  offset: number;            // in, center from wall's left end seen from outside
  width: number; height: number; sill: number;  // unit or rough opening; store unit, derive RO
}
interface CoopSpec {
  birds: number; birdSize: 'standard' | 'bantam' | 'large';
  style: 'walk-in' | 'raised' | 'tractor';
  legHeight: number;
  nests: { count: number; side: WallId; access: 'exterior-lid' | 'interior' };
  roosts: 'auto' | { rows: number };
  droppingsBoard: boolean;
  run?: { length: number; height: number; side: WallId; roof: 'cloth' | 'solid' | 'none';
          apron: 'buried' | 'skirt'; door: boolean };
}
```

Presets to ship: sheds 8×10, 10×12, 10×16, 12×16, 12×20 (gable, lean-to, gambrel variants); coops for 4–6, 8–12, 16–20 birds, plus a walk-in and a tractor.

---

## 4. Framing rules (the "lot more detail")

Everything below is a **requirement for the engine**. Where a number is given, it is the common-practice default; the actual table values must come from a cited source (§5), not from this list.

### Floor
- Joists run across the short dimension, sized from the span table for the clear span and spacing; doubled rim joists on the long sides, single band on the ends.
- Mid-span blocking when the span is over 8 ft. Skids or beams placed so joist cantilever stays within limits.
- Subfloor: 4×8 panels long edge across joists, staggered seams, seams land on joists. Lay out real panels and report offcuts.
- Slab option: no floor frame; pressure-treated bottom plate, anchor bolt spacing noted.

### Walls
- Bearing walls (under rafter ends) vs non-bearing gable walls, tracked per wall.
- Single bottom plate (PT on slab), double top plate with laps at corners and intersections; plate splices over studs when a wall is longer than the longest stock.
- Studs on layout from one end, layout carried through openings (cripples land on layout).
- Corners: three-stud or California corner (option), so siding and interior both have nailing.
- Openings: rough opening = unit + standard allowance per type; king + jack studs; header sized from the header table for the span (doubled 2× with ½″ spacer in bearing walls, flat or single in non-bearing walls); top and bottom cripples; double sill for windows over a set width.
- Precut stud lengths where they apply (92⅝″ for 8 ft walls), so the cut list buys precuts instead of cutting 8-footers.
- Gable-end walls get gable studs that land on layout, each cut to the roof line with the correct angle and listed with both lengths.
- Lean-to: the high wall is framed with taller studs, not "gable studs above the plate" as in the prototype.

### Roof
- Rafters: plumb cut at the ridge, birdsmouth with seat cut equal to wall thickness and a heel that keeps at least ⅔ of the rafter depth; tail cut for the overhang. Output the full cut geometry per rafter type (length along the top edge, plumb angle, seat and heel dimensions), so the drawings can include a rafter template.
- Ridge board one size deeper than the rafters. Rafter ties or ceiling joists to resist thrust, collar ties in the upper third.
- Gambrel: real gusset joints (plywood gussets both sides, sizes and nailing listed), knee-wall or knee-joint option, lower/upper pitches as parameters (not the prototype's fixed 22% ratio).
- Saltbox: two pitches or an offset ridge.
- Rake overhangs with ladder framing or outlookers; fascia and drip edge on all edges.
- Trusses option: list trusses as bought items with a truss drawing per type (for site-built gusset trusses on small sheds and coops).
- Roof sheathing: real panel layout on each slope, H-clips between rafters at 24″ spacing, offcut reuse.
- Covering: asphalt (bundles by square plus starter, ridge cap, underlayment, ice and water shield when snow load > 0) or metal (panel count and lengths per slope, closures, ridge cap, trim, screws).

### Siding and trim
- Siding options: T1-11 / panel siding (4×8 and 4×9 layout per wall with cut-outs), LP lap siding (courses by exposure), board and batten. Housewrap rolls.
- Trim: corner boards, door and window casing, fascia, rake boards, with real lengths.

### Sheds: extras
- Loft (joists over the ceiling plane on one or both ends), ramp (with stringer layout), site-built barn doors (Z-brace door drawing as its own build), shelving and workbench as optional assemblies.
- **Storage Network cross-sell:** an optional "Fill it" step that places tote racks against chosen walls and links to the existing tote-rack configurator and plans, using wall lengths and clear heights from the shed. This is the strategic link to the core business; build it in Phase 8.

### Coops
- Size from the bird count: about 4 sq ft inside per standard bird (less for bantams, more for large breeds), about 10 sq ft per bird in the run. Warn when under.
- Roosts: about 8–10″ of bar per bird, 2×4 flat or rounded 2×2, set above the nest boxes, rows 12″+ apart and 12–18″ from the wall, ladder or flat layout. Optional droppings board/tray under the roosts.
- Nest boxes: about one per 4–5 hens, about 12×12×12″, 18–24″ off the floor, below roost height, with a lip. Exterior bank with a hinged, weather-lapped lid, or interior. Framing and cut list for the nest bank itself.
- Ventilation: high on the walls above roost height, roughly 1 sq ft per bird (state the rule used), screened with ½″ hardware cloth.
- Pop door (about 12×14″) with sliding or hinged door and a cleated ramp sized from the floor height; clean-out door; egg door at the nest bank.
- Raised coops on 4×4 legs with bracing; tractor style with skids, handles and optional wheels; walk-in on grade like a small shed.
- Run: 4×4 PT posts at a set spacing, top and bottom rails, ½″ 19-gauge hardware cloth on sides and top (not chicken wire), buried apron or skirt (12–24″), a people door, optional solid roof. Quantities by roll width with overlaps.
- Two-step latches and other predator-proofing hardware on the hardware list.

### Validation
- Errors (block purchase): opening outside its wall, openings overlapping, header that can't fit under the top plate, span beyond the table for the chosen member, run attached to a wall that has no pop door, coop under minimum space for the bird count.
- Warnings: long members needing splices, high snow load with low pitch, doors on non-gable walls of small sheds, missing ventilation, etc.
- Anything outside the tables → "requires an engineered design"; don't extrapolate.

---

## 5. Engineering data: sourcing rule

- All span, header and load numbers live in `src/lib/structures/rules/*` as data, each table with a comment naming its source and edition (for example the AWC span tables and IRC R502 / R802 / R602 tables) and the assumptions (species/grade such as SPF #2 or SYP #2, dead load, live/snow load, deflection limit).
- **Do not invent or "remember" values.** If a source isn't available in the session, leave a clearly marked `TODO(source)` with a conservative placeholder, list it in the PR description, and I will supply the table.
- The plan set must print its design basis (species/grade, loads, spacing) and a disclaimer that it isn't an engineered or stamped drawing and that the local building department has the final say.

---

## 6. Outputs: the plan set

Generated from `buildStructurePlan(spec)`; shown in the designer (free parts) and assembled into the PDF (paid). Match the `plan-pdf.ts` workbook style.

1. **Cover**: name, size, roof, 3D render, design basis.
2. **Materials list**: grouped by phase (foundation, floor, walls, roof, siding and trim, doors and windows, hardware, coop fittings, run), quantities in buy units, retail prices from `plan-retail-prices`, store links from `plan-product-links`, tick boxes.
3. **Cut list**: lettered parts with lengths and end cuts; board-by-board packing diagrams; sheet layouts per surface.
4. **Foundation and floor framing plan**: joists, rims, blocking, skids/blocks/legs with dimensions.
5. **Wall framing elevation for every wall**: each stud, king, jack, header, cripple and sill drawn and dimensioned from the left end, plus rough-opening sizes. This is the sheet builders use most.
6. **Roof framing plan, rafter template(s), gusset/truss detail** where applicable.
7. **Exterior elevations (4)** with heights, roof pitch and finish callouts.
8. **Building section and typical details**: wall section, eave detail, sill/foundation detail.
9. **Coop sheets**: nest bank build, roost layout, pop door and ramp, run framing and cloth layout.
10. **Build guide**: ordered steps from `steps.ts`, each with a 3D snapshot showing only members up to that step (reuse `PlanSnapshots`), fastener schedule per step.
11. **Permit sheet set** (owner-builder): site plan template with setbacks to fill in, floor plan, elevations, section, design basis. Label it as a starting point for the permit office.

Drawings are SVG first (shown in the app and reused in the PDF via jsPDF's SVG/canvas route or redrawn with jsPDF primitives; pick whichever the existing PDF code favours).

---

## 7. Phases (one PR each)

| # | Phase | Done when |
|---|---|---|
| 1 | **Spec + framing engine** (`spec.ts`, `rules/` stubs with sources or TODOs, `framing/` for floor, walls, openings, gable roof; `validate.ts`) | Vitest golden tests pass for 8×10, 10×12, 12×16 gable sheds: member counts, stud positions per wall, rafter cut geometry, no member overlaps except at designed joints. |
| 2 | **3D designer** (R3F viewport with instancing, inspector, finished / x-ray / framing views, presets, undo/redo, URL-safe local autosave) | Matches the prototype's interactions with real members; 60 fps orbit on a mid-range phone for a 12×20 shed. |
| 3 | **Takeoff + pricing** (packing, sheet layouts, roofing, siding, fasteners, retail prices) | Totals reconcile with hand-checked takeoffs for the three golden sheds (put the hand counts in the test). |
| 4 | **Remaining roofs** (lean-to, gambrel with gussets, saltbox), loft, ramp, site-built doors | Golden tests per roof style. |
| 5 | **Drawings + PDF plan set** | PDF for each golden shed opens, every sheet in §6 present, every wall elevation dimensioned. |
| 6 | **Save, checkout, access** (migration, design save/load, `structure_plan` checkout + webhook branch, access email, device gate, revision allowance) | End-to-end purchase in Stripe test mode delivers a working access link; paid outputs refuse without a valid token. |
| 7 | **Coops** (coop framing, nest bank, roosts, vents, pop door + ramp, run, tractor style, coop sheets in PDF) | Golden tests for the three coop presets. |
| 8 | **Assistant + integrations** (spec-patch assistant, Build it for me routing, Storage Network "Fill it" tote racks) | Assistant edits validated against the zod schema; rate-limited; builds route to installers. |

Coops can move ahead of roofs (swap 4 and 7) if coop plans are the first product to sell; tell me which you'd rather do once Phase 1 is in.

### Data model sketch (Phase 6)

Follow migration 155's conventions: service-role only, RLS on with no policies, buyer identified by email.

- `structure_designs`: id, owner_email (nullable until saved by email), kind, name, `spec jsonb`, `spec_version`, `stats jsonb` (size, sq ft, total), thumbnail, created/updated, soft delete.
- `structure_plan_purchases`: id, email, design_id, `spec_snapshot jsonb`, kind, price_cents, stripe_session_id (unique), access_token (unique), revisions_used / revisions_allowed, assistant_edits_used / allowed, email_sent, promoter attribution fields as in the existing plan purchases, purchased_at.
- `structure_plan_versions`: purchase_id, version number, spec snapshot, created_at (each re-render of a paid plan).

### Assistant (Phase 8)

Same two-step pattern as `api/build-assistant`: `generateObject` with a zod schema of **spec patch operations** (`setSize`, `setRoof`, `addOpening`, `moveOpening`, `removeOpening`, `setCoop`, `setRun`, `setFinish`…), apply them to the spec, run `validate.ts`, and reply with what changed and the new total. Never let the model write members or prices. Rate-limit per device/IP; count edits against the purchase allowance.

---

## 8. Open questions for the owner (ask; don't guess)

1. Route and naming: `/plans/structures?kind=shed|coop`, or separate `/plans/sheds` and `/plans/coops`?
2. Prices for the coop and shed plan sets, and how many revisions and assistant edits each includes.
3. Units: imperial only, or the metric toggle the tote plans have (`UnitsToggle.tsx`)?
4. Which span-table source and edition to cite, default species/grade, and which snow-load tiers to offer.
5. Should "Build it for me" quote sheds and coops through the installer network from day one, or later?
6. Should a structure design be openable in the Custom Builder for freeform edits?

---

## 9. Where the prototype is wrong or simplified (don't carry these over)

- Works in **feet** with an imperative three.js scene; the platform works in inches with a pure scene → views pipeline.
- Floor joists and rafters are always 2×6 regardless of span; spans up to 60 ft just print a warning.
- One header size (doubled 2×6) for every opening; headers in non-bearing gable walls are treated the same as bearing walls.
- Rafters sit on the wall line with no birdsmouth, no heel, no tail cut; ridge board same depth as rafters.
- Gambrel geometry is a fixed 22% knee ratio with no gussets; lean-to high wall uses "gable studs" above the plate.
- Gable studs aren't on layout with the wall below and carry no angle cuts.
- No plate splices or corner laps; no corner framing for nailers.
- Siding, roof sheathing and shingles estimated from area, not laid out as panels/courses.
- Prices are invented sample numbers; one regional multiplier.
- Coop: nest boxes are a solid box with no framing or cut list; no droppings board; no run door; ramp is a single board with no cleats; vent rule not applied.
- Assistant is regex parsing; save/share is a base64 code; no PDF; no payment.
- No tests.

What the prototype **does** get right and should be kept: the interaction model (presets, sliders, roof and pitch toggles, opening list with wall + position, finish swatches, finished / x-ray / framing views, live total, tabs for materials / cut list / drawings / build guide), the cut-list packing idea (longest first, then shrink each board to the shortest stock that holds its cuts), and the coop flow (bird count → size, nest boxes, raised on legs, pop door with ramp into an attached hardware-cloth run).
