import { createClient } from "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm";
import { SUPABASE_URL, SUPABASE_ANON_KEY } from "./config.js";

if (!SUPABASE_URL || !SUPABASE_ANON_KEY) {
  console.error("Supabase URL or Key is missing in config.js!");
}

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
  global: {
    headers: {
      apikey: SUPABASE_ANON_KEY // 👈 මේක තමයි අලුතෙන් එකතු කළේ
    }
  }
});

/* ---- helpers used by public site and admin ---- */

export function publicUrl(bucket, path) {
  if (!path) return "";
  if (path.startsWith("http")) return path;
  return supabase.storage.from(bucket).getPublicUrl(path).data.publicUrl;
}

export async function signedUrl(path, expiresIn = 3600) {
  if (!path) return "";
  const { data, error } = await supabase.storage
    .from("documents").createSignedUrl(path, expiresIn);
  if (error) { console.error(error); return ""; }
  return data.signedUrl;
}

export function pathFromUrl(url) {
  try {
    const u = new URL(url);
    const parts = u.pathname.split("/storage/v1/object/");
    if (parts.length < 2) return null;
    return parts[1].replace(/^public\//, "").replace(/^sign\//, "");
  } catch { return null; }
}
