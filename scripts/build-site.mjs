import { copyFileSync, cpSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const output = process.argv[2] ? resolve(process.argv[2]) : "";
const htmlFiles = ["index.html", "menu.html", "product.html", "checkout.html", "payment.html", "order.html", "admin.html"];
const rootFiles = [...htmlFiles, "styles.css", "ASSETS.md"];

function fail(message) {
  console.error("Site build stopped: " + message);
  process.exit(1);
}

function assertWithin(directory, filePath) {
  const resolved = resolve(directory, filePath);
  const rel = relative(directory, resolved);
  if (rel.startsWith(".." + sep) || rel === ".." || isAbsolute(rel)) {
    fail("A local link escapes the published site.");
  }
  if (!existsSync(resolved)) fail("A published page references a missing local file: " + rel);
}

function isPublicKey(key) {
  if (/service_role|sb_secret_/i.test(key)) return false;
  if (/^sb_publishable_[A-Za-z0-9_-]{10,}$/.test(key)) return true;
  const parts = key.split(".");
  if (parts.length !== 3) return false;
  try {
    const payload = JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8"));
    return payload.role === "anon";
  } catch (error) {
    return false;
  }
}

function validateLocalReferences(directory) {
  for (const file of htmlFiles) {
    const html = readFileSync(join(directory, file), "utf8");
    const refs = html.matchAll(/(?:src|href)\s*=\s*["']([^"']+)["']/gi);
    for (const match of refs) {
      const value = match[1].trim();
      if (!value || value.startsWith("#") || value.startsWith("//") || /^[a-z][a-z\d+.-]*:/i.test(value)) continue;
      const pathname = decodeURIComponent(value.split(/[?#]/, 1)[0]);
      if (!pathname) continue;
      assertWithin(directory, pathname.startsWith("/") ? pathname.slice(1) : pathname);
    }
  }

  const css = readFileSync(join(directory, "styles.css"), "utf8");
  for (const match of css.matchAll(/url\(\s*["']?([^"')]+)["']?\s*\)/gi)) {
    const value = match[1].trim();
    if (!value || value.startsWith("#") || value.startsWith("//") || /^[a-z][a-z\d+.-]*:/i.test(value)) continue;
    assertWithin(directory, value.split(/[?#]/, 1)[0]);
  }
}

if (!output) fail("Provide an output directory.");
if (output === root || relative(root, output) === "" || !relative(root, output).startsWith(".." + sep)) {
  fail("The output directory must be outside the project source.");
}

const supabaseUrl = (process.env.SUPABASE_URL || "").trim();
const publishableKey = (process.env.SUPABASE_PUBLISHABLE_KEY || "").trim();
const hasSupabaseUrl = Boolean(supabaseUrl);
const hasPublishableKey = Boolean(publishableKey);
if (hasSupabaseUrl !== hasPublishableKey) {
  fail("Set both Supabase variables, or leave both empty for a static preview with checkout disabled.");
}
if (hasSupabaseUrl) {
  let parsedUrl;
  try {
    parsedUrl = new URL(supabaseUrl);
  } catch (error) {
    fail("SUPABASE_URL must be a valid HTTPS project URL.");
  }
  if (parsedUrl.protocol !== "https:" || !parsedUrl.hostname || parsedUrl.username || parsedUrl.password) {
    fail("SUPABASE_URL must be a valid HTTPS project URL.");
  }
  if (!isPublicKey(publishableKey)) {
    fail("SUPABASE_PUBLISHABLE_KEY must be an anon JWT or a publishable key, never a secret key.");
  }
}
if (existsSync(output)) fail("The output directory already exists; choose a fresh build directory.");

for (const file of rootFiles) {
  if (!existsSync(join(root, file))) fail("Required site file is missing: " + file);
}

mkdirSync(output, { recursive: false });
for (const file of rootFiles) copyFileSync(join(root, file), join(output, file));
for (const folder of ["assets", "js"]) cpSync(join(root, folder), join(output, folder), {
  recursive: true,
  filter: function (source) {
    return relative(join(root, "js"), source) !== "config.js";
  }
});
writeFileSync(join(output, "js", "config.js"), "window.JRC_CONFIG = Object.freeze(" +
  JSON.stringify({ supabaseUrl: supabaseUrl, supabaseAnonKey: publishableKey }) + ");\n", "utf8");
writeFileSync(join(output, ".nojekyll"), "", "utf8");

validateLocalReferences(output);
console.log("Prepared " + htmlFiles.length + " pages; checked local references and " +
  (hasSupabaseUrl ? "public Supabase configuration." : "static preview mode (checkout is disabled)."));
