import { readdir, readFile } from "node:fs/promises";
import path from "node:path";

const root = "src/assets/vip-package";
const url = (process.env.SUPABASE_URL || "https://pkqcxcfuelubonlkjgoq.supabase.co").replace(/\/$/, "");
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!key) throw new Error("SUPABASE_SERVICE_ROLE_KEY is required");
const headers = { apikey: key, Authorization: `Bearer ${key}` };

async function walk(dir) {
  const out = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const file = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...await walk(file));
    else if (entry.isFile() && /\.webp$/i.test(entry.name)) out.push(file);
  }
  return out;
}

const files = (await walk(root)).sort();
if (files.length !== 61) throw new Error(`Expected 61 original VIP WebP assets, found ${files.length}`);
const records = [];
for (let i = 0; i < files.length; i++) {
  const file = files[i];
  const rel = path.relative(root, file).split(path.sep).join("/");
  const storagePath = `vip-package/${rel}`;
  const upload = await fetch(`${url}/storage/v1/object/app-assets/${storagePath.split("/").map(encodeURIComponent).join("/")}`, {
    method: "POST",
    headers: { ...headers, "Content-Type": "image/webp", "x-upsert": "true" },
    body: await readFile(file),
  });
  if (!upload.ok) throw new Error(`Storage upload failed for ${rel}: ${upload.status} ${await upload.text()}`);
  const title = path.basename(rel, ".webp");
  records.push({
    asset_key: `vip-package/${rel}`, title, category: "vip",
    storage_path: storagePath, mime_type: "image/webp",
    metadata: { source: "original-vip-project", relative_path: rel },
    is_active: true, sort_order: i, section: "vip",
    name: title, path: storagePath, mime: "image/webp",
  });
}

const upsert = await fetch(`${url}/rest/v1/app_assets?on_conflict=asset_key`, {
  method: "POST",
  headers: { ...headers, "Content-Type": "application/json", Prefer: "resolution=merge-duplicates,return=representation" },
  body: JSON.stringify(records),
});
if (!upsert.ok) throw new Error(`Asset registry upsert failed: ${upsert.status} ${await upsert.text()}`);
const rows = await upsert.json();
const ids = new Map(rows.map(row => [row.path, row.id]));


const equipCatalog = [
  ["frame", "frame", "إطار VIP"],
  ["entrance", "entry", "دخولية VIP"],
  ["chat_bubble", "bubble", "فقاعة VIP"],
  ["badge", "vip", "شارة VIP"],
  ["entry_bar", "entry_bar", "شريط دخول VIP"],
];
for (let level = 1; level <= 6; level++) {
  for (const [fileName, kind, label] of equipCatalog) {
    const assetId = ids.get(`vip-package/vip${level}/${fileName}.webp`);
    if (!assetId) continue;
    const lookup = await fetch(`${url}/rest/v1/app_catalog?asset_id=eq.${assetId}&kind=eq.${kind}&select=id&limit=1`, { headers });
    if (!lookup.ok) throw new Error(`Could not check VIP catalog item: ${lookup.status} ${await lookup.text()}`);
    const existing = await lookup.json();
    if (existing.length) continue;
    const created = await fetch(`${url}/rest/v1/app_catalog`, {
      method: "POST",
      headers: { ...headers, "Content-Type": "application/json", Prefer: "return=minimal" },
      body: JSON.stringify({
        kind, name: `${label} VIP${level}`, asset_id: assetId,
        price: 0, rank: level, description: `امتياز تلقائي مع VIP${level}`,
        link: "", enabled: true, home: false, position: level,
        duration_days: 30, in_store: false,
        metadata: { vip_level: level, vip_managed: true, auto_equip: true },
      }),
    });
    if (!created.ok) throw new Error(`Could not register VIP${level} ${kind}: ${created.status} ${await created.text()}`);
  }
}

const settingsRes = await fetch(`${url}/rest/v1/app_settings?key=eq.vip_tiers&select=value`, { headers });
if (!settingsRes.ok) throw new Error(`Could not read vip_tiers: ${settingsRes.status} ${await settingsRes.text()}`);
const settingsRows = await settingsRes.json();
if (!settingsRows.length) throw new Error("vip_tiers app_settings row is missing");
const value = settingsRows[0].value ?? {};
value.tiers ??= {};
const mapping = {
  frame: "vip_frame_asset_id", entrance: "vip_entrance_asset_id",
  chat_bubble: "vip_chat_bubble_asset_id", title: "vip_title_asset_id",
  badge: "vip_badge_asset_id", card: "vip_card_asset_id",
  entry_bar: "vip_entry_bar_asset_id", mount: "vip_mount_asset_id",
};
for (let level = 1; level <= 6; level++) {
  value.tiers[String(level)] ??= {};
  for (const [fileName, settingKey] of Object.entries(mapping)) {
    const id = ids.get(`vip-package/vip${level}/${fileName}.webp`);
    if (id) value.tiers[String(level)][settingKey] = id;
  }
}
const patch = await fetch(`${url}/rest/v1/app_settings?key=eq.vip_tiers`, {
  method: "PATCH",
  headers: { ...headers, "Content-Type": "application/json", Prefer: "return=minimal" },
  body: JSON.stringify({ value }),
});
if (!patch.ok) throw new Error(`Could not connect VIP assets to tier settings: ${patch.status} ${await patch.text()}`);
console.log(`Uploaded and registered ${files.length} VIP assets; connected VIP1–VIP6 artwork.`);
