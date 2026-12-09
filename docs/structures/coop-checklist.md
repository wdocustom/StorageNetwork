# Coop checklist: where each item stands

The owner's "Chicken Coop 3D and 2D Checklist", item by item, against the
structures designer. Update this file as items land.

**Status key**

- **done**: in the designer now
- **part**: some of it is in
- **next**: planned, nothing blocks it
- **source**: needs a published number before it can be framed or sold (see `rules/coop.ts` statuses)
- **owner**: needs a measurement or a decision from the owner
- **later**: a later phase: run and tractor (coop part 2), crate system, 2D plan set (Phase 5)

## 3D configurator

### Style and size

| Item | Status | Notes |
|---|---|---|
| Walk-in, raised reach-in, portable | done | Styles: walk-in, raised (on legs), portable (two runners, pallet jack) |
| Reach-in at ground level, crate-style | next / later | Reach-in is a portable coop without a person door. Crate-style is its own construction system (below) |
| Attached or detachable run | done | Freestanding beside the pop door's wall, so it comes apart from the coop: treated 4×4 posts, rails, cloth, metal or open top, buried apron or skirt, a people door (Run tab). Frame sizes are a placeholder rule (`RUN_FRAME`) |
| Width, length, wall height | done | |
| Floor height above grade, peak or high-wall height | part | Shown in the 3D view and the haul sizes, not yet as their own readouts |
| Front orientation | next | Needs a site plan to mean anything. Today "front" is a wall label |
| Shell sizes 2×3 through 8×16, and custom | done | "Shell" picker for coops. Coops go down to 2 ft each way; sheds stay at 4 ft minimum |
| Flock size, coop area, nest bays, roost length | done | Flock section |
| Run area | done | Warned under `RUN_SPACE` (10 sq ft a standard hen); "size it for the flock" |
| All-2×4 crate option, picket variant | later | A new construction system: skids, floor, walls, cladding, lid and run frame all from 2×4. Needs its own framing rules and sources |

### Base, framing and floor

| Item | Status | Notes |
|---|---|---|
| Skids on grade or gravel, blocks, piers, slab, legs | part | Coops: skids on gravel (walk-in), 4×4 runners (portable), legs (raised). Blocks, piers and slab exist for sheds but aren't offered on coops yet |
| Deck blocks, pads under legs | source | |
| Skid and leg stock, count, spacing, ground clearance | part | Stock and count are set. Leg detail is a placeholder rule |
| Floor framing: rim, joists, spacing, blocking | done | Engine sizes joists from span tables |
| Floor insulation | source | |
| Subfloor: plywood | done | |
| Wood boards, slab, floorless run | later | |
| Washable floor, liner, slide-out tray, bedding guard | next | Liner and bedding guard are panel parts. A slide-out tray needs runner details (source) |
| 2×4 or 2×6 studs, plates, corners, headers, rough openings | done | |
| 12, 16 or 24 in. stud spacing | next | Engine supports spacing; not yet in the inspector |
| Lean-to high wall: continuous or stacked | part | Continuous today |
| Sheathing, housewrap, foam, cavity insulation, interior panel, FRP | source | Each layer needs a product and its fastening |
| Gravel pad, slope, snow and wind inputs | part | Wind speed and exposure are in the spec. Snow load and slope are not |

### Roof and exterior

| Item | Status | Notes |
|---|---|---|
| Lean-to, gable, gambrel, saltbox | done | Gambrel trusses are placeholder rules |
| Flat roof, hip, A-frame | later | |
| Pitch, high side, gambrel break, overhangs | part | Eave and rake overhangs today, not per edge |
| Rafters, trusses, sheathing | done | |
| Purlins, steel roofing | part | Metal is a covering. Purlin framing is not modeled |
| Standing seam, low-slope membrane | source | |
| Underlayment, ice and water, drip edge, flashing, ridge cap, fascia, soffit, gutters | part | Fascia and trim are drawn. The rest needs products and lap rules |
| Hinged roof or access lid with stay, latch, seal | next / source | Geometry next. Hinge, stay and latch sizes need sources |
| Siding: T1-11, LP lap, board-and-batten | done | |
| Siding: steel, 2×4, boards, pickets, accent siding | next | |
| Separate colors for siding, roof and trim | done | |
| Separate colors for fascia, soffit, door and window | next | |
| Covered entry, porch, shelf | later | |

### Doors, hatches, windows, vents

| Item | Status | Notes |
|---|---|---|
| Prehung and barn doors | done | Single prehung, site-built barn door |
| Double, Dutch and sliding doors | next | |
| Cleanout hatch | done | Hinged panel |
| Hinged top, sliding tray, removable floor panel | next / source | |
| Interior egg access, exterior lift-up nest lid | done | |
| Exterior front egg hatch | next | |
| Pop door, manual | done | Drawn open. Hinged versus sliding is not chosen yet |
| Automatic pop door, power | done | Flock tab: by hand, pull cord or automatic. Hardware lines on the materials list; power is a note (batteries, solar or an outlet) |
| Pop-door ramp, straight and cleated | done | Removable for the trip. Ramp slope is a placeholder rule |
| Fold-up ramp, ramp landing inside the run | later | With the run |
| Windows (MIDCO sizes) | done | Hardware-cloth guard on coops |
| Window types: awning, hopper, casement | next | |
| Wall vents with hardware cloth | done | Checked against 1 sq ft per bird and roost height |
| Gable, soffit, ridge vents, louvers, closures | next | |

### Nests, roosts, accessories

| Item | Status | Notes |
|---|---|---|
| One nest bank: count, wall, height, inside or outside | done | |
| Several banks, bays per bank, offset, removable dividers | next | |
| Roost rows, bar stock, height, spacing | done | |
| Double-tier, ladder or wall-mounted roosts | next | |
| Droppings board | done | Inside nests that run into it are now an error |
| Slide-out tray, liner, bedding guards | next | |
| Feeder, waterer, grit, dust bath, shelves, lighting | next | Drawn as placed items with clearances. No framing |
| Insulation, wind panels, adjustable vents | source / later | |

### Run and predator protection

All later (coop part 2): run type and attachment, frame and bays, floor,
roof, gate, mesh gauge and fastening, apron or buried skirt, security
hardware. Mesh gauge, fastening spacing and apron depth need sources.

### Views and transport

| Item | Status | Notes |
|---|---|---|
| Finished, x-ray and framing views | done | |
| Interior view, open and closed positions, hide roof or walls | next | |
| Shell, installed and shipping sizes shown separately | done | Haul section |
| Trailer outline: deck length, fender clearance, deck height, load orientation | done | Typical 7×18 and 7×20 car haulers. All numbers can be edited |
| Entry clearance | owner | Which entry: ramps, a dovetail, or a gate? |
| The owner's trailer, towed by the 2017 F-150 SuperCrew 4×2 | owner | Needs the trailer's own measurements. The truck's tow rating comes from Ford's guide for that exact configuration |
| Weight status | source | Shown as "not estimated". Needs sourced weights for lumber, sheet goods and roofing |

## 2D plan set

All later (Phase 5, PDFs): footprint, base, floor framing, coop floor
plan, run plan, roof plan, four elevations, wall framing elevations,
section, details, schedules, transport drawing. The engine already
produces what these drawings need: members, openings, fittings, the
takeoff, and sizes on the road. Each drawing then needs to be laid out.
