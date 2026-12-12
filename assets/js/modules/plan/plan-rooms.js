/* Electric Pro V29 — Проект квартиры: комнаты и инструменты (Слой 1).
   Режимы: взгляд / прямоугольник (2 тапа + размеры числом) / контур (по точкам) /
   рулетка / подложка (фото + калибровка масштаба). Панель комнаты: имя, потолок,
   размеры числом, влажная зона, копия, зеркало, удаление. Слои — вкл/выкл. */
(() => {
  "use strict";
  window.EP = window.EP || {};

  const T = {
    modes: { view: "☝", rect: "▭", poly: "⬠", beam: "▬", void: "▦", furn: "🛋", elem: "🔌", opening: "🚪", ruler: "📏", underlay: "🖼", merge: "🔗", movroom: "🧭" },
    modeHint: {
      view: "Тап: точка — редактор, стена — развёртка, комната — свойства.",
      rect: "Тапни угол — впиши размеры, или тапни второй угол.",
      attach: "Тапни стену, к которой пристроить комнату — она встанет вплотную.",
      split: "Разрез: тапни на одной стене комнаты, потом на противоположной — станет две комнаты.",
      furn: "Выбери мебель/технику и тапни по плану — встанет центром в точку тапа.",
      poly: "Ставь точки по контуру. Замкни тапом в первую точку.",
      beam: "Балка/перегородка: тапни начало и конец, потом тяни концы.",
      void: "Вентшахта / мини-комната внутри комнаты: тапни два противоположных угла.",
      elem: "Выбери тип в палитре и тапай по стене (свет, трек, вывод — внутрь комнаты).",
      opening: "Проёмы: выбери дверь/окно/раздвижную/балкон и тапни по стене или перегородке.",
      ruler: "Тапни две точки — расстояние.",
      underlay: "Фото-план: загрузка, масштаб по известной длине, перенос.",
      merge: "Тапни первую комнату, потом соседнюю — объединятся в одну.",
      dim: "Тяни размерную цепочку у стены или подпись h=NN — подвинешь их. Два тапа по плану — свой размер.",
      note: "Тапни место — впиши заметку. Потом можно вытянуть стрелку-выноску к нужной точке.",
      movroom: "Тапни комнату и тяни — поедет целиком: точки, проёмы, щит и балки внутри. Углы липнут к углам соседних комнат.",
      mergeSecond: "Тапни соседнюю комнату (или ту же — отменить).",
      guide: "Магистраль: тапай точки по коридору. Двойной тап — закончить линию (или «✓ Сохранить»). Выйдешь из ⇉ — линия тоже сохранится."
    },
    guideSaved: (n, len) => `Магистраль ⇉${n} сохранена · ${len}. Рисуй следующую — или стройте трассы (🧵).`,
    guideAutoSaved: (len) => `Магистраль сохранена · ${len}`,
    targetPickHint: "Тапни точку на плане (свет/бра/трек/вывод/24В/розетку) — она станет целью этой клавиши.",
    targetPicked: (name) => `Клавиша → ${name} ✓`,
    targetPickMiss: "Отменено — тап не попал в подходящую точку.",
    room: "Комната", create: "Создать", cancel: "Отмена", close: "Закрыть",
    splitFail: "Разрез не получился: тапни у ДВУХ противоположных стен одной комнаты.",
    splitBlocked: "Разрез проходит через точку, проём или ленту — сдвинь их или режь в другом месте.",
    name: "Название", width: "Ширина, см", depth: "Глубина, см", ceil: "Потолок, см",
    wet: "Влажная зона (санузел/кухня)", dup: "⧉ Копия", mirror: "⇋ Зеркало", del: "✕ Удалить",
    unfoldBtn: "Развёртка",
    pickRoomHint: "Выбери комнату — откроется развёртка её первой стены во весь экран.",
    pickRoomEmpty: "Сначала нарисуй комнату.",
    confirmDelRoom: "Удалить комнату?",
    mergeTapRoom: "Тапни по комнате.",
    mergeFail: "Эти комнаты не соприкасаются одной общей границей — объединить нельзя.",
    mergeBlocked: "На общей стене есть точки/проёмы — перенеси или удали их и повтори.",
    mergeCancelled: "Объединение отменено.",
    mergeDone: "Комнаты объединены.",
    mvTitle: "🧭 Перенос комнаты",
    mvHint: "Тяни комнату пальцем — она едет целиком (стены, точки на них, проёмы, свободные точки/щиты/балки внутри). Углы прилипают к углам соседних комнат, чтобы стены не расходились. Стрелки — по шагу сетки.",
    mvTapRoom: "Тапни по комнате, которую нужно перенести.",
    mvDone: "✓ Готово",
    mvMoved: (dx, dy) => `Перенесена на ${dx > 0 ? "+" : ""}${Math.round(dx)} / ${dy > 0 ? "+" : ""}${Math.round(dy)} см`,
    mergeAskTitle: "Как объединить?",
    mergeAskHint: "«Полностью» — общая стена исчезает совсем. «Перегородка» — останется сплошная стена (как обычная перегородка). «Перемычка» — останется только балка сверху, низ свободен (проём/арка). Оставленное можно потом подвинуть/сменить материал/удалить, как любую балку.",
    mergeFullBtn: "Полностью",
    mergeBeamBtn: "Перегородка",
    mergeLintelBtn: "Перемычка",
    routeTitle: "Трасса",
    routeManual: "· правлено вручную",
    routeModePoint: "✏️ Ломать",
    routeModeSegment: "↔ Двигать",
    routeHintPoint: "Тяни точку излома, чтобы подвинуть путь. Тяни середину прямого участка — добавит новый излом. Концы (у точки/щита/распайки) не двигаются.",
    routeHintSeg: "Тяни любую точку прямого участка — двигается ВЕСЬ отрезок целиком, от угла до угла. Концы (у точки/щита/распайки) не двигаются.",
    routeFlip: "🔄 Развернуть",
    routeFlipNone: "Рядом нет прямого угла — разворачивать нечего.",
    routeAuto: "↺ Авто",
    routeCalc: "🧮 Пересчитать",
    sheetFs: "Во весь экран",
    upl: { load: "📷 Загрузить фото плана", calib: "📏 Калибровка масштаба", move: "✋ Перенос",
           moveOn: "✋ Перенос: тяни подложку", del: "✕ Убрать подложку", opacity: "Прозрачность",
           calibHint: "Тапни 2 точки на подложке с известным расстоянием.",
           calibDist: "Реальное расстояние, см", apply: "Применить" },
    layersTitle: "Слои", legendTitle: "Условные обозначения", legendEmpty: "Пока пусто — добавь точки на план.",
    tooSmall: "Комната слишком маленькая (мин. 30 см).",
    polyNeed: "Нужно минимум 3 точки.",
    polySelf: "Контур пересекает сам себя — так комнату не замкнуть. Убери лишние точки (↩) и обведи заново.",
    lockedTool: "🔒 Просмотр: этот инструмент меняет план. Сними замок 🔒 в шапке, чтобы рисовать.",
    lockedEdit: "🔒 Просмотр: изменения выключены. Сними замок 🔒 в шапке, чтобы править.",
    dragCancelled: "Жест прервала система (звонок, жест «назад») — перенос отменён, всё на прежнем месте.",
    sheetGone: "Этого объекта больше нет (отменено ↶) — карточка закрыта.",
    thickProj: "Толщина стен по умолчанию — для всего проекта, см",
    thickProjHint: "Меняет все стены проекта, у которых не задана своя толщина. Толщину одной стены — в её развёртке (📐).",
    qbEdit: "✎ Быстрый доступ", qbClose: "✕",
    qbEditHint: "Отметь инструменты, которые всегда должны быть под рукой на плавающей панели снизу. Первые места панель дополнительно подстраивает сама — под последние использованные инструменты.",
    qbReset: "↺ Сбросить",
    // компактная карточка комнаты (аудит Астры, п. 16-17): главное — сразу, остальное — в «Ещё»
    ctxMove: "Перенести",
    roomCardHint: "Стены и углы тяни прямо на плане.",
    wallsLbl: "Стены:",
    applyLbl: "✓ Применить", closeLbl: "✕ Закрыть", doneLbl: "✓ Готово",
    moreRoom: "Ещё: потолок, влажная зона, длины стен, копия, удаление"
  };
  const CFG = { cornerSnapCm: 20, closePolyPx: 22, minRoomCm: 30, dupShiftCm: 40, hitWallPx: 18 };

  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const $ = (sel, r) => (r || document).querySelector(sel);
  // тактильный отклик на значимый снап (угол/ось) и замыкание контура — молча
  // не срабатывает, если Vibration API недоступен (iOS Safari и т.п.)
  const vibrate = (pattern) => { try { navigator.vibrate && navigator.vibrate(pattern); } catch (e) {} };
  const core = () => EP.Plan.Core;
  const G = () => EP.Plan.Geometry;

  const R = {
    canvas: null, active: false,
    mode: "view", draft: { points: [] }, pendingRect: null, pendingPoly: null,
    selectedRoomId: null, ruler: { a: null, b: null }, beamDraft: { a: null, b: null }, voidDraft: { a: null, b: null },
    umove: false, calib: { on: false, a: null, b: null }, mergeFirst: null, mergePending: null,
    soloCircuit: null, // работа по линиям: id единственной показанной ярко линии QF (view-состояние, не в модели)
    routeDragMode: "point", // "point"|"segment" — явный переключатель режима тяги трассы (кнопки в sheetRoute), см. enableRouteDrag
    guideDraft: { points: [] }, // черновик рисуемой магистрали трасс (режим ⇉)
    targetPick: null, // одноразовый выбор цели клавиши выключателя тапом: {elId, ki} (armTargetPick)
    relayPick: null, // ручное место реле: {elId, projectId, floorId}
    moreOpen: {} // раскрыт ли блок «Ещё» в карточках (data-pr-more="room" и т.п.) — помним, пока открыт проект
  };

  // ---------- плавающая quickbar: быстрый доступ (просьба пользователя — редактируемая
  // панель, 2 левых места динамические — под последние использованные инструменты,
  // запоминаются между сессиями) ----------
  // Тот же набор, что и «режимы» в верхнем тулбаре (см. T.modes) — здесь его пилотный
  // список для панели быстрого доступа (что можно закрепить/что попадает в MRU).
  const QB_TOOLS = { view: "☝", rect: "▭", poly: "⬠", attach: "⊞", split: "✂", beam: "▬", void: "▦", furn: "🛋", merge: "🔗", movroom: "🧭", note: "📝", dim: "⟷", elem: "🔌", opening: "🚪", wall: "📐", ruler: "📏", underlay: "🖼", guide: "⇉" };
  const QB_LABELS = {
    view: "Просмотр", rect: "Прямоугольная комната", poly: "Комната по точкам",
    attach: "Пристроить к стене", split: "Разрезать комнату", beam: "Балка/перемычка",
    void: "Вентшахта/мини-комната", merge: "Объединить комнаты", movroom: "Перенести комнату", note: "Заметка", dim: "Свой размер", elem: "Точки", opening: "Проёмы",
    wall: "Развёртка стены", ruler: "Рулетка", underlay: "Подложка-фото",
    guide: "Магистраль трасс"
  };
  const QB_LS_KEY = "ep_plan_quickbar_v1";
  // localStorage — view-состояние устройства, не часть проекта (как и soloCircuit
  // выше, но переживает перезагрузку страницы, поэтому свой ключ, а не R.*)
  function qbLoad() {
    try {
      const v = JSON.parse(localStorage.getItem(QB_LS_KEY) || "null");
      if (v && typeof v === "object") {
        return {
          mru: Array.isArray(v.mru) ? v.mru.filter((m) => QB_TOOLS[m]).slice(0, 2) : [],
          pinned: Array.isArray(v.pinned) ? v.pinned.filter((m) => QB_TOOLS[m]) : ["view"]
        };
      }
    } catch (e) {}
    return { mru: [], pinned: ["view"] }; // по умолчанию — как раньше: закреплён «Просмотр»
  }
  const QB = qbLoad();
  function qbSave() { try { localStorage.setItem(QB_LS_KEY, JSON.stringify(QB)); } catch (e) {} }
  // запоминаем инструмент как «последний использованный» — левые 2 места панели.
  // "view" НЕ трогает MRU: это не инструмент, а нейтральное состояние — attach()
  // при КАЖДОМ монтировании канваса безусловно зовёт setMode("view") (см. attach()
  // ниже), и если бы это тоже попадало в MRU, каждое открытие проекта тихо съедало
  // бы одно из двух «запомненных» мест ДО того, как пользователь вообще что-то
  // сделал. «Просмотр» и так всегда доступен — закреплён по умолчанию в pinned.
  function qbTrack(mode) {
    if (QB_TOOLS[mode] && mode !== "view") {
      QB.mru = [mode].concat(QB.mru.filter((m) => m !== mode)).slice(0, 2);
      qbSave();
    }
    // renderQuickbar() — ВСЕГДА, даже для "view" (в MRU он не попадает, см. выше):
    // (1) первый setMode("view") из attach() — единственный гарантированный вызов
    // при открытии проекта; раньше early-return оставлял #ep-plan-quickbar ПУСТЫМ
    // контейнером до первого выбора инструмента — свернул панель (︿) сразу после
    // открытия → плавающая панель без единой кнопки (пойман полным визуальным
    // тестом); (2) возврат в "view" теперь тоже перерисовывает — иначе подсветка
    // .on последнего инструмента залипала на кнопке quickbar.
    renderQuickbar();
  }
  function renderQuickbar() {
    const qb = $("#ep-plan-quickbar"); if (!qb) return;
    const c = core();
    const dyn = QB.mru;
    const pinned = QB.pinned.filter((m) => dyn.indexOf(m) === -1);
    const toolBtn = (id) => `<button type="button" class="ep-plan-qbtn ep-clickable${R.mode === id ? " on" : ""}" data-plan-mode="${id}" aria-pressed="${R.mode === id ? "true" : "false"}" aria-label="${esc(QB_LABELS[id] || id)}">${QB_TOOLS[id]}</button>`;
    qb.innerHTML = `
      <div class="ep-plan-qb-top">
        <button type="button" class="ep-plan-qb-mini ep-clickable" data-plan-undo aria-label="Отменить" title="Назад по изменениям" ${c.canUndo() ? "" : "disabled"}>《</button>
        <button type="button" class="ep-plan-qb-mini ep-clickable" data-plan-redo aria-label="Вернуть" title="Вперёд по изменениям" ${c.canRedo() ? "" : "disabled"}>》</button>
        <button type="button" class="ep-plan-qb-mini ep-clickable" data-qb-edit aria-label="${T.qbEdit}" title="${T.qbEdit}">✎</button>
      </div>
      <div class="ep-plan-qb-main">
        ${dyn.map(toolBtn).join("")}${pinned.map(toolBtn).join("")}
        <button type="button" class="ep-plan-qbtn ep-clickable" data-plan-fit aria-label="Показать всё">⛶</button>
      </div>`;
  }
  // Видимость плавающей quickbar: раньше показывалась ЛИБО в режиме рисования,
  // ЛИБО когда свёрнута панель инструментов (двойной триггер). Пользователь
  // явно попросил сузить до ОДНОГО триггера — видна РОВНО тогда, когда нажата
  // кнопка ︿ (панель инструментов свёрнута), и скрыта всегда, когда панель
  // развёрнута, ДАЖЕ в активном режиме рисования (раньше в этом случае
  // оставалась видна). EP.Plan.Mount может быть ещё не готов при первом вызове
  // (порядок загрузки модулей) — тогда просто не учитываем её состояние,
  // а не падаем (панель развёрнута по умолчанию => quickbar скрыта).
  function syncQuickbarVisibility() {
    const qb = document.querySelector("#ep-plan-quickbar");
    if (!qb) return;
    const ctrlsExpanded = !EP.Plan.Mount || !EP.Plan.Mount.ctrlsOn || EP.Plan.Mount.ctrlsOn();
    qb.hidden = ctrlsExpanded;
  }
  // шторка редактирования: какие инструменты держать закреплёнными на панели (кроме
  // двух динамических мест — теми панель распоряжается сама, см. qbTrack)
  function sheetQuickbar() {
    const chip = (id) => `<button type="button" class="ep-plan-chip ep-clickable ${QB.pinned.indexOf(id) !== -1 ? "on" : ""}" data-qb-pin="${id}">${QB_TOOLS[id]} ${esc(QB_LABELS[id])}</button>`;
    openSheet(`<div class="ep-plan-srow"><b>${T.qbEdit}</b><span class="ep-plan-flex"></span><button type="button" class="ep-plan-mini ep-clickable" data-qb-close>${T.qbClose}</button></div>
      <div class="ep-plan-modehint">${T.qbEditHint}</div>
      <div class="ep-plan-srow ep-plan-qbchips">${Object.keys(QB_TOOLS).map(chip).join("")}</div>
      <div class="ep-plan-srow ep-plan-sbtns"><button type="button" class="ep-plan-tbtn ep-plan-danger ep-clickable" data-qb-reset>${T.qbReset}</button></div>`);
  }

  // ---------- сцена ----------
  // режим монтажника — вид УСТРОЙСТВА (как 📄 бумага), не проекта: в модель не пишется
  const MONTAGE_KEY = "ep_plan_montage_v1";
  R.montage = (() => { try { return localStorage.getItem(MONTAGE_KEY) === "1"; } catch (e) { return false; } })();
  function setMontage(on) {
    R.montage = !!on;
    try { localStorage.setItem(MONTAGE_KEY, R.montage ? "1" : "0"); } catch (e) {}
    renderScene();
  }
  /* Окно отсечения невидимого (см. ui.cull в plan-render.js): видимая область + CULL_PAD
     экрана с каждой стороны. Перерисовка с новым окном нужна, только когда нарисованная
     область холста (вид + запас картинки) выходит за прежнее окно — то есть примерно раз на
     экран пройденного пути, а не на каждую фиксацию вида. */
  const CULL_PAD = 1.5;
  function cullWindow() {
    if (!R.canvas || !R.canvas.getView) return null;
    const v = R.canvas.getView();
    if (!(v.w > 0 && v.h > 0)) return null;
    const w = { x0: v.x - v.w * CULL_PAD, y0: v.y - v.h * CULL_PAD, x1: v.x + v.w * (1 + CULL_PAD), y1: v.y + v.h * (1 + CULL_PAD) };
    R.cullWin = w;
    return w;
  }
  // нарисованная область холста (вид + запас картинки) всё ещё внутри окна отсечения?
  function cullCovers(v) {
    const w = R.cullWin;
    if (!w) return true;
    const k = R.canvas.cmPerPx(), o = R.canvas.overscan ? R.canvas.overscan() : { x: 0, y: 0 };
    return v.x - o.x * k >= w.x0 && v.y - o.y * k >= w.y0 && v.x + v.w + o.x * k <= w.x1 && v.y + v.h + o.y * k <= w.y1;
  }
  function ui() { return { cull: cullWindow(), montage: !!R.montage, selectedRoomId: R.selectedRoomId, moveRoom: R.mode === "movroom", draft: R.draft, ruler: R.ruler, beamDraft: R.beamDraft, voidDraft: R.voidDraft, soloCircuit: R.soloCircuit, guideDraft: R.guideDraft, guideMode: R.mode === "guide", selectedDimId: R.selectedDimId }; }
  // Видно ли объект на плане прямо сейчас — ТО ЖЕ правило, что у рисования (EP.Plan.Render.shown):
  // выключенный слой, скрытая линия, режим монтажника. Хит-тесты всех модулей спрашивают
  // здесь — по невидимому объекту тап не попадает (аудит Астры, п. 12).
  function shownOnPlan(kind, obj) {
    const RD = EP.Plan.Render, p = core().project;
    if (!RD || !RD.shown || !p) return true;
    return RD.shown(kind, p, obj || null, { soloCircuit: R.soloCircuit || null, montage: !!R.montage });
  }
  // подписи размеров и высот не скрыты LOD отдаления — тот же порог, что у рендера
  const lodDimsAt = (k) => k <= ((EP.Plan.Render && EP.Plan.Render.CFG && EP.Plan.Render.CFG.lodDimK) || 3);
  // solo линии QF (изоляция на плане): тап по линии в шторке 🧵 Трассы — только она ярко,
  // остальные приглушены. Повторный тап по той же линии — снять solo. Не персистится.
  function setSoloCircuit(id) { R.soloCircuit = (R.soloCircuit === id) ? null : (id || null); renderScene(); }
  function clearSolo() { if (R.soloCircuit) { R.soloCircuit = null; renderScene(); } }
  function renderScene() {
    if (!R.canvas || !EP.Plan.Render) return;
    if (R.deferDepth > 0) { renderSceneSoon(); return; } // см. deferRender
    // во время «подъёма» (жёсткая тяга — см. liftNodes) сцену не трогаем: объект нарисован
    // копией поверх холста, и перерисовка оригинала дала бы двойное изображение. Сцену после
    // снятия подъёма рисует обработчик отпускания — один раз, уже после записи (dropLiftNodes).
    if (EP.Plan.Render.isLifted && EP.Plan.Render.isLifted(R.canvas)) return;
    // рисуем сейчас — отложенная перерисовка того же кадра больше не нужна (иначе после тяги
    // стены, когда последний шаг пальца и отпускание пришли в одном кадре, план рисовался дважды)
    cancelSceneSoon();
    // трассу точки, вооружённую из её редактора, могли пересобрать (автоперестройка, фоновый
    // вычислитель — у новой версии другой id): выбранной остаётся трасса ЭТОЙ точки
    if (R.editorRoute) resolveEditorRoute();
    // живой слой нежёсткой тяги (liveBegin): рисуем только область тяги в слой поверх
    // холста, основную сцену не трогаем до отпускания
    if (EP.Plan.Render.isLive && EP.Plan.Render.isLive(R.canvas)) { EP.Plan.Render.liveDraw(R.canvas, G().floorScoped(core().project), ui()); return; }
    EP.Plan.Render.draw(R.canvas, G().floorScoped(core().project), ui());
    // текст подсказки — только если поменялся: запись даже того же текста заменяет узел
    // и заставляет браузер заново раскладывать и перерисовывать шапку на каждом рендере
    const hint = $("#ep-plan-modehint"), ht = T.modeHint[R.mode] || "";
    if (hint && hint.textContent !== ht) hint.textContent = ht;
  }
  // «Подъём» объекта на время тяги — общий для всех жёстких переносов (комната, пустота,
  // заметка, мебель): каждый кадр двигается только CSS-transform копии, без перерисовки
  // сцены (подробности — liftForDrag в plan-render.js). false — подъём не удался (узлов не
  // нашлось), тогда тяга работает по-старому, перерисовкой через rAF.
  function liftNodes(selectors) { flushSceneSoon(); return !!(R.canvas && EP.Plan.Render && EP.Plan.Render.liftForDrag && EP.Plan.Render.liftForDrag(R.canvas, selectors)); }
  function moveLiftBy(dx, dy) { return !!(R.canvas && EP.Plan.Render && EP.Plan.Render.moveLift && EP.Plan.Render.moveLift(R.canvas, dx, dy)); }
  /* Снять «подъём» БЕЗ перерисовки (аудит Астры, п. 20). Каждый обработчик отпускания (комната,
     шахта, заметка, мебель) сразу после этого пишет проект и рисует сцену сам — а раньше
     dropLiftNodes рисовал её ещё раз ДО записи: на большом проекте две полные перерисовки
     подряд в одной задаче отпускания (замер, CPU ×4, 28 комнат: 25 + 30 мс), у мебели — три.
     Между снятием подъёма и перерисовкой браузер не рисует кадр (всё в одной задаче), так что
     оригиналы со старыми координатами на экране не мелькают. */
  function dropLiftNodes() {
    if (R.canvas && EP.Plan.Render && EP.Plan.Render.isLifted && EP.Plan.Render.isLifted(R.canvas)) EP.Plan.Render.dropLift(R.canvas);
  }
  /* «Живой слой» на время НЕжёсткой тяги (стена/угол комнаты, проём, конец перегородки,
     излом трассы, вынос размера): на старте — liveBegin(область), дальше обычный
     renderSceneSoon() рисует только эту область в отдельный слой (см. liveBegin в
     plan-render.js). Снимается сам перед "end" обработчика (canvas.onDragDone в attach) —
     обработчик отпускания пишет проект и рисует уже основную сцену. */
  function liveBegin(scope) { flushSceneSoon(); return !!(R.canvas && EP.Plan.Render && EP.Plan.Render.liveBegin && EP.Plan.Render.liveBegin(R.canvas, scope)); }
  function liveAdd(scope) { return !!(R.canvas && EP.Plan.Render && EP.Plan.Render.liveAdd && EP.Plan.Render.liveAdd(R.canvas, scope)); }
  function liveEnd() { return !!(R.canvas && EP.Plan.Render && EP.Plan.Render.liveEnd && EP.Plan.Render.liveEnd(R.canvas)); }
  // область «всё, что нарисовано от стены»: комната-хозяйка (стены, цепочка, проёмы) и
  // соседи, на чьи стены проецируются её проёмы (общая стена двух комнат записана за обе)
  function wallScope(wallId) {
    const p = core().project, w = wallId && G().wallById(p, wallId);
    const sc = { walls: [], chains: [], ops: [] };
    if (!w) return sc;
    const own = String(wallId).slice(0, 5) === "beam:" ? String(wallId) : String(wallId).split(":")[0];
    sc.ops.push(own);
    if (own.slice(0, 5) === "beam:") sc.beams = true; else { sc.walls.push(own); sc.chains.push(own); }
    const tol = Math.max(10, (p.settings.wallThickness || 10)) * 4 + 10;
    const x0 = Math.min(w.a.x, w.b.x) - tol, x1 = Math.max(w.a.x, w.b.x) + tol, y0 = Math.min(w.a.y, w.b.y) - tol, y1 = Math.max(w.a.y, w.b.y) + tol;
    (G().floorScoped(p).rooms || []).forEach((r) => {
      if (r.id === own || !(r.points || []).length) return;
      const bb = G().bbox(r.points);
      if (bb.x <= x1 && bb.x + bb.w >= x0 && bb.y <= y1 && bb.y + bb.h >= y0) { sc.walls.push(r.id); sc.chains.push(r.id); }
    });
    return sc;
  }
  function renderScaled() {
    if (!R.canvas || !EP.Plan.Render) return;
    if (EP.Plan.Render.isLifted && EP.Plan.Render.isLifted(R.canvas)) return;
    if (EP.Plan.Render.isLive && EP.Plan.Render.isLive(R.canvas)) { EP.Plan.Render.liveDraw(R.canvas, G().floorScoped(core().project), ui()); return; }
    EP.Plan.Render.drawScaled(R.canvas, G().floorScoped(core().project), ui());
  }
  // перерисовка не чаще кадра — тяга пальцем остаётся плавной
  let sceneRaf = 0;
  function renderSceneSoon() {
    if (sceneRaf) return;
    sceneRaf = (window.requestAnimationFrame || ((f) => setTimeout(f, 16)))(() => { sceneRaf = 0; renderScene(); });
  }
  function cancelSceneSoon() {
    if (!sceneRaf) return;
    try { (window.requestAnimationFrame && window.cancelAnimationFrame ? window.cancelAnimationFrame : clearTimeout)(sceneRaf); } catch (e) {}
    sceneRaf = 0;
  }
  /* ПЕРЕРИСОВКА В БЛИЖАЙШЕМ КАДРЕ вместо «прямо сейчас» (аудит Астры, п. 20) — для обработчиков,
     после которых браузер всё равно ничего не покажет до следующего кадра: отпускание пальца
     после тяги, тап по плану, приход трасс из фонового расчёта. Раньше в одной задаче шли и
     запись проекта, и карточка, и полная перерисовка — на большом плане при слабом процессоре
     это одна задача на 55-90 мс, и касание в это время ждало. Теперь обработчик только меняет
     данные и карточку, а план рисуется в кадре (requestAnimationFrame срабатывает ДО покраски
     этого кадра, поэтому промежуточного состояния на экране не бывает). Несколько запросов в
     одном обработчике сливаются в одну перерисовку. */
  function deferRender(fn) {
    R.deferDepth = (R.deferDepth || 0) + 1;
    try { return fn(); } finally { R.deferDepth--; }
  }
  // отложенная перерисовка ещё не прошла, а нужен АКТУАЛЬНЫЙ холст (подъём и живой слой берут
  // готовые узлы сцены) — рисуем сейчас
  function flushSceneSoon() {
    if (!sceneRaf) return;
    cancelSceneSoon();
    const d = R.deferDepth || 0;
    R.deferDepth = 0;
    try { renderScene(); } finally { R.deferDepth = d; }
  }
  // Перерисовка сцены при ИЗМЕНЕНИИ ВИДА (пан/зум) — вызывается из canvas.onViewChanged
  // на КАЖДЫЙ pointermove. КРИТИЧНО для слабых телефонов (репорт: Redmi Note 8 Pro,
  // «фризы при перемещении плана»): drawScaled зависит ТОЛЬКО от cmPerPx (масштаб),
  // а НЕ от позиции пана — при чистом пане (сдвиг viewBox без смены масштаба) вывод
  // drawScaled ПОБАЙТОВО тот же, viewBox сам визуально двигает содержимое. Значит
  // ре-рендер на пан — чистая трата (полный обход элементов/трасс/подписей каждый
  // кадр). Раньше onViewChanged звал renderScaled() СИНХРОННО на каждый кадр пана —
  // отсюда фризы и графический тиринг на слабом GPU. Теперь: пан (cmPerPx не менялся)
  // пропускаем целиком; зум/ресайз контейнера (cmPerPx изменился) — через rAF, не чаще
  // кадра. lastScaledK не мешает контент-перерисовкам (renderScene/renderScaled их зовут
  // напрямую) — он гейтит ТОЛЬКО повторный ре-скейл от движения вида.
  let scaledRaf = 0, lastScaledK = null;
  function onViewChanged() {
    const k = R.canvas ? R.canvas.cmPerPx() : null;
    // пан — масштаб тот же: перерисовка не нужна, если нарисованное покрывает новый вид
    if (k !== null && lastScaledK !== null && Math.abs(k - lastScaledK) < 1e-6 && cullCovers(R.canvas.getView())) return;
    lastScaledK = k;
    if (scaledRaf) return;
    scaledRaf = (window.requestAnimationFrame || ((f) => setTimeout(f, 16)))(() => { scaledRaf = 0; renderScaled(); });
  }

  // ---------- режимы ----------
  // Выбранный инструмент виден в ряду (аудит Астры, п. 17): ряд на телефоне листается вбок, и
  // режим, включённый с быстрой панели или из карточки («🧭 Перенести»), мог оказаться за краем —
  // подсветка была, но её не видно. Подкручиваем ряд ровно настолько, чтобы кнопка вошла.
  function revealModeBtn(mode) {
    const row = document.querySelector && document.querySelector(".ep-plan-modes");
    if (!row || !(row.scrollWidth > row.clientWidth + 1)) return;
    const b = row.querySelector('[data-plan-mode="' + mode + '"]');
    if (!b || b.hidden) return;
    const rr = row.getBoundingClientRect(), br = b.getBoundingClientRect(), m = 28;
    if (br.left < rr.left + m) row.scrollLeft -= (rr.left + m) - br.left;
    else if (br.right > rr.right - m) row.scrollLeft += br.right - (rr.right - m);
  }
  // Замок 🔒 «только просмотр» (EP.Plan.Core.setLocked): тапать и смотреть можно, менять — нет.
  // Само «нельзя» держит ядро (любая правка откатывается в persist); здесь — чтобы случайное
  // касание вообще не начинало правку: инструменты рисования не включаются, тяга = панорама,
  // поля карточек только для чтения, ластик и меню копировать/удалить не работают.
  const isLocked = () => { const c = core(); return !!(c && c.locked && c.locked()); };
  const LOCK_MODES = new Set(["view", "ruler"]); // не меняют проект
  function lockForm(node) {
    if (!node || !isLocked()) return;
    node.querySelectorAll("input, textarea, select").forEach((n) => {
      if (n.closest("[data-lock-ok]")) return;
      const tp = (n.getAttribute("type") || "").toLowerCase();
      if (tp === "range" || tp === "button" || tp === "hidden") return;
      if (n.tagName === "SELECT" || tp === "checkbox" || tp === "radio") n.disabled = true;
      else n.readOnly = true;
      n.classList.add("is-locked");
    });
  }
  function setMode(mode) {
    if (isLocked() && !LOCK_MODES.has(mode)) { if (mode) flash(T.lockedTool); mode = "view"; }
    // Черновик магистрали НЕ теряется при выходе из ⇉ (просьба «легче сохранять магистраль»):
    // смена инструмента, ✕ шторки, Android-«назад», повторный тап по ⇉ — линия из 2+ точек
    // сохраняется. Раньше её молча стирал сброс ниже, а сохранить можно было только точным
    // повторным тапом в последнюю точку или кнопкой в свёрнутой шторке.
    if (R.mode === "guide" && R.guideDraft && R.guideDraft.points.length >= 2) {
      const gd = saveGuideDraft();
      if (gd) flash(T.guideAutoSaved(G().fmtLen(G().polylineLen(gd.points))));
    }
    R.mode = mode;
    R.draft = { points: [] }; R.pendingRect = null; R.pendingPoly = null; R.rectAnchor = null; R.attach = null; R.split = null; R.noteId = null; R.dimDraft = null;
    R.ruler = { a: null, b: null }; R.beamDraft = { a: null, b: null }; R.voidDraft = { a: null, b: null };
    R.guideDraft = { points: [] };
    R.relayPick = null;
    R.targetPick = null; // смена режима отменяет одноразовый выбор цели клавиши
    R.calib = { on: false, a: null, b: null };
    R.selectedBeam = null; R.selectedVoid = null; R.selectedRoute = null; R.selectedRouteTap = null; R.editorRoute = null; R.routeBackEl = null; R.mergeFirst = null; R.mergePending = null;
    setMove(false);
    // активный инструмент: класс (цвет + полоска) и aria-pressed — состояние не только цветом (п. 14)
    document.querySelectorAll("[data-plan-mode]").forEach((b) => {
      const on = b.getAttribute("data-plan-mode") === mode;
      b.classList.toggle("on", on);
      b.setAttribute("aria-pressed", on ? "true" : "false");
    });
    revealModeBtn(mode);
    qbTrack(mode); // запомнить как «последний использованный» + перерисовать панель быстрого доступа
    syncQuickbarVisibility();
    if (mode === "underlay") sheetUnderlay();
    else if (mode === "furn" && EP.Plan.Furniture) EP.Plan.Furniture.onModeEnter();
    else if (mode === "elem" && EP.Plan.Elements) EP.Plan.Elements.onModeEnter();
    else if (mode === "opening" && EP.Plan.Elements) EP.Plan.Elements.onOpeningModeEnter();
    else if (mode === "dim") {
      // тяга размеров вооружается СРАЗУ на вход в режим (а не только после выбора
      // своего размера) — в ⟷ двигаются и АВТОМАТИЧЕСКИЕ: цепочка стены и подпись
      // высоты. Подсказка — статичная строка режима (T.hints.dim), НЕ тост: тост
      // рисуется в той же шторке и на 1.8с закрывает низ холста, съедая тапы.
      closeSheet();
      enableDimDrag(null);
    }
    else if (mode === "guide") {
      // шторку открываем ТОЛЬКО если уже есть сохранённые магистрали (ради 🗑) —
      // иначе она закрывает низ холста и первый же тап рисования попадает в неё,
      // а не в план (поймано живым тестом); свежее рисование — только подсказка
      // Без магистралей шторка открывается СВЁРНУТОЙ (кнопка ︿ в углу): рисовать не мешает,
      // а «🌳 Предложить по комнатам» и выбор групп в ней под рукой (пакет 7).
      const hasGuides = (G().floorScoped(core().project).guides || []).length > 0;
      sheetGuide();
      if (!hasGuides) collapseSheet();
    }
    else closeSheet();
    renderScene();
  }
  // вооружить одноразовый выбор цели клавиши выключателя тапом по плану (кнопка 🎯 в
  // редакторе точки, plan-elements.js): закрываем шторку, чтобы не мешала целиться, и
  // ждём следующий onTap (перехват в начале onTap) — режим НЕ меняем (обычно view)
  function armRelayPick(elId) {
    if (isLocked()) return;
    R.targetPick = null;
    R.relayPick = { elId, projectId: core().project.id, floorId: core().project.activeFloorId };
    closeSheet();
    toast("Тапни стену или место в комнате для реле. Смена инструмента отменяет перенос.");
  }
  function armTargetPick(elId, ki) {
    R.relayPick = null;
    R.targetPick = { elId, ki: ki || 0 };
    closeSheet();
    toast(T.targetPickHint);
  }
  function setMove(on) {
    R.umove = on;
    if (!R.canvas) return;
    if (on) {
      R.canvas.setDragHandler((dx, dy, phase) => {
        const p = core().project; if (!p || !p.underlay) return;
        // снимок истории — как у всех тяг: перенос подложки отменяется ↶, а оборванный системой
        // жест (pointercancel) откатывается к началу (onDragCancel в attach)
        if (phase === "start") { core().commit(); liveBegin({ underlay: true }); return; }
        if (phase === "move") { p.underlay.x = (p.underlay.x || 0) + dx; p.underlay.y = (p.underlay.y || 0) + dy; renderSceneSoon(); }
        else if (phase === "end") { core().persist("underlay-move"); renderScene(); }
      });
    } else R.canvas.setDragHandler(null);
  }

  // ---------- тапы ----------
  function onTap(w, e) {
    const p = core().project; if (!p) return;
    if (R.relayPick) {
      const pick = R.relayPick; R.relayPick = null;
      if (isLocked() || pick.projectId !== p.id || pick.floorId !== p.activeFloorId) return;
      const relay = p.elements.find((x) => x.id === pick.elId && x.type === "relay");
      if (!relay) return;
      const hit = G().wallAt(p, w, EP.Plan.Elements.CFG.wallSnapPx * R.canvas.cmPerPx());
      if (!hit && !G().roomAt(p, w)) { toast("Выбери стену или место внутри комнаты."); armRelayPick(relay.id); return; }
      core().commit();
      relay.params.position = "manual";
      relay.wallId = hit ? hit.wall.id : null;
      relay.offset = hit ? Math.max(0, Math.min(hit.wall.len, G().snap(hit.offset, p.settings.gridStep))) : 0;
      const pt = G().snapPoint(w, p.settings.gridStep);
      relay.params.x = pt.x; relay.params.y = pt.y;
      core().persist("elem-control"); EP.Plan.Elements.openEditor(relay); return;
    }
    // ластик стилуса (Apple Pencil/Wacom, pointerType="eraser") — удаляет точку
    // под собой в любом режиме, если под ним реально что-то есть; иначе — обычный тап
    if (e && e.pointerType === "eraser" && R.canvas && EP.Plan.Elements && !isLocked()) {
      const k = R.canvas.cmPerPx();
      const hit = EP.Plan.Elements.hitAt(w, EP.Plan.Elements.CFG.hitPx * k);
      if (hit && hit.el) { EP.Plan.Elements.deleteElement(hit.el); return; }
    }
    // одноразовый выбор цели клавиши выключателя тапом (armTargetPick из редактора
    // точки, кнопка 🎯): следующий тап по подходящей точке — назначить и вернуться в
    // редактор; тап мимо/по неподходящему типу — отмена (тоже с возвратом в редактор)
    if (R.targetPick && EP.Plan.Elements) {
      const pick = R.targetPick; R.targetPick = null;
      const c = core();
      const sw = (c.project.elements || []).find((x) => x.id === pick.elId);
      const okT = EP.Plan.Elements.SW_TARGET_TYPES || {};
      const hit = EP.Plan.Elements.hitAt(w, EP.Plan.Elements.CFG.hitPx * R.canvas.cmPerPx());
      const conflict = sw && hit && hit.el && G().zigbeeConflict(p, sw, hit.el);
      if (conflict && (sw.type === "zigbee" || conflict.type === "zigbee")) {
        toast("Этот свет уже назначен другому управляющему устройству. Сначала сними прежнее назначение.");
        EP.Plan.Elements.openEditor(sw); return;
      }
      if (sw && hit && hit.el && hit.el.id !== sw.id && okT[hit.el.type] &&
          (sw.type !== "zigbee" || (G().zigbeeTarget(hit.el) && G().sameFloor(p, sw, hit.el)))) {
        c.commit();
        sw.targetIds = sw.targetIds || [];
        // ДОБАВЛЯЕМ к уже назначенным целям этой клавиши (их может быть несколько —
        // 2 трансформатора / три вывода 24В с одной клавиши), а не заменяем; повторный
        // выбор той же точки ничего не дублирует
        const curT = G().targetIdsOf ? G().targetIdsOf(sw, pick.ki) : [];
        const nextT = curT.indexOf(hit.el.id) >= 0 ? curT : curT.concat([hit.el.id]);
        G().setKeyTargets(sw, pick.ki, nextT);
        // линия цели — автоматически (220В-цель = линия выключателя, «Вывод 24В» — своя
        // 24В-линия): тот же хелпер, что и у чипов выбора цели в редакторе точки
        if (EP.Plan.Elements.syncTargetCircuit) EP.Plan.Elements.syncTargetCircuit(sw, hit.el);
        const hadRoutes = (c.project.routes || []).length > 0;
        c.persist("elem-target");
        toast(T.targetPicked((EP.Plan.Elements.TYPES[hit.el.type] || {}).name || hit.el.type));
        // у цели появилась линия — трасса к ней (если трасс ещё нет совсем; иначе её проложит
        // автоперестройка — см. afterTargetLink)
        if (EP.Plan.Elements.afterTargetLink) EP.Plan.Elements.afterTargetLink(hit.el, hadRoutes);
      } else {
        toast(T.targetPickMiss);
      }
      if (sw) EP.Plan.Elements.openEditor(sw);
      renderScene();
      return;
    }
    const step = p.settings.gridStep || 10;
    // ✂ разрез: два тапа поперёк комнаты
    if (R.mode === "split") {
      const pt = G().snapSmart(p, w, step, CFG.cornerSnapCm);
      const room = G().roomAt(p, { x: pt.x, y: pt.y }) || G().roomAt(p, w);
      if (!R.split || !R.split.a) {
        if (!room) { toast("Тапни внутри комнаты, у стены, где начать разрез."); return; }
        R.split = { roomId: room.id, a: { x: pt.x, y: pt.y }, b: null };
        splitPreview(); sheetSplit(); return;
      }
      R.split.b = { x: pt.x, y: pt.y };
      splitPreview(); sheetSplit(); return;
    }
    // ⟷ свой размер: первый тап — начало, второй — конец; тап по готовому — редактор
    if (R.mode === "dim") {
      const hitD = dimAt(w);
      if (hitD && !R.dimDraft) { R.selectedDimId = hitD.id; renderScene(); sheetDim(hitD); return; }
      // тап по АВТОМАТИЧЕСКОМУ размеру — его карточка (вынос числом/сброс), а не начало
      // нового размера: иначе прицелиться в цепочку было бы нечем
      if (!R.dimDraft) {
        const hitH = hLabelAt(w);
        if (hitH) { sheetHLabel(hitH.id); return; }
        const hitC = chainAt(w);
        if (hitC) { sheetChain(hitC.roomId, hitC.i); return; }
      }
      const pt = G().snapSmart(p, w, step, CFG.cornerSnapCm);
      if (pt.snapped) vibrate(10);
      if (!R.dimDraft) { R.dimDraft = { x: pt.x, y: pt.y }; R.ruler = { a: R.dimDraft, b: null }; renderScaled(); return; }
      const a = R.dimDraft;
      R.dimDraft = null; R.ruler = { a: null, b: null };
      if (G().dist(a, pt) < 10) { renderScene(); return; }   // тап в ту же точку — отмена
      const c = core();
      c.commit();
      const dm = c.model.newDim(a, { x: pt.x, y: pt.y }, p.settings.dimOffset >= 0 ? Math.max(30, p.settings.dimOffset * 6) : 40);
      p.dims.push(dm);
      c.persist("dim-add");
      R.selectedDimId = dm.id;
      renderScene();
      sheetDim(dm);
      return;
    }
    // 📝 заметка: тап по существующей — редактор, тап по пустому — новая
    if (R.mode === "note") {
      const hit = noteAt(w);
      if (hit) { sheetNote(hit); return; }
      const c = core();
      c.commit();
      const nt = c.model.newNote(Math.round(w.x), Math.round(w.y), "");
      p.notes.push(nt);
      c.persist("note-add");
      renderScene();
      sheetNote(nt);
      return;
    }
    // ＋ пристроить комнату: тап по стене выбирает её как базу
    if (R.mode === "attach") {
      const hit = G().wallAt(p, w, CFG.hitWallPx * R.canvas.cmPerPx());
      if (!hit) { toast("Тапни по стене, к которой пристроить комнату."); return; }
      R.attach = { wallId: hit.wall.id, w: Math.round(hit.wall.len), h: 300, flip: false };
      attachPreview(); sheetAttach();
      return;
    }
    if (R.mode === "rect") {
      const pt = G().snapSmart(p, w, step, CFG.cornerSnapCm);
      if (pt.snapped) vibrate(10);
      // Первый тап — сразу предлагаем ВВЕСТИ размеры: второй тап целиться не нужно
      // (он по-прежнему работает, как раньше — кто привык, тот и тапает).
      if (!R.draft.points.length) {
        R.draft.points = [pt]; R.rectAnchor = pt;
        rectPreview(); sheetRectFromPoint();
        return;
      }
      const a = R.draft.points[0];
      const wcm = Math.abs(pt.x - a.x), hcm = Math.abs(pt.y - a.y);
      if (wcm < CFG.minRoomCm || hcm < CFG.minRoomCm) { toast(T.tooSmall); return; }
      R.pendingRect = { x: Math.min(a.x, pt.x), y: Math.min(a.y, pt.y), w: Math.round(wcm), h: Math.round(hcm) };
      R.draft.points = [a, { x: pt.x, y: a.y }, pt, { x: a.x, y: pt.y }, a];
      renderScaled();
      sheetCreateRect();
      return;
    }
    if (R.mode === "poly") {
      const pts = R.draft.points;
      if (pts.length >= 3 && G().dist(w, pts[0]) <= CFG.closePolyPx * R.canvas.cmPerPx()) {
        if (G().polySelfIntersects(pts)) { vibrate([12, 40, 12]); flash(T.polySelf); return; } // не замыкаем — поправь точки
        vibrate([10, 30, 10]); // замкнули контур — отклик заметнее обычного снапа
        R.pendingPoly = pts.slice();
        sheetCreatePoly();
        return;
      }
      // автовыравнивание: линия от предыдущей точки доводится до 90°
      const ortho = G().orthoAdjust(pts[pts.length - 1] || null, w);
      const sp = G().snapSmart(p, ortho, step, CFG.cornerSnapCm);
      if (sp.snapped) vibrate(10);
      pts.push({ x: sp.x, y: sp.y }); // без snapped — эти точки уходят в room.points как есть
      renderScaled();
      sheetPolyDraft(); // длину следующей стены можно набрать цифрами
      return;
    }
    if (R.mode === "ruler") {
      if (!R.ruler.a || R.ruler.b) R.ruler = { a: w, b: null };
      else R.ruler.b = w;
      renderScaled();
      return;
    }
    if (R.mode === "guide") {
      // магистраль трасс: тапы набирают полилинию (автовыравнивание до 90°, как у
      // комнаты по точкам). Завершение — ДВОЙНОЙ тап (onDoubleTap), «✓ Сохранить» в
      // компактной полосе шторки, повторный тап в последнюю точку или просто выход из ⇉.
      // Пока рисуешь, шторка — КОМПАКТНАЯ (заголовок + кнопки, sheetGuide): полная с
      // группами и списком закрывала низ холста и съедала тапы по «коридору».
      // этаж или проект сменился посреди рисования (+ этаж, импорт): прежняя линия — на свой
      // этаж, здесь начинается новая (иначе точки нового этажа дописались бы к чужой линии)
      const d0 = R.guideDraft;
      if (d0.points.length && ((d0.pid && d0.pid !== (p.id || null)) || (d0.fid && d0.fid !== floorIdOf(p)))) {
        saveGuideDraft();
        R.guideDraft = { points: [] };
      }
      const pts = R.guideDraft.points;
      if (pts.length >= 2 && G().dist(w, pts[pts.length - 1]) <= CFG.closePolyPx * R.canvas.cmPerPx()) {
        vibrate([10, 30, 10]);
        finishGuide();
        return;
      }
      const orthoG = G().orthoAdjust(pts[pts.length - 1] || null, w);
      const sp = G().snapSmart(p, orthoG, step, CFG.cornerSnapCm);
      if (sp.snapped) vibrate(10);
      // черновик помнит проект и этаж: сохранить его при выходе из режима можно только туда,
      // где его рисовали (у этажей общие координаты, а открытие другого проекта тоже зовёт setMode)
      if (!pts.length) { R.guideDraft.pid = p.id || null; R.guideDraft.fid = floorIdOf(p); }
      pts.push({ x: sp.x, y: sp.y });
      // первая точка разворачивает компактную полосу (✓ на виду), дальше — без прыжков:
      // свернул её пользователь — так и остаётся свёрнутой
      sheetGuide(pts.length === 1 ? null : { keepCollapsed: true });
      // полоса только что выехала — начало линии не должно оказаться под ней (замер в кадре,
      // по уже отрисованной полосе; если точка и так видна — вид не двигается)
      if (pts.length === 1) ensureVisibleAboveSheet({ x: sp.x, y: sp.y });
      renderScaled();
      return;
    }
    if (R.mode === "beam") {
      const sp = G().snapSmart(p, w, step, CFG.cornerSnapCm);
      if (sp.snapped) vibrate(10);
      const snapped = { x: sp.x, y: sp.y }; // без snapped — уходит в beam.a/b как есть
      if (!R.beamDraft.a) { R.beamDraft = { a: snapped, b: null }; renderScaled(); return; }
      const end = G().orthoAdjust(R.beamDraft.a, snapped); // прямая балка/перегородка под 90°
      const c = core();
      c.commit();
      c.project.beams = c.project.beams || [];
      // балка/перегородка — тем же материалом и толщиной, что и стена
      const beam = c.model.newBeam(R.beamDraft.a, end, "beam", p.settings.wallThickness, p.settings.wallMaterial);
      c.project.beams.push(beam);
      c.persist("beam-add");
      R.beamDraft = { a: null, b: null };
      setMode("view"); sheetBeam(beam); // сразу выделяем — можно тянуть концы
      return;
    }
    if (R.mode === "void") {
      const sp = G().snapSmart(p, w, step, CFG.cornerSnapCm);
      if (sp.snapped) vibrate(10);
      const snapped = { x: sp.x, y: sp.y }; // без snapped — уходит в void.a/b как есть
      if (!R.voidDraft.a) { R.voidDraft = { a: snapped, b: null }; renderScaled(); return; }
      const c = core();
      c.commit();
      c.project.voids = c.project.voids || [];
      const vd = c.model.newVoid(R.voidDraft.a, snapped, "shaft");
      c.project.voids.push(vd);
      c.persist("void-add");
      R.voidDraft = { a: null, b: null };
      setMode("view"); sheetVoid(vd); // сразу выделяем — можно поправить размер/тип
      return;
    }
    if (R.mode === "underlay") {
      if (R.calib.on) {
        if (!R.calib.a) R.calib.a = w;
        else if (!R.calib.b) { R.calib.b = w; sheetUnderlay(); }
        R.ruler = { a: R.calib.a, b: R.calib.b };
        renderScaled();
      }
      return;
    }
    if (R.mode === "elem") { if (EP.Plan.Elements) { EP.Plan.Elements.placeAt(w); renderScene(); } return; }
    if (R.mode === "opening") { if (EP.Plan.Elements) { EP.Plan.Elements.placeOpening(w); renderScene(); } return; }
    if (R.mode === "furn") { if (EP.Plan.Furniture) { EP.Plan.Furniture.placeAt(w); } return; }
    if (R.mode === "merge") { onMergeTap(p, w); return; }
    if (R.mode === "movroom") { onMoveRoomTap(p, w); return; }
    // view: приоритет — элемент/щит > балка > шахта/мини-комната > трасса > стена (развёртка) > комната
    clearBeamSel(); clearVoidSel(); clearRouteSel();
    const k = R.canvas.cmPerPx();
    if (EP.Plan.Elements) {
      const hit = EP.Plan.Elements.hitAt(w, EP.Plan.Elements.CFG.hitPx * k);
      if (hit) {
        R.selectedRoomId = null;
        // режим монтажника: тап по точке — крупная карточка статуса (план / в работе /
        // готово), полный редактор — кнопкой из неё; на объекте нужен статус, а не поля
        if (hit.el && R.montage && EP.Plan.Elements.openStatusCard) EP.Plan.Elements.openStatusCard(hit.el);
        else if (hit.el) EP.Plan.Elements.openEditor(hit.el);
        else if (hit.panel) EP.Plan.Elements.openPanelEditor(hit.panel);
        else if (hit.opening) EP.Plan.Elements.openOpeningEditor(hit.opening);
        return;
      }
      EP.Plan.Elements.deselect();
    }
    // балка/перемычка
    const beam = beamAt(p, w, CFG.hitWallPx * k);
    if (beam) { R.selectedRoomId = null; sheetBeam(beam); renderScene(); return; }
    // вентшахта / мини-комната
    const vhit = voidAt(p, w);
    if (vhit) { R.selectedRoomId = null; sheetVoid(vhit); renderScene(); return; }
    // мебель / бытовая техника
    if (EP.Plan.Furniture) {
      const ahit = EP.Plan.Furniture.hitAt(w);
      if (ahit) { R.selectedRoomId = null; EP.Plan.Furniture.openEditor(ahit); return; }
    }
    // трасса (ручное редактирование)
    const rHit = routeAt(p, w, CFG.hitWallPx * k);
    if (rHit) { R.selectedRoomId = null; sheetRoute(rHit.route, rHit.pt); renderScene(); return; }
    const wallHit = G().wallAt(p, w, CFG.hitWallPx * k);
    if (wallHit && EP.Plan.Unfold) {
      R.selectedRoomId = null;
      // мини-превью — во весь экран разворачивается ТОЛЬКО через кнопку 📐 (список
      // комнат, sheetPickRoomForUnfold), кнопку «📐 Развёртка» в шторке комнаты,
      // или кнопкой ⤢ внутри самой развёртки
      EP.Plan.Unfold.open(wallHit.wall.id, false);
      renderScene();
      return;
    }
    const room = G().roomAt(p, w);
    R.selectedRoomId = room ? room.id : null;
    if (room) sheetRoom(room);
    else { closeSheet(); if (R.canvas) R.canvas.setDragHandler(null); }
    renderScene();
  }

  // Двойной тап по ЦИФРЕ размера (подпись высоты h=NNN под точкой ИЛИ звено размерной
  // цепочки вдоль стены) → сразу открыть редактор ЭТОЙ точки, где меняются «Отступ от
  // угла» и «Высота» (пользователь: «хотел двойной там по размеру, и редактировать»).
  // Возвращает true, если попал по цифре — тогда plan-canvas НЕ делает зум. Работает
  // только в режиме view (в режимах рисования двойной тап не переосмысливается).
  // Позиция подписи высоты h=NNN под маркером — ПРИБЛИЖЕНИЕ рендера (plan-render.js:
  // cy + below + 7*k) плюс собственный сдвиг подписи elem.hOff (см). Общая точка для
  // хит-теста двойного тапа и для тяги подписи — чтобы зона тапа шла за видимой цифрой.
  function hLabelPos(p, e, k) {
    const dp = G().elemDrawPoint(p, e); if (!dp) return null;
    const ho = e.hOff || { x: 0, y: 0 };
    return { x: dp.x + (ho.x || 0), y: dp.y + (e.type === "block" ? 22 : 20) * k + (ho.y || 0) };
  }
  // Обход ВСЕХ звеньев размерных цепочек этажа с уже посчитанной позицией цифры.
  // Вынос берётся G.wallDimOffOf (переопределение на стену), как и в рендере — один
  // источник числа на рендер, хит-тест двойного тапа и тягу.
  // Позиция — ЦЕНТР ВИДИМОЙ ЦИФРЫ: вынос цепочки + её ряд «лесенки» (короткие звенья
  // рендер уводит во второй ряд, EP.Plan.Render.chainRows) — та же раскладка, тот же
  // масштаб ведра, что у рендера, иначе тап по цифре второго ряда попадал бы мимо.
  function eachChainSeg(p, k, fn) {
    const RD = EP.Plan.Render || {};
    const kFit = RD.kBucketHi && RD.kBucketOf ? RD.kBucketHi(RD.kBucketOf(k)) : k;
    (p.rooms || []).forEach((room) => {
      if ((room.points || []).length < 3) return;
      const c0 = G().centroid(room.points);
      G().walls(room).forEach((wl) => {
        const chain = G().wallChainStations(p, wl);
        if (!chain) return;
        let nx = -(wl.b.y - wl.a.y), ny = wl.b.x - wl.a.x;
        const nl = Math.hypot(nx, ny) || 1; nx /= nl; ny /= nl;
        if ((wl.mx - c0.x) * nx + (wl.my - c0.y) * ny < 0) { nx = -nx; ny = -ny; }
        const off2 = G().wallDimOffOf(p, wl);
        const rows = RD.chainRows ? RD.chainRows(chain.segs, kFit) : null;
        chain.segs.forEach((sg, si) => {
          const pm = G().pointAtOffset(wl, sg.midOff);
          const lo = off2 + (RD.chainLabelOff ? RD.chainLabelOff(rows ? rows[si] : 0) : 6) * k;
          fn(sg, { x: pm.x + nx * lo, y: pm.y + ny * lo }, wl, { x: nx, y: ny }, room);
        });
      });
    });
  }
  function onDoubleTap(w) {
    // ⇉ магистраль: двойной тап — закончить линию (первый тап уже поставил точку). В режиме
    // рисования магистрали двойной тап НИКОГДА не зумит: раньше быстрый двойной тап «в конец
    // линии» увеличивал план вместо сохранения — завершал только медленный повторный тап.
    if (R.mode === "guide" && core().project) {
      if (R.guideDraft.points.length >= 2) { vibrate([10, 30, 10]); finishGuide(); }
      return true;
    }
    // ТОЛЬКО активный этаж: у этажей общие координаты, и без фильтра двойной тап по цифре
    // на первом этаже мог открыть точку второго, чья невидимая подпись оказалась ближе
    const p = core().project && G().floorScoped(core().project);
    if (!p || R.mode !== "view" || !R.canvas || !EP.Plan.Elements) return false;
    const k = R.canvas.cmPerPx();
    const tol = 16 * k;
    // цепочки видны: слой «Размеры» включён и это не режим монтажника (то же правило, что у рисования)
    const dimsOn = shownOnPlan("dims");
    // LOD: на отдалении подписи размеров/высот СКРЫТЫ (plan-render.js CFG.lodDimK) —
    // хит-тест по невидимой цифре не должен срабатывать (видимая цифра = зона тапа)
    const lodDims = lodDimsAt(k);
    let best = null;
    const consider = (elemId, d) => { if (elemId && d < tol && (!best || d < best.d)) best = { elemId, d }; };
    // подписи высоты h=NNN под маркерами (видимы, пока не сработал LOD и видна сама точка)
    if (lodDims) (p.elements || []).forEach((e) => {
      if (!e.wallId || e.type === "junction" || e.height == null) return;
      if (!shownOnPlan("elem", e)) return;
      const dp = G().elemDrawPoint(p, e); if (!dp) return;
      const lp = hLabelPos(p, e, k); if (!lp) return;
      consider(e.id, Math.hypot(w.x - lp.x, w.y - lp.y));
    });
    // звенья размерной цепочки вдоль стен (только если слой «Размеры» включён И
    // цепочка не скрыта LOD'ом — иначе их не видно). Позиция цифры считается ТЕМ ЖЕ
    // off2, что и в plan-render.js — фиксированный отступ 5см от грани стены (не
    // зависит от зума, просьба пользователя) — общий хелпер G.wallChainStations,
    // чтобы хит-тест совпадал с видимой цифрой.
    if (dimsOn && lodDims) {
      eachChainSeg(p, k, (sg, mid) => {
        // правим «дальнюю» точку звена (bElemId), иначе ближнюю (у углов/проёмов elemId=null)
        consider(sg.bElemId || sg.aElemId, Math.hypot(w.x - mid.x, w.y - mid.y));
      });
    }
    if (!best) return false;
    const elem = (p.elements || []).find((e) => e.id === best.elemId);
    if (!elem) return false;
    R.selectedRoomId = null;
    EP.Plan.Elements.openEditor(elem);
    return true;
  }

  // ---------- шторка (нижняя панель) ----------
  function sheet() { return $("#ep-plan-sheet"); }
  // quickbar прячется, пока открыта шторка — они бы перекрывались снизу, а у
  // шторки обычно есть свои ✓/✕ рядом с тем же местом
  function syncQuickbarForSheet(sheetOpen) {
    const qb = $("#ep-plan-quickbar");
    if (qb) qb.style.display = sheetOpen ? "none" : "";
  }
  // ---------- сворачивание шторки (не закрытие) ----------
  // Просьба пользователя: «когда выбираю (щит или розетка, или бра и т.д.) при выборе
  // хотел чтобы окно скрывалось, да и в целом везде хотел так — не скрывалось, а
  // сворачивалось в нижнюю часть экрана кнопкой ^, но чтобы просто была кнопка в
  // нижнем правом углу». Реализовано ОДНОЙ плавающей кнопкой #ep-plan-sheetbtn в
  // правом нижнем углу холста (plan-mount.js): пока шторка открыта — «⌄» (свернуть),
  // пока свёрнута — «︿» (развернуть). Сворачивание НЕ трогает содержимое шторки
  // (innerHTML остаётся) — развернули и продолжаем с того же места; закрытие
  // (closeSheet) как раньше чистит всё. z-index кнопки выше .ep-plan-sheet-full,
  // поэтому она доступна и у шторки «во весь экран».
  function sheetBtn() { return $("#ep-plan-sheetbtn"); }
  // Пока шторка РАЗВЁРНУТА, кнопка поднимается РОВНО над её верхней кромкой (шторка
  // скроллится внутри себя — фиксированная кнопка в углу висела бы поверх её
  // содержимого на любой позиции скролла, паддинга снизу тут не хватает). Свёрнутая
  // шторка / «во весь экран» — кнопка на своём CSS-месте в правом нижнем углу.
  // Положение кнопки читает высоту шторки (offsetHeight) — а зовётся сразу после записи
  // её содержимого (openSheet), то есть заставляла браузер раскладывать страницу посреди
  // обработчика тапа (замер CPU ×4: до 50 мс на открытии редактора точки). Теперь замер —
  // в следующем кадре (requestAnimationFrame): там раскладка всё равно происходит, и
  // несколько вызовов подряд (открытие + наблюдатель размера) сливаются в один.
  let sheetBtnRaf = 0;
  function placeSheetBtn() {
    if (sheetBtnRaf) return;
    const raf = window.requestAnimationFrame || ((f) => setTimeout(f, 16));
    sheetBtnRaf = raf(() => { sheetBtnRaf = 0; placeSheetBtnNow(); });
  }
  function placeSheetBtnNow() {
    const s = sheet(), b = sheetBtn(); if (!s || !b) return;
    const overlay = s.classList.contains("ep-plan-sheet-full") || s.classList.contains("is-landscape-forced");
    // на широком экране шторка — БОКОВАЯ панель (position:static, plan.css @media
    // 1024px): она не закрывает низ холста и высотой равна ему, поднимать над ней
    // кнопку нельзя (уехала бы за верх холста) — оставляем в углу
    if (b.hidden || R.sheetCollapsed || overlay) { b.style.bottom = ""; b.style.right = ""; return; }
    // Шторка СБОКУ — панель справа на компьютере (в потоке) или поверх холста на телефоне в
    // горизонтали (plan.css). Над её кромкой кнопку не поднять (панель на всю высоту), а в углу
    // холста кнопка легла бы на саму панель и закрыла её низ — ставим её внизу слева от панели.
    const host = document.querySelector("#ep-plan-canvas");
    if (host && host.getBoundingClientRect) {
      const hr = host.getBoundingClientRect(), sr = s.getBoundingClientRect();
      if (hr.width > 0 && sr.width > 0 && sr.width < hr.width * 0.7) {
        b.style.bottom = ""; b.style.right = Math.round(hr.right - sr.left + 8) + "px"; return;
      }
    }
    b.style.right = "";
    let side = false;
    try { side = window.getComputedStyle(s).position !== "absolute"; } catch (e) {}
    if (side) { b.style.bottom = ""; return; }
    // клавиатура открыта — шторка поднята на её высоту (plan.css, body[data-kb]), значит
    // и кнопку над кромкой надо поднять на столько же: инлайн-стиль здесь ПОБЕЖДАЕТ
    // CSS-правило, поэтому учитываем клавиатуру прямо в вычислении, а не только в CSS
    const kb = (EP.Keyboard && EP.Keyboard.height && EP.Keyboard.height()) || 0;
    b.style.bottom = ((s.offsetHeight || 0) + 14 + kb) + "px";
  }
  function syncSheetBtn() {
    const s = sheet(), b = sheetBtn(); if (!b) return;
    const open = !!(s && !s.hidden);
    b.hidden = !open || !!R.sheetTransient; // у тоста (1.8с) кнопка не нужна — мигала бы
    b.textContent = R.sheetCollapsed ? "︿" : "⌄";
    const lbl = R.sheetCollapsed ? "Развернуть панель" : "Свернуть панель вниз";
    b.setAttribute("aria-label", lbl); b.setAttribute("title", lbl);
    b.classList.toggle("is-collapsed", !!R.sheetCollapsed);
    placeSheetBtn();
    // высота шторки меняется и БЕЗ openSheet (правка полей внутри, раскрытие блоков) —
    // ResizeObserver держит кнопку над её кромкой; ставится один раз на элемент
    // (renderEditor пересоздаёт #ep-plan-sheet — сравниваем узел, иначе наблюдали бы
    // за отсоединённым старым элементом и кнопка перестала бы следить за высотой)
    if (s && window.ResizeObserver && R.sheetROnode !== s) {
      if (R.sheetRO) { try { R.sheetRO.disconnect(); } catch (e) {} }
      R.sheetRO = new ResizeObserver(() => placeSheetBtn());
      R.sheetRO.observe(s); R.sheetROnode = s;
    }
  }
  function collapseSheet() {
    const s = sheet(); if (!s || s.hidden) return;
    R.sheetCollapsed = true;
    s.classList.add("is-collapsed");
    syncQuickbarForSheet(false); // низ холста свободен — quickbar снова по своему правилу
    syncSheetBtn();
  }
  function expandSheet() {
    const s = sheet(); if (!s || s.hidden) return;
    R.sheetCollapsed = false;
    s.classList.remove("is-collapsed");
    syncQuickbarForSheet(true);
    syncSheetBtn();
  }
  function toggleSheetCollapsed() { if (R.sheetCollapsed) expandSheet(); else collapseSheet(); }
  /* ---------- ЧЕРНОВИК ФОРМЫ И СВЯЗЬ КАРТОЧКИ С ОБЪЕКТОМ (аудит Астры, п. 5-7) ----------
     Поле с атрибутом data-draft — часть черновика карточки: в модель оно попадает по ✓ и ТОЛЬКО
     если человек его менял. При каждой отрисовке поле получает data-orig — значение из модели на
     этот момент; ✓ сравнивает с ним (draftDirty) и нетронутые поля не пишет. Раньше ✓ записывал
     ВСЕ поля формы: потянул стену (ширина стала 490), поменял название — ✓ вернул ширину из формы
     (400); отменил ↶ перенос двери — ✓ вернул отменённое значение.
     Перерисовка карточки ТОГО ЖЕ объекта (конец тяги, ↶/↷, выбран материал) переносит набранное в
     новую форму. Объект карточки — атрибут data-draft-scope («room:id»): набранное переносится
     только в карточку с тем же объектом (две комнаты «Комната» черновиками не обменяются). Поля,
     которые применяются сразу (длины стен, толщина перегородки), data-draft не несут и всегда
     показывают модель. */
  const fieldVal = (n) => ((n.type === "checkbox" || n.type === "radio") ? (n.checked ? "1" : "0") : String(n.value == null ? "" : n.value));
  function draftKey(n) {
    if (n.id) return "#" + n.id;
    const a = [], at = n.attributes || [];
    for (let i = 0; i < at.length; i++) {
      const nm = at[i].name;
      if (nm.slice(0, 5) === "data-" && nm !== "data-draft" && nm !== "data-orig") a.push(nm + "=" + at[i].value);
    }
    return a.sort().join("|");
  }
  const draftFields = (root) => (root && root.querySelectorAll ? Array.prototype.slice.call(root.querySelectorAll("[data-draft]")) : []);
  function draftStamp(root) { draftFields(root).forEach((n) => n.setAttribute("data-orig", fieldVal(n))); }
  // человек менял поле? Поле без отметки (форма собрана не через шторку) — как раньше: пишем
  function draftDirty(n) {
    if (!n || !n.getAttribute) return false;
    const o = n.getAttribute("data-orig");
    return o == null ? true : fieldVal(n) !== o;
  }
  function draftCapture(root) {
    const m = new Map();
    draftFields(root).forEach((n) => { if (n.getAttribute("data-orig") != null && draftDirty(n)) { const k = draftKey(n); if (k) m.set(k, fieldVal(n)); } });
    return m;
  }
  function draftRestore(root, m) {
    if (!m || !m.size) return;
    draftFields(root).forEach((n) => {
      const k = draftKey(n);
      if (!m.has(k)) return;
      const v = m.get(k);
      if (n.type === "checkbox" || n.type === "radio") n.checked = v === "1"; else n.value = v;
    });
  }
  const draftScope = (root) => { const x = root && root.querySelector && root.querySelector("[data-draft-scope]"); return x ? x.getAttribute("data-draft-scope") : null; };
  // заменить содержимое карточки, сохранив набранное, если это карточка того же объекта
  function putForm(node, html) {
    const scope0 = draftScope(node), keep = scope0 ? draftCapture(node) : null;
    node.innerHTML = html;
    draftStamp(node);
    lockForm(node);
    if (keep && keep.size && draftScope(node) === scope0) draftRestore(node, keep);
  }
  /* Карточка какого объекта открыта (п. 6): после ↶/↷ её перерисовываем по НОВОЙ модели (поля
     показывают восстановленные значения, набранное не теряется — см. putForm) или закрываем, если
     объекта больше нет. Раньше ↶ откатывал модель, а форма показывала отменённое, и ✓ возвращал
     его обратно. reopen() → false, если объект пропал. Отдельный слот — у накладного листа
     (полный редактор точки поверх развёртки). */
  function setSheetObj(kind, id, reopen, overlay) {
    const o = { kind, id, reopen };
    if (overlay) R.overlayObj = o; else R.sheetObj = o;
  }
  function refreshSheetObj() {
    let gone = false;
    const run = (o, isOv) => {
      if (!o || !o.reopen) return;
      let ok = false;
      try { ok = o.reopen() !== false; } catch (e) { ok = false; }
      if (ok) return;
      gone = true;
      if (isOv) { R.overlayObj = null; closeOverlaySheet(); } else { R.sheetObj = null; closeSheet(); }
    };
    if (overlayOpen()) run(R.overlayObj, true);
    const s = sheet();
    if (s && !s.hidden) run(R.sheetObj, false);
    if (gone) flash(T.sheetGone);
  }
  // opts.keepCollapsed — ПЕРЕрисовка той же шторки (счётчик палитры после установки
  // точки и т.п.): если пользователь свернул её, она НЕ должна выпрыгивать обратно.
  // opts.transient — тост (сам закроется), кнопку сворачивания не показываем.
  // Ключ шторки — её заголовок (первый <b>: «🧵 Трассы», «Расчёт», «Розетка · стена 2»).
  // Перерисовка ТОЙ ЖЕ шторки (правка поля, переключатель) прокрутку сохраняет, а ДРУГАЯ
  // шторка открывается сверху: раньше прокрутка оставалась от предыдущей, и «Расчёт»,
  // открытый после пролистанных «Трасс», начинался с середины (аудит на телефоне).
  const sheetKeyOf = (html) => {
    const m = /<b[^>]*>([\s\S]*?)<\/b>/.exec(String(html || ""));
    return m ? m[1].replace(/<[^>]+>/g, "").replace(/\d+/g, "#").trim() : "";
  };
  function openSheet(html, opts) {
    const s = sheet();
    const keep = !!(opts && opts.keepCollapsed) && !!R.sheetCollapsed;
    R.sheetTransient = !!(opts && opts.transient);
    R.sheetCollapsed = keep;
    const key = sheetKeyOf(html);
    const fresh = !s || s.hidden || key !== R.sheetKey;
    R.sheetKey = key;
    R.sheetObj = null; // карточка объекта отметит себя сама (setSheetObj) после отрисовки
    // Прокрутку сбрасываем ДО замены содержимого (аудит Астры, п. 20): запись scrollTop после
    // innerHTML заставляла браузер тут же, внутри обработчика тапа, разложить новую карточку
    // вместе со всем холстом (2400 объектов на большом плане). У закрытой шторки прокрутки нет
    // (содержимое снято, сама скрыта) — её не трогаем вовсе; у открытой читаем, пока раскладка
    // ещё чистая, и пишем, только если она не в начале.
    if (s && fresh && !s.hidden && s.scrollTop) s.scrollTop = 0;
    if (s) { putForm(s, html); s.hidden = false; s.classList.toggle("is-collapsed", keep); }
    syncQuickbarForSheet(!keep);
    syncSheetBtn();
  }
  /* ВТОРОЙ, НАКЛАДНОЙ лист поверх уже открытой шторки. Нужен ровно для одного случая:
     полный редактор точки ПОВЕРХ развёртки стены. Раньше «⚙ Полный редактор» из карточки
     точки закрывал развёртку целиком (она живёт в том же #ep-plan-sheet, и openSheet
     переписывает его innerHTML) — пользователь терял вид стены на каждое обращение к
     полям точки.
     КЛЮЧЕВОЕ: узел обязан быть РЕБЁНКОМ #ep-plan-sheet, а не соседом. Развёртка — то
     единственное место модуля, где остался НАСТОЯЩИЙ Fullscreen API (ради лока
     горизонтали, см. её инвариант), а в нативном фуллскрине браузер показывает ТОЛЬКО
     сам fullscreen-элемент и его потомков: сосед с position:fixed просто не был бы виден. */
  function overlaySheet(html) {
    const s = sheet();
    if (!s) return null;
    let ov = document.getElementById("ep-plan-sheet2");
    if (!ov || ov.parentNode !== s) {
      ov = document.createElement("div");
      ov.id = "ep-plan-sheet2";
      ov.className = "ep-plan-sheet2";
      s.appendChild(ov);
    }
    R.overlayObj = null;
    putForm(ov, html);
    ov.hidden = false;
    return ov;
  }
  function closeOverlaySheet() {
    R.overlayObj = null;
    const ov = document.getElementById("ep-plan-sheet2");
    if (ov) { ov.hidden = true; ov.innerHTML = ""; }
  }
  const overlayOpen = () => { const ov = document.getElementById("ep-plan-sheet2"); return !!(ov && !ov.hidden); };

  function closeSheet() {
    const s = sheet();
    R.sheetKey = null;   // следующая шторка — с начала
    // трасса точки, вооружённая из её редактора, живёт ровно пока открыт редактор
    if (R.editorRoute) { clearRouteSel(); renderSceneSoon(); }
    R.sheetObj = null;
    closeOverlaySheet();
    R.sheetCollapsed = false; R.sheetTransient = false;
    if (s) s.classList.remove("is-collapsed");
    // is-landscape-forced — CSS-разворот на 90° (Схема ⤢, Развёртка 🔄) на ОБЩЕМ
    // #ep-plan-sheet; снимаем здесь же (единая точка закрытия ЛЮБОЙ шторки, не
    // только своим ✕) — иначе класс мог бы залипнуть на элементе и сломать вид
    // СЛЕДУЮЩЕЙ открытой шторки.
    if (s) { s.hidden = true; s.innerHTML = ""; s.classList.remove("ep-plan-sheet-full"); s.classList.remove("is-landscape-forced"); s.classList.remove("is-dragging"); }
    // solo линии управляется из шторки 🧵 Трассы — закрыли шторку, вернули полный вид
    // (иначе план остался бы приглушённым без видимого элемента управления)
    if (R.soloCircuit) { R.soloCircuit = null; renderScene(); }
    syncQuickbarForSheet(false);
    syncSheetBtn();
  }
  // общая кнопка «во весь экран» для шторок БЕЗ своего fullscreen-состояния
  // (Расчёт/Трассы/Проверки/Слои) — ЧИСТЫЙ CSS toggle (position:fixed через
  // .ep-plan-sheet-full), БЕЗ настоящего Fullscreen API — тот же приём и по той
  // же причине, что и у «Во весь экран» главного редактора (.ep-plan is-full,
  // см. инвариант выше): реальный requestFullscreen() на элементе с
  // backdrop-filter (шторка полупрозрачная, blur(8px)) на части реальных
  // устройств (репорт пользователя — «когда раскрываю, становится серым»)
  // ломает композитинг backdrop-filter внутри нативного fullscreen-топ-слоя —
  // браузер вместо блюра фона рисует шторку плоским серым вместо тёмной
  // полупрозрачной карточки. Раньше код ВСЁ ЕЩЁ звал s.requestFullscreen()
  // «для системного выхода жестом/кнопкой назад» — именно этот вызов и
  // провоцировал баг. Теперь — просто toggle класса, как у Развёртки/Схемы
  // это НЕ трогали (у них своя leaner fullscreen-логика без backdrop-filter
  // на самом fullscreen-элементе — .ep-plan-sheet-full там не участвует).
  function toggleSheetFullscreen() {
    const s = sheet(); if (!s) return;
    s.classList.toggle("ep-plan-sheet-full");
    placeSheetBtn(); // во весь экран кнопка сворачивания живёт в углу, обычная — над кромкой шторки
  }
  function toast(msg) { openSheet(`<div class="ep-plan-srow ep-plan-toast">${esc(msg)}</div>`, { transient: true }); setTimeout(() => { if (sheet() && sheet().querySelector(".ep-plan-toast")) closeSheet(); }, 1800); }
  // Короткое сообщение ПОВЕРХ холста, шторку не трогает. toast() рисуется в самой шторке и
  // через 1,8 с её закрывает: отказ правки посреди карточки комнаты закрыл бы карточку, и
  // пользователь потерял бы то, что в ней правил.
  // opts.inSheet — показать внутри шторки (развёртка во весь экран закрывает холст плана:
  // сообщение над холстом там не видно). Таймер скрытия — у КАЖДОГО узла свой: общий таймер
  // на два места снимал бы скрытие у первого сообщения, и оно висело бы до следующего
  function flash(msg, opts) {
    R.lastFlash = msg; // для тестов и проверки, что объяснение действительно показано
    const sel = opts && opts.inSheet ? "#ep-plan-sheet" : "#ep-plan-canvas";
    const host = document.querySelector && document.querySelector(sel);
    if (!host || !host.querySelector || !document.createElement) { toast(msg); return; }
    let n = host.querySelector(":scope > .ep-plan-flash");
    if (!n) {
      n = document.createElement("div");
      n.className = "ep-plan-flash";
      n.setAttribute("role", "status");
      n.setAttribute("aria-live", "polite");
      host.appendChild(n);
    }
    n.textContent = msg;
    n.hidden = false;
    clearTimeout(n._epT);
    n._epT = setTimeout(() => { n.hidden = true; }, 3600);
  }

  /* ПОДВОД ВИДА К РЕДАКТИРУЕМОМУ ОБЪЕКТУ (аудит Астры, п. 16). Раньше вид сдвигался только по
     вертикали и считал, что шторка всегда занимает нижние 60% холста: центр комнаты оказывался
     над шторкой, а её стены и углы — под ней; на компьютере (боковая панель, низ холста
     свободен) вид дёргался зря. Теперь свободная часть холста берётся ФАКТИЧЕСКАЯ — по месту
     шторки (снизу, сбоку поверх холста, сбоку в потоке, свёрнута, во весь экран), а целью
     служит ВЕСЬ объект (прямоугольник комнаты, двери с размахом створки…), не одна точка:
     помещается — вид сдвигается ровно настолько, чтобы объект вошёл; не помещается — вид
     отдаляется и ставит объект в середину свободной части. Вызывается ПОСЛЕ openSheet(...);
     замер — в следующем кадре (сразу после записи шторки он заставлял браузер раскладывать
     страницу посреди тапа), сам переход — плавный (живой transform, без перерисовки сцены на
     кадре). Цель — точка {x,y} или прямоугольник {x,y,w,h} в мировых см. */
  // Чистый расчёт (без DOM, для тестов): view — текущий вид (мир), box — экранный прямоугольник
  // видимого холста {left, top, width, height}, free — свободная от шторки часть экрана
  // {l, t, r, b}, tgt — цель (мир), pad — отступ от края свободной части, px. Возвращает новый
  // вид или null, если объект и так целиком виден (или показать его негде).
  function fitTargetView(view, box, free, tgt, pad) {
    if (!view || !box || !free || !tgt || !(box.width > 0) || !(box.height > 0) || !(view.w > 0) || !(view.h > 0)) return null;
    pad = pad == null ? 18 : pad;
    const fl = (free.l + pad - box.left) / box.width, fr = (free.r - pad - box.left) / box.width;
    const ft = (free.t + pad - box.top) / box.height, fb = (free.b - pad - box.top) / box.height;
    if (fr - fl < 0.06 || fb - ft < 0.06) return null; // свободного места почти нет — не мучаем вид
    const tw = Math.max(0, tgt.w || 0), th = Math.max(0, tgt.h || 0);
    const needW = tw / (fr - fl), needH = th / (fb - ft); // ширина/высота вида, при которых цель влезает
    let w = view.w, h = view.h;
    if (needW > w || needH > h) {
      const s = Math.max(needW / w, needH / h); // отдаление (s > 1) — пропорции вида сохраняются
      w *= s; h *= s;
      const cx = tgt.x + tw / 2, cy = tgt.y + th / 2;
      return { x: cx - ((fl + fr) / 2) * w, y: cy - ((ft + fb) / 2) * h, w, h };
    }
    // помещается: минимальный сдвиг, пока каждая сторона цели не окажется в свободной части
    const x0 = view.x + fl * w, x1 = view.x + fr * w, y0 = view.y + ft * h, y1 = view.y + fb * h;
    let dx = 0, dy = 0;
    if (tgt.x < x0) dx = tgt.x - x0; else if (tgt.x + tw > x1) dx = tgt.x + tw - x1;
    if (tgt.y < y0) dy = tgt.y - y0; else if (tgt.y + th > y1) dy = tgt.y + th - y1;
    if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) return null;
    return { x: view.x + dx, y: view.y + dy, w, h };
  }
  // свободная от шторки часть видимого холста (экран) — по месту шторки, а не «нижние 60%»
  function sheetFreeArea() {
    if (!R.canvas) return null;
    const box = (R.canvas.wrap || R.canvas.svg).getBoundingClientRect();
    if (!(box.width > 0 && box.height > 0)) return null;
    const free = { l: box.left, t: box.top, r: box.right, b: box.bottom };
    const s = sheet();
    if (!s || s.hidden || R.sheetCollapsed) return { box, free };
    // шторка во весь экран (Расчёт ⛶, развёртка) — холста под ней не видно, двигать нечего
    if (s.classList.contains("ep-plan-sheet-full") || s.classList.contains("is-landscape-forced")) return null;
    let pos = "";
    try { pos = window.getComputedStyle(s).position; } catch (e) {}
    if (pos !== "absolute") return { box, free }; // боковая панель В ПОТОКЕ (компьютер): холст уже сузился
    const sr = s.getBoundingClientRect();
    if (sr.width >= box.width * 0.7) free.b = Math.min(free.b, sr.top);               // шторка снизу
    else if (sr.left >= box.left + box.width / 2) free.r = Math.min(free.r, sr.left); // сбоку справа
    else free.l = Math.max(free.l, sr.right);                                          // сбоку слева
    return { box, free };
  }
  // прямоугольник по набору мировых точек (+ запас, напр. полтолщины стены)
  function boxOf(pts, padCm) {
    if (!pts || !pts.length) return null;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    pts.forEach((q) => { if (!q) return; x0 = Math.min(x0, q.x); y0 = Math.min(y0, q.y); x1 = Math.max(x1, q.x); y1 = Math.max(y1, q.y); });
    if (!isFinite(x0)) return null;
    const m = padCm || 0;
    return { x: x0 - m, y: y0 - m, w: x1 - x0 + 2 * m, h: y1 - y0 + 2 * m };
  }
  let evRaf = 0, evPt = null;
  function ensureVisibleAboveSheet(target) {
    if (!R.canvas || !target) return;
    evPt = target;
    if (evRaf) return;
    const raf = window.requestAnimationFrame || ((f) => setTimeout(f, 16));
    evRaf = raf(() => { evRaf = 0; const pt = evPt; evPt = null; ensureVisibleNow(pt); });
  }
  function ensureVisibleNow(target) {
    if (!R.canvas || !target) return;
    // боковая панель на компьютере уже сузила холст, а наблюдатель размера сработает позже —
    // сверяем размер сейчас, иначе расчёт шёл бы по старым пропорциям вида
    if (R.canvas.syncSize) R.canvas.syncSize();
    const fa = sheetFreeArea(); if (!fa) return;
    const pt = !(target.w > 0 || target.h > 0);
    const nv = fitTargetView(R.canvas.getView(), fa.box, fa.free, target, pt ? 44 : 18);
    if (!nv) return;
    if (R.canvas.viewTo) R.canvas.viewTo(nv, { animate: true });
    else { const v = R.canvas.getView(); R.canvas.panBy(nv.x - v.x, nv.y - v.y, { animate: true }); }
  }

  // ---------- живой предпросмотр снапа при наведении (мышь/S-Pen до тапа) ----------
  // Режимы, где вообще идёт снап на тапе (rect/poly/beam/void — к сетке/углу; elem/
  // opening — к стене при установке точки/проёма) — рисует направляющие + прицел
  // через plan-render.js, без полного renderScaled на каждое движение (см. CLAUDE.md
  // про перф во время жеста). Наведение ДО касания физически существует только у
  // мыши и стилуса (S-Pen и т.п.) — у пальца hover-событий нет, поэтому это ЕСТЕСТВЕННО
  // работает только для этих указателей, без отдельного детекта модели устройства.
  const HOVER_SNAP_MODES = { rect: 1, poly: 1, beam: 1, void: 1, elem: 1, opening: 1 };
  function clearHoverPreview() { if (R.canvas && EP.Plan.Render) EP.Plan.Render.clearHoverPreview(R.canvas); }
  function onCanvasHover(w) {
    if (!R.canvas || !EP.Plan.Render || !HOVER_SNAP_MODES[R.mode]) { clearHoverPreview(); return; }
    const p = core().project; if (!p) { clearHoverPreview(); return; }
    if (R.mode === "elem" || R.mode === "opening") {
      const sp = EP.Plan.Elements ? EP.Plan.Elements.hoverSnapPoint(w, R.mode) : null;
      if (sp) EP.Plan.Render.hoverPreview(R.canvas, sp, R.canvas.cmPerPx()); else clearHoverPreview();
      return;
    }
    const step = p.settings.gridStep || 10;
    // поли-режим доводит линию от прошлой точки до 90° ПЕРЕД снапом — так же,
    // как на реальном тапе (иначе предпросмотр не совпадёт с тем, что реально ляжет)
    const sp = (R.mode === "poly" && R.draft.points.length)
      ? G().snapSmart(p, G().orthoAdjust(R.draft.points[R.draft.points.length - 1], w), step, CFG.cornerSnapCm)
      : G().snapSmart(p, w, step, CFG.cornerSnapCm);
    EP.Plan.Render.hoverPreview(R.canvas, sp, R.canvas.cmPerPx());
  }

  // ---------- быстрое меню по долгому нажатию на точку (режим «Просмотр») ----------
  // Только удалить/копия — смену линии и так удобно делать в редакторе по обычному тапу.
  function closeQuickMenu() { const m = document.querySelector("#ep-plan-qmenu"); if (m) m.remove(); }
  function onCanvasLongPress(w, e) {
    if (isLocked()) return; // меню «копия/удалить» под замком не нужно
    if (R.mode !== "view" || !EP.Plan.Elements || !R.canvas) return;
    const k = R.canvas.cmPerPx();
    const hit = EP.Plan.Elements.hitAt(w, EP.Plan.Elements.CFG.hitPx * k);
    if (!hit || !hit.el) return;
    vibrate(15);
    closeQuickMenu();
    const host = document.querySelector("#ep-plan-canvas"); if (!host) return;
    const hb = host.getBoundingClientRect();
    const menu = document.createElement("div");
    menu.id = "ep-plan-qmenu";
    menu.className = "ep-plan-qmenu";
    menu.style.left = Math.max(6, Math.min(hb.width - 130, e.clientX - hb.left - 60)) + "px";
    menu.style.top = Math.max(6, Math.min(hb.height - 50, e.clientY - hb.top - 56)) + "px";
    menu.innerHTML = `<button type="button" class="ep-plan-qmbtn ep-clickable" data-qm-dup>⧉ Копия</button><button type="button" class="ep-plan-qmbtn ep-plan-qmbtn-del ep-clickable" data-qm-del>✕ Удалить</button>`;
    host.appendChild(menu);
    const elId = hit.el.id;
    menu.addEventListener("click", (ev) => {
      const t = ev.target;
      const el2 = (core().project.elements || []).find((x) => x.id === elId);
      if (t.closest("[data-qm-del]")) { closeQuickMenu(); EP.Plan.Elements.deleteElement(el2); }
      else if (t.closest("[data-qm-dup]")) { closeQuickMenu(); EP.Plan.Elements.duplicateElement(el2); }
    });
    setTimeout(() => { document.addEventListener("pointerdown", closeQuickMenu, { once: true, capture: true }); }, 0);
  }

  // ---------- магистраль трасс (режим ⇉): шторка рисования ----------
  // Магистраль — нарисованное ПРИОРИТЕТНОЕ направление автотрассировки (просьба
  // пользователя со скриншотом «каши»: трассы должны идти по нарисованному стволу
  // по коридору, заходить в комнаты от него). Полупрозрачная линия; после
  // «⚡ Построить» скрывается с плана (guide.hidden, см. plan-routes.js hideGuides).
  // группы трасс для магистрали (пакет 7): те же четыре, что у поверхностей трасс
  const GUIDE_KIND_CHIPS = [["light", "💡 Свет"], ["power", "🔌 Розетки"], ["lv", "🌐 Слаботочка"], ["v24", "24В"]];
  const guideKindsOf = (gd) => (Array.isArray(gd.kinds) ? gd.kinds : []);
  function guideKindChips(sel, attr) {
    const all = !sel.length;
    return `<button type="button" class="ep-plan-chip ep-clickable${all ? " on" : ""}" ${attr}="all">Все</button>`
      + GUIDE_KIND_CHIPS.map(([k, l]) => `<button type="button" class="ep-plan-chip ep-clickable${sel.indexOf(k) >= 0 ? " on" : ""}" ${attr}="${k}">${l}</button>`).join("");
  }
  const toggleKind = (list, k) => (k === "all" ? [] : (list.indexOf(k) >= 0 ? list.filter((x) => x !== k) : list.concat([k])));
  const floorIdOf = (p) => (p && (p.activeFloorId || (p.floors && p.floors[0] && p.floors[0].id))) || null;
  // Шторка ⇉ в двух видах. Пока рисуешь (в черновике есть точки) — КОМПАКТНАЯ полоса:
  // длина, «✓ Сохранить» / «↩ Точка» / «🗑 Стереть» — сохранить видно сразу, а низ холста
  // почти свободен. Без черновика — полная: группы новой магистрали, список нарисованных,
  // «Предложить по комнатам». opts — как у openSheet (keepCollapsed при перерисовке).
  function sheetGuide(opts) {
    const p = core().project;
    const gs = (G().floorScoped(p).guides || []);
    const saved = gs.length;
    const draftN = R.guideDraft.points.length;
    R.guideKinds = R.guideKinds || [];
    if (draftN) {
      const len = G().polylineLen(R.guideDraft.points);
      // ОДНА строка: сколько нарисовано и три кнопки. Подсказки «двойной тап / выход тоже
      // сохранит» и ✕ здесь нет: подсказка уже над холстом (строка режима), выйти можно любым
      // инструментом на панели — а каждая лишняя строка на узком телефоне закрывала коридор,
      // по которому рисуют (на 360 px полоса в три строки занимала четверть холста)
      const kinds = R.guideKinds.length ? R.guideKinds.map((k) => (GUIDE_KIND_CHIPS.find((x) => x[0] === k) || [k, k])[1]).join(", ") : "";
      openSheet(`<div class="ep-plan-srow ep-plan-sbtns ep-plan-actbar ep-plan-gdbar">
          <b class="ep-plan-gdcnt"${kinds ? ` title="Для: ${esc(kinds)}"` : ""}>⇉ ${draftN}${draftN >= 2 ? `<small> · ${G().fmtLen(len)}</small>` : ""}</b>
          <button type="button" class="ep-plan-tbtn is-primary ep-clickable" data-pg-done ${draftN >= 2 ? "" : "disabled"}>✓ Сохранить</button>
          <button type="button" class="ep-plan-tbtn ep-clickable" data-pg-undo aria-label="Убрать последнюю точку" title="Убрать последнюю точку">↩</button>
          <button type="button" class="ep-plan-tbtn ep-plan-danger ep-clickable" data-pg-drop aria-label="Стереть линию, не сохраняя" title="Стереть линию">🗑</button>
        </div>`, opts);
      return;
    }
    const rows = gs.map((gd, i) => {
      const len = G().polylineLen(gd.points || []);
      return `<div class="ep-plan-gdrow"><div class="ep-plan-srow"><b>⇉${i + 1}</b><span class="ep-plan-mshint">${(len / 100).toFixed(1).replace(".", ",")} м${gd.hidden ? " · скрыта" : ""}</span><span class="ep-plan-flex"></span>
          <button type="button" class="ep-plan-mini ep-plan-danger ep-clickable" data-pg-del="${esc(gd.id)}" aria-label="Убрать магистраль ${i + 1}">🗑</button></div>
        <div class="ep-plan-chips">${guideKindChips(guideKindsOf(gd), `data-pg-kind-${esc(gd.id)}`)}</div></div>`;
    }).join("");
    openSheet(`<div class="ep-plan-srow"><b>⇉ Магистраль трасс</b><span class="ep-plan-flex"></span><button type="button" class="ep-plan-mini ep-clickable" data-pg-close>✕</button></div>
      <div class="ep-plan-modehint">${T.modeHint.guide} Нарисованных: ${saved}. Трассы пойдут по магистрали между комнатами, внутри комнат — как обычно. После построения линия скрывается.</div>
      <div class="ep-plan-srow ep-plan-sbtns">
        ${saved ? `<button type="button" class="ep-plan-tbtn ep-plan-danger ep-clickable" data-pg-clear>🗑 Убрать все</button>` : `<button type="button" class="ep-plan-tbtn ep-clickable" data-pg-suggest>🌳 Предложить по комнатам</button>`}
      </div>
      <div class="ep-plan-slabel">Новая магистраль — для каких трасс</div>
      <div class="ep-plan-chips">${guideKindChips(R.guideKinds, "data-pg-newkind")}</div>
      ${saved ? `<div class="ep-plan-slabel">Нарисованные (номер — у начала линии на плане)</div>${rows}
      <div class="ep-plan-mshint">«Все» — магистраль общая. Если выбрать группы, трассы других групп пойдут по общим магистралям, а не по этой (например, слаботочку — своим коридором подальше от силовых).</div>` : ""}`, opts);
  }
  // Сохранить черновик магистрали в проект (2+ точки). Черновик чужого проекта/этажа не
  // сохраняется: setMode зовётся и при открытии ДРУГОГО проекта, а у этажей общие координаты.
  function saveGuideDraft() {
    const c = core(), p = c.project, d = R.guideDraft;
    if (!p || !d || (d.points || []).length < 2) return null;
    if (d.pid && d.pid !== (p.id || null)) return null;
    // этаж, где рисовали: активный мог смениться посреди рисования (+ этаж, переключение) —
    // линия ложится туда, где её видел человек; удалённый этаж — сохранять некуда
    const fid = d.fid && (p.floors || []).some((f) => f.id === d.fid) ? d.fid : null;
    if (d.fid && !fid) return null;
    c.commit();
    p.guides = p.guides || [];
    const gd = c.model.newGuide(d.points.slice());
    if (fid) gd.floorId = fid;
    if ((R.guideKinds || []).length) gd.kinds = R.guideKinds.slice(); // для каких групп трасс (пусто = все)
    p.guides.push(gd);
    c.persist("guide-add");
    return gd;
  }
  function finishGuide() {
    const gd = saveGuideDraft();
    R.guideDraft = { points: [] };
    // Подтверждение — над холстом (flash): тост рисовался в шторке и тут же затирался ею же,
    // сообщения никто не видел. Шторка после сохранения — свёрнута: можно сразу рисовать
    // следующую линию, список и группы — под ︿.
    if (gd) {
      const n = (G().floorScoped(core().project).guides || []).length;
      flash(T.guideSaved(n, G().fmtLen(G().polylineLen(gd.points))));
    }
    sheetGuide();
    collapseSheet();
    renderScene();
  }

  /* ---------- комната ЧИСЛАМИ от одной точки ----------
     Раньше прямоугольник требовал двух тапов, и только потом размеры правились числами
     в шторке. Теперь после ПЕРВОГО тапа сразу можно вбить ширину и глубину: поставил
     угол — ввёл «420 × 310» — готово. Направление роста от этого угла выбирается чипами
     (↘ по умолчанию: вправо-вниз, как читается план). Второй тап никуда не делся.  */
  const RECT_DIRS = [["se", "↘"], ["sw", "↙"], ["ne", "↗"], ["nw", "↖"]];
  function rectNums() {
    const w = Math.max(CFG.minRoomCm, Number(($("#ep-pr-w") || {}).value) || 0);
    const h = Math.max(CFG.minRoomCm, Number(($("#ep-pr-h") || {}).value) || 0);
    return { w, h };
  }
  function rectFromAnchor(w, h) {
    const a = R.rectAnchor, d = R.rectDir || "se";
    return { x: d.indexOf("w") >= 0 ? a.x - w : a.x, y: d.indexOf("n") >= 0 ? a.y - h : a.y, w, h };
  }
  // живое превью контура по введённым числам (тот же draft, что рисует обычный второй тап)
  function rectPreview() {
    if (!R.rectAnchor) return;
    const n = rectNums();
    const r = rectFromAnchor(n.w || 400, n.h || 300);
    R.draft.points = [{ x: r.x, y: r.y }, { x: r.x + r.w, y: r.y }, { x: r.x + r.w, y: r.y + r.h }, { x: r.x, y: r.y + r.h }, { x: r.x, y: r.y }];
    renderScaled();
  }
  function sheetRectFromPoint() {
    R.rectDir = R.rectDir || "se";
    openSheet(`<div class="ep-plan-srow"><b>${T.room}</b> · угол поставлен</div>
      <div class="ep-plan-srow"><input id="ep-pr-name" type="text" placeholder="${T.name}" value="${T.room} ${core().project.rooms.length + 1}" maxlength="40"></div>
      <div class="ep-plan-srow ep-plan-s2">
        <label>${T.width}<input id="ep-pr-w" type="number" inputmode="numeric" min="30" value="400"></label>
        <label>${T.depth}<input id="ep-pr-h" type="number" inputmode="numeric" min="30" value="300"></label>
      </div>
      <div class="ep-plan-srow">Куда строить:
        ${RECT_DIRS.map(([d, g]) => `<button type="button" class="ep-plan-chip ep-clickable ${R.rectDir === d ? "on" : ""}" data-pr-rdir="${d}">${g}</button>`).join("")}
      </div>
      <div class="ep-plan-modehint">Впиши размеры — или просто тапни второй угол на плане, как раньше.</div>
      <div class="ep-plan-srow ep-plan-sbtns">
        <button type="button" class="btn btn-primary ep-clickable" data-pr-create-rect2>${T.create}</button>
        <button type="button" class="btn btn-ghost ep-clickable" data-pr-cancel>${T.cancel}</button>
      </div>`);
  }
  function createRectFromPoint() {
    if (!R.rectAnchor) return;
    const n = rectNums();
    R.pendingRect = rectFromAnchor(n.w, n.h);
    R.rectAnchor = null;
    createRect();
  }
  /* ---------- ＋ Пристроить комнату к стене ----------
     Самый частый способ набрать квартиру: от коридора пристроить спальню, от спальни —
     кухню. Ключевое отличие от «нарисовать рядом»: комната строится ПО САМОЙ СТЕНЕ
     (та же линия, те же координаты), поэтому общая стена получается по построению и
     физически не может разойтись на пару сантиметров — а именно из-за таких расхождений
     трассы потом идут «по стене». Сторона по умолчанию — НАРУЖУ от комнаты-хозяйки
     (нормаль G.wallFrame смотрит внутрь неё), но её можно перевернуть.  */
  function attachGeom(p, wall, width, depth, flip) {
    const fr = G().wallFrame(p, wall);
    if (!fr) return null;
    const dir = fr.dir;
    const nx = flip ? fr.nrm.x : -fr.nrm.x, ny = flip ? fr.nrm.y : -fr.nrm.y;
    const w = Math.max(CFG.minRoomCm, Math.min(width, wall.len));
    const a = wall.a;
    const b = { x: a.x + dir.x * w, y: a.y + dir.y * w };
    return [
      { x: a.x, y: a.y }, { x: b.x, y: b.y },
      { x: b.x + nx * depth, y: b.y + ny * depth },
      { x: a.x + nx * depth, y: a.y + ny * depth }
    ];
  }
  function attachPreview() {
    const a = R.attach;
    if (!a) return;
    const p = core().project, wall = G().wallById(p, a.wallId);
    if (!wall) return;
    const pts = attachGeom(p, wall, a.w, a.h, a.flip);
    if (!pts) return;
    R.draft.points = pts.concat([pts[0]]);
    renderScaled();
  }
  function sheetAttach() {
    const a = R.attach;
    if (!a) return;
    const p = core().project, wall = G().wallById(p, a.wallId);
    if (!wall) { closeSheet(); return; }
    const own = (p.rooms || []).find((r) => r.id === wall.roomId);
    openSheet(`<div class="ep-plan-srow"><b>Пристроить комнату</b> · стена ${wall.n} (${Math.round(wall.len)} см)${own ? " · " + esc(own.name) : ""}</div>
      <div class="ep-plan-srow"><input id="ep-pr-aname" type="text" placeholder="${T.name}" value="${T.room} ${(p.rooms || []).length + 1}" maxlength="40"></div>
      <div class="ep-plan-srow ep-plan-s2">
        <label>Вдоль стены, см<input id="ep-pr-aw" type="number" inputmode="numeric" min="30" max="${Math.round(wall.len)}" value="${Math.round(a.w)}"></label>
        <label>${T.depth}<input id="ep-pr-ah" type="number" inputmode="numeric" min="30" value="${Math.round(a.h)}"></label>
      </div>
      <div class="ep-plan-srow">
        <button type="button" class="ep-plan-chip ep-clickable" data-pr-aflip>⇄ На другую сторону</button>
      </div>
      <div class="ep-plan-modehint">Комната встанет вплотную к этой стене — общая стена получится сама, подгонять не нужно.</div>
      <div class="ep-plan-srow ep-plan-sbtns">
        <button type="button" class="btn btn-primary ep-clickable" data-pr-attach-go>✓ Пристроить</button>
        <button type="button" class="btn btn-ghost ep-clickable" data-pr-cancel>${T.cancel}</button>
      </div>`);
  }
  function attachRead() {
    const a = R.attach; if (!a) return;
    const w = Number(($("#ep-pr-aw") || {}).value) || a.w;
    const h = Number(($("#ep-pr-ah") || {}).value) || a.h;
    a.w = Math.max(CFG.minRoomCm, w);
    a.h = Math.max(CFG.minRoomCm, h);
  }
  function attachGo() {
    const a = R.attach; if (!a) return;
    attachRead();
    const c = core(), p = c.project, wall = G().wallById(p, a.wallId);
    if (!wall) return;
    const pts = attachGeom(p, wall, a.w, a.h, a.flip);
    if (!pts) { toast("Не получилось построить — попробуй другую стену."); return; }
    const name = (($("#ep-pr-aname") || {}).value || "").trim();
    c.commit();
    const room = c.model.newRoom(pts, name || undefined);
    p.rooms.push(room);
    c.persist("room-add");
    R.attach = null; R.draft = { points: [] };
    R.selectedRoomId = room.id;
    setMode("view"); sheetRoom(room);
  }
  function sheetCreateRect() {
    const r = R.pendingRect;
    openSheet(`<div class="ep-plan-srow"><b>${T.room}</b></div>
      <div class="ep-plan-srow"><input id="ep-pr-name" type="text" placeholder="${T.name}" value="${T.room} ${core().project.rooms.length + 1}" maxlength="40"></div>
      <div class="ep-plan-srow ep-plan-s2">
        <label>${T.width}<input id="ep-pr-w" type="number" inputmode="numeric" min="30" value="${r.w}"></label>
        <label>${T.depth}<input id="ep-pr-h" type="number" inputmode="numeric" min="30" value="${r.h}"></label>
      </div>
      <div class="ep-plan-srow ep-plan-sbtns">
        <button type="button" class="btn btn-primary ep-clickable" data-pr-create-rect>${T.create}</button>
        <button type="button" class="btn btn-ghost ep-clickable" data-pr-cancel>${T.cancel}</button>
      </div>`);
  }
  function sheetCreatePoly() {
    openSheet(`<div class="ep-plan-srow"><b>${T.room}</b> · ${R.pendingPoly.length} точек</div>
      <div class="ep-plan-srow"><input id="ep-pr-name" type="text" placeholder="${T.name}" value="${T.room} ${core().project.rooms.length + 1}" maxlength="40"></div>
      <div class="ep-plan-srow ep-plan-sbtns">
        <button type="button" class="btn btn-primary ep-clickable" data-pr-create-poly>${T.create}</button>
        <button type="button" class="btn btn-ghost ep-clickable" data-pr-cancel>${T.cancel}</button>
      </div>`);
  }
  // рисование контура с ЦИФРАМИ: набери длину и нажми направление — точка ляжет точно
  function sheetPolyDraft() {
    const pts = R.draft.points;
    if (!pts.length) return;
    openSheet(`<div class="ep-plan-srow"><b>Контур</b> · точек: ${pts.length}</div>
      <div class="ep-plan-srow">
        <label class="ep-plan-range" style="flex:0 0 150px">Длина стены, см<input id="ep-pr-plen" type="number" inputmode="numeric" min="10" placeholder="напр. 320"></label>
        <button type="button" class="ep-plan-tbtn ep-clickable" data-pr-pdir="l" aria-label="Влево">←</button>
        <button type="button" class="ep-plan-tbtn ep-clickable" data-pr-pdir="u" aria-label="Вверх">↑</button>
        <button type="button" class="ep-plan-tbtn ep-clickable" data-pr-pdir="d" aria-label="Вниз">↓</button>
        <button type="button" class="ep-plan-tbtn ep-clickable" data-pr-pdir="r" aria-label="Вправо">→</button>
      </div>
      <div class="ep-plan-srow ep-plan-sbtns">
        <button type="button" class="ep-plan-tbtn ep-clickable" data-pr-pundo>⌫ Точка</button>
        ${pts.length >= 3 ? `<button type="button" class="btn btn-primary ep-clickable" data-pr-pclosepoly>Замкнуть</button>` : ""}
        <button type="button" class="btn btn-ghost ep-clickable" data-pr-cancel>${T.cancel}</button>
      </div>
      <div class="ep-plan-modehint">Или просто тапай по плану. Замкнуть — тап в первую точку.</div>`);
  }
  function polyDirAdd(dir) {
    const pts = R.draft.points;
    if (!pts.length) return;
    const len = Number(($("#ep-pr-plen") || {}).value) || 0;
    if (len < 10) { toast("Введи длину, см (мин. 10)."); return; }
    const last = pts[pts.length - 1];
    const D = { r: [1, 0], l: [-1, 0], d: [0, 1], u: [0, -1] }[dir] || [1, 0];
    pts.push({ x: last.x + D[0] * len, y: last.y + D[1] * len });
    renderScaled();
    sheetPolyDraft();
    const inp = $("#ep-pr-plen"); if (inp) inp.focus();
  }

  // кнопка 📐 в тулбаре: не режим рисования — сразу список комнат, тап по имени
  // открывает Развёртку fullscreen для ПЕРВОЙ стены этой комнаты (переключиться на
  // другую стену той же комнаты — чипы «Стена:» уже внутри развёртки). Без прицельного
  // тапа по конкретной стене на плане — пользователь путался, куда именно тапнуть.
  function sheetPickRoomForUnfold() {
    const rs = core().project.rooms || [];
    if (!rs.length) { toast(T.pickRoomEmpty); return; }
    openSheet(`<div class="ep-plan-srow"><b>📐 ${T.unfoldBtn}</b></div>
      <div class="ep-plan-srow">${T.pickRoomHint}</div>
      <div class="ep-plan-srow ep-plan-sbtns">
        ${rs.map((r) => `<button type="button" class="ep-plan-tbtn ep-clickable" data-pr-pickunfold="${esc(r.id)}">${esc(r.name)}</button>`).join("")}
      </div>`);
  }
  // ---------- 🧭 ПЕРЕНОС КОМНАТЫ ЦЕЛИКОМ ----------
  // Просьба пользователя: «кнопку 🧭, чтобы за неё перетаскивать комнаты — при изменении
  // размеров бывает уменьшает/увеличивает не в ту сторону». Правка размеров числом всегда
  // тянет от одного угла, поэтому «сдвинуть готовую комнату» и «поправить размер» — разные
  // задачи, и вторая не заменяет первую.
  // ЧТО ЕДЕТ ВМЕСТЕ С КОМНАТОЙ: настенные точки и проёмы (wallId+offset) и лента едут САМИ
  // — их мировая позиция считается ОТ точек комнаты, трогать их не нужно (и нельзя: сдвинув
  // их отдельно, мы бы сдвинули их дважды). Руками переносим только то, что живёт в
  // АБСОЛЮТНЫХ координатах и физически находится внутри контура: свободные точки
  // (свет/ТП/распайка/вывод — params.x/y), щиты, балки/перегородки и пустоты (обе точки/
  // оба угла внутри). Магистрали (p.guides) НЕ трогаем: это осевые линии коридоров, они
  // рисуются по всей квартире и к одной комнате не привязаны.
  // ТОЛЬКО ЭТОГО ЭТАЖА (аудит Астры, п. 4): у этажей общие координаты, и без фильтра перенос
  // комнаты 1-го этажа двигал щит, свет и перегородки 2-го, стоящие «над» ней. Мебель и
  // техника, заметки и свои размеры внутри комнаты тоже едут с ней (п. 3) — раньше
  // оставались на месте, и холодильник оказывался посреди соседней комнаты. Размер — только
  // если оба его конца в комнате (или на её контуре): размер к соседней стене не наш.
  function roomAttached(p, room) {
    const fl = room.floorId || null;
    const same = (x) => (x.floorId || null) === fl;
    const pts = room.points || [];
    const inside = (q) => q && G().pointInPolygon(q, pts);
    const onOrIn = (q) => {
      if (!q) return false;
      if (inside(q)) return true;
      for (let i = 0; i < pts.length; i++) if (G().closestOnSeg(q, pts[i], pts[(i + 1) % pts.length]).d <= 2) return true;
      return false;
    };
    const els = (p.elements || []).filter((el) => same(el) && !el.wallId && el.params && el.params.x != null && inside({ x: el.params.x, y: el.params.y }));
    const panels = (p.panels || []).filter((pn) => same(pn) && inside({ x: pn.x, y: pn.y }));
    const beams = (p.beams || []).filter((bm) => same(bm) && inside(bm.a) && inside(bm.b));
    const voids = (p.voids || []).filter((vd) => same(vd) && inside(vd.a) && inside(vd.b));
    const appls = (p.appliances || []).filter((a) => same(a) && inside({ x: a.x, y: a.y }));
    const notes = (p.notes || []).filter((nt) => same(nt) && inside({ x: nt.x, y: nt.y }));
    const dims = (p.dims || []).filter((dm) => same(dm) && onOrIn(dm.a) && onOrIn(dm.b));
    return { els, panels, beams, voids, appls, notes, dims };
  }
  // снимок исходных координат — двигаем ОТ него на суммарный сдвиг (без накопления
  // погрешности от пошаговых мутаций) и на нём же считаем магнит углов
  function roomMoveSnapshot(p, room) {
    const at = roomAttached(p, room);
    const xy = (q) => ({ x: q.x, y: q.y });
    return {
      before: G().geomProblems(p, floorRoomIds(p, room)),
      room, at,
      pts: (room.points || []).map(xy),
      els: at.els.map((el) => ({ x: el.params.x, y: el.params.y })),
      panels: at.panels.map(xy),
      beams: at.beams.map((bm) => ({ a: xy(bm.a), b: xy(bm.b) })),
      voids: at.voids.map((vd) => ({ a: xy(vd.a), b: xy(vd.b) })),
      appls: at.appls.map(xy),
      notes: at.notes.map((nt) => ({ x: nt.x, y: nt.y, ax: nt.ax, ay: nt.ay })),
      dims: at.dims.map((dm) => ({ a: xy(dm.a), b: xy(dm.b) }))
    };
  }
  function applyRoomMove(snap, dx, dy) {
    const { room, at } = snap;
    const mv = (q) => ({ x: q.x + dx, y: q.y + dy });
    (room.points || []).forEach((q, i) => { q.x = snap.pts[i].x + dx; q.y = snap.pts[i].y + dy; });
    at.els.forEach((el, i) => { el.params.x = snap.els[i].x + dx; el.params.y = snap.els[i].y + dy; });
    at.panels.forEach((pn, i) => { pn.x = snap.panels[i].x + dx; pn.y = snap.panels[i].y + dy; });
    at.beams.forEach((bm, i) => { bm.a = mv(snap.beams[i].a); bm.b = mv(snap.beams[i].b); });
    at.voids.forEach((vd, i) => { vd.a = mv(snap.voids[i].a); vd.b = mv(snap.voids[i].b); });
    at.appls.forEach((a, i) => { a.x = snap.appls[i].x + dx; a.y = snap.appls[i].y + dy; });
    at.notes.forEach((nt, i) => {
      const s0 = snap.notes[i];
      nt.x = s0.x + dx; nt.y = s0.y + dy;
      if (s0.ax != null) { nt.ax = s0.ax + dx; nt.ay = s0.ay + dy; } // стрелка заметки едет с ней
    });
    at.dims.forEach((dm, i) => { dm.a = mv(snap.dims[i].a); dm.b = mv(snap.dims[i].b); });
  }
  // сдвиг по сетке + МАГНИТ: если после сдвига какой-то угол комнаты оказался в пределах
  // CFG.cornerSnapCm от угла ДРУГОЙ комнаты — доводим ровно на него (тот же порог и та же
  // идея, что у snapSmart при рисовании: стены соседних помещений не должны расходиться на
  // считанные сантиметры — именно из-за таких расхождений трассы потом идут «по стене»)
  function snapRoomMove(p, snap, dx, dy) {
    const step = (p.settings && p.settings.gridStep) || 10;
    let d = { x: Math.round(dx / step) * step, y: Math.round(dy / step) * step };
    const others = [];
    (G().floorScoped(p).rooms || []).forEach((r) => { if (r.id !== snap.room.id) (r.points || []).forEach((q) => others.push(q)); });
    let best = null;
    snap.pts.forEach((q0) => {
      const moved = { x: q0.x + d.x, y: q0.y + d.y };
      others.forEach((o) => {
        const dd = G().dist(o, moved);
        if (dd <= CFG.cornerSnapCm && (!best || dd < best.dd)) best = { dd, ox: o.x - moved.x, oy: o.y - moved.y };
      });
    });
    if (best) { d.x += best.ox; d.y += best.oy; return d; }
    // Магнит ГРАНЕЙ (не только углов): у комнат разного размера углы не совпадают, и
    // старый магнит «угол к углу» не срабатывал — комната вставала со щелью или
    // наползанием на пару сантиметров. Из-за таких расхождений трассы потом идут «по
    // стене» (реальный случай: две комнаты разъехались ровно на 20 см). Поэтому, если
    // угол ни к чему не прилип, доводим по ОСИ: ищем ближайшую вертикальную грань чужой
    // комнаты к вертикальной грани нашей (совпадение по x) и то же по y — независимо,
    // так что комната может прилипнуть сразу двумя сторонами (в угол).
    const xs = [], ys = [];
    (G().floorScoped(p).rooms || []).forEach((r) => {
      if (r.id === snap.room.id) return;
      (r.points || []).forEach((q) => { xs.push(q.x); ys.push(q.y); });
    });
    const axis = (vals, cur, get) => {
      let bx = null;
      snap.pts.forEach((q0) => {
        const v = get(q0) + cur;
        vals.forEach((o) => { const dd = Math.abs(o - v); if (dd <= CFG.cornerSnapCm && (!bx || dd < bx.dd)) bx = { dd, off: o - v }; });
      });
      return bx ? bx.off : 0;
    };
    d.x += axis(xs, d.x, (q) => q.x);
    d.y += axis(ys, d.y, (q) => q.y);
    return d;
  }
  // публичный перенос на заданный сдвиг (стрелки в шторке + тесты): одна транзакция
  // commit → мутация → persist("room-move"), т.е. отменяется одним ↶
  function checkRoomMove(c, p, snap) {
    const problems = G().newProblems(snap.before, G().geomProblems(p, floorRoomIds(p, snap.room)));
    // Временное наложение допустимо при перестановке, но явно предупреждаем о нём.
    const overlap = problems.find(issue => issue.key.startsWith("overlap:"));
    if (overlap) { flash(overlap.msg + ". Проверь положение или отмени перенос."); return true; }
    if (!problems.length) return true;
    c.rollback(); renderScene(); flash(problems[0].msg + " — перенос отменён.");
    return false;
  }
  function moveRoom(roomId, dx, dy, opts) {
    const c = core(), p = c.project;
    const room = p && (p.rooms || []).find((r) => r.id === roomId);
    if (!room) return null;
    const snap = roomMoveSnapshot(p, room);
    const d = (opts && opts.raw) ? { x: dx, y: dy } : snapRoomMove(p, snap, dx, dy);
    if (!d.x && !d.y) return { x: 0, y: 0 };
    c.commit();
    applyRoomMove(snap, d.x, d.y);
    if (!checkRoomMove(c,p,snap)) return null;
    c.persist("room-move");
    renderScene();
    return d;
  }
  function onMoveRoomTap(p, w) {
    const room = G().roomAt(p, w);
    if (!room) { toast(T.mvTapRoom); return; }
    if (R.selectedRoomId !== room.id) R.mvLast = null; // другая комната — счётчик сдвига с нуля
    R.selectedRoomId = room.id;
    sheetMoveRoom(room);
  }
  function sheetMoveRoom(room, opts) {
    const p = core().project;
    openSheet(`<div class="ep-plan-srow"><b>${T.mvTitle}</b> · ${esc(room.name)} · ${G().fmtArea(G().roomNetArea(p, room))}${R.mvLast ? ` · <span class="ep-plan-dim">${T.mvMoved(R.mvLast.x, R.mvLast.y)}</span>` : ""}</div>
      <div class="ep-plan-modehint">${T.mvHint}</div>
      <div class="ep-plan-srow ep-plan-sbtns ep-plan-actbar">
        <button type="button" class="ep-plan-tbtn ep-clickable" data-pr-mvnudge="l" aria-label="Влево">←</button>
        <button type="button" class="ep-plan-tbtn ep-clickable" data-pr-mvnudge="u" aria-label="Вверх">↑</button>
        <button type="button" class="ep-plan-tbtn ep-clickable" data-pr-mvnudge="d" aria-label="Вниз">↓</button>
        <button type="button" class="ep-plan-tbtn ep-clickable" data-pr-mvnudge="r" aria-label="Вправо">→</button>
        <span class="ep-plan-flex"></span>
        <button type="button" class="ep-plan-tbtn ep-clickable" data-pr-mvdone>${T.mvDone}</button>
      </div>`);
    enableWholeRoomDrag();
    renderScene();
    // после ТЯГИ вид не дёргаем (пользователь только что сам выбрал, куда смотреть) —
    // подтягиваем комнату из-под шторки только при первом открытии по тапу
    setSheetObj("movroom", room.id, () => { const r2 = (core().project.rooms || []).find((x) => x.id === room.id); if (!r2) return false; sheetMoveRoom(r2, { keepView: true }); return true; });
    if (!(opts && opts.keepView)) ensureVisibleAboveSheet(boxOf(room.points || [], (p.settings.wallThickness || 10) / 2 + 6));
  }
  // тяга ВСЕЙ комнаты пальцем. Жест начинается ТОЛЬКО внутри выбранной комнаты — иначе
  // return false и жест остаётся панорамой (тот же veto-паттерн, что у балки/пустоты).
  // ИМЯ ОБЯЗАНО отличаться от enableRoomDrag(roomId) ниже (тяга УГЛОВ/СТЕН комнаты из
  // sheetRoom): объявления функций поднимаются, и одноимённая НИЖЕ молча перекрывает
  // верхнюю — режим 🧭 внешне работал (шторка открывалась), но тяга вызывала чужой
  // обработчик с roomId=undefined и комната не двигалась (поймано живым прогоном).
  function enableWholeRoomDrag() {
    if (!R.canvas) return;
    let snap = null, acc = null;
    R.canvas.setDragHandler((dx, dy, phase, start) => {
      const c = core(), p = c.project;
      const room = p && (p.rooms || []).find((r) => r.id === R.selectedRoomId);
      if (!room) return false;
      if (phase === "start") {
        if (!G().pointInPolygon(start, room.points || [])) return false; // мимо комнаты — пан
        snap = roomMoveSnapshot(p, room); acc = { x: 0, y: 0 };
        c.commit();
        // комната едет вместе со всем, что на ней и в ней: стены, цепочки, проёмы, лента,
        // точки на её стенах, свободные точки/щиты/балки/пустоты внутри (как в applyRoomMove)
        const id = room.id, sel = ["[data-room=\"" + id + "\"]", "[data-rw=\"" + id + "\"]", "[data-rc=\"" + id + "\"]", "[data-opo=\"" + id + "\"]", "[data-ledo=\"" + id + "\"]", "[data-eo=\"" + id + "\"]"];
        snap.at.els.forEach((e) => sel.push("[data-e=\"" + e.id + "\"]"));
        snap.at.panels.forEach((pn) => sel.push("[data-pn=\"" + pn.id + "\"]"));
        snap.at.beams.forEach((bm) => sel.push("[data-bm=\"" + bm.id + "\"]"));
        snap.at.voids.forEach((vd) => sel.push("[data-pl-void=\"" + vd.id + "\"]"));
        snap.at.appls.forEach((a) => sel.push("[data-ap=\"" + a.id + "\"]"));
        snap.at.notes.forEach((nt) => sel.push("[data-nt=\"" + nt.id + "\"]"));
        snap.at.dims.forEach((dm) => sel.push("[data-dm=\"" + dm.id + "\"]"));
        liftNodes(sel);
        return;
      }
      if (!snap) return;
      if (phase === "move") {
        acc.x += dx; acc.y += dy;
        applyRoomMove(snap, acc.x, acc.y); // от ИСХОДНОГО положения — без накопления дрейфа
        if (!moveLiftBy(acc.x, acc.y)) renderSceneSoon();
      } else if (phase === "end") {
        const d = snapRoomMove(p, snap, acc.x, acc.y);
        applyRoomMove(snap, d.x, d.y);
        dropLiftNodes();
        if (!checkRoomMove(c,p,snap)) { snap = null; acc = null; return; }
        c.persist("room-move");
        snap = null; acc = null;
        R.mvLast = d;
        // ВАЖНО: НЕ toast — он бы затёр панель со стрелками (шторка одна на модуль) и
        // через 1.8с закрыл её совсем; вместо этого перерисовываем ту же шторку, показав
        // сдвиг в её шапке (поймано живым прогоном: после тяги стрелки исчезали)
        sheetMoveRoom(room, { keepView: true });
      }
    });
  }

  // Тяга ПРОЁМА (двери/окна) пальцем ПО ПЛАНУ — просьба пользователя: «дверные проёмы и
  // окна хотелось бы двигать по оси икс и игрик». Раньше проём на плане только тапался
  // (открывался редактор), двигать его можно было ЧИСЛОМ в поле «Отступ» или пальцем, но
  // ТОЛЬКО в развёртке стены. Проём физически живёт НА стене, поэтому «свободные X/Y»
  // реализованы как «палец ведёт куда угодно, проём садится на ближайшую стену»: пока
  // палец у своей стены — едет offset вдоль неё (для горизонтальной стены это ось X, для
  // вертикальной — Y), а если довести до ДРУГОЙ стены (в т.ч. соседней комнаты или
  // перегородки), проём перевешивается на неё целиком (wallId+offset+flip). Тот же
  // veto-паттерн, что у балки/комнаты: жест, начатый НЕ на проёме, остаётся панорамой.
  function enableOpeningDrag(openingId) {
    if (!R.canvas) return;
    let cur = null, grab = null; // grab: на какой стене взяли и как далеко палец от центра проёма
    R.canvas.setDragHandler((dx, dy, phase, start) => {
      const c = core(), p = c.project;
      const op = p && (p.openings || []).find((o) => o.id === openingId);
      if (!op || !EP.Plan.Elements) return false;
      const EL = EP.Plan.Elements, k = R.canvas.cmPerPx();
      if (phase === "start") {
        // тот же хит-тест, что и у тапа (по видимой геометрии проёма) — если палец начал
        // жест не на проёме, отдаём жест панораме
        const hit = EL.hitAt(start, EL.CFG.hitPx * k);
        if (!hit || !hit.opening || hit.opening.id !== op.id) return false;
        cur = { x: start.x, y: start.y };
        // ТОЧКА ЗАХВАТА (аудит Астры, п. 11): раньше проём вставал центром под палец — взял
        // дверь у края, повёл на 20 см, а она уехала на 55. Держим смещение пальца от центра
        // вдоль стены; на другой стене — центр под пальцем (там своё направление отсчёта)
        // Поперёк стены — тоже: дверь теперь берут и за створку/дугу (п. 11), это до метра от
        // стены, и без поправки палец на кончике створки «не видел» бы стену своей двери
        const w0 = G().wallById(p, op.wallId);
        const t0 = w0 ? G().offsetOnWall(w0, start) : 0, ax = w0 ? G().pointAtOffset(w0, t0) : start;
        grab = { wallId: op.wallId, d: w0 ? t0 - (op.offset + op.width / 2) : 0, v: { x: start.x - ax.x, y: start.y - ax.y } };
        c.commit();
        liveBegin(wallScope(op.wallId));
        return;
      }
      if (!cur) return;
      cur.x += dx; cur.y += dy;
      const snapPx = (EL.CFG.wallSnapPx || 26) * k;
      // своя стена — по точке на её оси под пальцем (палец минус смещение захвата поперёк
      // стены); другая стена — та, к которой поднесли сам палец (центр проёма под пальцем)
      const probe = { x: cur.x - grab.v.x, y: cur.y - grab.v.y };
      let hitW = G().wallAt(p, probe, snapPx), at = probe;
      if (!hitW || hitW.wall.id !== grab.wallId) {
        const hCur = G().wallAt(p, cur, snapPx);
        if (hCur) { hitW = hCur; at = cur; }
      }
      if (hitW) {
        const wl = hitW.wall;
        // место — свободное от других проёмов этой стены и общей стены соседа (п. 13): упёрся
        // в соседний проём — встаёт вплотную; на стене нет места вовсе — проём остаётся, где был
        const center = G().offsetOnWall(wl, at) - (wl.id === grab.wallId ? grab.d : 0);
        const fit = G().fitOpening(p, wl, op.width, center, op.id);
        if (fit != null) {
          if (wl.id !== op.wallId) {
            op.wallId = wl.id;
            liveAdd(wallScope(wl.id)); // новая стена — её комната и соседи тоже в живом слое
            // створка/откосы считаются от центроида комнаты-владельца — на новой стене
            // сторона другая, пересчитываем (иначе дверь открывалась бы наружу)
            const fl = EL.openingFlipFor && EL.openingFlipFor(p, wl);
            if (fl) op.flip = fl;
          }
          op.offset = Math.round(fit);
          if (phase === "move") flash("От начала стены " + op.offset + " см · до конца " +
            Math.round(wl.len - op.offset - op.width) + " см");
        }
      }
      // палец вне зоны любой стены — проём просто остаётся там, где был (не отвязываем
      // его от стены: проёма «в воздухе» в модели не существует)
      if (phase === "move") renderSceneSoon();
      else if (phase === "end") {
        cur = null;
        c.persist("opening-move"); // в AUTOREBUILD_ON — построенные трассы пересчитаются
        renderScene();
        // перерисовываем редактор (поля «Отступ»/стена устарели после тяги), но БЕЗ
        // наджима камеры — пользователь только что сам выбрал, куда смотреть
        if (EL.openOpeningEditor) EL.openOpeningEditor(op, { keepView: true });
      }
    });
  }

  /* ---------- ⟷ свои размеры: вынести и подвинуть ----------
     Автоматическая цепочка вдоль стен есть всегда, но проставить размер МЕЖДУ чем
     угодно (от стены до розетки, между двумя точками, диагональ) ею нельзя — и вынести
     её на нужное расстояние тоже. Здесь: два тапа задают отрезок (с привязкой к углам,
     как при рисовании), дальше размер тянется за цифру — меняется ВЫНОС (перпендикулярное
     смещение размерной линии), ровно как «вынести размер» на чертеже. На расчёт и
     трассировку не влияет — это оформление чертежа. */
  function dimAt(w) {
    if (!shownOnPlan("dims")) return null; // слой «Размеры» выключен / режим монтажника — их не видно
    const p = G().floorScoped(core().project);
    const k = R.canvas.cmPerPx();
    let best = null;
    (p.dims || []).forEach((d) => {
      const gm = G().dimGeom(d);
      if (!gm) return;
      // тапаем по цифре/линии выноса — по ним же и тянем
      const dText = G().dist(w, gm.mid);
      const cl = G().closestOnSeg(w, gm.A, gm.B);
      const dd = Math.min(dText, cl.d);
      if (dd <= 22 * k && (!best || dd < best.d)) best = { d: dd, dm: d };
    });
    return best ? best.dm : null;
  }
  function dimById(id) { return ((core().project || {}).dims || []).find((x) => x.id === id) || null; }
  function sheetDim(dm, opts) {
    const g = G().dimGeom(dm);
    openSheet(`<div class="ep-plan-srow"><b>⟷ Размер</b> · ${g ? esc(G().fmtLen(g.len)) : "—"}</div>
      <div class="ep-plan-srow ep-plan-s2">
        <label>Вынос, см<input id="ep-pr-dmoff" type="number" inputmode="numeric" step="5"
          value="${Math.round(Number(dm.off) || 0)}" data-pr-dimoff="${esc(dm.id)}"></label>
      </div>
      <div class="ep-plan-srow ep-plan-sbtns ep-plan-actbar">
        <button type="button" class="ep-plan-tbtn ep-clickable" data-pr-dimflip="${esc(dm.id)}">⇄ На другую сторону</button>
        <button type="button" class="ep-plan-tbtn ep-plan-danger ep-clickable" data-pr-dimdel="${esc(dm.id)}">${T.del}</button>
        <button type="button" class="btn btn-primary ep-clickable" data-pr-cancel>${T.close}</button>
      </div>
      <div class="ep-plan-modehint">Тяни за цифру — размер вынесется дальше или ближе. Тяни за концы — переставишь точки замера.</div>`);
    R.selectedDimId = dm.id;
    enableDimDrag(dm.id);
    setSheetObj("dim", dm.id, () => { const d2 = (core().project.dims || []).find((x) => x.id === dm.id); if (!d2) return false; sheetDim(d2, { keepView: true }); return true; });
    if (!(opts && opts.keepView)) ensureVisibleAboveSheet(boxOf(g ? [dm.a, dm.b, g.A, g.B] : [dm.a, dm.b], 10));
  }
  /* ---------- АВТОМАТИЧЕСКИЕ размеры: вынести и подвинуть ----------
     Цепочка вдоль стены и подпись высоты h=NNN существуют всегда (их считает рендер),
     но на плотном участке налезают на трассы и соседние блоки. Двигаются в режиме ⟷:
     цепочка — целиком по стене (room.wallDimOff[i], перпендикулярный вынос со знаком),
     подпись высоты — своим сдвигом elem.hOff. Оба в РЕАЛЬНЫХ см: позиция не «плывёт»
     при зуме. На расчёт/трассировку не влияют — это оформление чертежа. */
  function chainAt(w) {
    const p = G().floorScoped(core().project);
    const k = R.canvas.cmPerPx();
    // цепочку видно: слой «Размеры» включён, не режим монтажника и её не скрыл LOD отдаления
    if (!shownOnPlan("dims") || !lodDimsAt(k)) return null;
    let best = null;
    (p.rooms || []).forEach((room) => {
      if ((room.points || []).length < 3) return;
      const c0 = G().centroid(room.points);
      G().walls(room).forEach((wl) => {
        const chain = G().wallChainStations(p, wl);
        if (!chain) return;
        let nx = -(wl.b.y - wl.a.y), ny = wl.b.x - wl.a.x;
        const nl = Math.hypot(nx, ny) || 1; nx /= nl; ny /= nl;
        if ((wl.mx - c0.x) * nx + (wl.my - c0.y) * ny < 0) { nx = -nx; ny = -ny; }
        const off = G().wallDimOffOf(p, wl);
        const st = chain.stations;
        const at = (d) => { const q = G().pointAtOffset(wl, d); return { x: q.x + nx * off, y: q.y + ny * off }; };
        const d = G().closestOnSeg(w, at(st[0].off), at(st[st.length - 1].off)).d;
        if (d <= 20 * k && (!best || d < best.d)) best = { d, roomId: room.id, i: wl.i, n: wl.n, nrm: { x: nx, y: ny }, off };
      });
    });
    return best;
  }
  function hLabelAt(w) {
    const p = G().floorScoped(core().project);
    const k = R.canvas.cmPerPx();
    // подпись скрыта LOD'ом — по невидимой цифре не тянем (тот же гейт, что у двойного тапа)
    if (!lodDimsAt(k)) return null;
    let best = null;
    (p.elements || []).forEach((e) => {
      if (!e.wallId || e.type === "junction" || e.height == null) return;
      if (!shownOnPlan("elem", e)) return; // точку не видно — и её подпись высоты не нарисована
      const lp = hLabelPos(p, e, k); if (!lp) return;
      const d = Math.hypot(w.x - lp.x, w.y - lp.y);
      if (d <= 18 * k && (!best || d < best.d)) best = { d, el: e };
    });
    return best ? best.el : null;
  }
  function roomById(id) { return ((core().project || {}).rooms || []).find((r) => r.id === id) || null; }
  function setWallDimOff(roomId, i, off) {
    const c = core(), room = roomById(roomId);
    if (!room) return;
    c.commit();
    if (off == null) { if (room.wallDimOff) delete room.wallDimOff[i]; }
    else { room.wallDimOff = room.wallDimOff || []; room.wallDimOff[i] = Math.round(off); }
    c.persist("wall-dimoff");
    renderScene();
  }
  function sheetChain(roomId, i) {
    const p = core().project, room = roomById(roomId);
    if (!room) return;
    const wl = G().walls(room)[i];
    const cur = G().wallDimOffOf(p, wl);
    openSheet(`<div class="ep-plan-srow"><b>⟷ Размеры стены ${i + 1}</b> · ${esc(room.name || T.room)}</div>
      <div class="ep-plan-srow ep-plan-s2">
        <label>Вынос от стены, см<input id="ep-pr-choff" type="number" inputmode="numeric" step="5"
          value="${Math.round(cur)}" data-pr-wdimoff="${esc(roomId)}|${i}"></label>
      </div>
      <div class="ep-plan-srow ep-plan-sbtns ep-plan-actbar">
        <button type="button" class="ep-plan-tbtn ep-clickable" data-pr-wdimflip="${esc(roomId)}|${i}">⇄ На другую сторону</button>
        <button type="button" class="ep-plan-tbtn ep-clickable" data-pr-wdimreset="${esc(roomId)}|${i}">↺ Как у всех</button>
        <button type="button" class="btn btn-primary ep-clickable" data-pr-cancel>${T.close}</button>
      </div>
      <div class="ep-plan-modehint">Тяни цепочку — вынесешь размеры этой стены дальше или ближе. «Как у всех» вернёт общий отступ из шторки 🗂 Слои.</div>`);
  }
  function sheetHLabel(elId) {
    const e = ((core().project || {}).elements || []).find((x) => x.id === elId);
    if (!e) return;
    const ho = e.hOff || { x: 0, y: 0 };
    const moved = Math.abs(ho.x || 0) > 0.5 || Math.abs(ho.y || 0) > 0.5;
    openSheet(`<div class="ep-plan-srow"><b>⟷ Подпись высоты</b> · h=${Math.round(e.height)} см</div>
      <div class="ep-plan-modehint">Тяни подпись — отведёшь её от соседнего блока. Сама точка при этом не двигается.</div>
      <div class="ep-plan-srow ep-plan-sbtns ep-plan-actbar">
        <button type="button" class="ep-plan-tbtn ep-clickable" data-pr-hoffreset="${esc(elId)}"${moved ? "" : " disabled"}>↺ На место</button>
        <button type="button" class="btn btn-primary ep-clickable" data-pr-cancel>${T.close}</button>
      </div>`);
  }
  // Тяга: за цифру/линию — ВЫНОС (перпендикулярно), за конец — сама точка замера.
  // Без выбранного размера (dimId=null, вход в режим ⟷) тем же жестом двигаются
  // АВТОМАТИЧЕСКИЕ размеры: подпись высоты и цепочка стены (см. блок выше).
  // Тот же veto-паттерн, что у балки/заметки: жест не по размеру остаётся панорамой.
  function enableDimDrag(dimId) {
    let mode = null, base = null, accX = 0, accY = 0, hEl = null, ch = null;
    // Сигнатура обработчика — (dx, dy, phase, start), где dx/dy это ПРИРАЩЕНИЕ с прошлого
    // pointermove (см. plan-canvas.js: `e.clientX - prev.x`), а НЕ сдвиг от начала жеста.
    // Поэтому копим accX/accY и каждый раз пересчитываем от снимка base — так не
    // накапливается дрейф округлений (тот же приём, что у переноса комнаты).
    R.canvas.setDragHandler((dx, dy, phase, start) => {
      const c = core(), p = c.project;
      const dm = (p.dims || []).find((x) => x.id === dimId) || null;
      const k = R.canvas.cmPerPx();
      if (phase === "start") {
        mode = null; hEl = null; ch = null;
        if (dm) {
          if (G().dist(start, dm.a) <= 22 * k) mode = "a";
          else if (G().dist(start, dm.b) <= 22 * k) mode = "b";
          else {
            const gm = G().dimGeom(dm);
            const cl = gm ? G().closestOnSeg(start, gm.A, gm.B) : { d: 1e9 };
            if (gm && Math.min(G().dist(start, gm.mid), cl.d) <= 26 * k) mode = "off";
          }
          if (mode) base = { a: { x: dm.a.x, y: dm.a.y }, b: { x: dm.b.x, y: dm.b.y }, off: Number(dm.off) || 0 };
        }
        if (!mode) {
          // не по выбранному размеру — АВТОМАТИЧЕСКИЕ: сначала подпись высоты (мелкая
          // цель у точки), потом цепочка (длинная линия вдоль стены)
          hEl = hLabelAt(start);
          if (hEl) { mode = "h"; const ho = hEl.hOff || {}; base = { x: ho.x || 0, y: ho.y || 0 }; }
          else {
            ch = chainAt(start);
            if (ch) { mode = "chain"; base = { off: ch.off }; }
            else return false;                     // не по размеру — жест остаётся панорамой
          }
        }
        accX = 0; accY = 0;
        c.commit();
        liveBegin(mode === "h" ? { els: [hEl.id] } : mode === "chain" ? { chains: [ch.roomId] } : { dims: [dm.id] });
        return;
      }
      if (phase === "move" && mode) {
        accX += dx; accY += dy;
        if (mode === "h") {
          hEl.hOff = { x: Math.round(base.x + accX), y: Math.round(base.y + accY) };
          renderSceneSoon(); return;
        }
        if (mode === "chain") {
          // вынос = проекция накопленного сдвига на нормаль стены (знак сохраняем —
          // протащив цепочку сквозь стену, честно переносим её на другую сторону)
          const room = roomById(ch.roomId);
          if (room) {
            room.wallDimOff = room.wallDimOff || [];
            room.wallDimOff[ch.i] = Math.round(base.off + accX * ch.nrm.x + accY * ch.nrm.y);
          }
          renderSceneSoon(); return;
        }
        if (mode === "off") {
          // вынос = проекция накопленного сдвига на нормаль отрезка (знак сохраняем —
          // размер честно перелетает на другую сторону, если протащить сквозь отрезок)
          const gm = G().dimGeom({ a: base.a, b: base.b, off: 0 });
          if (gm) dm.off = Math.round(base.off + accX * gm.n.x + accY * gm.n.y);
        } else {
          dm[mode] = { x: base[mode].x + accX, y: base[mode].y + accY };
        }
        renderSceneSoon();
      } else if (phase === "end" && mode) {
        if (mode === "h") {
          c.persist("hlabel-move"); renderScene(); sheetHLabel(hEl.id); mode = null; return;
        }
        if (mode === "chain") {
          c.persist("wall-dimoff"); renderScene(); sheetChain(ch.roomId, ch.i); mode = null; return;
        }
        if (mode !== "off") {
          const sp = G().snapSmart(p, dm[mode], p.settings.gridStep || 10, CFG.cornerSnapCm);
          dm[mode] = { x: sp.x, y: sp.y };
        }
        c.persist("dim-move");
        renderScene();
        const cur = dimById(dimId);
        if (cur) sheetDim(cur, { keepView: true }); // в шторке живое число выноса/длины (вид не дёргаем — его только что выбрали тягой)
        mode = null;
      }
    });
  }

  /* ---------- 📝 заметки и выноски на плане ----------
     Монтажная записка прямо на чертеже: «здесь штробить нельзя», «согласовать».
     На расчёт/трассировку не влияет вообще — чистая пометка для людей на объекте,
     поэтому попадает и в PDF (её ради этого и пишут). Стрелка-выноска НЕобязательна:
     без неё это просто подпись в точке, с ней — указывает на конкретное место. */
  function noteAt(w) {
    const p = G().floorScoped(core().project);
    const k = R.canvas.cmPerPx();
    let best = null;
    (p.notes || []).forEach((nt) => {
      const d = G().dist(w, { x: nt.x, y: nt.y });
      if (d <= 26 * k && (!best || d < best.d)) best = { d, nt };
    });
    return best ? best.nt : null;
  }
  function sheetNote(nt, opts) {
    const has = nt.ax != null && nt.ay != null;
    openSheet(`<div class="ep-plan-srow"><b>📝 Заметка</b></div>
      <div class="ep-plan-srow"><textarea id="ep-pr-nt" rows="3" maxlength="400" placeholder="Например: здесь штробить нельзя — несущая"
        data-pr-note="${esc(nt.id)}">${esc(nt.text || "")}</textarea></div>
      <div class="ep-plan-modehint">${has ? "Тяни кончик стрелки — он указывает на место. Саму заметку тоже можно двигать." : "Заметку можно двигать пальцем. «Выноска» добавит стрелку к нужной точке."}</div>
      <div class="ep-plan-srow ep-plan-sbtns ep-plan-actbar">
        <button type="button" class="ep-plan-tbtn ep-clickable" data-pr-notearrow="${esc(nt.id)}">${has ? "✕ Убрать выноску" : "➚ Выноска"}</button>
        <button type="button" class="ep-plan-tbtn ep-plan-danger ep-clickable" data-pr-notedel="${esc(nt.id)}">${T.del}</button>
        <button type="button" class="btn btn-primary ep-clickable" data-pr-cancel>${T.close}</button>
      </div>`);
    R.noteId = nt.id;
    enableNoteDrag(nt.id);
    setSheetObj("note", nt.id, () => { const n2 = (core().project.notes || []).find((x) => x.id === nt.id); if (!n2) return false; sheetNote(n2, { keepView: true }); return true; });
    if (!(opts && opts.keepView)) ensureVisibleAboveSheet(nt.ax != null ? boxOf([{ x: nt.x, y: nt.y }, { x: nt.ax, y: nt.ay }], 30) : { x: nt.x, y: nt.y });
  }
  // Тяга: за текст — вся заметка целиком (вместе со стрелкой), за кончик стрелки —
  // только он. Тот же veto-паттерн, что у балки/комнаты: жест НЕ на заметке
  // возвращает false и остаётся панорамой холста.
  function enableNoteDrag(noteId) {
    let mode = null, base = null, accX = 0, accY = 0, lifted = false;
    // (dx, dy, phase, start) с ПРИРАЩЕНИЕМ в dx/dy — см. комментарий у enableDimDrag.
    R.canvas.setDragHandler((dx, dy, phase, start) => {
      const c = core(), p = c.project;
      const nt = (p.notes || []).find((x) => x.id === noteId);
      if (!nt) return false;
      const k = R.canvas.cmPerPx();
      if (phase === "start") {
        if (nt.ax != null && G().dist(start, { x: nt.ax, y: nt.ay }) <= 22 * k) mode = "tip";
        else if (G().dist(start, { x: nt.x, y: nt.y }) <= 34 * k) mode = "all";
        else return false;                          // не по заметке — панорама
        base = { x: nt.x, y: nt.y, ax: nt.ax, ay: nt.ay };
        accX = 0; accY = 0;
        c.commit();
        // заметка целиком (текст со стрелкой) — жёсткий перенос, поднимаем копию;
        // тяга кончика стрелки меняет форму — там перерисовка через rAF, как раньше
        lifted = mode === "all" && liftNodes(["[data-nt=\"" + nt.id + "\"]"]);
        if (!lifted) liveBegin({ notes: [nt.id] });
        return;
      }
      if (phase === "move" && mode) {
        accX += dx; accY += dy;
        if (mode === "tip") { nt.ax = base.ax + accX; nt.ay = base.ay + accY; }
        else {
          nt.x = base.x + accX; nt.y = base.y + accY;
          if (base.ax != null) { nt.ax = base.ax + accX; nt.ay = base.ay + accY; }   // стрелка едет вместе
        }
        if (!(lifted && moveLiftBy(accX, accY))) renderSceneSoon();
      } else if (phase === "end" && mode) {
        const step = p.settings.gridStep || 10;
        if (mode === "tip") { nt.ax = G().snap(nt.ax, step); nt.ay = G().snap(nt.ay, step); }
        else {
          // округляем ТЕКСТ по сетке и тем же сдвигом двигаем кончик стрелки — иначе
          // стрелка остаётся на дробных координатах и за несколько тяг незаметно
          // расходится с заметкой
          const sx = G().snap(nt.x, step), sy = G().snap(nt.y, step);
          if (nt.ax != null) { nt.ax += sx - nt.x; nt.ay += sy - nt.y; }
          nt.x = sx; nt.y = sy;
        }
        if (lifted) { lifted = false; dropLiftNodes(); }
        c.persist("note-move");
        renderScene();
        mode = null;
      }
    });
  }
  function noteById(id) { return ((core().project || {}).notes || []).find((x) => x.id === id) || null; }

  /* ---------- длина стены ЧИСЛОМ (замерил лазером — вписал) ----------
     Ш/Г числом были только у ПРЯМОУГОЛЬНОЙ комнаты; у контурной/объединённой/
     разрезанной стены можно было только тянуть пальцем. Здесь список всех стен
     комнаты с их длинами: правишь число — стена встаёт ровно в размер (математика
     в G.setWallLength, см. её комментарий про протаскивание сдвига по контуру).
     Точки и проёмы на стенах ПРИЖИМАЮТСЯ к новой длине (offset клампится) — иначе
     розетка, стоявшая на 500-м сантиметре, повисла бы за краем укоротившейся стены. */
  function wallLenHtml(room) {
    const ws = G().walls(room);
    if (!ws.length) return "";
    return `<details class="ep-plan-walllens"><summary>📏 Длины стен (${ws.length})</summary>
      <div class="ep-plan-wlgrid">${ws.map((w) => `
        <label>№${w.n}<input type="number" inputmode="numeric" min="10" step="1" value="${Math.round(w.len)}"
          data-pr-wlen="${esc(room.id)}" data-pr-wli="${w.i}"></label>`).join("")}</div>
      <div class="ep-plan-modehint">Впиши длину — стена встанет в размер, соседние подстроятся. Точки на ней останутся на своих местах.</div>
    </details>`;
  }
  // комнаты того же этажа: проверка «до/после» у правки числом — по всему этажу (общая стена
  // может задеть соседей, а заранее не известно, каких)
  function floorRoomIds(p, room) {
    const fl = (room && room.floorId) || null;
    return (p.rooms || []).filter((r) => (r.floorId || null) === fl).map((r) => r.id);
  }
  function setWallLength(roomId, i, len) {
    const c = core(), p = c.project;
    const room = (p.rooms || []).find((r) => r.id === roomId);
    if (!room) return null;
    const next = G().setWallLength(room.points, i, len);
    if (!next) { flash("Так стену не изменить — попробуй другую или потяни угол."); return null; }
    // вершины, которые сдвинулись (все на ОДИН вектор, см. G.setWallLength): стены, у которых
    // сдвинулись оба конца, тянут за собой общие стены соседей — как при тяге пальцем
    const moved = [];
    let v = null;
    next.forEach((q, k) => { const dx = q.x - room.points[k].x, dy = q.y - room.points[k].y; if (Math.abs(dx) > 1e-6 || Math.abs(dy) > 1e-6) { moved.push(k); v = { x: dx, y: dy }; } });
    if (!moved.length) return room;
    const ids0 = floorRoomIds(p, room), before = G().geomProblems(p, ids0);
    c.commit();
    const shifted = shapeApply(p, shapeCtx(p, room, "shift", moved), v);
    const bad = G().newProblems(before, G().geomProblems(p, ids0));
    if (bad.length) { c.rollback(); flash(bad[0].msg + " — правка отменена."); return null; }
    c.persist("room-reshape"); // уже в AUTOREBUILD_ON — трассы пересчитаются сами
    if (shifted.length) flash(shiftedMsg(shifted));
    return room;
  }
  // публичная правка размеров прямоугольной комнаты (тесты, внешние вызовы): одна транзакция,
  // с той же проверкой «до/после», что и ✓ в карточке комнаты
  function resizeRoomRect(roomId, w, h) {
    const c = core(), p = c.project, room = (p.rooms || []).find((r) => r.id === roomId);
    if (!room || !G().isRect(room)) return false;
    const ids0 = floorRoomIds(p, room), before = G().geomProblems(p, ids0);
    c.commit();
    const shifted = resizeRect(p, room, w, h);
    const bad = G().newProblems(before, G().geomProblems(p, ids0));
    if (bad.length) { c.rollback(); flash(bad[0].msg + " — размеры не применены."); return false; }
    c.persist("room-edit");
    if (shifted.length) flash(shiftedMsg(shifted));
    return true;
  }
  // размеры прямоугольной комнаты числом: правая сторона едет на разницу ширины, нижняя — на
  // разницу глубины (левый верхний угол стоит, как и раньше). Тем же механизмом, что тяга
  // стены, — общая стена соседа едет вместе, точки и проёмы остаются на местах.
  function resizeRect(p, room, W, H) {
    const d = G().rectDims(room);
    if (!d) return [];
    const side = (key, val) => (room.points || []).map((q, k) => (Math.abs(q[key] - val) < 0.01 ? k : -1)).filter((k) => k >= 0);
    let shifted = [];
    if (Math.abs(W - d.w) > 0.01) { const right = side("x", d.x + d.w); if (right.length === 2) shifted = shifted.concat(shapeApply(p, shapeCtx(p, room, "shift", right), { x: W - d.w, y: 0 })); }
    if (Math.abs(H - d.h) > 0.01) { const bot = side("y", d.y + d.h); if (bot.length === 2) shifted = shifted.concat(shapeApply(p, shapeCtx(p, room, "shift", bot), { x: 0, y: H - d.h })); }
    return shifted;
  }
  // opts.keepView — перерисовать карточку, НЕ подводя вид (после тяги стены/угла: поля
  // размеров должны показать то, что получилось, а камеру пользователь только что выбрал сам)
  /* КОМПАКТНАЯ КАРТОЧКА КОМНАТЫ (аудит Астры, п. 16-17). Раньше все поля и пять кнопок шли
     одним столбцом, ✓ оказывалась за прокруткой, а над шторкой на телефоне оставалось около
     200 px плана. Теперь сразу видно то, что правят чаще всего: понятные команды «Перенести» и
     «Развёртка», подсказку, что стены и углы тянутся прямо на плане, название и размеры одной
     строкой, материал стен. Остальное (потолок, влажная зона, длины стен, общая толщина, копия,
     зеркало, удаление) — в «Ещё»; раскрытость «Ещё» помнится, пока открыт проект. «✓ Применить»
     и «✕ Закрыть» закреплены у нижнего края шторки и видны без прокрутки. Поля «Ещё» остаются в
     разметке и когда блок свёрнут — черновик и ✓ работают с ними как раньше. */
  function sheetRoom(room, opts) {
    const p = core().project;
    const isR = G().isRect(room), d = isR ? G().rectDims(room) : null;
    const wet = (room.zones || []).indexOf("wet") >= 0;
    const id = esc(room.id);
    openSheet(`<div class="ep-plan-srow ep-plan-cardhead" data-draft-scope="room:${id}"><b>${esc(room.name)}</b><span>· ${G().fmtArea(G().roomNetArea(p, room))}</span></div>
      <div class="ep-plan-srow ep-plan-ctxrow">
        <button type="button" class="ep-plan-chip ep-plan-ctx ep-clickable" data-pr-tomove="${id}" title="Тяни комнату целиком — поедет с точками, проёмами и мебелью">🧭 ${T.ctxMove}</button>
        <button type="button" class="ep-plan-chip ep-plan-ctx ep-clickable" data-pr-unfold="${id}" title="Развёртка стен этой комнаты во весь экран">📐 ${T.unfoldBtn}</button>
      </div>
      <div class="ep-plan-modehint">${T.roomCardHint}</div>
      <div class="ep-plan-roomgrid${isR ? "" : " is-poly"}">
        <label class="ep-plan-rgname">${T.name}<input id="ep-pr-rname" type="text" value="${esc(room.name)}" maxlength="40" data-pr-room="${id}" data-draft></label>
        ${isR ? `<label>${T.width}<input id="ep-pr-rw" type="number" inputmode="numeric" min="30" value="${Math.round(d.w)}" data-draft></label>
        <label>${T.depth}<input id="ep-pr-rh" type="number" inputmode="numeric" min="30" value="${Math.round(d.h)}" data-draft></label>` : ""}
      </div>
      ${isR ? `<details class="ep-plan-more">
        <summary>Свет по сетке</summary>
        <div class="ep-plan-morebody">
          <div class="ep-plan-srow ep-plan-s2">
            <label>Рядов<input type="number" inputmode="numeric" min="1" max="10" value="2" data-pr-rows></label>
            <label>В ряду<input type="number" inputmode="numeric" min="1" max="10" value="2" data-pr-cols></label>
          </div>
          <div class="ep-plan-modehint">По центрам равных ячеек от внутренних стен. Без привязки к линии.</div>
          <button type="button" class="ep-plan-tbtn ep-clickable" data-pr-lightgrid="${id}">Расставить светильники</button>
        </div></details>` : ""}
      ${isR ? "" : wallLenHtml(room)}
      <div class="ep-plan-srow ep-plan-matrow">${T.wallsLbl}
        ${(EP.Plan.Core.DEFAULTS.materials || []).map((m) => `<button type="button" class="ep-plan-chip ep-clickable ${(room.material || p.settings.wallMaterial) === m ? "on" : ""}" data-pr-mat="${esc(m)}" aria-pressed="${(room.material || p.settings.wallMaterial) === m ? "true" : "false"}">${esc(m)}</button>`).join("")}
      </div>
      <details class="ep-plan-more" data-pr-more="room"${R.moreOpen.room ? " open" : ""}>
        <summary>${T.moreRoom}</summary>
        <div class="ep-plan-morebody">
          <div class="ep-plan-srow ep-plan-s2">
            <label>${T.ceil}<input id="ep-pr-rc" type="number" inputmode="numeric" min="150" placeholder="${p.settings.ceilingHeight}" value="${room.height || ""}" data-draft></label>
          </div>
          <div class="ep-plan-srow"><label class="ep-plan-chk"><input id="ep-pr-wet" type="checkbox" ${wet ? "checked" : ""} data-draft> ${T.wet}</label></div>
          ${isR ? wallLenHtml(room) : ""}
          <div class="ep-plan-projset">
            <label>${T.thickProj}<input id="ep-pr-th" type="number" inputmode="numeric" min="4" value="${Math.round(p.settings.wallThickness || 10)}" data-draft></label>
            <div class="ep-plan-modehint">${T.thickProjHint}</div>
          </div>
          <button type="button" class="ep-plan-tbtn ep-clickable" data-pr-equipped="${id}">Копия с точками и проёмами</button>
          <div class="ep-plan-modehint">Сохраняются связи внутри комнаты. Линии, трассы, щиты, стояки и фото не копируются.</div>
          <div class="ep-plan-srow ep-plan-sbtns">
            <button type="button" class="ep-plan-tbtn ep-clickable" data-pr-dup="${id}">${T.dup}</button>
            <button type="button" class="ep-plan-tbtn ep-clickable" data-pr-mirror="${id}">${T.mirror}</button>
            <button type="button" class="ep-plan-tbtn ep-plan-danger ep-clickable" data-pr-delroom="${id}">${T.del}</button>
          </div>
        </div>
      </details>
      <div class="ep-plan-srow ep-plan-sbtns ep-plan-actbar">
        <button type="button" class="ep-plan-tbtn is-primary ep-clickable" data-pr-apply="${id}">${T.applyLbl}</button>
        <button type="button" class="ep-plan-tbtn ep-clickable" data-pr-close="${id}">${T.closeLbl}</button>
      </div>`);
    enableRoomDrag(room.id); // тяни углы/стены выбранной комнаты
    setSheetObj("room", room.id, () => { const r2 = (core().project.rooms || []).find((x) => x.id === room.id); if (!r2) return false; sheetRoom(r2, { keepView: true }); return true; });
    // в видимой части — вся комната вместе со стенами, а не только её центр
    if (!(opts && opts.keepView)) ensureVisibleAboveSheet(boxOf(room.points, (p.settings.wallThickness || 10) / 2 + 6));
  }
  function sheetUnderlay() {
    const u = core().project && core().project.underlay;
    const U = T.upl;
    if (!u) {
      openSheet(`<div class="ep-plan-srow ep-plan-sbtns">
        <button type="button" class="btn btn-primary ep-clickable" data-pr-upl-load>${U.load}</button></div>
        <input id="ep-pr-uplfile" type="file" accept="image/*" hidden>`);
      return;
    }
    const calibStage = R.calib.on ? (R.calib.b ? 2 : 1) : 0;
    openSheet(`<div class="ep-plan-srow"><b>Подложка</b></div>
      <div class="ep-plan-srow"><label class="ep-plan-range">${U.opacity}
        <input id="ep-pr-uplop" type="range" min="10" max="100" value="${Math.round((u.opacity == null ? 0.5 : u.opacity) * 100)}"></label></div>
      ${calibStage === 1 ? `<div class="ep-plan-srow">${U.calibHint}</div>` : ""}
      ${calibStage === 2 ? `<div class="ep-plan-srow ep-plan-s2">
        <label>${U.calibDist}<input id="ep-pr-calibd" type="number" inputmode="numeric" min="10" placeholder="напр. 300"></label>
        <button type="button" class="btn btn-primary ep-clickable" data-pr-calib-apply>${U.apply}</button></div>` : ""}
      <div class="ep-plan-srow ep-plan-sbtns">
        <button type="button" class="ep-plan-tbtn ep-clickable ${R.calib.on ? "on" : ""}" data-pr-calib>${U.calib}</button>
        <button type="button" class="ep-plan-tbtn ep-clickable ${R.umove ? "on" : ""}" data-pr-uplmove>${R.umove ? U.moveOn : U.move}</button>
        <button type="button" class="ep-plan-tbtn ep-plan-danger ep-clickable" data-pr-upldel>${U.del}</button>
      </div>
      <input id="ep-pr-uplfile" type="file" accept="image/*" hidden>`);
  }
  function beamAt(p, w, maxD) {
    let best = null;
    (G().floorScoped(p).beams || []).forEach((bm) => {
      const c = G().closestOnSeg(w, bm.a, bm.b);
      if (c.d <= Math.max(maxD, (bm.width || 20) / 2) && (!best || c.d < best.d)) best = { d: c.d, beam: bm };
    });
    return best && best.beam;
  }
  function sheetBeam(bm, opts) {
    const p = core().project;
    const mat = bm.material || p.settings.wallMaterial;
    openSheet(`<div class="ep-plan-srow"><b>${bm.kind === "lintel" ? "Перемычка" : "Балка/перегородка"}</b> · ${G().fmtLen(G().dist(bm.a, bm.b))}</div>
      <div class="ep-plan-srow">
        <button type="button" class="ep-plan-chip ep-clickable ${bm.kind !== "lintel" ? "on" : ""}" data-pr-beamkind="beam">Балка</button>
        <button type="button" class="ep-plan-chip ep-clickable ${bm.kind === "lintel" ? "on" : ""}" data-pr-beamkind="lintel">Перемычка</button>
        <label class="ep-plan-range" style="flex:0 0 120px">Толщина, см<input type="number" inputmode="numeric" min="3" data-pr-beamw="${esc(bm.id)}" value="${Math.round(bm.width || p.settings.wallThickness)}"></label>
      </div>
      <div class="ep-plan-srow">Материал:
        ${(EP.Plan.Core.DEFAULTS.partitionMaterials || []).map((m) => `<button type="button" class="ep-plan-chip ep-clickable ${mat === m ? "on" : ""}" data-pr-beammat="${esc(m)}">${esc(m)}</button>`).join("")}
      </div>
      <div class="ep-plan-modehint">Тяни синие концы, чтобы двигать. «Готово» — закрыть.</div>
      <div class="ep-plan-srow ep-plan-sbtns ep-plan-actbar">
        <button type="button" class="ep-plan-tbtn is-primary ep-clickable" data-pr-beamdone>${T.doneLbl}</button>
        <button type="button" class="ep-plan-tbtn ep-plan-danger ep-clickable" data-pr-beamdel="${esc(bm.id)}">✕ Удалить</button></div>`);
    R.selectedBeam = bm.id;
    enableBeamDrag();
    renderScene();
    setSheetObj("beam", bm.id, () => { const b2 = (core().project.beams || []).find((x) => x.id === bm.id); if (!b2) { clearBeamSel(); return false; } sheetBeam(b2, { keepView: true }); return true; });
    if (!(opts && opts.keepView)) ensureVisibleAboveSheet(boxOf([bm.a, bm.b], (bm.width || p.settings.wallThickness || 10) / 2 + 6));
  }
  // тянуть концы выбранной балки/перегородки пальцем
  function enableBeamDrag() {
    if (!R.canvas) return;
    let grabbed = null; // 'a' | 'b'
    R.canvas.setDragHandler((dx, dy, phase, start) => {
      const c = core(), bm = (c.project.beams || []).find((b) => b.id === R.selectedBeam);
      if (!bm) return;
      if (phase === "start") {
        const rr = Math.max(20, (bm.width || 20)) ;
        const da = G().dist(start, bm.a), db = G().dist(start, bm.b);
        grabbed = (da <= db ? "a" : "b");
        if (Math.min(da, db) > rr * 2) grabbed = null; // не по концу — не тянем
        if (!grabbed) return false; // жест остаётся панорамой
        core().commit();
        liveBegin({ beams: true, ops: ["beam:" + bm.id] });
        return;
      }
      if (phase === "move" && grabbed) {
        bm[grabbed] = { x: bm[grabbed].x + dx, y: bm[grabbed].y + dy };
        renderSceneSoon();
      } else if (phase === "end" && grabbed) {
        const step = c.project.settings.gridStep || 10;
        bm[grabbed] = G().snapPoint(bm[grabbed], step);
        c.persist("beam-move"); grabbed = null; renderScene();
      }
    });
  }
  function clearBeamSel() { R.selectedBeam = null; if (R.canvas) R.canvas.setDragHandler(null); }

  // ---------- вентшахта / мини-комната внутри комнаты (project.voids) ----------
  function voidAt(p, w) {
    return (G().floorScoped(p).voids || []).find((vd) => {
      const r = G().voidRect(vd);
      return w.x >= r.x1 && w.x <= r.x2 && w.y >= r.y1 && w.y <= r.y2;
    }) || null;
  }
  function sheetVoid(vd, opts) {
    const r = G().voidRect(vd);
    openSheet(`<div class="ep-plan-srow" data-draft-scope="void:${esc(vd.id)}"><b>${esc(vd.kind === "room" ? "Мини-комната" : "Вент. шахта")}</b></div>
      <div class="ep-plan-srow">
        <button type="button" class="ep-plan-chip ep-clickable ${vd.kind !== "room" ? "on" : ""}" data-pr-voidkind="shaft">Шахта</button>
        <button type="button" class="ep-plan-chip ep-clickable ${vd.kind === "room" ? "on" : ""}" data-pr-voidkind="room">Комната</button>
      </div>
      <div class="ep-plan-srow"><input id="ep-pr-vname" type="text" value="${esc(vd.name || "")}" maxlength="30" placeholder="Название" data-draft></div>
      <div class="ep-plan-srow ep-plan-s2">
        <label>${T.width}<input id="ep-pr-vw" type="number" inputmode="numeric" min="10" value="${Math.round(r.w)}" data-draft></label>
        <label>${T.depth}<input id="ep-pr-vh" type="number" inputmode="numeric" min="10" value="${Math.round(r.h)}" data-draft></label>
      </div>
      <div class="ep-plan-modehint">Тяни целиком, чтобы переместить.</div>
      <div class="ep-plan-srow ep-plan-sbtns ep-plan-actbar">
        <button type="button" class="ep-plan-tbtn is-primary ep-clickable" data-pr-voidapply="${esc(vd.id)}">${T.applyLbl}</button>
        <button type="button" class="ep-plan-tbtn ep-plan-danger ep-clickable" data-pr-voiddel="${esc(vd.id)}">${T.del}</button></div>`);
    R.selectedVoid = vd.id;
    enableVoidDrag();
    renderScene();
    setSheetObj("void", vd.id, () => { const v2 = (core().project.voids || []).find((x) => x.id === vd.id); if (!v2) { clearVoidSel(); return false; } sheetVoid(v2, { keepView: true }); return true; });
    if (!(opts && opts.keepView)) ensureVisibleAboveSheet({ x: r.x1 - 6, y: r.y1 - 6, w: r.w + 12, h: r.h + 12 });
  }
  function applyVoid(id) {
    const c = core(), vd = (c.project.voids || []).find((v) => v.id === id);
    if (!vd) return;
    // только изменённые поля (как у комнаты): шахту могли подвинуть тягой после отрисовки формы
    const fN = $("#ep-pr-vname"), fW = $("#ep-pr-vw"), fH = $("#ep-pr-vh");
    if ([fN, fW, fH].some(draftDirty)) {
      c.commit();
      if (draftDirty(fN)) vd.name = String(fN.value || "").trim() || (vd.kind === "room" ? "Комната" : "Шахта");
      if (draftDirty(fW) || draftDirty(fH)) {
        const r = G().voidRect(vd);
        const cx = (r.x1 + r.x2) / 2, cy = (r.y1 + r.y2) / 2;
        const wv = Math.max(10, (draftDirty(fW) && Number(fW.value)) || r.w);
        const hv = Math.max(10, (draftDirty(fH) && Number(fH.value)) || r.h);
        vd.a = { x: cx - wv / 2, y: cy - hv / 2 };
        vd.b = { x: cx + wv / 2, y: cy + hv / 2 };
      }
      c.persist("void-apply");
    }
    clearVoidSel(); closeSheet(); renderScene();
  }
  // тянуть весь прямоугольник целиком (без ресайза — размер только числом в редакторе)
  function enableVoidDrag() {
    if (!R.canvas) return;
    let vAcc = null;
    R.canvas.setDragHandler((dx, dy, phase, start) => {
      const c = core(), vd = (c.project.voids || []).find((v) => v.id === R.selectedVoid);
      if (!vd) return;
      if (phase === "start") {
        const r = G().voidRect(vd);
        if (start.x < r.x1 || start.x > r.x2 || start.y < r.y1 || start.y > r.y2) return false; // мимо — пан
        core().commit();
        vAcc = { x: 0, y: 0 };
        liftNodes(["[data-pl-void=\"" + vd.id + "\"]"]);
        return;
      }
      if (phase === "move") {
        vd.a = { x: vd.a.x + dx, y: vd.a.y + dy };
        vd.b = { x: vd.b.x + dx, y: vd.b.y + dy };
        if (vAcc) { vAcc.x += dx; vAcc.y += dy; }
        if (!(vAcc && moveLiftBy(vAcc.x, vAcc.y))) renderSceneSoon();
      } else if (phase === "end") {
        const step = c.project.settings.gridStep || 10;
        vd.a = G().snapPoint(vd.a, step); vd.b = G().snapPoint(vd.b, step);
        vAcc = null; dropLiftNodes();
        c.persist("void-move"); renderScene();
      }
    });
  }
  function clearVoidSel() { R.selectedVoid = null; if (R.canvas) R.canvas.setDragHandler(null); }

  // ---------- ручное редактирование трасс (Слой 4.1): тяга опорных точек / разворот угла ----------
  // Данные и хит-тест — в plan-routes.js (владелец p.routes); здесь — только выделение/тяга/UI,
  // тем же способом, что и у балки/пустоты (единственное место, где есть доступ к R.canvas).
  // палец попадает в то, что НАРИСОВАНО: пучок на экране раздвинут (EP.Plan.Bundle), поэтому
  // хит-тест идёт по отображаемой ломаной, а правка — по физической (routeToPhysical)
  function routeDisplay(id) {
    return R.canvas && EP.Plan.Render && EP.Plan.Render.routeDisplay ? EP.Plan.Render.routeDisplay(R.canvas, id) : null;
  }
  function routeToPhysical(rt, w, tol) {
    const d = rt && routeDisplay(rt.id);
    return d && EP.Plan.Bundle ? EP.Plan.Bundle.toPhysical(d, rt.points, w, tol) : w;
  }
  function routeAt(p, w, maxD) {
    return EP.Plan.Routes && EP.Plan.Routes.routeAt ? EP.Plan.Routes.routeAt(p, w, maxD,
      (rt) => { const d = routeDisplay(rt.id); return d ? d.pts : null; },
      (rt) => shownOnPlan("route", rt)) : null; // трасса скрытой линии/выключенного слоя тап не ловит
  }
  /* ---------- ТРАССА ТОЧКИ — ПРАВКА ПРЯМО ИЗ ЕЁ РЕДАКТОРА ----------
     Просьба «назначаю линию — сразу рисуется трасса, и по пути могу её редактировать»: пока
     открыт редактор точки, её собственная трасса (кабель от неё к щиту/предыдущей точке)
     выбрана — светится — и тянется пальцем по плану теми же жестами, что в карточке трассы
     (✏️ Ломать / ↔ Двигать). Редактор при этом не закрывается. Включается сам после
     назначения линии (трасса построена) или кнопкой «✏️ Править трассу» в редакторе.
     R.editorRoute — id ТОЧКИ, а не трассы: трассу могут пересобрать (автоперестройка, фоновый
     вычислитель), и выбранной становится её новая версия (resolveEditorRoute в renderScene).
     Снимается: закрытие шторки, тап мимо (clearRouteSel), смена режима, редактор другой точки. */
  function routeMid(rt) { return (rt && rt.points && rt.points[Math.floor((rt.points.length - 1) / 2)]) || null; }
  function ownRouteOf(elId) {
    const p = core().project, RT = EP.Plan.Routes;
    return p && RT && RT.ownRoute ? RT.ownRoute(p, elId) : null;
  }
  function armEditorRoute(elId) {
    const rt = ownRouteOf(elId);
    if (!rt || !R.canvas) { if (R.editorRoute === elId) disarmEditorRoute(); return false; }
    if (R.editorRoute !== elId) R.routeDragMode = "point"; // новая точка — тяга по умолчанию «Ломать»
    R.editorRoute = elId;
    R.selectedRoute = rt.id;
    R.selectedRouteTap = routeMid(rt);
    enableRouteDrag();
    return true;
  }
  function disarmEditorRoute() {
    if (!R.editorRoute) return;
    clearRouteSel();
  }
  function resolveEditorRoute() {
    const p = core().project; if (!p) return;
    const cur = (p.routes || []).find((r) => r.id === R.selectedRoute);
    if (cur && cur.fromId === R.editorRoute) return;
    const rt = ownRouteOf(R.editorRoute);
    if (rt) { R.selectedRoute = rt.id; R.selectedRouteTap = routeMid(rt); }
    else clearRouteSel();
  }
  // «🧵 Ещё…» из редактора точки — полная карточка трассы (↺ Авто, 🔄, 🧮) с возвратом к точке
  function openRouteFromEditor(elId) {
    const rt = ownRouteOf(elId);
    if (!rt) return false;
    R.editorRoute = null;
    sheetRoute(rt, null, { backEl: elId });
    return true;
  }
  function sheetRoute(rt, tapPos, opts) {
    const p = core().project;
    const circ = rt.circuitId ? (p.circuits || []).find((c) => c.id === rt.circuitId) : null;
    const len = G().polylineLen(rt.points || []);
    // «‹ К точке»: карточку открыли из редактора точки — помним, куда вернуться (перерисовка
    // той же трассы — смена режима тяги, разворот — возврат сохраняет)
    R.routeBackEl = opts && opts.backEl ? opts.backEl : (R.selectedRoute === rt.id ? R.routeBackEl : null);
    if (R.selectedRoute !== rt.id) R.routeDragMode = "point"; // новая трасса выбрана — сброс режима тяги на дефолт
    openSheet(`<div class="ep-plan-srow"><b>${T.routeTitle}</b>${circ ? ` · ${esc(circ.name)}` : ""} · ${G().fmtLen(len)}${rt.manual ? ` <span class="ep-plan-mshint">${T.routeManual}</span>` : ""}${R.routeBackEl ? `<span class="ep-plan-flex"></span><button type="button" class="ep-plan-mini ep-plan-back ep-clickable" data-prt2-back>‹ К точке</button>` : ""}</div>
      <div class="ep-plan-modehint">${R.routeDragMode === "segment" ? T.routeHintSeg : T.routeHintPoint}</div>
      <div class="ep-plan-srow ep-plan-sbtns">
        <button type="button" class="ep-plan-chip ep-clickable ${R.routeDragMode !== "segment" ? "on" : ""}" data-prt2-mode="point">${T.routeModePoint}</button>
        <button type="button" class="ep-plan-chip ep-clickable ${R.routeDragMode === "segment" ? "on" : ""}" data-prt2-mode="segment">${T.routeModeSegment}</button>
      </div>
      ${rt.manual || EP.Plan.Calc ? `<div class="ep-plan-srow ep-plan-sbtns">
        ${rt.manual ? `<button type="button" class="ep-plan-tbtn ep-clickable" data-prt2-auto="${esc(rt.id)}">${T.routeAuto}</button>` : ""}
        ${EP.Plan.Calc ? `<button type="button" class="ep-plan-tbtn ep-clickable" data-prt2-calc>${T.routeCalc}</button>` : ""}
      </div>` : ""}
      <div class="ep-plan-srow ep-plan-sbtns ep-plan-actbar">
        <button type="button" class="ep-plan-tbtn ep-clickable" data-prt2-flip>${T.routeFlip}</button>
        <button type="button" class="ep-plan-tbtn is-primary ep-clickable" data-prt2-done>${T.doneLbl}</button>
      </div>`);
    R.selectedRoute = rt.id;
    R.selectedRouteTap = tapPos || (rt.points && rt.points[Math.floor((rt.points.length - 1) / 2)]) || null;
    enableRouteDrag();
    renderScene();
    setSheetObj("route", rt.id, () => { const r2 = (core().project.routes || []).find((x) => x.id === rt.id); if (!r2) { clearRouteSel(); return false; } sheetRoute(r2, null); return true; });
    if (tapPos) ensureVisibleAboveSheet(tapPos);
  }
  function clearRouteSel() { R.selectedRoute = null; R.selectedRouteTap = null; R.editorRoute = null; R.routeBackEl = null; if (R.canvas) R.canvas.setDragHandler(null); }
  // разворачивает ближайший к последнему тапу прямой угол трассы (P->C->N сначала по
  // одной оси, потом по другой) в альтернативную вершину того же прямоугольника
  function flipNearestCorner() {
    const c = core(), rt = (c.project.routes || []).find((r) => r.id === R.selectedRoute);
    if (!rt || !R.selectedRouteTap || !rt.points || rt.points.length < 3) { toast(T.routeFlipNone); return; }
    let best = -1, bestD = Infinity;
    for (let i = 1; i < rt.points.length - 1; i++) {
      const d = G().dist(R.selectedRouteTap, rt.points[i]);
      if (d < bestD) { bestD = d; best = i; }
    }
    if (best < 0) { toast(T.routeFlipNone); return; }
    const flipped = G().flipOrthoCorner(rt.points[best - 1], rt.points[best], rt.points[best + 1]);
    if (!flipped) { toast(T.routeFlipNone); return; }
    c.commit();
    rt.points[best] = flipped;
    rt.manual = true;
    if (EP.Plan.Routes.recomputeThroughWalls) EP.Plan.Routes.recomputeThroughWalls(c.project, rt);
    c.persist("route-flip");
    R.selectedRouteTap = flipped;
    sheetRoute(rt, flipped);
  }
  // Тяга трассы — режим ВЫБИРАЕТСЯ ЯВНО кнопками в шторке (R.routeDragMode,
  // чипы «✏️ Ломать»/«↔ Двигать» в sheetRoute), а НЕ жестами (двойной тап/долгое
  // нажатие) — просьба пользователя: «лучше кнопку перетаскивания сделать, вместо
  // кликабельности... одна ломает линию и перетаскивает, а вторая... от угла до
  // угла отрезок носит». Раньше режим определялся жестом (двойной тап/долгое
  // нажатие вооружали segDrag) — конфликтовало с зумом по двойному тапу и было
  // неочевидно; теперь ЛЮБАЯ тяга по уже выбранной трассе идёт в режиме,
  // подсвеченном в шторке, без угадывания жеста.
  //  • routeDragMode="point" (дефолт): существующий излом (не концевые — те
  //    завязаны на позицию элемента/щита/распайки) двигаем; середина прямого
  //    участка — вставляем новый излом и тянем его в 2D. Мимо — жест остаётся
  //    паном (return false из "start").
  //  • routeDragMode="segment": хватаем ЦЕЛЫЙ прямой участок (сегмент между двумя
  //    изломами) и двигаем его как жёсткий отрезок ПЕРПЕНДИКУЛЯРНО себе — обе
  //    концевые точки сегмента едут на одинаковый перпендикулярный сдвиг, а
  //    соседние (перпендикулярные) сегменты просто удлиняются/укорачиваются, сохраняя
  //    прямые углы. Если участок упирается в КОНЦЕВУЮ точку трассы (анкер элемента/щита) —
  //    у неё вставляем короткий коннектор (копию анкера), чтобы сам анкер не двигать, а
  //    участок всё равно ехал прямым (полоса «до первого поворота», а где поворота нет —
  //    до анкера через новый коннектор). segDrag хранит индексы концов участка и нормаль.
  function enableRouteDrag() {
    if (!R.canvas) return;
    let grabbed = -1, segDrag = null;
    R.canvas.setDragHandler((dx, dy, phase, start) => {
      const c = core(), rt = (c.project.routes || []).find((r) => r.id === R.selectedRoute);
      if (!rt || !rt.points) return false;
      if (phase === "start") {
        const k = R.canvas.cmPerPx();
        const rr = Math.max(18 * k, 14);
        start = routeToPhysical(rt, start, rr);   // касание по нарисованной линии → по физической
        // ---- режим «Двигать» (R.routeDragMode==="segment"): тянем целый прямой участок ----
        if (R.routeDragMode === "segment") {
          let segI = -1, segD = rr;
          for (let i = 0; i < rt.points.length - 1; i++) {
            const cl = G().closestOnSeg(start, rt.points[i], rt.points[i + 1]);
            if (cl.d <= segD) { segD = cl.d; segI = i; }
          }
          if (segI < 0) return false; // мимо — пан
          core().commit();
          let a = segI, b = segI + 1;
          // Двигаем ВСЮ видимую прямую, а не кусок до ближайшей вершины: промежуточная
          // вершина на той же прямой (старые трассы, ручные правки) иначе оставалась на
          // месте, и сдвинутая часть уходила от неё косым хвостом (поймано живой тягой).
          // Такие вершины форму не меняют — убираем их внутри этой прямой.
          const P = rt.points, colin = EP.Plan.Routes.colinearMid;
          if (colin) {
            while (a >= 1 && colin(P[a - 1], P[a], P[b])) { P.splice(a, 1); a--; b--; }
            while (b <= P.length - 2 && colin(P[a], P[b], P[b + 1])) P.splice(b, 1);
          }
          // концевую точку (анкер) не двигаем — вставляем у неё коннектор-копию
          if (a === 0) { rt.points.splice(1, 0, { x: rt.points[0].x, y: rt.points[0].y }); a = 1; b = 2; }
          if (b === rt.points.length - 1) { rt.points.splice(b, 0, { x: rt.points[b].x, y: rt.points[b].y }); }
          const A = rt.points[a], B = rt.points[b];
          let sx = B.x - A.x, sy = B.y - A.y; const L = Math.hypot(sx, sy) || 1;
          segDrag = { a, b, nx: -sy / L, ny: sx / L }; // нормаль к участку
          grabbed = -2;
          liveBegin({ routes: [rt.id] });
          return;
        }
        // ---- режим «Ломать» (дефолт): излом или вставка излома ----
        let best = -1, bestD = rr;
        for (let i = 1; i < rt.points.length - 1; i++) {
          const d = G().dist(start, rt.points[i]);
          if (d <= bestD) { bestD = d; best = i; }
        }
        if (best >= 0) { grabbed = best; core().commit(); liveBegin({ routes: [rt.id] }); return; }
        let segI = -1, segD = rr, segPt = null;
        for (let i = 0; i < rt.points.length - 1; i++) {
          const cl = G().closestOnSeg(start, rt.points[i], rt.points[i + 1]);
          if (cl.d <= segD) { segD = cl.d; segI = i; segPt = cl; }
        }
        if (segI < 0) return false; // мимо — пан
        core().commit();
        rt.points.splice(segI + 1, 0, { x: segPt.x, y: segPt.y });
        grabbed = segI + 1;
        liveBegin({ routes: [rt.id] });
        return;
      }
      if (phase === "move" && grabbed === -2 && segDrag) {
        // проекция сдвига пальца на нормаль участка — обе концевые точки едут одинаково
        const pn = segDrag.nx * dx + segDrag.ny * dy;
        const A = rt.points[segDrag.a], B = rt.points[segDrag.b];
        A.x += segDrag.nx * pn; A.y += segDrag.ny * pn;
        B.x += segDrag.nx * pn; B.y += segDrag.ny * pn;
        renderSceneSoon();
      } else if (phase === "move" && grabbed >= 0) {
        rt.points[grabbed] = { x: rt.points[grabbed].x + dx, y: rt.points[grabbed].y + dy };
        renderSceneSoon();
      } else if (phase === "end" && grabbed === -2 && segDrag) {
        const step = c.project.settings.gridStep || 10;
        // к сетке — ТОЛЬКО по оси сдвига: у горизонтального участка y, у вертикального x.
        // Раньше округлялись обе координаты, и конец участка уезжал вдоль него на пару см
        // от соседней вершины — соседний отрезок становился косым (82 → 80 при соседе 82).
        const horiz = Math.abs(segDrag.ny) > 0.99, vert = Math.abs(segDrag.nx) > 0.99;
        [segDrag.a, segDrag.b].forEach((idx) => {
          const q = rt.points[idx];
          rt.points[idx] = { x: vert ? G().snap(q.x, step) : q.x, y: horiz ? G().snap(q.y, step) : q.y };
        });
        rt.manual = true;
        if (EP.Plan.Routes.recomputeThroughWalls) EP.Plan.Routes.recomputeThroughWalls(c.project, rt);
        R.selectedRouteTap = rt.points[segDrag.a];
        c.persist("route-dragseg"); grabbed = -1; segDrag = null;
        refreshSheetObj(); // длина в карточке трассы / в редакторе точки — по новой форме
        renderScene();
      } else if (phase === "end" && grabbed >= 0) {
        const step = c.project.settings.gridStep || 10;
        const P0 = rt.points[grabbed - 1], P1 = rt.points[grabbed + 1], raw = rt.points[grabbed];
        const oj = G().orthoJoint(P0, raw, P1);
        let q = { x: oj.lockedX ? oj.x : G().snap(oj.x, step), y: oj.lockedY ? oj.y : G().snap(oj.y, step) };
        // Магнит прямого угла вернул точку обратно на прямую соседей: зона магнита — треть
        // длины соседнего отрезка, и на длинном прямом участке излом, оттянутый на полметра,
        // молча вставал обратно (поймано живой тягой — «потянул, ничего не произошло»).
        // Тогда магнит не применяем: точка остаётся там, где её отпустили (по сетке).
        const colin = EP.Plan.Routes && EP.Plan.Routes.colinearMid;
        if (colin && colin(P0, q, P1)) q = { x: G().snap(raw.x, step), y: G().snap(raw.y, step) };
        // палец вернули на место — вершина на прямой лишняя, не оставляем её в трассе
        if (colin && colin(P0, q, P1)) { rt.points.splice(grabbed, 1); grabbed = Math.max(1, grabbed - 1); }
        else rt.points[grabbed] = q;
        rt.manual = true;
        if (EP.Plan.Routes.recomputeThroughWalls) EP.Plan.Routes.recomputeThroughWalls(c.project, rt);
        R.selectedRouteTap = rt.points[grabbed];
        c.persist("route-drag"); grabbed = -1;
        refreshSheetObj();
        renderScene();
      }
    });
  }

  /* ---------- ПРАВКА КОНТУРА: общая граница + проверка (аудит Астры, п. 1-2) ----------
     Один механизм на тягу стены/угла и на правку размеров числом:
     · стена — едет вся прямая: стены соседних комнат этого этажа на той же оси, что
       перекрываются с ней (G.lineWalls), двигаются вместе, а с ними концы перегородок,
       упирающиеся в эту стену, и щиты на ней. Раньше соседняя комната оставалась на месте,
       и комнаты наезжали друг на друга;
     · угол — вместе с ним едут совпадающие углы соседних комнат (G.coincidentVerts);
     · точки, проёмы и лента на изменившихся стенах остаются, где стояли (G.wallItemsRestore);
     · в конце — проверка: если правка добавила проблему геометрии (контур пересёк сам себя,
       проём не влез, проёмы наложились), она откатывается целиком, а над планом всплывает
       почему. Отмена правки — один шаг (commit делается один раз в начале). */
  // mode "shift": idx — свои вершины, которые сдвигаются на ОДИН вектор (тяга стены — её два
  // конца, длина стены числом — цепочка вершин, размеры прямоугольника — сторона). Стена, у
  // которой сдвигаются ОБА конца, едет целиком — за ней едут общие стены соседей, концы
  // перегородок на ней и щиты на ней. mode "corner": idx — один угол, с ним совпадающие углы.
  function shapeCtx(p, room, mode, idx) {
    const verts = new Map();
    const addV = (r, k) => { const key = r.id + "#" + k; if (!verts.has(key)) verts.set(key, { room: r, i: k }); };
    const pts = room.points || [], n = pts.length;
    const lines = [];
    if (mode === "corner") {
      addV(room, idx);
      G().coincidentVerts(p, room, pts[idx]).forEach((cv) => addV(cv.room, cv.i));
    } else {
      const own = new Set(idx);
      own.forEach((k) => addV(room, k));
      for (let k = 0; k < n; k++) {
        const j = (k + 1) % n;
        if (!own.has(k) || !own.has(j)) continue; // целиком едет стена, у которой сдвигаются оба конца
        const a = pts[k], b = pts[j], len = G().dist(a, b);
        if (len < 0.5) continue;
        const lw = G().lineWalls(p, room, a, b);
        lw.forEach((cw) => { addV(cw.room, cw.wall.i); addV(cw.room, (cw.wall.i + 1) % cw.room.points.length); });
        lines.push({
          a: { x: a.x, y: a.y }, b: { x: b.x, y: b.y }, d: { x: (b.x - a.x) / len, y: (b.y - a.y) / len },
          ivs: [[0, len]].concat(lw.map((cw) => [cw.s, cw.e])),
          walls: [G().wallById(p, room.id + ":" + k)].concat(lw.map((cw) => cw.wall))
        });
      }
    }
    const vs = [...verts.values()];
    const ids = [...new Set(vs.map((v) => v.room.id))];
    const ctx = {
      mode, room, ids, line: lines[0] || null,
      v0: vs.map((v) => ({ room: v.room, i: v.i, x: v.room.points[v.i].x, y: v.room.points[v.i].y })),
      beams: [], panels: [],
      items: G().wallItemsSnap(p, ids),
      before: G().geomProblems(p, ids)
    };
    // перегородки, упирающиеся концом в сдвигаемую стену, и щиты на ней — едут вместе с ней
    const fl = room.floorId || null, seenB = new Set(), seenP = new Set();
    lines.forEach((line) => {
      const nx = -line.d.y, ny = line.d.x, th = G().wallThOf(p, line.walls[0]);
      (p.beams || []).forEach((bm) => {
        if ((bm.floorId || null) !== fl) return;
        ["a", "b"].forEach((end) => {
          const q = bm[end], key = bm.id + end;
          if (seenB.has(key)) return;
          const dn = Math.abs((q.x - line.a.x) * nx + (q.y - line.a.y) * ny);
          const t = (q.x - line.a.x) * line.d.x + (q.y - line.a.y) * line.d.y;
          if (dn <= th / 2 + G().SHARED_TOL && line.ivs.some(([s0, e0]) => t >= s0 - 1 && t <= e0 + 1)) { seenB.add(key); ctx.beams.push({ bm, end, x: q.x, y: q.y }); }
        });
      });
      (p.panels || []).forEach((pn) => {
        if ((pn.floorId || null) !== fl || seenP.has(pn.id)) return;
        if (line.walls.some((w) => w && G().panelOnWall(p, w, pn))) { seenP.add(pn.id); ctx.panels.push({ pn, x: pn.x, y: pn.y }); }
      });
    });
    return ctx;
  }
  // shift: сдвиг v всех вершин (своих и соседей); corner: все совпадающие углы — в точку at
  function shapeApply(p, ctx, v, at) {
    if (ctx.mode === "shift") ctx.v0.forEach((q) => { q.room.points[q.i] = { x: q.x + v.x, y: q.y + v.y }; });
    else ctx.v0.forEach((q) => { q.room.points[q.i] = { x: at.x, y: at.y }; });
    if (v) {
      ctx.beams.forEach((b) => { b.bm[b.end] = { x: b.x + v.x, y: b.y + v.y }; });
      ctx.panels.forEach((b) => { b.pn.x = b.x + v.x; b.pn.y = b.y + v.y; });
    }
    return G().wallItemsRestore(p, ctx.items); // вещи, сдвинутые к краю укоротившейся стены
  }
  // «Розетка и ещё 2 — прежнее место оказалось за концом стены»: сказать, а не двигать молча
  function shiftedMsg(list) {
    if (!list || !list.length) return "";
    const TY = (EP.Plan.Elements && EP.Plan.Elements.TYPES) || {}, OT = (EP.Plan.Elements && EP.Plan.Elements.OPEN_TYPES) || {};
    const nm = (it) => it.k === "op" ? ((OT[it.o.kind] || {}).name || "Проём") : it.k === "led" ? "Лента" : ((TY[it.o.type] || {}).name || "Точка");
    return nm(list[0]) + (list.length > 1 ? " и ещё " + (list.length - 1) : "") + ": прежнее место оказалось за концом стены — сдвинуто к её краю.";
  }
  // итоговый сдвиг стены по нормали n на d: у осевой стены доводим её ОСЬ до ближайшего —
  // узла сетки или оси/угла другой комнаты рядом (не дальше полушага сетки: так совпадающие
  // на глаз стены совпадают точно, а мелкий сдвиг по-прежнему возможен — сетка всегда в
  // кандидатах). Вторую координату вершин не трогаем вовсе (раньше округлялись обе, и у
  // соседних стен, нарисованных не по сетке, уезжал угол).
  function snapWallShift(p, ctx, d, n) {
    const step = (p.settings && p.settings.gridStep) || 10;
    const ax = Math.abs(n.x) > 0.999 ? "x" : (Math.abs(n.y) > 0.999 ? "y" : null);
    if (!ax) { const ds = G().snap(d, step); return { x: n.x * ds, y: n.y * ds }; }
    const c0 = ctx.line.a[ax], want = c0 + (n[ax] > 0 ? 1 : -1) * d;
    let target = G().snap(want, step), bd = Math.abs(target - want);
    const moving = new Set(ctx.v0.map((q) => q.room.id + "#" + q.i));
    (G().floorScoped(p).rooms || []).forEach((r) => (r.points || []).forEach((q, k) => {
      if (moving.has(r.id + "#" + k)) return;
      const dd = Math.abs(q[ax] - want);
      if (dd <= step / 2 + 0.5 && dd <= bd) { bd = dd; target = q[ax]; }
    }));
    const v = { x: 0, y: 0 };
    v[ax] = target - c0;
    return v;
  }
  // проверить итог правки контура: появилась новая проблема — откатить (одним шагом, как и
  // не было), показать почему и вернуть false
  function shapeFinish(p, ctx, what, shifted) {
    const bad = G().newProblems(ctx.before, G().geomProblems(p, ctx.ids));
    if (bad.length) {
      core().rollback();
      vibrate([12, 40, 12]);
      flash(bad[0].msg + " — правка отменена.");
      return false;
    }
    core().persist(what || "room-reshape");
    if (shifted && shifted.length) flash(shiftedMsg(shifted));
    return true;
  }
  // живой слой тяги: все затронутые комнаты (своя + соседи по общей стене), перегородки, щиты
  function shapeLiveScope(ctx) {
    const ids = ctx.ids;
    const sc = { walls: ids, fills: ids, chains: ids, ops: ids, leds: ids, elOwners: ids };
    if (ctx.beams.length) sc.beams = true;
    if (ctx.panels.length) sc.panels = ctx.panels.map((b) => b.pn.id);
    return sc;
  }

  // тянуть УГЛЫ и СТЕНЫ выбранной комнаты: угол — форма, стена — сдвиг по нормали.
  // Если палец не попал ни в угол, ни в стену — жест панорамирует (return false).
  // dx/dy — ПРИРАЩЕНИЕ с прошлого шага: копим и считаем от снимка (без накопления дрейфа).
  function enableRoomDrag(roomId) {
    if (!R.canvas) return;
    let grab = null, ctx = null, acc = null; // grab: { kind: 'corner'|'wall', i, n?{x,y} }
    R.canvas.setDragHandler((dx, dy, phase, start) => {
      const c = core(), p = c.project, room = (p.rooms || []).find((r) => r.id === roomId);
      if (!room || (room.points || []).length < 3) return false;
      const pts = room.points;
      if (phase === "start") {
        const k = R.canvas.cmPerPx();
        const rCorner = 18 * k, rWall = 14 * k;
        grab = null;
        let bd = rCorner;
        pts.forEach((v, i) => { const d = G().dist(start, v); if (d <= bd) { bd = d; grab = { kind: "corner", i }; } });
        if (!grab) {
          let bw = rWall;
          G().walls(room).forEach((w) => {
            const cs = G().closestOnSeg(start, w.a, w.b);
            if (cs.d <= bw && cs.t > 0.12 && cs.t < 0.88) { // середина стены, не углы
              const len = w.len || 1;
              bw = cs.d;
              grab = { kind: "wall", i: w.i, n: { x: -(w.b.y - w.a.y) / len, y: (w.b.x - w.a.x) / len } };
            }
          });
        }
        if (!grab) return false;
        ctx = grab.kind === "corner" ? shapeCtx(p, room, "corner", grab.i) : shapeCtx(p, room, "shift", [grab.i, (grab.i + 1) % pts.length]);
        acc = { x: 0, y: 0 };
        c.commit();
        liveBegin(shapeLiveScope(ctx));
        return;
      }
      if (!grab || !ctx) return;
      if (phase === "move") {
        acc.x += dx; acc.y += dy;
        if (grab.kind === "corner") shapeApply(p, ctx, null, { x: ctx.v0[0].x + acc.x, y: ctx.v0[0].y + acc.y });
        else {
          const d = acc.x * grab.n.x + acc.y * grab.n.y; // проекция на нормаль — стена едет параллельно себе
          shapeApply(p, ctx, { x: grab.n.x * d, y: grab.n.y * d });
        }
        renderSceneSoon();
      } else if (phase === "end") {
        const step = p.settings.gridStep || 10;
        const shifted = grab.kind === "corner"
          ? shapeApply(p, ctx, null, G().snapPoint({ x: ctx.v0[0].x + acc.x, y: ctx.v0[0].y + acc.y }, step))
          : shapeApply(p, ctx, snapWallShift(p, ctx, acc.x * grab.n.x + acc.y * grab.n.y, grab.n));
        const moved = ctx.v0.some((q) => G().dist(q.room.points[q.i], q) > 0.01);
        const cx = ctx;
        grab = null; ctx = null; acc = null;
        if (!moved) { core().rollback(); renderScene(); return; } // отпустили на месте — правки не было
        shapeFinish(p, cx, "room-reshape", shifted);
        renderScene();
        const r2 = (core().project.rooms || []).find((r) => r.id === roomId);
        if (r2) sheetRoom(r2, { keepView: true }); // поля размеров — текущие, не те, что были до тяги
      }
    });
  }
  /* Шторка «🔣 Значки на плане» — открывается кнопкой в верхней панели приложения (видна только
     в открытом проекте). Четыре стиля, у каждого — образец; «Каталог» — символы из каталога
     обозначений владельца (drawCatalogEl в plan-render.js). Выбор пишется в проект, как и
     чипы «Значки» в шторке 🗂 Слои (один обработчик data-pr-symst). */
  const SYM_STYLES = [
    { id: "simple", name: "Простые", desc: "Цветной кружок с буквой — быстро читается на телефоне." },
    { id: "gost", name: "ГОСТ", desc: "Линейные обозначения ГОСТ 21.210 — для чертежа." },
    { id: "design", name: "Дизайн", desc: "Рамка с иконкой и выноска к стене, как в дизайн-проекте." },
    { id: "catalog", name: "Каталог", desc: "Символы из каталога Electric Pro: рамка механизма, клавиши, стрелки проходных, метки напряжения." }
  ];
  function symPreview(id) {
    const RD = EP.Plan.Render;
    if (id === "catalog" && RD && RD.drawCatalogEl && document.createElementNS) {
      const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      svg.setAttribute("viewBox", "0 0 228 34"); svg.setAttribute("class", "ep-plan-symprev");
      const g = document.createElementNS("http://www.w3.org/2000/svg", "g"); svg.appendChild(g);
      const items = [{ type: "socket" }, { type: "switch", keys: 2 }, { type: "switch", swKind: "pass" }, { type: "light" }, { type: "bra" }, { type: "internet" }, { type: "warmfloor" }, { type: "output24" }];
      items.forEach((it, i) => RD.drawCatalogEl(g, it, 14 + i * 28.5, 14, 1.25, 1.6, "currentColor", { mini: false }));
      return svg.outerHTML;
    }
    const sample = { simple: "● Р  ● В  ● С  ● И", gost: "◡ ⊸ ⊗ ◡И", design: "▣ Р  ▣ В  ▣ С  ▣ И" }[id] || "";
    return `<span class="ep-plan-symprevtxt">${sample}</span>`;
  }
  function sheetSymbols() {
    const p = core().project; if (!p) return;
    const st = p.settings.symbolStyle || "simple";
    openSheet(`<div class="ep-plan-srow"><b>🔣 Значки на плане</b><span class="ep-plan-flex"></span>
        <button type="button" class="ep-plan-mini ep-clickable" data-pr-symclose aria-label="Закрыть">✕</button></div>
      <div class="ep-plan-symlist">${SYM_STYLES.map((x) => `
        <button type="button" class="ep-plan-symcard ep-clickable${st === x.id ? " on" : ""}" data-pr-symst="${x.id}" data-pr-symsheet aria-pressed="${st === x.id}">
          <span class="ep-plan-symname">${st === x.id ? "✓ " : ""}${x.name}</span>
          <span class="ep-plan-symdesc">${x.desc}</span>
          ${symPreview(x.id)}
        </button>`).join("")}</div>
      <div class="ep-plan-srow ep-plan-hintrow">Выбор относится к этому проекту и идёт в PDF. На отдельных приборах в режиме «1:1» рисуется реальный габарит.</div>`);
  }
  function sheetLayers() {
    const p = core().project; if (!p) return;
    const st = p.settings.symbolStyle || "simple";
    openSheet(`<div class="ep-plan-srow"><b>${T.layersTitle}</b>
        <span class="ep-plan-flex"></span><button type="button" class="ep-plan-mini ep-clickable" data-sheet-fs aria-label="${T.sheetFs}">⛶</button></div>
      <div class="ep-plan-layers">${p.layers.map((l) => `
        <label class="ep-plan-chk"><input type="checkbox" data-pr-layer="${esc(l.id)}" ${l.visible !== false ? "checked" : ""}>
        <i class="ep-plan-dot" style="background:${esc(l.color)}"></i> ${esc(l.name)}</label>`).join("")}</div>
      <div class="ep-plan-srow">Значки:
        <button type="button" class="ep-plan-chip ep-clickable ${st === "simple" ? "on" : ""}" data-pr-symst="simple">Простые</button>
        <button type="button" class="ep-plan-chip ep-clickable ${st === "gost" ? "on" : ""}" data-pr-symst="gost">ГОСТ</button>
        <button type="button" class="ep-plan-chip ep-clickable ${st === "design" ? "on" : ""}" data-pr-symst="design">Дизайн</button>
        <button type="button" class="ep-plan-chip ep-clickable ${st === "catalog" ? "on" : ""}" data-pr-symst="catalog">Каталог</button>
      </div>
      <div class="ep-plan-srow ep-plan-s2">
        <label>Вынос размеров от стены, см<input id="ep-pr-dimoff" type="number" inputmode="numeric" min="0" max="200" step="5"
          value="${Math.round(p.settings.dimOffset >= 0 ? p.settings.dimOffset : 5)}" data-pr-chainoff></label>
      </div>
      <div class="ep-plan-srow ep-plan-hintrow">Насколько автоматическая размерная цепочка отодвинута от грани стены. На плотном плане её стоит вынести дальше.</div>
      <div class="ep-plan-srow ep-plan-sbtns">
        <button type="button" class="ep-plan-tbtn ep-clickable" data-pr-legend>📋 ${T.legendTitle}</button>
        <button type="button" class="btn btn-ghost ep-clickable" data-pr-cancel>${T.close}</button>
      </div>`);
  }

  // живая легенда «Условные обозначения» — те же типы точек, что использованы в проекте,
  // с подсчётом штук (переиспользует EP.Plan.Export.counts). В отличие от легенды в PDF
  // (чёрные ГОСТ-значки для печати) — здесь значок цветной, по цвету СЛОЯ (легенда
  // группируется по ТИПУ прибора, а не по линии QF), чтобы читалось на тёмной шторке.
  function sheetLegend() {
    const p = core().project; if (!p) return;
    const TY = (EP.Plan.Elements && EP.Plan.Elements.TYPES) || {};
    const layerColor = (lid) => ((p.layers || []).find((l) => l.id === lid) || {}).color || "#94a3b8";
    const rows = (EP.Plan.Export && EP.Plan.Export.counts) ? EP.Plan.Export.counts(p) : [];
    const line = (glyph, color, name, qty) =>
      `<div class="ep-leg-row"><span class="ep-leg-ic" style="background:${esc(color)}">${esc(glyph)}</span>` +
      `<span class="ep-leg-name">${esc(name)}</span><span class="ep-leg-qty">${qty != null ? qty + " шт." : ""}</span></div>`;
    let html = rows.map((c) => line(c.glyph, layerColor((TY[c.k] || {}).layer), c.name, c.qty)).join("");
    // проёмы/щиты/лента живут не в p.elements — добавляем отдельно
    const doorN = (p.openings || []).filter((o) => o.type === "door").length;
    if (doorN) html += line("Дв", "#94a3b8", "Дверь / проём", doorN);
    const winN = (p.openings || []).filter((o) => o.type === "window").length;
    if (winN) html += line("Ок", "#94a3b8", "Окно", winN);
    if ((p.panels || []).length) html += line("Щ", layerColor("power"), "Щит", (p.panels || []).length);
    if ((p.ledStrips || []).length) html += line("LED", layerColor("light"), "Светодиодная лента", (p.ledStrips || []).length);
    if (!html) html = `<div class="ep-plan-modehint">${T.legendEmpty}</div>`;
    openSheet(`<div class="ep-plan-srow"><b>📋 ${T.legendTitle}</b>
        <span class="ep-plan-flex"></span><button type="button" class="ep-plan-mini ep-clickable" data-sheet-fs aria-label="${T.sheetFs}">⛶</button>
        <button type="button" class="ep-plan-mini ep-clickable" data-pr-cancel>✕</button></div>
      <div class="ep-leg">${html}</div>`);
  }

  // ---------- действия ----------
  function createRect() {
    const name = ($("#ep-pr-name") || {}).value || "";
    const w = Math.max(CFG.minRoomCm, Number(($("#ep-pr-w") || {}).value) || R.pendingRect.w);
    const h = Math.max(CFG.minRoomCm, Number(($("#ep-pr-h") || {}).value) || R.pendingRect.h);
    const c = core();
    c.commit();
    const room = c.model.newRoom(G().rectPoints(R.pendingRect.x, R.pendingRect.y, w, h), name.trim() || undefined);
    c.project.rooms.push(room);
    c.persist("room-add");
    R.selectedRoomId = room.id;
    setMode("view"); sheetRoom(room);
  }
  function createPoly() {
    const name = ($("#ep-pr-name") || {}).value || "";
    if (!R.pendingPoly || R.pendingPoly.length < 3) { toast(T.polyNeed); return; }
    if (G().polySelfIntersects(R.pendingPoly)) { flash(T.polySelf); return; }
    const c = core();
    c.commit();
    const room = c.model.newRoom(R.pendingPoly.slice(), name.trim() || undefined);
    c.project.rooms.push(room);
    c.persist("room-add");
    R.selectedRoomId = room.id;
    setMode("view"); sheetRoom(room);
  }
  function applyRoom(id) {
    const c = core(), p = c.project, room = p.rooms.find((r) => r.id === id); if (!room) return;
    // пишем ТОЛЬКО поля, которые человек менял (draftDirty): остальные могут показывать уже
    // устаревшее значение (стену потянули, ↶ отменил правку) и не должны затирать модель
    const fName = $("#ep-pr-rname"), fCeil = $("#ep-pr-rc"), fTh = $("#ep-pr-th"), fW = $("#ep-pr-rw"), fH = $("#ep-pr-rh"), fWet = $("#ep-pr-wet");
    const dirty = [fName, fCeil, fTh, fW, fH, fWet].some(draftDirty);
    if (!dirty) { R.selectedRoomId = null; closeSheet(); if (R.canvas) R.canvas.setDragHandler(null); renderScene(); return; } // ✓ без правок — просто закрыть, без пустого шага ↶
    const ids0 = floorRoomIds(p, room), before = G().geomProblems(p, ids0);
    c.commit();
    if (draftDirty(fName) && String(fName.value || "").trim()) room.name = String(fName.value).trim();
    if (draftDirty(fCeil)) { const hv = Number(fCeil.value) || 0; room.height = hv >= 150 ? hv : null; }
    if (draftDirty(fTh)) { const thv = Number(fTh.value) || 0; if (thv >= 4) c.project.settings.wallThickness = thv; }
    let shifted = [];
    if (G().isRect(room) && (draftDirty(fW) || draftDirty(fH))) {
      // изменённый размер — из формы, нетронутый — из текущей модели (а не из устаревшей формы)
      const d0 = G().rectDims(room);
      const w = draftDirty(fW) ? (Number(fW.value) || 0) : d0.w, h = draftDirty(fH) ? (Number(fH.value) || 0) : d0.h;
      if (w >= CFG.minRoomCm && h >= CFG.minRoomCm) shifted = resizeRect(p, room, w, h);
    }
    if (draftDirty(fWet)) room.zones = fWet.checked ? ["wet"] : [];
    // размеры дали неверную геометрию (дверь не влезла в укоротившуюся стену и т.п.) —
    // не применяем ничего, карточка остаётся открытой с набранным, чтобы поправить
    const bad = G().newProblems(before, G().geomProblems(p, ids0));
    if (bad.length) { c.rollback(); flash(bad[0].msg + " — размеры не применены."); renderScene(); return; }
    c.persist("room-edit");
    if (shifted.length) flash(shiftedMsg(shifted));
    R.selectedRoomId = null; closeSheet(); if (R.canvas) R.canvas.setDragHandler(null);
    renderScene(); // ✓ — применить и закрыть вкладку
  }
  function placeLightGrid(room, rows, cols) {
    const c = core(), p = c.project;
    if (isLocked() || !room || !p.rooms.includes(room)) return false;
    const points = G().lightGrid(p,room,rows,cols);
    if (!points) return false;
    c.commit();
    for (const q of points) {
      const lamp = c.model.newElement("light", null, 0, room.height || p.settings.ceilingHeight, "light");
      lamp.floorId = room.floorId;
      lamp.params = q;
      p.elements.push(lamp);
    }
    c.persist("elem-add");
    return true;
  }
  function duplicateRoom(room, equipped) {
    const c = core(), p = c.project;
    if (isLocked() || !room || !p.rooms.includes(room)) return null;
    const box = G().bbox(room.points);
    if (!box || !box.w || !box.h) return null;
    const copy = c.model.newRoom([], room.name + " (копия)");
    copy.floorId = room.floorId;
    copy.material = room.material;
    for (const key of ["wallTh","wallMat","wallDimOff"]) {
      if (room[key]) copy[key] = JSON.parse(JSON.stringify(room[key]));
    }
    copy.height = room.height;
    copy.zones = (room.zones || []).slice();
    const others = p.rooms.filter(r => G().sameFloor(p,room,r));
    const gap = CFG.dupShiftCm, xStep = box.w + gap, yStep = box.h + gap;
    // Ищем рядом на этом этаже, затем гарантированно за его правой границей.
    const right = Math.max(...others.map(r => G().bbox(r.points)).filter(Boolean).map(b => b.x+b.w));
    const [dx,dy] = [[xStep,0],[0,yStep],[-xStep,0],[0,-yStep],[right+gap-box.x,0]].find(([x,y]) => {
      copy.points = room.points.map(q => ({ x: q.x+x, y: q.y+y }));
      return !others.some(r => G().roomsOverlap(copy,r));
    });
    const elements = [], openings = [];
    if (equipped) {
      const source = G().elementsInRoom(p,room.id).filter(e => e.type !== "relay" && e.type !== "riser");
      const ids = new Map(source.map(e => [e.id,c.uid("el")]));
      const wall = id => id && id.replace(room.id + ":", copy.id + ":");
      const openingIds = new Map();
      for (const op of p.openings) if (String(op.wallId).startsWith(room.id + ":")) {
        const id = c.uid("op");
        openingIds.set(op.id,id);
        openings.push({ ...op, id, wallId: wall(op.wallId), floorId: copy.floorId });
      }
      for (const e of source) {
        const item = c.model.newElement(e.type,wall(e.wallId),e.offset,e.height,e.layer);
        item.id = ids.get(e.id);
        item.floorId = copy.floorId;
        item.params = JSON.parse(JSON.stringify(e.params || {}));
        if (!e.wallId) { item.params.x += dx; item.params.y += dy; }
        if (e.type === "zigbee") delete item.params.number;
        // Только свойства устройства. Статус монтажа, фотографии и линия остаются у оригинала.
        for (const key of ["kind","keys","swKind","entryPost","blockVert","watt","phases","threeKind","led","wire","feed","data"]) {
          if (e[key] != null) item[key] = e[key];
        }
        if (e.reveal && openingIds.has(e.reveal.openingId)) {
          item.reveal = { openingId: openingIds.get(e.reveal.openingId), side: e.reveal.side };
        }
        item.chainNext = ids.get(e.chainNext) || null;
        for (let k=0; k<Math.max(e.keys || 1,(e.targetIds || []).length); k++) {
          const targets = G().targetIdsOf(e,k).map(t => ids.get(t)).filter(Boolean);
          if (targets.length) G().setKeyTargets(item,k,targets);
        }
        elements.push(item);
      }
    }
    c.commit();
    p.rooms.push(copy);
    p.elements.push(...elements);
    p.openings.push(...openings);
    c.persist("room-dup");
    return copy;
  }
  function dupRoom(id, equipped) {
    const p = core().project;
    const copy = duplicateRoom(p.rooms.find(r => r.id === id), equipped);
    if (!copy) return;
    R.selectedRoomId = copy.id;
    if (R.canvas) R.canvas.fit(G().projectBBox(p));
    sheetRoom(copy);
    renderScene();
  }
  function mirrorRoom(id) {
    const c = core(), room = c.project.rooms.find((r) => r.id === id); if (!room) return;
    c.commit(); G().mirrorRoom(room); c.persist("room-mirror");
  }
  function delRoom(id) {
    if (!confirm(T.confirmDelRoom)) return;
    const c = core();
    c.commit();
    c.project.rooms = c.project.rooms.filter((r) => r.id !== id);
    c.project.elements = c.project.elements.filter((e) => String(e.wallId || "").split(":")[0] !== id);
    c.persist("room-del");
    R.selectedRoomId = null;
    closeSheet(); if (R.canvas) R.canvas.setDragHandler(null);
  }

  // ---- объединение двух соприкасающихся комнат в одну (Г/Ш-образная без ручного контура) ----
  function onMergeTap(p, w) {
    const room = G().roomAt(p, w);
    if (!room) { toast(T.mergeTapRoom); return; }
    if (!R.mergeFirst) {
      R.mergeFirst = room.id;
      R.selectedRoomId = room.id;
      renderScene(); // ПЕРЕД правкой подсказки — иначе renderScene() сама сбросит текст на T.modeHint[R.mode]
      const hint = $("#ep-plan-modehint"); if (hint) hint.textContent = T.modeHint.mergeSecond;
      return;
    }
    if (room.id === R.mergeFirst) { R.mergeFirst = null; R.selectedRoomId = null; toast(T.mergeCancelled); renderScene(); return; }
    sheetMergeConfirm(R.mergeFirst, room.id);
  }
  // спрашивает — стереть общую стену совсем, оставить сплошной перегородкой
  // или перемычкой (балкой сверху проёма) на её месте
  function sheetMergeConfirm(aId, bId) {
    R.mergeFirst = null;
    R.mergePending = { a: aId, b: bId };
    openSheet(`<div class="ep-plan-srow"><b>${esc(T.mergeAskTitle)}</b></div>
      <div class="ep-plan-srow ep-plan-sbtns">
        <button type="button" class="ep-plan-tbtn ep-clickable" data-pr-mergemode="full">${esc(T.mergeFullBtn)}</button>
        <button type="button" class="ep-plan-tbtn ep-clickable" data-pr-mergemode="beam">${esc(T.mergeBeamBtn)}</button>
        <button type="button" class="ep-plan-tbtn ep-clickable" data-pr-mergemode="lintel">${esc(T.mergeLintelBtn)}</button>
      </div>
      <div class="ep-plan-modehint">${esc(T.mergeAskHint)}</div>
      <div class="ep-plan-srow ep-plan-sbtns"><button type="button" class="ep-plan-tbtn ep-plan-danger ep-clickable" data-pr-mergecancel>✕ ${esc(T.cancel)}</button></div>`);
    renderScene();
  }
  // переносит переопределения толщины/материала на стену объединённой комнаты от той
  // исходной комнаты (A или B), чья стена физически там была — иначе после слияния
  // все стены тихо съезжали бы на настройки проекта по умолчанию
  function inheritWallOverrides(mergedPts, roomA, roomB) {
    const wallTh = [], wallMat = [];
    const sources = [roomA, roomB].map((room) => ({ room, walls: G().walls(room) }));
    const n = mergedPts.length;
    for (let i = 0; i < n; i++) {
      const a = mergedPts[i], b = mergedPts[(i + 1) % n];
      const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      let best = null;
      sources.forEach(({ room, walls }) => walls.forEach((ww) => {
        const cl = G().closestOnSeg(mid, ww.a, ww.b);
        if (cl.d < 1 && (!best || cl.d < best.d)) best = { room, wi: ww.i, d: cl.d };
      }));
      if (best) {
        const th = best.room.wallTh && best.room.wallTh[best.wi];
        const mat = best.room.wallMat && best.room.wallMat[best.wi];
        if (th != null) wallTh[i] = th;
        if (mat != null) wallMat[i] = mat;
      }
    }
    return { wallTh, wallMat };
  }
  // ставит балку kind:kind ("beam" — сплошная перегородка, "lintel" — перемычка)
  // на месте каждого куска стены, погашенного слиянием — толщину/материал берёт
  // с той исходной стены (A или B), что там физически была.
  // ВАЖНО: roomA/roomB к этому моменту уже могут быть удалены из project.rooms
  // (см. вызов ниже) — поэтому переопределение читаем напрямую из room.wallTh/wallMat
  // по индексу стены (как inheritWallOverrides), а не через G.wallThOf/wallMatOf,
  // которые ищут владеющую комнату ЧЕРЕЗ project.rooms и не найдут её там.
  function addMergeLintels(project, goneSegs, roomA, roomB, kind) {
    if (!goneSegs || !goneSegs.length) return;
    const defTh = Math.max(4, (project.settings && project.settings.wallThickness) || 10);
    const defMat = (project.settings && project.settings.wallMaterial) || "Бетон";
    const sources = [roomA, roomB].map((room) => ({ room, walls: G().walls(room) }));
    project.beams = project.beams || [];
    goneSegs.forEach(([a, b]) => {
      if (G().dist(a, b) < 1) return;
      const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      let best = null;
      sources.forEach(({ room, walls }) => walls.forEach((ww) => {
        const cl = G().closestOnSeg(mid, ww.a, ww.b);
        if (cl.d < 5 && (!best || cl.d < best.d)) best = { room, wi: ww.i, d: cl.d };
      }));
      const th = best && best.room.wallTh && Number(best.room.wallTh[best.wi]);
      const mat = best && best.room.wallMat && best.room.wallMat[best.wi];
      project.beams.push(core().model.newBeam(a, b, kind, th >= 4 ? th : defTh, mat || defMat));
    });
  }
  // возвращает объединённую комнату при успехе, иначе null (с тостом причины);
  // opts.remnant: "beam" — на месте погашенной общей стены остаётся сплошная
  // перегородка, "lintel" — только перемычка (балка) сверху проёма, иначе
  // (null/undefined) — прежнее поведение: стена исчезает совсем
  // Проём и лента лежат на стене ОТРЕЗКОМ: при слиянии/разрезе их надо перевязывать по
  // ОБОИМ концам (оба на одной и той же новой стене), а не по середине — иначе дверь,
  // через которую прошёл разрез, вставала на одну половину и вылезала за край её стены, а
  // лента (её не перевязывал никто) оставалась ссылкой на удалённую комнату и пропадала.
  // walls — [{ww, room}]. Возвращает [{item, room, wall, a, b}] или null (какой-то отрезок
  // некуда положить целиком — операцию надо отменить).
  function spanRebind(p, items, walls) {
    const out = [];
    for (const x of items) {
      const ww = G().wallById(p, x.item.wallId);
      if (!ww) continue;
      const pa = G().pointAtOffset(ww, x.a), pb = G().pointAtOffset(ww, x.b);
      let best = null;
      walls.forEach((w) => {
        const ca = G().closestOnSeg(pa, w.ww.a, w.ww.b), cb = G().closestOnSeg(pb, w.ww.a, w.ww.b);
        if (ca.d < 5 && cb.d < 5 && (!best || ca.d + cb.d < best.d)) best = { d: ca.d + cb.d, room: w.room, wall: w.ww, ta: ca.t * w.ww.len, tb: cb.t * w.ww.len };
      });
      if (!best) return null;
      out.push({ item: x.item, room: best.room, wall: best.wall, a: Math.round(Math.min(best.ta, best.tb)), b: Math.round(Math.max(best.ta, best.tb)) });
    }
    return out;
  }
  function spanItems(p, owns) {
    return (p.openings || []).filter((op) => op.wallId && owns(op.wallId)).map((op) => ({ item: op, a: op.offset, b: op.offset + op.width }))
      .concat((p.ledStrips || []).filter((s) => s.wallId && owns(s.wallId)).map((s) => ({ item: s, a: s.offsetA, b: s.offsetB, led: true })));
  }
  function spanApply(binds) {
    binds.forEach((x) => {
      x.item.wallId = x.room.id + ":" + x.wall.i;
      if ("width" in x.item && !("offsetA" in x.item)) x.item.offset = x.a;
      else { x.item.offsetA = x.a; x.item.offsetB = x.b; }
    });
  }
  function mergeRooms(idA, idB, opts) {
    const c = core(), p = c.project;
    const roomA = (p.rooms || []).find((r) => r.id === idA);
    const roomB = (p.rooms || []).find((r) => r.id === idB);
    if (!roomA || !roomB || roomA.id === roomB.id) return null;
    const goneInfo = {};
    const mergedPts = G().mergeRoomPolygons(roomA.points, roomB.points, goneInfo);
    if (!mergedPts) { toast(T.mergeFail); return null; }

    // мировые позиции точек/проёмов на стенах A и B — считаем ДО перестройки геометрии,
    // пока старые стены ещё существуют в project
    const belongsToPair = (wallId) => { const rid = String(wallId || "").split(":")[0]; return rid === roomA.id || rid === roomB.id; };
    const els = (p.elements || []).filter((el) => el.wallId && belongsToPair(el.wallId));
    const spans = spanItems(p, belongsToPair);
    const elPos = els.map((el) => G().elemPoint(p, el));

    const newRoom = c.model.newRoom(mergedPts, roomA.name);
    newRoom.material = roomA.material || roomB.material || null;
    newRoom.height = roomA.height || roomB.height || null;
    if ((roomA.zones || []).indexOf("wet") >= 0 || (roomB.zones || []).indexOf("wet") >= 0) newRoom.zones = ["wet"];
    const inh = inheritWallOverrides(mergedPts, roomA, roomB);
    if (inh.wallTh.length) newRoom.wallTh = inh.wallTh;
    if (inh.wallMat.length) newRoom.wallMat = inh.wallMat;

    // если точка/проём стояли РОВНО на исчезающей общей стене — им больше некуда
    // приткнуться на новой комнате; сливать в таком виде небезопасно (потеряли бы
    // привязку), просим сначала убрать их с этого места
    const newWalls = G().walls(newRoom);
    const findNearWall = (pos) => {
      if (!pos) return null;
      let best = null;
      newWalls.forEach((ww) => { const cl = G().closestOnSeg(pos, ww.a, ww.b); if (cl.d < 5 && (!best || cl.d < best.d)) best = { wall: ww, cl }; });
      return best;
    };
    for (let i = 0; i < elPos.length; i++) if (!findNearWall(elPos[i])) { toast(T.mergeBlocked); return null; }
    const binds = spanRebind(p, spans, newWalls.map((ww) => ({ ww, room: newRoom })));
    if (!binds) { toast(T.mergeBlocked); return null; }

    c.commit();
    c.project.rooms = c.project.rooms.filter((r) => r.id !== roomA.id && r.id !== roomB.id);
    c.project.rooms.push(newRoom);
    els.forEach((el, i) => { const hit = findNearWall(elPos[i]); el.wallId = newRoom.id + ":" + hit.wall.i; el.offset = Math.round(hit.cl.t * hit.wall.len); });
    spanApply(binds);
    if (opts && (opts.remnant === "beam" || opts.remnant === "lintel")) addMergeLintels(c.project, goneInfo.gone, roomA, roomB, opts.remnant);
    c.persist("room-merge");
    return newRoom;
  }

  /* ---------- ✂ Разрез комнаты на две ----------
     Обратная операция к 🔗 «Объединить». Обвёл квартиру одним контуром — режешь её
     перегородками: два тапа поперёк комнаты, и получаются две комнаты с ОБЩЕЙ стеной
     (обе используют один и тот же отрезок разреза, поэтому разойтись не могут).
     Точки/проёмы старой комнаты перевязываются на ту из новых, у чьей стены они
     физически стоят — тот же приём, что у mergeRooms (мировые позиции считаются ДО
     перестройки геометрии). Если точка/проём попали РОВНО на линию разреза, они
     достанутся комнате, к стене которой ближе, — терять привязку нельзя.
     opts.remnant: "beam"|"lintel" — поставить на месте разреза перегородку/перемычку
     (как у слияния); без него разрез — просто новая общая стена двух комнат. */
  function splitRoom(roomId, a, b, opts) {
    const c = core(), p = c.project;
    const room = (p.rooms || []).find((r) => r.id === roomId);
    if (!room) return null;
    const res = G().splitRoomPolygon(room.points, a, b);
    if (!res) { toast(T.splitFail); return null; }

    // мировые позиции точек/проёмов ДО перестройки
    const els = (p.elements || []).filter((el) => el.wallId && String(el.wallId).split(":")[0] === room.id);
    const spans = spanItems(p, (wid) => String(wid).split(":")[0] === room.id);
    const elPos = els.map((el) => G().elemPoint(p, el));

    const mk = (pts, name) => {
      const r = c.model.newRoom(pts, name);
      r.material = room.material || null;
      r.height = room.height || null;
      if ((room.zones || []).indexOf("wet") >= 0) r.zones = ["wet"];
      return r;
    };
    const rA = mk(res.a, room.name);
    const rB = mk(res.b, (room.name || T.room) + " 2");
    const walls = G().walls(rA).map((ww) => ({ ww, room: rA })).concat(G().walls(rB).map((ww) => ({ ww, room: rB })));
    const findNearWall = (pos) => {
      if (!pos) return null;
      let best = null;
      walls.forEach((x) => { const cl = G().closestOnSeg(pos, x.ww.a, x.ww.b); if (cl.d < 5 && (!best || cl.d < best.cl.d)) best = { room: x.room, wall: x.ww, cl }; });
      return best;
    };
    for (let i = 0; i < elPos.length; i++) if (!findNearWall(elPos[i])) { toast(T.splitBlocked); return null; }
    const binds = spanRebind(p, spans, walls);
    if (!binds) { toast(T.splitBlocked); return null; }

    c.commit();
    p.rooms = p.rooms.filter((r) => r.id !== room.id);
    p.rooms.push(rA, rB);
    els.forEach((el, i) => { const hit = findNearWall(elPos[i]); el.wallId = hit.room.id + ":" + hit.wall.i; el.offset = Math.round(hit.cl.t * hit.wall.len); });
    spanApply(binds);
    if (opts && (opts.remnant === "beam" || opts.remnant === "lintel")) {
      const bm = c.model.newBeam(res.cut[0], res.cut[1]);
      bm.kind = opts.remnant;
      bm.width = Math.round(G().wallThOf(p, G().walls(rA)[0]) || p.settings.wallThickness || 10);
      p.beams.push(bm);
    }
    c.persist("room-split");
    return { a: rA, b: rB };
  }
  function splitPreview() {
    const sp = R.split;
    if (!sp || !sp.a) { R.draft = { points: [] }; renderScaled(); return; }
    R.draft.points = sp.b ? [sp.a, sp.b] : [sp.a];
    renderScaled();
  }
  function sheetSplit() {
    const sp = R.split;
    if (!sp || !sp.roomId) return;
    const p = core().project, room = (p.rooms || []).find((r) => r.id === sp.roomId);
    const res = (sp.a && sp.b && room) ? G().splitRoomPolygon(room.points, sp.a, sp.b) : null;
    const areas = res ? `${G().fmtArea(Math.abs(G().area(res.a)))} + ${G().fmtArea(Math.abs(G().area(res.b)))}` : "";
    openSheet(`<div class="ep-plan-srow"><b>✂ Разрез</b>${room ? " · " + esc(room.name) : ""}${areas ? " · " + areas : ""}</div>
      <div class="ep-plan-modehint">${sp.b ? "Разрез намечен. Что поставить на его месте?" : "Тапни на противоположной стене комнаты."}</div>
      ${sp.b ? `<div class="ep-plan-srow ep-plan-sbtns">
        <button type="button" class="btn btn-primary ep-clickable" data-pr-split-go="">${res ? "✓ Разрезать" : "✕ Так не выйдет"}</button>
        <button type="button" class="ep-plan-tbtn ep-clickable" data-pr-split-go="beam">＋ Перегородка</button>
        <button type="button" class="ep-plan-tbtn ep-clickable" data-pr-split-go="lintel">＋ Перемычка</button>
      </div>` : ""}
      <div class="ep-plan-srow ep-plan-sbtns">
        <button type="button" class="btn btn-ghost ep-clickable" data-pr-cancel>${T.cancel}</button>
      </div>`);
  }
  function splitGo(remnant) {
    const sp = R.split;
    if (!sp || !sp.a || !sp.b || !sp.roomId) return;
    const res = splitRoom(sp.roomId, sp.a, sp.b, remnant ? { remnant } : null);
    if (!res) return;
    R.split = null; R.draft = { points: [] };
    R.selectedRoomId = res.a.id;
    setMode("view"); sheetRoom(res.a);
  }
  function loadUnderlayFile(file) {
    const rd = new FileReader();
    rd.onload = () => {
      const img = new Image();
      img.onload = () => {
        const maxSide = 1600, k = Math.min(1, maxSide / Math.max(img.width, img.height));
        const cv = document.createElement("canvas");
        cv.width = Math.round(img.width * k); cv.height = Math.round(img.height * k);
        cv.getContext("2d").drawImage(img, 0, 0, cv.width, cv.height);
        const c = core();
        c.commit();
        const scale = 800 / cv.width; // старт: ширина фото = 8 м, дальше калибровка
        c.project.underlay = {
          imageDataUri: cv.toDataURL("image/jpeg", 0.82),
          nw: cv.width, nh: cv.height, scale,
          x: -cv.width * scale / 2, y: -cv.height * scale / 2, opacity: 0.5
        };
        c.persist("underlay-add");
        R.canvas.fit(G().projectBBox(c.project));
        sheetUnderlay();
      };
      img.src = String(rd.result || "");
    };
    rd.readAsDataURL(file);
  }
  function applyCalib() {
    const c = core(), u = c.project.underlay;
    const real = Number(($("#ep-pr-calibd") || {}).value) || 0;
    if (!u || !R.calib.a || !R.calib.b || real < 10) return;
    const measured = G().dist(R.calib.a, R.calib.b);
    if (measured < 1) return;
    c.commit();
    const k = real / measured;
    u.scale *= k;
    u.x = (u.x || 0) * k; u.y = (u.y || 0) * k; // масштабируем вокруг начала координат
    c.persist("underlay-calib");
    R.calib = { on: false, a: null, b: null }; R.ruler = { a: null, b: null };
    R.canvas.fit(G().projectBBox(c.project));
    sheetUnderlay();
  }

  // ---------- события ----------
  // раскрыт ли «Ещё» в карточке: событие toggle НЕ всплывает — ловим в фазе перехвата
  document.addEventListener("toggle", (e) => {
    const d = e.target;
    if (d && d.matches && d.matches("details[data-pr-more]")) R.moreOpen[d.getAttribute("data-pr-more")] = !!d.open;
  }, true);
  document.addEventListener("click", (e) => {
    if (!R.active) return;
    const t = e.target; let el;
    if (t.closest("[data-sheet-collapse]")) { toggleSheetCollapsed(); return; }
    if ((el = t.closest("[data-plan-mode]"))) {
      const m = el.getAttribute("data-plan-mode");
      if (m === "wall") { qbTrack("wall"); return sheetPickRoomForUnfold(); } // не режим — сразу список комнат
      return setMode(m);
    }
    if (t.closest("[data-qb-edit]")) return sheetQuickbar();
    if (t.closest("[data-qb-close]")) { closeSheet(); return; }
    if ((el = t.closest("[data-qb-pin]"))) {
      const id = el.getAttribute("data-qb-pin");
      const i = QB.pinned.indexOf(id);
      if (i === -1) QB.pinned.push(id); else QB.pinned.splice(i, 1);
      qbSave(); renderQuickbar(); sheetQuickbar();
      return;
    }
    if (t.closest("[data-qb-reset]")) { QB.mru = []; QB.pinned = ["view"]; qbSave(); renderQuickbar(); sheetQuickbar(); return; }
    if (t.closest("[data-plan-layers]")) return sheetLayers();
    // общая кнопка «во весь экран» шторки — используется ЛЮБЫМ модулем слоёв 2-6
    // (Расчёт/Трассы/Проверки/Слои и т.п.), поэтому обработчик один здесь, а не в каждом
    if (t.closest("[data-sheet-fs]")) return toggleSheetFullscreen();
    if (t.closest("[data-plan-fit]")) { if (R.canvas) R.canvas.fit(G().projectBBox(core().project), null, { animate: true }); return; }
    if (t.closest("[data-pr-cancel]")) { setMode(R.mode === "underlay" ? "view" : R.mode); return; }
    if (t.closest("[data-pr-create-rect]")) return createRect();
    if (t.closest("[data-pr-create-rect2]")) return createRectFromPoint();
    if (t.closest("[data-pr-attach-go]")) return attachGo();
    if ((el = t.closest("[data-pr-split-go]"))) return splitGo(el.getAttribute("data-pr-split-go"));
    if ((el = t.closest("[data-pr-dimdel]"))) {
      const c = core(), id = el.getAttribute("data-pr-dimdel");
      c.commit();
      c.project.dims = (c.project.dims || []).filter((x) => x.id !== id);
      c.persist("dim-del");
      R.selectedDimId = null; closeSheet(); renderScene(); return;
    }
    if ((el = t.closest("[data-pr-dimflip]"))) {
      const c = core(), dm = dimById(el.getAttribute("data-pr-dimflip"));
      if (!dm) return;
      c.commit(); dm.off = -(Number(dm.off) || 0); c.persist("dim-flip");
      renderScene(); sheetDim(dm); return;
    }
    if ((el = t.closest("[data-pr-wdimflip]"))) {
      const [rid0, i0] = el.getAttribute("data-pr-wdimflip").split("|");
      const room = roomById(rid0), i = Number(i0) || 0;
      if (room) setWallDimOff(rid0, i, -G().wallDimOffOf(core().project, G().walls(room)[i]));
      sheetChain(rid0, i); return;
    }
    if ((el = t.closest("[data-pr-wdimreset]"))) {
      const [rid0, i0] = el.getAttribute("data-pr-wdimreset").split("|");
      setWallDimOff(rid0, Number(i0) || 0, null);   // назад на общий settings.dimOffset
      sheetChain(rid0, Number(i0) || 0); return;
    }
    if ((el = t.closest("[data-pr-hoffreset]"))) {
      const c = core(), id = el.getAttribute("data-pr-hoffreset");
      const e2 = (c.project.elements || []).find((x) => x.id === id);
      if (e2) { c.commit(); delete e2.hOff; c.persist("hlabel-move"); renderScene(); }
      sheetHLabel(id); return;
    }
    if ((el = t.closest("[data-pr-notedel]"))) {
      const c = core(), id = el.getAttribute("data-pr-notedel");
      c.commit();
      c.project.notes = (c.project.notes || []).filter((x) => x.id !== id);
      c.persist("note-del");
      R.noteId = null; closeSheet(); renderScene(); return;
    }
    if ((el = t.closest("[data-pr-notearrow]"))) {
      const c = core(), nt = noteById(el.getAttribute("data-pr-notearrow"));
      if (!nt) return;
      c.commit();
      if (nt.ax != null) { nt.ax = null; nt.ay = null; }
      else { nt.ax = nt.x + 90; nt.ay = nt.y + 70; }   // стрелка появляется рядом — дальше тянут пальцем
      c.persist("note-arrow");
      renderScene(); sheetNote(nt); return;
    }
    if (t.closest("[data-pr-aflip]")) { if (R.attach) { attachRead(); R.attach.flip = !R.attach.flip; attachPreview(); sheetAttach(); } return; }
    if ((el = t.closest("[data-pr-rdir]"))) { R.rectDir = el.getAttribute("data-pr-rdir"); rectPreview(); sheetRectFromPoint(); return; }
    if (t.closest("[data-pr-create-poly]")) return createPoly();
    if ((el = t.closest("[data-pr-pdir]"))) return polyDirAdd(el.getAttribute("data-pr-pdir"));
    if (t.closest("[data-pr-pundo]")) { R.draft.points.pop(); renderScaled(); if (R.draft.points.length) sheetPolyDraft(); else closeSheet(); return; }
    if (t.closest("[data-pr-pclosepoly]")) {
      if (R.draft.points.length >= 3) {
        if (G().polySelfIntersects(R.draft.points)) { flash(T.polySelf); return; }
        R.pendingPoly = R.draft.points.slice(); sheetCreatePoly();
      }
      return;
    }
    if ((el = t.closest("[data-pr-symst]"))) {
      const c = core(); c.commit();
      c.project.settings.symbolStyle = el.getAttribute("data-pr-symst");
      c.persist("symbol-style"); if (el.hasAttribute("data-pr-symsheet")) sheetSymbols(); else sheetLayers(); renderScene();
      return;
    }
    if (t.closest("[data-pr-legend]")) return sheetLegend();
    if ((el = t.closest("[data-pr-mat]"))) {
      const c = core(), room = c.project.rooms.find((r) => r.id === R.selectedRoomId);
      // материал применяется сразу, но набранное в карточке (название, размеры) не теряется:
      // перерисовка той же карточки переносит черновик (putForm, аудит Астры п. 7)
      if (room) { c.commit(); room.material = el.getAttribute("data-pr-mat"); c.persist("room-mat"); sheetRoom(room, { keepView: true }); renderScene(); }
      return;
    }
    if ((el = t.closest("[data-pr-apply]"))) return applyRoom(el.getAttribute("data-pr-apply"));
    // «✕ Закрыть» — без записи: набранное в карточке отбрасывается
    if (t.closest("[data-pr-symclose]")) { closeSheet(); return; }
    if (t.closest("[data-pr-close]")) { R.selectedRoomId = null; closeSheet(); if (R.canvas) R.canvas.setDragHandler(null); renderScene(); return; }
    // «🧭 Перенести» из карточки — тот же режим, что кнопка 🧭 тулбара, сразу с этой комнатой
    if ((el = t.closest("[data-pr-tomove]"))) {
      const room = (core().project.rooms || []).find((r) => r.id === el.getAttribute("data-pr-tomove"));
      if (!room) return;
      setMode("movroom");
      R.selectedRoomId = room.id; R.mvLast = null;
      sheetMoveRoom(room, { keepView: true });
      return;
    }
    if ((el = t.closest("[data-pr-unfold]"))) {
      const rid = el.getAttribute("data-pr-unfold");
      const room2 = (core().project.rooms || []).find((r) => r.id === rid);
      if (room2 && EP.Plan.Unfold) EP.Plan.Unfold.open(rid + ":0", true);
      return;
    }
    if ((el = t.closest("[data-pr-pickunfold]"))) {
      const rid = el.getAttribute("data-pr-pickunfold");
      closeSheet();
      if (EP.Plan.Unfold) EP.Plan.Unfold.open(rid + ":0", true);
      return;
    }
    if ((el = t.closest("[data-pr-equipped], [data-pr-lightgrid], [data-pr-dup]"))) {
      if (isLocked()) return;
      if (draftCapture(sheet()).size) return flash("Сначала примени изменения комнаты.");
      if (el.hasAttribute("data-pr-equipped")) return dupRoom(el.getAttribute("data-pr-equipped"),true);
      if (el.hasAttribute("data-pr-lightgrid")) {
        const room = core().project.rooms.find(r => r.id === el.getAttribute("data-pr-lightgrid"));
        const rows = Number(sheet().querySelector("[data-pr-rows]").value);
        const cols = Number(sheet().querySelector("[data-pr-cols]").value);
        if (!placeLightGrid(room,rows,cols)) return flash("Проверь целые числа от 1 до 10 и свободное место. Сетка не добавлена.");
        closeSheet(); renderScene(); flash("Добавлено светильников: " + rows*cols);
        return;
      }
    }
    if ((el = t.closest("[data-pr-dup]"))) return dupRoom(el.getAttribute("data-pr-dup"));
    if ((el = t.closest("[data-pr-mirror]"))) return mirrorRoom(el.getAttribute("data-pr-mirror"));
    if ((el = t.closest("[data-pr-delroom]"))) return delRoom(el.getAttribute("data-pr-delroom"));
    if (t.closest("[data-pr-upl-load]")) { const f = $("#ep-pr-uplfile"); if (f) { f.onchange = () => { if (f.files && f.files[0]) loadUnderlayFile(f.files[0]); }; f.click(); } return; }
    if (t.closest("[data-pr-upldel]")) { const c = core(); if (c.project.underlay) { c.commit(); c.project.underlay = null; c.persist("underlay-del"); } setMove(false); sheetUnderlay(); return; }
    if (t.closest("[data-pr-uplmove]")) { setMove(!R.umove); sheetUnderlay(); return; }
    if (t.closest("[data-pr-calib]")) { R.calib = R.calib.on ? { on: false, a: null, b: null } : { on: true, a: null, b: null }; R.ruler = { a: null, b: null }; setMove(false); sheetUnderlay(); renderScaled(); return; }
    if (t.closest("[data-pr-calib-apply]")) return applyCalib();
    if ((el = t.closest("[data-pr-beamkind]"))) {
      const c = core(), bm = (c.project.beams || []).find((b) => b.id === R.selectedBeam);
      if (bm) { c.commit(); bm.kind = el.getAttribute("data-pr-beamkind"); c.persist("beam-kind"); sheetBeam(bm); }
      return;
    }
    if ((el = t.closest("[data-pr-beammat]"))) {
      const c = core(), bm = (c.project.beams || []).find((b) => b.id === R.selectedBeam);
      if (bm) {
        c.commit(); bm.material = el.getAttribute("data-pr-beammat");
        const th = (EP.Plan.Core.DEFAULTS.partitionThickness || {})[bm.material];
        if (th) bm.width = th;
        c.persist("beam-mat"); sheetBeam(bm);
      }
      return;
    }
    if ((el = t.closest("[data-pr-mvnudge]"))) {
      const p = core().project, step = (p.settings && p.settings.gridStep) || 10;
      const dir = el.getAttribute("data-pr-mvnudge");
      const d = { l: [-step, 0], r: [step, 0], u: [0, -step], d: [0, step] }[dir] || [0, 0];
      const dd = moveRoom(R.selectedRoomId, d[0], d[1], { raw: true }); // стрелка = ровно шаг сетки, без магнита
      const room = (p.rooms || []).find((r) => r.id === R.selectedRoomId);
      if (dd && room) { R.mvLast = { x: (R.mvLast ? R.mvLast.x : 0) + dd.x, y: (R.mvLast ? R.mvLast.y : 0) + dd.y }; sheetMoveRoom(room, { keepView: true }); }
      return;
    }
    if (t.closest("[data-pr-mvdone]")) { R.selectedRoomId = null; R.mvLast = null; closeSheet(); if (R.canvas) R.canvas.setDragHandler(null); renderScene(); return; }
    if (t.closest("[data-pr-beamdone]")) { clearBeamSel(); closeSheet(); renderScene(); return; }
    if ((el = t.closest("[data-pr-mergemode]"))) {
      const mp = R.mergePending; R.mergePending = null; closeSheet();
      if (!mp) return;
      const mode = el.getAttribute("data-pr-mergemode");
      const merged = mergeRooms(mp.a, mp.b, { remnant: mode === "beam" || mode === "lintel" ? mode : null });
      if (!merged) return; // тост с причиной уже показан внутри mergeRooms
      toast(T.mergeDone);
      setMode("view");
      R.selectedRoomId = merged.id;
      sheetRoom(merged);
      return;
    }
    if (t.closest("[data-pr-mergecancel]")) { R.mergePending = null; R.selectedRoomId = null; closeSheet(); toast(T.mergeCancelled); renderScene(); return; }
    if (t.closest("[data-pg-done]")) { finishGuide(); return; }
    if (t.closest("[data-pg-undo]") || t.closest("[data-pg-drop]")) {
      // ↩ — убрать последнюю точку; 🗑 — стереть весь черновик (НЕ сохраняя). Черновик опустел —
      // полная шторка, свёрнутая, если магистралей ещё нет (как при входе в режим)
      if (t.closest("[data-pg-drop]")) R.guideDraft = { points: [] }; else R.guideDraft.points.pop();
      renderScaled();
      if (R.guideDraft.points.length) sheetGuide({ keepCollapsed: true });
      else { sheetGuide(); if (!(G().floorScoped(core().project).guides || []).length) collapseSheet(); }
      return;
    }
    if (t.closest("[data-pg-clear]")) {
      const c = core(), p = c.project;
      c.commit();
      const fid0 = p.floors && p.floors[0] && p.floors[0].id;
      const activeF = p.activeFloorId || fid0;
      p.guides = (p.guides || []).filter((gd) => (gd.floorId || fid0) !== activeF); // только активный этаж
      c.persist("guide-del");
      R.guideDraft = { points: [] };
      sheetGuide(); renderScene(); return;
    }
    if (t.closest("[data-pg-close]")) { setMode("view"); return; }
    if ((el = t.closest("[data-pg-newkind]"))) { R.guideKinds = toggleKind(R.guideKinds || [], el.getAttribute("data-pg-newkind")); sheetGuide(); return; }
    if ((el = t.closest("[data-pg-del]"))) {
      const c = core(), id = el.getAttribute("data-pg-del");
      c.commit(); c.project.guides = (c.project.guides || []).filter((gd) => gd.id !== id); c.persist("guide-del");
      sheetGuide(); renderScene(); return;
    }
    if (t.closest("[data-pg-suggest]")) {
      const n = EP.Plan.Routes && EP.Plan.Routes.suggestGuides ? EP.Plan.Routes.suggestGuides() : 0;
      if (!n) { toast("Не из чего строить: нужны смежные комнаты с точками"); return; }
      renderScene(); sheetGuide(); return;
    }
    {
      const kb = t.closest("button") ? [...t.closest("button").attributes].find((a) => a.name.indexOf("data-pg-kind-") === 0) : null;
      if (kb) {
        const c = core(), id = kb.name.slice("data-pg-kind-".length);
        const gd = (c.project.guides || []).find((g) => g.id === id);
        if (gd) {
          c.commit();
          const ks = toggleKind(guideKindsOf(gd), kb.value);
          if (ks.length && ks.length < GUIDE_KIND_CHIPS.length) gd.kinds = ks; else delete gd.kinds; // все четыре = общая
          c.persist("guide-kinds");
          sheetGuide(); renderScene();
        }
        return;
      }
    }
    if ((el = t.closest("[data-prt2-mode]"))) {
      const c = core(), rt = (c.project.routes || []).find((r) => r.id === R.selectedRoute);
      R.routeDragMode = el.getAttribute("data-prt2-mode") === "segment" ? "segment" : "point";
      if (rt) sheetRoute(rt, R.selectedRouteTap); // перерисовать шторку с новым активным чипом+подсказкой
      return;
    }
    if (t.closest("[data-prt2-flip]")) { flipNearestCorner(); return; }
    if ((el = t.closest("[data-prt2-auto]"))) {
      if (EP.Plan.Routes && EP.Plan.Routes.resetRouteToAuto) EP.Plan.Routes.resetRouteToAuto(el.getAttribute("data-prt2-auto"));
      clearRouteSel(); closeSheet(); renderScene(); return;
    }
    if (t.closest("[data-prt2-calc]")) {
      clearRouteSel(); closeSheet(); renderScene();
      if (EP.Plan.Calc) EP.Plan.Calc.sheet();
      return;
    }
    if (t.closest("[data-prt2-done]")) { clearRouteSel(); closeSheet(); renderScene(); return; }
    if (t.closest("[data-prt2-back]")) {
      // назад в редактор точки — её трасса остаётся выбранной и тянется дальше
      const elId = R.routeBackEl, el2 = elId && (core().project.elements || []).find((x) => x.id === elId);
      R.routeBackEl = null;
      if (el2 && EP.Plan.Elements) { R.editorRoute = el2.id; EP.Plan.Elements.openEditor(el2, { keepView: true }); }
      else { clearRouteSel(); closeSheet(); renderScene(); }
      return;
    }
    if ((el = t.closest("[data-pr-beamdel]"))) {
      const c = core(), bid = el.getAttribute("data-pr-beamdel"); c.commit();
      c.project.beams = (c.project.beams || []).filter((b) => b.id !== bid);
      c.project.openings = (c.project.openings || []).filter((o) => o.wallId !== "beam:" + bid); // проёмы перегородки
      c.persist("beam-del"); clearBeamSel(); closeSheet(); renderScene(); return;
    }
    if ((el = t.closest("[data-pr-voidkind]"))) {
      const c = core(), vd = (c.project.voids || []).find((v) => v.id === R.selectedVoid);
      if (vd) {
        c.commit();
        const nk = el.getAttribute("data-pr-voidkind");
        if (vd.name === (vd.kind === "room" ? "Комната" : "Шахта")) vd.name = nk === "room" ? "Комната" : "Шахта"; // кастомное имя не трогаем
        vd.kind = nk;
        c.persist("void-kind"); sheetVoid(vd);
      }
      return;
    }
    if ((el = t.closest("[data-pr-voidapply]"))) return applyVoid(el.getAttribute("data-pr-voidapply"));
    if ((el = t.closest("[data-pr-voiddel]"))) {
      const c = core(), vid = el.getAttribute("data-pr-voiddel"); c.commit();
      c.project.voids = (c.project.voids || []).filter((v) => v.id !== vid);
      c.persist("void-del"); clearVoidSel(); closeSheet(); renderScene(); return;
    }
  });

  document.addEventListener("change", (e) => {
    if (!R.active) return;
    const t = e.target;
    if (t.id === "ep-pr-uplop") { const c = core(); if (c.project.underlay) { c.commit(); c.project.underlay.opacity = Number(t.value) / 100; c.persist("underlay-op"); } return; }
    if (t.getAttribute && t.getAttribute("data-pr-layer")) {
      const c = core(), l = c.project.layers.find((x) => x.id === t.getAttribute("data-pr-layer"));
      if (l) { c.commit(); l.visible = !!t.checked; c.persist("layer-toggle"); }
    }
  });
  // Длина стены числом — на "change" (не "input"): setWallLength делает commit(),
  // и на каждую набранную цифру плодить undo-снимок не нужно (тот же принцип, что у
  // высоты этажа и полей заказчика/адреса).
  document.addEventListener("change", (e) => {
    if (!R.active) return;
    const t = e.target;
    if (!t || !t.getAttribute) return;
    if (t.getAttribute("data-pr-chainoff") != null) {
      const c = core(), v = Math.max(0, Math.min(200, Number(t.value) || 0));
      c.commit(); c.project.settings.dimOffset = v; c.persist("dim-chainoff");
      renderScene(); return;
    }
    const wdo = t.getAttribute("data-pr-wdimoff");   // вынос цепочки КОНКРЕТНОЙ стены
    if (wdo) {
      const [rid0, i0] = wdo.split("|");
      setWallDimOff(rid0, Number(i0) || 0, Math.max(-200, Math.min(200, Number(t.value) || 0)));
      return;
    }
    const did = t.getAttribute("data-pr-dimoff");
    if (did) {
      const c = core(), dm = dimById(did);
      if (dm) { c.commit(); dm.off = Math.round(Number(t.value) || 0); c.persist("dim-off"); renderScene(); }
      return;
    }
    const rid = t.getAttribute("data-pr-wlen");
    if (rid) {
      const room = setWallLength(rid, Number(t.getAttribute("data-pr-wli")) || 0, Number(t.value) || 0);
      renderScene();
      const r2 = room || (core().project.rooms || []).find((r) => r.id === rid);
      if (r2) sheetRoom(r2, { keepView: true });
    }
  });
  document.addEventListener("input", (e) => {
    if (!R.active) return;
    if ((e.target.id === "ep-pr-w" || e.target.id === "ep-pr-h") && R.rectAnchor) { rectPreview(); return; }
    if ((e.target.id === "ep-pr-aw" || e.target.id === "ep-pr-ah") && R.attach) { attachRead(); attachPreview(); return; }
    if (e.target.getAttribute && e.target.getAttribute("data-pr-note")) {
      const nt = noteById(e.target.getAttribute("data-pr-note"));
      if (nt) { nt.text = String(e.target.value || "").slice(0, 400); renderSceneSoon(); core().persist("note-text"); }
      return;
    }
    if (e.target.id === "ep-pr-uplop") { const p = core().project; if (p.underlay) { p.underlay.opacity = Number(e.target.value) / 100; renderScene(); } }
    if (e.target.getAttribute && e.target.getAttribute("data-pr-beamw")) {
      const c = core(), bm = (c.project.beams || []).find((b) => b.id === e.target.getAttribute("data-pr-beamw"));
      if (bm) { bm.width = Math.max(3, Number(e.target.value) || 20); renderScene(); c.persist("beam-w"); }
    }
  });

  // ---------- подключение из plan-mount ----------
  function attach(canvas) {
    R.canvas = canvas;
    // тап и отпускание после тяги: данные и карточка — сейчас, план — в ближайшем кадре
    // (см. deferRender: одна длинная задача делится на обработчик и кадр)
    canvas.onTap((w, e) => deferRender(() => onTap(w, e)));
    if (canvas.onDragEndWrap) canvas.onDragEndWrap((run) => deferRender(run));
    if (canvas.onDblTap) canvas.onDblTap(onDoubleTap);
    canvas.onViewChanged(onViewChanged);
    // лёгкая фиксация посреди жеста ушла за окно отсечения — дорисовать (масштаб сцены тот же)
    if (canvas.onViewMoved) canvas.onViewMoved((v) => { if (!cullCovers(v)) renderSceneSoon(); });
    canvas.onHover(onCanvasHover);
    canvas.onHoverEnd(clearHoverPreview);
    canvas.onLongPress(onCanvasLongPress);
    // тяга закончилась (или оборвана сменой обработчика) — снять живой слой; оборванной
    // тяге заодно снять «подъём», иначе копия объекта осталась бы висеть поверх холста
    /* Шторка на время тяги (аудит Астры, п. 16): потянул стену, угол или дверь, а часть
       объекта под открытой карточкой — карточка становится почти прозрачной и пропускает
       касания, пока палец на плане; отпустил — вернулась с тем же набранным текстом (её
       содержимое не перерисовывается). На компьютере панель сбоку и холст не закрывает —
       там это правило в CSS отключено. Только тяга объекта: обычный сдвиг плана карточку
       не трогает (иначе она мигала бы на каждом пане). */
    if (canvas.onDragBegin) canvas.onDragBegin(() => { const s = sheet(); if (s && !s.hidden) s.classList.add("is-dragging"); });
    if (canvas.onDragDone) canvas.onDragDone((aborted) => {
      { const s = sheet(); if (s) s.classList.remove("is-dragging"); }
      const hadLive = liveEnd();
      if (aborted) { const RN = EP.Plan.Render; if (RN && RN.isLifted && RN.isLifted(canvas)) RN.dropLift(canvas); renderSceneSoon(); }
      return hadLive;
    });
    /* ОБОРВАННЫЙ ЖЕСТ (аудит Астры, п. 9). Все обработчики тяги делают commit() на "start", а
       запись на диск — только на "end". pointercancel (звонок, системный жест) "end" не даёт:
       объект оставался сдвинутым в памяти, на диск ничего не уходило, а лишний шаг ↶ указывал
       на состояние «до» — правка жила в полусостоянии. Теперь холст сообщает об обрыве, и мы
       возвращаем проект ровно к началу жеста: снимаем столько снимков, сколько жест сделал
       (счётчик commitCount, а не длина стека — стек ограничен и сдвигается). */
    if (canvas.onDragAllow) canvas.onDragAllow(() => !isLocked()); // замок 🔒: тяга = панорама
    if (canvas.onDragStart) canvas.onDragStart(() => { const c = core(); R.gestureMark = c.commitCount ? c.commitCount() : null; });
    if (canvas.onDragCancel) canvas.onDragCancel(() => {
      const c = core(), mark = R.gestureMark;
      R.gestureMark = null;
      let n = 0;
      if (mark != null && c.commitCount) while (c.commitCount() > mark && n < 16 && c.rollback()) n++;
      renderScene();
      if (n) flash(T.dragCancelled);
    });
    setMode("view");
    R.selectedRoomId = null;
    renderScene();
  }
  function detach() { R.canvas = null; closeQuickMenu(); if (EP.Plan.Unfold) EP.Plan.Unfold.close(); }
  function setActive(on) { R.active = on; }

  EP.Plan = EP.Plan || {};
  // идёт жест, который правит модель «на месте» (тяга под живым слоем или «подъёмом»): фоновый
  // результат трассировки (plan-routes.js whenIdle) не подменяет трассы под пальцем
  function gestureBusy() {
    const Rn = EP.Plan.Render;
    return !!(R.canvas && Rn && ((Rn.isLive && Rn.isLive(R.canvas)) || (Rn.isLifted && Rn.isLifted(R.canvas))));
  }
  EP.Plan.Rooms = { sheetSymbols,
    isLocked, lockForm, LOCK_MODES,
    attach, detach, setActive, setMode, renderScene, T, CFG, gestureBusy,
    // общий доступ для модулей слоёв 2-6
    openSheet, closeSheet, overlaySheet, closeOverlaySheet, overlayOpen, toast, flash, lastFlash: () => R.lastFlash || "", ensureVisibleAboveSheet, toggleSheetFullscreen, sheetRoom,
    duplicateRoom, placeLightGrid, resizeRoomRect, applyRoom, setSheetObj, refreshSheetObj, draftDirty, fitTargetView, boxOf,
    draft: { stamp: draftStamp, capture: draftCapture, restore: draftRestore, scope: draftScope, key: draftKey, putForm },
    sheetObjInfo: () => ({ sheet: R.sheetObj ? { kind: R.sheetObj.kind, id: R.sheetObj.id } : null, overlay: R.overlayObj ? { kind: R.overlayObj.kind, id: R.overlayObj.id } : null }),
    collapseSheet, expandSheet, toggleSheetCollapsed, placeSheetBtn, enableOpeningDrag,
    isActive: () => R.active,
    currentMode: () => R.mode,
    selectedBeamId: () => R.selectedBeam || null,
    selectedVoidId: () => R.selectedVoid || null,
    selectedRouteId: () => R.selectedRoute || null,
    soloCircuitId: () => R.soloCircuit || null,
    shownOnPlan,
    setSoloCircuit, clearSolo, setMontage, montageOn: () => !!R.montage,
    canvasCmPerPx: () => (R.canvas ? R.canvas.cmPerPx() : 1),
    // для plan-furniture.js: своего доступа к канвасу у модулей слоёв нет (инвариант —
    // вся drag-инфраструктура живёт в plan-rooms.js), поэтому тягу мебели ставим через
    // этот тонкий проброс, а сам обработчик (что двигать) остаётся в модуле мебели
    canvasSetDrag: (fn) => { if (R.canvas) R.canvas.setDragHandler(fn || null); },
    renderSceneSoon, liftNodes, moveLiftBy, dropLiftNodes, liveBegin, liveAdd, liveEnd,
    mergeRooms, splitRoom, moveRoom, setWallLength, syncQuickbarVisibility, armTargetPick, armRelayPick,
    // трасса точки — правка прямо из её редактора (см. armEditorRoute)
    armEditorRoute, disarmEditorRoute, openRouteFromEditor, editorRouteFor: () => R.editorRoute || null,
    routeDragMode: () => (R.routeDragMode === "segment" ? "segment" : "point"),
    setRouteDragMode: (m) => { R.routeDragMode = m === "segment" ? "segment" : "point"; },
    guideDraftInfo: () => ({ n: R.guideDraft.points.length, pid: R.guideDraft.pid || null, fid: R.guideDraft.fid || null })
  };
})();
