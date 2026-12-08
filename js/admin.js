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
