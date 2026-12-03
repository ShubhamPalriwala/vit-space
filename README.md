# vit.space — VIT Vellore, after class

A walkable, stylised 1:1 VIT Vellore campus in your browser, in the spirit of
[iitm.space](https://iitm.space), [pilani.space](https://pilani.space) and
[stanfordsimulator.com](https://stanfordsimulator.com).

Walk or cycle from the Main Gate to SJT, ride a battery car, grab a dosa at Foodys, make your FFCS
slot before the timer runs out, and say hi to students — everyone wears their ID card with a reg
number. Not affiliated with VIT.

## Run

```sh
npm install
npm run dev        # http://localhost:5199
npm run build      # static site in dist/
```

## How it's built

- `tools/build-data.mjs` turns OpenStreetMap extracts (`raw/*.osm.json`) into `src/data/campus.json`
  (metres; x east, z south). Footprints, roads (named after Nobel laureates), lawns, courts, the
  lake and POIs are real; heights and façades are stylised. `src/data/places.js` layers on curated
  names, heights, styles and descriptions.
- `src/world/` — ground & roads (black-and-yellow kerbs, speed breakers), buildings (painted
  façades, Sintex tanks, solar panels), vegetation, sky/day-night, landmarks, street props
  (TN 23 number plates), students & dogs (`life.js`), battery cars & traffic (`vehicles.js`).
- `src/gameplay.js` — FFCS timetable, class missions & attendance, food ordering, hostel check-in,
  achievements. `src/ui.js` — welcome + ID card, HUD, minimap, map, place cards.
- `tools/shoot.mjs` — headless screenshots for visual iteration.

Map data © OpenStreetMap contributors (ODbL). Rendered with three.js (MIT).
