import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { dirname, join, resolve } from "node:path";
import { writeFileSync } from "node:fs";

const require = createRequire(import.meta.url);
const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const products = require(join(root, "js", "catalog-data.js"));
const counts = {
  main: products.filter(function (item) { return item.product_kind === "main"; }).length,
  additions: products.filter(function (item) { return item.product_kind === "side" || item.product_kind === "addon"; }).length,
  drinks: products.filter(function (item) { return item.product_kind === "drink"; }).length,
  desserts: products.filter(function (item) { return item.product_kind === "dessert"; }).length
};

if (counts.main !== 30 || counts.additions !== 20 || counts.drinks !== 15 || counts.desserts !== 8) {
  throw new Error("Catalog draft counts do not match the requested menu mix: " + JSON.stringify(counts));
}

function quote(value) {
  return "'" + String(value).replace(/'/g, "''") + "'";
}

const values = products.map(function (item) {
  return "(" + [
    quote(item.id),
    quote(item.name),
    quote(item.description),
    String(item.price),
    quote(item.category),
    quote(item.product_kind),
    quote(item.image_url),
    item.is_available ? "true" : "false",
    item.is_featured ? "true" : "false"
  ].join(", ") + ")";
}).join(",\n");

const sql = [
  "-- Generated from js/catalog-data.js; prices and menu descriptions are editable draft suggestions.",
  "-- Re-running replaces legacy catalog photos with placeholders, but preserves custom image URLs.",
  "insert into public.products (",
  "  id, name, description, price, category, product_kind, image_url, is_available, is_featured",
  ") values",
  values,
  "on conflict (id) do update set image_url = excluded.image_url",
  "where public.products.image_url in (",
  "  'assets/images/canai-hero.jpg', 'assets/images/canai-curry.jpg', 'assets/images/canai-dal.jpg'",
  ");",
  ""
].join("\n");

writeFileSync(join(root, "supabase", "seed.sql"), sql, "utf8");
console.log("Generated Supabase seed for " + products.length + " catalog items: " + JSON.stringify(counts));
