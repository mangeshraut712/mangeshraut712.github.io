# City explorer

[OpenStreetMap contributors](https://www.openstreetmap.org/copyright) supplied the map data on 23 December 2026. The derived databases [Pune](../../src/assets/data/pune.json) and [Philadelphia](../../src/assets/data/philly.json) are available under the [Open Database License 1.0](https://opendatacommons.org/licenses/odbl/1-0/). The repository code license does not replace this data license.

The viewer loads both extracts locally. Run `npm run build` or `npm run dev` from the project root. To refresh only the maps, run `python3 tools/cities/extract.py` once, review the diff and check landmark IDs before rebuilding. The script requests two small bounding boxes from the OSM map API. Keep it out of automatic builds.

Coordinates are local metres relative to each JSON origin, east and south positive. The renderer draws roads, paths, water, parks, trees, closed building outlines and selected building parts. It supports single outer rings with holes. Adjacent parts can overlap. Complex relations, terrain, underground geometry and building interiors are outside this model.

Heights come from mapped height or levels where available. Other heights, road widths, facade treatments, ornament, gardens and lighting are artistic estimates. City Hall's tower and the northern gatehouse at Shaniwar Wada use hand-built details. The year slider uses recorded construction years when available and simulated infill for undated structures. The streets stay on the present-day map. The viewer cannot support historical or navigational claims.
