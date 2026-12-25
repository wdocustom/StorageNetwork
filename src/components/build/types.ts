import type { CeilingSection, SlopedWall, SlopedWallForm } from "@/lib/sloped-ceiling";
import type { RaisedBedConfig } from "@/lib/raised-beds";
import type { SectionAddon, PaintColorId } from "@/types/viewModels";

export type ToteType = "HDX" | "GM";
export type UnitTypeOption = "standard" | "mini";
/** Per-unit options that can be added to a unit already on a saved quote. */
export type UnitOption = "top" | "wheels" | "totes";

/**
 * Unit configuration for multi-unit quotes on the build page.
 *
 * NOTE: This is intentionally distinct from the `UnitConfig` in
 * `@/components/design/configurator-types` — the build page carries
 * its own shape (id, presetName, presetGroup, slots, overheadGridPresetId).
 */
export interface UnitConfig {
  id: string;
  cols: number;
  rows: number;
  toteType: ToteType;
  unitType: UnitTypeOption;
  orientation?: "standard" | "sideways";
  hasTotes: boolean;
  hasWheels: boolean;
  hasTop: boolean;
  price?: number;
  totalW?: number;
  totalH?: number;
  depth?: number;
  slots?: number;
  presetName?: string;
  desc?: string;
  presetGroup?: string;
  shelvingConfigId?: string;
  overheadGridPresetId?: string;
  chairId?: string;
  chairFinish?: string;
  raisedBedConfig?: RaisedBedConfig;
  quantity?: number;
  addons?: SectionAddon[];
  paintFrameColor?: PaintColorId | null;
  paintDoorColor?: PaintColorId | null;
  paintSidePanelColor?: PaintColorId | null;
  indoorDelivery?: boolean;
  indoorDeliveryFee?: number;
  /** This rack stands on the one before it (@/lib/stacked-units) */
  onTop?: import("@/lib/stacked-units").OnTop;
  /**
   * Options added to this unit while editing a saved quote, with the price
   * each one added — so the installer can undo it exactly. Client-only.
   */
  addedOptions?: Partial<Record<UnitOption, number>>;
}

export interface BuildResultData {
  cols: number;
  rows: number;
  price: number;
  totalW: number;
  totalH: number;
  depth: number;
  slots: number;
  unitType: "standard" | "mini";
  orientation: "standard" | "sideways";
}

/** The rack being put together on the quote page */
export interface Rack {
  /** Pick the size, or give the wall and get the biggest that fits */
  mode: "size" | "wall";
  cols: number;
  rows: number;
  /** Inches, as typed */
  wallW: string;
  wallH: string;
  /** The wall under a sloped ceiling, as typed; null when it's flat */
  slope: SlopedWallForm | null;
  toteType: ToteType;
  orientation: "standard" | "sideways";
  unitType: UnitTypeOption;
  hasTotes: boolean;
  hasWheels: boolean;
  hasTop: boolean;
  indoor: boolean;
}

/** Racks that fit under a sloped ceiling, left to right, each one priced */
export interface SlopeFit {
  wall: SlopedWall;
  sections: CeilingSection[];
  units: UnitConfig[];
}
