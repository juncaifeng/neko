// Generic registry-to-registry image copy (no Docker daemon).
// Auth: source via basic->token flow (ghcr), target via prefetched Bearer token (ACR).
// Env: SRC_IMAGE=ghcr.io/juncaifeng/neko-chromium-cdp:latest
//      DST_IMAGE=registry.cn-shanghai.aliyuncs.com/big_star/neko-chromium-cdp:latest
//      SRC_BASIC=user:token (optional, for private ghcr packages)
//      DST_TOKEN=acr access token (required)
import { writeFileSync } from "node:fs";

const srcParts = process.env.SRC_IMAGE.split("/");
const SRC_HOST = srcParts[0];
const srcRest = srcParts.slice(1).join("/");
const [SRC_REPO, SRC_TAG] = [srcRest.split(":")[0], srcRest.split(":")[1] ?? "latest"];
const dstParts = process.env.DST_IMAGE.split("/");
const DST_HOST = dstParts[0];
const dstRest = dstParts.slice(1).join("/");
const [DST_REPO, DST_TAG] = [dstRest.split(":")[0], dstRest.split(":")[1] ?? "latest"];
const SRC_BASIC = (process.env.SRC_BASIC ?? "").replace(/^\uFEFF/, "").trim();
const DST_TOKEN = (process.env.DST_TOKEN ?? "").replace(/^\uFEFF/, "").trim();
const LOG = process.env.COPY_LOG ?? "/tmp/registry-copy.log";
const log = (m) => { const l = new Date().toISOString().slice(11, 19) + " " + m; console.log(l); writeFileSync(LOG, l + "\n", { flag: "a" }); };
process.on("unhandledRejection", (e) => { log("FATAL " + (e?.stack || e)); process.exit(1); });
if (!DST_TOKEN) throw new Error("DST_TOKEN required");

const ACCEPT = "application/vnd.oci.image.index.v1+json, application/vnd.docker.distribution.manifest.list.v2+json, application/vnd.oci.image.manifest.v1+json, application/vnd.docker.distribution.manifest.v2+json";
const basic = (s) => btoa(String.fromCharCode(...new TextEncoder().encode(s)));

async function srcToken() {
  const r = await fetch(`https://${SRC_HOST}/v2/${SRC_REPO}/manifests/${SRC_TAG}`, { headers: { Accept: ACCEPT } });
  const ch = r.headers.get("www-authenticate") ?? "";
  const realm = ch.match(/realm="([^"]+)"/)?.[1];
  const service = ch.match(/service="([^"]+)"/)?.[1];
  if (!realm) return "";
  const headers = SRC_BASIC ? { Authorization: `Basic ${basic(SRC_BASIC)}` } : {};
  const t = await fetch(`${realm}?scope=repository:${SRC_REPO}:pull&service=${service}`, { headers });
  const j = await t.json();
  const tok = j.token ?? j.access_token ?? "";
  try { log("src token payload: " + JSON.stringify(JSON.parse(Buffer.from(tok.split(".")[1], "base64url").toString())).slice(0, 300)); } catch {}
  return tok;
}
const src = await srcToken();
log("src token " + (src ? "ok" : "(anonymous)"));
const srcAuth = src ? { Authorization: `Bearer ${src}` } : {};
const dstAuth = { Authorization: `Bearer ${DST_TOKEN}` };

async function getManifest(ref) {
  const r = await fetch(`https://${SRC_HOST}/v2/${SRC_REPO}/manifests/${ref}`, { headers: { ...srcAuth, Accept: ACCEPT } });
  if (!r.ok) throw new Error("src manifest " + ref + " -> " + r.status + " " + (await r.text()).slice(0, 400));
  return { body: await r.json(), contentType: r.headers.get("content-type") };
}
const top = await getManifest(SRC_TAG);
let manifest = top, manifestRef = SRC_TAG;
if (top.body.manifests) {
  const amd = top.body.manifests.find((m) => m.platform?.architecture === "amd64");
  if (!amd) throw new Error("no amd64 manifest");
  manifestRef = amd.digest;
  manifest = await getManifest(amd.digest);
}
const blobs = [...(manifest.body.layers ?? []), manifest.body.config].filter(Boolean);
log(`copy ${SRC_REPO}:${SRC_TAG} -> ${DST_REPO}:${DST_TAG}, ${blobs.length} blobs, ${(blobs.reduce((s, b) => s + b.size, 0) / 1048576).toFixed(0)}MB`);

async function blobExists(digest) {
  try {
    const r = await fetch(`https://${DST_HOST}/v2/${DST_REPO}/blobs/${digest}`, { method: "HEAD", headers: dstAuth });
    return r.status === 200;
  } catch { return false; }
}

for (let i = 0; i < blobs.length; i++) {
  const { digest, size } = blobs[i];
  const tag = `[${i + 1}/${blobs.length}] ${digest.slice(7, 19)} ${(size / 1048576).toFixed(1)}MB`;
  if (await blobExists(digest)) { log(tag + " exists, skip"); continue; }
  for (let attempt = 1; attempt <= 4; attempt++) {
    try {
      const res = await fetch(`https://${SRC_HOST}/v2/${SRC_REPO}/blobs/${digest}`, { headers: srcAuth });
      if (!res.ok) throw new Error("src blob " + res.status);
      const data = await res.arrayBuffer();
      if (data.byteLength !== size) throw new Error(`size mismatch ${data.byteLength} != ${size}`);
      const up = await fetch(`https://${DST_HOST}/v2/${DST_REPO}/blobs/uploads/`, { method: "POST", headers: dstAuth });
      if (up.status !== 202) throw new Error("upload init " + up.status + " " + (await up.text()).slice(0, 150));
      let location = up.headers.get("location");
      if (location.startsWith("/")) location = `https://${DST_HOST}` + location;
      const putUrl = location + (location.includes("?") ? "&" : "?") + "digest=" + encodeURIComponent(digest);
      const put = await fetch(putUrl, {
        method: "PUT",
        headers: { ...dstAuth, "Content-Type": "application/octet-stream", "Content-Length": String(size) },
        body: data,
      });
      if (put.status !== 201) throw new Error("upload put " + put.status + " " + (await put.text()).slice(0, 150));
      log(tag + " done");
      break;
    } catch (e) {
      log(tag + ` attempt ${attempt} failed: ${e.message}`);
      if (attempt === 4) throw e;
    }
  }
}

const manifestRes = await fetch(`https://${SRC_HOST}/v2/${SRC_REPO}/manifests/${manifestRef}`, { headers: { ...srcAuth, Accept: ACCEPT } });
const manifestBytes = await manifestRes.arrayBuffer();
const putM = await fetch(`https://${DST_HOST}/v2/${DST_REPO}/manifests/${DST_TAG}`, {
  method: "PUT",
  headers: { ...dstAuth, "Content-Type": manifest.contentType ?? "application/vnd.oci.image.manifest.v1+json" },
  body: manifestBytes,
});
if (![200, 201].includes(putM.status)) throw new Error("manifest put " + putM.status + " " + (await putM.text()).slice(0, 300));
log("MANIFEST PUSHED " + putM.status);
log("DONE " + DST_HOST + "/" + DST_REPO + ":" + DST_TAG);
