# Shed and coop designer: features worth having

Taken from five phone screen recordings of a competing shed-design app
(the owner's "Sheds Midwest" workspace, December 8, 2026; Drive folder
"Shed / Coop intel"). It records features, not the other app's look,
copy or branding: our designer keeps its own.

Each feature is mapped against our designer (`src/lib/structures`,
`src/components/structures`).

**Status key**

- **have**: our designer already does it
- **part**: some of it is in
- **gap**: we don't have it
- **later**: belongs to a later phase or to the installer platform, not the designer

## The 3D view

| Feature seen | Ours | Notes |
|---|---|---|
| Framing, Finished and Inside views | part | We have Finished, X-ray and Framing. **Inside is a gap**: a camera standing in the building, looking at walls, door and windows from within |
| Compass rose with N/E/S/W, tied to the building's orientation | have | A ring on the ground with N, E, S and W painted on it, turned by Site → Facing |
| Reset view button | have | "Recenter" |
| Live price in the header, always visible | have | A bar stuck to the top shows the size and the running materials total (the same priced list, one lookup), and jumps to the list |
| Type a request to change the design ("describe your shed…") | gap | A text box that edits the spec. Needs care: every change still goes through the same edits and checks |
| Disclaimer under the controls: design output, not stamped engineering | part | Our validation says what isn't sourced; a short standing line would be clearer |

## Layout of the controls (phone)

| Feature seen | Ours | Notes |
|---|---|---|
| Bottom tab bar: Shed, Openings, Exterior, Interior, Site, Objects | gap | We have one long inspector. Tabs make the phone layout far shorter |
| 2D/3D toggle beside the tabs | gap | See 2D plan below |
| Properties sheet slides up over the model, model stays visible | part | Ours scrolls below the model on phones |
| Steppers (− value +) for sizes and counts | part | Sliders and number fields |

## Shed tab: size and structure

| Feature seen | Ours | Notes |
|---|---|---|
| Building type with a one-line description, and "Change" | have | Shed / Chicken coop switch |
| Width and length steppers | have | |
| Finish package: Shell (framed and sided, open studs inside) and others | gap | Finish level as one choice that sets interior layers |
| 2×4 standard or 2×6 insulated walls | have | 2×4 or 2×6 studs. 2×6 studs are cut from boards (no 2×6 precut on the price list); headers stay two plies per IRC R602.7(1), flush outside. No insulation layer yet |
| End walls: platform (separate infill above the wall) or balloon (full-height studs following the roof) | gap | Platform only. Balloon is new framing, not a setting: studs cut to the roof line on a raked top plate, openings that cross the plate line, and the gable end's lateral support and nailing, which need sources. Its own item |
| Stud spacing (16" OC) | have | 16" or 24" on center |
| Advanced: rake blocking, lean-to high wall continuous or stacked, wall blocking | gap | |
| Additions: carport as a roof extension on one wall, entry porch | gap | Checklist "covered entry" |

## Roof

| Feature seen | Ours | Notes |
|---|---|---|
| Gable, lean-to, saltbox | have | Plus gambrel, which they don't show |
| Hip, A-frame | gap | |
| Pitch picker, high-wall height | have | |
| Small diagram explaining the lean-to: rise, span, which wall is high | have | Front view to scale: low and high wall heights, the rise, width and pitch, which side drains, and the compass direction of each side when Facing is set |
| Overhang, per-side overhang | part | Eave and rake today |
| Gutters toggle | gap | |
| Construction details (rafter size, spacing) | have | |

## Exterior

| Feature seen | Ours | Notes |
|---|---|---|
| Corner board width (1×4) and thickness (4/4) | have | 1×4 or 1×6 corner boards, drawn and listed. Thickness stays 4/4 (the price list has no 5/4) |
| Exterior foam | gap | Needs a source |
| Siding color, accent cladding, and cladding chosen per wall (N/S/E/W) | have | Accent walls: each wall can take its own siding and color; the materials list counts each wall in its own siding |
| Separate colors: trim, corner trim, all doors, all windows, soffit | part | Trim, corner boards, doors and window frames. No soffit: the designer has no closed soffit to draw or list yet |
| Roof material and roof color | have | |

## Interior

| Feature seen | Ours | Notes |
|---|---|---|
| Partitions and closets | gap | |
| Finishes and insulation: bare framing, plywood | gap | Needs sources per layer |
| Loft | have | |
| Equipment: workbench, base cabinet, upper cabinet, countertop, shelf | gap | Placed items, no framing |
| Electrical, HVAC "add" sections | gap | |

## Coop

| Feature seen | Ours | Notes |
|---|---|---|
| Hens stepper | have | |
| Reach-in toggle: walk-in keeps a person-height door | part | We have walk-in, raised, portable |
| Run length, with the overall size spelled out ("coop 12×16 + run 12×9.6 = 12×25.6 overall") | later | Coop part 2; the overall-size line is worth copying |
| Nest bank: wall, exterior access, lockable | part | Wall and access; no lock option |
| Roosts listed one by one: wall, single bar, removable | part | Rows on one wall; not removable or listed singly |
| Pop door: wall, manual slide, ramp | part | Manual, not slide vs hinge |
| Vent: ridge, hardware cloth | part | Wall vents only |

## Site

| Feature seen | Ours | Notes |
|---|---|---|
| Orientation (which way the front faces) | have | Eight compass points; names the direction of each wall. Not on the plan sheets yet |
| Foundation picker with a small drawing per option: skids, skids on gravel pad, deck blocks, composite deck blocks, CMU piers, concrete piers, concrete slab, legs | part | Picker with a section drawing for each foundation we frame: skids on the ground, skids on a gravel pad (sheds, walk-in and portable coops), legs (raised coops). Blocks, piers and slab wait for sourced spacing and beam tables |
| "Already built" foundation toggle | have | "The pad is already built" takes the gravel pad off the materials list |
| Joists span the short side; joist tape; floor joist size with a check mark | part | Joists sized by span tables; no direction or tape option |
| Site prep and critter skirt toggles | have | Gravel pad (stone, fabric, treated 4×4 frame) listed as site work; critter skirt of ½″ hardware cloth, 24″ apron, drawn in 3D and listed |
| Design conditions: snow load (psf), wind zone | part | Wind in the spec, snow not |
| Site location (address) | gap | Would set design conditions automatically |

## 2D plan

| Feature seen | Ours | Notes |
|---|---|---|
| Editable floor plan: drag anything to move it, tap a dimension to type it, pinch to zoom | part | Plan view: doors, windows and coop openings drag along a wall and onto another, move with the arrow keys, or take a typed center; tapping an overall dimension types the size; wheel or pinch zooms. Nests drag along a wall and onto another on coops 8 × 8 ft and up (NEST_PLACEMENT, the owner's call); smaller coops keep them centered. Roosts and the droppings board follow the nests (the wall opposite) and aren't dragged |
| Add partition, closet, fixture from the plan | gap | |
| Detail dimensions toggle | ours | Dimensions (each wall's chain to the opening centers) and Studs toggles |
| Objects list: every door, window, nest bank, roost, pop door, vent with its wall and size, tap to edit | part | Openings list in the inspector; fittings not listed one by one |

## Plans and documents

| Feature seen | Ours | Notes |
|---|---|---|
| Wall elevations per wall (N/S/E/W), "viewed from outside", member count | later | Phase 5; our engine has the members |
| Color legend by member type: plates, studs, kings, jacks, headers, cripples, sills, corners, blocks, straps | later | Same |
| Member table per drawing: lumber, cut length, quantity, angle | part | Materials list groups by assembly; no cut angles |
| Sheathing overlay with panel count | later | |
| Floor, roof (rafters with cut length and angle), loft, cut list tabs | later | |

## Menu and help

| Feature seen | Ours | Notes |
|---|---|---|
| Undo and redo | have | |
| Fullscreen | ours | The browser's own full screen for the view where it has one; on iPhone, the view stretched over the page |
| Light and dark mode | gap | |
| Share design (link) | ours | Share: the phone's share sheet, else the link copied. The design is in the link |
| Guided tour, help center, contact support | gap | |

## Installer platform (not the designer)

The same app runs the builder's business around the designer. Most of
this matches or extends what Storage Network does for tote installers,
so it is listed for the installer side, not built into the structures
designer:

- **Workspace:** name, subdomain, plan, workshop address used to price travel time.
- **Embeddable configurator:** iframe snippet, custom domain, search visibility toggle, branding (logo, color, header and button text, phone).
- **Visitor analytics:** the company's own PostHog or GA4 alongside the platform's.
- **Lead form:** require phone or address, lead alert email, thank-you message. Option to show a price range to visitors, with a buffer percentage.
- **Material pricing by retailer and metro:** for example Home Depot plus the job-site metro, with a refresh. Each price is marked verified, current, national median or stale. Searchable by category: framing lumber, sheet goods, roofing, doors, skylights, fasteners, finishes, foundation, electrical, upgrades.
- **Labor:** cost per worker-hour, crew size, management fee, profit margin, and "calibrate to your crew": enter how many hours a reference build actually took and every estimate scales.
- **Plans and permitting fees** as their own line items.
- **Payment schedule** milestones (30/30/30/10). A master contract link and a change-order cap.
- **Dashboard:** setup checklist, leads, pipeline, projects as a kanban or list, customers, notifications, saved designs and templates.
- **Pro add-ons:** timesheets, schedule, purchasing, receivables, reviews, website.

## What to build first

These are the gaps with the most value for the least risk:

1. **Inside view** for sheds and walk-in coops.
2. **Phone layout with tabs:** Size, Openings, Exterior, Inside, Site, Flock. The properties sheet slides over the model.
3. **Site tab:**
   - orientation with a compass in the 3D view
   - every foundation for coops, each with a small drawing
   - "already built" and critter-skirt toggles
4. **Exterior:**
   - siding chosen per wall, with accent cladding
   - colors for doors, windows, corner trim and soffit
   - corner board size
5. **Structure choices:** stud size and stud spacing (done). Balloon-framed end walls were not in the engine after all: their own item, after sources for the raked top plate and gable-end bracing.
6. **Lean-to diagram and a running total** in the header (done).
7. **Editable 2D plan** (done for openings and the size). Fittings are drawn, not dragged: they need a position in the spec first. While building it, the range an opening could be moved in turned out wider than the framing allows (a wide door's two king studs a side); the range now comes from the framing engine.
8. **Share link and fullscreen** (done), with nest placement: on coops 8 × 8 and up the nest bank drags in the plan; under that it stays centered.

The coop checklist (`coop-checklist.md`) lists the same gaps from the
owner's side. Items 3–5 close several of its "next" rows.

## Coop planner recording (December 2026)

A second competitor recording, of a coop-only planner, phone-sized. Features only:

| Feature | Here |
| --- | --- |
| Start by flock size (hens in bands), then a starting coop | Done: "What are you building?" chooser, flock bands, breed size, raised or walk-in |
| Shed / coop switch | Done: Shed / Coop toggle in the sticky bar; each kind's last design is kept on the device |
| Raised hutch vs walk-in, as pictures | Done in the chooser; the Flock tab keeps its list |
| Nest boxes inside or outside, count | Already (Flock tab) |
| Run: roof (clear, steel, mesh, open), side of coop, height, depth | Done: Run tab, any wall, height, length out from the coop, cloth / metal / clear / open top, apron, door |
| Chicken tractor build | Done: a Tractor style in the chooser and on the Flock tab. The coop stands on legs with its run beside it, both carried by two treated 4×4 runners that run past the run as handles, with a wheel on each at the coop end. Run posts stand on the ground, no apron; the run starts 48″ tall with no people door, no longer than the longest 4×4 sold carries (an error past that). The frame details are a placeholder rule (TRACTOR) |
| Standard vs budget materials, both passing the checks | Done: Standard / Budget at the top of the materials, each priced. Budget keeps the size and look and tries the cheaper framing and sheets the engine checks (members sized to the span, 24″ rafters and joists, 5/8″ subfloor, OSB roof sheathing, no house wrap), keeping a change only where the total drops and no check or unsourced rule is added. 24″ studs wait for a siding span check. Building it showed the engine never checked sheet spans: a subfloor-span and sheathing-span check now runs, on a placeholder panel table (PANEL_SPAN) used only past 16″ joists or 24″ rafters |
| Mesh choice (½″ cloth, ¼″ cloth, chicken wire) | Done: Flock tab, on vents and run; chicken wire is a warning (USU Extension). The apron stays ½″ cloth |
| Pop door opener (cord or automatic) | Done: by hand, pull cord (slide track, cord and pulleys), automatic (opener and a power note) |
| Walk-in door width chips (24–36″) | Partly: doors take any width on the Openings tab |
| Snow load and frost line, "confirm yours" | Partly: snow load on the Site tab; no frost line (no posts until the run) |
| Checks tab with counts (OK / worth a read / to fix) | Done: "Checks" under the view: counts, what needs fixing and what's worth a read open, every passing check with its numbers under "See all", a Change link to the controls. Unsourced rules stand apart: they block a plan but there's nothing for the buyer to change |
| "Your design in detail" summary with Change links | Done: under the materials, a card per tab (size, flock, run, roof, openings, walls and floor, site), every choice in words, with what the engine sized ("2×6 at 16″, sized for the span") and what the flock needs beside what it has; each card's Change opens that tab |
| Tap a wall to edit it | Done: tap a wall's siding in the finished 3D view, or a wall in the plan, for a card with its length (chips), the wall height, its own siding and color, what's in it with quick add, and on a coop "move the run here" and "move the nests here". The card floats over the view on wider screens and sits below it on phones |

While building the chooser, "size for my flock" turned out to slide
openings into each other when it shrank a coop (a 4×8's pop door onto its
vent at 4×6: each opening was clamped onto the shorter wall on its own).
It now keeps them in proportion along the wall, cuts vents to the flock's
need, and spaces them evenly where they still clash. A bank of more nests
than a header can span (8, for 21–30 hens) starts inside.
