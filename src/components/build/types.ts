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
  toteType: ToteType;
  orientation: "standard" | "sideways";
  unitType: UnitTypeOption;
  hasTotes: boolean;
  hasWheels: boolean;
  hasTop: boolean;
  indoor: boolean;
}
