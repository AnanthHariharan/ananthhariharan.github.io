## Explorer data

Explorer reads its album index from `r2-albums.json`. To refresh the index, export the complete object listing as a JSON array of object keys or as
the JSON from an S3 ListObjectsV2 request. Use a public HTTPS URL for image delivery.

```sh
node scripts/build-explorer-albums.mjs /path/to/object-list.json https://photos.example.com/
```

The script groups objects under folders such as `USA-CA-San_Francisco` and pairs
files like `photo.webp` and `photo@thumb.webp`. Explorer uses Cloudflare Image
Transformations for previews when there is no separate thumbnail. Originals are
served from the public R2 domain. The index holds public URLs and belongs here.

`locations.json` maps folder IDs to display names and coordinates in
`[longitude, latitude]` order. Add new folders here to give each place a pin.
Add a folder ID to `excludedAlbums` to leave it out of future indexes while
keeping its photos in R2.
Region overrides map two-letter folder codes to the subdivision codes in
`regions.json`. For example, `MEX-BC` maps to Natural Earth's `BCN`.
Set `boundaryCountry` without a `boundary` code to highlight every subdivision
in that country.
The `groups` entries combine subdivisions under one globe pin. Each member
keeps its own boundary and contributes its places to the shared map.
An album without coordinates remains reachable through the region or place list.

The globe and regional boundaries use [Natural Earth](https://www.naturalearthdata.com/)
v5.1.2 public domain data. `world.json` uses 110m Admin 0 countries.
`regions.json` uses 10m Admin 1 states and provinces, with the four UK constituent
countries plus Hong Kong from Admin 0 map units. The file retains country, subdivision code, and
name and uses topology-preserving simplification for web display.
