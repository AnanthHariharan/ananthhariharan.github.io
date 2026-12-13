// Usage: node scripts/build-explorer-albums.mjs <object-list.json> <public-photo-base-url>
// Accepts an array of keys, or the JSON output of aws s3api list-objects-v2.
import { readFile, writeFile } from "node:fs/promises";

const [listingPath, base] = process.argv.slice(2);
if (!listingPath || !base) {
  throw new Error("Usage: node scripts/build-explorer-albums.mjs <object-list.json> <public-photo-base-url>");
}
const baseUrl = new URL(base);
if (baseUrl.protocol !== "https:" || baseUrl.username || baseUrl.password || baseUrl.search || baseUrl.hash) {
  throw new Error("Use the public HTTPS photo URL without credentials or query parameters.");
}
if (!baseUrl.pathname.endsWith("/")) baseUrl.pathname += "/";

const listing = JSON.parse(await readFile(listingPath, "utf8"));
const keys = Array.isArray(listing) ? listing : listing.Contents?.map(({ Key }) => Key);
if (!Array.isArray(keys) || keys.some((key) => typeof key !== "string")) {
  throw new Error("Expected a JSON array of object keys or an S3 object listing.");
}
if (listing.IsTruncated) throw new Error("The listing is incomplete. Export all pages first.");

const data = new URL("../data/explorer/", import.meta.url);
const catalog = JSON.parse(await readFile(new URL("locations.json", data), "utf8"));
const excludedAlbums = new Set(catalog.excludedAlbums);
const folders = new Map();
const image = /\.(?:avif|webp|jpe?g|png|gif|heic|heif|tiff?|bmp)$/i;
for (const key of new Set(keys)) {
  const parts = key.split("/");
  const folder = parts.find((part, index) => index < parts.length - 1 && /^[A-Z]{3}-[A-Z]{2}-.+$/.test(part));
  if (!folder || excludedAlbums.has(folder) || !image.test(parts.at(-1)) || parts.some((part) => part === "." || part === "..")) continue;
  if (!folders.has(folder)) folders.set(folder, []);
  folders.get(folder).push(key);
}

const url = (key) => new URL(key.split("/").map(encodeURIComponent).join("/"), baseUrl).href;
const thumbSuffix = /@thumb\.[^.]+$/i;
const stem = (key) => key.replace(thumbSuffix, "").replace(/\.[^.\/]+$/, "");
const places = [];
for (const [id, images] of [...folders.entries()].sort(([a], [b]) => a.localeCompare(b))) {
  const thumbs = new Map(images.filter((key) => thumbSuffix.test(key)).map((key) => [key.replace(thumbSuffix, ""), url(key)]));
  const photos = images.filter((key) => !thumbSuffix.test(key)).sort().map((key) => ({
    full: url(key),
    ...(thumbs.has(stem(key)) ? { thumb: thumbs.get(stem(key)) } : {}),
  }));
  if (!photos.length) continue;
  const place = catalog.places[id];
  if (!place?.coordinates) console.warn(`Add map coordinates in locations.json for ${id}`);
  places.push({ id, name: place?.name || id.slice(7).replaceAll("_", " "), photos });
}
if (!places.length) throw new Error("No photos found under COUNTRY-REGION-Place folders.");
await writeFile(new URL("r2-albums.json", data), JSON.stringify({ places }, null, 2) + "\n");
console.log(`Indexed ${places.length} places and ${places.reduce((total, place) => total + place.photos.length, 0)} photos.`);
