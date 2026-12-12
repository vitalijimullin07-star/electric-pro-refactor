/* Electric Pro V29 — Проект квартиры: элементы (Слой 2).
   Палитра типов, посадка на стену (отступ+высота) или свободно (свет/вывод/щит),
   редактор числом, пресеты высот, статус монтажа, фото точки, прогресс. */
(() => {
  "use strict";
  window.EP = window.EP || {};

  const TYPES = {
    block:     { name: "Блок (рамка)", glyph: "▣", layer: "power", h: 30, block: true },
    junction:  { name: "Распайка",    glyph: "◇", layer: "routes", h: null, free: true, node: true },
    door:      { name: "Дверь",       glyph: "Дв", layer: "labels", h: 0, opening: true },
    window:    { name: "Окно",        glyph: "Ок", layer: "labels", h: 90, opening: true },
    socket:    { name: "Розетка",     glyph: "Р",  layer: "power", h: 30 },
    switch:    { name: "Выключатель", glyph: "В",  layer: "light", h: 90 },
    zigbee:    { name: "Кнопка Zigbee", glyph: "КЗ", layer: "light", h: 90, targets: true, ownLine: true },
    relay:     { name: "Реле Zigbee", glyph: "РЗ", layer: "light", h: null, free: true },
    light:     { name: "Свет",        glyph: "С",  layer: "light", h: null, free: true },
    bra:       { name: "Бра",         glyph: "Бра", layer: "light", h: 170 },
    track:     { name: "Трек",        glyph: "Трек", layer: "light", h: null, free: true },
    ac:        { name: "Кондиционер", glyph: "КД", layer: "ac",    h: 220 },
    // ---- приборы каталога Electric Pro v3: линия по мощности (G.DEVICES / G.devNeed) ----
    // своя линия от щита — у бойлера, проточного, котла, приточки, зарядки и СИЛОВОГО
    // конвектора; полотенцесушитель, насос и вентиляторный конвектор — шлейфом, как розетка
    heater:    { name: "Конвектор",   glyph: "Кв", layer: "power", h: 20, dev: true },
    towel:     { name: "Полотенцесушитель", glyph: "ПС", layer: "power", h: 110, dev: true },
    waterheat: { name: "Бойлер",      glyph: "Бл", layer: "power", h: 170, dev: true },
    flowheat:  { name: "Проточный нагреватель", glyph: "ПН", layer: "power", h: 120, dev: true },
    eboiler:   { name: "Электрокотёл", glyph: "ЭК", layer: "power", h: 120, dev: true },
    pump:      { name: "Насос",       glyph: "Н",  layer: "power", h: 40, dev: true },
    supply:    { name: "Приточная установка", glyph: "ПУ", layer: "power", h: null, free: true, dev: true },
    evcharge:  { name: "Зарядка ЭМ",  glyph: "ЭМ", layer: "power", h: 120, dev: true },
    // вытяжной вентилятор — в цепи света, как светильник: от клавиши выключателя
    fan:       { name: "Вентилятор",  glyph: "Вн", layer: "light", h: 220 },
    // точка ТП — это ТЕРМОРЕГУЛЯТОР на стене (по умолчанию 90 см — просьба пользователя), от
    // него штроба 50×50 вниз в пол. Раньше h:0 + free: точка ставилась в пол посреди комнаты,
    // штроба 50×50 по умолчанию не считалась вовсе (высота 0), а у точки без стены развёртке
    // негде нарисовать спуск, который смета считает. Старые такие точки ловят «Проверки».
    warmfloor: { name: "Тёплый пол",  glyph: "ТП", layer: "warm",  h: 90 },
    internet:  { name: "Интернет",    glyph: "И",  layer: "lv",    h: 30 },
    tv:        { name: "ТВ",          glyph: "ТВ", layer: "tv",    h: 130 },
    // камера: КАЖДАЯ своей линией в слаботочный щит (ownLine — placeAt сразу создаёт ей
    // отдельную линию CCTVn), плюс уточнение питания/данных (feedChoice: PoE по витой паре
    // ИЛИ отдельный КГ ВВГнг 3×1.5 + витая пара/оптика) — просьба пользователя
    camera:    { name: "Камера",      glyph: "ВК", layer: "cctv",  h: 230, feedChoice: true, ownLine: true },
    sensor:    { name: "Датчик",      glyph: "Д",  layer: "lv",    h: 220 },
    // датчик протечки — у ПОЛА; его трасса идёт к контроллеру «Нептун» (щит с флагом
    // neptun), а не к обычному слаботочному щиту — см. kindOf в plan-routes.js
    leak:      { name: "Датчик протечки", glyph: "ПР", layer: "lv", h: 5 },
    intercom:  { name: "Домофон",     glyph: "ДФ", layer: "lv",    h: 150, feedChoice: true },
    // каталог, пакет 3: слаботочка — точка доступа (PoE, своим кабелем к роутеру), вызывная
    // панель (к домофону, иначе к роутеру), электрозамок (к щиту с роутером: управление + 12 В)
    wifiap:    { name: "Точка доступа Wi-Fi", glyph: "AP", layer: "lv", h: null, free: true },
    callpanel: { name: "Вызывная панель", glyph: "ВП", layer: "lv", h: 150 },
    elock:     { name: "Электрозамок", glyph: "ЗМ", layer: "lv", h: 100 },
    // «Нептун»: кран, кнопка перекрытия, радиоприёмник — каждый СВОИМ кабелем к контроллеру
    valve:     { name: "Кран «Нептун»", glyph: "Кр", layer: "lv", h: 30 },
    leakbtn:   { name: "Кнопка перекрытия", glyph: "КП", layer: "lv", h: 100 },
    radiorx:   { name: "Радиоприёмник", glyph: "РП", layer: "lv", h: 200 },
    // каталог, пакет 4: охранная сигнализация → щит «Охранная панель». Извещатель — шлейфом
    // (без линии) или своим кабелем (своя линия «ОС» на каждый, el.wire = "own")
    alarm:     { name: "Охранный датчик", glyph: "ОД", layer: "lv", h: null, free: true },
    siren:     { name: "Сирена", glyph: "Сир", layer: "lv", h: 220 },
    leakout:   { name: "Выход аварии «Нептун»", glyph: "ВА", layer: "lv", h: 150 },
    // датчики движения/освещённости назначаются НА лампу или подсветку — targets:true
    // включает ТУ ЖЕ строку выбора цели, что у выключателя (switchTargetRow)
    pir:       { name: "Датчик движения", glyph: "ДД", layer: "lv", h: null, free: true, targets: true },
    lux:       { name: "Датчик освещ.",   glyph: "ДО", layer: "lv", h: null, free: true, targets: true },
    output:    { name: "Вывод",       glyph: "Вых", layer: "power", h: null, free: true, layerChoice: true },
    // низковольтный вывод от блока питания в щите: напряжение — вид точки (12/24/48 В пост., 12/24 В ~)
    output24:  { name: "Вывод 12–48В", glyph: "24В", layer: "lv",    h: null, free: true },
    // трёхфазный вывод: «пятижилка» (под клеммы прибора) ИЛИ силовая розетка 3ф —
    // выбор в редакторе точки (el.threeKind). Линия под него автоматически 3-полюсная,
    // поэтому автоподбор кабеля (plan-scheme.js autoCable) сразу даёт 5-жильный.
    output3:   { name: "Вывод 3ф",    glyph: "3ф",  layer: "power", h: null, free: true },
    // стояк между этажами (Этажи, Этап 2): свободная точка у потолка, парная с таким же
    // стояком на другом этаже (el.riserLink). Этаж без своего щита питается через него —
    // см. riserRole/riserNodes в plan-routes.js.
    riser:     { name: "Стояк",       glyph: "СТ", layer: "power", h: null, free: true, riser: true },
    panel:     { name: "Щит",         glyph: "Щ",  layer: "power", h: 150, panel: true }
  };
  // Проёмы — под ОТДЕЛЬНОЙ кнопкой (🚪): дверь / раздвижная / окно / балкон.
  const OPEN_TYPES = {
    door:    { name: "Дверь",      glyph: "Дв" },
    sliding: { name: "Раздвижная", glyph: "РД" },
    window:  { name: "Окно",       glyph: "Ок" },
    balcony: { name: "Балкон",     glyph: "Бл" },
    opening: { name: "Проём",      glyph: "Пр" }
  };
  // разновидности точки (el.kind) — свои подписи на значке, своя чистовая работа, а у
  // аварийного светильника и вентилятора с таймером — 4 жилы на хопе (G.fourCore)
  const KINDS = {
    zigbee: [["", "Батарейка"], ["mains", "Питание 220 В"]],
    socket: [["", "Обычная"], ["ip44", "IP44"], ["usb", "USB-C"], ["smart", "Умная (Zigbee)"], ["ups", "От ИБП"]],
    output: [["", "Обычный"], ["reserve", "Резерв"]],
    light: [["", "Потолочный"], ["spot", "Точечный"], ["pendant", "Подвесной"], ["linear", "Линейный"], ["outdoor", "Наружный"], ["emergency", "Аварийный"]],
    heater: [["power", "Силовой — своя линия"], ["fan", "Вентиляторный — шлейфом"]],
    fan: [["", "Без таймера"], ["timer", "С таймером"]],
    output24: [["", "24 В пост."], ["dc12", "12 В пост."], ["dc48", "48 В пост."], ["ac12", "12 В ~"], ["ac24", "24 В ~"]],
    track: [["", "Шинопровод 220 В"], ["mag48", "Магнитный 48 В"]],
    // датчик протечки: проводной — шлейфом к «Нептуну»; радио и Zigbee — без кабеля
    leak: [["", "Проводной"], ["radio", "Радио"], ["zigbee", "Zigbee"]],
    // кран: вода и напряжение привода
    alarm: [["", "Движение (ИК)"], ["presence", "Присутствие (радар)"], ["door", "Открытие двери/окна"], ["smoke", "Дым"], ["heat", "Нагрев"], ["co", "Угарный газ"], ["gas", "Горючий газ"], ["vibration", "Вибрация / удар"]],
    valve: [["", "ХВС · 220 В"], ["hw", "ГВС · 220 В"], ["cw12", "ХВС · 12 В"], ["hw12", "ГВС · 12 В"]]
  };
  // подсветка на низковольтном выводе — от неё число жил кабеля «от щита»
  const LEDS = [["", "Не подсветка"], ["mono", "Лента одноцветная · 2 ж."], ["cct", "Тёпл./хол. · 3 ж."], ["rgbw", "Цвет + белый · 5 ж."]];
  // статусы монтажа: ○ план → ◐ в работе → ✓ готово (+ «было» — существующая, в смету не идёт)
  const STATUS = [["planned", "План"], ["work", "В работе ◐"], ["mounted", "Готово ✓"], ["existing", "Было"]];
  const CFG = { hitPx: 22, wallSnapPx: 26, photoMax: 4, photoSide: 640, blockMax: 6 };
  // тактильный отклик на примыкание к стене при установке точки/проёма — тот же
  // паттерн/интенсивность, что уже даёт снап угла при рисовании комнаты (plan-rooms.js)
  const vibrate = (pattern) => { try { navigator.vibrate && navigator.vibrate(pattern); } catch (e) {} };
  const BLOCK_TYPES = ["socket", "switch", "tv", "internet"]; // что можно ставить в рамку
  // электропалитра — без дверей/окон (они в отдельном инструменте «Проёмы»)
  const PALETTE_TYPES = Object.keys(TYPES).filter((k) => !TYPES[k].opening && k !== "relay");
  const T = {
    palette: "Палитра", progress: "Смонтировано",
    paletteHint: "Выбери тип — палитра свернётся вниз, и можно ставить точки тапом по плану. Вернуть палитру — кнопка ︿ в правом нижнем углу.",
    offset: "Отступ от угла, см", height: "Высота от пола, см",
    status: "Статус", del: "✕ Удалить", apply: "✓ Применить", photo: "📷 Фото",
    confirmDel: "Удалить точку?", tapWall: "Тапни ближе к стене — элемент сядет на неё.",
    openWide: (w, len) => `Проём шире стены: ${w} см на стене ${len} см — выбери стену длиннее или поменяй ширину после установки.`,
    openNoRoom: "На этой стене нет свободного места под проём — мешают другие двери и окна.",
    // трасса точки: сразу при назначении линии + правка прямо из редактора
    rtTitle: "🧵 Трасса", rtNone: "🧵 Трассы нет", rtEdit: "✏️ Править трассу", rtBuild: "⚡ Проложить",
    rtModePoint: "✏️ Ломать", rtModeSeg: "↔ Двигать", rtMore: "🧵 Ещё…",
    rtArmedHint: "тяни её прямо на плане",
    rtBuilt: (len) => `Трасса проложена · ${len} — тяни её на плане, чтобы поправить`,
    rtNot: (why) => `Линия назначена, трасса не построена: ${why}`,
    rtFail: (why) => `Трасса не построена: ${why}`,
    rtTgtBuilt: (len) => `Трасса к этой точке проложена · ${len}`,
    tapWallTP: "Тёплый пол — это терморегулятор на стене: тапни ближе к стене (по умолчанию 90 см от пола).",
    poolTitle: "📦 Из пула", poolLeft: (n2) => `осталось расставить: ${n2}`,
    poolHint: "Заготовки из «Пула розеток»: тапни заготовку, потом тапай по стенам — каждая точка садится со своей высотой и составом, счётчик убывает.",
    poolClear: "✕", poolClearAria: "Убрать очередь заготовок из пула", poolClearAsk: "Убрать очередь заготовок из пула? Уже расставленные точки останутся.",
    poolDone: "Все заготовки из пула расставлены ✓",
    poolGone: "Заготовка уже расставлена или очередь обновилась — выбери заново.",
    presets: "Пресеты:",
    blockTitle: "Сборка блока", blockPosts: (n, m) => `${n}/${m} постов`,
    blockAdd: "Добавить пост:", blockTapDel: "Тап по посту в рамке — убрать",
    kindLbl: "Вид:", ledLbl: "Подсветка:",
    wireLbl: "Проводка:", wireLoop: "Шлейфом", wireOwn: "Своим кабелем",
    wireLoopHint: "Датчики на одном шлейфе к охранной панели — назначать линию не нужно.",
    wireOwnHint: "Свой кабель и своя линия (зона) на каждый датчик.", devWatt: "Мощность, Вт",
    devNeed: (nd) => `Ток ${String(nd.amps).replace(".", ",")} А → автомат ${nd.breaker}A${nd.poles === 3 ? " 3P" : ""}${nd.rcd ? ", с УЗО/дифом" : ""} · ${nd.own ? "своя линия от щита" : "шлейфом по линии розеток"}`,
    outLayer: "Тип вывода:", outPower: "Силовой", outLv: "Слаботочный",
    swTarget: "Свет от выключателя:", swAuto: "Авто (по линии)", swNone: "не задан",
    swPick: "🎯 На плане",
    swMulti: "Целей на клавишу можно назначить НЕСКОЛЬКО — тап по чипу добавляет/убирает (например 2 трансформатора или три вывода 24В с одной клавиши). «Авто» снимает все ручные.",
    swKindLbl: "Тип:", swNormal: "Обычный", swPass: "Проходной", swCross: "Перекрёстный", swDimmer: "Диммер",
    swKeysLbl: "Клавиш:", swChain: "Цепочка — следующий:", swChainLast: "Это последнее звено → к лампе",
    swChainNone: "На этаже нет свободного проходного или перекрёстного выключателя",
    beamSide: "Сторона перегородки:", beamSideFlip: "⇅ На другую сторону"
  };
  const OUT_LAYERS = [["power", "outPower"], ["lv", "outLv"]];
  const SW_KINDS = [["normal", "swNormal"], ["pass", "swPass"], ["cross", "swCross"], ["dimmer", "swDimmer"]];
  const SW_KIND_GLYPH = { normal: "В", pass: "ПВ", cross: "ПкВ", dimmer: "Дм" };

  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const $ = (sel, r) => (r || document).querySelector(sel);
  const core = () => EP.Plan.Core;
  const G = () => EP.Plan.Geometry;
  const rooms = () => EP.Plan.Rooms;

  const S = { selType: "socket", selId: null, openType: "door", pool: null, myb: null, photo: null };
  // ---- ОЧЕРЕДЬ ЗАГОТОВОК ИЗ ПУЛА (Пул розеток → «Проект квартиры») ----
  // Просьба пользователя: «когда пулы собираю, оттуда улетало в проект квартиры, чтобы их
  // расставить на плане». Пул геометрии не знает, поэтому передаёт СПИСОК заготовок
  // (что поставить, с какой высотой, сколько раз) — ключ localStorage общий с pool-v29.js
  // (POOL_Q_KEY там же). Тап по заготовке в палитре «вооружает» её, каждый тап по плану
  // ставит одну и уменьшает счётчик; на нуле заготовка уходит из списка.
  const POOL_Q_KEY = "ep_pool_to_plan_v1";
  function poolQueue() {
    try {
      const q = JSON.parse(localStorage.getItem(POOL_Q_KEY) || "null");
      return (q && Array.isArray(q.items)) ? q : { v: 1, items: [] };
    } catch (e) { return { v: 1, items: [] }; }
  }
  function poolQueueSave(q) {
    try {
      if (!q || !q.items || !q.items.length) localStorage.removeItem(POOL_Q_KEY);
      else localStorage.setItem(POOL_Q_KEY, JSON.stringify(q));
    } catch (e) {}
  }

  // ---------- палитра / размещение ----------
  function onModeEnter() { pickingFavorites = false; sheetPalette(); }
  // keep=true — это ПЕРЕрисовка (счётчик «Смонтировано» после установки точки / выбор
  // типа): если пользователь свернул палитру кнопкой в правом нижнем углу, она
  // остаётся свёрнутой и не выпрыгивает обратно поверх холста (см. openSheet в
  // plan-rooms.js). Вход в режим 🔌 (onModeEnter) — наоборот, всегда развёрнута.
  // Предпочтения на время сеанса, без записи в данные проекта.
  const quickTypes = ["socket", "switch", "light", "block", "panel"];
  const favoriteTypes = new Set();
  let recentTypes = [], pickingFavorites = false;
  function paletteButton(k) {
    const active = pickingFavorites ? favoriteTypes.has(k) : !S.pool && S.selType === k;
    return `<button type="button" class="ep-plan-pbtn ep-clickable ${active ? "on" : ""}" data-pe-type="${k}" aria-pressed="${active}">
      ${symPreview(k)}<span>${favoriteTypes.has(k) && !pickingFavorites ? "★ " : ""}${esc(TYPES[k].name)}</span></button>`;
  }
  function sheetPalette(keep) {
    const p = core().project;
    const total = p.elements.filter((e) => e.status !== "existing").length;
    const done = p.elements.filter((e) => e.status === "mounted").length;
    const pct = total ? Math.round((done / total) * 100) : 0;
    rooms().openSheet(`<div class="ep-plan-srow"><b>${T.palette}</b><span class="ep-plan-flex"></span>
        <span>${T.progress}: <b>${done}/${total}</b> · ${pct}%</span></div>
      <div class="ep-plan-palette ep-plan-tools">
        ${quickTypes.map(paletteButton).join("")}
        <button type="button" class="ep-plan-chip ep-clickable" data-pe-stars>${pickingFavorites ? "✓ Готово" : "★ Избранное"}</button>
      </div>
      ${pickingFavorites ? '<div class="ep-plan-modehint">Отметь любимые инструменты на этот сеанс и нажми «Готово».</div>' :
        [["★", [...favoriteTypes]], ["Недавние", recentTypes]].map(([label, types]) => types.length ?
          `<div class="ep-plan-srow">${label} ${types.map(k => `<button type="button" class="ep-plan-chip ep-clickable" data-pe-type="${k}">${esc(TYPES[k].name)}</button>`).join("")}</div>` : "").join("")}
      <div class="ep-plan-srow"><input type="text" data-pe-search placeholder="Найти инструмент" aria-label="Найти инструмент"></div>
      ${poolSectionHtml()}
      ${myBlocksHtml()}
      <div class="ep-plan-palette ep-plan-tools" data-pe-catalog>${PALETTE_TYPES.filter(k => !quickTypes.includes(k)).map(paletteButton).join("")}</div>
      <div class="ep-plan-modehint" data-pe-empty hidden>Ничего не найдено</div>
      <div class="ep-plan-modehint">${esc(T.paletteHint)}</div>`, { keepCollapsed: !!keep });
    const search = $("[data-pe-search]");
    if (search) search.oninput = () => {
      const term = search.value.toLowerCase().trim();
      const list = PALETTE_TYPES.filter(k => term ? TYPES[k].name.toLowerCase().includes(term) : !quickTypes.includes(k));
      $("[data-pe-catalog]").innerHTML = list.map(paletteButton).join("");
      $("[data-pe-empty]").hidden = !!list.length;
    };
  }
  // Превью символа в кнопке палитры: рисуем ТОТ ЖЕ прибор, что ляжет на план
  // (EP.Plan.Render.symbolPreviewSvg — общий источник геометрии с планом/развёрткой/PDF),
  // а не букву-глиф, по которой тип узнаётся только на память. Цвет — по слою типа,
  // как красится точка без назначенной линии QF. Фолбэк на прежнюю букву, если рендер
  // почему-то недоступен (порядок загрузки модулей/старый кэш).
  function symPreview(k, keys) {
    const t = TYPES[k] || {}, R = EP.Plan.Render;
    if (!R || !R.symbolPreviewSvg) return `<i class="ep-plan-glyph" data-glyph="${esc(t.glyph)}">${esc(t.glyph)}</i>`;
    const p = core().project, ly = (p && p.layers || []).find((l) => l.id === t.layer);
    return R.symbolPreviewSvg(k, { glyph: t.glyph, free: !!t.free, color: (ly && ly.color) || "#94a3b8", keys: keys || 1 });
  }
  // раздел «Из пула» в палитре: заготовки, пришедшие из «Пула розеток» (кнопка 📐 там)
  function poolSectionHtml() {
    const q = poolQueue();
    if (!q.items.length) return "";
    const total = q.items.reduce((n2, e) => n2 + (Number(e.qty) || 0), 0);
    return `<div class="ep-plan-srow"><b>${T.poolTitle}</b><span>· ${T.poolLeft(total)}</span>
        <span class="ep-plan-flex"></span><button type="button" class="ep-plan-mini ep-plan-danger ep-clickable" data-pe-poolclear aria-label="${T.poolClearAria}">${T.poolClear}</button></div>
      <div class="ep-plan-srow ep-plan-hintrow">${T.poolHint}</div>
      <div class="ep-plan-palette">${q.items.map((e, i) => `
        <button type="button" class="ep-plan-pbtn ep-clickable ${S.pool && S.pool.i === i ? "on" : ""}" data-pe-pool="${i}">
          ${symPreview(e.type, e.keys)}${esc(e.label || (TYPES[e.type] || {}).name || e.type)} <b>×${Number(e.qty) || 0}</b></button>`).join("")}
      </div>`;
  }
  // ----- Проёмы (отдельный инструмент) -----
  function onOpeningModeEnter() { sheetOpenings(); }
  function sheetOpenings(keep) {
    const p = core().project;
    const cnt = (p.openings || []).length;
    rooms().openSheet(`<div class="ep-plan-srow"><b>🚪 Проёмы</b><span class="ep-plan-flex"></span><span>Всего: <b>${cnt}</b></span></div>
      <div class="ep-plan-palette">${Object.keys(OPEN_TYPES).map((k) => `
        <button type="button" class="ep-plan-pbtn ep-clickable ${S.openType === k ? "on" : ""}" data-pe-otype="${k}">
          <i class="ep-plan-glyph">${esc(OPEN_TYPES[k].glyph)}</i>${esc(OPEN_TYPES[k].name)}</button>`).join("")}
      </div>
      <div class="ep-plan-modehint">Тапни по стене — проём сядет на неё. Номер задаётся автоматически, размеры — в редакторе. Вернуть палитру после сворачивания — кнопка ︿ в правом нижнем углу.</div>`, { keepCollapsed: !!keep });
  }
  // Номер проёма внутри своего вида (О1..О7, Дв1..): для отображения на плане
  function openingNum(p, op) {
    const same = (p.openings || []).filter((o) => (o.kind || o.type) === (op.kind || op.type));
    const i = same.findIndex((o) => o.id === op.id);
    const pfx = (EP.Plan.Core.OPENING_KINDS[op.kind] || {}).pfx || "П";
    return pfx + (i + 1);
  }
  // Живой предпросмотр снапа к стене ДО тапа (наведение мышью/S-Pen — hover-события
  // приходят только у устройств, где указатель может «зависать» до касания; у пальца
  // их физически нет, поэтому это ЕСТЕСТВЕННО работает только на мыши/стилусе, без
  // отдельного детекта устройства). Зовётся из plan-rooms.js (onCanvasHover) для
  // режимов "elem"/"opening" — та же математика, что реально сработает на тапе в
  // placeAt/placeOpening ниже (WYSIWYG: превью совпадает с тем, что реально ляжет).
  // kind — "elem" (S.selType) или "opening" (S.openType); для "opening" без стены
  // рядом превью не показываем — реальный тап там ничего не поставит (только toast).
  function hoverSnapPoint(w, kind) {
    const p = core().project; if (!p) return null;
    const k = rooms().canvasCmPerPx();
    const hit = G().wallAt(p, w, CFG.wallSnapPx * k);
    if (hit) return { x: hit.hit.x, y: hit.hit.y, snapped: true };
    if (kind !== "elem") return null;
    const t = TYPES[S.selType];
    if (t && (t.free || t.panel)) { const sp = G().snapPoint(w, p.settings.gridStep); return { x: sp.x, y: sp.y, snapped: false }; }
    return null; // настенный тип без стены рядом — тап ничего не поставит
  }
  // Балка/перегородка (wall.isBeam) РАВНОПРАВНА с обеих сторон — G.wallFrame() БЕЗ
  // подсказки даёт ФИКСИРОВАННУЮ (произвольную, по направлению beam.a→b) нормаль,
  // ОДНУ И ТУ ЖЕ для любого тапа. Раньше это значило, что ЛЮБОЙ элемент, поставленный
  // на балку, рисовался на ОДНОЙ и той же стороне независимо от места тапа — данные
  // создавались корректно, но маркер всегда съезжал на прежнюю (первую) сторону,
  // визуально накладываясь на уже стоящую там точку — баг «нарисовал балку, а с
  // другой стороны не могу ничего поставить». Запоминаем РЕАЛЬНУЮ сторону тапа в
  // el.beamSide (читает G.elemDrawPoint/blockEntryPoint через wallFrame(...,sideHint)) —
  // знак не зависит от выбора опорной точки на прямой стены (mx/my — центр отрезка),
  // т.к. dir⊥nrm, поэтому используем готовые wall.mx/my, не hit.hit.
  function beamSideOf(w, wall) {
    const fr0 = G().wallFrame(core().project, wall);
    return ((w.x - wall.mx) * fr0.nrm.x + (w.y - wall.my) * fr0.nrm.y) >= 0 ? 1 : -1;
  }
  // в какую сторону «внутрь комнаты» смотрит проём на ЭТОЙ стене (створка двери, откосы):
  // ту же математику раньше делал только placeOpening при создании — вынесено, потому что
  // при ТЯГЕ проёма на ДРУГУЮ стену (enableOpeningDrag в plan-rooms.js) сторону надо
  // пересчитать заново, иначе дверь открывалась бы наружу. null — стена не от комнаты
  // (перегородка p.beams), там flip оставляем как был.
  function openingFlipFor(p, wall) {
    const room = (p.rooms || []).find((r) => r.id === String(wall.id).split(":")[0]);
    if (!room) return null;
    const cpt = G().centroid(room.points);
    const nx = -(wall.b.y - wall.a.y), ny = wall.b.x - wall.a.x;
    return (nx * (cpt.x - wall.mx) + ny * (cpt.y - wall.my)) >= 0 ? 1 : -1;
  }
  // почему проём не встал: шире стены — или на стене нет свободного места (общая формулировка
  // для плана и развёртки, plan-unfold.js)
  function openFitMsg(width, len) { return width > len + 0.5 ? T.openWide(Math.round(width), Math.round(len)) : T.openNoRoom; }
  function placeOpening(w) {
    const c = core(), p = c.project;
    const k = rooms().canvasCmPerPx();
    const hit = G().wallAt(p, w, CFG.wallSnapPx * k);
    if (!hit) { rooms().toast(T.tapWall); return; }
    const d = EP.Plan.Core.OPENING_KINDS[S.openType] || {};
    const width = d.w || 90;
    // место — свободное от других проёмов этой стены и общей стены соседа (аудит Астры, п. 13):
    // как можно ближе к тапу, но не поверх двери и не за краем стены. Нигде не влезает —
    // объясняем, а не кладём проём поверх другого
    const want = G().snap(Math.max(0, hit.offset - width / 2), p.settings.gridStep);
    const off = G().fitOpening(p, hit.wall, width, want + width / 2, null);
    const fl0 = rooms().flash || rooms().toast;
    if (off == null) { fl0(openFitMsg(width, hit.wall.len)); return; }
    vibrate(10);
    c.commit();
    const op = c.model.newOpening(S.openType, hit.wall.id, Math.round(off), undefined);
    const fl = openingFlipFor(p, hit.wall);
    if (fl) op.flip = fl;
    p.openings.push(op);
    c.persist("opening-add");
    openOpeningEditor(op);
  }
  // выбор типа в палитре: обычный тип снимает вооружённую заготовку пула и «мой блок»
  function selectType(k) {
    if (!TYPES[k]) return;
    S.pool = null; S.myb = null; S.selType = k;
  }
  function defaultHeight(type, pos, wallId) {
    const p = core().project, s = p.settings;
    if (type === "socket") return s.heightPresets.socket;
    if (type === "switch") return s.heightPresets.switch;
    if (TYPES[type].h != null) return TYPES[type].h;
    return pos ? G().ceilingAt(p, { x: pos.x, y: pos.y, wallId, floorId: p.activeFloorId }) : s.ceilingHeight;
  }
  function placeAt(w) {
    const c = core(), p = c.project;
    if (S.pool) return placeFromPool(w);
    if (S.myb) return placeFromMyBlock(w);
    const t = TYPES[S.selType];
    const k = rooms().canvasCmPerPx();
    if (t.panel) {
      c.commit();
      p.panels.push(c.model.newPanel(G().snapPoint(w, p.settings.gridStep).x, G().snapPoint(w, p.settings.gridStep).y));
      c.persist("panel-add");
      return;
    }
    const hit = G().wallAt(p, w, CFG.wallSnapPx * k);
    if (hit) vibrate(10); // примыкание к стене — тот же лёгкий отклик, что и снап угла при рисовании
    if (t.opening) { // дверь/окно — это проём в стене, не электроточка
      if (!hit) { rooms().toast(T.tapWall); return; }
      c.commit();
      const op = c.model.newOpening(S.selType, hit.wall.id, G().snap(Math.max(0, hit.offset - (S.selType === "window" ? 70 : 45)), p.settings.gridStep), undefined);
      // дверь по умолчанию открывается внутрь комнаты
      const room = p.rooms.find((r) => r.id === String(hit.wall.id).split(":")[0]);
      if (room) {
        const cpt = G().centroid(room.points);
        const nx = -(hit.wall.b.y - hit.wall.a.y), ny = hit.wall.b.x - hit.wall.a.x;
        op.flip = (nx * (cpt.x - hit.wall.mx) + ny * (cpt.y - hit.wall.my)) >= 0 ? 1 : -1;
      }
      p.openings.push(op);
      c.persist("opening-add");
      openOpeningEditor(op);
      return;
    }
    c.commit();
    if (hit) {
      const el = c.model.newElement(S.selType, hit.wall.id, G().snap(hit.offset, p.settings.gridStep), defaultHeight(S.selType, w, hit.wall.id), t.layer);
      if (t.block) el.params = { items: ["socket"] }; // рамка начинается с одной розетки
      if (hit.wall.isBeam) el.beamSide = beamSideOf(w, hit.wall); // см. beamSideOf выше
      p.elements.push(el);
      // КАЖДАЯ камера — СВОЕЙ линией в слаботочный щит (просьба пользователя: «видео камеры
      // должны все отдельными линиями идти в слаботочный щит»): линия создаётся сразу при
      // постановке, поэтому камеры физически не могут склеиться в один шлейф —
      // routeGroups группирует по circuitId, и у каждой он свой (CCTV1, CCTV2…)
      if (el.type === "alarm" && !el.wire) el.wire = (core().project.settings || {}).alarmWiring === "own" ? "own" : "loop";
      if ((t.ownLine || G().ownDev(el) || G().alarmOwn(el)) && !el.circuitId) assignNewCircuit(el);
      c.persist("elem-add");
      if (t.block) { openEditor(el); return; } // сразу открываем сборку блока
      sheetPalette(true); // счётчик «Смонтировано: N/M» в шапке палитры — иначе M устаревает с каждой новой точкой (свёрнутость сохраняем)
      return;
    } else if (t.free) {
      const sp = G().snapPoint(w, p.settings.gridStep);
      const el = c.model.newElement(S.selType, null, 0, defaultHeight(S.selType, sp), t.layer);
      el.params = { x: sp.x, y: sp.y };
      p.elements.push(el);
      if (el.type === "alarm" && !el.wire) el.wire = (core().project.settings || {}).alarmWiring === "own" ? "own" : "loop";
      if ((t.ownLine || G().ownDev(el) || G().alarmOwn(el)) && !el.circuitId) assignNewCircuit(el); // см. комментарий выше (камеры)
    } else { rooms().toast(S.selType === "warmfloor" ? T.tapWallTP : T.tapWall); return; }
    c.persist("elem-add");
    sheetPalette(true); // тот же счётчик — ветка свободной точки (свет/трек/вывод)
  }

  // Ставит ОДНУ заготовку из очереди пула: тип/высота/клавишность приходят из пула, место —
  // из тапа. Блок пула (несколько постов) становится блоком плана с теми же постами, поэтому
  // «Сборку блока» вручную повторять не нужно. Счётчик заготовки убывает; на нуле она уходит
  // из очереди (и вооружение снимается).
  function placeFromPool(w) {
    const c = core(), p = c.project;
    const q = poolQueue();
    // ищем по id (устойчиво к сдвигу индексов), индекс — фолбэк для очередей без id
    let idx = S.pool.id ? q.items.findIndex((x) => x && x.id === S.pool.id) : -1;
    if (idx < 0) idx = S.pool.i;
    const e = q.items[idx];
    if (!e) { S.pool = null; sheetPalette(true); rooms().toast(T.poolGone); return; }
    S.pool.i = idx;
    const t = TYPES[e.type] || TYPES.socket;
    const k = rooms().canvasCmPerPx();
    const hit = G().wallAt(p, w, CFG.wallSnapPx * k);
    if (hit) vibrate(10);
    if (!hit && !t.free) { rooms().toast(e.type === "warmfloor" ? T.tapWallTP : T.tapWall); return; }
    c.commit();
    const h = e.height != null ? Math.max(0, Number(e.height) || 0) : defaultHeight(e.type, w, hit && hit.wall.id);
    let el;
    if (hit) {
      el = c.model.newElement(e.type, hit.wall.id, G().snap(hit.offset, p.settings.gridStep), h, t.layer);
      if (hit.wall.isBeam) el.beamSide = beamSideOf(w, hit.wall);
    } else {
      const sp = G().snapPoint(w, p.settings.gridStep);
      el = c.model.newElement(e.type, null, 0, h, t.layer);
      el.params = { x: sp.x, y: sp.y };
    }
    if (e.type === "block") el.params = Object.assign({}, el.params, { items: (e.items || ["socket"]).slice() });
    if (e.type === "switch") { if (e.keys) el.keys = Math.max(1, Math.min(3, Number(e.keys) || 1)); if (e.swKind) el.swKind = e.swKind; }
    p.elements.push(el);
    if (el.type === "alarm" && !el.wire) el.wire = (core().project.settings || {}).alarmWiring === "own" ? "own" : "loop";
    if ((t.ownLine || G().ownDev(el) || G().alarmOwn(el)) && !el.circuitId) assignNewCircuit(el);
    c.persist("elem-add");
    e.qty = (Number(e.qty) || 1) - 1;
    if (e.qty <= 0) { q.items.splice(idx, 1); S.pool = null; }
    poolQueueSave(q);
    if (!q.items.length) rooms().toast(T.poolDone);
    sheetPalette(true);
  }

  /* ---------- «Мои блоки»: своя библиотека сборок постов ----------
     Электрик собирает один и тот же блок десятки раз (розетка+розетка+интернет у
     изголовья, розетка+выключатель у входа). Сохранённая сборка ставится ОДНИМ тапом.
     Библиотека — свойство МАСТЕРА, а не проекта: живёт в localStorage устройства
     (как quickbar/вкладка инструментов), поэтому переезжает из проекта в проект.
     Храним только состав/ориентацию/высоту — линия QF и место назначаются на плане,
     они у каждого блока свои. */
  const MYB_KEY = "ep_plan_myblocks_v1";
  const MYB_MAX = 24;
  function myBlocks() {
    try {
      const a = JSON.parse(localStorage.getItem(MYB_KEY) || "null");
      return Array.isArray(a) ? a : [];
    } catch (e) { return []; }
  }
  function myBlocksSave(a) {
    try {
      if (!a || !a.length) localStorage.removeItem(MYB_KEY);
      else localStorage.setItem(MYB_KEY, JSON.stringify(a.slice(0, MYB_MAX)));
    } catch (e) {}
  }
  const myBlockName = (items) => (items || []).map((k) => (TYPES[k] || {}).glyph || "?").join("+");
  function saveMyBlock(el) {
    const items = ((el.params && el.params.items) || []).slice();
    if (!items.length) { rooms().toast("В блоке нет постов."); return; }
    const a = myBlocks();
    const rec = { id: "mb_" + Date.now().toString(36), name: myBlockName(items), items, blockVert: !!el.blockVert, height: el.height };
    // такой же состав уже сохранён — не плодим дубли
    const same = a.find((x) => x && (x.items || []).join(",") === items.join(",") && !!x.blockVert === !!rec.blockVert);
    if (same) { rooms().toast("Такой блок уже в библиотеке: " + same.name); return; }
    a.unshift(rec);
    myBlocksSave(a);
    rooms().toast("Блок «" + rec.name + "» сохранён — он в палитре 🔌, раздел «Мои блоки».");
    openEditor(el);
  }
  function myBlocksHtml() {
    const a = myBlocks();
    if (!a.length) return "";
    return `<div class="ep-plan-srow"><b>🧱 Мои блоки</b><span class="ep-plan-flex"></span>
        <span class="ep-plan-qfmeta">тап — поставить</span></div>
      <div class="ep-plan-palette">${a.map((b, i) => `
        <button type="button" class="ep-plan-pbtn ep-clickable ${S.myb && S.myb.id === b.id ? "on" : ""}" data-pe-myb="${esc(b.id)}">
          ${symPreview("block")}${esc(b.name)}${b.blockVert ? " ⟂" : ""}
          <b class="ep-plan-mybdel" data-pe-mybdel="${esc(b.id)}" role="button" aria-label="Убрать из библиотеки">✕</b></button>`).join("")}
      </div>`;
  }
  function placeFromMyBlock(w) {
    const c = core(), p = c.project;
    const b = myBlocks().find((x) => x && x.id === S.myb.id);
    if (!b) { S.myb = null; sheetPalette(true); rooms().toast("Блок больше не в библиотеке."); return; }
    const k = rooms().canvasCmPerPx();
    const hit = G().wallAt(p, w, CFG.wallSnapPx * k);
    if (!hit) { rooms().toast(T.tapWall); return; }   // блок постов живёт только на стене
    vibrate(10);
    c.commit();
    const h = b.height != null ? Math.max(0, Number(b.height) || 0) : defaultHeight("block");
    const el = c.model.newElement("block", hit.wall.id, G().snap(hit.offset, p.settings.gridStep), h, TYPES.block.layer);
    if (hit.wall.isBeam) el.beamSide = beamSideOf(w, hit.wall);
    el.params = Object.assign({}, el.params, { items: (b.items || ["socket"]).slice() });
    if (b.blockVert) el.blockVert = true;
    p.elements.push(el);
    c.persist("elem-add");
    sheetPalette(true);
  }

  // ---------- попадание / выбор ----------
  function hitAt(w, maxCm) {
    const p = G().floorScoped(core().project); // хит-тест — только по видимому (активному) этажу
    // ...и только по тому, что сейчас нарисовано: точку на выключенном слое или на скрытой
    // линии не видно — тап по её месту достаётся стене/комнате под ней (аудит Астры, п. 12)
    const R = rooms(), vis = R && R.shownOnPlan ? R.shownOnPlan : null;
    let best = null;
    p.elements.forEach((el) => {
      if (vis && !vis("elem", el)) return;
      const pt = G().elemDrawPoint(p, el); // тап должен попадать по ВИДИМОМУ маркеру, а не по оси стены
      if (!pt) return;
      const d = G().dist(w, pt);
      if (d <= maxCm && (!best || d < best.d)) best = { d, el };
    });
    p.panels.forEach((pn) => {
      const d = G().dist(w, pn);
      if (d <= maxCm && (!best || d < best.d)) best = { d, panel: pn };
    });
    // проём — по НАРИСОВАННОМУ: вырез в стене, полотно и дуга двери (G.openingHitDist — та же
    // геометрия, что у рисования). Раньше — круг вокруг середины: тап по створке промахивался
    (p.openings || []).forEach((op) => {
      const d = G().openingHitDist(p, op, w);
      if (d != null && d <= maxCm && (!best || d < best.d)) best = { d, opening: op };
    });
    return best;
  }
  const selectedId = () => S.selId;

  // ---------- редактор элемента ----------
  /* opts.overlay — рисовать редактор НАКЛАДНЫМ листом поверх уже открытой шторки
     (единственный потребитель — «⚙ Полный редактор» из карточки точки в развёртке стены:
     раньше он закрывал развёртку, потому что оба живут в одном #ep-plan-sheet).
     Режим СТИКИ: openEditor зовётся заново на каждое действие в редакторе (смена статуса,
     линии, фото), и без запоминания второй же клик выкинул бы редактор обратно в главную
     шторку, снова затерев развёртку. Сбрасывается в closeEditorOverlay(). */
  let editorOverlay = false;
  function closeEditorOverlay() {
    if (!editorOverlay) return false;
    editorOverlay = false;
    rooms().closeOverlaySheet();
    return true;
  }
  function groupEditor(el) {
    const c = core(), p = c.project, rm = rooms(), marks = EP.Plan.Export.numbered(p);
    const room = !el.wallId && G().roomAt(p, el.params);
    const pool = p.elements.filter(e => G().sameFloor(p,e,el) && e.type !== "relay" &&
      (el.wallId ? e.wallId === el.wallId : !e.wallId && e.params?.x != null && G().roomAt(p,e.params)?.id === room?.id));
    const label = e => marks.get(e.id) || ((TYPES[e.type]?.name || e.type) + " №" + (p.elements.indexOf(e)+1));
    const hint = e => G().mountDimensions(p,e).map(G().dimensionLabel).join(" ") || "без привязки";
    rm.openSheet(`<div data-move-points><b>Переместить точки</b>
      <p>Выбери точки ${el.wallId ? "на стене" : "в комнате"}. Потяни любую выбранную на плане или введи сдвиг в см.</p>
      <div class="ep-plan-srow" style="flex-wrap:wrap">${pool.map((e,i)=>`<label class="ep-plan-chip"><input type="checkbox" value="${i}" ${e===el?"checked":""}> ${esc(label(e))} ${esc(hint(e))}</label>`).join("")}</div>
      <div class="ep-plan-srow"><label>${el.wallId?"Вдоль стены":"По X"} <input type="number" value="0" data-move-x style="width:72px"></label>
      ${el.wallId?"":'<label>По Y <input type="number" value="0" data-move-y style="width:72px"></label>'}
      <button type="button" class="ep-plan-tbtn" data-move-go>Сдвинуть</button>
      <button type="button" class="ep-plan-mini" data-move-back>Назад</button></div></div>`, {keepView:true});
    const box = document.querySelector("[data-move-points]");
    const selected = () => [...box.querySelectorAll("input:checked")].map(n=>pool[Number(n.value)]);
    const valid = () => box.isConnected && c.project === p && !c.locked() && p.elements.includes(el);
    const done = () => { c.persist("elem-move"); rm.canvasSetDrag(null); openEditor(el,{keepView:true}); rm.renderScene(); };
    box.querySelector("[data-move-back]").onclick = () => { rm.canvasSetDrag(null); openEditor(current() || el,{keepView:true}); };
    box.querySelector("[data-move-go]").onclick = () => {
      if (!valid()) return;
      const items = selected(), next = G().shiftPoints(p,items,Number(box.querySelector("[data-move-x]").value),Number(box.querySelector("[data-move-y]")?.value || 0));
      if (!next) { rm.flash("Проверь выбор, границы комнаты и проёмы."); return; }
      c.commit(); items.forEach((e,i)=>Object.assign(e,next[i])); done();
    };
    let items, snap, dx, dy, active;
    rm.canvasSetDrag((x,y,phase,start) => {
      if (!valid()) return false;
      if (phase === "start") {
        active = hitAt(start, CFG.hitPx * rm.canvasCmPerPx())?.el;
        items = selected();
        if (!items.includes(active)) return false;
        snap = items.map(e=>({...e})); dx=dy=0; c.commit(); return;
      }
      if (phase === "end") { done(); return; }
      dx+=x; dy+=y;
      const w = el.wallId && G().wallById(p,el.wallId);
      const along = w ? (dx*(w.b.x-w.a.x)+dy*(w.b.y-w.a.y))/w.len : dx;
      const next = G().shiftPoints(p,snap,Math.round(along),Math.round(dy));
      if (!next) { rm.flash("Достигнута граница или проём"); return; }
      items.forEach((e,i)=>Object.assign(e,next[i]));
      rm.renderSceneSoon(); rm.flash(label(active)+" · "+hint(active)+" см");
    });
  }

  function openEditor(el, opts) {
    // стики-режим живёт РОВНО пока накладной лист реально открыт: closeSheet() (общая точка
    // закрытия ЛЮБОЙ шторки — Android-«назад», смена режима) уносит его узел, но про наш
    // флаг ничего не знает, и без сверки с overlayOpen() следующий обычный редактор с плана
    // молча ушёл бы в накладной лист поверх пустой шторки (поймано живым прогоном)
    editorOverlay = !!(opts && opts.overlay) || (editorOverlay && rooms().overlayOpen());
    S.selId = el.id;
    const p = core().project, t = TYPES[el.type] || { name: el.type };
    const hp = p.settings.heightPresets;
    // балка/перегородка (wallId="beam:"+id) — НЕ "стена N" (el.wallId.split(":")[1]
    // там не число, а id самой балки — раньше давало "стена NaN"), и у неё есть
    // сторона (см. beamSideOf/el.beamSide выше) — ручной переключатель на случай,
    // если авто-детект по месту тапа ошибся (тап почти точно на оси перегородки).
    const isBeamEl = el.wallId && String(el.wallId).slice(0, 5) === "beam:";
    const wallLen = el.wallId ? Math.round((G().wallById(p, el.wallId) || { len: 0 }).len) : 0;
    // трасса этой точки, вооружённая для правки прямо на плане (после назначения линии или
    // «✏️ Править трассу»): живёт, пока открыт редактор ЭТОЙ точки. В накладном редакторе
    // (поверх развёртки) план не виден — там не вооружаем
    const RM = rooms();
    let armed = false;
    if (RM.editorRouteFor) {
      const cur = RM.editorRouteFor();
      if (cur && (cur !== el.id || editorOverlay)) RM.disarmEditorRoute();
      else if (cur === el.id) armed = RM.armEditorRoute(el.id);
    }
    const origins = el.type !== "relay" && G().mountOrigins(p, el);
    const put = editorOverlay ? rooms().overlaySheet : rooms().openSheet;
    put(`<div class="ep-plan-srow" data-draft-scope="el:${esc(el.id)}"><b>${esc(t.name)}</b>
        ${el.wallId ? `<span>· ${isBeamEl ? "перегородка" : "стена " + esc(el.wallId.split(":")[1] * 1 + 1)} (${wallLen} см)</span>` : "· свободно"}
        <span class="ep-plan-flex"></span>${editorOverlay ? `<button type="button" class="ep-plan-mini ep-clickable" data-pe-ovclose aria-label="Закрыть редактор">✕</button>` : ""}</div>
      ${el.type === "switch" ? switchKindRow(el) + switchKeysRow(el) + switchChainRow(el) + (el.chainNext ? "" : switchTargetRow(el)) : ""}
      <div class="ep-plan-srow ep-plan-s2">
        ${origins ? `<label>От внутреннего угла, см
          <select id="ep-pe-origin" data-draft aria-label="Сторона отсчёта">${origins.map((o,i) =>
            `<option value="${i}" ${i === Number(el.offset - origins[0].at > origins[1].at - el.offset) ? "selected" : ""}>${o.arrow} от угла</option>`).join("")}</select>
          <input type="number" id="ep-pe-distance" min="0" inputmode="decimal" step="any" aria-label="От угла, см">
          <input type="hidden" id="ep-pe-off" value="${el.offset}" data-draft></label>`
        : el.wallId ? `<label>${T.offset}<input id="ep-pe-off" type="number" inputmode="numeric" min="0" max="${wallLen}" value="${Math.round(el.offset)}" ${el.type === "relay" && (el.params || {}).position !== "manual" ? "disabled" : ""} data-draft></label>` : ""}
        <label>${T.height}<input id="ep-pe-h" type="number" inputmode="numeric" min="0" value="${Math.round(el.height)}" ${el.type === "relay" && (el.params || {}).position !== "manual" ? "disabled" : ""} data-draft></label>
      </div>
      ${!editorOverlay && el.type !== "relay" && G().elemPoint(p,el) ? `<div class="ep-plan-srow"><button class="ep-plan-chip ep-clickable" type="button" data-pe-group-move>Переместить / группа</button> ${origins ? "" : esc(G().mountDimensions(p,el).map(d => G().dimensionLabel(d) + " см").join(" "))}</div>` : ""}
      ${isBeamEl ? `<div class="ep-plan-srow">${T.beamSide}
        <button type="button" class="ep-plan-chip ep-clickable" data-pe-beamside="1">${T.beamSideFlip}</button>
      </div>` : ""}
      <div class="ep-plan-srow">${T.presets}
        ${[hp.socket, hp.switch, hp.kitchen].map((v) => `<button type="button" class="ep-plan-chip ep-clickable" data-pe-preset="${v}">${v}</button>`).join("")}
      </div>
      ${el.type === "relay" ? "" : circuitRow(el)}
      ${editorOverlay ? "" : routeRowHtml(el, armed)}
      ${EP.Plan.Circuits ? EP.Plan.Circuits.chainHtml(p, el) : ""}
      ${t.layerChoice ? outLayerRow(el) : ""}
      ${el.type === "output3" ? threeKindRow(el) : ""}
      ${kindRow(el)}
      ${t.dev ? devRow(el) : ""}
      ${ledRow(el)}
      ${wireRow(el)}
      ${zigbeeRow(el)}
      ${t.targets ? switchTargetRow(el) : ""}
      ${t.feedChoice ? feedRow(el) : ""}
      ${el.type === "riser" ? riserRow(el) : ""}
      ${el.type === "block" ? blockHtml(el) : ""}
      <div class="ep-plan-srow">${T.status}:
        ${STATUS.map(([v, l]) => `<button type="button" class="ep-plan-chip ep-clickable ${el.status === v ? "on" : ""}" data-pe-status="${v}">${l}</button>`).join("")}
      </div>
      <div class="ep-plan-srow" id="ep-pe-photos">${photosHtml(el)}</div>
      <div class="ep-plan-srow"><button type="button" class="ep-plan-tbtn ep-clickable" data-pe-photo>${T.photo} (${(el.photos || []).length})</button></div>
      <div class="ep-plan-srow ep-plan-sbtns ep-plan-actbar">
        <button type="button" class="ep-plan-tbtn is-primary ep-clickable" data-pe-apply>${T.apply}</button>
        <button type="button" class="ep-plan-tbtn ep-plan-danger ep-clickable" data-pe-del>${T.del}</button>
      </div>
      <input id="ep-pe-file" type="file" accept="image/*" capture="environment" hidden>`);
    rooms().renderScene();
    if (origins && $("#ep-pe-distance")) {
      const side = $("#ep-pe-origin"), dist = $("#ep-pe-distance"), raw = $("#ep-pe-off");
      const update = () => {
        const o = origins[Number(side.value)];
        dist.value = raw.value === "" ? "" : Math.round((Number(raw.value) - o.at) * o.sign * 100) / 100;
      };
      dist.max = String(Math.round((origins[1].at - origins[0].at) * 100) / 100);
      side.onchange = update;
      dist.oninput = () => {
        const o = origins[Number(side.value)];
        raw.value = dist.value === "" ? "" : String(o.at + o.sign * Number(dist.value));
      };
      update();
    }
    // после ↶/↷ — перерисовать по новой модели (или закрыть, если точки больше нет)
    if (rooms().setSheetObj) rooms().setSheetObj("el", el.id, () => { const e2 = (core().project.elements || []).find((x) => x.id === el.id); if (!e2) return false; openEditor(e2, { keepView: true }); return true; }, editorOverlay);
    // камеру главного вида двигаем ТОЛЬКО у обычного редактора: накладной висит поверх
    // развёртки, там своя картина стены, и подвинуть план под ним — значит дёрнуть вид,
    // которого пользователь сейчас не видит
    if (!editorOverlay && !(opts && opts.keepView)) {
      const pt = G().elemPoint(p, el);
      if (pt && rooms().ensureVisibleAboveSheet) rooms().ensureVisibleAboveSheet(pt);
    }
  }
  function openOpeningEditor(op, opts) {
    S.selId = op.id;
    const p = core().project, wall = G().wallById(p, op.wallId);
    const kind = op.kind || (op.type === "window" ? "window" : "door");
    const meta = OPEN_TYPES[kind] || OPEN_TYPES.door;
    const swingKind = kind === "door" || kind === "balcony";
    rooms().openSheet(`<div class="ep-plan-srow" data-draft-scope="op:${esc(op.id)}"><b>${esc(meta.name)} ${esc(openingNum(p, op))}</b>
        <span>· стена ${wall ? wall.n : "?"} (${wall ? Math.round(wall.len) : 0} см)</span></div>
      <div class="ep-plan-srow">Тип:
        ${Object.keys(OPEN_TYPES).map((k) => `<button type="button" class="ep-plan-chip ep-clickable ${kind === k ? "on" : ""}" data-po-kind="${k}">${esc(OPEN_TYPES[k].name)}</button>`).join("")}
      </div>
      <div class="ep-plan-srow ep-plan-s2">
        <label>${T.offset}<input id="ep-po-off" type="number" inputmode="numeric" min="0" value="${Math.round(op.offset)}" data-draft></label>
        <label>Ширина, см<input id="ep-po-w" type="number" inputmode="numeric" min="40" value="${Math.round(op.width)}" data-draft></label>
      </div>
      <div class="ep-plan-srow ep-plan-s2">
        <label>Высота проёма, см<input id="ep-po-h" type="number" inputmode="numeric" min="40" value="${Math.round(op.height || 200)}" data-draft></label>
        <label>Низ от пола, см<input id="ep-po-sill" type="number" inputmode="numeric" min="0" value="${Math.round(op.sill || 0)}" data-draft></label>
      </div>
      ${swingKind ? `<div class="ep-plan-srow">
        <button type="button" class="ep-plan-chip ep-clickable" data-po-hinge>Петли: ${op.hinge === "a" ? "слева" : "справа"}</button>
        <button type="button" class="ep-plan-chip ep-clickable" data-po-flip>Открывание: ${op.flip > 0 ? "внутрь" : "наружу"}</button>
      </div>` : ""}
      <div class="ep-plan-srow">Розетки в откосе:
        <button type="button" class="ep-plan-chip ep-clickable" data-po-reveal="a">＋ слева</button>
        <button type="button" class="ep-plan-chip ep-clickable" data-po-reveal="b">＋ справа</button>
      </div>
      ${revealListHtml(p, op)}
      <div class="ep-plan-modehint">Проём можно тянуть пальцем прямо по плану — он едет вдоль стены, а если довести до другой стены, перевесится на неё (створка развернётся сама). По высоте («Низ от пола») проём тянется в развёртке стены. Розетка в откосе стоит на кромке проёма (слева/справа), тапни её на плане для редактирования. Номера проёмов вкл/выкл — слой «Подписи» (🗂).</div>
      <div class="ep-plan-srow ep-plan-sbtns ep-plan-actbar">
        <button type="button" class="ep-plan-tbtn is-primary ep-clickable" data-po-apply>${T.apply}</button>
        <button type="button" class="ep-plan-tbtn ep-plan-danger ep-clickable" data-po-del>${T.del}</button>
      </div>`);
    rooms().renderScene();
    // после ТЯГИ проёма вид не дёргаем (пользователь только что сам выбрал, куда смотреть) —
    // подтягиваем проём из-под шторки только при обычном открытии по тапу (тот же
    // keepView-паттерн, что у sheetMoveRoom в plan-rooms.js)
    if (!(opts && opts.keepView) && wall && rooms().ensureVisibleAboveSheet) {
      rooms().ensureVisibleAboveSheet(openingBox(p, op) || G().pointAtOffset(wall, op.offset + op.width / 2));
    }
    if (rooms().enableOpeningDrag) rooms().enableOpeningDrag(op.id); // тяга по плану
    if (rooms().setSheetObj) rooms().setSheetObj("op", op.id, () => { const o2 = (core().project.openings || []).find((x) => x.id === op.id); if (!o2) return false; openOpeningEditor(o2, { keepView: true }); return true; });
  }
  // розетки, привязанные к откосу этого проёма (el.reveal.openingId === op.id)
  function revealSockets(p, op) { return (p.elements || []).filter((e) => e.reveal && e.reveal.openingId === op.id); }
  function revealListHtml(p, op) {
    const rs = revealSockets(p, op);
    if (!rs.length) return "";
    return `<div class="ep-plan-srow ep-plan-sbtns">${rs.map((e) =>
      `<button type="button" class="ep-plan-chip ep-clickable" data-po-revedit="${esc(e.id)}">${e.reveal.side === "b" ? "справа" : "слева"} · h=${Math.round(e.height)}</button>` +
      `<button type="button" class="ep-plan-chip ep-plan-danger ep-clickable" data-po-revdel="${esc(e.id)}">✕</button>`).join("")}</div>`;
  }
  function currentOpening() { return (core().project.openings || []).find((o) => o.id === S.selId) || null; }
  // прямоугольник проёма целиком: вырез в стене и размах створки (G.openingShape — та же
  // геометрия, что рисует план), чтобы подвод вида показал дверь, а не её середину
  function openingBox(p, op) {
    const sh = G().openingShape ? G().openingShape(p, op) : null;
    if (!sh) return null;
    const half = (sh.th || 10) / 2 + 6, pts = [];
    [sh.a, sh.b].forEach((q) => { pts.push({ x: q.x + sh.n.x * half, y: q.y + sh.n.y * half }, { x: q.x - sh.n.x * half, y: q.y - sh.n.y * half }); });
    if (sh.swing) pts.push({ x: sh.swing.h.x + sh.n.x * sh.swing.r, y: sh.swing.h.y + sh.n.y * sh.swing.r }, sh.swing.far);
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    pts.forEach((q) => { x0 = Math.min(x0, q.x); y0 = Math.min(y0, q.y); x1 = Math.max(x1, q.x); y1 = Math.max(y1, q.y); });
    return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
  }

  // ---- карточка статуса (режим монтажника 👷): на объекте нужен статус, а не поля.
  // Три крупные кнопки + «Полный редактор»; после выбора карточка остаётся открытой —
  // видно, что отметилось, а следующий тап по точке просто откроет её карточку.
  function openStatusCard(el) {
    S.selId = el.id;
    const p = core().project, t = TYPES[el.type] || { name: el.type };
    const c = (p.circuits || []).find((x) => x.id === el.circuitId);
    const r = (p.rooms || []).find((x) => el.wallId && String(el.wallId).split(":")[0] === x.id);
    const btn = (v, l, ic) => `<button type="button" class="ep-mstat ep-clickable is-${v}${(el.status || "planned") === v ? " on" : ""}" data-pe-mstat="${v}"><b>${ic}</b><span>${l}</span></button>`;
    rooms().openSheet(`<div class="ep-plan-srow"><b>${esc(t.name)}</b>${r ? `<span>· ${esc(r.name)}</span>` : ""}<span class="ep-plan-flex"></span>
        <button type="button" class="ep-plan-mini ep-clickable" data-pe-mclose aria-label="Закрыть">✕</button></div>
      <div class="ep-plan-srow ep-plan-mshint">h=${Math.round(el.height)} см${c ? ` · линия <b style="color:${esc(c.color)}">${esc(c.name)}</b>` : " · без линии"}</div>
      <div class="ep-mstats">${btn("planned", "План", "○")}${btn("work", "В работе", "◐")}${btn("mounted", "Готово", "✓")}</div>
      <div class="ep-plan-srow ep-plan-sbtns ep-plan-actbar"><button type="button" class="btn ep-clickable" data-pe-mfull>✎ Полный редактор</button></div>`);
    rooms().renderScene();
    if (rooms().setSheetObj) rooms().setSheetObj("elst", el.id, () => { const e2 = (core().project.elements || []).find((x) => x.id === el.id); if (!e2) return false; openStatusCard(e2); return true; });
  }
  function openPanelEditor(pn, opts) {
    S.selId = pn.id;
    rooms().openSheet(`<div class="ep-plan-srow" data-draft-scope="pn:${esc(pn.id)}"><b>${esc(pn.name || "Щит")}</b></div>
      <div class="ep-plan-srow"><input id="ep-pe-pname" type="text" value="${esc(pn.name || "Щит")}" maxlength="30" data-draft></div>
      <div class="ep-plan-srow"><label class="ep-plan-chk"><input type="checkbox" data-pe-ptrafo="${esc(pn.id)}" ${pn.transformer ? "checked" : ""} data-draft>Трансформатор в слаботочном щите (24В для ленты)</label></div>
      <div class="ep-plan-srow"><label class="ep-plan-chk"><input type="checkbox" data-pe-prouter="${esc(pn.id)}" ${pn.router ? "checked" : ""} data-draft>Роутер — сюда идут все линии интернет/ТВ/видеонаблюдение</label></div>
      <div class="ep-plan-srow"><label class="ep-plan-chk"><input type="checkbox" data-pe-pavr="${esc(pn.id)}" ${pn.avr ? "checked" : ""} data-draft>Система АВР (автоматический ввод резерва: второй ввод / генератор)</label></div>
      <div class="ep-plan-srow"><label class="ep-plan-chk"><input type="checkbox" data-pe-pneptun="${esc(pn.id)}" ${pn.neptun ? "checked" : ""} data-draft>Контроллер «Нептун» — сюда идут датчики протечки</label></div>
      <div class="ep-plan-srow"><label class="ep-plan-chk"><input type="checkbox" data-pe-psec="${esc(pn.id)}" ${pn.security ? "checked" : ""} data-draft>Охранная панель — сюда идут датчики сигнализации и сирена</label></div>
      <div class="ep-plan-srow ep-plan-sbtns ep-plan-actbar">
        <button type="button" class="ep-plan-tbtn is-primary ep-clickable" data-pe-papply="${esc(pn.id)}">${T.apply}</button>
        <button type="button" class="ep-plan-tbtn ep-plan-danger ep-clickable" data-pe-pdel="${esc(pn.id)}">${T.del}</button>
      </div>`);
    rooms().renderScene();
    if (rooms().setSheetObj) rooms().setSheetObj("pn", pn.id, () => { const p2 = (core().project.panels || []).find((x) => x.id === pn.id); if (!p2) return false; openPanelEditor(p2, { keepView: true }); return true; });
    if (!(opts && opts.keepView) && rooms().ensureVisibleAboveSheet) rooms().ensureVisibleAboveSheet({ x: pn.x, y: pn.y });
  }
  // создаёт новую линию (QF) и назначает её элементу — первый незанятый цвет,
  // номер = максимум существующих QF + 1 (без повторов после удалений). Общая
  // логика для главного редактора точки (data-pe-circ-new) и карточки точки
  // в развёртке (data-pu-circ-new) — не дублировать подбор цвета/номера.
  // Префикс имени линии по слою элемента — просьба пользователя: «ютп не должен
  // падать как qf1, а просто (Int 1) и цифра динамичная». Интернет/ТВ/видеонаблюдение —
  // слаботочка (LV_LAYERS-паттерн, см. plan-routes.js isLvLayer/plan-calc.js LV_LAYERS),
  // у каждого своя, НЕЗАВИСИМАЯ от "QF" последовательность номеров (Int 1, Int 2…,
  // отдельно TV 1, TV 2…) — силовые/свет/ТП и т.п. остаются "QF" как раньше.
  function circuitPrefixFor(el) {
    const layer = el && el.layer;
    // «Вывод 24В» — СВОЙ префикс «24В» (просьба пользователя: «линии 24в надо
    // маркировать»): у output24 слой lv, поэтому без этой ветки линия 24В называлась бы
    // «Int N» и в подписи над точкой/однолинейке/смете читалась как интернет-линия.
    // Нумерация у каждого префикса своя (см. assignNewCircuit) → «24В1», «24В2»…
    if (el && G().isLv(el)) return G().lvPrefix(el); // «12В», «24В», «48В», «24В~»…
    // розетки от ИБП — своя линия от ИБП, своя нумерация «ИБП1, ИБП2…»
    if (el && el.type === "socket" && G().elKind(el) === "ups") return "ИБП";
    if (el && G().isAlarm(el)) return "ОС";
    if (layer === "lv") return "Int";
    if (layer === "tv") return "TV";
    if (layer === "cctv") return "CCTV";
    return "QF";
  }
  function assignNewCircuit(el) {
    const c = core();
    const colors = EP.Plan.Core.DEFAULTS.circuitColors;
    const cs = c.project.circuits;
    const used = new Set(cs.map((x) => x.color));
    const color = colors.find((col) => !used.has(col)) || colors[cs.length % colors.length];
    const prefix = circuitPrefixFor(el);
    // нумерация СВОЯ у каждого префикса — считаем максимум ТОЛЬКО среди линий,
    // чьё имя начинается именно с этого префикса (иначе "Int"/"TV" делили бы
    // одну последовательность номеров с "QF", как было бы при общем digit-strip)
    const re = new RegExp("^" + prefix + "\\s*(\\d+)$");
    const maxN = cs.reduce((m, x) => { const mm = re.exec(String(x.name)); const n = mm ? parseInt(mm[1], 10) : NaN; return Number.isFinite(n) ? Math.max(m, n) : m; }, 0);
    const circ = c.model.newCircuit(prefix + (maxN + 1), color, 16);
    // 3-фазный вывод (пятижилка/розетка 380) — линия сразу 3-полюсная: иначе автоподбор
    // кабеля дал бы 3 жилы, а по факту нужно 5 (см. autoCable в plan-scheme.js)
    if (el.type === "output3") { circ.poles = 3; circ.breaker = 25; }
    // линия освещения — на автомате 10A: под него кабель 3×1.5 (просьба «освещение 3×1.5»),
    // а подбор кабеля ниже таблицы больше не опускается (аудит 11.11, п.16) — при 16A был бы 2.5
    if (el.layer === "light" && el.type !== "output3") circ.breaker = 10;
    // прибор каталога: автомат, полюса и диф — по мощности (G.devNeed)
    devToCircuit(el, circ);
    cs.push(circ); el.circuitId = circ.id;
    return circ;
  }
  // низковольтная точка — на линию СВОЕГО напряжения (у 12 В и 24 В разные блоки питания в щите):
  // существующая линия этого напряжения, иначе новая «12В1», «24В~1»…
  function lvAssign(el) {
    const p = core().project, pre = G().lvPrefix(el);
    const re = new RegExp("^" + pre.replace(/[~]/g, "\\~") + "\\s*\\d+$");
    const same = (cid) => {
      const els = (p.elements || []).filter((e) => e.circuitId === cid && e.id !== el.id && e.type !== "junction");
      return els.length > 0 && els.every((e) => G().isLv(e) && G().lvPrefix(e) === pre);
    };
    const ex = (p.circuits || []).find((c) => re.test(String(c.name)) || same(c.id));
    if (ex) { el.circuitId = ex.id; return ex; }
    return assignNewCircuit(el);
  }
  // сменился вид точки, от которого зависит РОД линии (напряжение вывода, трек 220 ↔ 48 В):
  // точка уходит на подходящую линию, опустевшая прежняя линия убирается
  function relineAfterKind(el, wasLv, wasPre) {
    const p = core().project, nowLv = G().isLv(el);
    if (!wasLv && !nowLv) return;
    if (wasLv && nowLv && wasPre === G().lvPrefix(el)) return;
    const old = el.circuitId;
    el.circuitId = null;
    if (nowLv) lvAssign(el);
    else {
      // трек снова 220 В: на линию выключателя, который им управляет
      const sw = (p.elements || []).find((e) => e.circuitId && G().allTargetIds(e).indexOf(el.id) >= 0);
      if (sw) el.circuitId = sw.circuitId;
    }
    if (old && !(p.elements || []).some((e) => e.circuitId === old)) p.circuits = (p.circuits || []).filter((c) => c.id !== old);
  }
  // охранный извещатель: шлейфом (без линии) или своим кабелем (своя линия «ОС»)
  function wireRow(el) {
    if (el.type !== "alarm") return "";
    const own = el.wire === "own";
    return `<div class="ep-plan-srow">${T.wireLbl}
      <button type="button" class="ep-plan-chip ep-clickable ${own ? "" : "on"}" data-pe-wire="loop" aria-pressed="${!own}">${T.wireLoop}</button>
      <button type="button" class="ep-plan-chip ep-clickable ${own ? "on" : ""}" data-pe-wire="own" aria-pressed="${own}">${T.wireOwn}</button>
    </div><div class="ep-plan-srow ep-plan-dim">${own ? T.wireOwnHint : T.wireLoopHint}</div>`;
  }
  // применить проводку извещателя: своим кабелем — своя линия, шлейфом — линия снимается
  function applyWire(el, w) {
    const p = core().project;
    el.wire = w === "own" ? "own" : "loop";
    p.settings.alarmWiring = el.wire; // следующий датчик ставится так же
    if (el.wire === "own") { if (!el.circuitId) assignNewCircuit(el); return; }
    const old = el.circuitId; el.circuitId = null;
    if (old && !(p.elements || []).some((e) => e.circuitId === old)) p.circuits = (p.circuits || []).filter((c) => c.id !== old);
  }
  function ledRow(el) {
    if (el.type !== "output24") return "";
    const cur = el.led || "";
    return `<div class="ep-plan-srow">${T.ledLbl}
      ${LEDS.map(([k, nm]) => `<button type="button" class="ep-plan-chip ep-clickable ${cur === k ? "on" : ""}" data-pe-led="${esc(k)}" aria-pressed="${cur === k}">${esc(nm)}</button>`).join("")}
    </div>`;
  }
  function devToCircuit(el, circ) {
    const nd = G().devNeed(el);
    if (!nd || !circ) return;
    circ.breaker = nd.breaker; circ.poles = nd.poles;
    if (nd.rcd) circ.rcd = true;
  }
  // линия, на которой этот прибор — единственная точка (своя): ей и правим автомат при смене мощности
  function soloCircuitOf(el) {
    const p = core().project;
    if (!el.circuitId) return null;
    const mates = (p.elements || []).filter((e) => e.circuitId === el.circuitId && e.type !== "junction");
    if (mates.length !== 1 || mates[0].id !== el.id) return null;
    return (p.circuits || []).find((c) => c.id === el.circuitId) || null;
  }
  function zigbeeRow(el) {
    const p = core().project;
    if (el.type === "relay") {
      const owner = p.elements.find((e) => e.id === (el.params || {}).buttonId);
      const manual = (el.params || {}).position === "manual";
      return `<div class="ep-plan-srow"><b>${esc(G().zigbeeLabel(p, el))}</b>
        ${owner ? `<button type="button" class="ep-plan-chip ep-clickable" data-pe-control-open="${esc(owner.id)}">К кнопке</button>` : ""}</div>
        <div class="ep-plan-srow">Место:
          <button type="button" class="ep-plan-chip ep-clickable ${manual ? "" : "on"}" data-pe-control-place="auto">По правилу</button>
          <button type="button" class="ep-plan-chip ep-clickable ${manual ? "on" : ""}" data-pe-control-place="manual">Указать вручную</button>
        </div><div class="ep-plan-modehint">Одно реле — в подрозетнике кнопки; несколько — у выводов света. Для переноса выбери «Указать вручную». Линия задаётся у кнопки.</div>`;
    }
    if (el.type !== "zigbee") return "";
    const each = (el.params || {}).relayMode === "each";
    return `<div class="ep-plan-srow"><b>${esc(G().zigbeeLabel(p, el))}</b></div>
      <div class="ep-plan-srow">Реле:
        <button type="button" class="ep-plan-chip ep-clickable ${each ? "" : "on"}" data-pe-control-mode="all">Одно на весь свет</button>
        <button type="button" class="ep-plan-chip ep-clickable ${each ? "on" : ""}" data-pe-control-mode="each">У каждого вывода</button>
      </div><div class="ep-plan-modehint">Выбери свет ниже. Реле появятся автоматически. Первая цифра — номер кнопки, вторая — число её реле. Радиосвязь показывается пунктиром.</div>
      <div class="ep-plan-srow">${G().zigbeeRelays(p, el).map((r, i) => `<button type="button" class="ep-plan-chip ep-clickable" data-pe-control-open="${esc(r.id)}">Реле ${i + 1}</button>`).join("")}</div>`;
  }
  function kindRow(el) {
    const list = KINDS[el.type];
    if (!list) return "";
    const cur = G().elKind(el);
    return `<div class="ep-plan-srow">${T.kindLbl}
      ${list.map(([k, nm]) => `<button type="button" class="ep-plan-chip ep-clickable ${cur === k ? "on" : ""}" data-pe-kind="${esc(k)}" aria-pressed="${cur === k}">${esc(nm)}</button>`).join("")}
    </div>`;
  }
  // мощность и фазы прибора + что из этого следует (автомат, своя линия или шлейф)
  function devRow(el) {
    const d = G().DEVICES[el.type], nd = G().devNeed(el);
    if (!d || !nd) return "";
    const ph = d.p3ok ? `<span class="ep-plan-chips">${[1, 3].map((n) => `<button type="button" class="ep-plan-chip ep-clickable ${nd.poles === n ? "on" : ""}" data-pe-phases="${n}" aria-pressed="${nd.poles === n}">${n} ф</button>`).join("")}</span>` : "";
    return `<div class="ep-plan-srow"><label>${T.devWatt}<input id="ep-pe-watt" type="number" inputmode="numeric" min="1" step="100" value="${Math.round(nd.watt)}" data-pe-watt></label>${ph}</div>
      <div class="ep-plan-srow ep-plan-hintrow">${T.devNeed(nd)}</div>`;
  }
  // Назначение линии (автомата): чипы существующих линий + «новая». attr — префикс
  // data-атрибутов ("pe" в главном редакторе точки, "pu" в карточке точки развёртки —
  // РАЗНЫЕ обработчики: pe-* зовёт openEditor() и перерисовывает ВЕСЬ #ep-plan-sheet,
  // pu-* остаётся внутри развёртки и перерисовывает только карточку, см. plan-unfold.js).
  /* ---------- стояк: связка с парным стояком на другом этаже ----------
     Пара ВСЕГДА взаимная (a.riserLink===b.id и наоборот) — трассировка (riserPairs в
     plan-routes.js) односторонние ссылки игнорирует. Кнопка «＋ парный на …» создаёт
     стояк-двойник на выбранном этаже в ТЕХ ЖЕ координатах (стояк — вертикальный канал,
     он физически в одном месте на всех этажах) и связывает их сразу. */
  function riserMate(p, el) {
    if (!el || !el.riserLink) return null;
    const m = (p.elements || []).find((x) => x.id === el.riserLink);
    return (m && m.type === "riser" && m.riserLink === el.id) ? m : null;
  }
  function floorNameOf(p, fid) {
    const f = (p.floors || []).find((x) => x.id === fid);
    return f ? f.name : "этаж";
  }
  function riserRow(el) {
    const p = core().project;
    const mate = riserMate(p, el);
    const RT = EP.Plan.Routes;
    const role = (RT && RT.riserRole) ? RT.riserRole(p, el) : null;
    const roleTxt = role === "sink" ? "питает этот этаж" : role === "source" ? "уходит на другой этаж" : "";
    if (mate) {
      const run = (RT && RT.riserRun) ? Math.round(RT.riserRun(p, el)) : 0;
      return `<div class="ep-plan-srow">Связан: <b>${esc(floorNameOf(p, mate.floorId))}</b>
          ${roleTxt ? `<span>· ${roleTxt}</span>` : ""}${run ? `<span>· вертикаль ${run} см</span>` : ""}
          <button type="button" class="ep-plan-chip ep-clickable" data-pe-riser-unlink>✕ разорвать</button>
        </div>`;
    }
    const others = (p.floors || []).filter((f) => f.id !== el.floorId);
    const free = (p.elements || []).filter((x) => x.type === "riser" && x.id !== el.id && x.floorId !== el.floorId && !riserMate(p, x));
    return `<div class="ep-plan-srow">Стояк не связан — этаж по нему не питается.</div>
      ${others.length ? `<div class="ep-plan-srow">Создать парный:
        ${others.map((f) => `<button type="button" class="ep-plan-chip ep-clickable" data-pe-riser-make="${esc(f.id)}">＋ ${esc(f.name)}</button>`).join("")}
      </div>` : `<div class="ep-plan-srow">Добавь второй этаж («✎ Этажи»), чтобы связать стояк.</div>`}
      ${free.length ? `<div class="ep-plan-srow">Связать с существующим:
        ${free.map((x) => `<button type="button" class="ep-plan-chip ep-clickable" data-pe-riser-link="${esc(x.id)}">${esc(floorNameOf(p, x.floorId))}</button>`).join("")}
      </div>` : ""}`;
  }
  /* ---- 🧵 трасса точки в её редакторе ----
     Есть своя трасса: длина и «✏️ Править трассу» — или, если уже вооружена, переключатель
     тяги (Ломать / Двигать) и «🧵 Ещё…» (полная карточка трассы с ↺ Авто, 🔄, 🧮). Трассы нет, а
     линия есть — «⚡ Проложить» (причину, если не выйдет, скажет сообщение над планом: заранее
     её не угадать — «ещё не строили» и «не получится» выглядят одинаково). */
  function routeRowHtml(el, armed) {
    const RT = EP.Plan.Routes, p = core().project;
    if (!RT || !RT.ownRoute) return "";
    const own = RT.ownRoute(p, el.id);
    if (own) {
      const len = G().fmtLen(G().polylineLen(own.points || []));
      if (!armed) return `<div class="ep-plan-srow ep-plan-rtrow"><b>${T.rtTitle}</b><span class="ep-plan-mshint">${esc(len)}</span><span class="ep-plan-flex"></span>
        <button type="button" class="ep-plan-chip ep-clickable" data-pe-redit>${T.rtEdit}</button></div>`;
      const mode = rooms().routeDragMode ? rooms().routeDragMode() : "point";
      return `<div class="ep-plan-srow ep-plan-rtrow is-armed"><b>${T.rtTitle}</b><span class="ep-plan-mshint">${esc(len)} · ${T.rtArmedHint}</span></div>
        <div class="ep-plan-srow ep-plan-sbtns">
          <button type="button" class="ep-plan-chip ep-clickable ${mode !== "segment" ? "on" : ""}" data-pe-rmode="point" aria-pressed="${mode !== "segment"}">${T.rtModePoint}</button>
          <button type="button" class="ep-plan-chip ep-clickable ${mode === "segment" ? "on" : ""}" data-pe-rmode="segment" aria-pressed="${mode === "segment"}">${T.rtModeSeg}</button>
          <span class="ep-plan-flex"></span>
          <button type="button" class="ep-plan-chip ep-clickable" data-pe-rmore>${T.rtMore}</button>
        </div>`;
    }
    if (!el.circuitId || !(RT.routable && RT.routable(el))) return "";
    return `<div class="ep-plan-srow ep-plan-rtrow"><b>${T.rtNone}</b><span class="ep-plan-flex"></span>
      <button type="button" class="ep-plan-chip ep-clickable" data-pe-rbuild>${T.rtBuild}</button></div>`;
  }
  /* Линию назначили — трасса сразу (plan-routes.js routeAssigned, без своего шага ↶). Своя
     трасса у точки есть — вооружаем её для правки на плане (редактор не закрывается); нет —
     над планом причина. Выключено в настройках трасс — молча, как раньше. */
  function afterAssign(el) {
    const RT = EP.Plan.Routes;
    if (!RT || !RT.routeAssigned) return null;
    const res = RT.routeAssigned([el.id]);
    if (res.off) return res;
    const own = RT.ownRoute(core().project, el.id);
    const flash = rooms().flash || rooms().toast;
    if (own) {
      if (!editorOverlay && rooms().armEditorRoute) rooms().armEditorRoute(el.id);
      if (res.built.some((r) => r.id === own.id)) {
        flash(T.rtBuilt(G().fmtLen(G().polylineLen(own.points || []))));
        // только что проложенная трасса — целиком над шторкой редактора: её сразу тянут, а
        // вид держал над шторкой только саму точку, и остальная трасса могла оказаться под ней
        // (поймано живой проверкой — тяга уходила в шторку). Замер — в ближайшем кадре, уже
        // по отрисованному редактору.
        if (!editorOverlay && rooms().ensureVisibleAboveSheet && rooms().boxOf) rooms().ensureVisibleAboveSheet(rooms().boxOf(own.points || [], 30));
      }
    } else {
      const u = res.unrouted.find((x) => x.id === el.id);
      if (u) flash(T.rtNot(u.reason));
    }
    return res;
  }
  /* Цель клавиши назначена (чип или 🎯 тапом) — у неё появилась линия (syncTargetCircuit), а с
     ней и трасса. Если трассы в проекте уже есть, это сделала автоперестройка ("elem-target" в
     AUTOREBUILD_ON — она прокладывает и новые точки); если трасс ещё нет совсем, её не будет —
     тогда прокладываем цель (и её выключатель) сами. Сообщение — только о результате. */
  function afterTargetLink(tgt, hadRoutes) {
    const RT = EP.Plan.Routes, p = core().project;
    if (!tgt || !RT || !RT.routeAssigned || hadRoutes) return null;
    const res = RT.routeAssigned([tgt.id]);
    if (res.off) return res;
    const own = RT.ownRoute(p, tgt.id), flash = rooms().flash || rooms().toast;
    if (own && res.built.some((r) => r.id === own.id)) flash(T.rtTgtBuilt(G().fmtLen(G().polylineLen(own.points || []))));
    else { const u = res.unrouted.find((x) => x.id === tgt.id); if (u) flash(T.rtNot(u.reason)); }
    return res;
  }
  function circuitRow(el, attr) {
    const a = attr || "pe";
    const cs = core().project.circuits || [];
    return `<div class="ep-plan-srow">Линия:
      ${cs.map((c) => `<button type="button" class="ep-plan-chip ep-clickable ${el.circuitId === c.id ? "on" : ""}" data-${a}-circ="${esc(c.id)}" style="border-color:${esc(c.color)}"><i class="ep-plan-cdot" style="background:${esc(c.color)}"></i>${esc(c.name)}·${c.breaker}A</button>`).join("")}
      <button type="button" class="ep-plan-chip ep-clickable" data-${a}-circ-new>+ линия</button>
    </div>`;
  }

  // тип вывода (силовой/слаботочный) — для "Вывода" из стены/потолка/пола
  // Вывод 3ф: как физически заканчивается линия — «пятижилкой» под клеммы прибора
  // (варочная, котёл, каменка) или силовой РОЗЕТКОЙ 3ф. От этого зависит только
  // подпись/смета: трасса, штроба и кабель считаются одинаково (5 жил по линии).
  const THREE_KINDS = [["cable", "Пятижилка (под клеммы)"], ["socket", "Розетка 3ф"]];
  function threeKindRow(el) {
    const cur = el.threeKind === "socket" ? "socket" : "cable";
    return `<div class="ep-plan-srow">Окончание:
      ${THREE_KINDS.map(([k, nm]) => `<button type="button" class="ep-plan-chip ep-clickable ${cur === k ? "on" : ""}" data-pe-3kind="${k}">${esc(nm)}</button>`).join("")}
    </div>`;
  }

  function outLayerRow(el) {
    return `<div class="ep-plan-srow">${T.outLayer}
      ${OUT_LAYERS.map(([v, lk]) => `<button type="button" class="ep-plan-chip ep-clickable ${(el.layer || "power") === v ? "on" : ""}" data-pe-outlayer="${v}">${esc(T[lk])}</button>`).join("")}
    </div>`;
  }
  // выключатель: тип (обычный/проходной/перекрёстный) — влияет на разводку и коннекторы
  function switchKindRow(el) {
    return `<div class="ep-plan-srow">${T.swKindLbl}
      ${SW_KINDS.map(([v, lk]) => `<button type="button" class="ep-plan-chip ep-clickable ${(el.swKind || "normal") === v ? "on" : ""}" data-pe-swkind="${v}">${esc(T[lk])}</button>`).join("")}
    </div>`;
  }
  // Для связанных выключателей число клавиш меняется сразу по цепочке.
  function switchKeysRow(el) {
    if (el.swKind === "dimmer") return "";
    return `<div class="ep-plan-srow">${T.swKeysLbl}
      ${[1, 2, 3].map((n) => `<button type="button" class="ep-plan-chip ep-clickable ${(el.keys || 1) === n ? "on" : ""}" data-pe-swkeys="${n}">${n}</button>`).join("")}
    </div>`;
  }
  // куда идёт свет от каждой клавиши: ручной выбор + авто по линии (пунктир на плане).
  // Типы-цели РАСШИРЕНЫ (просьба пользователя: «выбор кликнуть на проекте к какому
  // свету, бра, выводу 24, розетке, или просто выводу от клавиши идёт») — не только
  // свет/вывод: бра/трек/розетка/блок/вывод 24В тоже могут быть целью клавиши.
  // 🎯 «На плане» — назначение цели ТАПОМ по точке прямо на плане (armTargetPick в
  // plan-rooms.js): шторка закрывается, следующий тап по подходящей точке (ЛЮБОЙ
  // комнаты, не только своей) назначает её этой клавише и возвращает редактор.
  const SW_TARGET_TYPES = { light: 1, bra: 1, track: 1, fan: 1, output: 1, output24: 1, socket: 1, block: 1 };
  // Клавиша назначена точке → ЛИНИЯ ТОЧКИ проставляется АВТОМАТИЧЕСКИ (просьба
  // пользователя: «если клавиша назначена на точку, то зачем на точке указывать линию,
  // можно автоматизировать»):
  //  · 220В-цель (свет/бра/трек/вывод/розетка) питается ЧЕРЕЗ выключатель, т.е. физически
  //    сидит на ЛИНИИ ВЫКЛЮЧАТЕЛЯ — синхронизируем всегда, когда у выключателя линия есть
  //    (иначе кабель «от выключателя до точки» попал бы в другую линию сметы, чем питание
  //    самого выключателя). Своя линия у такой точки физически невозможна.
  //  · «Вывод 24В» — на СВОЕЙ 24В-линии (её коммутирует трансформатор в щите, а не сам
  //    выключатель): если линии нет — берём существующую 24В-линию проекта, иначе создаём
  //    новую (префикс «24В», см. circuitPrefixFor).
  function syncTargetCircuit(sw, target) {
    if (!sw || !target) return null;
    const p = core().project;
    if (G().isLv(target)) {
      if (target.circuitId) return null;
      return lvAssign(target);
    }
    if (!sw.circuitId || target.circuitId === sw.circuitId) return null;
    target.circuitId = sw.circuitId;
    return (p.circuits || []).find((c) => c.id === sw.circuitId) || null;
  }
  // Уточнение по слаботочке (просьба пользователя: «должно быть уточнение — питание по
  // ютп, или отдельно кг ввгнг 3×1.5, и ютп или оптика»): чем прибор ПИТАЕТСЯ и по чему
  // передаёт ДАННЫЕ. От этого напрямую зависит смета: PoE — один кабель (витая пара),
  // отдельное питание — ДВА кабеля (КГ ВВГнг 3×1.5 + витая пара или оптика) на ту же длину.
  const FEEDS = [["poe", "Питание по UTP (PoE)"], ["sep", "Питание отдельно 3×1.5"]];
  const DATAS = [["utp", "Данные: витая пара"], ["fiber", "Данные: оптика"]];
  function feedRow(el) {
    const f = el.feed === "sep" ? "sep" : "poe";
    const d = el.data === "fiber" ? "fiber" : "utp";
    return `<div class="ep-plan-srow">${FEEDS.map(([k, nm]) => `<button type="button" class="ep-plan-chip ep-clickable ${f === k ? "on" : ""}" data-pe-feed="${k}">${esc(nm)}</button>`).join("")}</div>
      <div class="ep-plan-srow">${DATAS.map(([k, nm]) => `<button type="button" class="ep-plan-chip ep-clickable ${d === k ? "on" : ""}" data-pe-data="${k}">${esc(nm)}</button>`).join("")}</div>`;
  }

  function switchTargetRow(el) {
    const p = core().project;
    const roomId = el.wallId ? String(el.wallId).split(":")[0] : null;
    const pool = roomId ? G().elementsInRoom(p, roomId) : p.elements;
    const opts = pool.filter((e) => e.id !== el.id && SW_TARGET_TYPES[e.type] &&
      (el.type !== "zigbee" || (G().zigbeeTarget(e) && G().sameFloor(p, el, e))));
    // Порядок не зависит от выделения. Лампы остаются на тех же местах при каждом тапе.
    opts.sort((a,b) => Number(a.type === "socket") - Number(b.type === "socket"));
    const keys = el.swKind === "dimmer" ? 1 : Math.max(1, el.keys || 1);
    const numbers = EP.Plan.Export?.numbered(p) || new Map();
    const tag = e => numbers.get(e.id) || ((TYPES[e.type] || {}).glyph || "?") + " №" + (p.elements.indexOf(e) + 1);
    const rows = [];
    for (let ki = 0; ki < keys; ki++) {
      // целей у клавиши может быть НЕСКОЛЬКО (просьба пользователя: «на одну клавишу
      // задавать несколько 24 вольта… с одной клавиши включать 2 трансформатора, или одно
      // питание сразу на три») — чипы работают как МУЛЬТИВЫБОР: тап добавляет/убирает цель
      const manualIds = G().targetIdsOf ? G().targetIdsOf(el, ki) : [];
      const hasManual = manualIds.length > 0;
      const auto = G().switchTarget ? G().switchTarget(p, el, ki) : null; // с учётом текущих ручных
      const label = el.type === "zigbee" ? "Свет через реле:" : keys > 1 ? `${T.swTarget} клавиша ${ki + 1}:` : T.swTarget;
      // ручные цели из ДРУГИХ комнат не попадают в opts (пул комнаты) — показываем каждую
      // отдельным подсвеченным чипом, иначе назначение выглядело бы потерянным
      const foreign = manualIds.filter((id) => !opts.some((e) => e.id === id)).map((id) => {
        const fe = (p.elements || []).find((e) => e.id === id);
        return fe ? `<button type="button" class="ep-plan-chip ep-clickable on" data-pe-target="${ki}:${esc(id)}">${esc(tag(fe))} ✓</button>` : "";
      }).join("");
      const clear = G().chainSw(el) || el.type === "zigbee" || (keys > 1 && (ki > 0 || G().allTargetIds(el).length));
      const caption = clear ? "Снять выбор" : "Авто" + (!hasManual && auto ? " → " + esc(tag(auto)) : "");
      rows.push(`<section class="ep-plan-key">
        <b>${label} ${manualIds.length || (auto ? "авто" : "0")}</b>
        <div class="ep-plan-key-actions">
          <button type="button" class="ep-plan-chip ep-clickable ${!hasManual && auto ? "on" : ""}" data-pe-target="${ki}:auto">${caption}</button>
          <button type="button" class="ep-plan-chip ep-clickable" data-pe-picktarget="${ki}">${T.swPick}</button>
        </div>
        <div class="ep-plan-key-grid">${opts.map((e) => `<button type="button" class="ep-plan-chip ep-clickable ${manualIds.includes(e.id) ? "on" : ""}" aria-pressed="${manualIds.includes(e.id)}" data-pe-target="${ki}:${esc(e.id)}">${esc(tag(e))}</button>`).join("")}${foreign}</div>
      </section>`);
    }
    if (keys > 1) rows.push('<div class="ep-plan-srow ep-plan-hintrow">Нажми точку в строке нужной клавиши, чтобы перенести её. Повторное нажатие снимает назначение.</div>');
    if (rows.length) rows.push(`<div class="ep-plan-srow ep-plan-hintrow">${T.swMulti}</div>`);
    return rows.join("");
  }
  // цепочка проходных/перекрёстных: провод к СЛЕДУЮЩЕМУ звену; без chainNext — это
  // последнее звено, оно ведёт к лампе (см. switchTargetRow выше)
  function switchChainRow(el) {
    if (!G().chainSw(el)) return "";
    const p = core().project;
    const pool = p.elements.filter(e => G().canLinkSwitch(p, el, e));
    const numbers = EP.Plan.Export?.numbered(p) || new Map();
    const step = G().lightLabels(p, numbers, el.id).get(el.id);
    return `<div class="ep-plan-modehint">Число клавиш общее для цепочки. Свет назначается на последнем звене. В смете каждый канал между звеньями считается отдельно.</div><div class="ep-plan-srow">${esc(numbers.get(el.id) || "")} ${esc(step || "")} ${T.swChain}
      <button type="button" class="ep-plan-chip ep-clickable ${!el.chainNext ? "on" : ""}" data-pe-chain="">${T.swChainLast}</button>
      ${pool.map((e) => `<button type="button" class="ep-plan-chip ep-clickable ${el.chainNext === e.id ? "on" : ""}" data-pe-chain="${esc(e.id)}">${esc(SW_KIND_GLYPH[e.swKind || "normal"])} ${esc(numbers.get(e.id) || e.offset)}</button>`).join("")}
      ${!pool.length ? `<span class="ep-plan-modehint">${T.swChainNone}</span>` : ""}
    </div>`;
  }

  /* Клавишность и вид для КАЖДОГО выключателя-поста внутри блока. Раньше их задать было
     негде вовсе: пост — просто строка-тип в params.items, и любой выключатель в рамке
     считался однокнопочным обычным (и в символе, и в коннекторах сметы). Свойства лежат
     ПАРАЛЛЕЛЬНО в params.itemMeta[i] (см. G.postMeta) — форма самих items не менялась,
     старые проекты читаются как были.
     ОГРАНИЧЕНИЕ (осознанное): ЦЕПОЧКУ проходных и ЦЕЛЬ клавиши посту задать по-прежнему
     нельзя — и то и другое ссылается на элемент ПО ID, а у поста своего id нет, индекс же
     не годится: он съезжает, как только удалить пост левее. Для цепочки ставится
     отдельный выключатель (не в рамке). */
  function postMetaSet(el, i, patch) {
    el.params = el.params || {};
    const meta = (el.params.itemMeta = el.params.itemMeta || []);
    meta[i] = Object.assign({ keys: 1, swKind: "normal" }, meta[i] || {}, patch);
    return meta[i];
  }
  function postSwitchRows(el, items) {
    const idx = items.map((k, i) => (k === "switch" ? i : -1)).filter((i) => i >= 0);
    if (!idx.length) return "";
    return idx.map((i) => {
      const pm = G().postMeta(el, i);
      const kinds = SW_KINDS.map(([v, lk]) =>
        `<button type="button" class="ep-plan-chip ep-clickable ${pm.swKind === v ? "on" : ""}" data-pe-pkind="${i}:${v}">${esc(T[lk])}</button>`).join("");
      const keys = pm.swKind !== "normal" ? "" : [1, 2, 3].map((n) =>
        `<button type="button" class="ep-plan-chip ep-clickable ${pm.keys === n ? "on" : ""}" data-pe-pkeys="${i}:${n}">${n}</button>`).join("");
      return `<div class="ep-plan-srow">Пост ${i + 1} (выключатель): ${kinds}${keys ? " · клавиш: " + keys : ""}</div>`;
    }).join("");
  }
  // «Сборка блока»: рамка с постами (как на бумажных схемах — 1-6 в общей рамке)
  function blockHtml(el) {
    const items = (el.params && el.params.items) || [];
    const autoIdx = G().blockEntryIndex ? G().blockEntryIndex(el) : 0;
    const entrySet = el.entryPost != null;
    return `<div class="ep-plan-srow"><b>${T.blockTitle}</b><span class="ep-plan-flex"></span><span>${T.blockPosts(items.length, CFG.blockMax)}</span></div>
      <div class="ep-plan-blockframe">${items.map((k, i) =>
        `<button type="button" class="ep-plan-post ep-clickable" data-pe-bdel="${i}" aria-label="Убрать пост ${esc((TYPES[k] || {}).name || k)}">${esc((TYPES[k] || {}).glyph || "?")}</button>`).join("")}
      </div>
      <div class="ep-plan-srow">${T.blockAdd}
        ${BLOCK_TYPES.map((k) => `<button type="button" class="ep-plan-chip ep-clickable" data-pe-badd="${k}">+${esc(TYPES[k].glyph)}</button>`).join("")}
      </div>
      <div class="ep-plan-srow">Штроба к посту:
        ${items.map((k, i) => `<button type="button" class="ep-plan-chip ep-clickable ${(entrySet ? el.entryPost === i : autoIdx === i) ? "on" : ""}" data-pe-entry="${i}">${i + 1}</button>`).join("")}
        <button type="button" class="ep-plan-chip ep-clickable ${entrySet ? "" : "on"}" data-pe-entry="auto">Авто</button>
      </div>
      ${postSwitchRows(el, items)}
      <div class="ep-plan-srow">Ориентация:
        <button type="button" class="ep-plan-chip ep-clickable" data-pe-brot="1">⟳ ${el.blockVert ? "Вертикальный" : "Горизонтальный"} · развернуть 90°</button>
      </div>
      <div class="ep-plan-srow ep-plan-sbtns">
        <button type="button" class="ep-plan-tbtn ep-clickable" data-pe-mybsave="${esc(el.id)}">💾 В библиотеку</button>
      </div>
      <div class="ep-plan-modehint">${T.blockTapDel} · штроба входит в выбранный подрозетник. Сохранённый блок ставится одним тапом из палитры 🔌.</div>`;
  }

  // el.photos хранит короткие id (байты — в IndexedDB, см. plan-core.js) — src
  // достаём через photoUrl(id) из уже прогруженного при открытии проекта кэша
  // (синхронно, без ожидания). Фолбэк на сам id — на случай ОЧЕНЬ старого
  // проекта, ещё не прошедшего миграцию (openProject мигрирует всегда, но
  // защищаемся от неучтённого пути), где id может внезапно оказаться
  // "data:..."-строкой напрямую.
  function photosHtml(el) {
    const c = core();
    return (el.photos || []).map((id, i) => {
      const src = (typeof id === "string" && id.startsWith("data:")) ? id : ((c.photoUrl && c.photoUrl(id)) || "");
      const nm = photoMarks(el, i).length;
      return `<span class="ep-plan-ph"><img src="${src}" alt="фото точки" data-pe-phopen="${i}">
        ${nm ? `<i class="ep-plan-phcnt" data-pe-phopen="${i}">➚${nm}</i>` : ""}
        <button type="button" data-pe-phdel="${i}" aria-label="Удалить фото">✕</button></span>`;
    }).join("");
  }
  /* ---------- разметка поверх фотофиксации ----------
     Фото точки хранились, но рисовать по ним было нельзя — а на объекте именно это и
     нужно: «вот сюда штробу», «этот кабель — свет». Метка = стрелка + необязательная
     подпись, координаты НОРМАЛИЗОВАНЫ (0..1 от размера фото), поэтому не зависят ни от
     размера превью, ни от экрана, на котором открыли. Живут в el.photoMarks[photoId]
     (ключ — id фото, а не индекс: удалили соседнее фото — метки не перепутались).
     Байты фото не трогаем вообще — они в IndexedDB, метки лежат в модели проекта. */
  // Ключ — сам id фото (uid("ph") → "ph"+base36, БЕЗ подчёркивания: проверять префикс
  // "ph_" бессмысленно, это уже стоило одного живого прогона). Настоящее различие —
  // мигрированный id против ЛЕГАСИ-строки "data:...": у второй ключом берём индекс.
  const photoKey = (el, i) => {
    const id = (el.photos || [])[i];
    return (typeof id === "string" && id && id.slice(0, 5) !== "data:") ? id : "#" + i;
  };
  const photoMarks = (el, i) => ((el.photoMarks || {})[photoKey(el, i)] || []);
  function photoMarksSvg(marks) {
    return `<svg class="ep-plan-phsvg" viewBox="0 0 100 100" preserveAspectRatio="none">
      <defs><marker id="ep-ph-arw" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse">
        <path d="M 0 0 L 10 5 L 0 10 z" fill="#f43f5e"/></marker></defs>
      ${marks.map((m) => `<line x1="${m.x1 * 100}" y1="${m.y1 * 100}" x2="${m.x2 * 100}" y2="${m.y2 * 100}"
        stroke="#f43f5e" stroke-width="0.9" vector-effect="non-scaling-stroke" marker-end="url(#ep-ph-arw)"/>`).join("")}
    </svg>`;
  }
  // Подписи — обычным HTML поверх фото (в SVG с preserveAspectRatio="none" текст
  // растянулся бы вместе с картинкой и поехал по пропорциям).
  function photoLabelsHtml(marks) {
    return marks.map((m, i) => m.text
      ? `<span class="ep-plan-phlab" style="left:${(m.x1 * 100).toFixed(2)}%;top:${(m.y1 * 100).toFixed(2)}%">${esc(m.text)}<b data-pe-phmdel="${i}" role="button" aria-label="Убрать метку">✕</b></span>`
      : `<span class="ep-plan-phlab is-bare" style="left:${(m.x1 * 100).toFixed(2)}%;top:${(m.y1 * 100).toFixed(2)}%"><b data-pe-phmdel="${i}" role="button" aria-label="Убрать метку">✕</b></span>`).join("");
  }
  function openPhoto(el, i) {
    const c = core(), id = (el.photos || [])[i];
    if (id == null) return;
    const src = (typeof id === "string" && id.startsWith("data:")) ? id : ((c.photoUrl && c.photoUrl(id)) || "");
    let ov = document.getElementById("ep-plan-phov");
    if (!ov) {
      ov = document.createElement("div");
      ov.id = "ep-plan-phov";
      ov.className = "ep-plan-phov";
      document.body.appendChild(ov);
    }
    S.photo = { elId: el.id, i, draft: null };
    const marks = photoMarks(el, i);
    ov.innerHTML = `<div class="ep-plan-phbox">
        <div class="ep-plan-phhead"><b>Фото ${i + 1} из ${(el.photos || []).length}</b>
          <span class="ep-plan-flex"></span>
          <button type="button" class="ep-plan-mini ep-clickable" data-pe-phclose aria-label="Закрыть">✕</button></div>
        <div class="ep-plan-phwrap" data-pe-phcanvas>
          <img src="${src}" alt="фото точки">
          ${photoMarksSvg(marks)}${photoLabelsHtml(marks)}
        </div>
        <div class="ep-plan-srow"><input id="ep-pe-phtext" type="text" maxlength="60" placeholder="Подпись к стрелке (необязательно)"></div>
        <div class="ep-plan-modehint">Проведи пальцем по фото — появится стрелка. Подпись впиши до того, как проведёшь, или сразу после.</div>
      </div>`;
    ov.hidden = false;
    armPhotoDraw(ov);
  }
  function closePhoto() {
    const ov = document.getElementById("ep-plan-phov");
    if (ov) { ov.hidden = true; ov.innerHTML = ""; }
    S.photo = null;
  }
  // Рисование стрелки прямо по фото: pointerdown → move → up, координаты сразу
  // нормализуются по РЕАЛЬНОМУ боксу картинки (getBoundingClientRect), поэтому
  // одинаково работают на телефоне и на десктопе, при любом размере оверлея.
  function armPhotoDraw(ov) {
    const wrap = ov.querySelector("[data-pe-phcanvas]");
    if (!wrap) return;
    let from = null;
    const norm = (ev) => {
      const r = wrap.getBoundingClientRect();
      return { x: Math.max(0, Math.min(1, (ev.clientX - r.left) / (r.width || 1))), y: Math.max(0, Math.min(1, (ev.clientY - r.top) / (r.height || 1))) };
    };
    wrap.addEventListener("pointerdown", (ev) => {
      ev.preventDefault();
      from = norm(ev);
      try { wrap.setPointerCapture(ev.pointerId); } catch (e) {}
    });
    wrap.addEventListener("pointerup", (ev) => {
      if (!from) return;
      const to = norm(ev);
      const f = from; from = null;
      if (Math.hypot(to.x - f.x, to.y - f.y) < 0.04) return; // тап, а не стрелка
      const el = (core().project.elements || []).find((x) => x.id === (S.photo || {}).elId);
      if (!el) return;
      const c = core(), key = photoKey(el, S.photo.i);
      c.commit();
      el.photoMarks = el.photoMarks || {};
      el.photoMarks[key] = (el.photoMarks[key] || []).concat([{
        x1: f.x, y1: f.y, x2: to.x, y2: to.y,
        text: String((($("#ep-pe-phtext") || {}).value) || "").slice(0, 60)
      }]);
      c.persist("photo-mark");
      openPhoto(el, S.photo.i);
    });
  }
  function current() { return core().project.elements.find((e) => e.id === S.selId) || null; }
  // значение числового поля: ПУСТОЕ поле = NaN («не менять»), а не 0. Раньше
  // Number("") давал 0 — стёр «Высоту», нажал ✓, и розетка молча вставала на пол.
  // Запятая как десятичный разделитель тоже понимается (так печатают на телефоне).
  function numVal(sel) {
    const n = $(sel); const v = n && n.value != null ? String(n.value).trim() : "";
    return v ? Number(v.replace(",", ".")) : NaN;
  }
  // поле черновика менял человек? (plan-rooms.js draftDirty: data-orig ставит шторка при отрисовке)
  function dirtyF(sel) { const n = $(sel), R = rooms(); return !!n && (R.draftDirty ? R.draftDirty(n) : true); }
  // число из поля — ТОЛЬКО если его меняли (иначе NaN = «не трогать»): ✓ не должен затирать модель
  // устаревшим значением формы — точку/проём могли подвинуть тягой или вернуть ↶ (аудит Астры, п. 5-6)
  function dnum(sel) { return dirtyF(sel) ? numVal(sel) : NaN; }

  function applyEditor() {
    const c = core(), el = current(); if (!el) return;
    // только изменённые поля; без правок ✓ просто закрывает (без пустого шага ↶)
    const dist = $("#ep-pe-distance");
    if (dist && !dist.reportValidity()) return;
    const off = el.wallId ? dnum("#ep-pe-off") : NaN, h = dnum("#ep-pe-h");
    if (Number.isFinite(off) || Number.isFinite(h)) {
      c.commit();
      if (el.wallId) {
        const w = G().wallById(c.project, el.wallId);
        if (Number.isFinite(off) && w) el.offset = Math.max(0, Math.min(w.len, off));
      }
      if (Number.isFinite(h)) el.height = Math.max(0, h);
      c.persist("elem-edit");
    }
    // ✓ — применить и закрыть. У НАКЛАДНОГО редактора (поверх развёртки) закрываем только
    // его самого: под ним развёртка, и closeSheet() снёс бы её вместе с редактором —
    // ровно то, от чего накладной лист и заводился
    S.selId = null;
    if (!closeEditorOverlayAndRefresh()) rooms().closeSheet();
    rooms().renderScene();
  }
  // закрыть накладной редактор и обновить карточку точки в развёртке под ним (поля могли
  // измениться — высота, отступ, линия)
  function closeEditorOverlayAndRefresh() {
    if (!closeEditorOverlay()) return false;
    const U = EP.Plan.Unfold;
    if (U && U.refresh) U.refresh();
    return true;
  }
  function addPhoto(file) {
    const el = current(); if (!el) return;
    if ((el.photos || []).length >= CFG.photoMax) return;
    const rd = new FileReader();
    rd.onload = () => {
      const img = new Image();
      img.onload = () => {
        const k = Math.min(1, CFG.photoSide / Math.max(img.width, img.height));
        const cv = document.createElement("canvas");
        cv.width = Math.round(img.width * k); cv.height = Math.round(img.height * k);
        cv.getContext("2d").drawImage(img, 0, 0, cv.width, cv.height);
        const c = core();
        c.commit();
        el.photos = el.photos || [];
        // addPhoto кладёт байты в IndexedDB (фоново) и сразу в память — el.photos
        // хранит только id, поэтому commit()/persist() остаются лёгкими даже с фото
        el.photos.push(c.addPhoto ? c.addPhoto(cv.toDataURL("image/jpeg", 0.7)) : cv.toDataURL("image/jpeg", 0.7));
        c.persist("elem-photo");
        openEditor(el);
      };
      img.src = String(rd.result || "");
    };
    rd.readAsDataURL(file);
  }

  // ---------- события ----------
  // мощность прибора — на "change" (свой commit: не плодим шаг ↶ на каждую цифру); у своей
  // линии сразу правится автомат/полюса/диф
  document.addEventListener("change", (e) => {
    const t = e.target;
    if (!t || !t.matches || !t.matches("[data-pe-watt]")) return;
    if (!rooms() || !rooms().isActive()) return;
    const el = current(); if (!el || !G().DEVICES[el.type]) return;
    const w = numVal("#ep-pe-watt");
    if (!(w > 0)) return;
    const c = core(); c.commit();
    el.watt = Math.round(w);
    const solo = soloCircuitOf(el); if (solo) devToCircuit(el, solo);
    c.persist("elem-power"); openEditor(el, { keepView: true });
  });
  document.addEventListener("click", (e) => {
    if (!rooms() || !rooms().isActive()) return;
    const t = e.target; let b;
    if (t.closest("[data-pe-group-move]")) {
      const el = current(); if (el && !core().locked()) groupEditor(el); return;
    }
    // выбрал тип — палитра сворачивается вниз (просьба пользователя: «при выборе
    // хотел чтобы окно скрывалось… сворачивалось в нижнюю часть экрана»), холст
    // свободен для расстановки; вернуть — кнопка ︿ в правом нижнем углу
    if (t.closest("[data-pe-stars]")) { pickingFavorites = !pickingFavorites; sheetPalette(true); return; }
    if ((b = t.closest("[data-pe-type]"))) {
      const k = b.getAttribute("data-pe-type");
      if (pickingFavorites) {
        if (favoriteTypes.has(k)) favoriteTypes.delete(k); else favoriteTypes.add(k);
        b.classList.toggle("on", favoriteTypes.has(k));
        b.setAttribute("aria-pressed", String(favoriteTypes.has(k)));
        return;
      }
      recentTypes = [k, ...recentTypes.filter(x => x !== k)].slice(0, 3);
      selectType(k); sheetPalette(true);
      const sheet = $("#ep-plan-sheet");
      if (sheet) sheet.scrollTop = 0;
      rooms().collapseSheet(); return;
    }
    if ((b = t.closest("[data-pe-pool]"))) { // заготовка из пула — вооружаем её вместо типа
      const i = Number(b.getAttribute("data-pe-pool")) || 0;
      // храним И индекс, И id: если пул успел перезалить очередь (кнопка «В проект квартиры»
      // ещё раз), индексы сдвинутся, и по индексу поставился бы ЧУЖОЙ тип — id это исключает
      S.pool = { i: i, id: (poolQueue().items[i] || {}).id || null }; S.myb = null;
      sheetPalette(true); rooms().collapseSheet(); return;
    }
    if ((b = t.closest("[data-pe-mybdel]"))) {   // ✕ на чипе — убрать из библиотеки
      const id = b.getAttribute("data-pe-mybdel");
      myBlocksSave(myBlocks().filter((x) => x && x.id !== id));
      if (S.myb && S.myb.id === id) S.myb = null;
      sheetPalette(true); return;
    }
    if ((b = t.closest("[data-pe-myb]"))) {      // вооружаем свой блок вместо типа
      S.myb = { id: b.getAttribute("data-pe-myb") }; S.pool = null;
      sheetPalette(true); rooms().collapseSheet(); return;
    }
    if ((b = t.closest("[data-pe-mybsave]"))) {
      const el = (core().project.elements || []).find((x) => x.id === b.getAttribute("data-pe-mybsave"));
      if (el) saveMyBlock(el);
      return;
    }
    if (t.closest("[data-pe-poolclear]")) {
      if (!window.confirm(T.poolClearAsk)) return;
      poolQueueSave({ v: 1, items: [] }); S.pool = null; sheetPalette(true); return;
    }
    if ((b = t.closest("[data-pe-otype]"))) { S.openType = b.getAttribute("data-pe-otype"); sheetOpenings(true); rooms().collapseSheet(); return; } // как и палитра точек — свернуть вниз, холст свободен
    if ((b = t.closest("[data-pe-preset]"))) { const i = $("#ep-pe-h"); if (i && !i.disabled) i.value = b.getAttribute("data-pe-preset"); return; }
    if ((b = t.closest("[data-pe-riser-make]"))) {
      const c = core(), el = current(); if (!el || el.type !== "riser") return;
      const fid = b.getAttribute("data-pe-riser-make");
      if (!(c.project.floors || []).some((f) => f.id === fid)) return;
      c.commit();
      const mate = c.model.newElement("riser", null, 0, defaultHeight("riser"), TYPES.riser.layer);
      mate.floorId = fid;                       // ЯВНО: newElement ставит активный этаж
      mate.params = { x: el.params.x, y: el.params.y }; // стояк — один и тот же канал
      mate.riserLink = el.id; el.riserLink = mate.id;
      c.project.elements.push(mate);
      c.persist("riser-pair"); openEditor(el); return;
    }
    if ((b = t.closest("[data-pe-riser-link]"))) {
      const c = core(), el = current(); if (!el || el.type !== "riser") return;
      const other = (c.project.elements || []).find((x) => x.id === b.getAttribute("data-pe-riser-link"));
      if (!other || other.type !== "riser" || other.floorId === el.floorId) return;
      c.commit(); el.riserLink = other.id; other.riserLink = el.id;
      c.persist("riser-pair"); openEditor(el); return;
    }
    if (t.closest("[data-pe-riser-unlink]")) {
      const c = core(), el = current(); if (!el || el.type !== "riser") return;
      const m = riserMate(c.project, el);
      c.commit(); el.riserLink = null; if (m) m.riserLink = null;
      c.persist("riser-pair"); openEditor(el); return;
    }
    if ((b = t.closest("[data-pe-mstat]"))) {
      const c = core(), el = current(); if (!el) return;
      c.commit(); el.status = b.getAttribute("data-pe-mstat"); c.persist("elem-status"); openStatusCard(el); return;
    }
    if (t.closest("[data-pe-mfull]")) { const el = current(); if (el) openEditor(el); return; }
    if (t.closest("[data-pe-mclose]")) { S.selId = null; rooms().closeSheet(); rooms().renderScene(); return; }
    if ((b = t.closest("[data-pe-status]"))) {
      const c = core(), el = current(); if (!el) return;
      c.commit(); el.status = b.getAttribute("data-pe-status"); c.persist("elem-status"); openEditor(el); return;
    }
    if ((b = t.closest("[data-pe-badd]"))) {
      const c = core(), el = current(); if (!el || el.type !== "block") return;
      const items = (el.params.items = el.params.items || []);
      if (items.length >= CFG.blockMax) return;
      c.commit(); items.push(b.getAttribute("data-pe-badd")); c.persist("block-add"); openEditor(el); return;
    }
    if ((b = t.closest("[data-pe-bdel]"))) {
      const c = core(), el = current(); if (!el || el.type !== "block") return;
      const items = (el.params.items = el.params.items || []);
      if (items.length <= 1) return; // пустых рамок не бывает — удаляй сам блок
      c.commit();
      const di = Number(b.getAttribute("data-pe-bdel"));
      items.splice(di, 1);
      // мета постов — ПАРАЛЛЕЛЬНЫЙ массив, и он обязан ехать вместе с items: иначе после
      // удаления поста слева двухклавишность «переползла» бы на соседний
      if (el.params.itemMeta) el.params.itemMeta.splice(di, 1);
      c.persist("block-del"); openEditor(el); return;
    }
    if ((b = t.closest("[data-pe-pkind]"))) {
      const c = core(), el = current(); if (!el || el.type !== "block") return;
      const [i, v] = b.getAttribute("data-pe-pkind").split(":");
      c.commit(); postMetaSet(el, Number(i), { swKind: v }); c.persist("block-post"); openEditor(el); rooms().renderScene(); return;
    }
    if ((b = t.closest("[data-pe-pkeys]"))) {
      const c = core(), el = current(); if (!el || el.type !== "block") return;
      const [i, n] = b.getAttribute("data-pe-pkeys").split(":");
      c.commit(); postMetaSet(el, Number(i), { keys: Number(n) }); c.persist("block-post"); openEditor(el); rooms().renderScene(); return;
    }
    if ((b = t.closest("[data-pe-entry]"))) {
      const c = core(), el = current(); if (!el || el.type !== "block") return;
      const v = b.getAttribute("data-pe-entry");
      c.commit(); el.entryPost = v === "auto" ? null : Number(v); c.persist("block-entry"); openEditor(el); return;
    }
    if ((b = t.closest("[data-pe-brot]"))) {
      const c = core(), el = current(); if (!el || el.type !== "block") return;
      c.commit(); el.blockVert = !el.blockVert; c.persist("block-rot"); openEditor(el);
      if (rooms().renderScene) rooms().renderScene();
      return;
    }
    if ((b = t.closest("[data-pe-beamside]"))) {
      const c = core(), el = current(); if (!el) return;
      c.commit(); el.beamSide = (el.beamSide || 1) * -1; c.persist("elem-beamside"); openEditor(el);
      if (rooms().renderScene) rooms().renderScene();
      return;
    }
    if ((b = t.closest("[data-pe-outlayer]"))) {
      const c = core(), el = current(); if (!el) return;
      c.commit(); el.layer = b.getAttribute("data-pe-outlayer"); c.persist("elem-outlayer"); openEditor(el); return;
    }
    if ((b = t.closest("[data-pe-target]"))) {
      const c = core(), el = current(); if (!el || (el.type !== "switch" && el.type !== "zigbee")) return;
      const [kiStr, val] = b.getAttribute("data-pe-target").split(":");
      const ki = Number(kiStr) || 0;
      if (val !== "auto") {
        const candidate = c.project.elements.find((e) => e.id === val);
        if (el.type === "zigbee" && (!G().zigbeeTarget(candidate) || !G().sameFloor(c.project, el, candidate))) return;
        const conflict = candidate && G().zigbeeConflict(c.project, el, candidate);
        if (!G().allTargetIds(el).includes(val) && conflict && (el.type === "zigbee" || conflict.type === "zigbee")) {
          toast("Этот свет уже назначен другому управляющему устройству. Сначала сними прежнее назначение."); return;
        }
      }
      c.commit();
      el.targetIds = el.targetIds || [];
      // МУЛЬТИВЫБОР: чип цели тоглит её в списке клавиши, «Авто» — снимает все ручные.
      // В модель пишем СТРОКУ, если цель одна (прежний формат — старые проекты/экспорты
      // и все читатели через G.targetIdsOf видят одно и то же), массив — если несколько.
      const cur = G().targetIdsOf ? G().targetIdsOf(el, ki) : [];
      let next = [];
      if (val !== "auto") {
        const i = cur.indexOf(val);
        next = i >= 0 ? cur.filter((x) => x !== val) : cur.concat([val]);
      }
      G().setKeyTargets(el, ki, next);
      const tgt = val !== "auto" && next.indexOf(val) >= 0 ? (c.project.elements || []).find((e) => e.id === val) : null;
      if (tgt) syncTargetCircuit(el, tgt);
      const hadRoutes = (c.project.routes || []).length > 0;
      c.persist("elem-target");
      if (tgt) afterTargetLink(tgt, hadRoutes);
      openEditor(el, { keepView: true }); rooms().renderScene(); return;
    }
    if ((b = t.closest("[data-pe-picktarget]"))) {
      // назначение цели клавиши ТАПОМ по плану: вооружаем одноразовый режим выбора в
      // plan-rooms (armTargetPick), он сам закрывает шторку, ловит следующий тап и
      // возвращает редактор этой точки с уже назначенной целью
      const el = current(); if (!el || (el.type !== "switch" && el.type !== "zigbee")) return;
      const ki = Number(b.getAttribute("data-pe-picktarget")) || 0;
      if (rooms().armTargetPick) rooms().armTargetPick(el.id, ki);
      return;
    }
    if ((b = t.closest("[data-pe-control-open]"))) {
      const target = core().project.elements.find((e) => e.id === b.getAttribute("data-pe-control-open"));
      if (target) openEditor(target);
      return;
    }
    if ((b = t.closest("[data-pe-control-mode]"))) {
      const c = core(), el = current(); if (!el || el.type !== "zigbee") return;
      c.commit(); el.params.relayMode = b.getAttribute("data-pe-control-mode") === "each" ? "each" : "all";
      c.persist("elem-control"); openEditor(el, { keepView: true }); return;
    }
    if ((b = t.closest("[data-pe-control-place]"))) {
      const c = core(), el = current(); if (!el || el.type !== "relay") return;
      if (b.getAttribute("data-pe-control-place") === "manual") { rooms().armRelayPick(el.id); return; }
      c.commit(); el.params.position = "auto";
      c.persist("elem-control"); openEditor(el, { keepView: true }); return;
    }
    if ((b = t.closest("[data-pe-swkind]"))) {
      const c = core(), el = current(); if (!el || el.type !== "switch") return;
      const kind = b.getAttribute("data-pe-swkind");
      if (kind !== "pass" && kind !== "cross" && G().switchGroup(c.project, el).length > 1) {
        toast("Сначала разъедини звенья. У предыдущего выключателя выбери «Это последнее звено»."); return;
      }
      if (kind === "dimmer" && (el.targetIds || []).some((_, i) => i && G().targetIdsOf(el, i).length)) {
        toast("Сначала перенеси цели на первую клавишу."); return;
      }
      c.commit();
      el.swKind = kind;
      if (kind === "dimmer") el.keys = 1;
      c.persist("elem-swkind"); openEditor(el); rooms().renderScene(); return;
    }
    if ((b = t.closest("[data-pe-swkeys]"))) {
      const c = core(), el = current(); if (!el || el.type !== "switch") return;
      const count = Number(b.getAttribute("data-pe-swkeys")) || 1;
      const group = G().switchGroup(c.project, el);
      if (group.some(sw => (sw.targetIds || []).slice(count).some(ids => Array.isArray(ids) ? ids.length : ids))) {
        toast("Сначала перенеси свет с убираемой клавиши или сними назначение."); return;
      }
      c.commit(); group.forEach(sw => { sw.keys = count; }); c.persist("elem-swkeys"); openEditor(el); rooms().renderScene(); return;
    }
    if ((b = t.closest("[data-pe-chain]"))) {
      const c = core(), el = current(); if (!el || el.type !== "switch") return;
      const id = b.getAttribute("data-pe-chain");
      if (id && !G().canLinkSwitch(c.project, el, c.project.elements.find(e => e.id === id))) return;
      if (id && el.chainNext !== id) {
        const next = c.project.elements.find(e => e.id === id);
        if ((el.keys || 1) !== (next.keys || 1)) { toast("Выбери одинаковое число клавиш на обоих звеньях."); return; }
        if (G().allTargetIds(el).length) { toast("Сначала сними назначения света и назначь их на последнем звене."); return; }
      }
      c.commit(); el.chainNext = id || null; c.persist("elem-chain"); openEditor(el); rooms().renderScene(); return;
    }
    if ((b = t.closest("[data-pe-circ]"))) {
      const c = core(), el = current(); if (!el) return;
      const id = b.getAttribute("data-pe-circ");
      c.commit(); el.circuitId = el.circuitId === id ? null : id; c.persist("elem-circuit");
      if (el.circuitId) afterAssign(el); // трасса сразу (если у точки её ещё нет)
      openEditor(el, { keepView: true }); return;
    }
    if (t.closest("[data-pe-circ-new]")) {
      const c = core(), el = current(); if (!el) return;
      c.commit(); assignNewCircuit(el); c.persist("circuit-add");
      afterAssign(el);
      openEditor(el, { keepView: true }); return;
    }
    // 🧵 трасса точки прямо из редактора: вооружить для правки на плане / режим тяги / полная
    // карточка трассы / проложить вручную (если трассы нет)
    if (t.closest("[data-pe-redit]")) {
      const el = current(); if (!el) return;
      if (rooms().armEditorRoute && rooms().armEditorRoute(el.id)) {
        const own = EP.Plan.Routes.ownRoute(core().project, el.id);
        const bx = own && rooms().boxOf ? rooms().boxOf(own.points, 30) : null;
        openEditor(el, { keepView: true });
        if (bx && rooms().ensureVisibleAboveSheet) rooms().ensureVisibleAboveSheet(bx); // трасса целиком над шторкой
      }
      return;
    }
    if ((b = t.closest("[data-pe-rmode]"))) {
      const el = current(); if (!el) return;
      if (rooms().setRouteDragMode) rooms().setRouteDragMode(b.getAttribute("data-pe-rmode"));
      openEditor(el, { keepView: true }); return;
    }
    if (t.closest("[data-pe-rmore]")) {
      const el = current(); if (!el) return;
      if (rooms().openRouteFromEditor) rooms().openRouteFromEditor(el.id);
      return;
    }
    if (t.closest("[data-pe-rbuild]")) {
      // «⚡ Проложить» — явное действие: свой шаг ↶ (и сработает, даже если автоматическая
      // прокладка при назначении выключена в настройках). Не вышло — снимок откатываем
      const c = core(), el = current(); if (!el || !EP.Plan.Routes.routeAssigned) return;
      const id = el.id;
      c.commit();
      const res = EP.Plan.Routes.routeAssigned([id], { force: true });
      const flash = rooms().flash || rooms().toast;
      if (!res.built.length) {
        c.rollback();
        const u = res.unrouted.find((x) => x.id === id);
        flash(T.rtFail(u ? u.reason : "нет щита или магистрали до комнаты"));
      } else {
        if (rooms().armEditorRoute) rooms().armEditorRoute(id);
        const own = EP.Plan.Routes.ownRoute(core().project, id);
        if (own) flash(T.rtBuilt(G().fmtLen(G().polylineLen(own.points || []))));
      }
      const el2 = (core().project.elements || []).find((x) => x.id === id); // после отката — новый объект
      if (el2) openEditor(el2, { keepView: true });
      rooms().renderScene();
      return;
    }
    if (t.closest("[data-pe-ovclose]")) { S.selId = null; closeEditorOverlayAndRefresh(); return; }
    if (t.closest("[data-pe-apply]")) return applyEditor();
    if (t.closest("[data-pe-del]")) { deleteElement(current()); return; }
    if (t.closest("[data-pe-photo]")) { const f = $("#ep-pe-file"); if (f) { f.onchange = () => { if (f.files && f.files[0]) addPhoto(f.files[0]); }; f.click(); } return; }
    if ((b = t.closest("[data-pe-phclose]"))) { closePhoto(); return; }
    if ((b = t.closest("[data-pe-phmdel]"))) {
      const el = (core().project.elements || []).find((x) => x.id === (S.photo || {}).elId);
      if (!el || !S.photo) return;
      const c = core(), key = photoKey(el, S.photo.i);
      c.commit();
      (el.photoMarks || {})[key] = ((el.photoMarks || {})[key] || []).filter((m, i2) => i2 !== Number(b.getAttribute("data-pe-phmdel")));
      c.persist("photo-mark-del");
      openPhoto(el, S.photo.i); return;
    }
    if ((b = t.closest("[data-pe-phopen]"))) {
      const el = current();
      if (el) openPhoto(el, Number(b.getAttribute("data-pe-phopen")) || 0);
      return;
    }
    if ((b = t.closest("[data-pe-phdel]"))) {
      const c = core(), el = current(); if (!el) return;
      c.commit(); el.photos.splice(Number(b.getAttribute("data-pe-phdel")), 1); c.persist("elem-photo-del"); openEditor(el); return;
    }
    if ((b = t.closest("[data-po-kind]"))) {
      const c = core(), op = currentOpening(); if (!op) return;
      const kind = b.getAttribute("data-po-kind");
      const d = EP.Plan.Core.OPENING_KINDS[kind]; if (!d) return;
      c.commit();
      op.kind = kind; op.type = d.win ? "window" : "door";
      if (op.height == null) op.height = d.h;
      op.sill = d.win ? (op.sill || d.sill) : 0;
      c.persist("opening-kind"); openOpeningEditor(op); return;
    }
    if (t.closest("[data-po-apply]")) {
      const c = core(), p = c.project, op = currentOpening(); if (!op) return;
      const wall = G().wallById(p, op.wallId);
      // проверка «до/после» (аудит Астры, п. 13): числом проём можно было сделать шире стены
      // или поставить поверх другого — теперь такая правка не применяется, а над планом
      // написано, что мешает. Уже кривые старые данные редактировать не мешают
      // проём на стене комнаты — проверяем её (соседей по общей стене она видит сама),
      // на перегородке — весь проект (своей комнаты у перегородки нет)
      const ids = wall && !wall.isBeam ? [wall.roomId] : undefined;
      const probs = () => G().geomProblems(p, ids);
      // только изменённые поля (отступ после тяги или ↶ в форме мог устареть); без правок —
      // просто закрыть, без пустого шага ↶
      const off = dnum("#ep-po-off"), wd = dnum("#ep-po-w");
      const hd = dnum("#ep-po-h"), sill = dnum("#ep-po-sill");
      if (![off, wd, hd, sill].some(Number.isFinite)) { S.selId = null; rooms().closeSheet(); rooms().renderScene(); return; }
      const before = probs();
      c.commit();
      if (Number.isFinite(wd) && wd >= 40) op.width = wd;
      if (Number.isFinite(hd) && hd >= 40) op.height = hd;
      if (Number.isFinite(sill) && sill >= 0) op.sill = sill;
      if (Number.isFinite(off)) op.offset = Math.max(0, off); // за краем стены — скажет проверка, молча не двигаем
      const bad = G().newProblems(before, probs());
      if (bad.length) { c.rollback(); (rooms().flash || rooms().toast)(bad[0].msg + " — не применено."); rooms().renderScene(); return; }
      c.persist("opening-edit");
      S.selId = null; rooms().closeSheet(); rooms().renderScene(); return; // ✓ применить и закрыть
    }
    if (t.closest("[data-po-hinge]")) {
      const c = core(), op = currentOpening(); if (!op) return;
      c.commit(); op.hinge = op.hinge === "a" ? "b" : "a"; c.persist("opening-hinge"); openOpeningEditor(op); return;
    }
    if (t.closest("[data-po-flip]")) {
      const c = core(), op = currentOpening(); if (!op) return;
      c.commit(); op.flip = -op.flip; c.persist("opening-flip"); openOpeningEditor(op); return;
    }
    if ((b = t.closest("[data-po-reveal]"))) {
      // розетка в откосе проёма: обычная точка на стене проёма у его кромки (слева/
      // справа), с меткой el.reveal — маркер стоит на кромке (см. elemDrawPoint), а
      // трасса/расчёт видят её как обычную настенную розетку (wallId+offset+circuit).
      const c = core(), op = currentOpening(); if (!op) return;
      const wall = G().wallById(c.project, op.wallId); if (!wall) return;
      const side = b.getAttribute("data-po-reveal");
      const edge = side === "b" ? op.offset + op.width : op.offset;
      c.commit();
      const el = c.model.newElement("socket", op.wallId, Math.max(0, Math.min(wall.len, edge)), defaultHeight("socket"), "power");
      el.reveal = { openingId: op.id, side };
      c.project.elements.push(el);
      c.persist("reveal-add"); openOpeningEditor(op); return;
    }
    if ((b = t.closest("[data-po-revedit]"))) {
      const el = (core().project.elements || []).find((e) => e.id === b.getAttribute("data-po-revedit"));
      if (el) openEditor(el); return;
    }
    if ((b = t.closest("[data-po-revdel]"))) {
      const c = core(), op = currentOpening(), id = b.getAttribute("data-po-revdel");
      c.commit(); c.project.elements = (c.project.elements || []).filter((e) => e.id !== id); c.persist("reveal-del");
      if (op) openOpeningEditor(op); return;
    }
    if (t.closest("[data-po-del]")) {
      const c = core(), op = currentOpening(); if (!op) return;
      c.commit();
      c.project.openings = c.project.openings.filter((o) => o.id !== op.id);
      // откосные розетки этого проёма удаляем вместе с ним (иначе повиснут без якоря)
      c.project.elements = (c.project.elements || []).filter((e) => !(e.reveal && e.reveal.openingId === op.id));
      c.persist("opening-del");
      S.selId = null; rooms().closeSheet(); rooms().renderScene(); return;
    }
    if ((b = t.closest("[data-pe-feed]"))) {
      const el2 = current(); if (!el2) return;
      const c = core(); c.commit();
      el2.feed = b.getAttribute("data-pe-feed") === "sep" ? "sep" : "poe";
      c.persist("elem-feed"); openEditor(el2); return;
    }
    if ((b = t.closest("[data-pe-data]"))) {
      const el2 = current(); if (!el2) return;
      const c = core(); c.commit();
      el2.data = b.getAttribute("data-pe-data") === "fiber" ? "fiber" : "utp";
      c.persist("elem-data"); openEditor(el2); return;
    }
    if ((b = t.closest("[data-pe-kind]"))) {
      const el2 = current(); if (!el2 || !KINDS[el2.type]) return;
      const v = b.getAttribute("data-pe-kind") || "";
      if (!KINDS[el2.type].some(([k]) => k === v)) return;
      const c = core(); c.commit();
      const wasLv = G().isLv(el2), wasPre = G().lvPrefix(el2);
      el2.kind = v;
      relineAfterKind(el2, wasLv, wasPre);
      const solo = soloCircuitOf(el2); if (solo) devToCircuit(el2, solo);
      c.persist("elem-kind"); openEditor(el2, { keepView: true }); rooms().renderScene(); return;
    }
    if ((b = t.closest("[data-pe-wire]"))) {
      const el2 = current(); if (!el2 || el2.type !== "alarm") return;
      const v = b.getAttribute("data-pe-wire") === "own" ? "own" : "loop";
      if ((el2.wire === "own" ? "own" : "loop") === v) return;
      const c = core(); c.commit();
      applyWire(el2, v);
      c.persist("elem-wire"); openEditor(el2, { keepView: true }); rooms().renderScene(); return;
    }
    if ((b = t.closest("[data-pe-led]"))) {
      const el2 = current(); if (!el2 || el2.type !== "output24") return;
      const v = b.getAttribute("data-pe-led") || "";
      if (!LEDS.some(([k]) => k === v)) return;
      const c = core(); c.commit();
      if (v) el2.led = v; else delete el2.led;
      c.persist("elem-led"); openEditor(el2, { keepView: true }); rooms().renderScene(); return;
    }
    if ((b = t.closest("[data-pe-phases]"))) {
      const el2 = current(); if (!el2 || !G().DEVICES[el2.type]) return;
      const c = core(); c.commit();
      el2.phases = b.getAttribute("data-pe-phases") === "3" ? 3 : 1;
      const solo = soloCircuitOf(el2); if (solo) devToCircuit(el2, solo);
      c.persist("elem-power"); openEditor(el2, { keepView: true }); return;
    }
    if ((b = t.closest("[data-pe-3kind]"))) {
      const el2 = current(); if (!el2) return;
      const c = core(); c.commit();
      el2.threeKind = b.getAttribute("data-pe-3kind") === "socket" ? "socket" : "cable";
      c.persist("elem-3kind"); openEditor(el2); return;
    }
    if ((b = t.closest("[data-pe-papply]"))) {
      const c = core(), pn = c.project.panels.find((x) => x.id === b.getAttribute("data-pe-papply")); if (!pn) return;
      // только изменённые поля/галочки (как у остальных карточек): без правок ✓ просто закрывает
      const nameF = "#ep-pe-pname", trafoF = `[data-pe-ptrafo="${pn.id}"]`, routerF = `[data-pe-prouter="${pn.id}"]`, avrF = `[data-pe-pavr="${pn.id}"]`, nepF = `[data-pe-pneptun="${pn.id}"]`, secF = `[data-pe-psec="${pn.id}"]`;
      if (![nameF, trafoF, routerF, avrF, nepF, secF].some(dirtyF)) { S.selId = null; rooms().closeSheet(); rooms().renderScene(); return; }
      c.commit();
      if (dirtyF(nameF)) pn.name = (($(nameF) || {}).value || "Щит").trim() || "Щит";
      const trafoWas = pn.transformer, routerWas = pn.router, nepWas = pn.neptun, secWas = !!pn.security;
      if (dirtyF(trafoF)) pn.transformer = !!$(trafoF).checked;
      if (dirtyF(routerF)) pn.router = !!$(routerF).checked;
      if (dirtyF(avrF)) pn.avr = !!$(avrF).checked; // АВР — на трассировку не влияет, только смета/подпись
      if (dirtyF(nepF)) pn.neptun = !!$(nepF).checked; // цель датчиков протечки — влияет на трассы
      if (dirtyF(secF)) pn.security = !!$(secF).checked; // цель охранной сигнализации
      // panel-router/panel-trafo — отдельные метки от panel-edit: только смена флага
      // роутера/трансформатора должна тихо перестроить уже построенные трассы (LV-точки/
      // выводы 24В могли сменить целевой щит), обычное переименование щита такой
      // перестройки не требует (см. AUTOREBUILD_ON в plan-routes.js).
      c.persist(routerWas !== pn.router ? "panel-router" : trafoWas !== pn.transformer ? "panel-trafo" : nepWas !== pn.neptun ? "panel-neptun" : secWas !== !!pn.security ? "panel-security" : "panel-edit");
      S.selId = null; rooms().closeSheet(); rooms().renderScene(); return; // ✓ применить и закрыть
    }
    if ((b = t.closest("[data-pe-pdel]"))) {
      const c = core(), id = b.getAttribute("data-pe-pdel");
      c.commit();
      c.project.panels = c.project.panels.filter((x) => x.id !== id);
      c.project.routes = c.project.routes.filter((r) => r.toId !== id);
      c.persist("panel-del");
      S.selId = null; rooms().closeSheet(); rooms().renderScene(); return;
    }
  });

  function deselect() { S.selId = null; }

  // копия точки со сдвигом на 30см (вдоль стены — по offset, свободная — по x/y);
  // для быстрого меню по долгому нажатию (см. plan-rooms.js onCanvasLongPress)
  function duplicateElement(el) {
    if (!el || el.type === "relay") return null;
    const c = core(), p = c.project;
    c.commit();
    const copy = JSON.parse(JSON.stringify(el));
    copy.id = EP.Plan.Core.uid("el");
    copy.status = "planned";
    if (copy.type === "zigbee") { delete copy.params.number; copy.targetIds = []; copy.targetId = null; }
    if (copy.wallId) {
      const w = G().wallById(p, copy.wallId);
      copy.offset = Math.min(w ? Math.max(0, w.len - 1) : copy.offset, copy.offset + 30);
    } else if (copy.params && copy.params.x != null) {
      copy.params = Object.assign({}, copy.params, { x: copy.params.x + 30, y: copy.params.y + 30 });
    }
    p.elements.push(copy);
    c.persist("elem-dup");
    rooms().renderScene();
    return copy;
  }

  // с подтверждением — вызывается и кнопкой ✕ в редакторе, и ластиком стилуса
  // (S Pen/Apple Pencil, pointerType "eraser") прямо по точке на плане
  function deleteElement(el) {
    if (!el) return;
    if (el.type === "relay" && (el.params || {}).buttonId) {
      toast("Убери назначение света в карточке кнопки Zigbee, чтобы удалить её реле."); return;
    }
    if (!confirm(T.confirmDel)) return;
    const c = core();
    c.commit();
    c.project.elements = c.project.elements.filter((x) => x.id !== el.id);
    // трассы ОТ точки и К ней: раньше оставались трассы соседей, питавшихся через удалённую
    // точку (шлейф), — вели к несуществующему объекту и попадали в метраж (аудит п.16).
    // Сами соседи перетрассируются автоперестройкой (их входы изменились — routeInputSig)
    // и синтетические: «до щита» 24В ("sw24:<id>@…") и кабели постов блока ("blk:<id>#…")
    const syn = (id) => { const s = String(id || ""); return s.indexOf("sw24:" + el.id + "@") === 0 || s === "sw24:" + el.id || s.indexOf("blk:" + el.id + "#") === 0; };
    c.project.routes = c.project.routes.filter((r) => r.fromId !== el.id && r.toId !== el.id && !syn(r.fromId));
    // стояк удалён — снимаем ссылку у его пары (иначе на другом этаже остался бы
    // «висячий» стояк, который по односторонней ссылке ничего не питает)
    (c.project.elements || []).forEach((x) => { if (x.riserLink === el.id) x.riserLink = null; });
    c.persist("elem-del");
    if (S.selId === el.id) S.selId = null;
    // удаление из НАКЛАДНОГО редактора (поверх развёртки) не должно уносить саму развёртку
    if (!closeEditorOverlayAndRefresh()) rooms().closeSheet();
    rooms().renderScene();
  }

  EP.Plan = EP.Plan || {};
  EP.Plan.Elements = { kindName: (el) => ((KINDS[el.type] || []).find(([k]) => k === (el.kind || "")) || [null, ""])[1], TYPES, OPEN_TYPES, CFG, SW_TARGET_TYPES, onModeEnter, onOpeningModeEnter, selectType, placeAt, placeOpening, openFitMsg, hoverSnapPoint, openingNum, hitAt, openEditor, openStatusCard, closeEditorOverlay, openPanelEditor, openOpeningEditor, openingFlipFor, openingBox, selectedId, deselect, deleteElement, duplicateElement, circuitRow, assignNewCircuit, syncTargetCircuit, riserMate, afterAssign, afterTargetLink };
})();
