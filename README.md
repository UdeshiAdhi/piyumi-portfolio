# Piyumi Udeshika Adhikari — Portfolio

Premium emerald-green dark portfolio with Supabase backend.

## 1. Setup
1. Create a Supabase project.
2. Run `sql/schema.sql` in the SQL editor.
3. Create storage buckets `public-images` (public) and `documents` (private).
4. Run the storage-policy SQL block from the README/schema.
5. Auth → Add user (your admin email + strong password). Insert UUID into `public.admins`.
6. Edit `js/config.js` with your Project URL + anon key.
7. Run the seed SQL to prefill content.

## 2. Local dev
Serve the folder with any static server:
    npx serve .
   (Do **not** open index.html via file:// — ES modules need http.)

## 3. Deploy — GitHub Pages
1. Push repo to GitHub.
2. Settings → Pages → Deploy from branch → `main` / root.
3. Your site lives at `https://<user>.github.io/<repo>/`.
4. Add that URL in Supabase → Authentication → URL Configuration → Site URL + Redirect URLs.

## 4. Security notes
- RLS on every table; admin = only users in `public.admins`.
- `documents` bucket is private; the site uses signed URLs for published files only.
- anon key is public by design; **never** commit the service_role key.
- Uploads limited by MIME type + size in client, and by bucket policy server-side.

## 5. Replace content
Everything is edited from `/admin/` after logging in — projects, research, logos, documents, CV, tools, profile, skills.
