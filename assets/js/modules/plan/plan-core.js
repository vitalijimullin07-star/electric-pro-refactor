/* Electric Pro V29 — Проект квартиры: ядро (Слой 0).
   Модель данных, состояние, сохранение (localStorage + EP.Cloud поверх),
   undo/redo, список проектов, экспорт/импорт JSON.
   Принцип: одна модель — много видов. Все размеры — в САНТИМЕТРАХ. */
(() => {
  "use strict";
  window.EP = window.EP || {};

  const LS_INDEX = "ep_plan_v1_index";
  const LS_PROJECT = "ep_plan_v1_p_";   // + id проекта
  const CLOUD_INDEX = "plan-index";
  const CLOUD_PROJECT = "plan-";        // + id проекта
  const LS_TOMBS = "ep_plan_v1_tombs";  // надгробия удалённых проектов (см. cloudPullIndex)

  // ---- центральный конфиг (редактируется пользователем в следующих слоях) ----
  const DEFAULTS = {
    ceilingHeight: 270,   // см — высота потолка по умолчанию
    wallThickness: 10,    // см
    gridStep: 10,         // см — шаг привязки
    snapEnabled: true,
    undoLimit: 40,
    cloudDebounceMs: 2500,
    cloudTimeoutMs: 4000, // чтение из облака не должно подвешивать открытие проекта
    tombMax: 200,         // сколько надгробий помним (кап на размер индекса в облаке)
    persistDebounceMs: 400, // localStorage-запись коалесируется (см. persist() ниже)
    heightPresets: { socket: 30, switch: 90, kitchen: 110 }, // см от пола
    panelHeight: 150,     // см — низ щита (для вертикалей трасс)
    slabThickness: 20,    // см — межэтажное перекрытие (вертикаль стояка = высота этажа)
    wallMaterial: "Бетон", // материал стен по умолчанию (для расчёта штробления)
    materials: ["Бетон", "Кирпич", "Панель", "Мягкий"], // как в движке пула
    // материалы конструкций (стены/перегородки): для перегородок из ГКЛ/ПГП и пр.
    partitionMaterials: ["Бетон", "Кирпич", "Газоблок", "Пеноблок", "ГКЛ", "ПГП", "Дерево"],
    partitionThickness: { "Бетон": 12, "Кирпич": 12, "Газоблок": 10, "Пеноблок": 10, "ГКЛ": 8, "ПГП": 8, "Дерево": 8 },
    routeType: "ceiling",  // потолок/пол — ОБЩЕЕ правило, как ведём трассы
    // Комбинирование поверхностей ПО ГРУППАМ СЛОЁВ (просьба пользователя: «трассы надо
    // иметь возможность комбинировать: слаботочка по полу или потолку, освещение по полу
    // и потолку, розетки, 24 вольта, и общее»). null = «общее» (routeType выше).
    // Ключи и разрешение значения — G.surfaceKeyOf/G.routeSurface в plan-geometry.js.
    surfaces: { light: null, power: null, lv: null, v24: null },
    dimOffset: 5,               // см — вынос АВТОМАТИЧЕСКОЙ размерной цепочки от грани стены
    chaseW: 25, chaseH: 30,     // мм — сечение штробы под провод (стандарт), редактируется
    tpChaseW: 50, tpChaseH: 50, // мм — штроба тёплого пола (в пол)
    symbolStyle: "gost",   // значки на плане: "simple" (кружки с буквами) | "gost" (ГОСТ 21.210)
    // РЕАЛЬНЫЙ размер значков (мм по datasheet рамок, см. FRAME_MM в plan-render.js):
    // при true настенные приборы/блоки рисуются в НАСТОЯЩИХ габаритах (рамка 84мм,
    // 155/226/300/368мм на 2/3/4/5 постов), а не постоянным размером на экране —
    // просьба пользователя «масштаб точек как указано на картинках в мм, чтобы в
    // масштабе 1:1 смотреть». Кнопка «1:1» в шапке редактора плана.
    realScale: false,
    cableReserve: 10,      // % запаса кабеля при расчёте по трассам
    cableRoundM: 1,        // округление ИТОГА кабеля по марке вверх, м (1 — до целых метров; 0 — до 0,1 м)
    // марка кабеля ПО УМОЛЧАНИЮ (просьба пользователя: «кабель по умолчанию ВВГнг») —
    // подставляется ПЕРЕД сечением всюду, где марка линии (circuit.cable) не задана вручную:
    // однолинейка (autoCable), «По линиям (QF)» и смета. Редактируется в шапке шторки
    // «Расчёт» (можно сократить до «ВВГнг», поставить «КГ» и т.п.); пустая строка = только
    // сечение, как было раньше («3×2.5»). Значение по умолчанию — ИМЕННО «ВВГнг(А)-LS»
    // (полное обозначение того же ВВГнг с индексом пожаробезопасности, как в спецификациях),
    // потому что именно эта строка уже стояла в смете хардкодом: у пользователей, которые
    // назначали цены кнопкой цены в «Расчёте», записи в «Моей БД» называются так же —
    // сокращение до «ВВГнг» тихо порвало бы им сопоставление цены по имени.
    cableBrand: "ВВГнг(А)-LS",
    // 24В: кабель «от щита до точки» (вторичка трансформатора) — просьба пользователя,
    // отдельные марки, а не сечение из общего каталога: монохромный вывод 24В и RGB
    // (у RGB нужны общий + 3 канала, поэтому 5 жил). Редактируются в шапке шторки «Расчёт».
    // качество автотрассировки: "fast" — как раньше (мгновенно, главный поток),
    // "precise"/"max" — тяжёлый просчёт в фоновом воркере с минимизацией пересечений линий
    // (просьба пользователя «готов задействовать CPU телефона для лучшего просчёта»)
    routeQuality: "fast",
    // считать трассы/смету в фоне, пока рисуешь (свободные ядра CPU). Расходует батарею,
    // поэтому по умолчанию ВЫКЛ — тумблер в шторке «🧵 Трассы»
    routePrecalc: false,
    // свет по потолку: светильник → светильник → выключатель ПРЯМЫМИ отрезками под 90°
    // (true, как кладут гофру по потолку) или вдоль стен по контуру, как силовые (false).
    // Тумблер «Свет по потолку» в «⚙ Настройки трасс» шторки 🧵 Трассы.
    lampDirect: true,
    // трасса СРАЗУ при назначении линии точке без трассы (plan-routes.js routeAssigned);
    // выключается в «⚙ Настройки трасс»
    routeOnAssign: true,
    cable24: "КГ ВВГнг-LS 2×2.5",
    cable24Rgb: "КГ ВВГнг-LS 5×1.5",
    cable24Cct: "КГ ВВГнг-LS 3×1.5", // лента тёплый/холодный: общий + 2 канала
    // выпуск кабеля (концы на разделку/подключение) — см НА КАЖДЫЙ конец кабеля, добавляется
    // в метраж по марке отдельно от самой трассы/спуска (просьба пользователя: «выпуск кабеля
    // из подрозетников… длину вывода из стены любого кабеля, и так же в распред коробках…
    // запас в щите на расключение»)
    cableStubPoint: 20,    // см — выпуск у обычной точки (подрозетник и т.п.)
    cableStubJunction: 30, // см — выпуск у распайки (несколько кабелей — разделки больше)
    cableStubPanel: 50,    // см — запас в щите на расключение (на каждый приходящий кабель)
    routeOffset: 15,       // см — отступ трассы от грани стены (линии идут по контуру комнаты)
    sleeveD: 20,           // мм — диаметр проходки (гильзы) через стену, макс. 2 кабеля
    connectorMode: "gml",  // соединители в распайках: "wago" | "gml" (гильзы) | "siz"
    gofraCeil: true,       // прокладка по потолку: в гофре (true) или прямой монтаж на клипсах (false) — влияет на расходники (EP.CableConsum)
    schemeMode: "auto",    // однолинейка: "auto" (из p.circuits) | "manual" (ручной конструктор)
    mainBreaker: 40, phases: 1, // вводной автомат (А) и число фаз (1/3) для однолинейки
    panelBrand: "IEK", panelReserve: 6, // бренд корпуса щита и запас модулей
    cables: ["3×1.5", "3×2.5", "3×4", "3×6", "5×2.5", "5×4", "5×6", "5×10"], // сечения кабеля
    // типовые модульные корпуса: бренд -> {модулей в ряду, размеры [Ш,В,Г] мм по числу модулей}
    panelBoxes: {
      "IEK":       { rowCap: 12, sizes: { "12": [285, 205, 102], "24": [395, 310, 120], "36": [395, 435, 120], "48": [395, 560, 120], "54": [460, 560, 120], "72": [460, 685, 120] } },
      "ABB":       { rowCap: 12, sizes: { "12": [300, 220, 103], "24": [300, 360, 103], "36": [300, 500, 108], "48": [320, 735, 108], "54": [550, 585, 120], "72": [550, 720, 120] } },
      "Schneider": { rowCap: 13, sizes: { "13": [296, 236, 97], "26": [296, 376, 97], "39": [296, 516, 97], "52": [296, 656, 97] } },
      "ТЕКФОР":    { rowCap: 12, sizes: { "12": [280, 200, 100], "24": [385, 300, 115], "36": [385, 430, 115], "48": [385, 560, 115], "54": [450, 560, 115] } }
    },
    breakers: [10, 16, 20, 25, 32, 40, 63], // номиналы автоматов, А
    // 20 цветов, а не 8: в квартире 15-25 линий, и при восьми цветах девятая линия получала
    // цвет первой (розетки и свет одной комнаты выходили одинаково зелёными — пучок трасс
    // читался как одна линия). Порядок — соседние номера далеко друг от друга по тону.
    circuitColors: ["#ef4444", "#f59e0b", "#22c55e", "#3b82f6", "#a855f7", "#ec4899", "#14b8a6", "#84cc16",
      "#f97316", "#06b6d4", "#8b5cf6", "#e11d48", "#65a30d", "#0ea5e9", "#d946ef", "#10b981",
      "#b45309", "#6366f1", "#be185d", "#0f766e"],
    layers: [
      { id: "light",  name: "Освещение",       color: "#facc15" },
      { id: "power",  name: "Силовые",         color: "#f87171" },
      { id: "lv",     name: "Слаботочка",      color: "#60a5fa" },
      { id: "tv",     name: "ТВ",              color: "#c084fc" },
      { id: "cctv",   name: "Видеонаблюдение", color: "#34d399" },
      { id: "ac",     name: "Кондиционеры",    color: "#22d3ee" },
      { id: "warm",   name: "Тёплый пол",      color: "#fb923c" },
      { id: "routes", name: "Трассы",          color: "#94a3b8" },
      { id: "dims",   name: "Размеры",         color: "#cbd5e1" },
      { id: "labels", name: "Подписи",         color: "#e2e8f0" },
      { id: "furn",   name: "Мебель/техника", color: "#a78bfa" }
    ]
  };

  const uid = (p) => (p || "id") + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const now = () => Date.now();

  // ---------- фабрики модели (все поля закладываются сразу — см. spec) ----------
  function blankLayers() {
    return DEFAULTS.layers.map((l) => ({ id: l.id, name: l.name, color: l.color, visible: true, opacity: 1 }));
  }
  // Этажи: проект — ОДНА модель на все этажи (общая смета/схема/циркуиты),
  // но комнаты/точки/щиты/балки/пустоты/лента/проёмы/трассы у каждой сущности
  // своё floorId — рендер/хит-тест/автотрассировка видят только activeFloorId
  // (см. G.floorScoped в plan-geometry.js), а расчёт/смета/однолинейка читают
  // p.routes/p.circuits КАК ЕСТЬ, без фильтра — суммируются по всем этажам разом.
  // height — высота этажа ОТ ПОЛА ДО ПОЛА (см) для расчёта вертикали стояка между
  // этажами; null = settings.ceilingHeight + settings.slabThickness (перекрытие).
  function newFloor(name) { return { id: uid("fl"), name: name || "Этаж", height: null }; }
  // floorId новых сущностей берём из S.project.activeFloorId (текущий активный этаж) —
  // ЕДИНАЯ точка простановки, чтобы не трогать десятки мест создания комнат/точек/щитов
  // по всему модулю (все они и так создаются только над видимым, т.е. активным, этажом).
  function curFloorId() {
    const p = S.project;
    if (!p) return null;
    return p.activeFloorId || (p.floors && p.floors[0] && p.floors[0].id) || null;
  }
  function newProject(name) {
    const floors = [newFloor("1 этаж")];
    return {
      id: uid("prj"), v: 1,
      name: String(name || "").trim() || "Новый проект",
      address: "", client: "", clientId: null,
      // графы основной надписи PDF (ГОСТ 21.101): шифр документа, стадия, ГИП, организация
      // mark — МАРКА основного комплекта рабочих чертежей (ЭОМ/ЭО/СС…): уходит в шифр
      // документа и определяет наименование раздела в штампе (см. MARKS в plan-export.js)
      docCode: "", mark: "ЭОМ", stage: "Р", gip: "", org: "",
      floors, activeFloorId: floors[0].id,
      settings: {
        ceilingHeight: DEFAULTS.ceilingHeight,
        // направление «север» относительно ВЕРХА плана, ° — нужно 3D-прогулке,
        // чтобы солнце светило в окна с той стороны, откуда светит на самом деле
        northDeg: 0,
        wallThickness: DEFAULTS.wallThickness,
        gridStep: DEFAULTS.gridStep,
        snapEnabled: DEFAULTS.snapEnabled,
        heightPresets: { ...DEFAULTS.heightPresets },
        panelHeight: DEFAULTS.panelHeight,
        slabThickness: DEFAULTS.slabThickness,
        wallMaterial: DEFAULTS.wallMaterial,
        routeType: DEFAULTS.routeType,
        surfaces: { ...DEFAULTS.surfaces },
        chaseW: DEFAULTS.chaseW, chaseH: DEFAULTS.chaseH, dimOffset: DEFAULTS.dimOffset,
        tpChaseW: DEFAULTS.tpChaseW, tpChaseH: DEFAULTS.tpChaseH,
        mainBreaker: DEFAULTS.mainBreaker, phases: DEFAULTS.phases, meter: false, mainRcd: false,
        panelBrand: DEFAULTS.panelBrand, panelReserve: DEFAULTS.panelReserve, panelBox: null,
        symbolStyle: DEFAULTS.symbolStyle, realScale: DEFAULTS.realScale, cableReserve: DEFAULTS.cableReserve, cableRoundM: DEFAULTS.cableRoundM, cableBrand: DEFAULTS.cableBrand,
        cable24: DEFAULTS.cable24, cable24Rgb: DEFAULTS.cable24Rgb, cable24Cct: DEFAULTS.cable24Cct, routeQuality: DEFAULTS.routeQuality, routePrecalc: DEFAULTS.routePrecalc, lampDirect: DEFAULTS.lampDirect, routeOnAssign: DEFAULTS.routeOnAssign,
        cableStubPoint: DEFAULTS.cableStubPoint, cableStubJunction: DEFAULTS.cableStubJunction, cableStubPanel: DEFAULTS.cableStubPanel,
        routeOffset: DEFAULTS.routeOffset, sleeveD: DEFAULTS.sleeveD, connectorMode: DEFAULTS.connectorMode,
        gofraCeil: DEFAULTS.gofraCeil,
        schemeMode: DEFAULTS.schemeMode,
        rules: {} // пороги проверок (Слой 6), пусто = дефолты plan-rules
      },
      underlay: null, // { imageDataUri, scale (см/пиксель), opacity }
      rooms: [], panels: [], elements: [], routes: [], circuits: [],
      rcdGroups: [], // групповые УЗО щита [{id,name,rating,leak}] — см. EP.Plan.Circuits
      openings: [], // двери и окна в стенах
      beams: [],    // перемычки/балки на потолке (свободные отрезки)
      voids: [],    // внутренние препятствия: вентшахта / мини-комната внутри комнаты
      ledStrips: [], // светодиодная лента: сегменты ВДОЛЬ стены (wallId+offsetA/offsetB)
      appliances: [], // мебель и бытовая техника (прямоугольники на полу, см. newAppliance)
      guides: [],   // магистрали трасс: нарисованные приоритетные направления (полилинии)
      notes: [],    // заметки/выноски на плане: свободный текст со стрелкой (см. newNote)
      dims: [],     // свои размеры: отрезок a-b с выносом off (см. newDim)
      calcEdits: { hidden: [], renamed: {}, custom: [] }, // правки сметы Расчёта (plan-calc.js)
      manualScheme: newManualScheme(), // ручной конструктор однолинейки (Слой 7б)
      layers: blankLayers(),
      versions: [], // { at, note } — история версий (заполняется в следующих слоях)
      createdAt: now(), updatedAt: now()
    };
  }
  function newRoom(points, name) {
    return { id: uid("rm"), name: name || "Комната", points: points || [], height: null /* null = settings.ceilingHeight */, zones: [], material: null /* null = settings.wallMaterial */, floorId: curFloorId() };
  }
  function newPanel(x, y, name) { return { id: uid("pn"), x: x || 0, y: y || 0, name: name || "Щит", transformer: false, router: false, avr: false, neptun: false /* контроллер «Нептун»: цель датчиков протечки */, security: false /* охранная панель: цель сигнализации */ /* система АВР: автоматический ввод резерва (второй ввод/генератор) */, height: null /* null = settings.panelHeight (общая на проект) */, floorId: curFloorId() }; }
  function newElement(type, wallId, offset, height, layer) {
    return {
      id: uid("el"), type, wallId, offset: offset || 0, height: height || 0, layer: layer || "power", status: "planned",
      circuitId: null, entryPost: null, targetId: null, photos: [], params: {}, floorId: curFloorId(),
      // только для type:"switch" — клавиши (1-3), вид (обычный/проходной/перекрёстный),
      // цель каждой клавиши (свет/вывод) и звено цепочки проходных/перекрёстных
      keys: 1, swKind: "normal", targetIds: [], chainNext: null,
      // только для type:"riser" — id ПАРНОГО стояка на другом этаже (связь взаимная)
      riserLink: null
    };
  }
  function newRoute(layer, routeType, points, fromId, toId) {
    return { id: uid("rt"), layer: layer || "routes", routeType: routeType || "ceiling", points: points || [], fromId: fromId || null, toId: toId || null, throughWalls: [], floorId: curFloorId() };
  }
  // phase: 1/2/3 — на какую фазу L1/L2/L3 посажена 1-полюсная линия (в 3-фазном щите,
  // для баланса нагрузки); у 3-полюсной линии (poles:3) не используется — она сама
  // висит на всех трёх фазах разом.
  // cable — марка кабеля линии (от щита; у 24В-линии это 24В-кабель со вторички
  // трансформатора). cable220 — ОТДЕЛЬНАЯ марка «до щита» (220В-кабель от выключателя
  // до первички трансформатора), нужна только у 24В-линий с управлением через клавишу;
  // у обычных линий не используется. Разделение — просьба пользователя: «линия 24в
  // отдельным пунктом, до щита и от щита тоже отдельным пунктом».
  // rgb: null — НЕ УКАЗАНО (для линии 24В это подсветится в «Проверках»: от него зависит
  // кабель «от щита» — 2 жилы у монохрома, 5 у RGB), false — монохром, true — RGB
  // panelId — ЯВНЫЙ щит линии (null = определяется автоматически, см. EP.Plan.Circuits.panelOf);
  // rcdGroupId — линия под ГРУППОВЫМ УЗО из p.rcdGroups (null — без группы: своё УЗО-диф,
  // если rcd:true, иначе без УЗО). rcd остаётся признаком «линия защищена УЗО».
  function newCircuit(name, color, breaker) { return { id: uid("cc"), name: name || "Линия", color: color || DEFAULTS.circuitColors[0], breaker: breaker || 16, rcd: false, poles: 1, phase: 1, cable: null, cable220: null, rcdRating: 30, rgb: null, panelId: null, rcdGroupId: null }; }
  // ручная однолинейка (Слой 7б): группы (УЗО/Диф) -> линии, линия может ссылаться
  // на линию плана (circuitId в p.circuits) — тогда она уходит из «не расставлено» в чек-листе.
  // Вводной автомат/счётчик/вводное УЗО НЕ дублируются здесь — те же settings.mainBreaker/
  // meter/mainRcd, что и в авто-режиме (единый источник, влияет и на подбор корпуса щита).
  function newManualScheme() {
    return {
      apparatus: { rubilnik: false, opn: false, uzm: false, avr: false, phaseSwitch: false, priority: false, contactor: false, uzdp: false, bell: false, serviceSocket: false },
      apparatusOrder: [],
      busbarCable: null, busbarCableLen: null,
      groups: []
    };
  }
  function newSchemeGroup(title) {
    return { id: uid("mg"), title: title || "Группа", kind: "uzo", leak: 30, rcdType: "A", curve: "C", amp: 40, phase: "1", phaseSel: "1", apps: [], appsAfter: [], lines: [] };
  }
  function newSchemeLine(name) {
    return { id: uid("ml"), circuitId: null, name: name || "", curve: "C", amp: 16, phase: "1", cable: null, cableLen: null, apps: [] };
  }
  // светодиодная лента: сегмент ВДОЛЬ конкретной стены между двумя офсетами (см. wall).
  // Привязка к стене (как у элементов) — тривиальный рендер и на плане, и в развёртке.
  function newLedStrip(wallId, offsetA, offsetB, height, circuitId) {
    return { id: uid("ls"), wallId, offsetA: offsetA || 0, offsetB: offsetB || 0, height: height || 0, circuitId: circuitId || null, status: "planned", floorId: curFloorId() };
  }
  // Заметка на плане: свободный текст в точке (x,y) и НЕОБЯЗАТЕЛЬНАЯ стрелка-выноска
  // к точке (ax,ay) — «здесь штробить нельзя», «согласовать с заказчиком». Монтажный
  // объект, на расчёт/трассировку не влияет вообще.
  function newNote(x, y, text) {
    return { id: uid("nt"), x: x || 0, y: y || 0, text: text || "", ax: null, ay: null, floorId: curFloorId() };
  }
  // Свой размер на плане: отрезок между двумя точками + ВЫНОС (off) — перпендикулярное
  // смещение размерной линии от самого отрезка, как «вынести размер» на чертеже.
  // Знак off задаёт сторону выноса; 0 — размерная линия прямо по отрезку.
  function newDim(a, b, off) {
    return {
      id: uid("dm"),
      a: { x: (a && a.x) || 0, y: (a && a.y) || 0 },
      b: { x: (b && b.x) || 0, y: (b && b.y) || 0 },
      off: off == null ? 40 : off, floorId: curFloorId()
    };
  }
  // Проёмы: дверь / раздвижная / окно / балконный блок. Размеры настраиваемые.
  // height — высота проёма (см), sill — низ проёма от пола (окно ~90, дверь 0).
  const OPENING_KINDS = {
    door:    { w: 90,  h: 200, sill: 0,  win: false, pfx: "Д" },
    sliding: { w: 140, h: 200, sill: 0,  win: false, pfx: "РД" },
    window:  { w: 140, h: 140, sill: 90, win: true,  pfx: "О" },
    balcony: { w: 180, h: 210, sill: 0,  win: false, pfx: "Б" },
    opening: { w: 90,  h: 200, sill: 0,  win: false, pfx: "Пр" } // проём без двери/окна — просто вырез в стене
  };
  function newOpening(kind, wallId, offset, width) {
    // hinge: у какого края петли ('a' — ближний угол), flip: сторона открывания (±1)
    const k = OPENING_KINDS[kind] ? kind : (kind === "window" ? "window" : "door");
    const d = OPENING_KINDS[k];
    return { id: uid("op"), kind: k, type: d.win ? "window" : "door", wallId, offset: offset || 0, width: width || d.w, height: d.h, sill: d.sill, hinge: "a", flip: 1, floorId: curFloorId() };
  }
  function newBeam(a, b, kind, width, material) {
    return { id: uid("bm"), a: a || { x: 0, y: 0 }, b: b || { x: 0, y: 0 }, width: width || DEFAULTS.wallThickness, kind: kind === "lintel" ? "lintel" : "beam", material: material || null, floorId: curFloorId() };
  }
  // Внутреннее препятствие (вентшахта / мини-комната внутри комнаты) — прямоугольник
  // по двум противоположным углам a/b, БЕЗ привязки к конкретной room (комната
  // определяется геометрически, как и у всех прочих свободных объектов плана).
  function newVoid(a, b, kind) {
    const k = kind === "room" ? "room" : "shaft";
    return { id: uid("vd"), a: a || { x: 0, y: 0 }, b: b || { x: 0, y: 0 }, kind: k, name: k === "room" ? "Комната" : "Шахта", floorId: curFloorId() };
  }
  // Мебель и бытовая техника (p.appliances) — свободный прямоугольник на полу с
  // ПОВОРОТОМ (в отличие от p.voids, где просто две точки: мебель почти всегда стоит
  // под углом к стене). kind: "furn" — мебель (без электрики), "appl" — техника
  // (watt/phases → ток → рекомендуемый кабель и автомат, см. needFor в
  // plan-furniture.js). circuitId/elementId — на какой линии и от какой точки она
  // питается; расхождения с этой линией показывают «Проверки» (plan-rules.js).
  function newAppliance(kind, catId, x, y, w, d) {
    return {
      id: uid("ap"), kind: kind === "appl" ? "appl" : "furn", catId: catId || "",
      x: x || 0, y: y || 0, w: w || 60, d: d || 60, rot: 0,
      name: "", watt: null, phases: 1, circuitId: null, elementId: null,
      floorId: curFloorId()
    };
  }
  // магистраль трасс: нарисованное ПРИОРИТЕТНОЕ направление (полилиния в мировых см).
  // hidden=true после построения трасс — визуально пропадает с плана (просьба
  // пользователя), но остаётся в модели: автоперестройка (AUTOREBUILD_ON) продолжает
  // вести трассы по ней; в режиме рисования ⇉ скрытые магистрали снова видны.
  function newGuide(points) { return { id: uid("gd"), points: points || [], hidden: false, floorId: curFloorId() }; }

  // ---------- состояние ----------
  const S = { project: null, index: [], undo: [], redo: [], cloudTimer: null, listeners: new Set() };

  function emit(what) {
    // замок 🔒: проект сменился (открыли/импортировали другой) — снимок «как было» берём заново,
    // ДО любой правки нового проекта (откат возвращает именно к нему)
    if (S.lock && S.project && S.lockFor !== S.project) lockRebase();
    S.listeners.forEach((fn) => { try { fn(what); } catch (e) {} });
  }
  function onChange(fn) { S.listeners.add(fn); return () => S.listeners.delete(fn); }

  // ---------- localStorage ----------
  function lsGet(key, fallback) {
    try { const v = JSON.parse(localStorage.getItem(key) || "null"); return v === null ? fallback : v; } catch (e) { return fallback; }
  }
  function lsSet(key, value) { try { localStorage.setItem(key, JSON.stringify(value)); return true; } catch (e) { return false; } }

  // ---------- фото точек: IndexedDB вместо inline base64 в модели проекта ----------
  // Раньше el.photos хранил ПРЯМО data:-строки (до 4 шт/точку, ~50-80КБ каждая
  // после сжатия в plan-elements.js) — попадали в КАЖДЫЙ undo-снимок (commit())
  // и в КАЖДУЮ запись localStorage (persist()). На проекте с несколькими
  // десятками сфотографированных точек это реально пробивает квоту localStorage
  // (~5-10МБ НА ORIGIN, общую для ВСЕХ модулей приложения, не только плана) —
  // lsSet() после этого молча возвращает false (emit("storage-full")), и
  // ВЕСЬ проект (не только новые фото) перестаёт сохраняться. Подтверждено
  // нагрузочным тестом (30 комнат, фото на 20% точек → QuotaExceededError).
  // Теперь el.photos хранит короткие id ("ph_..."), сами байты — в IndexedDB
  // (лимит на порядки больше localStorage, запись асинхронная — не блокирует
  // поток на каждый commit()/persist()).
  const IDB_NAME = "ep_plan_photos", IDB_STORE = "photos";
  // ---- IndexedDB как страховка для БОЛЬШИХ проектов (пункт 5 «CPU на максимум») ----
  // ЗАМЕР (реальный проект, CPU ×8): JSON.stringify всего проекта — 6мс, запись в
  // localStorage — единицы мс. То есть выигрыш по СКОРОСТИ от переноса записи в воркер/IDB
  // был бы в пределах погрешности (честно: это не про производительность). Реальная
  // проблема localStorage — КВОТА ~5-10МБ НА ORIGIN, ОБЩАЯ на все модули приложения:
  // при её пробое lsSet() тихо возвращает false, и проект перестаёт сохраняться целиком
  // (раньше пользователь видел только маленькую подсказку в тулбаре и мог не заметить).
  // Теперь у больших проектов есть ВТОРАЯ, независимая копия в IndexedDB (лимит на
  // порядки выше, запись асинхронная — главный поток не блокирует), а localStorage
  // остаётся ОСНОВНЫМ (синхронный, гарантированно доживает до закрытия вкладки, в
  // отличие от асинхронной IDB-транзакции). Читаем: localStorage → если пусто/битое → IDB.
  const IDB_PSTORE = "projects";
  const IDB_BIG_BYTES = 400 * 1024; // от какого размера JSON дублируем в IDB (мелким незачем)
  let idbPromise = null;
  function idbOpen() {
    if (idbPromise) return idbPromise;
    idbPromise = new Promise((resolve) => {
      if (!window.indexedDB) { resolve(null); return; }
      try {
        const req = indexedDB.open(IDB_NAME, 2); // 2 — добавлен стор "projects" (см. IDB_PSTORE)
        const req0 = req;
        req.onupgradeneeded = () => {
          try { if (!req0.result.objectStoreNames.contains(IDB_STORE)) req0.result.createObjectStore(IDB_STORE); } catch (e) {}
          try { if (!req0.result.objectStoreNames.contains(IDB_PSTORE)) req0.result.createObjectStore(IDB_PSTORE); } catch (e) {}
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => resolve(null);
      } catch (e) { resolve(null); }
    });
    return idbPromise;
  }
  // структурированное клонирование внутри IDB делает БРАУЗЕР (в своём потоке) — здесь
  // JSON.stringify не нужен вообще, кладём объект как есть
  function idbPutProject(id, project) {
    idbOpen().then((db) => { if (!db) return; try { db.transaction(IDB_PSTORE, "readwrite").objectStore(IDB_PSTORE).put(project, id); } catch (e) {} });
  }
  function idbDeleteProject(id) {
    idbOpen().then((db) => { if (!db) return; try { db.transaction(IDB_PSTORE, "readwrite").objectStore(IDB_PSTORE).delete(id); } catch (e) {} });
  }
  function idbGetProject(id) {
    return idbOpen().then((db) => {
      if (!db) return null;
      return new Promise((resolve) => {
        try {
          const req = db.transaction(IDB_PSTORE, "readonly").objectStore(IDB_PSTORE).get(id);
          req.onsuccess = () => resolve(req.result || null);
          req.onerror = () => resolve(null);
        } catch (e) { resolve(null); }
      });
    });
  }
  const photoCache = new Map(); // id -> data:URL, в памяти на время открытого проекта (синхронное чтение для рендера)
  function idbPutPhoto(id, dataUrl) {
    idbOpen().then((db) => { if (!db) return; try { db.transaction(IDB_STORE, "readwrite").objectStore(IDB_STORE).put(dataUrl, id); } catch (e) {} });
  }
  function idbDeletePhoto(id) {
    idbOpen().then((db) => { if (!db) return; try { db.transaction(IDB_STORE, "readwrite").objectStore(IDB_STORE).delete(id); } catch (e) {} });
  }
  function idbGetPhoto(id) {
    return idbOpen().then((db) => {
      if (!db) return null;
      return new Promise((resolve) => {
        try {
          const req = db.transaction(IDB_STORE, "readonly").objectStore(IDB_STORE).get(id);
          req.onsuccess = () => resolve(req.result || null);
          req.onerror = () => resolve(null);
        } catch (e) { resolve(null); }
      });
    });
  }
  // синхронное чтение из памяти — рендер карточки точки (plan-elements.js)
  // не может ждать промис на каждый показ; байты грузятся заранее, см. preloadPhotos
  function photoUrl(id) { return photoCache.get(id) || null; }
  // добавление фото (plan-elements.js addPhoto) — id доступен СРАЗУ (для el.photos.push),
  // байты кладутся в IndexedDB фоново, не блокируя добавление
  function addPhoto(dataUrl) {
    const id = uid("ph");
    photoCache.set(id, dataUrl);
    idbPutPhoto(id, dataUrl);
    return id;
  }
  // намеренно НЕТ deletePhoto(): удаление конкретного фото у точки (data-pe-phdel в
  // plan-elements.js) убирает id ТОЛЬКО из el.photos (обычная undo-отслеживаемая
  // мутация массива) — саму запись в IndexedDB не трогаем, иначе Undo вернул бы id
  // в массив, а байтов под ним уже нет (битая картинка). Небольшая утечка
  // неиспользуемых записей в IndexedDB — приемлемая цена (квота на порядки больше
  // localStorage), настоящая очистка — при удалении ВСЕГО проекта (purgeProjectPhotos,
  // это НЕ отменяемое действие, там утечки нет).
  function purgeProjectPhotos(p) {
    (p.elements || []).forEach((el) => (el.photos || []).forEach((id) => {
      if (typeof id === "string" && !id.startsWith("data:")) { photoCache.delete(id); idbDeletePhoto(id); }
    }));
  }
  // миграция старых проектов: el.photos раньше хранил ПРЯМО data:-строки — заменяем
  // на id, кладём байты в IndexedDB+кэш. true, если что-то мигрировали (вызывающий
  // код обязан persist() сразу — иначе урезанный после миграции проект не перезапишет
  // раздутую старую запись в localStorage, а именно раздутая запись и есть причина бага).
  function migratePhotos(p) {
    let changed = false;
    (p.elements || []).forEach((el) => {
      if (!Array.isArray(el.photos) || !el.photos.length) return;
      el.photos = el.photos.map((src) => {
        if (typeof src !== "string" || !src.startsWith("data:")) return src; // уже id
        changed = true;
        return addPhoto(src);
      });
    });
    return changed;
  }
  // подгрузить в кэш байты фото ТЕКУЩЕГО проекта одним проходом (после openProject/
  // importJSON) — рендер карточки точки читает photoUrl() синхронно, догружать по
  // требованию на каждый показ было бы асинхронщиной по всему plan-elements.js
  async function preloadPhotos(p) {
    const ids = [];
    (p.elements || []).forEach((el) => (el.photos || []).forEach((id) => { if (typeof id === "string" && !id.startsWith("data:") && !photoCache.has(id)) ids.push(id); }));
    if (!ids.length) return;
    await Promise.all(ids.map(async (id) => { const v = await idbGetPhoto(id); if (v) photoCache.set(id, v); }));
  }

  function loadIndex() { S.index = lsGet(LS_INDEX, []); }
  function saveIndex() { lsSet(LS_INDEX, S.index); }
  function indexUpsert(p) {
    const i = S.index.findIndex((x) => x.id === p.id);
    // updatedAt — САМАЯ СВЕЖАЯ известная версия (по ней список сортируется и показывает
    // дату), localAt — версия, которая реально лежит НА ЭТОМ устройстве. Разделять их
    // обязательно: после подтягивания индекса строка описывает облачную версию, и по
    // одному updatedAt уже нельзя понять, местная копия отстала или нет.
    const row = { id: p.id, name: p.name, address: p.address || "", updatedAt: p.updatedAt, localAt: p.updatedAt, rooms: p.rooms.length, elements: p.elements.length };
    // cloudAt — «до какой версии проект видели в облаке» (ставит cloudPullIndex).
    // Локальная правка НЕ должна её терять: по ней openProject решает, тянуть ли
    // свежую копию с другого устройства.
    if (i >= 0 && S.index[i].cloudAt) row.cloudAt = S.index[i].cloudAt;
    if (i >= 0) S.index[i] = row; else S.index.unshift(row);
    S.index.sort((a, b) => b.updatedAt - a.updatedAt);
    saveIndex();
  }

  // ---------- облако (best-effort поверх localStorage) ----------
  function cloudReady() { return !!(window.EP.Cloud && EP.Cloud.isReady && EP.Cloud.isReady()); }
  // ВАЖНО про фото: пушим S.project КАК ЕСТЬ — после переноса в IndexedDB это
  // компактные id, не байты (см. блок "фото точек" выше). Firestore-документ
  // ограничен 1МиБ — раньше inline-фото в проекте с достаточным числом точек
  // молча (r.set().catch(()=>false), best-effort) ПРОБИВАЛИ этот лимит и облако
  // вообще переставало принимать проект; сейчас основная геометрия синкается
  // надёжно. ПЛАТА: сами фото — IndexedDB ЛОКАЛЬНА устройству, на другом
  // устройстве/браузере по id из облака их не достать (там их просто нет) —
  // раскрыто пользователю как известное ограничение, см. CLAUDE.md.
  // Сеть может «висеть» (EP.Cloud.pull своего таймаута не имеет), а на этих чтениях
  // стоит ОТКРЫТИЕ проекта — без ограничения по времени плохая связь подвешивала бы
  // список проектов. Не дождались — работаем с локальной копией, как офлайн.
  function withTimeout(pr, ms) {
    return Promise.race([pr, new Promise((res) => setTimeout(() => res(null), ms))]);
  }
  // Надгробия: проект, удалённый на ДРУГОМ устройстве, иначе воскресал бы вечно —
  // это устройство при следующем пуше кладёт его обратно в облачный индекс.
  function loadTombs() { S.tombs = lsGet(LS_TOMBS, []); }
  function addTomb(id) {
    S.tombs = (S.tombs || []).filter((t) => t.id !== id);
    S.tombs.unshift({ id, at: now() });
    S.tombs = S.tombs.slice(0, DEFAULTS.tombMax);
    lsSet(LS_TOMBS, S.tombs);
  }
  function mergeTombs(a, b) {
    const m = {};
    (a || []).concat(b || []).forEach((t) => {
      if (t && t.id && (!m[t.id] || t.at > m[t.id].at)) m[t.id] = { id: t.id, at: t.at || 0 };
    });
    return Object.keys(m).map((k) => m[k]).sort((x, y) => y.at - x.at).slice(0, DEFAULTS.tombMax);
  }
  // Отправка в облако. Без сети НЕ отправляем вовсе: Firestore положил бы весь проект в
  // свою очередь в памяти — это 50-100 мс работы главного потока на каждую правку (замер
  // CPU ×4, большой проект) ради записи, которая всё равно уйдёт только при появлении сети
  // и потеряется, если приложение закроют раньше. Досылку делает cloudPushPending — на
  // вход в аккаунт и на событие online (по меткам syncedAt, ничего не теряется).
  // С сетью — после паузы в правках и в простое главного потока (requestIdleCallback),
  // чтобы кодирование документа не попадало на жест пальцем.
  function cloudPushSoon() {
    clearTimeout(S.cloudTimer);
    S.cloudTimer = setTimeout(() => {
      S.cloudTimer = 0;
      if (typeof navigator !== "undefined" && navigator.onLine === false) return;
      if (typeof window.requestIdleCallback === "function") window.requestIdleCallback(() => cloudPushNow(), { timeout: 2000 });
      else cloudPushNow();
    }, DEFAULTS.cloudDebounceMs);
  }
  async function cloudPushNow() {
    {
      if (!cloudReady()) return;
      const p = S.project;
      if (p) {
        const at = p.updatedAt;
        const ok = await EP.Cloud.push(CLOUD_PROJECT + p.id, { project: p, updatedAt: at });
        // syncedAt — «до какой версии проект реально доехал в облако». По нему потом
        // отличаем «локально есть неотправленное» от «в облаке лежит новее». Это
        // СЛУЖЕБНАЯ метка, а не правка проекта: updatedAt не трогаем, commit()/undo не
        // плодим и повторный пуш не запускаем (иначе получили бы бесконечный цикл).
        if (ok && S.project && S.project.id === p.id) {
          S.project.syncedAt = at;
          lsSet(LS_PROJECT + p.id, S.project);
          // и в индексе отмечаем, что облако видело ЭТУ версию — иначе список
          // показывал бы «только здесь» у проекта, который только что уехал в облако
          const row = S.index.find((x) => x.id === p.id);
          if (row) { row.cloudAt = Math.max(row.cloudAt || 0, at); saveIndex(); emit("index"); }
        }
      }
      EP.Cloud.push(CLOUD_INDEX, { rows: S.index, deleted: S.tombs || [], updatedAt: now() });
    }
  }
  async function cloudPullIndex() {
    if (!cloudReady()) return;
    const d = await withTimeout(EP.Cloud.pull(CLOUD_INDEX), DEFAULTS.cloudTimeoutMs);
    if (!d) return;
    // 1) надгробия с других устройств: удаляем и у себя, но ТОЛЬКО если наша копия не
    //    новее самого удаления — иначе потеряли бы правки, сделанные уже после него
    (Array.isArray(d.deleted) ? d.deleted : []).forEach((t) => {
      if (!t || !t.id) return;
      const row = S.index.find((x) => x.id === t.id);
      if (row && !(row.updatedAt > (t.at || 0))) dropLocalProject(t.id);
    });
    S.tombs = mergeTombs(S.tombs, d.deleted);
    lsSet(LS_TOMBS, S.tombs);
    // 2) строки индекса: раньше добавлялись ТОЛЬКО отсутствующие, поэтому правка с
    //    другого устройства до этого устройства не доезжала вообще. Теперь берём
    //    новейшую по updatedAt и запоминаем cloudAt — по нему openProject решит,
    //    тянуть ли сам документ проекта.
    const dead = new Set((S.tombs || []).map((t) => t.id));
    (Array.isArray(d.rows) ? d.rows : []).forEach((r) => {
      if (!r || !r.id || dead.has(r.id)) return;
      const i = S.index.findIndex((x) => x.id === r.id);
      if (i < 0) { S.index.push(Object.assign({}, r, { cloudAt: r.updatedAt, localAt: 0 })); return; }
      const localAt = S.index[i].localAt != null ? S.index[i].localAt : S.index[i].updatedAt;
      S.index[i].cloudAt = Math.max(S.index[i].cloudAt || 0, r.updatedAt || 0);
      if ((r.updatedAt || 0) > (S.index[i].updatedAt || 0)) {
        // строка показывает СВЕЖУЮ (облачную) версию, но localAt сохраняем — иначе
        // список тут же соврал бы «всё синхронизировано», хотя копия здесь старая
        S.index[i] = Object.assign({}, r, { cloudAt: r.updatedAt, localAt });
      }
    });
    S.index.sort((a, b) => b.updatedAt - a.updatedAt);
    saveIndex();
    emit("index");
  }
  async function cloudPullProject(id) {
    if (!cloudReady()) return null;
    const d = await withTimeout(EP.Cloud.pull(CLOUD_PROJECT + id), DEFAULTS.cloudTimeoutMs);
    return d && d.project ? d.project : null;
  }
  /* Состояние синхронизации проекта — для списка проектов:
     "off"     — облако недоступно (нет входа/сети);
     "local"   — есть только здесь, в облако ещё не уехал;
     "pending" — есть неотправленные правки;
     "cloud"   — в облаке лежит версия НОВЕЕ местной (откроется свежая);
     "sync"    — совпадает с облаком. */
  function syncState(id) {
    if (!cloudReady()) return "off";
    const row = S.index.find((x) => x.id === id);
    if (!row) return "local";
    const local = (row.localAt != null ? row.localAt : row.updatedAt) || 0, cloud = row.cloudAt || 0;
    if (!cloud) return "local";
    if (cloud > local) return "cloud";
    if (local > cloud) return "pending";
    return "sync";
  }

  // ---------- проекты ----------
  function listProjects() { return S.index.slice(); }
  // opts (необязателен) — стартовые настройки, заданные в форме создания проекта:
  // { ceilingHeight (см), routeType ("ceiling"|"floor"), gofraCeil (bool — способ
  //  монтажа по потолку: гофра/на стяжки) }. Материалы (пол → гофра+лента, потолок →
  // гофра ИЛИ стяжки) считает EP.CableConsum по routeType+gofraCeil, отдельной модели
  // не заводим — здесь только начальные значения settings.
  function createProject(name, opts) {
    const p = newProject(name);
    if (opts) {
      if (Number(opts.ceilingHeight) >= 150) p.settings.ceilingHeight = Math.round(Number(opts.ceilingHeight));
      if (opts.routeType === "floor" || opts.routeType === "ceiling") p.settings.routeType = opts.routeType;
      if (typeof opts.gofraCeil === "boolean") p.settings.gofraCeil = opts.gofraCeil;
    }
    S.project = p; S.undo = []; S.redo = []; photoCache.clear();
    persist("create");
    return p;
  }
  // Бэкофилл проектов, сохранённых/экспортированных до появления новых полей —
  // применяется и при открытии (openProject), и при импорте JSON (importJSON),
  // чтобы старые/сторонние проекты не теряли настройки молча.
  // ---- санитайзер модели: проект приходит из чата (от ДРУГИХ мастеров), из облака и
  // из файлов — и раньше не проверялся вообще. Фаззинг показал: одной трассы без точек,
  // цели выключателя строкой вместо массива или перегородки без конца хватало, чтобы
  // падали трассировка, план на экране, PDF и DXF целиком (весь проект, а не один
  // объект), а мусорные числа (высота/отступ/высота потолка строкой или NaN) протекали
  // в смету и PDF как «NaN». Правило: ЧИНИМ то, что можно починить (строку-число → число,
  // одиночную цель → массив, мусорное число → значение по умолчанию), и ВЫБРАСЫВАЕМ
  // только то, что без координат физически не существует (трасса/перегородка/магистраль
  // без точек). Корректный проект не меняется ни на байт — тест это стережёт.
  function sanitizeProject(p) {
    if (!p || typeof p !== "object") return p;
    const num = (v) => (typeof v === "string" && v.trim() !== "" ? Number(v) : v);
    const fin = (v) => { const n = num(v); return typeof n === "number" && Number.isFinite(n) ? n : null; };
    const str = (v) => (typeof v === "string" ? v : null);
    const isPt = (q) => q && typeof q === "object" && Number.isFinite(q.x) && Number.isFinite(q.y);
    const obj = (v) => (v && typeof v === "object" && !Array.isArray(v));
    const list = (k) => { p[k] = Array.isArray(p[k]) ? p[k].filter(obj) : []; return p[k]; };
    const ids = (arr, pfx) => {
      const seen = new Set();
      arr.forEach((x) => { if (typeof x.id !== "string" || !x.id || seen.has(x.id)) x.id = uid(pfx); seen.add(x.id); });
    };
    if (typeof p.name !== "string") p.name = String(p.name == null ? "Проект" : p.name);
    // --- настройки: у числовых по DEFAULTS мусор → значение по умолчанию (null не трогаем —
    // часть настроек null осознанно, их проставит бэкофилл)
    if (!obj(p.settings)) p.settings = {};
    const S0 = p.settings;
    Object.keys(DEFAULTS).forEach((k) => {
      if (typeof DEFAULTS[k] !== "number" || S0[k] == null) return;
      const n = fin(S0[k]);
      S0[k] = n == null ? DEFAULTS[k] : n;
    });
    ["cableReserve", "cableStubPoint", "cableStubJunction", "cableStubPanel", "tempLightingPts", "tempSocketsPts", "northDeg"].forEach((k) => {
      if (S0[k] == null) return; const n = fin(S0[k]); S0[k] = n == null ? (DEFAULTS[k] != null ? DEFAULTS[k] : 0) : n;
    });
    if (!(S0.ceilingHeight > 0)) S0.ceilingHeight = DEFAULTS.ceilingHeight;
    const ceil = S0.ceilingHeight;
    if (Array.isArray(p.floors)) {
      p.floors = p.floors.filter(obj);
      p.floors.forEach((f) => { if (f.height != null) { const n = fin(f.height); f.height = n > 0 ? n : null; } if (typeof f.name !== "string") f.name = "Этаж"; });
      ids(p.floors, "fl");
    }
    // --- линии
    const circuits = list("circuits"); ids(circuits, "cc");
    circuits.forEach((c) => {
      const b = fin(c.breaker); c.breaker = b > 0 ? b : 16;
      const pl = fin(c.poles); c.poles = pl === 3 ? 3 : 1;
      if (typeof c.name !== "string") c.name = String(c.name == null ? "Линия" : c.name);
      if (typeof c.color !== "string") c.color = DEFAULTS.circuitColors[0];
      c.rcd = !!c.rcd;
      if (c.cable != null && typeof c.cable !== "string") c.cable = null;
      if (c.cable220 != null && typeof c.cable220 !== "string") c.cable220 = null;
      if (c.title != null && typeof c.title !== "string") c.title = String(c.title);
    });
    // групповые УЗО и ссылки линий на них / на щиты (щиты санитизируются ниже, поэтому
    // ссылку на щит проверяем по сырому списку id — он не меняется, кроме дублей)
    if (p.rcdGroups != null) {
      list("rcdGroups"); ids(p.rcdGroups, "rg");
      p.rcdGroups.forEach((g) => {
        const r = fin(g.rating), l = fin(g.leak);
        g.rating = r > 0 ? r : 40; g.leak = l > 0 ? l : 30;
        if (typeof g.name !== "string") g.name = "УЗО";
      });
    }
    const gSet = new Set((p.rcdGroups || []).map((g) => g.id));
    const pnSet = new Set((Array.isArray(p.panels) ? p.panels : []).filter(obj).map((x) => x.id));
    circuits.forEach((c) => {
      if (c.rcdGroupId != null && !(typeof c.rcdGroupId === "string" && gSet.has(c.rcdGroupId))) c.rcdGroupId = null;
      if (c.panelId != null && !(typeof c.panelId === "string" && pnSet.has(c.panelId))) c.panelId = null;
    });
    const cSet = new Set(circuits.map((c) => c.id));
    const cid = (v) => (typeof v === "string" && cSet.has(v) ? v : null);
    // --- комнаты
    list("rooms"); ids(p.rooms, "rm");
    p.rooms = p.rooms.filter((r) => {
      if (!Array.isArray(r.points)) return false;
      r.points = r.points.filter(isPt);
      if (r.points.length < 3) return false;
      if (typeof r.name !== "string") r.name = String(r.name == null ? "Комната" : r.name);
      if (r.height != null) { const n = fin(r.height); r.height = n > 0 ? n : null; }
      if (r.material != null && typeof r.material !== "string") r.material = null;
      // переопределения по стенам: массив ИЛИ разреженный объект {индекс: значение}
      // (оба формата живут в проектах) — чиним значения, форму не меняем
      const perWall = (key, fix) => {
        const v = r[key];
        if (v == null) return;
        if (Array.isArray(v)) { r[key] = v.map(fix); return; }
        if (typeof v !== "object") { delete r[key]; return; }
        Object.keys(v).forEach((i) => { v[i] = fix(v[i]); });
      };
      perWall("wallTh", (v) => { const n = fin(v); return n > 0 ? n : null; });
      perWall("wallMat", (v) => (typeof v === "string" ? v : null));
      perWall("wallDimOff", (v) => fin(v));
      if (!Array.isArray(r.zones)) r.zones = [];
      return true;
    });
    // --- точки
    list("elements");
    p.elements = p.elements.filter((el) => typeof el.type === "string" && el.type);
    ids(p.elements, "el");
    p.elements.forEach((el) => {
      if (el.wallId != null && typeof el.wallId !== "string") el.wallId = null;
      const o = fin(el.offset); el.offset = o == null ? 0 : o;
      const h = fin(el.height); el.height = h == null ? (el.wallId ? 30 : ceil) : h;
      el.circuitId = cid(el.circuitId);
      if (!obj(el.params)) el.params = {};
      ["x", "y"].forEach((k) => { if (el.params[k] != null && fin(el.params[k]) == null) delete el.params[k]; else if (el.params[k] != null) el.params[k] = fin(el.params[k]); });
      if (el.params.items != null) el.params.items = Array.isArray(el.params.items) ? el.params.items.filter((t) => typeof t === "string" && t) : [];
      if (el.params.itemMeta != null && !Array.isArray(el.params.itemMeta)) el.params.itemMeta = [];
      if (!Array.isArray(el.photos)) el.photos = [];
      el.photos = el.photos.filter((x) => typeof x === "string");
      if (typeof el.status !== "string") el.status = "planned";
      const k = fin(el.keys); el.keys = k >= 1 && k <= 3 ? Math.round(k) : 1;
      // разновидность и мощность прибора (каталог Electric Pro v3): мусор — к умолчанию
      if (el.kind != null && typeof el.kind !== "string") delete el.kind;
      if (el.watt != null) { const w = fin(el.watt); if (w == null || w <= 0) delete el.watt; else el.watt = w; }
      if (el.phases != null && el.phases !== 1 && el.phases !== 3) delete el.phases;
      if (el.led != null && !({ mono: 1, cct: 1, rgbw: 1 })[el.led]) delete el.led;
      if (el.wire != null && el.wire !== "own" && el.wire !== "loop") delete el.wire;
      // цели клавиш: строка (одна цель) ИЛИ массив строк (несколько) на КАЖДУЮ клавишу
      let t = el.targetIds;
      if (typeof t === "string") t = [t];
      if (!Array.isArray(t)) t = [];
      el.targetIds = t.map((e) => {
        if (typeof e === "string") return e;
        if (Array.isArray(e)) { const a = e.filter((x) => typeof x === "string" && x); return a.length > 1 ? a : (a[0] || null); }
        return null;
      });
      if (el.targetId != null && typeof el.targetId !== "string") el.targetId = null;
      if (el.chainNext != null && typeof el.chainNext !== "string") el.chainNext = null;
      if (el.riserLink != null && typeof el.riserLink !== "string") el.riserLink = null;
    });
    // --- щиты
    list("panels"); ids(p.panels, "pn");
    p.panels.forEach((pn) => {
      pn.x = fin(pn.x) == null ? 0 : fin(pn.x); pn.y = fin(pn.y) == null ? 0 : fin(pn.y);
      if (pn.height != null) { const n = fin(pn.height); pn.height = n == null ? null : n; }
      if (typeof pn.name !== "string") pn.name = String(pn.name == null ? "Щит" : pn.name);
    });
    // --- проёмы
    list("openings"); ids(p.openings, "op");
    p.openings.forEach((o) => {
      if (o.wallId != null && typeof o.wallId !== "string") o.wallId = null;
      const d = OPENING_KINDS[o.kind] || OPENING_KINDS[o.type === "window" ? "window" : "door"];
      const w = fin(o.width); o.width = w > 0 ? w : d.w;
      const of = fin(o.offset); o.offset = of == null ? 0 : of;
      if (o.height != null) { const n = fin(o.height); o.height = n > 0 ? n : d.h; }
      if (o.sill != null) { const n = fin(o.sill); o.sill = n == null ? d.sill : n; }
      if (o.flip !== 1 && o.flip !== -1) o.flip = 1;
    });
    // --- трассы: без двух настоящих точек трассы физически нет — убираем (build построит заново)
    list("routes"); ids(p.routes, "rt");
    p.routes = p.routes.filter((r) => Array.isArray(r.points) && r.points.length >= 2 && r.points.every(isPt));
    p.routes.forEach((r) => {
      if (!Array.isArray(r.throughWalls)) r.throughWalls = [];
      r.throughWalls = r.throughWalls.filter((x) => obj(x) && (!x.p || isPt(x.p)));
      if (r.fromId != null && typeof r.fromId !== "string") r.fromId = null;
      if (r.toId != null && typeof r.toId !== "string") r.toId = null;
      if (r.circuitId != null) r.circuitId = cid(r.circuitId);
    });
    // --- перегородки/пустоты/размеры: два конца обязательны
    list("beams"); ids(p.beams, "bm");
    p.beams = p.beams.filter((b) => isPt(b.a) && isPt(b.b));
    p.beams.forEach((b) => { const w = fin(b.width); b.width = w > 0 ? w : DEFAULTS.wallThickness; });
    list("voids"); ids(p.voids, "vd");
    p.voids = p.voids.filter((v) => isPt(v.a) && isPt(v.b));
    list("dims"); ids(p.dims, "dm");
    p.dims = p.dims.filter((d) => isPt(d.a) && isPt(d.b));
    p.dims.forEach((d) => { const o = fin(d.off); d.off = o == null ? 40 : o; });
    list("guides"); ids(p.guides, "gd");
    p.guides.forEach((g) => {
      g.points = Array.isArray(g.points) ? g.points.filter(isPt) : [];
      // группы трасс магистрали: только известные ключи, пустой список = общая (поле убираем)
      if (g.kinds != null) {
        const ks = Array.isArray(g.kinds) ? g.kinds.filter((k) => ["light", "power", "lv", "v24"].indexOf(k) >= 0) : [];
        if (ks.length) g.kinds = ks; else delete g.kinds;
      }
    });
    p.guides = p.guides.filter((g) => g.points.length >= 2);
    list("ledStrips"); ids(p.ledStrips, "ls");
    p.ledStrips = p.ledStrips.filter((l) => typeof l.wallId === "string" && fin(l.offsetA) != null && fin(l.offsetB) != null);
    p.ledStrips.forEach((l) => { l.offsetA = fin(l.offsetA); l.offsetB = fin(l.offsetB); l.height = fin(l.height) == null ? 0 : fin(l.height); l.circuitId = cid(l.circuitId); });
    list("notes"); ids(p.notes, "nt");
    p.notes = p.notes.filter((n) => fin(n.x) != null && fin(n.y) != null);
    p.notes.forEach((n) => {
      n.x = fin(n.x); n.y = fin(n.y);
      if (typeof n.text !== "string") n.text = n.text == null ? "" : String(n.text);
      if (fin(n.ax) == null || fin(n.ay) == null) { n.ax = null; n.ay = null; }
    });
    // задачи монтажа (EP.Plan.Work): отметки {ключ: время} и задание на день {date, keys}
    if (p.work != null) {
      if (!obj(p.work)) delete p.work;
      else {
        if (!obj(p.work.done)) p.work.done = {};
        if (!obj(p.work.today)) p.work.today = { date: "", keys: [] };
        if (typeof p.work.today.date !== "string") p.work.today.date = "";
        p.work.today.keys = Array.isArray(p.work.today.keys) ? p.work.today.keys.filter((k) => typeof k === "string") : [];
      }
    }
    list("appliances"); ids(p.appliances, "ap");
    p.appliances = p.appliances.filter((a) => fin(a.x) != null && fin(a.y) != null);
    p.appliances.forEach((a) => {
      a.x = fin(a.x); a.y = fin(a.y);
      const w = fin(a.w), d = fin(a.d), r = fin(a.rot);
      a.w = w > 0 ? w : 60; a.d = d > 0 ? d : 60; a.rot = r == null ? 0 : r % 360;
      if (a.watt != null) { const n = fin(a.watt); a.watt = n >= 0 ? n : null; }
      a.circuitId = cid(a.circuitId);
    });
    return p;
  }
  // (экспорт для тестов — см. EP.Plan.Core.sanitizeProject)
  function backfillProject(p) {
    sanitizeProject(p);
    if (p.client == null) p.client = "";
    // «до какой версии проект доехал в облако» — у старых проектов метки нет; 0 значит
    // «в облаке не видели», и первое же расхождение будет разрешено в пользу облака
    if (p.syncedAt == null) p.syncedAt = 0;
    // графы основной надписи PDF — у старых проектов их нет
    if (p.settings && p.settings.northDeg == null) p.settings.northDeg = 0;
    if (p.docCode == null) p.docCode = "";
    if (p.mark == null) p.mark = "ЭОМ";
    if (p.stage == null) p.stage = "Р";
    if (p.gip == null) p.gip = "";
    if (p.org == null) p.org = "";
    // Этажи: старые проекты — один неявный этаж. Сюда же попадают проекты,
    // где чей-то floorId ссылается на этаж, которого уже нет (например, после
    // ручного редактирования JSON) — фолбэк на первый этаж, а не потеря объекта.
    if (!Array.isArray(p.floors) || !p.floors.length) p.floors = [newFloor("1 этаж")];
    if (!p.activeFloorId || !p.floors.some((f) => f.id === p.activeFloorId)) p.activeFloorId = p.floors[0].id;
    p.floors.forEach((f) => { if (f.height === undefined) f.height = null; });
    const fid0 = p.floors[0].id;
    p.guides = p.guides || []; // магистрали трасс (старые проекты — пусто)
    p.appliances = p.appliances || []; // мебель/техника (старые проекты — пусто)
    p.notes = p.notes || [];           // заметки/выноски (старые проекты — пусто)
    p.dims = p.dims || [];             // свои размеры (старые проекты — пусто)
    [p.rooms, p.panels, p.elements, p.beams, p.voids, p.ledStrips, p.openings, p.routes, p.guides, p.appliances, p.notes, p.dims].forEach((arr) => {
      (arr || []).forEach((x) => { if (!x.floorId || !p.floors.some((f) => f.id === x.floorId)) x.floorId = fid0; });
    });
    p.openings = p.openings || [];
    p.beams = p.beams || [];
    p.voids = p.voids || [];
    p.ledStrips = p.ledStrips || [];
    p.appliances = p.appliances || [];
    p.circuits = p.circuits || [];
    p.circuits.forEach((c) => { if (c.phase !== 1 && c.phase !== 2 && c.phase !== 3) c.phase = 1; if (c.cable220 === undefined) c.cable220 = null; if (c.rgb === undefined) c.rgb = null; if (c.panelId === undefined) c.panelId = null; if (c.rcdGroupId === undefined) c.rcdGroupId = null; });
    p.rcdGroups = Array.isArray(p.rcdGroups) ? p.rcdGroups : [];
    p.panels = p.panels || [];
    (p.elements || []).forEach((el) => { if (el.riserLink === undefined) el.riserLink = null; });
    p.panels.forEach((pn) => { if (pn.transformer == null) pn.transformer = false; if (pn.router == null) pn.router = false; if (pn.avr == null) pn.avr = false; if (pn.neptun == null) pn.neptun = false; if (pn.security == null) pn.security = false; });
    p.settings = p.settings || {};
    if (!p.settings.symbolStyle) p.settings.symbolStyle = DEFAULTS.symbolStyle;
    if (p.settings.realScale == null) p.settings.realScale = DEFAULTS.realScale;
    if (!(p.settings.dimOffset >= 0)) p.settings.dimOffset = DEFAULTS.dimOffset;
    if (p.settings.cableReserve == null) p.settings.cableReserve = DEFAULTS.cableReserve;
    if (p.settings.cableRoundM == null) p.settings.cableRoundM = DEFAULTS.cableRoundM;
    if (p.settings.cableBrand == null) p.settings.cableBrand = DEFAULTS.cableBrand;
    if (p.settings.routeQuality == null) p.settings.routeQuality = DEFAULTS.routeQuality;
    if (p.settings.routePrecalc == null) p.settings.routePrecalc = DEFAULTS.routePrecalc;
    if (typeof p.settings.lampDirect !== "boolean") p.settings.lampDirect = DEFAULTS.lampDirect;
    if (typeof p.settings.routeOnAssign !== "boolean") p.settings.routeOnAssign = DEFAULTS.routeOnAssign;
    if (p.settings.cable24 == null) p.settings.cable24 = DEFAULTS.cable24;
    if (p.settings.cable24Rgb == null) p.settings.cable24Rgb = DEFAULTS.cable24Rgb;
    if (p.settings.cable24Cct == null) p.settings.cable24Cct = DEFAULTS.cable24Cct;
    if (p.settings.cableStubPoint == null) p.settings.cableStubPoint = DEFAULTS.cableStubPoint;
    if (p.settings.cableStubJunction == null) p.settings.cableStubJunction = DEFAULTS.cableStubJunction;
    if (p.settings.cableStubPanel == null) p.settings.cableStubPanel = DEFAULTS.cableStubPanel;
    if (p.settings.slabThickness == null) p.settings.slabThickness = DEFAULTS.slabThickness;
    if (p.settings.tempLightingPts == null) p.settings.tempLightingPts = 0;
    if (p.settings.tempSocketsPts == null) p.settings.tempSocketsPts = 0;
    if (p.settings.routeOffset == null) p.settings.routeOffset = DEFAULTS.routeOffset;
    if (p.settings.sleeveD == null) p.settings.sleeveD = DEFAULTS.sleeveD;
    if (!p.settings.connectorMode) p.settings.connectorMode = DEFAULTS.connectorMode;
    if (p.settings.gofraCeil == null) p.settings.gofraCeil = DEFAULTS.gofraCeil;
    // поверхности по группам слоёв: старые проекты — все «общее» (null), т.е. ведут себя
    // РОВНО как раньше (по settings.routeType); значение вне "floor"/"ceiling" нормализуем
    // в null, чтобы мусор из вручную правленого JSON не считался переопределением
    if (!p.settings.surfaces || typeof p.settings.surfaces !== "object") p.settings.surfaces = { ...DEFAULTS.surfaces };
    Object.keys(DEFAULTS.surfaces).forEach((k) => {
      const v = p.settings.surfaces[k];
      p.settings.surfaces[k] = (v === "floor" || v === "ceiling") ? v : null;
    });
    if (!p.settings.schemeMode) p.settings.schemeMode = DEFAULTS.schemeMode;
    // правки сметы Расчёта (plan-calc.js applyCalcEdits): скрытые позиции (ключ
    // type|имя), переименованные (замена кабеля/расходки) и добавленные вручную
    if (!p.calcEdits || typeof p.calcEdits !== "object") p.calcEdits = {};
    p.calcEdits.hidden = Array.isArray(p.calcEdits.hidden) ? p.calcEdits.hidden : [];
    p.calcEdits.renamed = (p.calcEdits.renamed && typeof p.calcEdits.renamed === "object") ? p.calcEdits.renamed : {};
    p.calcEdits.custom = Array.isArray(p.calcEdits.custom) ? p.calcEdits.custom : [];
    if (!p.manualScheme || typeof p.manualScheme !== "object") p.manualScheme = newManualScheme();
    else {
      p.manualScheme.apparatus = p.manualScheme.apparatus || newManualScheme().apparatus;
      p.manualScheme.apparatusOrder = Array.isArray(p.manualScheme.apparatusOrder) ? p.manualScheme.apparatusOrder : [];
      p.manualScheme.groups = Array.isArray(p.manualScheme.groups) ? p.manualScheme.groups : [];
    }
    // бэкофилл новых полей проёмов (kind/height/sill) для старых проектов
    p.openings.forEach((o) => {
      if (!o.kind) o.kind = o.type === "window" ? "window" : "door";
      const d = OPENING_KINDS[o.kind] || OPENING_KINDS.door;
      if (o.height == null) o.height = d.h;
      if (o.sill == null) o.sill = d.sill;
    });
    return p;
  }

  async function openProject(id) {
    let p = lsGet(LS_PROJECT + id, null);
    if (!p) p = await idbGetProject(id);    // квота localStorage была пробита — берём копию из IDB
    // ---- облако: раньше документ проекта тянулся ТОЛЬКО когда локальной копии нет
    // вообще, поэтому правка, сделанная на ДРУГОМ устройстве, до этого устройства не
    // доезжала никогда. Теперь тянем ещё и когда индекс говорит, что в облаке новее.
    const row = S.index.find((x) => x.id === id);
    const cloudAt = (row && row.cloudAt) || 0;
    if (!p || cloudAt > (p.updatedAt || 0)) {
      const cp = await cloudPullProject(id);
      if (cp && (!p || (cp.updatedAt || 0) > (p.updatedAt || 0))) {
        const synced = (p && p.syncedAt) || 0;
        if (p && (p.updatedAt || 0) > synced) {
          // ОБА изменились с последней синхронизации — молча выбрать нельзя.
          // Активной остаётся ЛОКАЛЬНАЯ (мастер правил её последней и видит на экране),
          // облачная сохраняется ОТДЕЛЬНОЙ копией: ничего не теряем, решает пользователь.
          // conflictAt — до какой облачной версии копия УЖЕ сделана: без него каждое
          // открытие проекта плодило бы ещё одну копию (облако так и остаётся новее).
          if ((p.conflictAt || 0) < (cp.updatedAt || 0)) {
            saveConflictCopy(cp);
            p.conflictAt = cp.updatedAt;
            lsSet(LS_PROJECT + id, p);
          }
        } else {
          p = cp;                       // локальных несохранённых правок нет — берём свежую
          lsSet(LS_PROJECT + id, p);
        }
      }
    }
    if (!p) return null;
    backfillProject(p);
    const migrated = migratePhotos(p); // старые проекты с inline base64 в el.photos
    photoCache.clear();
    S.project = p; S.undo = []; S.redo = [];
    await preloadPhotos(p); // фото ТЕКУЩЕГО проекта в кэш — photoUrl() дальше читает синхронно
    emit("open");
    if (migrated) persist("photo-migrate"); // перезаписать раздутую старую запись в localStorage урезанной
    return p;
  }
  function closeProject() { S.project = null; S.undo = []; S.redo = []; photoCache.clear(); emit("close"); }
  // Облачная копия разошлась с местной (правили на двух устройствах) — кладём её
  // ОТДЕЛЬНЫМ проектом со своим id, вместо того чтобы затирать чью-то работу.
  function saveConflictCopy(cp) {
    const copy = Object.assign({}, cp, {
      id: uid("prj"), name: (cp.name || "Проект") + " (с другого устройства)",
      updatedAt: now(), syncedAt: 0
    });
    backfillProject(copy);
    lsSet(LS_PROJECT + copy.id, copy);
    indexUpsert(copy);
    return copy;
  }
  // Убрать проект ЛОКАЛЬНО, не заводя надгробия (это НЕ удаление пользователем, а
  // исполнение чужого удаления, пришедшего из облака).
  function dropLocalProject(id) {
    try { localStorage.removeItem(LS_PROJECT + id); } catch (e) {}
    idbDeleteProject(id);
    S.index = S.index.filter((x) => x.id !== id);
    if (S.project && S.project.id === id) closeProject();
  }
  function deleteProject(id) {
    // отложенная (debounced) запись persist() могла ещё не сработать — если она
    // как раз для ЭТОГО проекта, гасим её, иначе таймер воскресит удалённый
    // проект в localStorage после того, как мы его тут же удалим строкой ниже.
    if (persistDirty && persistDirty.id === id) { clearTimeout(persistTimer); persistTimer = 0; persistDirty = null; }
    // само удаление проекта НЕ отменяемо (не через commit()/undo) — можно спокойно
    // почистить и байты фото в IndexedDB, в отличие от удаления ОДНОГО фото у точки
    purgeProjectPhotos((S.project && S.project.id === id) ? S.project : lsGet(LS_PROJECT + id, null) || { elements: [] });
    try { localStorage.removeItem(LS_PROJECT + id); } catch (e) {}
    idbDeleteProject(id); // и вторую копию (см. IDB_PSTORE) — удаление проекта не отменяемо
    S.index = S.index.filter((x) => x.id !== id);
    addTomb(id);        // иначе другое устройство при следующем пуше воскресит проект
    saveIndex(); cloudPushSoon();
    if (S.project && S.project.id === id) closeProject(); else emit("index");
  }
  function renameProject(name) {
    if (!S.project) return;
    const clean = String(name || "").trim();
    if (!clean || clean === S.project.name) return;
    commit();
    S.project.name = clean;
    persist("rename");
  }

  // ---------- этажи ----------
  function addFloor(name) {
    if (!S.project) return null;
    commit();
    const f = newFloor(name || `Этаж ${S.project.floors.length + 1}`);
    S.project.floors.push(f);
    S.project.activeFloorId = f.id;
    persist("floor-add");
    return f;
  }
  function renameFloor(id, name) {
    if (!S.project) return;
    const f = (S.project.floors || []).find((x) => x.id === id);
    const clean = String(name || "").trim();
    if (!f || !clean) return;
    commit();
    f.name = clean;
    persist("floor-rename");
  }
  // Высота этажа ОТ ПОЛА ДО ПОЛА (см) — по ней считается вертикаль стояка между этажами
  // (см. riserRun в plan-routes.js). null/0 = по умолчанию (ceilingHeight + slabThickness).
  function setFloorHeight(id, cm) {
    if (!S.project) return;
    const f = (S.project.floors || []).find((x) => x.id === id);
    if (!f) return;
    const v = Math.round(Number(cm) || 0);
    const next = v > 0 ? Math.min(2000, v) : null;
    if (f.height === next) return;
    commit();
    f.height = next;
    persist("floor-height");
  }
  // Переключение вида — НЕ мутация данных (без commit(), как R.mode), но persist()
  // запоминает, на каком этаже пользователь остановился (переживает перезагрузку/синк).
  function setActiveFloor(id) {
    if (!S.project || S.project.activeFloorId === id) return;
    if (!(S.project.floors || []).some((f) => f.id === id)) return;
    S.project.activeFloorId = id;
    persist("floor-switch");
  }
  // Удаляет этаж СО ВСЕМ содержимым (комнаты/щиты/точки/балки/пустоты/лента/проёмы/
  // трассы этого floorId) — каскадно, как удаление комнаты чистит её точки; подтверждение
  // (confirm) — на стороне UI. Нельзя удалить последний оставшийся этаж проекта.
  function deleteFloor(id) {
    if (!S.project || S.project.floors.length < 2) return false;
    commit();
    const p = S.project;
    p.floors = p.floors.filter((f) => f.id !== id);
    ["rooms", "panels", "elements", "beams", "voids", "ledStrips", "openings", "routes", "guides", "appliances", "notes", "dims"].forEach((key) => {
      p[key] = (p[key] || []).filter((x) => x.floorId !== id);
    });
    if (p.activeFloorId === id) p.activeFloorId = p.floors[0].id;
    persist("floor-del");
    return true;
  }

  // Запись в localStorage (JSON.stringify всего проекта + пересчёт индекса) —
  // синхронная и тяжёлая операция на больших проектах; persist() вызывается почти
  // на каждое действие (в т.ч. на "input" некоторых полей — набор текста без
  // commit()). Коалесируем несколько persist() подряд в ОДНУ запись через
  // debounce: persistDirty держит ПРЯМУЮ ссылку на объект проекта (не id,
  // не S.project на момент таймера) — мутации происходят на месте, поэтому
  // к моменту срабатывания таймера в нём уже самые свежие данные, даже если
  // пользователь успел переключиться на ДРУГОЙ проект (S.project уже другой,
  // но persistDirty всё ещё корректно указывает на прежний объект/id).
  // emit(what) НЕ откладываем — UI/автоперестройка трасс (AUTOREBUILD_ON и
  // т.п.) должны узнавать об изменении сразу, откладывается только диск/индекс.
  let persistTimer = 0, persistDirty = null;
  function flushPersist() {
    clearTimeout(persistTimer); persistTimer = 0;
    const p = persistDirty; persistDirty = null;
    if (!p) return;
    // размер считаем ОДИН раз (он же нужен и для решения «дублировать ли в IDB»)
    let json = null;
    try { json = JSON.stringify(p); } catch (e) {}
    let ok = false;
    if (json != null) { try { localStorage.setItem(LS_PROJECT + p.id, json); ok = true; } catch (e) { ok = false; } }
    const big = json != null && json.length >= IDB_BIG_BYTES;
    // копия в IndexedDB: у больших проектов ВСЕГДА (страховка от пробоя квоты в любой
    // момент, в т.ч. другими модулями приложения), у остальных — только если запись в
    // localStorage не удалась. «storage-full» теперь предупреждение, а не потеря данных.
    if (!ok || big) idbPutProject(p.id, p);
    if (!ok) emit("storage-full");
    indexUpsert(p);
  }
  function persist(what) {
    const p = S.project;
    if (p && S.lock && lockReject(what)) return;
    if (p) {
      const geometry = EP.Plan.Geometry;
      if (geometry && geometry.syncZigbee) geometry.syncZigbee(p, newElement);
      p.updatedAt = now();
      // отложенная запись хранит ОДИН проект: если она ещё не ушла, а сохраняется уже
      // ДРУГОЙ (создал/открыл следующий за 400 мс) — сначала записать прежний. Раньше его
      // последние правки молча терялись (замер: из 18 проектов, созданных подряд, на диске
      // оставался один)
      if (persistDirty && persistDirty !== p) flushPersist();
      persistDirty = p;
      clearTimeout(persistTimer);
      persistTimer = setTimeout(flushPersist, DEFAULTS.persistDebounceMs);
    }
    cloudPushSoon();
    emit(what || "change");
  }
  // уход со страницы/сворачивание — добить отложенную запись немедленно, чтобы
  // не потерять последнее действие, если debounce (400мс) не успел сработать
  try {
    document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") flushPersist(); });
    window.addEventListener("pagehide", flushPersist);
    // нативная сборка: уход приложения в фон (см. native-shell.js) — записать сразу и,
    // если есть сеть, отправить в облако, не дожидаясь отложенного таймера
    window.addEventListener("ep:app-pause", () => { flushPersist(); if (S.cloudTimer) { clearTimeout(S.cloudTimer); S.cloudTimer = 0; cloudPushNow(); } });
    window.addEventListener("ep:app-resume", () => { setTimeout(() => { if (typeof cloudPushPending === "function") cloudPushPending(); }, 800); });
  } catch (e) {}

  // ---------- undo/redo (снимки состояния) ----------
  // structuredClone (нативное глубокое клонирование) вместо JSON.stringify —
  // быстрее на больших проектах (нет прохода через промежуточную строку) и
  // избавляет undo/redo от повторного JSON.parse при восстановлении снимка.
  // Фолбэк на JSON-клон — для старых движков без structuredClone (в т.ч.
  // тестовый vm-сэндбокс test/harness.js, где structuredClone не пробрасывается
  // в контекст) — то же поведение, что было раньше, без регресса.
  const deepClone = typeof structuredClone === "function"
    ? (o) => structuredClone(o)
    : (o) => JSON.parse(JSON.stringify(o));
  function snapshot() { return deepClone(S.project); }
  // Счётчик снимков: растёт на КАЖДЫЙ commit() (стек отмены ограничен undoLimit и сдвигается,
  // его длина счётчиком быть не может). По нему жест знает, сколько снимков он сделал, — чтобы
  // оборванную тягу откатить ровно к её началу (plan-rooms.js onDragCancel).
  let commits = 0;
  function commit() { // вызывать ПЕРЕД мутацией проекта
    if (!S.project) return;
    commits++;
    if (S.lock) return; // под замком снимок не нужен: откат — к снимку замка (lockReject)
    S.undo.push(snapshot());
    if (S.undo.length > DEFAULTS.undoLimit) S.undo.shift();
    S.redo = [];
  }
  function undo() {
    if (S.lock) { emit("lock-blocked"); return false; }
    if (!S.project || !S.undo.length) return false;
    S.redo.push(snapshot());
    S.project = S.undo.pop();
    persist("undo");
    return true;
  }
  function redo() {
    if (S.lock) { emit("lock-blocked"); return false; }
    if (!S.project || !S.redo.length) return false;
    S.undo.push(snapshot());
    S.project = S.redo.pop();
    persist("redo");
    return true;
  }
  // ОТКАТ незавершённой правки: вернуть снимок, который сделал commit() в её начале, без
  // записи в «вернуть» — правки не было. Нужен, когда правку отклонила проверка геометрии
  // (контур пересёк сам себя, проём не влез) или жест оборвала система (pointercancel).
  // Сохраняем как обычно: во время жеста отложенная запись могла унести на диск промежуточный
  // кадр (persistDirty указывает на тот же объект проекта, что мутировался на ходу).
  function rollback() {
    if (S.lock && S.project) { // под замком снимков нет — назад к состоянию замка
      commits = Math.max(0, commits - 1);
      S.project = deepClone(S.lockBase); S.lockFor = S.project;
      emit("rollback");
      return true;
    }
    if (!S.project || !S.undo.length) return false;
    S.project = S.undo.pop();
    commits = Math.max(0, commits - 1); // снимка, который откатили, больше нет
    persist("rollback");
    return true;
  }
  const canUndo = () => !S.lock && S.undo.length > 0;
  const canRedo = () => !S.lock && S.redo.length > 0;

  // ---------- замок 🔒 «только просмотр» ----------
  // Против случайных касаний: под замком можно тапать и смотреть (карточки, расчёт, развёртки),
  // но ничего не меняется. Защита — ЗДЕСЬ, в ядре, а не в каждом обработчике: любая правка
  // идёт через persist(), и под замком persist() возвращает проект к снимку, сделанному при
  // включении замка (событие "lock-revert" — UI перерисовывается и говорит, что включён замок).
  // Так ни один путь правки (их сотни: тяга, поля, чипы, кнопки шторок, развёртка) не может
  // обойти замок, даже новый, о котором UI не знает. Пропускаются только настройки ВИДА,
  // которые хранятся в проекте: этаж, слои, скрытые линии, стиль значков, «1:1».
  // Сам замок — свойство устройства (localStorage), как бумажный вид; в модель не попадает.
  const LOCK_KEY = "ep_plan_lock_v1";
  const LOCK_PASS = new Set(["floor-switch", "layer-toggle", "circuit-hide", "symbol-style", "realscale", "create", "import"]);
  S.lock = (() => { try { return localStorage.getItem(LOCK_KEY) === "1"; } catch (e) { return false; } })();
  S.lockBase = null; S.lockFor = null;
  function lockRebase() { S.lockBase = S.project ? deepClone(S.project) : null; S.lockFor = S.project; }
  function lockReject(what) {
    if (S.lockFor !== S.project || !S.lockBase) { lockRebase(); return false; } // другой проект — принимаем как есть
    if (LOCK_PASS.has(what)) { lockRebase(); return false; }
    S.project = deepClone(S.lockBase); S.lockFor = S.project;
    emit("lock-revert");
    return true;
  }
  function setLocked(on) {
    on = !!on;
    try { localStorage.setItem(LOCK_KEY, on ? "1" : "0"); } catch (e) {}
    if (on === S.lock) return;
    S.lock = on;
    if (on) lockRebase(); else { S.lockBase = null; S.lockFor = null; }
    emit("lock");
  }

  // ---------- экспорт / импорт ----------
  // exportJSON() отдаёт файл для переноса на ДРУГОЕ устройство/браузер — там нет
  // доступа к НАШЕЙ IndexedDB, поэтому id фото гидрируются обратно в реальные
  // data:-байты ИЗ photoCache (текущий проект уже прогружен через preloadPhotos
  // при открытии) ТОЛЬКО в экспортируемой копии — S.project (и, соответственно,
  // localStorage/undo/облако) продолжает хранить компактные id, ради которых и
  // затевался весь перенос в IndexedDB.
  function exportJSON() {
    if (!S.project) return null;
    const p = deepClone(S.project);
    (p.elements || []).forEach((el) => {
      if (!Array.isArray(el.photos)) return;
      el.photos = el.photos.map((id) => (typeof id === "string" && !id.startsWith("data:")) ? (photoCache.get(id) || id) : id);
    });
    return JSON.stringify({ type: "ep-plan-project", exportedAt: new Date().toISOString(), project: p }, null, 2);
  }
  // экспорт ЛЮБОГО проекта по id, НЕ переключая открытый (нужно для отправки проекта в
  // чат): активный отдаём через exportJSON(), остальные читаем из localStorage и
  // ДОГРУЖАЕМ их фото из IndexedDB (photoCache держит только текущий проект) — поэтому
  // функция асинхронная, иначе у неактивного проекта уехали бы фото.
  async function exportJSONById(id) {
    if (!id || (S.project && S.project.id === id)) return exportJSON();
    const raw = lsGet(LS_PROJECT + id, null);
    if (!raw) return null;
    const p = deepClone(raw);
    try { await preloadPhotos(p); } catch (e) {}
    (p.elements || []).forEach((el) => {
      if (!Array.isArray(el.photos)) return;
      el.photos = el.photos.map((pid) => (typeof pid === "string" && !pid.startsWith("data:")) ? (photoCache.get(pid) || pid) : pid);
    });
    return JSON.stringify({ type: "ep-plan-project", exportedAt: new Date().toISOString(), project: p }, null, 2);
  }
  function importJSON(text) {
    try {
      const d = JSON.parse(text);
      const src = d && d.project ? d.project : d;
      if (!src || !Array.isArray(src.rooms) || !Array.isArray(src.elements)) return null;
      const p = Object.assign(newProject(src.name), src, { id: uid("prj"), updatedAt: now() }); // копия, свой id
      backfillProject(p); // старые/сторонние экспорты не теряют новые настройки молча
      photoCache.clear();
      migratePhotos(p); // импортированный JSON почти всегда содержит inline base64 (см. exportJSON выше) — заводим в IndexedDB
      S.project = p; S.undo = []; S.redo = [];
      // фоново, БЕЗ await — importJSON() синхронна по контракту (тесты и вызывающий
      // код читают возврат сразу); краевой случай (во входном JSON уже был готовый
      // id, а не data:-строка — так делает только повторный экспорт ДО хидрации,
      // обычным экспортом не производится) сам доберёт байты из IndexedDB чуть позже
      preloadPhotos(p);
      persist("import");
      return p;
    } catch (e) { return null; }
  }

  // ---------- init ----------
  loadIndex();
  loadTombs();
  // Правки, сделанные БЕЗ СЕТИ (офлайн-APK, метро, подвал), уезжают в облако только
  // при следующем пуше — а если приложение закрыли до появления связи, следующего пуша
  // могло не случиться никогда: проект так и жил «только здесь». Поэтому при входе и при
  // возврате сети досылаем всё неотправленное. Шлём ТОЛЬКО если облачная копия с нашей
  // последней синхронизации не менялась (cloudAt <= syncedAt) — иначе затёрли бы работу
  // с другого устройства; такой случай разбирает openProject (копия «с другого устройства»).
  let pushingPending = false;
  async function cloudPushPending() {
    if (pushingPending || !cloudReady()) return 0;
    pushingPending = true;
    let sent = 0;
    try {
      flushPersist();
      await cloudPullIndex();
      for (const row of S.index.slice()) {
        const p = (S.project && S.project.id === row.id) ? S.project : lsGet(LS_PROJECT + row.id, null);
        if (!p || !p.id) continue;
        const at = p.updatedAt || 0, synced = p.syncedAt || 0;
        if (!(at > synced) || (row.cloudAt || 0) > synced) continue;
        const ok = await EP.Cloud.push(CLOUD_PROJECT + p.id, { project: p, updatedAt: at });
        if (!ok) continue;
        p.syncedAt = at;
        lsSet(LS_PROJECT + p.id, p);
        if (S.project && S.project.id === p.id) S.project.syncedAt = at;
        row.cloudAt = Math.max(row.cloudAt || 0, at);
        sent++;
      }
      if (sent) {
        saveIndex(); emit("index");
        await EP.Cloud.push(CLOUD_INDEX, { rows: S.index, deleted: S.tombs || [], updatedAt: now() });
      }
    } catch (e) { /* облако best-effort: локальная копия цела в любом случае */ }
    finally { pushingPending = false; }
    return sent;
  }
  if (window.EP.Cloud && EP.Cloud.onLogin) EP.Cloud.onLogin(() => { cloudPushPending(); });
  if (typeof window.addEventListener === "function") {
    window.addEventListener("online", () => setTimeout(cloudPushPending, 1500));
  }

  // Марка кабеля по умолчанию = settings.cableBrand + сечение. ЕДИНЫЙ источник для
  // однолинейки (autoCable), «По линиям (QF)» и сметы: раньше каждый модуль подставлял
  // своё — однолинейка «3×2.5», смета «ВВГнг(А)-LS 3×2.5», «По линиям» снова «3×2.5» —
  // одна и та же линия показывала РАЗНУЮ марку в трёх местах. Пустой cableBrand — только
  // сечение (прежнее поведение). Марка, заданная вручную (circuit.cable), всегда главнее.
  function cableMark(p, section) {
    const b = p && p.settings && p.settings.cableBrand != null ? String(p.settings.cableBrand).trim() : DEFAULTS.cableBrand;
    return b ? b + " " + section : String(section);
  }

  EP.Plan = EP.Plan || {};
  EP.Plan.Core = {
    DEFAULTS, uid, OPENING_KINDS, cableMark,
    get project() { return S.project; },
    onChange,
    listProjects, createProject, openProject, closeProject, deleteProject, renameProject,
    commit, undo, redo, rollback, canUndo, canRedo, persist, commitCount: () => commits,
    setLocked, locked: () => !!S.lock, // замок 🔒 «только просмотр»
    flushPersist, // добить отложенную запись немедленно (уход со страницы, тесты)
    exportJSON, exportJSONById, importJSON, cloudPullIndex, cloudPushPending, syncState, cloudReady,
    sanitizeProject, // проверка/починка модели на входе (импорт/облако/чат) — см. функцию
    addFloor, renameFloor, setActiveFloor, setFloorHeight, deleteFloor,
    photoUrl, addPhoto,
    model: { newProject, newRoom, newPanel, newElement, newRoute, newCircuit, newOpening, newBeam, newVoid, newAppliance, newGuide, newNote, newDim, newManualScheme, newSchemeGroup, newSchemeLine, newLedStrip, newFloor }
  };
})();
