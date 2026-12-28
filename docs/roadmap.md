# sat-orbit roadmap

Updated: 2026-12-28

## Explore and Observe

- [x] **Navigation preview** — Keep Explore as the default and add desktop and phone navigation with browser history behind `VITE_OBSERVE_PREVIEW=true`.
- [x] Share station controls, filtering and pass details between Passes and Observe.
- [x] **Observe preview** — Plan a satellite’s passes with a desktop sky chart, expandable phone rows, station management, reminders and a link back to its orbit.
- [ ] Verify both layouts and simulation continuity before enabling Observe by default.
- [ ] Let observers compare passes for a small selection of satellites.

## Completed foundation

- [x] **1. Project foundation (0.1)** — React/TypeScript/Vite, FastAPI, Docker Compose, API contract and project documentation.
- [x] **2. 3D Earth (0.2)** — Cesium globe, camera controls and tracking dashboard.
- [x] **3. First satellite (0.3)** — CelesTrak TLE retrieval, SGP4 propagation, TEME-to-ITRS conversion, position API and ISS rendering.
- [x] **4. Orbit visualisation (0.4)** — Predicted orbit, surface ground track, altitude, speed and TLE-derived orbital elements.
- [x] **5. Satellite catalogue and search (0.5)** — CelesTrak catalogue, cached data, name/NORAD search, orbit category filters and details.
- [x] **6. Time simulation (0.6)** — Playback, speed controls, time stepping and a UTC time scrubber.
- [x] **7. Ground stations and passes (0.7)** — Observer locations saved in the browser, elevation masks and pass windows with peak elevation and azimuth.
- [x] **8. Runtime hardening** — Health checks, failure handling, performance work and deployment guidance.

## Current implementation step

- [x] Default ground track to off.
- [x] Keep catalogue ordering stable when selecting a satellite.
- [x] Remove the unused “OT” profile badge.
- [x] Make the settings button open a modal with Cesium display controls.
- [x] Add icon-only right-panel tabs for selected object, observation point and about.
- [x] Move station selection and next-pass details into the observation-point tab.
- [x] Add initial calculation, data-source and PySatTracker information to the about tab.
- [x] Allow choosing observer latitude and longitude by clicking the globe, then saving it as a ground station.
- [x] Keep catalogue selection stable in place and highlight the single selected satellite.
- [x] Add Cesium controls for satellite imagery, 2D/3D view, star background, Sun and Moon visibility.
- [x] Add five recognizable LEO spacecraft (ISS, NOAA 19, Landsat 9, Terra and Cartosat 2A) using fixed SatNOGS sample TLEs when live data is unavailable.
- [x] Reduce upstream traffic with a persistent disk cache, two-hour default refresh, request spacing and a retry cooldown.
- [x] Use the Lucide satellite icon for catalogue and selected-object markers.
- [x] Enable satellite following by default.
- [x] Add an orbital-data selector for Auto, Sample and CelesTrak-only sources.
- [x] Remove the Earth/view label from the globe overlay.

## Requested roadmap

### Data and satellite details

- [x] Add ESA DISCOSweb object metadata using the `.env` key on the backend, with a persistent 24-hour cache and source/refresh attribution.
- [x] Add ESA mission, object class, mass, shape, dimensions, launch epoch and operator details when available; explicitly mark unavailable facts.
- [x] Add NASA GIBS Earth-observation previews for supported platforms (Terra and Landsat 9), including source/date and a clear empty state for unsupported satellites; clarify that previews are not spacecraft photos.
- [x] Show the TLE epoch and age, mark elements stale after 72 hours, and label calculated positions as SGP4 predictions.
- [x] Load NASA Image Library spacecraft photos and NASA GIBS imagery only when the user requests images; show source/date and clear empty states.
- [x] Prefer photos that clearly show the selected satellite. Skip images that only show its launch vehicle, and show an unavailable state when no suitable spacecraft photo is found.
- [x] **Browse by mission** — Add collections for weather, Earth observation, navigation, space stations, and telescopes. Let visitors hide rocket bodies and debris while browsing.
- [x] **Deep-space spacecraft (issue #3)** — Show Voyager, New Horizons, planet orbiters and planets from JPL Horizons in a Sun-centred view, with distance, light time and orbits around planets, and fade planet orbits in when zooming out.
- [x] **Sun–Earth L1/L2 spacecraft (issue #1)** — Discover L1/L2 spacecraft from JPL Horizons, show them with simulated halo orbits in a Sun–Earth rotating view, and fly the camera out and back across scales.
- [x] **Sun-synchronous and polar orbit tags (issue #2)** — Tag SSO and PO orbits from the TLE, filter the catalogue by them alongside LEO/MEO/GEO/HEO, and show nodal drift and local node time for SSO satellites.
- [x] **Clarify data freshness** — Show when the CelesTrak catalogue last synced alongside the age of the selected satellite’s orbital elements. Label cached data and sample mode clearly.
- [x] **Give imagery more room** — Show larger thumbnails with captions and source credits. Let users open a full-size image and return to the same satellite.
- [x] **Spacecraft 3D models** — Show NASA's real 3D model for the satellites, probes and landing sites NASA 3D Resources covers, loaded only when opened. The drawings made from ESA shape codes were removed in December 2026; craft without a model show their facts only.

### Orbit coverage and visualisation

- [x] Add representative MEO navigation satellites, GEO satellites and HEO/Molniya satellites to the live catalogue experience.
- [x] Show about two future orbits for MEO, GEO and HEO, with a 72-hour API cap and a map control to fit the visible path.
- [x] Adapt trajectory sampling to orbital duration, targeting roughly 360 samples while retaining finer steps for fast LEO motion.
- [x] Preserve search, category filters and single-selection across all orbit classes.
- [x] Animate the selected satellite smoothly between predicted positions at every playback speed. Keep the marker aligned with simulation time when pausing, stepping or scrubbing, and keep it still while playback is paused.
- [x] Apply a time-based gradient to the orbit path and ground track. Distinguish past and upcoming segments, fade the ends, and update the transition as simulation time advances.
- [x] Smooth the orbit path and ground track further and add a subtle arrow to show the direction of travel.
- [x] Add a country-name label overlay toggle using an ArcGIS country/place reference layer over the basemap.
- [x] **Smooth out playback** — Profile scrubbing and 300× playback, then reuse orbit geometry where possible to reduce stutter.
- [x] **Make the map easier to read** — Make the selected satellite easier to spot, improve orbit contrast on light and dark basemaps, and keep controls clear of the globe on small screens.
- [x] **Keep the selected satellite in context** — Indicate when the selected satellite is off-screen or behind Earth, and provide a one-tap **Find satellite** action that brings it into view.
- [x] **Recover from map failures** — Keep the catalogue, simulation clock, and orbital details usable when WebGL or map tiles fail. Show what went wrong and offer a retry for the globe.
- [x] **Make the orbit legend readable without relying on color** — Use distinct line styles for past and upcoming track segments, show each style in the legend, and explain the direction-of-travel marker.
- [x] **Keep past-track dashes consistent as the globe rotates** — The gaps can stretch or look uneven from some viewing angles. Keep the past track evenly dashed (`– – –`) while rotating and zooming the globe.
- [x] **Make the direction-of-travel triangle easier to see** — Increase its size enough to stay legible at normal zoom levels. Use a filled triangle without an outline, matching the upcoming track’s color and aligned with the line so it reads as part of the track.
- [x] **Render the spacecraft above its tracks** — Keep the selected spacecraft marker and label in front wherever its orbit or ground track overlaps them. Preserve globe occlusion when the spacecraft is behind Earth.
- [x] **Consolidate the map controls** — Group **2D / 3D**, **Follow**, and **Fit orbit** in one map toolbar. Keep playback, speed, and **Return to now** together in the timeline.
- [x] **Add a distraction-free globe view** — Collapse both sidebars and the time controls with one control while keeping the selected satellite and orbit visible. Playback carries on as it was. Use the same control to restore everything.

### Selection, dashboard and settings

- [x] Use single satellite selection to avoid confusing multi-selection behavior.
- [x] Selected-object tab: position, orbital parameters, mission/details, imagery when available and useful metadata.
- [x] Increase small supporting text in the dashboard panels for readability.
- [x] Add keyboard access for controls and tabs, and respect reduced-motion preferences.
- [x] Save the selected satellite and map settings in browser local storage. Restore them on reload and fall back to an available satellite if the saved one is missing from the catalogue.
- [x] Remember the active observer location and simulation speed between visits.
- [x] **Make it work on phones** — Give the globe most of the screen and move the catalogue and details into a bottom sheet. Verify that shared satellite links open to a usable view on phones.
- [x] **Polish search** — Rank exact NORAD IDs and name matches first, highlight matches, and let Enter select the top result.
- [x] **Help people recover from an empty search** — Show active catalogue and orbit filters as removable chips beside search. Offer **Clear filters** or **Search all satellites** when there are no results, and keep the search text when filters are removed.
- [x] **Give icon buttons visible labels where space allows** — Label common actions such as **Follow**, **Fit orbit**, and **Ground track**, especially on touch screens where hover tooltips are unavailable.
- [x] **Make button states consistent** — Use consistent hover, pressed, keyboard focus, and selected states across the app. Use a brief visual response to a press and a persistent highlight for a selected toggle.
- [x] **Make the catalogue easier to scan** — Use quieter rows, align NORAD IDs consistently, and highlight the selected satellite with an accent bar. Keep the favorite star in the same spot on each row.
- [x] **Refine the typography** — Use sentence case for most labels, slightly larger text for controls, and tabular numerals so clocks and measurements stay aligned as values update.
- [x] **Satellite quick switcher** — Press `/` outside text fields and dialogs to search by name or NORAD ID. Show recent selections when the search is empty, and support arrow keys and Enter to switch satellites.
- [x] **Jump to a UTC date and time** — Add a date and time picker alongside the simulation scrubber that supports typing. Show the browser-local equivalent below the UTC input before applying it. Pause at the chosen UTC moment and let users include it in a satellite share link.
- [x] **Show local time below UTC** — Display the same simulation moment in the browser’s local time zone on a second line beneath the UTC clock, with the local time zone labeled.
- [x] **Put the basics first** — Show altitude, speed, and time per orbit near the satellite name. Put technical values such as inclination and eccentricity under **Orbital details**, with short definitions.
- [x] **Keep the selected satellite header visible** — Pin the satellite name and key measurements while visitors scroll through imagery or orbital details.
- [x] **Make time travel obvious** — Show **Viewing simulated time** and a prominent **Return to now** button when playback is paused or the clock is away from the current time. Apply the same treatment when someone opens a timed share link.

### Loading states

- [x] Show “Loading satellites…” during initial catalogue load and when switching orbital data sources. Show the empty-search message after the catalogue has loaded and a search returns zero matches.
- [x] Show “Calculating position…” while waiting for the selected satellite’s predicted location. Keep the last valid position visible during routine refreshes for that satellite.
- [x] Show “Calculating orbital path…” while the orbit and ground-track data are pending. Clear the previous satellite’s path when selection changes.
- [x] Show separate loading states for NASA spacecraft photos and Earth-observation previews, from lookup through image download. Give each image a clear unavailable or retry state.
- [x] Make loading, empty and error states consistent for ESA metadata, observer locations, pass predictions and map imagery. Announce meaningful status changes for screen readers.
- [x] **Improve the first load** — Show the globe and selected satellite’s name as soon as they are available, then load the orbit and metadata as each request completes. Show a short loading card while the backend wakes up, with progress feedback and a retry if loading fails.
- [x] **New version button** — A page left open while a release goes out shows a **New version** button in the top bar; pressing it reloads into the new release.

### Observation and passes

- [x] Allow choosing an observation location directly on the map.
- [x] Allow deleting saved ground stations.
- [x] Make upcoming passes easier to use with countdown, rise/set times, peak elevation and azimuth, plus sorting/filtering.

### About and product clarity

- [x] **First-visit walkthrough** — Give new visitors a short interactive guide to finding a satellite, using the globe, and controlling simulation time. Offer **Skip** throughout the walkthrough. Store completed or skipped status in browser local storage so it does not reopen on later visits. A **Show the walkthrough** button in the about tab replays it on request.

- [x] Add an about tab explaining the SGP4 prediction/calculation flow, data sources and coordinate conversion.
- [x] Credit PySatTracker as inspiration: https://github.com/EnguerranVidal/PySatTracker.
- [x] Explain satellite marker/model scale and clarify the prediction limits of TLE-based positions.

## Next up

- [x] **Keep saved ground stations private** — Store saved observer locations in browser local storage instead of the shared backend database, so visitors can't see or delete each other's locations and they survive backend redeploys.
- [x] **Pass alerts** — Let visitors get a reminder before an upcoming pass, for example a browser notification a few minutes ahead or a calendar (.ics) download.
- [x] **Icon for ground locations** — Mark saved observer locations on the globe with a clear ground-station icon.
- [x] **Link previews for shared satellites** — Add a page description and Open Graph/social preview tags so shared links show a title, summary and image in chat apps. The preview is site-wide for now; per-satellite previews would need server-rendered pages.
- [x] **Split up `App.tsx`** — Move the map, timeline and side panels into their own modules so parallel PRs touch less shared code.
- [x] **Use my location** — Add a one-tap button that sets the observation point from the browser's location, with a clear message if permission is denied.
- [x] **Show loading progress for a picked satellite** — When a satellite or far spacecraft is picked but its data hasn't arrived yet, show a small card over the globe with a progress bar and the steps still loading (position, orbital path, spacecraft details, or the JPL Horizons trajectory). Skip the card when data arrives quickly, and don't bring it back for routine refreshes.
- [x] **Where to look** — Show a small sky chart for each pass with its path across the sky, from the rise direction through the peak to the set direction.
- [x] **Sharper star background** — Load 4096 px skybox faces cut from NASA's 16K Deep Star Maps 2020 in the background on desktop, keeping the lighter 2048 px set for first load and on phones.
- [x] **3D planets** — Show Mercury to Pluto as true-size, Sun-lit, textured globes in the Sun-centred view, with axial tilt, spin and Saturn's rings. Each planet's dot hands over to its globe when you fly close; a **Go to planet** picker and `far=planet:<name>` links fly to each one.
- [x] **Planets tab** — A tab to pick a planet and see its facts, live distances and the spacecraft orbiting it or nearby.
- [x] **Simulate planet orbiters properly** — Load planet-centred trajectories at a fine time step for spacecraft orbiting a planet, so they circle the 3D planets correctly.
- [x] **Rovers and landers on other planets** — Spirit, Curiosity, InSight and the others sit still on their 3D planet with their own rover or lander icon, no orbit track. A new **RV** catalogue filter lists them, the details show their site and speed over the ground, and the Planets tab lists them apart from orbiters. Known craft are listed by COSPAR ID; anything within 50 km of a planet's surface also counts as a lander.
- [x] **More landing sites** — Mars (Mars 3, Viking 1 and 2, Pathfinder and Sojourner, Beagle 2, Phoenix, Perseverance and Ingenuity, Zhurong), Venus (Venera 7 to 14, Vega 1 and 2) and Titan (Huygens, with a new Titan globe by Saturn) at their published landing coordinates, with sources in `far/surfaceSites.ts`. Like Opportunity, each site is a catalogue entry under **RV** (and in the Planets tab list) rather than an always-on marker: pick one to fly above it, with its icon, details and a `?far=site:<id>` share link.
- [x] **Finer steps during flybys** — Close passes by planets (any daily sample within 5 million km, or the planet's sphere of influence) get planet-centred samples, hourly across the pass and down to one minute around closest approach. During a pass the spacecraft and its path are drawn around the planet, so flybys curve correctly.
- [x] **Star names** — A **Star names** setting circles and names the brightest stars (blue) and the nearest stars (amber) with their distance in light-years, over the star background in 3D.
- [x] **Signal delay to Earth** — Deep-space, L1/L2 and planet-orbiting spacecraft and rovers show the live one-way and round-trip radio delay to Earth ("Voyager 1: 24 h 3 min"), following the simulation clock, with when a command sent now would arrive. The Planets tab and the deep-space catalogue rows show it too.
- [x] **Star details on click** — Click or tap a circled star (or its name) to open a card with its designation, constellation, spectral type and colour, distance, brightness, coordinates, a short note, where it is in the sky from your observer location, and links to Wikipedia and SIMBAD. Facts are bundled with the app, so no new API is needed.
- [x] **Moon missions** — A true-size, textured 3D Moon at its real position, turned with the IAU model so it always shows Earth the same face, with its orbit around Earth and a Moon entry in **Go to planet** and the Planets tab. Lunar orbiters (LRO, Chandrayaan-2, Danuri, ARTEMIS P1 and P2) are classified as orbiting the Moon and use the fine planet-centred paths. 23 landers and rovers, Apollo 11–17 in gold, sit at their published landing coordinates and are listed under **RV** and in the Planets tab (shared `far/surfaceSites.ts` format for fixed landing sites).
- [x] **Icons in the catalogue** — Each catalogue row starts with a small icon for what it is: space station, telescope, navigation, weather or Earth-observation satellite, other satellites, L1 solar observers, L2 telescopes, deep-space probes, planet orbiters, rovers and landers.
- [x] **Show the whole catalogue as dots** — Draw every satellite in the current filter as light dots, not just the selected one, with a toggle to turn them off. Click or tap a dot to select that satellite.
- [x] **Recently launched** — A collection of objects CelesTrak added in the last 30 days.
- [x] **3D models on the map** — Zoom in on a satellite or far spacecraft that has a NASA 3D model, and the model takes the place of its icon, drawn larger than life so it shows after about ten zoom steps. Around Earth, zooming in goes to the satellite while Follow is on or the pointer is on it, and dragging then turns the view around it. This replaced the **Fly along** camera in December 2026.
- [x] **3D models turned as they fly** — On the map, 25 well-known models take the position their craft normally fly in: the Space Station with its modules along its path, Terra and Aqua with their instruments down, Webb with its sunshield to the Sun, Voyager with its dish to Earth. The other models keep a plain side view. It is the usual position, not live data, and the solar panels don't turn.
- [x] **Moons of Jupiter and Saturn** — Io, Europa, Ganymede and Callisto, and Mimas, Enceladus, Tethys, Dione, Rhea, Titan and Iapetus as true-size, turning 3D globes with NASA maps, placed from hourly JPL Horizons samples (`/api/deep-space/moons`), with faint orbit rings and a "Moons of …" row in the Planets tab (`?far=planet:europa`). Later, maybe: Saturn's small moons and the moons of Uranus and Neptune.
- [x] **Moons of Mars** — Phobos and Deimos as true-size, turning globes in their real lumpy shapes (Deimos from the Ernst et al. 2023 model), with Phil Stooke's maps, placed from JPL Horizons samples every 15 and 45 minutes, with orbit rings, details, Fly to and search (`?far=planet:phobos`). Each planet's moons now load on their own, so Mars doesn't wait for those of Jupiter and Saturn.
- [x] **Sun entry** — The Sun is first in the Planets tab (and **Go to planet**, `?far=planet:sun`): a glowing, true-size 3D Sun turning every 25.4 days, a live NASA SDO image with Visible, Corona, Chromosphere and Hot corona views (refreshed about every 15 minutes), NASA fact-sheet facts, its live distance and light time from Earth, and the spacecraft studying it.
- [x] **Planet image and info** — Show an image and a short info text for each planet in the side panel.
- [x] **Data health page** — Show when each data source (CelesTrak, JPL Horizons, ESA DISCOS, NASA images) last synced and whether it failed. A "Data health" card in the About tab lists each source with a status dot, the age of its data and its last failure, from `GET /api/status/sources`.
- [x] **Faster first load** — Load the deep-space and planet code only when those views are opened. The far-view scenes, planet textures and far-space panels now load on first use, so the Earth view downloads about 1.5 MB less on desktop (about 0.5 MB on phones).
- [x] **Install as an app** — Make the site installable on phones, offered subtly in the About tab. An "Install as an app" card there opens the browser's install dialog where there is one, and gives the menu steps on iPhone and other Android browsers. Opened without a connection, the site shows a short offline page; nothing else is cached.
- [ ] **Constellation families** — Group navigation satellites by family (GPS, Galileo, GLONASS, BeiDou) and show their orbital planes.
- [x] **Distance scale bar** — A scale on the deep-space and planet views in km, AU and light-minutes. Every far view (planets, Sun-centred presets, deep-space craft, L1/L2) shows a bar in the bottom-right corner, measured at the distance of the object in the centre. It rounds to 1, 2 or 5 of km, or of AU from half an AU up; AU is dropped below 0.001 AU and light-seconds stand in under a light-minute.
- [x] **Dwarf planets** — Add Ceres, Eris and Makemake, plus Pluto's moon Charon. Positions and orbits come from JPL Horizons (`/api/deep-space/dwarf-planets`). Ceres (Dawn), Pluto and Charon (New Horizons) have real surface maps; Eris and Makemake were never mapped and stay plain. **Show dwarf planets** (Settings → Deep space, on by default) hides all four with Charon; Fly to always lists them, and the one visited is still drawn.
- [x] **Cache headers** — Let the browser and a CDN cache orbit and catalogue responses, for faster repeat visits and less load on the backend. Each API response now says how long it stays fresh (a day for photos and summaries, minutes for "now" data) and carries an ETag so expired copies are revalidated cheaply; errors are never cached.
- [x] **Privacy-friendly usage counts** — Count which features get used without tracking visitors, shown subtly in the About tab.
- [ ] **Asteroid and Kuiper belts** — Faint bands in the Sun-centred view. Low priority.
- [x] **Places to go first** — A first visit opens "Where to first?" with six pictures: the Space Station, when it flies over you, Apollo 11, Curiosity, Saturn and Voyager 1. Each flies there, says one line about it and offers the next, which also covers the guided tours idea. The **Places** button on the map brings it back. Replaces the walkthrough; shared links open without it.
- [ ] **Historic moments** — Famous dates such as Apollo 11's landing that jump the clock and camera there. Lowest priority, like guided tours.
- [x] **Tidier settings** — Group the settings into **Map** (Basemap: Light · Dark · Satellite, plus a Country labels switch), **Sky** (Stars: Off · Stars · Stars with names), **Catalogue** (dots switch) and **Deep space** (planet orbits, halo orbits). Use switches instead of checkboxes and a three-way picker where options exclude each other. Drop the Sun and Moon settings so they always show, like the planets (the Moon stays hidden in deep-space views). Carry saved choices over to the new options.

## Fixes from the live-site test (2026-12-15)

Found by clicking through the live site on desktop and phone. Highest priority first.

- [x] **Passes and About for far spacecraft** — With a far spacecraft selected (JWST, Voyager, rovers), the Observation tab lists ISS (ZARYA) passes and the About tab shows the ISS's TLE. Say that passes don't apply and show the Horizons source instead.
- [x] **Accurate pass peaks** — Peak elevation comes from one-minute samples with no refinement, so the same pass can read 68.5° or 81.5°. Refine the peak time and elevation like rise and set.
- [x] **One distance everywhere** — The catalogue row and the details panel showed different distances from Earth (Mars objects 1.057 vs 1.050 AU, JWST 402,435 vs 404,503 km). The list now recomputes distances for the current time from the precomputed trajectories, and the selected row uses the same live value as its details panel.
- [x] **Clear message for broken links** — `?sat=` with an unknown or invalid ID silently opens the ISS, and an unknown `far=` ID says "JPL Horizons data is temporarily unavailable". Say the link's object wasn't found.
- [x] **One time zone for times** — Pass times and the signal-delay "command sent at" line use UTC while the top bar shows local time. Show local time (with UTC) consistently.
- [x] **Consistent number formatting** — Mass follows the browser locale ("6'161 kg") while distances always use commas ("404,503 km").
- [x] **Better active status for far spacecraft** — Every Horizons object shows "Active status: unknown", even JWST, SOHO and MRO.
- [x] **Friendly names** — Use one name per object across tabs (header "International Space Station" vs "ISS (ZARYA)"), common names for Horizons objects ("Curiosity" not "Mars Science Laboratory", tidy "EscaPADE STAGE", "ExoMars16 TGO"), and spell out DISCOS shape codes ("Irr").
- [x] **Favorites for far spacecraft** — Far catalogue rows have no favorite star.
- [x] **Plain settings wording** — Drop "Cesium" from the Sun and Moon settings text.
- [x] **Hide Earth coordinates off Earth** — The latitude/longitude readout in the map corner stays visible in the L1/L2 and deep-space views.
- [x] **Phone layout fixes** — The 1× speed menu overlaps **Jump to time**; the details sheet covers a picked planet (only a sliver of Saturn shows); the 2D button disappears in deep-space views but stays disabled in the L1/L2 view. Fixed with the new phone bottom sheet (peek, half and full heights), folded catalogue filters, a compact timeline and a View menu for the map.
- [x] **Check Perseverance in RV** — The live RV filter listed only Curiosity, InSight, Opportunity and Spirit. Confirm Perseverance shows once the landing-sites work is live. Confirmed on 2026-12-23: the RV filter is now called **On a surface**, and it lists "Perseverance and Ingenuity" (under Mars too).

## Consistency review (2026-12-15)

Things that are alike should look and work alike. Found by comparing Earth satellites, deep-space and L1/L2 craft, planet orbiters and landing sites on the live site, desktop and phone. Highest priority first.

- [x] **One catalogue row layout** — Every row's second line is now where it is (one coloured style) · ID, e.g. "Low Earth orbit · NORAD 694", "Deep space · Horizons -239", "Lander on Venus".
- [x] **Badges only for extra facts** — SSO, PO, Stale TLE, Sample, Rocket body and Debris all use the same boxed badge, after the row's live fact.
- [x] **One live fact on every row** — Earth satellites show altitude · period ("414 km · 92.9 min"), every far craft (deep space, L1/L2, planet orbiters, tracked rovers) shows distance from Earth · signal delay, sites show the landing date.
- [x] **Tidy name casing** — Earth satellites are ALL CAPS from CelesTrak ("ATLAS CENTAUR 2"), far craft are Title Case. Show tidied display names and keep the raw name searchable.
- [x] **Same details header for every type** — The subtitle is now the catalogue row's second line for every type ("Low Earth orbit · NORAD 25544", "Deep space · Horizons -239", "Rover on Mars"); launch IDs are left out of the header (they stay in the ESA card), and TLE warnings use the catalogue's boxed badges.
- [x] **Stop repeating numbers in the details panel** — Each type has three headline stats (Earth: altitude, speed, period; far craft: from Earth, signal delay, from Sun or from L1/L2; sites: from Earth, signal delay, landed), shown once; the sections below only add what the strip doesn't.
- [x] **Landing sites get the same sections** — Sites have the stat strip, a signal delay section from their body's live position, mission status and summary; "Ground speed" is gone.
- [x] **One format for coordinates, units and dates** — Every latitude and longitude is now two decimals with N/S and E/W ("6.22° N, 101.21° W"), and launch and landing dates read "18 Feb 2021", from the shared helpers in `format.ts`. The site-only "Ground speed" in km/h goes with the landing-site sections item.
- [x] **One word for what's listed** — The heading says "Satellites", search asks for a "NORAD ID", the map button is "Find satellite" or "Find spacecraft", and the map legend calls a rover "Satellite". Use neutral wording ("Catalogue", "Search name or ID…", one find button).
- [x] **Map marker matches the catalogue icon** — MMX has a rocket in the list but the satellite glyph on the map.
- [x] **Clearer orbit filter** — The row mixes orbit classes with rovers (RV), SSO/PO look like the other chips but act as separate toggles, and planet orbiters ("At Mars") sit under DS. Group into Earth orbit, Lagrange, Deep space, At a planet, On a surface, with SSO/PO styled as their own set. (2026-12-26: now one dropdown beside Mission instead of rows of buttons, so more results fit.)
- [x] **Same font on the phone bottom bar** — An Earth satellite's fact uses the normal font ("414 km · 7.67 km/s"), a far craft's uses monospace; it also rounds 413.5 km to 414 km.
- [x] **Images tab for landing sites** — Showed the ISS's photos; now searches NASA and Wikimedia Commons for the lander or rover itself.
- [x] **About tab for far craft and sites** — Explain JPL Horizons ephemerides for far spacecraft and the published landing coordinates for sites, in place of TLEs, SGP4 and the ground track.
- [x] **Pass message for objects on other planets** — The Observation tab calls Perseverance "the Perseverance and Ingenuity view" and a "far spacecraft". Say passes aren't predicted for objects on other planets.
- [x] **Time badge after picking a site** — Once, picking Perseverance switched the badge to "Viewing simulated time" while the clock was at now. Seen once; reproduce first. Cause: the clock counted one second per timer tick, and browsers skip ticks while the page is busy, so any stall over 3 s left it behind for good. It now adds the time that really passed.

### Second consistency hunt (2026-12-27)

- [x] **Same actions everywhere** — The right-click menu offers Favourite and "Find selected" for far craft too, and Share and Jump to time close on a click outside. Every window dims the page equally lightly.
- [x] **Same facts for alike objects** — One landing list per planet with date, coordinates and a note for every craft; Curiosity and the other tracked rovers show their landing date; the phone's bottom bar shows distance and signal delay for every far craft and site; L1 and L2 list spacecraft in rows; Quick switch uses the catalogue's words.
- [x] **Same numbers** — Shared helpers in `format.ts`: `formatPeriod` (minutes, hours or days), `formatSpeed` (two decimals), true minus signs, "Sep"; image captions use the site's date style and passes give directions as "NNW (340°)".
- [x] **Same words** — British spelling, "ground station" only, map messages name the object, "Go to Earth", and settings have one name each.

## Bug hunt (2026-12-17)

Three find-only checks of the live site and backend: backend and data, performance, features and interface. Full notes with evidence are in the project's `bug-hunt/` files. Items found by more than one check appear once. Highest severity first within each group.

### Backend and data

- [x] **High · CelesTrak refresh runs rarely** — The hourly `orbital-data.yml` ran on schedule only 5 times in 3 days, with gaps of up to 19 h. A CelesTrak timeout failed one run with no retry, so elements are often 6–18 h old and Data health shows them as stale.
- [x] **High · Far spacecraft get no cache headers** — The rules in `cache_headers.py` match only `\d+`, and far craft IDs are negative (-170, -31). Their details, trajectories, flybys, summaries and images get no Cache-Control, while nonsense positive IDs do.
- [x] **Medium · DART listed but can't open** — -135 is in the deep-space list, but its details and trajectory return 404 because it is in the trajectory file's `no_ephemeris` list.
- [x] **Medium · Trajectory routes proxy any ID to Horizons** — `/lagrange/…/{id}/trajectory` and `/deep-space/…/{id}/trajectory` don't check the registry. 399 returns Earth, and random IDs make live Horizons calls behind one shared lock with a 45 s timeout.
- [x] **Medium · One Horizons error blocks far data for 10 min** — Any single failure in `horizons_service._request` starts a 600 s cooldown for all uncached far requests.
- [x] **Medium · One Horizons error fails the weekly registry job** — `discover()` catches only NoEphemeris for each craft. A single timeout aborts the run and nothing is published, leaving the 7-day registry and 8-day trajectory files to run out.
- [x] **Medium · Pluto orbit line always calls Horizons live** — `planet_orbits()` asks for ID 9, but the precomputed file stores 999.
- [x] **Medium · Satellite metadata accepts any number** — `/satellites/-1/metadata` and `/0/metadata` query ESA DISCOS and save the empty answer to disk.
- [x] **Low · Positions before launch** — `?at=1950-01-01` gives a plausible ISS position from before it existed, and the time picker has no lower limit.
- [x] **Low · Far-future orbit crashes** — `/orbit?at=9999-12-31T23:00:00Z&minutes=4320` returns a 500 server error instead of a 422.
- [x] **Low · Raw SGP4 error text** — Decayed or far-future requests answer "SGP4 propagation failed with error code 1".
- [x] **Low · L1/L2 details freeze outside their window** — When `at` is outside `window_at`'s ±60 days, the same position is returned, labelled with the requested time.
- [x] **Low · L1/L2 details accept deep-space craft** — `/lagrange/spacecraft/-31` (Voyager 1) returns L1/L2 distances.
- [x] **Low · Bulk positions uncached** — `/api/satellites/positions` (catalogue dots) has no cache rule.
- [x] **Low · Wikimedia Commons rate limits** — Commons returned HTTP 429 during a burst of requests, and its User-Agent has no contact URL.
- [x] **Low · GIBS preview stretched** — A 640×320 image of the square EPSG:3857 world comes out at twice its width.
- [x] **Low · Off-topic photos** — Hubble's results are all "History of HST" and start with a star field, Apollo 11's first is an anniversary event, and Voyager 1's is likely an illustration.
- [x] **Low · Orbit responses repeat satellite details** — About 670 bytes per sample, so a 1-day path at 10 s steps took 9 s to load. Left to the performance work, since it changes the response shape. Details are now sent once per response and long paths skip a slow conversion step.
- [x] **Low · Usage counts** — `POST /api/usage` has no rate limit, and the `usage-data` branch holds a full copy of master. Now capped at 120 counts per feature per minute, and the backend replaces the branch with one data-only commit (README + counts, no shared history) on its next save.
- [x] **Low · Missing mission status** — No status for the lunar orbiters (LRO, Chandrayaan-2, Danuri, THEMIS-B/C), rocket stages or the Roadster.
- [x] **Low · Moon landers would count as orbiters** — `surface_craft.ROTATION` has no Moon entry. No such lander is in the registry yet. The backend now has the same IAU Moon rotation model as the 3D Moon, so a future lunar lander is pinned to its surface spot.

### Performance

- [x] **High · Backend cold start blocks everything for ~22 s** — With Render asleep, the first ISS position took 22.6 s, against 2 s when warm. Accepted (2026-12-17): the free Render plan stays; Earth now draws while it wakes.
- [x] **High · Earth waits on the backend** — `useGlobe.ts` fetches `/api/map/config` (no-store, no timeout) before any basemap tile. On a cold start the globe is invisible or shows "Loading map imagery…" for 8–24 s, and every visit pays an extra round trip.
- [x] **High · Fast playback floods the API** — At 1 h/s and faster the site makes about 60 position and 60 orbit requests a minute (~1.1 MB). Exact timestamps make every one uncacheable.
- [x] **Medium · Globe redraws every frame while idle** — Cesium's request-render mode is off, so the GPU stays busy, costing battery and heat.
- [x] **Medium · Heavy first download** — 10.5 MB on desktop (Cesium 1.8 MB, 2K skybox 3.1 MB, 4K skybox 5 MB) and 5.4 MB on phone. Pages' max-age=600 revalidates about 20 assets after 10 minutes. Fixed (2026-12-17): the 4K stars load only on maps at least 1700 px wide, so most desktops now download 6.1 MB. Left as is: Cesium's 1.8 MB (needs a custom Cesium build) and Pages' 10-minute cache (set by GitHub).
- [x] **Low · Deep-space planets response is large** — `/api/deep-space/planets` is 736 kB, repeating the same 731 timestamps for each of 11 bodies. Fixed (2026-12-17): one shared time list and 1 km rounding, now ~470 kB (−36%).
- [x] **Low · Catalogue dots cost ~25% frame rate** — Relative measurement in software GL. Checked (2026-12-17): the dots add ~4.5 ms of script per second and no frame-rate drop with the new frame pacing; the earlier drop came from software rendering. No change needed.
- [x] **Low · Whole app re-renders every second** — `useSimulationClock` updates state at App level. Checked (2026-12-17): all page script, including these re-renders, takes ~32 ms per second. Not worth restructuring the shared `App.tsx`.
- [x] **High · Far views redrew every line from scratch each frame** (found 2026-12-27) — About 1.5 MB per frame went to the graphics card at Voyager. The lines now stay there and only their position is updated.

### Features and interface

- [x] **High · Follow doesn't centre some satellites from a link** — `?sat=20580` (Hubble) puts the marker at the edge with its label cut, and Earth isn't drawn for over 20 s. Fixed what could be traced: with the system's reduce-motion setting on, a linked satellite was never framed (it could sit behind Earth); it is now framed once without animation. A restarted globe also frames afresh. Not reproduced otherwise (desktop, phone, cleared cache, tour).
- [x] **High · Quick switch finds only Earth satellites** — Voyager, JWST, rovers and planets give "Nothing matches", though the catalogue search finds them.
- [x] **Medium · Generic planet and Moon details** — `?far=planet:mars` shows the general Sun-centred text and a Voyager fact, not the planet's facts. The Moon is labelled "Planet".
- [x] **Medium · Timeline doesn't follow fast playback** — The scrubber now widens with the speed (±30 min at 1× up to ±5 years at 30 d/s) and re-centres when playback runs past its end.
- [x] **Medium · Upcoming orbit line vanishes at 1 day/s and faster** — At speeds where half the upcoming path passes each second (about 1 h/s for low orbits), the path is now one full orbit drawn as a ring and redrawn every second.
- [x] **Medium · Pass countdown points at the wrong pass** — Sorted by "Highest peak", the "Rises in" header describes a different pass than the one listed first.
- [x] **Medium · "Visible passes" include daylight ones** — They are above-horizon passes, not visible ones.
- [x] **Medium · Star labels show through Earth** — Some are doubled or overlap.
- [x] **Medium · Phone: selected label cut and hidden under controls** — Labels clip, and with the sheet half open the marker sits under the zoom and Find selected row.
- [x] **Medium · Voyager view: inner planets under the map controls** — At smaller widths, Go to planet and zoom cover the Sun and planets.
- [x] **Low · Zoom buttons barely work while following.**
- [x] **Low · Search matches inside words** — "iss" also finds Hope and MRO.
- [x] **Low · Inconsistent counts** — The count now names its list ("Featured 11 / 11", "Catalogue 1266 / 1266"). Was: "11 / 11" and "140 / 140", but "x / 1267" for the Where filters.
- [x] **Low · Basemap error banner over far views** — On phone it also covers the selected marker.
- [x] **Low · Legend shows Selected / Past / Upcoming in planet views** — Nothing is selected there.
- [x] **Low · Walkthrough step wording** — It says "a minute at a time", but steps jump by the timeline range.
- [x] **Low · Unlabelled dropdowns** — Checked: both already have names (the Mission label and a hidden "Go to planet" label), so nothing to change.
- [x] **Low · Usage card date format** — "since 2026-12-17" instead of "17 Dec 2026".
- [x] **Low · No minimum-elevation field for ground stations** — Always 10°.

## Bug hunt (2026-12-26)

A second find-only check of the live site, plus two reports from a phone. Full notes are in the project's `bug-hunt/` files.

- [x] **High · Blank page without WebGL** — The 3D model box threw while starting and took the whole page down. It now shows a message.
- [x] **High · Blank page when the 3D model code can't load** — For example in a tab left open across a release.
- [x] **High · Reset view in far views** — It sent the camera to Earth or empty space while a far craft stayed selected. It now returns to that craft's starting view, ends a fly-along, and near Earth switches Follow off so the view stays.
- [x] **High · One address could tie up the backend** — `/api/satellites/positions` took any year. It now covers 1957 to 2100, like single satellites.
- [x] **Medium · Black trajectories on phones** — Probable cause, not yet confirmed on the phone: a value some phone GPUs get wrong made the lines' dark outline cover them.
- [x] **Medium · Map flashes blue on a tap** — The phone browser's own tap highlight covered the whole map.
- [x] **Medium · Planet orbiters lost after fast playback** — Their orbit loads again once playback slows down, and the planet stays in view until then.
- [x] **Medium · Planets, moons and L1/L2 data never retried** — They now try again every 30 seconds, and Try again reloads them.
- [x] **Medium · Pass requests during fast playback** — Passes load only while the Observation tab is open, at most every 5 seconds.
- [x] **Medium · Mars Odyssey missing at Mars** — Horizons has no orbit for it any more. It now shows at Mars with a note, and keeps its ESA details.
- [x] **Low · Unknown satellite links** — They open the last satellite shown, or the ISS, with one message instead of two.
- [x] **Low · Star card stays open** when the current satellite is picked again.
- [x] **Low · Reminders more than 25 days ahead** never fired.
- [x] **Low · Orbits longer than 3 days** were drawn wrong at 1 week/s and faster.
- [x] **Low · Extreme dates** gave server errors in the far-space routes.
- [x] **Low · Incomplete photo lists** were kept by browsers for a day after a source failed.

## Performance bug hunt (2026-12-27)

A find-only check of speed, downloads and memory.

- [x] **High · Globe lost after many 3D models** — Every model opened kept hold of the graphics card, until the browser dropped the globe. Closing a model now frees it.
- [x] **Medium · Phones downloaded 3D models nobody opened** — A model loads once its box is on screen.
- [x] **Medium · 10× playback asked for the position every second** — Now every 3 seconds, like faster playback.
- [x] **Medium · Background tabs kept asking the backend** — They stop, and catch up as soon as the page is back.
- [x] **Low · The last satellite was still tracked in far views** — Only its path stays current, so the flight back to Earth finds it.
- [x] **Low · Catalogue dots slowed opening far views** — They appear in groups, so the view is rebuilt less often.
- [x] **Low · A second world map loaded under the satellite map** — It now covers only the poles, where it is seen.

## Satellite photos (2026-12-26)

- [x] **Wikimedia photos missing everywhere** — Wikimedia moved its previews to a new address and every photo from it was dropped.
- [x] **Photos by catalogue number** — Wikidata links photos to satellites whatever they are called, so the Tiangong modules and others find theirs.
- [x] **Photos of the same model** — Starlink, GPS, BeiDou, telecom platforms, rocket stages and about 70 other families show pictures of their design, labelled as such.

## Interface pass (2026-12-17)

Things where you'd expect them, and clicks that do what you'd expect.

- [x] **One place for planet facts** — The Planets tab is gone; the Sun, planets and moons show in Selected object, with distance, signal delay and distance from the Sun in the header.
- [x] **Say when a planet can't load** — When planet positions, landing sites, Lagrange points or the spacecraft lists fail to load, the bar at the top of the map says so and that it is trying again, instead of silently staying on Earth. The lists are retried soon, like the rest.
- [x] **Fly to window** — Replaces the Go to planet dropdown, in every view.
- [x] **Every pick opens Selected object** — Map, catalogue, quick switch, panel lists, the selected marker, and stars (which no longer open a floating card).
- [x] **Icons in Quick switch** — The Sun, planets and moons show the same round pictures as Fly to; spacecraft, rovers and landers show their catalogue icon.
- [x] **Images for planets and moons**; none offered for overview views.
- [x] **Images load by themselves** — Opening the Images tab shows the pictures without pressing a button, and the full-size window has Back and Next and closes with a click or tap outside it.
- [x] **Orbit data source in Settings**, not About.
- [x] **Moon and site wording, km near the Moon, Find selected in far views, phone View menu and Filters.**
- [x] **Local time first** in the top clock; Jump to time takes local time.
- [x] **Better time bar** — A larger thumb that stays under the pointer, clock times and dates along the line, a mark for the present and a time preview while hovering or dragging. On desktop the catalogue runs to the bottom of the window with the time bar beside it.
- [x] **Time simulation is optional** — Settings → Time turns the time bar on. Off by default: every view then follows the current time and the bar is hidden.
- [x] **Settings in the right sidebar** — A Settings tab just before About, on desktop and in the phone drawer, instead of a settings window opened from the top bar.
- [x] **Reset session** — A button at the end of the settings deletes everything the site saved in the browser, after asking, and opens it like a first visit.
- [x] **New standard settings** — Satellite basemap, no country labels and no dwarf planets. Visitors who changed any of these keep their choices.

## Animation bug hunt (2026-12-27)

A find-only check of everything that moves, measured frame by frame.

- [x] **High · Follow falls behind in fast playback** — The camera now moves with the satellite every frame, up to 1 hour per second, instead of flying after it.
- [x] **High · 2D zoom undone by Follow** — Follow only slides the map along; the zoom stays as chosen.
- [x] **High · Fly-along turn threw the camera a billion km away** — Switching what the craft looks towards is now a smooth turn on the spot.
- [x] **Medium · Return to Earth missed the satellite** — The flight now ends straight above it, also while time is paused.
- [x] **Medium · Second loading card after each pick** — The small card no longer flashes once a pick has loaded.
- [x] **Medium · Follow undid tilting** — Tilt and heading stay as chosen while following.
- [x] **Medium · Marker shook at the Moon and Mars** — Everything in a frame is now drawn for the same moment.
- [x] **Medium · Orbiters jumped to the planet's centre** — During playback the next stretch of orbit is fetched ahead of time.
- [x] **Medium · Reset view and Fit orbit switched Follow off for good** — They now pause it until the next pick, like dragging.
- [x] **Low · Dots at L1 and L2 stood still** — They now move with time.
- [x] **Low · Long flights got choppy near the end** — Flights run at full frame rate until they land.
- [x] **Low · Zooming in below the satellite threw the view back out** — The view stays at the chosen height.
- [x] **Low · A new pick froze a flight midway, and simulated halo markers hopped** — The flight finishes while the pick loads, and markers glide.
- [x] **Low · Scrolling on the exact centre pixel could stop the globe** — The view is moved a hair to the side when that happens.
- [x] **Star circles stay on their stars** in far views such as Voyager's, where they trailed a frame behind and flickered, and they pass behind the spacecraft's 3D model.

## Phone bug hunt (2026-12-26)

- [x] **Phones on their side** get their own layout: one-row bars and the catalogue or details in a column beside the map.
- [x] **Dragging the globe pauses Follow** until another object is picked, or Follow or Find selected is pressed.
- [x] **Pass reminders show as notifications on Android**, through the service worker.
- [x] **Searching or filtering the catalogue starts at the first result**, and on phones the search opens the panel fully so the keyboard doesn't cover it.
- [x] **Pick location on map** clears the panel off the map on phones, can be cancelled, and then shows the filled-in form.
- [x] **Lost connections**: a pick that can't load says so on the map, and views and details panels load by themselves once the connection is back.
- [x] **Readable planet names in the widest views.**
- [x] **Selected row fully visible when the catalogue opens; Back closes the phone panel; the globe restarts by itself after losing its graphics.**

## Look and feel hunt (2026-12-27)

- [x] **Ground station form** — "Lowest pass height" matches the fields around it instead of being a white browser box.
- [x] **Narrow desktop windows** — Between 880 and 1120 px, catalogue buttons fit their words, orbit names are written out and the map key sits above Places and the coordinates.
- [x] **Cards over the map buttons** — The loading and "Some data missing" cards keep clear of the map controls at every desktop width.
- [x] **"Where to first?" pictures** — New Apollo 11 and Curiosity pictures without scraps of map labels.
- [x] **Live and simulated time** — Simulated time is a filled badge, live time an outlined one; live time in Porcelain is blue instead of red.
- [x] **Hover and press** — Every button takes a tint of its own text colour, clearly stronger while pressed.
- [x] **Map key** — As wide as its text, and dark in Porcelain too so its lines show. "2D/3D" and "Follow" are separate groups.
- [x] **Small layout fixes** — L1 and L2 rows keep "signal 5.4 s" on one line, planet notes match the text around them, a last odd value closes its box, and the themes form an even grid.

## Bug hunt (2026-12-27): backend and data feeds

- [x] **High · Backend errors under load** — With several visitors at once the calculations starved everything else, including the health check. They now run one at a time beside the server, and answers that are the same for everyone (catalogue, dots, planets) are shared.
- [x] **High · Flybys missing for recent launches** — ESCAPADE, MMX and three rocket stages show their close passes again. Their daily samples are at launch time, not midnight, and never matched the planets'.
- [x] **Medium · Roman's path near its launch date** gave a server error, for the same reason.
- [x] **Medium · New satellites had no maker or platform** — Numbers from 100000 are in a second GCAT file, which the weekly job now reads too.
- [x] **Medium · Wikimedia photo lookups** wait their turn and try again when Wikimedia is busy.
- [x] **Medium · One unreadable reply from ESA or NASA** no longer fails the whole details answer.
- [x] **Low · Positions after a craft's data ends** are empty instead of repeating the last one.
- [x] **Low · Far-spacecraft data is rebuilt twice a week**, the backend starts the job itself when it is overdue, and it no longer rebuilds the list on its own when the job is late.
- [x] **Low · Satellites that left the catalogue** are dropped a week after their last orbit data.
- [x] **Medium · Data jobs lost their result** when another job published while they ran. They now add their files on top of the newer ones.

## Data accuracy hunt (2026-12-27)

- [x] **Distances and speeds of craft at the Moon and Mars** come from the planet's path plus the craft's fine orbit, instead of daily samples that put them up to 35,000 km off.
- [x] **Mission texts only about the satellite itself**: a title that redirects to an operator or a general topic is no longer used, and nine far spacecraft gained a text.
- [x] **Right IDs for IMAP, Hayabusa2 and BioSentinel**, so ESA facts match or stay empty.
- [x] **Geosynchronous, not geostationary**, for satellites in tilted 24-hour orbits such as SDO.
- [x] **Corrected values**: Alnilam's position, the Pathfinder site, landing elevations on Mars, Juno's status, SOLAR-1's name, and the moon counts of Jupiter and Saturn.

## Feedback (2026-12-28)

- [x] **Feedback button** — Visitors send a bug, a feature request or feedback from the top bar without an account; each message becomes a GitHub issue. The desktop top bar no longer has a settings button, since Settings is a tab in the right panel.

## Colour themes (2026-12-18)

- [x] **Theme picker** — The lime green is gone. Settings → Look → Colour theme offers Gold & blue (default, matches the site icon), Ice blue, Sunset, Nebula and Graphite. Colours live in `frontend/src/theme/themes.css`.
- [x] **Porcelain theme** — A light theme after the NASA graphics standards: porcelain white panels, worm red highlights, NASA blue labels and the Inter typeface. The space view stays dark.

## Search engines and AI assistants (2026-12-28)

- [x] **Clear title and description**, one main address for all shared links, app details in a form search engines read, and a sitemap.
- [x] **Guide pages** that can be read without running the app: about, Space Station, deep space, planets, and landings on the Moon, Mars, Venus and Titan. Built from the app's own lists (`frontend/src/guide/`) and linked from the About tab.

## Deferred

- [ ] Automated test coverage — deferred at the user’s request; do not add or run tests until requested.
- [ ] **Work while the backend sleeps** — Dropped at the user’s request (2026-12-15). Was: calculate positions and orbits in the browser from cached orbital data while the backend wakes up.

## Suggested implementation order

1. Keep saved ground stations private.
2. Split up `App.tsx` before larger feature work.

## Notes

Satellite positions are propagated predictions from TLE data, not live GPS telemetry. The five offline sample entries use real spacecraft identities but fixed SatNOGS TLE snapshots, clearly labeled with their age; they are not refreshed unless live CelesTrak records are available. ESA DISCOSweb supplies spacecraft metadata; CelesTrak remains the orbital-element source. NASA Image and Video Library photos are screened for spacecraft identity and subject using titles and captions; NASA GIBS supplies Earth-observation visualizations and is not a spacecraft photo archive. Both image searches run on demand. The public NASA image/GIBS services do not require the NASA API key. The country-label toggle overlays Esri's World Boundaries and Places reference map on the default basemap, making the labels removable. Satellite selection is single-select; the list remains in catalogue order and highlights the selected row. Auto uses cached live elements and fills in missing sample spacecraft when available. Sample mode uses the fixed LEO elements.
