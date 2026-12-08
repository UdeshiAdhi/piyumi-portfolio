/* ============================================================
   PIYUMI ADHIKARI — ADMIN DASHBOARD LOGIC
   ============================================================ */
import { supabase, publicUrl, signedUrl, pathFromUrl } from "./supabase-client.js";
import { ALLOWED_IMAGES, ALLOWED_DOCS, MAX_IMAGE_MB, MAX_DOC_MB } from "./config.js";

/* ---------- helpers ---------- */
const $  = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (s = "") => String(s).replace(/[&<>"']/g, c => ({
  "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"
}[c]));

/* ---------- toast ---------- */
function toast(msg, type = "success") {
  const box = $("#toastBox");
  const el  = document.createElement("div");
  el.className = "toast-msg" + (type === "error" ? " error" : "");
  el.textContent = msg;
  box.appendChild(el);
  setTimeout(() => { el.style.opacity = "0"; setTimeout(() => el.remove(), 300); }, 3500);
}

/* ---------- confirm helper ---------- */
let confirmResolve = null;
const confirmModalEl = $("#confirmModal");
const confirmModal   = new bootstrap.Modal(confirmModalEl);
function confirmAction(title, msg) {
  $("#confirmTitle").textContent = title || "Delete?";
  $("#confirmMsg").textContent   = msg   || "This cannot be undone.";
  confirmModal.show();
  return new Promise(res => { confirmResolve = res; });
}
$("#confirmYes").addEventListener("click", () => {
  confirmModal.hide();
  confirmResolve?.(true);
});
confirmModalEl.addEventListener("hidden.bs.modal", () => {
  if (confirmResolve) { confirmResolve(false); confirmResolve = null; }
});

/* ============================================================
   AUTH
   ============================================================ */
const loginView     = $("#loginView");
const dashboardView = $("#dashboardView");

async function verifyAdmin(userId) {
  const { data, error } = await supabase
    .from("admins").select("user_id").eq("user_id", userId).maybeSingle();
  return !error && !!data;
}

async function routeBySession() {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) return showLogin();

  const ok = await verifyAdmin(session.user.id);
  if (!ok) {
    toast("Not authorized as admin.", "error");
    await supabase.auth.signOut();
    return showLogin();
  }
  showDashboard(session.user);
}

function showLogin() {
  loginView.hidden = false;
  dashboardView.hidden = true;
}
function showDashboard(user) {
  loginView.hidden = true;
  dashboardView.hidden = false;
  $("#adminEmail").textContent = user.email;
  $("#adminAvatar").textContent = (user.email || "A")[0].toUpperCase();
  Promise.all([
    loadStats(), loadRecentMessages(),
    loadEducation(), loadExperience(),
    loadProjects(), loadResearch(), loadDocuments(),
    loadLogos(), loadTools(), loadCV(),
    loadProfile(), loadSkills(), loadMessages(),
  ]).catch(console.error);
}

$("#loginForm").addEventListener("submit", async ev => {
  ev.preventDefault();
  const form   = ev.currentTarget;
  const status = $("#loginStatus");
  const btn    = form.querySelector("button[type=submit]");
  const data   = new FormData(form);

  status.className = "form-status";
  status.textContent = "";
  btn.disabled = true;
  btn.innerHTML = `<span class="spinner-border spinner-border-sm me-2"></span>Signing in…`;

  const { data: authData, error } = await supabase.auth.signInWithPassword({
    email:    data.get("email").toString().trim(),
    password: data.get("password").toString(),
  });

  btn.disabled = false;
  btn.innerHTML = `<i class="bi bi-shield-lock me-2"></i>Sign In`;

  if (error) {
    status.className = "form-status error";
    status.textContent = "Invalid email or password.";
    return;
  }

  const ok = await verifyAdmin(authData.user.id);
  if (!ok) {
    await supabase.auth.signOut();
    status.className = "form-status error";
    status.textContent = "This account has no admin access.";
    return;
  }

  showDashboard(authData.user);
});

$("#logoutBtn").addEventListener("click", async () => {
  await supabase.auth.signOut();
  showLogin();
});

$("#pwToggle").addEventListener("click", () => {
  const inp = $("#loginForm input[name=password]");
  const icon = $("#pwToggle i");
  if (inp.type === "password") { inp.type = "text";  icon.className = "bi bi-eye-slash"; }
  else                         { inp.type = "password"; icon.className = "bi bi-eye"; }
});

/* ============================================================
   PANEL NAVIGATION
   ============================================================ */
const panelTitles = {
  overview: "Overview",
  education: "Education",
  experience: "Experience",
  projects: "Projects",
  research: "Research",
  documents: "Documents",
  logos: "Logo Designs",
  cv: "My CV",
  tools: "Software Tools",
  profile: "Profile & Skills",
  messages: "Messages",
};

$$(".side-link").forEach(link => {
  link.addEventListener("click", ev => {
    ev.preventDefault();
    const id = link.dataset.panel;
    $$(".side-link").forEach(l => l.classList.toggle("active", l === link));
    $$(".panel").forEach(p => p.classList.toggle("active", p.id === "panel-" + id));
    $("#panelTitle").textContent = panelTitles[id] || id;
    $("#sidebar").classList.remove("open");
  });
});

$("#sidebarOpen").addEventListener("click", () => $("#sidebar").classList.add("open"));
$("#sidebarClose").addEventListener("click", () => $("#sidebar").classList.remove("open"));

$$("[data-open]").forEach(btn => {
  btn.addEventListener("click", () => {
    const modalId = btn.dataset.open;
    const form    = $("#" + modalId).querySelector("form");
    resetForm(form);
    new bootstrap.Modal($("#" + modalId)).show();
  });
});

function resetForm(form) {
  if (!form) return;
  form.reset();
  const hid = form.querySelector("input[name=id]");
  if (hid) hid.value = "";
  const preview = form.querySelector(".upload-thumb");
  if (preview) { preview.src = ""; preview.classList.remove("show"); }
  const prog = form.querySelector(".progress-wrap");
  if (prog) prog.hidden = true;
}

/* ============================================================
   FILE HELPERS
   ============================================================ */
const slug = s => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

function validateFile(file, isImage) {
  const allowed = isImage ? ALLOWED_IMAGES : ALLOWED_DOCS;
  const maxMB   = isImage ? MAX_IMAGE_MB : MAX_DOC_MB;
  if (!allowed.includes(file.type)) return `File type not allowed: ${file.type || "unknown"}`;
  if (file.size > maxMB * 1024 * 1024) return `File too large (max ${maxMB}MB)`;
  return null;
}

async function compressImage(file, maxW = 1600, quality = 0.85) {
  if (!file.type.startsWith("image/")) return file;
  if (file.size < 200 * 1024) return file;
  const bitmap = await createImageBitmap(file);
  const scale  = Math.min(1, maxW / bitmap.width);
  const canvas = document.createElement("canvas");
  canvas.width  = Math.round(bitmap.width  * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d").drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  return new Promise(res =>
    canvas.toBlob(b => res(new File([b], file.name, { type: "image/jpeg" })), "image/jpeg", quality)
  );
}

async function uploadWithProgress(bucket, file, path, progressEl, labelEl) {
  const wrap = progressEl?.closest(".progress-wrap");
  if (wrap) wrap.hidden = false;
  if (labelEl) labelEl.textContent = "Uploading...";
  if (progressEl) progressEl.style.width = "50%";

  const { data, error } = await supabase.storage
    .from(bucket)
    .upload(path, file, {
      cacheControl: '3600',
      upsert: true,
      contentType: file.type || 'application/pdf'
    });

  if (error) {
    if (wrap) wrap.hidden = true;
    throw new Error(error.message);
  }

  if (progressEl) progressEl.style.width = "100%";
  if (labelEl) labelEl.textContent = "100%";
  if (wrap) setTimeout(() => { wrap.hidden = true; }, 1000);
  
  return path;
}

async function safeDeleteFile(bucket, urlOrPath) {
  if (!urlOrPath) return;
  const path = pathFromUrl(urlOrPath) || urlOrPath;
  const { error } = await supabase.storage.from(bucket).remove([path]);
  if (error) console.warn("File delete warn:", error.message);
}

/* ============================================================
   OVERVIEW STATS
   ============================================================ */
async function loadStats() {
  const tables = [
    ["projects",      "statProjects"],
    ["research",      "statResearch"],
    ["documents",     "statDocs"],
    ["logo_designs",  "statLogos"],
    ["software_tools","statTools"],
  ];
  for (const [table, elId] of tables) {
    const { count } = await supabase.from(table).select("*", { count: "exact", head: true });
    $("#" + elId).textContent = count ?? "—";
  }
  const { data } = await supabase.from("cv").select("*").order("uploaded_at",{ascending:false}).limit(1).maybeSingle();
  $("#statCV").textContent = data ? (data.status === "published" ? "Published" : "Draft") : "None";
}

async function loadRecentMessages() {
  const { data, error } = await supabase
    .from("contact_messages").select("*")
    .order("created_at", { ascending: false }).limit(5);
  if (error) return;
  const tb = $("#recentMessages");
  if (!data?.length) { tb.innerHTML = `<tr><td colspan="4" class="muted text-center">No messages yet.</td></tr>`; return; }
  tb.innerHTML = data.map(m => `
    <tr>
      <td>${esc(m.name)}<br><span class="muted small">${esc(m.email)}</span></td>
      <td>${esc(m.subject || "—")}</td>
      <td class="muted small">${new Date(m.created_at).toLocaleDateString()}</td>
      <td><button class="btn-icon danger" data-msg-del="${m.id}"><i class="bi bi-trash"></i></button></td>
    </tr>`).join("");
  $$("[data-msg-del]").forEach(b => b.addEventListener("click", async () => {
    if (!await confirmAction("Delete message?", "This message will be removed.")) return;
    await supabase.from("contact_messages").delete().eq("id", b.dataset.msgDel);
    toast("Message deleted"); loadRecentMessages(); loadStats(); loadMessages();
  }));
}

/* ============================================================
   EDUCATION MANAGEMENT
   ============================================================ */
async function loadEducation() {
  const { data, error } = await supabase.from("education").select("*").order("sort_order");
  if (error) return;
  const list = $("#educationList");
  if (!data?.length) { list.innerHTML = `<p class="muted text-center p-4">No education added yet.</p>`; return; }

  list.innerHTML = data.map(e => `
    <div class="admin-item">
      <div class="admin-item-body">
        <h4>${esc(e.title)}</h4>
        <span class="muted small ms-2">${esc(e.institution)}</span><br>
        <span class="status-pill pub">${esc(e.period || "No date")}</span>
      </div>
      <div class="admin-item-actions">
        <button class="btn-icon" data-edit-edu="${e.id}"><i class="bi bi-pencil"></i></button>
        <button class="btn-icon danger" data-del-edu="${e.id}"><i class="bi bi-trash"></i></button>
      </div>
    </div>`).join("");

  $$("[data-edit-edu]").forEach(b => b.addEventListener("click", () => {
    const e = data.find(x => x.id === b.dataset.editEdu);
    openEducationModal(e);
  }));
  $$("[data-del-edu]").forEach(b => b.addEventListener("click", async () => {
    const e = data.find(x => x.id === b.dataset.delEdu);
    if (!await confirmAction("Delete Education?", `"${e.title}" will be removed.`)) return;
    await supabase.from("education").delete().eq("id", e.id);
    toast("Education deleted"); loadEducation();
  }));
}

function openEducationModal(e) {
  const form = $("#educationForm");
  resetForm(form);
  if (e) {
    form.querySelector("input[name=id]").value = e.id;
    form.querySelector("input[name=title]").value = e.title || "";
    form.querySelector("input[name=institution]").value = e.institution || "";
    form.querySelector("input[name=period]").value = e.period || "";
    form.querySelector("input[name=sort_order]").value = e.sort_order || 1;
  }
  new bootstrap.Modal($("#educationModal")).show();
}

$("#educationForm").addEventListener("submit", async ev => {
  ev.preventDefault();
  const form = ev.currentTarget;
  const fd   = new FormData(form);
  const id   = fd.get("id");
  const btn  = form.querySelector("button[type=submit]");

  btn.disabled = true;
  btn.innerHTML = `<span class="spinner-border spinner-border-sm me-2"></span>Saving…`;

  try {
    const payload = {
      title:       (fd.get("title") || "").toString().trim(),
      institution: (fd.get("institution") || "").toString().trim(),
      period:      (fd.get("period") || "").toString().trim() || null,
      sort_order:  parseInt(fd.get("sort_order")) || 1,
    };

    if (id) await supabase.from("education").update(payload).eq("id", id);
    else    await supabase.from("education").insert(payload);

    toast("Education saved");
    bootstrap.Modal.getInstance($("#educationModal")).hide();
    loadEducation();
  } catch (err) {
    console.error(err);
    toast(err.message, "error");
  } finally {
    btn.disabled = false;
    btn.textContent = "Save Education";
  }
});

/* ============================================================
   EXPERIENCE MANAGEMENT
   ============================================================ */
async function loadExperience() {
  const { data, error } = await supabase.from("experience").select("*").order("sort_order");
  if (error) return;
  const list = $("#experienceList");
  if (!data?.length) { list.innerHTML = `<p class="muted text-center p-4">No experience added yet.</p>`; return; }

  list.innerHTML = data.map(ex => `
    <div class="admin-item">
      <div class="admin-item-body">
        <h4>${esc(ex.role)}</h4>
        <span class="muted small ms-2">${esc(ex.company)}</span><br>
        <span class="status-pill pub">${esc(ex.duration || "No date")}</span>
      </div>
      <div class="admin-item-actions">
        <button class="btn-icon" data-edit-exp="${ex.id}"><i class="bi bi-pencil"></i></button>
        <button class="btn-icon danger" data-del-exp="${ex.id}"><i class="bi bi-trash"></i></button>
      </div>
    </div>`).join("");

  $$("[data-edit-exp]").forEach(b => b.addEventListener("click", () => {
    const ex = data.find(x => x.id === b.dataset.editExp);
    openExperienceModal(ex);
  }));
  $$("[data-del-exp]").forEach(b => b.addEventListener("click", async () => {
    const ex = data.find(x => x.id === b.dataset.delExp);
    if (!await confirmAction("Delete Experience?", `"${ex.role}" will be removed.`)) return;
    await supabase.from("experience").delete().eq("id", ex.id);
    toast("Experience deleted"); loadExperience();
  }));
}

function openExperienceModal(ex) {
  const form = $("#experienceForm");
  resetForm(form);
  if (ex) {
    form.querySelector("input[name=id]").value = ex.id;
    form.querySelector("input[name=role]").value = ex.role || "";
    form.querySelector("input[name=company]").value = ex.company || "";
    form.querySelector("input[name=duration]").value = ex.duration || "";
    form.querySelector("input[name=location]").value = ex.location || "";
    form.querySelector("input[name=sort_order]").value = ex.sort_order || 1;
    form.querySelector("textarea[name=bullet_points]").value = (ex.bullet_points || []).join(", ");
  }
  new bootstrap.Modal($("#experienceModal")).show();
}

$("#experienceForm").addEventListener("submit", async ev => {
  ev.preventDefault();
  const form = ev.currentTarget;
  const fd   = new FormData(form);
  const id   = fd.get("id");
  const btn  = form.querySelector("button[type=submit]");

  btn.disabled = true;
  btn.innerHTML = `<span class="spinner-border spinner-border-sm me-2"></span>Saving…`;

  try {
    const bpRaw = (fd.get("bullet_points") || "").toString();
    const bullet_points = bpRaw.split(",").map(s=>s.trim()).filter(Boolean);

    const payload = {
      role:          (fd.get("role") || "").toString().trim(),
      company:       (fd.get("company") || "").toString().trim(),
      duration:      (fd.get("duration") || "").toString().trim() || null,
      location:      (fd.get("location") || "").toString().trim() || null,
      sort_order:    parseInt(fd.get("sort_order")) || 1,
      bullet_points: bullet_points,
    };

    if (id) await supabase.from("experience").update(payload).eq("id", id);
    else    await supabase.from("experience").insert(payload);

    toast("Experience saved");
    bootstrap.Modal.getInstance($("#experienceModal")).hide();
    loadExperience();
  } catch (err) {
    console.error(err);
    toast(err.message, "error");
  } finally {
    btn.disabled = false;
    btn.textContent = "Save Experience";
  }
});

/* ============================================================
   PROJECTS
   ============================================================ */
async function loadProjects() {
  const { data, error } = await supabase.from("projects").select("*").order("sort_order");
  if (error) return;
  const list = $("#projectsList");
  if (!data?.length) { list.innerHTML = `<p class="muted text-center p-4">No projects yet.</p>`; return; }

  list.innerHTML = data.map(p => `
    <div class="admin-item">
      ${p.image_url ? `<img class="admin-item-thumb" src="${publicUrl('public-images', p.image_url)}" alt="">`
                    : `<div class="admin-item-thumb"></div>`}
      <div class="admin-item-body">
        <h4>${esc(p.title)}</h4>
        <span class="status-pill ${p.status === 'published' ? 'pub':'priv'}">${p.status}</span>
        <span class="muted small ms-2">${(p.technologies||[]).join(' · ')}</span>
      </div>
      <div class="admin-item-actions">
        <button class="btn-icon" data-edit-project="${p.id}"><i class="bi bi-pencil"></i></button>
        <button class="btn-icon" data-toggle-project="${p.id}" data-status="${p.status}">
          <i class="bi bi-${p.status === 'published' ? 'eye-slash' : 'eye'}"></i>
        </button>
        <button class="btn-icon danger" data-del-project="${p.id}"><i class="bi bi-trash"></i></button>
      </div>
    </div>`).join("");

  $$("[data-edit-project]").forEach(b => b.addEventListener("click", async () => {
    const p = data.find(x => x.id === b.dataset.editProject);
    openProjectModal(p);
  }));
  $$("[data-toggle-project]").forEach(b => b.addEventListener("click", async () => {
    const newStatus = b.dataset.status === "published" ? "unpublished" : "published";
    await supabase.from("projects").update({ status: newStatus }).eq("id", b.dataset.toggleProject);
    toast("Status updated"); loadProjects(); loadStats();
  }));
  $$("[data-del-project]").forEach(b => b.addEventListener("click", async () => {
    const p = data.find(x => x.id === b.dataset.delProject);
    if (!await confirmAction("Delete project?", `"${p.title}" will be removed.`)) return;
    if (p.image_url)     await safeDeleteFile("public-images", p.image_url);
    if (p.document_url)  await safeDeleteFile("documents",     p.document_url);
    if (Array.isArray(p.screenshots)) for (const s of p.screenshots) await safeDeleteFile("public-images", s);
    await supabase.from("projects").delete().eq("id", p.id);
    toast("Project deleted"); loadProjects(); loadStats();
  }));
}

function openProjectModal(p) {
  const form = $("#projectForm");
  resetForm(form);
  if (p) {
    form.querySelector("input[name=id]").value = p.id;
    form.querySelector("input[name=title]").value = p.title || "";
    form.querySelector("textarea[name=description]").value = p.description || "";
    form.querySelector("input[name=technologies]").value = (p.technologies || []).join(", ");
    form.querySelector("input[name=github_url]").value = p.github_url || "";
    form.querySelector("input[name=demo_url]").value = p.demo_url || "";
    form.querySelector("select[name=status]").value = p.status || "published";
    if (p.image_url) {
      const prev = form.querySelector(".upload-thumb");
      prev.src = publicUrl("public-images", p.image_url);
      prev.classList.add("show");
    }
  }
  new bootstrap.Modal($("#projectModal")).show();
}

$("#projectForm").addEventListener("submit", async ev => {
  ev.preventDefault();
  const form = ev.currentTarget;
  const fd   = new FormData(form);
  const id   = fd.get("id");
  const btn  = form.querySelector("button[type=submit]");
  const prog = form.querySelector(".progress-bar");

  btn.disabled = true;
  btn.innerHTML = `<span class="spinner-border spinner-border-sm me-2"></span>Saving…`;

  try {
    const payload = {
      title:        (fd.get("title") || "").toString().trim(),
      description:  (fd.get("description") || "").toString().trim(),
      technologies: (fd.get("technologies") || "").toString().split(",").map(s=>s.trim()).filter(Boolean),
      github_url:   (fd.get("github_url") || "").toString().trim() || null,
      demo_url:     (fd.get("demo_url")   || "").toString().trim() || null,
      status:       fd.get("status"),
    };

    const imgFile = fd.get("image");
    if (imgFile?.size) {
      const err = validateFile(imgFile, true);
      if (err) throw new Error(err);
      const compressed = await compressImage(imgFile);
      const path = `projects/${Date.now()}-${slug(payload.title)}.jpg`;
      await uploadWithProgress("public-images", compressed, path, prog);
      payload.image_url = path;
    }
    const docFile = fd.get("document");
    if (docFile?.size) {
      const err = validateFile(docFile, false);
      if (err) throw new Error(err);
      const path = `projects/${Date.now()}-${slug(payload.title)}-doc.${docFile.name.split(".").pop()}`;
      await uploadWithProgress("documents", docFile, path, prog);
      payload.document_url = path;
    }

    if (id) {
      await supabase.from("projects").update(payload).eq("id", id);
    } else {
      await supabase.from("projects").insert(payload);
    }
    toast("Project saved");
    bootstrap.Modal.getInstance($("#projectModal")).hide();
    loadProjects(); loadStats();
  } catch (err) {
    console.error(err);
    toast(err.message, "error");
  } finally {
    btn.disabled = false;
    btn.textContent = "Save Project";
  }
});

/* ============================================================
   RESEARCH
   ============================================================ */
async function loadResearch() {
  const { data, error } = await supabase.from("research").select("*").order("created_at",{ascending:false});
  if (error) return;
  const list = $("#researchList");
  if (!data?.length) { list.innerHTML = `<p class="muted text-center p-4">No research yet.</p>`; return; }

  list.innerHTML = data.map(r => `
    <div class="admin-item">
      <div class="admin-item-body">
        <h4>${esc(r.title)}</h4>
        <span class="status-pill ${r.status === 'published' ? 'pub':'priv'}">${r.status}</span>
        <span class="muted small ms-2">${esc(r.category || "—")}</span>
      </div>
      <div class="admin-item-actions">
        <button class="btn-icon" data-edit-research="${r.id}"><i class="bi bi-pencil"></i></button>
        <button class="btn-icon" data-toggle-research="${r.id}" data-status="${r.status}">
          <i class="bi bi-${r.status === 'published' ? 'eye-slash' : 'eye'}"></i>
        </button>
        <button class="btn-icon danger" data-del-research="${r.id}"><i class="bi bi-trash"></i></button>
      </div>
    </div>`).join("");

  $$("[data-edit-research]").forEach(b => b.addEventListener("click", () => {
    openResearchModal(data.find(x=>x.id===b.dataset.editResearch));
  }));
  $$("[data-toggle-research]").forEach(b => b.addEventListener("click", async () => {
    const s = b.dataset.status === "published" ? "unpublished" : "published";
    await supabase.from("research").update({status:s}).eq("id", b.dataset.toggleResearch);
    toast("Updated"); loadResearch(); loadStats();
  }));
  $$("[data-del-research]").forEach(b => b.addEventListener("click", async () => {
    const r = data.find(x=>x.id===b.dataset.delResearch);
    if (!await confirmAction("Delete research?", `"${r.title}" will be removed.`)) return;
    if (r.file_url) await safeDeleteFile("documents", r.file_url);
    await supabase.from("research").delete().eq("id", r.id);
    toast("Research deleted"); loadResearch(); loadStats();
  }));
}

function openResearchModal(r) {
  const form = $("#researchForm");
  resetForm(form);
  if (r) {
    form.querySelector("input[name=id]").value = r.id;
    form.querySelector("input[name=title]").value = r.title || "";
    form.querySelector("textarea[name=abstract]").value = r.abstract || "";
    form.querySelector("input[name=category]").value = r.category || "";
    form.querySelector("input[name=publication_date]").value = r.publication_date || "";
    form.querySelector("input[name=keywords]").value = (r.keywords||[]).join(", ");
    form.querySelector("input[name=external_url]").value = r.external_url || "";
    form.querySelector("select[name=status]").value = r.status || "unpublished";
  }
  new bootstrap.Modal($("#researchModal")).show();
}

$("#researchForm").addEventListener("submit", async ev => {
  ev.preventDefault();
  const form = ev.currentTarget;
  const fd   = new FormData(form);
  const id   = fd.get("id");
  const btn  = form.querySelector("button[type=submit]");
  const prog = form.querySelector(".progress-bar");

  btn.disabled = true;
  btn.innerHTML = `<span class="spinner-border spinner-border-sm me-2"></span>Saving…`;

  try {
    const payload = {
      title:            (fd.get("title") || "").toString().trim(),
      abstract:         (fd.get("abstract") || "").toString().trim(),
      category:         (fd.get("category") || "").toString().trim() || null,
      publication_date: (fd.get("publication_date") || "").toString() || null,
      keywords:         (fd.get("keywords") || "").toString().split(",").map(s=>s.trim()).filter(Boolean),
      external_url:     (fd.get("external_url") || "").toString().trim() || null,
      status:           fd.get("status"),
    };
    const file = fd.get("file");
    if (file?.size) {
      const err = validateFile(file, false);
      if (err) throw new Error(err);
      const path = `research/${Date.now()}-${slug(payload.title)}.${file.name.split(".").pop()}`;
      await uploadWithProgress("documents", file, path, prog);
      payload.file_url = path;
    }
    if (id) await supabase.from("research").update(payload).eq("id", id);
    else    await supabase.from("research").insert(payload);
    toast("Research saved");
    bootstrap.Modal.getInstance($("#researchModal")).hide();
    loadResearch(); loadStats();
  } catch (err) {
    console.error(err); toast(err.message, "error");
  } finally {
    btn.disabled = false; btn.textContent = "Save Research";
  }
});

/* ============================================================
   DOCUMENTS
   ============================================================ */
async function loadDocuments() {
  const { data, error } = await supabase.from("documents").select("*").order("created_at",{ascending:false});
  if (error) return;
  const list = $("#documentsList");
  if (!data?.length) { list.innerHTML = `<p class="muted text-center p-4">No documents yet.</p>`; return; }

  list.innerHTML = data.map(d => `
    <div class="admin-item">
      <div class="admin-item-body">
        <h4>${esc(d.title)}</h4>
        <span class="status-pill ${d.visibility === 'published' ? 'pub':'priv'}">${d.visibility}</span>
        <span class="muted small ms-2">${esc(d.category || "—")}</span>
      </div>
      <div class="admin-item-actions">
        <button class="btn-icon" data-edit-doc="${d.id}"><i class="bi bi-pencil"></i></button>
        <button class="btn-icon" data-toggle-doc="${d.id}" data-status="${d.visibility}">
          <i class="bi bi-${d.visibility === 'published' ? 'eye-slash' : 'eye'}"></i>
        </button>
        <button class="btn-icon danger" data-del-doc="${d.id}"><i class="bi bi-trash"></i></button>
      </div>
    </div>`).join("");

  $$("[data-edit-doc]").forEach(b => b.addEventListener("click", () => {
    openDocumentModal(data.find(x=>x.id===b.dataset.editDoc));
  }));
  $$("[data-toggle-doc]").forEach(b => b.addEventListener("click", async () => {
    const s = b.dataset.status === "published" ? "unpublished" : "published";
    await supabase.from("documents").update({visibility:s}).eq("id", b.dataset.toggleDoc);
    toast("Updated"); loadDocuments(); loadStats();
  }));
  $$("[data-del-doc]").forEach(b => b.addEventListener("click", async () => {
    const d = data.find(x=>x.id===b.dataset.delDoc);
    if (!await confirmAction("Delete document?", `"${d.title}" will be removed.`)) return;
    if (d.file_url) await safeDeleteFile("documents", d.file_url);
    await supabase.from("documents").delete().eq("id", d.id);
    toast("Document deleted"); loadDocuments(); loadStats();
  }));
}

function openDocumentModal(d) {
  const form = $("#documentForm");
  resetForm(form);
  if (d) {
    form.querySelector("input[name=id]").value = d.id;
    form.querySelector("input[name=title]").value = d.title || "";
    form.querySelector("textarea[name=description]").value = d.description || "";
    form.querySelector("input[name=category]").value = d.category || "";
    form.querySelector("select[name=visibility]").value = d.visibility || "unpublished";
  }
  new bootstrap.Modal($("#documentModal")).show();
}

$("#documentForm").addEventListener("submit", async ev => {
  ev.preventDefault();
  const form = ev.currentTarget;
  const fd   = new FormData(form);
  const id   = fd.get("id");
  const btn  = form.querySelector("button[type=submit]");
  const prog = form.querySelector(".progress-bar");

  btn.disabled = true;
  btn.innerHTML = `<span class="spinner-border spinner-border-sm me-2"></span>Saving…`;

  try {
    const payload = {
      title:       (fd.get("title") || "").toString().trim(),
      description: (fd.get("description") || "").toString().trim(),
      category:    (fd.get("category") || "").toString().trim() || null,
      visibility:  fd.get("visibility"),
    };
    const file = fd.get("file");
    if (file?.size) {
      const isImg = file.type.startsWith("image/");
      const err   = validateFile(file, isImg);
      if (err) throw new Error(err);
      const finalFile = isImg ? await compressImage(file) : file;
      const path = `documents/${Date.now()}-${slug(payload.title)}.${file.name.split(".").pop()}`;
      await uploadWithProgress("documents", finalFile, path, prog);
      payload.file_url = path;
      payload.file_type = file.type;
    }
    if (id) await supabase.from("documents").update(payload).eq("id", id);
    else    await supabase.from("documents").insert(payload);
    toast("Document saved");
    bootstrap.Modal.getInstance($("#documentModal")).hide();
    loadDocuments(); loadStats();
  } catch (err) {
    console.error(err); toast(err.message, "error");
  } finally {
    btn.disabled = false; btn.textContent = "Save Document";
  }
});

/* ============================================================
   LOGO DESIGNS
   ============================================================ */
async function loadLogos() {
  const { data, error } = await supabase.from("logo_designs").select("*").order("sort_order");
  if (error) return;
  const list = $("#logosList");
  if (!data?.length) { list.innerHTML = `<p class="muted text-center p-4">No logos yet.</p>`; return; }

  list.innerHTML = data.map(l => `
    <div class="admin-item">
      ${l.image_url ? `<img class="admin-item-thumb" src="${publicUrl('public-images', l.image_url)}" alt="">`
                    : `<div class="admin-item-thumb" style="display:grid;place-items:center;color:var(--muted)"><i class="bi bi-image"></i></div>`}
      <div class="admin-item-body">
        <h4>${esc(l.title)}</h4>
        <span class="status-pill ${l.status === 'published' ? 'pub':'priv'}">${l.status}</span>
      </div>
      <div class="admin-item-actions">
        <button class="btn-icon" data-edit-logo="${l.id}"><i class="bi bi-pencil"></i></button>
        <button class="btn-icon danger" data-del-logo="${l.id}"><i class="bi bi-trash"></i></button>
      </div>
    </div>`).join("");

  $$("[data-edit-logo]").forEach(b => b.addEventListener("click", () => {
    openLogoModal(data.find(x=>x.id===b.dataset.editLogo));
  }));
  $$("[data-del-logo]").forEach(b => b.addEventListener("click", async () => {
    const l = data.find(x=>x.id===b.dataset.delLogo);
    if (!await confirmAction("Delete logo?", `"${l.title}" will be removed.`)) return;
    if (l.image_url) await safeDeleteFile("public-images", l.image_url);
    await supabase.from("logo_designs").delete().eq("id", l.id);
    toast("Logo deleted"); loadLogos(); loadStats();
  }));
}

function openLogoModal(l) {
  const form = $("#logoForm");
  resetForm(form);
  if (l) {
    form.querySelector("input[name=id]").value = l.id;
    form.querySelector("input[name=title]").value = l.title || "";
    form.querySelector("input[name=category]").value = l.category || "Logo";
    form.querySelector("textarea[name=description]").value = l.description || "";
    form.querySelector("select[name=status]").value = l.status || "published";
    if (l.image_url) {
      const prev = form.querySelector(".upload-thumb");
      prev.src = publicUrl("public-images", l.image_url);
      prev.classList.add("show");
    }
  }
  new bootstrap.Modal($("#logoModal")).show();
}

$("#logoForm").addEventListener("submit", async ev => {
  ev.preventDefault();
  const form = ev.currentTarget;
  const fd   = new FormData(form);
  const id   = fd.get("id");
  const btn  = form.querySelector("button[type=submit]");
  const prog = form.querySelector(".progress-bar");

  btn.disabled = true;
  btn.innerHTML = `<span class="spinner-border spinner-border-sm me-2"></span>Saving…`;

  try {
    const payload = {
      title:       (fd.get("title") || "").toString().trim(),
      category:    (fd.get("category") || "").toString().trim() || "Logo",
      description: (fd.get("description") || "").toString().trim(),
      status:      fd.get("status"),
    };
    const file = fd.get("image");
    if (file?.size) {
      const err = validateFile(file, true);
      if (err) throw new Error(err);
      const compressed = await compressImage(file);
      const path = `logos/${Date.now()}-${slug(payload.title)}.jpg`;
      await uploadWithProgress("public-images", compressed, path, prog);
      payload.image_url = path;
    }
    if (id) await supabase.from("logo_designs").update(payload).eq("id", id);
    else    await supabase.from("logo_designs").insert(payload);
    toast("Logo saved");
    bootstrap.Modal.getInstance($("#logoModal")).hide();
    loadLogos(); loadStats();
  } catch (err) {
    console.error(err); toast(err.message, "error");
  } finally {
    btn.disabled = false; btn.textContent = "Save Logo";
  }
});

/* ============================================================
   SOFTWARE TOOLS
   ============================================================ */
async function loadTools() {
  const { data, error } = await supabase.from("software_tools").select("*").order("sort_order");
  if (error) return;
  const list = $("#toolsAdminList");
  if (!data?.length) { list.innerHTML = `<p class="muted text-center p-4">No tools yet.</p>`; return; }

  list.innerHTML = data.map(t => {
    const src = t.logo_url?.startsWith("http") ? t.logo_url : publicUrl("public-images", t.logo_url);
    return `
    <div class="admin-item">
      <img class="admin-item-thumb" src="${esc(src)}" alt="" onerror="this.style.opacity=.3">
      <div class="admin-item-body"><h4>${esc(t.name)}</h4></div>
      <div class="admin-item-actions">
        <button class="btn-icon" data-edit-tool="${t.id}"><i class="bi bi-pencil"></i></button>
        <button class="btn-icon danger" data-del-tool="${t.id}"><i class="bi bi-trash"></i></button>
      </div>
    </div>`;
  }).join("");

  $$("[data-edit-tool]").forEach(b => b.addEventListener("click", () => {
    openToolModal(data.find(x=>x.id===b.dataset.editTool));
  }));
  $$("[data-del-tool]").forEach(b => b.addEventListener("click", async () => {
    const t = data.find(x=>x.id===b.dataset.delTool);
    if (!await confirmAction("Delete tool?", `"${t.name}" will be removed.`)) return;
    if (t.logo_url && !t.logo_url.startsWith("http")) await safeDeleteFile("public-images", t.logo_url);
    await supabase.from("software_tools").delete().eq("id", t.id);
    toast("Tool deleted"); loadTools(); loadStats();
  }));
}

function openToolModal(t) {
  const form = $("#toolForm");
  resetForm(form);
  if (t) {
    form.querySelector("input[name=id]").value = t.id;
    form.querySelector("input[name=name]").value = t.name || "";
    form.querySelector("input[name=logo_url]").value = t.logo_url?.startsWith("http") ? t.logo_url : "";
    if (t.logo_url && !t.logo_url.startsWith("http")) {
      const prev = form.querySelector(".upload-thumb");
      prev.src = publicUrl("public-images", t.logo_url);
      prev.classList.add("show");
    }
  }
  new bootstrap.Modal($("#toolModal")).show();
}

$("#toolForm").addEventListener("submit", async ev => {
  ev.preventDefault();
  const form = ev.currentTarget;
  const fd   = new FormData(form);
  const id   = fd.get("id");
  const btn  = form.querySelector("button[type=submit]");
  const prog = form.querySelector(".progress-bar");

  btn.disabled = true;
  btn.innerHTML = `<span class="spinner-border spinner-border-sm me-2"></span>Saving…`;

  try {
    const payload = {
      name: (fd.get("name") || "").toString().trim(),
    };
    const urlIn = (fd.get("logo_url") || "").toString().trim();
    if (urlIn) payload.logo_url = urlIn;

    const file = fd.get("image");
    if (file?.size) {
      const err = validateFile(file, true);
      if (err) throw new Error(err);
      const compressed = await compressImage(file, 256);
      const path = `tools/${Date.now()}-${slug(payload.name)}.png`;
      await uploadWithProgress("public-images", compressed, path, prog);
      payload.logo_url = path;
    }
    if (id) await supabase.from("software_tools").update(payload).eq("id", id);
    else    await supabase.from("software_tools").insert(payload);
    toast("Tool saved");
    bootstrap.Modal.getInstance($("#toolModal")).hide();
    loadTools(); loadStats();
  } catch (err) {
    console.error(err); toast(err.message, "error");
  } finally {
    btn.disabled = false; btn.textContent = "Save Tool";
  }
});

/* ============================================================
   CV MANAGEMENT
   ============================================================ */
let currentCv = null;
async function loadCV() {
  const { data } = await supabase.from("cv").select("*")
    .order("uploaded_at", { ascending: false }).limit(1).maybeSingle();
  currentCv = data;
  const box = $("#cvStatusBox");
  if (!data) {
    box.innerHTML = `<span class="muted">No CV uploaded yet.</span>`;
    return;
  }
  box.innerHTML = `
    <strong>${esc(data.title || "CV")}</strong>
    <span class="status-pill ${data.status === 'published' ? 'pub':'priv'} ms-2">${data.status}</span>
    <div class="muted small mt-1">Uploaded ${new Date(data.uploaded_at).toLocaleString()}</div>`;
}

$("#cvFileInput").addEventListener("change", async ev => {
  const file = ev.target.files[0];
  if (!file) return;
  if (file.type !== "application/pdf") { toast("Only PDF allowed", "error"); return; }
  if (file.size > MAX_DOC_MB * 1024 * 1024) { toast(`File too large (max ${MAX_DOC_MB}MB)`, "error"); return; }

  const wrap  = $("#cvProgressWrap");
  const bar   = $("#cvProgressBar");
  const label = $("#cvProgressLabel");
  wrap.hidden = false;

  try {
    if (currentCv?.file_url) await safeDeleteFile("documents", currentCv.file_url);

    const path = `cv/${Date.now()}-piyumi-cv.pdf`;
    await uploadWithProgress("documents", file, path, bar, label);
    await supabase.from("cv").insert({
      title: "Piyumi Adhikari CV",
      file_url: path,
      status: "published",
    });
    await supabase.from("cv").delete().neq("file_url", path);
    toast("CV uploaded");
    loadCV(); loadStats();
  } catch (err) {
    console.error(err); toast(err.message, "error");
  } finally {
    wrap.hidden = true;
    bar.style.width = "0%";
    ev.target.value = "";
  }
});

$("#cvTogglePublish").addEventListener("click", async () => {
  if (!currentCv) return toast("Upload a CV first", "error");
  const next = currentCv.status === "published" ? "unpublished" : "published";
  await supabase.from("cv").update({ status: next }).eq("id", currentCv.id);
  toast(`CV ${next}`); loadCV(); loadStats();
});

$("#cvDeleteBtn").addEventListener("click", async () => {
  if (!currentCv) return;
  if (!await confirmAction("Delete CV?", "The current CV will be removed.")) return;
  if (currentCv.file_url) await safeDeleteFile("documents", currentCv.file_url);
  await supabase.from("cv").delete().eq("id", currentCv.id);
  toast("CV deleted"); loadCV(); loadStats();
});

/* ============================================================
   PROFILE + SKILLS
   ============================================================ */
async function loadProfile() {
  const { data } = await supabase.from("profiles").select("*").limit(1).maybeSingle();
  if (!data) return;
  const f = $("#profileForm");
  f.querySelector("input[name=full_name]").value = data.full_name || "";
  f.querySelector("input[name=headline]").value = data.headline || "";
  f.querySelector("textarea[name=hero_intro]").value = data.hero_intro || "";
  f.querySelector("textarea[name=about_text]").value = data.about_text || "";
  f.querySelector("input[name=email]").value = data.email || "";
  f.querySelector("input[name=phone1]").value = data.phone1 || "";
  f.querySelector("input[name=phone2]").value = data.phone2 || "";
  f.querySelector("input[name=address]").value = data.address || "";
  f.querySelector("input[name=linkedin_url]").value = data.linkedin_url || "";
  f.querySelector("input[name=github_url]").value = data.github_url || "";
  f.querySelector("input[name=interests]").value = (data.interests || []).join(", ");
  if (data.profile_image_url) {
    $("#profilePreview").src = publicUrl("public-images", data.profile_image_url);
  }
  f.dataset.profileId = data.id;
  f.dataset.currentImg = data.profile_image_url || "";
}

$("#profileForm").addEventListener("submit", async ev => {
  ev.preventDefault();
  const f = ev.currentTarget;
  const status = $("#profileStatus");
  const fd = new FormData(f);
  const id = f.dataset.profileId;
  const btn = f.querySelector("button[type=submit]");

  status.className = "form-status";
  status.textContent = "";
  btn.disabled = true;

  try {
    const payload = {
      full_name:   (fd.get("full_name") || "").toString().trim(),
      headline:    (fd.get("headline") || "").toString().trim(),
      hero_intro:  (fd.get("hero_intro") || "").toString().trim(),
      about_text:  (fd.get("about_text") || "").toString().trim(),
      email:       (fd.get("email") || "").toString().trim(),
      phone1:      (fd.get("phone1") || "").toString().trim(),
      phone2:      (fd.get("phone2") || "").toString().trim(),
      address:     (fd.get("address") || "").toString().trim(),
      linkedin_url:(fd.get("linkedin_url") || "").toString().trim(),
      github_url:  (fd.get("github_url") || "").toString().trim(),
      interests:   (fd.get("interests") || "").toString().split(",").map(s=>s.trim()).filter(Boolean),
    };

    const file = $("#profileImageInput").files[0];
    if (file) {
      const err = validateFile(file, true);
      if (err) throw new Error(err);
      const compressed = await compressImage(file, 800);
      const path = `profile/${Date.now()}-avatar.jpg`;
      await uploadWithProgress("public-images", compressed, path);
      if (f.dataset.currentImg) await safeDeleteFile("public-images", f.dataset.currentImg);
      payload.profile_image_url = path;
    }

    await supabase.from("profiles").update(payload).eq("id", id);
    status.className = "form-status success";
    status.textContent = "✓ Profile saved";
    toast("Profile updated");
    loadProfile();
  } catch (err) {
    console.error(err);
    status.className = "form-status error";
    status.textContent = err.message;
  } finally {
    btn.disabled = false;
  }
});

$("#profileImageInput").addEventListener("change", ev => {
  const file = ev.target.files[0];
  if (!file) return;
  const url = URL.createObjectURL(file);
  $("#profilePreview").src = url;
});

async function loadSkills() {
  const { data } = await supabase.from("skills").select("*")
    .order("category").order("sort_order");
  const box = $("#skillsAdminList");
  if (!data?.length) { box.innerHTML = `<p class="muted small">No skills yet.</p>`; return; }

  const grouped = data.reduce((a,s)=>{ (a[s.category] ||= []).push(s); return a; }, {});
  box.innerHTML = Object.entries(grouped).map(([cat, list]) => `
    <div class="mb-3">
      <div class="eyebrow">${esc(cat)}</div>
      <div class="d-flex flex-wrap gap-2 mt-2">
        ${list.map(s => `
          <span class="skill-chip d-inline-flex align-items-center gap-2">
            ${esc(s.name)}
            <button class="btn-icon danger" style="width:22px;height:22px" data-del-skill="${s.id}">
              <i class="bi bi-x"></i>
            </button>
          </span>`).join("")}
      </div>
    </div>`).join("");

  $$("[data-del-skill]").forEach(b => b.addEventListener("click", async () => {
    await supabase.from("skills").delete().eq("id", b.dataset.delSkill);
    toast("Skill removed"); loadSkills();
  }));
}

$("#skillForm").addEventListener("submit", async ev => {
  ev.preventDefault();
  const fd = new FormData(ev.currentTarget);
  const cat  = (fd.get("category")||"").toString().trim();
  const name = (fd.get("name")||"").toString().trim();
  if (!cat || !name) return;
  const { error } = await supabase.from("skills").insert({ category: cat, name });
  if (error) return toast(error.message, "error");
  ev.currentTarget.reset();
  toast("Skill added"); loadSkills();
});

/* ============================================================
   MESSAGES PANEL
   ============================================================ */
async function loadMessages() {
  const { data } = await supabase.from("contact_messages").select("*")
    .order("created_at", { ascending: false });
  const box = $("#messagesList");
  if (!data?.length) { box.innerHTML = `<p class="muted text-center p-4">No messages.</p>`; return; }

  box.innerHTML = data.map(m => `
    <div class="admin-item">
      <div class="admin-item-body">
        <h4>${esc(m.name)} <span class="muted small">· ${esc(m.email)}</span></h4>
        <div class="muted small">${esc(m.subject || "No subject")} · ${new Date(m.created_at).toLocaleString()}</div>
        <p class="mt-2 mb-0">${esc(m.message)}</p>
      </div>
      <div class="admin-item-actions">
        <button class="btn-icon danger" data-del-msg="${m.id}"><i class="bi bi-trash"></i></button>
      </div>
    </div>`).join("");

  $$("[data-del-msg]").forEach(b => b.addEventListener("click", async () => {
    if (!await confirmAction("Delete message?", "This message will be removed.")) return;
    await supabase.from("contact_messages").delete().eq("id", b.dataset.delMsg);
    toast("Deleted"); loadMessages(); loadStats();
  }));
}

/* ============================================================
   MODAL PREVIEW THUMBS
   ============================================================ */
$$("input[type=file]").forEach(inp => {
  inp.addEventListener("change", ev => {
    const form = ev.target.closest("form");
    const prev = form?.querySelector(".upload-thumb[data-preview='" + ev.target.name + "']");
    if (!prev) return;
    const file = ev.target.files[0];
    if (file) { prev.src = URL.createObjectURL(file); prev.classList.add("show"); }
  });
});

/* ============================================================
   AUTH STATE
   ============================================================ */
supabase.auth.onAuthStateChange((event) => {
  if (event === "SIGNED_OUT") showLogin();
});

/* ============================================================
   BOOT
   ============================================================ */
routeBySession();
