import { useState, useRef } from "react";

// ── CONFIG (mirrors App.jsx) ─────────────────────────────────────────────────
const SUPABASE_URL = "https://ektichcptphekmkhibde.supabase.co";
const SUPABASE_ANON_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImVrdGljaGNwdHBoZWtta2hpYmRlIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzI1NjU4MDAsImV4cCI6MjA4ODE0MTgwMH0.xbtKl33uVx6KaZd-gxxcUeJqslITWX2b_tfhYhzQDjE";
const BUCKET = "container-photos";

const GOLD = "#c9a84c", BORDER = "#1a1814", MUTED = "#a89878", ERROR = "#f87171", SUCCESS = "#22c55e";

const containerPhotoUrl = (path) =>
  `${SUPABASE_URL}/storage/v1/object/public/${BUCKET}/${path}`;

async function uploadContainerPhoto(file, containerNumber) {
  const ext = (file.name && file.name.includes(".") ? file.name.split(".").pop() : "jpg").toLowerCase();
  const safe = String(containerNumber || "").replace(/[^a-zA-Z0-9_-]/g, "").toUpperCase() || "CONTAINER";
  const day = new Date().toLocaleDateString("en-CA"); // YYYY-MM-DD (Toronto locale)
  const path = `${day}/${safe}-${Date.now()}.${ext}`;
  const res = await fetch(`${SUPABASE_URL}/storage/v1/object/${BUCKET}/${path}`, {
    method: "POST",
    headers: {
      "apikey": SUPABASE_ANON_KEY,
      "Authorization": `Bearer ${SUPABASE_ANON_KEY}`,
      "Content-Type": file.type || "image/jpeg",
    },
    body: file,
  });
  if (!res.ok) throw new Error(await res.text());
  return path;
}

// Camera-friendly photo capture. `path` is the storage path once uploaded;
// `onChange(path)` fires after a successful upload ("" on retake).
export default function EmptyContainerPhoto({ path, onChange, containerNumber, err }) {
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState("");
  const fileRef = useRef(null);

  const handleFile = async (e) => {
    const file = e.target.files && e.target.files[0];
    e.target.value = ""; // allow re-taking the same photo
    if (!file) return;
    setUploadError("");
    setUploading(true);
    try {
      onChange(await uploadContainerPhoto(file, containerNumber));
    } catch {
      setUploadError("Photo upload failed — check your signal and try again.");
    } finally {
      setUploading(false);
    }
  };

  return (
    <div style={{ marginBottom: 12 }}>
      <input
        ref={fileRef} type="file" accept="image/*" capture="environment"
        onChange={handleFile} style={{ display: "none" }}
      />
      {!path && (
        <button onClick={() => fileRef.current && fileRef.current.click()} disabled={uploading}
          style={{ display: "block", width: "100%", background: "#080706",
            border: `1px dashed ${err ? ERROR : GOLD}`, borderRadius: 8, padding: "18px 0",
            color: uploading ? MUTED : GOLD, fontWeight: 800, fontSize: 13, letterSpacing: "0.08em",
            cursor: uploading ? "wait" : "pointer", fontFamily: "'Barlow', sans-serif" }}>
          {uploading ? "UPLOADING…" : "📸 TAKE PHOTO OF EMPTY CONTAINER"}
        </button>
      )}
      {path && (
        <div style={{ border: `1px solid ${SUCCESS}40`, borderRadius: 8, overflow: "hidden", background: "#060504" }}>
          <img src={containerPhotoUrl(path)} alt="Empty container"
            style={{ width: "100%", maxHeight: 220, objectFit: "cover", display: "block" }} />
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "8px 10px" }}>
            <span style={{ fontSize: 11, color: SUCCESS, fontWeight: 700, letterSpacing: "0.08em" }}>✓ PHOTO UPLOADED</span>
            <button onClick={() => { onChange(""); fileRef.current && fileRef.current.click(); }}
              style={{ background: "transparent", border: `1px solid ${BORDER}`, color: MUTED, borderRadius: 4,
                padding: "4px 10px", fontSize: 10, fontWeight: 700, letterSpacing: "0.08em", cursor: "pointer",
                fontFamily: "'Barlow', sans-serif" }}>
              RETAKE
            </button>
          </div>
        </div>
      )}
      {uploadError && <div style={{ color: ERROR, fontSize: 11, marginTop: 5 }}>{uploadError}</div>}
      {err && !uploadError && (
        <div style={{ color: ERROR, fontSize: 11, marginTop: 5 }}>
          Photo of the empty container is required before the invoice can be sent.
        </div>
      )}
    </div>
  );
}
