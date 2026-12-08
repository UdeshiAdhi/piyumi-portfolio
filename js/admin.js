async function uploadWithProgress(bucket, file, path, progressEl, labelEl) {
  const wrap = progressEl?.closest(".progress-wrap");
  if (wrap) wrap.hidden = false;
  if (labelEl) labelEl.textContent = "Uploading...";

  const size = file.size;
  let uploaded = 0;

  return new Promise((resolve, reject) => {
    // URL එක හදාගන්න විදිය හරි කරන්න
    const url = `${SUPABASE_URL}/storage/v1/object/${bucket}/${path}`;
    
    const xhr = new XMLHttpRequest();
    xhr.open("POST", url, true);
    
    // Headers හරියටම දාන්න
    xhr.setRequestHeader("Authorization", `Bearer ${supabase.auth.session()?.access_token || ''}`);
    xhr.setRequestHeader("apikey", SUPABASE_ANON_KEY);
    xhr.setRequestHeader("x-upsert", "true");

    xhr.upload.onprogress = e => {
      if (!e.lengthComputable) return;
      uploaded = e.loaded;
      const pct = Math.round((uploaded / size) * 100);
      if (progressEl) progressEl.style.width = pct + "%";
      if (labelEl) labelEl.textContent = pct + "%";
    };
    
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        if (wrap) wrap.hidden = true;
        resolve(path);
      } else {
        console.error("Upload error details:", xhr.responseText); // එරර් එක බලන්න
        reject(new Error(`Upload failed: ${xhr.status}`));
      }
    };
    xhr.onerror = () => reject(new Error("Network error during upload."));
    
    const fd = new FormData();
    fd.append("file", file);
    xhr.send(fd);
  });
}
