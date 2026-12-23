"""Build small, offline OpenStreetMap extracts. Run from the repo root with Python 3."""
import json
import math
import re
from pathlib import Path
from urllib.request import Request, urlopen

CITIES = {
    "pune": (18.5195, 73.8553, "73.850,18.514,73.863,18.524"),
    "philly": (39.9524, -75.1636, "-75.171,39.946,-75.156,39.958"),
}
WIDTH = {"primary": 13, "secondary": 10, "tertiary": 8, "residential": 6,
         "unclassified": 6, "living_street": 4, "service": 4, "pedestrian": 4,
         "cycleway": 2, "footway": 1.6, "path": 1.4, "steps": 2, "trunk": 15}


def number(value):
    match = re.match(r"^(\d+(?:\.\d+)?)\s*(m|ft|')?$", value or "")
    if not match:
        return 0
    return round(float(match[1]) * (0.3048 if match[2] in ("ft", "'") else 1), 1)


def extract(city, data):
    lat, lon, _ = CITIES[city]
    elements = data["elements"]
    points = {e["id"]: [round((e["lon"] - lon) * 111320 * math.cos(math.radians(lat)), 1),
                         round((lat - e["lat"]) * 111200, 1)]
              for e in elements if e["type"] == "node"}
    ways = {w["id"]: w for w in elements if w["type"] == "way"}
    result = {"origin": [lat, lon], "buildings": [], "roads": [], "land": [], "trees": []}
    parts = {}
    holes = {}
    for e in elements:
        tags = e.get("tags", {})
        if e["type"] == "node" and tags.get("natural") == "tree":
            result["trees"].append(points[e["id"]])
        if e["type"] != "relation":
            continue
        if tags.get("type") == "building":
            for m in e["members"]:
                if m["role"] == "part":
                    parts[m["ref"]] = tags.get("name", "")
        if tags.get("type") == "multipolygon" and ("building" in tags or tags.get("natural") == "water"):
            outer = [m["ref"] for m in e["members"] if m["role"] == "outer"]
            if len(outer) == 1 and outer[0] in ways:
                ways[outer[0]]["tags"] = {**tags, **ways[outer[0]].get("tags", {})}
                holes[outer[0]] = [m["ref"] for m in e["members"] if m["role"] == "inner"]

    def path(key):
        return [points[n] for n in ways.get(key, {}).get("nodes", []) if n in points]

    for key, way in ways.items():
        t = way.get("tags", {})
        p = path(key)
        if len(p) < 2 or not any(abs(x) < 540 and abs(z) < 510 for x, z in p):
            continue
        name = t.get("name:en") or t.get("name") or parts.get(key, "")
        road = t.get("highway", "").removesuffix("_link")
        if road in WIDTH and t.get("tunnel") != "yes" and not t.get("indoor"):
            width = number(t.get("width")) or number(t.get("lanes")) * 3.3 or WIDTH[road]
            result["roads"].append([p, round(min(width, 24), 1), name, "bridge" in t])
        if len(p) < 4 or p[0] != p[-1]:
            continue
        rings = [p[:-1]] + [path(i)[:-1] for i in holes.get(key, []) if len(path(i)) >= 4]
        if t.get("natural") == "water" or t.get("leisure") in ("park", "garden") or t.get("landuse") == "grass":
            result["land"].append([rings, t.get("natural") == "water"])
        if not (t.get("building") or t.get("building:part")) or t.get("location") == "underground":
            continue
        h = number(t.get("height")) or number(t.get("building:levels")) * 3.35
        base = number(t.get("min_height")) or number(t.get("building:min_level")) * 3.35
        if t.get("building:part") and not h:
            continue
        if h and h <= base:
            continue
        if t.get("building:part") and name == "Philadelphia City Hall" and h > 137:
            continue  # detailed belfry and spire are drawn separately
        date = t.get("start_date", "")[:4]
        result["buildings"].append([rings, round(h, 1), base, name, int(date) if date.isdigit() else 0, key])
    out = Path("src/assets/data") / (city + ".json")
    out.write_text(json.dumps(result, ensure_ascii=False, separators=(",", ":")))
    print(city, {k: len(v) for k, v in result.items()})


if __name__ == "__main__":
    for city, (_, _, bbox) in CITIES.items():
        req = Request("https://api.openstreetmap.org/api/0.6/map.json?bbox=" + bbox,
                      headers={"User-Agent": "MangeshPortfolioAtlas/1.0 (mangeshraut.pro)"})
        with urlopen(req, timeout=90) as response:
            extract(city, json.load(response))
