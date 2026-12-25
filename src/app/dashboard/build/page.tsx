"use client";

import { levelsOn, parseOnTop, withoutLine, type OnTop } from "@/lib/stacked-units";
import { useCallback, useEffect, useRef, useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { getSessionUser, getSupabaseBrowserClient } from "@/lib/supabase-browser";
import { fitSlopedCeiling, calculateBuild, calculateCompoundBuild, calculateShelvingUnit, calculateOverheadStorageUnit, type CompoundBuildResult } from "@/app/actions/calculator";
import { BESTSELLER_PRESETS } from "@/lib/presets";
import { SHELVING_CONFIGS } from "@/lib/shelving";
import { OVERHEAD_GRID_PRESETS } from "@/lib/overhead-storage";
import { createQuote, checkDeliveryZip, type DeliveryAddress, type ReferralStatus } from "@/app/actions/createQuote";
import { captureCanvasBlob } from "@/utils/captureCanvas";
import { uploadBuildSnapshot } from "@/utils/uploadImage";
import { fetchLeadForEdit, updateQuote, fetchCustomerForNewQuote } from "@/app/actions/jobs";
import {
  getQuoteRequestForBuild,
  markQuoteRequestQuoted,
  type QuoteRequestItem,
} from "@/app/actions/quote-requests";
import { calculateDeliveryFee, getIndoorDeliveryConfig, type DeliveryFeeResult, type IndoorDeliveryConfig } from "@/app/actions/delivery-fee";
import { calculateRaisedBedPriceServer } from "@/app/actions/platform-defaults";
import { RAISED_BED_SIZES, getRaisedBedDescription, type RaisedBedConfig } from "@/lib/raised-beds";
import { checkMyProTrial } from "@/app/actions/pro-trial";
import { generateBuildManifestServer } from "@/app/actions/build-manifest";
import type { BuildManifest, QuoteUnit } from "@/lib/buildEngine.types";
import { type MaterialBreakdown, type MaterialPrices } from "@/utils/calculateMaterials";
import { calculateMaterialCostServer } from "@/app/actions/calculate-materials";
import { type MaterialInventory, normalizeInventory } from "@/utils/inventoryManager";
import type { MaterialPricingConfig } from "@/app/actions/material-pricing";
import { ArrowLeft, ArrowRight, Loader2, Plus } from "lucide-react";

import type { InstallerPricing } from "@/types/viewModels";
import { getBuildFeeBreakdown, getEstimatedSalesTax, type BuildFeeBreakdown } from "@/app/actions/fee-engine";
import { logActivityClient } from "@/lib/activity-client";

import DescribeJob, { type AiResultUnit } from "@/components/build/DescribeJob";
import OtherProducts, { type DrawerType } from "@/components/build/OtherProducts";
import BottomDrawer from "@/components/build/BottomDrawer";
import BestsellerDrawer from "@/components/build/BestsellerDrawer";
import OtherItemDrawer from "@/components/build/OtherItemDrawer";
import ShelvingDrawer from "@/components/build/ShelvingDrawer";
import OverheadDrawer from "@/components/build/OverheadDrawer";
import RaisedBedDrawer from "@/components/build/RaisedBedDrawer";
import ChairDrawer from "@/components/build/ChairDrawer";
import RackBuilder from "@/components/build/RackBuilder";
import QuoteItems, { quoteLines } from "@/components/build/QuoteItems";
import QuoteCustomer, { type QuoteCustomerFields, type ZipCheckStatus } from "@/components/build/QuoteCustomer";
import QuoteDone from "@/components/build/QuoteDone";
import YouKeep from "@/components/build/YouKeep";
import { slopedWallFromForm } from "@/lib/sloped-ceiling";
import type { BuildResultData, Rack, SlopeFit, UnitConfig as BuildUnitConfig, UnitOption } from "@/components/build/types";
import { isRackUnit, optionPriceDelta, slotsOf } from "@/components/build/unitOptions";
import BlueprintCanvas from "@/components/visualizer/BlueprintCanvas";
import Link from "next/link";
import PageHeader from "@/components/dashboard/PageHeader";
import { CurrencySymbol } from "@/components/currency/CurrencyContext";
import { isCompletePostalInput, isValidPostalCode } from "@/lib/geo/postal";


// ═══════════════════════════════════════════════════════════════════════════
// Quote: what they want, then who it's for.
//
//   build   the tote rack on the page with its live price, other products below
//   send    the items, the customer, the total, one button (?step=send)
//   done    the link, ready to text or copy
//
//   ?edit={leadId}     change a saved quote (after its deposit: add to it)
//   ?from={leadId}     another quote for an earlier customer
//   ?request={id}      answer a customer's quote request
// ═══════════════════════════════════════════════════════════════════════════

type ToteType = "HDX" | "GM";
type UnitTypeOption = "standard" | "mini";

const START_RACK: Rack = {
  mode: "size",
  cols: 4,
  rows: 2,
  wallW: "",
  wallH: "",
  slope: null,
  toteType: "HDX",
  orientation: "standard",
  unitType: "standard",
  hasTotes: true,
  hasWheels: true,
  hasTop: true,
  indoor: false,
};
const NO_CUSTOMER: QuoteCustomerFields = { name: "", email: "", phone: "", zip: "", code: "", line1: "", line2: "", city: "", state: "" };

const inches = (v: string) => {
  const n = parseFloat(v);
  return n > 0 ? n : 0;
};
/** Everything about a rack its price and size depend on */
const rackKey = (r: Rack) =>
  JSON.stringify([r.mode === "size" ? [r.cols, r.rows] : (r.slope ?? [inches(r.wallW), inches(r.wallH)]), r.mode, r.toteType, r.orientation, r.unitType, r.hasTotes, r.hasWheels, r.hasTop]);

/** Every measurement a sloped wall needs has been typed */
const slopeReady = (f: NonNullable<Rack["slope"]>) => [f.width, f.left, ...(f.shape === "front-back" ? [] : [f.right]), ...(f.shape === "peak" ? [f.peak] : [])].every((v) => v.trim() !== "");

// Use the shared UnitConfig type (kept in sync across build components)
type UnitConfig = BuildUnitConfig;

/** A different quote to work on is a fresh page */
export default function QuotePage() {
  const q = useSearchParams();
  return <Quote key={["edit", "from", "request"].map((k) => q.get(k) ?? "").join("|")} />;
}

function Quote() {
  const supabase = getSupabaseBrowserClient();
  const searchParams = useSearchParams();
  const pathname = usePathname();

  // Edit mode — when ?edit={leadId} is in the URL
  const [editingLeadId, setEditingLeadId] = useState<string | null>(null);
  const [editingCustomerName, setEditingCustomerName] = useState("");
  // Editing a quote whose deposit is already paid: changes can only add, and
  // the increase becomes an add-on with its own deposit.
  const [editingDepositPaid, setEditingDepositPaid] = useState(false);
  // Units loaded from a paid-deposit quote. They can be upgraded or swapped
  // for a bigger size (remove + add); the server refuses anything that would
  // lower the booked total (addItemsAfterDeposit).
  const [originalUnitIds, setOriginalUnitIds] = useState<Set<string>>(new Set());
  // `${unitId}:${option}` while an added option is being priced.
  // Repeat order: a NEW quote started from one of this customer's earlier
  // jobs (?from={leadId}). Customer details are prefilled; the quote is empty.
  const [repeatFromLeadId, setRepeatFromLeadId] = useState<string | null>(null);
  const [repeatCustomerName, setRepeatCustomerName] = useState("");
  // The customer's quote request this quote answers (?request={id}).
  const [quoteRequest, setQuoteRequest] = useState<QuoteRequestItem | null>(null);
  const [optionBusy, setOptionBusy] = useState<string | null>(null);

  // POS-style drawer coordination — only one open at a time
  const [activeDrawer, setActiveDrawer] = useState<DrawerType | null>(null);

  const [loading, setLoading] = useState(true);
  const [userId, setUserId] = useState<string | null>(null);
  const [businessName, setBusinessName] = useState("");
  const [installerFirstName, setInstallerFirstName] = useState("");
  const [installerPhone, setInstallerPhone] = useState("");

  // The rack being put together, and its price and size (result.key says
  // which version of the rack they're for)
  const [rack, setRack] = useState<Rack>(START_RACK);
  const [result, setResult] = useState<(BuildResultData & { key: string }) | null>(null);
  const [slopeFit, setSlopeFit] = useState<(SlopeFit & { key: string }) | null>(null);
  const [calcError, setCalcError] = useState("");
  const [added, setAdded] = useState("");

  // Multiple units for quotes
  const [units, setUnits] = useState<UnitConfig[]>([]);

  const [customer, setCustomer] = useState<QuoteCustomerFields>(NO_CUSTOMER);
  const patchCustomer = useCallback((f: Partial<QuoteCustomerFields>) => setCustomer((c) => ({ ...c, ...f })), []);
  const deliveryZip = customer.zip;
  const [quoteSending, setQuoteSending] = useState(false);
  const [quoteSent, setQuoteSent] = useState(false);
  // createQuote found this exact quote already sent in the last 24h
  const [quoteAlreadySent, setQuoteAlreadySent] = useState(false);
  const [quoteError, setQuoteError] = useState("");
  const [quoteLeadId, setQuoteLeadId] = useState<string | null>(null);

  // Referral / handoff state (real-time ZIP check)
  const [zipCheckStatus, setZipCheckStatus] = useState<ZipCheckStatus>("idle");
  const [zipCoveringName, setZipCoveringName] = useState("");
  const [quoteReferralStatus, setQuoteReferralStatus] = useState<ReferralStatus>("none");
  const [quoteCoveringName, setQuoteCoveringName] = useState("");
  const zipCheckRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Delivery fee state (calculated when ZIP is entered)
  const [deliveryFeeResult, setDeliveryFeeResult] = useState<DeliveryFeeResult | null>(null);
  const [estimatedTax, setEstimatedTax] = useState<{ amount: number; rate: number; stateCode: string } | null>(null);

  // Indoor delivery fee config (fetched from installer profile)
  const [indoorDeliveryConfig, setIndoorDeliveryConfig] = useState<IndoorDeliveryConfig | null>(null);

  // Installer pricing from profile
  const [installerPricing, setInstallerPricing] = useState<InstallerPricing | undefined>();

  // Smart inventory (offcuts, screws, plywood strips)
  const [installerInventory, setInstallerInventory] = useState<MaterialInventory | null>(null);

  // Bestseller preset state
  const [selectedPreset, setSelectedPreset] = useState<string>("");
  const [presetHasTotes, setPresetHasTotes] = useState(true);
  const [presetLoading, setPresetLoading] = useState(false);
  const [presetResult, setPresetResult] = useState<CompoundBuildResult | null>(null);
  const [presetAdded, setPresetAdded] = useState(false);

  // From "Type it out"
  async function handleAddDescribed(unitsToAdd: AiResultUnit[]) {
    if (!unitsToAdd || unitsToAdd.length === 0) return;
    for (const unit of unitsToAdd) {
      const hasCustomPrice = typeof unit.customPrice === "number" && unit.customPrice > 0;

      // Overhead ceiling storage unit
      if (unit.overheadGridPresetId) {
        const preset = OVERHEAD_GRID_PRESETS.find((p) => p.id === unit.overheadGridPresetId);
        if (preset) {
          const toteType = (unit.toteColor === "clear" ? "HDX" : "HDX") as "HDX" | "GM";
          const overheadResult = await calculateOverheadStorageUnit({
            config: { gridPresetId: preset.id, toteType, hasTotes: unit.hasTotes },
            installerPricing: installerPricing || undefined,
          });
          if (overheadResult.success && overheadResult.result) {
            const finalPrice = hasCustomPrice ? unit.customPrice! : overheadResult.result.price;
            setUnits((prev) => [...prev, {
              id: `ai-overhead-${Date.now()}-${Math.random()}`,
              cols: preset.slotsWide, rows: preset.slotsDeep,
              toteType, unitType: "standard",
              hasTotes: unit.hasTotes, hasWheels: false, hasTop: false,
              price: finalPrice, totalW: 0, totalH: 0, depth: 0,
              slots: preset.toteCount,
              desc: `Overhead Ceiling Storage: ${preset.label} (${preset.toteCount} totes)`,
              overheadGridPresetId: preset.id,
            }]);
          }
        }
        continue;
      }

      // Raised bed planter — calculate price server-side
      if (unit.raisedBedConfig?.sizeId) {
        const rbConfig: RaisedBedConfig = {
          sizeId: unit.raisedBedConfig.sizeId,
          finish: unit.raisedBedConfig.finish as RaisedBedConfig["finish"],
          hasLiner: unit.raisedBedConfig.hasLiner,
          depthIncrease: unit.raisedBedConfig.depthIncrease,
          bottomShelf: unit.raisedBedConfig.bottomShelf,
          pestCover: unit.raisedBedConfig.pestCover as RaisedBedConfig["pestCover"],
          postHeight: unit.raisedBedConfig.postHeight,
          hasHook: unit.raisedBedConfig.hasHook,
          highWindWeighted: unit.raisedBedConfig.highWindWeighted,
        };
        const result = await calculateRaisedBedPriceServer({ ...rbConfig, installerPricing });
        const qty = unit.raisedBedConfig.quantity || 1;
        const calculatedPrice = result.total * qty;
        // If server returns $0 (invalid config), fall back to customPrice
        if (calculatedPrice === 0 && hasCustomPrice) {
          setUnits((prev) => [...prev, {
            id: `ai-custom-${Date.now()}-${Math.random()}`,
            cols: 0, rows: 0, toteType: "HDX", unitType: "standard",
            hasTotes: false, hasWheels: false, hasTop: false,
            price: unit.customPrice!, totalW: 0, totalH: 0, depth: 0,
            desc: unit.description,
          }]);
          continue;
        }
        const desc = getRaisedBedDescription(rbConfig);
        const bed = RAISED_BED_SIZES.find((s) => s.id === rbConfig.sizeId);
        setUnits((prev) => [...prev, {
          id: `ai-rb-${Date.now()}-${Math.random()}`,
          cols: 0, rows: 0, toteType: "HDX", unitType: "standard",
          hasTotes: false, hasWheels: false, hasTop: false,
          price: calculatedPrice,
          totalW: bed?.widthIn ?? 0, totalH: bed?.heightIn ?? 0, depth: bed?.lengthIn ?? 0,
          desc: qty > 1 ? `${desc} (×${qty})` : desc,
          raisedBedConfig: rbConfig,
          quantity: qty,
        }]);
        continue;
      }

      // Pure custom line item (no cols/rows, just description + price)
      if (unit.cols === 0 && unit.rows === 0 && !unit.presetId && hasCustomPrice) {
        setUnits((prev) => [...prev, {
          id: `ai-custom-${Date.now()}-${Math.random()}`,
          cols: 0, rows: 0, toteType: "HDX", unitType: "standard",
          hasTotes: false, hasWheels: false, hasTop: false,
          price: unit.customPrice!, totalW: 0, totalH: 0, depth: 0,
          desc: unit.description,
        }]);
        continue;
      }

      // Preset units
      if (unit.presetId) {
        const preset = BESTSELLER_PRESETS.find((p) => p.id === unit.presetId);
        const effectiveHasTotes = preset?.totesDisabled ? false : unit.hasTotes;
        const result = await calculateCompoundBuild({
          presetId: unit.presetId,
          hasTotes: effectiveHasTotes,
          installerPricing: installerPricing || undefined,
        });
        if ("totalPrice" in result && preset) {
          const groupId = `ai-preset-${Date.now()}`;
          const totalSlots = result.subUnits.reduce((s, u) => s + u.cols * u.rows, 0);
          // Use customPrice if specified, otherwise use calculated price
          const finalTotalPrice = hasCustomPrice ? unit.customPrice! : result.totalPrice;
          result.subUnits.forEach((su, idx) => {
            const subSlots = su.cols * su.rows;
            const subPrice = totalSlots > 0 ? Math.round((finalTotalPrice * subSlots) / totalSlots) : 0;
            setUnits((prev) => [...prev, {
              id: `ai-${Date.now()}-${idx}`,
              cols: su.cols, rows: su.rows,
              toteType: "HDX", unitType: "standard",
              hasTotes: effectiveHasTotes,
              hasWheels: preset.units[idx]?.hasWheels ?? false,
              hasTop: preset.units[idx]?.hasTop ?? false,
              price: subPrice,
              totalW: su.totalW, totalH: su.totalH, depth: 30,
              slots: subSlots, presetName: preset.name, presetGroup: groupId,
              desc: `${preset.name} (${su.cols}×${su.rows})`,
            }]);
          });
        }
      } else {
        // Standard unit — calculate with real calculator, then optionally override price
        const result = await calculateBuild({
          cols: unit.cols, rows: unit.rows,
          toteModel: "HDX", toteColor: unit.toteColor as "black" | "clear",
          unitType: "standard", orientation: "standard",
          addOns: { totes: unit.hasTotes, wheels: unit.hasWheels, top: unit.hasTop },
          mode: "manual", installerPricing: installerPricing || undefined,
        });
        if ("price" in result) {
          setUnits((prev) => [...prev, {
            id: `ai-${Date.now()}-${Math.random()}`,
            cols: result.cols, rows: result.rows,
            toteType: "HDX", unitType: "standard",
            hasTotes: unit.hasTotes, hasWheels: unit.hasWheels, hasTop: unit.hasTop,
            price: hasCustomPrice ? unit.customPrice! : result.price,
            totalW: result.dimensions.totalW, totalH: result.dimensions.totalH,
            depth: result.dimensions.depth, slots: result.config.slots,
            desc: unit.description,
            ...(unit.indoorDelivery && indoorDeliveryConfig?.enabled ? { indoorDelivery: true, indoorDeliveryFee: indoorDeliveryConfig.fee } : {}),
          }]);
        }
      }
    }
  }

  // Open Shelving state
  const [selectedShelving, setSelectedShelving] = useState<string>("");
  const [shelvingPrice, setShelvingPrice] = useState<number | null>(null);
  const [shelvingLoading, setShelvingLoading] = useState(false);
  const [shelvingAdded, setShelvingAdded] = useState(false);

  // Overhead Ceiling Storage state
  const [overheadPresetId, setOverheadPresetId] = useState<string>("");
  const [overheadToteType, setOverheadToteType] = useState<ToteType>("HDX");
  const [overheadHasTotes, setOverheadHasTotes] = useState(true);
  const [overheadPrice, setOverheadPrice] = useState<number | null>(null);
  const [overheadLoading, setOverheadLoading] = useState(false);
  const [overheadAdded, setOverheadAdded] = useState(false);

  // Custom material pricing (loaded from DB material_pricing_config)
  const [materialPrices, setMaterialPrices] = useState<MaterialPrices>({});

  // Soft lock: trial expired but active jobs remain — block new quotes
  const [softLocked, setSoftLocked] = useState(false);
  // Job cap: 3 trial jobs reached but trial time remains — block new quotes with softer message
  const [jobCapReached, setJobCapReached] = useState(false);

  // Check if user is PRO
  const fetchProfile = useCallback(async () => {
    const user = await getSessionUser(supabase);
    if (!user) {
      setLoading(false);
      return;
    }

    setUserId(user.id);

    // Check trial status — block /build during soft lock or job cap
    // (run alongside the profile read rather than before it)
    const [trialStatus, { data }] = await Promise.all([
      checkMyProTrial(),
      supabase
        .from("profiles")
        .select("is_pro, subscription_tier, business_name, first_name, phone, pricing_config, material_inventory, material_pricing_config")
        .eq("id", user.id)
        .single(),
    ]);
    if (trialStatus?.softLocked) {
      setSoftLocked(true);
      setLoading(false);
      return;
    }
    if (trialStatus?.jobCapReached && trialStatus.onTrial) {
      setJobCapReached(true);
      setLoading(false);
      return;
    }

    if (data) {
      setBusinessName(data.business_name || data.first_name || "Your Business");
      if (data.first_name) setInstallerFirstName(data.first_name);
      if (data.phone) setInstallerPhone(data.phone);
      if (data.pricing_config) {
        setInstallerPricing(data.pricing_config as InstallerPricing);
      }
      if (data.material_inventory) {
        setInstallerInventory(normalizeInventory(data.material_inventory));
      }
      // Load material pricing from DB (material_pricing_config)
      if (data.material_pricing_config) {
        const mpc = data.material_pricing_config as MaterialPricingConfig;
        const p: Record<string, number> = {};
        if (mpc.lumber_2x4_8ft !== undefined) p.lumber_2x4_8ft = mpc.lumber_2x4_8ft;
        if (mpc.plywood_sheet !== undefined) p.plywood_sheet = mpc.plywood_sheet;
        if (mpc.tote !== undefined) p.tote = mpc.tote;
        if (mpc.wheels_4pk !== undefined) p.wheels_4pk = mpc.wheels_4pk;
        // Normalize custom screw packages to equivalent default-box-size price
        if (mpc.screw_1in) p.screw_1in_90ct = mpc.screw_1in.price / mpc.screw_1in.count * 90;
        if (mpc.screw_1_5_8in) p.screw_1_5_8in_158ct = mpc.screw_1_5_8in.price / mpc.screw_1_5_8in.count * 158;
        if (mpc.screw_3in) p.screw_3in_137ct = mpc.screw_3in.price / mpc.screw_3in.count * 137;
        setMaterialPrices(p as MaterialPrices);
      }
    }

    // Fetch indoor delivery config
    getIndoorDeliveryConfig(user.id).then(setIndoorDeliveryConfig);

    setLoading(false);
  }, [supabase]);

  useEffect(() => {
    fetchProfile();
  }, [fetchProfile]);

  // ── Edit mode: load existing quote from ?edit={leadId} ────────────────
  useEffect(() => {
    const editId = searchParams.get("edit");
    if (!editId || !userId || editingLeadId) return;

    (async () => {
      const result = await fetchLeadForEdit(editId);
      if (!result.success || !result.lead) {
        console.error("[EditMode]", result.error);
        return;
      }

      const lead = result.lead;
      setEditingLeadId(lead.id);
      setEditingCustomerName(lead.customer_name);
      setEditingDepositPaid(!!lead.deposit_paid);

      setCustomer({
        name: lead.customer_name,
        email: lead.customer_email || "",
        phone: lead.customer_phone || "",
        zip: lead.delivery_address_zip || "",
        code: lead.discount_code || "",
        line1: lead.delivery_address_line1 || "",
        line2: lead.delivery_address_line2 || "",
        city: lead.delivery_address_city || "",
        state: lead.delivery_address_state || "",
      });

      // Reconstruct UnitConfig[] from saved QuoteUnit[]
      const loadedUnits: UnitConfig[] = (lead.quote_data || []).map((q: any, i: number) => ({
        id: `edit-${i}-${Date.now()}`,
        cols: q.cols || 0,
        rows: q.rows || 0,
        toteType: (q.toteType || "HDX") as ToteType,
        unitType: (q.unitType || "standard") as UnitTypeOption,
        orientation: q.orientation || "standard",
        hasTotes: q.hasTotes ?? false,
        hasWheels: q.hasWheels ?? false,
        hasTop: q.hasTop ?? false,
        price: q.price || 0,
        totalW: q.totalW || 0,
        totalH: q.totalH || 0,
        depth: q.depth || 0,
        desc: q.desc || `${q.cols}×${q.rows}`,
        shelvingConfigId: q.shelvingConfigId,
        overheadGridPresetId: q.overheadGridPresetId,
        addons: q.addons,
        paintFrameColor: q.paintFrameColor,
        paintDoorColor: q.paintDoorColor,
        paintSidePanelColor: q.paintSidePanelColor,
        indoorDelivery: q.indoorDelivery,
        indoorDeliveryFee: q.indoorDeliveryFee,
        onTop: parseOnTop(q.onTop),
        slots: slotsOf(q),
      }));
      setUnits(loadedUnits);
      if (lead.deposit_paid) setOriginalUnitIds(new Set(loadedUnits.map((u) => u.id)));
    })();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId, searchParams]);

  // ── Repeat order: prefill a new quote from ?from={leadId} ─────────────
  // Also handles ?request={id} — a returning customer's quote request. The
  // earlier job supplies the delivery address; the request's contact details
  // win, since the customer just confirmed them on the request page.
  useEffect(() => {
    const fromId = searchParams.get("from");
    const reqId = searchParams.get("request");
    if ((!fromId && !reqId) || !userId || repeatFromLeadId || quoteRequest || searchParams.get("edit")) return;

    (async () => {
      const [customerRes, requestRes] = await Promise.all([
        fromId ? fetchCustomerForNewQuote(fromId) : Promise.resolve(null),
        reqId ? getQuoteRequestForBuild(reqId) : Promise.resolve(null),
      ]);

      const c = customerRes?.success ? customerRes.customer : undefined;
      const r = requestRes?.success ? requestRes.request : undefined;
      if (customerRes && !c) console.error("[RepeatOrder]", customerRes.error);
      if (requestRes && !r) console.error("[QuoteRequest]", requestRes.error);
      if (!c && !r) return;

      if (c) {
        setRepeatFromLeadId(c.sourceLeadId);
      }
      if (r) setQuoteRequest(r);

      const name = r?.customerName || c?.customer_name || "";
      setRepeatCustomerName(name);
      // Setting the ZIP runs the service-area check and delivery fee
      setCustomer({
        ...NO_CUSTOMER,
        name,
        email: r?.customerEmail || c?.customer_email || "",
        phone: r?.customerPhone || c?.customer_phone || "",
        zip: c?.delivery_address_zip || "",
        ...(c?.delivery_address_line1 ? { line1: c.delivery_address_line1, line2: c.delivery_address_line2 || "", city: c.delivery_address_city || "", state: c.delivery_address_state || "" } : {}),
      });
    })();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId, searchParams]);

  // ── Bestseller preset calculation ──────────────────────────────────────
  const fetchPresetBuild = useCallback(async (presetId: string, withTotes: boolean) => {
    if (!presetId) { setPresetResult(null); return; }
    setPresetLoading(true);
    try {
      const res = await calculateCompoundBuild({
        presetId,
        hasTotes: withTotes,
        installerPricing,
      });
      if (res.success) setPresetResult(res);
      else setPresetResult(null);
    } catch {
      setPresetResult(null);
    } finally {
      setPresetLoading(false);
    }
  }, [installerPricing]);

  // Re-fetch when preset or totes toggle changes
  useEffect(() => {
    if (selectedPreset) fetchPresetBuild(selectedPreset, presetHasTotes);
    else setPresetResult(null);
  }, [selectedPreset, presetHasTotes, fetchPresetBuild]);

  // Real-time delivery ZIP check — debounced, fires when ZIP field changes.
  // Shows referral/waitlist status inline so the installer has immediate feedback.
  // Also calculates delivery fee based on distance tiers.
  useEffect(() => {
    if (zipCheckRef.current) clearTimeout(zipCheckRef.current);
    setZipCheckStatus("idle");
    setZipCoveringName("");
    setDeliveryFeeResult(null);

    const zip = deliveryZip.trim();
    if (!userId || !zip || !isCompletePostalInput(zip)) return;

    setZipCheckStatus("checking");
    zipCheckRef.current = setTimeout(async () => {
      try {
        const [areaResult, feeResult] = await Promise.all([
          checkDeliveryZip(userId, zip),
          calculateDeliveryFee(userId, zip),
        ]);

        // Set delivery fee result (even if $0 — shows distance info)
        if (feeResult.applicable) {
          setDeliveryFeeResult(feeResult);
        }

        if (areaResult.in_area) {
          setZipCheckStatus("in_area");
        } else if (areaResult.waitlist) {
          setZipCheckStatus("waitlist");
        } else {
          setZipCheckStatus("referral");
          setZipCoveringName(areaResult.covering_installer_name || "a local installer");
        }
      } catch {
        setZipCheckStatus("idle");
      }
    }, 600);

    return () => {
      if (zipCheckRef.current) clearTimeout(zipCheckRef.current);
    };
  }, [deliveryZip, userId]);

  // Add a bestseller preset to the quote builder — expands compound presets
  // into individual sub-units so cut plans generate correctly for each frame.
  function handleAddPreset() {
    if (!presetResult) return;
    const preset = BESTSELLER_PRESETS.find((p) => p.id === presetResult.presetId);
    if (!preset) return;

    const groupId = `preset-${Date.now()}`;
    const totalSlots = presetResult.subUnits.reduce((s, u) => s + u.slots, 0);

    // Distribute total price across sub-units proportionally by slot count
    // so each QuoteUnit carries its fair share (cut plans use per-unit data).
    let priceRemaining = presetResult.totalPrice;
    const newUnits: UnitConfig[] = presetResult.subUnits.map((su, i) => {
      const isLast = i === presetResult.subUnits.length - 1;
      const proportion = su.slots / totalSlots;
      const unitPrice = isLast
        ? priceRemaining  // last unit gets remainder to avoid rounding drift
        : Math.round(presetResult.totalPrice * proportion);
      if (!isLast) priceRemaining -= unitPrice;

      return {
        id: `unit-${Date.now()}-${i}`,
        cols: su.cols,
        rows: su.rows,
        toteType: preset.toteModel as ToteType,
        unitType: "standard" as UnitTypeOption,
        hasTotes: preset.totesDisabled ? false : presetHasTotes,
        hasWheels: preset.units[i].hasWheels,
        hasTop: preset.units[i].hasTop,
        price: unitPrice,
        totalW: su.totalW,
        totalH: su.totalH,
        depth: su.depth,
        slots: su.slots,
        presetName: preset.name,
        presetGroup: groupId,
        desc: `${preset.name} — ${su.cols}×${su.rows}`,
      };
    });

    setUnits((prev) => [...prev, ...newUnits]);

    // Visual feedback — briefly show "Added" then close drawer
    setPresetAdded(true);
    setTimeout(() => {
      setPresetAdded(false);
      setActiveDrawer(null);
    }, 900);
  }

  // ── Open Shelving calculation ──────────────────────────────────────────
  useEffect(() => {
    if (!selectedShelving) { setShelvingPrice(null); return; }
    setShelvingLoading(true);
    calculateShelvingUnit({ configId: selectedShelving, installerPricing })
      .then((res) => { if (res.success) setShelvingPrice(res.price); else setShelvingPrice(null); })
      .finally(() => setShelvingLoading(false));
  }, [selectedShelving, installerPricing]);

  // ── Overhead Ceiling Storage calculation ──────────────────────────────
  useEffect(() => {
    if (!overheadPresetId) { setOverheadPrice(null); return; }
    setOverheadLoading(true);
    calculateOverheadStorageUnit({
      config: { gridPresetId: overheadPresetId, toteType: overheadToteType, hasTotes: overheadHasTotes },
      installerPricing,
    })
      .then((res) => { if (res.success) setOverheadPrice(res.result.price); else setOverheadPrice(null); })
      .finally(() => setOverheadLoading(false));
  }, [overheadPresetId, overheadToteType, overheadHasTotes, installerPricing]);

  function handleAddOverhead() {
    if (!overheadPresetId || overheadPrice == null) return;
    const preset = OVERHEAD_GRID_PRESETS.find((p) => p.id === overheadPresetId);
    if (!preset) return;
    const newUnit: UnitConfig = {
      id: `overhead-${Date.now()}`,
      cols: preset.slotsWide,
      rows: preset.slotsDeep,
      toteType: overheadToteType,
      unitType: "standard",
      hasTotes: overheadHasTotes,
      hasWheels: false,
      hasTop: false,
      price: overheadPrice,
      totalW: 0,
      totalH: 0,
      depth: 0,
      slots: preset.toteCount,
      desc: `Overhead Ceiling Storage: ${preset.label} (${preset.toteCount} totes)`,
      overheadGridPresetId: preset.id,
    };
    setUnits((prev) => [...prev, newUnit]);
    setOverheadAdded(true);
    setTimeout(() => {
      setOverheadAdded(false);
      setActiveDrawer(null);
    }, 900);
  }

  function handleAddShelving() {
    if (!selectedShelving || shelvingPrice == null) return;
    const cfg = SHELVING_CONFIGS.find((c) => c.id === selectedShelving);
    if (!cfg) return;
    const heightLabel = cfg.height === "tall" ? "Tall" : "Short";
    const newUnit: UnitConfig = {
      id: `shelving-${Date.now()}`,
      cols: 0,
      rows: 0,
      toteType: "HDX",
      unitType: "standard",
      hasTotes: false,
      hasWheels: false,
      hasTop: true,
      price: shelvingPrice,
      totalW: cfg.widthIn,
      totalH: cfg.frameH,
      depth: cfg.depth,
      slots: 0,
      desc: `Open Shelving: ${cfg.widthFt}' × ${heightLabel} (${cfg.shelves} ${cfg.shelves === 1 ? "shelf" : "shelves"})`,
      shelvingConfigId: cfg.id,
    };
    setUnits((prev) => [...prev, newUnit]);
    setShelvingAdded(true);
    setTimeout(() => {
      setShelvingAdded(false);
      setActiveDrawer(null);
    }, 900);
  }

  function handleAddRaisedBed(config: RaisedBedConfig, price: number, desc: string) {
    const bed = RAISED_BED_SIZES.find((s) => s.id === config.sizeId);
    const newUnit: UnitConfig = {
      id: `raised-bed-${Date.now()}`,
      cols: 0,
      rows: 0,
      toteType: "HDX",
      unitType: "standard",
      hasTotes: false,
      hasWheels: false,
      hasTop: false,
      price,
      totalW: bed?.widthIn ?? 0,
      totalH: bed?.heightIn ?? 0,
      depth: bed?.lengthIn ?? 0,
      slots: 0,
      desc,
      raisedBedConfig: config,
    };
    setUnits((prev) => [...prev, newUnit]);
    setActiveDrawer(null);
  }

  function handleAddChair(quantity: number, price: number, desc: string, finish?: string) {
    const newUnit: UnitConfig = {
      id: `chair-${Date.now()}`,
      cols: 0,
      rows: 0,
      toteType: "HDX",
      unitType: "standard",
      hasTotes: false,
      hasWheels: false,
      hasTop: false,
      price,
      totalW: 0,
      totalH: 0,
      depth: 0,
      slots: 0,
      desc,
      chairId: "adirondack",
      chairFinish: finish || "natural",
      quantity,
    };
    setUnits((prev) => [...prev, newUnit]);
    setActiveDrawer(null);
  }

  function handleAddOther(name: string, price: number) {
    setUnits((prev) => [
      ...prev,
      { id: `other-${Date.now()}`, cols: 0, rows: 0, toteType: "HDX", unitType: "standard", hasTotes: false, hasWheels: false, hasTop: false, price, totalW: 0, totalH: 0, depth: 0, desc: name },
    ]);
    setActiveDrawer(null);
  }

  /** The racks that fit under a sloped ceiling, priced and ready for the quote */
  async function fitSlope(form: NonNullable<Rack["slope"]>): Promise<SlopeFit | { error: string }> {
    const wall = slopedWallFromForm(form);
    const { toteType, unitType, hasTotes, hasWheels } = rack;
    const top = unitType === "mini" || rack.hasTop;
    const orientation = unitType === "standard" ? rack.orientation : "standard";
    const fit = await fitSlopedCeiling({ wall, toteModel: toteType, unitType, orientation, hasWheels, hasTop: top, use2x4Rails: installerPricing?.use_2x4_rails === true });
    if (!fit.success) return { error: fit.error };
    // Levels stacked under a peak are racks of their own, without wheels or a top
    const racks = fit.sections.flatMap((s): { cols: number; rows: number; onTop?: OnTop }[] => [s, ...(s.stack ?? []).map((l) => ({ cols: l.cols, rows: l.rows, onTop: { col: l.offset, addsIn: l.heightIn } }))]);
    const priced = await Promise.all(
      racks.map((s) =>
        calculateBuild({
          cols: s.cols,
          rows: s.rows,
          toteModel: toteType,
          unitType,
          orientation,
          addOns: { totes: hasTotes, wheels: hasWheels && !s.onTop, top: top && !s.onTop },
          mode: "manual",
          installerPricing,
        }),
      ),
    );
    const id = Date.now();
    const fitted: UnitConfig[] = [];
    for (const [i, res] of priced.entries()) {
      if (!res.success) return { error: res.error };
      const { onTop } = racks[i];
      fitted.push({
        id: `unit-${id}-${i}`,
        cols: res.cols,
        rows: res.rows,
        toteType,
        unitType: res.config.unitType,
        orientation: res.config.orientation,
        hasTotes,
        hasWheels: hasWheels && !onTop,
        hasTop: unitType === "mini" || (top && !onTop),
        price: res.price,
        totalW: res.dimensions.totalW,
        totalH: res.dimensions.totalH,
        depth: res.dimensions.depth,
        slots: res.config.slots,
        ...(onTop ? { onTop, desc: `${res.cols} Wide × ${res.rows} High (stacked on the rack before it)` } : {}),
      });
    }
    return { wall, sections: fit.sections, units: fitted };
  }

  // ── The rack's price and size, as they change it ───────────────────────
  const key = rackKey(rack);
  useEffect(() => {
    if (loading) return;
    const wall = rack.mode === "wall";
    const slope = wall ? rack.slope : null;
    setCalcError("");
    if (!slope) setSlopeFit(null);
    if (slope) {
      setResult(null);
      if (!slopeReady(slope)) return setSlopeFit(null);
    } else if (wall && !(inches(rack.wallW) && inches(rack.wallH))) {
      setResult(null);
      return;
    }
    let stale = false;
    const timer = setTimeout(
      async () => {
        try {
          if (slope) {
            const fit = await fitSlope(slope);
            if (stale) return;
            if ("error" in fit) {
              setSlopeFit(null);
              setCalcError(fit.error);
            } else setSlopeFit({ ...fit, key });
            return;
          }
          const res = await calculateBuild({
            ...(wall ? { wallWidth: inches(rack.wallW), wallHeight: inches(rack.wallH) } : { cols: rack.cols, rows: rack.rows }),
            toteModel: rack.toteType,
            unitType: rack.unitType,
            orientation: rack.unitType === "standard" ? rack.orientation : "standard",
            addOns: { totes: rack.hasTotes, wheels: rack.hasWheels, top: rack.unitType === "mini" || rack.hasTop },
            mode: wall ? "wallFit" : "manual",
            installerPricing,
          });
          if (stale) return;
          if (!res.success) {
            setResult(null);
            setCalcError("error" in res ? res.error : "That size couldn't be priced.");
            return;
          }
          setResult({
            key,
            cols: res.cols,
            rows: res.rows,
            price: res.price,
            totalW: res.dimensions.totalW,
            totalH: res.dimensions.totalH,
            depth: res.dimensions.depth,
            slots: res.config.slots,
            unitType: res.config.unitType,
            orientation: res.config.orientation,
          });
        } catch {
          if (stale) return;
          setResult(null);
          setSlopeFit(null);
          setCalcError("Couldn't get the price. Check your connection and change the size to try again.");
        }
      },
      wall ? 500 : 200,
    );
    return () => {
      stale = true;
      clearTimeout(timer);
    };
    // `key` is the rack
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, loading, installerPricing]);

  function handleAddRack() {
    if (slopeFit) {
      if (slopeFit.key !== key) return;
      // One wall, one trip inside: the indoor fee goes on the first rack only
      const indoor = rack.indoor && indoorDeliveryConfig?.enabled ? { indoorDelivery: true, indoorDeliveryFee: indoorDeliveryConfig.fee } : {};
      const id = Date.now();
      setUnits((prev) => [...prev, ...slopeFit.units.map((u, i) => ({ ...u, id: `unit-${id}-${i}`, ...(i === 0 ? indoor : {}) }))]);
      setRack((r) => ({ ...r, indoor: false }));
      return;
    }
    if (!result || result.key !== key) return;
    setUnits((prev) => [
      ...prev,
      {
        id: `unit-${Date.now()}`,
        cols: result.cols,
        rows: result.rows,
        toteType: rack.toteType,
        unitType: rack.unitType,
        orientation: result.orientation,
        hasTotes: rack.hasTotes,
        hasWheels: rack.hasWheels,
        hasTop: rack.unitType === "mini" || rack.hasTop,
        price: result.price,
        totalW: result.totalW,
        totalH: result.totalH,
        depth: result.depth,
        slots: result.slots,
        ...(rack.indoor && indoorDeliveryConfig?.enabled ? { indoorDelivery: true, indoorDeliveryFee: indoorDeliveryConfig.fee } : {}),
      },
    ]);
    setRack((r) => ({ ...r, indoor: false }));
  }

  // Remove unit from list — if it's part of a preset group, remove all sub-units
  function handleRemoveUnit(unitId: string) {
    setUnits((prev) => {
      const target = prev.find((u) => u.id === unitId);
      if (target?.presetGroup) {
        return prev.filter((u) => u.presetGroup !== target.presetGroup);
      }
      // Levels stacked on a rack go with it
      return withoutLine(prev, prev.findIndex((u) => u.id === unitId));
    });
  }

  // ── Add a top / wheels / totes to a unit already on a saved quote ──────
  // Prices ONLY the option: runs the calculator for the unit with and
  // without it and adds the difference to the unit's existing price, so a
  // custom or discounted unit price is kept as-is. Used when a customer
  // decides on a top or wheels at the last second (see addItemsAfterDeposit).
  async function handleAddUnitOption(unitId: string, option: UnitOption) {
    const u = units.find((x) => x.id === unitId);
    if (!u || u.cols <= 0 || u.rows <= 0) return;
    setOptionBusy(`${unitId}:${option}`);
    setQuoteError("");
    try {
      const base = {
        cols: u.cols,
        rows: u.rows,
        toteModel: u.toteType,
        unitType: u.unitType,
        orientation: u.orientation ?? ("standard" as const),
        mode: "manual" as const,
        installerPricing: installerPricing || undefined,
      };
      const addOns = { totes: u.hasTotes, wheels: u.hasWheels, top: u.hasTop };
      const [without, withOption] = await Promise.all([
        calculateBuild({ ...base, addOns }),
        calculateBuild({ ...base, addOns: { ...addOns, [option]: true } }),
      ]);
      if (!("price" in without) || !("price" in withOption)) {
        setQuoteError(`Couldn't price ${option} for this unit.`);
        return;
      }
      const delta = optionPriceDelta(option, without.price, withOption.price, u);
      if (delta <= 0) return;

      const flag = option === "top" ? "hasTop" : option === "wheels" ? "hasWheels" : "hasTotes";
      setUnits((prev) =>
        prev.map((p) =>
          p.id === unitId
            ? {
                ...p,
                [flag]: true,
                price: Math.round(((p.price || 0) + delta) * 100) / 100,
                addedOptions: { ...p.addedOptions, [option]: delta },
              }
            : p
        )
      );
    } finally {
      setOptionBusy(null);
    }
  }

  /** Totes go in every level stacked on a rack; wheels and a top only on the rack itself */
  const optionTargets = (id: string, option: UnitOption) => [id, ...(option === "totes" ? levelsOn(units, units.findIndex((u) => u.id === id)).map((u) => u.id) : [])];

  function handleUndoUnitOption(unitId: string, option: UnitOption) {
    const flag = option === "top" ? "hasTop" : option === "wheels" ? "hasWheels" : "hasTotes";
    setUnits((prev) =>
      prev.map((p) => {
        const delta = p.addedOptions?.[option];
        if (p.id !== unitId || delta === undefined) return p;
        const rest = { ...p.addedOptions };
        delete rest[option];
        return {
          ...p,
          [flag]: false,
          price: Math.round(((p.price || 0) - delta) * 100) / 100,
          addedOptions: rest,
        };
      })
    );
  }

  // Items and indoor delivery
  const grandTotal = units.reduce((sum, u) => sum + (u.price || 0) + (u.indoorDelivery && u.indoorDeliveryFee ? u.indoorDeliveryFee : 0), 0);

  // ── Estimated Sales Tax Preview ─────────────────────────────────────────
  // Recompute whenever ZIP or units change. Taxable amount = sum(unit.price),
  // which already excludes distance delivery fees and indoor delivery fees
  // (those are tracked separately and are tax-exempt). Cleanout/custom_service
  // items don't appear in this build flow's UnitConfig so no service-item
  // filter is needed here — server-side createQuote applies it as a safety net.
  useEffect(() => {
    const zip = deliveryZip.trim();
    if (!zip || !isValidPostalCode(zip) || units.length === 0) {
      setEstimatedTax(null);
      return;
    }

    const taxable = units.reduce((sum, u) => sum + (u.price || 0), 0);

    let cancelled = false;
    getEstimatedSalesTax(taxable, zip, userId || undefined).then((result) => {
      if (cancelled) return;
      if (!result.stateCode || result.taxAmount <= 0) {
        setEstimatedTax(null);
        return;
      }
      setEstimatedTax({
        amount: result.taxAmount,
        rate: result.taxRate,
        stateCode: result.stateCode,
      });
    }).catch(() => {
      if (!cancelled) setEstimatedTax(null);
    });

    return () => { cancelled = true; };
  }, [deliveryZip, units]);

  // Calculate aggregate material breakdown and manifest for all units in Quote Builder
  const [aggregateMaterials, setAggregateMaterials] = useState<MaterialBreakdown | null>(null);
  useEffect(() => {
    if (units.length === 0) { setAggregateMaterials(null); return; }
    const configs = units.map((u) => ({
      cols: u.cols,
      rows: u.rows,
      toteType: u.toteType,
      unitType: u.unitType as "standard" | "mini" | undefined,
      orientation: (u.orientation ?? "standard") as "standard" | "sideways",
      hasTotes: u.hasTotes,
      hasWheels: u.hasWheels,
      hasTop: u.unitType === "mini" ? true : u.hasTop,
      shelvingConfigId: u.shelvingConfigId,
      overheadGridPresetId: u.overheadGridPresetId,
      addons: u.addons,
      onTop: u.onTop,
      use2x4Rails: installerPricing?.use_2x4_rails === true,
    }));
    calculateMaterialCostServer(configs, materialPrices, installerInventory).then(setAggregateMaterials).catch(() => {});
  }, [units, materialPrices, installerInventory]);

  // The cut plan is only for answering questions in "Type it out"
  const describing = activeDrawer === "describe";
  const [aggregateManifest, setAggregateManifest] = useState<BuildManifest | null>(null);
  useEffect(() => {
    if (!describing || units.length === 0) { setAggregateManifest(null); return; }
    const quoteUnits: QuoteUnit[] = units.map((u) => ({
      cols: u.cols,
      rows: u.rows,
      toteType: u.toteType,
      unitType: u.unitType ?? ("standard" as const),
      orientation: u.orientation ?? ("standard" as const),
      hasTotes: u.hasTotes,
      hasWheels: u.hasWheels,
      hasTop: u.hasTop,
      price: u.price || 0,
      totalW: u.totalW || 0,
      totalH: u.totalH || 0,
      depth: u.depth || 30,
      desc: u.desc || `${u.cols} Wide × ${u.rows} High`,
      shelvingConfigId: u.shelvingConfigId,
      overheadGridPresetId: u.overheadGridPresetId,
      addons: u.addons,
      onTop: u.onTop,
      paintFrameColor: u.paintFrameColor,
      paintDoorColor: u.paintDoorColor,
      paintSidePanelColor: u.paintSidePanelColor,
      use2x4Rails: installerPricing?.use_2x4_rails === true,
    }));
    generateBuildManifestServer(quoteUnits).then(setAggregateManifest).catch(() => {});
  }, [units, describing, installerPricing]);

  const displayPrice = units.reduce((sum, u) => sum + (u.price || 0), 0);

  // Fee breakdown — computed server-side using installer's custom deposit config
  const [feeBreakdown, setFeeBreakdown] = useState<BuildFeeBreakdown | null>(null);
  useEffect(() => {
    if (displayPrice > 0 && aggregateMaterials) {
      getBuildFeeBreakdown(displayPrice, aggregateMaterials.totalCost, userId || undefined).then(setFeeBreakdown).catch(() => {});
    }
  }, [displayPrice, aggregateMaterials, userId]);

  /** Build the quote units array from current state. */
  function buildQuoteUnits(): QuoteUnit[] | null {
    const quoteUnits: QuoteUnit[] = [];
    const processedGroups = new Set<string>();

    for (const u of units) {
      // Consolidate preset groups into a single line item
      if (u.presetGroup) {
        if (processedGroups.has(u.presetGroup)) continue;
        processedGroups.add(u.presetGroup);
        const groupUnits = units.filter((g) => g.presetGroup === u.presetGroup);
        const groupPrice = groupUnits.reduce((s, g) => s + (g.price || 0), 0);
        const groupSlots = groupUnits.reduce((s, g) => s + (g.slots || 0), 0);
        const subDesc = groupUnits.map((g) => `${g.cols}×${g.rows}`).join(" + ");
        const features: string[] = [];
        if (groupUnits[0]?.hasTotes) features.push("Totes");
        if (groupUnits.some((g) => g.hasWheels)) features.push("Wheels");
        if (groupUnits.some((g) => g.hasTop)) features.push("Top");
        const desc = `${u.presetName} (${subDesc} — ${groupSlots} slots${features.length ? `, ${features.join(", ")}` : ""})`;

        quoteUnits.push({
          cols: groupUnits[0].cols,
          rows: groupUnits[0].rows,
          toteType: groupUnits[0].toteType,
          unitType: groupUnits[0].unitType ?? ("standard" as const),
          orientation: (groupUnits[0].orientation ?? "standard") as "standard" | "sideways",
          hasTotes: groupUnits[0].hasTotes,
          hasWheels: groupUnits.some((g) => g.hasWheels),
          hasTop: groupUnits.some((g) => g.hasTop),
          price: groupPrice,
          totalW: groupUnits[0].totalW || 0,
          totalH: groupUnits[0].totalH || 0,
          depth: groupUnits[0].depth || 30,
          desc,
          use2x4Rails: installerPricing?.use_2x4_rails === true,
          ...(groupUnits[0].indoorDelivery ? { indoorDelivery: true, indoorDeliveryFee: groupUnits[0].indoorDeliveryFee } : {}),
        });
        continue;
      }

      quoteUnits.push({
        cols: u.cols,
        rows: u.rows,
        toteType: u.toteType,
        unitType: u.unitType ?? ("standard" as const),
        orientation: (u.orientation ?? "standard") as "standard" | "sideways",
        hasTotes: u.hasTotes,
        hasWheels: u.hasWheels,
        hasTop: u.hasTop,
        price: u.price || 0,
        totalW: u.totalW || 0,
        totalH: u.totalH || 0,
        depth: u.depth || 30,
        desc: u.desc || `${u.cols} Wide × ${u.rows} High`,
        shelvingConfigId: u.shelvingConfigId,
        overheadGridPresetId: u.overheadGridPresetId,
        chairId: u.chairId,
        chairFinish: u.chairFinish,
        addons: u.addons,
        ...(u.onTop ? { onTop: u.onTop } : {}),
        paintFrameColor: u.paintFrameColor,
        paintDoorColor: u.paintDoorColor,
        paintSidePanelColor: u.paintSidePanelColor,
        use2x4Rails: installerPricing?.use_2x4_rails === true,
        ...(u.indoorDelivery ? { indoorDelivery: true, indoorDeliveryFee: u.indoorDeliveryFee } : {}),
      });
    }

    return quoteUnits.length > 0 ? quoteUnits : null;
  }

  const deliveryFee = deliveryFeeResult?.applicable && deliveryFeeResult.fee > 0 ? deliveryFeeResult.fee : 0;

  async function handleSend() {
    const c = { ...customer, name: customer.name.trim(), zip: customer.zip.trim() };
    if (!editingLeadId) {
      if (!c.name) return setQuoteError("Add your customer's name.");
      if (!isValidPostalCode(c.zip)) return setQuoteError("Add your customer's ZIP code so we can check your service area and delivery fee.");
      if (zipCheckStatus === "checking") return setQuoteError("Still checking your service area. Try again in a moment.");
      if (zipCheckStatus === "waitlist" && !c.email.trim()) return setQuoteError("Add an email so the waitlist can reach them.");
    }
    const quoteUnits = buildQuoteUnits();
    if (!quoteUnits || !userId) return setQuoteError("Add something to the quote first.");

    setQuoteError("");
    setQuoteSending(true);
    const totalPrice = grandTotal + deliveryFee;

    try {
      if (editingLeadId) {
        const res = await updateQuote({
          leadId: editingLeadId,
          quote_data: quoteUnits,
          grand_total: totalPrice,
          delivery_fee: deliveryFee,
          discount_code: c.code.trim() || undefined,
        });
        if (!res.success) return setQuoteError(res.error || "The quote couldn't be updated. Try again.");
        setQuoteLeadId(editingLeadId);
        setQuoteSent(true);
        logActivityClient({ action: "quote_updated", pagePath: "/build", detail: { lead_id: editingLeadId } });
        return;
      }

      const delivery_address: DeliveryAddress | undefined = c.line1.trim()
        ? { line1: c.line1.trim(), line2: c.line2.trim() || undefined, city: c.city.trim(), state: c.state.trim(), zip: c.zip }
        : undefined;
      const blob = await captureCanvasBlob("canvas");
      const snapshotUrl = blob ? await uploadBuildSnapshot(blob) : undefined;

      const res = await createQuote({
        installer_id: userId,
        installer_business_name: businessName,
        installer_first_name: installerFirstName || undefined,
        installer_phone: installerPhone || undefined,
        customer_name: c.name,
        customer_email: c.email.trim() || undefined,
        customer_phone: c.phone.trim() || undefined,
        customer_zip: c.zip,
        quote_data: quoteUnits,
        grand_total: totalPrice,
        discount_code: c.code.trim() || undefined,
        delivery_address,
        delivery_fee: deliveryFee,
        build_snapshot_url: snapshotUrl || undefined,
        from_lead_id: repeatFromLeadId || undefined,
        quote_request_id: quoteRequest?.id,
      });
      if (!res.success) return setQuoteError(res.error || "The quote couldn't be made. Try again.");

      setQuoteAlreadySent(res.already_sent === true);
      setQuoteReferralStatus(res.referral_status || "none");
      setQuoteCoveringName(res.covering_installer_name || "");
      if (res.lead_id) {
        setQuoteLeadId(res.lead_id);
        if (quoteRequest) markQuoteRequestQuoted(quoteRequest.id, res.lead_id).catch(() => {});
        logActivityClient({ action: "quote_created", pagePath: "/build", detail: { lead_id: res.lead_id } });
      }
      setQuoteSent(true);
      setUnits([]);
    } catch (err) {
      console.error("[Quote] Failed:", err);
      setQuoteError("That didn't go through. Check your connection and try again.");
    } finally {
      setQuoteSending(false);
    }
  }

  // ── Steps ──────────────────────────────────────────────────────────────
  // In the address, so the phone's Back button goes back to the items
  const sending = searchParams.get("step") === "send" && units.length > 0;
  function goSend() {
    const q = new URLSearchParams(searchParams.toString());
    q.set("step", "send");
    setQuoteError("");
    window.history.pushState(null, "", `${pathname}?${q}`);
  }
  const shownStep = useRef(sending);
  useEffect(() => {
    if (shownStep.current === sending) return;
    shownStep.current = sending;
    window.scrollTo({ top: 0 });
  }, [sending]);

  /** Off the "done" screen: back to an edited quote, or on to a new one */
  function handleDone() {
    setQuoteSent(false);
    setQuoteAlreadySent(false);
    setQuoteError("");
    if (editingLeadId) {
      const q = new URLSearchParams(searchParams.toString());
      q.delete("step");
      window.history.replaceState(null, "", `${pathname}?${q}`);
      return;
    }
    setCustomer(NO_CUSTOMER);
    setRack(START_RACK);
    setQuoteLeadId(null);
    setRepeatFromLeadId(null);
    setRepeatCustomerName("");
    setQuoteRequest(null);
    setQuoteReferralStatus("none");
    setQuoteCoveringName("");
    window.history.replaceState(null, "", pathname);
  }

  // Say what just went on the quote
  const lines = quoteLines(units);
  const lineCount = useRef<number | null>(null);
  useEffect(() => {
    const before = lineCount.current;
    lineCount.current = lines.length;
    if (before === null || lines.length <= before || (editingLeadId && before === 0)) return;
    setAdded(`${lines.at(-1)!.name} added`);
    const t = setTimeout(() => setAdded(""), 2500);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lines.length]);

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-950">
        <Loader2 className="h-8 w-8 animate-spin text-yellow-400" />
      </div>
    );
  }

  // Trial over with jobs still open, or its 3 jobs used: no new quotes
  if (softLocked || jobCapReached) {
    return (
      <div className="min-h-screen bg-slate-950">
        <PageHeader title="Quote" />
        <main className="mx-auto max-w-md px-4 py-10">
          <h2 className="text-2xl font-extrabold text-white">{softLocked ? "Your trial has ended" : "You've used your 3 trial jobs"}</h2>
          <p className="mt-2 text-slate-300">
            {softLocked
              ? "Finish the jobs you have, then subscribe to send new quotes and take new bookings."
              : "Subscribe to Pro to send new quotes and take new bookings. The jobs you have aren't affected. Until then, new customers who find your page go on a waitlist."}
          </p>
          <div className="mt-6 space-y-2">
            <Link href="/upgrade" className="flex min-h-12 items-center justify-center rounded-xl bg-yellow-400 font-extrabold text-slate-950 hover:bg-yellow-300">
              Subscribe to Pro
            </Link>
            <Link href="/dashboard/leads" className="flex min-h-12 items-center justify-center rounded-xl bg-slate-800 font-bold text-white hover:bg-slate-700">
              See my jobs
            </Link>
          </div>
        </main>
      </div>
    );
  }

  if (quoteSent) {
    return (
      <div className="min-h-screen bg-slate-950">
        <QuoteDone
          leadId={quoteLeadId}
          editing={!!editingLeadId}
          postDeposit={editingDepositPaid}
          alreadySent={quoteAlreadySent}
          referral={quoteReferralStatus}
          coveringName={quoteCoveringName}
          customer={customer}
          businessName={businessName}
          onDone={handleDone}
        />
      </div>
    );
  }

  const cents = (n: number) => n.toLocaleString(undefined, { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 });
  const tax = estimatedTax?.amount && estimatedTax.amount > 0 ? estimatedTax : null;
  // After a deposit, the discount and delivery fee are settled
  const shownDelivery = editingDepositPaid ? 0 : deliveryFee;
  const total = grandTotal + shownDelivery + (tax?.amount ?? 0);
  const items = (
    <QuoteItems
      units={units}
      onRemove={handleRemoveUnit}
      indoorFee={indoorDeliveryConfig?.enabled ? indoorDeliveryConfig.fee : undefined}
      onIndoor={(idx, on) => setUnits((prev) => prev.map((p, i) => (i === idx ? { ...p, indoorDelivery: on, indoorDeliveryFee: indoorDeliveryConfig?.fee } : p)))}
      onAddOption={editingLeadId ? async (id, o) => { for (const t of optionTargets(id, o)) await handleAddUnitOption(t, o); } : undefined}
      onUndoOption={(id, o) => optionTargets(id, o).forEach((t) => handleUndoUnitOption(t, o))}
      optionBusy={optionBusy}
    />
  );
  const who = editingLeadId ? editingCustomerName : repeatCustomerName;
  const problem = quoteError && (
    <p className="rounded-xl bg-red-500/10 px-4 py-3 text-sm font-semibold text-red-300" role="alert">
      {quoteError}
    </p>
  );

  return (
    <div className="min-h-screen bg-slate-950">
      <PageHeader
        title={editingLeadId ? `${editingDepositPaid ? "Add to" : "Edit"} ${who}'s quote` : who ? `Quote for ${who}` : "New quote"}
        back={editingLeadId ? `/dashboard/leads/${editingLeadId}` : undefined}
        actions={
          repeatFromLeadId && !editingLeadId ? (
            <Link href={`/dashboard/leads/${repeatFromLeadId}`} className="flex min-h-10 items-center text-sm font-semibold text-yellow-400 hover:text-yellow-300">
              Last job
            </Link>
          ) : undefined
        }
      />

      {!sending ? (
        <main className={`mx-auto max-w-2xl space-y-5 px-4 pt-4 ${units.length ? "pb-32" : "pb-10"}`}>
          {quoteRequest && !editingLeadId && (quoteRequest.wantLabels.length > 0 || quoteRequest.notes) && (
            <section className="rounded-2xl bg-slate-900 p-4">
              <h2 className="text-sm font-semibold text-slate-400">What {who || "they"} asked for</h2>
              {quoteRequest.wantLabels.length > 0 && <p className="mt-1 font-bold text-white">{quoteRequest.wantLabels.join(", ")}</p>}
              {quoteRequest.notes && <p className="mt-1 whitespace-pre-wrap text-slate-200">“{quoteRequest.notes}”</p>}
            </section>
          )}
          {editingLeadId && units.length > 0 && (
            <section className="rounded-2xl bg-slate-900 p-4">
              {editingDepositPaid && (
                <p className="mb-3 border-b border-slate-800 pb-3 text-sm text-slate-300">
                  The deposit is paid, so the total can go up but not down. What you add gets its own deposit.
                  {units.some((u) => originalUnitIds.has(u.id) && isRackUnit(u)) && " To change a rack's size, remove it and add the new size."}
                </p>
              )}
              {items}
              {quoteError && <div className="mt-3">{problem}</div>}
            </section>
          )}
          <RackBuilder rack={rack} onChange={(f) => setRack((r) => ({ ...r, ...f }))} result={result} slope={slopeFit} pending={(!!result && result.key !== key) || (!!slopeFit && slopeFit.key !== key)} error={calcError} pricing={installerPricing} indoor={indoorDeliveryConfig} editing={!!editingLeadId} onAdd={handleAddRack} />
          <OtherProducts pricing={installerPricing} onOpen={setActiveDrawer} />
        </main>
      ) : (
        <main className="mx-auto max-w-2xl space-y-4 px-4 pb-32 pt-2">
          <button type="button" onClick={() => window.history.back()} className="-ml-2 flex min-h-11 items-center gap-1.5 rounded-lg px-2 font-semibold text-slate-300 hover:text-white">
            <ArrowLeft className="h-4 w-4" aria-hidden /> Items
          </button>
          <section className="rounded-2xl bg-slate-900 p-4" aria-label="Quote">
            {items}
            <button type="button" onClick={() => window.history.back()} className="mt-2 flex min-h-11 items-center gap-1.5 text-sm font-semibold text-yellow-400 hover:text-yellow-300">
              <Plus className="h-4 w-4" aria-hidden /> Add another item
            </button>
            <dl className="space-y-1.5 border-t border-slate-800 pt-3 text-sm text-slate-300">
              {shownDelivery > 0 && (
                <div className="flex justify-between">
                  <dt>Delivery</dt>
                  <dd className="tabular-nums">
                    <CurrencySymbol />
                    {cents(shownDelivery)}
                  </dd>
                </div>
              )}
              {tax && (
                <div className="flex justify-between">
                  <dt>
                    Sales tax, estimated ({tax.stateCode} {(tax.rate * 100).toFixed(2)}%)
                  </dt>
                  <dd className="tabular-nums">
                    <CurrencySymbol />
                    {cents(tax.amount)}
                  </dd>
                </div>
              )}
              <div className="flex items-baseline justify-between text-white">
                <dt className="font-bold">Total</dt>
                <dd className="text-xl font-black tabular-nums">
                  <CurrencySymbol />
                  {cents(total)}
                </dd>
              </div>
            </dl>
          </section>
          {aggregateMaterials && feeBreakdown && <YouKeep price={displayPrice} materials={aggregateMaterials} fees={feeBreakdown} ownPrices={Object.keys(materialPrices).length > 0} />}
          {!editingDepositPaid && (
            <section className="rounded-2xl bg-slate-900 p-4" aria-label="Customer">
              <h2 className="mb-3 text-lg font-extrabold text-white">{editingLeadId ? "Delivery and discount" : "Who's it for?"}</h2>
              <QuoteCustomer value={customer} onChange={patchCustomer} zipStatus={zipCheckStatus} coveringName={zipCoveringName} delivery={deliveryFeeResult} editing={!!editingLeadId} />
            </section>
          )}
          {problem}
        </main>
      )}

      {/* The quote so far, and what's next */}
      {units.length > 0 && !activeDrawer && (
        <div className="fixed inset-x-0 bottom-[calc(4rem+env(safe-area-inset-bottom))] z-30 border-t border-slate-700 bg-slate-900 pb-4 lg:bottom-0 lg:left-56 lg:pb-[env(safe-area-inset-bottom)]">
          <div className="mx-auto flex max-w-2xl items-center gap-3 px-4 pt-3 lg:pb-3">
            <p className="min-w-0 flex-1" role="status">
              <span className="block text-xl font-black leading-tight tabular-nums text-white">
                <CurrencySymbol />
                {cents(sending ? total : grandTotal)}
              </span>
              <span className={`block truncate text-sm ${added ? "font-semibold text-emerald-300" : "text-slate-400"}`}>{added || `${lines.length} ${lines.length === 1 ? "item" : "items"}`}</span>
            </p>
            <button type="button" onClick={sending ? handleSend : goSend} disabled={quoteSending} className="flex min-h-12 shrink-0 items-center gap-2 rounded-xl bg-yellow-400 px-6 font-extrabold text-slate-950 hover:bg-yellow-300 disabled:opacity-60">
              {!sending ? (
                <>
                  Next <ArrowRight className="h-5 w-5" aria-hidden />
                </>
              ) : (
                <>
                  {quoteSending && <Loader2 className="h-5 w-5 animate-spin" aria-hidden />}
                  {editingLeadId ? "Save changes" : zipCheckStatus === "waitlist" ? "Add to waitlist" : customer.email.trim() ? "Email the quote" : "Get the link"}
                </>
              )}
            </button>
          </div>
        </div>
      )}

      <BottomDrawer isOpen={describing} onClose={() => setActiveDrawer(null)} title="Type it out" subtitle="Describe the job, or ask about materials and building it">
        <DescribeJob
          buildContext={{
            buildResult: result,
            units: units.map((u) => ({ ...u, price: u.price ?? 0 })),
            materialBreakdown: aggregateMaterials ? { totalCost: aggregateMaterials.totalCost, items: aggregateMaterials.items, rawCounts: aggregateMaterials.rawCounts } : null,
            feeBreakdown,
            manifest: aggregateManifest,
            installerPricing,
            materialPrices,
            installerId: userId,
          }}
          onAddUnits={handleAddDescribed}
        />
      </BottomDrawer>
      <OtherItemDrawer isOpen={activeDrawer === "other"} onClose={() => setActiveDrawer(null)} onAdd={handleAddOther} />

      <BestsellerDrawer
        isOpen={activeDrawer === "bestseller"}
        onClose={() => setActiveDrawer(null)}
        installerPricing={installerPricing}
        selectedPreset={selectedPreset}
        onSelectedPresetChange={setSelectedPreset}
        presetHasTotes={presetHasTotes}
        onPresetHasTotesChange={setPresetHasTotes}
        presetLoading={presetLoading}
        presetResult={presetResult}
        presetAdded={presetAdded}
        onAddPreset={handleAddPreset}
      />

      <ShelvingDrawer
        isOpen={activeDrawer === "shelving"}
        onClose={() => setActiveDrawer(null)}
        selectedShelving={selectedShelving}
        onSelectedShelvingChange={(id) => { setSelectedShelving(id); setShelvingAdded(false); }}
        shelvingPrice={shelvingPrice}
        shelvingLoading={shelvingLoading}
        shelvingAdded={shelvingAdded}
        onAddShelving={handleAddShelving}
      />

      <OverheadDrawer
        isOpen={activeDrawer === "overhead"}
        onClose={() => setActiveDrawer(null)}
        overheadPresetId={overheadPresetId}
        onOverheadPresetIdChange={(id) => { setOverheadPresetId(id); setOverheadAdded(false); }}
        overheadToteType={overheadToteType}
        onOverheadToteTypeChange={setOverheadToteType}
        overheadHasTotes={overheadHasTotes}
        onOverheadHasTotesChange={setOverheadHasTotes}
        overheadPrice={overheadPrice}
        overheadLoading={overheadLoading}
        overheadAdded={overheadAdded}
        onAddOverhead={handleAddOverhead}
      />

      <RaisedBedDrawer
        isOpen={activeDrawer === "raisedBed"}
        onClose={() => setActiveDrawer(null)}
        installerPricing={installerPricing}
        onAddRaisedBed={handleAddRaisedBed}
      />

      <ChairDrawer
        isOpen={activeDrawer === "chair"}
        onClose={() => setActiveDrawer(null)}
        installerPricing={installerPricing}
        onAddChair={handleAddChair}
      />

      {/* Hidden off-screen canvas for snapshot capture in quote emails */}
      {(() => {
        const renderableUnit = units.find((u) => !u.raisedBedConfig);
        if (!renderableUnit) return null;
        const u = renderableUnit;
        const sc = u.shelvingConfigId
          ? SHELVING_CONFIGS.find((c) => c.id === u.shelvingConfigId)
          : undefined;
        const op = u.overheadGridPresetId
          ? OVERHEAD_GRID_PRESETS.find((p) => p.id === u.overheadGridPresetId)
          : undefined;
        const groupUnits = u.presetGroup
          ? units.filter((g) => g.presetGroup === u.presetGroup)
          : [u, ...levelsOn(units, units.indexOf(u))];
        const presetUnits = groupUnits.length > 1
          ? groupUnits.map((g) => ({
              cols: g.cols,
              rows: g.rows,
              totalW: g.totalW ?? 48,
              totalH: g.totalH ?? 60,
              hasTop: g.hasTop,
              hasWheels: g.hasWheels,
              onTop: g.onTop,
            }))
          : undefined;
        return (
          <div
            aria-hidden="true"
            style={{ position: "fixed", left: -9999, top: -9999, width: 800, height: 500, overflow: "hidden", pointerEvents: "none" }}
          >
            <BlueprintCanvas
              cols={u.cols}
              rows={u.rows}
              toteType={u.toteType}
              toteColor="black"
              unitType={u.unitType}
              orientation={u.orientation ?? "standard"}
              hasTotes={u.hasTotes}
              hasWheels={u.hasWheels}
              hasTop={u.hasTop}
              totalW={u.totalW ?? 48}
              totalH={u.totalH ?? 60}
              use2x4Rails={installerPricing?.use_2x4_rails === true}
              addons={u.addons}
              presetUnits={presetUnits}
              shelvingConfig={sc ? { widthIn: sc.widthIn, frameH: sc.frameH, depth: sc.depth, shelves: sc.shelves } : undefined}
              overheadConfig={op ? { slotsWide: op.slotsWide, slotsDeep: op.slotsDeep, toteType: u.toteType, hasTotes: u.hasTotes } : undefined}
            />
          </div>
        );
      })()}
    </div>
  );
}
