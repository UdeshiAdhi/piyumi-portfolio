/* ==========================================================
   CONFIG — safe to commit. The anon key is PUBLIC by design.
   NEVER put the service_role key here.
   ========================================================== */
export const SUPABASE_URL = "https://wivbzfublcjijaslqwzx.supabase.co";
export const SUPABASE_ANON_KEY = "sb_publishable_keKcgEK8TCoDa4fAeOqLww_7VDW5cVb";

/* Upload limits (must match Supabase dashboard settings) */
export const MAX_IMAGE_MB = 5;
export const MAX_DOC_MB   = 15;
export const ALLOWED_IMAGES = ["image/jpeg","image/png","image/webp"];
export const ALLOWED_DOCS   = [
  "application/pdf",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
];
