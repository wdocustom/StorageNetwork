"use server";

import { getServiceClient } from "@/lib/supabase-server";
import { getAuthenticatedUser } from "@/lib/auth";
import {
  enforceActionRateLimit,
  RateLimitError,
} from "@/lib/server/action-rate-limit";

// ═══════════════════════════════════════════════════════════════════════════
// Photo Upload — Server action using service role key
// Ensures the job-photos bucket exists and handles upload server-side.
// ═══════════════════════════════════════════════════════════════════════════

const supabase = getServiceClient();

const BUCKET = "job-photos";

/** Ensure the storage bucket exists (idempotent) */
async function ensureBucket() {
  const { data } = await supabase.storage.getBucket(BUCKET);
  if (!data) {
    await supabase.storage.createBucket(BUCKET, {
      public: true,
      fileSizeLimit: 10 * 1024 * 1024, // 10MB
    });
  }
}

export interface PhotoUploadResult {
  success: boolean;
  publicUrl?: string;
  error?: string;
}

export async function uploadJobPhoto(
  leadId: string,
  formData: FormData
): Promise<PhotoUploadResult> {
  // SECURITY (H-3): cap per installer so a misbehaving client cannot fill
  // the job-photos bucket with junk and inflate storage costs.
  try {
    await enforceActionRateLimit({
      action: "photo-upload.uploadJobPhoto",
      limit: 30,
      window: "60 s",
      identify: "user",
    });
  } catch (err) {
    if (err instanceof RateLimitError) {
      return { success: false, error: err.message };
    }
    throw err;
  }

  try {
    const file = formData.get("photo") as File | null;
    if (!file) {
      return { success: false, error: "No file provided." };
    }
    if (!file.type.startsWith("image/")) {
      return { success: false, error: "That file isn't a photo." };
    }

    // Only the installer whose job it is can add its photo.
    const user = await getAuthenticatedUser();
    const { data: lead } = user
      ? await supabase.from("leads").select("installer_id").eq("id", leadId).maybeSingle()
      : { data: null };
    if (!user || lead?.installer_id !== user.id) {
      return { success: false, error: "Job not found." };
    }

    await ensureBucket();

    const ext = file.name.split(".").pop() || "jpg";
    const path = `${leadId}/${Date.now()}.${ext}`;

    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);

    const { error: uploadError } = await supabase.storage
      .from(BUCKET)
      .upload(path, buffer, {
        contentType: file.type,
        upsert: true,
      });

    if (uploadError) {
      console.error("[PhotoUpload] Upload error:", uploadError);
      return { success: false, error: uploadError.message };
    }

    const { data: urlData } = supabase.storage
      .from(BUCKET)
      .getPublicUrl(path);

    const publicUrl = urlData.publicUrl;

    // Save photo URL to lead record
    const { error: saveError } = await supabase
      .from("leads")
      .update({ photo_url: publicUrl })
      .eq("id", leadId);
    if (saveError) {
      console.error("[PhotoUpload] Save error:", saveError);
      return { success: false, error: "Couldn't save the photo. Please try again." };
    }

    return { success: true, publicUrl };
  } catch (err) {
    console.error("[PhotoUpload] Error:", err);
    return {
      success: false,
      error: err instanceof Error ? err.message : "Upload failed.",
    };
  }
}
