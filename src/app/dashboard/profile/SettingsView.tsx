"use client";

import PlanEarningsCard from "@/components/dashboard/PlanEarningsCard";
import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import Image from "next/image";
import { getSessionUser, getSupabaseBrowserClient } from "@/lib/supabase-browser";
import {
  updateProfile,
  uploadAvatarServerSide,
} from "@/app/actions/profile";
import { updateInstallerProfile } from "@/app/actions/installer";
import {
  addServiceZip,
  removeServiceZip,
  getManualServiceZips,
  type ManualServiceZip,
} from "@/app/actions/territory";
import {
  connectStripe,
  getStripeStatus,
  getStripeDashboardLink,
} from "@/app/actions/stripe-connect";
import { deactivateAccount } from "@/app/actions/debug";
import type { MyAffiliateStatusResult } from "@/app/actions/affiliate-program";
import type { AffiliateApplication } from "@/types/affiliate";
import type { MyPromoterStatusResult } from "@/app/actions/promoter-program";
import type { PromoterApplication } from "@/types/promoter";
import {
  Camera,
  CheckCircle2,
  AlertCircle,
  Loader2,
  ExternalLink,
  CreditCard,
  User,
  Save,
  KeyRound,
  MapPin,
  Target,
  X,
  Handshake,
  Truck,
  Plus,
  Trash2,
  Percent,
  DollarSign,
  Tag,
  Package,
  Megaphone,
} from "lucide-react";
import CollapsibleSection from "@/components/dashboard/CollapsibleSection";
import ProSubscriptionCard from "@/components/dashboard/ProSubscriptionCard";
import PricingSettings from "@/components/dashboard/PricingSettings";
import MaterialCostSettings from "@/components/dashboard/MaterialCostSettings";
import DiscountCodesCard from "@/components/dashboard/DiscountCodesCard";
import ProQRCodeCard from "@/components/profile/ProQRCodeCard";
import PortfolioSection from "@/components/profile/PortfolioSection";
import ServicesSection from "@/components/profile/ServicesSection";
import type { PortfolioPhoto } from "@/app/actions/profile";
import type { ServiceOffering } from "@/config/services";
import Link from "next/link";
import { SETTINGS_PROFILE_COLUMNS } from "./columns";
import PageHeader from "@/components/dashboard/PageHeader";
import { PushSettingsCard } from "@/components/dashboard/PushNotifications";
import { POSTAL_INPUT_MAX_LENGTH, isValidPostalCode, sanitizePostalInput } from "@/lib/geo/postal";
import { useCurrency } from "@/components/currency/CurrencyContext";

// ═══════════════════════════════════════════════════════════════════════════
// Profile & Settings Page
// ═══════════════════════════════════════════════════════════════════════════

export type StripeStatus = Awaited<ReturnType<typeof getStripeStatus>>;

export interface SettingsInitial {
  profile: Profile;
  manualZips: ManualServiceZip[];
  affiliate: MyAffiliateStatusResult;
  promoter: MyPromoterStatusResult;
}

// The page (page.tsx) loads everything on the server and hands it in. The
// live Stripe check is the one slow call (a Stripe API round trip), so it
// streams in afterwards instead of holding the page.
export default function SettingsView(props: { initial: SettingsInitial; stripeStatus: Promise<StripeStatus> }) {
  return (
    <Suspense>
      <ProfilePageInner {...props} />
    </Suspense>
  );
}

/** A single distance-based delivery fee tier */
export interface DeliveryFeeTier {
  max_miles: number;
  fee: number;
  enabled: boolean;
  label: string;
}

/** Delivery fee configuration stored in profiles.delivery_fee_config */
export interface DeliveryFeeConfig {
  enabled: boolean;
  tiers: DeliveryFeeTier[];
}

/** Deposit configuration stored in profiles.deposit_config */
interface DepositConfig {
  type: "percentage" | "flat";
  value: number;
}

export interface Profile {
  id: string;
  /** A shed and coop builder: settings without the tote rack sections */
  structure_only?: boolean | null;
  email: string;
  first_name: string | null;
  last_name: string | null;
  business_name: string | null;
  trade_name: string | null;
  phone: string | null;
  service_zip: string | null;
  service_radius_miles: number | null;
  /** "US" | "CA" — derived from the home postal code, pinned by Stripe. */
  country?: string | null;
  /** "usd" | "cad" — what customers are charged in. */
  currency?: string | null;
  city: string | null;
  state: string | null;
  address_line1: string | null;
  avatar_url: string | null;
  slug: string | null;
  subscription_tier: string;
  is_pro: boolean;
  is_partner: boolean;
  stripe_account_id: string | null;
  stripe_details_submitted: boolean;
  delivery_fee_config: DeliveryFeeConfig | null;
  indoor_delivery_fee_config: { enabled: boolean; fee: number } | null;
  deposit_config: DepositConfig | null;
  sales_tax_enabled: boolean;
  bio: string | null;
  instagram_url: string | null;
  facebook_url: string | null;
  portfolio_photos: PortfolioPhoto[] | null;
  services_config: ServiceOffering[] | null;
  show_reviews: boolean;
}

function ProfilePageInner({
  initial,
  stripeStatus: stripeStatusPromise,
}: {
  initial: SettingsInitial;
  stripeStatus: Promise<StripeStatus>;
}) {
  const __sym = useCurrency().symbol;
  const p0 = initial.profile;
  const supabase = getSupabaseBrowserClient();
  const searchParams = useSearchParams();
  const stripeParam = searchParams.get("stripe");
  const proParam = searchParams.get("pro");
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [profile, setProfile] = useState<Profile | null>(p0);

  // ── Coordinated section collapse — only one open at a time ──────────
  // ?tab=account deep-links to a tab (e.g. from the DIY plan earnings email)
  const [activeTab, setActiveTab] = useState<"business" | "pricing" | "portfolio" | "account">(() => {
    const tab = searchParams.get("tab");
    return tab === "pricing" || tab === "portfolio" || tab === "account" ? tab : "business";
  });
  // Keep the tab in the URL so a refresh or a shared link reopens it.
  const selectTab = (tab: typeof activeTab) => {
    setActiveTab(tab);
    const url = new URL(window.location.href);
    url.searchParams.set("tab", tab);
    window.history.replaceState(window.history.state, "", url);
  };
  const [activeSection, setActiveSection] = useState<string | null>(null);
  const toggleSection = (id: string) => (open: boolean) => {
    setActiveSection(open ? id : null);
  };
  const [saving, setSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState("");
  const [uploadingPhoto, setUploadingPhoto] = useState(false);

  // Form state
  // (initial values mirror applyProfile below)
  const [firstName, setFirstName] = useState(p0.first_name || "");
  const [lastName, setLastName] = useState(p0.last_name || "");
  const [businessName, setBusinessName] = useState(p0.business_name || "");
  const [tradeName, setTradeName] = useState(p0.trade_name || "");
  const [phone, setPhone] = useState(p0.phone || "");
  const [serviceZip, setServiceZip] = useState(p0.service_zip || "");
  const [city, setCity] = useState(p0.city || "");
  const [state, setState] = useState(p0.state || "");
  const [addressLine1, setAddressLine1] = useState(p0.address_line1 || "");
  const [avatarUrl, setAvatarUrl] = useState<string | null>(p0.avatar_url);

  // Delivery fee state
  const [deliveryFeeEnabled, setDeliveryFeeEnabled] = useState(p0.delivery_fee_config?.enabled ?? false);
  const [deliveryTiers, setDeliveryTiers] = useState<DeliveryFeeTier[]>(p0.delivery_fee_config?.tiers || []);
  const [deliveryFeeSaving, setDeliveryFeeSaving] = useState(false);
  const [deliveryFeeMessage, setDeliveryFeeMessage] = useState("");

  // Indoor delivery fee state
  const [indoorDeliveryEnabled, setIndoorDeliveryEnabled] = useState(p0.indoor_delivery_fee_config?.enabled ?? true);
  const [indoorDeliveryFee, setIndoorDeliveryFee] = useState(p0.indoor_delivery_fee_config?.fee ?? 19);

  // Deposit config state
  const [depositType, setDepositType] = useState<"percentage" | "flat">(p0.deposit_config?.type ?? "percentage");
  const [depositValue, setDepositValue] = useState<number>(p0.deposit_config?.value ?? 15);
  const [depositSaving, setDepositSaving] = useState(false);
  const [depositMessage, setDepositMessage] = useState("");

  // Sales tax toggle state
  const [salesTaxEnabled, setSalesTaxEnabled] = useState(p0.sales_tax_enabled !== false);
  const [salesTaxSaving, setSalesTaxSaving] = useState(false);
  const [salesTaxMessage, setSalesTaxMessage] = useState("");

  // Service radius state
  const [serviceRadius, setServiceRadius] = useState(p0.service_radius_miles ?? 25);
  const [radiusSaving, setRadiusSaving] = useState(false);
  const [radiusMessage, setRadiusMessage] = useState("");
  const [zipsCovered, setZipsCovered] = useState<number | null>(null);

  // Manual ZIP additions state
  const [manualZips, setManualZips] = useState<ManualServiceZip[]>(initial.manualZips);
  const [newZipInput, setNewZipInput] = useState("");
  const [addZipSaving, setAddZipSaving] = useState(false);
  const [addZipMessage, setAddZipMessage] = useState("");
  const [removingZip, setRemovingZip] = useState<string | null>(null);

  // Stripe state
  const [stripeStatus, setStripeStatus] = useState<{
    connected: boolean;
    details_submitted: boolean;
    charges_enabled: boolean;
  } | null>(null);
  const [stripeLoading, setStripeLoading] = useState(false);
  const [stripeMessage, setStripeMessage] = useState("");
  // A connected account whose live status hasn't streamed in yet — show
  // "checking" rather than a wrong "Not connected".
  const stripeChecking = stripeStatus === null && !!profile?.stripe_account_id;

  // Affiliate program state (Phase 2). Fetched once on mount.
  const [affiliateApplication] = useState<AffiliateApplication | null>(initial.affiliate.application);
  const [affiliateHasAgreement] = useState(initial.affiliate.hasAgreement);

  // Promoter program state — fetched once on mount, same shape as affiliates.
  const [promoterApplication] = useState<PromoterApplication | null>(initial.promoter.application);
  const [promoterHasAgreement] = useState(initial.promoter.hasAgreement);
  const [isPromoter] = useState(initial.promoter.isPromoter);

  // Deactivate state
  const [showDeactivateConfirm, setShowDeactivateConfirm] = useState(false);
  const [deactivating, setDeactivating] = useState(false);

  // Pro subscription state
  const [proMessage, setProMessage] = useState("");

  // Change password state
  const [showPasswordModal, setShowPasswordModal] = useState(false);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [passwordLoading, setPasswordLoading] = useState(false);
  const [passwordMessage, setPasswordMessage] = useState("");
  const [passwordError, setPasswordError] = useState("");

  const applyProfile = useCallback((p: Profile) => {
    setProfile(p);
    setFirstName(p.first_name || "");
    setLastName(p.last_name || "");
    setBusinessName(p.business_name || "");
    setTradeName(p.trade_name || "");
    setPhone(p.phone || "");
    setServiceZip(p.service_zip || "");
    setServiceRadius(p.service_radius_miles ?? 25);
    setCity(p.city || "");
    setState(p.state || "");
    setAddressLine1(p.address_line1 || "");
    setAvatarUrl(p.avatar_url);
    // Delivery fee config
    if (p.delivery_fee_config) {
      setDeliveryFeeEnabled(p.delivery_fee_config.enabled);
      setDeliveryTiers(p.delivery_fee_config.tiers || []);
    }
    // Indoor delivery fee config
    if (p.indoor_delivery_fee_config) {
      setIndoorDeliveryEnabled(p.indoor_delivery_fee_config.enabled);
      setIndoorDeliveryFee(p.indoor_delivery_fee_config.fee);
    }
    // Deposit config
    if (p.deposit_config) {
      setDepositType(p.deposit_config.type);
      setDepositValue(p.deposit_config.value);
    }
    // Sales tax toggle
    setSalesTaxEnabled(p.sales_tax_enabled !== false);
  }, []);

  const fetchData = useCallback(async () => {
    const user = await getSessionUser(supabase);
    if (!user) {
      window.location.href = "/login";
      return;
    }

    const { data, error } = await supabase
      .from("profiles")
      .select(SETTINGS_PROFILE_COLUMNS)
      .eq("id", user.id)
      .single();

    if (error) {
      console.error("[Profile] Query failed:", error.message, error.code, error.details);
      // Retry once after refreshing the session
      const { error: refreshErr } = await supabase.auth.refreshSession();
      if (!refreshErr) {
        const retry = await supabase
          .from("profiles")
          .select(SETTINGS_PROFILE_COLUMNS)
          .eq("id", user.id)
          .single();
        if (retry.data) {
          console.log("[Profile] Retry succeeded after session refresh");
          applyProfile(retry.data as Profile);
          // Server action resolves the user id from the session cookie.
          const status = await getStripeStatus();
          setStripeStatus(status);
          return;
        }
        if (retry.error) {
          console.error("[Profile] Retry also failed:", retry.error.message);
        }
      }
    }

    if (data) {
      applyProfile(data as Profile);
      // Fetch Stripe status (server action reads the session cookie)
      const status = await getStripeStatus();
      setStripeStatus(status);
      getManualServiceZips(data.id).then(setManualZips).catch((err) => {
        console.warn("[Profile] Manual ZIPs fetch failed:", err);
      });
    }

  }, [supabase, applyProfile]);

  // Live Stripe status, streamed in from the server after the page renders.
  useEffect(() => {
    let cancelled = false;
    // A promise streamed from a server component arrives as a React thenable
    // whose then() returns nothing; Promise.resolve adopts it into a real one.
    Promise.resolve(stripeStatusPromise)
      .then((status) => {
        if (!cancelled) setStripeStatus(status);
      })
      .catch((err) => console.warn("[Profile] Stripe status failed:", err));
    return () => {
      cancelled = true;
    };
  }, [stripeStatusPromise]);

  // Handle Stripe return params
  useEffect(() => {
    if (stripeParam === "success") {
      setStripeMessage("Stripe setup completed! Your payouts are now active.");
      // Refresh status (server resolves user id from session)
      if (profile) {
        getStripeStatus().then(setStripeStatus).catch((err) => {
          console.warn("[Profile] Stripe status refresh failed:", err);
        });
      }
    } else if (stripeParam === "refresh") {
      setStripeMessage("Stripe setup was interrupted. Click below to continue.");
    }
  }, [stripeParam, profile]);

  // Handle Pro subscription return params
  useEffect(() => {
    if (proParam === "success") {
      setProMessage("Welcome to Pro! Your subscription is now active.");
      // Refresh profile to get updated is_pro status
      fetchData();
    } else if (proParam === "cancelled") {
      setProMessage("Upgrade cancelled. You can upgrade anytime.");
    }
  }, [proParam, fetchData]);

  // ── Handlers ─────────────────────────────────────────────────────────────

  async function handlePhotoUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file || !profile) return;

    // Validate file type
    const validTypes = ["image/jpeg", "image/png", "image/gif", "image/webp"];
    if (!validTypes.includes(file.type)) {
      setSaveMessage("Please upload a JPG, PNG, GIF, or WebP image.");
      return;
    }

    // Validate file size (max 5MB)
    if (file.size > 5 * 1024 * 1024) {
      setSaveMessage("Image must be less than 5MB.");
      return;
    }

    setUploadingPhoto(true);
    setSaveMessage("");

    try {
      const fileExt = file.name.split(".").pop()?.toLowerCase() || "jpg";
      const filePath = `${profile.id}/avatar.${fileExt}`;

      // Try client-side upload first (uses user's auth token)
      const { error: uploadError } = await supabase.storage
        .from("avatars")
        .upload(filePath, file, { upsert: true });

      if (uploadError) {
        console.error("Client upload failed, trying server-side:", uploadError.message);

        // Fallback: server-side upload via service role
        const reader = new FileReader();
        const base64 = await new Promise<string>((resolve, reject) => {
          reader.onload = () => {
            const result = reader.result as string;
            resolve(result.split(",")[1]); // strip data:image/...;base64,
          };
          reader.onerror = reject;
          reader.readAsDataURL(file);
        });

        const serverResult = await uploadAvatarServerSide(profile.id, base64, fileExt);
        if (!serverResult.success) {
          throw new Error(serverResult.error || "Server upload failed");
        }

        setAvatarUrl(serverResult.url || null);
        setSaveMessage("Photo updated!");
        setTimeout(() => setSaveMessage(""), 3000);
        return;
      }

      // Client upload succeeded — get public URL
      const { data: urlData } = supabase.storage
        .from("avatars")
        .getPublicUrl(filePath);

      const newAvatarUrl = `${urlData.publicUrl}?t=${Date.now()}`;

      // Update profile with new avatar URL (also sync to logo_url for white-labeling)
      const { error: updateError } = await supabase
        .from("profiles")
        .update({ avatar_url: newAvatarUrl, logo_url: newAvatarUrl })
        .eq("id", profile.id);

      if (updateError) throw updateError;

      setAvatarUrl(newAvatarUrl);
      setSaveMessage("Photo updated!");
      setTimeout(() => setSaveMessage(""), 3000);
    } catch (err) {
      console.error("Photo upload error:", err);
      setSaveMessage("Failed to upload photo. Please try again.");
    } finally {
      setUploadingPhoto(false);
    }
  }

  async function handleSaveProfile() {
    if (!profile) return;
    setSaving(true);
    setSaveMessage("");

    if (!city.trim() || !state.trim()) {
      setSaveMessage("City and State are required.");
      setSaving(false);
      return;
    }

    const result = await updateProfile({
      user_id: profile.id,
      first_name: firstName || undefined,
      last_name: lastName || undefined,
      business_name: businessName || undefined,
      trade_name: tradeName || undefined,
      phone: phone || undefined,
      service_zip: serviceZip || undefined,
      city: city.trim(),
      state: state.trim(),
      address_line1: addressLine1.trim() || undefined,
    });

    if (result.success) {
      setSaveMessage("Changes saved!");
      setTimeout(() => setSaveMessage(""), 3000);
    } else {
      console.error("Save failed:", result.error);
      setSaveMessage(result.error || "Failed to save.");
    }
    setSaving(false);
  }


  async function handleStripeConnect() {
    if (!profile) return;
    setStripeLoading(true);
    setStripeMessage("");

    try {
      const result = await connectStripe(profile.id);
      if (result.success && result.url) {
        window.location.href = result.url;
      } else {
        setStripeMessage(result.error || "Failed to start Stripe setup.");
        setStripeLoading(false);
      }
    } catch (err) {
      console.error("Stripe connect error:", err);
      setStripeMessage("Connection error. Please try again.");
      setStripeLoading(false);
    }
  }

  async function handleStripeDashboard() {
    if (!profile) return;
    setStripeLoading(true);
    setStripeMessage("");

    try {
      const result = await getStripeDashboardLink();
      if (result.success && result.url) {
        // Use location.href instead of window.open to avoid popup blockers
        window.location.href = result.url;
      } else {
        setStripeMessage(result.error || "Failed to open Stripe dashboard.");
      }
    } catch (err) {
      console.error("Stripe dashboard error:", err);
      setStripeMessage("Connection error. Please try again.");
    }
    setStripeLoading(false);
  }

  async function handleSaveRadius() {
    if (!profile || !isValidPostalCode(serviceZip)) {
      setRadiusMessage("Please set a valid ZIP or postal code first.");
      return;
    }
    setRadiusSaving(true);
    setRadiusMessage("");

    const result = await updateInstallerProfile({
      installer_id: profile.id,
      service_zip: serviceZip,
      service_radius_miles: serviceRadius,
    });

    if (result.success) {
      setZipsCovered(result.zips_covered);
      setRadiusMessage(`Service area updated! Covering ${result.zips_covered.toLocaleString()} ZIP codes.`);
      setTimeout(() => setRadiusMessage(""), 4000);
    } else {
      setRadiusMessage(result.error || "Failed to update service area.");
    }
    setRadiusSaving(false);
  }

  async function handleAddZip() {
    if (!profile) return;
    const trimmed = newZipInput.trim();
    if (!isValidPostalCode(trimmed)) {
      setAddZipMessage("Please enter a valid ZIP or postal code.");
      return;
    }
    setAddZipSaving(true);
    setAddZipMessage("");

    const result = await addServiceZip(profile.id, trimmed);

    if (result.success) {
      setZipsCovered(result.zips_covered ?? zipsCovered);
      setManualZips((prev) => [{ zip: result.zip!, assigned_at: new Date().toISOString() }, ...prev]);
      setNewZipInput("");
      setAddZipMessage(
        `Added ${result.zip} (${result.distance} mi away${result.feeTierLabel ? ` · ${result.feeTierLabel} delivery fee` : ""}).`
      );
      setTimeout(() => setAddZipMessage(""), 5000);
    } else {
      setAddZipMessage(result.error || "Failed to add ZIP code.");
    }
    setAddZipSaving(false);
  }

  async function handleRemoveZip(zip: string) {
    if (!profile) return;
    setRemovingZip(zip);

    const result = await removeServiceZip(profile.id, zip);

    if (result.success) {
      setManualZips((prev) => prev.filter((z) => z.zip !== zip));
      setZipsCovered(result.zips_covered ?? zipsCovered);
    } else {
      setAddZipMessage(result.error || "Failed to remove ZIP code.");
    }
    setRemovingZip(null);
  }

  async function handleSaveDeliveryFees() {
    if (!profile) return;
    setDeliveryFeeSaving(true);
    setDeliveryFeeMessage("");

    const config: DeliveryFeeConfig = {
      enabled: deliveryFeeEnabled,
      tiers: deliveryTiers,
    };

    const indoorConfig = {
      enabled: indoorDeliveryEnabled,
      fee: indoorDeliveryFee,
    };

    const { error } = await supabase
      .from("profiles")
      .update({
        delivery_fee_config: config,
        indoor_delivery_fee_config: indoorConfig,
      })
      .eq("id", profile.id);

    if (error) {
      setDeliveryFeeMessage("Failed to save delivery fees.");
    } else {
      setDeliveryFeeMessage("Delivery fees saved!");
      setTimeout(() => setDeliveryFeeMessage(""), 3000);
    }
    setDeliveryFeeSaving(false);
  }

  async function handleSaveDepositConfig() {
    if (!profile) return;
    setDepositSaving(true);
    setDepositMessage("");

    // Validate: percentage must be >= 15
    if (depositType === "percentage" && depositValue < 15) {
      setDepositMessage("Minimum deposit is 15% to cover network lead fees.");
      setDepositSaving(false);
      return;
    }
    // Validate: flat must be > 0
    if (depositType === "flat" && depositValue <= 0) {
      setDepositMessage("Deposit amount must be greater than $0.");
      setDepositSaving(false);
      return;
    }

    // If it's the default (percentage, 15%), store null to use system default
    const isDefault = depositType === "percentage" && depositValue === 15;
    const config: DepositConfig | null = isDefault ? null : { type: depositType, value: depositValue };

    const { error } = await supabase
      .from("profiles")
      .update({ deposit_config: config })
      .eq("id", profile.id);

    if (error) {
      setDepositMessage("Failed to save deposit settings.");
    } else {
      setDepositMessage("Deposit settings saved!");
      setTimeout(() => setDepositMessage(""), 3000);
    }
    setDepositSaving(false);
  }

  async function handleToggleSalesTax() {
    if (!profile) return;
    setSalesTaxSaving(true);
    setSalesTaxMessage("");
    const newValue = !salesTaxEnabled;

    const { error } = await supabase
      .from("profiles")
      .update({ sales_tax_enabled: newValue })
      .eq("id", profile.id);

    if (error) {
      setSalesTaxMessage("Failed to update sales tax setting.");
    } else {
      setSalesTaxEnabled(newValue);
      setSalesTaxMessage(newValue ? "Sales tax enabled." : "Sales tax disabled.");
      setTimeout(() => setSalesTaxMessage(""), 3000);
    }
    setSalesTaxSaving(false);
  }

  function addDeliveryTier() {
    const lastMax = deliveryTiers.length > 0 ? deliveryTiers[deliveryTiers.length - 1].max_miles : 0;
    const newMax = Math.min(lastMax + 25, serviceRadius || 85);
    setDeliveryTiers([
      ...deliveryTiers,
      { max_miles: newMax, fee: 0, enabled: true, label: `${lastMax}-${newMax} mi` },
    ]);
  }

  function removeDeliveryTier(idx: number) {
    setDeliveryTiers(deliveryTiers.filter((_, i) => i !== idx));
  }

  function updateDeliveryTier(idx: number, updates: Partial<DeliveryFeeTier>) {
    setDeliveryTiers(deliveryTiers.map((t, i) => {
      if (i !== idx) return t;
      const updated = { ...t, ...updates };
      // Auto-update label based on distance
      const prevMax = idx > 0 ? deliveryTiers[idx - 1].max_miles : 0;
      updated.label = `${prevMax}-${updated.max_miles} mi`;
      return updated;
    }));
  }

  async function handleChangePassword() {
    // Validate inputs
    if (newPassword.length < 6) {
      setPasswordError("New password must be at least 6 characters.");
      return;
    }

    if (newPassword !== confirmPassword) {
      setPasswordError("Passwords do not match.");
      return;
    }

    setPasswordError("");
    setPasswordMessage("");
    setPasswordLoading(true);

    try {
      const { error: updateError } = await supabase.auth.updateUser({
        password: newPassword,
      });

      if (updateError) {
        setPasswordError(updateError.message);
      } else {
        setPasswordMessage("Password updated successfully!");
        // Clear form and close modal after a moment
        setTimeout(() => {
          setShowPasswordModal(false);
          setCurrentPassword("");
          setNewPassword("");
          setConfirmPassword("");
          setPasswordMessage("");
        }, 2000);
      }
    } catch {
      setPasswordError("Something went wrong. Please try again.");
    } finally {
      setPasswordLoading(false);
    }
  }

  // ═════════════════════════════════════════════════════════════════════════
  // RENDER
  // ═════════════════════════════════════════════════════════════════════════

  // Import icons for quick-access tiles
  const portfolioUrl = profile?.slug ? `/p/${profile.slug}` : null;
  // Shed and coop builders (not in the tote rack network): no service area,
  // delivery, rack pricing, portfolio or referral programs
  const builder = profile?.structure_only === true && !profile.slug?.trim() && !profile.service_zip?.trim();

  return (
    <div className="min-h-screen bg-slate-950">
      {/* ── Header ──────────────────────────────────────────────────────── */}
      <PageHeader
        title="Settings"
        subtitle={profile?.business_name || profile?.first_name || "Manage your account"}
        back={builder ? "/dashboard" : "/dashboard/more"}
      />

      <main className="mx-auto max-w-lg space-y-4 p-4 md:max-w-3xl lg:max-w-4xl">

        {/* ── Quick-Access Toolbar ─────────────────────────────────────── */}
        {profile?.slug && (
          <div className="grid grid-cols-3 gap-2">
            <ProQRCodeCard slug={profile.slug} businessName={profile.business_name || undefined} phone={profile.phone || undefined} avatarUrl={profile.avatar_url || undefined} />
            <a
              href={portfolioUrl!}
              target="_blank"
              rel="noopener noreferrer"
              className="flex flex-col items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800/80 p-3 text-stone-400 transition-all hover:border-yellow-400/40 hover:text-yellow-400"
            >
              <ExternalLink className="h-5 w-5" />
              <span className="text-[10px] font-bold uppercase tracking-wider">Portfolio</span>
            </a>
            {stripeChecking ? (
              <div data-tour="payouts" className="flex flex-col items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800/80 p-3 text-stone-500">
                <Loader2 className="h-5 w-5 animate-spin" />
                <span className="text-[10px] font-bold uppercase tracking-wider">Stripe</span>
              </div>
            ) : stripeStatus?.charges_enabled ? (
              <button
                data-tour="payouts"
                onClick={handleStripeDashboard}
                disabled={stripeLoading}
                className="flex flex-col items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800/80 p-3 text-stone-400 transition-all hover:border-yellow-400/40 hover:text-yellow-400 disabled:opacity-50"
              >
                {stripeLoading ? (
                  <Loader2 className="h-5 w-5 animate-spin" />
                ) : (
                  <CreditCard className="h-5 w-5" />
                )}
                <span className="text-[10px] font-bold uppercase tracking-wider">
                  {stripeLoading ? "Loading..." : "Stripe"}
                </span>
              </button>
            ) : (
              <button
                data-tour="payouts"
                onClick={handleStripeConnect}
                disabled={stripeLoading}
                className="flex flex-col items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800/80 p-3 text-stone-400 transition-all hover:border-yellow-400/40 hover:text-yellow-400 disabled:opacity-50"
              >
                {stripeLoading ? (
                  <Loader2 className="h-5 w-5 animate-spin" />
                ) : (
                  <CreditCard className="h-5 w-5" />
                )}
                <span className="text-[10px] font-bold uppercase tracking-wider">
                  {stripeLoading ? "Loading..." : "Payouts"}
                </span>
              </button>
            )}
          </div>
        )}
        {/* Stripe toolbar feedback */}
        {stripeMessage && (
          <p className={`text-center text-xs font-medium ${
            stripeMessage.includes("error") || stripeMessage.includes("Failed") || stripeMessage.includes("interrupted")
              ? "text-red-400"
              : "text-emerald-400"
          }`}>
            {stripeMessage}
          </p>
        )}
        {/* ── Tab Navigation ─────────────────────────────────────────── */}
        <nav className="flex gap-1 overflow-x-auto rounded-xl border border-slate-800 bg-slate-900 p-1">
          {(builder ? (["business", "pricing", "account"] as const) : (["business", "pricing", "portfolio", "account"] as const)).map((tab) => {
            const labels = { business: "Business", pricing: "Pricing", portfolio: "Portfolio", account: "Account" };
            return (
              <button key={tab} data-tour={`settings-tab-${tab}`} onClick={() => selectTab(tab)} className={`flex-1 whitespace-nowrap rounded-lg px-4 py-2.5 text-xs font-bold uppercase tracking-wider transition-colors ${activeTab === tab ? "bg-yellow-400 text-gray-950" : "text-stone-500 hover:text-white"}`}>
                {labels[tab]}
              </button>
            );
          })}
        </nav>

        {/* ═══════════════════════════════════════════════════════════════
            BUSINESS TAB
        ═══════════════════════════════════════════════════════════════ */}
        {activeTab === "business" && (<>

        {/* ── Personal & Business Info ──────────────────────────────── */}
        <div className="rounded-2xl border border-slate-800 bg-slate-900 p-5">
          <div className="mb-4 flex items-center gap-2">
            <User className="h-4 w-4 text-yellow-400" />
            <h2 className="text-sm font-bold uppercase tracking-wider text-white">Personal & Business Info</h2>
          </div>
          {/* Avatar with Upload */}
          <div data-tour="profile-photo" className="mb-5 flex items-center gap-4">
            <div className="relative">
              {/* Hidden file input */}
              <input
                ref={fileInputRef}
                type="file"
                accept="image/jpeg,image/png,image/gif,image/webp"
                onChange={handlePhotoUpload}
                className="hidden"
              />
              {/* Avatar display - strictly circular */}
              <div className="flex h-20 w-20 items-center justify-center overflow-hidden rounded-full border-2 border-slate-700 bg-slate-800">
                {avatarUrl ? (
                  <Image
                    src={avatarUrl}
                    alt="Avatar"
                    width={80}
                    height={80}
                    className="h-full w-full object-cover aspect-square rounded-full"
                  />
                ) : (
                  <User className="h-8 w-8 text-stone-600" />
                )}
              </div>
              {/* Upload button */}
              <button
                onClick={() => fileInputRef.current?.click()}
                disabled={uploadingPhoto}
                className="absolute bottom-0 right-0 flex h-7 w-7 items-center justify-center rounded-full border-2 border-slate-900 bg-slate-700 text-white transition-colors hover:bg-yellow-400 hover:text-gray-950 disabled:opacity-50"
                title="Change photo"
              >
                {uploadingPhoto ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Camera className="h-3.5 w-3.5" />
                )}
              </button>
            </div>
            <div className="text-sm">
              <p className="font-semibold text-white">
                {profile?.business_name || profile?.first_name || profile?.email}
              </p>
              <p className="text-stone-500">{profile?.email}</p>
              <button
                onClick={() => setShowPasswordModal(true)}
                className="mt-1 flex items-center gap-1 text-xs text-yellow-400 hover:text-yellow-300"
              >
                <KeyRound className="h-3 w-3" />
                Change Password
              </button>
            </div>
          </div>

          {/* Form Fields */}
          <div data-tour="profile-details" className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-[10px] font-bold uppercase tracking-wider text-stone-500">
                  First Name
                </label>
                <input
                  type="text"
                  value={firstName}
                  onChange={(e) => setFirstName(e.target.value)}
                  placeholder="John"
                  className="w-full rounded-lg border border-slate-700 bg-slate-800 px-3 py-2.5 text-sm text-white placeholder-stone-600 outline-none focus:border-yellow-400"
                />
              </div>
              <div>
                <label className="mb-1 block text-[10px] font-bold uppercase tracking-wider text-stone-500">
                  Last Name
                </label>
                <input
                  type="text"
                  value={lastName}
                  onChange={(e) => setLastName(e.target.value)}
                  placeholder="Doe"
                  className="w-full rounded-lg border border-slate-700 bg-slate-800 px-3 py-2.5 text-sm text-white placeholder-stone-600 outline-none focus:border-yellow-400"
                />
              </div>
            </div>

            <div className="grid gap-3 md:grid-cols-2">
              <div>
                <label className="mb-1 block text-[10px] font-bold uppercase tracking-wider text-stone-500">
                  Business Name
                </label>
                <input
                  type="text"
                  value={businessName}
                  onChange={(e) => setBusinessName(e.target.value)}
                  placeholder="Best Garage Solutions LLC"
                  className="w-full rounded-lg border border-slate-700 bg-slate-800 px-3 py-2.5 text-sm text-white placeholder-stone-600 outline-none focus:border-yellow-400"
                />
              </div>
              <div>
                <label className="mb-1 block text-[10px] font-bold uppercase tracking-wider text-stone-500">
                  Trade Name (DBA)
                </label>
                <input
                  type="text"
                  value={tradeName}
                  onChange={(e) => setTradeName(e.target.value)}
                  placeholder="Best Garage"
                  className="w-full rounded-lg border border-slate-700 bg-slate-800 px-3 py-2.5 text-sm text-white placeholder-stone-600 outline-none focus:border-yellow-400"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-[10px] font-bold uppercase tracking-wider text-stone-500">
                  Phone
                </label>
                <input
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="(555) 123-4567"
                  className="w-full rounded-lg border border-slate-700 bg-slate-800 px-3 py-2.5 text-sm text-white placeholder-stone-600 outline-none focus:border-yellow-400"
                />
              </div>
              <div>
                <label className="mb-1 block text-[10px] font-bold uppercase tracking-wider text-stone-500">
                  Service ZIP
                </label>
                <input
                  type="text"
                  autoCapitalize="characters"
                  maxLength={POSTAL_INPUT_MAX_LENGTH}
                  value={serviceZip}
                  onChange={(e) =>
                    setServiceZip(sanitizePostalInput(e.target.value))
                  }
                  placeholder="90210"
                  className="w-full rounded-lg border border-slate-700 bg-slate-800 px-3 py-2.5 text-sm text-white placeholder-stone-600 outline-none focus:border-yellow-400"
                />
              </div>
            </div>

            <div>
              <label className="mb-1 block text-[10px] font-bold uppercase tracking-wider text-stone-500">
                Street Address
              </label>
              <input
                type="text"
                value={addressLine1}
                onChange={(e) => setAddressLine1(e.target.value)}
                placeholder="1234 Main St"
                className="w-full rounded-lg border border-slate-700 bg-slate-800 px-3 py-2.5 text-sm text-white placeholder-stone-600 outline-none focus:border-yellow-400"
              />
              <p className="mt-0.5 text-[10px] text-stone-600">Used for delivery distance calculations</p>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-[10px] font-bold uppercase tracking-wider text-stone-500">
                  City <span className="text-red-400">*</span>
                </label>
                <input
                  type="text"
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  placeholder="Los Angeles"
                  className={`w-full rounded-lg border bg-slate-800 px-3 py-2.5 text-sm text-white placeholder-stone-600 outline-none focus:border-yellow-400 ${
                    !city.trim() ? "border-red-500/50" : "border-slate-700"
                  }`}
                />
              </div>
              <div>
                <label className="mb-1 block text-[10px] font-bold uppercase tracking-wider text-stone-500">
                  State <span className="text-red-400">*</span>
                </label>
                <input
                  type="text"
                  value={state}
                  onChange={(e) => setState(e.target.value)}
                  placeholder="CA"
                  maxLength={2}
                  className={`w-full rounded-lg border bg-slate-800 px-3 py-2.5 text-sm text-white placeholder-stone-600 outline-none focus:border-yellow-400 ${
                    !state.trim() ? "border-red-500/50" : "border-slate-700"
                  }`}
                />
              </div>
            </div>
          </div>

          <button
            onClick={handleSaveProfile}
            disabled={saving}
            className="mt-4 flex w-full items-center justify-center gap-2 rounded-lg bg-yellow-400 py-3 text-sm font-bold uppercase tracking-wider text-gray-950 transition-all hover:bg-yellow-300 disabled:opacity-50"
          >
            {saving ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Save className="h-4 w-4" />
            )}
            {saving ? "Saving..." : "Save Changes"}
          </button>

          {saveMessage && (
            <p
              className={`mt-2 text-center text-xs font-medium ${
                saveMessage.includes("Failed") ? "text-red-400" : "text-emerald-400"
              }`}
            >
              {saveMessage}
            </p>
          )}
        </div>

        {/* ── Service Area ─────────────────────────────────────────────── */}
        {!builder && (
        <div id="service-area" data-tour="service-area" className="scroll-mt-20 rounded-2xl border border-slate-800 bg-slate-900 p-5">
          <div className="mb-4 flex items-center gap-2">
            <Target className="h-4 w-4 text-yellow-400" />
            <h2 className="text-sm font-bold uppercase tracking-wider text-white">Service Area</h2>
            {serviceZip && <span className="ml-auto rounded-full bg-slate-800 px-2.5 py-0.5 text-[10px] font-bold text-stone-400">{serviceRadius} mi from {serviceZip}{zipsCovered ? ` · ${zipsCovered.toLocaleString()} ZIPs` : ""}</span>}
          </div>
          {/* Current ZIP Display */}
          <div className="mb-5 rounded-xl border border-slate-700 bg-slate-800/50 p-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-full bg-yellow-400/10">
                  <MapPin className="h-5 w-5 text-yellow-400" />
                </div>
                <div>
                  <p className="text-xs text-stone-500">Home Base ZIP / Postal Code</p>
                  <p className="text-lg font-bold text-white">
                    {serviceZip || "Not set"}
                  </p>
                </div>
              </div>
              {zipsCovered !== null && (
                <div className="text-right">
                  <p className="text-2xl font-black text-yellow-400">
                    {zipsCovered.toLocaleString()}
                  </p>
                  <p className="text-[10px] uppercase tracking-wider text-stone-500">
                    ZIP Codes
                  </p>
                </div>
              )}
            </div>
          </div>

          {/* Radius Slider */}
          <div className="mb-5">
            <div className="mb-3 flex items-center justify-between">
              <label className="text-xs font-bold uppercase tracking-wider text-stone-500">
                Service Radius
              </label>
              <span className="rounded-full bg-yellow-400/10 px-3 py-1 text-sm font-bold text-yellow-400">
                {serviceRadius} miles
              </span>
            </div>

            {/* Custom Slider Track */}
            <div className="relative">
              {/* Track background */}
              <div className="h-3 rounded-full bg-slate-700">
                {/* Filled portion */}
                <div
                  className="h-full rounded-full bg-gradient-to-r from-yellow-500 to-yellow-400"
                  style={{ width: `${((serviceRadius - 5) / 80) * 100}%` }}
                />
              </div>
              {/* Hidden range input */}
              <input
                type="range"
                min={5}
                max={85}
                step={5}
                value={serviceRadius}
                onChange={(e) => setServiceRadius(Number(e.target.value))}
                className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
              />
              {/* Custom thumb */}
              <div
                className="pointer-events-none absolute top-1/2 h-6 w-6 -translate-y-1/2 rounded-full border-4 border-yellow-400 bg-slate-900 shadow-lg transition-all"
                style={{ left: `calc(${((serviceRadius - 5) / 80) * 100}% - 12px)` }}
              />
            </div>

            {/* Preset Quick Buttons */}
            <div className="mt-4 flex flex-wrap gap-2">
              {[10, 25, 50, 75, 85].map((preset) => (
                <button
                  key={preset}
                  onClick={() => setServiceRadius(preset)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-bold transition-all ${
                    serviceRadius === preset
                      ? "bg-yellow-400 text-gray-950"
                      : "bg-slate-800 text-stone-400 hover:bg-slate-700 hover:text-white"
                  }`}
                >
                  {preset} mi
                </button>
              ))}
            </div>
          </div>

          {/* Visual Distance Reference */}
          <div className="mb-5 rounded-lg border border-slate-700 bg-slate-800/30 p-3">
            <p className="text-xs text-stone-400">
              <span className="font-semibold text-white">{serviceRadius} miles</span> ≈{" "}
              {serviceRadius <= 15
                ? "local neighborhood coverage"
                : serviceRadius <= 30
                ? "city-wide coverage"
                : serviceRadius <= 50
                ? "metro area coverage"
                : serviceRadius <= 75
                ? "regional coverage"
                : "multi-city / statewide coverage"}
            </p>
          </div>

          {/* Save Button */}
          <button
            onClick={handleSaveRadius}
            disabled={radiusSaving || !isValidPostalCode(serviceZip)}
            className="flex w-full items-center justify-center gap-2 rounded-lg bg-yellow-400 py-3 text-sm font-bold uppercase tracking-wider text-gray-950 transition-all hover:bg-yellow-300 disabled:opacity-50"
          >
            {radiusSaving ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Target className="h-4 w-4" />
            )}
            {radiusSaving ? "Updating..." : "Update Service Area"}
          </button>

          {radiusMessage && (
            <p
              className={`mt-2 text-center text-xs font-medium ${
                radiusMessage.includes("updated") ? "text-emerald-400" : "text-amber-400"
              }`}
            >
              {radiusMessage}
            </p>
          )}

          {!isValidPostalCode(serviceZip) ? (
            <p className="mt-2 text-center text-xs text-amber-400">
              Set your Service ZIP above to configure your service area.
            </p>
          ) : null}

          {/* Add Individual ZIP Codes */}
          {isValidPostalCode(serviceZip) && (
            <div className="mt-5 border-t border-slate-800 pt-5">
              <label className="mb-2 block text-xs font-bold uppercase tracking-wider text-stone-500">
                Add a Specific ZIP Code
              </label>
              <p className="mb-3 text-xs text-stone-500">
                Cover a customer outside your usual cluster. Capped at your service radius — or your farthest delivery fee tier, if that reaches further.
              </p>
              <div className="flex gap-2">
                <input
                  type="text"
                  autoCapitalize="characters"
                  maxLength={POSTAL_INPUT_MAX_LENGTH}
                  placeholder="ZIP / postal code"
                  value={newZipInput}
                  onChange={(e) => setNewZipInput(sanitizePostalInput(e.target.value))}
                  onKeyDown={(e) => { if (e.key === "Enter") handleAddZip(); }}
                  className="flex-1 rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-sm text-white placeholder-stone-500 focus:border-yellow-400 focus:outline-none"
                />
                <button
                  onClick={handleAddZip}
                  disabled={addZipSaving || !isValidPostalCode(newZipInput)}
                  className="flex shrink-0 items-center gap-1.5 rounded-lg bg-yellow-400 px-4 py-2 text-xs font-bold uppercase tracking-wider text-gray-950 transition-colors hover:bg-yellow-300 disabled:opacity-50"
                >
                  {addZipSaving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />}
                  Add
                </button>
              </div>

              {addZipMessage && (
                <p className={`mt-2 text-xs font-medium ${addZipMessage.startsWith("Added") ? "text-emerald-400" : "text-amber-400"}`}>
                  {addZipMessage}
                </p>
              )}

              {manualZips.length > 0 && (
                <div className="mt-4 flex flex-wrap gap-2">
                  {manualZips.map((mz) => (
                    <span
                      key={mz.zip}
                      className="flex items-center gap-1.5 rounded-full border border-slate-700 bg-slate-800/50 px-3 py-1.5 text-xs font-semibold text-stone-300"
                    >
                      {mz.zip}
                      <button
                        onClick={() => handleRemoveZip(mz.zip)}
                        disabled={removingZip === mz.zip}
                        className="text-stone-500 transition-colors hover:text-red-400 disabled:opacity-50"
                        title={`Remove ${mz.zip}`}
                      >
                        {removingZip === mz.zip ? <Loader2 className="h-3 w-3 animate-spin" /> : <X className="h-3 w-3" />}
                      </button>
                    </span>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
        )}
        </>)}

        {/* ═══════════════════════════════════════════════════════════════
            PRICING TAB
        ═══════════════════════════════════════════════════════════════ */}
        {activeTab === "pricing" && profile && (<div className="space-y-3">

        {/* ── Delivery Fee Tiers ───────────────────────────────────── */}
        {!builder && (<>
        <CollapsibleSection
          isOpen={activeSection === "delivery"}
          onToggle={toggleSection("delivery")}
          icon={Truck}
          title="Delivery Fees"
          description={deliveryFeeEnabled ? `${deliveryTiers.length} distance tier${deliveryTiers.length !== 1 ? "s" : ""} configured` : "Disabled — no delivery fees charged"}
        >
          {/* Master Toggle */}
          <div className="mb-4 flex items-center justify-between">
            <span className="text-xs font-semibold text-stone-400">Charge Delivery Fees</span>
            <button
              onClick={() => setDeliveryFeeEnabled(!deliveryFeeEnabled)}
              className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${
                deliveryFeeEnabled ? "bg-yellow-400" : "bg-slate-700"
              }`}
            >
              <span
                className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                  deliveryFeeEnabled ? "translate-x-6" : "translate-x-1"
                }`}
              />
            </button>
          </div>

          <p className="mb-4 text-xs text-stone-500">
            Charge delivery fees based on distance from your home base ZIP. Fees are added to the customer&apos;s total and are <span className="font-semibold text-stone-400">not subject to sales tax</span>.
          </p>

          {deliveryFeeEnabled && (
            <>
              {/* Tier List */}
              <div className="space-y-2">
                {deliveryTiers.map((tier, idx) => {
                  const prevMax = idx > 0 ? deliveryTiers[idx - 1].max_miles : 0;
                  return (
                    <div
                      key={idx}
                      className={`rounded-lg border p-3 transition-colors ${
                        tier.enabled
                          ? "border-slate-700 bg-slate-800"
                          : "border-slate-800 bg-slate-800/30 opacity-60"
                      }`}
                    >
                      <div className="flex items-center gap-3">
                        {/* Tier toggle */}
                        <button
                          onClick={() => updateDeliveryTier(idx, { enabled: !tier.enabled })}
                          className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors ${
                            tier.enabled ? "bg-yellow-400" : "bg-slate-600"
                          }`}
                        >
                          <span
                            className={`inline-block h-3 w-3 transform rounded-full bg-white transition-transform ${
                              tier.enabled ? "translate-x-5" : "translate-x-1"
                            }`}
                          />
                        </button>

                        {/* Distance label */}
                        <span className="text-xs font-semibold text-stone-400 whitespace-nowrap">
                          {prevMax}–
                        </span>

                        {/* Max miles input */}
                        <input
                          type="number"
                          min={prevMax + 1}
                          max={serviceRadius || 85}
                          value={tier.max_miles}
                          onChange={(e) => updateDeliveryTier(idx, { max_miles: e.target.value === "" ? 0 : Number(e.target.value) })}
                          onBlur={(e) => {
                            const v = Number(e.target.value);
                            if (!v || v <= prevMax) updateDeliveryTier(idx, { max_miles: prevMax + 1 });
                          }}
                          onFocus={(e) => e.target.select()}
                          className="w-16 rounded border border-slate-600 bg-slate-700 px-2 py-1 text-center text-xs font-bold text-white outline-none focus:border-yellow-400"
                        />
                        <span className="text-xs text-stone-500">mi</span>

                        <span className="text-xs text-stone-600 mx-1">=</span>

                        {/* Fee input */}
                        <div className="flex items-center gap-1">
                          <span className="text-xs font-bold text-stone-400">$</span>
                          <input
                            type="number"
                            min={0}
                            step={5}
                            value={tier.fee}
                            onChange={(e) => updateDeliveryTier(idx, { fee: e.target.value === "" ? 0 : Number(e.target.value) })}
                            onFocus={(e) => e.target.select()}
                            className="w-16 rounded border border-slate-600 bg-slate-700 px-2 py-1 text-center text-xs font-bold text-white outline-none focus:border-yellow-400"
                          />
                        </div>

                        {/* Delete tier */}
                        <button
                          onClick={() => removeDeliveryTier(idx)}
                          className="ml-auto rounded p-1 text-stone-600 transition-colors hover:bg-red-500/10 hover:text-red-400"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                      {tier.fee === 0 && tier.enabled && (
                        <p className="mt-1 ml-12 text-[10px] text-emerald-500">Free delivery</p>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Add Tier button */}
              <button
                onClick={addDeliveryTier}
                className="mt-3 flex w-full items-center justify-center gap-1.5 rounded-lg border border-dashed border-slate-700 py-2 text-xs font-semibold text-stone-500 transition-colors hover:border-yellow-400/50 hover:text-yellow-400"
              >
                <Plus className="h-3.5 w-3.5" />
                Add Distance Tier
              </button>

              {deliveryTiers.length === 0 && (
                <p className="mt-2 text-center text-xs text-stone-600">
                  No tiers yet. Add a distance tier to start charging delivery fees.
                </p>
              )}
            </>
          )}

          {/* ── Indoor Delivery Fee ─────────────────────────────── */}
          <div className="mt-6 border-t border-slate-700/50 pt-4">
            <h4 className="mb-2 text-[10px] font-bold uppercase tracking-widest text-zinc-400">
              Indoor Delivery Fee
            </h4>
            <p className="mb-3 text-xs text-stone-500">
              Charge an extra per-item fee when the customer wants a rack brought inside the home instead of the garage or driveway. This fee is assessed per rack.
            </p>

            {/* Toggle */}
            <div className="mb-3 flex items-center justify-between">
              <span className="text-xs font-semibold text-stone-400">Offer Indoor Delivery</span>
              <button
                onClick={() => setIndoorDeliveryEnabled(!indoorDeliveryEnabled)}
                className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${
                  indoorDeliveryEnabled ? "bg-yellow-400" : "bg-slate-700"
                }`}
              >
                <span
                  className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                    indoorDeliveryEnabled ? "translate-x-6" : "translate-x-1"
                  }`}
                />
              </button>
            </div>

            {indoorDeliveryEnabled && (
              <div className="flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-800 p-3">
                <span className="text-xs font-bold text-stone-400">$</span>
                <input
                  type="number"
                  min={0}
                  step={1}
                  value={indoorDeliveryFee}
                  onChange={(e) => setIndoorDeliveryFee(e.target.value === "" ? 0 : Number(e.target.value))}
                  onFocus={(e) => e.target.select()}
                  className="w-20 rounded border border-slate-600 bg-slate-700 px-2 py-1 text-center text-xs font-bold text-white outline-none focus:border-yellow-400"
                />
                <span className="text-xs text-stone-500">per item</span>
              </div>
            )}
          </div>

          {/* Save */}
          <button
            onClick={handleSaveDeliveryFees}
            disabled={deliveryFeeSaving}
            className="mt-4 flex w-full items-center justify-center gap-2 rounded-lg bg-yellow-400 py-3 text-sm font-bold uppercase tracking-wider text-gray-950 transition-all hover:bg-yellow-300 disabled:opacity-50"
          >
            {deliveryFeeSaving ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Truck className="h-4 w-4" />
            )}
            {deliveryFeeSaving ? "Saving..." : "Save Delivery Fees"}
          </button>

          {deliveryFeeMessage && (
            <p
              className={`mt-2 text-center text-xs font-medium ${
                deliveryFeeMessage.includes("saved") ? "text-emerald-400" : "text-red-400"
              }`}
            >
              {deliveryFeeMessage}
            </p>
          )}
        </CollapsibleSection>

        {/* ── Custom Pricing ────────────────────────────────────────── */}
        <CollapsibleSection
          isOpen={activeSection === "pricing"}
          onToggle={toggleSection("pricing")}
          icon={DollarSign}
          title="Custom Pricing"
          description="Override platform default prices for your customers"
          tourId="custom-pricing"
        >
          <div data-tour="custom-pricing-body">
            <PricingSettings userId={profile.id} embedded />
          </div>
        </CollapsibleSection>

        {/* ── Material Costs ──────────────────────────────────────── */}
        <CollapsibleSection
          isOpen={activeSection === "materials"}
          onToggle={toggleSection("materials")}
          icon={Package}
          title="Material Costs"
          description="Your wholesale costs for profit calculations"
        >
          <MaterialCostSettings userId={profile.id} embedded />
        </CollapsibleSection>

        </>)}

        {/* ── Customer Deposit ────────────────────────────────────── */}
        <CollapsibleSection
          isOpen={activeSection === "deposit"}
          onToggle={toggleSection("deposit")}
          icon={DollarSign}
          title="Customer Deposit"
          description={`${depositType === "percentage" ? `${depositValue}%` : `${__sym}${depositValue}`} deposit required at booking`}
        >

              <p className="mb-4 text-xs text-stone-500">
                Set how much your customers pay upfront when booking. Minimum is <span className="font-semibold text-stone-400">15%</span> to cover
                the network lead fee. You can require a higher percentage or a flat dollar amount.
              </p>

              {/* Deposit Type Selector */}
              <div className="mb-4 flex gap-2">
                <button
                  onClick={() => { setDepositType("percentage"); if (depositValue < 15) setDepositValue(15); }}
                  className={`flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-bold transition-colors ${
                    depositType === "percentage"
                      ? "bg-yellow-400 text-gray-950"
                      : "border border-slate-700 bg-slate-800 text-stone-400 hover:border-yellow-400/50"
                  }`}
                >
                  <Percent className="h-3.5 w-3.5" />
                  Percentage
                </button>
                <button
                  onClick={() => setDepositType("flat")}
                  className={`flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-bold transition-colors ${
                    depositType === "flat"
                      ? "bg-yellow-400 text-gray-950"
                      : "border border-slate-700 bg-slate-800 text-stone-400 hover:border-yellow-400/50"
                  }`}
                >
                  <DollarSign className="h-3.5 w-3.5" />
                  Flat Amount
                </button>
              </div>

              {/* Deposit Value Input */}
              <div className="rounded-lg border border-slate-700 bg-slate-800 p-4">
                <div className="flex items-center gap-3">
                  {depositType === "flat" && (
                    <span className="text-lg font-bold text-stone-400">$</span>
                  )}
                  <input
                    type="number"
                    min={depositType === "percentage" ? 15 : 1}
                    max={depositType === "percentage" ? 100 : 99999}
                    step={depositType === "percentage" ? 5 : 25}
                    value={depositValue}
                    onChange={(e) => setDepositValue(e.target.value === "" ? 0 : Number(e.target.value))}
                    onBlur={() => {
                      if (depositType === "percentage" && depositValue < 15) setDepositValue(15);
                      if (depositType === "flat" && depositValue < 1) setDepositValue(1);
                    }}
                    onFocus={(e) => e.target.select()}
                    className="w-24 rounded border border-slate-600 bg-slate-700 px-3 py-2 text-center text-lg font-bold text-white outline-none focus:border-yellow-400"
                  />
                  {depositType === "percentage" && (
                    <span className="text-lg font-bold text-stone-400">%</span>
                  )}
                  <span className="ml-2 text-xs text-stone-500">
                    {depositType === "percentage"
                      ? depositValue === 15
                        ? "Default — standard 15% deposit"
                        : `Customer pays ${depositValue}% of build total upfront`
                      : `Customer pays ${__sym}${depositValue} upfront (min 15% of total enforced)`
                    }
                  </span>
                </div>
                {depositType === "flat" && (
                  <p className="mt-2 text-[10px] text-amber-400/80">
                    If 15% of the build total exceeds this amount, the deposit will automatically increase to cover the network fee.
                  </p>
                )}
                {depositType === "percentage" && depositValue > 15 && (
                  <p className="mt-2 text-[10px] text-emerald-400/80">
                    You&apos;ll collect {depositValue}% upfront. The remaining {100 - depositValue}% is due at installation.
                  </p>
                )}
              </div>

              {/* Save */}
              <button
                onClick={handleSaveDepositConfig}
                disabled={depositSaving}
                className="mt-4 flex w-full items-center justify-center gap-2 rounded-lg bg-yellow-400 py-3 text-sm font-bold uppercase tracking-wider text-gray-950 transition-all hover:bg-yellow-300 disabled:opacity-50"
              >
                {depositSaving ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <DollarSign className="h-4 w-4" />
                )}
                {depositSaving ? "Saving..." : "Save Deposit Settings"}
              </button>

              {depositMessage && (
                <p
                  className={`mt-2 text-center text-xs font-medium ${
                    depositMessage.includes("saved") ? "text-emerald-400" : "text-red-400"
                  }`}
                >
                  {depositMessage}
                </p>
              )}
            </CollapsibleSection>

            {/* ── Sales Tax Toggle ─────────────────────────────────── */}
            <div className="rounded-xl border border-slate-800 bg-slate-900 p-5">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-slate-800">
                    <Percent className="h-4 w-4 text-stone-400" />
                  </div>
                  <div>
                    <p className="text-sm font-semibold text-white">Sales Tax</p>
                    <p className="text-[11px] text-stone-500">
                      {salesTaxEnabled
                        ? "Estimated tax shown to customers based on their state"
                        : "No sales tax added to customer quotes"}
                    </p>
                  </div>
                </div>
                <button
                  onClick={handleToggleSalesTax}
                  disabled={salesTaxSaving}
                  className={`relative inline-flex h-7 w-12 shrink-0 cursor-pointer items-center rounded-full transition-colors duration-200 focus:outline-none disabled:opacity-50 ${
                    salesTaxEnabled ? "bg-yellow-400" : "bg-slate-700"
                  }`}
                >
                  <span
                    className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform duration-200 ${
                      salesTaxEnabled ? "translate-x-6" : "translate-x-1"
                    }`}
                  />
                </button>
              </div>
              {salesTaxMessage && (
                <p
                  className={`mt-2 text-center text-xs font-medium ${
                    salesTaxMessage.includes("enabled") || salesTaxMessage.includes("disabled")
                      ? "text-emerald-400"
                      : "text-red-400"
                  }`}
                >
                  {salesTaxMessage}
                </p>
              )}
            </div>

            {/* ── Discount Codes ───────────────────────────────────── */}
            {!builder && (
            <CollapsibleSection
              isOpen={activeSection === "discounts"}
              onToggle={toggleSection("discounts")}
              icon={Tag}
              title="Discount Codes"
              description="Custom promo codes for your customers"
            >
              <DiscountCodesCard userId={profile.id} embedded />
            </CollapsibleSection>
            )}
        </div>)}

        {/* ═══════════════════════════════════════════════════════════════
            PORTFOLIO TAB
        ═══════════════════════════════════════════════════════════════ */}
        {activeTab === "portfolio" && (
          <div className="space-y-4">
            {profile?.slug ? (
              <>
                <PortfolioSection
                  userId={profile.id}
                  slug={profile.slug}
                  initialBio={profile.bio || ""}
                  initialInstagram={profile.instagram_url || ""}
                  initialFacebook={profile.facebook_url || ""}
                  initialPhotos={(profile.portfolio_photos as PortfolioPhoto[]) || []}
                  businessName={profile.business_name || undefined}
                  firstName={profile.first_name || undefined}
                  city={profile.city || undefined}
                  state={profile.state || undefined}
                />

                <div className="rounded-2xl border border-slate-800 bg-slate-900/50 p-5">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-3">
                      <div className="w-9 h-9 rounded-lg bg-yellow-400/10 flex items-center justify-center">
                        <svg className="w-4 h-4 text-yellow-400" fill="currentColor" viewBox="0 0 24 24">
                          <path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z" />
                        </svg>
                      </div>
                      <div>
                        <p className="text-sm font-bold text-white">Customer Reviews</p>
                        <p className="text-[11px] text-stone-500">
                          Show verified customer reviews on your portfolio page
                        </p>
                      </div>
                    </div>
                    <button
                      onClick={async () => {
                        if (!profile) return;
                        const newValue = !(profile.show_reviews ?? true);
                        const { toggleShowReviews } = await import("@/app/actions/reviews");
                        await toggleShowReviews(newValue);
                        setProfile({ ...profile, show_reviews: newValue });
                      }}
                      className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${
                        (profile.show_reviews ?? true) ? "bg-yellow-400" : "bg-slate-700"
                      }`}
                    >
                      <span
                        className={`inline-block h-4 w-4 rounded-full bg-white transition-transform ${
                          (profile.show_reviews ?? true) ? "translate-x-6" : "translate-x-1"
                        }`}
                      />
                    </button>
                  </div>
                </div>

                <ServicesSection
                  userId={profile.id}
                  initialServices={profile.services_config}
                />
              </>
            ) : (
              <div className="rounded-2xl border border-slate-800 bg-slate-900 p-8 text-center">
                <ExternalLink className="mx-auto mb-3 h-8 w-8 text-stone-600" />
                <p className="text-sm font-semibold text-white">Portfolio Not Available</p>
                <p className="mt-1 text-xs text-stone-500">Complete your Business profile to unlock portfolio, services, and reviews.</p>
              </div>
            )}
          </div>
        )}

        {/* ═══════════════════════════════════════════════════════════════
            ACCOUNT TAB
        ═══════════════════════════════════════════════════════════════ */}
        {activeTab === "account" && (
          <div className="space-y-4">
            {/* ── Push notifications for this device ─────────────── */}
            <PushSettingsCard />

            {/* ── Stripe Connect (Payouts) ──────────────────────────── */}
            <div className="rounded-2xl border border-slate-800 bg-slate-900 p-5">
              <div className="mb-4 flex items-center gap-2">
                <CreditCard className="h-4 w-4 text-[#635BFF]" />
                <h2 className="text-sm font-bold uppercase tracking-wider text-white">Payouts (Stripe Connect)</h2>
              </div>
          <div className="mb-4 rounded-xl border border-slate-700 bg-slate-800/50 p-4">
            <div className="flex items-center justify-between">
              <span className="text-sm text-stone-400">Payout Status</span>
              {stripeChecking ? (
                <span className="flex items-center gap-1.5 rounded-full bg-slate-700/50 px-3 py-1 text-xs font-bold text-stone-400">
                  <Loader2 className="h-3 w-3 animate-spin" />
                  Checking…
                </span>
              ) : stripeStatus?.charges_enabled ? (
                <span className="flex items-center gap-1.5 rounded-full bg-emerald-500/10 px-3 py-1 text-xs font-bold text-emerald-400">
                  <CheckCircle2 className="h-3 w-3" />
                  Connected
                </span>
              ) : stripeStatus?.details_submitted ? (
                <span className="flex items-center gap-1.5 rounded-full bg-amber-500/10 px-3 py-1 text-xs font-bold text-amber-400">
                  <AlertCircle className="h-3 w-3" />
                  Pending Verification
                </span>
              ) : (
                <span className="flex items-center gap-1.5 rounded-full bg-red-500/10 px-3 py-1 text-xs font-bold text-red-400">
                  <AlertCircle className="h-3 w-3" />
                  Not Connected
                </span>
              )}
            </div>
            <p className="mt-2 text-xs text-stone-500">
              {stripeChecking
                ? "Checking your payout status with Stripe…"
                : stripeStatus?.charges_enabled
                  ? "Your account is fully set up. Deposits from your leads will be sent directly to your bank."
                  : "Connect your Stripe account to receive deposits directly."}
            </p>
            {profile?.country === "CA" && (
              <p className="mt-2 text-xs text-stone-500">
                🇨🇦 Canadian account — customers are charged in <span className="font-semibold text-stone-300">CAD</span> and
                payouts land in your Canadian bank. Referral bounties are paid manually by our team.
              </p>
            )}
          </div>

          {stripeMessage && (
            <p
              className={`mb-3 text-xs font-medium ${
                stripeMessage.includes("completed")
                  ? "text-emerald-400"
                  : "text-amber-400"
              }`}
            >
              {stripeMessage}
            </p>
          )}

          {stripeChecking ? (
            <div className="flex w-full items-center justify-center gap-2 rounded-lg border border-slate-700 bg-slate-800 py-3 text-sm font-semibold text-stone-500">
              <Loader2 className="h-4 w-4 animate-spin" />
              Checking payout status…
            </div>
          ) : stripeStatus?.charges_enabled ? (
            <button
              onClick={handleStripeDashboard}
              disabled={stripeLoading}
              className="flex w-full items-center justify-center gap-2 rounded-lg border border-slate-700 bg-slate-800 py-3 text-sm font-semibold text-white transition-colors hover:bg-slate-700 disabled:opacity-50"
            >
              {stripeLoading ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <ExternalLink className="h-4 w-4" />
              )}
              Open Stripe Dashboard
            </button>
          ) : (
            <button
              onClick={handleStripeConnect}
              disabled={stripeLoading}
              className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#635BFF] py-3 text-sm font-bold uppercase tracking-wider text-white transition-all hover:bg-[#5851DB] disabled:opacity-50"
            >
              {stripeLoading ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <CreditCard className="h-4 w-4" />
              )}
              Setup Payouts
            </button>
          )}
              <p className="mt-2 text-center text-xs text-stone-500">
                By joining, I agree to the{" "}
                <a href="/legal/terms#contractor" target="_blank" className="underline hover:text-stone-300">
                  Contractor Agreement
                </a>.
              </p>
            </div>

            {/* ── Pro Upgrade Message ──────────────────────────────── */}
            {proMessage && (
              <div
                className={`rounded-xl border p-4 text-center ${
                  proMessage.includes("active")
                    ? "border-emerald-500/30 bg-emerald-500/10"
                    : "border-amber-500/30 bg-amber-500/10"
                }`}
              >
                <div className="flex items-center justify-center gap-2">
                  {proMessage.includes("active") ? (
                    <CheckCircle2 className="h-5 w-5 text-emerald-400" />
                  ) : (
                    <AlertCircle className="h-5 w-5 text-amber-400" />
                  )}
                  <p
                    className={`text-sm font-semibold ${
                      proMessage.includes("active")
                        ? "text-emerald-400"
                        : "text-amber-400"
                    }`}
                  >
                    {proMessage}
                  </p>
                </div>
              </div>
            )}

            {/* ── Pro Subscription ─────────────────────────────────── */}
            {profile && (
              <ProSubscriptionCard userId={profile.id} slug={profile.slug} />
            )}

            {/* ── Change Password ──────────────────────────────────── */}
            <div className="rounded-2xl border border-slate-800 bg-slate-900 p-5">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-slate-800">
                    <KeyRound className="h-4 w-4 text-stone-400" />
                  </div>
                  <div>
                    <p className="text-sm font-semibold text-white">Password</p>
                    <p className="text-[11px] text-stone-500">Update your account password</p>
                  </div>
                </div>
                <button
                  onClick={() => setShowPasswordModal(true)}
                  className="rounded-lg border border-slate-700 px-4 py-2 text-xs font-bold text-stone-400 transition-colors hover:border-yellow-400/50 hover:text-white"
                >
                  Change
                </button>
              </div>
            </div>

            {/* ── DIY plan earnings (only for installers who've received a split) ── */}
            <PlanEarningsCard />

            {/* ── Affiliate Program — Phase 2 + 4 ──────────────────── */}
            {/* Hidden for legacy partners (Joe Long et al.) — they still
                use the legacy Partner Portal block below. Phase 5 migrates
                them. For everyone else: render one of three states based
                on whether they have an agreement on file (active OR
                proposed) and the latest application status. */}
            {!profile?.is_partner && !builder && (
              <section className="overflow-hidden rounded-2xl border border-yellow-400/20 bg-gradient-to-br from-yellow-400/5 to-slate-900">
                <div className="p-5">
                  <div className="mb-3 flex items-center gap-2">
                    <Handshake className="h-4 w-4 text-yellow-400" />
                    <h2 className="text-xs font-bold uppercase tracking-wider text-yellow-400">
                      Refer Installers, Earn a Cut
                    </h2>
                  </div>

                  {/* Has an agreement (active or proposed) → portal CTA.
                      The portal page itself shows the "review your agreement"
                      branch when status='proposed', so a single link works
                      for both cases. */}
                  {affiliateHasAgreement && (
                    <>
                      <p className="mb-4 text-sm text-stone-400">
                        Your custom affiliate terms are private to you. Open the portal
                        to view your cut, your recruits, and your earnings.
                      </p>
                      <Link
                        href="/dashboard/affiliate/portal"
                        className="flex w-full items-center justify-center gap-2 rounded-lg bg-yellow-400 py-3 text-sm font-bold uppercase tracking-wider text-gray-950 transition-all hover:bg-yellow-300"
                      >
                        <Handshake className="h-4 w-4" />
                        Open Affiliate Portal
                      </Link>
                    </>
                  )}

                  {/* No agreement and no application yet → invite to apply. */}
                  {!affiliateHasAgreement && !affiliateApplication && (
                    <>
                      <p className="mb-4 text-sm text-stone-400">
                        Bring in installers you trust and earn a custom cut of their
                        subscription revenue. Each affiliate&rsquo;s terms are negotiated
                        individually — and only you ever see yours.
                      </p>
                      <Link
                        href="/dashboard/affiliate/apply"
                        className="flex w-full items-center justify-center gap-2 rounded-lg bg-yellow-400 py-3 text-sm font-bold uppercase tracking-wider text-gray-950 transition-all hover:bg-yellow-300"
                      >
                        <Handshake className="h-4 w-4" />
                        Apply to Be an Affiliate
                      </Link>
                    </>
                  )}

                  {/* Application states (only when no agreement is on file). */}
                  {!affiliateHasAgreement &&
                    affiliateApplication?.status === "pending" && (
                      <div className="rounded-lg border border-yellow-400/30 bg-slate-900 p-3">
                        <p className="text-sm font-bold text-white">
                          Application under review
                        </p>
                        <p className="mt-1 text-xs text-stone-400">
                          Submitted{" "}
                          {new Date(affiliateApplication.submitted_at).toLocaleDateString()}{" "}
                          &middot; We respond personally within 3 business days.
                        </p>
                      </div>
                    )}
                  {!affiliateHasAgreement &&
                    affiliateApplication?.status === "rejected" && (
                      <>
                        <p className="mb-3 text-sm text-stone-400">
                          Your last application wasn&rsquo;t a fit, but you&rsquo;re welcome to apply
                          again whenever circumstances change.
                        </p>
                        <Link
                          href="/dashboard/affiliate/apply"
                          className="flex w-full items-center justify-center gap-2 rounded-lg bg-yellow-400 py-3 text-sm font-bold uppercase tracking-wider text-gray-950 transition-all hover:bg-yellow-300"
                        >
                          Apply Again
                        </Link>
                      </>
                    )}
                  {!affiliateHasAgreement &&
                    affiliateApplication?.status === "withdrawn" && (
                      <>
                        <p className="mb-3 text-sm text-stone-400">
                          You withdrew your previous application. Re-apply any time.
                        </p>
                        <Link
                          href="/dashboard/affiliate/apply"
                          className="flex w-full items-center justify-center gap-2 rounded-lg bg-yellow-400 py-3 text-sm font-bold uppercase tracking-wider text-gray-950 transition-all hover:bg-yellow-300"
                        >
                          Apply Again
                        </Link>
                      </>
                    )}
                </div>
              </section>
            )}

            {/* ── Promoter Program ─────────────────────────────────── */}
            {/* Share build-plan links and earn an individualized cut of
                each plan sale, paid directly to your connected Stripe
                account. Renders one of three states based on whether the
                installer has an agreement on file (active/proposed) or an
                application in flight — same shape as the affiliate CTA. */}
            {!builder && (
            <section className="overflow-hidden rounded-2xl border border-yellow-400/20 bg-gradient-to-br from-yellow-400/5 to-slate-900">
              <div className="p-5">
                <div className="mb-3 flex items-center gap-2">
                  <Megaphone className="h-4 w-4 text-yellow-400" />
                  <h2 className="text-xs font-bold uppercase tracking-wider text-yellow-400">
                    Promote Build Plans, Earn a Cut
                  </h2>
                </div>

                {(promoterHasAgreement || isPromoter) && (
                  <>
                    <p className="mb-4 text-sm text-stone-400">
                      Your custom commission terms are private to you. Open the portal to
                      grab your share link and track your sales and earnings.
                    </p>
                    <Link
                      href="/dashboard/promoter/portal"
                      className="flex w-full items-center justify-center gap-2 rounded-lg bg-yellow-400 py-3 text-sm font-bold uppercase tracking-wider text-gray-950 transition-all hover:bg-yellow-300"
                    >
                      <Megaphone className="h-4 w-4" />
                      Open Promoter Portal
                    </Link>
                  </>
                )}

                {!promoterHasAgreement && !isPromoter && !promoterApplication && (
                  <>
                    <p className="mb-4 text-sm text-stone-400">
                      Share our build plans with your audience and earn a custom cut of
                      every sale you drive — paid directly to your connected Stripe
                      account. Each promoter&rsquo;s rate is negotiated individually.
                    </p>
                    <Link
                      href="/dashboard/promoter/apply"
                      className="flex w-full items-center justify-center gap-2 rounded-lg bg-yellow-400 py-3 text-sm font-bold uppercase tracking-wider text-gray-950 transition-all hover:bg-yellow-300"
                    >
                      <Megaphone className="h-4 w-4" />
                      Apply to Be a Promoter
                    </Link>
                  </>
                )}

                {!promoterHasAgreement &&
                  !isPromoter &&
                  promoterApplication?.status === "pending" && (
                    <div className="rounded-lg border border-yellow-400/30 bg-slate-900 p-3">
                      <p className="text-sm font-bold text-white">
                        Application under review
                      </p>
                      <p className="mt-1 text-xs text-stone-400">
                        Submitted{" "}
                        {new Date(promoterApplication.submitted_at).toLocaleDateString()}{" "}
                        &middot; We respond personally within 3 business days.
                      </p>
                    </div>
                  )}
                {!promoterHasAgreement &&
                  !isPromoter &&
                  promoterApplication?.status === "rejected" && (
                    <>
                      <p className="mb-3 text-sm text-stone-400">
                        Your last application wasn&rsquo;t a fit, but you&rsquo;re welcome to apply
                        again whenever circumstances change.
                      </p>
                      <Link
                        href="/dashboard/promoter/apply"
                        className="flex w-full items-center justify-center gap-2 rounded-lg bg-yellow-400 py-3 text-sm font-bold uppercase tracking-wider text-gray-950 transition-all hover:bg-yellow-300"
                      >
                        Apply Again
                      </Link>
                    </>
                  )}
                {!promoterHasAgreement &&
                  !isPromoter &&
                  promoterApplication?.status === "withdrawn" && (
                    <>
                      <p className="mb-3 text-sm text-stone-400">
                        You withdrew your previous application. Re-apply any time.
                      </p>
                      <Link
                        href="/dashboard/promoter/apply"
                        className="flex w-full items-center justify-center gap-2 rounded-lg bg-yellow-400 py-3 text-sm font-bold uppercase tracking-wider text-gray-950 transition-all hover:bg-yellow-300"
                      >
                        Apply Again
                      </Link>
                    </>
                  )}
              </div>
            </section>
            )}

            {/* ── Partner Portal (legacy partners — Elite Storage Systems) ── */}
            {profile?.is_partner && (
              <section className="overflow-hidden rounded-2xl border border-yellow-400/20 bg-gradient-to-br from-yellow-400/5 to-slate-900">
                <div className="p-5">
                  <div className="mb-3 flex items-center gap-2">
                    <Handshake className="h-4 w-4 text-yellow-400" />
                    <h2 className="text-xs font-bold uppercase tracking-wider text-yellow-400">
                      Affiliate Partner
                    </h2>
                  </div>
                  <p className="mb-4 text-sm text-stone-400">
                    View your referral dashboard, track commissions, and manage your installer network.
                  </p>
                  <Link
                    href="/dashboard/partner"
                    className="flex w-full items-center justify-center gap-2 rounded-lg bg-yellow-400 py-3 text-sm font-bold uppercase tracking-wider text-gray-950 transition-all hover:bg-yellow-300"
                  >
                    <Handshake className="h-4 w-4" />
                    Open Partner Portal
                  </Link>
                </div>
              </section>
            )}

            {/* ── Danger Zone ──────────────────────────────────────── */}
            <section className="rounded-2xl border border-red-900/50 bg-slate-900 p-6">
              <h2 className="mb-3 text-xs font-bold uppercase tracking-widest text-red-400">
                Danger Zone
              </h2>
              <p className="mb-4 text-xs text-stone-400">
                Deactivate your account. Your data will be preserved but your profile
                will be hidden from the platform.
              </p>

              {!showDeactivateConfirm ? (
                <button
                  onClick={() => setShowDeactivateConfirm(true)}
                  className="rounded-lg border border-red-800 bg-red-900/30 px-5 py-2.5 text-sm font-bold text-red-400 transition-all hover:bg-red-900/50"
                >
                  Deactivate Account
                </button>
              ) : (
                <div className="rounded-lg border border-red-700 bg-red-950/50 p-4">
                  <p className="mb-3 text-sm font-semibold text-red-300">
                    Are you sure? This will hide your profile from customers.
                  </p>
                  <div className="flex gap-2">
                    <button
                      onClick={async () => {
                        if (!profile?.id) return;
                        setDeactivating(true);
                        const result = await deactivateAccount(profile.id);
                        if (result.success) {
                          await supabase.auth.signOut();
                          window.location.href = "/";
                        } else {
                          setDeactivating(false);
                          setShowDeactivateConfirm(false);
                          setSaveMessage("Failed to deactivate: " + (result.error || "Unknown error"));
                        }
                      }}
                      disabled={deactivating}
                      className="flex items-center gap-2 rounded-lg bg-red-600 px-4 py-2 text-sm font-bold text-white transition-all hover:bg-red-500 disabled:opacity-50"
                    >
                      {deactivating && <Loader2 className="h-4 w-4 animate-spin" />}
                      {deactivating ? "Deactivating..." : "Yes, Deactivate"}
                    </button>
                    <button
                      onClick={() => setShowDeactivateConfirm(false)}
                      disabled={deactivating}
                      className="rounded-lg border border-slate-600 px-4 py-2 text-sm font-semibold text-stone-400 transition-all hover:bg-slate-800 disabled:opacity-50"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              )}
            </section>
          </div>
        )}
      </main>
      {/* ═══════════════════════════════════════════════════════════════════
          Change Password Modal
      ═══════════════════════════════════════════════════════════════════ */}
      {showPasswordModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-sm rounded-2xl border border-slate-700 bg-slate-900 p-6">
            {/* Modal Header */}
            <div className="mb-5 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <KeyRound className="h-5 w-5 text-yellow-400" />
                <h2 className="text-sm font-bold uppercase tracking-wider text-white">
                  Change Password
                </h2>
              </div>
              <button
                onClick={() => {
                  setShowPasswordModal(false);
                  setCurrentPassword("");
                  setNewPassword("");
                  setConfirmPassword("");
                  setPasswordError("");
                  setPasswordMessage("");
                }}
                className="rounded-lg p-1 text-stone-400 transition-colors hover:bg-slate-800 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Success Message */}
            {passwordMessage && (
              <div className="mb-4 flex items-center gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-3">
                <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                <p className="text-xs font-medium text-emerald-400">
                  {passwordMessage}
                </p>
              </div>
            )}

            {/* Form */}
            <div className="space-y-3">
              <div>
                <label className="mb-1 block text-[10px] font-bold uppercase tracking-wider text-stone-500">
                  New Password
                </label>
                <input
                  type="password"
                  value={newPassword}
                  onChange={(e) => {
                    setNewPassword(e.target.value);
                    setPasswordError("");
                  }}
                  placeholder="Min 6 characters"
                  className="w-full rounded-lg border border-slate-700 bg-slate-800 px-3 py-2.5 text-sm text-white placeholder-stone-600 outline-none focus:border-yellow-400"
                  autoComplete="new-password"
                />
              </div>

              <div>
                <label className="mb-1 block text-[10px] font-bold uppercase tracking-wider text-stone-500">
                  Confirm Password
                </label>
                <input
                  type="password"
                  value={confirmPassword}
                  onChange={(e) => {
                    setConfirmPassword(e.target.value);
                    setPasswordError("");
                  }}
                  placeholder="Re-enter password"
                  className="w-full rounded-lg border border-slate-700 bg-slate-800 px-3 py-2.5 text-sm text-white placeholder-stone-600 outline-none focus:border-yellow-400"
                  autoComplete="new-password"
                />
              </div>
            </div>

            {/* Error Message */}
            {passwordError && (
              <p className="mt-3 text-xs font-medium text-red-400">
                {passwordError}
              </p>
            )}

            {/* Buttons */}
            <div className="mt-5 flex gap-3">
              <button
                onClick={handleChangePassword}
                disabled={passwordLoading}
                className="flex flex-1 items-center justify-center gap-2 rounded-lg bg-yellow-400 py-2.5 text-sm font-bold uppercase tracking-wider text-gray-950 transition-all hover:bg-yellow-300 disabled:opacity-50"
              >
                {passwordLoading ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <KeyRound className="h-4 w-4" />
                )}
                {passwordLoading ? "Updating..." : "Update Password"}
              </button>
              <button
                onClick={() => {
                  setShowPasswordModal(false);
                  setCurrentPassword("");
                  setNewPassword("");
                  setConfirmPassword("");
                  setPasswordError("");
                  setPasswordMessage("");
                }}
                disabled={passwordLoading}
                className="rounded-lg border border-slate-600 px-4 py-2.5 text-sm font-semibold text-stone-400 transition-all hover:bg-slate-800 disabled:opacity-50"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
