/* Electric Pro V29 — Проект квартиры: отрисовка сцены (Слой 1).
   Рисует модель на слоях холста: подложка, комнаты (стены, номера, размеры),
   черновик рисования, рулетка. Подписи масштабируются под экран (читаемы
   на любом зуме). draw() — при изменении модели, drawScaled() — при зуме/пане. */
(() => {
  "use strict";
  window.EP = window.EP || {};
  const NS = "http://www.w3.org/2000/svg";

  const CFG = {
    labelPx: 12,        // размер подписи на экране, px
    namePx: 13,
    wallPx: 3,          // толщина линии стены на экране, px
    pointPx: 6,         // маркер точки черновика, px
    labelOffsetPx: 14,  // отступ подписи от стены, px
    // Level-of-detail подписей (порог — см в одном экранном пикселе, k=cmPerPx):
    // на отдалении (k больше порога) детальные подписи скрываются — иначе на
    // проекте из многих комнат вид «вся квартира» превращался в сплошную кашу
    // из наслаивающихся цифр (пойман полным визуальным тестом на 30 комнатах).
    // Имена комнат НЕ скрываются никогда — это ориентир на обзорном виде.
    routePitchCm: 5,    // шаг между соседними линиями пучка на чертеже, см (не зависит от зума)
    // Пороги проверены на телефоне 412 px: обзор типовой квартиры — k≈2.4-3, и при прежних
    // 3.0/4.5 цифры размеров, h=NN и имена линий по 8-9 px ложились друг на друга и на
    // значки сплошной кашей (скриншот аудита). Цвет точки и так говорит, чья она линия,
    // а цифры появляются при первом же приближении. На планшете/ПК (k≈1) видно всё.
    lodDimK: 2.2,       // выше — скрыть размерные цепочки, «N · длина» стен, h=NN
    lodQfK: 2.6,        // выше — скрыть ещё и QF-имена над точками, «N мод» щита
    lodQfAllK: 1.3,     // ниже — имя линии над КАЖДОЙ точкой; выше — одно на группу в помещении
    // Печатный лист (ui.print, plan-export.js) — прежние пороги и имя линии у КАЖДОЙ точки:
    // бумагу не приблизишь, а при чёрно-белой печати цвет линии теряется, и подпись — то
    // единственное, по чему видно, чья розетка. Телефонные пороги выше на бумаге убрали бы
    // размеры уже у квартиры шире ~15 м.
    lodDimKPrint: 3.0,
    lodQfKPrint: 4.5,
    charW: 0.56,        // средняя ширина символа подписи в долях кегля (оценка без раскладки)
    // Значки точек на ДАЛЬНЕМ обзоре: до k = symFullK размер постоянный на экране (кружок
    // 22 px — палец попадает так же, как раньше), дальше значок живёт в размере плана, как
    // объект карты, но не мельче symMin от экранного. Иначе на плане из нескольких квартир
    // (k≈5) кружок в 22 px — это больше метра, и соседние точки сливались в сплошную кашу.
    symFullK: 2.6,
    symMin: 0.5,
    // ещё дальше (план из нескольких квартир) — площадь под именем комнаты и номера
    // проёмов «Д1/О1» прячутся: постоянные по размеру на экране, они закрывали сами
    // комнаты. Имя комнаты остаётся всегда — это ориентир на обзоре.
    lodFarK: 3.6
  };
  // Ширина строки подписи в тех же единицах, что кегль. Точной метрики без раскладки нет
  // (а мерить каждую подпись через getBBox — тысячи раскладок на кадр), поэтому оценка по
  // средней ширине символа: кириллица и цифры системного sans в среднем ≈0.56 кегля.
  const textW = (s, fsz) => String(s).length * CFG.charW * fsz;
  // Ряды цифр размерной цепочки «лесенкой»: цифра короткого звена не ложится на соседнюю,
  // а уходит во второй ряд, дальше от стены — как у проектировщика на чертеже. Звенья идут
  // по стене слева направо; цифра встаёт в первый ряд, где не задевает предыдущую в нём.
  // kFit — масштаб, при котором проверяем вмещаемость (верхняя граница ведра зума: узел
  // цепочки переиспользуется внутри ведра, на самом мелком его зуме цифры не должны слипнуться).
  // Возвращает номер ряда на каждое звено; общая с хит-тестом двойного тапа (plan-rooms.js),
  // чтобы зона тапа стояла там же, где видна цифра.
  const CHAIN_FS = 8.5, CHAIN_ROW0 = 6, CHAIN_ROW = 9.5;
  function chainRows(segs, kFit) {
    const fs2 = CHAIN_FS * kFit, gap = 2 * kFit;
    const last = [-Infinity, -Infinity];
    return (segs || []).map((sg) => {
      const half = textW(sg.dist, fs2) / 2;
      const a = sg.midOff - half;
      // первый свободный ряд; если заняты оба — тот, где хвост соседа короче
      const row = a >= last[0] + gap ? 0 : a >= last[1] + gap ? 1 : (last[0] <= last[1] ? 0 : 1);
      last[row] = sg.midOff + half;
      return row;
    });
  }
  // расстояние центра цифры звена от линии цепочки, px экрана (умножить на k)
  const chainLabelOff = (row) => CHAIN_ROW0 + row * CHAIN_ROW;
  // множитель размера значка на дальнем обзоре (см. CFG.symFullK): 1 до обычного обзора
  const symScaleOf = (kk) => kk > CFG.symFullK ? Math.max(CFG.symMin, CFG.symFullK / kk) : 1;
  // ведро зума (шаг ~26%) и самый МЕЛКИЙ масштаб внутри ведра (наибольший k)
  const kBucketOf = (k) => Math.round(Math.log2(k || 1) * 3);
  const kBucketHi = (b) => Math.pow(2, (b + 0.5) / 3);
  // РЕАЛЬНЫЕ ГАБАРИТЫ РАМОК, мм (datasheet Systeme Electric / Schneider AtlasDesign,
  // скриншоты пользователя): 1 пост 84×84, 2 — 155×84, 3 — 226×84, 4 — 300×84,
  // 5 — 368×84; «окно» одного поста 58×58, толщина рамки 11.5. Работает, когда включён
  // settings.realScale (кнопка «1:1» в шапке плана) — И на плане, И в развёртке
  // (plan-unfold.js), И в печатной развёртке (plan-export.js): ОДНА таблица на все три
  // вида, чтобы размеры физически не могли разъехаться между ними.
  const FRAME_MM = { 1: 84, 2: 155, 3: 226, 4: 300, 5: 368 };
  const FRAME_H_MM = 84, POST_MM = 58;
  // >5 постов таблицей не описаны — линейная экстраполяция шагом 71мм (средний шаг
  // 1→5 по таблице), иначе блок из 6+ постов «схлопнулся» бы в 84мм
  const frameWmm = (n) => FRAME_MM[Math.max(1, n | 0)] || (84 + (Math.max(1, n | 0) - 1) * 71);
  const frameWcm = (n) => frameWmm(n) / 10;
  const frameHcm = () => FRAME_H_MM / 10;
  // истинный 1:1 — CSS-пиксель по спецификации = 1/96 дюйма, значит 1см = 96/2.54 px,
  // т.е. в одном пикселе 2.54/96 см
  const CM_PER_PX_1TO1 = 2.54 / 96;

  // «Лицо» прибора — как он выглядит спереди (просьба пользователя: «на развёртках где
  // розетки импровизировано (вилка), клавиши как клавиши, интернет и ТВ как должны в
  // реальности выглядеть»). Возвращает ПРИМИТИВЫ в локальных координатах (центр 0,0,
  // размеры в мм), а не DOM-узлы — рисовать их надо в ТРЁХ местах и ДВУМЯ способами:
  // живая развёртка/план строят SVG-узлы (createElementNS), печатная развёртка — СТРОКУ.
  // Один источник геометрии на всех, как FRAME_MM выше.
  function deviceFace(type, keys) {
    const o = [];
    const w = POST_MM, h = POST_MM;                        // окно поста 58×58
    o.push({ t: "rect", x: -w / 2, y: -h / 2, w, h, rx: 4, cls: "post" }); // сам механизм
    if (type === "socket" || type === "output" || type === "output24") {
      // евро-розетка: круглое углубление, два гнезда Ø11 на ±13мм, заземляющие «усики»
      // сверху и снизу — именно так она выглядит в жизни
      o.push({ t: "circle", cx: 0, cy: 0, r: 26, cls: "dish" });
      o.push({ t: "circle", cx: -13, cy: 0, r: 5.5, cls: "hole" });
      o.push({ t: "circle", cx: 13, cy: 0, r: 5.5, cls: "hole" });
      o.push({ t: "rect", x: -9, y: -25, w: 18, h: 3.5, rx: 1.5, cls: "earth" });
      o.push({ t: "rect", x: -9, y: 21.5, w: 18, h: 3.5, rx: 1.5, cls: "earth" });
      // «24» — НИЖЕ гнёзд (на центре она ложилась ровно на них, проверено скриншотом)
      if (type === "output24") o.push({ t: "text", x: 0, y: 14, s: 11, txt: "24" });
      return o;
    }
    if (type === "switch") {
      // клавиши — как клавиши: N вертикальных качелек в окне поста, с зазором
      const n = Math.max(1, Math.min(3, keys || 1));
      const gap = 2, kw = (w - 6 - gap * (n - 1)) / n;
      for (let i = 0; i < n; i++) {
        const x = -w / 2 + 3 + i * (kw + gap);
        o.push({ t: "rect", x, y: -h / 2 + 4, w: kw, h: h - 8, rx: 2, cls: "key" });
        o.push({ t: "line", x1: x + 2, y1: -3, x2: x + kw - 2, y2: -3, cls: "keyline" }); // риска нажатия
      }
      return o;
    }
    if (type === "internet" || type === "sensor") {
      // RJ45: прямоугольное гнездо с ключом-выступом снизу
      o.push({ t: "path", d: "M -11 -9 L 11 -9 L 11 7 L 4 7 L 4 11 L -4 11 L -4 7 L -11 7 Z", cls: "jack" });
      o.push({ t: "line", x1: -7, y1: -9, x2: -7, y2: -3, cls: "keyline" });
      o.push({ t: "line", x1: 7, y1: -9, x2: 7, y2: -3, cls: "keyline" });
      return o;
    }
    if (type === "tv") {
      // ТВ (коаксиал): круглое гнездо с центральным штырьком
      o.push({ t: "circle", cx: 0, cy: 0, r: 11, cls: "jack" });
      o.push({ t: "circle", cx: 0, cy: 0, r: 2.2, cls: "pin" });
      return o;
    }
    // кондиционер/камера/бра/трек/ТП и т.п. — «лица» у них нет, это вывод ПОД прибор:
    // рисуем только рамку поста, букву добавит вызывающий
    return o;
  }

  // Стили «лица» прибора — ОДНИ И ТЕ ЖЕ в живой развёртке (SVG-узлы) и в печатной
  // (строка), иначе один и тот же прибор выглядел бы на бумаге иначе, чем на экране.
  // Цвета намеренно «пластиковые» (белый механизм, тёмные гнёзда) и НЕ зависят от темы:
  // сам прибор в реальности белый, а рамка вокруг красится по линии QF.
  const FACE_STYLE = {
    post: { fill: "#f8fafc", stroke: "#475569", sw: 0.6 },
    dish: { fill: "#eaeef4", stroke: "#94a3b8", sw: 0.4 },
    hole: { fill: "#0f172a", stroke: "none", sw: 0 },
    earth: { fill: "#94a3b8", stroke: "none", sw: 0 },
    key: { fill: "#f1f5f9", stroke: "#64748b", sw: 0.5 },
    keyline: { fill: "none", stroke: "#94a3b8", sw: 0.6 },
    jack: { fill: "#111827", stroke: "#475569", sw: 0.4 },
    pin: { fill: "#e2e8f0", stroke: "none", sw: 0 }
  };

  // кэш стен ПО ЧАСТЯМ на canvas (см. блок стен в drawScaled): у каждой комнаты свой <g>,
  // отдельные группы у проёмов/балок/пустот/ленты и у размерных цепочек комнат. WeakMap, не
  // свойство на canvas, — чтобы не полагаться на форму объекта (в т.ч. тестового fakeCanvas)
  const wallsCaches = new WeakMap();
  function wallsCacheFor(canvas) {
    let c = wallsCaches.get(canvas);
    if (!c) {
      c = { root: null, rooms: new Map(), parts: {}, chainsRoot: null, chains: new Map() };
      wallsCaches.set(canvas, c);
    }
    return c;
  }
  // ---- кэш УЗЛОВ отдельных точек и трасс (частичный рендер) ----
  // Раньше drawScaled() пересобирал ВСЕ узлы точек/трасс на каждый вызов: на стресс-проекте
  // (30 комнат / 150 точек / 150 трасс) это 55-59мс при CPU ×8 — доминанта того, что осталось
  // ощущаться после переноса трассировки в воркер. При этом типичное действие меняет ОДИН
  // объект: подвинул розетку — остальные 149 точек рисуются заново байт-в-байт. Теперь у
  // каждой точки/трассы свой <g> с подписью входов рендера: совпала — узел ПЕРЕИСПОЛЬЗУЕТСЯ
  // целиком (ни одного createElementNS/setAttribute), не совпала — пересобирается только он.
  // Тот же принцип и та же самокорректирующаяся JSON-подпись, что уже проверены на кэше стен
  // ниже (а НЕ dirty-флаг, который легко забыть проставить в новом месте мутации).
  // ЗАМЕР A/B (git stash, один и тот же прогретый скрипт): CPU ×1 — 5.5→3.4мс, CPU ×8
  // (слабый телефон) — 59.4→23мс повторный рендер и 55.4→22.9мс после сдвига одной точки.
  const nodeCache = new WeakMap(); // canvas -> { els: Map(id -> {sig,node}), routes: Map }
  function cacheFor(canvas) {
    let c = nodeCache.get(canvas);
    if (!c) { c = { els: new Map(), routes: new Map() }; nodeCache.set(canvas, c); }
    return c;
  }
  const staticCaches = new WeakMap(); // canvas -> { underlay, underlaySrc, rooms: Map(id -> path) }
  function staticCache(canvas) {
    let c = staticCaches.get(canvas);
    if (!c) { c = { underlay: null, underlaySrc: null, rooms: new Map() }; staticCaches.set(canvas, c); }
    return c;
  }
  const inSet = (set, id) => !!(set && set.has(id));
  // выкинуть из кэша узлы удалённых объектов (иначе Map росла бы весь сеанс)
  function pruneCache(map, seen) {
    if (map.size <= seen.size) return;
    const dead = [];
    map.forEach((v, id) => { if (!seen.has(id)) dead.push(id); });
    dead.forEach((id) => map.delete(id));
  }

  // У вогнутой комнаты среднее вершин может оказаться в соседнем помещении.
  // Для такого контура ищем прямоугольную площадку между двумя соседними уровнями вершин.
  const concaveLabelCache = new WeakMap();
  function roomLabelFrame(points, G) {
    const center = G.centroid(points);
    if (G.pointInPolygon(center, points)) return { center, box: G.bbox(points) };
    const signature = JSON.stringify(points);
    const cached = concaveLabelCache.get(points);
    if (cached && cached.signature === signature) return cached.frame;

    const levels = [...new Set(points.map(p => p.y))].sort((a, b) => a - b);
    let best = null;
    for (let i = 1; i < levels.length; i++) {
      const height = levels[i] - levels[i - 1];
      const y = levels[i - 1] + height / 2;
      const hits = [];
      for (let j = 0; j < points.length; j++) {
        const a = points[j], b = points[(j + 1) % points.length];
        if ((a.y > y) === (b.y > y)) continue;
        const slope = (b.x - a.x) / (b.y - a.y);
        hits.push({ x: a.x + (y - a.y) * slope, slope: Math.abs(slope) });
      }
      hits.sort((a, b) => a.x - b.x);
      for (let j = 1; j < hits.length; j += 2) {
        const left = hits[j - 1], right = hits[j];
        const width = right.x - left.x;
        if (width <= 0) continue;
        // Даже у наклонных стен обе грани площадки должны лежать внутри комнаты.
        const slopes = left.slope + right.slope;
        const h = slopes ? Math.min(height, width / slopes) : height;
        const w = width - slopes * h / 2;
        if (best && w * h <= best.box.w * best.box.h) continue;
        best = { center: { x: left.x + left.slope * h / 2 + w / 2, y }, box: { w, h }, inset: true };
      }
    }
    const frame = best || { center, box: G.bbox(points) };
    concaveLabelCache.set(points, { signature, frame });
    return frame;
  }

  function el(tag, attrs, text) {
    const n = document.createElementNS(NS, tag);
    if (attrs) for (const k in attrs) n.setAttribute(k, attrs[k]);
    if (text != null) n.textContent = text;
    return n;
  }
  const clear = (g) => { while (g.firstChild) g.removeChild(g.firstChild); };
  /* Сверка детей узла со списком — вместо «снести всё и добавить заново». Раньше каждый
     рендер делал clear(overlay) и заново вставлял ВСЕ узлы (кэшированные тоже): браузер
     при этом заново считает стили и раскладку каждого из тысяч SVG-узлов, хотя почти все
     они не изменились. Замер (20 комнат, ~2500 узлов, CPU ×4): removeChild — самая
     дорогая строка профиля тяги комнаты, кадр 130-240 мс. Теперь узел, который уже стоит
     на своём месте, не трогается вовсе: двигаются только новые/переставленные, лишние
     удаляются в конце. Порядок детей — ровно порядок списка (порядок отрисовки SVG). */
  function reconcile(parent, list) {
    // устаревший узел убираем СРАЗУ, как только до него дошли: иначе каждый следующий
    // узел вставлялся бы перед ним, т.е. ПЕРЕСТАВЛЯЛСЯ (снять + вставить), и замена одной
    // точки в середине списка двигала бы все узлы после неё (поймано трассировкой: тап по
    // точке переставлял все 177 значков и пересчитывал стили 1400 узлов)
    const want = new Set(list);
    let cur = parent.firstChild;
    for (let i = 0; i < list.length; i++) {
      const n = list[i];
      // Свежесобранный узел, РАВНЫЙ по содержимому тому, что уже стоит на этом месте
      // (isEqualNode — теги, атрибуты, дети), в документ не вставляем: оставляем старый.
      // Так части без своего кэша (щит, мебель, заметки, свои размеры, магистрали,
      // пунктиры «клавиша → свет») перестают пересоздаваться на каждом рендере: раньше
      // даже перерисовка «ничего не изменилось» заменяла их узлы, и браузер заново считал
      // стили, раскладку и красил слой. Узел из кэша с прежней подписью сюда не доходит —
      // он уже стоит в документе (ветка cur === n ниже).
      if (cur && cur !== n && !want.has(cur) && !n.parentNode && cur.isEqualNode && cur.isEqualNode(n)) { cur = cur.nextSibling; continue; }
      while (cur && !want.has(cur)) { const nx = cur.nextSibling; parent.removeChild(cur); cur = nx; }
      if (cur === n) { cur = cur.nextSibling; continue; }
      parent.insertBefore(n, cur);
    }
    while (cur) { const nx = cur.nextSibling; parent.removeChild(cur); cur = nx; }
  }
  // материал стены/перегородки -> css-класс (цвет/штрих)
  const MATMAP = { "Бетон": " mat-concrete", "Кирпич": " mat-brick", "Панель": " mat-panel", "Мягкий": " mat-soft", "Газоблок": " mat-block", "Пеноблок": " mat-block", "ГКЛ": " mat-gkl", "ПГП": " mat-pgp", "Дерево": " mat-wood" };
  const MATCLASS = (m) => MATMAP[m] || " mat-concrete";
  // чертёжная штриховка по материалу: бетон/кирпич/блоки — диагональ,
  // панель/дерево — крест, ГКЛ/ПГП/мягкий — пунктир
  const HATCHMAP = { "Бетон": "diag", "Кирпич": "diag", "Газоблок": "diag", "Пеноблок": "diag", "Панель": "cross", "Дерево": "cross", "ГКЛ": "dash", "ПГП": "dash", "Мягкий": "dash" };
  const HATCH = (m) => "url(#ep-hatch-" + (HATCHMAP[m] || "diag") + ")";
  // паттерны в userSpaceOnUse: штриховка соседних комнат совпадает по фазе —
  // общая стена (полосы внахлёст) выглядит ОДНОЙ стеной, без двойной толщины
  function ensureDefs(canvas) {
    const svg = canvas.svg;
    if (svg.querySelector("#ep-plan-defs")) return;
    const defs = el("defs", { id: "ep-plan-defs" });
    const mk = (id, d) => {
      const p = el("pattern", { id, patternUnits: "userSpaceOnUse", width: 14, height: 14 });
      p.appendChild(el("path", { d, class: "ep-plan-hatchln", fill: "none" }));
      defs.appendChild(p);
    };
    mk("ep-hatch-diag", "M-3 17 L17 -3 M-10 10 L10 -10 M4 24 L24 4");
    mk("ep-hatch-cross", "M-3 17 L17 -3 M-3 -3 L17 17");
    mk("ep-hatch-dash", "M0 4 L6 4 M8 11 L14 11");
    svg.insertBefore(defs, svg.firstChild);
  }
  const layerOn = (project, id) => {
    const l = (project.layers || []).find((x) => x.id === id);
    return !l || l.visible !== false;
  };
  /* ЧТО НАРИСОВАНО — ТО И ЛОВИТ ТАП (аудит Астры, п. 12). Раньше хит-тесты ограничивались только
     этажом: выключил слой «Силовые» — розетки не видно, а тап на её месте открывал её редактор
     вместо стены под ней; так же трассы скрытой линии, мебель на выключенном слое, размеры в
     режиме монтажника. Эти условия — ЕДИНСТВЕННОЕ правило видимости: им пользуются и рисование
     (drawScaled ниже), и хит-тесты (Elements.hitAt, routeAt, Furniture.hitAt, свои размеры,
     цепочки и подписи высоты, двойной тап — через EP.Plan.Rooms.shownOnPlan).
     view — { soloCircuit, montage }: то же, что рендеру отдаёт ui(). В solo скрытые линии видны
     (solo и так приглушает всё, кроме выбранной). */
  function circHiddenIn(project, id, view, circOf) {
    if ((view && view.soloCircuit) || !id) return false;
    const c = circOf ? circOf(id) : (project.circuits || []).find((x) => x.id === id);
    return !!(c && c.hidden);
  }
  const SHOWN = {
    elem: (project, e, view, circOf) => !!e && layerOn(project, e.layer) && !circHiddenIn(project, e.circuitId, view, circOf),
    route: (project, rt, view, circOf) => !!rt && layerOn(project, "routes") && layerOn(project, rt.layer) &&
      !circHiddenIn(project, rt.circuitId, view, circOf) && (rt.points || []).length > 1,
    furn: (project, a, view) => layerOn(project, "furn") && !(view && view.montage),
    dims: (project, d, view) => layerOn(project, "dims") && !(view && view.montage)
  };
  const shown = (kind, project, obj, view, circOf) => { const f = SHOWN[kind]; return f ? f(project, obj, view, circOf) : true; };

  // ---------- условные обозначения по ГОСТ 21.210 ----------
  // розетка — полукруг со штрихом; выключатель — кружок с «крючком»; светильник —
  // круг с крестом; ТП — змейка в рамке; вывод — точка с волнистым хвостиком провода.
  // Возвращает false, если для типа нет ГОСТ-символа (тогда рисуется базовый кружок с буквой).
  function drawGostEl(grp, elem, cx, cy, rot, dp, k, sw, col) {
    const t = elem.type;
    if (t !== "socket" && t !== "tv" && t !== "internet" && t !== "ac" && t !== "switch" && t !== "light" && t !== "warmfloor" && t !== "output" && t !== "output24") return false;
    const sub = el("g", { class: "ep-plan-gost", stroke: col, transform: `translate(${cx} ${cy})` + (rot ? ` rotate(${rot})` : "") });
    const lw = sw * 0.85;
    // локальный знак «внутрь комнаты» после поворота вдоль стены
    let sgn = 1;
    if (dp && dp.nrm) {
      const rad = (rot || 0) * Math.PI / 180;
      sgn = (-Math.sin(rad) * dp.nrm.x + Math.cos(rad) * dp.nrm.y) >= 0 ? 1 : -1;
    }
    const ln = (x0, y0, x1, y1, w2) => sub.appendChild(el("line", { x1: x0, y1: y0, x2: x1, y2: y1, "stroke-width": w2 || lw }));
    if (t === "socket" || t === "tv" || t === "internet" || t === "ac") {
      const r = 8 * k;
      sub.appendChild(el("path", { d: `M ${-r} 0 A ${r} ${r} 0 0 ${sgn > 0 ? 1 : 0} ${r} 0`, fill: "none", "stroke-width": lw }));
      ln(-r, 0, r, 0);
      ln(0, sgn * r, 0, sgn * (r + 6 * k)); // штрих от вершины внутрь комнаты
      if (t !== "socket") sub.appendChild(el("text", { x: 0, y: sgn * (r + 11 * k), "font-size": 7 * k, "text-anchor": "middle", "dominant-baseline": "central", class: "ep-plan-gosttxt", fill: col, stroke: "none" }, t === "tv" ? "TV" : t === "internet" ? "И" : "К"));
    } else if (t === "switch") {
      // по ГОСТ число «крючков» = числу КЛАВИШ. Раньше рисовался всегда один, и
      // двухклавишный выключатель на чертеже был не отличим от однокнопочного.
      const nk = Math.max(1, Math.min(3, elem.keys || 1));
      sub.appendChild(el("circle", { cx: 0, cy: 0, r: 3 * k, fill: col, "stroke-width": lw }));
      // крючки веером вокруг точки: форма одного крючка задана в системе «+y внутрь
      // комнаты», поворачивается на свой угол, и только потом y умножается на sgn —
      // так весь веер целиком отражается в нужную сторону стены
      const rt = (x, y, a) => ({ x: x * Math.cos(a) - y * Math.sin(a), y: x * Math.sin(a) + y * Math.cos(a) });
      for (let i = 0; i < nk; i++) {
        const a = (i - (nk - 1) / 2) * 26 * Math.PI / 180;
        const p1 = rt(5 * k, 9 * k, a), p2 = rt(8.5 * k, 7 * k, a);
        ln(0, 0, p1.x, sgn * p1.y);
        ln(p1.x, sgn * p1.y, p2.x, sgn * p2.y);
      }
    } else if (t === "light") {
      const r = 7 * k, c = r * Math.SQRT1_2;
      sub.appendChild(el("circle", { cx: 0, cy: 0, r, fill: "none", "stroke-width": lw }));
      ln(-c, -c, c, c); ln(-c, c, c, -c); // ⊗
    } else if (t === "warmfloor") {
      const wv = 10 * k, hv = 8 * k;
      sub.appendChild(el("rect", { x: -wv, y: -hv, width: wv * 2, height: hv * 2, fill: "none", "stroke-width": lw }));
      sub.appendChild(el("path", { d: `M ${-wv + 3 * k} ${hv - 2 * k} V ${-hv + 2 * k} H ${-wv + 8 * k} V ${hv - 2 * k} H ${-wv + 13 * k} V ${-hv + 2 * k} H ${-wv + 18 * k} V ${hv - 2 * k}`, fill: "none", "stroke-width": lw * 0.8 }));
    } else if (t === "output" || t === "output24") {
      // просто точка + короткий волнистый хвостик (свободный конец провода) — без рамки
      const rd = 2.2 * k, len = 10 * k, amp = 2.6 * k;
      sub.appendChild(el("circle", { cx: 0, cy: 0, r: rd, fill: col, "stroke-width": 0 }));
      sub.appendChild(el("path", {
        d: `M 0 ${sgn * rd} Q ${amp} ${sgn * (rd + len * 0.28)} 0 ${sgn * (rd + len * 0.55)} Q ${-amp} ${sgn * (rd + len * 0.82)} 0 ${sgn * (rd + len)}`,
        fill: "none", "stroke-width": lw * 0.85
      }));
    }
    grp.appendChild(sub);
    return true;
  }

  // Стиль «Дизайн» (как на профессиональном чертеже, скрины пользователя): рамка-квадрат
  // с иконкой прибора + короткая выноска к точке-«плагу» на стене. Цвет рамки = цвет линии
  // QF (col). Рамка НЕ поворачивается вдоль стены — символ всегда стоит вертикально (как в
  // проф. плане), выноска сама тянется к нужной точке стены. Возвращает false для типов,
  // у которых своя отрисовка (распайка/блок).
  function drawDesignEl(grp, elem, pt, cx, cy, k, sw, col, glyph) {
    if (elem.type === "junction" || elem.type === "block") return false;
    const lw = sw * 0.7;
    // выноска к стене — только у настенных (у свободных pt совпадает с маркером)
    if (pt && pt.wall && (Math.abs(pt.x - cx) > 0.5 || Math.abs(pt.y - cy) > 0.5)) {
      grp.appendChild(el("line", { x1: pt.x, y1: pt.y, x2: cx, y2: cy, class: "ep-plan-leader", "stroke-width": lw }));
      grp.appendChild(el("circle", { cx: pt.x, cy: pt.y, r: 2.6 * k, class: "ep-plan-walldot" }));
    }
    const s = 11 * k;
    grp.appendChild(el("rect", { x: cx - s, y: cy - s, width: s * 2, height: s * 2, rx: 3 * k, fill: col, class: "ep-plan-designframe", "stroke-width": lw }));
    grp.appendChild(el("text", { x: cx, y: cy, "font-size": 9 * k, "text-anchor": "middle", "dominant-baseline": "central", class: "ep-plan-elglyph" }, glyph));
    return true;
  }

  /* Стиль «Каталог» (символы из каталога обозначений владельца, «Electric Pro · каталог
     значков v3»): контурный прибор в цвете своей линии QF на подложке цвета холста, всегда
     стоит вертикально (как «Дизайн», без выноски). Розетка/выключатель/терморегулятор —
     квадратная рамка, выключатель — по числу клавиш (проходной — стрелки, перекрёстный —
     крест стрелок), свет — круг с крестом, бра — «|D-», трек — шина с головками, выводы —
     «провод с концом» + метка напряжения. Возвращает false для типов без символа в каталоге
     (распайка, стояк, блок — у них своя отрисовка). opts.mini — пост внутри рамки блока:
     без подложки и без меток. */
  const CAT_TYPES = new Set(["socket", "switch", "light", "bra", "track", "ac", "warmfloor", "internet", "tv",
    "camera", "sensor", "leak", "intercom", "pir", "lux", "output", "output24", "output3", "heater", "towel", "waterheat", "flowheat", "eboiler", "pump", "supply", "evcharge", "fan",
    "wifiap", "callpanel", "elock", "valve", "leakbtn", "radiorx", "alarm", "siren", "leakout", "zigbee", "relay"]);
  function drawCatalogEl(grp, elem, cx, cy, k, sw, col, opts) {
    const t = elem.type;
    if (!CAT_TYPES.has(t)) return false;
    const mini = !!(opts && opts.mini);
    const sub = el("g", { class: "ep-plan-cat", stroke: col, transform: `translate(${cx} ${cy})`, "stroke-linejoin": "round", "stroke-linecap": "round" });
    const lw = sw * 0.8, s = 8 * k;
    const add = (tag, a) => sub.appendChild(el(tag, Object.assign({ fill: "none", "stroke-width": lw }, a)));
    const frame = (w, h, rx) => add("rect", { x: -w, y: -h, width: 2 * w, height: 2 * h, rx: rx == null ? 1.6 * k : rx, class: mini ? null : "ep-plan-catbg" });
    const dot = (x, y, r) => sub.appendChild(el("circle", { cx: x, cy: y, r: r || 1.25 * k, fill: col, stroke: "none" }));
    const txt = (x, y, str, fs, cls) => sub.appendChild(el("text", { x, y, "font-size": fs, "text-anchor": "middle", "dominant-baseline": "central", fill: col, stroke: "none", class: cls || "ep-plan-cattxt" }, str));
    const line = (x0, y0, x1, y1, w) => add("line", { x1: x0, y1: y0, x2: x1, y2: y1, "stroke-width": w || lw });
    const tag = (str) => { if (!mini && str) txt(0, s + 6 * k, str, 6 * k, "ep-plan-cattag"); };
    const arrowH = (x0, x1, y) => { const a = 1.8 * k; line(x0, y, x1, y); add("path", { d: `M ${x0 + a} ${y - a} L ${x0} ${y} L ${x0 + a} ${y + a} M ${x1 - a} ${y - a} L ${x1} ${y} L ${x1 - a} ${y + a}` }); };
    const arrowV = (x, y0, y1) => { const a = 1.4 * k; line(x, y0, x, y1); add("path", { d: `M ${x - a} ${y0 + a} L ${x} ${y0} L ${x + a} ${y0 + a} M ${x - a} ${y1 - a} L ${x} ${y1} L ${x + a} ${y1 - a}` }); };
    const kd = EP.Plan.Geometry.elKind ? EP.Plan.Geometry.elKind(elem) : (elem.kind || "");
    const volts = () => { const nd = EP.Plan.Geometry.devNeed && EP.Plan.Geometry.devNeed(elem); return nd && nd.poles === 3 ? "380 В" : "220 В"; };
    const zig = (x0, x1, y, h) => { const n = 5, dx = (x1 - x0) / n; let d = `M ${x0} ${y}`; for (let i = 0; i < n; i++) d += ` L ${x0 + dx * (i + 0.5)} ${y + (i % 2 ? h : -h)} L ${x0 + dx * (i + 1)} ${y}`; add("path", { d }); };
    if (t === "zigbee") {
      frame(s, s); frame(s - 2 * k, s - 2 * k); txt(0, 0, "К", 8 * k);
      tag(elem.kind === "mains" ? "220 В" : "Батарейка");
    } else if (t === "relay") {
      const atLight = !elem.wallId && (elem.params || {}).position !== "manual";
      if (atLight) add("rect", { x: -13 * k, y: -12 * k, width: 26 * k, height: 24 * k, rx: 1.6 * k });
      else frame(10 * k, 6 * k);
      if (!atLight) txt(0, 0, "Р", 8 * k);
    } else if (t === "socket" || (t === "output3" && elem.threeKind === "socket")) {
      frame(s, s); dot(-3 * k, 0); dot(3 * k, 0);
      if (t === "output3") tag("380 В");
      else tag(({ ip44: "IP44", usb: "USB-C", smart: "Zigbee", ups: "ИБП" })[kd] || "");
    } else if (t === "switch" && elem.swKind === "dimmer") {
      frame(s, s);
      const iw = s - 2.4 * k;
      add("rect", { x: -iw, y: -iw, width: 2 * iw, height: 2 * iw, rx: 0.8 * k });
      const d = iw - 1.6 * k;
      line(-d, d, d, -d); add("path", { d: `M ${d - 2.4 * k} ${-d} L ${d} ${-d} L ${d} ${-d + 2.4 * k}` });
    } else if (t === "fan") {
      add("circle", { cx: 0, cy: 0, r: 7 * k, class: mini ? null : "ep-plan-catbg" });
      [0, 120, 240].forEach((a) => { const r = a * Math.PI / 180, c = Math.cos(r), sn = Math.sin(r); add("path", { d: `M 0 0 Q ${(c * 3 - sn * 2.5) * k} ${(sn * 3 + c * 2.5) * k} ${c * 5.5 * k} ${sn * 5.5 * k}` }); });
      dot(0, 0, 1 * k);
      if (kd === "timer") tag("Таймер");
    } else if (t === "heater") {
      frame(11 * k, 5 * k, 1.4 * k); zig(-8 * k, 8 * k, 0, 2.6 * k);
      tag(kd === "fan" ? "Вент." : "Нагрев");
    } else if (t === "towel") {
      frame(5.5 * k, 8 * k, 1.4 * k); line(-3 * k, -8 * k, -3 * k, 8 * k); line(3 * k, -8 * k, 3 * k, 8 * k);
      [-5, -1.7, 1.7, 5].forEach((y) => line(-3 * k, y * k, 3 * k, y * k));
      tag("Нагрев");
    } else if (t === "waterheat") {
      add("rect", { x: -6 * k, y: -8.5 * k, width: 12 * k, height: 17 * k, rx: 5 * k, class: mini ? null : "ep-plan-catbg" });
      zig(-3.6 * k, 3.6 * k, 2 * k, 2.2 * k); line(-6 * k, -3 * k, 6 * k, -3 * k);
      tag(volts());
    } else if (t === "flowheat") {
      frame(8 * k, 5.5 * k, 1.4 * k); zig(-5.5 * k, 5.5 * k, 0, 2.4 * k);
      line(-8 * k, 3.6 * k, 8 * k, 3.6 * k, lw * 0.6);
      tag(volts());
    } else if (t === "eboiler") {
      frame(s, s); zig(-5 * k, 5 * k, 1 * k, 2.2 * k); txt(0, -4.5 * k, "Э", 4.5 * k);
      tag(volts());
    } else if (t === "pump") {
      add("circle", { cx: 0, cy: 0, r: 7 * k, class: mini ? null : "ep-plan-catbg" }); txt(0, 0.3 * k, "Н", 6.5 * k);
    } else if (t === "supply") {
      frame(11 * k, 6 * k, 1.4 * k);
      line(-7 * k, 0, 6 * k, 0); add("path", { d: `M ${3 * k} ${-2.8 * k} L ${6.5 * k} 0 L ${3 * k} ${2.8 * k}` });
      tag("Приток");
    } else if (t === "evcharge") {
      frame(s, s); txt(0, 0.3 * k, "E", 7 * k);
      tag(volts());
    } else if (t === "switch") {
      const kind = elem.swKind || "normal";
      const n = kind !== "dimmer" ? Math.max(1, Math.min(3, elem.keys || 1)) : 1;
      frame(s, s);
      const iw = s - 2.4 * k, kw = (2 * iw) / n;
      add("rect", { x: -iw, y: -iw, width: 2 * iw, height: 2 * iw, rx: 0.8 * k });
      for (let i = 1; i < n; i++) line(-iw + kw * i, -iw, -iw + kw * i, iw);
      for (let i = 0; i < n; i++) {
        const kx = -iw + kw * i + kw / 2;
        if (kind === "pass") { if (n === 1) arrowH(-iw + 1.6 * k, iw - 1.6 * k, 0); else arrowV(kx, -iw + 1.6 * k, iw - 1.6 * k); }
        else if (kind === "cross") { const d = iw - 1.8 * k; line(-d, -d, d, d); line(-d, d, d, -d); add("path", { d: `M ${d - 2 * k} ${d} L ${d} ${d} L ${d} ${d - 2 * k} M ${d - 2 * k} ${-d} L ${d} ${-d} L ${d} ${-d + 2 * k}` }); }
        else line(kx, -iw + 1.6 * k, kx, -iw + 4.2 * k);
      }
    } else if (t === "light" && kd === "spot") {
      add("circle", { cx: 0, cy: 0, r: 4 * k, class: mini ? null : "ep-plan-catbg" }); dot(0, 0, 1.2 * k);
    } else if (t === "light" && kd === "linear") {
      add("rect", { x: -11 * k, y: -3 * k, width: 22 * k, height: 6 * k, rx: 1.2 * k, class: mini ? null : "ep-plan-catbg" });
      line(-8.5 * k, 0, 8.5 * k, 0);
      tag("Линейный");
    } else if (t === "light") {
      const r = 7 * k, c = r * Math.SQRT1_2;
      add("circle", { cx: 0, cy: 0, r, class: mini ? null : "ep-plan-catbg" }); line(-c, -c, c, c); line(-c, c, c, -c);
      if (kd === "pendant") line(0, -r, 0, -r - 3 * k);
      if (kd === "emergency") add("rect", { x: -2.4 * k, y: -2.4 * k, width: 4.8 * k, height: 4.8 * k, fill: col, stroke: "none" });
      tag(({ pendant: "Подвес", outdoor: "Наружный", emergency: "Аварийный" })[kd] || "");
    } else if (t === "bra") {
      add("rect", { x: -6 * k, y: -7 * k, width: 13 * k, height: 14 * k, rx: 2 * k, class: mini ? null : "ep-plan-catbg", "stroke-width": 0 });
      line(-5 * k, -7 * k, -5 * k, 7 * k);
      add("path", { d: `M ${-3 * k} ${-5 * k} A ${5 * k} ${5 * k} 0 0 1 ${-3 * k} ${5 * k} Z` });
      line(4 * k, 0, 6.5 * k, 0);
    } else if (t === "track") {
      add("rect", { x: -11 * k, y: -5 * k, width: 22 * k, height: 10 * k, rx: 1.5 * k, class: mini ? null : "ep-plan-catbg", "stroke-width": 0 });
      line(-11 * k, -3 * k, 11 * k, -3 * k);
      [-7, 0, 7].forEach((x) => { line(x * k, -3 * k, x * k, -1 * k); add("rect", { x: (x - 1.8) * k, y: -1 * k, width: 3.6 * k, height: 3.6 * k }); });
      if (kd === "mag48") tag("48 В");
    } else if (t === "ac") {
      frame(11 * k, 5.5 * k, 1.8 * k);
      [-2.5, 0, 2.5].forEach((y) => line(-8 * k, y * k, 8 * k, y * k, lw * 0.8));
    } else if (t === "warmfloor") {
      frame(s, s);
      add("rect", { x: -4.5 * k, y: -5.5 * k, width: 9 * k, height: 5 * k, rx: 0.6 * k });
      txt(0, -3 * k, "T", 4 * k);
      line(-4.5 * k, 3.5 * k, -1.5 * k, 3.5 * k); line(1.5 * k, 3.5 * k, 4.5 * k, 3.5 * k); line(3 * k, 2 * k, 3 * k, 5 * k);
    } else if (t === "internet") {
      frame(9 * k, 6.5 * k, 1.6 * k);
      add("path", { d: `M ${-6 * k} ${-3 * k} H ${6 * k} V ${3 * k} H ${-6 * k} Z M ${-4 * k} ${-3 * k} V ${-1 * k} M ${-2 * k} ${-3 * k} V ${-1 * k} M 0 ${-3 * k} V ${-1 * k} M ${2 * k} ${-3 * k} V ${-1 * k} M ${4 * k} ${-3 * k} V ${-1 * k}`, "stroke-width": lw * 0.8 });
      tag("RJ45");
    } else if (t === "tv") {
      frame(s, s); txt(0, 0.3 * k, "TV", 6.5 * k);
    } else if (t === "camera") {
      add("rect", { x: -9 * k, y: -6 * k, width: 18 * k, height: 12 * k, rx: 2 * k, class: mini ? null : "ep-plan-catbg", "stroke-width": 0 });
      add("rect", { x: -8 * k, y: -4 * k, width: 11 * k, height: 8 * k, rx: 0.8 * k });
      add("path", { d: `M ${3 * k} ${-1.5 * k} L ${8 * k} ${-4 * k} V ${4 * k} L ${3 * k} ${1.5 * k} Z` });
      tag(elem.feed === "poe" ? "PoE" : "IP");
    } else if (t === "sensor" || t === "lux") {
      add("circle", { cx: 0, cy: 0, r: 7 * k, class: mini ? null : "ep-plan-catbg" }); txt(0, 0.3 * k, "Д", 6.5 * k);
      if (t === "lux") tag("Освещ.");
    } else if (t === "pir") {
      add("circle", { cx: 0, cy: 0, r: 7 * k, class: mini ? null : "ep-plan-catbg" });
      dot(-2.5 * k, 0, 1.2 * k);
      add("path", { d: `M ${0.5 * k} ${-3 * k} A ${3.5 * k} ${3.5 * k} 0 0 1 ${0.5 * k} ${3 * k} M ${2.5 * k} ${-4.6 * k} A ${5.2 * k} ${5.2 * k} 0 0 1 ${2.5 * k} ${4.6 * k}` });
    } else if (t === "leak") {
      add("path", { d: `M 0 ${-8 * k} C ${2 * k} ${-4.5 * k} ${6 * k} ${-1 * k} ${6 * k} ${2.5 * k} A ${6 * k} ${6 * k} 0 0 1 ${-6 * k} ${2.5 * k} C ${-6 * k} ${-1 * k} ${-2 * k} ${-4.5 * k} 0 ${-8 * k} Z`, class: mini ? null : "ep-plan-catbg" });
      line(-2.6 * k, 3 * k, 2.6 * k, 3 * k);
      if (kd === "radio" || kd === "zigbee") { add("path", { d: `M ${4.5 * k} ${-6 * k} A ${3 * k} ${3 * k} 0 0 1 ${7.5 * k} ${-3 * k} M ${4.5 * k} ${-8.5 * k} A ${5.5 * k} ${5.5 * k} 0 0 1 ${10 * k} ${-3 * k}`, "stroke-width": lw * 0.8 }); tag(kd === "zigbee" ? "Zigbee" : "Радио"); }
    } else if (t === "alarm") {
      // охранный извещатель: круг с меткой «что ловит», у «своим кабелем» — сплошной, шлейфом — штрих
      add("circle", { cx: 0, cy: 0, r: s, class: mini ? null : "ep-plan-catbg" });
      const AL = { "": ["ИК", "Движение"], presence: ["Р", "Присутствие"], door: ["Г", "Открытие"], smoke: ["Д", "Дым"], heat: ["Т", "Нагрев"], co: ["CO", "Угарный газ"], gas: ["Г", "Газ"], vibration: ["В", "Вибрация"] };
      const a2 = AL[kd] || AL[""];
      txt(0, 0, a2[0], (a2[0].length > 1 ? 5.5 : 7) * k);
      if (kd === "door") { line(-s, s * 0.6, -s * 0.2, s * 0.6); line(s * 0.2, s * 0.6, s, s * 0.6); }
      tag(a2[1] + (elem.wire === "own" ? " · свой кабель" : ""));
    } else if (t === "siren") {
      frame(s, s * 0.8);
      add("path", { d: `M ${-5 * k} ${-2.5 * k} H ${-2 * k} L ${3 * k} ${-6 * k} V ${6 * k} L ${-2 * k} ${2.5 * k} H ${-5 * k} Z`, "stroke-width": lw * 0.8 });
      add("path", { d: `M ${5 * k} ${-3 * k} A ${4 * k} ${4 * k} 0 0 1 ${5 * k} ${3 * k}`, "stroke-width": lw * 0.8 });
      tag("Сирена");
    } else if (t === "leakout") {
      frame(s, s * 0.8);
      txt(0, -0.5 * k, "!", 9 * k);
      tag("Авария → охрана");
    } else if (t === "wifiap") {
      add("circle", { cx: 0, cy: 0, r: s, class: mini ? null : "ep-plan-catbg" });
      dot(0, 3 * k);
      add("path", { d: `M ${-3 * k} ${0} A ${4 * k} ${4 * k} 0 0 1 ${3 * k} 0 M ${-5.5 * k} ${-2.5 * k} A ${7.5 * k} ${7.5 * k} 0 0 1 ${5.5 * k} ${-2.5 * k}`, "stroke-width": lw * 0.8 });
      tag("PoE");
    } else if (t === "callpanel") {
      frame(s * 0.75, s);
      add("circle", { cx: 0, cy: -3.5 * k, r: 2.2 * k, "stroke-width": lw * 0.8 });
      line(-3 * k, 1.5 * k, 3 * k, 1.5 * k, lw * 0.7); dot(0, 5 * k, 1.3 * k);
    } else if (t === "elock") {
      frame(s, s * 0.75);
      add("rect", { x: -3 * k, y: -1 * k, width: 6 * k, height: 5 * k, rx: 0.8 * k, "stroke-width": lw * 0.8 });
      add("path", { d: `M ${-2 * k} ${-1 * k} V ${-3 * k} A ${2 * k} ${2 * k} 0 0 1 ${2 * k} ${-3 * k} V ${-1 * k}`, "stroke-width": lw * 0.8 });
      tag("12 В");
    } else if (t === "valve") {
      frame(s, s * 0.8, 1.2 * k);
      add("path", { d: `M ${-6 * k} ${-3.5 * k} L ${6 * k} ${3.5 * k} V ${-3.5 * k} L ${-6 * k} ${3.5 * k} Z`, "stroke-width": lw * 0.8 });
      const v12 = kd === "cw12" || kd === "hw12";
      tag((kd === "hw" || kd === "hw12" ? "ГВС" : "ХВС") + " · " + (v12 ? "12 В" : "220 В"));
    } else if (t === "leakbtn") {
      frame(s, s);
      add("circle", { cx: 0, cy: 0, r: 4.5 * k, "stroke-width": lw * 0.8 });
      line(-2.5 * k, -2.5 * k, 2.5 * k, 2.5 * k, lw * 0.8); line(2.5 * k, -2.5 * k, -2.5 * k, 2.5 * k, lw * 0.8);
      tag("Закрыть");
    } else if (t === "radiorx") {
      frame(s, s * 0.7);
      line(0, -s * 0.7, 0, -s * 0.7 - 4 * k);
      add("path", { d: `M ${2 * k} ${-s * 0.7 - 3 * k} A ${2.5 * k} ${2.5 * k} 0 0 1 ${4.5 * k} ${-s * 0.7 - 0.5 * k}`, "stroke-width": lw * 0.8 });
      txt(0, 0, "РП", 5 * k);
    } else if (t === "intercom") {
      frame(s, s); line(0, -s, 0, -s - 2 * k); line(0, s, 0, s + 2 * k);
      add("path", { d: `M ${-4 * k} ${-4 * k} L 0 0 L ${4 * k} ${-4 * k} M 0 0 V ${4 * k}`, "stroke-width": lw * 0.8 });
      [[-4, -4], [4, -4], [0, 4], [0, 0]].forEach(([x, y]) => add("circle", { cx: x * k, cy: y * k, r: 1.1 * k, "stroke-width": lw * 0.7 }));
    } else {
      // выводы: провод с концом — горизонталь, излом вверх и кольцо (как в каталоге)
      add("rect", { x: -9 * k, y: -7 * k, width: 18 * k, height: 11 * k, rx: 2 * k, class: mini ? null : "ep-plan-catbg", "stroke-width": 0 });
      add("path", { d: `M ${-8 * k} ${2 * k} H ${-1 * k} L ${3.6 * k} ${-2.6 * k}` });
      add("circle", { cx: 5 * k, cy: -4 * k, r: 1.9 * k });
      tag(t === "output24" ? (EP.Plan.Geometry.lvLabel(elem) || "24 В") + (EP.Plan.Geometry.ledCores(elem) ? " · LED" : "") : t === "output3" ? "380 В · 3 ф." : (kd === "reserve" ? "Резерв" : "220 В ~"));
    }
    grp.appendChild(sub);
    return true;
  }

  // Легенда PDF использует те же примитивы, что и план.
  function symbolSvg(elem, style) {
    const svg = el("svg", { xmlns: "http://www.w3.org/2000/svg", viewBox: "-24 -24 48 48", width: 48, height: 48, class: "gsym" });
    const glyph = ((EP.Plan.Elements.TYPES[elem.type] || {}).glyph) || "?";
    if (elem.type === "panel" || elem.type === "junction" || elem.type === "door" || elem.type === "window") {
      const paths = { panel: "M-12 -8H12V8H-12Z M2 -6L-3 1H3L-2 6", junction: "M-7 -7H7V7H-7Z M-7 -7L7 7 M7 -7L-7 7", door: "M-12 12V-12 M-12 -12A24 24 0 0 1 12 12", window: "M-14 -4H14V4H-14Z M-14 0H14" };
      svg.appendChild(el("path", { d: paths[elem.type], fill: "none", stroke: "#111", "stroke-width": 1.2 }));
      return svg.outerHTML;
    }
    const drawn = style === "catalog" ? drawCatalogEl(svg, elem, 0, 0, 1, 1.2, "#111")
      : style === "gost" ? drawGostEl(svg, elem, 0, 0, 0, null, 1, 1.2, "#111")
      : style === "design" ? drawDesignEl(svg, elem, null, 0, 0, 1, 1.2, "#111", glyph) : false;
    if (!drawn) {
      svg.appendChild(el("circle", { cx: 0, cy: 0, r: 10, fill: "#111" }));
      svg.appendChild(el("text", { x: 0, y: 0, "font-size": 9, "text-anchor": "middle", "dominant-baseline": "central", fill: "#fff" }, glyph));
    }
    return svg.outerHTML;
  }

  // ---------- статичная часть: подложка + заливки комнат ----------
  function draw(canvas, project, ui) {
    const G = EP.Plan.Geometry;
    if (!canvas.live) ensureDefs(canvas); // у живого слоя своих defs нет: url(#…) находит штриховки основного svg
    if (!project) { clear(canvas.layers.underlay); clear(canvas.layers.rooms); drawScaled(canvas, project, ui); return; }
    const sc = staticCache(canvas);
    const only = (ui && ui.only) || null; // живой слой тяги — рисуем только затронутое (см. liveBegin)

    // подложка: тот же <image> переиспользуется, пока она не изменилась — иначе браузер
    // заново декодировал бы картинку (data URI на сотни КБ) на КАЖДЫЙ рендер
    const u = project.underlay;
    if (only && !only.underlay) { /* подложка не в области живого слоя */ }
    else if (u && u.imageDataUri && u.nw && u.nh) {
      const ua = { x: u.x || 0, y: u.y || 0, width: u.nw * u.scale, height: u.nh * u.scale, opacity: u.opacity == null ? 0.5 : u.opacity };
      let img = sc.underlay;
      if (!img || sc.underlaySrc !== u.imageDataUri) {
        img = el("image", { preserveAspectRatio: "none" });
        img.setAttribute("href", u.imageDataUri);
        sc.underlay = img; sc.underlaySrc = u.imageDataUri;
      }
      for (const a in ua) if (img.getAttribute(a) !== String(ua[a])) img.setAttribute(a, ua[a]);
      reconcile(canvas.layers.underlay, [img]);
    } else { sc.underlay = null; sc.underlaySrc = null; reconcile(canvas.layers.underlay, []); }

    const roomNodes = [];
    (project.rooms || []).forEach((room) => {
      if ((room.points || []).length < 3) return;
      if (only && !inSet(only.fills, room.id)) return;
      const cw0 = !only && ui && ui.cull;
      if (cw0) { const bb = G.bbox(room.points); if (bb.x > cw0.x1 || bb.x + bb.w < cw0.x0 || bb.y > cw0.y1 || bb.y + bb.h < cw0.y0) return; }
      const d = "M" + room.points.map((p) => p.x + " " + p.y).join(" L") + " Z";
      const cls = "ep-plan-room" + (ui && ui.selectedRoomId === room.id ? " is-sel" : "");
      let n = sc.rooms.get(room.id);
      if (!n) { n = el("path", { "data-room": room.id }); sc.rooms.set(room.id, n); }
      if (n.getAttribute("d") !== d) n.setAttribute("d", d);
      if (n.getAttribute("class") !== cls) n.setAttribute("class", cls);
      roomNodes.push(n);
    });
    if (sc.rooms.size > roomNodes.length) { const live = new Set(roomNodes); sc.rooms.forEach((n, id) => { if (!live.has(n)) sc.rooms.delete(id); }); }
    reconcile(canvas.layers.rooms, roomNodes);

    drawScaled(canvas, project, ui);
  }

  // ---------- масштабируемая часть: контуры, подписи, черновик, рулетка ----------
  function drawScaled(canvas, project, ui) {
    const G = EP.Plan.Geometry;
    if (!project) { clear(canvas.layers.overlay); return; }
    if (G.beginFrame) G.beginFrame(project);
    try { drawScaledFrame(canvas, project, ui); } finally { if (G.endFrame) G.endFrame(); }
  }
  function drawScaledFrame(canvas, project, ui) {
    const G = EP.Plan.Geometry;
    const gOut = canvas.layers.overlay;
    // узлы верхнего уровня собираются в список и в конце сверяются с тем, что уже стоит
    // в overlay (reconcile) — неизменившиеся узлы DOM вообще не трогаются
    const outNodes = [];
    const g = { appendChild: (n) => { outNodes.push(n); return n; } };
    // ЖИВОЙ СЛОЙ ТЯГИ (ui.only, см. liveBegin): в отдельный svg поверх холста рисуется
    // только то, что реально меняется под пальцем (стены одной комнаты, её цепочка, проёмы,
    // точки на её стенах, одна трасса…). Всё остальное пропускается ещё до расчёта подписей —
    // цена кадра тяги не зависит от размера квартиры.
    const only = (ui && ui.only) || null;
    const idSfx = (ui && ui.idSuffix) || ""; // маски живого слоя не должны совпасть по id с основными
    /* ОТСЕЧЕНИЕ НЕВИДИМОГО (ui.cull — окно в мировых см, его даёт plan-rooms.js: видимая
       область с запасом в полтора экрана с каждой стороны). При сильном приближении на
       большой квартире в svg стояли тысячи узлов, из них почти тысяча подписей, хотя на
       экране — одна комната; каждая фиксация вида (сдвиг дальше запаса, смена масштаба)
       заново раскладывала и красила их все — рывки 80-120 мс посреди жеста (аудит, п. 2).
       Комнаты (стены, заливки, цепочки, проёмы), точки и трассы вне окна не рисуются. Их
       кэш при этом НЕ выбрасывается: вернулись в окно — узел тот же, без пересборки.
       На общем виде окно больше всей квартиры — не отсекается ничего. Печать и живой слой
       тяги окна не получают. */
    const cull = (!only && ui && ui.cull) || null;
    const bbVis = (bb) => !cull || !!(bb && bb.x0 <= cull.x1 && bb.x1 >= cull.x0 && bb.y0 <= cull.y1 && bb.y1 >= cull.y0);
    const ptVis = (x, y) => !cull || (x >= cull.x0 && x <= cull.x1 && y >= cull.y0 && y <= cull.y1);
    // см в одном экранном пикселе; посреди жеста — масштаб последней полной фиксации
    // (plan-canvas.js drawCmPerPx), иначе значки на кадр меняли бы размер
    const k = canvas.drawCmPerPx ? canvas.drawCmPerPx() : canvas.cmPerPx();
    const fs = CFG.labelPx * k, fsName = CFG.namePx * k, sw = CFG.wallPx * k, off = CFG.labelOffsetPx * k;
    // режим МОНТАЖНИКА (ui.montage, 👷 в шапке): на плане остаётся нужное на объекте —
    // точки, трассы, номера линий, высоты, щит, проходки, заметки; размеры, мебель и
    // магистрали прячутся. Слои проекта при этом НЕ трогаются (это вид, а не настройка)
    const montage = !!(ui && ui.montage);
    const dimsOn = shown("dims", project, null, ui), labelsOn = layerOn(project, "labels");
    // Работа по линиям (QF): солo — показать только одну линию ярко, остальные приглушить
    // (ui.soloCircuit); видимость — circuit.hidden скрывает линию целиком. В режиме solo
    // hidden игнорируем (solo и так приглушает всё, кроме выбранной). Общие хелперы —
    // объявлены ДО блока трасс, чтобы и трассы, и точки, и связи их использовали.
    const soloC = ui && ui.soloCircuit;
    const circById = (id) => (project.circuits || []).find((c) => c.id === id);
    const circHidden = (id) => circHiddenIn(project, id, ui, circById);
    const circDim = (id) => soloC && id !== soloC; // приглушить: solo активен и это НЕ выбранная линия
    const DIM_OP = "0.12";
    // level-of-detail: на отдалении детальные подписи прячем (см. CFG.lodDimK/lodQfK).
    // ui.noLod отключает это скрытие полностью — для ПЕЧАТНЫХ листов (plan-export.js:
    // лист статичный, а размеры/высоты — его смысл, на большой квартире LOD убрал бы
    // ровно то, ради чего лист печатают). lodDims входит в сигнатуру кэша стен ниже,
    // поэтому переключение noLod корректно инвалидирует кэш само.
    const noLod = !!(ui && ui.noLod);
    const printMode = !!(ui && ui.print);
    const lodDims = noLod || k <= (printMode ? CFG.lodDimKPrint : CFG.lodDimK);
    const lodQf = noLod || k <= (printMode ? CFG.lodQfKPrint : CFG.lodQfK);
    // сдвиг подписи комнаты ВНИЗ, если свободная точка (свет/ТП/распайка) стоит
    // практически в центроиде — оба рисуются в центре комнаты и налезали друг на
    // друга (пойман визуальным тестом). Порог 35см — мировой, не зависит от зума,
    // сигнатура кэша стен стабильна, пока точка реально не подвинулась к/от центра.
    // Считается лениво и один раз на комнату за кадр: в живом слое нужна одна комната, а не все.
    const nudgeMemo = new Map();
    const freeEls = (project.elements || []).filter((e2) => !e2.wallId && e2.params && e2.params.x != null);
    const labelNudge = (room) => {
      let v = nudgeMemo.get(room.id);
      if (v !== undefined) return v;
      v = 0;
      if (freeEls.length && (room.points || []).length >= 3) {
        const c0 = roomLabelFrame(room.points, G).center;
        for (let i = 0; i < freeEls.length; i++) { const q = freeEls[i].params; const dx = q.x - c0.x, dy = q.y - c0.y; if (dx * dx + dy * dy < 1225) { v = 1; break; } }
      }
      nudgeMemo.set(room.id, v);
      return v;
    };
    // Шрифты/толщины ВНУТРИ кэшируемого блока стен зависят от k (постоянный размер
    // НА ЭКРАНЕ) — но сигнатура кэша не содержала зум вообще: после зума кэш
    // переиспользовал узел со старыми размерами шрифта, и подписи стен/цепочек
    // «плыли» по размеру до первого структурного изменения (скрытый баг, найден
    // при разборе LOD). Квантованное ведро зума (шаг ~26%) — пересборка только на
    // ЗАМЕТНОМ изменении зума, а не на каждом тике колеса/пинча.
    const kBucket = kBucketOf(k);
    // самый мелкий масштаб внутри ведра: вмещаемость подписей (имя комнаты, «N · длина»,
    // лесенка цифр цепочки) проверяется по нему — узел живёт до смены ведра, и на любом
    // зуме внутри него подпись не должна вылезти за комнату или слипнуться с соседней
    const kFit = kBucketHi(kBucket);
    // не дальний обзор (CFG.lodFarK); по kFit — постоянен внутри ведра, как и кэш частей
    const nearView = noLod || printMode || kFit <= CFG.lodFarK;
    // кэш-попадание узла: подпись совпала целиком
    const reuse = (c, sig) => !!(c && c.sig === sig);

    // ---------- стены/маски/проёмы/балки/пустоты/лента — кэшируемый <g> ----------
    // Самая дорогая часть рендера (профилировано headless Chromium CPU-профилем на
    // 30 комнатах/150 точках: <mask> на каждую комнату с проёмами + до 3 наложенных
    // <path> на стену + G.wallOpeningSpans/G.walls — больше 30% времени renderScene()
    // на КАЖДЫЙ вызов), но геометрия стен меняется НАМНОГО реже точек/трасс — перенос
    // розетки, построение трассы, переключение слоя её вообще не трогают. Строим ОДИН
    // раз в отдельный <g> и переиспользуем, пока сигнатура структурных входов (ниже)
    // не изменится буквально — НЕ вручную отслеживаемый dirty-флаг (риск пропустить
    // место мутации и молча показывать устаревшие стены), а JSON-сигнатура: дешевле
    // самой сборки (масок/путей) и самокорректируется на ЛЮБОЕ структурное изменение.
    // Черновики рисования (room/beam/void draft) НАМЕРЕННО остаются ВНУТРИ этого же
    // кэшируемого блока (как и были, по позиции в коде) — их состояние тоже входит в
    // сигнатуру: пока ничего не рисуется (обычный режим правки уже готового проекта —
    // 99% времени) сигнатура стабильна и кэш работает; во время АКТИВНОГО рисования
    // комнаты/балки/пустоты сигнатура меняется на каждый пойнтермув, кэш промахивается
    // каждый раз — ровно то же поведение, что было до этой правки (не хуже, не лучше
    // — оптимизация целится в редактирование уже готового плана, не в его рисование).
    // ---------- стены/маски/проёмы/балки/пустоты/лента — кэш ПО ЧАСТЯМ ----------
    // Самая дорогая часть рендера: <mask> на каждую комнату с проёмами, до 3 наложенных
    // <path> на стену, G.wallOpeningSpans/G.walls. Раньше это был ОДИН кэшируемый <g> со
    // сводной сигнатурой — и ЛЮБАЯ правка любой комнаты (тяга угла, перенос комнаты,
    // проём) пересобирала стены ВСЕЙ квартиры на каждом кадре тяги, а браузер заново
    // считал стили и раскладку тысячи новых узлов. Замер (20 комнат, CPU ×4): кадр тяги
    // комнаты 150-280 мс, из них JS ~70, пересчёт стилей ~70, раскладка ~30. Теперь у
    // КАЖДОЙ комнаты свой <g> со своей подписью, у проёмов/балок/пустот/ленты — свои
    // группы: на кадре тяги пересобирается только то, что реально изменилось.
    // Подпись комнаты включает СОСЕДЕЙ — комнаты и балки в пределах 4 толщин стены (ровно
    // та дальность, на которой G.wallOpeningSpans проецирует чужой проём на общую стену)
    // вместе с их проёмами: иначе перенесённая или удалённая дверь соседа оставила бы на
    // этой стене старый вырез. Подписи — JSON входов, а не ручной dirty-флаг: пропустить
    // место мутации невозможно, кэш самокорректируется на любое изменение.
    // Черновики рисования (комнаты/балки/пустоты) живут в своих мелких группах и, как и
    // раньше, пересобираются на каждом шаге рисования.
    const stW = project.settings || {};
    const roomsW = project.rooms || [];
    const wc = wallsCacheFor(canvas);
    const selBeamId = EP.Plan.Rooms && EP.Plan.Rooms.selectedBeamId && EP.Plan.Rooms.selectedBeamId();
    const selVoidId = EP.Plan.Rooms && EP.Plan.Rooms.selectedVoidId && EP.Plan.Rooms.selectedVoidId();
    const globBase = JSON.stringify([stW.wallThickness, stW.wallMaterial, dimsOn, labelsOn, lodDims, !!(ui && ui.noWallLabels), noLod, printMode]);
    let maxTh = Math.max(4, stW.wallThickness || 10);
    roomsW.forEach((r) => { const t = r.wallTh; if (t) Object.keys(t).forEach((i) => { const v = Number(t[i]); if (v > maxTh) maxTh = v; }); });
    (project.beams || []).forEach((bm) => { if (bm.width > maxTh) maxTh = bm.width; });
    const tolW = maxTh * 4 + 10;
    const bbOf = (pts) => {
      if (!pts || !pts.length) return null;
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      pts.forEach((q) => { if (!q) return; if (q.x < x0) x0 = q.x; if (q.x > x1) x1 = q.x; if (q.y < y0) y0 = q.y; if (q.y > y1) y1 = q.y; });
      return { x0: x0 - tolW, y0: y0 - tolW, x1: x1 + tolW, y1: y1 + tolW };
    };
    const bbHit = (a, b) => !!(a && b && a.x0 <= b.x1 && b.x0 <= a.x1 && a.y0 <= b.y1 && b.y0 <= a.y1);
    // владелец стены проёма/точки: "beam:<id>" у перегородки, иначе id комнаты
    const ownerOf = (wallId) => { const w = String(wallId || ""); return w.slice(0, 5) === "beam:" ? w : w.split(":")[0]; };
    const opsByOwner = new Map();
    (project.openings || []).forEach((o) => { const key = ownerOf(o.wallId); if (!opsByOwner.has(key)) opsByOwner.set(key, []); opsByOwner.get(key).push(o); });
    const roomBBs = roomsW.map((r) => bbOf(r.points));
    const beamBBs = (project.beams || []).map((bm) => ({ bm, bb: bbOf([bm.a, bm.b]) }));
    const voidBBs = (project.voids || []).map((vd) => ({ vd, bb: bbOf([vd.a, vd.b]) }));
    const wallParts = [];
    const liveRoomW = new Set();
    roomsW.forEach((room, roomI) => {
      if (only && !inSet(only.walls, room.id)) return;
      liveRoomW.add(room.id);
      if (!bbVis(roomBBs[roomI])) return; // вне окна: не рисуем, кэш оставляем
      const nb = [];
      roomsW.forEach((r2, j) => { if (j !== roomI && bbHit(roomBBs[roomI], roomBBs[j])) nb.push([r2.id, r2.points, r2.wallTh, opsByOwner.get(r2.id) || 0]); });
      // перегородка влияет на стены комнаты только своими ПРОЁМАМИ (G.wallOpeningSpans
      // проецирует их на стену комнаты); без проёмов её перенос эти стены не меняет
      beamBBs.forEach((x) => { const bo = opsByOwner.get("beam:" + x.bm.id); if (bo && bbHit(roomBBs[roomI], x.bb)) nb.push(["b", x.bm.id, x.bm.a, x.bm.b, x.bm.width, bo]); });
      // пустоты внутри — площадь в подписи комнаты (roomNetArea)
      voidBBs.forEach((x) => { if (bbHit(roomBBs[roomI], x.bb)) nb.push(["v", x.vd.a, x.vd.b]); });
      // вынос размерной цепочки (wallDimOff) на стены не влияет — у цепочки свой узел и своя
      // подпись; без этого тяга цифры размера пересобирала стены комнаты на каждом кадре
      const roomKey = room.wallDimOff ? Object.assign({}, room, { wallDimOff: 0 }) : room;
      // выбор комнаты: 1 — ручки углов (тянуть угол/стену), 2 — перенос целиком (контур)
      const selState = (ui && ui.selectedRoomId === room.id) ? (ui.moveRoom ? 2 : 1) : 0;
      const base = JSON.stringify([roomKey, opsByOwner.get(room.id) || 0, nb, globBase, labelNudge(room), selState, idSfx]);
      const sig = base + "|" + kBucket;
      const cached = wc.rooms.get(room.id);
      if (reuse(cached, sig)) { wallParts.push(cached.node); return; }
      const rg = el("g", { "data-rw": room.id });
      buildRoomWalls(rg, room, roomI);
      wc.rooms.set(room.id, { sig, base, node: rg });
      wallParts.push(rg);
    });
    if (wc.rooms.size > liveRoomW.size) wc.rooms.forEach((v, id) => { if (!liveRoomW.has(id)) wc.rooms.delete(id); });
    // остальные части: своя подпись у каждой; part(name, sig, build) — переиспользует узел
    const part = (name, sig, build) => {
      const c = wc.parts[name];
      if (c && c.sig === sig) { wallParts.push(c.node); return; }
      const pg = el("g", { "data-wp": name });
      build(pg);
      wc.parts[name] = { sig, node: pg };
      wallParts.push(pg);
    };
    const draft = ui && ui.draft;
    if (!only) part("draft", JSON.stringify([draft && draft.points, kBucket]), buildDraft);
    // Проёмы — своя часть НА ВЛАДЕЛЬЦА стены (комната или перегородка): геометрия хозяина +
    // его проёмы + их номера (О1, Дв2 … — номер зависит от порядка всех проёмов проекта).
    // Раньше все проёмы квартиры были одним узлом, и тяга одной двери или одной стены
    // пересобирала символы всех дверей и окон на каждом кадре.
    const opNum = (labelsOn && nearView && EP.Plan.Elements && EP.Plan.Elements.openingNum) ? EP.Plan.Elements.openingNum : null;
    const opOwners = [], liveOps = new Set();
    opsByOwner.forEach((list, key) => {
      let geom = 0;
      if (key.slice(0, 5) === "beam:") { const bm = (project.beams || []).find((b) => "beam:" + b.id === key); geom = bm ? [bm.a, bm.b] : 0; }
      else { const r = roomsW.find((x) => x.id === key); geom = r ? [r.points, r.wallTh] : 0; }
      opOwners.push([key, geom]);
      if (only && !inSet(only.ops, key)) return;
      liveOps.add("ops:" + key);
      if (cull) {
        const ri = roomsW.findIndex((x) => x.id === key);
        const obb = ri >= 0 ? roomBBs[ri] : (geom ? bbOf(geom) : null);
        if (obb && !bbVis(obb)) return;
      }
      part("ops:" + key, JSON.stringify([list, geom, kBucket, labelsOn, nearView, opNum ? list.map((o) => opNum(project, o)) : 0]), (pg) => buildOpenings(pg, list));
    });
    Object.keys(wc.parts).forEach((nm) => { if (nm.slice(0, 4) === "ops:" && !liveOps.has(nm)) delete wc.parts[nm]; });
    if (!only || only.beams) part("beams", JSON.stringify([project.beams, opOwners.filter((x) => x[0].slice(0, 5) === "beam:"), stW.wallThickness, stW.wallMaterial, kBucket, selBeamId, ui && ui.beamDraft]), buildBeams);
    if (!only) part("voids", JSON.stringify([project.voids, kBucket, selVoidId, ui && ui.voidDraft]), buildVoids);
    const ledList = (project.ledStrips || []).filter((ls) => !only || inSet(only.leds, ownerOf(ls.wallId)));
    if (!only || ledList.length) {
      const ledOwners = ledList.map((ls) => { const r = roomsW.find((x) => x.id === ownerOf(ls.wallId)); return r ? r.points : 0; });
      part("leds", JSON.stringify([ledList, ledOwners, kBucket]), (pg) => buildLeds(pg, ledList));
    }
    if (!wc.root) wc.root = el("g", { "data-l": "walls" });
    reconcile(wc.root, wallParts);
    g.appendChild(wc.root);
    const nc = cacheFor(canvas);
    const seenEls = new Set(), seenRoutes = new Set();

    // содержимое частей — ДОСЛОВНО тот же код, что раньше был единым buildWalls (тень
    // имени g гарантирует это без переписывания каждого вызова appendChild)
    function buildRoomWalls(g, room, roomI) {
        const pts = room.points || [];
        if (pts.length < 2) return;
        const sel = ui && ui.selectedRoomId === room.id;
        const closed = pts.length >= 3;
        const mat = room.material || (project.settings && project.settings.wallMaterial) || "Бетон";
        const matClass = MATCLASS(mat);
        // стены — как на чертеже: митра-стыки (без кружков), заливка + штриховка
        // материала, проёмы вырезаются маской (в т.ч. проёмы общей стены соседа)
        const band = closed ? G.roomBand(project, room) : null;
        if (band) {
          const quads = [];
          G.walls(room).forEach((w) => {
            const th2 = G.wallThOf(project, w) / 2 + 0.6;
            const len = w.len || 1, ddx = (w.b.x - w.a.x) / len, ddy = (w.b.y - w.a.y) / len;
            const nx = -ddy, ny = ddx;
            G.wallOpeningSpans(project, w).forEach((o) => {
              const s0 = Math.max(0, o.offset), e0 = Math.min(w.len, o.offset + o.width);
              if (e0 - s0 < 1) return;
              const pa = G.pointAtOffset(w, s0), pb = G.pointAtOffset(w, e0);
              quads.push(`M${pa.x + nx * th2} ${pa.y + ny * th2} L${pb.x + nx * th2} ${pb.y + ny * th2} L${pb.x - nx * th2} ${pb.y - ny * th2} L${pa.x - nx * th2} ${pa.y - ny * th2} Z`);
            });
          });
          let maskAttr = {};
          if (quads.length) {
            const bb = G.bbox(band.outer);
            const m = el("mask", { id: "ep-cut-" + room.id + idSfx, maskUnits: "userSpaceOnUse", x: bb.x - 60, y: bb.y - 60, width: bb.w + 120, height: bb.h + 120 });
            m.appendChild(el("rect", { x: bb.x - 60, y: bb.y - 60, width: bb.w + 120, height: bb.h + 120, fill: "#fff" }));
            m.appendChild(el("path", { d: quads.join(" "), fill: "#000" }));
            g.appendChild(m);
            maskAttr = { mask: "url(#ep-cut-" + room.id + idSfx + ")" };
          }
          const ringD = (r2) => "M" + r2.map((p) => p.x + " " + p.y).join(" L") + " Z";
          const dBand = ringD(band.outer) + " " + ringD(band.inner);
          g.appendChild(el("path", Object.assign({ d: dBand, "fill-rule": "evenodd", class: "ep-plan-wallfill" + matClass + (sel ? " is-sel" : "") }, maskAttr)));
          g.appendChild(el("path", Object.assign({ d: dBand, "fill-rule": "evenodd", fill: HATCH(mat), class: "ep-plan-wallhatch" }, maskAttr)));
          g.appendChild(el("path", Object.assign({ d: dBand, "fill-rule": "evenodd", class: "ep-plan-walledge", fill: "none", "stroke-width": Math.min(1, sw * 0.3) }, maskAttr)));
          // ручки углов выбранной комнаты: тяни угол — форма, тяни стену — сдвиг стены. В режиме
          // «Перенести комнату» углы по одному не тянутся — ручки там обещали бы не то действие
          // (аудит Астры, п. 14); вместо них пунктир по наружному контуру: едет комната целиком
          if (sel && ui && ui.moveRoom) g.appendChild(el("path", { d: ringD(band.outer), class: "ep-plan-roommove", fill: "none", "stroke-width": sw * 0.9, "stroke-dasharray": (9 * k) + " " + (6 * k) }));
          else if (sel) pts.forEach((v) => g.appendChild(el("circle", { cx: v.x, cy: v.y, r: CFG.pointPx * 1.25 * k, class: "ep-plan-roomhandle" })));
        } else if (pts.length >= 2) {
          const th = Math.max(4, (project.settings && project.settings.wallThickness) || 10);
          g.appendChild(el("path", { d: "M" + pts.map((p) => p.x + " " + p.y).join(" L"), class: "ep-plan-wallband" + matClass, "stroke-width": th, fill: "none" }));
        }

        if (closed && dimsOn && lodDims && !(ui && ui.noWallLabels)) {
          const c = G.centroid(pts);
          G.walls(room).forEach((w) => {
            const txt = w.n + " · " + G.fmtLen(w.len);
            // Подпись длиннее самой стены на экране не рисуем: у короткой стены (откос ниши,
            // торец перегородки) она ложилась на соседние стены и цифры. Цифры цепочки и
            // номер в развёртке у такой стены всё равно есть, а при приближении подпись
            // появится сама. На печатном листе (noLod) — всегда, лист статичный.
            if (!noLod && textW(txt, CFG.labelPx * kFit) > w.len * 0.95) return;
            // подпись снаружи: нормаль от центроида
            let nx = -(w.b.y - w.a.y), ny = w.b.x - w.a.x;
            const nl = Math.hypot(nx, ny) || 1;
            nx /= nl; ny /= nl;
            if ((w.mx - c.x) * nx + (w.my - c.y) * ny < 0) { nx = -nx; ny = -ny; }
            g.appendChild(el("text", {
              x: w.mx + nx * off, y: w.my + ny * off,
              class: "ep-plan-dim", "font-size": fs,
              "text-anchor": "middle", "dominant-baseline": "middle"
            }, txt));
          });
        }
        if (closed && labelsOn) {
          const frame = roomLabelFrame(pts, G);
          const c = frame.center, bb = frame.box;
          const area = G.fmtArea(G.roomNetArea(project, room));
          // labelNudge: свободная точка у центроида — подпись уезжает ниже маркера. Сдвиг —
          // в размере ЗНАЧКА (на дальнем обзоре он мельче), иначе 26 px при k≈5 — это 1.3 м,
          // и имя коридора уезжало в соседнюю кухню (стресс-проверка на 4 квартирах)
          const kSymFit = kFit * (noLod ? 1 : symScaleOf(kFit));
          const nudge = labelNudge(room) ? 26 * kSymFit : 0;
          // Имя не шире комнаты. В маленькой комнате строка «Имя · N м²» вылезала на соседнюю,
          // и имена двух комнат сливались в одно («СанузелГардероб» — скриншот аудита).
          // Раскладки по очереди: одной строкой → имя / площадь → (дальний обзор) только имя;
          // берём первую, что влезает целиком, иначе самую крупную. Узкую высокую комнату
          // (гардероб, коридор поперёк) подписываем ВДОЛЬ неё, если так крупнее. Мельче 62%
          // не уменьшаем — дальше уже не прочитать, при приближении станет крупнее.
          const fN = CFG.namePx * kFit;
          const variants = nearView ? [[room.name + " · " + area], [room.name, area]] : [[room.name]];
          let pick = null;
          for (const lines of variants) {
            const wMax = Math.max.apply(null, lines.map((ln, i) => textW(ln, fN * (i ? 0.85 : 1))));
            const hNeed = fN * lines.length * 1.25;
            const sH = Math.min(1, bb.w * 0.9 / wMax, bb.h * 0.9 / hNeed);
            const sV = bb.h > bb.w * 1.2 ? Math.min(1, bb.h * 0.9 / wMax, bb.w * 0.9 / hNeed) : 0;
            const cand = sV > sH ? { lines, s: sV, rot: true } : { lines, s: sH, rot: false };
            if (!pick || cand.s > pick.s + 1e-6) pick = cand;
            if (cand.s >= 1) break;
          }
          const sc = Math.max(0.62, pick.s), f1 = fsName * sc, f2 = f1 * 0.85;
          const labelHeight = pick.rot ? Math.max(...pick.lines.map(line => textW(line, f1))) : f1 * pick.lines.length * 1.4;
          const y0 = c.y + (frame.inset ? Math.min(nudge, Math.max(0, (bb.h - labelHeight) / 2)) : nudge);
          const rotA = pick.rot ? { transform: `rotate(-90 ${c.x} ${y0})` } : {};
          const nameAttrs = (y, f) => Object.assign({ x: c.x, y, class: "ep-plan-name", "font-size": f, "text-anchor": "middle", "dominant-baseline": "middle" }, rotA);
          if (pick.lines.length === 1) g.appendChild(el("text", nameAttrs(y0, f1), pick.lines[0]));
          else {
            g.appendChild(el("text", nameAttrs(y0 - f1 * 0.55, f1), pick.lines[0]));
            g.appendChild(el("text", nameAttrs(y0 + f2 * 0.7, f2), pick.lines[1]));
          }
        }
    }

    function buildDraft(g) {
      // черновик рисования (прямоугольник: 1-я точка; полигон: линия точек)
      const draft = ui && ui.draft;
      if (draft && draft.points && draft.points.length) {
        const dp = draft.points;
        if (dp.length > 1) {
          g.appendChild(el("polyline", {
            points: dp.map((p) => p.x + "," + p.y).join(" "),
            class: "ep-plan-draft", "stroke-width": sw, fill: "none"
          }));
          // живые длины сегментов при рисовании — видно, что получается
          for (let i = 0; i < dp.length - 1; i++) {
            const a = dp[i], b = dp[i + 1], L = G.dist(a, b);
            if (L < 5) continue;
            g.appendChild(el("text", { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 - 8 * k, class: "ep-plan-rulertext", "font-size": 10 * k, "text-anchor": "middle" }, G.fmtLen(L)));
          }
        }
        dp.forEach((p, i) => g.appendChild(el("circle", {
          cx: p.x, cy: p.y, r: CFG.pointPx * k,
          class: "ep-plan-draftpt" + (i === 0 ? " is-first" : "")
        })));
      }

    }

    function buildOpenings(gOps, opList) {
      // проёмы: дверь (дуга) / раздвижная / окно (двойная линия) / балкон (окно+дверь).
      // Каждый — в своей группе с меткой комнаты-хозяйки стены (data-opo): при переносе
      // комнаты её проёмы «поднимаются» вместе с ней (liftForDrag)
      (opList || project.openings || []).forEach((op) => {
        const g = el("g", { "data-opo": ownerOf(op.wallId) }); gOps.appendChild(g);
        // геометрия — общая с попаданием тапом (G.openingShape / G.openingHitDist): что
        // нарисовано, по тому и выбирается (аудит Астры, п. 11)
        const sh = G.openingShape(project, op);
        if (!sh) return;
        const a = sh.a, b = sh.b, dirx = sh.dir.x, diry = sh.dir.y;
        const nx = sh.n.x, ny = sh.n.y; // сторона открывания/выступа
        const kind = sh.kind;
        const drawSwing = (h, far, width) => {
          const leaf = { x: h.x + nx * width, y: h.y + ny * width };
          const cross = (far.x - h.x) * (leaf.y - h.y) - (far.y - h.y) * (leaf.x - h.x);
          const sweep = cross > 0 ? 1 : 0;
          g.appendChild(el("path", { d: `M${far.x} ${far.y} A${width} ${width} 0 0 ${sweep} ${leaf.x} ${leaf.y}`, class: "ep-plan-doorarc", "stroke-width": sw * 0.45, fill: "none" }));
          g.appendChild(el("line", { x1: h.x, y1: h.y, x2: leaf.x, y2: leaf.y, class: "ep-plan-doorleaf", "stroke-width": sw * 0.7 }));
        };
        const drawWindow = (pa, pb) => {
          const off3 = 3.2 * k;
          [-1, 1].forEach((s) => g.appendChild(el("line", { x1: pa.x + nx * off3 * s, y1: pa.y + ny * off3 * s, x2: pb.x + nx * off3 * s, y2: pb.y + ny * off3 * s, class: "ep-plan-window", "stroke-width": sw * 0.5 })));
          [pa, pb].forEach((p) => g.appendChild(el("line", { x1: p.x + nx * off3, y1: p.y + ny * off3, x2: p.x - nx * off3, y2: p.y - ny * off3, class: "ep-plan-window", "stroke-width": sw * 0.5 })));
        };
        if (kind === "door") {
          drawSwing(sh.swing.h, sh.swing.far, sh.swing.r);
        } else if (kind === "sliding") {
          const off3 = 3.5 * k, mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
          g.appendChild(el("line", { x1: a.x + nx * off3, y1: a.y + ny * off3, x2: mid.x + dirx * 3 * k + nx * off3, y2: mid.y + diry * 3 * k + ny * off3, class: "ep-plan-doorleaf", "stroke-width": sw * 0.7 }));
          g.appendChild(el("line", { x1: mid.x - dirx * 3 * k - nx * off3, y1: mid.y - diry * 3 * k - ny * off3, x2: b.x - nx * off3, y2: b.y - ny * off3, class: "ep-plan-doorleaf", "stroke-width": sw * 0.7 }));
          g.appendChild(el("line", { x1: a.x, y1: a.y, x2: b.x, y2: b.y, class: "ep-plan-window", "stroke-width": sw * 0.4 }));
        } else if (kind === "balcony") {
          const sw0 = sh.swing; // дверная часть балконного блока, остальное — окно
          const winA = op.hinge === "a" ? sw0.far : a, winB = op.hinge === "a" ? b : sw0.far;
          drawWindow(winA, winB);
          drawSwing(sw0.h, sw0.far, sw0.r);
        } else if (kind === "opening") {
          // просто проём — без двери и без окна, только вырез в стене (маска выше)
        } else {
          drawWindow(a, b);
        }
        // номер проёма (О1, Дв2 …) — на слое «Подписи»
        if (labelsOn && nearView && EP.Plan.Elements && EP.Plan.Elements.openingNum) {
          const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
          g.appendChild(el("text", { x: mid.x - nx * 16 * k, y: mid.y - ny * 16 * k, class: "ep-plan-opnum", "font-size": 10 * k, "text-anchor": "middle", "dominant-baseline": "middle" }, EP.Plan.Elements.openingNum(project, op)));
        }
      });

    }

    function buildBeams(gBeams) {
      // балки / перемычки / перегородки — рисуются КАК СТЕНА: тем же материалом и толщиной
      const matClassOf = MATCLASS;
      let g = gBeams;
      const wallTh = Math.max(4, (project.settings && project.settings.wallThickness) || 10);
      (project.beams || []).forEach((bm) => {
        g = el("g", { "data-bm": bm.id }); gBeams.appendChild(g); // своя группа — метка для liftForDrag
        const bw = Math.max(4, bm.width || wallTh);
        const matB = bm.material || (project.settings && project.settings.wallMaterial) || "Бетон";
        const mc = matClassOf(matB);
        const sel = selBeamId === bm.id;
        // тело перегородки — заливка + штриховка материала, ЗА ВЫЧЕТОМ проёмов
        const bwWall = G.beamWall(bm);
        const bOpens = G.openingsOnWall(project, bwWall.id);
        const spans = G.spansMinusOpenings(bwWall.len, bOpens);
        const lenB = bwWall.len || 1;
        const ddx = (bwWall.b.x - bwWall.a.x) / lenB, ddy = (bwWall.b.y - bwWall.a.y) / lenB;
        const nx = -ddy, ny = ddx, h2 = bw / 2;
        const clsF = "ep-plan-wallfill" + mc + (bm.kind === "lintel" ? " is-lintel-band" : "") + (sel ? " is-sel" : "");
        spans.forEach(([s, e]) => {
          const p1 = G.pointAtOffset(bwWall, s), p2 = G.pointAtOffset(bwWall, e);
          const d = `M${p1.x + nx * h2} ${p1.y + ny * h2} L${p2.x + nx * h2} ${p2.y + ny * h2} L${p2.x - nx * h2} ${p2.y - ny * h2} L${p1.x - nx * h2} ${p1.y - ny * h2} Z`;
          g.appendChild(el("path", { d, class: clsF }));
          g.appendChild(el("path", { d, fill: HATCH(matB), class: "ep-plan-wallhatch" }));
          g.appendChild(el("path", { d, class: "ep-plan-walledge", fill: "none", "stroke-width": Math.min(1, sw * 0.3) }));
        });
        // ручки-концы, когда балка выбрана (тянуть пальцем)
        if (sel) [bm.a, bm.b].forEach((v) => g.appendChild(el("circle", { cx: v.x, cy: v.y, r: CFG.pointPx * 1.3 * k, class: "ep-plan-beamhandle" })));
      });
      g = gBeams;
      // черновик балки
      if (ui && ui.beamDraft && ui.beamDraft.a) {
        const d2 = ui.beamDraft;
        if (d2.b) g.appendChild(el("line", { x1: d2.a.x, y1: d2.a.y, x2: d2.b.x, y2: d2.b.y, class: "ep-plan-wallband ep-plan-beamdraft", "stroke-width": wallTh }));
        g.appendChild(el("circle", { cx: d2.a.x, cy: d2.a.y, r: CFG.pointPx * k, class: "ep-plan-draftpt is-first" }));
      }

    }

    function buildVoids(g) {
      // внутренние препятствия: вентшахта (штриховка) / мини-комната (тонкий контур)
      (project.voids || []).forEach((vd) => {
        const r = G.voidRect(vd);
        const selV = selVoidId === vd.id;
        const cls = "ep-plan-void ep-plan-void-" + (vd.kind === "room" ? "room" : "shaft") + (selV ? " is-sel" : "");
        const grp = el("g", { "data-pl-void": vd.id });
        const rectAttrs = { x: r.x1, y: r.y1, width: r.w, height: r.h, class: cls, "stroke-width": sw * 0.6 };
        grp.appendChild(el("rect", rectAttrs));
        if (vd.kind !== "room") grp.appendChild(el("rect", { x: r.x1, y: r.y1, width: r.w, height: r.h, fill: HATCH("Панель"), class: "ep-plan-voidhatch" }));
        const cx = (r.x1 + r.x2) / 2, cy = (r.y1 + r.y2) / 2;
        const fsV = Math.max(8, Math.min(13, r.w / 6)) * k;
        grp.appendChild(el("text", { x: cx, y: cy, class: "ep-plan-voidname", "font-size": fsV, "text-anchor": "middle", "dominant-baseline": "middle" }, vd.name || (vd.kind === "room" ? "Комната" : "Шахта")));
        g.appendChild(grp);
      });
      // черновик внутреннего препятствия (первая точка уже поставлена)
      if (ui && ui.voidDraft && ui.voidDraft.a) {
        g.appendChild(el("circle", { cx: ui.voidDraft.a.x, cy: ui.voidDraft.a.y, r: CFG.pointPx * k, class: "ep-plan-draftpt is-first" }));
      }

    }

    function buildLeds(gLeds, ledItems) {
      // светодиодная лента — сегмент ВДОЛЬ стены (offsetA..offsetB), с небольшим отступом
      // внутрь комнаты, чтобы не сливаться с самой стеной
      (ledItems || project.ledStrips || []).forEach((ls) => {
        const g = el("g", { "data-ledo": ownerOf(ls.wallId) }); gLeds.appendChild(g);
        const lw = G.wallById(project, ls.wallId); if (!lw) return;
        const fr = G.wallFrame(project, lw);
        const d3 = 4; // см, чисто визуальный отступ от грани стены
        const a2 = G.pointAtOffset(lw, Math.min(ls.offsetA, ls.offsetB)), b2 = G.pointAtOffset(lw, Math.max(ls.offsetA, ls.offsetB));
        const nx = fr ? fr.nrm.x * d3 : 0, ny = fr ? fr.nrm.y * d3 : 0;
        g.appendChild(el("line", { x1: a2.x + nx, y1: a2.y + ny, x2: b2.x + nx, y2: b2.y + ny, class: "ep-plan-ledstrip", "stroke-width": sw * 1.4 }));
      });
    }

    // размерные цепочки: привязки точек и проёмов к углам стены (слой «Размеры»);
    // lodDims — на отдалении цепочки скрыты (LOD), хит-тест двойного тапа по цифре
    // в plan-rooms.js гейтится ТЕМ ЖЕ порогом CFG.lodDimK (видимая цифра = зона тапа)
    // Цепочка — сотни узлов (засечки, цифры) на большой квартире, а зависит только от
    // стен комнаты, её проёмов, положения точек на её стенах и масштаба: кэшируем ПО
    // КОМНАТАМ, как стены (тяга одной комнаты не пересобирает цепочки всей квартиры).
    if (dimsOn && lodDims) {
      const elsByRoom = new Map();
      (project.elements || []).forEach((e) => { if (!e.wallId) return; const key = ownerOf(e.wallId); if (!elsByRoom.has(key)) elsByRoom.set(key, []); elsByRoom.get(key).push(e.wallId + ":" + e.offset + (e.type === "junction" ? "j" : "")); });
      const chainParts = [], liveCh = new Set();
      roomsW.forEach((room) => {
        if ((room.points || []).length < 3) return;
        if (only && !inSet(only.chains, room.id)) return;
        liveCh.add(room.id);
        if (cull && !bbVis(bbOf(room.points))) return;
        const baseC = JSON.stringify([room.points, room.wallTh, room.wallDimOff, opsByOwner.get(room.id) || 0, elsByRoom.get(room.id) || 0, stW.wallThickness, stW.dimOffset]);
        const sigC = baseC + "|" + kBucket; // засечки и цифры — по ведру масштаба, как стены
        const cc = wc.chains.get(room.id);
        if (reuse(cc, sigC)) { chainParts.push(cc.node); return; }
        const cg = el("g", { "data-rc": room.id });
        buildRoomChain(cg, room);
        wc.chains.set(room.id, { sig: sigC, base: baseC, node: cg });
        chainParts.push(cg);
      });
      if (wc.chains.size > liveCh.size) wc.chains.forEach((v, id) => { if (!liveCh.has(id)) wc.chains.delete(id); });
      if (!wc.chainsRoot) wc.chainsRoot = el("g", { "data-l": "chains" });
      reconcile(wc.chainsRoot, chainParts);
      g.appendChild(wc.chainsRoot);
    } else if (wc.chains.size) wc.chains.clear();
    function buildRoomChain(g, room) {
        const c0 = G.centroid(room.points);
        // размеры берём от ВНУТРЕННИХ углов (работаем изнутри квартиры)
        G.walls(room).forEach((w) => {
          const chain = G.wallChainStations(project, w);
          if (!chain) return; // нечего привязывать (только углы)
          let nx = -(w.b.y - w.a.y), ny = w.b.x - w.a.x;
          const nl = Math.hypot(nx, ny) || 1;
          nx /= nl; ny /= nl;
          if ((w.mx - c0.x) * nx + (w.my - c0.y) * ny < 0) { nx = -nx; ny = -ny; }
          // off2 — отступ размерной цепочки от грани стены. РАНЬШЕ считался в
          // экранных пикселях (labelOffsetPx*2.6*k, k=cmPerPx) — т.е. держал
          // ПОСТОЯННЫЙ размер НА ЭКРАНЕ при любом зуме, но из-за этого реальный
          // отступ В САНТИМЕТРАХ рос при отдалении вида (при бОльшем k тот же
          // экранный отступ = больше см) — на широком виде плана цепочка
          // отъезжала от стены на десятки см и налезала на трассы/точки (репорт
          // пользователя со скриншотами: «линейка отдаляется» при отдалении).
          // Теперь фиксированный отступ в РЕАЛЬНЫХ см (не зависит от зума) — просьба
          // пользователя. Значение настраиваемое (settings.dimOffset, дефолт 5): на
          // плотном плане цепочку нужно «вынести» дальше, чтобы она не налезала на
          // трассы. ОБЯЗАНО совпадать с off2 в дублирующем хит-тесте plan-rooms.js —
          // иначе видимая цифра и зона двойного тапа по ней разъедутся.
          // Значение — G.wallDimOffOf: вынос ЭТОЙ стены (room.wallDimOff[i], ставится
          // тягой цифры в режиме ⟷), иначе общий settings.dimOffset. Отрицательный вынос
          // честно переносит цепочку на другую сторону стены.
          const off2 = printMode && ui.outsideDims ? Math.max(19 * k, G.wallDimOffOf(project, w)) : G.wallDimOffOf(project, w);
          const tick = 4 * k, fs2 = CHAIN_FS * k;
          const base = (d) => { const p = G.pointAtOffset(w, d); return { x: p.x + nx * off2, y: p.y + ny * off2 }; };
          const st2 = chain.stations;
          const b0 = base(st2[0].off), b1 = base(st2[st2.length - 1].off);
          g.appendChild(el("line", { x1: b0.x, y1: b0.y, x2: b1.x, y2: b1.y, class: "ep-plan-chain", "stroke-width": sw * 0.35 }));
          st2.forEach((s) => {
            const p = base(s.off);
            g.appendChild(el("line", { x1: p.x - nx * tick, y1: p.y - ny * tick, x2: p.x + nx * tick, y2: p.y + ny * tick, class: "ep-plan-chain", "stroke-width": sw * 0.35 }));
          });
          // цифры «лесенкой»: короткое звено уходит во второй ряд (chainRows, по kFit)
          const rows = chainRows(chain.segs, kFit);
          chain.segs.forEach((sg, si) => {
            const m = base(sg.midOff), lo = chainLabelOff(rows[si]) * k;
            g.appendChild(el("text", { x: m.x + nx * lo, y: m.y + ny * lo, class: "ep-plan-chaintext", "font-size": fs2, "text-anchor": "middle", "dominant-baseline": "middle" }, String(sg.dist)));
          });
        });
    }

    // магистрали трасс (p.guides): полупрозрачное приоритетное направление —
    // ПОД трассами (рисуются раньше). Скрытые (hidden после построения) видны
    // ТОЛЬКО в режиме рисования ⇉ (ui.guideMode) — там их можно убрать/дополнить.
    // Магистраль, назначенная ОДНОЙ группе трасс (gd.kinds, пакет 7), красится цветом группы —
    // по плану сразу видно, где коридор слаботочки, а где силовой; общая — прежним синим.
    // В режиме ⇉ у начала каждой линии её номер — тот же, что в списке шторки.
    const GUIDE_COL = { light: "#f59e0b", power: "#ef4444", lv: "#3b82f6", v24: "#a855f7" };
    (only ? [] : (project.guides || [])).forEach((gd, gi) => {
      if ((gd.hidden || montage) && !(ui && ui.guideMode)) return;
      if ((gd.points || []).length < 2) return;
      const ks = Array.isArray(gd.kinds) ? gd.kinds : [];
      const col = ks.length === 1 ? GUIDE_COL[ks[0]] : null;
      g.appendChild(el("polyline", Object.assign({
        points: gd.points.map((q) => q.x + "," + q.y).join(" "),
        class: "ep-plan-guide" + (ks.length ? " is-kind" : ""), "stroke-width": sw * 3
      }, col ? { style: "stroke:" + col } : {})));
      if (ui && ui.guideMode) {
        const q0 = gd.points[0];
        g.appendChild(el("text", { x: q0.x + 8 * k, y: q0.y - 8 * k, "font-size": 12 * k, class: "ep-plan-guidenum", fill: col || "#60a5fa" }, "⇉" + (gi + 1)));
      }
    });
    // черновик рисуемой магистрали (режим ⇉): ярче и пунктиром + точки
    const gDraft = !only && ui && ui.guideDraft;
    if (gDraft && gDraft.points && gDraft.points.length) {
      if (gDraft.points.length > 1) g.appendChild(el("polyline", {
        points: gDraft.points.map((q) => q.x + "," + q.y).join(" "),
        class: "ep-plan-guidedraft", "stroke-width": sw * 3
      }));
      gDraft.points.forEach((q) => g.appendChild(el("circle", { cx: q.x, cy: q.y, r: CFG.pointPx * k, class: "ep-plan-guidept" })));
    }

    // мебель и бытовая техника (p.appliances) — прямоугольник на полу с поворотом,
    // свой слой "furn" (можно выключить). Рисуется ДО точек и трасс, чтобы электрика
    // всегда была ПОВЕРХ мебели (она главная на этом чертеже).
    if (!only && shown("furn", project, null, ui)) {
      const FN = EP.Plan.Furniture;
      const selAp = FN && FN.selectedId && FN.selectedId();
      (project.appliances || []).forEach((a) => {
        const isAp = a.kind === "appl";
        const grpA = el("g", { class: "ep-plan-furn" + (isAp ? " is-appl" : "") + (a.id === selAp ? " is-sel" : ""), "data-ap": a.id });
        const tr = a.rot ? `rotate(${a.rot} ${a.x} ${a.y})` : null;
        grpA.appendChild(el("rect", Object.assign({
          x: a.x - a.w / 2, y: a.y - a.d / 2, width: a.w, height: a.d, rx: 2,
          class: "ep-plan-furnrect", "stroke-width": sw * 0.6
        }, tr ? { transform: tr } : {})));
        // техника — маркер ⚡ и мощность; мебель — только имя (если влезает)
        const cat = FN && FN.byId ? FN.byId(a.catId) : null;
        const nm = a.name || (cat ? cat.name : "");
        // Имя предмета — на приближенном плане (тот же порог, что у размеров) или у выбранного,
        // и только если помещается в ширину предмета (кегль ужимается до минимума). На обзорном
        // виде телефона имена мебели наползали друг на друга и на подписи электрики (аудит
        // Астры, п. 18); прежняя проверка «ширина > 2,2 кегля» пропускала длинные имена.
        if (nm && (lodDims || a.id === selAp)) {
          const label = nm.length > 16 ? nm.slice(0, 15) + "…" : nm, fitW = a.w * 0.9;
          let fs = Math.max(6 * k, Math.min(a.d * 0.3, 11 * k));
          if (textW(label, fs) > fitW) fs = Math.max(6 * k, fitW / Math.max(1e-6, textW(label, 1)));
          if (textW(label, fs) <= fitW) {
            grpA.appendChild(el("text", Object.assign({
              x: a.x, y: a.y, "font-size": fs, "text-anchor": "middle", "dominant-baseline": "central",
              class: "ep-plan-furntext"
            }, tr ? { transform: tr } : {}), label));
          }
        }
        if (isAp) {
          const nd = FN && FN.needFor ? FN.needFor(a) : null;
          if (nd && labelsOn && lodDims) {
            grpA.appendChild(el("text", {
              x: a.x, y: a.y + a.d / 2 + 8 * k, "font-size": 8 * k, "text-anchor": "middle",
              class: "ep-plan-furnload"
            }, (nd.watt >= 1000 ? (nd.watt / 1000).toFixed(1) + " кВт" : nd.watt + " Вт") + " · " + nd.cable));
          }
          // связь техники с её точкой питания — тонкий пунктир (видно, что уже привязано)
          if (a.elementId) {
            const pe = (project.elements || []).find((e) => e.id === a.elementId);
            const pp = pe && G.elemDrawPoint(project, pe);
            if (pp) grpA.appendChild(el("line", { x1: a.x, y1: a.y, x2: pp.x, y2: pp.y, class: "ep-plan-furnlink", "stroke-width": sw * 0.5 }));
          }
        }
        g.appendChild(grpA);
      });
    }
    // трассы (Слой 4): полилинии цветом слоя + проходки
    if (layerOn(project, "routes") && (!only || (only.routes && only.routes.size))) {
      const layerColor = (id) => (((project.layers || []).find((l) => l.id === id) || {}).color) || "#94a3b8";
      const selRoute = EP.Plan.Rooms && EP.Plan.Rooms.selectedRouteId && EP.Plan.Rooms.selectedRouteId();
      // Неоном светится ВСЯ физическая трасса (щит → … → конечный механизм), а не
      // только кликнутый хоп шлейфа — просьба пользователя. chainRouteIds считается ОДИН
      // раз на рендер (не по каждой трассе), ручки тяги остаются только у самого
      // выбранного хопа (тянуть можно только его, остальные — просто светятся).
      const selRt = selRoute && (project.routes || []).find((r) => r.id === selRoute);
      const picked = !printMode && EP.Plan.Elements?.selectedId?.();
      const chosen = picked && project.elements.find(e => e.id === picked);
      const source = selRt || (chosen && ["light", "switch", "bra", "track"].includes(chosen.type) &&
        project.routes.find(r => r.fromId === picked));
      const chainIds = source && EP.Plan.Routes?.chainRouteIds ? EP.Plan.Routes.chainRouteIds(project, source) : null;
      // Раньше свечение выбранной трассы было CSS `filter: drop-shadow(0 0 2px #fff)` —
      // «2px» здесь мировые единицы SVG-фильтра, они НЕ умножаются на k (в отличие от
      // stroke-width, который уже умножен на k, чтобы толщина держала постоянный размер
      // НА ЭКРАНЕ при любом зуме) — на обычном масштабе плана эффект превращался в доли
      // экранного пикселя, визуально неотличим от обычной линии (репорт пользователя:
      // «свечение слабое или отсутствие»). Теперь свечение — САМИ полилинии-«ореолы»
      // ЗА крисп-линией, ширина которых посчитана ТЕМ ЖЕ множителем k, что и сама толщина
      // линии (через sw) — гарантированно видимый, «боковой» (расходящийся вширь от
      // линии) неон на любом зуме, цветом самой линии + яркое белое ядро поверх.
      // На слабых устройствах (perfLevel≥2, body[data-flatshadow="1"]) халo — лишние 4
      // полилинии на КАЖДУЮ трассу цепи — пропускается целиком (перф важнее декора там,
      // где сам движок уже решил экономить на тенях/блюре/штриховке).
      const flatShadow = typeof document !== "undefined" && document.body && document.body.dataset && document.body.dataset.flatshadow === "1";
      /* ОТОБРАЖЕНИЕ ПУЧКОВ (EP.Plan.Bundle). Физический шаг полос — 2 см, на телефоне это
         меньше пикселя, и пучок из нескольких линий сливался в одну толстую полосу. Линии,
         идущие ближе шага CFG.routePitchCm, раздвигаются до него — только на экране; модель
         трассы не трогается. Шаг задан в СМ ЧЕРТЕЖА, а не в экранных px: раньше он был
         2.6 px × масштаб, и при каждом приближении/отдалении пучки перестраивались — ширина
         ленты, состав пучков и упор в стены менялись, и трассировка «гуляла» вместе с зумом
         (репорт пользователя со скриншотами). Теперь рисунок трасс один на любом масштабе;
         на дальнем обзоре пучок сливается в полосу, как на настоящем чертеже. */
      const visRoutes = (project.routes || []).filter((rt) => shown("route", project, rt, ui, circById));
      const pitch = CFG.routePitchCm;                                    // шаг пучка, см чертежа
      const BN = EP.Plan.Bundle;
      let disp = null;
      if (BN && visRoutes.length) {
        const bw = [];
        (project.rooms || []).forEach((r) => G.walls(r).forEach((w) => bw.push({ a: w.a, b: w.b, th: G.wallThOf(project, w) })));
        (project.beams || []).forEach((b) => { if (b && b.a && b.b) bw.push({ a: b.a, b: b.b, th: b.width || 10 }); });
        disp = BN.spread(visRoutes.map((rt) => ({ id: rt.id, points: rt.points, key: rt.circuitId || ("~" + rt.id) })), { gap: pitch, walls: bw });
      }
      nc.disp = disp;
      const rsw = Math.min(2.4, Math.max(1.3, 0.6 * pitch / k)) * k;   // толщина трассы, см (1.3…2.4 px)
      const strOf = (pts) => pts.map((q) => (Math.round(q.x * 100) / 100) + "," + (Math.round(q.y * 100) / 100)).join(" ");
      visRoutes.forEach((rt) => {
        if (only && !only.routes.has(rt.id)) return;
        const dimR = circDim(rt.circuitId);
        const inChain = chainIds ? chainIds.has(rt.id) : false;
        seenRoutes.add(rt.id);
        if (cull && !bbVis(bbOf(rt.points))) return; // вне окна (кэш узла сохраняется)
        // «Другие» трассы во время выбора — обесцвечены (просьба пользователя: «а во
        // время выбора другие должны становится черно белые»), чтобы выбранная цепь
        // читалась однозначно на фоне остальных линий. dimR (приглушение по solo другой
        // линии) — отдельный, более сильный механизм, ему уступаем (не спорим за opacity).
        const otherDim = !!(chainIds && !inChain && !dimR);
        const dp = disp && disp.get(rt.id);
        const ptsStr = strOf(dp ? dp.pts : rt.points);
        const routeColor = rt.color || layerColor(rt.layer);
        // подпись входов рендера ЭТОЙ трассы: совпала — переиспользуем готовый <g>
        const rBase = ptsStr + "|" + routeColor + "|" + (rt.manual ? 1 : 0) + (inChain ? 1 : 0)
          + (otherDim ? 1 : 0) + (dimR ? 1 : 0) + (rt.id === selRoute ? 1 : 0) + (flatShadow ? 1 : 0)
          + "|" + JSON.stringify(rt.throughWalls || []);
        const rSig = rBase + "|" + k + "|" + rsw;
        const rCached = nc.routes.get(rt.id);
        if (reuse(rCached, rSig)) { g.appendChild(rCached.node); return; }
        const rg = el("g", { "data-r": rt.id });
        nc.routes.set(rt.id, { sig: rSig, base: rBase, node: rg });
        if (inChain && !flatShadow) {
          const baseSw = Math.max(rsw, sw * 0.6);
          [[baseSw * 7, .09], [baseSw * 4.4, .17], [baseSw * 2.6, .30]].forEach(([w, op]) => {
            rg.appendChild(el("polyline", {
              points: ptsStr, class: "ep-plan-routeglow", stroke: routeColor,
              "stroke-width": w, opacity: op, fill: "none",
              "stroke-linecap": "round", "stroke-linejoin": "round"
            }));
          });
          rg.appendChild(el("polyline", {
            points: ptsStr, class: "ep-plan-routeglow-core", stroke: "#fff",
            "stroke-width": baseSw * 0.85, opacity: .6, fill: "none",
            "stroke-linecap": "round", "stroke-linejoin": "round"
          }));
        }
        rg.appendChild(el("polyline", Object.assign({
          points: ptsStr,
          class: "ep-plan-route" + (rt.manual ? " is-manual" : "") + (inChain ? " is-sel" : "") + (otherDim ? " is-otherdim" : ""),
          stroke: routeColor, "stroke-width": inChain ? Math.max(rsw, sw * 0.6) : rsw
        }, dimR ? { opacity: DIM_OP } : {})));
        // проходка стоит на СВОЕЙ линии: сдвигается вместе с отрезком, на котором лежит
        // общая стена двух комнат записана за обе, поэтому пересечение приходит дважды в одной
        // и той же точке — рисуем одно кольцо на физическое отверстие этой трассы
        const drawnTw = [];
        (rt.throughWalls || []).forEach((c) => {
          if (drawnTw.some((q) => Math.abs(q.x - c.x) + Math.abs(q.y - c.y) < 15)) return;
          drawnTw.push(c);
          let cx = c.x, cy = c.y;
          if (dp) {
            let bi = -1, bd = Infinity;
            for (let i = 0; i < rt.points.length - 1; i++) {
              const d = G.closestOnSeg(c, rt.points[i], rt.points[i + 1]).d;
              if (d < bd) { bd = d; bi = i; }
            }
            if (bi >= 0) { cx += dp.shift[bi].x; cy += dp.shift[bi].y; }
          }
          rg.appendChild(el("circle", Object.assign({
            cx, cy, r: Math.max(2.6 * k, rsw * 1.5), class: "ep-plan-cross" + (otherDim ? " is-otherdim" : ""), "stroke-width": Math.max(rsw * 0.7, 1 * k),
            style: "stroke:" + routeColor
          }, dimR ? { opacity: DIM_OP } : {})));
        });
        // ручки тяги — только у РЕАЛЬНО выбранного хопа (тот, на который тапнули), только
        // на промежуточных изломах (концы 0/last завязаны на элемент/щит/распайку)
        if (rt.id === selRoute) {
          const pts = dp ? dp.vpos : (rt.points || []);
          for (let i = 1; i < pts.length - 1; i++) {
            rg.appendChild(el("circle", { cx: pts[i].x, cy: pts[i].y, r: CFG.pointPx * 1.1 * k, class: "ep-plan-routehandle" }));
          }
        }
        g.appendChild(rg);
      });
    }

    // элементы и щиты (Слой 2)
    const TY = (EP.Plan.Elements && EP.Plan.Elements.TYPES) || {};
    const bad = EP.Plan.Rules ? EP.Plan.Rules.badSet() : new Set();
    const selId = EP.Plan.Elements ? EP.Plan.Elements.selectedId() : null;
    const layerColor2 = (id) => (((project.layers || []).find((l) => l.id === id) || {}).color) || "#94a3b8";
    const circ = (id) => (project.circuits || []).find((c) => c.id === id);
    const gost = (project.settings && project.settings.symbolStyle) === "gost";
    const design = (project.settings && project.settings.symbolStyle) === "design";
    const catalog = (project.settings && project.settings.symbolStyle) === "catalog";
    // «1:1» — настенные приборы/блоки в НАСТОЯЩИХ габаритах рамок (мм, FRAME_MM), а не
    // постоянным размером на экране. Свободные потолочные точки (свет/ТП/распайка/трек)
    // НЕ трогаем — у них нет рамки, физического габарита в плане у них не существует.
    const real = !!(project.settings && project.settings.realScale);
    // цвет элемента = цвет линии (QF), если она назначена; иначе цвет слоя. Блоки/посты
    // и одиночные точки красятся по линии, как на профессиональном чертеже (просил
    // пользователь: «цвет естественно должен зависеть от линии QF»).
    const elemColor = (elem) => (elem.circuitId && circ(elem.circuitId) ? circ(elem.circuitId).color : layerColor2(elem.layer));
    // Имена линий над точками. Вблизи (k ≤ lodQfAllK) — у каждой точки, как раньше. На
    // среднем зуме — ОДНО на группу точек одной линии в одном помещении, как «гр.1» на
    // проектном листе: четыре светильника QF11 в гостиной подписаны один раз (у точки
    // ближе к середине группы), а не четыре раза поверх соседних цифр и высот (на
    // типовой квартире 55 подписей → 22). Цвет точки и так говорит, чья она; выбранная
    // точка подписана всегда. На печатном листе (noLod) — у всех.
    const qfEach = noLod || printMode || k <= CFG.lodQfAllK;
    const qfOne = new Set();
    const elIn = (elem) => !only || inSet(only.els, elem.id) || !!(elem.wallId && inSet(only.elOwners, ownerOf(elem.wallId)));
    const anyEls = !only || !!((only.els && only.els.size) || (only.elOwners && only.elOwners.size));
    if (labelsOn && lodQf && !qfEach && anyEls) {
      const groups = new Map();
      (project.elements || []).forEach((e) => {
        if (!e.circuitId || !shown("elem", project, e, ui, circById)) return;
        const q = e.wallId ? G.elemDrawPoint(project, e) : G.elemPoint(project, e);
        if (!q) return;
        const rm = e.wallId ? ownerOf(e.wallId) : ((G.roomAt(project, q) || {}).id || "-");
        const key = e.circuitId + "|" + rm;
        let gr = groups.get(key);
        if (!gr) groups.set(key, gr = []);
        gr.push({ id: e.id, x: q.x, y: q.y });
      });
      groups.forEach((gr) => {
        let mx = 0, my = 0;
        gr.forEach((a) => { mx += a.x; my += a.y; });
        mx /= gr.length; my /= gr.length;
        let best = gr[0], bd = Infinity;
        gr.forEach((a) => { const d = (a.x - mx) * (a.x - mx) + (a.y - my) * (a.y - my); if (d < bd) { bd = d; best = a; } });
        qfOne.add(best.id);
      });
    }
    // значки на дальнем обзоре — в размере плана (CFG.symFullK); все размеры значка ниже
    // считаются от k и sw, поэтому внутри цикла это «масштаб значка», а не холста (кэш и
    // масштаб-без-пересборки работают с ним же — геометрия значка от него зависит линейно)
    const printSymbolScale = ui && ui.print ? Math.max(0.2, Math.min(2.2, Number(ui.symbolScale) || 1)) : 1;
    const symF = (noLod ? 1 : symScaleOf(k)) * printSymbolScale;
    const kSym = k * symF, swSym = sw * symF;
    (anyEls ? (project.elements || []) : []).forEach((elem) => {
      const k = kSym, sw = swSym;
      if (!elIn(elem)) return;
      if (!shown("elem", project, elem, ui, circById)) return; // выключенный слой / скрытая линия
      const pt = EP.Plan.Geometry.elemPoint(project, elem);
      if (!pt) return;
      const r0 = 11 * k;
      // отступ от стены ВНУТРЬ комнаты + поворот вдоль стены (ЕДИНАЯ точка с трассой)
      const dp = pt.wall ? EP.Plan.Geometry.elemDrawPoint(project, elem) : pt;
      const cx = dp.x, cy = dp.y;
      const rot = dp.angle || 0;
      seenEls.add(elem.id);
      if (!ptVis(cx, cy)) return; // вне окна (кэш узла сохраняется)
      // подпись входов рендера ЭТОЙ точки: сам элемент + посчитанная позиция/поворот +
      // масштаб + всё, что влияет на вид извне (выделение, предупреждение ПУЭ, стиль значков,
      // LOD-подписи, цвет линии/слоя, приглушение solo). Совпала — переиспользуем готовый <g>.
      // Масштаб k входит ТОЧНЫМ значением (не ведром, как у стен): размеры значков/шрифтов
      // считаются от k напрямую, приблизительное совпадение дало бы «плывущие» символы при
      // зуме — тот же баг, что уже ловили на кэше стен.
      const cc0 = elem.circuitId && circ(elem.circuitId);
      const qfOn = labelsOn && lodQf && !!elem.circuitId && (qfEach || qfOne.has(elem.id) || elem.id === selId);
      const eBase = JSON.stringify([elem, cx, cy, rot, elem.id === selId, bad.has(elem.id),
        gost, design, catalog, qfOn, lodDims, cc0 ? [cc0.color, cc0.name] : null,
        elem.type === "zigbee" || elem.type === "relay" ? G.zigbeeLabel(project, elem) : null,
        layerColor2(elem.layer), circDim(elem.circuitId), montage, real]);
      const eSig = eBase + "|" + k;
      const eCached = nc.els.get(elem.id);
      if (reuse(eCached, eSig)) { g.appendChild(eCached.node); return; }
      // Изменился ТОЛЬКО масштаб (конец зума): значок не пересобираем, а масштабируем уже
      // готовый узел вокруг его точки. Все размеры значка заданы как «точка + c·k» (круг,
      // буква, подпись линии, h=NNN, рамка блока, ГОСТ-символ), так что масштаб k/kb вокруг
      // (cx, cy) даёт ровно ту же геометрию, что и пересборка при новом k. Раньше конец
      // каждого пинча пересобирал все значки разом (замер 20 комнат, CPU ×4: ~260 мс рывка).
      // Не масштабируются значки с геометрией от ДРУГОЙ точки (выноска «Дизайна» к стене,
      // распайка на стене, сдвинутая подпись высоты, реальная рамка «1:1») — те пересобираются.
      if (eCached && eCached.base === eBase && eCached.scalable) {
        const sc = k / eCached.kb;
        if (Math.abs(sc - 1) < 1e-9) eCached.node.removeAttribute("transform");
        else eCached.node.setAttribute("transform", "translate(" + cx + " " + cy + ") scale(" + sc + ") translate(" + (-cx) + " " + (-cy) + ")");
        eCached.sig = eSig;
        g.appendChild(eCached.node); return;
      }
      // data-e / data-eo — метки для «подъёма» на время тяги (liftForDrag): какая это точка
      // и на стене какой комнаты она стоит (едет вместе с комнатой при её переносе)
      const grp = el("g", Object.assign({ class: "ep-plan-el" + (elem.status === "mounted" ? " is-done" : "") + (elem.status === "work" ? " is-work" : "") + (elem.status === "existing" ? " is-exist" : "") + (elem.id === selId ? " is-sel" : ""), "data-e": elem.id }, elem.wallId ? { "data-eo": ownerOf(elem.wallId) } : {}));
      const scalable = !(design && pt && pt.wall) && !(real && elem.wallId) && !elem.hOff && !(elem.type === "junction" && elem.wallId);
      nc.els.set(elem.id, { sig: eSig, base: eBase, node: grp, kb: k, scalable });
      if (elem.type === "junction") {
        // цвет коробки — цвет её ЛИНИИ, как у любой точки (аудит цепей, пакет 6): с пакета 2
        // коробка принадлежит линии, а рисовалась одним голубым цветом на все линии, и чья она,
        // на плане было не видно. Инлайн-стилем: правило класса .ep-plan-junction перебивает
        // атрибут fill. Без линии — прежний цвет из CSS.
        const jst = cc0 ? { style: "fill:" + cc0.color } : {};
        if (catalog) {
          // «Каталог»: распаечная коробка — квадрат с диагональным крестом, цветом линии
          const s2 = 6 * k, jc = cc0 ? cc0.color : layerColor2("routes");
          const jg = el("g", { class: "ep-plan-cat", stroke: jc, "stroke-width": sw * 0.8, fill: "none" });
          jg.appendChild(el("rect", { x: pt.x - s2, y: pt.y - s2, width: s2 * 2, height: s2 * 2, class: "ep-plan-catbg" }));
          jg.appendChild(el("path", { d: `M ${pt.x - s2} ${pt.y - s2} L ${pt.x + s2} ${pt.y + s2} M ${pt.x - s2} ${pt.y + s2} L ${pt.x + s2} ${pt.y - s2}` }));
          grp.appendChild(jg);
        } else if (gost) {
          // ГОСТ: соединительная коробка — закрашенный кружок
          grp.appendChild(el("circle", Object.assign({ cx: pt.x, cy: pt.y, r: 5.5 * k, class: "ep-plan-junction is-gost", "stroke-width": sw * 0.7 }, jst)));
        } else {
          // распайка: ромб (повёрнутый квадрат) на слое трасс — на самой стене, без отступа
          const s2 = 12 * k;
          grp.appendChild(el("rect", Object.assign({ x: pt.x - s2, y: pt.y - s2, width: s2 * 2, height: s2 * 2, transform: `rotate(45 ${pt.x} ${pt.y})`, class: "ep-plan-junction", "stroke-width": sw * 0.7 }, jst)));
        }
        if (bad.has(elem.id)) grp.appendChild(el("circle", { cx: pt.x, cy: pt.y, r: r0 * 1.7, class: "ep-plan-warnring", "stroke-width": sw * 0.7 }));
      } else if (elem.type === "block") {
        // рамка постов: поворачивается ВДОЛЬ стены, отступ внутрь. Вертикальный блок
        // (elem.blockVert) — та же рамка, повёрнутая ещё на 90° (посты «столбиком»
        // на плане), просил пользователь: «кнопку развернуть на 90°».
        const items = (elem.params && elem.params.items) || ["socket"];
        // realScale: ширина = реальная рамка на N постов (84/155/226/300/368 мм),
        // высота = 84 мм, шаг постов внутри = ширина/N (посты с равным шагом)
        const bw = real ? frameWcm(items.length) : items.length * 16 * k + 8 * k;
        const bh = real ? frameHcm() : 22 * k;
        const step2 = real ? (bw - 0.8) / items.length : 16 * k;
        const rotB = (rot || 0) + (elem.blockVert ? 90 : 0);
        const tr = rotB ? `rotate(${rotB} ${cx} ${cy})` : null;
        // ГОСТ: групповая розетка (все посты блока — розетки) — концентрические полукруги
        // по числу постов вместо прямоугольника с буквами, максимум 6 колец (тот же предел,
        // что уже есть у самой возможности добавить пост в блок, см. plan-unfold.js p+/p-)
        // в режиме «1:1» физический габарит важнее условного ГОСТ-символа: групповая
        // розетка рисуется настоящей рамкой (её ширина и есть смысл режима), а не
        // концентрическими полукругами — иначе кнопка «1:1» на ГОСТ-стиле (он по
        // умолчанию!) не давала бы вообще никакого эффекта на блоках
        const gostGroup = gost && !real && items.length > 1 && items.every((it) => it === "socket");
        if (gostGroup) {
          const sub = el("g", { class: "ep-plan-gost", stroke: elemColor(elem), transform: `translate(${cx} ${cy})` + (rotB ? ` rotate(${rotB})` : "") });
          let sgn = 1;
          if (dp && dp.nrm) {
            const rad = (rot || 0) * Math.PI / 180;
            sgn = (-Math.sin(rad) * dp.nrm.x + Math.cos(rad) * dp.nrm.y) >= 0 ? 1 : -1;
          }
          const lw = sw * 0.85, r0g = 8 * k, ringGap = 3.4 * k;
          const rings = Math.min(items.length, 6);
          for (let i = 0; i < rings; i++) {
            const r = r0g + i * ringGap;
            sub.appendChild(el("path", { d: `M ${-r} 0 A ${r} ${r} 0 0 ${sgn > 0 ? 1 : 0} ${r} 0`, fill: "none", "stroke-width": lw }));
          }
          const rMax = r0g + (rings - 1) * ringGap;
          sub.appendChild(el("line", { x1: -rMax, y1: 0, x2: rMax, y2: 0, "stroke-width": lw }));
          sub.appendChild(el("line", { x1: 0, y1: sgn * rMax, x2: 0, y2: sgn * (rMax + 6 * k), "stroke-width": lw }));
          if (items.length > 6) sub.appendChild(el("text", { x: 0, y: sgn * (rMax + 13 * k), "font-size": 8 * k, "text-anchor": "middle", "dominant-baseline": "central", class: "ep-plan-gosttxt", fill: elemColor(elem), stroke: "none" }, "×" + items.length));
          grp.appendChild(sub);
          if (bad.has(elem.id)) grp.appendChild(el("circle", Object.assign({ cx: 0, cy: 0, r: rMax * 1.4, class: "ep-plan-warnring", fill: "none", "stroke-width": sw * 0.7 }, { transform: `translate(${cx} ${cy})` + (rotB ? ` rotate(${rotB})` : "") })));
          grp.appendChild(el("circle", Object.assign({ cx: 0, cy: sgn * (rMax + 6 * k), r: 2.6 * k, class: "ep-plan-entrymark" }, { transform: `translate(${cx} ${cy})` + (rotB ? ` rotate(${rotB})` : "") })));
        } else {
          // стиль «Дизайн»: выноска от блока к точке-«плагу» на стене
          if (design && pt && pt.wall && (Math.abs(pt.x - cx) > 0.5 || Math.abs(pt.y - cy) > 0.5)) {
            grp.appendChild(el("line", { x1: pt.x, y1: pt.y, x2: cx, y2: cy, class: "ep-plan-leader", "stroke-width": sw * 0.7 }));
            grp.appendChild(el("circle", { cx: pt.x, cy: pt.y, r: 2.6 * k, class: "ep-plan-walldot" }));
          }
          if (bad.has(elem.id)) grp.appendChild(el("rect", Object.assign({ x: cx - bw / 2 - 4 * k, y: cy - bh / 2 - 4 * k, width: bw + 8 * k, height: bh + 8 * k, rx: 6 * k, class: "ep-plan-warnring", fill: "none", "stroke-width": sw * 0.7 }, tr ? { transform: tr } : {})));
          /* В ГОСТ-стиле рамка блока — КОНТУР, а не залитая пилюля: внутри неё рисуются
             мини-символы ГОСТ тем же цветом линии QF, и на сплошной заливке того же цвета
             они были бы попросту не видны (поймано скриншотом живого прогона). Заодно это
             и правильнее для чертежа: ГОСТ-символ — линия, а не плашка. */
          const miniGost = gost && !real;
          const miniCat = catalog && !real; // «Каталог»: посты — мини-символы каталога в рамке-контуре
          grp.appendChild(el("rect", Object.assign({ x: cx - bw / 2, y: cy - bh / 2, width: bw, height: bh, rx: 5 * k,
            // цвет — ИНЛАЙН-стилем, а не атрибутом: у .ep-plan-blockrect в plan.css задан
            // белый stroke, и правило класса побеждает одноимённый presentation-атрибут
            // (тот же приём уже используется у постов развёртки)
            style: (miniGost || miniCat) ? `fill:none;stroke:${elemColor(elem)}` : `fill:${elemColor(elem)}`,
            class: "ep-plan-blockrect", "stroke-width": sw * 0.7 }, tr ? { transform: tr } : {})));
          const inset = real ? 0.4 : 4 * k;
          const gfs = real ? Math.min(bh * 0.5, step2 * 0.8) : 9 * k;
          /* В ГОСТ-стиле в постах рисуются МИНИ-СИМВОЛЫ ГОСТ (тот же drawGostEl, что у
             отдельно стоящего прибора, с уменьшенным k), а не буквы: в смешанном блоке
             (розетка+выключатель+интернет) буквы «Р В И» на чертеже читаются хуже, чем
             сами символы. Однотипный блок розеток здесь не участвует — у него свой
             ГОСТ-символ концентрическими полукругами (gostGroup выше), и в «1:1» тоже:
             там рисуются реальные «лица» приборов. */
          const radB = rotB * Math.PI / 180;
          items.forEach((it, i) => {
            const pcx = cx - bw / 2 + inset + step2 * i + step2 / 2;
            if (miniGost) {
              // центр поста ПОСЛЕ поворота рамки: сам drawGostEl ставит себе
              // translate+rotate, поэтому оборачивающая группа не нужна (и не нужен
              // отдельный расчёт «внутрь комнаты» — он у него свой, по тому же rotB)
              const rx = cx + (pcx - cx) * Math.cos(radB), ry = cy + (pcx - cx) * Math.sin(radB);
              const pm = it === "switch" ? G.postMeta(elem, i) : null;
              if (drawGostEl(grp, { type: it, keys: pm ? pm.keys : 1 }, rx, ry, rotB, dp, k * 0.6, sw * 0.8, elemColor(elem))) return;
            }
            if (miniCat) {
              const rx = cx + (pcx - cx) * Math.cos(radB), ry = cy + (pcx - cx) * Math.sin(radB);
              const pm = it === "switch" ? G.postMeta(elem, i) : null;
              if (drawCatalogEl(grp, { type: it, keys: pm ? pm.keys : 1, swKind: pm ? pm.swKind : "normal" }, rx, ry, k * 0.78, sw * 0.8, elemColor(elem), { mini: true })) return;
            }
            // у выключателя-поста дописываем клавишность и вид (В2, В2⇄ проходной,
            // В2⇆ перекрёстный) — раньше все посты выглядели одинаково «В», и двухклавишный
            // в блоке было не отличить от однокнопочного
            let gl = (TY[it] || {}).glyph || "?";
            if (it === "switch") {
              const pm2 = G.postMeta(elem, i);
              gl += (pm2.keys > 1 ? String(pm2.keys) : "") + (pm2.swKind === "pass" ? "⇄" : pm2.swKind === "cross" ? "⇆" : "");
            }
            grp.appendChild(el("text", Object.assign({
              x: pcx, y: cy,
              "font-size": gfs, "text-anchor": "middle", "dominant-baseline": "central", class: "ep-plan-elglyph"
            }, tr ? { transform: tr } : {}), gl));
          });
          // метка входа штробы (к какому подрозетнику идёт трасса)
          const eIdx = EP.Plan.Geometry.blockEntryIndex(elem);
          const ex = cx - bw / 2 + inset + step2 * Math.min(eIdx, items.length - 1) + step2 / 2;
          grp.appendChild(el("circle", Object.assign({ cx: ex, cy: cy + bh / 2 + 3 * k, r: 2.6 * k, class: "ep-plan-entrymark" }, tr ? { transform: tr } : {})));
        }
      } else {
        if (bad.has(elem.id)) grp.appendChild(el("circle", { cx, cy, r: r0 * 1.55, class: "ep-plan-warnring", "stroke-width": sw * 0.7 }));
        const colEl = elem.circuitId && circ(elem.circuitId) ? circ(elem.circuitId).color : layerColor2(elem.layer);
        // «1:1» перебивает стиль значков, но ТОЛЬКО у настенных приборов (у них есть
        // физическая рамка); свободные потолочные точки продолжают рисоваться ГОСТ/
        // Дизайн-символом, как раньше — у них габарита не существует
        const realThis = real && !!elem.wallId;
        // «хвостик» потолочного вывода (см. ниже) рисуем сами — стиль «Дизайн» не должен
        // успеть нарисовать для него рамку с выноской
        // 3ф-вывод «пятижилкой» — тоже свободный конец кабеля (хвостик); если выбрана
        // РОЗЕТКА 3ф (elem.threeKind==="socket") — рисуем как обычный прибор, не хвостик
        const tailFree = !elem.wallId && (elem.type === "output" || elem.type === "output24"
          || (elem.type === "output3" && elem.threeKind !== "socket"));
        const controlSymbol = elem.type === "zigbee" || elem.type === "relay";
        const drewGost = !controlSymbol && !realThis && gost && drawGostEl(grp, elem, cx, cy, rot, dp, k, sw, colEl);
        const drewDesign = !controlSymbol && !realThis && !drewGost && !tailFree && design && drawDesignEl(grp, elem, pt, cx, cy, k, sw, colEl, (TY[elem.type] || {}).glyph || "?");
        const drewCat = !realThis && !drewGost && !drewDesign && (catalog || controlSymbol) && drawCatalogEl(grp, elem, cx, cy, k, sw, colEl);
        // Свободный (потолочный) «Вывод»/«Вывод 24В» — ВСЕГДА «хвостик»: точка + короткий
        // волнистый конец провода, независимо от стиля значков (просьба пользователя:
        // «возможность с потолка вывода 24в в виде хвостика»). Раньше хвостик рисовался
        // ТОЛЬКО в ГОСТ-стиле (drawGostEl), а в «Простом»/«Дизайне» это была обычная
        // пилюля с буквой — на потолке она читалась как светильник, а не как вывод.
        if (tailFree && !drewGost && !drewCat) {
          const rd = 2.6 * k, len = 12 * k, amp = 3 * k;
          grp.appendChild(el("circle", { cx, cy, r: rd, fill: colEl, "stroke-width": 0 }));
          grp.appendChild(el("path", {
            d: `M ${cx} ${cy + rd} Q ${cx + amp} ${cy + rd + len * 0.28} ${cx} ${cy + rd + len * 0.55} Q ${cx - amp} ${cy + rd + len * 0.82} ${cx} ${cy + rd + len}`,
            fill: "none", stroke: colEl, "stroke-width": sw * 0.8, "stroke-linecap": "round", class: "ep-plan-tail"
          }));
          const tailLbl = elem.type === "output24" ? (G.lvPrefix(elem) || "24В") : (elem.type === "output3" ? "3ф · 5×" : "");
          if (tailLbl) grp.appendChild(el("text", { x: cx + rd + 3 * k, y: cy - rd, "font-size": 8 * k, fill: colEl, class: "ep-plan-tailtxt" }, tailLbl));
        } else if (!drewGost && !drewDesign && !drewCat) {
          if (realThis) {
            // РЕАЛЬНАЯ рамка одного поста 84×84 мм, повёрнутая вдоль стены. На плане прибор
            // виден СВЕРХУ, поэтому «лицо» (гнёзда/клавиши) здесь не рисуем — оно во
            // фронтальном виде (развёртка); тут нужен именно верный ГАБАРИТ.
            const fw = frameWcm(1), fh = frameHcm();
            const trS = rot ? `rotate(${rot} ${cx} ${cy})` : null;
            grp.appendChild(el("rect", Object.assign({ x: cx - fw / 2, y: cy - fh / 2, width: fw, height: fh, rx: 0.6, fill: colEl, class: "ep-plan-blockrect", "stroke-width": sw * 0.7 }, trS ? { transform: trS } : {})));
            grp.appendChild(el("text", Object.assign({ x: cx, y: cy, "font-size": fh * 0.5, "text-anchor": "middle", "dominant-baseline": "central", class: "ep-plan-elglyph" }, trS ? { transform: trS } : {}), (TY[elem.type] || {}).glyph || "?"));
          } else {
            grp.appendChild(el("circle", { cx, cy, r: r0, fill: colEl, "stroke-width": sw * 0.7 }));
            grp.appendChild(el("text", { x: cx, y: cy, "font-size": 10 * k, "text-anchor": "middle", "dominant-baseline": "central", class: "ep-plan-elglyph" }, (TY[elem.type] || {}).glyph || "?"));
          }
        }
      }
      if (elem.status === "mounted") grp.appendChild(el("text", { x: cx + r0, y: cy - r0, "font-size": 10 * k, class: "ep-plan-eldone" }, "✓"));
      else if (elem.status === "work") grp.appendChild(el("text", { x: cx + r0, y: cy - r0, "font-size": 10 * k, class: "ep-plan-elwork" }, "◐"));
      else if (montage && elem.status !== "existing") grp.appendChild(el("circle", { cx: cx + r0, cy: cy - r0 - 3 * k, r: 3 * k, class: "ep-plan-elplan", "stroke-width": 1.2 * k }));
      // QF-подпись линии (обозначение автомата) над точкой; lodQf — скрыта на сильном отдалении
      if (qfOn) {
        const cc = circ(elem.circuitId);
        if (cc) grp.appendChild(el("text", { x: cx, y: cy - r0 - 5 * k, "font-size": 9 * k, "text-anchor": "middle", class: "ep-plan-qf", fill: cc.color }, cc.name));
      }
      // подпись высоты установки (h=NNN, см) под маркером — только у настенных точек
      // (у свободного света/ТП/распайки высота = потолок, подпись не нужна). Текст НЕ
      // повёрнут (всегда читается), опущен ниже маркера, как на проф. чертеже.
      // lodDims — на отдалении скрыта (первой начинает наслаиваться на соседей).
      if (lodDims && elem.wallId && elem.type !== "junction" && elem.height != null) {
        // elem.hOff — сдвиг подписи в РЕАЛЬНЫХ см (ставится тягой в режиме ⟷): на плотном
        // участке подпись налезает на соседний блок, и её нужно отвести. В см, а не в
        // экранных px, чтобы позиция не «плыла» при зуме (тот же принцип, что у выноса цепочки).
        const below = (elem.type === "block" ? 15 * k : r0 + 2 * k);
        const ho = elem.hOff || { x: 0, y: 0 };
        grp.appendChild(el("text", { x: cx + (ho.x || 0), y: cy + below + 7 * k + (ho.y || 0), "font-size": 8.5 * k, "text-anchor": "middle", "dominant-baseline": "central", class: "ep-plan-hlabel" }, "h=" + Math.round(elem.height)));
      }
      if (elem.type === "zigbee" || elem.type === "relay") {
        grp.appendChild(el("text", { x: cx + 15 * k, y: cy + 3 * k, "font-size": 8 * k,
          "text-anchor": "start", class: "ep-plan-hlabel" }, G.zigbeeLabel(project, elem)));
      }
      if (circDim(elem.circuitId)) grp.setAttribute("opacity", DIM_OP); // solo другой линии — приглушить точку
      g.appendChild(grp);
    });
    pruneCache(nc.els, seenEls);
    pruneCache(nc.routes, seenRoutes);
    // пунктир: какой выключатель к какой лампе/выводу идёт (по линии QF или назначено вручную).
    // Цепочка проходных/перекрёстных: провод к СЛЕДУЮЩЕМУ звену (chainNext) —
    // к лампе идёт только ОТ ПОСЛЕДНЕГО звена (без chainNext), не от каждого.
    // Многоклавишный обычный выключатель — своя связь на каждую клавишу.
    if (!only && layerOn(project, "light") && (!printMode || ui.showLinks)) {
      /* Пунктир «что чем управляется» нужен, ПОКА НЕТ ТРАСС: по нему видно, что клавиша уже
         назначена. Когда трассы построены, тот же путь показывает настоящий кабель, а веер
         пунктиров от каждого выключателя ко всем его светильникам только забивал план
         (на типовой квартире — три десятка лишних линий поверх трасс). Поэтому у точки,
         к которой уже пришла трасса, пунктир показывается только пока она сама или её цель
         открыты в редакторе — «покажи, чем управляет эта клавиша». */
      const tags = printMode ? project.lightTags : selId && EP.Plan.Export?.numbered(project);
      const links = printMode ? project.lightLabels : tags && G.lightLabels(project, tags, selId);
      const arrow = (a, b, color) => {
        const len = G.dist(a, b);
        if (len < 12 * k) return;
        const x = (a.x + b.x) / 2, y = (a.y + b.y) / 2;
        const dx = (b.x - a.x) * k / len, dy = (b.y - a.y) * k / len;
        const point = side => [x - 5 * dx - side * dy, y - 5 * dy + side * dx].join(",");
        g.appendChild(el("polygon", { points: [point(-4), [x + 5 * dx, y + 5 * dy].join(","), point(4)].join(" "),
          fill: color, "pointer-events": "none", class: "ep-plan-flow" }));
      };
      const linkRouted = new Set();
      if (layerOn(project, "routes")) (project.routes || []).forEach((r) => { if (r.fromId) linkRouted.add(r.fromId); });
      (project.elements || []).forEach((elem) => {
        // связь «управляет светом» рисуем и у ДАТЧИКОВ движения/освещённости — они
        // назначаются на лампу/подсветку тем же targetIds, что клавиши выключателя
        // (просьба пользователя), поэтому и пунктир к цели тот же
        const TYr = (EP.Plan.Elements && EP.Plan.Elements.TYPES) || {};
        if (elem.type !== "switch" && !(TYr[elem.type] && TYr[elem.type].targets)) return;
        if (!links?.has(elem.id) && elem.type !== "zigbee" && linkRouted.has(elem.id) && selId !== elem.id
            && !(selId && (G.allTargetIds(elem).indexOf(selId) >= 0 || elem.chainNext === selId))) return;
        if (circHidden(elem.circuitId)) return; // связь скрытой линии не рисуем
        const a = G.elemDrawPoint(project, elem);
        if (!a) return;
        const dimSw = circDim(elem.circuitId);
        const swLine = (attrs) => el("line", dimSw ? Object.assign({ opacity: DIM_OP }, attrs) : attrs);
        const col = elem.circuitId && circ(elem.circuitId) ? circ(elem.circuitId).color : layerColor2("light");
        if (elem.chainNext) {
          const nextEl = (project.elements || []).find((e) => e.id === elem.chainNext);
          const b = nextEl && G.elemDrawPoint(project, nextEl);
          if (b) {
            g.appendChild(swLine({ x1: a.x, y1: a.y, x2: b.x, y2: b.y, class: "ep-plan-swchain", stroke: col,
              "stroke-width": links?.has(elem.id) ? 1.6 * k : sw * 0.6, style: "stroke-dasharray:none;opacity:0.9" }));
            arrow(a, b, col);
          }
          return; // не последнее звено — к лампе не рисуем, это сделает последнее
        }
        const keys = elem.swKind === "dimmer" ? 1 : Math.max(1, elem.keys || 1);
        for (let ki = 0; ki < keys; ki++) {
          // ЦЕЛЕЙ у клавиши может быть НЕСКОЛЬКО (просьба пользователя: «с одной клавиши
          // включать 2 трансформатора, или одно питание сразу на три») — пунктир рисуем
          // к КАЖДОЙ; список отдаёт G.switchTargets (ручные все, иначе одна авто-цель)
          // Цель клавиши — точка «Вывод 24В» И в проекте есть трансформаторный щит:
          // физразводка 24В идёт НЕ напрямую, а через щит — клавиша коммутирует 220В
          // на первичку трансформатора (выключатель→щит), со вторички 24В на точку
          // (щит→точка). Рисуем ДВУМЯ пунктирами, как у ленты. Обычная лампа/220В-вывод —
          // напрямую, как раньше (каждая клавиша решается по типу СВОЕЙ цели, так что
          // на многоклавишном выключателе одна клавиша может идти на 24В через щит,
          // а другая — прямо на свет 220В).
          const targets = elem.type === "zigbee" ? G.zigbeeRelays(project, elem) : G.switchTargets(project, elem, ki);
          let drewAny = false;
          targets.forEach((target) => {
            const b = target && G.elemDrawPoint(project, target);
            if (!b) return;
            drewAny = true;
            // из нескольких трансформаторных щитов берём БЛИЖАЙШИЙ К ЦЕЛИ — тот же, что
            // выберет трассировка для этой точки (routeGroups/build24Legs), иначе пунктир
            // показывал бы не тот щит, через который реально пойдёт кабель
            const trafos = G.isLv(target) ? (project.panels || []).filter((pn) => pn.transformer) : [];
            const tx24 = trafos.length ? trafos.slice().sort((x, y) => G.dist(b, x) - G.dist(b, y))[0] : null;
            if (tx24) {
              g.appendChild(swLine({ x1: a.x, y1: a.y, x2: tx24.x, y2: tx24.y, class: "ep-plan-swlink", stroke: col, "stroke-width": sw * 0.5 }));
              g.appendChild(swLine({ x1: tx24.x, y1: tx24.y, x2: b.x, y2: b.y, class: "ep-plan-swlink", stroke: col, "stroke-width": sw * 0.5 }));
            } else {
              const active = links?.has(elem.id);
              const ink = active && keys > 1 ? ["#0369a1", "#b45309", "#7e22ce"][ki] || col : col;
              g.appendChild(swLine({ x1: a.x, y1: a.y, x2: b.x, y2: b.y, class: "ep-plan-swlink",
                stroke: ink, "stroke-width": active ? 1.2 * k : sw * 0.5,
                style: active ? "opacity:.85;stroke-dasharray:" + ["7 4", "2 4", "8 3 2 3"][ki] : "" }));
              if (active) arrow(a, b, ink);
            }
          });
          if (drewAny) continue;
          // нет лампы/вывода той же линии — пробуем светодиодную ленту. Если в проекте
          // есть щит с трансформатором (panel.transformer) — ведём ДВУМЯ отрезками
          // (выключатель→щит, щит→лента), иначе прямой линией (нет отдельного щита слаботочки).
          const ledT = G.switchLedTarget(project, elem, ki);
          if (!ledT) continue;
          const lw = G.wallById(project, ledT.wallId);
          const mid = lw && G.pointAtOffset(lw, (ledT.offsetA + ledT.offsetB) / 2);
          if (!mid) continue;
          const txPanel = (project.panels || []).find((pn) => pn.transformer);
          if (txPanel) {
            g.appendChild(el("line", { x1: a.x, y1: a.y, x2: txPanel.x, y2: txPanel.y, class: "ep-plan-swlink", stroke: col, "stroke-width": sw * 0.5 }));
            g.appendChild(el("line", { x1: txPanel.x, y1: txPanel.y, x2: mid.x, y2: mid.y, class: "ep-plan-swlink", stroke: col, "stroke-width": sw * 0.5 }));
          } else {
            g.appendChild(el("line", { x1: a.x, y1: a.y, x2: mid.x, y2: mid.y, class: "ep-plan-swlink", stroke: col, "stroke-width": sw * 0.5 }));
          }
        }
      });
      if (!printMode && links?.size) (project.elements || []).forEach(e => {
        const caption = links.get(e.id);
        if (!caption || circHidden(e.circuitId)) return;
        const pt = G.elemDrawPoint(project, e);
        if (!pt) return;
        g.appendChild(el("text", { x: pt.x, y: pt.y - 24 * k, "text-anchor": "middle",
          "font-size": 11 * k, "font-weight": "bold", fill: "#132e52", stroke: "#fff",
          "stroke-width": 3 * k, "paint-order": "stroke", "pointer-events": "none", class: "ep-plan-keytag" },
          (tags.get(e.id) || "") + " " + caption));
      });
    }
    const pbox = project.settings && project.settings.panelBox;
    // в живом слое — только щиты области (щит на сдвигаемой стене едет вместе с ней)
    (only ? (project.panels || []).filter((pn) => inSet(only.panels, pn.id)) : (project.panels || [])).forEach((pn) => {
      // габарит щита = реальный корпус (мм→см), иначе типовой квадрат
      const wc = pbox && pbox.wmm ? pbox.wmm / 10 : 28;
      const hc = pbox && pbox.hmm ? pbox.hmm / 10 : 20;
      const grp = el("g", { class: "ep-plan-panel" + (pn.id === selId ? " is-sel" : ""), "data-pn": pn.id });
      grp.appendChild(el("rect", { x: pn.x - wc / 2, y: pn.y - hc / 2, width: wc, height: hc, rx: 2, "stroke-width": sw * 0.8 }));
      if (catalog) {
        // «Каталог»: распределительный щит — рамка с молнией
        const m = Math.min(wc, hc) * 0.32;
        grp.appendChild(el("path", { d: `M${pn.x + m * 0.3} ${pn.y - m} L${pn.x - m * 0.45} ${pn.y + m * 0.1} L${pn.x + m * 0.35} ${pn.y + m * 0.1} L${pn.x - m * 0.3} ${pn.y + m}`, class: "ep-plan-panelbolt", fill: "none", "stroke-width": sw * 0.9, "stroke-linejoin": "round", "stroke-linecap": "round" }));
      } else if (gost) {
        // ГОСТ: щиток — прямоугольник, половина закрашена (по диагонали)
        grp.appendChild(el("path", { d: `M${pn.x - wc / 2} ${pn.y + hc / 2} L${pn.x + wc / 2} ${pn.y + hc / 2} L${pn.x + wc / 2} ${pn.y - hc / 2} Z`, class: "ep-plan-panelhalf" }));
      } else {
        grp.appendChild(el("text", { x: pn.x, y: pn.y, "font-size": 12 * k, "text-anchor": "middle", "dominant-baseline": "central", class: "ep-plan-elglyph" }, "Щ"));
      }
      if (pbox && pbox.modules && lodQf) grp.appendChild(el("text", { x: pn.x, y: pn.y + hc / 2 + 7 * k, "font-size": 8 * k, "text-anchor": "middle", class: "ep-plan-dim" }, pbox.modules + " мод"));
      // АВР (автоматический ввод резерва) — короткая метка у щита: узел заметный,
      // и по плану сразу видно, в каком щите он стоит
      if (pn.avr && labelsOn) grp.appendChild(el("text", { x: pn.x, y: pn.y - hc / 2 - 4 * k, "font-size": 8.5 * k, "text-anchor": "middle", class: "ep-plan-qf", fill: "#f59e0b" }, "АВР"));
      // охранная панель — метка «ОХР» (над АВР, если оба)
      if (pn.security && labelsOn) grp.appendChild(el("text", { x: pn.x, y: pn.y - hc / 2 - (pn.avr ? 13 : 4) * k, "font-size": 8.5 * k, "text-anchor": "middle", class: "ep-plan-qf", fill: "#ef4444" }, "ОХР"));
      g.appendChild(grp);
    });

    // ---------- свои размеры ----------
    // «Вынести размер и подвинуть» — отрезок между двумя точками, размерная линия
    // вынесена на off перпендикулярно, к точкам идут выносные линии. Гейтится слоем
    // «Размеры» (dims) наравне с автоматической цепочкой — это те же размеры, просто
    // поставленные руками.
    if (dimsOn) {
      (project.dims || []).forEach((d) => {
        if (only && !inSet(only.dims, d.id)) return;
        const gm = EP.Plan.Geometry.dimGeom(d);
        if (!gm) return;
        const grp = el("g", { class: "ep-plan-udim", "data-dm": d.id });
        const ext = 4 * k;                     // выносная линия чуть заходит за размерную
        const beyond = (P, S) => ({ x: P.x + gm.n.x * Math.sign(d.off || 1) * S, y: P.y + gm.n.y * Math.sign(d.off || 1) * S });
        grp.appendChild(el("line", { x1: d.a.x, y1: d.a.y, x2: beyond(gm.A, ext).x, y2: beyond(gm.A, ext).y, class: "ep-plan-udimext", "stroke-width": sw * 0.3 }));
        grp.appendChild(el("line", { x1: d.b.x, y1: d.b.y, x2: beyond(gm.B, ext).x, y2: beyond(gm.B, ext).y, class: "ep-plan-udimext", "stroke-width": sw * 0.3 }));
        grp.appendChild(el("line", { x1: gm.A.x, y1: gm.A.y, x2: gm.B.x, y2: gm.B.y, class: "ep-plan-udimline", "stroke-width": sw * 0.4 }));
        const tk = 4 * k;
        [gm.A, gm.B].forEach((P) => grp.appendChild(el("line", {
          x1: P.x - gm.n.x * tk, y1: P.y - gm.n.y * tk, x2: P.x + gm.n.x * tk, y2: P.y + gm.n.y * tk,
          class: "ep-plan-udimline", "stroke-width": sw * 0.4
        })));
        const selD = ui && ui.selectedDimId === d.id;
        if (selD) grp.appendChild(el("circle", { cx: gm.grip.x, cy: gm.grip.y, r: 5 * k, class: "ep-plan-udimgrip" }));
        grp.appendChild(el("text", {
          x: gm.mid.x + gm.n.x * Math.sign(d.off || 1) * 7 * k, y: gm.mid.y + gm.n.y * Math.sign(d.off || 1) * 7 * k,
          class: "ep-plan-udimtext" + (selD ? " is-sel" : ""), "font-size": 9.5 * k,
          "text-anchor": "middle", "dominant-baseline": "middle"
        }, EP.Plan.Geometry.fmtLen(gm.len)));
        g.appendChild(grp);
      });
    }

    // ---------- заметки/выноски ----------
    // Монтажная записка на плане: «здесь штробить нельзя», «согласовать с заказчиком».
    // Рисуется ПОСЛЕ точек и трасс (поверх всего) — её должно быть видно всегда;
    // за слоем «Подписи» намеренно НЕ гейтится: заметку пишут именно чтобы её увидели.
    // Многострочный текст — <tspan> по строкам (перенос по \n, как ввёл пользователь).
    (project.notes || []).forEach((nt) => {
      if (only && !inSet(only.notes, nt.id)) return;
      const txt = String(nt.text || "").trim();
      if (!txt) return;
      const grp = el("g", { class: "ep-plan-note", "data-nt": nt.id });
      if (nt.ax != null && nt.ay != null) {
        grp.appendChild(el("line", { x1: nt.x, y1: nt.y, x2: nt.ax, y2: nt.ay, class: "ep-plan-noteline", "stroke-width": sw * 0.8 }));
        grp.appendChild(el("circle", { cx: nt.ax, cy: nt.ay, r: 3 * k, class: "ep-plan-notetip" }));
      }
      const lines = txt.split("\n").slice(0, 6);
      const t = el("text", { x: nt.x, y: nt.y, "font-size": 9 * k, class: "ep-plan-notetext" });
      lines.forEach((ln, i) => t.appendChild(el("tspan", { x: nt.x, dy: i ? 11 * k : 0 }, ln)));
      grp.appendChild(t);
      g.appendChild(grp);
    });

    // рулетка
    const r = !only && ui && ui.ruler;
    if (r && r.a) {
      g.appendChild(el("circle", { cx: r.a.x, cy: r.a.y, r: CFG.pointPx * k, class: "ep-plan-rulerpt" }));
      if (r.b) {
        g.appendChild(el("line", { x1: r.a.x, y1: r.a.y, x2: r.b.x, y2: r.b.y, class: "ep-plan-ruler", "stroke-width": sw }));
        g.appendChild(el("circle", { cx: r.b.x, cy: r.b.y, r: CFG.pointPx * k, class: "ep-plan-rulerpt" }));
        g.appendChild(el("text", {
          x: (r.a.x + r.b.x) / 2, y: (r.a.y + r.b.y) / 2 - off / 2,
          class: "ep-plan-rulertext", "font-size": fs, "text-anchor": "middle"
        }, EP.Plan.Geometry.fmtLen(EP.Plan.Geometry.dist(r.a, r.b))));
      }
    }
    reconcile(gOut, outNodes);
  }

  // ---------- «подъём» объекта на время тяги ----------
  /* Жёсткий перенос (комната целиком со всем, что в ней; пустота; заметка; мебель) раньше
     перерисовывал сцену на КАЖДОМ кадре тяги: пересборка самой комнаты, её соседей, точек на
     её стенах, плюс пересчёт стилей, раскладка и перерисовка ВСЕГО svg — на большой квартире
     120-230 мс на кадр (CPU ×4), то есть 4-8 кадров в секунду. Теперь на старте тяги узлы
     объекта КОПИРУЮТСЯ в отдельный прозрачный svg поверх холста (свой композитный слой,
     will-change), оригиналы прячутся, и каждый кадр меняется ТОЛЬКО CSS-transform этого
     слоя: браузер сдвигает готовую картинку, не трогая DOM, стили и отрисовку. На
     отпускании слой снимается, и сцена рисуется один раз — уже в новом положении.
     Маски вырезов проёмов у копий переименовываются: иначе url(#id) нашёл бы маску
     оригинала, а он на время тяги спрятан. */
  const lifts = new WeakMap(); // canvas -> { px, nodes, k }
  // копия холста для тяги — тот же бокс, что у основного svg: он шире экрана на запас
  // (overscan, plan-canvas.js placeSvg), и viewBox описывает именно этот бокс
  function copyBox(src, dst) {
    ["left", "top", "width", "height"].forEach((k) => { if (dst.style[k] !== src.style[k]) dst.style[k] = src.style[k]; });
  }
  function liftForDrag(canvas, selectors) {
    dropLift(canvas);
    const svg = canvas && canvas.svg;
    if (!svg || !svg.parentNode || !svg.querySelectorAll) return false;
    const found = [];
    (selectors || []).forEach((sel) => { try { svg.querySelectorAll(sel).forEach((n) => { if (found.indexOf(n) === -1) found.push(n); }); } catch (e) {} });
    // вложенный узел, чей предок уже выбран, — копируется вместе с предком
    const nodes = found.filter((n) => !found.some((m) => m !== n && m.contains(n)));
    if (!nodes.length) return false;
    nodes.sort((a, b) => (a.compareDocumentPosition(b) & 4 ? -1 : 1)); // порядок документа = порядок перекрытия
    const px = el("svg", { class: "ep-plan-svg ep-plan-dragproxy", viewBox: svg.getAttribute("viewBox") || "", "aria-hidden": "true" });
    copyBox(svg, px);
    nodes.forEach((n) => {
      const c = n.cloneNode(true);
      c.querySelectorAll("mask[id]").forEach((m) => {
        const old = m.getAttribute("id"), nu = old + "-lift";
        m.setAttribute("id", nu);
        c.querySelectorAll("[mask]").forEach((x) => { if (x.getAttribute("mask") === "url(#" + old + ")") x.setAttribute("mask", "url(#" + nu + ")"); });
      });
      px.appendChild(c);
      n.setAttribute("visibility", "hidden");
    });
    svg.parentNode.appendChild(px);
    lifts.set(canvas, { px, nodes, k: canvas.cmPerPx() || 1 });
    return true;
  }
  function moveLift(canvas, dxCm, dyCm) {
    const L = lifts.get(canvas);
    if (!L) return false;
    L.px.style.transform = "translate(" + (dxCm / L.k) + "px," + (dyCm / L.k) + "px)";
    return true;
  }
  function dropLift(canvas) {
    const L = canvas && lifts.get(canvas);
    if (!L) return;
    lifts.delete(canvas);
    if (L.px.parentNode) L.px.parentNode.removeChild(L.px);
    L.nodes.forEach((n) => n.removeAttribute("visibility"));
  }
  const isLifted = (canvas) => !!(canvas && lifts.get(canvas));

  // ---------- «живой слой» на время НЕжёсткой тяги ----------
  /* Подъём (выше) годится, когда объект едет целиком. Стена или угол комнаты, проём вдоль
     стены, конец перегородки, излом трассы, вынос размера — меняют ФОРМУ, готовую картинку
     тут не сдвинешь. Раньше такие тяги перерисовывали сцену на каждом кадре: проход по всем
     комнатам, точкам и трассам (подписи кэша), замена изменившихся узлов в общем svg — и
     браузер заново красил слой со всей квартирой. Замер (7 комнат, CPU ×4): тяга стены —
     22-33 рывка на 140 кадров; на большой квартире хуже, цена росла с её размером.
     Теперь на старте тяги затронутые узлы в основном svg прячутся, а поверх холста
     появляется отдельный svg (свой композитный слой), в который ТЕМ ЖЕ рендером рисуется
     только область тяги (ui.only). Основная сцена до отпускания не трогается вовсе, цена
     кадра от размера квартиры не зависит. На отпускании слой снимается, сцена рисуется
     один раз.
     scope — что перерисовывать: { walls, fills, chains, leds, elOwners — id комнат; ops —
     владельцы стен ("<id комнаты>" | "beam:<id>"); els, routes, dims, notes, panels — id объектов;
     beams, underlay — флаги }. Значения — массивы или Set. */
  const lives = new WeakMap(); // canvas -> { px, lc, hidden, scope }
  const LIVE_SETS = ["walls", "fills", "chains", "leds", "elOwners", "ops", "els", "routes", "dims", "notes", "panels"];
  const LIVE_SEL = { walls: "data-rw", fills: "data-room", chains: "data-rc", leds: "data-ledo", elOwners: "data-eo", ops: "data-opo", els: "data-e", routes: "data-r", dims: "data-dm", notes: "data-nt", panels: "data-pn" };
  function liveHide(canvas, L, scope) {
    const svg = canvas.svg;
    const hide = (n) => { if (n && L.hidden.indexOf(n) === -1) { n.setAttribute("visibility", "hidden"); L.hidden.push(n); } };
    LIVE_SETS.forEach((key) => {
      (scope[key] || []).forEach((id) => {
        try { svg.querySelectorAll("[" + LIVE_SEL[key] + '="' + String(id).replace(/["\\]/g, "") + '"]').forEach(hide); } catch (e) {}
      });
    });
    if (scope.beams) svg.querySelectorAll('[data-wp="beams"]').forEach(hide);
    if (scope.underlay && canvas.layers.underlay) hide(canvas.layers.underlay);
  }
  function liveMerge(L, scope) {
    LIVE_SETS.forEach((key) => { (scope[key] || []).forEach((id) => { (L.scope[key] || (L.scope[key] = new Set())).add(id); }); });
    if (scope.beams) L.scope.beams = true;
    if (scope.underlay) L.scope.underlay = true;
  }
  function liveBegin(canvas, scope) {
    liveEnd(canvas); dropLift(canvas);
    const svg = canvas && canvas.svg;
    if (!svg || !svg.parentNode || !svg.querySelectorAll || !scope) return false;
    const px = el("svg", { class: "ep-plan-svg ep-plan-dragproxy", viewBox: svg.getAttribute("viewBox") || "", "aria-hidden": "true" });
    copyBox(svg, px);
    const layers = { underlay: el("g", { "data-l": "underlay" }), rooms: el("g", { "data-l": "rooms" }), overlay: el("g", { "data-l": "overlay" }) };
    px.appendChild(layers.underlay); px.appendChild(layers.rooms); px.appendChild(layers.overlay);
    const lc = { svg: px, layers, cmPerPx: () => canvas.cmPerPx(), live: true };
    const L = { px, lc, hidden: [], scope: {} };
    liveMerge(L, scope);
    lives.set(canvas, L);
    liveHide(canvas, L, scope);
    svg.parentNode.appendChild(px);
    return true;
  }
  // расширить область на ходу (проём перевесили на другую стену — нужны и её стены)
  function liveAdd(canvas, scope) {
    const L = canvas && lives.get(canvas);
    if (!L || !scope) return false;
    liveMerge(L, scope); liveHide(canvas, L, scope);
    return true;
  }
  function liveDraw(canvas, project, ui) {
    const L = canvas && lives.get(canvas);
    if (!L) return false;
    const vb = canvas.svg.getAttribute("viewBox") || "";
    if (L.px.getAttribute("viewBox") !== vb) { L.px.setAttribute("viewBox", vb); copyBox(canvas.svg, L.px); }
    draw(L.lc, project, Object.assign({}, ui || {}, { only: L.scope, idSuffix: "-live" }));
    return true;
  }
  function liveEnd(canvas) {
    const L = canvas && lives.get(canvas);
    if (!L) return false;
    lives.delete(canvas);
    if (L.px.parentNode) L.px.parentNode.removeChild(L.px);
    L.hidden.forEach((n) => n.removeAttribute("visibility"));
    return true;
  }
  const isLive = (canvas) => !!(canvas && lives.get(canvas));

  // ---------- живой предпросмотр снапа (наведение мышью/пером до тапа) ----------
  // Отдельный узел в overlay, обновляется атрибутами БЕЗ полного renderScaled —
  // тот же принцип, что и тяга (см. CLAUDE.md: во время движения — только
  // transform/атрибуты, полный рендер только на дискретных событиях).
  // drawScaled() чистит весь overlay — узел сам пересоздаётся при следующем hover.
  function hoverPreview(canvas, sp, k) {
    const g = canvas.layers.overlay;
    let hg = g.querySelector("#ep-plan-hoverprev");
    if (!hg) { hg = el("g", { id: "ep-plan-hoverprev" }); g.appendChild(hg); }
    clear(hg);
    if (sp.snapped) {
      const v = canvas.getView();
      hg.appendChild(el("line", { x1: sp.x, y1: v.y, x2: sp.x, y2: v.y + v.h, class: "ep-plan-snapguide", "stroke-width": k }));
      hg.appendChild(el("line", { x1: v.x, y1: sp.y, x2: v.x + v.w, y2: sp.y, class: "ep-plan-snapguide", "stroke-width": k }));
    }
    hg.appendChild(el("circle", { cx: sp.x, cy: sp.y, r: (sp.snapped ? 7 : 5) * k, class: "ep-plan-hovercross" + (sp.snapped ? " is-snapped" : "") }));
  }
  function clearHoverPreview(canvas) {
    const hg = canvas.layers.overlay.querySelector("#ep-plan-hoverprev");
    if (hg && hg.parentNode) hg.parentNode.removeChild(hg);
  }

  // ---------- превью символа для палитры (СТРОКА, не DOM) ----------
  // Палитра 🔌 показывала букву-глиф («Р», «ВК»), а на план ложился совсем другой
  // символ — по нему и приходилось узнавать прибор. Здесь тот же ЕДИНЫЙ источник
  // геометрии (deviceFace + FACE_STYLE + FRAME_MM), что у плана/развёртки/PDF,
  // просто отрисованный в самостоятельный <svg> строкой: палитру собирает
  // plan-elements.js из HTML-строк, DOM-узлы туда не отдать.
  // ОГРАНИЧЕНИЕ (осознанное): превью рисует прибор «в лицо» (как в «Дизайне»/«1:1»),
  // а не в текущем settings.symbolStyle — ГОСТ-значок это вид СВЕРХУ, в кнопке 44×44
  // он читается хуже буквы. Узнаваемость типа прибора важнее совпадения со стилем.
  const escS = (s) => String(s == null ? "" : s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  function facePrims(prim) {
    let out = "";
    (prim || []).forEach((o) => {
      const st = FACE_STYLE[o.cls] || {};
      const at = `fill="${st.fill || "none"}" stroke="${st.stroke || "none"}" stroke-width="${st.sw || 0}"`;
      if (o.t === "rect") out += `<rect x="${o.x}" y="${o.y}" width="${o.w}" height="${o.h}" rx="${o.rx || 0}" ${at}/>`;
      else if (o.t === "circle") out += `<circle cx="${o.cx}" cy="${o.cy}" r="${o.r}" ${at}/>`;
      else if (o.t === "line") out += `<line x1="${o.x1}" y1="${o.y1}" x2="${o.x2}" y2="${o.y2}" fill="none" stroke="${st.stroke || "none"}" stroke-width="${st.sw || 0}"/>`;
      else if (o.t === "path") out += `<path d="${o.d}" ${at}/>`;
      else if (o.t === "text") out += `<text x="${o.x || 0}" y="${o.y || 0}" font-size="${o.s || 12}" text-anchor="middle" dominant-baseline="central" fill="#0f172a">${escS(o.txt)}</text>`;
    });
    return out;
  }
  // opts: { glyph, free, color, keys } — free-типы (свет/трек/ТП/распайка) на плане
  // рисуются кружком с буквой, у них «лица» нет и рамки поста тоже.
  function symbolPreviewSvg(type, opts) {
    const o = opts || {}, col = o.color || "#94a3b8";
    const prim = deviceFace(type, o.keys) || [];
    const hasFace = prim.some((x) => x.cls !== "post");
    let body;
    if (o.free) {
      body = `<circle cx="0" cy="0" r="34" fill="${col}" fill-opacity=".22" stroke="${col}" stroke-width="4"/>`
        + `<text x="0" y="2" font-size="34" text-anchor="middle" dominant-baseline="central" fill="${col}">${escS(o.glyph || "")}</text>`;
    } else {
      // рамка прибора реальных пропорций (FRAME_H_MM), красится как на плане — по линии/слою
      const w = FRAME_H_MM;
      body = `<rect x="${-w / 2}" y="${-w / 2}" width="${w}" height="${w}" rx="6" fill="${col}" fill-opacity=".16" stroke="${col}" stroke-width="4"/>`
        + (hasFace ? facePrims(prim)
          : `<text x="0" y="2" font-size="30" text-anchor="middle" dominant-baseline="central" fill="${col}">${escS(o.glyph || "")}</text>`);
    }
    return `<svg class="ep-plan-symprev" viewBox="-50 -50 100 100" aria-hidden="true">${body}</svg>`;
  }

  EP.Plan = EP.Plan || {};
  EP.Plan.Render = { symbolSvg, drawCatalogEl, CAT_TYPES,
    draw, drawScaled, CFG, hoverPreview, clearHoverPreview,
    liftForDrag, moveLift, dropLift, isLifted, reconcile,
    liveBegin, liveAdd, liveDraw, liveEnd, isLive,
    // как трасса НАРИСОВАНА на этом холсте (после разноса пучка) — для попадания пальцем
    routeDisplay: (canvas, id) => { const c = canvas && nodeCache.get(canvas); return c && c.disp ? (c.disp.get(id) || null) : null; },
    // правило «видно на плане» — общее для рисования и хит-тестов (см. SHOWN)
    shown,
    // реальные габариты и «лица» приборов — общие для плана, развёртки, PDF и DXF.
    // Сами таблицы FRAME_MM/FRAME_H_MM наружу не отдаём: снаружи их не читал никто,
    // ширина и высота рамки берутся через frameWmm/frameWcm/frameHcm (там же
    // экстраполяция на 6+ постов, мимо которой сырая таблица прошла бы молча).
    POST_MM, frameWmm, frameWcm, frameHcm, deviceFace, FACE_STYLE, CM_PER_PX_1TO1,
    symbolPreviewSvg,
    // лесенка цифр размерной цепочки — та же раскладка нужна хит-тесту двойного тапа
    // (plan-rooms.js): зона тапа стоит там, где видна цифра, а не на линии цепочки
    chainRows, chainLabelOff, kBucketOf, kBucketHi, textW
  };
})();
