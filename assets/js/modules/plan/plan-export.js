/* Electric Pro V29 — Проект квартиры: печатный лист (Remplanner-стиль).
   Кнопка 📄 собирает лист А4: рамка со штампом, план в чистом виде (без
   сетки и подложки), экспликация помещений, легенда, спецификация точек.
   Готовый PDF скачивается напрямую; системная печать доступна отдельной кнопкой. */
(() => {
  "use strict";
  window.EP = window.EP || {};

  const T = { sheet: "План электрики", made: "Исполнитель", obj: "Объект", addr: "Адрес", client: "Заказчик", area: "Площадь", roomsN: "Помещений", date: "Дата", legend: "Условные обозначения", expl: "Экспликация помещений", spec: "Спецификация точек", door: "Дверь", win: "Окно", panel: "Щит", genplan: "Общий план", specSheet: "Экспликация и условные обозначения", tracesOf: (name) => `Трассы: ${name}`,
    stage: "Стадия", stageVal: "Р", sheetNo: "Лист", sheetsN: "Листов", scaleLbl: "Масштаб",
    docTitle: "Проект электроснабжения", titleSheet: "Титульный лист",
    unfolds: "Развёртки стен", scheme: "Однолинейная схема", circuits: "Линии и щит",
    dimsOf: (name) => `Размеры и высоты: ${name}`,
    // ГОСТ 21.110 — спецификация оборудования, изделий и материалов
    specGost: "Спецификация оборудования, изделий и материалов",
    specCols: ["Позиция", "Наименование и техническая характеристика", "Тип, марка, обозначение документа, опросного листа",
      "Код оборудования, изделия, материала", "Поставщик", "Единица измерения", "Коли-<br>чество", "Масса единицы, кг", "Примечание"],
    secShields: "Щитовые устройства", secCables: "Провода и кабели",
    secDevices: "Электроустановочные изделия", secMount: "Монтажные изделия",
    byDesign: "по дизайн-проекту", section: "Электрооборудование и электроосвещение",
    // ---- основной комплект рабочих чертежей (ГОСТ Р 21.101) ----
    gen: "Общие данные", vedDraw: "Ведомость рабочих чертежей основного комплекта",
    vedRef: "Ведомость ссылочных и прилагаемых документов", notes: "Общие указания",
    loads: "Таблица расчётных нагрузок", cablelog: "Кабельный журнал",
    specNote: `<b>Примечание:</b><br>1. Количество материалов уточняется по месту.<br>2. В спецификации указаны рекомендуемые материалы и оборудование.<br>Допускается замена указанных материалов и оборудования на другие с аналогичными характеристиками, имеющие сертификаты соответствия Госстандарта РФ.` };
  // слои-«трассы» — те, что реально прокладываются кабелем (не считая dims/labels/routes —
  // это служебные оверлеи, не самостоятельный вид работ)
  const TRACE_LAYER_IDS = ["light", "power", "lv", "tv", "cctv", "ac", "warm"];

  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const core = () => EP.Plan.Core;
  const G = () => EP.Plan.Geometry;
  const rooms = () => EP.Plan.Rooms;

  // масштаб символов/подписей на печатных планах и развёртках — сессионная настройка
  // (как S.sym в живой развёртке, plan-unfold.js: не часть модели проекта,
  // сбрасывается между сессиями), крутится ползунком в шторке 📄 перед печатью
  let pdfScale = 1, pdfTextScale = 1, previewZoom = 1, previewEdit = false;
  let previewRoom = "", previewTimer, strokeScale = 1, allLayers = false, outsideDims = false;
  let compact = false, controlPage = false;
  // Один и тот же шрифт при измерении и в svg2pdf.
  let printFont;
  function ensurePrintFont() {
    if (!window.FontFace || !document.fonts) return Promise.resolve();
    if (!printFont) {
      const face = new FontFace("EPPlanPrint", "url(/assets/js/vendor/pdf/DejaVuSans.ttf)");
      document.fonts.add(face);
      printFont = face.load().catch(() => { printFont = null; });
    }
    return printFont;
  }
  const manualCallouts = new Map();
  const calloutKey = (p, id) => JSON.stringify([p.id, p.activeFloorId || p.floors?.[0]?.id || "", id,
    ...(p.roomSheet ? [p.rooms[0].id] : [])]);
  let pdfSymbols = "current", pdfLegend = true, pdfJob = null, pdfModule;
  const SYMBOL_STYLES = { current: "Как на плане", catalog: "Каталог", gost: "ГОСТ", design: "Дизайн", simple: "Простые" };
  const profiles = {
    client: ["Заказчик", "title plan expl", false, false, false, false],
    installer: ["Монтажник", "plan dims unfolds", true, true, true, false],
    routes: ["Трассировка", "plan traces cablelog", true, false, false, true],
    finish: ["Чистовой монтаж", "plan unfolds spec", false, true, false, false],
    full: ["Полный проект", null, true, true, true, true]
  };
  let profile = "", perRoom = false, mono = false, logo = "", stampOrg = "", stampProject;
  const flags = { qf: true, height: true, names: true, dims: null, numbers: false, links: false, cables: false };
  function chooseProfile(id) {
    const row = profiles[id]; if (!row) return;
    profile = id;
    compact = id === "full" || id === "installer";
    controlPage = compact;
    previewRoom = "";
    pdfSections = new Set(row[1] ? row[1].split(" ") : SECTIONS.map(s => s.id));
    pdfLegend = true; perRoom = ["installer", "finish", "full"].includes(id);
    Object.assign(flags, { qf: row[2], height: row[3], dims: row[4], cables: row[5], names: true, links: id === "installer" || id === "full", numbers: id === "installer" || id === "finish" });
  }
  function numbered(p) {
    const codes = { socket: "Р", switch: "В", light: "С", bra: "Бр", track: "Тр" }, counts = {}, map = new Map();
    for (const e of p.elements || []) {
      const types = e.type === "block" ? (e.params || {}).items || [] : [e.type];
      const tags = types.map(t => codes[t]).filter(Boolean).map(c => c + (counts[c] = (counts[c] || 0) + 1));
      if (tags.length) map.set(e.id, tags.join(" · "));
    }
    return map;
  }
  function roomCopy(p, room) {
    const inside = q => q && G().pointInPolygon(q, room.points);
    const belongs = q => q.wallId ? String(q.wallId).split(":")[0] === room.id : inside(q);
    const pick = (key, fn) => (p[key] || []).filter(fn);
    return Object.assign({}, p, { rooms: [room], underlay: null, routes: [], guides: [],
      elements: pick("elements", e => roomOfEl(p, e) === room), panels: pick("panels", inside),
      openings: pick("openings", belongs), ledStrips: pick("ledStrips", belongs),
      appliances: pick("appliances", belongs), notes: pick("notes", inside),
      dims: pick("dims", d => inside(d.a) && inside(d.b)), beams: pick("beams", b => inside(b.a) || inside(b.b)),
      voids: pick("voids", v => inside(v.a) || inside(v.b)), roomSheet: true });
  }
  function applyPrintLayers(p, extra) {
    const layers = (p.layers || []).map(l => {
      let visible = l.visible;
      if (l.id === "dims" && flags.dims != null && !extra?.traceSheet) visible = flags.dims;
      if (l.id === "dims" && (extra?.control || extra?.overview)) visible = false;
      if (l.id === "labels") visible = flags.qf || flags.names;
      if ((profile || flags.cables) && !extra && l.id === "routes") visible = flags.cables || profile === "routes" || profile === "full";
      if (profile && (!extra || extra.overview) && l.id === "furn") visible = profile === "client" || (profile === "full" && !extra?.overview);
      if (l.id === "routes" && (extra?.overview || p.roomSheet || extra?.control)) visible = false;
      return Object.assign({}, l, { visible });
    });
    return Object.assign({}, p, { layers });
  }
  function savePositions(p) {
    if (!p || core().locked()) return;
    const positions = (p.elements || []).flatMap(e => {
      const key = JSON.stringify([p.id, e.floorId || (p.floors?.[0]?.id || ""), e.id]);
      const pos = manualCallouts.get(key);
      return pos ? [{ id: e.id, x: pos.x, y: pos.y }] : [];
    });
    core().commit();
    if (positions.length) p.settings.printCallouts = positions;
    else delete p.settings.printCallouts;
    core().persist("print-callouts");
  }
  function loadPositions(p) {
    if (stampProject === p) return;
    previewRoom = ""; stampProject = p; logo = ""; stampOrg = "";
    manualCallouts.clear();
    const saved = p.settings?.printCallouts;
    if (!Array.isArray(saved)) return;
    const ids = new Map((p.elements || []).map(e => [e.id, e]));
    for (const q of saved) {
      const e = q && ids.get(q.id);
      if (e && Number.isFinite(q.x) && Number.isFinite(q.y))
        manualCallouts.set(JSON.stringify([p.id, e.floorId || p.floors?.[0]?.id || "", e.id]), { x: q.x, y: q.y });
    }
  }
  function pdfProject(p) {
    if (flags.numbers || flags.links || controlPage) {
      const tags = numbered(p);
      p = Object.assign({}, p, { printNumbers: flags.numbers ? tags : null,
        lightTags: (flags.links || controlPage) ? tags : null, lightLabels: (flags.links || controlPage) ? G().lightLabels(p, tags) : null });
    }
    if (allLayers) {
      const used = new Set((p.elements || []).map(e => e.layer));
      p = Object.assign({}, p, { layers:(p.layers || []).map(l => used.has(l.id) ? {...l,visible:true} : l) });
    }
    if (pdfSymbols === "current") return p;
    return Object.assign({}, p, { settings: Object.assign({}, p.settings, { symbolStyle: pdfSymbols, realScale: false }) });
  }
  function setSymbols(style) { if (Object.prototype.hasOwnProperty.call(SYMBOL_STYLES, style)) pdfSymbols = style; }
  function legendRows(p) {
    const out = [], seen = new Set(), EL = EP.Plan.Elements;
    const add = (e) => {
      const key = JSON.stringify([e.type, e.kind, e.keys, e.swKind, e.threeKind, e.feed, e.led, e.wire]);
      if (seen.has(key)) return; seen.add(key);
      let name = (EL.TYPES[e.type] || {}).name || e.type;
      const kind = EL.kindName ? EL.kindName(e) : "";
      if (kind) name += " — " + kind;
      if (e.type === "output3") name += e.threeKind === "socket" ? " — розетка 380 В" : " — кабельный вывод 380 В";
      if (e.type === "switch") name += ", " + (e.keys || 1) + "-клавишный" + (e.swKind === "pass" ? ", проходной" : e.swKind === "cross" ? ", перекрёстный" : e.swKind === "dimmer" ? ", диммер" : "");
      out.push({ element: e, name });
    };
    (p.elements || []).forEach((e) => {
      if (e.type === "block") ((e.params || {}).items || []).forEach((type, i) => add(Object.assign({}, e, { type }, type === "switch" ? G().postMeta(e, i) : {})));
      else add(e);
    });
    if ((p.panels || []).length) add({ type: "panel" });
    if ((p.openings || []).some((e) => e.type === "window")) add({ type: "window" });
    if ((p.openings || []).some((e) => e.type !== "window")) add({ type: "door" });
    return out;
  }
  const perLegend = () => Math.max(1, Math.floor((planArea().h - 14) / 16));
  function buildLegendPages(p) {
    const rows = legendRows(p), per = perLegend(), pages = [];
    for (let i = 0; i < Math.max(1, rows.length); i += per) {
      pages.push({ title: T.legend, body: `<p class="note-s">Стиль: ${esc(SYMBOL_STYLES[p.settings.symbolStyle] || "Простые")}. Цвет точки соответствует её линии питания. h — высота установки в сантиметрах; QF — обозначение автомата.</p>
        <table class="tb"><thead><tr><th>Символ</th><th>Русская расшифровка</th></tr></thead><tbody>${rows.slice(i, i + per).map((r) => `<tr><td style="width:22mm;text-align:center">${EP.Plan.Render.symbolSvg(r.element, p.settings.symbolStyle)}</td><td>${esc(r.name)}</td></tr>`).join("")}</tbody></table>
        ${!rows.length ? '<p>На плане пока нет электроточек.</p>' : ''}` });
    }
    return pages;
  }
  function printWarnings(p, singlePlan = false) {
    const hidden = new Set((p.layers || []).filter(l => l.visible === false).map(l => l.id));
    const excluded = allLayers ? [] : (p.elements || []).filter(e => hidden.has(e.layer));
    const warnings = [];
    if (excluded.length) {
      const layers = [...new Set(excluded.map(e => layerName(p,e.layer)))];
      warnings.push("На общем плане и листах комнат скрыто точек: " + excluded.length + " (" + layers.join(", ") + ").");
    }
    if (perRoom && !singlePlan) {
      const missing = (p.elements || []).filter(e => !roomOfEl(p,e)).length;
      if (missing) warnings.push("Вне листов комнат: " + missing + ".");
    }
    const route = EP.Plan.Routes?.routeStatus?.(p);
    if (p.routes?.length && route && !["none","ok"].includes(route.code)) warnings.push(route.text);
    return warnings;
  }
  function canOutput(p, singlePlan = false) {
    if (EP.Plan.Routes?.routeStatus?.(p)?.code === "busy") { rooms().toast("Дождись завершения пересчёта трасс."); return false; }
    const warnings = printWarnings(singlePlan ? G().floorScoped(p) : p, singlePlan);
    return !warnings.length || window.confirm(warnings.join("\n") + "\nПродолжить с текущими данными?");
  }
  async function downloadPdf(singlePlan = false) {
    if (pdfJob) { rooms().flash("PDF уже формируется."); return; }
    const p = core().project;
    if (!p || !(p.rooms || []).length || (!singlePlan && !sections().size && !pdfLegend && !perRoom)) { rooms().toast("Выбери проект и разделы PDF."); return; }
    if (singlePlan && !G().floorScoped(p).rooms.length) { rooms().flash("На этом этаже нет комнат."); return; }
    if (!canOutput(p, singlePlan)) return;
    const job = new AbortController(); pdfJob = job;
    // Отдельная строка прогресса не перезаписывает открытую карточку или черновик.
    const bar = document.createElement("div");
    bar.className = "ep-plan-pdf-job";
    bar.innerHTML = '<span role="status"></span><button type="button" class="ep-plan-chip ep-clickable" data-pxp-cancel>Отменить</button>';
    const label = bar.querySelector("span");
    const stop = bar.querySelector("button");
    stop.onclick = () => { job.abort(); stop.disabled = true; label.textContent = "Отменяем PDF…"; };
    document.body.appendChild(bar);
    const status = message => { if (!job.signal.aborted) label.textContent = message; };
    const finish = message => {
      label.textContent = message;
      stop.remove();
      setTimeout(() => bar.remove(), 3500);
    };
    try {
      status("Подготавливаем PDF…");
      const snapshot = JSON.parse(JSON.stringify(p)), size = Object.assign({}, pg()), grayscale = mono;
      await ensurePrintFont();
      if (job.signal.aborted || core().project !== p) throw new DOMException("Отменено", "AbortError");
      const html = sheetHtml(snapshot, singlePlan);
      if (document.querySelector("[data-pxp-close]")) rooms().closeSheet();
      if (!pdfModule) pdfModule = new Promise((resolve, reject) => {
        const script = document.createElement("script");
        const source = document.querySelector('script[src*="plan-export.js"]');
        const query = source ? new URL(source.src, location.href).search : "";
        script.src = "/assets/js/modules/plan/plan-pdf-file.js" + query;
        script.onload = resolve; script.onerror = () => { script.remove(); reject(new Error("Не удалось загрузить экспорт PDF. Проверь подключение и повтори.")); };
        document.head.appendChild(script);
      }).catch((e) => { pdfModule = null; throw e; });
      await pdfModule;
      const blob = await EP.Plan.PdfFile.create(html, size, { mono: grayscale, signal: job.signal, progress: (i, n) => status(`Формируем PDF: лист ${i} из ${n}…`) });
      if (job.signal.aborted) throw new DOMException("Отменено", "AbortError");
      const name = (snapshot.name || "Проект квартиры").replace(/[\\/:*?"<>|]/g, "_") + ".pdf";
      const url = URL.createObjectURL(blob), a = document.createElement("a");
      a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60000);
      finish("PDF сформирован и передан на сохранение.");
    } catch (e) { finish(e.name === "AbortError" ? "Создание PDF отменено." : "PDF не сохранён: " + e.message); }
    finally { pdfJob = null; }
  }

  /* ---- РАЗДЕЛЫ АЛЬБОМА: что печатать ----
     Полный альбом на реальную квартиру выходит на 20-25 листов, а на объект часто
     нужен один раздел (одни развёртки монтажнику, одна спецификация снабженцу).
     Порядок в списке = порядок листов в альбоме, менять его здесь и в sheetHtml()
     ОДНОВРЕМЕННО. Выбор — свойство УСТРОЙСТВА (localStorage), не проекта: это
     «как я обычно печатаю», а не данные объекта — тем же принципом, что
     ep_plan_paper_v1 и настройки quickbar. */
  const SECTIONS = [
    { id: "title", name: "Титульный лист" },
    { id: "gen", name: "Общие данные (ведомости + общие указания)" },
    { id: "plan", name: "Общий план" },
    { id: "dims", name: "Размеры и высоты (лист на каждый тип точек)" },
    { id: "traces", name: "Трассы (лист на каждый слой)" },
    { id: "unfolds", name: "Развёртки стен" },
    { id: "expl", name: "Экспликация и условные обозначения" },
    { id: "circuits", name: "Линии и щит" },
    { id: "loads", name: "Таблица расчётных нагрузок" },
    { id: "cablelog", name: "Кабельный журнал" },
    { id: "scheme", name: "Однолинейная схема" },
    { id: "spec", name: "Спецификация оборудования (ГОСТ 21.110)" }
  ];
  const SEC_KEY = "ep_pdf_sections_v1";
  let pdfSections = null;
  function sections() {
    if (pdfSections) return pdfSections;
    let saved = null;
    try { saved = JSON.parse(localStorage.getItem(SEC_KEY) || "null"); } catch (e) {}
    const valid = Array.isArray(saved) ? saved.filter((id) => SECTIONS.some((s) => s.id === id)) : [];
    // пустой/битый список — печатаем всё (иначе кнопка «Сформировать PDF» молча
    // отдавала бы пустой альбом, и починить это из интерфейса было бы нечем)
    pdfSections = new Set(valid.length ? valid : SECTIONS.map((s) => s.id));
    return pdfSections;
  }
  const secOn = (id) => sections().has(id);
  function toggleSec(id) {
    const s = sections();
    if (s.has(id)) s.delete(id); else s.add(id);
    try { localStorage.setItem(SEC_KEY, JSON.stringify(Array.from(s))); } catch (e) {}
  }
  function setAllSec(on) {
    perRoom = false; pdfLegend = !!on;
    pdfSections = new Set(on ? SECTIONS.map((s) => s.id) : []);
    try { localStorage.setItem(SEC_KEY, JSON.stringify(Array.from(pdfSections))); } catch (e) {}
  }

  // чистый SVG плана: отдельный офф-скрин холст, без сетки и подложки.
  // floorScoped() ЗДЕСЬ, а не у каждого вызывающего — buildLayerPages() тоже
  // зовёт buildSvg(p) внутри withLayers(), одно место фильтра покрывает оба
  // случая. У многоэтажных проектов «Общий план»/страницы по слоям в PDF —
  // ТОЛЬКО активный этаж (известное ограничение Этапа 1: без разбивки PDF
  // постранично по этажам — иначе комнаты разных этажей легли бы друг на
  // друга в одних координатах).
  // Выноски только в печатной копии SVG. Измеряем реальные рамки текста/символов,
  // затем размещаем QF и h вместе. Чужие подписи (комнаты, размеры, мебель) — препятствия.
  function printCallouts(cv, p, dimensions, extra) {
    const svg = cv.svg;
    if (!svg.getScreenCTM || !svg.getScreenCTM()) return;
    const ns = "http://www.w3.org/2000/svg";
    const make = (tag, attrs, text) => {
      const n = document.createElementNS(ns, tag);
      Object.keys(attrs).forEach(k => n.setAttribute(k, attrs[k]));
      if (text != null) n.textContent = text;
      return n;
    };
    const bbox = (node) => {
      try {
        const b = node.getBBox(), matrix = svg.getScreenCTM().inverse().multiply(node.getScreenCTM());
        const points = [[b.x, b.y], [b.x + b.width, b.y], [b.x, b.y + b.height], [b.x + b.width, b.y + b.height]].map(([x, y]) => {
          const pt = svg.createSVGPoint(); pt.x = x; pt.y = y; return pt.matrixTransform(matrix);
        });
        const xs = points.map(p => p.x), ys = points.map(p => p.y);
        return { x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) };
      } catch (_) { return null; }
    };
    if (!flags.names) svg.querySelectorAll(".ep-plan-name").forEach(n => n.remove());
    if (extra?.control || extra?.overview || !flags.qf) svg.querySelectorAll(".ep-plan-qf").forEach(n => n.remove());
    if (extra?.control || extra?.overview || !flags.height) svg.querySelectorAll(".ep-plan-hlabel").forEach(n => n.remove());
    const font = 9 * cv.cmPerPx() * pdfTextScale, pad = font * 0.42;
    svg.querySelectorAll("text").forEach(n => {
      n.style.fontFamily = "EPPlanPrint, DejaVu Sans, sans-serif";
      n.style.fontWeight = "normal";
    });
    const items = [], nodes = new Map();
    const byId = new Map((p.elements || []).map(e => [e.id, e]));
    svg.querySelectorAll(".ep-plan-el[data-e]").forEach(group => {
      const e = byId.get(group.getAttribute("data-e"));
      const pt = e && G().elemDrawPoint(p, e); if (!pt) return;
      const labels = Array.from(group.querySelectorAll(".ep-plan-qf,.ep-plan-hlabel"));
      const link = (extra?.control || (flags.links && !extra?.overview && !extra?.traceSheet)) && p.lightLabels?.get(e.id);
      if (link) labels.push(make("text", {}, link));
      const number = extra?.control ? p.lightTags?.get(e.id) : p.printNumbers?.get(e.id) || (link && e.type === "switch" && p.lightTags.get(e.id));
      const dims = dimensions.get(e.id);
      if (dims?.length) labels.push(make("text", {}, dims.map(G().dimensionLabel).join(" ") + " см"));
      if (number) labels.unshift(make("text", {}, number));
      if (!labels.length) return;
      const cc = (p.circuits || []).find(c => c.id === e.circuitId), color = cc ? cc.color : "#111";
      const g = make("g", { class: "ep-print-callout", "data-for": e.id });
      labels.forEach((label, i) => {
        g.appendChild(make("text", { x: pad, y: pad + font * (1 + i * 1.3),
          style: `font:${font}px EPPlanPrint,DejaVu Sans,sans-serif;fill:${color};stroke:none`, "text-anchor": "start" }, label.textContent));
        label.remove();
      });
      svg.appendChild(g);
      const b = bbox(g); if (!b) { g.remove(); return; }
      const w = Math.max(b.w + pad * 2, font * 3), h = font * (labels.length * 1.3) + pad * 2;
      const room = (e.wallId && (p.rooms || []).find(r => r.id === e.wallId.split(":")[0])) || G().roomAt(p, pt);
      const key = calloutKey(p, e.id);
      items.push({ id: e.id, x: pt.x, y: pt.y, w, h, room: room && room.points, manual: manualCallouts.get(key) });
      g.setAttribute("data-callout-key", key); g.style.touchAction = "none"; g.style.cursor = "move"; g.style.userSelect = "none";
      nodes.set(e.id, { g, color, pt });
    });
    // Размерные числа также участвуют в раскладке. Сохраняем исходную позицию,
    // если свободно; сдвинутый размер получает тонкую линию к исходному месту.
    svg.querySelectorAll("text.ep-plan-chaintext,text.ep-plan-dim,text.ep-plan-udimtext,text.ep-plan-furntext,text.ep-plan-furnload").forEach((label, index) => {
      if (label.closest(".ep-plan-el,.ep-plan-panel")) return;
      const old = bbox(label); if (!old || !old.w || !old.h) return;
      const size = (Number(label.getAttribute("font-size")) || 9 * cv.cmPerPx()) * pdfTextScale;
      const id = "dimension-" + index, color = "#475569", g = make("g", { class: "ep-print-callout ep-print-dimension", "data-for": id });
      g.appendChild(make("text", { x: pad, y: pad + size, style: `font:${size}px EPPlanPrint,DejaVu Sans,sans-serif;fill:${color};stroke:none` }, label.textContent));
      svg.appendChild(g); const b = bbox(g); if (!b) { g.remove(); return; }
      label.remove();
      const pt = { x: old.x + old.w / 2, y: old.y + old.h / 2 }, w = b.w + pad * 2, h = size * 1.3 + pad * 2;
      items.push({ id, x: pt.x, y: pt.y, w, h, home: { x: pt.x - w / 2, y: pt.y - h / 2 } });
      nodes.set(id, { g, color, pt });
    });
    if (flags.cables && !extra?.overview) {
      const routes = new Map((p.routes || []).map(r => [r.id, r])), seen = new Set();
      svg.querySelectorAll("[data-r] .ep-plan-route").forEach(path => {
        const rt = routes.get(path.closest("[data-r]").getAttribute("data-r"));
        const c = rt && (p.circuits || []).find(c => c.id === rt.circuitId);
        if (!c || seen.has(c.id) || !path.getTotalLength) return;
        const cable = c.cable || EP.Plan.Scheme?.autoCable?.(p, c);
        if (!cable || !path.getTotalLength()) return;
        seen.add(c.id);
        const pt = path.getPointAtLength(path.getTotalLength() / 2), id = "wire-" + c.id;
        const g = make("g", { class: "ep-print-callout", "data-for": id });
        g.appendChild(make("text", { x: pad, y: pad + font, style: "font:" + font + "px EPPlanPrint,DejaVu Sans,sans-serif;fill:#222;stroke:none" }, (flags.qf ? c.name + " · " : "") + cable));
        svg.appendChild(g); const b = bbox(g); if (!b) { g.remove(); return; }
        items.push({ id, x: pt.x, y: pt.y, w: b.w + pad * 2, h: font * 1.4 + pad * 2 });
        nodes.set(id, { g, color: c.color || "#222", pt });
      });
    }
    const obstacles = [];
    svg.querySelectorAll("text,.ep-plan-el,.ep-plan-panel").forEach(n => {
      if (n.closest(".ep-print-callout")) return;
      const b = bbox(n); if (b && b.w && b.h) {
        const margin = n.tagName === "text" ? b.h * 0.4 : 0;
        obstacles.push({x:b.x-margin,y:b.y-margin,w:b.w+2*margin,h:b.h+2*margin});
      }
    });
    const vb = svg.getAttribute("viewBox").split(/\s+/).map(Number);
    const bounds = { x: vb[0], y: vb[1], w: vb[2], h: vb[3] };
    const placed = G().placePrintCallouts(items, obstacles, bounds, pad);
    let maxX = bounds.x + bounds.w, maxY = bounds.y + bounds.h;
    const segments = [], avoid = placed.concat(obstacles);
    placed.forEach(box => {
      const { g, color, pt } = nodes.get(box.id);
      g.setAttribute("transform", `translate(${box.x} ${box.y})`);
      Object.entries({ x: box.x, y: box.y, w: box.w, h: box.h, ax: pt.x, ay: pt.y }).forEach(([k, v]) => g.setAttribute("data-" + k, v));
      g.setAttribute("data-manual", box.manual ? "1" : "0");
      g.insertBefore(make("rect", { x: 0, y: 0, width: box.w, height: box.h, fill: "white", "fill-opacity": 0.95, stroke: "none" }), g.firstChild);
      const side = box.x + box.w / 2 > pt.x ? box.x : box.x + box.w, bottom = box.y + box.h;
      const dimension = g.classList.contains("ep-print-dimension");
      const endX = Math.max(box.x, Math.min(box.x + box.w, pt.x));
      const endY = Math.max(box.y, Math.min(bottom, pt.y));
      // Размеру достаточно короткого указателя до ближайшего края текста.
      // У QF/h остаётся полка, соединённая с ближайшим концом.
      if (!dimension || endX !== pt.x || endY !== pt.y) {
        const end = dimension ? { x: endX, y: endY } : { x: side, y: bottom };
        const path = G().printLeaderPath(pt, end, segments, avoid);
        if (!dimension) path.push({ x: side === box.x ? box.x + box.w : box.x, y: bottom });
        for (let k = 1; k < path.length; k++) segments.push([path[k - 1], path[k]]);
        const line = make("path", { d: "M" + path.map(q => q.x + " " + q.y).join("L"), fill: "none", stroke: color,
          "stroke-width": font * (dimension ? 0.06 : 0.09), class: "ep-print-leader", "data-for": box.id });
        svg.insertBefore(line, svg.querySelector(".ep-print-callout"));
      }
      maxX = Math.max(maxX, box.x + box.w + pad); maxY = Math.max(maxY, bottom + pad);
    });
    svg.setAttribute("viewBox", `${bounds.x} ${bounds.y} ${maxX - bounds.x + font} ${maxY - bounds.y + font}`);
  }

  function buildSvg(pRaw, uiExtra) {
    if (!uiExtra && !pRaw.roomSheet && compact) uiExtra = {overview:true};
    const p = applyPrintLayers(G().floorScoped(pRaw), uiExtra);
    const host = document.createElement("div");
    host.style.cssText = "position:fixed;left:-2000px;top:0;width:1050px;height:700px;";
    document.body.appendChild(host);
    const cv = EP.Plan.Canvas.create(host, { overscan: 0 }); // без запаса: viewBox = ровно кадр листа
    // ЯВНЫЙ размер офскрин-холста: .ep-plan-svg в plan.css — flex:1 1 auto; width:auto;
    // height:auto (нужно живому редактору), а host здесь НЕ flex-контейнер, поэтому svg
    // сжимался до интринсик-размера и fit() мерил не 1050×700, а почти вертикальный бокс —
    // viewBox выходил портретным, и подбор масштаба давал 1:150 вместо 1:50 (поймано живым
    // прогоном печати: план 8×4м печатался как 60×142мм вместо 160×80мм).
    cv.svg.style.width = "1050px"; cv.svg.style.height = "700px";
    // видимую область холст меряет по обёртке svg (plan-canvas.js measureBox) — здесь она не
    // во flex-контейнере и без явного размера была бы нулевой высоты
    if (cv.wrap) { cv.wrap.style.width = "1050px"; cv.wrap.style.height = "700px"; }
    const bb = G().projectBBox(p);
    if (bb) cv.fit(bb, outsideDims ? 0.10 : 0.07);
    // print: печатные пороги детализации и имя линии у каждой точки (см. CFG.lodDimKPrint)
    EP.Plan.Render.draw(cv, p, Object.assign({ print: true }, { symbolScale: pdfScale, outsideDims,
      showLinks: uiExtra?.control || (flags.links && !uiExtra?.overview && !uiExtra?.traceSheet && !uiExtra?.freeDims) }, uiExtra || {}));
    const dimensions = new Map();
    if ((flags.dims ?? p.layers.some(l => l.id === "dims" && l.visible !== false)) && !uiExtra?.traceSheet && !uiExtra?.control && !uiExtra?.overview) {
      const byId = new Map(p.elements.map(e => [e.id, e]));
      cv.svg.querySelectorAll(".ep-plan-el[data-e]").forEach(node => {
        const e = byId.get(node.getAttribute("data-e"));
        if (e) dimensions.set(e.id, G().mountDimensions(p, e));
      });
      if (p.roomSheet || uiExtra?.freeDims) freeDimsOverlay(cv, p, dimensions);
    }
    printCallouts(cv, p, dimensions, uiExtra);
    if (strokeScale !== 1) cv.svg.querySelectorAll("[stroke-width]").forEach(n => {
      const width = Number(n.getAttribute("stroke-width"));
      if (width > 0) n.setAttribute("stroke-width", width * strokeScale);
    });
    ["grid", "underlay"].forEach((n) => { const gl = cv.layers[n]; while (gl.firstChild) gl.removeChild(gl.firstChild); });
    // ИСТИННЫЙ МАСШТАБ ЧЕРТЕЖА (признак проф. документа, а не картинки «во всю ширину»):
    // viewBox после fit() — в САНТИМЕТРАХ проекта, поэтому физический размер на бумаге =
    // см × 10 / знаменатель масштаба (мм). Подбираем ближайший СТАНДАРТНЫЙ масштаб, при
    // котором чертёж влезает в поле листа, и задаём svg размер в мм — печать выходит
    // в реальном масштабе, и он же честно пишется в штамп.
    const vb = String(cv.svg.getAttribute("viewBox") || "").trim().split(/\s+/).map(Number);
    let scale = null, boxMm = null;
    if (vb.length === 4 && vb[2] > 0 && vb[3] > 0) {
      const AREA = planArea();
      if (pdfFit) {
        // мм на сантиметр проекта: сколько влезает по узкой стороне поля (пропорции целы)
        // k — миллиметров бумаги на ДЕЦИМЕТР проекта (viewBox в см), берём меньшее из
        // двух, чтобы пропорции чертежа не искажались
        const k = Math.min(AREA.w / (vb[2] / 10), AREA.h / (vb[3] / 10));
        boxMm = { w: Math.round(vb[2] / 10 * k * 10) / 10, h: Math.round(vb[3] / 10 * k * 10) / 10 };
        // знаменатель масштаба: см проекта × 10 / мм бумаги = 100 / k (НЕ 10/k — на
        // этом первый прогон дал бессмысленные «1:3»/«1:9», поймано замером)
        scale = Math.max(1, Math.round(100 / k));
        lastPlanFit = true;
      } else {
        scale = SCALES.find((sc) => (vb[2] * 10 / sc) <= AREA.w && (vb[3] * 10 / sc) <= AREA.h) || SCALES[SCALES.length - 1];
        boxMm = { w: Math.round(vb[2] * 100 / scale) / 10, h: Math.round(vb[3] * 100 / scale) / 10 };
        lastPlanFit = false;
      }
    }
    // Физический размер чертежа ставим В ПИКСЕЛЯХ (1px = 1/96 дюйма — точный перевод из
    // мм), а НЕ в «мм» и не процентами от обёртки. Это не косметика: печатный компositор
    // Chromium рисовал содержимое такого svg со сдвигом (левый верхний угол чертежа
    // попадал в ЦЕНТР своего бокса) и в масштабе ×4/3 (96/72 dpi) — половина плана
    // уезжала за край листа и обрезалась. Проверено печатью в PDF на A1 и A3: с «мм» и
    // с процентами — сдвиг и обрезка, с px — чертёж ровно в поле листа. Именно в px
    // (1050×700) svg и печатался всё время до этой правки — просто размер был
    // ФИКСИРОВАННЫЙ, от формата листа и масштаба не зависел.
    if (boxMm) {
      const MM = 96 / 25.4;
      cv.svg.setAttribute("width", Math.round(boxMm.w * MM));
      cv.svg.setAttribute("height", Math.round(boxMm.h * MM));
    } else {
      cv.svg.setAttribute("width", "100%");
    }
    if (boxMm && vb[2] > 0) {
      const sizes = Array.from(cv.svg.querySelectorAll(".ep-print-callout text")).map(n => parseFloat(n.style.fontSize)).filter(n => n > 0);
      if (sizes.length) cv.svg.setAttribute("data-min-text-pt", (Math.min(...sizes) * boxMm.w / vb[2] * 72 / 25.4).toFixed(1));
    }
    cv.svg.removeAttribute("class");
    // КРИТИЧНО: снять ИНЛАЙН-стиль width/height 1050×700px, который выставлен выше ТОЛЬКО
    // для офскрин-обмера (fit() должен мерить ландшафтный бокс, см. комментарий там). В
    // печатный лист уходит cv.svg.outerHTML вместе с этим style, а инлайн-стиль ВСЕГДА
    // сильнее одноимённых презентационных атрибутов width/height — те самые «мм», которые
    // мы только что посчитали по масштабу, молча игнорировались, и чертёж на ЛЮБОМ формате
    // печатался в неизменном боксе 1050×700px ≈ 278×185мм (поле листа A4!). Именно это
    // видел пользователь: «выбрал А1, а проект как будто в А4 остался» и «общий план не во
    // весь лист» — формат листа и масштаб в штампе менялись, физический размер чертежа нет.
    cv.svg.style.width = ""; cv.svg.style.height = ""; cv.svg.style.left = ""; cv.svg.style.top = "";
    if (!cv.svg.getAttribute("style")) cv.svg.removeAttribute("style");
    const html = cv.svg.outerHTML;
    cv.destroy();
    document.body.removeChild(host);
    lastPlanScale = scale;
    return html;
  }
  // поле чертежа внутри рамки листа A4 landscape (297×210 при полях 20/5/5/5 и штампе
  // 185×25мм справа снизу) и стандартный ряд масштабов строительных чертежей
  // Формат листа альбома (просьба пользователя: «отдельно пдф делать на формат
  // А1-А2-А0» — на больших форматах чертёж печатается КРУПНЕЕ, вплоть до 1:20).
  // Сессионная настройка, как pdfScale (не часть модели проекта). Поле чертежа
  // считается от размера листа теми же полями/штампом, что были у A4 (297-35 × 210-64),
  // поэтому автоподбор масштаба (SCALES ниже) сам выбирает более крупный масштаб.
  const PAGE = { A4: { w: 297, h: 210 }, A3: { w: 420, h: 297 }, A2: { w: 594, h: 420 }, A1: { w: 841, h: 594 }, A0: { w: 1189, h: 841 } };
  let pdfFormat = "A4";
  const pg = () => PAGE[pdfFormat] || PAGE.A4;
  // подпись формата под рамкой — КИРИЛЛИЦЕЙ («Формат А4»), как в ГОСТ 2.301 и в реальных
  // проектах; сам pdfFormat остаётся латинским — это значение CSS-свойства @page size
  const fmtLabel = () => pdfFormat.replace("A", "А");
  // высота поля: лист − (5+5 поля, 6 внутренний отступ рамки, ~9 заголовок листа,
  // 49 основная надпись — 9 строк по 4.6мм плюс зазор. STAMP_MM/STAMP_RESERVE_MM ниже
  // и это число обязаны меняться ВМЕСТЕ: STAMP_RESERVE_MM резервирует место под надпись
  // у содержимого листа, а planArea задаёт размер чертежа — разойдись они, чертёж
  // наехал бы на надпись (или, наоборот, лист остался бы наполовину пустым)
  const planArea = () => ({ w: pg().w - 35, h: pg().h - 75 });
  // основная надпись: 9 строк по STAMP_ROW_MM (была 5.5мм — пользователь попросил
  // «рамку ниже в правом углу сделай меньше»; освободившиеся 8мм уходят чертежу)
  const STAMP_ROW_MM = 4.6;
  const STAMP_RESERVE_MM = 49;        // 9×4.6 = 41.4 + зазор, ПОЛНАЯ надпись (форма 3)
  const STAMP_CONT_RESERVE_MM = 12;   // сокращённая надпись (форма 6) — 2 строки
  // Ряд подбирается «первый, при котором влезает» = САМЫЙ КРУПНЫЙ из подходящих.
  // Шагов стало больше (добавлены 30/40/60/125): на грубой лестнице 25→50→75 чертёж
  // часто занимал 60% поля листа и вокруг оставалась пустота — «проект не
  // масштабируется под печать» (репорт пользователя). Промежуточные метрические
  // масштабы — такие же стандартные, и они честно пишутся в штамп.
  // 1:10 и 1:15 (тоже стандартные по ГОСТ 2.302) добавлены ради БОЛЬШИХ форматов: ряд
  // начинался с 1:20, и на A1/A0 «стандартный» режим упирался в него — чертёж квартиры
  // занимал 45% листа A1 и 32% A0, дальше крупнее было просто нечем (замер раскладки).
  const SCALES = [10, 15, 20, 25, 30, 40, 50, 60, 75, 100, 125, 150, 200, 250, 500];
  let lastPlanScale = null; // масштаб последнего собранного плана — идёт в штамп листа
  let lastPlanFit = false;  // он получен «вписыванием в лист» (нестандартный) — пометка в штампе
  // «Во весь лист» (репорт пользователя: «выбрал формат а1, а проект как будто в а4
  // остался»): стандартный ряд масштабов оставляет 10-40% поля пустыми, потому что
  // берётся ближайший СТАНДАРТНЫЙ масштаб, при котором чертёж влезает. В этом режиме
  // чертёж растягивается точно на поле листа, а в штамп идёт получившийся (нестандартный)
  // масштаб с пометкой «впис.» — честнее, чем молча печатать мелко. Сессионная настройка,
  // как pdfScale/pdfFormat (не часть модели проекта).
  let pdfFit = true;

  // Числа участвуют в общей раскладке выносок. Здесь только линии и засечки.
  function freeDimsOverlay(cv, p, dimensions) {
    const k = cv.cmPerPx(), g = cv.layers.overlay;
    const line = (a, b, solid) => {
      const n = document.createElementNS("http://www.w3.org/2000/svg", "line");
      const attrs = { x1: a.x, y1: a.y, x2: b.x, y2: b.y, class: "ep-plan-freedim",
        "stroke-width": 0.75 * k, style: solid ? "stroke-dasharray:none" : "stroke-dasharray:4 3" };
      Object.keys(attrs).forEach(key => n.setAttribute(key, attrs[key]));
      g.appendChild(n);
    };
    p.elements.forEach(e => {
      const dims = dimensions.get(e.id);
      if (!dims?.length) return;
      const room = e.wallId && p.rooms.find(r => r.id === G().elemPoint(p, e).wall.roomId);
      dims.forEach(({ a, b, cm }) => {
        if (cm < 1) return;
        const dx = (b.x - a.x) / cm, dy = (b.y - a.y) / cm;
        const shift = (pt, t) => ({ x: pt.x - dy * t, y: pt.y + dx * t });
        const off = room ? (G().pointInPolygon(shift(b, 1), room.points) ? 1 : -1) * 23 * k : 0;
        line(shift(a, off), shift(b, off), true);
        [a, b].forEach(pt => {
          if (off) line(pt, shift(pt, off));
          line(shift(pt, off - 3 * k), shift(pt, off + 3 * k), true);
        });
      });
    });
  }

  // временно включает ТОЛЬКО перечисленные слои (project.layers[].visible), зовёт fn,
  // восстанавливает исходную видимость — для страниц-по-слоям альбома (не трогаем
  // настройки видимости, которые пользователь оставил в самом редакторе плана)
  function withLayers(p, onIds, fn) {
    const layers = p.layers || [];
    const orig = layers.map((l) => l.visible);
    layers.forEach((l) => { l.visible = onIds.indexOf(l.id) >= 0; });
    try { return fn(); } finally { layers.forEach((l, i) => { l.visible = orig[i]; }); }
  }
  function layerName(p, id) {
    const l = (p.layers || []).find((x) => x.id === id);
    return l ? l.name : id;
  }
  // какие из «трассируемых» слоёв реально что-то содержат на АКТИВНОМ ЭТАЖЕ (нет
  // смысла печатать пустую страницу «Тёплый пол», если его в проекте нет).
  // floorScoped ОБЯЗАТЕЛЕН: сам лист рисуется через buildSvg, а тот фильтрует по
  // активному этажу — без фильтра здесь на этаже 2 появлялся бы пустой лист по
  // слою, который есть только на этаже 1.
  function usedTraceLayers(p0) {
    const p = G().floorScoped(p0);
    const used = new Set();
    (p.routes || []).forEach((r) => { if (r.layer) used.add(r.layer); });
    (p.elements || []).forEach((e) => { if (e.layer) used.add(e.layer); });
    return TRACE_LAYER_IDS.filter((id) => used.has(id));
  }
  // отдельная страница альбома на каждый слой трасс — сам план (стены/комнаты
  // рисуются всегда, они не «слой») + точки и трассы ТОЛЬКО этого слоя. labels
  // включаем всегда (имя линии QF над точкой — полезно даже на отдельном листе),
  // routes включаем как мастер-тумблер (рендер трасс гейтится ОБОИМИ: "routes" И
  // r.layer, см. plan-render.js draw()).
  function buildLayerPages(p) {
    const ids = usedTraceLayers(p);
    if (!ids.length) return [];
    return ids.map((id) => {
      const svg = withLayers(p, [id, "routes", "labels"], () => buildSvg(p, { traceSheet: true }));
      return { title: T.tracesOf(layerName(p, id)), body: `<div class="plan">${svg}</div>`, scale: lastPlanScale };
    });
  }
  // ---- отдельный ЛИСТ «Размеры и высоты» НА КАЖДЫЙ ТИП точек ----
  // Просьба пользователя (скриншот монтажного чертежа): «на общем плане размеры и высоты
  // отдельно, розеток, выключателей, интернета и т.д. все точки, абсолютно все точки
  // раздельно по типам. без трасс и т.д.» Лист = стены/проёмы/комнаты (рисуются всегда) +
  // точки ТОЛЬКО одного типа + размерные цепочки вдоль стен + высоты h=NNN, БЕЗ трасс.
  // Фильтр по типу сделан НЕ новым параметром рендера, а мелким клоном проекта с урезанным
  // p.elements — тогда автоматически фильтруется ВСЁ разом (маркеры, размерная цепочка,
  // подписи высоты, имена линий QF), и в plan-render.js/plan-geometry.js трогать нечего.
  function typeName(t) {
    const T2 = (EP.Plan.Elements && EP.Plan.Elements.TYPES) || {};
    return (T2[t] && T2[t].name) || t;
  }
  // все типы точек, реально стоящие на АКТИВНОМ ЭТАЖЕ; блок раскрывается на свои посты
  // (блок — это рамка с постами разных типов, а не отдельный «тип точки» для листа).
  // floorScoped — по той же причине, что и у usedTraceLayers выше.
  function usedPointTypes(p0) {
    const p = G().floorScoped(p0);
    const T2 = (EP.Plan.Elements && EP.Plan.Elements.TYPES) || {};
    const has = new Set();
    (p.elements || []).forEach((e) => {
      if (e.type === "block") ((e.params && e.params.items) || []).forEach((t) => has.add(t));
      else if (e.type !== "panel") has.add(e.type);
    });
    const order = Object.keys(T2).filter((t) => !T2[t].opening && t !== "panel" && t !== "block");
    return order.filter((t) => has.has(t)).concat(Array.from(has).filter((t) => order.indexOf(t) < 0));
  }
  // проект-клон с точками ОДНОГО типа. Блок остаётся ЦЕЛИКОМ, если в нём есть пост нужного
  // типа — это одна физическая рамка на стене, «вынуть» из неё один пост нельзя (ограничение
  // осознанное: на листе «Розетки» блок «розетка+выключатель» показан целиком).
  function projectOfType(p, t) {
    const els = (p.elements || []).filter((e) => e.type === t
      || (e.type === "block" && ((e.params && e.params.items) || []).indexOf(t) >= 0));
    return Object.assign({}, p, { elements: els });
  }
  function buildTypePages(p) {
    const pages = [];
    usedPointTypes(p).forEach((t) => {
      const sub = projectOfType(p, t);
      if (!sub.elements.length) return;
      // слои самих точек + «Размеры» (цепочки) + «Подписи» (имя линии QF); слой "routes"
      // НЕ включаем — трасс на этом листе быть не должно (прямая просьба пользователя)
      const on = Array.from(new Set(sub.elements.map((e) => e.layer).filter(Boolean))).concat(["dims", "labels"]);
      // noLod: на печатном листе LOD-скрытие подписей неуместно — лист статичный, а
      // размеры/высоты это его СМЫСЛ (на большой квартире LOD убрал бы ровно их)
      // noWallLabels: подписи «N · длина» стен на этом листе не нужны (они есть на «Общем
      // плане») и физически налезали на размерную цепочку — а цепочка и есть смысл листа
      const svg = withLayers(p, on, () => buildSvg(sub, { noLod: true, freeDims: true, noWallLabels: true }));
      const n = sub.elements.filter((e) => e.type === t).length;
      const nb = sub.elements.length - n;
      pages.push({
        title: T.dimsOf(typeName(t)), scale: lastPlanScale,
        body: `<div class="tpnote">Размеры — по цепочке от внутренних углов стен; высота установки — <b>h=NNN</b> (см от пола); свободные (потолочные) точки привязаны к габариту помещения. Точек: ${n}${nb ? ` (+ блоков с этим типом: ${nb})` : ""}. Трассы на листе не показаны.</div><div class="plan tpplan">${svg}</div>`
      });
    });
    return pages;
  }
  // титульный лист — заказчик/объект/площадь (просьба пользователя: «титульный
  // лист где информация о заказчике и квартире/доме»)
  // Общие данные проекта для титула и штампа каждого листа
  /* МАРКА основного комплекта рабочих чертежей (ГОСТ Р 21.101, приложение с марками).
     Марка — это и есть «что за комплект»: она уходит В ШИФР документа (074/1/26-ЭОМ)
     и определяет наименование раздела в штампе. Неизвестная/своя марка не ломает лист:
     раздел остаётся общим («Электрооборудование и электроосвещение»). */
  const MARKS = {
    "ЭОМ": "Электрооборудование силовое",
    "ЭОМС": "Электрооборудование и электроосвещение",
    "ЭО": "Электроосвещение",
    "ЭС": "Электроснабжение",
    "СС": "Системы связи (слаботочные сети)"
  };
  function docMeta(p) {
    const master = (window.EP.state && EP.state.user && EP.state.user.displayName) || "";
    const mark = String(p.mark == null ? "ЭОМ" : p.mark).trim();
    const codeRaw = String(p.docCode || "").trim();
    // шифр + марка: если в шифре уже есть буквенный суффикс после дефиса («074/1/26-ЭОМ»),
    // марку НЕ приписываем — пользователь вписал её сам. Сравнивать именно с ТЕКУЩЕЙ маркой
    // нельзя: сменив её на ЭОМС, он получил бы «074/1/26-ЭОМ-ЭОМС» (поймано живым прогоном).
    const code = codeRaw && mark && !/[-\s][A-Za-zА-Яа-яЁё]{1,6}$/.test(codeRaw)
      ? codeRaw + "-" + mark : codeRaw;
    return {
      obj: p.name || "—", addr: p.address || "—", client: p.client || "—",
      master: master || "—", date: new Date().toLocaleDateString("ru-RU"),
      // поля основной надписи по ГОСТ 21.101 (правятся в шторке ℹ️ проекта):
      // шифр документа, ГИП, организация, стадия. Пустые — прочерк, лист всё равно
      // остаётся оформленным, просто без этих граф.
      code, mark, section: MARKS[mark.toUpperCase()] || T.section,
      gip: p.gip || "", org: p.org || "",
      stage: p.stage || T.stageVal
    };
  }
  // ОСНОВНАЯ НАДПИСЬ (штамп) — на КАЖДОМ листе, правый нижний угол, как в проектной
  // документации: объект/адрес, заказчик, исполнитель, наименование листа, стадия,
  // номер листа из общего числа, масштаб, дата. Раньше штамп был один раз на титуле,
  // а листы уходили заказчику без единой идентификации (просьба пользователя:
  // «адаптируй печать PDF как проф. документ и проф. чертёж»).
  // ОСНОВНАЯ НАДПИСЬ по ГОСТ 21.101 (форма 3) — 185×55 мм, правый нижний угол:
  // слева таблица изменений и подписи (Разраб./ГИП), в середине шифр документа,
  // объект и наименование листа, справа стадия/лист/листов и организация.
  // Раньше штамп был свободной вёрсткой «объект/адрес/заказчик» — пользователь
  // прислал реальный проектный PDF («хотелось бы точь в точь так»), там ГОСТ-форма.
  function stampHtml(p, title, no, of, scale) {
    const m = docMeta(p);
    const dash = (s) => { const v = String(s == null ? "" : s).trim(); return v && v !== "—" ? esc(v) : ""; };
    const c = (t, cls) => `<td class="s-c${cls ? " " + cls : ""}">${t || ""}</td>`;
    const six = () => c() + c() + c() + c() + c() + c();
    // 5 строк таблицы изменений (графы 14-18): 4 пустые + шапка
    return `<table class="stamp"><colgroup>
        <col style="width:8mm"><col style="width:11mm"><col style="width:12mm"><col style="width:14mm"><col style="width:16mm"><col style="width:18mm">
        <col style="width:70mm"><col style="width:12mm"><col style="width:12mm"><col style="width:12mm">
      </colgroup>
      <tr>${six()}<td class="s-c s-code" colspan="4" rowspan="2">${dash(m.code) || esc(p.name || "")}</td></tr>
      <tr>${six()}</tr>
      <tr>${six()}<td class="s-c s-obj" colspan="4" rowspan="3">${esc(m.obj)}${m.addr && m.addr !== "—" ? "<br>" + esc(m.addr) : ""}</td></tr>
      <tr>${six()}</tr>
      <tr>${c("Изм.")}${c("Колич.")}${c("Лист")}${c("№ док")}${c("Подп.")}${c("Дата")}</tr>
      <tr><td class="s-l" colspan="2">Разраб.</td><td class="s-c" colspan="2">${dash(m.master)}</td>${c()}${c()}
        <td class="s-c s-sec" rowspan="2">${esc(m.section)}</td>
        <td class="s-c s-h">${T.stage}</td><td class="s-c s-h">${T.sheetNo}</td><td class="s-c s-h">${T.sheetsN}</td></tr>
      <tr><td class="s-l" colspan="2">Пров.</td><td class="s-c" colspan="2"></td>${c()}${c()}
        <td class="s-c">${esc(m.stage)}</td><td class="s-c">${no}</td><td class="s-c">${of}</td></tr>
      <tr><td class="s-l" colspan="2">Н. контр.</td><td class="s-c" colspan="2"></td>${c()}${c()}
        <td class="s-c s-title" rowspan="2">${esc(title)}${scale ? `<br>М 1:${scale}${lastPlanFit ? " (впис.)" : ""}` : ""}</td>
        <td class="s-c s-org" colspan="3" rowspan="2">${logo ? `<img alt="" style="max-width:16mm;max-height:7mm;vertical-align:middle" src="${logo}"> ` : ""}${stampOrg ? esc(stampOrg) : dash(m.org)}</td></tr>
      <tr><td class="s-l" colspan="2">ГИП</td><td class="s-c" colspan="2">${dash(m.gip)}</td>${c()}${c()}</tr>
    </table>`;
  }
  // Сокращённая основная надпись (ГОСТ 21.101, форма 6) — для ПОСЛЕДУЮЩИХ листов
  // одного документа: только таблица изменений, шифр и номер листа. Так оформлен
  // и второй лист спецификации в присланном пользователем проекте.
  function stampContHtml(p, no) {
    const m = docMeta(p);
    const c = (t) => `<td class="s-c">${t || ""}</td>`;
    return `<table class="stamp stamp-c"><colgroup>
        <col style="width:8mm"><col style="width:11mm"><col style="width:12mm"><col style="width:14mm"><col style="width:16mm"><col style="width:18mm">
        <col style="width:94mm"><col style="width:12mm">
      </colgroup>
      <tr>${c()}${c()}${c()}${c()}${c()}${c()}
        <td class="s-c s-code" rowspan="2">${esc(m.code || p.name || "")}</td>
        <td class="s-c s-h">${T.sheetNo}</td></tr>
      <tr>${c("Изм.")}${c("Колич.")}${c("Лист")}${c("№ док")}${c("Подп.")}${c("Дата")}
        <td class="s-c">${no}</td></tr>
    </table>`;
  }
  // Графы подшивки (ГОСТ 2.104, графы 19-23) — вертикальные надписи в левом поле:
  // «Инв. № подл.», «Подп. и дата», «Взам. инв. №». В присланном проекте они есть
  // на каждом листе — без них лист не читается как проектный документ.
  const bindingHtml = () => `<div class="bind">
      <div class="bind-b"><span>Взам. инв. №</span></div>
      <div class="bind-b bind-t"><span>Подп. и дата</span></div>
      <div class="bind-b"><span>Инв. № подл.</span></div>
    </div>`;
  // один лист альбома: поля по ГОСТ 2.301 (20мм слева под подшивку, 5мм остальные),
  // рамка, графы подшивки, штамп внизу справа и подпись формата под рамкой
  function sheetWrap(p, page, no, of) {
    const stamp = page.contd ? stampContHtml(p, no) : stampHtml(p, page.title, no, of, page.scale || null);
    return `<div class="sheet">${bindingHtml()}<div class="fr">
      ${page.noHead ? "" : `<h2>${esc(page.title)}</h2>`}
      <div class="body${page.contd || page.noHead ? " body-c" : ""}">${page.body}</div>
      ${page.side || ""}
      ${stamp}
    </div><div class="fmt">Формат ${fmtLabel()}</div></div>`;
  }
  // титульный лист: объект/заказчик/площадь/марка комплекта. ВЕДОМОСТЬ листов
  // отсюда УБРАНА — по ГОСТ Р 21.101 она входит в лист «Общие данные», а на титуле
  // она к тому же физически не помещалась: на альбоме от ~20 листов таблица
  // переползала на основную надпись (поймано печатью, .tp{padding-bottom:58mm}
  // резервирует место под штамп, но переполнение таблицы его просто перекрывало).
  function buildTitlePage(p, pages, of) {
    const m = docMeta(p);
    const roomsList = (p.rooms || []).filter((r) => (r.points || []).length >= 3);
    const totalArea = roomsList.reduce((s2, r) => s2 + G().roomNetArea(p, r), 0);
    return `<div class="sheet">${bindingHtml()}<div class="fr">
      <div class="tp">
        <div class="tp-top">
          <div class="tp-stage">${T.stage} ${esc(m.stage)}</div>
          <h1>${esc(m.obj)}</h1>
          <div class="tp-sub">${T.docTitle}</div>
          ${m.code ? `<div class="tp-code">${esc(m.code)}</div>` : ""}
        </div>
        <div class="tp-cols tp-one">
          <table class="tb tp-info">
            <tr><th>${T.obj}</th><td>${esc(m.obj)}</td></tr>
            <tr><th>${T.addr}</th><td>${esc(m.addr)}</td></tr>
            <tr><th>${T.client}</th><td>${esc(m.client)}</td></tr>
            <tr><th>Раздел</th><td>${esc(m.section)}${m.mark ? ` (марка ${esc(m.mark)})` : ""}</td></tr>
            ${roomsList.length ? `<tr><th>${T.area}</th><td>${G().fmtArea(totalArea)}</td></tr><tr><th>${T.roomsN}</th><td>${roomsList.length}</td></tr>` : ""}
            <tr><th>${T.made}</th><td>${esc(m.master)}</td></tr>
            <tr><th>${T.date}</th><td>${esc(m.date)}</td></tr>
          </table>
        </div>
      </div>
      ${stampHtml(p, T.titleSheet, 1, of, null)}
    </div><div class="fmt">Формат ${fmtLabel()}</div></div>`;
  }

  /* ---------- ОБЩИЕ ДАННЫЕ (ГОСТ Р 21.101, п. 5.4) ----------
     Обязательный первый лист основного комплекта: ведомость рабочих чертежей
     основного комплекта, ведомость ссылочных и прилагаемых документов и общие
     указания. Без него набор чертежей — не комплект рабочей документации. */
  const REF_DOCS = [
    ["ГОСТ Р 21.101-2020", "Основные требования к проектной и рабочей документации"],
    ["ГОСТ 21.110-2013", "Правила выполнения спецификации оборудования, изделий и материалов"],
    ["ГОСТ 21.210-2014", "Условные графические изображения электрооборудования и проводок на планах"],
    ["ГОСТ 21.608-2014", "Правила выполнения рабочей документации внутреннего электрического освещения"],
    ["ПУЭ, 7-е издание", "Правила устройства электроустановок"],
    ["СП 256.1325800.2016", "Электроустановки жилых и общественных зданий"],
    ["СП 76.13330.2016", "Электротехнические устройства"],
    ["СП 6.13130.2021", "Системы противопожарной защиты. Электрооборудование"]
  ];
  // Общие указания собираются ИЗ НАСТРОЕК ПРОЕКТА (фазность, вводной автомат, УЗО,
  // поверхность прокладки), а не берутся заглушкой — иначе лист врал бы о проекте.
  function genNotes(p) {
    const s = p.settings || {}, R = EP.Plan.Routes;
    const ph = s.phases === 3 ? "трёхфазный, 380/220 В" : "однофазный, 220 В";
    // surfacesUsed() отдаёт МАССИВ ключей ("floor"/"ceiling") по РЕАЛЬНО построенным
    // трассам; пока трасс нет — опираемся на настройку проекта
    const surf = (R && R.surfacesUsed ? R.surfacesUsed(p) : []) || [];
    const has = (k) => surf.indexOf(k) >= 0 || (!surf.length && (k === "floor" ? s.routeType === "floor" : s.routeType !== "floor"));
    const way = [];
    if (has("floor")) way.push("по полу в гофрированной трубе ПНД в стяжке");
    if (has("ceiling")) way.push(s.gofraCeil === false ? "по потолку на стяжках/клипсах" : "по потолку в гофрированной трубе");
    const rcdN = (p.circuits || []).filter((c) => c.rcd).length;
    return [
      `Рабочая документация разработана в соответствии с документами, приведёнными в ведомости ссылочных и прилагаемых документов.`,
      `Электроснабжение — от вводно-распределительного устройства здания. Ввод ${ph}${s.mainBreaker ? `, вводной аппарат ${s.mainBreaker} А` : ""}${s.meter ? ", с прибором учёта" : ""}. Система заземления TN-C-S.`,
      `Групповые сети выполнить кабелем с медными жилами с изоляцией пониженной горючести (ВВГнг(А)-LS и аналоги), марки и сечения — по таблице расчётных нагрузок и кабельному журналу.`,
      `Прокладка кабеля скрытая: в штробах стен${way.length ? ", " + way.join(", ") : ""}. Пересечение строительных конструкций — в гильзах.`,
      rcdN ? `Групповые линии розеточных сетей и линии помещений с повышенной опасностью защищены устройствами дифференциального тока с током утечки 30 мА (линий с УЗО: ${rcdN}).` : `Защиту от поражения электрическим током выполнить согласно ПУЭ гл. 1.7.`,
      `Отметки установки электроустановочных изделий — по листам «Размеры и высоты» и развёрткам стен.`,
      `Все открытые проводящие части и сторонние проводящие части присоединить к основной системе уравнивания потенциалов; в ванной комнате выполнить дополнительную систему уравнивания потенциалов.`,
      `Монтаж выполнять в соответствии с ПУЭ и СП 76.13330.2016. После монтажа выполнить замеры сопротивления изоляции и проверку цепи «фаза — нуль» с оформлением протоколов.`,
      `Количество материалов уточняется по месту производства работ.`
    ];
  }
  const VED_ROWS_PER_PAGE = 28;   // столько строк ведомости влезает на лист (замер: строка 4.2мм)
  // ведомость знает СВОЙ размер: число листов «Общих данных» зависит от длины ведомости,
  // а длина ведомости — от общего числа листов альбома. Сходится за 1-2 итерации.
  function genSheetCount(totalWithoutGen) {
    let n = 1;
    for (let i = 0; i < 4; i++) {
      const rows = totalWithoutGen + n;
      const need = Math.max(1, Math.ceil(rows / VED_ROWS_PER_PAGE));
      if (need === n) break;
      n = need;
    }
    return n;
  }
  function buildGeneralData(p, titles) {
    const ved = titles.map((t, i) => `<tr><td class="st-c">${i + 1}</td><td>${esc(t.title)}</td><td class="st-c">${t.scale ? "1:" + t.scale : "—"}</td></tr>`);
    const refs = REF_DOCS.map(([a, b]) => `<tr><td class="gd-ref">${esc(a)}</td><td>${esc(b)}</td></tr>`).join("");
    const notes = genNotes(p).map((t, i) => `<li>${t}</li>`).join("");
    const pages = [];
    for (let i = 0; i < ved.length; i += VED_ROWS_PER_PAGE) {
      const part = ved.slice(i, i + VED_ROWS_PER_PAGE).join("");
      pages.push({
        title: T.gen, contd: i > 0,
        body: `<div class="gd">
          <div class="gd-l"><table class="tb gd-ved"><thead><tr><th colspan="3">${T.vedDraw}</th></tr>
            <tr><th>Лист</th><th>Наименование</th><th>М</th></tr></thead><tbody>${part}</tbody></table></div>
          ${i === 0 ? `<div class="gd-r">
            <table class="tb gd-refs"><thead><tr><th colspan="2">${T.vedRef}</th></tr>
              <tr><th>Обозначение</th><th>Наименование</th></tr></thead><tbody>${refs}</tbody></table>
            <div class="gd-notes"><h3>${T.notes}</h3><ol>${notes}</ol></div>
          </div>` : ""}
        </div>`
      });
    }
    return pages;
  }

  // развёртка одной стены для печати (длина × высота, точки с рулетками от угла и от пола)
  function unfoldSvg(p, room, w, els) {
    const H = room.height || p.settings.ceilingHeight, L = w.len, pad = 45;
    const TY = EP.Plan.Elements.TYPES;
    // «1:1» (settings.realScale): посты в РЕАЛЬНЫХ габаритах рамок и с настоящим «лицом»
    // (гнёзда розетки, клавиши, RJ45, коаксиал) — ТА ЖЕ геометрия и ТЕ ЖЕ цвета, что в
    // живой развёртке: примитивы из EP.Plan.Render.deviceFace + FACE_STYLE (один источник,
    // иначе бумага и экран показывали бы прибор по-разному).
    const RD = EP.Plan.Render, real = !!(p.settings && p.settings.realScale) && !!(RD && RD.deviceFace);
    // Раскладка/углы/антиналожение — из ОБЩЕГО EP.Plan.UnfoldGeo, того же, что у живой
    // развёртки: держать это двумя копиями уже приводило к расхождению бумаги и экрана.
    const UG = EP.Plan.UnfoldGeo;
    const fW = (n) => UG.frameW(n);
    const fH = () => UG.frameH();
    const hasFace = (type, keys) => (RD.deviceFace(type, keys) || []).some((o) => o.cls !== "post");
    function chosenSymbol(e, x, y, size) {
      return (RD.symbolSvg(e, p.settings.symbolStyle) || "").replace("<svg ", `<svg x="${x - size / 2}" y="${y - size / 2}" `).replace('width="48"', `width="${size}"`).replace('height="48"', `height="${size}"`);
    }
    function faceStr(type, keys, cx, cy) {
      const prim = RD.deviceFace(type, keys) || [], ST = RD.FACE_STYLE || {};
      let out = "";
      prim.forEach((o) => {
        const st = ST[o.cls] || {};
        const at = `fill="${st.fill || "none"}" stroke="${st.stroke || "none"}" stroke-width="${(st.sw || 0) / 10}"`;
        if (o.t === "rect") out += `<rect x="${cx + o.x / 10}" y="${cy + o.y / 10}" width="${o.w / 10}" height="${o.h / 10}" rx="${(o.rx || 0) / 10}" ${at}/>`;
        else if (o.t === "circle") out += `<circle cx="${cx + o.cx / 10}" cy="${cy + o.cy / 10}" r="${o.r / 10}" ${at}/>`;
        else if (o.t === "line") out += `<line x1="${cx + o.x1 / 10}" y1="${cy + o.y1 / 10}" x2="${cx + o.x2 / 10}" y2="${cy + o.y2 / 10}" fill="none" stroke="${st.stroke || "none"}" stroke-width="${(st.sw || 0) / 10}"/>`;
        else if (o.t === "path") out += `<path d="${o.d.replace(/-?\d+(?:\.\d+)?/g, (m2) => String(Number(m2) / 10))}" transform="translate(${cx} ${cy})" ${at}/>`;
        else if (o.t === "text") out += `<text x="${cx + (o.x || 0) / 10}" y="${cy + (o.y || 0) / 10}" font-size="${(o.s || 12) / 10}" text-anchor="middle" dominant-baseline="central" fill="#0f172a">${esc(o.txt)}</text>`;
      });
      return out;
    }
    // viewBox (физические пропорции стены) от масштаба НЕ зависит — растут только
    // символы/подписи/толщины линий (kk), просьба пользователя: «масштаб самих постов»
    const kk = (H + pad) / 200 * pdfScale, kt = (H + pad) / 200 * pdfTextScale;
    // ЕДИНАЯ геометрия блока постов — ею ОБЯЗАНЫ пользоваться и символ, и ШТРОБА, и
    // AABB для подписей. Раньше штробы считали габарит блока по ЛЕГАСИ-раскладке
    // (18*kk на пост), а символ в режиме «1:1» — по РЕАЛЬНЫМ рамкам (мм из FRAME_MM):
    // на 5-постовом блоке легаси-габарит выходил ~150см против настоящих 36.8см, и
    // штробы уезжали по сторонам, «не доходя до точек» (репорт пользователя с PDF).
    // vert (el.blockVert) — посты столбиком по высоте, как в живой развёртке
    // (раньше печатная его игнорировала и рисовала вертикальный блок в ряд).
    const thW = G().wallThOf ? G().wallThOf(p, w) : 0;
    const edges = UG.insideEdges(L, thW);
    const gopt = { k: kk, real, H, inA: edges.inA, inB: edges.inB };
    const blockGeom = (el) => UG.blockGeom(el, gopt);
    let s = `<svg viewBox="${-pad} ${-pad} ${L + pad * 1.5} ${H + pad * 1.9}" preserveAspectRatio="xMidYMid meet" class="unf">`;
    s += `<rect x="0" y="0" width="${L}" height="${H}" class="unfwall"/>`;
    s += `<line x1="0" y1="${H}" x2="${L}" y2="${H}" class="unffloor"/>`;
    // проёмы (двери/окна) — раньше в PDF-развёртке не рисовались вообще. Через
    // G.wallOpeningSpans (не сырой фильтр по openings[].wallId) — общая стена двух
    // комнат хранится как ДВА wall-объекта, проём мог быть физически поставлен с
    // СОСЕДНЕЙ стороны шва (owner — стена другой комнаты), но должен быть виден и
    // на этой развёртке (репорт пользователя: «не вижу проём» в PDF).
    G().wallOpeningSpans(p, w).forEach((sp) => {
      const op = (p.openings || []).find((o) => o.id === sp.srcId);
      if (!op) return;
      const oh = op.height || (op.type === "window" ? 140 : 200), sill = op.sill || 0;
      const yTop = H - (sill + oh), hgt = Math.min(oh, H - sill);
      const isWin = op.type === "window" || op.kind === "window" || op.kind === "balcony";
      const OT = EP.Plan.Elements.OPEN_TYPES || {};
      const meta = OT[op.kind || (isWin ? "window" : "door")] || {};
      s += `<rect x="${sp.offset}" y="${yTop}" width="${sp.width}" height="${hgt}" class="unfopen${isWin ? " is-win" : ""}"/>`;
      s += `<text x="${sp.offset + sp.width / 2}" y="${yTop + 12 * kk}" font-size="${10 * kt}" text-anchor="middle" class="unfopent">${esc(EP.Plan.Elements.openingNum ? EP.Plan.Elements.openingNum(p, op) : (meta.glyph || ""))}</text>`;
    });
    const fixedLabels = [];
    const sorted = els.slice().sort((a, b) => a.offset - b.offset);
    // ШТРОБЫ: откуда физически идёт кабель (потолок/пол) до поста — та же
    // логика, что и в живой развёртке (кнопка «〰 Штробы», S.showChases в
    // plan-unfold.js), но в PDF рисуется ВСЕГДА (печатный лист статичен,
    // незачем прятать монтажную информацию, ради которой лист и печатают —
    // репорт пользователя: «нет направления штроб»). Цвет по виду (силовая/
    // свет/слаботочка/тёплый пол), линия идёт от потолка ИЛИ от пола (по
    // routeType) до высоты поста — это и есть направление; подпись сечения
    // рядом с концом линии.
    // значки постов и имена линий — ДО штроб: подписи штроб их обходят (placeChaseLabels)
    const lb0 = UG.labelBoxes(sorted, gopt, (e) => (p.circuits || []).find((c) => c.id === e.circuitId));
    let chaseBoxes = [];
    {
      // ШТРОБЫ — общий список UnfoldGeo.chases, тот же, что у живой развёртки и по правилам
      // сметы: к щиту, «×n» у параллельных, без штроб к «было» и к точкам без трассы, силовая
      // штроба блока — в пост входа трассы (аудит цепей, пакет 5)
      const CHASE_COL = UG.CHASE_COL;
      const list = UG.chases(p, w, sorted, { H, blockGeom });
      list.forEach((c) => {
        const col = CHASE_COL[c.kind] || CHASE_COL.power;
        s += `<line x1="${c.x}" y1="${c.y0}" x2="${c.x}" y2="${c.y1}" stroke="${col}" stroke-width="${kk * (c.n > 1 ? 7 : 5)}" opacity="0.28"/>`;
        s += `<line x1="${c.x}" y1="${c.y0}" x2="${c.x}" y2="${c.y1}" stroke="${col}" stroke-width="${kk * 1.4}" stroke-dasharray="${3 * kk} ${2 * kk}"/>`;
      });
      // подписи сечения — общим размещением с живой развёрткой: мимо значков и имён линий,
      // одинаковое сечение рядом — один раз; цифры размеров и высот их обходят (пакет 6)
      const labs = UG.placeChaseLabels(p, list, kk, lb0.elBoxes.concat(lb0.qfBoxes), H);
      labs.forEach((l) => { s += `<text x="${l.x}" y="${l.y}" font-size="${8 * kk}" fill="${CHASE_COL[l.kind] || CHASE_COL.power}">${l.txt}</text>`; });
      chaseBoxes = labs.map((l) => l.box);
    }
    // ЩИТ на этой стене — в печатной развёртке его не было вовсе, хотя живая его рисовала
    // (пакет 5): тот же корпус от низа (G.panelBottom/panelBoxCm), что в живой и в 3D
    {
      const box = G().panelBoxCm(p);
      (G().floorScoped(p).panels || []).forEach((pn) => {
        const c = G().panelOnWall(p, w, pn);
        if (!c) return;
        const px = c.t * L, py = H - G().panelBottom(p, pn);
        s += `<rect x="${px - box.w / 2}" y="${py - box.h}" width="${box.w}" height="${box.h}" rx="2" class="unfpanel" stroke-width="${1.2 * kk}"/>`;
        fixedLabels.push({x:px,y:py-box.h/2,hw:box.w/2,hh:box.h/2});
        s += `<text x="${px}" y="${py - box.h / 2}" font-size="${11 * kk}" text-anchor="middle" dominant-baseline="central" class="unfpanelt">Щ</text>`;
      });
    }
    // AABB символов, имён QF и подписей «от угла», ближайший внутренний угол и позиция
    // подписи высоты — всё из общего UnfoldGeo, тем же кодом, что и живая развёртка:
    // раньше рамка обхода тут была 14×8 против 15×9 у живой, то есть копии уже разъехались.
    const symHalf = (el) => UG.symHalf(el, gopt);
    const lb = UG.labelBoxes(sorted, gopt, (e) => (p.circuits || []).find((c) => c.id === e.circuitId), chaseBoxes);
    const boxes = lb.elBoxes, obstacles = lb.obstacles;
    const inA = edges.inA, inB = edges.inB;
    const cornerOf = (x) => UG.cornerOf(x, inA, inB);
    const placeHLabel = (idx) => UG.placeHLabel(idx, boxes, obstacles, kk);
    // ДВА прохода: сначала все символы постов, потом ВСЕ размеры/подписи высоты —
    // иначе (при одном проходе) собственный кружок/блок поста рисуется ПОСЛЕ своих
    // размерных линий в том же SVG-документе и закрывает их конец собой («размеры
    // уходят за точку», репорт пользователя со скриншотом печатного листа).
    sorted.forEach((el) => {
      const x = el.offset, y = H - el.height;
      const cc = (p.circuits || []).find((c) => c.id === el.circuitId);
      const col = cc ? cc.color : "#1d4ed8";
      if (el.type === "block") {
        const bg = blockGeom(el);
        s += `<rect x="${x - bg.bw / 2}" y="${y - bg.bh / 2}" width="${bg.bw}" height="${bg.bh}" rx="${real ? 0.4 : 5 * kk}" fill="${col}" class="unfshape"/>`;
        bg.items.forEach((it, i) => {
          const c = bg.cell(i);
          if (real) {
            s += faceStr(it, el.keys, c.cx, c.cy);
            if (!hasFace(it, el.keys)) s += `<text x="${c.cx}" y="${c.cy}" font-size="2.6" text-anchor="middle" dominant-baseline="central" fill="#0f172a">${esc((TY[it] || {}).glyph || "?")}</text>`;
          } else if (pdfSymbols !== "current") {
            s += chosenSymbol(Object.assign({}, el, { type: it }, it === "switch" ? G().postMeta(el, i) : {}), c.cx, c.cy, 28 * kk);
          } else {
            s += `<text x="${c.cx}" y="${c.cy}" font-size="${9 * kk}" text-anchor="middle" dominant-baseline="central" class="unfglyph">${esc((TY[it] || {}).glyph || "?")}</text>`;
          }
        });
      } else if (real) {
        const fw = fW(1), fh = fH();
        s += `<rect x="${x - fw / 2}" y="${y - fh / 2}" width="${fw}" height="${fh}" rx="0.4" fill="${col}" class="unfshape"/>`;
        s += faceStr(el.type, el.keys, x, y);
        if (!hasFace(el.type, el.keys)) s += `<text x="${x}" y="${y}" font-size="2.6" text-anchor="middle" dominant-baseline="central" fill="#0f172a">${esc((TY[el.type] || {}).glyph || "?")}</text>`;
      } else if (pdfSymbols !== "current") {
        s += chosenSymbol(el, x, y, 48 * kk);
      } else {
        s += `<circle cx="${x}" cy="${y}" r="${13 * kk}" fill="${col}" class="unfshape"/>`;
        s += `<text x="${x}" y="${y}" font-size="${10 * kk}" text-anchor="middle" dominant-baseline="central" class="unfglyph">${esc((TY[el.type] || {}).glyph || "?")}</text>`;
      }
      if (cc && flags.qf) s += `<text x="${x}" y="${y - 18 * kk}" font-size="${8.5 * kt}" text-anchor="middle" fill="${col}" class="unfqf">${esc(cc.name)}</text>`;
    });
    // Высоты и отступы печатаются разным кеглем. Учитываем уже размещённые
    // размеры и щит, а пользовательские координаты оставляем как заданы.
    const taken = fixedLabels.concat(boxes, lb.qfBoxes, chaseBoxes);
    function reserveLabel(x,y,num,size,manual,anchor) {
      const hw = (String(num).length * 0.35 + 0.12) * size, hh = size * 0.75;
      const free = (cx,cy) => cx-hw >= -pad && cx+hw <= L+pad*0.5 && cy-hh >= -pad && cy+hh <= H+pad*0.9 &&
        !taken.some(b => Math.abs(cx-b.x) < hw+b.hw && Math.abs(cy-b.y) < hh+b.hh);
      let cx=x, cy=y;
      if (!manual && !free(x,y)) {
        outer: for (let i=1;i<=16;i++) {
          const step = size * i * 0.5;
          for (const [dx,dy] of [[0,-1],[0,1],[-1,0],[1,0],[-1,-1],[1,-1],[-1,1],[1,1]]) {
            if (free(x+dx*step,y+dy*step)) {
              cx=x+dx*step; cy=y+dy*step;
              s += `<line x1="${anchor.x}" y1="${anchor.y}" x2="${cx}" y2="${cy}" class="unfdimh"/>`;
              break outer;
            }
          }
        }
      }
      taken.push({x:cx,y:cy,hw,hh});
      return `<text x="${cx}" y="${cy}" font-size="${size}" text-anchor="middle" dominant-baseline="middle" class="unfdimt">${num}</text>`;
    }
    // проход 2: размеры/высоты — ПОСЛЕ всех символов, значит визуально ПОВЕРХ них
    sorted.forEach((el, idx) => {
      const x = el.offset, y = H - el.height;
      // el.uDim — ручные сдвиги размеров, поставленные тягой в живой развёртке
      // (plan-unfold.js). Обе развёртки ОБЯЗАНЫ совпадать, поэтому читаем их и здесь:
      // v — вертикаль вбок, h — горизонталь вверх/вниз, lx/ly — подпись высоты.
      const ud = el.uDim || {};
      const uv = Number(ud.v) || 0, uh = Number(ud.h) || 0;
      if (flags.height) s += `<line x1="${x + uv}" y1="${H}" x2="${x + uv}" y2="${y}" class="unfdim"/>`;
      const cx0 = cornerOf(x);
      if (flags.dims !== false && Math.abs(x - cx0) > 2) {
        const hy = y + uh;
        s += `<line x1="${cx0}" y1="${hy}" x2="${x}" y2="${hy}" class="unfdimh"/>`;
        s += `<line x1="${cx0}" y1="${hy - 3 * kk}" x2="${cx0}" y2="${hy + 3 * kk}" class="unfdimh"/>`;
        // цифра «от угла» — место считает общий UnfoldGeo.offLabelPos (через labelBoxes):
        // обход чужого поста/имени линии, а у короткой выноски — снаружи засечки угла;
        // при ручном сдвиге линии стоит ровно над ней (позиция — без сдвига, прибавляем hy)
        const op = lb.offPos[idx] || { x: (cx0 + x) / 2, y: y - 3 * kk };
        s += reserveLabel(op.x,op.y+uh,Math.round(Math.abs(x-cx0)),9.5*kt,!!uh,{x:(x+cx0)/2,y:hy});
      }
      const hl = (ud.lx != null || ud.ly != null)
        ? { x: x + (Number(ud.lx) || 0), y: y + (Number(ud.ly) || 0) }
        : placeHLabel(idx);
      if (flags.height) s += reserveLabel(hl.x,hl.y,Math.round(el.height),11*kt,ud.lx!=null || ud.ly!=null,{x:x+uv,y});
    });
    return s + "</svg>";
  }
  // РОВНО 2 развёртки на лист (просьба пользователя — «на объекте по бумагам
  // смотреть» удобнее парой, не разбросано по многу штук на странице).
  // Раньше все карточки лежали в ОДНОМ .unfgrid (CSS Grid) и печатный движок
  // сам решал, сколько строк влезет на лист — CSS Grid в печати у Chromium
  // ненадёжно разбивается по страницам (может ужать/обрезать лишние строки
  // вместо переноса на новый лист). Явное разбиение на страницы по 2 карточки
  // — детерминировано, не зависит от печатного движка браузера.
  // Ключ-схема к развёртке (просьба пользователя со скриншотом дизайнерского чертежа «ВИД Б»
  // с планом-ключом): мини-план КОМНАТЫ, где ЭТА стена выделена и нарисована стрелка
  // направления взгляда (изнутри помещения на стену) — сразу видно, какой участок напечатан
  // на листе, не сверяясь с общим планом.
  function wallKeySvg(room, w) {
    const pts = room.points || [];
    if (pts.length < 3) return "";
    const xs = pts.map((q) => q.x), ys = pts.map((q) => q.y);
    const x0 = Math.min.apply(null, xs), x1 = Math.max.apply(null, xs);
    const y0 = Math.min.apply(null, ys), y1 = Math.max.apply(null, ys);
    const pad = Math.max(20, (x1 - x0 + y1 - y0) * 0.06);
    const c = G().centroid(pts);
    // стрелка: от центра комнаты к середине стены, чуть не доводя до самой стены
    const dx = w.mx - c.x, dy = w.my - c.y, L = Math.hypot(dx, dy) || 1;
    const ax = c.x + dx * 0.28, ay = c.y + dy * 0.28;
    const bx = c.x + dx * 0.82, by = c.y + dy * 0.82;
    const ux = dx / L, uy = dy / L, hd = Math.max(10, L * 0.16);
    return `<svg class="unfkey" viewBox="${x0 - pad} ${y0 - pad} ${x1 - x0 + pad * 2} ${y1 - y0 + pad * 2}" preserveAspectRatio="xMidYMid meet">
      <polygon points="${pts.map((q) => q.x + "," + q.y).join(" ")}" class="ukroom"></polygon>
      <line x1="${w.a.x}" y1="${w.a.y}" x2="${w.b.x}" y2="${w.b.y}" class="ukwall"></line>
      <line x1="${ax}" y1="${ay}" x2="${bx}" y2="${by}" class="ukarr"></line>
      <polygon class="ukarrh" points="${bx},${by} ${bx - ux * hd + uy * hd * 0.55},${by - uy * hd - ux * hd * 0.55} ${bx - ux * hd - uy * hd * 0.55},${by - uy * hd + ux * hd * 0.55}"></polygon>
    </svg>`;
  }
  const UNF_PER_PAGE = 2;
  // Стены с точками, по которым строятся карточки развёрток — ОБЩИЙ источник и для
  // самой сборки, и для счётчика листов в шторке 📄 (счётчик обязан быть дешёвым:
  // он пересчитывается на каждый клик по чекбоксу и НЕ должен строить ни одного SVG).
  // floorScoped ОБЯЗАТЕЛЕН: раньше buildUnfolds шла по p.rooms проекта целиком, и на
  // многоэтажном проекте ОДНИ И ТЕ ЖЕ развёртки печатались повторно на каждый этаж.
  function unfoldWalls(p0) {
    const p = G().floorScoped(p0);
    const out = [];
    (p.rooms || []).forEach((room) => {
      if ((room.points || []).length < 2) return;
      const walls = G().walls(room);
      walls.forEach((w) => {
        const els = (p.elements || []).filter((e) => e.wallId === w.id);
        // стена со щитом — тоже лист развёртки, даже без точек: к щиту идёт самая длинная
        // штроба стены (пакет 5 аудита цепей)
        const hasPanel = (p.panels || []).some((pn) => !!G().panelOnWall(p, w, pn));
        if (els.length || hasPanel) out.push({ p, room, w, els, walls });
      });
    });
    return out;
  }
  function buildUnfolds(p0) {
    const cards = [];
    unfoldWalls(p0).forEach((u) => {
      const p = u.p, room = u.room, w = u.w, els = u.els, walls = u.walls;
      const H = room.height || p.settings.ceilingHeight;
      const opN = (G().wallOpeningSpans ? G().wallOpeningSpans(p, w) : []).length;
      // информационная панель карточки: какое помещение / какая стена напечатана + ключ
      const info = `<div class="unfinfo">
          <table class="unfinfot"><tr><th>Помещение</th><td><b>${esc(room.name)}</b></td></tr>
            <tr><th>Стена</th><td>№ ${w.n} из ${walls.length}</td></tr>
            <tr><th>Габарит</th><td>${G().fmtLen(w.len)} × ${G().fmtLen(H)}</td></tr>
            <tr><th>Материал</th><td>${esc(G().wallMatOf(p, w))}</td></tr>
            <tr><th>Точек</th><td>${els.length}${opN ? ` · проёмов: ${opN}` : ""}</td></tr></table>
          <div class="unfkeyw">${wallKeySvg(room, w)}<div class="unfkeyc">вид на стену №${w.n}<br>со стороны помещения</div></div>
        </div>`;
      cards.push(`<div class="unfcard"><h4>${esc(room.name)} · стена ${w.n} · ${G().fmtLen(w.len)} × ${G().fmtLen(H)}</h4>${info}${unfoldSvg(p, room, w, els)}</div>`);
    });
    if (!cards.length) return [];
    const totalPages = Math.ceil(cards.length / UNF_PER_PAGE);
    const pages = [];
    for (let i = 0; i < cards.length; i += UNF_PER_PAGE) {
      const n = i / UNF_PER_PAGE + 1;
      const title = totalPages > 1 ? `${T.unfolds} (${n}/${totalPages})` : T.unfolds;
      pages.push({ title, body: `<div class="unfgrid">${cards.slice(i, i + UNF_PER_PAGE).join("")}</div>` });
    }
    return pages;
  }

  // однолинейная схема в лист (тем же движком, что и в приложении)
  // щиты, по которым печатается схема: линии разнесены по 2+ щитам (движок цепей) —
  // по листу на щит; иначе один лист со всеми линиями, как было
  function schemePanels(p) {
    const SC = EP.Plan.Scheme;
    if (!SC || !SC.panelsWithLines || p.settings.schemeMode === "manual") return [null];
    const ps = SC.panelsWithLines(p);
    return ps.length >= 2 ? ps : [null];
  }
  // Разрезаем по конечным нагрузкам, повторяя общие предки на каждом листе.
  function schemeParts(tree, limit) {
    limit = Math.max(1, Math.floor(limit) || 1);
    const leaves = node => node.children?.length ? node.children.reduce((sum,c)=>sum+leaves(c),0) : 1;
    const total = leaves(tree), parts = [];
    for (let first=0; first<total; first+=limit) {
      let i=0;
      const take = node => {
        if (!node.children?.length) {
          const index = i++;
          return index >= first && index < first+limit ? {...node} : null;
        }
        const children = node.children.map(take).filter(Boolean);
        if (!children.length) return null;
        return {...node,children};
      };
      parts.push(take(tree));
    }
    return parts;
  }
  const panelParts = (p,pn) => schemeParts(EP.Plan.Scheme.buildTree(p,pn?.id || null),Math.min(10, Math.max(6, Math.floor(planArea().w / 32))));
  function buildScheme(p) {
    if (!window.ShieldSchemeSVG || !EP.Plan.Scheme || !(p.circuits || []).length) return [];
    const out = [];
    schemePanels(p).forEach(pn => {
      const parts = panelParts(p,pn);
      parts.forEach((tree,i) => {
        const page = buildSchemeOne(p,pn,tree);
        if (!page) return;
        if (parts.length > 1) page.title += " · часть " + (i+1) + " из " + parts.length;
        out.push(page);
      });
    });
    return out;
  }
  function buildSchemeOne(p, pn, tree) {
    try {
      const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      const legend = [];
      const shorten = node => {
        if (node.label?.length > 12 && node !== tree) {
          legend.push((node.id || "Нагрузка") + " — " + node.label);
          node.label = "[" + legend.length + "]";
        }
        (node.children || []).forEach(shorten);
      };
      shorten(tree);
      window.ShieldSchemeSVG.render(svg,tree);
      // render() ставит ТОЛЬКО пиксельные width/height, БЕЗ viewBox (рассчитан на
      // живой просмотр с горизонтальным скроллом при много QF в ряд — трогать
      // общий модуль shield-scheme-svg-v28.js нельзя, им пользуются и живые экраны).
      // Раньше здесь просто перезаписывался width="100%" БЕЗ viewBox — без него
      // width:100% не масштабирует содержимое (внутренние координаты остаются в
      // исходных px), схему просто обрезало по правому краю листа (репорт
      // пользователя — часть линий QF не влезала на печатный лист). viewBox из тех
      // же width/height, что уже проставил render(), — сохраняет пропорции, и
      // .schemebox svg{max-width:100%;height:auto} ниже честно вписывает всю схему.
      const w0 = svg.getAttribute("width"), h0 = svg.getAttribute("height");
      if (w0 && h0) svg.setAttribute("viewBox", `0 0 ${w0} ${h0}`);
      svg.style.height = "100%";
      svg.style.maxHeight = "100%";
      svg.setAttribute("preserveAspectRatio","xMidYMid meet");
      svg.setAttribute("width", "100%");
      return { title: pn ? `${T.scheme} · ${pn.name}` : T.scheme, body: `<div class="schemebox" style="height:${legend.length ? 65 : 100}%">${svg.outerHTML}</div>
        <div style="font:9pt Arial;columns:2;margin-top:2mm">${legend.map((v,i)=>`<div style="break-inside:avoid">[${i+1}] ${esc(v)}</div>`).join("")}</div>` };
    } catch (e) { return null; }
  }
  // таблица линий (QF) + щит
  /* ---------- РАЗБИВКА ДЛИННЫХ ТАБЛИЦ НА ЛИСТЫ ----------
     «Линии и щит», «Нагрузки» и «Кабельный журнал» раньше строились ОДНИМ листом
     независимо от числа линий — на проекте с 40 линиями таблица шла прямо поверх
     основной надписи (замер до фикса: заход 82 / 52 / 45 мм на A4). Число строк на
     лист считается от РЕАЛЬНОГО поля чертежа planArea(), поэтому на A3+ строк
     помещается больше, а не остаётся пустое место. Высота строки взята с запасом
     к замеренной (.tb 5.0мм, .tb-s 4.1мм) — ячейка с длинным перечнем помещений
     может перенестись на вторую строку. */
  const fitRows = (headMm, rowMm) => Math.max(5, Math.floor((planArea().h - headMm) / rowMm));
  const perCircuits = () => fitRows(12, 5.5);   // замер: строка 5.3, шапка+подпись щита 10.3
  const perLoads = () => fitRows(18, 4.5);      // замер: строка 4.1, шапка+«итого»+примечание 16.2
  const perCableLog = () => fitRows(12, 5.2);   // замер: строка 4.1, шапка+примечание 9.4;
  // запас к замеру нужен под ПЕРЕНОС строки в широкой ячейке (перечень помещений в
  // журнале, наименование потребителя в нагрузках) — у журнала он поэтому самый большой
  function tablePages(title, rows, per, render) {
    const n = Math.max(1, Math.ceil(rows.length / per)), out = [];
    for (let i = 0; i < n; i++) {
      out.push({
        title: n > 1 ? `${title} (${i + 1}/${n})` : title,
        body: render(rows.slice(i * per, (i + 1) * per), i, n)
      });
    }
    return out;
  }

  function buildCircuits(p) {
    const circuits = p.circuits || [];
    if (!circuits.length) return [];
    if (EP.Plan.Scheme && EP.Plan.Scheme.recompute) { try { EP.Plan.Scheme.recompute(p); } catch (e) {} }
    const rl = EP.Plan.Routes ? EP.Plan.Routes.lengths(p) : { byCircuit: {} };
    const cableOf = (c) => c.cable || (EP.Plan.Scheme && EP.Plan.Scheme.autoCable ? EP.Plan.Scheme.autoCable(p, c) : null) || "—";
    const CX = EP.Plan.Circuits;
    const protOf = (c) => CX ? (CX.protLabel(p, c) ? " + " + CX.protLabel(p, c) : "") : (c.rcd ? " + УЗО" : "");
    const pnOf = (c) => { const r = CX ? CX.panelOf(p, c) : null; return r && r.panel && (p.panels || []).length > 1 ? " · " + esc(r.panel.name) : ""; };
    const rows = circuits.map((c) => `<tr><td><i class="cd" style="background:${esc(c.color)}"></i>${esc(c.name)}${pnOf(c)}</td><td>${(c.breaker || 16)}A${esc(protOf(c))}</td><td>${esc(cableOf(c))}</td><td>${c.poles === 3 ? "3P" : "1P"}</td><td>${rl.byCircuit && rl.byCircuit[c.id] ? G().fmtLen(rl.byCircuit[c.id]) : "—"}</td></tr>`);
    const box = p.settings.panelBox;
    const panelInfo = box && box.modules ? `Щит: <b>${esc(box.brand)}</b> · ${box.modules} мод · ${box.wmm}×${box.hmm}×${box.dmm} мм` : "";
    return tablePages(T.circuits, rows, perCircuits(), (part, i) =>
      `${panelInfo && i === 0 ? `<p class="note">${panelInfo}</p>` : ""}
      <table class="tb"><thead><tr><th>Линия</th><th>Аппарат защиты</th><th>Кабель</th><th>Полюса</th><th>Длина трасс</th></tr></thead><tbody>${part.join("")}</tbody></table>`);
  }

  /* ---------- ТАБЛИЦА РАСЧЁТНЫХ НАГРУЗОК ----------
     Ру берём с ПРИВЯЗАННОЙ техники (p.appliances несёт реальные ватты и фазность),
     а по точкам без техники — типовую удельную мощность: иначе линия из четырёх
     розеток дала бы 0 кВт и таблица была бы бессмысленной. Значения ниже — обычная
     проектная прикидка для квартиры, а не норматив; об этом честно сказано в
     примечании ПОД таблицей, чтобы никто не принял их за расчёт по ГОСТ. */
  const PT_W = { socket: 100, output: 500, output3: 1000, output24: 50, ac: 1500, warmfloor: 1000, light: 60, bra: 40, track: 80, led: 50, internet: 15, tv: 15, camera: 10, sensor: 5, intercom: 15, leak: 5, wifiap: 15, callpanel: 10, elock: 10, valve: 10, leakbtn: 1, radiorx: 3, alarm: 2, siren: 10, leakout: 0, pir: 5, lux: 5, riser: 0, junction: 0 };
  // коэффициент спроса: выделенная линия работает целиком, розеточная группа — нет
  const KS = { power: 0.7, light: 1, warm: 1, ac: 1, lv: 1, tv: 1, cctv: 1 };
  const KS_SUM = 0.7;   // коэффициент одновременности по щиту (типовой для квартиры)
  function loadRows(p) {
    const S = p.settings || {}, SC = EP.Plan.Scheme, R = EP.Plan.Routes;
    const three = S.phases === 3;
    const applByCirc = {};
    (p.appliances || []).forEach((a) => {
      if (a.kind !== "appl" || !a.circuitId) return;
      (applByCirc[a.circuitId] = applByCirc[a.circuitId] || []).push(a);
    });
    return (p.circuits || []).map((c) => {
      const els = SC && SC.loadEls ? SC.loadEls(p, c) : (p.elements || []).filter((e) => e.circuitId === c.id);
      const appl = applByCirc[c.id] || [];
      // техника стоит В точке, поэтому точку с привязанной техникой по удельной
      // мощности второй раз не считаем — иначе Ру задваивалась бы
      const taken = {};
      appl.forEach((a) => { if (a.elementId) taken[a.elementId] = 1; });
      let w = appl.reduce((s2, a) => s2 + (Number(a.watt) || 0), 0);
      els.forEach((e) => {
        if (taken[e.id]) return;
        if (e.type === "block") ((e.params && e.params.items) || []).forEach((t2) => { w += PT_W[t2] || 0; });
        else { const nd = G().devNeed ? G().devNeed(e) : null; w += nd ? nd.watt : (PT_W[e.type] || 0); }
      });
      const lay = (els[0] || {}).layer || "power";
      const ks = appl.length ? 1 : (KS[lay] == null ? 1 : KS[lay]);
      // cos φ 0.85 берём, если на линии есть ДВИГАТЕЛЬНАЯ нагрузка (кондиционер,
      // подключённая техника) — проверяем ВСЕ элементы линии, а не только первый:
      // на смешанной линии (розетка + кондиционер) первым обычно стоит розетка
      const motor = appl.length > 0 || els.some((e) => e.type === "ac" || e.layer === "ac" || e.type === "pump" || e.type === "supply" || e.type === "fan");
      const cos = motor ? 0.85 : 0.95;
      const pu = w / 1000, pr = pu * ks;
      const poles3 = c.poles === 3;
      const ir = pr <= 0 ? 0 : (poles3 ? pr * 1000 / (1.732 * 400 * cos) : pr * 1000 / (230 * cos));
      const cable = c.cable || (SC && SC.autoCable ? SC.autoCable(p, c) : "") || "—";
      const surf = R && R.surfacesUsed ? R.surfacesUsed(p) : [];
      return {
        name: c.name, load: (SC && SC.loadSummary ? SC.loadSummary(p, c) : "—"),
        pu, ks, cos, pr, ir, cable,
        prot: `${poles3 ? "3P " : ""}${c.breaker || 16} А${EP.Plan.Circuits ? (EP.Plan.Circuits.protLabel(p, c) ? " + " + EP.Plan.Circuits.protLabel(p, c) : "") : (c.rcd ? " + УЗО 30 мА" : "")}`,
        way: surf.length === 1 ? (surf[0] === "floor" ? "скрыто, по полу" : "скрыто, по потолку") : "скрыто",
        three
      };
    });
  }
  const num = (v, d) => (Math.round(v * Math.pow(10, d || 1)) / Math.pow(10, d || 1)).toFixed(d || 1).replace(".", ",");
  function buildLoads(p) {
    const rows = loadRows(p);
    if (!rows.length) return [];
    const S = p.settings || {};
    const sumPr = rows.reduce((s2, r) => s2 + r.pr, 0) * KS_SUM;
    const cosAvg = 0.95, three = S.phases === 3;
    const sumIr = sumPr <= 0 ? 0 : (three ? sumPr * 1000 / (1.732 * 400 * cosAvg) : sumPr * 1000 / (230 * cosAvg));
    const tr = rows.map((r) => `<tr><td class="sp-c">${esc(r.name)}</td><td>${esc(r.load)}</td>
      <td class="sp-c">${num(r.pu, 2)}</td><td class="sp-c">${num(r.ks, 2)}</td><td class="sp-c">${num(r.cos, 2)}</td>
      <td class="sp-c">${num(r.pr, 2)}</td><td class="sp-c">${num(r.ir, 1)}</td>
      <td class="sp-c">${esc(r.prot)}</td><td class="sp-c">${esc(r.cable)}</td><td class="sp-c">${esc(r.way)}</td></tr>`);
    // строка «Итого» и примечание — только на ПОСЛЕДНЕМ листе таблицы
    const sum = `<tr class="tb-sum"><td class="sp-c">Итого</td><td>По вводу, с коэффициентом одновременности ${num(KS_SUM, 1)}</td>
          <td class="sp-c">${num(rows.reduce((s2, r) => s2 + r.pu, 0), 2)}</td><td class="sp-c">${num(KS_SUM, 2)}</td>
          <td class="sp-c">${num(cosAvg, 2)}</td><td class="sp-c">${num(sumPr, 2)}</td><td class="sp-c">${num(sumIr, 1)}</td>
          <td class="sp-c">${S.mainBreaker ? S.mainBreaker + " А" : "—"}</td><td class="sp-c">—</td><td class="sp-c">—</td></tr>`;
    return tablePages(T.loads, tr, perLoads(), (part, i, n) =>
      `<table class="tb tb-s"><thead><tr>
          <th>Обозна-<br>чение</th><th>Наименование потребителя</th><th>Ру,<br>кВт</th><th>Кс</th><th>cos φ</th>
          <th>Рр,<br>кВт</th><th>Iр, А</th><th>Аппарат защиты</th><th>Кабель</th><th>Прокладка</th>
        </tr></thead><tbody>${part.join("")}${i === n - 1 ? sum : ""}</tbody></table>
        ${i === n - 1 ? `<p class="note-s">Ру — установленная мощность (по подключённой технике, по остальным точкам — удельная типовая мощность);
        Кс — коэффициент спроса; Рр = Ру × Кс. Значения Кс и удельных мощностей приняты как типовые для квартиры
        и уточняются по фактическому составу оборудования.</p>` : ""}`);
  }

  /* ---------- КАБЕЛЬНЫЙ ЖУРНАЛ ----------
     Ничего не пересчитываем: длины берём у трассировки (те же, что в шторке «Трассы»
     и в смете), марки — те же, что в однолинейке и спецификации. */
  function roomOfEl(p, el) {
    if (!el) return null;
    if (el.wallId) {
      const rid = String(el.wallId).split(":")[0];
      const r = (p.rooms || []).find((x) => x.id === rid);
      if (r) return r;
    }
    const pt = G().elemPoint(p, el);
    if (!pt) return null;
    const firstFloor = (p.floors || [])[0];
    const floorId = el.floorId || (firstFloor && firstFloor.id);
    return withFloor(p, floorId, () => G().roomAt(p, pt));
  }
  function buildCableLog(p) {
    const circuits = p.circuits || [];
    if (!circuits.length) return [];
    const rl = EP.Plan.Routes ? EP.Plan.Routes.lengths(p) : { byCircuit: {} };
    const SC = EP.Plan.Scheme, R = EP.Plan.Routes;
    const CX = EP.Plan.Circuits;
    const res = Math.max(0, Number((p.settings || {}).cableReserve) || 0);
    const rows = circuits.map((c, i) => {
      const els = (p.elements || []).filter((e) => e.circuitId === c.id && e.type !== "junction");
      const roomNames = new Set();
      els.forEach((e) => { const r = roomOfEl(p, e); if (r) roomNames.add(r.name); });
      const to = Array.from(roomNames).join(", ") || (SC && SC.loadKindLabel ? SC.loadKindLabel(p, c) : "—");
      const panel = CX.panelOf(p, c).panel;
      const protection = CX.protLabel(p, c);
      const cm = rl.byCircuit && rl.byCircuit[c.id] ? rl.byCircuit[c.id] : 0;
      const m = cm ? Math.ceil(cm / 100 * (1 + res / 100)) : 0;
      const surf = els.length && R && R.surfaceOfEl ? R.surfaceOfEl(p, els[0]) : null;
      return `<tr><td class="sp-c">${i + 1}</td><td class="sp-c">${esc(c.name)}</td><td>${esc(panel ? panel.name : "—")}</td>
        <td>${esc(to)}</td><td class="sp-c">${esc(c.cable || (SC && SC.autoCable ? SC.autoCable(p, c) : "") || "—")}</td>
        <td class="sp-c">${m || "—"}</td><td class="sp-c">${surf === "floor" ? "в штробе / по полу" : surf === "ceiling" ? "в штробе / по потолку" : "скрыто"}</td>
        <td class="sp-c">${c.poles === 3 ? "3P " : ""}${esc(c.breaker || 16)} А${protection ? ", " + esc(protection) : ""}</td></tr>`;
    });
    return tablePages(T.cablelog, rows, perCableLog(), (part, i, n) =>
      `<table class="tb tb-s"><thead><tr><th>№</th><th>Обозначение<br>линии</th><th>Начало</th><th>Конец</th>
          <th>Марка, сечение</th><th>Длина,<br>м</th><th>Способ прокладки</th><th>Аппарат защиты</th>
        </tr></thead><tbody>${part.join("")}</tbody></table>
        ${i === n - 1 ? `<p class="note-s">Длины даны по трассировке${res ? ` с запасом ${res} %` : ""} и уточняются по месту.</p>` : ""}`);
  }

  /* Экспликация + спецификация точек + условные обозначения — три НЕЗАВИСИМЫЕ колонки
     на одном листе, но его высоту задаёт самая длинная из них: режем все три одним и
     тем же шагом, i-й лист показывает i-й кусок каждой колонки. */
  const perExpl = () => fitRows(12, 5.6);
  // ЕДИНЫЙ источник трёх колонок — им пользуются и сборка листа, и счётчик листов
  // в шторке 📄 (albumOutline): считай он длины по-своему, числа разошлись бы
  function explParts(p) {
    const gost = (p.settings && p.settings.symbolStyle) === "gost";
    const pointIcon = (c) => (EP.Plan.Render.symbolSvg((p.elements || []).find((e) => e.type === c.k) || { type: c.k }, p.settings.symbolStyle) || "").replace('width="48"', 'width="18"').replace('height="48"', 'height="18"');
    return {
      expl: (p.rooms || []).filter((r) => (r.points || []).length >= 3)
        .map((r, i) => `<tr><td>${i + 1}</td><td>${esc(r.name)}</td><td>${G().fmtArea(G().roomNetArea(p, r))}</td><td>${esc(r.material || p.settings.wallMaterial)}</td></tr>`),
      spec: counts(p).map((c) => `<tr><td>${pointIcon(c)}</td><td>${esc(c.name)}</td><td>${c.qty}</td></tr>`),
      legend: counts(p).map((c) => `<div>${pointIcon(c)}${esc(c.name)}</div>`)
        .concat((p.elements || []).some((e) => e.type === "junction") ? [`<div>${iconFor("junction", "◇", gost)}Распаечная коробка</div>`] : [])
        .concat((p.openings || []).some((o) => o.type === "door") ? [`<div><i class="g">Дв</i>${T.door}</div>`] : [])
        .concat((p.openings || []).some((o) => o.type === "window") ? [`<div><i class="g">Ок</i>${T.win}</div>`] : [])
        .concat((p.panels || []).length ? [`<div><i class="g">Щ</i>${T.panel}</div>`] : [])
    };
  }
  const explPageCount = (p) => {
    const q = explParts(p);
    return Math.max(1, Math.ceil(Math.max(q.expl.length, q.spec.length, q.legend.length) / perExpl()));
  };
  function buildExplPages(p) {
    const q = explParts(p), expl = q.expl, spec = q.spec, legend = q.legend;
    const per = perExpl();
    const n = Math.max(1, Math.ceil(Math.max(expl.length, spec.length, legend.length) / per));
    const out = [];
    for (let i = 0; i < n; i++) {
      const e = expl.slice(i * per, (i + 1) * per), s = spec.slice(i * per, (i + 1) * per),
            l = legend.slice(i * per, (i + 1) * per);
      out.push({
        title: n > 1 ? `${T.specSheet} (${i + 1}/${n})` : T.specSheet,
        body: `<div class="cols">
          ${e.length ? `<div><h3>${T.expl}</h3><table class="tb"><thead><tr><th>№</th><th>Помещение</th><th>S</th><th>Стены</th></tr></thead><tbody>${e.join("")}</tbody></table></div>` : "<div></div>"}
          ${s.length ? `<div><h3>${T.spec}</h3><table class="tb"><thead><tr><th></th><th>Тип</th><th>Кол-во</th></tr></thead><tbody>${s.join("")}</tbody></table></div>` : "<div></div>"}
          ${l.length ? `<div class="legend"><h3>${T.legend}</h3>${l.join("")}</div>` : "<div></div>"}
        </div>`
      });
    }
    return out;
  }

  function counts(p) {
    const TY = EP.Plan.Elements.TYPES, out = {};
    (p.elements || []).forEach((e) => {
      if (e.type === "block") ((e.params && e.params.items) || []).forEach((it) => { out[it] = (out[it] || 0) + 1; });
      else out[e.type] = (out[e.type] || 0) + 1;
    });
    return Object.keys(out).map((k) => ({ k, name: (TY[k] || { name: k }).name, glyph: (TY[k] || {}).glyph || "?", qty: out[k] }));
  }

  /* ---------- СПЕЦИФИКАЦИЯ ОБОРУДОВАНИЯ, ИЗДЕЛИЙ И МАТЕРИАЛОВ (ГОСТ 21.110) ----------
     Форма 1: 9 граф, разделы курсивом по центру. Данные берём из УЖЕ существующих
     расчётов, а не считаем заново: аппараты — из p.circuits/settings (как в однолинейке),
     кабель и монтажные изделия — из EP.Plan.Calc.estimateItems (тот же список, что уходит
     в смету), приборы — из p.elements. Так спецификация не может разойтись со сметой. */
  // расходники ИНСТРУМЕНТА (буры, диски, мешки, гвозди) в спецификацию объекта не идут —
  // это не материалы, остающиеся на объекте; в присланном проекте их тоже нет
  const SPEC_SKIP = /^(гвозд|газовый баллон|бур |пика|карандаш|коронка|диск |мешки|термоусадк)/i;
  const SPEC_MOUNT = /гофра|клипс|стяжк|площадк|лента монтажная|подрозетник|коробк|гмл|ваго|сиз|наконечник|гильз|труба/i;
  const CABLE_SEC = (mark) => {
    const m = /(\d+)\s*[×xх]\s*([\d.,]+)/i.exec(String(mark || ""));
    return m ? { cores: m[1], sec: m[2].replace(".", ",") } : null;
  };
  function specRows(p) {
    const S = p.settings || {}, out = [];
    const push = (sec, name, mark, unit, qty) => out.push({ sec, name, mark, unit, qty });
    // --- 1. Щитовые устройства (по модели щита и линиям, как в однолинейке) ---
    const panels = (p.panels || []);
    const modules = EP.Plan.Scheme && EP.Plan.Scheme.neededModules ? EP.Plan.Scheme.neededModules(p) : 0;
    if (panels.length) {
      const box = S.panelBox || {};
      const size = box.wmm && box.hmm ? ` ${box.wmm}x${box.hmm}${box.dmm ? "x" + box.dmm : ""} мм` : "";
      push(T.secShields, `Шкаф внутреннего монтажа${modules ? " на " + modules + " модулей" : ""}${size}`,
        esc(S.panelBrand || ""), "шт.", panels.length);
    }
    if (S.mainBreaker) push(T.secShields, `Выключатель нагрузки ${S.mainBreaker}А`, "", "шт.", 1);
    if (S.meter) push(T.secShields, "Счётчик электроэнергии", "", "шт.", 1);
    if (S.mainRcd) push(T.secShields, `Устройство защитного отключения ${S.mainBreaker || 63}А 30mA`, "", "шт.", 1);
    const byKey = {};
    // аппараты — из движка цепей: дифавтомат линии, автомат линии под групповым УЗО и само
    // групповое УЗО (одно на группу) — тот же список, что считает смета и корпус щита
    const CX = EP.Plan.Circuits;
    const devs = CX ? CX.devices(p) : (p.circuits || []).map((c2) => ({ kind: c2.rcd ? "rcbo" : "mcb", poles: c2.poles === 3 ? 3 : 1, amp: c2.breaker || 16, leak: 30 }));
    devs.forEach((d) => {
      const amp = d.amp, poles = d.poles === 3 ? (d.kind === "mcb" ? "3P" : "4P") : (d.kind === "mcb" ? "1P" : "2P");
      const key = d.kind + poles + amp + (d.leak || "");
      byKey[key] = byKey[key] || {
        n: 0, name: d.kind === "rcbo" ? `Автоматический выключатель дифференциального тока ${d.poles === 3 ? "4P " : ""}${amp}А ${d.leak || 30}mA`
          : d.kind === "rcd" ? `Устройство защитного отключения ${poles} ${amp}А ${d.leak || 30}mA`
          : `Автоматический выключатель ${poles} ${amp}А`
      };
      byKey[key].n++;
    });
    Object.keys(byKey).sort().forEach((k) => push(T.secShields, byKey[k].name, "", "шт.", byKey[k].n));
    // --- 2/4. Кабель и монтажные изделия — из общего списка позиций сметы ---
    const items = (EP.Plan.Calc && EP.Plan.Calc.estimateItems ? EP.Plan.Calc.estimateItems(p) : null) || [];
    items.filter((it) => it.type === "material").forEach((it) => {
      const nm = String(it.name || "");
      if (SPEC_SKIP.test(nm)) return;
      const qty = Math.ceil(Number(it.qty) || 0);
      if (!qty) return;
      if (/^блок питания/i.test(nm)) { push(T.secShields, nm, "", "шт.", qty); return; } // в щите
      if (/^кабель/i.test(nm)) {
        const mark = nm.replace(/^кабель\s*/i, "").split("·")[0].trim();
        const cs = CABLE_SEC(mark);
        push(T.secCables,
          `Кабель силовой с медными жилами с ПВХ изоляцией пониженной горючести, низким дымо- и газовыделением${cs ? ` сеч.${cs.cores}x${cs.sec} мм²` : ""}`,
          mark, "м.", qty);
      } else if (SPEC_MOUNT.test(nm)) {
        push(T.secMount, nm, "", it.unit === "м" ? "м." : it.unit === "шт" ? "шт." : (it.unit || "шт."), qty);
      }
    });
    // --- 3. Электроустановочные изделия (механизмы — «по дизайн-проекту») ---
    const dev = {};
    const addDev = (name) => { dev[name] = (dev[name] || 0) + 1; };
    const TY = EP.Plan.Elements ? EP.Plan.Elements.TYPES : {};
    const nameOf = (type, el) => {
      if (type === "socket") {
        const sk = el && el.kind;
        return sk === "ip44" ? "Розетка влагозащищённая IP44" : sk === "usb" ? "Розетка с USB-C" : sk === "smart" ? "Розетка умная (Zigbee)" : sk === "ups" ? "Розетка скрытой установки (от ИБП)" : "Розетка скрытой установки";
      }
      if (type === "switch") {
        const keys = (el && el.keys) || 1;
        if (el && el.swKind === "dimmer") return "Диммер скрытой установки";
        const kind = el && el.swKind === "pass" ? " проходной" : el && el.swKind === "cross" ? " перекрёстный" : "";
        return `Выключатель ${keys}-кл.${kind} скрытой установки`;
      }
      if (type === "zigbee") return el && el.kind === "mains" ? "Кнопка Zigbee с питанием 220 В" : "Кнопка Zigbee на батарейке";
      if (type === "relay") return "Реле Zigbee управления освещением";
      if (type === "internet") return "Розетка компьютерная RJ45 скрытой установки";
      if (type === "tv") return "Розетка телевизионная скрытой установки";
      if (type === "warmfloor") return "Терморегулятор тёплого пола";
      if (type === "light") return ({ spot: "Светильник точечный", pendant: "Светильник подвесной", linear: "Светильник линейный", outdoor: "Светильник наружный", emergency: "Светильник аварийный" })[el && el.kind] || "Светильник потолочный";
      if (type === "fan") return "Вентилятор вытяжной";
      if (type === "bra") return "Светильник настенный (бра)";
      if (type === "track") return el && el.kind === "mag48" ? "Магнитный трек 48 В" : "Трековый светильник";
      if (type === "ac") return "Вывод для кондиционера";
      if (type === "valve") {
        const k2 = (el && el.kind) || "";
        return `Кран шаровой с электроприводом ${/^hw/.test(k2) ? "ГВС" : "ХВС"} ${/12$/.test(k2) ? "12 В" : "220 В"}`;
      }
      if (type === "leak") return el && el.kind === "radio" ? "Датчик протечки радио" : el && el.kind === "zigbee" ? "Датчик протечки Zigbee" : "Датчик протечки проводной";
      if (type === "radiorx") return "Радиоприёмник контроллера «Нептун»";
      if (type === "alarm") return ({ presence: "Извещатель охранный радарный (присутствие)", door: "Извещатель охранный магнитоконтактный", smoke: "Извещатель пожарный дымовой", heat: "Извещатель пожарный тепловой", co: "Датчик угарного газа", gas: "Сигнализатор горючего газа", vibration: "Извещатель охранный вибрационный" })[el && el.kind] || "Извещатель охранный ИК (движение)";
      if (type === "siren") return "Оповещатель звуковой (сирена)";
      if (type === "leakout") return null; // выход аварии — подключение, не изделие
      // выводы/распайки/стояки — не изделия, в спецификацию механизмов не идут
      // приборы (бойлер, котёл, конвектор…) — оборудование заказчика, не электроустановочное изделие
      if (G().DEVICES && G().DEVICES[type]) return null;
      if (type === "junction" || type === "output" || type === "output24" || type === "output3" || type === "riser") return null;
      return (TY[type] || {}).name || null;
    };
    (p.elements || []).forEach((e) => {
      if (e.type === "block") ((e.params && e.params.items) || []).forEach((t2) => { const n = nameOf(t2, null); if (n) addDev(n); });
      else { const n = nameOf(e.type, e); if (n) addDev(n); }
    });
    Object.keys(dev).sort().forEach((n) => push(T.secDevices, n, T.byDesign, "шт.", dev[n]));
    return out;
  }
  // листы спецификации: строки бьются по страницам, разделы печатаются курсивом
  const SPEC_ROWS_PER_PAGE = 22;
  function buildSpecPages(p) {
    const rows = specRows(p);
    if (!rows.length) return [];
    // ГРУППИРУЕМ по разделам в фиксированном порядке ГОСТ-спецификации: позиции приходят
    // из расчёта вперемешку (подрозетник, кабель, ГМЛ…), и без группировки один и тот же
    // раздел печатался бы дважды — поймано на первом же прогоне печати
    const ORDER = [T.secShields, T.secCables, T.secDevices, T.secMount];
    const flat = [];
    ORDER.forEach((sec) => {
      const part = rows.filter((r) => r.sec === sec);
      if (!part.length) return;
      if (flat.length) flat.push({ blank: true });
      flat.push({ head: sec });
      part.forEach((r) => flat.push(r));
    });
    const head = `<tr class="sp-h">${T.specCols.map((c2) => `<th>${c2}</th>`).join("")}</tr>
      <tr class="sp-n">${T.specCols.map((c2, i) => `<td>${i + 1}</td>`).join("")}</tr>`;
    const cell = (r) => r.blank ? `<tr>${"<td></td>".repeat(9)}</tr>`
      : r.head ? `<tr><td></td><td class="sp-sec">${esc(r.head)}</td>${"<td></td>".repeat(7)}</tr>`
        : `<tr><td></td><td class="sp-nm">${esc(r.name)}</td><td class="sp-c">${esc(r.mark)}</td><td></td><td></td>
             <td class="sp-c">${esc(r.unit)}</td><td class="sp-c">${r.qty}</td><td></td><td></td></tr>`;
    // заголовок раздела не должен оставаться ОДИН в конце листа (строки уехали на
    // следующий) — двигаем его на следующий лист, на его место пустая строка
    for (let i = SPEC_ROWS_PER_PAGE - 1; i < flat.length; i += SPEC_ROWS_PER_PAGE) {
      if (flat[i] && flat[i].head) flat.splice(i, 0, { blank: true });
    }
    const pages = [];
    for (let i = 0; i < flat.length; i += SPEC_ROWS_PER_PAGE) {
      const part = flat.slice(i, i + SPEC_ROWS_PER_PAGE);
      // добиваем пустыми строками, чтобы таблица на листе была одной высоты
      while (part.length < SPEC_ROWS_PER_PAGE) part.push({ blank: true });
      pages.push({
        title: T.specGost, noHead: true, contd: i > 0,
        body: `<table class="spec">${head}${part.map(cell).join("")}</table>`,
        side: i === 0 ? `<div class="spec-note">${T.specNote}</div>` : ""
      });
    }
    return pages;
  }

  // мини-значки ГОСТ 21.210 для легенды/спецификации листа
  const gi = (inner) => `<svg class="gsym" viewBox="-14 -15 28 28" width="18" height="18" fill="none" stroke="#111" stroke-width="1.7">${inner}</svg>`;
  const GOST_ICONS = {
    socket: gi(`<path d="M-8 3 A8 8 0 0 0 8 3"/><line x1="-8" y1="3" x2="8" y2="3"/><line x1="0" y1="-5" x2="0" y2="-11"/>`),
    tv: gi(`<path d="M-8 3 A8 8 0 0 0 8 3"/><line x1="-8" y1="3" x2="8" y2="3"/><line x1="0" y1="-5" x2="0" y2="-11"/><text x="0" y="-13" font-size="7" text-anchor="middle" fill="#111" stroke="none">TV</text>`),
    internet: gi(`<path d="M-8 3 A8 8 0 0 0 8 3"/><line x1="-8" y1="3" x2="8" y2="3"/><line x1="0" y1="-5" x2="0" y2="-11"/><text x="0" y="-13" font-size="7" text-anchor="middle" fill="#111" stroke="none">И</text>`),
    ac: gi(`<path d="M-8 3 A8 8 0 0 0 8 3"/><line x1="-8" y1="3" x2="8" y2="3"/><line x1="0" y1="-5" x2="0" y2="-11"/><text x="0" y="-13" font-size="7" text-anchor="middle" fill="#111" stroke="none">К</text>`),
    switch: gi(`<circle cx="0" cy="5" r="2.6" fill="#111"/><line x1="0" y1="5" x2="5" y2="-4"/><line x1="5" y1="-4" x2="8.5" y2="-2"/>`),
    light: gi(`<circle cx="0" cy="0" r="7"/><line x1="-5" y1="-5" x2="5" y2="5"/><line x1="-5" y1="5" x2="5" y2="-5"/>`),
    warmfloor: gi(`<rect x="-10" y="-8" width="20" height="16"/><path d="M-7 6 V-6 H-2 V6 H3 V-6 H8 V6" stroke-width="1.2"/>`),
    junction: gi(`<circle cx="0" cy="0" r="4.5" fill="#111"/>`)
  };
  const iconFor = (k, glyph, gost) => (gost && GOST_ICONS[k]) ? GOST_ICONS[k] : `<i class="g">${esc(glyph)}</i>`;

  // Временное переключение активного этажа на время сборки одного набора листов.
  // БЕЗ persist/commit — это чтение, а не правка проекта; finally возвращает как было
  // даже если рендер листа бросил исключение (иначе пользователь остался бы на чужом этаже).
  function withFloor(p, fid, fn) {
    if (!fid) return fn();
    const prev = p.activeFloorId;
    p.activeFloorId = fid;
    try { return fn(); } finally { p.activeFloorId = prev; }
  }
  /* Сколько листов даст каждый раздел — БЕЗ сборки единого SVG (чекбоксы в шторке 📄
     пересчитывают это на каждый клик). Числа считаются ТЕМИ ЖЕ функциями «что печатать»,
     что и сама сборка (usedPointTypes / usedTraceLayers / unfoldWalls / buildSpecPages),
     поэтому «— N листов» и реальный альбом не могут разойтись. Спецификация строит
     только строки таблицы (SVG там нет), а её данные приходят из мемоизированного
     EP.Plan.Calc.estimateItems — повторный вызов ничего не пересчитывает. */
  function hasControl(p) {
    return controlPage && secOn("plan") && (G().floorScoped(p).elements || []).some(e=>e.type === "switch");
  }
  function albumOutline(p) {
    p = pdfProject(p);
    const n = { title: 1, gen: 0, plan: 0, dims: 0, traces: 0, unfolds: 0, expl: 1, spec: 0, circuits: 0, loads: 0, cablelog: 0, scheme: 0 };
    floorsOf(p).forEach((f) => withFloor(p, f && f.id, () => {
      n.plan += hasControl(p) ? 2 : 1;
      n.dims += usedPointTypes(p).length;
      n.traces += usedTraceLayers(p).length;
      n.unfolds += Math.ceil(unfoldWalls(p).length / UNF_PER_PAGE);
    }));
    try { n.spec = buildSpecPages(p).length; } catch (e) { n.spec = 0; }
    // длинные таблицы режутся на листы теми же per*-функциями, что и сама сборка,
    // иначе счётчик «— N листов» в шторке 📄 разошёлся бы с реальным альбомом
    const nc = (p.circuits || []).length;
    const pgs = (rows, per) => (rows ? Math.max(1, Math.ceil(rows / per)) : 0);
    n.circuits = pgs(nc, perCircuits());
    n.loads = pgs(nc, perLoads());
    n.cablelog = pgs(nc, perCableLog());
    n.expl = explPageCount(p);
    n.legend = pdfLegend ? Math.max(1, Math.ceil(legendRows(p).length / perLegend())) : 0;
    n.scheme = (window.ShieldSchemeSVG && EP.Plan.Scheme && (p.circuits || []).length) ? schemePanels(p).reduce((sum,pn)=>sum+panelParts(p,pn).length,0) : 0;
    n.rooms = perRoom ? (p.rooms || []).filter(r => r.points?.length >= 3).length : 0;
    let total = n.legend + n.rooms;
    SECTIONS.forEach((s) => { if (s.id !== "gen" && secOn(s.id)) total += n[s.id] || 0; });
    // «Общие данные» считаем ПОСЛЕДНИМИ: их объём зависит от длины ведомости, т.е. от
    // всех остальных листов (тот же genSheetCount, что и в сборке — разойтись не могут)
    if (secOn("gen")) { n.gen = genSheetCount(total); total += n.gen; }
    return { n, total };
  }
  // МНОГОЭТАЖНЫЙ альбом: листы, зависящие от ГЕОМЕТРИИ, печатаются НА КАЖДЫЙ этаж;
  // одноэтажный проект — один проход с активным этажом как есть (null = не трогаем)
  const floorsOf = (p) => ((p.floors || []).length > 1 ? (p.floors || []).slice() : [null]);

  function sheetHtml(p, singlePlan = false) {
    p = pdfProject(p);
    // Быстрый лист не меняет ни профиль, ни сохранённый набор разделов альбома.
    const include = singlePlan ? id => id === "plan" : secOn;
    const floors = singlePlan ? [(p.floors || []).find(f => f.id === p.activeFloorId) || p.floors?.[0] || null] : floorsOf(p);
    // ---- альбом: собираем ЛИСТЫ по порядку, потом нумеруем (штамп каждого листа знает
    // свой номер и общее число — «Лист N / Листов M», как в проектной документации) ----
    const pages = [];
    // Листы, зависящие от ГЕОМЕТРИИ (общий план, по типам точек, по слоям трасс,
    // развёртки), печатаются НА КАЖДЫЙ этаж — buildSvg/unfoldSvg берут активный этаж
    // через G.floorScoped, поэтому просто прогоняем их по очереди с временно
    // переключённым p.activeFloorId (withFloor, БЕЗ persist — вид пользователя не
    // меняется). Листы, общие для всего проекта (спецификация, линии и щит,
    // однолинейка), печатаются ОДИН раз: смета/линии/схема в модуле и так одни на проект.
    // Каждый раздел гейтится secOn() — набор выбирается чекбоксами в шторке 📄.
    floors.forEach((f) => withFloor(p, f && f.id, () => {
      const suf = f ? " · " + f.name : "";
      if (include("plan")) pages.push({ title: T.genplan + suf, body: `<div class="plan">${buildSvg(p)}</div>`, scale: lastPlanScale });
      if (!singlePlan && hasControl(p)) {
        const floor = G().floorScoped(p);
        const ids = new Set();
        for (const e of floor.elements) if (e.type === "switch") {
          ids.add(e.id); G().allTargetIds(e).forEach(id => ids.add(id));
        }
        const sub = {...floor, elements:floor.elements.filter(e=>ids.has(e.id)), routes:[],panels:[]};
        const svg = withLayers(sub, [...new Set(["labels","light",...sub.elements.map(e=>e.layer)])],
          () => buildSvg(sub,{control:true,noLod:true,noWallLabels:true}));
        pages.push({title:"Управление светом · В — выключатель, К — клавиша" + suf, body:`<div class="plan">${svg}</div>`,scale:lastPlanScale});
      }
      if (!singlePlan && perRoom) {
        const floor = G().floorScoped(p);
        for (const room of floor.rooms || []) if (room.points?.length >= 3) {
          const svg = buildSvg(roomCopy(floor, room));
          pages.push({ title: "Монтажный план · " + room.name + suf, body: `<div class="plan">${svg}</div>`, scale: lastPlanScale });
        }
      }
      if (include("dims")) buildTypePages(p).forEach((pg) => pages.push(Object.assign({}, pg, { title: pg.title + suf })));
      if (include("traces")) buildLayerPages(p).forEach((pg) => pages.push(Object.assign({}, pg, { title: pg.title + suf })));
      if (include("unfolds")) buildUnfolds(p).forEach((pg) => pages.push(Object.assign({}, pg, { title: pg.title + suf })));
    }));
    // три колонки листа независимы, но высота его задаётся САМОЙ ДЛИННОЙ из них —
    // поэтому разбиваем по ней (на доме с двумя десятками помещений экспликация
    // иначе уходила бы на основную надпись)
    if (include("expl")) buildExplPages(p).forEach((pg) => pages.push(pg));
    if (!singlePlan && pdfLegend) buildLegendPages(p).forEach((pg) => pages.push(pg));
    if (include("circuits")) buildCircuits(p).forEach((pg) => pages.push(pg));
    if (include("loads")) buildLoads(p).forEach((pg) => pages.push(pg));
    if (include("cablelog")) buildCableLog(p).forEach((pg) => pages.push(pg));
    if (include("scheme")) buildScheme(p).forEach((pg) => pages.push(pg));
    if (include("spec")) buildSpecPages(p).forEach((pg) => pages.push(pg));
    // без титульного листа нумерация начинается с первого содержательного листа —
    // «Лист N / Листов M» в штампе обязан сходиться с реальным числом листов альбома
    const tp = include("title");
    // «Общие данные» идут ВТОРЫМ листом и перечисляют в ведомости ВЕСЬ комплект,
    // включая себя — поэтому их количество считаем до сборки (genSheetCount сходится
    // к n, при котором ceil((остальные + n) / строк_на_лист) === n)
    const base = pages.length + (tp ? 1 : 0);
    const genN = include("gen") ? genSheetCount(base) : 0;
    const of = base + genN;
    const titles = [];
    if (tp) titles.push({ title: T.titleSheet });
    for (let i = 0; i < genN; i++) titles.push({ title: T.gen });
    pages.forEach((pg) => titles.push({ title: pg.title, scale: pg.scale }));
    const all = (genN ? buildGeneralData(p, titles) : []).concat(pages);
    const sheets = (tp ? buildTitlePage(p, pages, of) : "")
      + all.map((pg, i) => sheetWrap(p, pg, i + 1 + (tp ? 1 : 0), of)).join("");
    return `<!doctype html><html lang="ru"><head><meta charset="utf-8"><title>${esc(p.name)} — ${T.sheet}</title><style>
      /* ---- лист альбома: A4 landscape, поля по ГОСТ 2.301 (20мм слева под подшивку,
         5мм остальные), рамка, штамп внизу справа. margin:0 у @page — поля рисуем сами,
         иначе браузерные поля складывались бы с нашими и рамка «плыла» от принтера ---- */
      ${mono ? ".sheet { filter: grayscale(1); }" : ""}
      @font-face { font-family: EPPlanPrint; src: url("/assets/js/vendor/pdf/DejaVuSans.ttf"); }
      @page { size: ${pdfFormat} landscape; margin: 0; }
      * { box-sizing: border-box; margin: 0; }
      /* ГОСТ-шрифт: узкий наклонный (тип А). Настоящего ГОСТ-шрифта в системе нет —
         ближайшее из гарантированно доступного это Arial Narrow курсивом, как и
         выглядит присланный пользователем проект. */
      body { font: italic 10.5px/1.25 "Arial Narrow", "Roboto Condensed", "Noto Sans Display", "Liberation Sans Narrow", Arial, sans-serif; color: #000; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
      /* --areaH — РЕАЛЬНАЯ высота поля чертежа на листе (лист − поля − заголовок −
         основная надпись). По ней ограничиваются развёртки и однолинейка: раньше у них
         стояли максимумы от высоты ЛИСТА, и на A4 карточка развёртки и схема налезали
         на штамп (замер: до 41 и 77 мм захода) */
      .sheet { --areaH: ${planArea().h}mm; position: relative; width: ${pg().w}mm; height: ${pg().h}mm; padding: 5mm 5mm 5mm 20mm; overflow: hidden; break-after: page; page-break-after: always; }
      /* графы подшивки (ГОСТ 2.104, графы 19-23) — в левом поле, текст на 90° */
      .bind { position: absolute; left: 5mm; bottom: 5mm; width: 15mm; display: flex; flex-direction: column; }
      .bind-b { height: 25mm; border: .25mm solid #000; border-right: 0; display: flex; align-items: center; justify-content: center; }
      .bind-b.bind-t { height: 35mm; }
      .bind-b span { writing-mode: vertical-rl; transform: rotate(180deg); font-size: 8px; white-space: nowrap; }
      .fmt { position: absolute; right: 5mm; bottom: 1mm; font-size: 8px; }
      .sheet:last-child { break-after: auto; page-break-after: auto; }
      .fr { position: relative; width: 100%; height: 100%; border: 0.7mm solid #000; padding: 3mm; display: flex; flex-direction: column; }
      .fr > h2 { font-size: 12px; font-weight: 700; text-transform: uppercase; letter-spacing: .03em; padding-bottom: 1mm; border-bottom: .3mm solid #000; margin-bottom: 2mm; }
      /* содержимое НИКОГДА не залезает под штамп (он position:absolute) */
      /* содержимое НИКОГДА не залезает под штамп: полная надпись 55мм, сокращённая 11мм */
      .body { flex: 1 1 auto; min-height: 0; padding-bottom: ${STAMP_RESERVE_MM}mm; }
      .body-c { padding-bottom: ${STAMP_CONT_RESERVE_MM}mm; }
      .plan { height: 100%; display: flex; align-items: center; justify-content: center; }
      .plan svg { display: block; max-width: 100%; max-height: 100%; }
      .cols { display: flex; gap: 4mm; align-items: flex-start; }
      .cols > div { flex: 1; }
      h3 { font-size: 10.5px; font-weight: 700; margin: 0 0 1.5mm; }
      table { width: 100%; border-collapse: collapse; }
      td, th { border: .25mm solid #000; padding: .8mm 1.5mm; text-align: left; font-size: 9.5px; }
      thead th, .tb th { background: #ececec; font-weight: 700; }
      .note { font-size: 10px; margin-bottom: 2mm; }
      .legend div { display: flex; align-items: center; gap: 2mm; padding: .4mm 0; font-size: 9.5px; }
      .g { font-style: normal; display: inline-flex; width: 4.5mm; height: 4.5mm; border-radius: 50%; border: .25mm solid #000; align-items: center; justify-content: center; font-size: 7.5px; font-weight: 700; flex: none; }
      /* ---- основная надпись по ГОСТ 21.101 (форма 3 — первый лист, форма 6 — далее) ---- */
      .stamp { position: absolute; right: 0; bottom: 0; width: 185mm; border-collapse: collapse; table-layout: fixed; }
      .stamp td { border: .25mm solid #000; padding: 0 .7mm; height: ${STAMP_ROW_MM}mm; font-size: 7px; vertical-align: middle; overflow: hidden; line-height: 1.1; }
      .stamp .s-c { text-align: center; }
      .stamp .s-l { text-align: left; }
      .stamp .s-code { font-size: 9px; }
      .stamp .s-obj { font-size: 7.5px; line-height: 1.12; padding: .4mm 1.6mm; }
      .stamp .s-sec, .stamp .s-title { font-size: 8px; line-height: 1.12; padding: .4mm 1.2mm; }
      .stamp .s-h { font-size: 6.5px; }
      .stamp .s-org { font-size: 9.5px; letter-spacing: .05em; }
      .stamp-c { width: 185mm; }
      /* ---- спецификация оборудования (ГОСТ 21.110, форма 1) ---- */
      .spec { width: 100%; border-collapse: collapse; table-layout: fixed; }
      .spec th, .spec td { border: .25mm solid #000; height: 5.6mm; padding: 0 1mm; font-size: 8.5px; font-weight: 400; vertical-align: middle; overflow: hidden; }
      .spec .sp-h th { text-align: center; height: 12mm; font-size: 8px; line-height: 1.15; padding: .5mm; }
      .spec .sp-n td { text-align: center; font-size: 8px; height: 4.4mm; }
      .spec col { }
      .spec th:nth-child(1), .spec td:nth-child(1) { width: 12mm; }
      .spec th:nth-child(3), .spec td:nth-child(3) { width: 40mm; }
      .spec th:nth-child(4), .spec td:nth-child(4) { width: 25mm; }
      .spec th:nth-child(5), .spec td:nth-child(5) { width: 25mm; }
      .spec th:nth-child(6), .spec td:nth-child(6) { width: 18mm; }
      .spec th:nth-child(7), .spec td:nth-child(7) { width: 15mm; }
      .spec th:nth-child(8), .spec td:nth-child(8) { width: 20mm; }
      .spec th:nth-child(9), .spec td:nth-child(9) { width: 24mm; }
      .spec .sp-c { text-align: center; }
      .spec .sp-sec { text-align: center; }
      .spec .sp-nm { padding-left: 3mm; }
      .spec-note { position: absolute; left: 0; bottom: 2mm; width: calc(100% - 188mm); font-size: 8.5px; line-height: 1.3; }
      /* ---- титульный лист ---- */
      /* ---- Общие данные (ГОСТ Р 21.101): слева ведомость рабочих чертежей,
             справа ведомость ссылочных документов и общие указания ---- */
      .gd { display: flex; gap: 4mm; align-items: flex-start; height: 100%; }
      .gd-l { flex: 0 0 96mm; }
      .gd-r { flex: 1 1 auto; min-width: 0; }
      .gd-ved th, .gd-ved td { height: 4.2mm; padding: 0 1mm; font-size: 8px; }
      .gd-ved th:first-child, .gd-ved td:first-child { width: 12mm; text-align: center; }
      .gd-ved th:last-child, .gd-ved td:last-child { width: 14mm; text-align: center; }
      .gd-refs { margin-bottom: 3mm; }
      .gd-refs .gd-ref { width: 34mm; white-space: nowrap; }
      .gd-notes h3 { font-size: 10px; text-transform: uppercase; letter-spacing: .04em; margin-bottom: 1.5mm; }
      .gd-notes ol { margin: 0; padding-left: 5mm; }
      .gd-notes li { font-size: 8.5px; line-height: 1.25; margin-bottom: .8mm; }
      .tb-s th, .tb-s td { font-size: 8px; padding: .6mm 1mm; }
      .tb-sum td { font-weight: 700; }
      .note-s { font-size: 8px; line-height: 1.25; margin-top: 2mm; }
      .tp { display: flex; flex-direction: column; height: 100%; padding-bottom: 58mm; }
      .tp-code { font-size: 12px; margin-top: 3mm; letter-spacing: .04em; }
      .tp-one { max-width: 150mm; margin: 0 auto; }
      .tp-top { text-align: center; padding: 6mm 0 8mm; }
      .tp-stage { font-size: 10px; letter-spacing: .18em; text-transform: uppercase; color: #444; margin-bottom: 3mm; }
      .tp-top h1 { font-size: 22px; font-weight: 700; letter-spacing: .01em; }
      .tp-sub { font-size: 12px; color: #333; margin-top: 2mm; text-transform: uppercase; letter-spacing: .08em; }
      .tp-cols { display: flex; gap: 6mm; align-items: flex-start; }
      .tp-info { flex: 0 0 105mm; }
      .tp-info th { width: 32mm; white-space: nowrap; }
      /* сцена SVG — печатные цвета */
      .gsym { flex: none; vertical-align: middle; }
      .legend .gsym { margin-right: 0; }
      .ep-plan-wallfill { fill: #d8dee7; stroke: none; }
      .ep-plan-wallfill.mat-brick { fill: #ecd6c2; }
      .ep-plan-wallfill.mat-block { fill: #e2e9d6; }
      .ep-plan-wallfill.mat-panel { fill: #dcd8e8; }
      .ep-plan-wallfill.mat-wood { fill: #ead9c0; }
      .ep-plan-wallfill.mat-gkl, .ep-plan-wallfill.mat-pgp, .ep-plan-wallfill.mat-soft { fill: #eef1f5; }
      .ep-plan-walledge { stroke: #111; }
      .ep-plan-hatchln { stroke: #64748b; stroke-width: .8; }
      .ep-plan-gost { stroke: #111; }
      .ep-plan-gosttxt { fill: #111; }
      .ep-plan-cat .ep-plan-catbg { fill: #fff; }
      .ep-plan-panelbolt { stroke: #111; }
      .ep-plan-cattxt { font-family: Arial, sans-serif; font-weight: 700; }
      .ep-plan-cattag { font-family: Arial, sans-serif; font-weight: 700; paint-order: stroke; stroke: #fff !important; stroke-width: 2.5px; }
      .ep-plan-panelhalf { fill: #1d4ed8; }
      .ep-plan-roomhandle, .ep-plan-beamhandle { display: none; }
      .ep-plan-wallband { stroke: #111; fill: none; }
      .ep-plan-wallband.mat-brick { stroke: #b45309; }
      .ep-plan-wallband.mat-panel { stroke: #555; stroke-dasharray: 40 10; }
      .ep-plan-wallband.mat-soft { stroke: #777; stroke-dasharray: 16 9; }
      .ep-plan-wallband.is-lintel-band { opacity: .7; }
      .ep-plan-wallcorner { fill: #111; }
      .ep-plan-wallcorner.mat-brick { fill: #b45309; }
      .ep-plan-wallcorner.mat-panel, .ep-plan-wallcorner.mat-soft { fill: #555; }
      .ep-plan-junction { fill: #1d4ed8; stroke: #111; }
      .ep-plan-room { fill: rgba(37, 99, 235, .05); }
      .ep-plan-dim { fill: #444; font-family: system-ui; } .ep-plan-name { fill: #111; font-family: system-ui; font-weight: 600; }
      .ep-plan-chain, .ep-plan-chaintext { stroke: #dc2626; fill: #dc2626; font-family: system-ui; }
      .ep-plan-chaintext { stroke: none; }
      .ep-plan-doorarc { stroke: #444; } .ep-plan-doorleaf { stroke: #111; } .ep-plan-window { stroke: #111; }
      .ep-plan-elglyph { fill: #fff; font-family: system-ui; font-weight: 700; }
      .ep-plan-el circle, .ep-plan-blockrect { stroke: #111; } .ep-plan-panel rect { fill: #1d4ed8; stroke: #111; }
      .ep-plan-route { opacity: .75; fill: none; } .ep-plan-cross { stroke: #b45309; fill: none; }
      .ep-plan-warnring, .ep-plan-eldone { display: none; }
      /* многосегментные линии-связи БЕЗ fill:none — SVG по умолчанию заливает область
         между последней и первой точкой пути чёрным (даже без явного "Z" замыкания),
         на изогнутых трассах это давало жирные тёмные треугольники в PDF (репорт
         пользователя, скриншот) — в живом плане это НЕ видно, там fill:none уже есть
         в plan.css, а этот <style> — отдельный, только для печати. */
      .ep-plan-swlink, .ep-plan-swchain { fill: none; }
      /* ГЛУШИМ ВЕСЬ КЛАСС бага разом, а не по одному классу: НИ ОДНА polyline в сцене
         плана (трассы, магистрали, черновик комнаты) заливки не требует, а SVG по
         умолчанию заливает её чёрным — новый вид линии, добавленный когда-нибудь позже,
         больше не сможет молча дать чёрные пятна в PDF. */
      polyline { fill: none; }
      /* мебель/техника на печати — тонким контуром, техника с подписью нагрузки */
      .ep-plan-furnrect { fill: none; stroke: #666; stroke-dasharray: 6 4; }
      .ep-plan-furn.is-appl .ep-plan-furnrect { stroke: #333; stroke-dasharray: none; }
      .ep-plan-furntext { fill: #333; font-family: system-ui; }
      .ep-plan-furnload { fill: #111; font-family: system-ui; }
      .ep-plan-furnlink { stroke: #666; stroke-dasharray: 4 3; fill: none; }
      .ep-plan-tail { fill: none; }
      .ep-plan-tailtxt { fill: #111; font-family: system-ui; }
      /* Магистрали (⇉, p.guides) — ЧЕРТЁЖНЫЙ АИД РЕДАКТОРА (приоритетное направление
         для автотрассировки), не монтажная информация: на печатном листе они не нужны
         (кабель показан самими трассами), а как polyline без fill:none давали ровно те
         чёрные пятна из репорта пользователя. */
      .ep-plan-guide, .ep-plan-guidedraft, .ep-plan-guidept { display: none; }
      /* заметки/выноски — их ради монтажников и пишут, на листе они ОБЯЗАНЫ быть;
         на белой бумаге тёмно-янтарным, без тёмной обводки живого плана */
      /* свои размеры — часть чертежа, печатаются наравне с автоматической цепочкой */
      .ep-plan-udimline { stroke: #0f172a; fill: none; }
      .ep-plan-udimext { stroke: #0f172a; stroke-dasharray: 4 3; opacity: .6; fill: none; }
      .ep-plan-udimtext { fill: #0f172a; font-family: Arial, sans-serif; font-weight: 700; stroke: none; }
      .ep-plan-udimgrip { display: none; }   /* ручка тяги — только на экране */
      .ep-plan-notetext { fill: #92400e; font-family: Arial, sans-serif; font-weight: 700; stroke: none; }
      .ep-plan-noteline { stroke: #92400e; stroke-dasharray: 6 4; fill: none; }
      .ep-plan-notetip { fill: #92400e; stroke: none; }
      /* связи выключатель→свет в печати — пунктиром и бледнее: это ЛОГИЧЕСКАЯ связь,
         а не кабель; сплошными яркими линиями (dash задан только в plan.css, которого
         у печатного <style> нет) они читались как посторонние диагонали через комнаты. */
      .ep-plan-swlink, .ep-plan-swchain { stroke-dasharray: 7 5; opacity: .45; }
      /* развёртки стен */
      .unfgrid { display: grid; grid-template-columns: 1fr 1fr; gap: 4mm; height: 100%; min-height: 0; }
      .unfcard { border: .25mm solid #000; padding: 1.5mm 2mm; break-inside: avoid; display: flex; flex-direction: column; min-height: 0; max-height: var(--areaH); overflow: hidden; }
      .unfcard h4 { font-size: 9px; font-weight: 700; margin-bottom: 1mm; }
      .unf { width: 100%; flex: 1 1 auto; min-height: 0; max-height: calc(var(--areaH) - 32mm); }
      /* информационная панель карточки развёртки: помещение/стена + ключ-схема с направлением взгляда */
      .unfinfo { display: flex; gap: 2mm; align-items: flex-start; border-bottom: .2mm solid #000; padding-bottom: 1mm; margin-bottom: 1mm; }
      .unfinfot { width: auto; flex: 1 1 auto; border-collapse: collapse; }
      .unfinfot th, .unfinfot td { border: none; padding: 0 2mm 0 0; font-size: 8px; line-height: 1.25; text-align: left; }
      .unfinfot th { font-weight: 400; color: #444; white-space: nowrap; width: 1%; }
      .unfkeyw { flex: none; width: 28mm; }
      .unfkey { width: 28mm; height: 20mm; border: .2mm solid #000; }
      .unfkey .ukroom { fill: #f2f2f2; stroke: #999; stroke-width: 2; }
      .unfkey .ukwall { stroke: #000; stroke-width: 11; }
      .unfkey .ukarr { stroke: #000; stroke-width: 3; }
      .unfkey .ukarrh { fill: #000; }
      .unfkeyc { font-size: 7px; color: #444; text-align: center; line-height: 1.15; }
      /* листы «Размеры и высоты» по типам точек */
      .tpnote { font-size: 8px; color: #222; margin-bottom: 1mm; }
      .tpplan { height: calc(100% - 5mm); }
      .ep-plan-freedim { stroke: #000; stroke-dasharray: 10 5; }
      .ep-plan-freedimt { fill: #000; font-family: Arial, sans-serif; }
      .unfwall { fill: #f1f5f9; stroke: #94a3b8; stroke-width: 1; }
      .unffloor { stroke: #111; stroke-width: 2; }
      .unfopen { fill: rgba(56,189,248,.12); stroke: #0891b2; stroke-width: 1; }
      .unfopen.is-win { fill: rgba(56,189,248,.2); }
      .unfopent { fill: #0e7490; font-family: system-ui; font-weight: 700; }
      .unfdim { stroke: #0891b2; stroke-width: 1; }
      .unfdimh { stroke: #38bdf8; stroke-width: .8; }
      .unfdimt { fill: #0e7490; font-family: system-ui; }
      .unfshape { stroke: #111; stroke-width: 1; }
      .unfpanel { fill: #e2e8f0; stroke: #111; }
      .unfpanelt { fill: #111; font-weight: 700; font-family: system-ui; }
      .unfglyph { fill: #fff; font-weight: 700; font-family: system-ui; }
      .unfqf { font-weight: 700; font-family: system-ui; }
      /* однолинейка + линии */
      .schemebox { border: .25mm solid #000; padding: 2mm; overflow: hidden; height: 100%; min-height: 0; max-height: var(--areaH); display: flex; align-items: center; justify-content: center; }
      .schemebox svg { max-width: 100%; height: auto; max-height: calc(var(--areaH) - 6mm); }
      .cd { display: inline-block; width: 10px; height: 10px; border-radius: 50%; margin-right: 5px; vertical-align: middle; }
    </style></head><body>${sheets}</body></html>`;
  }

  function print() {
    const p = core().project;
    if (!p || !(p.rooms || []).length) { rooms().toast("Нарисуй план — потом лист."); return; }
    if (!sections().size) { if (!pdfLegend && !perRoom) { rooms().toast("Выбери хотя бы один раздел для печати."); return; } }
    // window.open() ОБЯЗАН остаться синхронным, прямо в обработчике клика — иначе
    // блокировщик всплывающих окон режет его (popup разрешён только внутри стека
    // вызовов пользовательского жеста, не из setTimeout).
    if (!canOutput(p)) return;
    const w = window.open("", "_blank");
    if (!w) { rooms().toast("Разреши всплывающие окна для печати."); return; }
    rooms().toast("Строим PDF…");
    // sheetHtml(p) синхронно пересобирает офскрин-SVG НЕСКОЛЬКО раз подряд (общий
    // план + страница на каждый слой трасс + каждая развёртка стены) — на большом
    // многоэтажном проекте это заметная пауза, во время которой интерфейс молча
    // «подвисает» без единой обратной связи. setTimeout(…, 30) отдаёт браузеру
    // один кадр на отрисовку тоста ПЕРЕД тяжёлой синхронной сборкой.
    setTimeout(() => {
      w.document.write(sheetHtml(p));
      w.document.close();
      setTimeout(() => { try { w.focus(); w.print(); } catch (e) {} }, 400);
    }, 30);
  }

  // первая попавшаяся стена с точками — образец для живого превью масштаба
  // (просьба пользователя: ползунок с превью ПЕРЕД печатью PDF)
  function firstUnfoldSample(p) {
    const u = unfoldWalls(p)[0];
    return u ? unfoldSvg(u.p, u.room, u.w, u.els) : null;
  }
  function pdfScalePreview(p) {
    p = pdfProject(p);
    const room = previewRoom && p.rooms.find(r=>r.id===previewRoom);
    const plan = room && perRoom ? withFloor(p,room.floorId || p.floors?.[0]?.id,() =>
      buildSvg(roomCopy(G().floorScoped(p),room))) : buildSvg(p);
    const minPt = Number((plan.match(/data-min-text-pt="([\d.]+)"/) || [])[1]);
    const warning = minPt && minPt < 7 ? `<div class="ep-plan-modehint" role="status">Мелкие выноски: от ${minPt.toFixed(1)} пт на бумаге. Увеличь текст или выбери A3–A0. Для деталей можно оставить отдельные разделы альбома.</div>` : "";
    const card = plan.replace("<svg ", `<svg style="width:${100 * previewZoom}%;max-width:none;height:auto;touch-action:${previewEdit ? "none" : "auto"};user-select:none" `) + (firstUnfoldSample(p) || "");
    return card ? `${warning}<div class="ep-plan-pdfpreview" style="max-height:420px;overflow:auto;filter:${mono ? "grayscale(1)" : "none"}">${card}</div>` : `<div class="ep-plan-modehint">Нет точек на стенах для превью — масштаб применится к плану и развёрткам.</div>`;
  }
  // строка раздела в шторке 📄: чекбокс + сколько листов он даст (0 листов — раздел
  // остаётся в списке, но помечен «нет данных», чтобы было видно, ПОЧЕМУ его нет в альбоме)
  function secRowHtml(s, cnt) {
    const on = secOn(s.id);
    const lbl = cnt > 0 ? `${cnt} ${cnt === 1 ? "лист" : (cnt < 5 ? "листа" : "листов")}` : "нет данных";
    return `<button type="button" class="ep-plan-secrow ep-clickable ${on ? "on" : ""} ${cnt ? "" : "is-empty"}" data-pxp-sec="${s.id}">
      <i>${on ? "✓" : ""}</i><span>${s.name}</span><b>${lbl}</b></button>`;
  }
  function albumControls(p, out) {
    const toggles = { qf: "QF", height: "Высоты", names: "Названия комнат", dims: "Размеры", numbers: "Номера точек", links: "Клавиши и проходные", cables: "Марки кабелей" };
    const checked = v => v ? "checked" : "";
    return `<div class="ep-plan-srow"><label>Профиль <select data-album-profile><option value="">Свои настройки</option>${Object.entries(profiles).map(([id, v]) => `<option value="${id}" ${profile === id ? "selected" : ""}>${v[0]}</option>`).join("")}</select></label></div>
      <div class="ep-plan-srow"><label><input type="checkbox" data-album-rooms ${checked(perRoom)}> Монтажный лист каждой комнаты без трасс (${(p.rooms || []).filter(r => r.points?.length >= 3).length})</label></div>
      <div class="ep-plan-srow" style="flex-wrap:wrap;gap:12px">${Object.entries(toggles).map(([k, name]) => `<label><input type="checkbox" data-album-flag="${k}" ${checked(flags[k] ?? (p.layers || []).find(l => l.id === k)?.visible !== false)}> ${name}</label>`).join("")}</div>
      <details><summary>Состав плана и толщина линий</summary>
      <label><input type="checkbox" data-pdf-opt="all" ${checked(allLayers)}> Включить скрытые слои точек</label><br>
      <label><input type="checkbox" data-pdf-opt="compact" ${checked(compact)}> Обзор без трасс, высот и размеров</label><br>
      <label><input type="checkbox" data-pdf-opt="control" ${checked(controlPage)}> Добавить к общему плану лист управления светом</label><br>
      <label><input type="checkbox" data-pdf-opt="outside" ${checked(outsideDims)}> Вынести размерные цепочки дальше от стен</label><br>
      <label>Толщина линий <select data-pdf-stroke>${[70,85,100,125,150].map(n=>`<option value="${n}" ${strokeScale===n/100?"selected":""}>${n}%</option>`).join("")}</select></label></details>
      ${printWarnings(p).map(t=>`<div role="status" class="ep-plan-modehint ep-plan-warnhint">${esc(t)}</div>`).join("")}
      <div class="ep-plan-srow"><label><input type="checkbox" data-album-mono ${checked(mono)}> Чёрно-белая печать</label></div>
      <details><summary>Штамп и логотип</summary><label>Организация <input maxlength="55" data-album-org value="${esc(stampOrg)}" placeholder="${esc(p.org || "Из проекта")}"></label>
      <label style="display:block">Логотип PNG или JPEG <input type="file" accept="image/png,image/jpeg" data-album-logo style="max-width:100%"></label>
      ${logo ? '<button type="button" class="ep-plan-mini" data-album-clear>Убрать логотип</button>' : ""}<div data-logo-status role="status"></div></details>
      <div class="ep-plan-srow" style="flex-wrap:wrap"><button type="button" class="ep-plan-tbtn ep-clickable" data-album-auto>Подобрать масштаб и лист</button>
      <button type="button" class="ep-plan-tbtn ep-clickable" data-album-view ${out.total ? "" : "disabled"}>Просмотр альбома · ${out.total} л.</button></div>`;
  }
  function autoPaper(p) {
    pdfFit = true;
    const doc = new DOMParser().parseFromString(sheetHtml(JSON.parse(JSON.stringify(p))),"text/html");
    const area = planArea(), current = pdfFormat;
    const plans = [...doc.querySelectorAll("svg[data-min-text-pt]")].map(svg => ({
      pt:Number(svg.getAttribute("data-min-text-pt")),
      vb:svg.getAttribute("viewBox").trim().split(/\s+/).map(Number)
    })).filter(e => e.pt && e.vb[2] && e.vb[3]);
    const fit = (a,v) => Math.min(a.w/v[2],a.h/v[3]);
    if (plans.length) for (const f of Object.keys(PAGE)) {
      pdfFormat = f;
      if (plans.every(e=>e.pt*fit(planArea(),e.vb)/fit(area,e.vb) >= 7)) break;
    }
    else pdfFormat = current;
    sheetPdfScale();
  }
  function showAlbum(p) {
    const doc = new DOMParser().parseFromString(sheetHtml(JSON.parse(JSON.stringify(p))), "text/html");
    const pages = Array.from(doc.querySelectorAll(".sheet"));
    if (!pages.length) return rooms().toast("Нет листов для просмотра.");
    const dlg = document.createElement("dialog");
    dlg.style.cssText = "width:100vw;height:100dvh;max-width:none;max-height:none;margin:0;padding:8px;border:0;background:#202733;color:white;box-sizing:border-box";
    dlg.innerHTML = '<div style="display:flex;gap:8px;align-items:center;justify-content:center;height:48px"><button aria-label="Предыдущий лист">◀</button><span aria-live="polite"></span><button aria-label="Следующий лист">▶</button><button>Закрыть</button></div><iframe title="Печатный лист" style="border:0;width:100%;height:calc(100% - 52px)"></iframe>';
    document.body.appendChild(dlg); dlg.showModal();
    const [prev, next, close] = dlg.querySelectorAll("button"), frame = dlg.querySelector("iframe");
    const nav = document.createElement("select"), zoom = document.createElement("button");
    nav.style.cssText = "min-width:0;max-width:38vw";
    nav.setAttribute("aria-label","Перейти к листу");
    pages.forEach((pg,i) => {
      const o = document.createElement("option"), pt = Number(pg.querySelector("[data-min-text-pt]")?.getAttribute("data-min-text-pt"));
      o.textContent = (pt && pt < 7 ? "⚠ " + pt + " пт · " : "") + (i+1) + " " + (pg.querySelector("h2")?.textContent || "Титул");
      nav.appendChild(o);
    });
    let i = 0, factor = 1;
    zoom.textContent = "1×"; zoom.setAttribute("aria-label","Приближение листа");
    nav.onchange = () => { i = nav.selectedIndex; draw(); };
    zoom.onclick = () => { factor = factor === 4 ? 1 : factor * 2; zoom.textContent = factor + "×"; draw(); };
    close.before(nav,zoom);
    function draw() {
      nav.selectedIndex = i;
      prev.disabled = i === 0; next.disabled = i === pages.length - 1;
      dlg.querySelector("span").textContent = (i + 1) + " / " + pages.length;
      const z = factor * Math.min(frame.clientWidth / pg().w, frame.clientHeight / pg().h) * 25.4 / 96;
      frame.srcdoc = "<!doctype html><head>" + doc.head.innerHTML + "</head><body style='background:#202733'><div style='zoom:" + z + ";background:white;width:" + pg().w + "mm'>" + pages[i].outerHTML + "</div></body>";
    }
    prev.onclick = () => { if (i) { i--; draw(); } };
    next.onclick = () => { if (i + 1 < pages.length) { i++; draw(); } };
    close.onclick = () => dlg.close();
    dlg.addEventListener("keydown", e => { if (e.key === "ArrowRight") next.click(); if (e.key === "ArrowLeft") prev.click(); });
    window.addEventListener("resize", draw);
    dlg.onclose = () => { window.removeEventListener("resize", draw); dlg.remove(); };
    draw();
  }
  document.addEventListener("change", async e => {
    const t = e.target, p = core().project;
    if (!p || !t.matches) return;
    if (t.matches("[data-album-profile]")) {
      if (t.value) chooseProfile(t.value);
      else {
        compact = controlPage = false; profile = ""; pdfSections = null; perRoom = false; pdfLegend = true;
        Object.assign(flags, { qf: true, height: true, names: true, dims: null, numbers: false, links: false, cables: false });
      }
    }
    else if (t.matches("[data-pdf-opt]")) {
      if (t.dataset.pdfOpt === "compact") compact = t.checked;
      if (t.dataset.pdfOpt === "all") allLayers = t.checked;
      if (t.dataset.pdfOpt === "outside") outsideDims = t.checked;
      if (t.dataset.pdfOpt === "control") controlPage = t.checked;
    }
    else if (t.matches("[data-pdf-stroke]")) strokeScale = Number(t.value)/100;
    else if (t.matches("[data-preview-room]")) {
      previewRoom = t.value;
      document.getElementById("ep-plan-pdfpreview-box").innerHTML = pdfScalePreview(p);
      return;
    }
    else if (t.matches("[data-album-rooms]")) { perRoom = t.checked; previewRoom = ""; }
    else if (t.matches("[data-album-mono]")) mono = t.checked;
    else if (t.matches("[data-album-flag]")) flags[t.dataset.albumFlag] = t.checked;
    else if (t.matches("[data-album-logo]")) {
      const file = t.files[0]; if (!file) return;
      const status = t.parentElement.parentElement.querySelector("[data-logo-status]");
      try {
        if (!["image/png", "image/jpeg"].includes(file.type) || file.size > 5000000) throw Error();
        const pic = await createImageBitmap(file), canvas = document.createElement("canvas");
        const k = Math.min(1, 320 / pic.width, 140 / pic.height);
        canvas.width = Math.max(1, Math.round(pic.width * k)); canvas.height = Math.max(1, Math.round(pic.height * k));
        canvas.getContext("2d").drawImage(pic, 0, 0, canvas.width, canvas.height); pic.close();
        if (core().project !== p) return;
        logo = canvas.toDataURL();
      } catch (_) { status.textContent = "Выбери PNG или JPEG до 5 МБ."; return; }
    } else return;
    sheetPdfScale();
  });
  document.addEventListener("input", e => { if (e.target.matches?.("[data-album-org]")) stampOrg = e.target.value; });
  function sheetPdfScale() {
    const p = core().project;
    if (!p || !(p.rooms || []).length) { rooms().toast("Нарисуй план — потом лист."); return; }
    loadPositions(p);
    clearTimeout(previewTimer);
    if (!printFont) ensurePrintFont().then(() => { if (p === core().project) schedulePreview(); });
    const pct = Math.round(pdfScale * 100);
    const out = albumOutline(p);
    rooms().openSheet(`<div class="ep-plan-srow"><b>📄 Сохранить PDF</b><span class="ep-plan-flex"></span><button type="button" class="ep-plan-mini ep-clickable" data-sheet-fs aria-label="Во весь экран">⛶</button><button type="button" class="ep-plan-mini ep-clickable" data-pxp-close>✕</button></div>
      <button type="button" class="ep-plan-tbtn ep-clickable" data-pxp-single>Скачать план этажа · 1 лист ${pdfFormat}</button>
      ${albumControls(p, out)}
      <div class="ep-plan-srow"><b>Что печатать</b><span class="ep-plan-flex"></span>
        <button type="button" class="ep-plan-mini ep-clickable" data-pxp-secall="1">Все</button>
        <button type="button" class="ep-plan-mini ep-clickable" data-pxp-secall="0">Снять</button>
      </div>
      <div class="ep-plan-srow"><label>Символы в PDF <select data-pxp-symbols>${Object.keys(SYMBOL_STYLES).map((id) => `<option value="${id}" ${pdfSymbols === id ? "selected" : ""}>${SYMBOL_STYLES[id]}</option>`).join("")}</select></label></div>
      <div class="ep-plan-modehint">Выбор действует только на этот PDF. Значки на рабочем плане не меняются.</div>
      <button type="button" class="ep-plan-secrow ep-clickable ${pdfLegend ? "on" : ""}" data-pxp-legend aria-pressed="${pdfLegend}"><i>${pdfLegend ? "✓" : ""}</i><span>Отдельная страница условных обозначений</span><b>${out.n.legend || 0} л.</b></button>
      <div class="ep-plan-secs">${SECTIONS.map((s) => secRowHtml(s, out.n[s.id] || 0)).join("")}</div>
      <div class="ep-plan-modehint">Полный альбом на квартиру — это 20+ листов. Сними лишние разделы: монтажнику на объект обычно нужны только развёртки, снабженцу — спецификация. Выбор запоминается на этом устройстве.</div>
      <div class="ep-plan-srow">Масштаб значков:
        <input type="range" min="20" max="220" value="${pct}" data-pxp-scale class="ep-plan-unfslider">
        <b data-pxp-scaleval>${pct}%</b>
      </div>
      <div class="ep-plan-srow">Размер текста:
        <input type="range" min="50" max="250" value="${Math.round(pdfTextScale * 100)}" data-pxp-text-scale class="ep-plan-unfslider">
        <b data-pxp-text-val>${Math.round(pdfTextScale * 100)}%</b>
      </div>
      <div class="ep-plan-modehint">Размер текста независим от значков. Выноски сначала размещаются внутри своей комнаты. Включи «Перемещать выноски» и перетащи подпись QF/высоты в предпросмотре: для записи нажми «Сохранить позиции в проекте». Наложение не допускается.</div>
      ${perRoom ? `<label>Правка выносок <select data-preview-room><option value="">Общий план</option>${p.rooms.map(r=>`<option value="${esc(r.id)}" ${r.id===previewRoom?"selected":""}>${esc(r.name)}</option>`).join("")}</select></label>
        <div class="ep-plan-modehint">Позиции на листах комнат действуют до смены проекта. В проект сохраняются позиции общего плана.</div>` : ""}
      <button type="button" class="ep-plan-mini ep-clickable" data-pxp-edit-callouts aria-pressed="${previewEdit}">${previewEdit ? "✓ Перемещение включено" : "Перемещать выноски"}</button>
      <button type="button" class="ep-plan-mini ep-clickable" data-pxp-reset-callouts>Вернуть автоматические выноски</button>
      <div class="ep-plan-srow">Формат листа:
        ${Object.keys(PAGE).map((f) => `<button type="button" class="ep-plan-chip ep-clickable ${pdfFormat === f ? "on" : ""}" data-pxp-fmt="${f}">${f}</button>`).join("")}
      </div>
      <div class="ep-plan-srow">Масштаб чертежа:
        <button type="button" class="ep-plan-chip ep-clickable ${pdfFit ? "on" : ""}" data-pxp-fit="1">⤢ Во весь лист</button>
        <button type="button" class="ep-plan-chip ep-clickable ${pdfFit ? "" : "on"}" data-pxp-fit="0">📐 Стандартный (1:20…1:500)</button>
      </div>
      <div class="ep-plan-modehint">«Во весь лист» — чертёж занимает всё поле листа (в штамп идёт получившийся масштаб с пометкой «впис.»). «Стандартный» — ближайший масштаб из ряда 1:20…1:500, чертёж может занять не весь лист, зато масштаб истинный и его можно мерить линейкой.</div>
      <div class="ep-plan-modehint">На большом листе (A2-A0) план печатается КРУПНЕЕ — масштаб чертежа подбирается автоматически (до 1:20) и пишется в штамп вместе с форматом.
      Готовый PDF сохраняет выбранный размер страницы. Если используешь отдельную кнопку «Печать», выбери такую же бумагу и масштаб 100%.</div>
      <div class="ep-plan-srow"><label>Приближение предпросмотра <select data-pxp-preview-zoom>${[1, 2, 4].map(z => `<option value="${z}" ${z === previewZoom ? "selected" : ""}>${z}×</option>`).join("")}</select></label></div>
      <button type="button" class="ep-plan-mini ep-clickable" data-album-save ${core().locked() ? "disabled" : ""}>Сохранить позиции в проекте</button><span data-album-saved role="status"></span>
      <div id="ep-plan-pdfpreview-box">${pdfScalePreview(p)}</div>
      <div class="ep-plan-srow ep-plan-sbtns">
        <button type="button" class="btn btn-primary ep-clickable" data-pxp-download ${out.total ? "" : "disabled"}>Сформировать PDF (${pdfFormat} · ${out.total} л.)</button>
        <button type="button" class="ep-plan-tbtn ep-clickable" data-pxp-print ${out.total ? "" : "disabled"}>Печать</button>
      </div>`);
  }

  document.addEventListener("click", (e) => {
    if (!rooms() || !rooms().isActive()) return;
    if (e.target.closest("[data-plan-pdf]")) {
      if (pdfJob) { rooms().flash("Дождись сохранения PDF или отмени его."); return; }
      return sheetPdfScale();
    }
    if (e.target.closest("[data-album-clear]")) { logo = ""; sheetPdfScale(); return; }
    if (e.target.closest("[data-album-view]")) { showAlbum(core().project); return; }
    if (e.target.closest("[data-album-auto]")) { autoPaper(core().project); return; }
    if (e.target.closest("[data-album-save]") && !core().locked()) {
      savePositions(core().project);
      document.querySelector("[data-album-saved]").textContent = "Позиции сохранены"; return;
    }
    if (e.target.closest("[data-pxp-single]")) { downloadPdf(true); return; }
    if (e.target.closest("[data-pxp-download]")) { downloadPdf(); return; }
    if (e.target.closest("[data-pxp-legend]")) { pdfLegend = !pdfLegend; sheetPdfScale(); return; }
    if (e.target.closest("[data-pxp-close]")) { rooms().closeSheet(); return; }
    const fmtBtn = e.target.closest("[data-pxp-fmt]");
    if (fmtBtn) { pdfFormat = fmtBtn.getAttribute("data-pxp-fmt") || "A4"; sheetPdfScale(); return; }
    const fitBtn = e.target.closest("[data-pxp-fit]");
    if (fitBtn) { pdfFit = fitBtn.getAttribute("data-pxp-fit") === "1"; sheetPdfScale(); return; }
    const secBtn = e.target.closest("[data-pxp-sec]");
    if (secBtn) { toggleSec(secBtn.getAttribute("data-pxp-sec")); sheetPdfScale(); return; }
    const allBtn = e.target.closest("[data-pxp-secall]");
    if (allBtn) { setAllSec(allBtn.getAttribute("data-pxp-secall") === "1"); sheetPdfScale(); return; }
    // closeSheet() ПЕРЕД print() — иначе он тут же стёр бы тост «Строим PDF…»,
    // который print() показывает через тот же openSheet() сразу после себя.
    if (e.target.closest("[data-pxp-print]")) { rooms().closeSheet(); print(); return; }
  });
  document.addEventListener("change", (e) => {
    if (!rooms() || !rooms().isActive() || !e.target.matches("[data-pxp-symbols]")) return;
    setSymbols(e.target.value); sheetPdfScale();
  });
  document.addEventListener("click", e => {
    const edit = e.target.closest("[data-pxp-edit-callouts]");
    if (edit) {
      previewEdit = !previewEdit; edit.setAttribute("aria-pressed", String(previewEdit));
      edit.textContent = previewEdit ? "✓ Перемещение включено" : "Перемещать выноски";
      const box = document.getElementById("ep-plan-pdfpreview-box"), p = core().project;
      if (box && p) box.innerHTML = pdfScalePreview(p); return;
    }
    if (!e.target.closest("[data-pxp-reset-callouts]")) return;
    const p = core().project; if (!p) return;
    for (const key of manualCallouts.keys()) {
      const [id,,,room] = JSON.parse(key);
      if (id === p.id && (room || "") === (perRoom ? previewRoom : "")) manualCallouts.delete(key);
    }
    const box = document.getElementById("ep-plan-pdfpreview-box"); if (box) box.innerHTML = pdfScalePreview(p);
  });
  document.addEventListener("change", e => {
    if (!(e.target.hasAttribute && e.target.hasAttribute("data-pxp-preview-zoom"))) return;
    previewZoom = [1, 2, 4].includes(Number(e.target.value)) ? Number(e.target.value) : 1;
    const box = document.getElementById("ep-plan-pdfpreview-box"), p = core().project;
    if (box && p) box.innerHTML = pdfScalePreview(p);
  });
  let calloutDrag = null;
  const svgPoint = (svg, e) => { const q = svg.createSVGPoint(); q.x = e.clientX; q.y = e.clientY; return q.matrixTransform(svg.getScreenCTM().inverse()); };
  document.addEventListener("pointerdown", e => {
    const node = e.target.closest && e.target.closest("[data-callout-key]");
    if (!previewEdit || !node || !node.closest("#ep-plan-pdfpreview-box") || e.button !== 0 || calloutDrag) return;
    const svg = node.ownerSVGElement, p = svgPoint(svg, e);
    calloutDrag = { node, svg, id: e.pointerId, key: node.getAttribute("data-callout-key"), start: p,
      x: Number(node.getAttribute("data-x")), y: Number(node.getAttribute("data-y")) };
    node.setPointerCapture(e.pointerId); e.preventDefault(); e.stopImmediatePropagation();
  }, true);
  document.addEventListener("pointermove", e => {
    const d = calloutDrag; if (!d || e.pointerId !== d.id) return;
    const p = svgPoint(d.svg, e), x = d.x + p.x - d.start.x, y = d.y + p.y - d.start.y;
    const vb = d.svg.viewBox.baseVal;
    d.target = { x, y, bounds: { x: vb.x, y: vb.y, w: vb.width, h: vb.height } }; d.node.setAttribute("transform", `translate(${x} ${y})`);
    const id = d.node.getAttribute("data-for"), line = Array.from(d.svg.querySelectorAll(".ep-print-leader")).find(n => n.getAttribute("data-for") === id);
    const ax = Number(d.node.getAttribute("data-ax")), ay = Number(d.node.getAttribute("data-ay")), w = Number(d.node.getAttribute("data-w")), h = Number(d.node.getAttribute("data-h"));
    if (line) line.setAttribute("d", `M${ax} ${ay}L${x + w / 2 > ax ? x : x + w} ${y + h}H${x + w / 2 > ax ? x + w : x}`);
    e.preventDefault(); e.stopImmediatePropagation();
  }, true);
  const endCalloutDrag = e => {
    const d = calloutDrag; if (!d || e.pointerId !== d.id) return;
    calloutDrag = null;
    if (e.type === "pointerup" && d.target) manualCallouts.set(d.key, d.target);
    const box = document.getElementById("ep-plan-pdfpreview-box"), p = core().project;
    if (box && p) {
      box.innerHTML = pdfScalePreview(p);
      const node = Array.from(box.querySelectorAll("[data-callout-key]")).find(n => n.getAttribute("data-callout-key") === d.key);
      if (d.target && e.type === "pointerup" && node && node.getAttribute("data-manual") !== "1") {
        manualCallouts.delete(d.key);
        box.insertAdjacentHTML("afterbegin", '<div class="ep-plan-modehint" role="status">Здесь подпись перекрывает другой объект или выходит за лист. Выбрано свободное место.</div>');
      }
    }
    e.preventDefault(); e.stopImmediatePropagation();
  };
  document.addEventListener("pointerup", endCalloutDrag, true);
  document.addEventListener("pointercancel", endCalloutDrag, true);
  function schedulePreview() {
    clearTimeout(previewTimer);
    const box = document.getElementById("ep-plan-pdfpreview-box"), p = core().project;
    if (!box || !p) return;
    box.setAttribute("aria-busy","true");
    previewTimer = setTimeout(() => {
      if (box.isConnected && p === core().project) box.innerHTML = pdfScalePreview(p);
      box.removeAttribute("aria-busy");
    }, 140);
  }
  document.addEventListener("input", (e) => {
    if (!rooms() || !rooms().isActive()) return;
    const t = e.target;
    if (t.hasAttribute && t.hasAttribute("data-pxp-text-scale")) {
      pdfTextScale = Math.max(0.5, Math.min(2.5, (Number(t.value) || 100) / 100));
      const lbl = document.querySelector("[data-pxp-text-val]"); if (lbl) lbl.textContent = Math.round(pdfTextScale * 100) + "%";
      schedulePreview(); return;
    }
    if (!(t.hasAttribute && t.hasAttribute("data-pxp-scale"))) return;
    pdfScale = Math.max(0.2, Math.min(2.2, (Number(t.value) || 100) / 100));
    const lbl = document.querySelector("[data-pxp-scaleval]"); if (lbl) lbl.textContent = Math.round(pdfScale * 100) + "%";
    schedulePreview();
  });

  EP.Plan = EP.Plan || {};
  // genSheetCount экспортирован ради теста: его сходимость (ведомость перечисляет и сами
  // «Общие данные») проявляется только на альбоме длиннее листа ведомости — на обычном
  // тестовом проекте поломку этой арифметики не видно ни по одному другому признаку
  EP.Plan.Export = { schemeParts, printWarnings, chooseProfile, roomCopy, numbered, downloadPdf, setSymbols, legendRows, print, sheetHtml, counts, SECTIONS, sections, toggleSec, setAllSec, albumOutline, genSheetCount };
})();
