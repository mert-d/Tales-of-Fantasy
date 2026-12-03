// js/map/osmLoader.js — Real-World City Geocoding (Nominatim) & Building/Road/Water Fetcher (Overpass API)

import { WORLD_W, WORLD_H } from '../config.js';

const OVERPASS_ENDPOINTS = [
    'https://overpass-api.de/api/interpreter',
    'https://overpass.kumi.systems/api/interpreter'
];

export async function searchRealWorldPlaces(query) {
    const url = `https://nominatim.openstreetmap.org/search?format=json&limit=5&q=${encodeURIComponent(query)}`;
    const res = await fetch(url, {
        headers: { 'Accept-Language': 'tr,en' }
    });
    if (!res.ok) throw new Error('Şehir arama servisine ulaşılamadı.');
    const items = await res.json();
    return items.map(item => ({
        displayName: item.display_name,
        shortName: item.display_name.split(',').slice(0, 2).join(', '),
        lat: parseFloat(item.lat),
        lon: parseFloat(item.lon)
    }));
}

function mapOsmTagsToRole(tags) {
    if (!tags) return 'standard';
    const b = (tags.building || '').toLowerCase();
    const a = (tags.amenity || '').toLowerCase();
    const s = (tags.shop || '').toLowerCase();
    const h = (tags.historic || '').toLowerCase();

    if (a === 'hospital' || a === 'clinic' || a === 'pharmacy' || b === 'hospital') return 'temple';
    if (a === 'school' || a === 'university' || a === 'college' || a === 'library' || b === 'school' || b === 'university') return 'academy';
    if (a === 'place_of_worship' || b === 'mosque' || b === 'church' || b === 'cathedral' || h === 'castle' || h === 'monument') return 'shrine';
    if (s || b === 'commercial' || b === 'retail' || b === 'supermarket' || a === 'marketplace') return 'market';
    return 'standard';
}

export async function loadRealWorldCityMap(lat, lon, shortName) {
    // Bounding box covering ~1600m x 1200m centered on (lat, lon)
    const metersPerDegLat = 111320;
    const metersPerDegLon = 111320 * Math.cos(lat * Math.PI / 180);

    const dLat = (WORLD_H * 0.5) / metersPerDegLat;
    const dLon = (WORLD_W * 0.5) / metersPerDegLon;

    const south = lat - dLat;
    const north = lat + dLat;
    const west = lon - dLon;
    const east = lon + dLon;
    const bbox = `${south.toFixed(6)},${west.toFixed(6)},${north.toFixed(6)},${east.toFixed(6)}`;

    const query = `
[out:json][timeout:18];
(
  way["building"](${bbox});
  way["highway"~"^(motorway|trunk|primary|secondary|tertiary|residential|unclassified|pedestrian|living_street)$"](${bbox});
  way["natural"="water"](${bbox});
  way["waterway"="riverbank"](${bbox});
  way["leisure"~"^(park|garden)$"](${bbox});
);
(._;>;);
out body;
`;

    let data = null;
    let lastErr = null;
    for (const endpoint of OVERPASS_ENDPOINTS) {
        try {
            const res = await fetch(endpoint, {
                method: 'POST',
                headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8' },
                body: 'data=' + encodeURIComponent(query)
            });
            if (!res.ok) throw new Error(`HTTP ${res.status}`);
            data = await res.json();
            break;
        } catch (err) {
            lastErr = err;
        }
    }

    if (!data || !data.elements) {
        throw new Error(`OpenStreetMap verisi çekilemedi (${lastErr ? lastErr.message : 'zaman aşımı'}). Çevrimdışı şehirlerden birini seçebilirsin.`);
    }

    // Index nodes
    const nodes = new Map();
    for (const el of data.elements) {
        if (el.type === 'node') {
            const x = ((el.lon - west) / (east - west)) * WORLD_W;
            const y = ((north - el.lat) / (north - south)) * WORLD_H;
            nodes.set(el.id, [x, y]);
        }
    }

    const buildings = [];
    const roads = [];
    const bridges = [];
    const waters = [];
    const parks = [];

    let bid = 1;
    for (const el of data.elements) {
        if (el.type !== 'way' || !el.nodes || el.nodes.length < 2) continue;
        const pts = [];
        for (const nid of el.nodes) {
            const pt = nodes.get(nid);
            if (pt) pts.push(pt);
        }
        if (pts.length < 2) continue;

        const tags = el.tags || {};

        if (tags.building && pts.length >= 3) {
            // Compute centroid and clamp check
            let cx = 0, cy = 0, minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
            for (const [x, y] of pts) {
                cx += x; cy += y;
                if (x < minX) minX = x;
                if (y < minY) minY = y;
                if (x > maxX) maxX = x;
                if (y > maxY) maxY = y;
            }
            cx /= pts.length;
            cy /= pts.length;
            if (cx < -40 || cx > WORLD_W + 40 || cy < -40 || cy > WORLD_H + 40) continue;
            const radius = Math.hypot(maxX - minX, maxY - minY) * 0.5;
            if (radius < 4 || radius > 190) continue; // skip tiny sheds or huge broken outlines

            const role = mapOsmTagsToRole(tags);
            buildings.push({
                id: bid++,
                name: tags.name || `Bina #${bid}`,
                role,
                poly: pts,
                cx, cy, minX, minY, maxX, maxY, radius,
                garrison: null
            });
        } else if (tags.highway) {
            const hw = tags.highway;
            let width = 14;
            if (hw === 'motorway' || hw === 'trunk' || hw === 'primary') width = 24;
            else if (hw === 'secondary' || hw === 'tertiary') width = 19;
            else if (hw === 'pedestrian') width = 12;

            if (tags.bridge === 'yes' || tags.bridge === 'viaduct') {
                bridges.push({ pts, width: width + 4, name: tags.name || 'Köprü' });
            } else {
                roads.push({ pts, width });
            }
        } else if ((tags.natural === 'water' || tags.waterway === 'riverbank') && pts.length >= 3) {
            waters.push(pts);
        } else if ((tags.leisure === 'park' || tags.leisure === 'garden') && pts.length >= 3) {
            parks.push(pts);
        }
    }

    if (buildings.length < 10 && roads.length < 3) {
        throw new Error('Bu bölgede yeterli şehir/bina verisi bulunamadı. Daha merkezi bir semt dene!');
    }

    // Cap buildings for performance if a dense megacity returns 1500+
    const finalBuildings = buildings.length > 650 ? buildings.slice(0, 650) : buildings;

    return {
        id: `osm_${lat.toFixed(3)}_${lon.toFixed(3)}`,
        name: shortName,
        tag: 'GERÇEK OSM HARİTASI',
        desc: `OpenStreetMap'ten canlı yüklenen gerçek sokak ve bina haritası (${finalBuildings.length} bina).`,
        waters,
        parks,
        roads,
        bridges,
        buildings: finalBuildings,
        suggestedOutbreaks: [
            { x: WORLD_W * 0.14, y: WORLD_H * 0.18 },
            { x: WORLD_W * 0.86, y: WORLD_H * 0.82 },
            { x: WORLD_W * 0.86, y: WORLD_H * 0.18 },
            { x: WORLD_W * 0.14, y: WORLD_H * 0.82 }
        ],
        suggestedSanctuary: { x: WORLD_W * 0.5, y: WORLD_H * 0.5 }
    };
}
