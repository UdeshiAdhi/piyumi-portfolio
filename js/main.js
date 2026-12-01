/* ============================================================
   PIYUMI ADHIKARI — PUBLIC SITE LOGIC
   ============================================================ */
import { supabase, publicUrl, signedUrl, pathFromUrl } from "./supabase-client.js";

/* ---------- helpers ---------- */
const $  = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
const esc = (s = "") => String(s).replace(/[&<>"']/g, c => ({
  "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"
}[c]));

/* ============================================================
   1. NAVBAR + BACK TO TOP
   ============================================================ */
const nav = $("#siteNav");
const btt = $("#backToTop");

window.addEventListener("scroll", () => {
  const y = window.scrollY;
  nav.classList.toggle("scrolled", y > 30);
  btt.classList.toggle("show", y > 500);

  // active nav link
  let current = "";
  $$("section[id], header[id]").forEach(sec => {
    if (y >= sec.offsetTop - 120) current = sec.id;
  });
  $$(".navbar-nav .nav-link").forEach(a => {
    a.classList.toggle("active", a.getAttribute("href") === "#" + current);
  });
});

btt.addEventListener("click", () => window.scrollTo({ top: 0, behavior: "smooth" }));

// close mobile menu on link click
$$(".navbar-nav .nav-link").forEach(a => {
  a.addEventListener("click", () => {
    const bs = bootstrap.Collapse.getInstance($("#navMenu"));
    if (bs) bs.hide();
  });
});

$("#year").textContent = new Date().getFullYear();

/* ============================================================
   2. LOAD PROFILE (hero, about, contact, social)
   ============================================================ */
async function loadProfile() {
  const { data, error } = await supabase.from("profiles").select("*").limit(1).maybeSingle();
  if (error || !data) return console.warn("profile:", error);

  // hero
  $("#heroSub").textContent = data.headline || $("#heroSub").textContent;
  $("#heroIntro").textContent = data.hero_intro || $("#heroIntro").textContent;

  if (data.profile_image_url) {
    const img = $("#heroProfileImg");
    img.src = publicUrl("public-images", data.profile_image_url);
    img.alt = data.full_name || "Profile";
  }

  // about
  $("#aboutText").textContent = data.about_text || $("#aboutText").textContent;
  $("#aboutAddress").textContent = data.address || "Sri Lanka";
  $("#aboutEmail").textContent = data.email || "—";
  if (data.email) $("#aboutEmail").href = "mailto:" + data.email;

  // contact
  const cEmail = $("#contactEmail");
  cEmail.querySelector("span").textContent = data.email || "—";
  if (data.email) cEmail.href = "mailto:" + data.email;

  const cPhone = $("#contactPhone1");
  const p1 = data.phone1 || "";
  cPhone.querySelector("span").textContent = [p1, data.phone2].filter(Boolean).join(" / ") || "—";
  if (p1) cPhone.href = "tel:" + p1.replace(/\s+/g, "");

  $("#contactAddress").textContent = data.address || "—";

  if (data.linkedin_url) $("#contactLinkedin").href = data.linkedin_url;
  if (data.github_url)   $("#contactGithub").href   = data.github_url;

  // social icons (hero + footer)
  bindSocial("#socialLinkedin", data.linkedin_url);
  bindSocial("#socialGithub",   data.github_url);
  bindSocial("#footLinkedin",   data.linkedin_url);
  bindSocial("#footGithub",     data.github_url);

  bindMail("#socialEmail", data.email);
  bindMail("#footEmail",   data.email);
  bindTel("#footPhone",    data.phone1);

  // interests
  const grid = $("#interestsGrid");
  if (Array.isArray(data.interests)) {
    const icons = ["code-slash","globe2","briefcase","database","shield-lock","pc-display","palette"];
    grid.innerHTML = data.interests.map((it, i) =>
      `<div class="interest-chip"><i class="bi bi-${icons[i % icons.length]}"></i>${esc(it)}</div>`
    ).join("");
  }
}

function bindSocial(sel, url) {
  const el = $(sel);
  if (!el) return;
  if (url) el.href = url; else el.style.display = "none";
}
function bindMail(sel, email) {
  const el = $(sel);
  if (!el) return;
  if (email) el.href = "mailto:" + email; else el.style.display = "none";
}
function bindTel(sel, phone) {
  const el = $(sel);
  if (!el) return;
  if (phone) el.href = "tel:" + phone.replace(/\s+/g, ""); else el.style.display = "none";
}

/* ============================================================
   3. EDUCATION TIMELINE
   ============================================================ */
async function loadEducation() {
  const { data, error } = await supabase
    .from("education")
    .select("*")
    .order("sort_order", { ascending: true });
  if (error || !data) return;

  $("#educationTimeline").innerHTML = data.map(e => `
    <div class="tl-item">
      <div class="tl-dot"></div>
      <div class="tl-date">${esc(e.period || "")}</div>
      <h3 class="tl-title">${esc(e.title)}</h3>
      <div class="tl-org">${esc(e.institution)}</div>
      ${e.note ? `<div class="tl-note">${esc(e.note)}</div>` : ""}
    </div>
  `).join("");
}

/* ============================================================
   4. EXPERIENCE TIMELINE
   ============================================================ */
async function loadExperience() {
  const { data, error } = await supabase
    .from("experience")
    .select("*")
    .order("sort_order", { ascending: true });
  if (error || !data) return;

  $("#experienceTimeline").innerHTML = data.map(e => `
    <div class="tl-item">
      <div class="tl-dot"></div>
      <div class="tl-date">${esc(e.duration || "")}</div>
      <h3 class="tl-title">${esc(e.role)}</h3>
      <div class="tl-org">${esc(e.company)}${e.location ? " · " + esc(e.location) : ""}</div>
      ${Array.isArray(e.bullet_points) && e.bullet_points.length ? `
        <ul class="tl-list">${e.bullet_points.map(b => `<li>${esc(b)}</li>`).join("")}</ul>` : ""}
    </div>
  `).join("");
}

/* ============================================================
   5. SKILLS
   ============================================================ */
async function loadSkills() {
  const { data, error } = await supabase
    .from("skills")
    .select("*")
    .order("category", { ascending: true })
    .order("sort_order", { ascending: true });
  if (error || !data) return;

  const grouped = data.reduce((acc, s) => {
    (acc[s.category] ||= []).push(s.name);
    return acc;
  }, {});

  $("#skillsGrid").innerHTML = Object.entries(grouped).map(([cat, names]) => `
    <div class="col-md-6 col-lg-4">
      <div class="skill-card">
        <h5>${esc(cat)}</h5>
        <div class="skill-chips">
          ${names.map(n => `<span class="skill-chip">${esc(n)}</span>`).join("")}
        </div>
      </div>
    </div>
  `).join("");
}

/* ============================================================
   6. SOFTWARE TOOLS
   ============================================================ */
async function loadTools() {
  const { data, error } = await supabase
    .from("software_tools")
    .select("*")
    .order("sort_order", { ascending: true });
  if (error || !data) return;

  $("#toolsGrid").innerHTML = data.map(t => {
    const src = t.logo_url?.startsWith("http")
      ? t.logo_url
      : publicUrl("public-images", t.logo_url);
    return `
      <div class="tool-card">
        <img src="${esc(src)}" alt="${esc(t.name)} logo" loading="lazy"
             onerror="this.style.opacity=.3">
        <span>${esc(t.name)}</span>
      </div>`;
  }).join("");
}

/* ============================================================
   7. PROJECTS (published only — enforced by RLS anyway)
   ============================================================ */
async function loadProjects() {
  const { data, error } = await supabase
    .from("projects")
    .select("*")
    .order("sort_order", { ascending: true });
  if (error || !data) return;

  $("#projectsGrid").innerHTML = data.map(p => {
    const img = p.image_url
      ? `<div class="project-img" style="background-image:url('${esc(publicUrl("public-images", p.image_url))}')"></div>`
      : `<div class="project-img"><i class="bi bi-code-square"></i></div>`;

    return `
      <div class="col-md-6 col-lg-4">
        <article class="project-card">
          ${img}
          <div class="project-body">
            <h4>${esc(p.title)}</h4>
            <p>${esc(p.description || "")}</p>
            <div class="project-tech">
              ${(p.technologies || []).map(t => `<span class="tech-badge">${esc(t)}</span>`).join("")}
            </div>
            <div class="project-links">
              ${p.github_url ? `<a href="${esc(p.github_url)}" target="_blank" rel="noopener"><i class="bi bi-github"></i> Code</a>` : ""}
              ${p.demo_url ? `<a href="${esc(p.demo_url)}" target="_blank" rel="noopener"><i class="bi bi-box-arrow-up-right"></i> Live Demo</a>` : ""}
              ${p.document_url ? `<a href="#" data-doc="${esc(p.document_url)}" class="proj-doc"><i class="bi bi-file-earmark-text"></i> Document</a>` : ""}
            </div>
          </div>
        </article>
      </div>`;
  }).join("");

  // project documents (signed download)
  $$(".proj-doc").forEach(a => a.addEventListener("click", async ev => {
    ev.preventDefault();
    const path = a.dataset.doc;
    const url  = await signedUrl(pathFromUrl(path) || path);
    if (url) window.open(url, "_blank");
  }));
}

/* ============================================================
   8. RESEARCH
   ============================================================ */
async function loadResearch() {
  const { data, error } = await supabase
    .from("research")
    .select("*")
    .order("publication_date", { ascending: false, nullsFirst: false });

  if (error || !data || !data.length) return;

  $("#researchEmpty")?.remove();

  $("#researchGrid").innerHTML = data.map(r => `
    <div class="col-md-6 col-lg-4">
      <article class="list-card">
        <span class="tech-badge">${esc(r.category || "Research")}</span>
        <h4>${esc(r.title)}</h4>
        <p class="muted">${esc((r.abstract || "").slice(0, 160))}${(r.abstract||"").length>160?"…":""}</p>
        ${r.publication_date ? `<div class="muted small"><i class="bi bi-calendar3 me-1"></i>${esc(r.publication_date)}</div>` : ""}
        <div class="card-foot">
          <span class="muted small">${(r.keywords || []).slice(0,3).join(" · ")}</span>
          <div class="d-flex gap-2">
            ${r.file_url ? `<a href="#" class="research-doc" data-doc="${esc(r.file_url)}"><i class="bi bi-download"></i></a>` : ""}
            ${r.external_url ? `<a href="${esc(r.external_url)}" target="_blank" rel="noopener"><i class="bi bi-box-arrow-up-right"></i></a>` : ""}
          </div>
        </div>
      </article>
    </div>
  `).join("");

  $$(".research-doc").forEach(a => a.addEventListener("click", async ev => {
    ev.preventDefault();
    const path = a.dataset.doc;
    const url  = await signedUrl(pathFromUrl(path) || path);
    if (url) window.open(url, "_blank");
  }));
}

/* ============================================================
   9. LOGO DESIGNS GALLERY + LIGHTBOX
   ============================================================ */
async function loadLogos() {
  const { data, error } = await supabase
    .from("logo_designs")
    .select("*")
    .order("sort_order", { ascending: true });
  if (error || !data) return;

  const gallery = $("#logoGallery");

  if (!data.length) {
    gallery.innerHTML = `<p class="muted text-center w-100">Logo designs coming soon.</p>`;
    return;
  }

  gallery.innerHTML = data.map(l => {
    // if no image yet — show labeled placeholder slot
    if (!l.image_url) {
      return `
        <div class="logo-item" style="cursor:default">
          <div class="logo-placeholder">
            <div class="text-center">
              <i class="bi bi-image d-block mb-2"></i>
              <small class="muted">${esc(l.title)}</small>
            </div>
          </div>
        </div>`;
    }
    const url = publicUrl("public-images", l.image_url);
    return `
      <figure class="logo-item" data-full="${esc(url)}" data-title="${esc(l.title)}">
        <img src="${esc(url)}" alt="${esc(l.title)}" loading="lazy">
        <figcaption class="logo-caption">${esc(l.title)}</figcaption>
      </figure>`;
  }).join("");

  // lightbox
  const lb      = $("#lightbox");
  const lbImg   = $("#lightboxImg");
  const lbCap   = $("#lightboxCaption");
  const lbClose = $("#lightboxClose");

  $$(".logo-item[data-full]").forEach(item => {
    item.addEventListener("click", () => {
      lbImg.src = item.dataset.full;
      lbImg.alt = item.dataset.title;
      lbCap.textContent = item.dataset.title;
      lb.classList.add("open");
      lb.setAttribute("aria-hidden", "false");
      document.body.style.overflow = "hidden";
    });
  });

  const close = () => {
    lb.classList.remove("open");
    lb.setAttribute("aria-hidden", "true");
    document.body.style.overflow = "";
    lbImg.src = "";
  };
  lbClose.addEventListener("click", close);
  lb.addEventListener("click", ev => { if (ev.target === lb) close(); });
  document.addEventListener("keydown", ev => {
    if (ev.key === "Escape" && lb.classList.contains("open")) close();
  });
}

/* ============================================================
   10. DOCUMENTS
   ============================================================ */
async function loadDocuments() {
  const { data, error } = await supabase
    .from("documents")
    .select("*")
    .order("created_at", { ascending: false });
  if (error || !data || !data.length) return;

  $("#documentsEmpty")?.remove();

  $("#documentsGrid").innerHTML = data.map(d => `
    <div class="col-md-6 col-lg-4">
      <article class="list-card">
        <span class="tech-badge">${esc(d.category || "Document")}</span>
        <h4>${esc(d.title)}</h4>
        <p class="muted">${esc((d.description || "").slice(0, 140))}</p>
        <div class="card-foot">
          <span class="muted small">${esc((d.file_type || "").split("/").pop().toUpperCase())}</span>
          <a href="#" class="doc-dl" data-doc="${esc(d.file_url)}">
            <i class="bi bi-download"></i> View
          </a>
        </div>
      </article>
    </div>
  `).join("");

  $$(".doc-dl").forEach(a => a.addEventListener("click", async ev => {
    ev.preventDefault();
    const path = a.dataset.doc;
    const url  = await signedUrl(pathFromUrl(path) || path);
    if (url) window.open(url, "_blank");
  }));
}

/* ============================================================
   11. CV (latest published only)
   ============================================================ */
async function loadCV() {
  const { data, error } = await supabase
    .from("cv")
    .select("*")
    .order("uploaded_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  const btn = $("#cvDownloadBtn");

  if (error || !data) {
    btn.textContent = "CV Coming Soon";
    btn.setAttribute("disabled", "disabled");
    return;
  }

  $("#cvTitle").textContent = data.title || "My CV";

  btn.removeAttribute("disabled");
  btn.addEventListener("click", async ev => {
    ev.preventDefault();
    const path = pathFromUrl(data.file_url) || data.file_url;
    const url  = await signedUrl(path);
    if (url) window.open(url, "_blank");
  });
}

/* ============================================================
   12. CONTACT FORM (real insert → contact_messages)
   ============================================================ */
$("#contactForm").addEventListener("submit", async ev => {
  ev.preventDefault();
  const form   = ev.currentTarget;
  const status = $("#formStatus");
  const btn    = form.querySelector("button[type=submit]");

  // validate
  const fd = new FormData(form);
  const payload = {
    name:    (fd.get("name")    || "").toString().trim(),
    email:   (fd.get("email")   || "").toString().trim(),
    subject: (fd.get("subject") || "").toString().trim(),
    message: (fd.get("message") || "").toString().trim(),
  };

  if (!payload.name || !payload.email || !payload.message) {
    status.className = "form-status error";
    status.textContent = "Please fill in name, email and message.";
    return;
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(payload.email)) {
    status.className = "form-status error";
    status.textContent = "Please enter a valid email address.";
    return;
  }

  btn.disabled = true;
  const originalLabel = btn.innerHTML;
  btn.innerHTML = `<span class="spinner-border spinner-border-sm me-2"></span>Sending…`;

  const { error } = await supabase.from("contact_messages").insert(payload);

  btn.disabled = false;
  btn.innerHTML = originalLabel;

  if (error) {
    status.className = "form-status error";
    status.textContent = "Could not send message. Please try again or email me directly.";
    console.error(error);
  } else {
    status.className = "form-status success";
    status.textContent = "✓ Message sent — thank you! I'll get back to you soon.";
    form.reset();
  }
});

/* ============================================================
   13. BOOT
   ============================================================ */
(async function init() {
  await Promise.all([
    loadProfile(),
    loadEducation(),
    loadExperience(),
    loadSkills(),
    loadTools(),
    loadProjects(),
    loadResearch(),
    loadLogos(),
    loadDocuments(),
    loadCV(),
  ]);
})();
