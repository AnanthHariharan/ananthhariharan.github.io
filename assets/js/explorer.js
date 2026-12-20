(() => {
  const root = document.querySelector(".explorer");
  const atlas = root.querySelector(".explorer-atlas");
  const stage = root.querySelector(".explorer-stage");
  const globe = root.querySelector(".explorer-globe");
  const regionMap = root.querySelector(".explorer-region");
  const pins = root.querySelector(".explorer-pins");
  const status = root.querySelector(".explorer-status");
  const crumbs = root.querySelector(".explorer-crumbs");
  const album = root.querySelector(".explorer-album");
  const viewer = root.querySelector(".explorer-viewer");
  const viewerImage = viewer.querySelector(".explorer-viewer-image");
  const viewerStatus = viewer.querySelector(".explorer-viewer-status");
  const viewerClose = viewer.querySelector(".explorer-viewer-close");
  const viewerPrev = viewer.querySelector(".explorer-viewer-prev");
  const viewerNext = viewer.querySelector(".explorer-viewer-next");
  const intro = root.querySelector(".explorer-intro");
  const still = matchMedia("(prefers-reduced-motion: reduce)");
  const lang = document.documentElement.lang;
  const siteRoot = new URL(document.documentElement.dataset.siteRoot || "./", document.baseURI);
  const data = new URL("data/explorer/", siteRoot);
  const release = new URL(document.currentScript.src).search;
  const svgNS = "http://www.w3.org/2000/svg";
  const regionCode = /^([A-Z]{3}-[A-Z]{2})-.+$/;

  let locations, regions, regionGroups, places, boundaries, world;
  let width = 0, height = 0, activeRegion = null, activePlace = null;
  // Orthographic rotation uses the negative longitude and latitude of the center.
  let rotation = [-105, -35], zoom = 1;
  let cameraFrame, finishFlight, routeVersion = 0, drag;
  let spinFrame;
  let spinPaused = false;
  let messages = {};
  let viewedPlace, viewedIndex;

  function message(key, fallback, fields = {}) {
    return (messages[key] || fallback).replace(/\{(\w+)\}/g, (_, name) => fields[name]);
  }

  async function json(url) {
    const response = await fetch(url);
    if (!response.ok) throw new Error(`${url}: ${response.status}`);
    return response.json();
  }

  function textElement(tag, text) {
    const node = document.createElement(tag);
    node.textContent = text;
    return node;
  }

  function link(label, id, coordinates) {
    const anchor = textElement("a", label);
    anchor.href = id ? `#${encodeURIComponent(id)}` : "#";
    if (coordinates) anchor.title = label;
    return anchor;
  }

  function setPath(svg, css, path) {
    let node = svg.querySelector(`.${css}`);
    if (!node) {
      node = document.createElementNS(svgNS, "path");
      node.setAttribute("class", css);
      svg.append(node);
    }
    node.setAttribute("d", path || "");
  }

  const featureCollection = (features) => ({ type: "FeatureCollection", features });

  // GeoJSON rings from different sources use different winding conventions.
  function orient(features) {
    for (const { geometry } of features) {
      if (!geometry) continue;
      const polygons = geometry.type === "Polygon" ? [geometry.coordinates] : geometry.coordinates;
      for (const polygon of polygons) {
        if (d3.geoArea({ type: "Polygon", coordinates: polygon }) > 2 * Math.PI) {
          for (const ring of polygon) ring.reverse();
        }
      }
    }
    return features.filter(({ geometry }) => geometry);
  }

  function setPins(items) {
    pins.replaceChildren(...items.filter(({ coordinates }) => coordinates).map((item) => {
      const anchor = link(item.name, item.id, item.coordinates);
      anchor.className = "explorer-pin";
      anchor.dataset.id = item.id;
      anchor.setAttribute("aria-label", item.name);
      const label = textElement("span", item.name);
      label.setAttribute("aria-hidden", "true");
      anchor.replaceChildren(label);
      return anchor;
    }));
  }

  function positionPins(projection, items, center) {
    const byId = new Map(items.map((item) => [item.id, item]));
    const placed = [];
    const leaders = [];
    for (const node of pins.children) {
      const { coordinates } = byId.get(node.dataset.id);
      const [x, y] = projection(coordinates);
      const behind = center && d3.geoDistance(center, coordinates) >= Math.PI / 2 - .02;
      node.hidden = behind || x < 8 || x > width - 8 || y < 8 || y > height - 8;
      if (node.hidden) continue;

      let target = [x, y];
      if (!center) {
        // Give nearby places separate targets while showing their true positions.
        const available = ([px, py]) => px >= 11 && px <= width - 11 && py >= 11 && py <= height - 11 &&
          placed.every(([otherX, otherY]) => Math.hypot(px - otherX, py - otherY) >= 23);
        for (let step = 1; !available(target) && step <= 32; step++) {
          const angle = step * 2.4;
          const radius = 13 * Math.sqrt(step);
          const candidate = [x + Math.cos(angle) * radius, y + Math.sin(angle) * radius];
          if (available(candidate)) target = candidate;
        }
        placed.push(target);
        if (target[0] !== x || target[1] !== y) leaders.push(`M${x},${y}L${target.join(",")}`);
      }
      node.style.left = `${target[0]}px`;
      node.style.top = `${target[1]}px`;
    }
    if (!center) setPath(regionMap, "atlas-leaders", leaders.join(""));
  }

  function drawGlobe() {
    const projection = d3.geoOrthographic().rotate(rotation)
      .translate([width / 2, height / 2]).scale(Math.min(width, height) * .455 * zoom).precision(.6);
    const path = d3.geoPath(projection);
    setPath(globe, "atlas-water", path({ type: "Sphere" }));
    setPath(globe, "atlas-land", path(world));
    setPath(globe, "atlas-graticule", path(d3.geoGraticule10()));
    if (atlas.dataset.view !== "region") positionPins(projection, regions, [-rotation[0], -rotation[1]]);
  }

  function pauseSpin() {
    spinPaused = true;
    cancelAnimationFrame(spinFrame);
  }

  function startSpin() {
    if (spinPaused || still.matches || activeRegion) return;
    let previous = performance.now();
    function tick(now) {
      if (spinPaused || still.matches || activeRegion) return;
      const elapsed = now - previous;
      if (elapsed >= 1000 / 30) {
        rotation[0] = (rotation[0] + Math.min(elapsed, 50) * 0.003) % 360;
        previous = now;
        drawGlobe();
      }
      spinFrame = requestAnimationFrame(tick);
    }
    spinFrame = requestAnimationFrame(tick);
  }

  function stopFlight() {
    cancelAnimationFrame(cameraFrame);
    finishFlight?.();
    finishFlight = undefined;
  }

  function animateTo(coordinates) {
    stopFlight();
    const start = [...rotation];
    const distance = ((-coordinates[0] - start[0] + 540) % 360 + 360) % 360 - 180;
    const fromZoom = zoom;
    return new Promise((resolve) => {
      if (still.matches) {
        rotation = [-coordinates[0], -coordinates[1]];
        return resolve();
      }
      finishFlight = resolve;
      const startTime = performance.now();
      const frame = (now) => {
        const progress = Math.min((now - startTime) / 640, 1);
        const t = progress * progress * (3 - 2 * progress);
        rotation = [start[0] + distance * t, start[1] + (-coordinates[1] - start[1]) * t];
        zoom = fromZoom + .75 * t;
        drawGlobe();
        if (progress < 1) cameraFrame = requestAnimationFrame(frame);
        else stopFlight();
      };
      cameraFrame = requestAnimationFrame(frame);
    });
  }

  function drawRegion(group) {
    const codes = new Set(group.members.map((id) => {
      const [country, code] = id.split("-");
      const mapping = locations.regions[id];
      if (mapping?.boundaryCountry && !mapping.boundary) return mapping.boundaryCountry;
      return `${mapping?.boundaryCountry || country}-${mapping?.boundary || code}`;
    }));
    const selected = boundaries.filter(({ properties: p }) => codes.has(p.country) || codes.has(`${p.country}-${p.code}`));
    const pointFeatures = group.places.filter((place) => place.coordinates).map((place) => ({
      type: "Feature", properties: {}, geometry: { type: "Point", coordinates: place.coordinates },
    }));
    const extent = featureCollection([...selected, ...pointFeatures]);
    const projection = d3.geoAzimuthalEqualArea().rotate([-group.coordinates[0], -group.coordinates[1]])
      .clipAngle(92).precision(.5);
    if (selected.length || pointFeatures.length > 1) {
      projection.fitExtent([[width * .12, height * .12], [width * .88, height * .88]], extent);
    }
    if (!Number.isFinite(projection.scale()) || !selected.length && pointFeatures.length <= 1) {
      projection.scale(Math.min(width, height) * 5).translate([width / 2, height / 2]);
    }
    projection.clipExtent([[0, 0], [width, height]]);
    const nearby = boundaries.filter((feature) => !selected.includes(feature) &&
      d3.geoDistance(feature.center, group.coordinates) < .65);
    const path = d3.geoPath(projection);
    setPath(regionMap, "atlas-context", path(world));
    setPath(regionMap, "atlas-neighbours", path(featureCollection(nearby)));
    setPath(regionMap, "atlas-selected", path(featureCollection(selected)));
    positionPins(projection, group.places);
    status.textContent = selected.length ? "" : message("noBoundary", "Regional boundary unavailable.");
  }

  function resize() {
    ({ width, height } = stage.getBoundingClientRect());
    if (!width || !height || !world) return;
    for (const svg of [globe, regionMap]) svg.setAttribute("viewBox", `0 0 ${width} ${height}`);
    if (atlas.dataset.view === "region" && activeRegion && boundaries) {
      drawRegion(activeRegion);
    } else {
      drawGlobe();
    }
  }

  function photoUrl(photo, width) {
    const url = new URL(photo.full);
    return new URL(
      `/cdn-cgi/image/width=${width},quality=76,format=webp,metadata=none${url.pathname}`,
      url.origin,
    ).href;
  }

  function photoAlt(place, photo, index) {
    return photo.alt || message("photoAlt", "{place}, photograph {number}", { place: place.name, number: index + 1 });
  }

  function viewPhoto(place, index) {
    viewedPlace = place;
    viewedIndex = index;
    const photo = place.photos[index];
    const image = document.createElement("img");
    image.alt = photoAlt(place, photo, index);
    image.decoding = "async";
    const thumbnail = photo.thumb || photoUrl(photo, 720);
    let usingThumbnail = false;
    image.addEventListener("error", () => {
      if (!usingThumbnail) {
        usingThumbnail = true;
        image.src = thumbnail;
      } else if (image.isConnected) {
        image.hidden = true;
        viewerStatus.textContent = message("viewerError", "This photograph could not be loaded.");
      }
    });
    image.src = photoUrl(photo, 1600);
    viewerImage.replaceChildren(image);
    viewerStatus.textContent = "";
    viewerPrev.hidden = viewerNext.hidden = place.photos.length < 2;
    if (!viewer.open) viewer.showModal();
  }

  function stepPhoto(offset) {
    const count = viewedPlace.photos.length;
    if (count > 1) viewPhoto(viewedPlace, (viewedIndex + offset + count) % count);
  }

  function initViewer() {
    viewer.setAttribute("aria-label", message("viewer", "Photo viewer"));
    viewerClose.setAttribute("aria-label", message("viewerClose", "Close viewer"));
    viewerPrev.setAttribute("aria-label", message("viewerPrev", "Previous photograph"));
    viewerNext.setAttribute("aria-label", message("viewerNext", "Next photograph"));
    viewerClose.addEventListener("click", () => viewer.close());
    viewerPrev.addEventListener("click", () => stepPhoto(-1));
    viewerNext.addEventListener("click", () => stepPhoto(1));
    viewer.addEventListener("click", (event) => {
      if (event.target === viewer) viewer.close();
    });
    viewer.addEventListener("keydown", (event) => {
      if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
      event.preventDefault();
      stepPhoto(event.key === "ArrowLeft" ? -1 : 1);
    });
    viewer.addEventListener("close", () => {
      viewerImage.replaceChildren();
      viewerStatus.textContent = "";
    });
  }

  function showAlbum(place, group) {
    album.hidden = false;
    const regionName = messages.region?.[place.region] || locations.regions[place.region]?.name;
    const albumLabel = messages.label?.[place.id] || (lang === "en" ? place.albumLabel : null);
    const label = albumLabel || [place.name, regionName].filter(Boolean).join(", ");
    const summary = document.createElement("p");
    summary.className = "explorer-place-intro";
    summary.tabIndex = -1;
    summary.append(textElement("strong", label));
    const description = messages.note?.[place.id] || place.description;
    if (description) {
      const note = textElement("span", description);
      if (lang !== "en" && !messages.note?.[place.id]) note.lang = "en";
      summary.append(document.createElement("br"), note);
    }
    const gallery = document.createElement("div");
    gallery.className = "explorer-gallery";
    for (const [i, photo] of place.photos.entries()) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "explorer-photo";
      button.addEventListener("click", () => viewPhoto(place, i));
      const image = document.createElement("img");
      image.src = photo.thumb || photoUrl(photo, 720);
      image.loading = i < 4 ? "eager" : "lazy";
      image.decoding = "async";
      image.alt = photoAlt(place, photo, i);
      image.addEventListener("error", () => {
        button.replaceChildren(message("openPhoto", "Open photograph {number}", { number: i + 1 }));
      }, { once: true });
      button.append(image);
      gallery.append(button);
    }
    album.replaceChildren(summary, gallery);
    crumbs.replaceChildren(link(message("photographs", "Explorer")), link(group.name, group.id));
    return summary;
  }

  async function route() {
    if (viewer.open) viewer.close();
    const version = ++routeVersion;
    let id;
    try { id = decodeURIComponent(location.hash.slice(1)); } catch { id = ""; }
    stopFlight();
    const priorRegion = activeRegion;
    const priorPlace = activePlace;
    activePlace = places.get(id) || null;
    activeRegion = regionGroups.get(activePlace?.region || id) || null;
    const group = activeRegion;
    if (group) pauseSpin();
    intro.hidden = Boolean(group);
    crumbs.hidden = !group;
    atlas.hidden = Boolean(activePlace);
    album.hidden = !activePlace;
    status.textContent = "";

    if (activePlace) {
      const summary = showAlbum(activePlace, group);
      if (priorRegion) summary.focus({ preventScroll: true });
      return;
    }

    if (!group) {
      zoom = 1;
      atlas.dataset.view = "globe";
      stage.tabIndex = 0;
      setPins(regions);
      if (!regions.length) status.textContent = message("noRegions", "No regions have been added yet.");
      resize();
      if (priorRegion) stage.focus({ preventScroll: true });
      return;
    }

    crumbs.replaceChildren(link(message("back", "← Globe")), textElement("span", group.name));
    stage.tabIndex = -1;
    const shouldFly = !priorPlace && atlas.dataset.view !== "region" && group.coordinates;
    if (shouldFly) {
      atlas.dataset.view = "globe";
      setPins([]);
      resize();
    }
    if (!group.coordinates) {
      atlas.dataset.view = "region";
      setPins([]);
      regionMap.replaceChildren();
      status.textContent = message("noCoords", "Map coordinates have not been recorded for this region yet.");
      return;
    }

    const fly = shouldFly ? animateTo(group.coordinates) : Promise.resolve();
    try {
      const [layers] = await Promise.all([boundaryData(), fly]);
      if (version !== routeVersion) return;
      boundaries = layers;
      atlas.dataset.view = "region";
      setPins(group.places);
      resize();
      crumbs.querySelector("a")?.focus({ preventScroll: true });
    } catch (error) {
      if (version !== routeVersion) return;
      console.error(error);
      status.textContent = message("mapError", "The region map could not load. Please reload to try again.");
    }
  }

  let boundaryRequest;
  function boundaryData() {
    boundaryRequest ??= json(new URL("regions.json", data)).then((source) =>
      orient(source.features).map((feature) => ({ ...feature, center: d3.geoCentroid(feature) }))
    ).catch((error) => {
      boundaryRequest = undefined;
      throw error;
    });
    return boundaryRequest;
  }

  function enableDrag() {
    stage.addEventListener("focusin", pauseSpin);
    stage.addEventListener("wheel", pauseSpin, { passive: true });
    stage.addEventListener("keydown", (event) => {
      if (activeRegion) return;
      const offsets = { ArrowLeft: [-15, 0], ArrowRight: [15, 0], ArrowUp: [0, 15], ArrowDown: [0, -15] };
      const offset = offsets[event.key];
      if (!Array.isArray(offset)) return;
      event.preventDefault();
      rotation = [rotation[0] + offset[0], Math.max(-85, Math.min(85, rotation[1] + offset[1]))];
      stage.focus({ preventScroll: true });
      drawGlobe();
    });
    stage.addEventListener("pointerdown", (event) => {
      pauseSpin();
      if (activeRegion || !event.isPrimary || event.button !== 0 || event.target.closest("a")) return;
      stopFlight();
      drag = { id: event.pointerId, x: event.clientX, y: event.clientY, rotation: [...rotation] };
      stage.setPointerCapture(event.pointerId);
    });
    stage.addEventListener("pointermove", (event) => {
      if (drag?.id !== event.pointerId) return;
      const degreesPerPixel = 145 / Math.min(width, height);
      rotation = [
        drag.rotation[0] + (event.clientX - drag.x) * degreesPerPixel,
        Math.max(-85, Math.min(85, drag.rotation[1] - (event.clientY - drag.y) * degreesPerPixel)),
      ];
      drawGlobe();
    });
    stage.addEventListener("lostpointercapture", () => { drag = null; });
  }

  async function initialize() {
    const localization = lang === "en" ? Promise.resolve({}) :
      json(new URL(`data/i18n/${lang}-explorer.json${release}`, siteRoot));
    const stringsReady = localization.then((strings) => { messages = strings; });
    const [catalog, map, photoIndex] = await Promise.all([
      json(new URL(`locations.json${release}`, data)),
      json(new URL("world.json", data)),
      json(new URL(`r2-albums.json${release}`, data)),
      stringsReady,
    ]);
    locations = catalog;
    world = featureCollection(orient(map.features));
    const groups = new Map();
    regionGroups = new Map();
    places = new Map();
    for (const { id, name, members } of locations.groups) {
      const group = { id, name: messages.region?.[id] || name, members, places: [] };
      regionGroups.set(id, group);
      for (const member of members) regionGroups.set(member, group);
    }
    for (const entry of photoIndex.places) {
      const region = entry.id.match(regionCode)?.[1];
      if (!region) continue;
      const place = { ...locations.places[entry.id], ...entry, name: messages.place?.[entry.id] || entry.name, region };
      places.set(place.id, place);
      let group = regionGroups.get(region);
      if (!group) {
        group = { id: region, members: [region], name: messages.region?.[region] || locations.regions[region]?.name || region, places: [] };
        regionGroups.set(region, group);
      }
      groups.set(group.id, group);
      group.places.push(place);
    }

    const collator = new Intl.Collator(lang);
    regions = [...groups.values()].sort((a, b) => collator.compare(a.name, b.name));
    for (const group of regions) {
      group.places.sort((a, b) => collator.compare(a.name, b.name));
      const coordinates = group.places.flatMap((place) => place.coordinates ? [place.coordinates] : []);
      group.coordinates = coordinates.length ? d3.geoCentroid({ type: "MultiPoint", coordinates }) : null;
    }
    initViewer();
    enableDrag();
    new ResizeObserver(resize).observe(stage);
    addEventListener("hashchange", route);
    await route();
    startSpin();
  }

  initialize().catch((error) => {
    console.error(error);
    status.textContent = message("atlasError", "The atlas could not load. Please reload to try again.");
  });
})();
