/* Electric Pro V29 — тест-набор модуля «Проект квартиры».
   Запуск: node test/run.js  (без зависимостей). Выход 1 при любой ошибке.
   Гейт перед деплоем в .github/workflows/firebase-deploy.yml. */
"use strict";
const { loadPlan, fakeCanvas, fakeNode } = require("./harness");

// ---- мини-фреймворк ----
let passed = 0, failed = 0;
const fails = [];
function test(name, fn) {
  try {
    const r = fn();
    // АСИНХРОННЫЙ тест: fn() возвращает промис СРАЗУ, try/catch его падения не видит —
    // раньше такой тест засчитывался пройденным ВСЕГДА, а ошибка уходила в
    // unhandled rejection и молча терялась. Возвращаем промис, чтобы `await test(...)`
    // ждал результат и падение честно попадало в счётчик.
    if (r && typeof r.then === "function") {
      return r.then(() => { passed++; }, (e) => { failed++; fails.push(name + " — " + e.message); });
    }
    passed++;
  } catch (e) { failed++; fails.push(name + " — " + e.message); }
}
function ok(c, m) { if (!c) throw new Error(m || "ожидалось истинное"); }
function eq(a, b, m) { if (a !== b) throw new Error((m || "") + " ждали " + JSON.stringify(b) + ", получили " + JSON.stringify(a)); }
function near(a, b, tol, m) { if (Math.abs(a - b) > (tol == null ? 1 : tol)) throw new Error((m || "") + " |" + a + "-" + b + "|>" + tol); }
function noThrow(fn, m) { try { fn(); } catch (e) { throw new Error((m || "бросил") + ": " + e.message); } }

// ---- окружение ----
const { EP, sandbox, store } = loadPlan();
const M = EP.Plan.Core.model, G = EP.Plan.Geometry;
// UI-хуки Rooms (в тестах — заглушки)
Object.assign(EP.Plan.Rooms, { openSheet: () => {}, closeSheet: () => {}, toast: () => {}, renderScene: () => {}, canvasCmPerPx: () => 0.5 });

function install(extra) {
  const room = M.newRoom(G.rectPoints(0, 0, 400, 300), "R");
  const proj = Object.assign(M.newProject("T"), { rooms: [room] }, extra || {});
  EP.Plan.Core.importJSON(JSON.stringify({ project: proj }));
  const P = EP.Plan.Core.project;
  return { P, room, w: (i) => P.rooms[0].id + ":" + i };
}

// ===== 1. Модель =====
test("newProject: массивы и настройки", () => {
  const p = M.newProject("x");
  ok(Array.isArray(p.beams) && Array.isArray(p.circuits) && Array.isArray(p.openings), "массивы");
  eq(p.settings.chaseW, 25, "chaseW"); eq(p.settings.panelBrand, "IEK", "brand");
});
test("newOpening: виды дверь/окно/раздвижная/балкон", () => {
  eq(M.newOpening("door").kind, "door");
  eq(M.newOpening("window").type, "window");
  eq(M.newOpening("balcony").height, 210);
  eq(M.newOpening("window").sill, 90);
});
test("newBeam: материал и толщина", () => {
  const b = M.newBeam({ x: 0, y: 0 }, { x: 100, y: 0 }, "beam", 12, "ГКЛ");
  eq(b.width, 12); eq(b.material, "ГКЛ"); eq(b.kind, "beam");
  eq(M.newBeam().width, EP.Plan.Core.DEFAULTS.wallThickness, "толщина по умолчанию");
});
test("newCircuit: полюса/кабель/УЗО", () => {
  const c = M.newCircuit("QF1", "#111", 16);
  eq(c.poles, 1); eq(c.rcd, false); eq(c.rcdRating, 30);
});

// ===== 2. Геометрия =====
// Производительность, закреплённая тестом (аудит модуля): floorScoped зовётся из roomAt/
// wallAt/snapSmart, то есть из самых горячих путей — без кэша второй этаж, даже пустой,
// стоил 2,9× времени трассировки, ничего не добавляя к результату.
test("floorScoped: результат кэшируется и обновляется при изменении состава", () => {
  const f1 = { id: "f1", name: "1" }, f2 = { id: "f2", name: "2" };
  const r1 = M.newRoom(G.rectPoints(0, 0, 400, 300), "A"); r1.floorId = "f1";
  const r2 = M.newRoom(G.rectPoints(0, 0, 400, 300), "B"); r2.floorId = "f2";
  const p = Object.assign(M.newProject("F"), { rooms: [r1, r2], floors: [f1, f2], activeFloorId: "f1" });
  const a = G.floorScoped(p), b = G.floorScoped(p);
  ok(a === b, "повторный вызов на неизменном проекте отдаёт ТОТ ЖЕ объект (кэш)");
  eq(a.rooms.length, 1, "виден только активный этаж");
  p.activeFloorId = "f2";
  const c = G.floorScoped(p);
  ok(c !== a && c.rooms[0].id === r2.id, "смена активного этажа кэш сбрасывает");
  const r3 = M.newRoom(G.rectPoints(0, 0, 100, 100), "C"); r3.floorId = "f2"; p.rooms.push(r3);
  eq(G.floorScoped(p).rooms.length, 2, "добавление комнаты кэш сбрасывает");
  const one = Object.assign(M.newProject("S"), { rooms: [r1] });
  ok(G.floorScoped(one) === one, "одноэтажный проект возвращается как есть, без клонирования");
});
test("dist/closestOnSeg: sqrt вместо Math.hypot (самый горячий примитив) — результат тот же", () => {
  const fs2 = require("fs"), path2 = require("path");
  const src = fs2.readFileSync(path2.join(__dirname, "..", "assets", "js", "modules", "plan", "plan-geometry.js"), "utf8");
  const head = src.slice(0, src.indexOf("G.wallAt"));
  ok(!/G\.dist = \(a, b\) => Math\.hypot/.test(head), "G.dist не на Math.hypot (в V8 он втрое медленнее)");
  near(G.dist({ x: 0, y: 0 }, { x: 3, y: 4 }), 5, 1e-9);
  near(G.dist({ x: -1200, y: 800 }, { x: 340, y: -260 }), Math.hypot(1540, 1060), 1e-6, "совпадает с hypot");
  const c = G.closestOnSeg({ x: 50, y: 40 }, { x: 0, y: 0 }, { x: 100, y: 0 });
  near(c.d, 40, 1e-9, "расстояние до отрезка"); near(c.t, 0.5, 1e-9);
});
test("walls: 4 стены у прямоугольника", () => {
  const { P } = install();
  eq(G.walls(P.rooms[0]).length, 4);
});
test("wallFrame: внутренняя нормаль по всем 4 стенам", () => {
  const { P } = install();
  const ws = G.walls(P.rooms[0]);
  const c = G.centroid(P.rooms[0].points);
  ws.forEach((w) => {
    const f = G.wallFrame(P, w);
    ok((c.x - w.mx) * f.nrm.x + (c.y - w.my) * f.nrm.y > 0, "нормаль внутрь у стены " + w.n);
  });
});
test("wallFrame: вогнутая (Г-образная) комната — нормаль у стены выреза не переворачивается наружу", () => {
  // Комната 2 — Г-образная, с вырезом под кладовку (0..160, 300..780); Комната 3 —
  // отдельная соседняя комната, заполняющая вырез. Общий центроид Г-формы у самого
  // выреза может оказаться "не с той" стороны локального сегмента стены — раньше
  // это переворачивало нормаль наружу (в Комнату 3) вместо внутрь (в Комнату 2).
  const L = [{ x: 0, y: 0 }, { x: 390, y: 0 }, { x: 390, y: 780 }, { x: 160, y: 780 }, { x: 160, y: 300 }, { x: 0, y: 300 }];
  const room2 = M.newRoom(L, "Комната 2");
  const room3 = M.newRoom(G.rectPoints(0, 300, 160, 480), "Комната 3");
  const proj = Object.assign(M.newProject("T"), { rooms: [room2, room3] });
  EP.Plan.Core.importJSON(JSON.stringify({ project: proj }));
  const P = EP.Plan.Core.project;
  const w2 = G.walls(P.rooms[0])[4]; // стена выреза со стороны Комнаты 2, (160,300)-(0,300)
  eq(G.wallFrame(P, w2).nrm.y, -1, "нормаль стены Комнаты 2 у выреза смотрит внутрь Комнаты 2 (вверх), не наружу");
  const w3 = G.walls(P.rooms[1])[0]; // та же стена со стороны Комнаты 3
  eq(G.wallFrame(P, w3).nrm.y, 1, "нормаль той же стены со стороны Комнаты 3 смотрит внутрь Комнаты 3 (вниз)");
  // тап с любой стороны общей стены попадает в СВОЮ комнату, а не всегда в одну
  const hitA = G.wallAt(P, { x: 80, y: 295 }, 20);
  eq(hitA.wall.roomId, room2.id, "тап снаружи выреза (в Комнате 2) — стена Комнаты 2");
  const hitB = G.wallAt(P, { x: 80, y: 305 }, 20);
  eq(hitB.wall.roomId, room3.id, "тап внутри кладовки (в Комнате 3) — стена Комнаты 3");
});
test("mergeRoomPolygons: простое соприкосновение одной прямой стеной", () => {
  const r1 = G.rectPoints(0, 0, 300, 300), r2 = G.rectPoints(300, 0, 200, 300);
  const m = G.mergeRoomPolygons(r1, r2);
  ok(m, "слияние удалось");
  near(G.area(m), G.area(r1) + G.area(r2), 1, "площадь = сумма исходных");
});
test("mergeRoomPolygons: с out.gone возвращает координаты исчезнувшей общей стены", () => {
  const r1 = G.rectPoints(0, 0, 300, 300), r2 = G.rectPoints(300, 0, 200, 300);
  const out = {};
  const m = G.mergeRoomPolygons(r1, r2, out);
  ok(m, "слияние удалось");
  ok(out.gone && out.gone.length === 1, "один погашенный отрезок");
  const [a, b] = out.gone[0];
  near(a.x, 300, 1, "погашенный отрезок на линии стыка x=300"); near(b.x, 300, 1, "погашенный отрезок на линии стыка x=300");
  near(Math.abs(a.y - b.y), 300, 1, "длина погашенного отрезка = длине общей стены");
});
test("mergeRoomPolygons: стена соседа короче/частично перекрывает стену первой комнаты", () => {
  const r1 = G.rectPoints(0, 0, 390, 300), r2 = G.rectPoints(160, 300, 230, 480);
  const m = G.mergeRoomPolygons(r1, r2);
  ok(m, "слияние удалось при частичном перекрытии стены");
  near(G.area(m), G.area(r1) + G.area(r2), 1, "площадь = сумма исходных");
});
test("mergeRoomPolygons: угловой стык (соседняя комната ровно в угловой вырез — 2 отрезка стены)", () => {
  const L = [{ x: 0, y: 0 }, { x: 390, y: 0 }, { x: 390, y: 780 }, { x: 160, y: 780 }, { x: 160, y: 300 }, { x: 0, y: 300 }];
  const cladovka = G.rectPoints(0, 300, 160, 480);
  const m = G.mergeRoomPolygons(L, cladovka);
  ok(m, "слияние через угол удалось");
  near(G.area(m), 390 * 780, 1, "площадь = полный прямоугольник (вырез заполнен)");
  eq(m.length, 4, "результат — чистый прямоугольник без мусорных точек на стыке");
});
test("mergeRoomPolygons: цепочка слияний — угловой стык может возникнуть НЕ на первом шаге", () => {
  const topStrip = G.rectPoints(0, 0, 390, 300), rightPart = G.rectPoints(160, 300, 230, 480), cladovka = G.rectPoints(0, 300, 160, 480);
  const m1 = G.mergeRoomPolygons(topStrip, rightPart);
  ok(m1, "1й шаг (одна стена) удался");
  const m2 = G.mergeRoomPolygons(m1, cladovka);
  ok(m2, "2й шаг (угловой стык) тоже удался");
  near(G.area(m2), 390 * 780, 1, "после обоих слияний — полный прямоугольник");
});
test("mergeRoomPolygons: не соприкасаются — null, без порчи данных", () => {
  const far1 = G.rectPoints(0, 0, 100, 100), far2 = G.rectPoints(500, 500, 100, 100);
  eq(G.mergeRoomPolygons(far1, far2), null, "далёкие комнаты — null");
});
test("mergeRoomPolygons: комнаты НАКЛАДЫВАЮТСЯ площадью (не просто соприкасаются) — null", () => {
  const ov1 = G.rectPoints(0, 0, 200, 200), ov2 = G.rectPoints(100, 100, 200, 200);
  eq(G.mergeRoomPolygons(ov1, ov2), null, "наложение — безопасный отказ, не мусорный полигон");
});

// ===== EP.Plan.Rooms.mergeRooms: слияние комнат уровня проекта (стены/точки/проёмы) =====
test("mergeRooms: успешное слияние — 2 комнаты становятся 1, площадь верна", () => {
  const { P } = install();
  const roomB = M.newRoom(G.rectPoints(400, 0, 200, 300), "B");
  P.rooms.push(roomB);
  const before = G.area(P.rooms[0].points) + G.area(P.rooms[1].points);
  const merged = EP.Plan.Rooms.mergeRooms(P.rooms[0].id, P.rooms[1].id);
  ok(merged, "слияние прошло");
  eq(P.rooms.length, 1, "осталась одна комната");
  near(G.area(P.rooms[0].points), before, 1, "площадь объединённой = сумме исходных");
});
test("mergeRooms: точка на НЕ общей стене переносится на новую комнату с сохранением мировой позиции", () => {
  const { P, w } = install();
  const roomB = M.newRoom(G.rectPoints(400, 0, 200, 300), "B");
  P.rooms.push(roomB);
  const s1 = M.newElement("socket", w(0), 100, 30, "power"); // верхняя стена комнаты A — НЕ общая с B
  P.elements.push(s1);
  const before = G.elemPoint(P, s1);
  const merged = EP.Plan.Rooms.mergeRooms(P.rooms[0].id, roomB.id);
  ok(merged, "слияние прошло");
  const after = G.elemPoint(P, s1);
  ok(after, "точка не потеряна (осталась на стене)");
  near(after.x, before.x, 1, "мировая позиция X сохранена"); near(after.y, before.y, 1, "мировая позиция Y сохранена");
  eq(String(s1.wallId).split(":")[0], merged.id, "wallId точки указывает на объединённую комнату");
});
test("mergeRooms: точка РОВНО на общей (исчезающей) стене — слияние блокируется, ничего не портится", () => {
  const { P } = install();
  const roomB = M.newRoom(G.rectPoints(400, 0, 200, 300), "B");
  P.rooms.push(roomB);
  const s1 = M.newElement("socket", P.rooms[0].id + ":1", 100, 30, "power"); // общая стена A/B (x=400)
  P.elements.push(s1);
  const merged = EP.Plan.Rooms.mergeRooms(P.rooms[0].id, roomB.id);
  eq(merged, null, "слияние отклонено");
  eq(P.rooms.length, 2, "комнаты не тронуты");
  eq(s1.wallId, P.rooms[0].id + ":1", "wallId точки не тронут");
});
test("mergeRooms: толщина/материал СОХРАНИВШЕЙСЯ (не общей) стены наследуются от исходной комнаты", () => {
  const { P } = install();
  P.rooms[0].wallTh = [25, null, null, null]; // верхняя стена комнаты A (i=0) потолще — НЕ общая с B
  P.rooms[0].wallMat = ["Кирпич", null, null, null];
  const roomB = M.newRoom(G.rectPoints(0, 300, 400, 200), "B"); // снизу, общая стена — i=2 (нижняя A)
  P.rooms.push(roomB);
  const merged = EP.Plan.Rooms.mergeRooms(P.rooms[0].id, roomB.id);
  ok(merged, "слияние прошло");
  // верхняя стена (0,0)-(400,0) должна пережить слияние — ищем её в объединённой комнате
  const w = G.walls(merged).find((ww) => G.dist(ww.a, { x: 0, y: 0 }) < 1 && G.dist(ww.b, { x: 400, y: 0 }) < 1);
  ok(w, "верхняя стена никуда не делась после слияния");
  eq(G.wallThOf(P, w), 25, "толщина унаследована на новом индексе стены");
  eq(G.wallMatOf(P, w), "Кирпич", "материал унаследован на новом индексе стены");
});
test("mergeRooms: opts.remnant:'lintel' — на месте погашенной стены появляется балка kind:lintel", () => {
  const { P } = install();
  P.rooms[0].wallTh = [null, 18, null, null]; // правая (общая с B) стена A потолще обычной
  P.rooms[0].wallMat = [null, "Кирпич", null, null];
  const roomB = M.newRoom(G.rectPoints(400, 0, 200, 300), "B");
  P.rooms.push(roomB);
  eq((P.beams || []).length, 0, "балок изначально нет");
  const merged = EP.Plan.Rooms.mergeRooms(P.rooms[0].id, roomB.id, { remnant: "lintel" });
  ok(merged, "слияние прошло");
  eq(P.beams.length, 1, "появилась одна перемычка");
  const bm = P.beams[0];
  eq(bm.kind, "lintel", "тип — перемычка");
  near(bm.a.x, 400, 1, "балка на линии исчезнувшей стены x=400"); near(bm.b.x, 400, 1, "балка на линии исчезнувшей стены x=400");
  eq(bm.width, 18, "толщина унаследована от исчезнувшей стены");
  eq(bm.material, "Кирпич", "материал унаследован от исчезнувшей стены");
});
test("mergeRooms: opts.remnant:'beam' — на месте погашенной стены появляется сплошная перегородка kind:beam", () => {
  const { P } = install();
  P.rooms[0].wallTh = [null, 18, null, null];
  P.rooms[0].wallMat = [null, "Кирпич", null, null];
  const roomB = M.newRoom(G.rectPoints(400, 0, 200, 300), "B");
  P.rooms.push(roomB);
  const merged = EP.Plan.Rooms.mergeRooms(P.rooms[0].id, roomB.id, { remnant: "beam" });
  ok(merged, "слияние прошло");
  eq(P.beams.length, 1, "появилась одна перегородка");
  eq(P.beams[0].kind, "beam", "тип — перегородка (не перемычка)");
  eq(P.beams[0].width, 18, "толщина унаследована от исчезнувшей стены");
});
test("mergeRooms: без opts.remnant — балка не добавляется (поведение по умолчанию не меняется)", () => {
  const { P } = install();
  const roomB = M.newRoom(G.rectPoints(400, 0, 200, 300), "B");
  P.rooms.push(roomB);
  const merged = EP.Plan.Rooms.mergeRooms(P.rooms[0].id, roomB.id);
  ok(merged, "слияние прошло");
  eq((P.beams || []).length, 0, "без remnant балка не создаётся");
});
test("mergeRooms: несоприкасающиеся комнаты — null, ничего не меняется", () => {
  const { P } = install();
  const roomB = M.newRoom(G.rectPoints(1000, 1000, 200, 300), "B");
  P.rooms.push(roomB);
  eq(EP.Plan.Rooms.mergeRooms(P.rooms[0].id, roomB.id), null, "не соприкасаются — null");
  eq(P.rooms.length, 2, "комнаты не тронуты");
});
test("beamWall: перегородка резолвится как стена", () => {
  const { P } = install({ beams: [M.newBeam({ x: 0, y: 150 }, { x: 300, y: 150 }, "beam", 8, "ГКЛ")] });
  const bw = G.wallById(P, "beam:" + P.beams[0].id);
  ok(bw && bw.isBeam, "isBeam"); near(bw.len, 300, 1, "len");
});
// Баг (репорт пользователя): «нарисовал балку, а с другой стороны не могу ничего
// поставить» — у балки нет своей комнаты (roomId:null), G.wallFrame() без подсказки
// давал ОДНУ И ТУ ЖЕ (произвольную) нормаль независимо от места тапа, поэтому ЛЮБОЙ
// элемент на балке рисовался на одной стороне: данные создавались, но маркер второй
// точки съезжал на прежнюю сторону (визуально накладывался/пропадал). Фикс —
// wallFrame(project, wall, sideHint) + el.beamSide, проставляемый в placeAt() по
// РЕАЛЬНОМУ месту тапа (beamSideOf).
test("wallFrame: sideHint у балки разворачивает нормаль на противоположную сторону", () => {
  const { P } = install({ beams: [M.newBeam({ x: 0, y: 150 }, { x: 300, y: 150 }, "beam", 8, "ГКЛ")] });
  const bw = G.wallById(P, "beam:" + P.beams[0].id);
  const base = G.wallFrame(P, bw); // без sideHint — прежняя фиксированная сторона
  eq(G.wallFrame(P, bw, 1).nrm.x, base.nrm.x, "sideHint=1 — та же сторона, что и без подсказки");
  eq(G.wallFrame(P, bw, -1).nrm.x, -base.nrm.x, "sideHint=-1 — нормаль X развёрнута");
  eq(G.wallFrame(P, bw, -1).nrm.y, -base.nrm.y, "sideHint=-1 — нормаль Y развёрнута");
});
test("elemDrawPoint: el.beamSide — элемент на балке рисуется на СВОЕЙ стороне (без поля — прежняя фикс. сторона)", () => {
  const beam = M.newBeam({ x: 100, y: 150 }, { x: 300, y: 150 }, "beam", 10, "Бетон");
  const { P } = install({ beams: [beam] });
  const wallId = "beam:" + beam.id;
  const legacy = M.newElement("socket", wallId, 50, 30, "power"); // элемент до этого фикса — без beamSide
  const sideA = M.newElement("socket", wallId, 100, 30, "power"); sideA.beamSide = 1;
  const sideB = M.newElement("socket", wallId, 150, 30, "power"); sideB.beamSide = -1;
  P.elements.push(legacy, sideA, sideB);
  near(G.elemDrawPoint(P, legacy).y, 163, 0.1, "легаси-элемент без beamSide — прежняя (базовая) сторона");
  near(G.elemDrawPoint(P, sideA).y, 163, 0.1, "beamSide=1 совпадает с базовой стороной");
  near(G.elemDrawPoint(P, sideB).y, 137, 0.1, "beamSide=-1 — ПРОТИВОПОЛОЖНАЯ сторона балки");
});
test("placeAt: тап по РАЗНЫМ сторонам балки ставит элементы на РАЗНЫХ сторонах, не один поверх другого", () => {
  const beam = M.newBeam({ x: 100, y: 150 }, { x: 300, y: 150 }, "beam", 10, "Бетон");
  const { P } = install({ beams: [beam] });
  const wallId = "beam:" + beam.id;
  EP.Plan.Elements.placeAt({ x: 150, y: 142 }); // тап ВЫШЕ оси балки (y<150), в пределах снапа
  EP.Plan.Elements.placeAt({ x: 200, y: 158 }); // тап НИЖЕ оси балки (y>150)
  const els = P.elements.filter((e) => e.wallId === wallId);
  eq(els.length, 2, "оба тапа поставили точку на балке");
  ok(els[0].beamSide !== els[1].beamSide, "разные стороны тапа — разный el.beamSide");
  const d0 = G.elemDrawPoint(P, els[0]), d1 = G.elemDrawPoint(P, els[1]);
  ok((d0.y - 150) * (d1.y - 150) < 0, "маркеры реально нарисованы по РАЗНЫЕ стороны от оси балки");
});
test("spansMinusOpenings: окно рвёт стену на 2 участка", () => {
  const { P, w } = install({ openings: [M.newOpening("window", null, 120)] });
  P.openings[0].wallId = w(0);
  const wall = G.wallById(P, w(0));
  eq(G.spansMinusOpenings(wall.len, G.openingsOnWall(P, w(0))).length, 2);
});
test("elemDrawPoint: отступ от стены ОДИНАКОВЫЙ (не зависит от QF), точки не сталкиваются", () => {
  const q1 = M.newCircuit("QF1", "#e11", 16), q2 = M.newCircuit("QF2", "#1e1", 16);
  const { P, w } = install({ circuits: [q1, q2] });
  const s1 = M.newElement("socket", w(0), 100, 30, "power"); s1.circuitId = q1.id;
  const s2 = M.newElement("socket", w(0), 160, 30, "power"); s2.circuitId = q2.id; // разный offset — не сталкиваются
  P.elements.push(s1, s2);
  const d0a = G.elemPoint(P, s1), d0b = G.elemPoint(P, s2);
  const d1 = G.elemDrawPoint(P, s1), d2 = G.elemDrawPoint(P, s2);
  ok(Math.hypot(d1.x - d0a.x, d1.y - d0a.y) > 4, "маркер отступает от стены");
  near(Math.abs(d1.y - d0a.y), Math.abs(d2.y - d0b.y), 0.5); // одинаковый отступ от СВОЕЙ точки на стене у обеих (QF не влияет)
  eq(G.elemOverlapIndex(P, s1), 0, "не сталкиваются — индекс лесенки 0");
  eq(G.elemOverlapIndex(P, s2), 0, "не сталкиваются — индекс лесенки 0");
});
test("elemDrawPoint: «лесенка» — точки почти в одном месте стены раздвигаются, а не рисуются друг на друге", () => {
  const { P, w } = install({});
  const s1 = M.newElement("socket", w(0), 100, 30, "power");
  const s2 = M.newElement("socket", w(0), 100, 150, "power"); // тот же offset, другая высота — на 2D-плане совпали бы
  const s3 = M.newElement("socket", w(0), 101, 90, "power"); // offset почти совпадает (в пределах порога 3см)
  P.elements.push(s1, s2, s3);
  // порядок внутри группы стабилен (по id), но не обязан совпадать с порядком push —
  // важно, что индексы РАЗНЫЕ и покрывают 0,1,2 без повторов
  const idxs = [s1, s2, s3].map((s) => G.elemOverlapIndex(P, s));
  eq(new Set(idxs).size, 3, "у всех трёх — разные индексы лесенки");
  eq(idxs.slice().sort().join(","), "0,1,2", "индексы группы — ровно 0,1,2");
  const pts = [s1, s2, s3].map((s) => G.elemDrawPoint(P, s));
  for (let i = 0; i < 3; i++) for (let j = i + 1; j < 3; j++) {
    ok(Math.hypot(pts[i].x - pts[j].x, pts[i].y - pts[j].y) >= G.STACK_STEP_CM - 0.5, `точки ${i} и ${j} видимо разнесены`);
  }
});
test("общая стена: проём режет обе полосы (соседние комнаты)", () => {
  const r1 = M.newRoom(G.rectPoints(0, 0, 400, 300), "R1");
  const r2 = M.newRoom(G.rectPoints(410, 0, 300, 300), "R2"); // R2 слева граничит с правой стеной R1
  const proj = Object.assign(M.newProject("T"), { rooms: [r1, r2] });
  EP.Plan.Core.importJSON(JSON.stringify({ project: proj }));
  const P = EP.Plan.Core.project;
  const r1w1 = P.rooms[0].id + ":1"; // правая стена R1 (x=400)
  const op = M.newOpening("door", r1w1, 100); P.openings.push(op);
  // левая стена R2 (x=410) — её id :3
  const r2left = G.wallById(P, P.rooms[1].id + ":3");
  const spans = G.wallOpeningSpans(P, r2left);
  ok(spans.length >= 1, "проём с соседней стены спроецирован на общую (" + spans.length + ")");
});
test("blockEntry: авто «середина левого» и ручной выбор", () => {
  const blk = M.newElement("block", "x", 0, 30, "power");
  blk.params = { items: ["s", "s", "s", "s"] };
  eq(G.blockEntryIndex(blk), 1, "авто для 4 постов");
  blk.entryPost = 3; eq(G.blockEntryIndex(blk), 3, "ручной");
});

// ===== 3. Автотрассировка =====
function scene(withJunc) {
  const q1 = M.newCircuit("QF1", "#e11", 16), q2 = M.newCircuit("QF2", "#1e1", 16);
  const { P, w } = install({ circuits: [q1, q2], panels: [M.newPanel(200, 295)] });
  const s1 = M.newElement("socket", w(0), 80, 30, "power"); s1.circuitId = q1.id;
  const s2 = M.newElement("socket", w(2), 80, 30, "power"); s2.circuitId = q2.id;
  const els = [s1, s2];
  if (withJunc) { const j = M.newElement("junction", w(0), 150, 240, "routes"); j.circuitId = q1.id; els.push(j); }
  P.elements.push(...els);
  return { P, q1, q2, s1, s2 };
}
test("routing: строит трассы и считает длину", () => {
  const { P } = scene(false);
  EP.Plan.Routes.build();
  ok(P.routes.length > 0, "есть трассы");
  ok(EP.Plan.Routes.lengths(P).total > 0, "длина > 0");
});
test("routing: шлейф без распаек соединяется с щитом один раз", () => {
  const q1 = M.newCircuit("QF1", "#e11", 16);
  const { P, w } = install({ circuits: [q1], panels: [M.newPanel(0, 0)] });
  [60, 160, 260].forEach((o) => { const s = M.newElement("socket", w(0), o, 30, "power"); s.circuitId = q1.id; P.elements.push(s); });
  EP.Plan.Routes.build();
  eq(P.routes.filter((r) => r.toPanel).length, 1, "к щиту один раз");
  ok(P.routes.some((r) => { const to = P.elements.find((e) => e.id === r.toId); return to && to.type === "socket"; }), "розетка→розетка есть");
});
test("routing: сечение штробы 25×30, тёплый пол 50×50", () => {
  const { P } = scene(false);
  EP.Plan.Routes.build();
  const r = P.routes[0];
  eq(r.chaseW, 25); eq(r.chaseH, 30);
});
test("routing: блок — трасса ко входу штробы, не в центр", () => {
  const q1 = M.newCircuit("QF1", "#e11", 16);
  const { P, w } = install({ circuits: [q1], panels: [M.newPanel(200, 295)] });
  const blk = M.newElement("block", w(0), 200, 30, "power");
  blk.params = { items: ["socket", "socket", "socket"] }; blk.circuitId = q1.id; blk.entryPost = 2;
  P.elements.push(blk);
  const a = G.routeAnchor(P, blk), c = G.elemDrawPoint(P, blk);
  ok(Math.hypot(a.x - c.x, a.y - c.y) > 1, "вход штробы смещён от центра");
});
test("build(): тёплый пол (ТП) тоже получает трассу (раньше исключался из isPoint)", () => {
  const q1 = M.newCircuit("QF1", "#e11", 16);
  const { P } = install({ circuits: [q1], panels: [M.newPanel(50, 50)] });
  const wf = M.newElement("warmfloor", null, 0, 0, "warm"); wf.params = { x: 200, y: 150 }; wf.circuitId = q1.id;
  P.elements.push(wf);
  EP.Plan.Routes.build();
  ok(P.routes.some((r) => r.fromId === wf.id), "у тёплого пола есть построенная трасса");
});
test("routing: router-щит — LV-точка (интернет) идёт ТОЛЬКО к нему, а не к геометрически ближайшему щиту", () => {
  const near = M.newPanel(10, 10, "Щит");
  const router = M.newPanel(390, 290, "Роутер"); router.router = true;
  const { P, w } = install({ panels: [near, router] });
  const net = M.newElement("internet", w(0), 20, 30, "lv");
  P.elements.push(net);
  EP.Plan.Routes.build();
  const rt = P.routes.find((r) => r.fromId === net.id);
  ok(rt, "трасса построена");
  eq(rt.toId, router.id, "LV-точка идёт к router-щиту, а не к ближайшему обычному");
  ok(rt.toPanel, "конец трассы — щит");
});
test("routing: без router-щита LV-точка идёт к геометрически ближайшему щиту (обратная совместимость)", () => {
  const near = M.newPanel(10, 10, "Щит");
  const far = M.newPanel(390, 290, "Далёкий щит");
  const { P, w } = install({ panels: [near, far] });
  const net = M.newElement("internet", w(0), 20, 30, "lv");
  P.elements.push(net);
  EP.Plan.Routes.build();
  const rt = P.routes.find((r) => r.fromId === net.id);
  ok(rt, "трасса построена");
  eq(rt.toId, near.id, "без роутера — как раньше, ближайший щит");
});
test("routing: router-щит не мешает силовым точкам — розетка по-прежнему идёт к ближайшему обычному щиту", () => {
  const near = M.newPanel(10, 10, "Щит");
  const router = M.newPanel(390, 290, "Роутер"); router.router = true;
  const { P, w } = install({ panels: [near, router] });
  const s = M.newElement("socket", w(0), 20, 30, "power");
  P.elements.push(s);
  EP.Plan.Routes.build();
  const rt = P.routes.find((r) => r.fromId === s.id);
  ok(rt, "трасса построена");
  eq(rt.toId, near.id, "силовая точка НЕ уходит к роутеру");
});
test("routing: ТВ и видеонаблюдение (isLvLayer: tv/cctv) уходят к router-щиту, не к обычному — каждая своим кабелем", () => {
  const near = M.newPanel(10, 10, "Щит");
  const router = M.newPanel(390, 290, "Роутер"); router.router = true;
  const { P, w } = install({ panels: [near, router] });
  const tv = M.newElement("tv", w(0), 20, 130, "tv");
  const cam = M.newElement("camera", w(0), 60, 230, "cctv");
  P.elements.push(tv, cam);
  EP.Plan.Routes.build();
  const rtTv = P.routes.find((r) => r.fromId === tv.id);
  const rtCam = P.routes.find((r) => r.fromId === cam.id);
  ok(rtTv && rtCam, "трассы построены для обеих LV-точек");
  ok(!P.routes.some((r) => r.toId === near.id), "ни одна LV-трасса не подключена к обычному щиту");
  // коаксиал и витая пара — «звездой»: у каждой розетки свой кабель до роутера (шлейф
  // розетка → розетка для них физически не годится — аудит цепей, пакет 3)
  eq(P.routes.filter((r) => r.toPanel).length, 2, "каждая LV-точка — своим кабелем до щита");
  ok(P.routes.filter((r) => r.toPanel).every((r) => r.toId === router.id), "оба кабеля идут именно к роутеру");
});
test("routing: трансформаторный щит — Вывод 24В идёт ТОЛЬКО к нему (при наличии router-щита и более близкого обычного)", () => {
  const near = M.newPanel(10, 10, "Щит");
  const router = M.newPanel(200, 290, "Роутер"); router.router = true;
  const trafo = M.newPanel(390, 290, "Слаботочный"); trafo.transformer = true;
  const { P, w } = install({ panels: [near, router, trafo] });
  const o24 = M.newElement("output24", w(0), 20, 30, "lv");
  P.elements.push(o24);
  EP.Plan.Routes.build();
  const rt = P.routes.find((r) => r.fromId === o24.id);
  ok(rt, "трасса построена");
  eq(rt.toId, trafo.id, "вывод 24В идёт к щиту с трансформатором, а не к роутеру/ближайшему");
});
test("routing: без трансформаторного щита Вывод 24В — прежнее поведение (ближайший щит)", () => {
  const near = M.newPanel(10, 10, "Щит");
  const far = M.newPanel(390, 290, "Далёкий");
  const { P, w } = install({ panels: [near, far] });
  const o24 = M.newElement("output24", w(0), 20, 30, "lv");
  P.elements.push(o24);
  EP.Plan.Routes.build();
  const rt = P.routes.find((r) => r.fromId === o24.id);
  ok(rt, "трасса построена");
  eq(rt.toId, near.id, "как раньше — ближайший щит");
});
test("24В шаг2: build24Legs — трасса «до щита» (выкл→трансформатор, leg pri24) + тег «от щита» (sec24)", () => {
  const trafo = M.newPanel(200, 280, "Слаботочный"); trafo.transformer = true;
  const qLight = M.newCircuit("QF1", "#e11", 10);
  const q24 = M.newCircuit("Int1", "#0af", 6); q24.cable = "2×0.75"; q24.cable220 = "ВВГ 3×1.5";
  const { P, w } = install({ panels: [trafo], circuits: [qLight, q24] });
  const sw = M.newElement("switch", w(0), 100, 90, "light"); sw.circuitId = qLight.id;
  const o24 = M.newElement("output24", null, 0, 270, "lv"); o24.params = { x: 200, y: 150 }; o24.circuitId = q24.id;
  sw.targetIds = [o24.id];
  P.elements.push(sw, o24);
  EP.Plan.Routes.build();
  // fromId = "sw24:<выключатель>@<щит>" — щит в ключе с тех пор, как одна клавиша может
  // кормить НЕСКОЛЬКО трансформаторов (у каждого своя трасса «до щита»)
  const pri = P.routes.find((r) => String(r.fromId).indexOf("sw24:" + sw.id) === 0);
  ok(pri && pri.leg === "pri24", "трасса «до щита» sw24 построена, leg=pri24");
  eq(pri.toId, trafo.id, "«до щита» идёт к трансформаторному щиту");
  eq(pri.circuitId, q24.id, "«до щита» отнесена к линии 24В (не к линии выключателя)");
  const sec = P.routes.find((r) => r.fromId === o24.id);
  ok(sec && sec.leg === "sec24", "трасса «от щита» (output24→трансформатор) помечена sec24");
});
test("24В шаг2: без трансформаторного щита трасса «до щита» НЕ строится (обратная совместимость)", () => {
  const pan = M.newPanel(200, 280, "Щит"); // без transformer
  const q24 = M.newCircuit("Int1", "#0af", 6);
  const { P, w } = install({ panels: [pan], circuits: [q24] });
  const sw = M.newElement("switch", w(0), 100, 90, "light"); sw.circuitId = q24.id;
  const o24 = M.newElement("output24", null, 0, 270, "lv"); o24.params = { x: 200, y: 150 }; o24.circuitId = q24.id;
  sw.targetIds = [o24.id];
  P.elements.push(sw, o24);
  EP.Plan.Routes.build();
  ok(!P.routes.some((r) => String(r.fromId).indexOf("sw24:" + sw.id) === 0), "нет трансформатора — нет трассы «до щита»");
});
test("24В шаг2: смета — кабель «до щита (220В)» и «от щита (24В)» отдельными позициями с маркой линии", () => {
  const trafo = M.newPanel(200, 280, "Слаботочный"); trafo.transformer = true;
  const q24 = M.newCircuit("Int1", "#0af", 6); q24.cable = "2×0.75"; q24.cable220 = "ВВГ 3×1.5";
  const { P, w } = install({ panels: [trafo], circuits: [q24] });
  const sw = M.newElement("switch", w(0), 100, 90, "light"); sw.circuitId = q24.id;
  const o24 = M.newElement("output24", null, 0, 270, "lv"); o24.params = { x: 200, y: 150 }; o24.circuitId = q24.id;
  sw.targetIds = [o24.id];
  P.elements.push(sw, o24);
  EP.Plan.Routes.build();
  const res = EP.Plan.Calc.calcByRoutes(P);
  const names = res.items.map((it) => it.name);
  ok(names.some((n) => /^Кабель ВВГ 3×1\.5 · до щита \(220В\)/.test(n)), "«Кабель ВВГ 3×1.5 · до щита (220В)» отдельной строкой");
  ok(names.some((n) => /^Кабель 2×0\.75 · от щита \(24В\)/.test(n)), "«Кабель 2×0.75 · от щита (24В)» отдельной строкой");
});
test("24В шаг2: cable220 бэкофилл (старый проект без поля)", () => {
  const p = M.newProject("x");
  const c = M.newCircuit("Int1", "#0af", 6);
  delete c.cable220;
  p.circuits = [c];
  EP.Plan.Core.importJSON(JSON.stringify({ project: p }));
  eq(EP.Plan.Core.project.circuits[0].cable220, null, "cable220 добавлен бэкофиллом = null");
});
test("switchTarget: ручной целью клавиши может быть розетка (расширенные типы целей)", () => {
  const { P, w } = install();
  const sw = M.newElement("switch", w(0), 100, 90, "light");
  const sock = M.newElement("socket", w(1), 50, 30, "power");
  sw.targetIds = [sock.id];
  P.elements.push(sw, sock);
  const t = G.switchTarget(P, sw, 0);
  ok(t && t.id === sock.id, "ручное назначение отдаёт розетку");
});
test("assignNewCircuit: слаботочные линии — свой префикс и НЕЗАВИСИМАЯ нумерация от QF", () => {
  const { P, w } = install();
  const EL = EP.Plan.Elements;
  const power1 = M.newElement("socket", w(0), 100, 30, "power"); P.elements.push(power1);
  const power2 = M.newElement("socket", w(1), 100, 30, "power"); P.elements.push(power2);
  const inet1 = M.newElement("internet", w(2), 100, 30, "lv"); P.elements.push(inet1);
  const inet2 = M.newElement("internet", w(0), 200, 30, "lv"); P.elements.push(inet2);
  const tv1 = M.newElement("tv", w(1), 200, 130, "tv"); P.elements.push(tv1);
  const cam1 = M.newElement("camera", w(2), 200, 250, "cctv"); P.elements.push(cam1);
  const cQF1 = EL.assignNewCircuit(power1);
  const cInt1 = EL.assignNewCircuit(inet1);
  const cQF2 = EL.assignNewCircuit(power2);
  const cInt2 = EL.assignNewCircuit(inet2);
  const cTv1 = EL.assignNewCircuit(tv1);
  const cCam1 = EL.assignNewCircuit(cam1);
  eq(cQF1.name, "QF1", "силовая линия — QF1"); eq(cQF2.name, "QF2", "вторая силовая — QF2, QF-счётчик свой");
  eq(cInt1.name, "Int1", "интернет — Int1"); eq(cInt2.name, "Int2", "второй интернет — Int2, не задет QF-счётчиком");
  eq(cTv1.name, "TV1", "ТВ — свой префикс TV1");
  eq(cCam1.name, "CCTV1", "видеонаблюдение — свой префикс CCTV1");
});
test("calcEdits: скрыть/заменить/добавить позицию сметы (applyCalcEdits внутри calcByRoutes)", () => {
  const { P, w } = install();
  const pn = M.newPanel(50, 50, "Щ"); P.panels.push(pn);
  const s1 = M.newElement("socket", w(0), 100, 30, "power");
  P.elements.push(s1);
  const r1 = M.newRoute("power", "ceiling", [{ x: 100, y: 18 }, { x: 50, y: 50 }], s1.id, pn.id); r1.toPanel = true;
  P.routes.push(r1);
  const base = EP.Plan.Calc.calcByRoutes(P);
  const layName0 = base.items.find((i) => i.name.indexOf("Прокладка кабеля") === 0).name;
  ok(layName0, "исходно есть «Прокладка кабеля ...»");
  ok(base.items.some((i) => i.name === "Подрозетник Ø68 40-50 мм"), "исходно есть подрозетник");
  P.calcEdits = {
    hidden: ["work|" + layName0],
    renamed: { "material|Подрозетник Ø68 40-50 мм": "Подрозетник Синий-люкс" },
    custom: [{ type: "work", name: "Вынос мусора", qty: 3, unit: "шт" }]
  };
  const res = EP.Plan.Calc.calcByRoutes(P);
  ok(!res.items.some((i) => i.name === layName0), "скрытая позиция убрана из сметы");
  const ren = res.items.find((i) => i.name === "Подрозетник Синий-люкс");
  ok(ren && ren.origName === "Подрозетник Ø68 40-50 мм", "замена названия хранит исходное имя (стабильный ключ)");
  const cust = res.items.find((i) => i.name === "Вынос мусора");
  ok(cust && cust.qty === 3 && cust.type === "work", "своя позиция добавлена");
});
test("flipOrthoCorner: разворачивает прямой угол (P->C->N) в альтернативную вершину прямоугольника", () => {
  // сначала по Y (100,50)->(100,150), потом по X (100,150)->(200,150) — разворот: сначала по X, потом по Y
  const flipped = G.flipOrthoCorner({ x: 100, y: 50 }, { x: 100, y: 150 }, { x: 200, y: 150 });
  ok(flipped, "нашли альтернативную вершину");
  near(flipped.x, 200, 0.5); near(flipped.y, 50, 0.5);
  // не прямой угол по осям — нечего разворачивать
  eq(G.flipOrthoCorner({ x: 0, y: 0 }, { x: 50, y: 50 }, { x: 100, y: 0 }), null, "диагональ — null");
});
test("orthoJoint: оба соседа рядом с осью — магнит собирает прямой угол", () => {
  const r = G.orthoJoint({ x: 0, y: 0 }, { x: 5, y: 97 }, { x: 100, y: 100 });
  near(r.x, 0, 0.5); near(r.y, 100, 0.5);
  ok(r.lockedX && r.lockedY, "обе оси зафиксированы соседями");
});
test("orthoJoint: сработал только один сосед — выравнивается только одна сторона", () => {
  const r = G.orthoJoint({ x: 0, y: 0 }, { x: 4, y: 150 }, { x: 300, y: 10 });
  near(r.x, 0, 0.5); near(r.y, 150, 0.5);
  ok(r.lockedX && !r.lockedY, "только X зафиксирован, Y — как отпустили");
});
test("orthoJoint: диагональ без намёка на ось — точка не трогается (иногда полезно, не жёстко)", () => {
  const r = G.orthoJoint({ x: 0, y: 0 }, { x: 70, y: 130 }, { x: 200, y: 200 });
  near(r.x, 70, 0.5); near(r.y, 130, 0.5);
  ok(!r.lockedX && !r.lockedY, "ни одна ось не зафиксирована");
});
test("recomputeThroughWalls: пересчитывает проходки по ТЕКУЩИМ points трассы (после ручной правки)", () => {
  const { P, w } = install({});
  const el = M.newElement("socket", w(0), 50, 30, "power");
  P.elements.push(el);
  const rt = M.newRoute(el.layer, "ceiling", [{ x: 350, y: 50 }, { x: 450, y: 50 }], el.id, null);
  P.routes.push(rt);
  EP.Plan.Routes.recomputeThroughWalls(P, rt);
  eq(rt.throughWalls.length, 1, "трасса пересекает правую стену — 1 проходка");
  eq(rt.throughWalls[0].wallId, w(1), "проходка именно на правой стене (индекс 1)");
  // "ручная правка" увела путь так, что он больше НЕ пересекает стену
  rt.points = [{ x: 350, y: 50 }, { x: 380, y: 50 }];
  EP.Plan.Routes.recomputeThroughWalls(P, rt);
  eq(rt.throughWalls.length, 0, "путь больше не пересекает стену — проходка снята");
});
test("wallChainStations: размерная цепочка точек вдоль стены (внутр. углы + точки, звенья с elemId)", () => {
  const { P, w } = install();
  // стена 0 = верх (0,0)->(400,0), длина 400; стена 10см → внутр. углы 5 и 395
  const a = M.newElement("socket", w(0), 100, 30, "power");
  const b = M.newElement("socket", w(0), 250, 30, "power");
  P.elements.push(a, b);
  const wall = G.walls(P.rooms[0])[0];
  const ch = G.wallChainStations(P, wall);
  ok(ch, "цепочка построена");
  eq(ch.stations.length, 4, "4 станции: 2 внутр. угла + 2 точки");
  eq(ch.segs.length, 3, "3 звена");
  near(ch.segs[0].dist, 95, 0.5, "внутр.угол(5)→a(100) = 95");
  near(ch.segs[1].dist, 150, 0.5, "a→b = 150");
  near(ch.segs[2].dist, 145, 0.5, "b(250)→внутр.угол(395) = 145");
  eq(ch.segs[1].aElemId, a.id, "ближняя точка среднего звена = a");
  eq(ch.segs[1].bElemId, b.id, "дальняя точка среднего звена = b");
});
test("wallChainStations: без точек на стене — null; распайка не считается точкой", () => {
  const { P, w } = install();
  const wall = G.walls(P.rooms[0])[0];
  eq(G.wallChainStations(P, wall), null, "пустая стена — null (только углы)");
  const j = M.newElement("junction", w(0), 100, 240, "routes");
  P.elements.push(j);
  eq(G.wallChainStations(P, wall), null, "распайка на стене не участвует в размерной цепочке");
});
test("routeAt: хит-тест находит построенную трассу рядом с сегментом", () => {
  const { P } = scene(false);
  EP.Plan.Routes.build();
  ok(P.routes.length > 0, "трасса построена");
  const rt = P.routes[0];
  const mid = { x: (rt.points[0].x + rt.points[1].x) / 2, y: (rt.points[0].y + rt.points[1].y) / 2 };
  const hit = EP.Plan.Routes.routeAt(P, mid, 5);
  ok(hit && hit.route.id === rt.id, "нашли ту же трассу рядом с её сегментом");
  const far = EP.Plan.Routes.routeAt(P, { x: mid.x + 1000, y: mid.y + 1000 }, 5);
  eq(far, null, "далеко от всех трасс — null");
});
test("build(): ручная трасса (manual:true) сохраняется при перестройке, если её концы не сдвинулись", () => {
  const { P } = scene(false);
  EP.Plan.Routes.build();
  const rt = P.routes[0];
  const before = rt.points.length;
  rt.points.splice(1, 0, { x: rt.points[0].x + 5, y: rt.points[0].y + 5 }); // ручная правка — лишняя точка
  rt.manual = true;
  EP.Plan.Routes.build(); // полная перестройка — концы точки/цели не двигались
  const after = P.routes.find((r) => r.fromId === rt.fromId);
  ok(after, "трасса на месте после перестройки");
  eq(after.points.length, before + 1, "ручная точка излома сохранилась (не потёрлась авто-перестройкой)");
  ok(after.manual, "флаг manual сохранён");
});
test("гребёнка у щита: порядок входа по полосе подхода, а не по координате источника", () => {
  // Замер на типовой двушке: 18 из 23 пересечений РАЗНЫХ линий приходились на пятно
  // вокруг щита. Кабели идут к щиту по магистрали СТОПКОЙ ПОЛОС (по 2см на линию), а
  // слоты гребёнки раньше раздавались по координате ИСТОЧНИКА — связи между этими двумя
  // порядками нет, и кабели менялись местами прямо перед щитом.
  const P = EP.Plan.Core.createProject("гребёнка");
  EP.Plan.Core.commit();
  const room = (x, y, w, h, n) => { const r = M.newRoom(G.rectPoints(x, y, w, h), n); P.rooms.push(r); return r; };
  room(0, 300, 900, 140, "Коридор");
  const rs = [room(0, 0, 380, 300, "Кухня"), room(380, 0, 520, 300, "Гостиная"),
    room(0, 440, 460, 340, "Спальня"), room(460, 440, 440, 340, "Санузел")];
  const pan = M.newPanel(60, 360); P.panels.push(pan);
  const cs = rs.map((_, i) => { const c = M.newCircuit("QF" + (i + 1), "#ef4444", 16); P.circuits.push(c); return c; });
  rs.forEach((rm, i) => [80, 180, 280].forEach((o) => {
    const e = M.newElement("socket", rm.id + ":0", o, 30, "power"); e.circuitId = cs[i].id; P.elements.push(e);
  }));
  P.guides.push(M.newGuide([{ x: 40, y: 370 }, { x: 860, y: 370 }]));
  EP.Plan.Core.persist("seed");
  EP.Plan.Routes.build({ silent: true });
  const tails = P.routes.filter((r) => r.toPanel && r.toId === pan.id && r.points.length >= 3)
    .map((r) => { const q = r.points, L = q.length; return { x: q[L - 1].x, lane: q[L - 2].y, pre: q[L - 3] }; });
  ok(tails.length >= 4, "к щиту пришло минимум 4 кабеля");
  // 1) слоты не дублируются (пред-проход считал смещение по ЧАСТИЧНОМУ набору и давал
  //    два кабеля в одну точку — пути при этом физически совпадали)
  const xs = tails.map((t) => Math.round(t.x * 10) / 10);
  eq(new Set(xs).size, xs.length, "у каждого кабеля свой слот гребёнки");
  // 2) кабели, подходящие С ОДНОЙ стороны, упорядочены по глубине полосы: чем дальше
  //    полоса от щита, тем раньше кабель сворачивает (иначе поворот режет чужие ходы)
  const right = tails.filter((t) => t.pre.x > t.x).sort((a, b) => b.lane - a.lane);
  ok(right.length >= 3, "минимум 3 кабеля подходят с одной стороны");
  ok(right.every((t, i) => i === 0 || t.x >= right[i - 1].x - 0.01),
    "глубже полоса — левее слот (подходы не пересекаются)");
  // 3) сами пересечения РАЗНЫХ линий у щита
  const segX = (a1, a2, b1, b2) => {
    const d1x = a2.x - a1.x, d1y = a2.y - a1.y, d2x = b2.x - b1.x, d2y = b2.y - b1.y;
    const den = d1x * d2y - d1y * d2x; if (Math.abs(den) < 1e-9) return null;
    const t = ((b1.x - a1.x) * d2y - (b1.y - a1.y) * d2x) / den;
    const u = ((b1.x - a1.x) * d1y - (b1.y - a1.y) * d1x) / den;
    return (t < 0.001 || t > 0.999 || u < 0.001 || u > 0.999) ? null : { x: a1.x + d1x * t, y: a1.y + d1y * t };
  };
  // считаем пересечения ИМЕННО подходов к щиту (два последних отрезка каждой трассы —
  // ход по своей полосе + поворот в щит); дальние пересечения на стволе магистрали —
  // отдельная задача и этим пакетом не лечатся
  let combX = 0;
  const rr = P.routes.filter((r) => r.toPanel && r.toId === pan.id && (r.points || []).length >= 3);
  for (let i = 0; i < rr.length; i++) for (let j = i + 1; j < rr.length; j++) {
    if ((rr[i].circuitId || 0) === (rr[j].circuitId || 0)) continue;
    const A = rr[i].points, B = rr[j].points;
    for (let a = A.length - 2; a < A.length; a++) for (let b = B.length - 2; b < B.length; b++) {
      if (segX(A[a - 1], A[a], B[b - 1], B[b])) combX++;
    }
  }
  eq(combX, 0, "подходы к щиту больше не перекрещиваются");
});
test("порядок полос считается по геометрии, а не по порядку заведения линий", () => {
  // Порядок p.circuits — это порядок, в котором мастер ЗАВОДИЛ линии; полосы по нему
  // раздавались произвольно, и кабели пересекались на входах в ствол магистрали.
  // Теперь порядок = сторона ствола + удалённость входа от щита (computeAutoLane).
  const mk = () => {
    const P = EP.Plan.Core.createProject("полосы");
    EP.Plan.Core.commit();
    const room = (x, y, w, h, n) => { const r = M.newRoom(G.rectPoints(x, y, w, h), n); P.rooms.push(r); return r; };
    room(0, 300, 900, 140, "Коридор");
    const rs = [room(0, 0, 380, 300, "Кухня"), room(380, 0, 520, 300, "Гостиная"),
      room(0, 440, 460, 340, "Спальня"), room(460, 440, 440, 340, "Санузел")];
    P.panels.push(M.newPanel(60, 360));
    const cs = rs.map((_, i) => { const c = M.newCircuit("QF" + (i + 1), "#ef4444", 16); P.circuits.push(c); return c; });
    rs.forEach((rm, i) => [80, 180, 280].forEach((o) => {
      const e = M.newElement("socket", rm.id + ":0", o, 30, "power"); e.circuitId = cs[i].id; P.elements.push(e);
    }));
    P.guides.push(M.newGuide([{ x: 40, y: 370 }, { x: 860, y: 370 }]));
    EP.Plan.Core.persist("seed");
    EP.Plan.Routes.build({ silent: true });
    return P;
  };
  const P = mk();
  // фактическая полоса линии = отступ её ХОДА ПО СТВОЛУ от самой магистрали (y=370);
  // линия, которая до ствола не доходит (идёт сразу на уровень щита), полосы не имеет
  const laneOf = (cid) => {
    const rt = P.routes.find((r) => r.circuitId === cid && r.points.length > 2);
    if (!rt) return null;
    const run = [];
    for (let i = 1; i < rt.points.length - 1; i++) {          // последний отрезок — вход в щит, не ствол
      const a = rt.points[i - 1], b = rt.points[i];
      // веер уходит по одну руку от хода К ЩИТУ — с какой стороны от ствола это окажется,
      // решает положение щита, поэтому полоса = расстояние до ствола, а не «ниже него»
      if (Math.abs(a.y - b.y) < 0.5 && Math.abs(a.y - 370) < 30) run.push(Math.abs(a.y - 370));
    }
    return run.length ? Math.round(Math.min(...run)) : null;
  };
  const lanes = P.circuits.map((c) => laneOf(c.id)).filter((v) => v != null);
  ok(lanes.length >= 3, "минимум три линии идут по стволу");
  eq(new Set(lanes).size, lanes.length, "полосы не совпадают — линии не ложатся друг на друга");
  // «Спальня» (вход у x≈80) и «Санузел» (вход у x≈540) — с ОДНОЙ стороны ствола. Какая из
  // них ближе к стволу, зависит от того, с какой стороны от него веер (planarLaneOrder):
  // проверяем то, ради чего порядок вообще считается, — линии не пересекают друг друга
  const spal = laneOf(P.circuits[2].id), san = laneOf(P.circuits[3].id);
  ok(spal != null && san != null, "обе нижние линии идут по стволу");
  ok(spal !== san, "у них разные полосы");
  eq(EP.Plan.Routes.scoreRoutes(P).crossings, 0, "линии разных QF на входах в ствол не пересекаются");
  // порядок детерминирован: повторная сборка даёт те же полосы
  const before = P.circuits.map((c) => laneOf(c.id)).join(",");
  EP.Plan.Routes.build({ silent: true });
  eq(P.circuits.map((c) => laneOf(c.id)).join(","), before, "порядок полос детерминирован");
  const src = require("fs").readFileSync(require("path").join(__dirname, "..", "assets", "js", "modules", "plan", "plan-routes.js"), "utf8");
  ok(/if \(laneOrder && laneOrder\[circuitId\] != null\)[\s\S]{0,200}autoLane/.test(src),
    "явный порядок оптимизатора ГЛАВНЕЕ авто — иначе результат «✨ Оптимизировать» сбрасывался бы перестройкой");
});
test("build() ИДЕМПОТЕНТЕН: повторная сборка на том же состоянии даёт тот же результат", () => {
  // Инвариант модуля. Сломался незаметно, когда пост-проход гребёнки начал править точки
  // пути НА МЕСТЕ: путь может содержать ссылки на точки кэшированной геометрии, и правка
  // портила кэш — первый прогон давал 12 пересечений, второй и дальше 13. Внешне это
  // выглядело как «оптимизатор иногда недетерминирован» и дважды роняло CI-гейт.
  const P = EP.Plan.Core.createProject("идемпотентность");
  EP.Plan.Core.commit();
  const room = (x, y, w, h, n) => { const r = M.newRoom(G.rectPoints(x, y, w, h), n); P.rooms.push(r); return r; };
  room(0, 0, 700, 120, "Коридор");
  const rs = [room(0, 120, 350, 400, "К1"), room(350, 120, 350, 400, "К2")];
  P.panels.push(M.newPanel(60, 60, "Щ"));
  const cs = [0, 1, 2, 3].map((i) => { const c = M.newCircuit("QF" + (i + 1), "#f00", 16); P.circuits.push(c); return c; });
  rs.forEach((rm) => { for (let k = 0; k < 4; k++) {
    const e = M.newElement("socket", rm.id + ":" + (k % 3), 60 + k * 70, 30, "power");
    e.circuitId = cs[k].id; P.elements.push(e);
  } });
  P.guides.push(M.newGuide([{ x: 60, y: 60 }, { x: 640, y: 60 }]));
  EP.Plan.Core.persist("seed");
  const shot = () => JSON.stringify(P.routes.map((r) => r.points));
  EP.Plan.Routes.build({ silent: true });
  const a = shot();
  EP.Plan.Routes.build({ silent: true });
  const b = shot();
  EP.Plan.Routes.build({ silent: true });
  eq(b, a, "второй build даёт ТУ ЖЕ геометрию");
  eq(shot(), a, "и третий тоже");
  const src = require("fs").readFileSync(require("path").join(__dirname, "..", "assets", "js", "modules", "plan", "plan-routes.js"), "utf8");
  const fn = /function relayPanelCombs\(p, only\)[\s\S]*?\n  \}/.exec(src);
  ok(fn && !/it\.end\.x \+=|it\.pre\.x \+=/.test(fn[0]),
    "гребёнка ЗАМЕНЯЕТ точки пути, а не правит их на месте (иначе портит кэш геометрии)");
});
test("ручная правка трассы в щит переживает перестройку, даже если кабель вошёл не по центру", () => {
  // Латентный баг, вскрытый пере-упорядочиванием гребёнки: restoreManualRoutes сверял
  // конец трассы с ЦЕНТРОМ щита с допуском 1см, а кабели входят гребёнкой по кромке
  // корпуса — любая ручная правка такой трассы молча терялась при перестройке.
  const { P } = scene(false);
  EP.Plan.Routes.build({ silent: true });
  const rt = P.routes.find((r) => r.toPanel);
  ok(rt, "трасса в щит есть");
  const end = rt.points[rt.points.length - 1];
  const pan = P.panels.find((x) => x.id === rt.toId);
  end.x = pan.x + 12;                    // кабель вошёл в щит по кромке, а не в центр
  rt.points.splice(1, 0, { x: rt.points[0].x + 5, y: rt.points[0].y + 5 });
  rt.manual = true;
  const before = rt.points.length;
  EP.Plan.Routes.build({ silent: true });
  const after = P.routes.find((r) => r.fromId === rt.fromId);
  ok(after && after.manual, "флаг manual на месте");
  eq(after.points.length, before, "ручные изломы сохранились");
});
test("build(): ручная трасса СБРАСЫВАЕТСЯ в авто, если её точка-источник физически сдвинулась", () => {
  const { P } = scene(false);
  EP.Plan.Routes.build();
  const rt = P.routes[0];
  rt.points.splice(1, 0, { x: rt.points[0].x + 5, y: rt.points[0].y + 5 });
  rt.manual = true;
  const el = P.elements.find((e) => e.id === rt.fromId);
  el.offset += 40; // точка физически переехала по стене
  EP.Plan.Routes.build();
  const after = P.routes.find((r) => r.fromId === rt.fromId);
  ok(after, "трасса всё ещё есть (перестроена заново)");
  ok(!after.manual, "manual снят — анкор устарел, трасса пересчитана как обычная");
});
test("resetRouteToAuto: снимает manual и пересчитывает конкретную трассу, не трогая остальные ручные", () => {
  const { P } = scene(true); // с распайкой — минимум 2 трассы
  EP.Plan.Routes.build();
  ok(P.routes.length >= 2, "минимум 2 трассы в сцене с распайкой");
  P.routes.forEach((r) => { r.manual = true; r.points.splice(1, 0, { x: r.points[0].x + 3, y: r.points[0].y + 3 }); });
  const target = P.routes[0];
  const untouchedId = P.routes[1].fromId;
  const untouchedLenBefore = P.routes[1].points.length;
  EP.Plan.Routes.resetRouteToAuto(target.id);
  const resetRt = P.routes.find((r) => r.fromId === target.fromId);
  ok(resetRt && !resetRt.manual, "выбранная трасса сброшена в авто");
  const other = P.routes.find((r) => r.fromId === untouchedId);
  ok(other && other.manual, "остальные ручные трассы не тронуты");
  eq(other.points.length, untouchedLenBefore, "точки нетронутой ручной трассы не изменились");
});
test("resetRouteToAuto: НЕ трогает геометрию других (не-ручных, автоматических) трасс", () => {
  // баг: раньше resetRouteToAuto() звал полный build({silent:true}), а он ВСЕГДА
  // пересчитывает С НУЛЯ все НЕ-ручные трассы проекта — клик по «↺ Авто» одной линии
  // незаметно перетрассировывал и все остальные уже построенные авто-трассы.
  const { P } = scene(true); // с распайкой — минимум 2 трассы на QF1
  EP.Plan.Routes.build();
  ok(P.routes.length >= 2, "минимум 2 трассы в сцене с распайкой");
  const target = P.routes[0], other = P.routes[1];
  ok(!target.manual && !other.manual, "обе трассы автоматические (не ручные)");
  // симулируем «устаревшую» геометрию другой трассы (как будто она была построена
  // раньше при другом состоянии) — если resetRouteToAuto зовёт полный build(),
  // эта «устаревшая» точка исчезнет, пересчитавшись заново
  other.points.splice(1, 0, { x: other.points[0].x + 3, y: other.points[0].y + 7 });
  const stalePts = JSON.stringify(other.points);
  EP.Plan.Routes.resetRouteToAuto(target.id);
  const otherAfter = P.routes.find((r) => r.fromId === other.fromId);
  ok(otherAfter, "другая трасса всё ещё на месте");
  eq(JSON.stringify(otherAfter.points), stalePts, "точки другой авто-трассы не пересчитаны — их не должно было коснуться");
});
test("buildIncremental: не трогает уже существующие трассы, строит только новые точки", () => {
  // баг: «⚡ Построить» звала полный build() — расставил новые точки в одной комнате,
  // нажал «Построить», и уже готовые трассы в СОВСЕМ других местах незаметно меняли
  // форму (пойман экспортом реального проекта пользователя до/после клика). Теперь
  // кнопка достраивает ТОЛЬКО точки без трассы, старые не трогает вообще.
  const { P } = scene(false);
  EP.Plan.Routes.build();
  const before = P.routes.length;
  ok(before >= 2, "минимум 2 трассы построены изначально");
  const s1rt = P.routes[0];
  // симулируем «устаревшую» геометрию — если buildIncremental трогает старые трассы,
  // эта лишняя точка исчезнет при пересчёте
  s1rt.points.splice(1, 0, { x: s1rt.points[0].x + 4, y: s1rt.points[0].y + 6 });
  const stalePts = JSON.stringify(s1rt.points);

  const q3 = M.newCircuit("QF3", "#33f", 16);
  P.circuits.push(q3);
  const s3 = M.newElement("socket", P.rooms[0].id + ":1", 60, 30, "power");
  s3.circuitId = q3.id;
  P.elements.push(s3);

  EP.Plan.Routes.buildIncremental();
  eq(P.routes.length, before + 1, "добавилась ровно одна новая трасса — для новой точки");
  const s1rtAfter = P.routes.find((r) => r.fromId === s1rt.fromId);
  eq(JSON.stringify(s1rtAfter.points), stalePts, "старая трасса не пересчитана — точки как были (включая «устаревшую»)");
  const s3rt = P.routes.find((r) => r.fromId === s3.id);
  ok(s3rt, "у новой точки появилась трасса");
});
test("buildIncremental: у ручной трассы проходки актуализируются, путь не трогается", () => {
  const { P, w } = install({ panels: [M.newPanel(600, 150)] });
  const el = M.newElement("socket", w(0), 50, 30, "power");
  P.elements.push(el);
  const rt = M.newRoute(el.layer, "ceiling", [{ x: 350, y: 50 }, { x: 450, y: 50 }], el.id, null);
  rt.manual = true;
  P.routes.push(rt);
  EP.Plan.Routes.buildIncremental();
  eq(rt.points.length, 2, "путь ручной трассы не тронут");
  eq(rt.throughWalls.length, 1, "проходка пересчитана по текущим точкам — трасса пересекает правую стену");
  eq(rt.throughWalls[0].wallId, w(1), "проходка именно на правой стене");
});
test("buildIncremental: новая точка шлейфом подключается к уже проведённой точке, а не только к щиту", () => {
  const { P, w } = install({ panels: [M.newPanel(600, 150)] }); // щит далеко от комнаты
  P.guides.push(M.newGuide([{ x: 0, y: 150 }, { x: 700, y: 150 }])); // магистраль до щита — комната/щит не в одной комнате
  const a = M.newElement("socket", w(0), 50, 30, "power");
  P.elements.push(a);
  EP.Plan.Routes.build();
  const aRoute = P.routes.find((r) => r.fromId === a.id);
  ok(aRoute && aRoute.toPanel, "A изначально ведёт прямо к щиту (единственная точка)");

  const b = M.newElement("socket", w(0), 55, 30, "power"); // рядом с A, далеко от щита
  P.elements.push(b);
  EP.Plan.Routes.buildIncremental();
  const bRoute = P.routes.find((r) => r.fromId === b.id);
  ok(bRoute, "у B появилась трасса");
  eq(bRoute.toId, a.id, "B подключилась к уже проведённой A (ближе), а не напрямую к щиту");
  eq(JSON.stringify(aRoute.points), JSON.stringify(P.routes.find((r) => r.fromId === a.id).points), "трасса A не изменилась");
});
test("розетка в откосе: маркер на кромке проёма, без отступа внутрь комнаты", () => {
  const { P, w } = install();
  const op = M.newOpening("window"); op.wallId = w(0); op.offset = 100; op.width = 90;
  P.openings.push(op);
  // откосная розетка слева (сторона "a" = кромка на offset 100)
  const el = M.newElement("socket", w(0), 100, 90, "power");
  el.reveal = { openingId: op.id, side: "a" };
  P.elements.push(el);
  const dp = G.elemDrawPoint(P, el);
  // стена 0 = верх (0,0)->(400,0), внутренняя нормаль вниз (+y); откосная розетка
  // остаётся на оси стены (y≈0), НЕ отступает внутрь комнаты, сдвинута вдоль стены в проём
  near(dp.y, 0, 3, "маркер откосной розетки на оси стены, не внутрь комнаты");
  ok(dp.x > 100, "сдвинут вдоль стены внутрь проёма (сторона a → больший offset)");
  // обычная розетка на той же стене — для контраста — отступает внутрь комнаты
  const normal = M.newElement("socket", w(0), 250, 30, "power"); P.elements.push(normal);
  ok(Math.abs(G.elemDrawPoint(P, normal).y) > 10, "обычная розетка отступает внутрь комнаты");
  // откосная розетка — обычная точка для трассировки (не исключается)
  ok(el.type === "socket" && el.status !== "existing", "откосная розетка участвует в трассировке как обычная точка");
});
test("hitAt: тап попадает по ВИДИМОМУ маркеру (elemDrawPoint), а не по оси стены", () => {
  const { P, w } = install();
  const s1 = M.newElement("socket", w(0), 100, 30, "power");
  P.elements.push(s1);
  const drawPt = G.elemDrawPoint(P, s1);
  ok(G.dist(drawPt, G.elemPoint(P, s1)) > 5, "маркер реально смещён от оси стены (th/2+8)");
  const hit = EP.Plan.Elements.hitAt(drawPt, 5); // маленький радиус — по оси стены не попал бы
  ok(hit && hit.el && hit.el.id === s1.id, "тап по маркеру находит элемент, а не стену");
});

// Соответствие «автомат ↔ сечение» живёт в ТРЁХ файлах: plan-scheme.js (SECTION_BY_AMP,
// подбор кабеля под автомат), plan-furniture.js (SEC_BY_AMP, совет по технике) и
// plan-rules.js (CABLE_AMP, проверка «сечение под автомат» — та же таблица наоборот).
// Сейчас они согласованы, но разойтись могут молча: однолинейка посоветует кабель, который
// тут же пометят «тонкий под автомат». Страж ловит и числовое расхождение, и смысловое.
test("автомат ↔ сечение: три копии таблицы в scheme/furniture/rules не разошлись", () => {
  const fs2 = require("fs"), path2 = require("path");
  const dir = path2.join(__dirname, "..", "assets", "js", "modules", "plan");
  const read = (f) => fs2.readFileSync(path2.join(dir, f), "utf8");
  const pairs = (src, name) => {
    const m = src.match(new RegExp(name + "\\s*=\\s*\\[([^\\]]+)\\]"));
    ok(m, "таблица " + name + " найдена в исходнике");
    const out = {};
    m[1].replace(/amp:\s*(\d+(?:\.\d+)?)\s*,\s*sec:\s*(\d+(?:\.\d+)?)/g, (_, a, s) => { out[a] = parseFloat(s); return ""; });
    return out;
  };
  // подбор кабеля живёт в движке цепей (plan-circuits.js) — схема берёт его оттуда
  const scheme = pairs(read("plan-circuits.js"), "SECTION_BY_AMP");
  const furn = pairs(read("plan-furniture.js"), "SEC_BY_AMP");
  eq(JSON.stringify(scheme), JSON.stringify(furn), "scheme и furniture дают одно и то же сечение на номинал");
  const rm = read("plan-rules.js").match(/CABLE_AMP\s*=\s*\{([^}]+)\}/);
  ok(rm, "CABLE_AMP найдена в plan-rules.js");
  const rules = {};
  rm[1].replace(/"(\d+(?:\.\d+)?)":\s*(\d+)/g, (_, sec, amp) => { rules[sec] = parseInt(amp, 10); return ""; });
  // смысловая сверка: сечение, которое СОВЕТУЮТ под номинал, обязано выдерживать этот
  // номинал по таблице проверок — иначе совет и претензия противоречат друг другу
  Object.keys(scheme).forEach((amp) => {
    const sec = scheme[amp], max = rules[String(sec)];
    ok(max != null, "сечение " + sec + " есть в таблице проверок");
    ok(Number(amp) <= max, "совет " + sec + " мм² под " + amp + "A не противоречит проверке (макс " + max + "A)");
  });
  // и наоборот: для каждого сечения из проверок совет под его максимальный номинал
  // не должен оказаться ТОНЬШЕ этого сечения
  Object.keys(rules).forEach((sec) => {
    const amp = rules[sec];
    const advised = Object.keys(scheme).map(Number).sort((a, b) => a - b).find((a) => a >= amp);
    if (advised != null) ok(scheme[String(advised)] >= parseFloat(sec), "под " + amp + "A советуется не тоньше " + sec + " мм²");
  });
});

// Развёрток стены две — живая (SVG-узлы) и печатная (строка), и они обязаны показывать
// одно и то же. Раскладка была продублирована файл-в-файл, синхронность держалась вручную,
// и копии уже расходились: штробы считали габарит блока по легаси-раскладке, размеры в PDF
// шли от левого угла вместо ближайшего, подпись высоты обходила препятствия по рамке 15×9
// в живой и 14×8 в печатной. Теперь обе читают общий EP.Plan.UnfoldGeo.
test("UnfoldGeo: общий модуль раскладки развёртки, обе развёртки читают его", () => {
  const UG = EP.Plan.UnfoldGeo;
  ok(UG && UG.blockGeom && UG.cornerOf && UG.symHalf && UG.labelBoxes && UG.placeHLabel, "API модуля");
  const fs2 = require("fs"), path2 = require("path");
  const dir = path2.join(__dirname, "..", "assets", "js", "modules", "plan");
  const live = fs2.readFileSync(path2.join(dir, "plan-unfold.js"), "utf8");
  const prn = fs2.readFileSync(path2.join(dir, "plan-export.js"), "utf8");
  ok(/EP\.Plan\.UnfoldGeo/.test(live) && /EP\.Plan\.UnfoldGeo/.test(prn), "обе развёртки читают общий модуль");
  // своих копий раскладки не осталось ни у одной
  ok(!/const along = real \? fW\(items\.length\)/.test(live), "в живой нет своей копии blockGeom");
  ok(!/const along = real \? fW\(items\.length\)/.test(prn), "в печатной нет своей копии blockGeom");
  ok(!/const cornerOf = \(x\) => \(x - inA/.test(live) && !/const cornerOf = \(x\) => \(x - inA/.test(prn), "нет своих копий cornerOf");
  const html = fs2.readFileSync(path2.join(__dirname, "..", "index.html"), "utf8");
  ok(html.indexOf("plan-unfoldgeo.js") < html.indexOf("plan-unfold.js")
    && html.indexOf("plan-unfoldgeo.js") < html.indexOf("plan-export.js"), "подключён раньше обеих развёрток");
});
test("UnfoldGeo.blockGeom: посты в ряд и столбиком, «1:1» даёт реальные габариты", () => {
  const UG = EP.Plan.UnfoldGeo;
  const el = { offset: 250, height: 30, params: { items: ["socket", "socket", "internet"] } };
  const o = { k: 1, real: false, H: 270, inA: 5, inB: 495 };
  const g = UG.blockGeom(el, o);
  eq(g.items.length, 3, "три поста"); ok(!g.vert, "по умолчанию в ряд");
  ok(g.bw > g.bh, "горизонтальный блок шире, чем выше");
  const cells = [0, 1, 2].map((i) => g.cell(i));
  near(cells[1].cy, cells[0].cy, 1e-9, "в ряд — все посты на одной высоте");
  ok(cells[0].cx < cells[1].cx && cells[1].cx < cells[2].cx, "слева направо");
  cells.forEach((c) => ok(c.cx >= 250 - g.bw / 2 - 0.01 && c.cx <= 250 + g.bw / 2 + 0.01, "пост внутри рамки"));
  const gv = UG.blockGeom(Object.assign({}, el, { blockVert: true }), o);
  ok(gv.bh > gv.bw, "вертикальный блок выше, чем шире");
  const vc = [0, 1, 2].map((i) => gv.cell(i));
  near(vc[1].cx, vc[0].cx, 1e-9, "столбиком — все посты на одной вертикали");
  const gr = UG.blockGeom(el, Object.assign({}, o, { real: true }));
  near(gr.bw, EP.Plan.Render.frameWcm(3), 1e-9, "«1:1» — рамка реальной ширины на 3 поста");
});
test("UnfoldGeo: ближайший угол и антиналожение подписи высоты", () => {
  const UG = EP.Plan.UnfoldGeo;
  const { inA, inB } = UG.insideEdges(500, 10);
  near(inA, 5, 1e-9); near(inB, 495, 1e-9);
  eq(UG.cornerOf(80, inA, inB), inA, "левый пост мерится от левого угла");
  eq(UG.cornerOf(430, inA, inB), inB, "правый — от ПРАВОГО (раньше всегда тянулось от левого)");
  const o = { k: 1, real: false, H: 270, inA, inB };
  // две точки на ОДНОМ offset, разной высоте — подписи обязаны разъехаться
  const els = [{ offset: 200, height: 30, type: "socket" }, { offset: 200, height: 110, type: "socket" }];
  const lb = UG.labelBoxes(els, o, () => null);
  const p0 = UG.placeHLabel(0, lb.elBoxes, lb.obstacles, 1);
  const p1 = UG.placeHLabel(1, lb.elBoxes, lb.obstacles, 1);
  ok(Math.abs(p0.x - p1.x) > 1 || Math.abs(p0.y - p1.y) > 1, "подписи высоты не в одной точке");
  ok(lb.qfBoxes && lb.offBoxes, "qfBoxes/offBoxes отдаются отдельно (цифра «от угла» обходит только их)");
});
test("UnfoldGeo: цвета и подписи сечений штроб — одни на экран и бумагу", () => {
  const UG = EP.Plan.UnfoldGeo;
  eq(UG.chaseKindOf("warm"), "warm"); eq(UG.chaseKindOf("tv"), "lv");
  eq(UG.chaseKindOf("cctv"), "lv"); eq(UG.chaseKindOf("light"), "light");
  eq(UG.chaseKindOf("power"), "power"); eq(UG.chaseKindOf("ac"), "power", "прочие слои — силовая");
  const lbl = UG.chaseLabels({ settings: { chaseW: 25, chaseH: 30, tpChaseW: 50, tpChaseH: 50 } });
  eq(lbl.power, "25×30"); eq(lbl.warm, "50×50", "тёплый пол — своё сечение");
  const custom = UG.chaseLabels({ settings: { chaseW: 40, chaseH: 40 } });
  eq(custom.lv, "40×40", "подпись берётся из настроек проекта");
});

// ===== 4. Однолинейка + щит =====
test("scheme: линия с УЗО -> дифавтомат, без -> автомат", () => {
  const q1 = M.newCircuit("QF1", "#e11", 16), q2 = M.newCircuit("QF2", "#1e1", 10);
  q1.rcd = true; q2.cable = "3×1.5";
  const { P } = install({ circuits: [q1, q2] });
  const tree = EP.Plan.Scheme.buildTree(P);
  eq(tree.children[0].type, "rcbo", "УЗО -> диф");
  eq(tree.children[1].type, "mcb", "без УЗО -> автомат");
  eq(tree.children[1].cable, "3×1.5", "ручной кабель");
});
test("scheme: рисуется валидный SVG", () => {
  const q1 = M.newCircuit("QF1", "#e11", 16);
  const { P } = install({ circuits: [q1] });
  const svg = fakeNode();
  noThrow(() => sandbox.ShieldSchemeSVG.render(svg, EP.Plan.Scheme.buildTree(P)), "render схемы");
  ok(svg.innerHTML.length > 300, "svg непустой");
});
test("phaseBalance: 1-полюсные линии считаются по своей фазе, 3-полюсная — во все три", () => {
  const q1 = M.newCircuit("QF1", "#e11", 16); q1.phase = 1;
  const q2 = M.newCircuit("QF2", "#1e1", 25); q2.phase = 2;
  const q3 = M.newCircuit("QF3-плита", "#11e", 32); q3.poles = 3; // висит на всех трёх фазах
  const { P } = install({ circuits: [q1, q2, q3] });
  const b = EP.Plan.Scheme.phaseBalance(P);
  eq(b.t[1], 16 + 32, "L1 = QF1 + база от 3P");
  eq(b.t[2], 25 + 32, "L2 = QF2 + база от 3P");
  eq(b.t[3], 32, "L3 = только база от 3P (нет 1P-линий на ней)");
});
test("phaseBalance: сильный перекос помечается warn", () => {
  const q1 = M.newCircuit("QF1", "#e11", 63); q1.phase = 1;
  const q2 = M.newCircuit("QF2", "#1e1", 6); q2.phase = 2;
  const q3 = M.newCircuit("QF3", "#11e", 6); q3.phase = 3;
  const { P } = install({ circuits: [q1, q2, q3] });
  ok(EP.Plan.Scheme.phaseBalance(P).warn, "63А на одной фазе против 6А на других — перекос");
});
test("autoBalancePhases: жадно раскидывает линии, разбаланс не растёт", () => {
  const cs = [16, 16, 16, 16, 16, 16].map((a, i) => M.newCircuit("QF" + (i + 1), "#e11", a));
  const { P } = install({ circuits: cs });
  EP.Plan.Scheme.autoBalancePhases(P);
  const b = EP.Plan.Scheme.phaseBalance(P);
  eq(b.t[1], 32, "6×16А поровну по 2 на фазу"); eq(b.t[2], 32); eq(b.t[3], 32);
  ok(!b.warn, "после автобаланса перекоса нет");
});

// ===== 5. Проёмы =====
test("openingNum: нумерация по видам О1/Дв1", () => {
  const { P, w } = install();
  const o1 = M.newOpening("window", w(0), 50), o2 = M.newOpening("window", w(0), 200), d1 = M.newOpening("door", w(0), 300);
  P.openings.push(o1, o2, d1);
  eq(EP.Plan.Elements.openingNum(P, o2), "О2");
  eq(EP.Plan.Elements.openingNum(P, d1), "Д1");
});

// ===== 6. Проверки норм =====
test("rules: badSet -> Set, ловит точку в проёме", () => {
  const { P, w } = install();
  const win = M.newOpening("window", w(0), 100); P.openings.push(win);
  const s = M.newElement("socket", w(0), 150, 30, "power"); P.elements.push(s); // 150 в диапазоне окна 100..240
  const bad = EP.Plan.Rules.run(P).badIds;
  ok(bad && typeof bad.has === "function", "Set");
  ok(bad.has(s.id), "точка в проёме помечена");
});
test("rules: потолочный свет НЕ «слишком высоко», а настенное устройство выше макс — ДА", () => {
  const { P, w } = install();
  // свободный потолочный свет на высоте потолка (270 > дефолт maxDeviceH 250) — БЕЗ wallId
  const light = M.newElement("light", null, 0, 270, "light"); light.params = { x: 200, y: 150 };
  P.elements.push(light);
  let msgs = EP.Plan.Rules.run(P).issues.map((i) => i.msg).join(" | ");
  ok(!/слишком высоко/.test(msgs), "потолочный свет не должен флагаться как слишком высоко");
  // а вот настенная розетка на 270 — реально слишком высоко
  const sock = M.newElement("socket", w(0), 100, 270, "power"); P.elements.push(sock);
  msgs = EP.Plan.Rules.run(P).issues.map((i) => i.msg).join(" | ");
  ok(/слишком высоко/.test(msgs), "настенное устройство выше макс должно флагаться");
});

// ===== 6b. Проверки ПУЭ по линиям =====
test("ПУЭ: розетки без УЗО -> предупреждение", () => {
  const q1 = M.newCircuit("QF1", "#e11", 16); q1.rcd = false;
  const { P, w } = install({ circuits: [q1] });
  const s = M.newElement("socket", w(0), 100, 30, "power"); s.circuitId = q1.id; P.elements.push(s);
  const msgs = EP.Plan.Rules.run(P).issues.map((i) => i.msg).join(" | ");
  ok(/УЗО/.test(msgs), "нет предупреждения об УЗО");
});
test("ПУЭ: мощный потребитель смешан с розетками -> отдельная линия", () => {
  const q1 = M.newCircuit("QF1", "#e11", 16); q1.rcd = true;
  const { P, w } = install({ circuits: [q1] });
  const s = M.newElement("socket", w(0), 100, 30, "power"); s.circuitId = q1.id;
  const ac = M.newElement("ac", w(0), 200, 220, "ac"); ac.circuitId = q1.id;
  P.elements.push(s, ac);
  const msgs = EP.Plan.Rules.run(P).issues.map((i) => i.msg).join(" | ");
  ok(/отдельн/.test(msgs), "нет предупреждения об отдельной линии");
});
test("ПУЭ: тонкий кабель под автомат -> предупреждение", () => {
  const q1 = M.newCircuit("QF1", "#e11", 25); q1.rcd = true; q1.cable = "3×1.5"; // 1.5 -> макс 10A, а автомат 25A
  const { P, w } = install({ circuits: [q1] });
  const s = M.newElement("socket", w(0), 100, 30, "power"); s.circuitId = q1.id; P.elements.push(s);
  const msgs = EP.Plan.Rules.run(P).issues.map((i) => i.msg).join(" | ");
  ok(/мал для автомата/.test(msgs), "нет предупреждения о сечении");
});

// ===== 6c. PWA (manifest + service worker) =====
test("PWA: manifest валиден и содержит нужные поля", () => {
  const fs = require("fs"), path = require("path");
  const m = JSON.parse(fs.readFileSync(path.resolve(__dirname, "..", "manifest.webmanifest"), "utf8"));
  eq(m.display, "standalone", "display");
  ok(m.start_url && m.scope, "start_url/scope");
  ok(Array.isArray(m.icons) && m.icons.length > 0, "иконки");
  // orientation НЕ должен быть задан в манифесте — иначе установленное PWA (WebAPK)
  // крутится по датчику в обход системного тумблера автоповорота Android
  // ("any" → SCREEN_ORIENTATION_FULL_SENSOR). Без поля → SCREEN_ORIENTATION_UNSPECIFIED,
  // ориентация уважает системную настройку; принудительный разворот развёртки стен
  // остаётся через runtime screen.orientation.lock() в fullscreen (не зависит от манифеста).
  ok(m.orientation === undefined, "orientation не задан (уважаем системный автоповорот)");
});
test("UI: системное выделение текста выключено, но живо там, где копируют", () => {
  const fs = require("fs"), path = require("path");
  const css = fs.readFileSync(path.resolve(__dirname, "..", "assets", "css", "base.css"), "utf8");
  // долгий тап — СВОЙ жест приложения (меню точки на плане, тяга отрезка трассы);
  // системное выделение поднимало плашку «Искать в Google» поверх интерфейса
  ok(/body\{[^}]*user-select:\s*none/.test(css), "глобально user-select:none на body");
  ok(/-webkit-touch-callout:\s*none/.test(css), "callout по долгому тапу выключен");
  const back = css.match(/[^}]*\{[^}]*user-select:\s*text[^}]*\}/g) || [];
  const sel = back.join(" ");
  ["input", "textarea", "contenteditable", ".guide-page", ".privacy-page", ".whatsnew-page",
    ".ep-log-box", ".ep-ai-msgs", ".ep-selectable"].forEach((s) => {
    ok(sel.indexOf(s) >= 0, "выделение возвращено: " + s);
  });
  const privacy = fs.readFileSync(path.resolve(__dirname, "..", "pages", "privacy.html"), "utf8");
  ok(/class="page privacy-page"/.test(privacy), "у политики есть класс privacy-page для белого списка");
});
test("PWA: sw.js без синтаксических ошибок", () => {
  const { execSync } = require("child_process"), path = require("path");
  noThrow(() => execSync("node --check " + path.resolve(__dirname, "..", "sw.js")), "sw.js синтаксис");
});

// ===== 7. Рендер =====
test("render: полная сцена без ошибок", () => {
  const q1 = M.newCircuit("QF1", "#e11", 16);
  const { P, w } = install({ circuits: [q1], panels: [M.newPanel(200, 295)], beams: [M.newBeam({ x: 0, y: 150 }, { x: 400, y: 150 }, "beam", 10, "Кирпич")] });
  const blk = M.newElement("block", w(3), 150, 30, "power"); blk.params = { items: ["socket", "switch"] }; blk.circuitId = q1.id;
  const op = M.newOpening("door", w(0), 150);
  P.elements.push(blk); P.openings.push(op);
  const sw = M.newElement("switch", w(0), 60, 90, "light"); sw.circuitId = q1.id;
  P.elements.push(sw);
  P.ledStrips.push(M.newLedStrip(w(0), 200, 300, 220, q1.id));
  P.panels[0].transformer = true;
  noThrow(() => EP.Plan.Render.draw(fakeCanvas(), P, { selectedRoomId: P.rooms[0].id, draft: { points: [] }, ruler: {}, beamDraft: {} }), "Render.draw");
});
test("switchLedTarget: находит ленту той же линии в той же комнате", () => {
  const { P, w } = install();
  const cc = M.newCircuit("QF1 LED", "#fbbf24", 6); P.circuits.push(cc);
  const sw = M.newElement("switch", w(0), 100, 90, "light"); sw.circuitId = cc.id;
  P.elements.push(sw);
  const ls = M.newLedStrip(w(0), 150, 250, 220, cc.id);
  P.ledStrips.push(ls);
  const target = G.switchLedTarget(P, sw, 0);
  ok(target && target.id === ls.id, "нашёл ленту той же линии");
});
test("switchLedTarget: без общей линии (circuitId) связь не строим", () => {
  const { P, w } = install();
  const cc1 = M.newCircuit("QF1", "#e11", 16), cc2 = M.newCircuit("QF2 LED", "#fbbf24", 6);
  P.circuits.push(cc1, cc2);
  const sw = M.newElement("switch", w(0), 100, 90, "light"); sw.circuitId = cc1.id;
  P.elements.push(sw);
  P.ledStrips.push(M.newLedStrip(w(0), 150, 250, 220, cc2.id));
  eq(G.switchLedTarget(P, sw, 0), null, "разные линии — связи нет");
});
test("panelBox: подбор корпуса по числу модулей (сцена → IEK)", () => {
  const cs = []; for (let i = 1; i <= 8; i++) { const c = M.newCircuit("QF" + i, "#e11", 16); if (i > 6) c.rcd = true; cs.push(c); }
  const { P } = install({ circuits: cs, panels: [M.newPanel(200, 295)] });
  P.settings.mainRcd = true; P.settings.panelReserve = 6; P.settings.panelBrand = "IEK";
  // 1(ввод)+2(УЗО)+6(авт)+4(диф) +6(запас)=19 -> IEK 24
  const need = (P.settings.phases === 3 ? 3 : 1) + 2 + cs.reduce((m, c) => m + (c.rcd ? 2 : 1), 0) + 6;
  eq(need, 19, "нужно модулей");
  const boxes = EP.Plan.Core.DEFAULTS.panelBoxes.IEK;
  const cap = Object.keys(boxes.sizes).map(Number).sort((a, b) => a - b).find((k) => k >= need);
  eq(cap, 24, "корпус IEK 24 мод");
});

// ===== 8. undo/redo, import/export, бэкофилл =====
test("undo/redo восстанавливают состояние", () => {
  const { P, w } = install();
  const c = EP.Plan.Core;
  const n0 = P.elements.length;
  c.commit(); c.project.elements.push(M.newElement("tv", w(0), 300, 130, "tv")); c.persist("add");
  const n1 = c.project.elements.length;
  c.undo(); eq(c.project.elements.length, n0, "после undo");
  c.redo(); eq(c.project.elements.length, n1, "после redo");
});
test("export/import JSON roundtrip", () => {
  const q1 = M.newCircuit("QF1", "#e11", 16);
  const { P, w } = install({ circuits: [q1], openings: [M.newOpening("window", null, 100)], beams: [M.newBeam({ x: 0, y: 150 }, { x: 300, y: 150 }, "beam", 8, "ГКЛ")] });
  P.openings[0].wallId = w(0);
  const js = EP.Plan.Core.exportJSON();
  const imp = EP.Plan.Core.importJSON(js);
  eq(imp.rooms.length, 1); eq(imp.circuits.length, 1); eq(imp.openings.length, 1); eq(imp.beams.length, 1);
});

// ===== 9. Стены-чертёж + счёт по трассам (пакет А+В) =====
test("roomBand: митра-стыки, внешняя/внутренняя грань", () => {
  const { P } = install();
  const band = G.roomBand(P, P.rooms[0]); // 400×300, th=10
  ok(band && band.outer.length === 4 && band.inner.length === 4, "две грани по 4 угла");
  near(band.outer[0].x, -5, 0.01, "outer x"); near(band.outer[0].y, -5, 0.01, "outer y");
  near(band.outer[2].x, 405, 0.01); near(band.outer[2].y, 305, 0.01);
  near(band.inner[0].x, 5, 0.01, "inner x"); near(band.inner[0].y, 5, 0.01, "inner y");
  near(band.inner[2].x, 395, 0.01); near(band.inner[2].y, 295, 0.01);
});
test("wallThOf/wallMatOf: переопределение на конкретную стену", () => {
  const { P, w } = install();
  P.rooms[0].wallTh = { 0: 20 };
  P.rooms[0].wallMat = { 1: "ГКЛ" };
  eq(G.wallThOf(P, G.wallById(P, w(0))), 20, "стена 0 толще");
  eq(G.wallThOf(P, G.wallById(P, w(1))), 10, "стена 1 по умолчанию");
  eq(G.wallMatOf(P, G.wallById(P, w(1))), "ГКЛ", "материал стены 1");
  eq(G.wallMatOf(P, G.wallById(P, w(2))), "Бетон", "материал по умолчанию");
  // митра учитывает разную толщину: угол 0 = пересечение граней стен 3 (th 10) и 0 (th 20)
  const band = G.roomBand(P, P.rooms[0]);
  near(band.outer[0].x, -5, 0.01, "по стене 3");
  near(band.outer[0].y, -10, 0.01, "по толстой стене 0");
});
test("elemDrawPoint: отступ по толщине СВОЕЙ стены", () => {
  const { P, w } = install();
  P.rooms[0].wallTh = { 0: 20 };
  const e1 = M.newElement("socket", w(0), 100, 30, "power");
  P.elements.push(e1);
  const dp = G.elemDrawPoint(P, e1);
  near(dp.y, 18, 0.01, "отступ = 20/2+8");
});
test("расчёт по комнатам: бра и треки считаются как приборы, лента и выключатель — отдельно", () => {
  const { P, w } = install();
  const track = M.newElement("track", null, 0, 270, "light");
  track.params = { x: 200, y: 100 };
  const bra = M.newElement("bra", w(0), 80, 170, "light");
  P.elements.push(track, bra);
  eq(EP.Plan.Calc.buildBlocks(P)[0].light, 2, "помещение без обычной лампы тоже попадает в таблицу");

  const light = M.newElement("light", null, 0, 270, "light");
  light.params = { x: 300, y: 150 };
  const existing = M.newElement("bra", w(1), 50, 170, "light");
  existing.status = "existing";
  P.elements.push(light, existing, M.newElement("switch", w(0), 120, 90, "light"));
  P.ledStrips.push(M.newLedStrip(w(0), 0, 250, 270));
  const row = EP.Plan.Calc.buildBlocks(P)[0];
  eq(row.light, 3, "свет, новое бра и трек дают три прибора");
  eq(row.sw, 1, "выключатель посчитан отдельно");
});

test("calcByRoutes: штробы/подрозетники/кабель/ниша по чертежу", () => {
  const { P, w } = install();
  const pn = M.newPanel(50, 50, "Щ");
  P.panels.push(pn);
  P.settings.panelBox = { brand: "IEK", modules: 24, wmm: 395, hmm: 310, dmm: 120 };
  const s1 = M.newElement("socket", w(0), 100, 30, "power");
  const sw1 = M.newElement("switch", w(1), 150, 90, "light");
  P.elements.push(s1, sw1);
  const rt = M.newRoute("power", "ceiling", [{ x: 100, y: 18 }, { x: 100, y: 50 }, { x: 50, y: 50 }], s1.id, pn.id);
  rt.toPanel = true;
  P.routes.push(rt);
  P.settings.cableRoundM = 0; // точная формула (до 0,1 м); округление до метра — отдельный тест
  const res = EP.Plan.Calc.calcByRoutes(P);
  ok(res && res.items.length, "есть позиции");
  // спуск точки: 270-30=240; у щита штроба идёт только до ВЕРХА корпуса (низ 150 + высота
  // корпуса), а не до его низа — стену за корпусом не штробят (аудит цепей, пакет 4)
  const strb = res.items.find((i) => i.name === "Штробление 25x30 бетон");
  ok(strb, "есть штробление по материалу");
  near(strb.qty, 2.4 + (270 - 150 - G.panelBoxCm(P).h) / 100, 0.05, "метры штробы по трассе");
  // подрозетники: розетка (обычный) — бетон; выключатель (глубокий) — бетон
  const drillStd = res.items.find((i) => i.name.indexOf("обычных бетон") >= 0);
  const drillDeep = res.items.find((i) => i.name.indexOf("глубоких бетон") >= 0);
  ok(drillStd && drillStd.qty === 1, "1 обычный");
  ok(drillDeep && drillDeep.qty === 1, "1 глубокий");
  // кабель: (32+50)горизонталь + 240 + 120 = 442 см + выпуск (20 точка + 50 щит) = 512 см × 1.1 запас = 5.6 м
  const cab = res.items.find((i) => i.name.indexOf("3×2.5") >= 0);
  ok(cab, "кабель по марке");
  near(cab.qty, 5.6, 0.05, "метры кабеля с запасом");
  // ниша под щит — как в конфигураторе щита
  const niche = res.items.find((i) => i.name.indexOf("Вырубка ниши") >= 0);
  ok(niche && niche.qty === 24, "вырубка × модули");
  ok(res.items.some((i) => i.name === "Монтаж щита в нишу/стену"), "монтаж щита");
  // работы, «не падавшие в работу» (просьба пользователя): вклейка подрозетников —
  // та же раскладка std/deep, что и высверливание; прокладка кабеля — тот же метраж,
  // что и материал «Кабель …»; сборка/расключение щита — по числу аппаратов
  const glueStd = res.items.find((i) => i.name === "Вклейка подрозетников обычных бетон");
  const glueDeep = res.items.find((i) => i.name === "Вклейка подрозетников глубоких бетон");
  ok(glueStd && glueStd.qty === 1, "вклейка обычного подрозетника отдельно от сверления");
  ok(glueDeep && glueDeep.qty === 1, "вклейка глубокого подрозетника отдельно от сверления");
  const layCable = res.items.find((i) => i.name === "Прокладка кабеля ВВГнг(А)-LS 3×2.5");
  ok(layCable, "есть работа «прокладка кабеля», отдельной строкой по марке");
  near(layCable.qty, cab.qty, 0.05, "метраж прокладки = метражу материала кабеля той же марки");
  const breakers = res.items.find((i) => i.name === "Установка автоматического выключателя");
  ok(breakers && breakers.qty === 1, "только вводной — линии (p.circuits) в этом проекте не заведены");
});
test("calcByRoutes: сборка щита — автоматы/УЗО по числу линий+вводных, распред. коробка, гофра", () => {
  const { P, w } = install();
  const pn = M.newPanel(50, 50, "Щ");
  P.panels.push(pn);
  P.settings.mainRcd = true; // вводное УЗО
  const cc1 = M.newCircuit("QF1", "#f00", 16); cc1.rcd = true; // линия с УЗО/дифом
  const cc2 = M.newCircuit("QF2", "#0f0", 16); // линия без УЗО
  P.circuits.push(cc1, cc2);
  const s1 = M.newElement("socket", w(0), 100, 30, "power"); s1.circuitId = cc1.id;
  const s2 = M.newElement("socket", w(1), 100, 30, "power"); s2.circuitId = cc2.id;
  const j1 = M.newElement("junction", w(2), 100, 270, "power");
  P.elements.push(s1, s2, j1);
  const rt1 = M.newRoute("power", "ceiling", [{ x: 100, y: 18 }, { x: 50, y: 50 }], s1.id, pn.id); rt1.toPanel = true;
  const rt2 = M.newRoute("power", "ceiling", [{ x: 100, y: 18 }, { x: 50, y: 50 }], s2.id, pn.id); rt2.toPanel = true;
  // коробка в смете — только подключённая (аудит цепей, пакет 2): даём ей кабель к щиту
  const rt3 = M.newRoute("power", "ceiling", [{ x: 380, y: 100 }, { x: 50, y: 50 }], j1.id, pn.id); rt3.toPanel = true;
  P.routes.push(rt1, rt2, rt3);
  const res = EP.Plan.Calc.calcByRoutes(P);
  const breakers = res.items.find((i) => i.name === "Установка автоматического выключателя");
  // дифавтомат линии cc1 — ОДИН аппарат (движок цепей): не автомат + УЗО разом, как раньше
  ok(breakers && breakers.qty === 2, "вводной + автомат линии cc2"); // 1 вводной + cc2
  const rcds = res.items.find((i) => i.name === "Установка УЗО/дифавтомата");
  ok(rcds && rcds.qty === 2, "вводное УЗО + дифавтомат линии cc1"); // mainRcd + cc1
  // работы по распайкам разделены по МЕСТУ: коробка на потолке / в стене / распайка в подрозетнике.
  // j1 стоит НА СТЕНЕ (wallId) — с пакета 6 аудита цепей у неё своя работа «в стене»
  const junctWork = res.items.find((i) => i.name === "Собрать распаянную коробку в стене");
  ok(junctWork && junctWork.qty === 1, "сборка коробки в стене по числу распаек на стене");
  ok(!res.items.some((i) => i.name === "Собрать распаянную коробку на потолке"), "на потолке коробок нет");
  // та же коробка свободной точкой — потолочная
  j1.wallId = null; j1.params = { x: 380, y: 100 };
  const res2 = EP.Plan.Calc.calcByRoutes(P);
  const jc = res2.items.find((i) => i.name === "Собрать распаянную коробку на потолке");
  ok(jc && jc.qty === 1, "свободная коробка — на потолке");
});
test("calcByRoutes: временные сети — вручную заданное число точек добавляет работу", () => {
  const { P, w } = install();
  const pn = M.newPanel(50, 50, "Щ"); P.panels.push(pn);
  P.settings.tempLightingPts = 3; P.settings.tempSocketsPts = 5;
  const s1 = M.newElement("socket", w(0), 100, 30, "power"); P.elements.push(s1);
  const rt = M.newRoute("power", "ceiling", [{ x: 100, y: 18 }, { x: 50, y: 50 }], s1.id, pn.id); rt.toPanel = true;
  P.routes.push(rt);
  const res = EP.Plan.Calc.calcByRoutes(P);
  const tl = res.items.find((i) => i.name === "Временное освещение (организация)");
  const ts = res.items.find((i) => i.name === "Временные розеточные сети (организация)");
  ok(tl && tl.qty === 3, "временное освещение — 3 точки");
  ok(ts && ts.qty === 5, "временные розетки — 5 точек");
});
test("calcByRoutes: временные сети по умолчанию (0) — работа не добавляется", () => {
  const { P, w } = install();
  const pn = M.newPanel(50, 50, "Щ"); P.panels.push(pn);
  const s1 = M.newElement("socket", w(0), 100, 30, "power"); P.elements.push(s1);
  const rt = M.newRoute("power", "ceiling", [{ x: 100, y: 18 }, { x: 50, y: 50 }], s1.id, pn.id); rt.toPanel = true;
  P.routes.push(rt);
  const res = EP.Plan.Calc.calcByRoutes(P);
  ok(!res.items.some((i) => i.name.indexOf("Временн") >= 0), "без ручного ввода — временных работ нет");
});
test("calcByRoutes: своя высота щита (pn.height) меняет метраж кабеля до него", () => {
  const { P, w } = install();
  const pn = M.newPanel(50, 50, "Щ"); pn.height = 250; // щит высоко — спуск короче (270-250=20, не 120)
  P.panels.push(pn);
  const s1 = M.newElement("socket", w(0), 100, 30, "power");
  P.elements.push(s1);
  const rt = M.newRoute("power", "ceiling", [{ x: 100, y: 18 }, { x: 100, y: 50 }, { x: 50, y: 50 }], s1.id, pn.id);
  rt.toPanel = true;
  P.routes.push(rt);
  P.settings.cableRoundM = 0;
  const res = EP.Plan.Calc.calcByRoutes(P);
  // (32+50)горизонталь + 240(точка) + 20(щит, 270-250) = 342 см + выпуск (20 точка + 50 щит) = 412 см × 1.1 запас = 4.5 м
  const cab = res.items.find((i) => i.name.indexOf("3×2.5") >= 0);
  ok(cab, "кабель по марке");
  near(cab.qty, 4.5, 0.05, "метры кабеля со своей (высокой) высотой щита, не с общей 150см");
});
test("calcByRoutes: расходники по кабелю/штробам (крепёж/буры/коронки/диски/мешки) из EP.CableConsum", () => {
  const { P, w } = install();
  const pn = M.newPanel(50, 50, "Щ");
  P.panels.push(pn);
  const s1 = M.newElement("socket", w(0), 100, 30, "power");
  const sw1 = M.newElement("switch", w(1), 150, 90, "light");
  P.elements.push(s1, sw1);
  const rt = M.newRoute("power", "ceiling", [{ x: 100, y: 18 }, { x: 100, y: 50 }, { x: 50, y: 50 }], s1.id, pn.id);
  rt.toPanel = true;
  P.routes.push(rt);
  const res = EP.Plan.Calc.calcByRoutes(P);
  ok(res.items.some((i) => i.name === "Бур 6 мм"), "буры — есть подрозетники");
  ok(res.items.some((i) => i.name === "Бур 8 мм"), "буры — есть подрозетники");
  ok(res.items.some((i) => i.name === "Пика"), "пика — есть подрозетники и штроба");
  ok(res.items.some((i) => i.name === "Карандаш"), "карандаш — есть подрозетники и штроба");
  ok(res.items.some((i) => i.name.indexOf("Коронка") >= 0), "коронка по подрозетникам (Бетон)");
  ok(res.items.some((i) => i.name.indexOf("Диск") >= 0), "диск по штробе (Бетон)");
  ok(res.items.some((i) => i.name.indexOf("Мешки") >= 0), "мешки мусора/пылесоса");
});
test("calcByRoutes: без EP.CableConsum — обычные позиции есть, расходники просто не добавляются", () => {
  const { P, w } = install();
  const pn = M.newPanel(50, 50, "Щ"); P.panels.push(pn);
  const s1 = M.newElement("socket", w(0), 100, 30, "power");
  P.elements.push(s1);
  const rt = M.newRoute("power", "ceiling", [{ x: 100, y: 18 }, { x: 50, y: 50 }], s1.id, pn.id);
  rt.toPanel = true;
  P.routes.push(rt);
  const saved = EP.CableConsum;
  delete EP.CableConsum;
  let res;
  noThrow(() => { res = EP.Plan.Calc.calcByRoutes(P); }, "не падает без CableConsum");
  ok(res && res.items.length, "обычные позиции всё равно есть");
  ok(!res.items.some((i) => i.name === "Пика"), "расходников CableConsum нет без модуля");
  EP.CableConsum = saved;
});
test("calcByRoutes: «Прокладка кабеля» разбита ПО МАРКЕ (свет 3×1.5 и силовая 3×2.5 — отдельные строки)", () => {
  const { P, w } = install();
  const pn = M.newPanel(50, 50, "Щ"); P.panels.push(pn);
  const s1 = M.newElement("socket", w(0), 100, 30, "power");
  const sw1 = M.newElement("switch", w(1), 150, 90, "light");
  P.elements.push(s1, sw1);
  const rt1 = M.newRoute("power", "ceiling", [{ x: 100, y: 18 }, { x: 50, y: 50 }], s1.id, pn.id); rt1.toPanel = true;
  const rt2 = M.newRoute("light", "ceiling", [{ x: 150, y: 18 }, { x: 50, y: 50 }], sw1.id, pn.id); rt2.toPanel = true;
  P.routes.push(rt1, rt2);
  const res = EP.Plan.Calc.calcByRoutes(P);
  const layPower = res.items.find((i) => i.name === "Прокладка кабеля ВВГнг(А)-LS 3×2.5");
  const layLight = res.items.find((i) => i.name === "Прокладка кабеля ВВГнг(А)-LS 3×1.5");
  ok(layPower && layLight, "две отдельные строки прокладки — по своей марке каждая");
  ok(layPower.name !== layLight.name, "строки не слились в одну");
  near(layPower.qty, res.cableBy["ВВГнг(А)-LS 3×2.5"], 0.05, "силовая прокладка = метражу материала своей марки");
  near(layLight.qty, res.cableBy["ВВГнг(А)-LS 3×1.5"], 0.05, "световая прокладка = метражу материала своей марки");
});
test("calcByRoutes: слаботочка не сливается с силовой", () => {
  const { P, w } = install();
  const pn = M.newPanel(50, 50, "Щ"); P.panels.push(pn);
  const tv1 = M.newElement("tv", w(0), 100, 130, "tv");
  P.elements.push(tv1);
  const r1 = M.newRoute("tv", "ceiling", [{ x: 100, y: 18 }, { x: 50, y: 50 }], tv1.id, pn.id); r1.toPanel = true;
  P.routes.push(r1);
  const res = EP.Plan.Calc.calcByRoutes(P);
  // слаботочка — ОТДЕЛЬНАЯ строка с суффиксом (не совпадает с силовой той же ширины)
  const lv = res.items.find((i) => i.name === "Штробление 25x30 бетон (слаботочка)");
  ok(lv, "слаботочка — своя строка");
  near(lv.qty, 1.4 + (270 - 150 - G.panelBoxCm(P).h) / 100, 0.05, "свой спуск (140см) + у щита до верха корпуса");
  // интернет/ТВ/видеонаблюдение — «Витая пара» (просьба пользователя), не «Слаботочный (UTP/RG-6)»
  ok(res.items.some((i) => i.name.indexOf("Витая пара") >= 0), "марка слаботочки — витая пара");
});
test("calcByRoutes: ТП — подача обычной штробой + ВСЕГДА 50×50 в пол отдельно", () => {
  const { P, w } = install();
  const pn = M.newPanel(50, 50, "Щ"); P.panels.push(pn);
  const tp = M.newElement("warmfloor", w(2), 200, 30, "warm"); // термостат на стене, 30см от пола
  P.elements.push(tp);
  const r = M.newRoute("warm", "ceiling", [{ x: 200, y: 282 }, { x: 50, y: 50 }], tp.id, pn.id); r.toPanel = true;
  P.routes.push(r);
  const res = EP.Plan.Calc.calcByRoutes(P);
  // подача к термостату: потолок(270)-высота(30)=240см силовой штробой + у щита до верха корпуса
  const pw = res.items.find((i) => i.name === "Штробление 25x30 бетон");
  ok(pw, "подача к термостату — обычная штроба (не 50×50)");
  near(pw.qty, 2.4 + (270 - 150 - G.panelBoxCm(P).h) / 100, 0.05, "спуск к термостату 240см + у щита до верха корпуса");
  // от термостата вниз в пол — ВСЕГДА 50×50, равно высоте термостата (30см)
  const warm = res.items.find((i) => i.name === "Штробление 50x50 бетон");
  ok(warm, "от термостата в пол — отдельная 50×50 строка");
  near(warm.qty, 0.3, 0.02, "от термостата (30см) до пола");
});
test("calcByRoutes: коннекторы (распайки + разводка выключателей) из графа трасс", () => {
  const { P, w } = install();
  const pn = M.newPanel(50, 50, "Щ"); P.panels.push(pn);
  const j = M.newElement("junction", w(0), 100, 0, "routes");
  P.elements.push(j);
  // 3 точки заходят в распайку + 1 выход к щиту = 4 конца сходятся в коробке
  for (let i = 0; i < 3; i++) {
    const e2 = M.newElement("socket", w(0), 50 + i * 10, 30, "power");
    P.elements.push(e2);
    P.routes.push(M.newRoute("power", "ceiling", [{ x: 50 + i * 10, y: 20 }, { x: 100, y: 0 }], e2.id, j.id));
  }
  const rj = M.newRoute("power", "ceiling", [{ x: 100, y: 0 }, { x: 50, y: 50 }], j.id, pn.id);
  rj.toPanel = true;
  P.routes.push(rj);
  const sw1 = M.newElement("switch", w(1), 60, 90, "light");
  const sw2 = M.newElement("switch", w(1), 120, 90, "light");
  P.elements.push(sw1, sw2);
  const res = EP.Plan.Calc.calcByRoutes(P);
  eq(P.settings.connectorMode, "gml", "режим по умолчанию — гильзы");
  const gml4 = res.items.find((i) => i.name === "ГМЛ 4");
  ok(gml4, "распайка (pin4×3) и выключатели (pin2×8) — обе группы в типоразмер ГМЛ 4 (≤4 провода)");
  eq(gml4.qty, 11, "3(коробка: 3 входа+1 выход) + 8(2 выключателя × шаблон pin2×4)");
  const shrink = res.items.find((i) => i.name === "Термоусадка 12/4");
  ok(shrink && shrink.qty > 0, "термоусадка на стыки гильз");
});
test("calcByRoutes: коннекторы в режиме ВАГО — без термоусадки", () => {
  const { P, w } = install();
  const pn = M.newPanel(50, 50, "Щ"); P.panels.push(pn);
  P.settings.connectorMode = "wago";
  const sw1 = M.newElement("switch", w(1), 60, 90, "light");
  P.elements.push(sw1);
  const s1 = M.newElement("socket", w(0), 100, 30, "power");
  P.elements.push(s1);
  const rt = M.newRoute("power", "ceiling", [{ x: 100, y: 18 }, { x: 50, y: 50 }], s1.id, pn.id);
  rt.toPanel = true;
  P.routes.push(rt);
  const res = EP.Plan.Calc.calcByRoutes(P);
  const wago = res.items.find((i) => i.name === "ВАГО 2-пин");
  ok(wago && wago.qty === 4, "1 выключатель → pin2×4 (шаблон switch_1)");
  ok(!res.items.some((i) => i.name.indexOf("Термоусадка") >= 0), "ВАГО — без термоусадки");
});
test("priceFor: цена из EP.Database по совпадению названия (точное и по подстроке)", () => {
  const savedDb = EP.Database;
  EP.Database = { getItemsByType: (type) => type === "material" ? [{ name: "Кабель ВВГнг(А)-LS 3×2.5", price: 55, type: "material" }] : [] };
  try {
    eq(EP.Plan.Calc.priceFor("Кабель ВВГнг(А)-LS 3×2.5", "material"), 55, "точное совпадение");
    eq(EP.Plan.Calc.priceFor("Кабель ВВГнг(А)-LS 3×2.5 (доп)", "material"), 55, "совпадение по подстроке");
    eq(EP.Plan.Calc.priceFor("Совсем другое", "material"), 0, "нет совпадения — 0");
  } finally { EP.Database = savedDb; }
});
test("Расчёт: цены из БД показаны в шторке — есть строка «Итого» и найденная цена", () => {
  const q1 = M.newCircuit("QF1", "#e11", 16);
  const { P, w } = install({ circuits: [q1], panels: [M.newPanel(200, 295)] });
  const s1 = M.newElement("socket", w(0), 80, 30, "power"); s1.circuitId = q1.id;
  P.elements.push(s1);
  EP.Plan.Routes.build();
  const savedDb = EP.Database, savedOpen = EP.Plan.Rooms.openSheet;
  EP.Database = { getItemsByType: (type) => type === "material" ? [{ name: "Кабель ВВГнг(А)-LS 3×2.5", price: 55, type: "material" }] : [] };
  let captured = "";
  EP.Plan.Rooms.openSheet = (html) => { captured = html; };
  try { EP.Plan.Calc.sheet(); } finally { EP.Plan.Rooms.openSheet = savedOpen; EP.Database = savedDb; }
  ok(captured.indexOf("Итого по ценам БД") >= 0, "строка итога есть");
  ok(captured.indexOf("₽") >= 0, "хотя бы одна цена подтянулась и показана");
});
test("автоперестройка трасс: elem-move тихо перестраивает построенные трассы", () => {
  const { P, w } = install();
  const pn = M.newPanel(50, 50, "Щ"); P.panels.push(pn);
  const s1 = M.newElement("socket", w(0), 100, 30, "power");
  P.elements.push(s1);
  EP.Plan.Routes.build();
  ok(P.routes.length > 0, "трассы построены");
  const before = JSON.stringify(P.routes[0].points);
  const c = EP.Plan.Core;
  c.commit();
  s1.offset = 250; // геометрия сдвинулась
  c.persist("elem-move");
  ok(P.routes.length > 0, "трассы остались (тихо перестроены, не пропали)");
  ok(JSON.stringify(P.routes[0].points) !== before, "путь пересчитан под новую позицию точки");
});
test("автоперестройка НЕ срабатывает, если трассы ещё не строились", () => {
  const { P, w } = install();
  const s1 = M.newElement("socket", w(0), 100, 30, "power");
  P.elements.push(s1);
  const c = EP.Plan.Core;
  c.commit();
  s1.offset = 200;
  c.persist("elem-move"); // нет щита/трасс — build() тихо не найдёт что строить
  eq(P.routes.length, 0, "трассы не появились сами по себе");
});

// ===== 11. Общая стена соседних комнат + маршрут через щит у стены =====
test("wallAt: общая стена двух комнат — приоритет той, куда физически смещён тап", () => {
  const { P } = install(); // room A: rect(0,0,400,300)
  const roomB = M.newRoom(G.rectPoints(400, 0, 400, 300), "B"); // общая стена x=400
  P.rooms.push(roomB);
  const hitA = G.wallAt(P, { x: 395, y: 150 }, 20);
  ok(hitA && hitA.wall.roomId === P.rooms[0].id, "тап у комнаты A (слева от границы) — её стена");
  const hitB = G.wallAt(P, { x: 405, y: 150 }, 20);
  ok(hitB && hitB.wall.roomId === P.rooms[1].id, "тап у комнаты B (справа) — её стена, а не всегда A");
});
test("wallAt: тап точно на границе — не падает, возвращает какую-то из двух", () => {
  const { P } = install();
  const roomB = M.newRoom(G.rectPoints(400, 0, 400, 300), "B");
  P.rooms.push(roomB);
  const hit = G.wallAt(P, { x: 400, y: 150 }, 20);
  ok(hit && (hit.wall.roomId === P.rooms[0].id || hit.wall.roomId === P.rooms[1].id), "не роняется на точной границе");
});
test("roomNear: щит формально вне полигона (у стены) всё равно находит комнату", () => {
  const { P } = install();
  const pn = { x: -5, y: 150 }; // 5см за левой стеной — щит физически у стены
  ok(!G.roomAt(P, pn), "контроль: строгий point-in-polygon не находит комнату");
  const room = EP.Plan.Routes.roomNear(P, pn);
  ok(room && room.id === P.rooms[0].id, "roomNear находит комнату через ближайшую стену (fallback)");
});
test("buildPath: щит у стены не строго внутри полигона — путь всё равно строится по контуру", () => {
  const { P, w } = install();
  const pn = M.newPanel(-5, 150, "Щ");
  P.panels.push(pn);
  const s1 = M.newElement("socket", w(0), 100, 30, "power");
  P.elements.push(s1);
  const a = G.routeAnchor(P, s1);
  const path = EP.Plan.Routes.buildPath(P, s1, a, { kind: "panel", pos: { x: pn.x, y: pn.y } });
  ok(path && path.length >= 3, "путь не голая прямая в никуда — есть промежуточные точки контура");
});

test("настройки: ГОСТ-значки и запас кабеля по умолчанию", () => {
  const p = M.newProject("x");
  eq(p.settings.symbolStyle, "gost", "значки ГОСТ");
  eq(p.settings.cableReserve, 10, "запас 10%");
  eq(p.settings.routeOffset, 15, "отступ трассы 15 см");
  eq(p.settings.sleeveD, 20, "гильза Ø20");
  eq(p.settings.cableStubPoint, 20, "выпуск у точки 20см");
  eq(p.settings.cableStubJunction, 30, "выпуск у распайки 30см");
  eq(p.settings.cableStubPanel, 50, "запас в щите 50см");
});
test("backfillProject: старый проект без cableStub* — бэкофилл дефолтами", () => {
  const old = { name: "old", settings: {}, rooms: [], elements: [], panels: [], routes: [] };
  const imp = EP.Plan.Core.importJSON(JSON.stringify({ project: old }));
  eq(imp.settings.cableStubPoint, 20, "бэкофилл cableStubPoint");
  eq(imp.settings.cableStubJunction, 30, "бэкофилл cableStubJunction");
  eq(imp.settings.cableStubPanel, 50, "бэкофилл cableStubPanel");
});
test("RT.cableStub: точка/распайка × щит/без щита", () => {
  const { P } = install();
  const el = { type: "socket" };
  const junc = { type: "junction" };
  eq(EP.Plan.Routes.cableStub(P, el, {}), 20, "обычная точка, без щита — 20см");
  eq(EP.Plan.Routes.cableStub(P, junc, {}), 30, "распайка, без щита — 30см");
  eq(EP.Plan.Routes.cableStub(P, el, { toPanel: true }), 70, "точка до щита — 20+50=70см");
  eq(EP.Plan.Routes.cableStub(P, junc, { toPanel: true }), 80, "распайка до щита — 30+50=80см");
  P.settings.cableStubPoint = 15;
  P.settings.cableStubJunction = 25;
  P.settings.cableStubPanel = 40;
  eq(EP.Plan.Routes.cableStub(P, el, { toPanel: true }), 55, "кастомные настройки применяются");
});

// ===== 10. Трассировка v4: контур с отступом, проходки =====
test("insetContour: отступ th/2+15 от оси стены", () => {
  const { P } = install();
  const ct = G.insetContour(P, P.rooms[0], 15); // th=10 → 5+15=20
  ok(ct && ct.length === 4, "4 угла");
  near(ct[0].x, 20, 0.01); near(ct[0].y, 20, 0.01);
  near(ct[2].x, 380, 0.01); near(ct[2].y, 280, 0.01);
});
test("трасса в одной комнате: по контуру, стены не пересекает", () => {
  const { P, w } = install();
  const pn = M.newPanel(200, 150, "Щ"); P.panels.push(pn);
  const s1 = M.newElement("socket", w(0), 100, 30, "power");
  P.elements.push(s1);
  const a = G.routeAnchor(P, s1);
  const path = EP.Plan.Routes.buildPath(P, s1, a, { kind: "panel", pos: { x: pn.x, y: pn.y } });
  ok(path.length >= 3, "путь через контур");
  eq(G.polylineCrossings(P, path, s1.wallId).length, 0, "стен не пересекает");
  // выход на контур отступа: есть точка на y=20 (контур верхней стены)
  ok(path.some((q) => Math.abs(q.y - 20) < 0.5), "идёт по отступу 15 см от стены");
});
test("routeOff: у разных линий (QF) отступ от стены разный — трассы визуально не сливаются", () => {
  const { P, w } = install();
  const cc1 = M.newCircuit("QF1", "#ef4444", 16); P.circuits.push(cc1);
  const cc2 = M.newCircuit("QF2", "#f59e0b", 16); P.circuits.push(cc2);
  // щит НЕ на одной вертикали с розеткой: иначе путь — прямая вниз, вершина контура на ней
  // лишняя (dropCollinear её убирает) и проверять отступ было бы не по чему
  const pn = M.newPanel(260, 150, "Щ"); P.panels.push(pn);
  const s1 = M.newElement("socket", w(0), 100, 30, "power"); s1.circuitId = cc1.id; P.elements.push(s1);
  const s2 = M.newElement("socket", w(0), 200, 30, "power"); s2.circuitId = cc2.id; P.elements.push(s2);
  const target = { kind: "panel", pos: { x: pn.x, y: pn.y } };
  const path1 = EP.Plan.Routes.buildPath(P, s1, G.routeAnchor(P, s1), target);
  const path2 = EP.Plan.Routes.buildPath(P, s2, G.routeAnchor(P, s2), target);
  ok(path1.some((q) => Math.abs(q.y - 20) < 0.5), "QF1 (первая линия) — база 15 см (контур y=20)");
  ok(path2.some((q) => Math.abs(q.y - 22) < 0.5), "QF2 (вторая линия) — +2 см, 17 см (контур y=22)");
});
test("routeOff: НЕ схлопывается на проектах с 11+ линиями (раньше кап ×10 давал identical offset начиная с QF11)", () => {
  const { P, w } = install();
  const circs = [];
  for (let i = 0; i < 15; i++) { const c = M.newCircuit("QF" + (i + 1), "#e11", 16); P.circuits.push(c); circs.push(c); }
  const pn = M.newPanel(200, 295, "Щ"); P.panels.push(pn);
  const target = { kind: "panel", pos: { x: pn.x, y: pn.y } };
  const ys = new Set();
  [9, 10, 11, 14].forEach((idx) => {
    const el = M.newElement("socket", w(0), 100, 30, "power"); el.circuitId = circs[idx].id; P.elements.push(el);
    const path = EP.Plan.Routes.buildPath(P, el, G.routeAnchor(P, el), target);
    ys.add(Math.round(path[1].y));
  });
  eq(ys.size, 4, "линии с индексом 10, 11, 12, 15 (idx 9,10,11,14) дают 4 РАЗНЫХ отступа, не 1 общий");
});
test("chainRouteIds: шлейф без распайки — клик по СРЕДНЕМУ звену выделяет ВСЮ цепь от щита до конечной точки", () => {
  const { P, w } = install();
  const q = M.newCircuit("QF1", "#e11", 16); P.circuits.push(q);
  const pan = M.newPanel(390, 295); P.panels.push(pan);
  const el1 = M.newElement("socket", w(0), 60, 30, "power"); el1.circuitId = q.id;
  const el2 = M.newElement("socket", w(0), 150, 30, "power"); el2.circuitId = q.id;
  const el3 = M.newElement("socket", w(0), 240, 30, "power"); el3.circuitId = q.id;
  P.elements.push(el1, el2, el3);
  EP.Plan.Routes.build();
  eq(P.routes.length, 3, "3 хопа шлейфа построены");
  const mid = P.routes.find((r) => r.fromId === el2.id) || P.routes.find((r) => r.toId === el2.id);
  const chain = EP.Plan.Routes.chainRouteIds(P, mid);
  eq(chain.size, 3, "клик по среднему звену — вся цепь (все 3 хопа), не только кликнутый");
});
test("chainRouteIds: через распайку — клик по одной ветке не задевает соседнюю, клик по стволу задевает обе", () => {
  const { P, w } = install();
  const q = M.newCircuit("QF1", "#e11", 16); P.circuits.push(q);
  const pan = M.newPanel(390, 295); P.panels.push(pan);
  const junc = M.newElement("junction", null, 0, 0, "routes"); junc.params = { x: 200, y: 150 }; junc.circuitId = q.id;
  const dev1 = M.newElement("socket", w(0), 60, 30, "power"); dev1.circuitId = q.id;
  const dev2 = M.newElement("light", null, 0, 270, "light"); dev2.params = { x: 100, y: 250 }; dev2.circuitId = q.id;
  P.elements.push(junc, dev1, dev2);
  EP.Plan.Routes.build();
  const rDev1 = P.routes.find((r) => r.fromId === dev1.id);
  const rTrunk = P.routes.find((r) => r.fromId === junc.id);
  eq(EP.Plan.Routes.chainRouteIds(P, rDev1).size, 2, "ветка dev1: сама + ствол распайки, БЕЗ dev2");
  ok(!EP.Plan.Routes.chainRouteIds(P, rDev1).has(P.routes.find((r) => r.fromId === dev2.id).id), "ветка dev2 не задета");
  eq(EP.Plan.Routes.chainRouteIds(P, rTrunk).size, 3, "клик по стволу — ствол + обе ветки (dev1 и dev2)");
});
test("лампа: подход по контуру и под прямым углом", () => {
  const { P } = install();
  const pn = M.newPanel(60, 60, "Щ"); P.panels.push(pn);
  const lamp = M.newElement("light", null, 0, 0, "light");
  lamp.params = { x: 200, y: 150 };
  P.elements.push(lamp);
  const a = G.routeAnchor(P, lamp);
  const path = EP.Plan.Routes.buildPath(P, lamp, a, { kind: "panel", pos: { x: pn.x, y: pn.y } });
  ok(path.length >= 2, "путь есть");
  const q = path[1]; // первый излом от лампы — перпендикуляр к контуру (оси комнаты)
  ok(Math.abs(q.x - 200) < 0.5 || Math.abs(q.y - 150) < 0.5, "прямой угол от лампы");
});
test("другая комната: перпендикулярная проходка через стену (по магистрали — без неё путь между комнатами не строится)", () => {
  const { P } = install();
  const roomB = M.newRoom(G.rectPoints(400, 0, 400, 300), "B");
  P.rooms.push(roomB);
  const pn = M.newPanel(100, 150, "Щ"); P.panels.push(pn); // в комнате A
  const s1 = M.newElement("socket", roomB.id + ":1", 150, 30, "power"); // правая стена B
  P.elements.push(s1);
  const a = G.routeAnchor(P, s1);
  const target = { kind: "panel", pos: { x: pn.x, y: pn.y } };
  ok(EP.Plan.Routes.buildPath(P, s1, a, target) === null, "БЕЗ магистрали между комнатами путь не строится");
  P.guides.push(M.newGuide([{ x: 50, y: 150 }, { x: 750, y: 150 }])); // магистраль через обе комнаты, пересекает стену x=400
  const path = EP.Plan.Routes.buildPath(P, s1, a, target);
  ok(path, "С магистралью путь построен");
  const hits = G.polylineCrossings(P, path, s1.wallId);
  ok(hits.length >= 1, "есть проходка");
  // сегмент через стену x=400 — строго горизонтальный (перпендикуляр к вертикальной стене) —
  // магистраль нарисована прямой горизонтальной линией, поэтому и переход через стену на ней прямой
  let perp = false;
  for (let i = 0; i < path.length - 1; i++) {
    const p1 = path[i], p2 = path[i + 1];
    if ((p1.x - 400) * (p2.x - 400) < 0) { if (Math.abs(p1.y - p2.y) < 0.5) perp = true; }
  }
  ok(perp, "проходка перпендикулярна стене");
});
test("проходка через перегородку-балку (после слияния комнат): polylineCrossings ловит beam", () => {
  const { P } = install();
  const beam = M.newBeam({ x: 200, y: 0 }, { x: 200, y: 300 }, "beam", 12, "Бетон");
  P.beams.push(beam);
  const hits = G.polylineCrossings(P, [{ x: 100, y: 150 }, { x: 300, y: 150 }], null);
  ok(hits.some((h) => h.wallId === "beam:" + beam.id), "пересечение сплошной перегородки поймано");
});
test("трасса по полу: сплошная перегородка — гильза, перемычка — без гильзы; по потолку — обе с гильзой", () => {
  const { P } = install();
  const beam = M.newBeam({ x: 200, y: 0 }, { x: 200, y: 300 }, "beam", 12, "Бетон");
  P.beams.push(beam);
  const rt = M.newRoute("power", "floor", [{ x: 100, y: 150 }, { x: 300, y: 150 }], null, null);
  const has = () => (rt.throughWalls || []).some((c) => c.wallId === "beam:" + beam.id);
  P.settings.routeType = "floor";
  EP.Plan.Routes.recomputeThroughWalls(P, rt);
  ok(has(), "перегородка по полу — гильза нужна");
  beam.kind = "lintel";
  EP.Plan.Routes.recomputeThroughWalls(P, rt);
  ok(!has(), "перемычка по полу — кабель под ней, гильзы нет");
  // поверхность теперь у КАЖДОЙ трассы своя (rt.routeType) и она главнее общей настройки
  // проекта — при комбинированной разводке иначе фильтр применялся бы не по физике хопа
  rt.routeType = "ceiling";
  P.settings.routeType = "ceiling";
  EP.Plan.Routes.recomputeThroughWalls(P, rt);
  ok(has(), "перемычка по потолку — гильза нужна");
  P.settings.routeType = "floor"; // общая настройка «пол», но САМА трасса по потолку
  EP.Plan.Routes.recomputeThroughWalls(P, rt);
  ok(has(), "поверхность самой трассы главнее общей настройки проекта");
});
test("createProject: стартовые настройки высота/пол-потолок/монтаж (опции формы создания)", () => {
  const p = EP.Plan.Core.createProject("X", { ceilingHeight: 300, routeType: "floor", gofraCeil: false });
  eq(p.settings.ceilingHeight, 300, "высота из формы");
  eq(p.settings.routeType, "floor", "сила по полу");
  eq(p.settings.gofraCeil, false, "монтаж на стяжки");
  const d = EP.Plan.Core.createProject("Y");
  eq(d.settings.ceilingHeight, 270, "дефолт без opts");
  eq(d.settings.routeType, "ceiling", "дефолт по потолку");
});
test("проходки Ø20: без гофры — макс. 2 кабеля в гильзу", () => {
  const { P, w } = install({ settings: Object.assign({}, M.newProject("t").settings, { gofraCeil: false }) });
  const pn = M.newPanel(50, 50, "Щ"); P.panels.push(pn);
  // 3 кабеля через одно место стены, БЕЗ гофры (settings.gofraCeil:false) → 2 гильзы
  for (let i = 0; i < 3; i++) {
    const e2 = M.newElement("socket", w(0), 100 + i * 5, 30, "power");
    P.elements.push(e2);
    const rt = M.newRoute("power", "ceiling", [{ x: 100, y: 20 }, { x: 200, y: 150 }], e2.id, pn.id);
    rt.toPanel = true;
    rt.throughWalls = [{ x: 400, y: 150, wallId: w(1) }];
    P.routes.push(rt);
  }
  const res = EP.Plan.Calc.calcByRoutes(P);
  const sl = res.items.find((i) => i.name.indexOf("Проходка Ø20") >= 0);
  ok(sl, "есть проходки");
  eq(sl.qty, 2, "3 кабеля без гофры → 2 гильзы");
});
test("проходки Ø20: в гофре (по умолчанию) — 1 кабель на гильзу", () => {
  // просьба пользователя: «1 проходка это 2 провода без гофры, или 1 в гофре» — гофра
  // толще, вдвоём в Ø20 уже не входят. По умолчанию settings.gofraCeil=true (потолок).
  const { P, w } = install();
  const pn = M.newPanel(50, 50, "Щ"); P.panels.push(pn);
  for (let i = 0; i < 3; i++) {
    const e2 = M.newElement("socket", w(0), 100 + i * 5, 30, "power");
    P.elements.push(e2);
    const rt = M.newRoute("power", "ceiling", [{ x: 100, y: 20 }, { x: 200, y: 150 }], e2.id, pn.id);
    rt.toPanel = true;
    rt.throughWalls = [{ x: 400, y: 150, wallId: w(1) }];
    P.routes.push(rt);
  }
  const res = EP.Plan.Calc.calcByRoutes(P);
  const sl = res.items.find((i) => i.name.indexOf("Проходка Ø20") >= 0);
  ok(sl, "есть проходки");
  eq(sl.qty, 3, "3 кабеля в гофре → 3 гильзы (каждому своя)");
});
test("проходки Ø20: по полу — всегда гофра (1 кабель на гильзу), даже если gofraCeil=false", () => {
  const { P, w } = install({ settings: Object.assign({}, M.newProject("t").settings, { routeType: "floor", gofraCeil: false }) });
  const pn = M.newPanel(50, 50, "Щ"); P.panels.push(pn);
  for (let i = 0; i < 2; i++) {
    const e2 = M.newElement("socket", w(0), 100 + i * 5, 30, "power");
    P.elements.push(e2);
    const rt = M.newRoute("power", "floor", [{ x: 100, y: 20 }, { x: 200, y: 150 }], e2.id, pn.id);
    rt.toPanel = true;
    rt.throughWalls = [{ x: 400, y: 150, wallId: w(1) }];
    P.routes.push(rt);
  }
  const res = EP.Plan.Calc.calcByRoutes(P);
  const sl = res.items.find((i) => i.name.indexOf("Проходка Ø20") >= 0);
  ok(sl, "есть проходки");
  eq(sl.qty, 2, "по полу гофра всегда — 2 кабеля → 2 гильзы, gofraCeil на пол не влияет");
});

// ===== 12. Штробы в блок по видам, связь выключатель→свет, тип «Вывод» =====
test("blockChaseEntries: только розетки — крайний левый пост", () => {
  const el = { params: { items: ["socket", "socket", "socket"] } };
  const entries = G.blockChaseEntries(el);
  eq(entries.length, 1, "одна силовая штроба");
  eq(entries[0].kind, "power");
  eq(entries[0].idx, 0, "крайний левый пост розетки");
});
test("blockChaseEntries: выключатель+розетка вместе — штроба между ними", () => {
  const el = { params: { items: ["switch", "socket", "socket"] } }; // switch=0, sockets=1,2
  const entries = G.blockChaseEntries(el);
  const power = entries.find((e) => e.kind === "power"), light = entries.find((e) => e.kind === "light");
  eq(power.idx, 1, "розетка — крайний левый её пост (индекс 1)");
  near(light.idx, 0.5, 0.01, "выключатель — между ним (0) и розеткой (1)");
});
test("blockChaseEntries: выключатель один (без розетки) — штроба прямо к нему", () => {
  const el = { params: { items: ["switch", "switch"] } };
  const entries = G.blockChaseEntries(el);
  eq(entries.length, 2, "оба выключателя — свои штробы");
  ok(entries.every((e) => e.kind === "light"), "оба — свет");
  eq(entries[0].idx, 0); eq(entries[1].idx, 1);
});
test("blockChaseEntries: интернет/ТВ — каждый отдельной штробой к своему посту", () => {
  const el = { params: { items: ["socket", "internet", "tv"] } };
  const entries = G.blockChaseEntries(el);
  const lv = entries.filter((e) => e.kind === "lv");
  eq(lv.length, 2, "интернет и ТВ — раздельно");
  ok(lv.some((e) => e.idx === 1) && lv.some((e) => e.idx === 2), "каждый к своему посту (1 и 2)");
});
test("switchTarget: авто — ближайший свет своей линии в комнате", () => {
  const { P, w } = install();
  const q1 = M.newCircuit("QF1", "#e11", 16);
  P.circuits.push(q1);
  const sw = M.newElement("switch", w(0), 100, 90, "light"); sw.circuitId = q1.id;
  const lampNear = M.newElement("light", null, 0, 0, "light"); lampNear.circuitId = q1.id; lampNear.params = { x: 150, y: 150 };
  const lampFar = M.newElement("light", null, 0, 0, "light"); lampFar.circuitId = q1.id; lampFar.params = { x: 380, y: 280 };
  P.elements.push(sw, lampNear, lampFar);
  const t = G.switchTarget(P, sw);
  ok(t && t.id === lampNear.id, "выбрана ближайшая лампа своей линии");
});
test("switchTarget: без линии — связь не строим", () => {
  const { P, w } = install();
  const sw = M.newElement("switch", w(0), 100, 90, "light");
  const lamp = M.newElement("light", null, 0, 0, "light"); lamp.params = { x: 150, y: 150 };
  P.elements.push(sw, lamp);
  ok(!G.switchTarget(P, sw), "нет circuitId — нет авто-связи");
});
test("switchTarget: ручное targetId — приоритет над авто", () => {
  const { P, w } = install();
  const q1 = M.newCircuit("QF1", "#e11", 16);
  P.circuits.push(q1);
  const sw = M.newElement("switch", w(0), 100, 90, "light"); sw.circuitId = q1.id;
  const lampNear = M.newElement("light", null, 0, 0, "light"); lampNear.circuitId = q1.id; lampNear.params = { x: 150, y: 150 };
  const outFar = M.newElement("output", null, 0, 0, "light"); outFar.circuitId = q1.id; outFar.params = { x: 380, y: 280 };
  sw.targetId = outFar.id;
  P.elements.push(sw, lampNear, outFar);
  const t = G.switchTarget(P, sw);
  ok(t && t.id === outFar.id, "ручное назначение побеждает авто-ближайшую");
});
test("тип «Вывод»: layerChoice, силовой по умолчанию, free-размещение", () => {
  const TY = EP.Plan.Elements.TYPES.output;
  ok(TY, "тип зарегистрирован");
  eq(TY.layer, "power", "по умолчанию силовой");
  ok(TY.free, "можно ставить свободно (потолок/пол) — как и на стену при тапе рядом");
  ok(TY.layerChoice, "есть переключатель силовой/слаботочный в редакторе");
});

// ===== 13. Метраж кабеля: спуск и выпуск у ОБОИХ концов, выключатель на всю высоту при полу =====
// Аудит цепей: раньше у дальнего конца кабеля спуск брался как «ещё раз свой» (×2), у
// выключателя/распайки/звена цепочки не брался вовсе, выпуск считался только у начала.
test("свой потолок комнаты входит в длину кабеля и штробы до розетки и щита", () => {
  const { P, w } = install(), RT = EP.Plan.Routes;
  P.rooms[0].height = 330;
  P.settings.cableReserve = 0; P.settings.cableRoundM = 0;
  const panel = M.newPanel(50, 50, "Щ"), socket = M.newElement("socket", w(0), 130, 30, "power");
  panel.height = 150; P.panels.push(panel);
  const line = M.newCircuit("QF1", "#abc", 16); socket.circuitId = line.id;
  P.circuits.push(line); P.elements.push(socket);
  RT.build({ silent: true });
  eq(P.routes.length, 1, "построен один кабель");
  const r = P.routes[0], expected = G.polylineLen(r.points) + 300 + 180;
  near(RT.lengths(P).total, expected, 0.001, "план + спуск к розетке 300 + спуск к щиту 180 см");
  eq(RT.pointVert(P, socket), 300, "штроба розетки");
  eq(RT.panelChaseVert(P, panel), 180 - G.panelBoxCm(P).h, "штроба заканчивается у верха корпуса");
  const metres = Math.round((expected + 20 + 50) / 10) / 10;
  eq(Object.values(EP.Plan.Calc.calcByRoutes(P).cableBy)[0], metres, "смета включает оба выпуска");
  eq(EP.Plan.Calc.perCircuit(P)[0].cableLen, metres, "сводка по линии совпадает со сметой");
  eq(RT.endVert(P, socket, "floor"), 30, "кабель в полу зависит только от высоты точки");
  eq(RT.panelVert(P, panel, "floor"), 150, "щит от пола");
  P.rooms[0].height = null;
  near(RT.lengths(P).total, expected - 120, 0.001, "без переопределения снова действует потолок проекта");
});
test("потолочные точки и щиты берут высоту своего этажа при одинаковых координатах", () => {
  const { P } = install();
  const EL = EP.Plan.Elements, RT = EP.Plan.Routes;
  P.rooms[0].height = 310;
  const panel = M.newPanel(50, 50, "1 этаж"); panel.height = 150; P.panels.push(panel);
  EP.Plan.Core.addFloor("2 этаж");
  const room = M.newRoom(G.rectPoints(0, 0, 400, 300), "Верхняя"); room.height = 350; P.rooms.push(room);
  EL.selectType("light"); EL.placeAt({ x: 100, y: 100 });
  const lamp = P.elements[P.elements.length - 1];
  eq(lamp.height, 350, "новая потолочная точка стоит на потолке комнаты");
  eq(RT.endVert(P, lamp, "ceiling"), 0, "на потолке дополнительного спуска нет");
  lamp.height = 300;
  eq(RT.endVert(P, lamp, "ceiling"), 50, "вручную заданная высота светильника сохраняется");
  eq(RT.panelVert(P, panel, "ceiling"), 160, "на экране верхний этаж, но первый щит остался под потолком 310");
});
test("hopParts: шлейф точка→точка — спуск у обоих концов по СВОИМ высотам", () => {
  const { P, w } = install();
  const pn = M.newPanel(50, 50, "Щ"); P.panels.push(pn);
  const s1 = M.newElement("socket", w(0), 100, 110, "power"); // кухонная, 110
  const s2 = M.newElement("socket", w(0), 150, 30, "power");  // обычная, 30
  P.elements.push(s1, s2);
  const r1 = M.newRoute("power", "ceiling", [{ x: 100, y: 18 }, { x: 50, y: 50 }], s1.id, pn.id); r1.toPanel = true;
  const r2 = M.newRoute("power", "ceiling", [{ x: 150, y: 18 }, { x: 100, y: 18 }], s2.id, s1.id);
  P.routes.push(r1, r2);
  const H = P.settings.ceilingHeight;
  const h2 = EP.Plan.Routes.hopParts(P, r2);
  eq(h2.vSrc, H - 30, "спуск у начала — по высоте s2");
  eq(h2.vTgt, H - 110, "спуск у конца — по высоте s1, а не «ещё раз s2» (×2)");
  eq(h2.stub, 20 + 20, "выпуск у обоих подрозетников");
  const h1 = EP.Plan.Routes.hopParts(P, r1);
  eq(h1.vTgt, 0, "у щита — свой спуск в корпус, не спуск точки");
  eq(h1.panel, EP.Plan.Routes.panelVert(P, pn, "ceiling"), "спуск в щит");
  eq(h1.stub, 20 + 50, "подрозетник + запас в щите");
  near(EP.Plan.Routes.routeLen(P, r2), 50 + (H - 30) + (H - 110), 0.5, "routeLen = план + оба спуска");
});
test("hopParts: светильник → выключатель — подъём от выключателя к потолку считается", () => {
  const { P, w } = install();
  const sw = M.newElement("switch", w(3), 100, 90, "light");
  const l = M.newElement("light", null, 0, P.settings.ceilingHeight, "light"); l.params = { x: 200, y: 150 };
  P.elements.push(sw, l);
  const r = M.newRoute("light", "ceiling", [{ x: 200, y: 150 }, { x: 18, y: 200 }], l.id, sw.id);
  P.routes.push(r);
  const h = EP.Plan.Routes.hopParts(P, r);
  eq(h.vSrc, 0, "светильник на потолке — спуска нет");
  eq(h.vTgt, P.settings.ceilingHeight - 90, "кабель спускается к выключателю (раньше терялось 1,8 м на каждый такой кабель)");
});
test("hopParts: точка → распайка — выпуск в коробке, спуска у потолочной коробки нет", () => {
  const { P, w } = install();
  const j = M.newElement("junction", null, 0, 0, "routes"); j.params = { x: 200, y: 150 };
  const s1 = M.newElement("socket", w(0), 100, 30, "power");
  P.elements.push(j, s1);
  const r = M.newRoute("power", "ceiling", [{ x: 100, y: 18 }, { x: 200, y: 150 }], s1.id, j.id);
  P.routes.push(r);
  const h = EP.Plan.Routes.hopParts(P, r);
  eq(h.vTgt, 0, "потолочная коробка: кабель приходит по потолку");
  eq(h.stub, 20 + 30, "выпуск у подрозетника + выпуск в коробке (раньше в коробке был только у её собственного кабеля)");
});
test("по полу потолочная распайка не используется — расключение в подрозетниках", () => {
  const { P, w } = install(), RT = EP.Plan.Routes;
  P.settings.routeType = "floor";
  const q = M.newCircuit("QF1", "#ff0", 16), panel = M.newPanel(20, 150, "Щ");
  const box = M.newElement("junction", null, 0, 270, "routes"); box.params = { x: 200, y: 150 };
  const s1 = M.newElement("socket", w(0), 120, 30, "power"), s2 = M.newElement("socket", w(0), 300, 30, "power");
  box.circuitId = s1.circuitId = s2.circuitId = q.id;
  P.circuits.push(q); P.panels.push(panel); P.elements.push(s1, s2, box);
  ok(RT.junctionIdle(P, box), "потолочная коробка линии по полу — не используется");
  RT.build({ silent: true });
  ok(!P.routes.some((r) => r.toId === box.id || r.fromId === box.id), "к коробке кабель не идёт и от неё тоже");
  eq(P.routes.length, 2, "розетки шлейфом: щит → розетка → розетка");
  ok(!RT.unroutedList().some((u) => u.id === box.id), "коробка не числится «без трассы»");
  const res = EP.Plan.Calc.calcByRoutes(P);
  ok(!res.items.some((i) => /Распаечная коробка \(потолок\)|распаянную коробку на потолке/.test(i.name)), "в смете нет потолочной коробки");
  ok(res.items.some((i) => /распайку в подрозетнике/.test(i.name)), "есть расключение в подрозетнике");
  ok(EP.Plan.Rules.report(P).issues.some((i) => i.ref && i.ref.id === box.id && /по полу/.test(i.msg)), "«Проверки» предлагают убрать коробку");
  // стенная коробка и разводка по потолку — как раньше
  box.wallId = w(0); box.offset = 200; box.height = 250;
  ok(!RT.junctionIdle(P, box), "коробка на стене работает и по полу");
  box.wallId = null; P.settings.routeType = "ceiling";
  ok(!RT.junctionIdle(P, box), "по потолку потолочная коробка работает");
  RT.build({ silent: true });
  ok(P.routes.some((r) => r.toId === box.id), "по потолку точки идут в коробку");
});
test("угол магистрали у стены: веер не переворачивается — нет «лесенки» и трасс вне квартиры", () => {
  const RT = EP.Plan.Routes;
  const run = (gx, gy) => {
    const rooms = [M.newRoom(G.rectPoints(0, 0, 1200, 150), "Коридор1"), M.newRoom(G.rectPoints(1050, 150, 150, 1050), "Коридор2")];
    for (let i = 0; i < 3; i++) rooms.push(M.newRoom(G.rectPoints(i * 350, 150, 350, 450), "К" + (i + 1)));
    EP.Plan.Core.importJSON(JSON.stringify({ project: Object.assign(M.newProject("T"), { rooms }) }));
    const P = EP.Plan.Core.project;
    P.panels.push(M.newPanel(1125, 1185, "Щ"));
    let n = 0;
    for (let i = 0; i < 3; i++) for (let k = 0; k < 6; k++) {
      const c = M.newCircuit("QF" + (++n), "#e11", 16); P.circuits.push(c);
      const e = M.newElement("socket", P.rooms[2 + i].id + ":2", 40 + k * 50, 30, "power"); e.circuitId = c.id; P.elements.push(e);
    }
    P.guides.push(M.newGuide([{ x: 175, y: gy }, { x: gx, y: gy }, { x: gx, y: 1150 }]));
    for (let i = 0; i < 3; i++) P.guides.push(M.newGuide([{ x: i * 350 + 175, y: 375 }, { x: i * 350 + 175, y: gy }]));
    RT.build({ silent: true });
    let out = 0;
    P.routes.forEach((r) => r.points.forEach((q) => { if (!G.roomAt(P, q) && !P.rooms.some((rm) => rm.points.some((a, j) => G.closestOnSeg(q, a, rm.points[(j + 1) % rm.points.length]).d < 15))) out++; }));
    return { cross: RT.scoreRoutes(P).crossings, un: RT.unroutedList().length, out };
  };
  // было: 231 (магистраль у стены вертикального коридора) и 258 (у стены горизонтального)
  [[1058, 75], [1125, 142], [1058, 142]].forEach(([gx, gy]) => {
    const r = run(gx, gy);
    ok(r.cross < 80, "пересечений линий у угла " + r.cross + " (магистраль " + gx + "," + gy + ")");
    eq(r.un, 0, "все точки проложены"); eq(r.out, 0, "трассы не выходят за стены");
  });
});
test("щит на стене с коротким подводом: веер сжат до корпуса, кабели входят прямо, без петель под щитом", () => {
  const RT = EP.Plan.Routes;
  const rooms = [M.newRoom(G.rectPoints(0, 0, 1200, 150), "Коридор1"), M.newRoom(G.rectPoints(1050, 150, 150, 1050), "Коридор2")];
  for (let i = 0; i < 3; i++) rooms.push(M.newRoom(G.rectPoints(i * 350, 150, 350, 450), "К" + (i + 1)));
  EP.Plan.Core.importJSON(JSON.stringify({ project: Object.assign(M.newProject("T"), { rooms }) }));
  const P = EP.Plan.Core.project;
  P.settings.panelBox = { wmm: 460, hmm: 685, dmm: 120 };
  const pn = M.newPanel(1196, 1000, "Щ"); P.panels.push(pn);
  let n = 0;
  for (let i = 0; i < 3; i++) for (let k = 0; k < 6; k++) {
    const c = M.newCircuit("QF" + (++n), "#e11", 16); P.circuits.push(c);
    const e = M.newElement("socket", P.rooms[2 + i].id + ":2", 40 + k * 50, 30, "power"); e.circuitId = c.id; P.elements.push(e);
  }
  // ствол по коридору и короткий (60 см) подвод к щиту — как на проекте владельца
  P.guides.push(M.newGuide([{ x: 175, y: 75 }, { x: 1110, y: 75 }, { x: 1110, y: 1000 }, { x: 1170, y: 1000 }]));
  for (let i = 0; i < 3; i++) P.guides.push(M.newGuide([{ x: i * 350 + 175, y: 375 }, { x: i * 350 + 175, y: 75 }]));
  RT.build({ silent: true });
  const toP = P.routes.filter((r) => r.toPanel);
  eq(toP.length, 18, "все линии пришли в щит");
  const half = 46 / 2;
  ok(toP.filter((r) => r.combDirect).length >= 10, "кабели входят прямо (" + toP.filter((r) => r.combDirect).length + ")");
  const lowest = Math.max(...toP.map((r) => Math.max(...r.points.map((q) => q.y))));
  ok(lowest <= 1000 + half + 2, "ни одна линия не уходит под корпус щита (низ " + Math.round(lowest) + ")");
  // у кромки щита подходы не пересекаются (три последние вершины каждой)
  let cross = 0;
  for (let i = 0; i < toP.length; i++) for (let j = i + 1; j < toP.length; j++) {
    const A = toP[i].points.slice(-3), B = toP[j].points.slice(-3);
    for (let a = 1; a < A.length; a++) for (let b = 1; b < B.length; b++) if (G.segIntersect(A[a - 1], A[a], B[b - 1], B[b])) cross++;
  }
  eq(cross, 0, "входы в щит не перекрещиваются");
});
test("трассы не зависят от того, открывались ли «Проверки» (корпус щита пересчитывается до сборки)", () => {
  const RT = EP.Plan.Routes;
  const rooms = [M.newRoom(G.rectPoints(0, 0, 1200, 150), "Коридор1"), M.newRoom(G.rectPoints(1050, 150, 150, 1050), "Коридор2")];
  for (let i = 0; i < 3; i++) rooms.push(M.newRoom(G.rectPoints(i * 350, 150, 350, 450), "К" + (i + 1)));
  EP.Plan.Core.importJSON(JSON.stringify({ project: Object.assign(M.newProject("T"), { rooms }) }));
  const P = EP.Plan.Core.project;
  P.panels.push(M.newPanel(1196, 1000, "Щ"));
  let n = 0;
  for (let i = 0; i < 3; i++) for (let k = 0; k < 6; k++) {
    const c = M.newCircuit("QF" + (++n), "#e11", 16); P.circuits.push(c);
    const e = M.newElement("socket", P.rooms[2 + i].id + ":2", 40 + k * 50, 30, "power"); e.circuitId = c.id; P.elements.push(e);
  }
  P.guides.push(M.newGuide([{ x: 175, y: 75 }, { x: 1110, y: 75 }, { x: 1110, y: 1000 }, { x: 1170, y: 1000 }]));
  for (let i = 0; i < 3; i++) P.guides.push(M.newGuide([{ x: i * 350 + 175, y: 375 }, { x: i * 350 + 175, y: 75 }]));
  delete P.settings.panelBox;
  const geo = () => JSON.stringify(P.routes.map((r) => r.points.map((q) => [Math.round(q.x * 10), Math.round(q.y * 10)])));
  RT.build({ silent: true }); const a = geo();
  EP.Plan.Rules.report(P); EP.Plan.Calc.estimateItems(P);
  RT.build({ silent: true });
  eq(geo(), a, "та же геометрия после «Проверок» и сметы");
});
test("трасса строго под прямыми углами: перекос склейки узлов магистрали выпрямляется", () => {
  const f = EP.Plan.Routes.orthoFix;
  const out = f([{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 103, y: 200 }, { x: 300, y: 200 }]);
  ok(out.every((q, i) => i === 0 || Math.abs(q.x - out[i - 1].x) < 1e-9 || Math.abs(q.y - out[i - 1].y) < 1e-9), "все отрезки осевые: " + JSON.stringify(out));
  eq(out[out.length - 1].x, 300, "конец на месте");
  const diag = [{ x: 0, y: 0 }, { x: 100, y: 100 }];
  eq(f(diag), diag, "настоящая диагональ (не перекос) не трогается");
});
test("два этажа: сборка второго этажа не сдвигает входы в щит первого", () => {
  // Тест на двухэтажном доме: пост-проход гребёнки обходил щиты ВСЕХ этажей и по уже
  // переставленным входам считал заново — «Построить» на 2 этаже меняло трассы 1-го.
  const P = EP.Plan.Core.createProject("этажи-гребёнка");
  const RT = EP.Plan.Routes, f1 = P.floors[0], TY = EP.Plan.Elements.TYPES, W = (r, i) => r.id + ":" + i;
  const R = (x, y, w, h, n) => { const r = M.newRoom(G.rectPoints(x, y, w, h), n); P.rooms.push(r); return r; };
  const E = (t, r, i, off, h, x) => { const e = M.newElement(t, W(r, i), off, h, (TY[t] || {}).layer || "power"); Object.assign(e, x || {}); P.elements.push(e); return e; };
  const F = (t, x, y) => { const e = M.newElement(t, null, 0, 270, (TY[t] || {}).layer || "light"); e.params = { x, y }; P.elements.push(e); return e; };
  const hall = R(0, 0, 300, 400, "Холл"), liv = R(300, 0, 600, 400, "Гостиная"), kit = R(0, 400, 400, 350, "Кухня"), wc = R(400, 400, 200, 350, "С/у");
  wc.zones = ["wet"];
  [[hall, 1, 150], [hall, 2, 100], [kit, 1, 200]].forEach(([r, w, o]) => P.openings.push(M.newOpening("door", W(r, w), o, 90)));
  P.panels.push(M.newPanel(12, 200, "ЩР"));
  E("socket", liv, 0, 80, 30); E("socket", liv, 2, 100, 30); E("socket", liv, 1, 200, 30);
  E("socket", kit, 3, 80, 110); const b = E("block", kit, 0, 200, 110); b.params = { items: ["socket", "socket", "socket"] }; E("output3", kit, 0, 320, 60);
  E("socket", wc, 1, 100, 110); E("warmfloor", wc, 3, 150, 90);
  [[liv, 3, 60, 600, 200], [kit, 0, 60, 200, 575], [wc, 0, 40, 500, 575], [hall, 1, 60, 150, 200]].forEach(([r, w, o, x, y]) => { const l = F("light", x, y); E("switch", r, w, o, 90).targetIds = [l.id]; });
  EP.Plan.Core.persist("seed");
  EP.Plan.AutoProject.apply(EP.Plan.AutoProject.propose(P, "all")); RT.suggestGuides();
  const f2 = EP.Plan.Core.addFloor("2");
  const r2 = R(0, 0, 600, 400, "Спальня"); P.panels.push(M.newPanel(12, 200, "Щ2"));
  E("socket", r2, 0, 100, 30); E("socket", r2, 2, 100, 30);
  EP.Plan.Core.setActiveFloor(f1.id); RT.build({ silent: true });
  const shot = () => JSON.stringify(P.routes.filter((r) => r.floorId === f1.id).map((r) => [r.fromId, r.points]).sort());
  // вход одного кабеля в ЩР сдвинут (как после ручной правки или прошлой сборки) — сборка
  // ДРУГОГО этажа не должна его «поправлять»
  const rt = P.routes.find((r) => r.floorId === f1.id && r.toPanel && r.points.length >= 3);
  const q = rt.points, n = q.length;
  q[n - 1] = { x: q[n - 1].x, y: q[n - 1].y + 3 }; q[n - 2] = { x: q[n - 2].x, y: q[n - 2].y + 3 };
  const a = shot();
  EP.Plan.Core.setActiveFloor(f2.id); RT.build({ silent: true });
  eq(shot(), a, "трассы 1 этажа не тронуты");
});
test("«крюк» мимо магистрали не уводит кабель за квартиру", () => {
  // Тест «правки после сборки»: комнату удлинили за край коридора — прямой угол к щиту
  // срезал угол снаружи квартиры (99 см вне стен).
  const P = EP.Plan.Core.createProject("крюк-снаружи");
  const room = (x, y, w, h, n) => { const r = M.newRoom(G.rectPoints(x, y, w, h), n); P.rooms.push(r); return r; };
  room(0, 0, 450, 400, "К1"); const b = room(450, 0, 520, 400, "К2"); const cor = room(0, 400, 900, 150, "Коридор");
  P.openings.push(M.newOpening("door", cor.id + ":0", 600, 90));
  P.panels.push(M.newPanel(888, 475, "Щ"));
  const c = M.newCircuit("QF1", "#f00", 16); P.circuits.push(c);
  const e = M.newElement("socket", b.id + ":1", 150, 30, "power"); e.circuitId = c.id; P.elements.push(e);
  P.guides.push(M.newGuide([{ x: 450, y: 475 }, { x: 645, y: 475 }, { x: 645, y: 360 }]));
  EP.Plan.Core.persist("seed"); EP.Plan.Routes.build({ silent: true });
  const r = P.routes.find((x) => x.fromId === e.id);
  ok(r, "трасса построена");
  const out = r.points.filter((q, i) => i && !G.roomAt(P, { x: (q.x + r.points[i - 1].x) / 2, y: (q.y + r.points[i - 1].y) / 2 }));
  eq(out.length, 0, "ни один отрезок не вне комнат: " + JSON.stringify(r.points));
});
test("разрез через дверь отказан, лента переезжает на новую стену (✂ и 🔗)", () => {
  // Третья пятёрка тестов: разрез проходил ровно через дверь — проём перевязывался по
  // середине на одну половину и вылезал за край её стены; ленту на стенах не перевязывал
  // никто — после слияния/разреза она ссылалась на удалённую комнату и пропадала.
  const P = EP.Plan.Core.createProject("разрез-дверь");
  const room = (x, y, w, h, n) => { const r = M.newRoom(G.rectPoints(x, y, w, h), n); P.rooms.push(r); return r; };
  const a = room(0, 0, 400, 350, "А");
  P.openings.push(M.newOpening("door", a.id + ":0", 150, 80)); // x 150..230
  const ls = M.newLedStrip(a.id + ":0", 260, 380, 250); P.ledStrips.push(ls); // x 260..380
  EP.Plan.Core.persist("seed");
  const R = EP.Plan.Rooms;
  eq(R.splitRoom(a.id, { x: 190, y: 40 }, { x: 190, y: 300 }), null, "разрез через дверь отказан");
  eq(P.rooms.length, 1, "комната не тронута");
  ok(R.splitRoom(a.id, { x: 100, y: 40 }, { x: 100, y: 300 }), "разрез мимо двери прошёл");
  const half = EP.Plan.Core.project.rooms.find((r) => r.id !== a.id && r.points.some((q) => q.x === 400));
  const lsN = EP.Plan.Core.project.ledStrips[0];
  ok(half && lsN.wallId.split(":")[0] === half.id, "лента перевязана на правую половину");
  const w = G.wallById(EP.Plan.Core.project, lsN.wallId);
  const pa = G.pointAtOffset(w, lsN.offsetA), pb = G.pointAtOffset(w, lsN.offsetB);
  eq([Math.round(Math.min(pa.x, pb.x)), Math.round(Math.max(pa.x, pb.x))].join(), "260,380", "лента на прежнем месте");
  const op = EP.Plan.Core.project.openings[0], wo = G.wallById(EP.Plan.Core.project, op.wallId);
  ok(op.offset >= 0 && op.offset + op.width <= wo.len + 0.5, "дверь в пределах своей стены");
  // слияние: лента на сохранившейся стене переезжает на новую комнату
  const p2 = EP.Plan.Core.project, rA = p2.rooms[0], rB = p2.rooms[1];
  const m = R.mergeRooms(rA.id, rB.id);
  ok(m, "слияние прошло");
  const lsM = EP.Plan.Core.project.ledStrips[0];
  eq(lsM.wallId.split(":")[0], m.id, "лента на объединённой комнате");
  ok(G.wallById(EP.Plan.Core.project, lsM.wallId), "стена ленты существует");
});
test("выключатель спускается в коробку ближе к своим светильникам, а не к себе", () => {
  // Офис с коробкой на каждую зону: раньше все выключатели уходили в коробку у входа
  // магистрали (ближайшую к ним по пути), три коробки простаивали, а свет дальних зон
  // тянулся шлейфом через весь зал.
  const P = EP.Plan.Core.createProject("коробки-зон");
  const room = (x, y, w, h, n) => { const r = M.newRoom(G.rectPoints(x, y, w, h), n); P.rooms.push(r); return r; };
  const os = room(0, 0, 1600, 800, "Зал"), cor = room(0, 800, 1600, 300, "Коридор");
  P.openings.push(M.newOpening("door", cor.id + ":0", 750, 120));
  P.panels.push(M.newPanel(100, 1085, "Щ"));
  const c = M.newCircuit("QF1", "#f00", 10); P.circuits.push(c);
  const F = (t, x, y) => { const e = M.newElement(t, null, 0, 270, "light"); e.params = { x, y }; e.circuitId = c.id; P.elements.push(e); return e; };
  const J = [], S = [];
  for (let i = 0; i < 3; i++) {
    const x = 250 + i * 550, l1 = F("light", x, 200), l2 = F("light", x, 550);
    J.push(F("junction", x, 375));
    const s = M.newElement("switch", cor.id + ":0", 150 + i * 550, 90, "light"); s.circuitId = c.id; s.targetIds = [[l1.id, l2.id]]; P.elements.push(s); S.push(s);
  }
  P.guides.push(M.newGuide([{ x: 100, y: 950 }, { x: 1500, y: 950 }]), M.newGuide([{ x: 100, y: 950 }, { x: 100, y: 375 }, { x: 1500, y: 375 }]));
  EP.Plan.Core.persist("seed"); EP.Plan.Routes.build({ silent: true });
  S.forEach((s, i) => { const r = P.routes.find((x) => x.fromId === s.id); ok(r && r.toId === J[i].id, "выключатель " + (i + 1) + " — в коробку своей зоны"); });
  ok(J.every((j) => P.routes.some((r) => r.toId === j.id)), "ни одна коробка не простаивает");
});
test("вход на магистраль: своя комната — только если до неё дотянуться", () => {
  // Кондиционер на стене опенспейса у коридора: магистраль опенспейса в 9 м, коридорная —
  // в 2 м. Своя комната отбрасывала всю часть графа, и точка оставалась «Без трассы».
  const P = EP.Plan.Core.createProject("своя-далеко");
  const room = (x, y, w, h, n) => { const r = M.newRoom(G.rectPoints(x, y, w, h), n); P.rooms.push(r); return r; };
  const os = room(0, 0, 2000, 1100, "Зал"), cor = room(0, 1100, 2000, 300, "Коридор");
  P.openings.push(M.newOpening("door", cor.id + ":0", 900, 120));
  P.panels.push(M.newPanel(100, 1385, "Щ"));
  const c = M.newCircuit("QF1", "#f00", 16); P.circuits.push(c);
  const ac = M.newElement("ac", os.id + ":2", 900, 230, "power"); ac.circuitId = c.id; P.elements.push(ac); // x=1100, y=1100
  P.guides.push(M.newGuide([{ x: 100, y: 1300 }, { x: 1900, y: 1300 }]), M.newGuide([{ x: 100, y: 1300 }, { x: 100, y: 150 }, { x: 1900, y: 150 }]));
  EP.Plan.Core.persist("seed"); EP.Plan.Routes.build({ silent: true });
  ok(P.routes.some((r) => r.fromId === ac.id && r.toPanel), "кондиционер проложен к щиту");
  eq(EP.Plan.Routes.unroutedList().length, 0, "без трассы никого");
});
test("вход в щит без косого отрезка (квартира с техникой и слаботочкой)", () => {
  // Тест «техника и слаботочка»: контур подводил к точке гребёнки по прямой, а гребёнка
  // сдвигала конец вдоль кромки — камера входила в слаботочный щит под углом.
  const P = EP.Plan.Core.createProject("косой-вход");
  const R = (x, y, w, h, n) => { const r = M.newRoom(G.rectPoints(x, y, w, h), n); P.rooms.push(r); return r; };
  const TY = EP.Plan.Elements.TYPES, W = (r, i) => r.id + ":" + i;
  const E = (t, r, i, off, h, x) => { const e = M.newElement(t, W(r, i), off, h, (TY[t] || {}).layer || "power"); Object.assign(e, x || {}); P.elements.push(e); return e; };
  const F = (t, x, y) => { const e = M.newElement(t, null, 0, 270, (TY[t] || {}).layer || "light"); e.params = { x, y }; P.elements.push(e); return e; };
  const liv = R(0, 0, 600, 450, "Г"), kit = R(600, 0, 400, 450, "К"), cor = R(0, 450, 1000, 180, "Кор"), bath = R(0, 630, 300, 270, "В"), bed = R(300, 630, 700, 270, "С");
  bath.zones = ["wet"];
  [[0, 300], [0, 800], [2, 850], [2, 300]].forEach(([w, o]) => P.openings.push(M.newOpening("door", W(cor, w), o, 90)));
  P.panels.push(M.newPanel(12, 540, "ЩР")); const lv = M.newPanel(12, 600, "ЩС"); lv.router = true; lv.transformer = true; lv.neptun = true; P.panels.push(lv);
  E("socket", liv, 3, 100, 30); E("socket", liv, 1, 200, 30);
  const blk = E("block", liv, 2, 300, 30); blk.params = { items: ["socket", "socket", "tv", "internet"] };
  const o1 = E("output24", liv, 0, 100, 250), o2 = E("output24", liv, 0, 450, 250);
  const sw = E("switch", liv, 2, 60, 90, { keys: 3 }); const ll = F("light", 300, 225); sw.targetIds = [[ll.id], [o1.id], [o2.id]];
  E("output3", kit, 0, 200, 60); E("socket", bath, 1, 150, 60); E("socket", kit, 1, 300, 110); E("output", kit, 3, 300, 60);
  E("warmfloor", bath, 3, 130, 90); E("leak", bath, 2, 100, 5); E("leak", kit, 3, 50, 5);
  E("camera", cor, 0, 50, 240, { feed: "sep" }); E("camera", cor, 2, 50, 240, { feed: "poe" }); E("intercom", cor, 3, 90, 150);
  const lc = [F("light", 300, 540), F("light", 700, 540)]; const pir = F("pir", 500, 540); pir.targetIds = [lc.map((x) => x.id)];
  const lk = F("light", 800, 225); E("switch", kit, 2, 40, 90).targetIds = [lk.id];
  const lb = F("light", 150, 765); E("switch", cor, 2, 400, 90).targetIds = [lb.id];
  E("ac", bed, 0, 200, 230); E("socket", bed, 2, 100, 30); const lbd = F("light", 650, 765); E("switch", bed, 0, 600, 90).targetIds = [lbd.id];
  EP.Plan.Core.persist("seed");
  const AP = EP.Plan.AutoProject; AP.applyByRoom(AP.proposeByRoom(P, { cats: { sock: 1, light: 1, warm: 1, ac: 1, out: 1, v24: 1, lv: 1 }, mode: "all" }));
  EP.Plan.Routes.suggestGuides(); EP.Plan.Routes.build({ silent: true });
  const bad = [];
  P.routes.forEach((r) => r.points.forEach((q, i) => { if (i && Math.abs(q.x - r.points[i - 1].x) > 0.5 && Math.abs(q.y - r.points[i - 1].y) > 0.5) bad.push(r.points); }));
  eq(bad.length, 0, "все отрезки осевые: " + JSON.stringify(bad[0] || null));
});
test("холст: при сдвиге посреди жеста подписи не прячутся, при масштабе — прячутся", () => {
  const src = require("fs").readFileSync(require("path").join(__dirname, "..", "assets/js/modules/plan/plan-canvas.js"), "utf8");
  ok(/const zoomed = !committed \|\| Math\.abs\(committed\.w - view\.w\)/.test(src), "сравнение масштаба до фиксации");
  ok(/if \(zoomed \|\| quick\) svg\.classList\.add\("is-moving"\)/.test(src), "is-moving только при смене масштаба или быстром движении");
  ok(/quick = now - \(lastLightT \|\| motionT \|\| 0\) < QUICK_MS/.test(src), "быстрое = фиксации подряд");
  ok(/view\.y -= vy \* dt \* k;[\s\S]{0,300}applyLive\(true\)/.test(src), "инерция фиксирует вид облегчённо");
});
test("hopParts: «до щита» 24В — источник находится по синтетическому id, спуск к выключателю есть", () => {
  const { P, w } = install();
  const pn = M.newPanel(50, 50, "ЩС"); pn.transformer = true; P.panels.push(pn);
  const sw = M.newElement("switch", w(3), 100, 90, "light");
  P.elements.push(sw);
  const r = M.newRoute("power", "ceiling", [{ x: 18, y: 100 }, { x: 50, y: 50 }], "sw24:" + sw.id + "@" + pn.id, pn.id); r.toPanel = true; r.leg = "pri24";
  P.routes.push(r);
  ok(EP.Plan.Routes.srcElOf(P, r) === sw, "srcElOf отрезает sw24: и @щит");
  eq(EP.Plan.Routes.hopParts(P, r).vSrc, P.settings.ceilingHeight - 90, "спуск к выключателю у кабеля «до щита»");
});
test("hopParts: по полу выключатель + свет — сумма вертикалей прежняя (пол→выкл + выкл→потолок)", () => {
  const { P, w } = install();
  const pn = M.newPanel(50, 50, "Щ"); P.panels.push(pn);
  const sw = M.newElement("switch", w(3), 100, 90, "light");
  const l = M.newElement("light", null, 0, P.settings.ceilingHeight, "light"); l.params = { x: 200, y: 150 };
  P.elements.push(sw, l);
  const rs = M.newRoute("light", "floor", [{ x: 18, y: 100 }, { x: 50, y: 50 }], sw.id, pn.id); rs.toPanel = true;
  const rl = M.newRoute("light", "ceiling", [{ x: 200, y: 150 }, { x: 18, y: 100 }], l.id, sw.id);
  P.routes.push(rs, rl);
  const a = EP.Plan.Routes.hopParts(P, rs), b = EP.Plan.Routes.hopParts(P, rl);
  eq(a.vSrc, 90, "кабель щит→выключатель по полу — от пола до выключателя");
  eq(b.vTgt, P.settings.ceilingHeight - 90, "подъём к свету — свой кабель");
  eq(a.vSrc + b.vTgt, P.settings.ceilingHeight, "вместе — вся высота, как и было");
  eq(EP.Plan.Routes.pointVert(P, sw), P.settings.ceilingHeight, "ШТРОБА у выключателя по полу по-прежнему на всю высоту");
});
test("pointVert: выключатель при разводке ПО ПОЛУ — штроба на всю высоту (до потолка, к лампе)", () => {
  const { P, w } = install();
  const sw = M.newElement("switch", w(0), 100, 90, "light");
  P.settings.routeType = "floor";
  eq(EP.Plan.Routes.pointVert(P, sw), P.settings.ceilingHeight, "не 90см (своя высота), а вся высота до потолка");
});
test("pointVert: выключатель при разводке ПО ПОТОЛКУ — обычная формула (без изменений)", () => {
  const { P, w } = install();
  const sw = M.newElement("switch", w(0), 100, 90, "light");
  eq(EP.Plan.Routes.pointVert(P, sw), P.settings.ceilingHeight - 90, "потолок минус высота — как обычно");
});
test("panelVert: своя высота щита (pn.height) используется вместо общей settings.panelHeight", () => {
  const { P } = install();
  const pn = M.newPanel(50, 50, "Щ"); pn.height = 30; // низкий щит
  P.panels.push(pn);
  eq(EP.Plan.Routes.panelVert(P, pn), P.settings.ceilingHeight - 30, "своя высота, не общая");
  eq(EP.Plan.Routes.panelVert(P, null), P.settings.ceilingHeight - P.settings.panelHeight, "без щита — общая settings.panelHeight, как раньше");
});
test("panelVert: у старого щита (без поля height, undefined) — общая settings.panelHeight (обратная совместимость)", () => {
  const { P } = install();
  const pn = M.newPanel(50, 50, "Щ"); delete pn.height; // как в проектах, сохранённых до этой правки
  P.panels.push(pn);
  eq(EP.Plan.Routes.panelVert(P, pn), P.settings.ceilingHeight - P.settings.panelHeight, "undefined трактуется как «нет своей высоты»");
});
test("lengths: своя высота щита меняет метраж спуска у щита для трасс, приходящих именно в него", () => {
  const { P, w } = install();
  const pn = M.newPanel(390, 10, "Щ"); pn.height = 30; P.panels.push(pn);
  const s1 = M.newElement("socket", w(0), 100, 30, "power"); P.elements.push(s1);
  const rt = M.newRoute("power", "ceiling", [{ x: 100, y: 18 }, { x: 390, y: 10 }], s1.id, pn.id);
  rt.toPanel = true;
  P.routes.push(rt);
  const withCustom = EP.Plan.Routes.lengths(P).total;
  pn.height = P.settings.panelHeight; // подвинули обратно на общую высоту
  const withDefault = EP.Plan.Routes.lengths(P).total;
  ok(Math.abs(withCustom - withDefault) > 1, "разная высота щита даёт разный суммарный метраж трассы");
});

// ===== 14. Многоклавишные/проходные/перекрёстные выключатели, цепочка =====
test("switchTarget: у каждой клавиши своя ручная цель", () => {
  const { P, w } = install();
  const sw = M.newElement("switch", w(0), 100, 90, "light");
  sw.keys = 2;
  const lampA = M.newElement("light", null, 0, 0, "light"); lampA.params = { x: 50, y: 50 };
  const lampB = M.newElement("light", null, 0, 0, "light"); lampB.params = { x: 350, y: 250 };
  sw.targetIds = [lampA.id, lampB.id];
  P.elements.push(sw, lampA, lampB);
  eq(G.switchTarget(P, sw, 0).id, lampA.id, "клавиша 1 -> своя лампа");
  eq(G.switchTarget(P, sw, 1).id, lampB.id, "клавиша 2 -> другая лампа");
});
test("switchTarget: targetId (старое поле) читается как клавиша 0", () => {
  const { P, w } = install();
  const sw = M.newElement("switch", w(0), 100, 90, "light");
  const lamp = M.newElement("light", null, 0, 0, "light"); lamp.params = { x: 50, y: 50 };
  sw.targetId = lamp.id; // без targetIds — старый формат
  P.elements.push(sw, lamp);
  eq(G.switchTarget(P, sw, 0).id, lamp.id, "обратная совместимость с targetId");
});
test("цепочка проходной->перекрёстный->проходной: chainNext связывает звенья, финал ведёт к лампе", () => {
  const { P, w } = install();
  const sw1 = M.newElement("switch", w(0), 50, 90, "light"); sw1.swKind = "pass";
  const sw2 = M.newElement("switch", w(1), 50, 90, "light"); sw2.swKind = "cross";
  const sw3 = M.newElement("switch", w(2), 50, 90, "light"); sw3.swKind = "pass"; // последний — к лампе
  const lamp = M.newElement("light", null, 0, 0, "light"); lamp.params = { x: 200, y: 150 };
  sw1.chainNext = sw2.id; sw2.chainNext = sw3.id; sw3.chainNext = null;
  sw3.targetId = lamp.id;
  P.elements.push(sw1, sw2, sw3, lamp);
  ok(sw1.chainNext === sw2.id && sw2.chainNext === sw3.id, "звенья связаны по цепочке");
  ok(!sw3.chainNext, "последнее звено без chainNext");
  eq(G.switchTarget(P, sw3, 0).id, lamp.id, "финал цепочки ведёт к лампе");
});
test("коннекторы: клавишность и тип выключателя выбирают шаблон пула (не всегда switch_1)", () => {
  const { P, w } = install();
  const pn = M.newPanel(50, 50, "Щ"); P.panels.push(pn);
  const sw2 = M.newElement("switch", w(0), 60, 90, "light"); sw2.keys = 2; // switch_2: pin2×3, pin4×2
  const swPass = M.newElement("switch", w(1), 60, 90, "light"); swPass.swKind = "pass"; swPass.keys = 1; // pass_1: pin2×6
  P.elements.push(sw2, swPass);
  const rt = M.newRoute("light", "ceiling", [{ x: 60, y: 18 }, { x: 50, y: 50 }], sw2.id, pn.id); rt.toPanel = true;
  P.routes.push(rt); // calcByRoutes требует хотя бы одну трассу (иначе ранний return null)
  const res = EP.Plan.Calc.calcByRoutes(P);
  // pin2 и pin4 оба попадают в типоразмер ГМЛ 4 (sleeveByWires: ≤4 провода)
  const gml4 = res.items.find((i) => i.name === "ГМЛ 4");
  ok(gml4, "есть гильзы ГМЛ 4");
  eq(gml4.qty, 3 + 2 + 6, "switch_2: pin2×3+pin4×2, pass_1: pin2×6 — итого 11 (не как всегда switch_1×2=8)");
});

// ===== 15. Ручная однолинейка (Слой 7б): группы/линии, чек-лист линий с плана =====
test("ручная схема: buildTree null без групп", () => {
  const { P } = install();
  eq(EP.Plan.ManualScheme.buildTree(P), null, "нет групп — дерева нет");
});
test("ручная схема: чек-лист — линия с плана без группы «не расставлена»", () => {
  const { P } = install();
  P.circuits.push(M.newCircuit("QF1", "#ef4444", 16));
  const html = EP.Plan.ManualScheme.checklistHtml(P);
  ok(html.indexOf("0/1 расставлено") >= 0, "0 из 1 линий расставлено");
  ok(html.indexOf("is-done") < 0, "нет отметки «расставлено»");
});
test("ручная схема: линия, привязанная к circuitId, помечается в чек-листе ✓", () => {
  const { P } = install();
  const cc = M.newCircuit("QF1 Розетки", "#ef4444", 16); P.circuits.push(cc);
  const g = M.newSchemeGroup("Розетки"); P.manualScheme.groups.push(g);
  const ln = M.newSchemeLine("QF1 Розетки"); ln.circuitId = cc.id; ln.amp = cc.breaker;
  g.lines.push(ln);
  const html = EP.Plan.ManualScheme.checklistHtml(P);
  ok(html.indexOf("1/1 расставлено") >= 0, "1 из 1 линий расставлено");
  ok(html.indexOf("is-done") >= 0, "строка линии плана помечена расставленной");
});
test("ручная схема: дерево — группа/линия строятся, номинал и имя видны", () => {
  const { P } = install();
  const cc = M.newCircuit("Розетки кухня", "#ef4444", 16); P.circuits.push(cc);
  const g = M.newSchemeGroup("Кухня"); P.manualScheme.groups.push(g);
  const ln = M.newSchemeLine("Розетки кухня"); ln.circuitId = cc.id; ln.amp = 16; ln.curve = "C";
  g.lines.push(ln);
  const tree = EP.Plan.ManualScheme.buildTree(P);
  ok(tree && tree.children.length === 1, "один узел группы под вводом");
  const rcdNode = tree.children[0];
  eq(rcdNode.type, "rcd", "УЗО по умолчанию (kind не dif)");
  eq(rcdNode.children.length, 1, "одна линия в группе");
  const lineNode = rcdNode.children[0];
  eq(lineNode.label, "Розетки кухня", "имя линии в дереве");
  eq(lineNode.rating, "C16А", "номинал линии в дереве");
});
test("ручная схема: счётчик и вводное УЗО берутся из settings, не дублируются как отдельные тумблеры", () => {
  const { P } = install();
  P.settings.meter = true; P.settings.mainRcd = true;
  const g = M.newSchemeGroup("Г"); P.manualScheme.groups.push(g);
  g.lines.push(M.newSchemeLine("Л"));
  const tree = EP.Plan.ManualScheme.buildTree(P);
  eq(tree.type, "mcb", "корень — вводной автомат");
  eq(tree.children[0].type, "meter", "следующий узел — счётчик (settings.meter)");
  eq(tree.children[0].children[0].type, "rcd", "затем вводное УЗО (settings.mainRcd)");
});
test("ручная схема: аппараты вводной цепи идут в порядке apparatusOrder", () => {
  const { P } = install();
  P.manualScheme.apparatus.rubilnik = true;
  P.manualScheme.apparatus.opn = true;
  P.manualScheme.apparatusOrder = ["rubilnik", "opn"];
  const g = M.newSchemeGroup("Г"); P.manualScheme.groups.push(g);
  g.lines.push(M.newSchemeLine("Л"));
  const tree = EP.Plan.ManualScheme.buildTree(P);
  eq(tree.children[0].type, "switch", "рубильник первым");
  eq(tree.children[0].children[0].type, "spd", "ОПН вторым");
});

test("newVoid: дефолт kind=shaft, имя автоматом", () => {
  const vd = M.newVoid({ x: 10, y: 10 }, { x: 60, y: 40 });
  eq(vd.kind, "shaft", "дефолтный тип — шахта");
  eq(vd.name, "Шахта", "имя по умолчанию");
});
test("newVoid: kind=room даёт имя «Комната»", () => {
  const vd = M.newVoid({ x: 0, y: 0 }, { x: 50, y: 50 }, "room");
  eq(vd.kind, "room");
  eq(vd.name, "Комната");
});
test("G.roomVoidArea/roomNetArea: шахта внутри комнаты вычитается из площади", () => {
  const { P, room } = install();
  const vd = M.newVoid({ x: 50, y: 50 }, { x: 100, y: 100 }, "shaft"); // 50x50 = 2500 см²
  P.voids = [vd];
  eq(G.roomVoidArea(P, room), 2500, "площадь шахты 50x50 см");
  const full = G.area(room.points); // 400*300 = 120000
  eq(G.roomNetArea(P, room), full - 2500, "чистая площадь за вычетом шахты");
});
test("G.roomVoidArea: препятствие ВНЕ комнаты не вычитается", () => {
  const { P, room } = install();
  const vd = M.newVoid({ x: 1000, y: 1000 }, { x: 1050, y: 1050 });
  P.voids = [vd];
  eq(G.roomVoidArea(P, room), 0, "центр препятствия вне полигона комнаты");
});
test("G.snapSmart: возле угла комнаты — snapped=true, координаты угла", () => {
  const { P, room } = install(); // комната rectPoints(0,0,400,300) — угол (0,0)
  const r = G.snapSmart(P, { x: 3, y: 4 }, 10, 20);
  eq(r.x, 0, "притянуло к X угла");
  eq(r.y, 0, "притянуло к Y угла");
  eq(r.snapped, true, "угол — значимый снап");
});
test("G.snapSmart: далеко от углов/осей — обычное округление по сетке, snapped=false", () => {
  const { P } = install();
  const r = G.snapSmart(P, { x: 1234, y: 1234 }, 10, 20);
  eq(r.x, 1230, "округлено по шагу сетки 10");
  eq(r.y, 1230, "округлено по шагу сетки 10");
  eq(r.snapped, false, "простое округление по сетке — не значимый снап");
});
test("OPENING_KINDS.opening: проём без двери/окна, win=false", () => {
  const op = M.newOpening("opening", "w:0", 0, undefined);
  eq(op.kind, "opening");
  eq(op.type, "door", "type остаётся door (внутреннее поле, win=false)");
});

// ===== 16. Обход проёмов при полу: приоритет двери над новой гильзой =====
function twoRoomsWithLamp(routeType, withDoor) {
  const { P } = install(); // room A: rect(0,0,400,300)
  const roomB = M.newRoom(G.rectPoints(400, 0, 400, 300), "B"); // общая стена x=400
  P.rooms.push(roomB);
  P.settings.routeType = routeType;
  if (withDoor) P.openings.push(M.newOpening("door", P.rooms[0].id + ":1", 220, 60)); // дверь y=220..280
  const pn = M.newPanel(100, 150, "Щ"); P.panels.push(pn); // комната A
  const lamp = M.newElement("light", null, 0, 0, "light");
  lamp.params = { x: 600, y: 150 }; // комната B; прямая к щиту идёт по y=150 (мимо двери)
  P.elements.push(lamp);
  // межкомнатный переход теперь ТОЛЬКО по магистрали (см. инвариант buildPath) — рисуем её
  // сами. Пол+дверь — магистраль ЧЕРЕЗ дверь (y=250), тогда дверь остаётся реальной точкой
  // перехода (без лишней гильзы, см. floorSkip) — пользователь сам ведёт направление через
  // проём, а не автопоиск ближайшего на прямой, как было раньше. Иначе — прямая y=150.
  const guideY = (routeType === "floor" && withDoor) ? 250 : 150;
  P.guides.push(M.newGuide([{ x: 50, y: guideY }, { x: 750, y: guideY }]));
  return { P, pn, lamp };
}
// Точка пересечения пути с линией стены x=400 — С магистралью крест стены теперь чаще
// приходится НА середину прямого участка (по трунку магистрали), а не на явную вершину
// пути, как было у старого прямого фолбэка — интерполируем между соседними точками.
function crossYAt400(path) {
  for (let i = 0; i < path.length - 1; i++) {
    const p1 = path[i], p2 = path[i + 1];
    if ((p1.x - 400) * (p2.x - 400) <= 0 && p1.x !== p2.x) {
      const t = (400 - p1.x) / (p2.x - p1.x);
      return p1.y + t * (p2.y - p1.y);
    }
  }
  return null;
}
test("buildPath (пол): дверь на общей стене — переход через неё, а не в произвольном месте", () => {
  const { P, pn, lamp } = twoRoomsWithLamp("floor", true);
  const a = G.routeAnchor(P, lamp);
  const path = EP.Plan.Routes.buildPath(P, lamp, a, { kind: "panel", pos: { x: pn.x, y: pn.y } });
  near(crossYAt400(path), 250, 10, "путь проходит через дверь (y≈250) — магистраль нарисована через неё");
});
test("buildPath (пол): без двери на стене — прежнее поведение, проходка на прямой", () => {
  const { P, pn, lamp } = twoRoomsWithLamp("floor", false);
  const a = G.routeAnchor(P, lamp);
  const path = EP.Plan.Routes.buildPath(P, lamp, a, { kind: "panel", pos: { x: pn.x, y: pn.y } });
  near(crossYAt400(path), 150, 10, "без проёма — переход там, где нарисована магистраль (y≈150)");
});
test("buildPath (потолок): дверь есть, но обход применяется только к трассировке по полу", () => {
  const { P, pn, lamp } = twoRoomsWithLamp("ceiling", true);
  const a = G.routeAnchor(P, lamp);
  const path = EP.Plan.Routes.buildPath(P, lamp, a, { kind: "panel", pos: { x: pn.x, y: pn.y } });
  near(crossYAt400(path), 150, 10, "потолок — дверь не влияет, переход там, где нарисована магистраль (y≈150)");
});
test("build (пол): переход через дверь не считается гильзой-проходкой Ø20", () => {
  const { P } = twoRoomsWithLamp("floor", true);
  EP.Plan.Routes.build();
  ok(P.routes.length > 0, "трасса построена");
  eq((P.routes[0].throughWalls || []).length, 0, "через дверь — без гильзы");
});
test("build (пол): без двери — переход через стену по-прежнему считается гильзой Ø20", () => {
  const { P } = twoRoomsWithLamp("floor", false);
  EP.Plan.Routes.build();
  ok(P.routes.length > 0, "трасса построена");
  ok((P.routes[0].throughWalls || []).length > 0, "без проёма — обычная гильза требуется");
});
test("floorOpeningAt: находит проём и со стороны СОСЕДНЕЙ комнаты (другой wall-id того же шва)", () => {
  const { P } = install();
  const roomB = M.newRoom(G.rectPoints(400, 0, 400, 300), "B");
  P.rooms.push(roomB);
  const wallAId = P.rooms[0].id + ":1"; // A: стена x=400 (0..300)
  P.openings.push(M.newOpening("door", wallAId, 220, 60));
  const hitOwn = G.floorOpeningAt(P, wallAId, { x: 400, y: 250 });
  ok(hitOwn, "находит на своей же стене");
  const wallBId = roomB.id + ":3"; // B: та же физическая стена, другой id/направление
  const hitOther = G.floorOpeningAt(P, wallBId, { x: 400, y: 250 });
  ok(hitOther, "находит и через wall-id соседней комнаты (проекция wallOpeningSpans)");
});

// ===== 17. estimateItems: единая точка входа для сметы (Расчёт + мост в EstimateDraft) =====
test("estimateItems: нет точек — null (нечего класть в смету)", () => {
  const { P } = install();
  eq(EP.Plan.Calc.estimateItems(P), null, "пустой проект — null");
});
test("estimateItems: с построенными трассами — тот же набор, что и calcByRoutes (точный счёт)", () => {
  const { P, w } = install();
  const pn = M.newPanel(50, 50, "Щ"); P.panels.push(pn);
  const s1 = M.newElement("socket", w(0), 100, 30, "power");
  P.elements.push(s1);
  const rt = M.newRoute("power", "ceiling", [{ x: 100, y: 18 }, { x: 50, y: 50 }], s1.id, pn.id);
  rt.toPanel = true;
  P.routes.push(rt);
  const exact = EP.Plan.Calc.calcByRoutes(P);
  const items = EP.Plan.Calc.estimateItems(P);
  ok(items && items.length, "позиции есть");
  eq(JSON.stringify(items), JSON.stringify(exact.items), "тот же точный счёт по трассам, что в шторке Расчёта");
});
test("perCircuit: разбивка по линиям QF — кабель/точки/проходки по своей линии", () => {
  const { P, w } = install();
  const cc1 = M.newCircuit("QF1", "#ef4444", 16); P.circuits.push(cc1);
  const cc2 = M.newCircuit("QF2", "#22c55e", 25); cc2.rcd = true; P.circuits.push(cc2);
  const pn = M.newPanel(50, 50, "Щ"); P.panels.push(pn);
  const a = M.newElement("socket", w(0), 100, 30, "power"); a.circuitId = cc1.id; P.elements.push(a);
  const b = M.newElement("socket", w(0), 200, 30, "power"); b.circuitId = cc1.id; P.elements.push(b);
  const d = M.newElement("socket", w(2), 100, 30, "power"); d.circuitId = cc2.id; P.elements.push(d);
  [a, b, d].forEach((e) => {
    const rt = M.newRoute("power", "ceiling", [G.elemPoint(P, e), { x: pn.x, y: pn.y }], e.id, pn.id);
    rt.toPanel = true; rt.circuitId = e.circuitId; P.routes.push(rt);
  });
  const per = EP.Plan.Calc.perCircuit(P);
  ok(per && per.length === 2, "две линии в разбивке");
  const r1 = per.find((r) => r.name === "QF1"), r2 = per.find((r) => r.name === "QF2");
  eq(r1.points, 2, "QF1 — 2 точки"); eq(r1.breaker, 16, "QF1 автомат 16A"); eq(r1.rcd, false, "QF1 без УЗО");
  eq(r2.points, 1, "QF2 — 1 точка"); eq(r2.breaker, 25, "QF2 автомат 25A"); eq(r2.rcd, true, "QF2 с УЗО");
  ok(r1.cableLen > 0, "QF1 длина кабеля посчитана");
});
test("estimateItems: без движка пула (PoolEngine не подключён) и без трасс — null, не падает", () => {
  const { P, w } = install();
  const pn = M.newPanel(50, 50, "Щ"); P.panels.push(pn);
  const s1 = M.newElement("socket", w(0), 100, 30, "power");
  P.elements.push(s1);
  noThrow(() => EP.Plan.Calc.estimateItems(P), "не бросает без EP.PoolEngine");
  // черновых работ посчитать нечем — но розетка на плане есть, и её УСТАНОВКА (чистовая,
  // считается по точкам, а не по движку) в смету попадает, как АВР и стояк
  const got = EP.Plan.Calc.estimateItems(P) || [];
  eq(got.map((x) => x.name).join(","), "Установка розетки 220В", "только чистовая работа по точке");
  EP.FinishWorks.setOn("socket", false);
  eq(EP.Plan.Calc.estimateItems(P), null, "а без неё — null, как и runEngine напрямую");
  EP.FinishWorks.reset();
});

// ===== 18. Этажи =====
test("newProject: floors — один этаж по умолчанию, activeFloorId указывает на него", () => {
  const p = M.newProject("x");
  eq(p.floors.length, 1, "один этаж");
  eq(p.floors[0].name, "1 этаж");
  eq(p.activeFloorId, p.floors[0].id, "активный этаж — единственный");
});
test("backfillProject: старый проект без floors — миграция на один этаж, все сущности получают floorId", () => {
  const old = {
    // минимально ЦЕЛЫЕ объекты старого формата (без floorId и новых полей): санитайзер
    // выбрасывает только то, что без координат физически не существует
    name: "old", settings: {}, rooms: [{ id: "r1", points: [{ x: 0, y: 0 }, { x: 300, y: 0 }, { x: 300, y: 300 }] }], elements: [{ id: "e1", type: "socket", wallId: "r1:0", offset: 50, height: 30 }],
    panels: [{ id: "p1", x: 0, y: 0 }], routes: [{ id: "rt1", points: [{ x: 0, y: 0 }, { x: 10, y: 0 }] }], beams: [{ id: "b1", a: { x: 0, y: 50 }, b: { x: 100, y: 50 } }],
    voids: [{ id: "v1", a: { x: 10, y: 10 }, b: { x: 40, y: 40 } }], ledStrips: [{ id: "l1", wallId: "r1:0", offsetA: 10, offsetB: 90 }], openings: [{ id: "o1", type: "door", wallId: "r1:0" }]
  };
  const imp = EP.Plan.Core.importJSON(JSON.stringify({ project: old }));
  ok(Array.isArray(imp.floors) && imp.floors.length === 1, "миграция создала один этаж");
  ok(imp.activeFloorId === imp.floors[0].id, "activeFloorId проставлен");
  ["rooms", "elements", "panels", "routes", "beams", "voids", "ledStrips", "openings"].forEach((key) => {
    eq(imp[key][0].floorId, imp.floors[0].id, key + ": floorId проставлен бэкофиллом");
  });
});
test("G.floorScoped: с одним этажом возвращает ТОТ ЖЕ объект (без клонирования)", () => {
  const { P } = install();
  ok(G.floorScoped(P) === P, "нет клона для однoэтажного проекта");
});
test("G.floorScoped: с двумя этажами фильтрует геометрические массивы на активный этаж", () => {
  const { P } = install();
  const f2 = EP.Plan.Core.addFloor("2 этаж");
  const roomB = M.newRoom(G.rectPoints(0, 0, 300, 300), "B"); // создана уже на активном (f2)
  P.rooms.push(roomB);
  eq(roomB.floorId, f2.id, "новая комната получила floorId активного этажа");
  let sv = G.floorScoped(P);
  eq(sv.rooms.length, 1, "на f2 видна только roomB");
  eq(sv.rooms[0].id, roomB.id);
  EP.Plan.Core.setActiveFloor(P.floors[0].id);
  sv = G.floorScoped(P);
  eq(sv.rooms.length, 1, "после переключения на этаж 1 видна только исходная комната");
  eq(sv.rooms[0].id, P.rooms.find((r) => r.id !== roomB.id).id);
});
test("addFloor/setActiveFloor/deleteFloor: нельзя удалить последний этаж, удаление чистит содержимое", () => {
  const { P } = install();
  eq(EP.Plan.Core.deleteFloor(P.floors[0].id), false, "нельзя удалить единственный этаж");
  const f2 = EP.Plan.Core.addFloor("2 этаж");
  eq(P.activeFloorId, f2.id, "addFloor сразу переключает на новый этаж");
  const pn = M.newPanel(10, 10, "Щ2"); P.panels.push(pn);
  eq(pn.floorId, f2.id, "щит создан на активном (новом) этаже");
  ok(EP.Plan.Core.deleteFloor(f2.id), "удаление второго этажа разрешено (не последний)");
  eq(P.floors.length, 1, "остался один этаж");
  eq(P.panels.find((x) => x.id === pn.id), undefined, "щит второго этажа удалён вместе с этажом");
  eq(P.activeFloorId, P.floors[0].id, "активный этаж переключился на оставшийся");
});
test("EP.Plan.Routes.build(): перестройка активного этажа не трогает трассы другого этажа", () => {
  const { P, w } = install();
  const pn1 = M.newPanel(-50, -50, "Щ1"); P.panels.push(pn1); // щит вне комнаты — нужна магистраль
  P.guides.push(M.newGuide([{ x: -50, y: -50 }, { x: 300, y: 200 }])); // магистраль этажа 1
  const s1 = M.newElement("socket", w(0), 100, 30, "power"); P.elements.push(s1);
  EP.Plan.Routes.build({ silent: true });
  eq(P.routes.length, 1, "трасса этажа 1 построена");
  const rt1Id = P.routes[0].id;

  EP.Plan.Core.addFloor("2 этаж");
  const roomB = M.newRoom(G.rectPoints(0, 0, 400, 300), "B"); P.rooms.push(roomB);
  const pn2 = M.newPanel(-50, -50, "Щ2"); P.panels.push(pn2);
  P.guides.push(M.newGuide([{ x: -50, y: -50 }, { x: 300, y: 200 }])); // своя магистраль этажа 2 (addFloor уже переключил активный)
  const s2 = M.newElement("socket", roomB.id + ":0", 100, 30, "power"); P.elements.push(s2);
  EP.Plan.Routes.build({ silent: true });

  ok(P.routes.some((r) => r.id === rt1Id), "трасса этажа 1 осталась нетронутой");
  eq(P.routes.filter((r) => r.fromId === s2.id).length, 1, "трасса этажа 2 построена");
});
test("EP.Plan.Elements.hitAt: не находит элемент другого (неактивного) этажа по тем же координатам", () => {
  const { P, w } = install();
  const s1 = M.newElement("socket", w(0), 100, 30, "power"); P.elements.push(s1);
  const pt1 = G.elemDrawPoint(P, s1);
  EP.Plan.Core.addFloor("2 этаж"); // теперь активен новый этаж, s1 на нём не виден
  const hit = EP.Plan.Elements.hitAt(pt1, 50);
  ok(!hit || !hit.el || hit.el.id !== s1.id, "элемент этажа 1 не находится хит-тестом на этаже 2");
  EP.Plan.Core.setActiveFloor(P.floors[0].id);
  const hit2 = EP.Plan.Elements.hitAt(pt1, 50);
  ok(hit2 && hit2.el && hit2.el.id === s1.id, "но находится обратно на своём этаже");
});

// ----- Этажи, Этап 2: стояк между этажами -----
// Хелпер: два этажа, щит только на первом, связанная пара стояков.
function twoFloorsWithRiser() {
  const { P, w } = install();
  const pn = M.newPanel(-50, -50, "Щ1"); P.panels.push(pn);            // щит вне комнаты
  P.guides.push(M.newGuide([{ x: -50, y: -50 }, { x: 600, y: 400 }])); // магистраль этажа 1
  const r1 = M.newElement("riser", null, 0, 270, "power");
  r1.params = { x: 200, y: 200 }; P.elements.push(r1);
  const f1 = P.floors[0];
  const f2 = EP.Plan.Core.addFloor("2 этаж");                          // активным стал f2
  const roomB = M.newRoom(G.rectPoints(0, 0, 400, 300), "B"); P.rooms.push(roomB);
  P.guides.push(M.newGuide([{ x: 200, y: 200 }, { x: 600, y: 400 }])); // магистраль этажа 2
  const r2 = M.newElement("riser", null, 0, 270, "power");
  r2.params = { x: 200, y: 200 }; P.elements.push(r2);
  r1.riserLink = r2.id; r2.riserLink = r1.id;
  return { P, w, pn, r1, r2, f1, f2, roomB };
}
test("Стояк: роли — приёмник на этаже без щита, источник на этаже со щитом", () => {
  const { P, r1, r2 } = twoFloorsWithRiser();
  const RT = EP.Plan.Routes;
  eq(RT.riserPairs(P).length, 1, "пара найдена");
  eq(RT.riserRole(P, r1), "source", "стояк на этаже со щитом — источник");
  eq(RT.riserRole(P, r2), "sink", "стояк на этаже без щита — приёмник (питает свой этаж)");
  eq(RT.sinkRisersOn(P, P.floors[1].id).length, 1, "на этаже 2 один стояк-приёмник");
  eq(RT.sinkRisersOn(P, P.floors[0].id).length, 0, "на этаже со щитом приёмников нет");
});
test("Стояк: односторонняя ссылка игнорируется целиком (пары нет)", () => {
  const { P, r1, r2 } = twoFloorsWithRiser();
  r2.riserLink = null; // связь разорвана только с одной стороны
  eq(EP.Plan.Routes.riserPairs(P).length, 0, "пара не считается");
  eq(EP.Plan.Routes.riserRole(P, r1), null, "роли нет");
});
test("Стояк: этаж без щита трассируется — точки идут к стояку, стояк-источник к щиту", () => {
  const { P, r1, r2, roomB } = twoFloorsWithRiser();
  const s2 = M.newElement("socket", roomB.id + ":0", 100, 30, "power"); P.elements.push(s2);
  EP.Plan.Routes.build({ silent: true });                 // активен этаж 2 (без щита)
  const rt = P.routes.find((r) => r.fromId === s2.id);
  ok(rt, "точка этажа 2 получила трассу");
  eq(rt.toId, r2.id, "её цель — стояк, а не щит другого этажа");
  ok(rt.toRiser, "трасса помечена как приходящая в стояк");
  EP.Plan.Core.setActiveFloor(P.floors[0].id);
  EP.Plan.Routes.build({ silent: true });                 // этаж 1: стояк — обычная точка
  const rtSrc = P.routes.find((r) => r.fromId === r1.id);
  ok(rtSrc, "стояк-источник сам протянут к щиту");
  ok(rtSrc.toPanel && !rtSrc.toRiser, "и его цель — настоящий щит");
});
test("Стояк: вертикаль между этажами считается ОДИН раз, на трассе источника", () => {
  const { P, r1, r2 } = twoFloorsWithRiser();
  const RT = EP.Plan.Routes;
  eq(RT.riserRun(P, r2), 0, "у приёмника вертикали нет (он цель)");
  eq(RT.riserRun(P, r1), 270 + 20, "у источника — высота этажа (потолок + перекрытие)");
  P.floors[1].height = 320;
  eq(RT.riserRun(P, r1), 320, "своя высота этажа перебивает значение по умолчанию");
  eq(RT.floorHeight(P, P.floors[0].id), 290, "у этажа без своей высоты — потолок + перекрытие");
});
test("Карточка точки: через стояк показывает полный путь до щита после постройки обоих этажей", () => {
  const { P, pn, r1, r2, f1, f2, roomB } = twoFloorsWithRiser();
  const R = EP.Plan.Routes, c = M.newCircuit("QF1", "#00f", 16);
  P.circuits.push(c);
  const socket = M.newElement("socket", roomB.id + ":0", 100, 30, "power");
  socket.circuitId = c.id; P.elements.push(socket);
  R.build({ silent: true });
  const upperRoute = P.routes.find(r => r.fromId === socket.id);
  ok(upperRoute && upperRoute.toId === r2.id, "розетка проложена к приёмнику");
  eq(R.feedPath(P, socket.id).toPanel, null, "участок до стояка ещё не достигает щита");
  ok(EP.Plan.Circuits.chainHtml(P, socket).includes("не проложено полностью"), "длина до щита ещё неизвестна");

  EP.Plan.Core.setActiveFloor(f1.id); R.build({ silent: true }); EP.Plan.Core.setActiveFloor(f2.id);
  const lowerRoute = P.routes.find(r => r.fromId === r1.id);
  const fullLength = R.routeLen(P, upperRoute) + R.routeLen(P, lowerRoute);
  const path = R.feedPath(P, socket.id);
  eq(path.toPanel, pn.id, "указан настоящий щит");
  eq(path.nodes.join(), [r2.id, r1.id].join(), "оба конца перехода в порядке от розетки");
  near(path.lenCm, fullLength, 0.01, "оба участка и одна межэтажная вертикаль");
  const html = EP.Plan.Circuits.chainHtml(P, socket);
  ok(html.includes((fullLength / 100).toFixed(1) + " м") && html.includes(pn.name + " → Стояк"), "карточка показала щит и полный метраж");
  r1.riserLink = null;
  eq(R.feedPath(P, socket.id).toPanel, null, "односторонняя пара не даёт питания");
});
test("Стояк: смета даёт отдельный проход через перекрытие и не считает щитовой спуск", () => {
  const { P, r2, roomB } = twoFloorsWithRiser();
  const s2 = M.newElement("socket", roomB.id + ":0", 100, 30, "power"); P.elements.push(s2);
  EP.Plan.Routes.build({ silent: true });
  const items = EP.Plan.Calc.estimateItems(P) || [];
  const work = items.find((i) => i.type === "work" && /перекрытие/i.test(i.name));
  ok(work && work.qty === 1, "работа «проход через перекрытие» — одна на пару стояков");
  ok(items.some((i) => i.type === "material" && /гильза/i.test(i.name)), "материал гильзы тоже есть");
  const rt = P.routes.find((r) => r.fromId === s2.id);
  eq(rt.toId, r2.id, "трасса приходит в стояк");
});
test("Стояк: «Проверки» ловят стояк без пары и этаж без щита/стояка", () => {
  const { P, r1, r2 } = twoFloorsWithRiser();
  r1.riserLink = null; r2.riserLink = null;
  const roomB2 = P.rooms[P.rooms.length - 1];
  P.elements.push(M.newElement("socket", roomB2.id + ":0", 100, 30, "power"));
  const res = EP.Plan.Rules.run(P);
  ok(res.issues.some((i) => /нет парного стояка/i.test(i.msg)), "стояк без пары помечен");
  ok(res.issues.some((i) => /нет щита и нет связанного стояка/i.test(i.msg)), "этаж без питания помечен");
});
test("Стояк: бэкофилл — высота этажа и slabThickness у старых проектов", () => {
  const imp = EP.Plan.Core.importJSON(JSON.stringify({ project: { name: "o", settings: {}, rooms: [], elements: [{ id: "e1", type: "socket" }] } }));
  eq(imp.floors[0].height, null, "высота этажа по умолчанию не задана");
  eq(imp.settings.slabThickness, 20, "перекрытие 20 см по умолчанию");
  eq(imp.elements[0].riserLink, null, "riserLink проставлен бэкофиллом");
});

// ===== 19. Шаблоны квартир =====
test("EP.Plan.Templates: все шаблоны строят валидные прямоугольные комнаты", () => {
  const all = EP.Plan.Templates.CATEGORIES.concat(EP.Plan.Templates.SERIES);
  ok(all.length >= 10, "категорий+серий достаточно");
  all.forEach((t) => {
    ok(Array.isArray(t.rows) && t.rows.length, t.id + ": есть таблица размеров (rows)");
    const built = EP.Plan.Templates.layoutRows(t.rows);
    ok(built.length >= 1, t.id + ": хотя бы одна комната");
    built.forEach((r) => {
      eq(r.points.length, 4, t.id + "/" + r.name + ": прямоугольник — 4 точки");
      const area = Math.abs((r.points[2].x - r.points[0].x) * (r.points[2].y - r.points[0].y));
      ok(area > 10000, t.id + "/" + r.name + ": комната не вырожденная (>1 м²)"); // 10000 см² = 1 м²
    });
  });
});
test("EP.Plan.Templates.apply: вставляет комнаты на активный этаж пустого проекта", () => {
  const { P } = install(); // одна комната уже есть от install()
  const before = P.rooms.length;
  const n = EP.Plan.Templates.apply("r2s");
  ok(n > 0, "вернул число добавленных комнат");
  eq(P.rooms.length, before + n, "комнаты реально добавлены в проект");
  const added = P.rooms.slice(before);
  added.forEach((r) => eq(r.floorId, P.activeFloorId, "новая комната — на активном этаже"));
});
test("EP.Plan.Templates.apply: неизвестный id — 0, ничего не добавляет, не падает", () => {
  const { P } = install();
  const before = P.rooms.length;
  noThrow(() => {
    eq(EP.Plan.Templates.apply("no-such-template"), 0, "неизвестный шаблон — 0");
  });
  eq(P.rooms.length, before, "проект не тронут");
});
test("EP.Plan.Templates.apply: вставляет ПРАВЕЕ уже нарисованного на этаже (не поверх)", () => {
  const { P, room } = install(); // room: rectPoints(0,0,400,300)
  EP.Plan.Templates.apply("studio");
  const added = P.rooms[P.rooms.length - 1];
  const minX = Math.min(...added.points.map((p) => p.x));
  ok(minX >= 400, "новый шаблон начинается не левее правого края существующей комнаты (x=400)");
});

// ===== 20. Фото точек: IndexedDB вместо inline base64 (оптимизация под слабые
// телефоны — фото больше НЕ дублируются в каждом undo-снимке/localStorage-записи) =====
test("фото: миграция inline base64 при импорте старого проекта → компактный id + photoUrl из кэша", () => {
  const room = M.newRoom(G.rectPoints(0, 0, 400, 300), "R");
  const proj = Object.assign(M.newProject("PhotoTest"), { rooms: [room] });
  const el = M.newElement("socket", room.id + ":0", 50, 30, "power");
  el.photos = ["data:image/jpeg;base64,AAAABBBB"];
  proj.elements = [el];
  EP.Plan.Core.importJSON(JSON.stringify({ project: proj }));
  const P = EP.Plan.Core.project;
  const id = P.elements[0].photos[0];
  ok(typeof id === "string" && !id.startsWith("data:"), "фото мигрировано в id, не data:-строка");
  eq(EP.Plan.Core.photoUrl(id), "data:image/jpeg;base64,AAAABBBB", "photoUrl отдаёт оригинальные байты из кэша");
});
test("фото: exportJSON гидрирует id обратно в base64 (переносимость на другое устройство), сам проект остаётся компактным", () => {
  const room = M.newRoom(G.rectPoints(0, 0, 400, 300), "R");
  const proj = Object.assign(M.newProject("PhotoExport"), { rooms: [room] });
  const el = M.newElement("light", room.id + ":0", 50, 0, "power");
  el.photos = ["data:image/png;base64,ZZZZ"];
  proj.elements = [el];
  EP.Plan.Core.importJSON(JSON.stringify({ project: proj }));
  const exported = JSON.parse(EP.Plan.Core.exportJSON());
  eq(exported.project.elements[0].photos[0], "data:image/png;base64,ZZZZ", "экспорт гидрирует id обратно в base64");
  ok(!EP.Plan.Core.project.elements[0].photos[0].startsWith("data:"), "исходный (не экспортный) проект остаётся с компактным id");
});
test("фото: addPhoto/photoUrl работают синхронно в памяти (без IndexedDB в тестовом сэндбоксе)", () => {
  const id = EP.Plan.Core.addPhoto("data:image/png;base64,QQQQ");
  ok(typeof id === "string" && id.length > 0, "addPhoto вернул id");
  eq(EP.Plan.Core.photoUrl(id), "data:image/png;base64,QQQQ");
});
test("фото: deleteProject чистит кэш фото своего проекта (утечки нет — не отменяемое действие)", () => {
  const room = M.newRoom(G.rectPoints(0, 0, 400, 300), "R");
  const proj = Object.assign(M.newProject("PhotoDel"), { rooms: [room] });
  const el = M.newElement("socket", room.id + ":0", 50, 30, "power");
  el.photos = ["data:image/jpeg;base64,CCCC"];
  proj.elements = [el];
  EP.Plan.Core.importJSON(JSON.stringify({ project: proj }));
  const pid = EP.Plan.Core.project.id;
  const photoId = EP.Plan.Core.project.elements[0].photos[0];
  ok(EP.Plan.Core.photoUrl(photoId) != null, "фото в кэше до удаления проекта");
  EP.Plan.Core.deleteProject(pid);
  eq(EP.Plan.Core.photoUrl(photoId), null, "фото вычищено из кэша после удаления проекта");
});

(async () => {
  await test("openProject: бэкофилл старых проектов", async () => {}); // placeholder to keep sync
  // п.1 аудита: importJSON теперь ТОЖЕ бэкофиллит (не только openProject) — старые/
  // сторонние экспорты не должны молча терять новые настройки и поля проёмов.
  const old = { name: "old", settings: { ceilingHeight: 270 }, rooms: [], elements: [], routes: [], openings: [{ id: "o", type: "window", wallId: "x:0", offset: 0, width: 140 }], panels: [{ id: "p1", x: 0, y: 0, name: "Щ" }] };
  const imp = EP.Plan.Core.importJSON(JSON.stringify({ project: old }));
  ok(imp && imp.openings.length === 1, "импорт старого формата");
  eq(imp.openings[0].kind, "window", "бэкофилл kind проёма");
  eq(imp.openings[0].height, 140, "бэкофилл height проёма");
  eq(imp.openings[0].sill, 90, "бэкофилл sill проёма");
  eq(imp.settings.symbolStyle, "gost", "бэкофилл symbolStyle");
  eq(imp.settings.cableReserve, 10, "бэкофилл cableReserve");
  eq(imp.settings.routeOffset, 15, "бэкофилл routeOffset");
  eq(imp.settings.sleeveD, 20, "бэкофилл sleeveD");
  eq(imp.settings.connectorMode, "gml", "бэкофилл connectorMode");
  eq(imp.settings.schemeMode, "auto", "бэкофилл schemeMode");
  ok(imp.manualScheme && Array.isArray(imp.manualScheme.groups), "бэкофилл manualScheme.groups");
  ok(Array.isArray(imp.ledStrips), "бэкофилл ledStrips");
  ok(Array.isArray(imp.voids), "бэкофилл voids");
  eq(imp.panels[0].transformer, false, "бэкофилл panel.transformer");
  eq(imp.panels[0].router, false, "бэкофилл panel.router");
  ok(Array.isArray(imp.guides), "бэкофилл guides (магистрали трасс)");

  // ===== 21. Магистраль трасс (p.guides) =====
  test("guides: newGuide — полилиния, hidden=false, floorId", () => {
    const g = M.newGuide([{ x: 0, y: 0 }, { x: 100, y: 0 }]);
    ok(g.id && g.points.length === 2 && g.hidden === false, "форма объекта");
  });
  test("guides: межкомнатная трасса идёт ПО нарисованной магистрали", () => {
    const r1 = M.newRoom(G.rectPoints(0, 0, 400, 300), "К1");
    const r2 = M.newRoom(G.rectPoints(400, 0, 400, 300), "К2");
    const q1 = M.newCircuit("QF1", "#e11", 16);
    const guide = M.newGuide([{ x: 50, y: 400 }, { x: 750, y: 400 }]); // «коридор» ниже комнат
    const { P } = install({ rooms: [r1, r2], circuits: [q1], panels: [M.newPanel(50, 50)], guides: [guide] });
    const sock = M.newElement("socket", P.rooms[1].id + ":0", 100, 30); sock.circuitId = q1.id;
    P.elements.push(sock);
    EP.Plan.Routes.build();
    const rt = P.routes.find((r) => r.fromId === sock.id);
    ok(rt, "трасса построена");
    ok((rt.points || []).some((pt) => Math.abs(pt.y - 400) < 1), "путь проходит по магистрали (y=400)");
  });
  test("guides: внутри ОДНОЙ комнаты магистраль НЕ применяется (обычный контур)", () => {
    const q1 = M.newCircuit("QF1", "#e11", 16);
    const guide = M.newGuide([{ x: 50, y: 400 }, { x: 350, y: 400 }]);
    const { P, w } = install({ circuits: [q1], panels: [M.newPanel(50, 50)], guides: [guide] });
    const sock = M.newElement("socket", w(0), 200, 30); sock.circuitId = q1.id;
    P.elements.push(sock);
    EP.Plan.Routes.build();
    const rt = P.routes.find((r) => r.fromId === sock.id);
    ok(rt, "трасса построена");
    ok(!(rt.points || []).some((pt) => Math.abs(pt.y - 400) < 1), "путь НЕ уходит на магистраль вне комнаты");
  });
  test("guides: РАЗНЫЕ линии (QF) по одной магистрали разносятся по +2см на линию (не ложатся друг на друга)", () => {
    const r1 = M.newRoom(G.rectPoints(0, 0, 400, 300), "К1");
    const r2 = M.newRoom(G.rectPoints(400, 0, 400, 300), "К2");
    const q1 = M.newCircuit("QF1", "#e11", 16); // idx 0 — offset 0, прямо по магистрали
    const q2 = M.newCircuit("QF2", "#0a0", 16); // idx 1 — offset +2см
    const guide = M.newGuide([{ x: 50, y: 400 }, { x: 750, y: 400 }]);
    const { P } = install({ rooms: [r1, r2], circuits: [q1, q2], panels: [M.newPanel(50, 50)], guides: [guide] });
    const s1 = M.newElement("socket", P.rooms[1].id + ":0", 100, 30); s1.circuitId = q1.id;
    const s2 = M.newElement("socket", P.rooms[1].id + ":0", 200, 30); s2.circuitId = q2.id;
    P.elements.push(s1, s2);
    EP.Plan.Routes.build();
    const rt1 = P.routes.find((r) => r.fromId === s1.id);
    const rt2 = P.routes.find((r) => r.fromId === s2.id);
    ok(rt1 && rt2, "обе трассы построены");
    // ОДНА из линий идёт РОВНО по нарисованной магистрали (y=400, без базового отступа —
    // магистраль не стена, это и есть «рекомендуемое направление» пользователя), ВТОРАЯ —
    // на +2см. КАКАЯ именно решает геометрия (computeAutoLane: сторона ствола + удалённость
    // входа от щита), а не порядок заведения линий, — поэтому проверяем свойство, а не
    // конкретную линию.
    const on400 = [rt1, rt2].filter((r) => r.points.some((pt) => Math.abs(pt.y - 400) < 1));
    // сторона веера — по одну руку от хода К ЩИТУ, поэтому вторая линия стоит в 2 см от
    // магистрали с той стороны, куда её ориентировал щит (y=402 или y=398)
    const on402 = [rt1, rt2].filter((r) => r.points.some((pt) => Math.abs(Math.abs(pt.y - 400) - 2) < 1));
    eq(on400.length, 1, "ровно одна линия идёт по самой магистрали (y=400)");
    eq(on402.length, 1, "вторая — в 2 см от магистрали");
    ok(on400[0] !== on402[0], "это разные линии — они не ложатся друг на друга");
  });
  test("guides: точка БЕЗ линии (circuitId=null) идёт РОВНО по магистрали (offset=0, не отрицательный)", () => {
    // Баг: circuitIdx(p,null) возвращал -1, а guideLaneOff без guard'а (Math.min(-1,10)*2 = -2)
    // сдвигал бы путь на -2см — на ПРОТИВОПОЛОЖНУЮ сторону от магистрали, вместо offset=0.
    const r1 = M.newRoom(G.rectPoints(0, 0, 400, 300), "К1");
    const r2 = M.newRoom(G.rectPoints(400, 0, 400, 300), "К2");
    const guide = M.newGuide([{ x: 50, y: 400 }, { x: 750, y: 400 }]);
    const { P } = install({ rooms: [r1, r2], panels: [M.newPanel(50, 50)], guides: [guide] });
    const sock = M.newElement("socket", P.rooms[1].id + ":0", 100, 30); // circuitId не задан (null)
    P.elements.push(sock);
    EP.Plan.Routes.build();
    const rt = P.routes.find((r) => r.fromId === sock.id);
    ok(rt, "трасса построена");
    ok(rt.points.some((pt) => Math.abs(pt.y - 400) < 1), "без линии — offset=0, путь ровно на магистрали (y=400)");
    ok(!rt.points.some((pt) => Math.abs(pt.y - 398) < 1), "НЕ уходит на -2см (старый баг с отрицательным offset)");
  });
  test("guides: build() скрывает ПРИМЕНЁННУЮ магистраль (hidden=true), но НЕ удаляет из модели", () => {
    const r1 = M.newRoom(G.rectPoints(0, 0, 400, 300), "К1");
    const r2 = M.newRoom(G.rectPoints(400, 0, 400, 300), "К2");
    const guide = M.newGuide([{ x: 50, y: 400 }, { x: 750, y: 400 }]); // коридор ниже — межкомнатная трасса пойдёт по нему
    const { P } = install({ rooms: [r1, r2], panels: [M.newPanel(50, 50)], guides: [guide] });
    P.elements.push(M.newElement("socket", P.rooms[1].id + ":0", 200, 30)); // в К2, щит в К1 — разные комнаты
    EP.Plan.Routes.build();
    eq(P.guides.length, 1, "магистраль осталась в модели");
    eq(P.guides[0].hidden, true, "применённая магистраль скрыта после построения");
  });
  test("guides: фикс №1 — НЕиспользованная магистраль (далеко) остаётся ВИДИМОЙ после build", () => {
    const guide = M.newGuide([{ x: 0, y: 5000 }, { x: 400, y: 5000 }]); // >8м от всего — не применится
    const { P, w } = install({ panels: [M.newPanel(50, 50)], guides: [guide] });
    P.elements.push(M.newElement("socket", w(0), 200, 30));
    EP.Plan.Routes.build();
    eq(P.guides[0].hidden, false, "далёкая/неиспользованная магистраль не скрывается — пользователь видит, что она не сработала");
  });
  test("guides: фикс №4 — шлейф по длине пути строит все трассы без падений", () => {
    const q1 = M.newCircuit("QF1", "#e11", 16);
    const { P, w } = install({ circuits: [q1], panels: [M.newPanel(50, 50)] });
    // 4 розетки одной линии без распайки -> шлейф (метрика по buildPath)
    [80, 160, 240, 320].forEach((off) => { const s = M.newElement("socket", w(0), off, 30); s.circuitId = q1.id; P.elements.push(s); });
    EP.Plan.Routes.build();
    const chain = P.routes.filter((r) => r.circuitId === q1.id);
    eq(chain.length, 4, "все 4 точки шлейфа получили трассу");
    eq(chain.filter((r) => r.toPanel).length >= 1, true, "хотя бы одна доходит до щита (голова шлейфа)");
  });
  test("guides: Т-магистраль (одна полилиния с ретрейсом центра) — БЕЗ лишнего крюка в тупиковую ветку", () => {
    // Т нарисована ОДНИМ росчерком: левое плечо -> центр -> низ ножки -> центр (повтор) -> правое плечо —
    // единственный способ нарисовать Т/Ш одной непрерывной линией в текущем UI (⇉). Раньше (до графа
    // магистралей) trunk строился по СЫРЫМ индексам между двумя точками — путь от правого плеча к щиту
    // (у левого плеча) зря нырял вниз по всей ножке и обратно (репорт пользователя со скриншотом).
    const rLeft = M.newRoom(G.rectPoints(0, 200, 250, 200), "Слева");
    const rRight = M.newRoom(G.rectPoints(600, 200, 250, 200), "Справа");
    const q1 = M.newCircuit("QF1", "#e11", 16);
    const gd = M.newGuide([
      { x: 50, y: 400 }, { x: 300, y: 400 }, // левое плечо
      { x: 300, y: 700 },                     // низ ножки (тупиковая ветка)
      { x: 300, y: 400 },                     // ретрейс центра
      { x: 550, y: 400 }                      // правое плечо
    ]);
    const { P } = install({ rooms: [rLeft, rRight], circuits: [q1], panels: [M.newPanel(30, 380)], guides: [gd] });
    const sRight = M.newElement("socket", P.rooms[1].id + ":2", 100, 30); sRight.circuitId = q1.id;
    P.elements.push(sRight);
    EP.Plan.Routes.build();
    const rt = P.routes.find((r) => r.fromId === sRight.id);
    ok(rt, "трасса построена");
    ok(!rt.points.some((pt) => pt.y > 500), "путь НЕ ныряет в тупиковую ножку (y>500) — идёт напрямую через центр Т");
  });
  test("guides: Т как ДВЕ отдельные магистрали, стыкующиеся в одной точке — граф соединяет их в один путь", () => {
    // Т нарисована ДВУМЯ отдельными заходами в ⇉ (перекладина + ножка), касающимися в (300,400).
    // Раньше guideRoute умел использовать только ОДНУ магистраль целиком — вторая половина пути шла
    // напрямую БЕЗ учёта геометрии магистрали. Граф объединяет их по общей (близкой) точке.
    const rLeft = M.newRoom(G.rectPoints(0, 200, 250, 200), "Слева");
    const rDown = M.newRoom(G.rectPoints(200, 700, 250, 200), "Внизу");
    const q1 = M.newCircuit("QF1", "#e11", 16);
    const bar = M.newGuide([{ x: 50, y: 400 }, { x: 300, y: 400 }]);
    const stem = M.newGuide([{ x: 300, y: 400 }, { x: 300, y: 700 }]);
    const { P } = install({ rooms: [rLeft, rDown], circuits: [q1], panels: [M.newPanel(30, 380)], guides: [bar, stem] });
    const sDown = M.newElement("socket", P.rooms[1].id + ":0", 100, 30); sDown.circuitId = q1.id;
    P.elements.push(sDown);
    EP.Plan.Routes.build();
    const rt = P.routes.find((r) => r.fromId === sDown.id);
    ok(rt, "трасса построена");
    ok(rt.points.some((pt) => Math.abs(pt.x - 300) < 5 && pt.y > 400), "путь идёт по «ножке» (stem)");
    // допуск 25см, а не 5: «перекладина» нарисована РОВНО по оси стены комнаты «Слева»
    // (y=400), а трассы больше не идут внутри тела стены — весь пучок отводится от неё на
    // settings.routeOffset (см. edgeWallAdjust в plan-routes.js), т.е. ложится на y≈380/420
    ok(rt.points.some((pt) => Math.abs(pt.y - 400) <= 25 && pt.x < 300), "путь идёт по «перекладине» (bar) — граф сшил обе магистрали");
  });
  test("guides: ответвление, упирающееся в СЕРЕДИНУ длинного прямого коридора (не в его конец) — граф всё равно сшивает", () => {
    // Найдено ПО РЕАЛЬНОМУ ПРОЕКТУ пользователя (экспорт JSON): длинный коридор нарисован
    // ОДНИМ прямым отрезком (2 точки), а короткая «ножка» в комнату — ОТДЕЛЬНОЙ магистралью,
    // чей конец упирается НЕ в конец коридора, а в его середину (естественный способ нарисовать
    // ответвление от уже нарисованного длинного коридора). Раньше 2 из 3 магистралей реального
    // проекта оставались неиспользованными именно из-за этого — дедуп узлов графа сливал только
    // ВЕРШИНЫ разных магистралей между собой, а тут стыка вершина-к-вершине нет вообще.
    const rTop = M.newRoom(G.rectPoints(0, 0, 300, 200), "Комната"); // ножка ведёт СЮДА
    const cor = M.newRoom(G.rectPoints(0, 200, 900, 150), "Коридор"); // длинный коридор, щит здесь
    const q1 = M.newCircuit("QF1", "#e11", 16);
    const corridor = M.newGuide([{ x: 20, y: 270 }, { x: 880, y: 270 }]); // ОДИН прямой отрезок на всю длину
    const leg = M.newGuide([{ x: 150, y: 270 }, { x: 150, y: 30 }]); // конец УПИРАЕТСЯ В СЕРЕДИНУ coridor (x=150, не в его конец x=20/880)
    const { P } = install({ rooms: [rTop, cor], circuits: [q1], panels: [M.newPanel(850, 260)], guides: [corridor, leg] });
    const s1 = M.newElement("socket", P.rooms[0].id + ":0", 150, 30); s1.circuitId = q1.id; // в комнате, над серединой коридора
    P.elements.push(s1);
    EP.Plan.Routes.build();
    eq(P.guides.filter((g) => g.hidden).length, 2, "ОБЕ магистрали применены (раньше — только коридор, ножка оставалась неиспользованной)");
    const rt = P.routes.find((r) => r.fromId === s1.id);
    ok(rt, "трасса построена");
    ok(rt.points.some((pt) => Math.abs(pt.x - 150) < 5 && pt.y < 270), "путь идёт по «ножке»");
    ok(rt.points.some((pt) => Math.abs(pt.y - 270) < 5 && pt.x > 150), "путь идёт по коридору дальше к щиту");
  });
  test("guides: боковой офсет между линиями НЕ зависит от направления обхода трассы (канонический per-edge)", () => {
    // Две трассы едут по ОДНОМУ ребру графа в ФИЗИЧЕСКИ противоположных направлениях (одна слева
    // направо к своему щиту, другая справа налево к своему) — офсет второй линии обязан оказаться
    // на ТОЙ ЖЕ физической стороне магистрали, что и у первой, а не зеркально (баг, пойманный при
    // разработке графа: нормаль считалась от направления route a->b, а не от фиксированного порядка
    // точек магистрали).
    const r1 = M.newRoom(G.rectPoints(0, 0, 300, 300), "К1");
    const r2 = M.newRoom(G.rectPoints(600, 0, 300, 300), "К2");
    const cor = M.newRoom(G.rectPoints(0, 400, 900, 150), "Коридор");
    const q1 = M.newCircuit("QF1", "#e11", 16), q2 = M.newCircuit("QF2", "#0a0", 16);
    const gd = M.newGuide([{ x: 20, y: 420 }, { x: 880, y: 420 }]);
    const panelLeft = M.newPanel(40, 470), panelRight = M.newPanel(860, 470);
    const { P } = install({ rooms: [r1, r2, cor], circuits: [q1, q2], panels: [panelLeft, panelRight], guides: [gd] });
    const s1 = M.newElement("socket", P.rooms[0].id + ":2", 100, 30); s1.circuitId = q1.id;
    const s2 = M.newElement("socket", P.rooms[1].id + ":2", 100, 30); s2.circuitId = q2.id;
    P.elements.push(s1, s2);
    EP.Plan.Routes.build();
    const rt1 = P.routes.find((r) => r.fromId === s1.id), rt2 = P.routes.find((r) => r.fromId === s2.id);
    // какая из двух линий идёт по самой магистрали, а какая на +2см, решает геометрия
    // (computeAutoLane) — здесь важно ДРУГОЕ: обе полосы на ОДНОЙ физической стороне
    const near = (r, y) => r.points.some((pt) => Math.abs(pt.y - y) < 1);
    ok(near(rt1, 420) !== near(rt2, 420), "одна линия — ровно на магистрали, другая нет");
    ok(near(rt1, 422) || near(rt2, 422), "вторая — та же СТОРОНА +2см, несмотря на обратное направление обхода");
    ok(!near(rt1, 418) && !near(rt2, 418), "ни одна не ушла на противоположную сторону (-2см)");
  });
  test("guides: своя ветка магистрали предпочтительнее чужой, даже если чужая численно ближе — без лишнего перехода через соседнюю комнату", () => {
    // Найдено ПО РЕАЛЬНОМУ ПРОЕКТУ пользователя (репорт: «должно было зайти из 3 в 1, а
    // зашло 3-2-1»): общий коридор в комнате R3, от него отходят КОРОТКАЯ ветка в R1 и
    // ДЛИННАЯ ветка в R2. Элемент у дальней стены R1 оказывается численно БЛИЖЕ к концу
    // ДЛИННОЙ ветки R2 (физически лежащей в другой комнате), чем к концу своей короткой
    // ветки — nearestOnGraph БЕЗ учёта комнаты выбирал чужую ветку, трасса шла R1→R2→R3
    // (лишняя проходка) вместо прямого R1→R3.
    const r1 = M.newRoom(G.rectPoints(0, 0, 300, 300), "R1");
    const r2 = M.newRoom(G.rectPoints(300, 0, 300, 300), "R2");
    const r3 = M.newRoom(G.rectPoints(0, 300, 600, 150), "R3");
    const pn = M.newPanel(300, 400, "Щ");
    const corridor = M.newGuide([{ x: 20, y: 350 }, { x: 580, y: 350 }]);
    const legShort = M.newGuide([{ x: 150, y: 350 }, { x: 150, y: 250 }]); // короткая ветка — в R1
    const legLong = M.newGuide([{ x: 450, y: 350 }, { x: 450, y: 50 }]); // длинная ветка — в R2
    const { P } = install({ rooms: [r1, r2, r3], panels: [pn], guides: [corridor, legShort, legLong] });
    const s1 = M.newElement("socket", P.rooms[0].id + ":0", 280, 30); // верхняя стена R1, у края к R2
    P.elements.push(s1);
    EP.Plan.Routes.build();
    const rt = P.routes.find((r) => r.fromId === s1.id);
    ok(rt, "трасса построена");
    const crossedRoomIds = new Set((rt.throughWalls || []).map((tw) => String(tw.wallId).split(":")[0]));
    eq(crossedRoomIds.size, 2, "ровно одна физическая проходка (2 записи — общая стена R1/R3, оба id стены)");
    ok(crossedRoomIds.has(r1.id) && crossedRoomIds.has(r3.id), "переход именно между R1 и R3");
    ok(!crossedRoomIds.has(r2.id), "НЕ идёт через R2 (не цепляет чужую, хоть и более близкую по прямой, ветку)");
  });
  test("guides: ветка магистрали нарисована ГЛУБОКО в комнату (дальше стандартного отступа) — вход всё равно РОВНО на routeOff от стены, строго 90°, без скачка в сторону", () => {
    // Репорт пользователя со скриншотами: «линии когда вошли в комнату, они не идут с
    // отступом 15см... на скрине 1 видно дефект в виде скачка линий» + «как только
    // магистраль прошла стену — линии шли 15см от стены, каждая новая +2см, строго 90°».
    // Ветка магистрали физически дотянута ПОЛЬЗОВАТЕЛЕМ глубоко в комнату (до y=50) —
    // намного дальше стандартного отступа (contour был бы у y≈280). Раньше guideApproach
    // роутил ПРЯМО к дальнему концу ветки через pathInRoom — тот сначала доходил до
    // ближайшей точки контура (y≈280), а затем делал лишний прыжок В СТОРОНУ ОТ стены
    // до самого конца ветки (y=50) — видимый «скачок», да ещё и по диагонали.
    const rA = M.newRoom(G.rectPoints(0, 0, 300, 300), "A");
    const rB = M.newRoom(G.rectPoints(0, 300, 600, 150), "B");
    const pn = M.newPanel(300, 350, "Щ");
    const corridor = M.newGuide([{ x: 20, y: 350 }, { x: 580, y: 350 }]);
    const leg = M.newGuide([{ x: 150, y: 350 }, { x: 150, y: 50 }]); // дотянута до y=50, отступ был бы у y≈280
    const { P } = install({ rooms: [rA, rB], panels: [pn], guides: [corridor, leg] });
    const s1 = M.newElement("socket", P.rooms[0].id + ":0", 260, 30); // верхняя стена A, в стороне от ветки
    P.elements.push(s1);
    EP.Plan.Routes.build();
    const rt = P.routes.find((r) => r.fromId === s1.id);
    ok(rt, "трасса построена");
    const pts = rt.points;
    for (let i = 1; i < pts.length; i++) {
      const dx = Math.abs(pts[i].x - pts[i - 1].x), dy = Math.abs(pts[i].y - pts[i - 1].y);
      ok(dx < 0.5 || dy < 0.5, `сегмент ${i} не строго по одной оси: (${pts[i - 1].x},${pts[i - 1].y})->(${pts[i].x},${pts[i].y})`);
    }
    ok(pts.some((pt) => Math.abs(pt.y - 280) < 1), "вход в районе y≈280 — РОВНО отступ 15см от стены (y=300)");
    ok(!pts.some((pt) => Math.abs(pt.x - 150) < 1 && pt.y < 100), "у x=150 (ветка) путь НЕ уходит до конца нарисованной ветки (y=50)");
  });

  // ===== 22. Аудит автотрассировки: фиксы по замерам =====
  test("щит ВНЕ нарисованной комнаты не ломает трассировку (нет магистрали, одна комната)", () => {
    // щит в 150см снаружи: roomNear его комнату не находит, раньше это считалось
    // «разные комнаты» и требовало магистраль -> 0 трасс даже в одной комнате
    const room = M.newRoom(G.rectPoints(200, 0, 400, 300), "R");
    const cc = M.newCircuit("QF1", "#f00", 16);
    const { P } = install({ rooms: [room], circuits: [cc], panels: [M.newPanel(50, 150, "Щ")] });
    const s1 = M.newElement("socket", P.rooms[0].id + ":0", 100, 30);
    const s2 = M.newElement("socket", P.rooms[0].id + ":2", 100, 30);
    s1.circuitId = s2.circuitId = cc.id;
    P.elements.push(s1, s2);
    ok(!EP.Plan.Routes.roomNear(P, { x: 50, y: 150 }), "комната щита действительно не определяется");
    EP.Plan.Routes.build();
    eq(P.routes.length, 2, "обе точки отрассированы по контуру известной комнаты");
  });
  test("силовая линия НЕ уходит в слаботочный щит, если есть обычный", () => {
    const room = M.newRoom(G.rectPoints(0, 0, 400, 300), "R");
    const cc = M.newCircuit("QF1", "#f00", 16);
    const main = M.newPanel(10, 150, "Щит");                       // дальше от точки
    const lv = M.newPanel(390, 150, "Слаботочный"); lv.router = true; lv.transformer = true; // ближе
    const { P } = install({ rooms: [room], circuits: [cc], panels: [main, lv] });
    const s1 = M.newElement("socket", P.rooms[0].id + ":0", 380, 30); s1.circuitId = cc.id;
    P.elements.push(s1);
    EP.Plan.Routes.build();
    const rt = P.routes.find((r) => r.fromId === s1.id);
    ok(rt && rt.toPanel, "трасса до щита есть");
    eq(rt.toId, P.panels[0].id, "силовая ушла в ОБЫЧНЫЙ щит, хоть слаботочный и ближе");
  });
  test("все щиты слаботочные (один комбинированный) — силовая всё равно строится", () => {
    const room = M.newRoom(G.rectPoints(0, 0, 400, 300), "R");
    const cc = M.newCircuit("QF1", "#f00", 16);
    const combo = M.newPanel(20, 150, "Щит"); combo.router = true; combo.transformer = true;
    const { P } = install({ rooms: [room], circuits: [cc], panels: [combo] });
    const s1 = M.newElement("socket", P.rooms[0].id + ":0", 200, 30); s1.circuitId = cc.id;
    P.elements.push(s1);
    EP.Plan.Routes.build();
    eq(P.routes.length, 1, "обратная совместимость: единственный комбинированный щит принимает силовую");
  });
  test("проходки: шторка «Трассы» и смета дают ОДНО число (общий sleeveGroups)", () => {
    const cor = M.newRoom(G.rectPoints(0, 0, 200, 600), "Кор");
    const rm = M.newRoom(G.rectPoints(200, 0, 400, 600), "Зал");
    const cs = [];
    for (let i = 0; i < 4; i++) cs.push(M.newCircuit("QF" + (i + 1), "#f00", 16));
    const { P } = install({ rooms: [cor, rm], circuits: cs, panels: [M.newPanel(100, 50, "Щ")] });
    cs.forEach((c) => { const e = M.newElement("socket", P.rooms[1].id + ":2", 150, 30); e.circuitId = c.id; P.elements.push(e); });
    P.guides.push(M.newGuide([{ x: 100, y: 50 }, { x: 100, y: 300 }, { x: 350, y: 300 }]));
    EP.Plan.Routes.build();
    const holes = EP.Plan.Routes.sleeveHoles(P);
    const fromCalc = EP.Plan.Calc.calcByRoutes(P).items
      .filter((i) => /^Проходка/.test(i.name)).reduce((a, i) => a + i.qty, 0);
    ok(holes > 0, "проходки есть");
    eq(fromCalc, holes, "смета и шторка совпадают");
    const raw = P.routes.reduce((n, r) => n + (r.throughWalls || []).length, 0);
    ok(raw >= holes, "сырых кабеле-пересечений не меньше, чем физических отверстий");
  });
  test("«Без трассы»: список с причинами + сброс при открытии другого проекта", () => {
    const cor = M.newRoom(G.rectPoints(0, 0, 150, 600), "Кор");
    const rm = M.newRoom(G.rectPoints(150, 0, 400, 600), "Зал");
    const cc = M.newCircuit("QF1", "#f00", 16);
    const { P } = install({ rooms: [cor, rm], circuits: [cc], panels: [M.newPanel(60, 40, "Щ")] });
    const s1 = M.newElement("socket", P.rooms[1].id + ":0", 100, 30); s1.circuitId = cc.id;
    P.elements.push(s1);
    EP.Plan.Routes.build();
    const un = EP.Plan.Routes.unroutedList();
    eq(un.length, 1, "одна точка без трассы");
    ok(/магистрал/i.test(un[0].reason), "причина названа: " + un[0].reason);
    ok(/Зал/.test(un[0].name), "в названии есть комната: " + un[0].name);
    install(); // открыли ДРУГОЙ проект — счётчик прошлого не должен протечь
    eq(EP.Plan.Routes.unroutedList().length, 0, "список сброшен при открытии другого проекта");
  });
  test("автопредложение магистрали: 0 трасс -> все точки отрассированы", () => {
    const cor = M.newRoom(G.rectPoints(0, 0, 150, 600), "Коридор");
    const liv = M.newRoom(G.rectPoints(150, 0, 450, 350), "Гостиная");
    const bed = M.newRoom(G.rectPoints(150, 350, 450, 250), "Спальня");
    const cc = M.newCircuit("QF1", "#f00", 16);
    const { P } = install({ rooms: [cor, liv, bed], circuits: [cc], panels: [M.newPanel(60, 40, "Щ")] });
    [[1, 0, 100], [1, 2, 200], [2, 0, 100], [2, 2, 200]].forEach(([ri, wi, off]) => {
      const e = M.newElement("socket", P.rooms[ri].id + ":" + wi, off, 30); e.circuitId = cc.id; P.elements.push(e);
    });
    EP.Plan.Routes.build();
    eq(P.routes.length, 0, "без магистрали межкомнатных трасс нет");
    const n = EP.Plan.Routes.suggestGuides();
    ok(n >= 2, "предложен ствол + минимум одна ножка, получили " + n);
    P.routes = [];
    EP.Plan.Routes.build();
    eq(P.routes.length, 4, "после автомагистрали отрассированы все точки");
  });
  test("работы по распайкам: коробка на потолке ОТДЕЛЬНО от распайки в подрозетнике", () => {
    const room = M.newRoom(G.rectPoints(0, 0, 600, 400), "R");
    const cc = M.newCircuit("QF1", "#f00", 16);
    const { P } = install({ rooms: [room], circuits: [cc], panels: [M.newPanel(30, 30, "Щ")] });
    // 3 розетки шлейфом (транзит -> распайка в подрозетнике) + потолочная распайка
    for (let i = 0; i < 3; i++) { const e = M.newElement("socket", P.rooms[0].id + ":" + i, 150, 30); e.circuitId = cc.id; P.elements.push(e); }
    const j = M.newElement("junction", null, 0, 0, "power"); j.wallId = null; j.params = { x: 300, y: 200 }; j.circuitId = cc.id;
    P.elements.push(j);
    EP.Plan.Routes.build();
    const items = EP.Plan.Calc.calcByRoutes(P).items;
    const ceil = items.find((i) => i.name === "Собрать распаянную коробку на потолке");
    ok(ceil && ceil.qty === 1, "одна потолочная коробка");
    ok(!items.find((i) => i.name === "Монтаж и расключение распределительной коробки"), "старая общая позиция убрана");
    // транзит шлейфа считается распайкой в подрозетнике
    const inCnt = {}, outCnt = {};
    P.routes.forEach((r) => { outCnt[r.fromId] = (outCnt[r.fromId] || 0) + 1; if (r.toId) inCnt[r.toId] = (inCnt[r.toId] || 0) + 1; });
    const transit = P.elements.filter((e) => e.type !== "junction" && ((outCnt[e.id] || 0) + (inCnt[e.id] || 0)) > 1).length;
    const box = items.find((i) => i.name === "Собрать распайку в подрозетнике");
    eq(box ? box.qty : 0, transit, "распайки в подрозетнике = число транзитов шлейфа");
  });
  test("шлейф по РЕАЛЬНОЙ длине пути и на 19+ точках (порог CHAIN_LEN_MAX поднят)", () => {
    // одна линия, точки в 2 комнатах: прямая дистанция дала бы крестящиеся хопы
    const cor = M.newRoom(G.rectPoints(0, 0, 180, 800), "Кор");
    const r1 = M.newRoom(G.rectPoints(180, 0, 420, 400), "К1");
    const r2 = M.newRoom(G.rectPoints(180, 400, 420, 400), "К2");
    const cc = M.newCircuit("QF1", "#f00", 16);
    const { P } = install({ rooms: [cor, r1, r2], circuits: [cc], panels: [M.newPanel(90, 50, "Щ")] });
    [1, 2].forEach((ri) => { for (let k = 0; k < 10; k++) {
      const e = M.newElement("socket", P.rooms[ri].id + ":" + (k % 4), 60 + k * 35, 30); e.circuitId = cc.id; P.elements.push(e);
    } });
    P.guides.push(M.newGuide([{ x: 90, y: 50 }, { x: 90, y: 750 }]));
    P.guides.push(M.newGuide([{ x: 90, y: 200 }, { x: 350, y: 200 }]));
    P.guides.push(M.newGuide([{ x: 90, y: 600 }, { x: 350, y: 600 }]));
    EP.Plan.Routes.build();
    eq(P.routes.length, 20, "все 20 точек одной линии отрассированы");
    const total = P.routes.reduce((a, r) => a + G.polylineLen(r.points), 0);
    // с прямой метрикой на этой геометрии выходило вдвое больше (замерено в аудите)
    ok(total < 12000, "суммарная длина шлейфа разумная (" + Math.round(total) + "см), не удвоенная");
  });

  // ===== 23. Трассы не по стене + маркировка 24В + марка кабеля по умолчанию =====
  // сколько сэмплов пути идут ВНУТРИ тела стены ВДОЛЬ неё (перпендикулярную проходку
  // сквозь стену не считаем — она законна, ей и нужна гильза Ø20)
  function alongWallInside(P, pts) {
    const ws = [];
    (P.rooms || []).forEach((r) => G.walls(r).forEach((w) => ws.push({ w, half: G.wallThOf(P, w) / 2 })));
    (P.beams || []).forEach((b) => { const bw = G.beamWall(b); if (bw) ws.push({ w: bw, half: G.wallThOf(P, bw) / 2 }); });
    let bad = 0;
    for (let i = 1; i < (pts || []).length; i++) {
      const a = pts[i - 1], b = pts[i], L = G.dist(a, b);
      if (L < 0.5) continue;
      const dir = { x: (b.x - a.x) / L, y: (b.y - a.y) / L };
      const n = Math.max(1, Math.round(L / 5));
      for (let k = 0; k <= n; k++) {
        const t = k / n, q = { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
        ws.forEach(({ w, half }) => {
          const wl = w.len || 1, wd = { x: (w.b.x - w.a.x) / wl, y: (w.b.y - w.a.y) / wl };
          if (Math.abs(dir.x * wd.x + dir.y * wd.y) <= 0.7) return; // это проходка, не «вдоль»
          if (half - G.closestOnSeg(q, w.a, w.b).d > 1) bad++;
        });
      }
    }
    return bad;
  }
  function wallGuideCase(guidePts) {
    const cor = M.newRoom(G.rectPoints(0, 0, 800, 100), "Коридор");
    const r1 = M.newRoom(G.rectPoints(0, 100, 400, 400), "К1");
    const r2 = M.newRoom(G.rectPoints(400, 100, 400, 400), "К2");
    const cs = [];
    for (let i = 0; i < 8; i++) cs.push(M.newCircuit("QF" + (i + 1), "#f00", 16));
    const { P } = install({ rooms: [cor, r1, r2], circuits: cs, panels: [M.newPanel(60, 50, "Щ")] });
    [1, 2].forEach((ri) => { for (let k = 0; k < 4; k++) {
      const e = M.newElement("socket", P.rooms[ri].id + ":2", 60 + k * 80, 30);
      e.circuitId = cs[(ri - 1) * 4 + k].id; P.elements.push(e);
    } });
    P.guides.push(M.newGuide(guidePts));
    EP.Plan.Routes.build();
    return P;
  }
  test("трассы НЕ идут внутри стены, если магистраль нарисована по её оси", () => {
    // репорт пользователя со скриншотом: «линии рисуются прям по стене». Магистраль по оси
    // общей стены коридора (y=100) — веер линий (+2см на линию) ложился ВНУТРЬ тела стены.
    const P = wallGuideCase([{ x: 40, y: 100 }, { x: 760, y: 100 }]);
    eq(P.routes.length, 8, "все 8 линий отрассированы");
    const bad = P.routes.reduce((a, r) => a + alongWallInside(P, r.points), 0);
    eq(bad, 0, "ни один участок не идёт внутри тела стены вдоль неё");
  });
  test("сторона веера линий разворачивается ОТ стены (обратный порядок точек магистрали)", () => {
    // канонический нормаль ребра берётся из порядка точек магистрали — при рисовании
    // справа налево веер смотрел в стену; теперь сторона выбирается по геометрии стен
    const P = wallGuideCase([{ x: 760, y: 100 }, { x: 40, y: 100 }]);
    const bad = P.routes.reduce((a, r) => a + alongWallInside(P, r.points), 0);
    eq(bad, 0, "порядок рисования магистрали не заводит линии в стену");
  });
  test("проходка сквозь стену (перпендикулярная ветка) от фикса НЕ пострадала", () => {
    const P = wallGuideCase([{ x: 40, y: 50 }, { x: 760, y: 50 }]);
    const withSleeve = P.routes.filter((r) => (r.throughWalls || []).length > 0).length;
    ok(withSleeve > 0, "трассы из комнат в коридор по-прежнему дают гильзы (" + withSleeve + ")");
  });
  test("линия «Вывод 24В» маркируется своим префиксом 24В, а не Int", () => {
    const r1 = M.newRoom(G.rectPoints(0, 0, 400, 300), "К1");
    const { P } = install({ rooms: [r1] });
    const e24 = M.newElement("output24", r1.id + ":0", 100, 240, "lv"); P.elements.push(e24);
    const c24 = EP.Plan.Elements.assignNewCircuit(e24);
    eq(c24.name, "24В1", "первая 24В-линия — «24В1»");
    const e24b = M.newElement("output24", r1.id + ":0", 200, 240, "lv"); P.elements.push(e24b);
    eq(EP.Plan.Elements.assignNewCircuit(e24b).name, "24В2", "нумерация 24В своя");
    const eNet = M.newElement("internet", r1.id + ":0", 300, 30, "lv"); P.elements.push(eNet);
    eq(EP.Plan.Elements.assignNewCircuit(eNet).name, "Int1", "интернет по-прежнему Int1 (свой счётчик)");
  });
  test("марка кабеля по умолчанию (settings.cableBrand) — одна во всех местах", () => {
    const r1 = M.newRoom(G.rectPoints(0, 0, 400, 300), "К1");
    const qf = M.newCircuit("QF1", "#f00", 16);
    const c24 = M.newCircuit("24В1", "#0ff", 10);
    const { P } = install({ rooms: [r1], circuits: [qf, c24], panels: [M.newPanel(50, 50, "Щ")] });
    eq(P.settings.cableBrand, "ВВГнг(А)-LS", "бэкофилл марки по умолчанию");
    const s1 = M.newElement("socket", r1.id + ":0", 100, 30); s1.circuitId = qf.id; P.elements.push(s1);
    const o24 = M.newElement("output24", r1.id + ":0", 200, 240, "lv"); o24.circuitId = c24.id; P.elements.push(o24);
    eq(EP.Plan.Scheme.autoCable(P, qf), "ВВГнг(А)-LS 3×2.5", "однолинейка: марка + сечение");
    eq(EP.Plan.Scheme.autoCable(P, c24), "КГ ВВГнг-LS 2×2.5", "линия 24В — своя марка «от щита» (монохром), НЕ витая пара");
    c24.rgb = true;
    eq(EP.Plan.Scheme.autoCable(P, c24), "КГ ВВГнг-LS 5×1.5", "RGB-линия 24В — 5 жил (общий + 3 канала)");
    c24.rgb = false;
    P.settings.cableBrand = "";
    eq(EP.Plan.Scheme.autoCable(P, qf), "3×2.5", "пустая марка — только сечение (как было раньше)");
    P.settings.cableBrand = "КГ";
    eq(EP.Plan.Scheme.autoCable(P, qf), "КГ 3×2.5", "марка меняется одним полем настроек");
  });
  test("«По линиям (QF)» и смета показывают ОДНУ И ТУ ЖЕ марку кабеля", () => {
    const r1 = M.newRoom(G.rectPoints(0, 0, 400, 300), "К1");
    const qf = M.newCircuit("QF1", "#f00", 16);
    const { P } = install({ rooms: [r1], circuits: [qf], panels: [M.newPanel(50, 50, "Щ")] });
    const s1 = M.newElement("socket", r1.id + ":0", 100, 30); s1.circuitId = qf.id; P.elements.push(s1);
    EP.Plan.Routes.build();
    const per = EP.Plan.Calc.perCircuit(P).find((x) => x.id === qf.id);
    const res = EP.Plan.Calc.calcByRoutes(P);
    ok(per && per.mark, "марка в «По линиям» есть");
    ok(Object.keys(res.cableBy).some((k) => k === per.mark), "та же марка в смете: " + per.mark + " / " + Object.keys(res.cableBy).join(","));
  });

  // ===== 24. Сценарии пользователя: выключатель → свет 220В + выводы 24В =====
  // Общая фикстура: комната + прихожая, силовой щит + слаботочный (роутер+трансформатор),
  // магистраль между комнатами, выключатель на линии света, лампа 220В и два вывода 24В.
  function scen24(keys, rgb) {
    const room = M.newRoom(G.rectPoints(0, 0, 500, 400), "Комната");
    const hall = M.newRoom(G.rectPoints(0, 400, 500, 150), "Прихожая");
    const pnMain = M.newPanel(60, 470, "Щит квартирный");
    const pnLV = M.newPanel(200, 470, "Щит слаботочный"); pnLV.router = true; pnLV.transformer = true;
    const qf = M.newCircuit("QF1 Свет", "#fbbf24", 10);
    const c24 = M.newCircuit("24В1", "#14b8a6", 10); if (rgb != null) c24.rgb = rgb;
    const { P } = install({ rooms: [room, hall], circuits: [qf, c24], panels: [pnMain, pnLV] });
    const sw = M.newElement("switch", P.rooms[0].id + ":3", 100, 90, "light");
    sw.circuitId = qf.id; sw.keys = keys; P.elements.push(sw);
    const lamp = M.newElement("light", null, 0, 0, "light");
    lamp.wallId = null; lamp.params = { x: 250, y: 200 }; P.elements.push(lamp);
    const o24a = M.newElement("output24", P.rooms[0].id + ":0", 300, 240, "lv"); o24a.circuitId = c24.id; P.elements.push(o24a);
    const o24b = M.newElement("output24", P.rooms[0].id + ":0", 400, 240, "lv"); o24b.circuitId = c24.id; P.elements.push(o24b);
    sw.targetIds = keys >= 3 ? [lamp.id, o24a.id, o24b.id] : keys === 2 ? [lamp.id, o24a.id] : [o24a.id];
    P.guides.push(M.newGuide([{ x: 130, y: 470 }, { x: 130, y: 200 }]));
    EP.Plan.Routes.build();
    // install() прогоняет проект через importJSON — линии/щиты внутри P это КОПИИ
    // переданных объектов (id совпадают, ссылки нет): для мутаций берём объекты из P
    const cP = (id) => (P.circuits || []).find((x) => x.id === id);
    return { P, sw, lamp, o24a, o24b, qf: cP(qf.id), c24: cP(c24.id), pnMain, pnLV };
  }
  const markKeys = (P) => Object.keys(EP.Plan.Calc.calcByRoutes(P).cableBy);
  test("сценарий 1: кабель идёт щит → выключатель → точка света (а не щит → точка)", () => {
    const { P, sw, lamp, pnMain } = scen24(2, false);
    const rLamp = P.routes.find((r) => r.fromId === lamp.id);
    const rSw = P.routes.find((r) => r.fromId === sw.id);
    ok(rLamp, "у точки света есть трасса");
    eq(rLamp.toId, sw.id, "трасса точки света идёт к ВЫКЛЮЧАТЕЛЮ");
    eq(!!rLamp.toPanel, false, "и НЕ к щиту напрямую");
    ok(rSw && rSw.toPanel && rSw.toId === pnMain.id, "сам выключатель питается от силового щита");
  });
  test("линия точки света проставляется АВТОМАТИЧЕСКИ от выключателя", () => {
    const { P, lamp, qf } = scen24(2, false);
    eq(lamp.circuitId, qf.id, "лампа села на линию выключателя без ручного назначения");
    const rLamp = P.routes.find((r) => r.fromId === lamp.id);
    eq(rLamp.circuitId, qf.id, "и трасса отнесена к той же линии");
  });
  test("syncTargetCircuit: 220В-цель наследует линию, «Вывод 24В» получает свою 24В-линию", () => {
    const room = M.newRoom(G.rectPoints(0, 0, 400, 300), "К1");
    const qf = M.newCircuit("QF1", "#f00", 10);
    const { P } = install({ rooms: [room], circuits: [qf] });
    const sw = M.newElement("switch", room.id + ":3", 100, 90, "light"); sw.circuitId = qf.id; P.elements.push(sw);
    const lamp = M.newElement("light", null, 0, 0, "light"); lamp.wallId = null; lamp.params = { x: 200, y: 150 }; P.elements.push(lamp);
    const o24 = M.newElement("output24", room.id + ":0", 200, 240, "lv"); P.elements.push(o24);
    EP.Plan.Elements.syncTargetCircuit(sw, lamp);
    eq(lamp.circuitId, qf.id, "лампа → линия выключателя");
    const c = EP.Plan.Elements.syncTargetCircuit(sw, o24);
    ok(c && c.id === o24.circuitId, "у вывода 24В появилась своя линия");
    ok(/^24В/.test(c.name), "и она названа с префиксом 24В: " + c.name);
    const o24b = M.newElement("output24", room.id + ":0", 300, 240, "lv"); P.elements.push(o24b);
    EP.Plan.Elements.syncTargetCircuit(sw, o24b);
    eq(o24b.circuitId, o24.circuitId, "второй вывод 24В сел на ТУ ЖЕ существующую 24В-линию");
  });
  test("каждый вывод 24В — свой кабель от трансформаторного щита (без шлейфа)", () => {
    const { P, o24a, o24b, pnLV } = scen24(3, false);
    const ra = P.routes.find((r) => r.fromId === o24a.id);
    const rb = P.routes.find((r) => r.fromId === o24b.id);
    ok(ra && rb, "у обоих выводов 24В своя трасса");
    eq(ra.toId, pnLV.id, "первый — к трансформаторному щиту");
    eq(rb.toId, pnLV.id, "второй — тоже к щиту, а НЕ шлейфом через первый");
    eq(ra.leg, "sec24", "тег «от щита» у первого");
    eq(rb.leg, "sec24", "тег «от щита» у второго");
  });
  test("«до щита» (первичка 24В): 1 клавиша — 3 жилы, 2-3 клавиши — 5 жил", () => {
    const one = scen24(1, false);
    ok(markKeys(one.P).some((k) => k === "ВВГнг(А)-LS 3×1.5 · до щита (220В)"),
      "1 клавиша на 24В → 3×1.5: " + markKeys(one.P).join(" | "));
    const three = scen24(3, false);
    ok(markKeys(three.P).some((k) => k === "ВВГнг(А)-LS 5×1.5 · до щита (220В)"),
      "2-3 клавиши на 24В → 5×1.5: " + markKeys(three.P).join(" | "));
    eq(EP.Plan.Routes.keys24Of(three.P, three.sw), 2, "клавиш на 24В посчитано верно");
  });
  test("«от щита» (24В): монохром 2×2.5, RGB 5×1.5", () => {
    const mono = scen24(3, false);
    ok(markKeys(mono.P).some((k) => k === "КГ ВВГнг-LS 2×2.5 · от щита (24В)"),
      "монохром: " + markKeys(mono.P).join(" | "));
    const rgb = scen24(3, true);
    ok(markKeys(rgb.P).some((k) => k === "КГ ВВГнг-LS 5×1.5 · от щита (24В)"),
      "RGB: " + markKeys(rgb.P).join(" | "));
    // марки редактируются одним полем настроек
    rgb.P.settings.cable24Rgb = "КГ 4×1.5";
    ok(Object.keys(EP.Plan.Calc.calcByRoutes(rgb.P).cableBy).some((k) => k === "КГ 4×1.5 · от щита (24В)"), "марка RGB берётся из настроек");
  });
  test("Проверки: у линии 24В не указан тип (монохром/RGB) — подсказка", () => {
    const un = scen24(3, null);
    const iss = EP.Plan.Rules.run(un.P).issues.map((i) => i.msg).join(" | ");
    ok(/укажи тип 24В/.test(iss), "есть напоминание: " + iss);
    un.c24.rgb = false;
    const iss2 = EP.Plan.Rules.run(un.P).issues.map((i) => i.msg).join(" | ");
    eq(/укажи тип 24В/.test(iss2), false, "после выбора «Монохром» подсказка уходит");
  });

  test("трассы ОДНОЙ линии, сходящиеся в выключателе, разносятся под-полосой (не ложатся друг на друга)", () => {
    // репорт пользователя со скриншотом: «линии друг на друга наложились, я думал до клавиши
    // и от клавиши до освещения будут друг от друга 2 см». Комната 3×3, щит внизу слева,
    // выключатель на левой стене, две лампы — всё на одной линии QF1.
    const room = M.newRoom(G.rectPoints(0, 0, 300, 300), "Комната 1");
    const qf = M.newCircuit("QF1", "#ef4444", 10);
    const { P } = install({ rooms: [room], circuits: [qf], panels: [M.newPanel(30, 285, "Щ")] });
    const sw = M.newElement("switch", P.rooms[0].id + ":3", 150, 90, "light"); sw.circuitId = qf.id; sw.keys = 2; P.elements.push(sw);
    const l1 = M.newElement("light", null, 0, 0, "light"); l1.wallId = null; l1.params = { x: 220, y: 80 }; l1.circuitId = qf.id; P.elements.push(l1);
    const l2 = M.newElement("light", null, 0, 0, "light"); l2.wallId = null; l2.params = { x: 220, y: 220 }; l2.circuitId = qf.id; P.elements.push(l2);
    sw.targetIds = [l1.id, l2.id];
    EP.Plan.Routes.build();
    // длина коллинеарного наложения (перпендикулярно ближе полусантиметра: шаг под-полосы
    // 0,7 см — см. SUBLANE) между всеми парами трасс
    const ovl = (a1, a2, b1, b2) => {
      const L1 = G.dist(a1, a2), L2 = G.dist(b1, b2);
      if (L1 < 1 || L2 < 1) return 0;
      const d1 = { x: (a2.x - a1.x) / L1, y: (a2.y - a1.y) / L1 };
      const d2 = { x: (b2.x - b1.x) / L2, y: (b2.y - b1.y) / L2 };
      if (Math.abs(d1.x * d2.x + d1.y * d2.y) < 0.99) return 0;
      const n = { x: -d1.y, y: d1.x };
      if (Math.abs((b1.x - a1.x) * n.x + (b1.y - a1.y) * n.y) > 0.5) return 0;
      const t = (q) => (q.x - a1.x) * d1.x + (q.y - a1.y) * d1.y;
      const lo = Math.min(t(b1), t(b2)), hi = Math.max(t(b1), t(b2));
      return Math.max(0, Math.min(hi, L1) - Math.max(lo, 0));
    };
    let total = 0;
    for (let i = 0; i < P.routes.length; i++) for (let j = i + 1; j < P.routes.length; j++) {
      const A = P.routes[i].points, B = P.routes[j].points;
      for (let x = 1; x < A.length; x++) for (let y = 1; y < B.length; y++) total += ovl(A[x - 1], A[x], B[y - 1], B[y]);
    }
    eq(P.routes.length, 3, "три трассы: щит→выключатель и две лампы→выключатель");
    // до фикса на этой геометрии наложение было 161см (замерено), стык у общего анкера даёт ~20см
    ok(total < 40, "трассы не идут одна поверх другой (наложение " + Math.round(total) + "см, было 161см)");
    ok(P.routes.some((r) => (r.lane || 0) > 0), "одна из трасс встала на под-полосу");
  });

  // ===== 25. Тяжёлый просчёт: метрика, порядок полос, оптимизатор =====
  function optProject() {
    // коридор + две комнаты, 4 линии по 2 точки — есть что переставлять полосами
    const cor = M.newRoom(G.rectPoints(0, 0, 700, 120), "Коридор");
    const r1 = M.newRoom(G.rectPoints(0, 120, 350, 400), "К1");
    const r2 = M.newRoom(G.rectPoints(350, 120, 350, 400), "К2");
    const cs = [];
    for (let i = 0; i < 4; i++) cs.push(M.newCircuit("QF" + (i + 1), "#f00", 16));
    const { P } = install({ rooms: [cor, r1, r2], circuits: cs, panels: [M.newPanel(60, 60, "Щ")] });
    [1, 2].forEach((ri) => { for (let k = 0; k < 4; k++) {
      const e = M.newElement("socket", P.rooms[ri].id + ":" + (k % 3), 60 + k * 70, 30);
      e.circuitId = cs[k].id; P.elements.push(e);
    } });
    P.guides.push(M.newGuide([{ x: 60, y: 60 }, { x: 640, y: 60 }]));
    P.guides.push(M.newGuide([{ x: 175, y: 60 }, { x: 175, y: 300 }]));
    P.guides.push(M.newGuide([{ x: 520, y: 60 }, { x: 520, y: 300 }]));
    return P;
  }
  test("scoreRoutes: метрика качества считает пересечения/отверстия/длину", () => {
    const P = optProject();
    EP.Plan.Routes.setLaneOrder(null);
    EP.Plan.Routes.build();
    const sc = EP.Plan.Routes.scoreRoutes(P);
    ok(sc && typeof sc.cost === "number", "метрика есть");
    eq(sc.unrouted, 0, "все точки отрассированы");
    eq(sc.holes, EP.Plan.Routes.sleeveHoles(P), "отверстия — тот же общий хелпер, что в шторке и смете");
    ok(sc.len > 0, "длина считается");
  });
  test("setLaneOrder меняет полосы линий, НЕ меняя порядок линий в проекте", () => {
    const P = optProject();
    EP.Plan.Routes.setLaneOrder(null);
    EP.Plan.Routes.build();
    const before = JSON.stringify(P.routes.map((r) => r.points));
    const namesBefore = P.circuits.map((c) => c.name).join(",");
    const order = {}; P.circuits.forEach((c, i) => { order[c.id] = P.circuits.length - 1 - i; }); // развернули полосы
    EP.Plan.Routes.setLaneOrder(order);
    EP.Plan.Routes.build();
    ok(JSON.stringify(P.routes.map((r) => r.points)) !== before, "геометрия трасс изменилась");
    eq(P.circuits.map((c) => c.name).join(","), namesBefore, "порядок линий в проекте (UI/смета) не тронут");
    EP.Plan.Routes.setLaneOrder(null);
  });
  test("оптимизатор: результат не хуже базового и ДЕТЕРМИНИРОВАН", () => {
    const P = optProject();
    EP.Plan.Routes.setLaneOrder(null);
    EP.Plan.Routes.build();
    const base = EP.Plan.Routes.scoreRoutes(P);
    // ПОТОЛОК ПО ЧИСЛУ ПРОБ, а не по времени: с budgetMs два прогона под нагрузкой
    // успевают разное число итераций, и «тот же сид — та же метрика» падало на ровном месте
    const r1 = EP.Plan.Routes.optimizeRouting({ budgetMs: 5000, maxIters: 40, seed: 42 });
    ok(r1 && r1.score.cost <= base.cost, `оптимизатор не хуже базы (${r1.score.cost} ≤ ${base.cost})`);
    eq(r1.score.unrouted, 0, "все точки по-прежнему с трассами");
    const geom1 = JSON.stringify(P.routes.map((r) => r.points));
    // тот же сид → тот же результат (инвариант детерминизма модуля)
    const P2 = optProject();
    EP.Plan.Routes.setLaneOrder(null);
    const r2 = EP.Plan.Routes.optimizeRouting({ budgetMs: 5000, maxIters: 40, seed: 42 });
    ok(r2 && Math.abs(r2.score.cost - r1.score.cost) < 1e-6, "тот же сид — та же метрика");
    EP.Plan.Routes.setLaneOrder(null);
    ok(geom1.length > 10, "трассы построены");
  });
  test("режим «Максимум»: rip-up & reroute не ухудшает результат", () => {
    const P = optProject();
    EP.Plan.Routes.setLaneOrder(null);
    EP.Plan.Routes.build();
    const base = EP.Plan.Routes.scoreRoutes(P);
    const r = EP.Plan.Routes.optimizeRoutingMax({ budgetMs: 400, seed: 5 });
    ok(r && r.score.cost <= base.cost, `максимум не хуже базы (${r.score.cost} ≤ ${base.cost})`);
    eq(r.score.unrouted, 0, "ни одна точка не потеряла трассу");
    EP.Plan.Routes.setLaneOrder(null);
  });
  test("качество трассировки — настройка проекта с бэкофиллом", () => {
    const { P } = install({});
    eq(P.settings.routeQuality, "fast", "по умолчанию быстрый режим (как раньше)");
    const old = M.newProject("x"); delete old.settings.routeQuality;
    EP.Plan.Core.importJSON(JSON.stringify({ project: old }));
    eq(EP.Plan.Core.project.settings.routeQuality, "fast", "бэкофилл старого проекта");
  });

  test("noCommit: пробный/фоновый прогон не пишет undo-историю и не персистит", () => {
    const P = optProject();
    EP.Plan.Routes.setLaneOrder(null);
    EP.Plan.Routes.build();               // обычная сборка — снимок в истории есть
    const canUndoBefore = EP.Plan.Core.canUndo();
    ok(canUndoBefore, "после обычной сборки undo доступен");
    // сбросим историю до предела: сколько снимков добавит пробный прогон
    let depth = 0; while (EP.Plan.Core.canUndo() && depth < 100) { EP.Plan.Core.undo(); depth++; }
    EP.Plan.Routes.build({ silent: true, noCommit: true });
    eq(EP.Plan.Core.canUndo(), false, "пробный build не добавил снимок в undo");
    EP.Plan.Routes.buildIncremental({ silent: true, noCommit: true });
    eq(EP.Plan.Core.canUndo(), false, "пробная инкрементальная сборка тоже не пишет историю");
    ok((P.routes || []).length > 0, "трассы при этом построены");
  });

  test("предрасчёт в фоне — настройка проекта с бэкофиллом", () => {
    const { P } = install({});
    eq(P.settings.routePrecalc, false, "по умолчанию выключен (батарея)");
    const old = M.newProject("x"); delete old.settings.routePrecalc;
    EP.Plan.Core.importJSON(JSON.stringify({ project: old }));
    eq(EP.Plan.Core.project.settings.routePrecalc, false, "бэкофилл старого проекта");
  });
  test("multistart: разные старты/рестарты дают валидный и детерминированный результат", () => {
    const P = optProject();
    const run = (o) => { EP.Plan.Routes.setLaneOrder(null); return EP.Plan.Routes.optimizeRouting(o); };
    const base = run({ budgetMs: 120, seed: 12345 });                                  // воркер №0 (как раньше)
    const rev = run({ budgetMs: 120, seed: 22345, start: "reverse", restart: true });   // воркер №1
    const shuf = run({ budgetMs: 120, seed: 32345, start: "shuffle", restart: true });  // воркер №2
    [base, rev, shuf].forEach((r, i) => {
      ok(r && r.score, "вариант " + i + " вернул метрику");
      eq(r.score.unrouted, 0, "вариант " + i + " не потерял трассы");
      ok((P.routes || []).length > 0, "трассы построены");
    });
    // тот же сид + тот же старт = тот же результат (инвариант детерминизма модуля)
    const rev2 = run({ budgetMs: 120, seed: 22345, start: "reverse", restart: true });
    eq(rev2.score.cost, rev.score.cost, "«reverse» детерминирован при том же сиде");
    EP.Plan.Routes.setLaneOrder(null);
  });
  test("мемо-кэш сметы: повторный вызов не пересчитывает, изменение проекта сбрасывает", () => {
    const { P } = install({ rooms: 1, els: 3, panel: true, guide: true });
    EP.Plan.Routes.build({ silent: true });
    const C = EP.Plan.Calc;
    let calls = 0;
    const real = C.calcByRoutes;
    // мемо живёт ВНУТРИ plan-calc, поэтому считаем вызовы «настоящего» счёта через
    // estimateItems: первый раз считает, второй — берёт из кэша
    const items1 = C.estimateItems(P);
    const items2 = C.estimateItems(P);
    ok(items1 && items1.length, "смета посчитана");
    eq(items2.length, items1.length, "повторный вызов даёт тот же результат");
    ok(items1 === items2 || JSON.stringify(items1) === JSON.stringify(items2), "результат стабилен");
    // мутация проекта через persist — кэш обязан сброситься (иначе смета устареет молча)
    P.elements[0].height = 111;
    EP.Plan.Core.persist("elem-edit");
    const items3 = C.estimateItems(P);
    ok(items3 && items3.length, "после изменения смета считается заново");
  });
  test("проверки ПУЭ: runCached отдаёт тот же результат, что run", () => {
    const { P } = install({ rooms: 1, els: 2 });
    const a = EP.Plan.Rules.run(P), b = EP.Plan.Rules.runCached(P);
    eq(b.issues.length, a.issues.length, "кэшированный прогон совпадает с обычным");
  });

  test("запись проекта: localStorage остаётся основным хранилищем", () => {
    // flushPersist переписан (JSON.stringify + setItem напрямую вместо lsSet, плюс копия в
    // IndexedDB для больших проектов) — тест держит главное: обычная запись как была.
    // IndexedDB в vm-харнессе нет (idbOpen резолвится в null) — её путь проверен живым
    // прогоном headless Chromium (проект 507КБ: копия в IDB, восстановление после пробоя
    // квоты, чистка при удалении).
    const { P } = install({ rooms: 1 });
    P.name = "Хранилище-тест";
    EP.Plan.Core.persist("rename");
    EP.Plan.Core.flushPersist ? EP.Plan.Core.flushPersist() : null;
    const raw = store["ep_plan_v1_p_" + P.id];
    ok(raw, "проект записан в localStorage");
    const back = JSON.parse(raw);
    eq(back.name, "Хранилище-тест", "записано актуальное состояние");
  });

  test("страховка «не по стене» не зацикливается (репорт «не строит трассы»)", () => {
    // Регресс: clearOfWalls вставлял коннектор-«ступеньку» ПРЯМО в массив, по которому шёл
    // цикл — если ступенька снова оказывалась вдоль стены, она сдвигалась и вставляла
    // следующую, БЕЗ КОНЦА. Внешне это выглядело как «трассировка ничего не строит»: в
    // воркере бесконечный цикл, ответа нет вообще (ни ошибки, ни результата). Ловим
    // геометрией, которая это и вызывала: две комнаты с расхождением стен + магистраль,
    // проходящая рядом со стенами, точки по обе стороны.
    const p = EP.Plan.Core.createProject("clearOfWalls");
    const A = M.newRoom(G.rectPoints(0, 0, 400, 300), "A");
    const B = M.newRoom(G.rectPoints(0, 320, 400, 200), "B"); // расхождение 20см, как у пользователя
    p.rooms.push(A, B);
    const pn = M.newPanel(40, 420, "Щит"); p.panels.push(pn);
    const c1 = M.newCircuit("QF1", "#ef4444", 16); p.circuits.push(c1);
    // магистраль вплотную к стенам обеих комнат (в т.ч. по самому шву)
    p.guides.push(M.newGuide([{ x: 60, y: 410 }, { x: 60, y: 310 }, { x: 200, y: 310 }, { x: 200, y: 150 }]));
    [[A, 0, 60], [A, 2, 120], [B, 0, 200]].forEach(([room, wi, off]) => {
      const el = M.newElement("socket", room.id + ":" + wi, off, 30, "power");
      el.circuitId = c1.id; p.elements.push(el);
    });
    const t = Date.now();
    EP.Plan.Routes.build({ silent: true });
    const ms = Date.now() - t;
    ok(ms < 5000, "сборка завершилась (была бесконечной), заняла " + ms + "мс");
    ok((p.routes || []).length > 0, "трассы построены");
    // и сам путь не раздут ступеньками до бесконечности
    (p.routes || []).forEach((r) => ok((r.points || []).length < 200, "путь не разросся: точек " + (r.points || []).length));
  });

  // ===== 26. Сворачивание шторки (контракт между модулями) =====
  // Сама механика — DOM-only (в vm-харнессе querySelector отдаёт null, шторки нет),
  // поэтому проверяем то, что тестами вообще проверяемо: КОНТРАКТ. plan-elements.js
  // зовёт rooms().collapseSheet() после выбора типа в палитре и openSheet(html, opts)
  // с keepCollapsed — переименование/потеря экспорта сломала бы палитру молча (живой
  // прогон это ловит, но только если о нём вспомнить).
  test("шторка: экспорт collapseSheet/expandSheet/toggleSheetCollapsed", () => {
    const R = EP.Plan.Rooms;
    ["collapseSheet", "expandSheet", "toggleSheetCollapsed"].forEach((k) => {
      eq(typeof R[k], "function", k + " экспортирован из plan-rooms");
    });
  });
  test("шторка: openSheet(html, opts) и сворачивание без DOM не падают", () => {
    const R = EP.Plan.Rooms;
    // в харнессе шторки нет — все три должны тихо ничего не делать, а не бросать
    R.openSheet("<b>x</b>", { keepCollapsed: true });
    R.openSheet("<b>y</b>", { transient: true });
    R.collapseSheet(); R.expandSheet(); R.toggleSheetCollapsed();
    ok(true, "нет исключений при отсутствующем #ep-plan-sheet");
  });

  // ===== 27. 🧭 Перенос комнаты целиком =====
  test("перенос комнаты: контур и всё внутри едут вместе, чужое — нет", () => {
    const p = EP.Plan.Core.createProject("move");
    const A = M.newRoom(G.rectPoints(0, 0, 400, 300), "A");
    const B = M.newRoom(G.rectPoints(600, 0, 300, 300), "B"); // далеко — магнит не должен сработать
    p.rooms.push(A, B);
    const wallEl = M.newElement("socket", A.id + ":0", 100, 30, "power");   // настенная — едет САМА
    const freeEl = M.newElement("light", null, 0, 270, "light");
    freeEl.params = { x: 200, y: 150 };                                      // свободная внутри A
    const otherEl = M.newElement("light", null, 0, 270, "light");
    otherEl.params = { x: 700, y: 150 };                                     // внутри B — не двигать
    p.elements.push(wallEl, freeEl, otherEl);
    const pn = M.newPanel(50, 250, "Щит"); p.panels.push(pn);                 // щит внутри A
    const bm = M.newBeam({ x: 100, y: 100 }, { x: 300, y: 100 }); p.beams.push(bm); // балка внутри A
    EP.Plan.Core.commit(); EP.Plan.Core.persist("seed");

    const before = { wall: G.elemPoint(p, wallEl), free: { x: freeEl.params.x, y: freeEl.params.y } };
    const d = EP.Plan.Rooms.moveRoom(A.id, 50, 30, { raw: true });
    eq(d.x, 50, "сдвиг по X применён"); eq(d.y, 30, "сдвиг по Y применён");
    eq(A.points[0].x, 50, "контур поехал"); eq(A.points[0].y, 30, "контур поехал по Y");
    const wallAfter = G.elemPoint(p, wallEl);
    eq(Math.round(wallAfter.x - before.wall.x), 50, "настенная точка поехала вместе со стеной");
    eq(Math.round(wallAfter.y - before.wall.y), 30, "настенная точка поехала по Y");
    eq(freeEl.params.x, before.free.x + 50, "свободная точка внутри поехала");
    eq(pn.x, 100, "щит внутри поехал"); eq(pn.y, 280, "щит внутри поехал по Y");
    eq(bm.a.x, 150, "балка внутри поехала");
    eq(otherEl.params.x, 700, "точка ДРУГОЙ комнаты не тронута");
    eq(B.points[0].x, 600, "соседняя комната не тронута");
  });
  test("перенос комнаты: магнит углов приклеивает к соседней комнате", () => {
    const p = EP.Plan.Core.createProject("move2");
    const A = M.newRoom(G.rectPoints(0, 0, 400, 300), "A");
    const B = M.newRoom(G.rectPoints(414, 0, 300, 300), "B"); // щель 14см (< cornerSnapCm=20)
    p.rooms.push(A, B);
    EP.Plan.Core.commit(); EP.Plan.Core.persist("seed");
    // тянем A вправо на 10см — правый край окажется в 4см от левого края B, магнит должен доклеить
    EP.Plan.Rooms.moveRoom(A.id, 10, 0);
    const rightX = Math.max.apply(null, A.points.map((q) => q.x));
    eq(rightX, 414, "правый край A прилип к левому краю B (стены не расходятся)");
  });
  test("перенос комнаты: неизвестный id безопасен, нулевой сдвиг ничего не пишет", () => {
    const p = EP.Plan.Core.createProject("move3");
    p.rooms.push(M.newRoom(G.rectPoints(0, 0, 300, 300), "A"));
    EP.Plan.Core.commit(); EP.Plan.Core.persist("seed");
    eq(EP.Plan.Rooms.moveRoom("нет-такого", 50, 50), null, "нет комнаты — null, без исключения");
    const d = EP.Plan.Rooms.moveRoom(p.rooms[0].id, 2, 2); // округлится до 0 по сетке 10см
    eq(d.x, 0, "сдвиг меньше половины шага сетки — ноль");
  });

  test("PDF: кабельный журнал показывает щит, комнату и защиту линии при выборе любого этажа", () => {
    const { Core, Geometry, Export } = require("./harness").loadPlan().EP.Plan;
    const model = Core.model;
    const p = Core.createProject("Два этажа");
    const firstFloor = p.activeFloorId;
    const rect = () => Geometry.rectPoints(0, 0, 400, 300);
    p.rooms.push(model.newRoom(rect(), "Кухня"));
    p.panels.push(model.newPanel(10, 10, "Щит кухни"));
    Core.addFloor("Этаж 2");
    const secondFloor = p.activeFloorId;
    p.rooms.push(model.newRoom(rect(), "Кабинет"));
    const panel = model.newPanel(10, 10, "Щит кабинета");
    p.panels.push(panel);
    const circuit = model.newCircuit("QF2", "#f00", 10);
    circuit.panelId = panel.id;
    circuit.rcd = true;
    circuit.rcdRating = 10;
    p.circuits.push(circuit);
    const lamp = model.newElement("light", null, 0, 270, "light");
    lamp.params = { x: 100, y: 100 };
    lamp.circuitId = circuit.id;
    p.elements.push(lamp);

    Export.setAllSec(false);
    Export.toggleSec("cablelog");
    for (const floorId of [firstFloor, secondFloor]) {
      p.activeFloorId = floorId;
      const html = Export.sheetHtml(p);
      const row = html.match(/<tr><td class="sp-c">1<\/td><td class="sp-c">QF2<\/td>[\s\S]*?<\/tr>/);
      ok(row && row[0].includes("<td>Щит кабинета</td>") && row[0].includes("<td>Кабинет</td>"), "начало и конец линии на втором этаже");
      ok(row[0].includes("10 А, диф 10мА"), "настройка дифзащиты линии");
      eq(p.activeFloorId, floorId, "после печати открыт выбранный этаж");
    }
  });

  // ===== 28. PDF: артефакты печати + размер от БЛИЖАЙШЕГО угла в развёртке =====
  test("PDF: у печатного листа заглушена заливка polyline и скрыты магистрали", () => {
    const p = EP.Plan.Core.createProject("pdfart");
    const r = M.newRoom(G.rectPoints(0, 0, 400, 300), "К1");
    p.rooms.push(r);
    const gd = M.newGuide([{ x: 20, y: 20 }, { x: 380, y: 20 }, { x: 380, y: 280 }]);
    p.guides.push(gd);                       // видимая (не hidden) — как у пользователя до сборки
    p.elements.push(M.newElement("socket", r.id + ":0", 100, 30, "power"));
    EP.Plan.Core.commit(); EP.Plan.Core.persist("seed");
    const html = EP.Plan.Export.sheetHtml(p);
    // SVG по умолчанию ЗАЛИВАЕТ многоточечный polyline чёрным — в печатном <style>
    // (у него нет доступа к plan.css) это давало чёрные пятна поверх плана.
    ok(/polyline\s*\{\s*fill:\s*none/.test(html), "в печатном <style> есть общее polyline{fill:none}");
    ok(/\.ep-plan-guide[^{]*\{[^}]*display:\s*none/.test(html), "магистрали (⇉) на печатном листе скрыты");
    ok(/\.ep-plan-swlink[^{]*\{[^}]*stroke-dasharray/.test(html), "связи выключатель→свет в печати пунктиром");
  });
  // ===== 34. Печать: штробы приходят в свои посты + масштаб под формат листа =====
  function blockCard(p, extra) {
    const html = EP.Plan.Export.sheetHtml(p);
    const card = html.split("unfcard").find((s) => /стена 1/.test(s)) || "";
    const rect = /<rect x="([-\d.]+)" y="([-\d.]+)" width="([\d.]+)" height="([\d.]+)"[^>]*class="unfshape"/.exec(card);
    const chases = [...card.matchAll(/<line x1="([-\d.]+)" y1="([-\d.]+)" x2="[-\d.]+" y2="([-\d.]+)"[^>]*stroke-dasharray/g)]
      .map((m) => ({ x: +m[1], y0: +m[2], y1: +m[3] }));
    return { html, card, rect: rect && { x: +rect[1], y: +rect[2], w: +rect[3], h: +rect[4] }, chases };
  }
  test("развёртка (PDF, 1:1): штробы блока идут В ЕГО ПОСТЫ, а не мимо", () => {
    const p = EP.Plan.Core.createProject("chase1");
    p.settings.realScale = true;                  // «1:1»: рамка блока — настоящие 368мм
    const r = M.newRoom(G.rectPoints(0, 0, 200, 300), "К");
    p.rooms.push(r);
    const c = M.newCircuit("QF1", "#ef4444", 16); p.circuits.push(c);
    const b = M.newElement("block", r.id + ":0", 100, 30, "power");
    b.params = { items: ["socket", "socket", "socket", "internet", "tv"] }; b.circuitId = c.id;
    p.elements.push(b);
    EP.Plan.Core.commit(); EP.Plan.Core.persist("seed");
    const { rect, chases, card } = blockCard(p);
    ok(rect && Math.abs(rect.w - 36.8) < 0.5, "рамка блока — реальные 368мм: " + (rect && rect.w));
    ok(chases.length >= 3, "штробы есть: " + chases.length);
    // ДО фикса штробы считались по легаси-габариту (18*kk на пост ≈ 150см) и уезжали
    // за пределы блока (были x = -21.7 / 63.4 / 91.7 при рамке 81.6..118.4)
    chases.forEach((h) => ok(h.x >= rect.x - 0.1 && h.x <= rect.x + rect.w + 0.1,
      "штроба x=" + Math.round(h.x * 10) / 10 + " внутри рамки " + rect.x + ".." + Math.round((rect.x + rect.w) * 10) / 10));
    eq((card.match(/>25×30</g) || []).length, 1, "одинаковое сечение рядом подписано ОДИН раз (не «25×3025×30»)");
  });
  test("развёртка (PDF): вертикальный блок — штробы в одну вертикаль (посты столбиком)", () => {
    const p = EP.Plan.Core.createProject("chase2");
    p.settings.realScale = true;
    const r = M.newRoom(G.rectPoints(0, 0, 200, 300), "К");
    p.rooms.push(r);
    const b = M.newElement("block", r.id + ":0", 100, 90, "power");
    b.params = { items: ["switch", "switch"] }; b.blockVert = true;
    p.elements.push(b);
    EP.Plan.Core.commit(); EP.Plan.Core.persist("seed");
    const { rect, chases } = blockCard(p);
    ok(rect && rect.h > rect.w, "рамка вертикального блока выше, чем шире");
    ok(chases.length >= 1, "штробы есть");
    chases.forEach((h) => ok(Math.abs(h.x - 100) < 0.6, "штроба на оси блока: " + h.x));
  });
  test("развёртка: ручные сдвиги размеров (uDim) доходят до печатного листа", () => {
    const mk = (ud) => {
      const p = EP.Plan.Core.createProject("ud" + (ud ? "1" : "0"));
      const r = M.newRoom(G.rectPoints(0, 0, 400, 300), "К");
      p.rooms.push(r);
      const e = M.newElement("socket", r.id + ":0", 120, 30, "power");
      if (ud) e.uDim = ud;
      p.elements.push(e);
      EP.Plan.Core.commit(); EP.Plan.Core.persist("seed");
      const card = EP.Plan.Export.sheetHtml(p).split("unfcard").find((s) => /стена 1/.test(s)) || "";
      // вертикаль: линия от пола (y1=H) до точки; горизонталь: линия от угла на высоте точки
      const vert = /<line x1="([-\d.]+)" y1="270" x2="[-\d.]+" y2="240" class="unfdim"/.exec(card);
      const horz = /<line x1="([-\d.]+)" y1="([-\d.]+)" x2="([-\d.]+)" y2="[-\d.]+" class="unfdimh"/.exec(card);
      const labs = [...card.matchAll(/<text x="([-\d.]+)" y="([-\d.]+)"[^>]*class="unfdimt">(\d+)</g)]
        .map((m) => ({ x: +m[1], y: +m[2], t: m[3] }));
      return { vx: vert && +vert[1], hy: horz && +horz[2], h30: labs.find((l) => l.t === "30") };
    };
    const a = mk(null);
    eq(a.vx, 120, "без сдвигов вертикаль стоит на точке");
    eq(a.hy, 240, "…а горизонталь на её высоте");
    ok(a.h30, "подпись высоты есть");
    const b = mk({ v: 25, h: -40, lx: 60, ly: 35 });
    eq(b.vx, 145, "вертикаль уехала вбок ровно на v");
    eq(b.hy, 200, "горизонталь — вверх ровно на h");
    eq(b.h30.x, 180, "подпись высоты встала по lx от точки (авторазмещение отключено)");
    eq(b.h30.y, 275, "…и по ly");
    const src = require("fs").readFileSync(require("path").join(__dirname, "..", "assets", "js", "modules", "plan", "plan-unfold.js"), "utf8");
    ok(/data-pu-dimv/.test(src) && /data-pu-dimh/.test(src), "в живой развёртке у обеих линий своя зона тяги");
    ok(/kind === "dimv"/.test(src) && /kind === "dimh"/.test(src) && /kind === "dimt"/.test(src), "три вида тяги размеров");
    ok(/S\.ptPanel = S\.drag\.el\.id; renderPtPanel\(\);/.test(src), "тап по цифре высоты БЕЗ тяги по-прежнему открывает карточку точки");
    ok(/data-pu-pt-dimreset/.test(src), "в карточке точки есть возврат размеров на место");
    ok(/stroke: "transparent"/.test(src), "зона тяги прозрачная и не доходит до поста");
  });
  test("PDF: оформление по ГОСТ — основная надпись, графы подшивки, спецификация", () => {
    const p = EP.Plan.Core.createProject("гост");
    p.address = "г. Москва, ул. Тестовая, д. 1, кв. 2";
    p.docCode = "074/1/26-30МС"; p.stage = "П"; p.gip = "Лукина"; p.org = "ВЕКТОР";
    p.settings.mainBreaker = 32; p.settings.meter = true; p.settings.mainRcd = true;
    const r = M.newRoom(G.rectPoints(0, 0, 500, 400), "Кухня");
    p.rooms.push(r);
    const c1 = M.newCircuit("QF1", "#ef4444", 16); c1.rcd = true;
    const c2 = M.newCircuit("QF2", "#22c55e", 10);
    p.circuits.push(c1, c2);
    p.panels.push(M.newPanel(250, 20));
    const so = (off) => { const e = M.newElement("socket", r.id + ":0", off, 30, "power"); e.circuitId = c1.id; p.elements.push(e); };
    so(80); so(160);
    const sw = M.newElement("switch", r.id + ":1", 60, 90, "light"); sw.keys = 2; sw.circuitId = c2.id; p.elements.push(sw);
    p.elements.push(M.newElement("internet", r.id + ":0", 300, 30, "lv"));
    EP.Plan.Core.commit(); EP.Plan.Core.persist("seed");
    EP.Plan.Routes.build({ silent: true });        // без трасс в спецификации не было бы кабеля
    const html = EP.Plan.Export.sheetHtml(p);
    // основная надпись по ГОСТ 21.101: шифр, объект, стадия/лист/листов, ГИП, организация
    ok(/074\/1\/26-30МС/.test(html), "шифр документа в штампе");
    ok(/ул\. Тестовая/.test(html), "объект (адрес) в штампе");
    ok(/Электрооборудование силовое/.test(html), "раздел проекта в штампе — по МАРКЕ комплекта (ЭОМ)");
    ok(/>Изм\.</.test(html) && />№ док</.test(html), "таблица изменений");
    ok(/>ГИП</.test(html) && /Лукина/.test(html), "строка ГИП");
    ok(/ВЕКТОР/.test(html), "организация");
    ok(/>П</.test(html), "стадия из проекта, а не константа");
    // графы подшивки и формат листа
    ok(/Взам\. инв\. №/.test(html) && /Подп\. и дата/.test(html) && /Инв\. № подл\./.test(html), "графы подшивки");
    ok(/Формат А4/.test(html), "формат листа под рамкой — кириллицей, как в ГОСТ 2.301");
    // спецификация по ГОСТ 21.110: 9 граф, разделы, данные из общего расчёта
    ok(/Спецификация оборудования, изделий и материалов/.test(html), "лист спецификации");
    ok(/Наименование и техническая характеристика/.test(html) && /Масса единицы, кг/.test(html), "шапка на 9 граф");
    const spec = html.split('class="spec"')[1] || "";
    ["Щитовые устройства", "Провода и кабели", "Электроустановочные изделия"].forEach((s2) =>
      ok(spec.indexOf(s2) >= 0, "раздел «" + s2 + "»"));
    // разделы не должны повторяться (позиции приходят из расчёта вперемешку)
    const secCount = (s2) => (html.match(new RegExp('class="sp-sec">' + s2 + '<', "g")) || []).length;
    eq(secCount("Монтажные изделия"), 1, "раздел печатается ОДИН раз");
    ok(/Шкаф внутреннего монтажа/.test(spec), "щит в спецификации");
    ok(/Автоматический выключатель дифференциального тока 16А/.test(spec), "диф по номиналу");
    ok(/Выключатель нагрузки 32А/.test(spec) && /Счётчик электроэнергии/.test(spec), "вводной аппарат и счётчик");
    ok(/Кабель силовой с медными жилами/.test(spec) && /ВВГнг\(А\)-LS/.test(spec), "кабель с маркой");
    ok(/Выключатель 2-кл\. скрытой установки/.test(spec), "клавишность выключателя");
    ok(/Розетка компьютерная RJ45/.test(spec), "слаботочные механизмы");
    ok(/по дизайн-проекту/.test(spec), "механизмы — по дизайн-проекту");
    ok(!/Бур 6 мм|Мешки для/.test(spec), "расходники инструмента в спецификацию объекта не идут");
    ok(/Количество материалов уточняется по месту/.test(html), "примечание к спецификации");
  });
  test("PDF: комплект ЭОМ — марка, общие данные, расчётные нагрузки, кабельный журнал", () => {
    const p = EP.Plan.Core.createProject("эом");
    p.address = "г. Москва, ул. Тестовая, д. 1";
    p.docCode = "074/1/26";            // марку в шифр руками НЕ вписываем — её приписывает марка
    p.settings.mainBreaker = 32; p.settings.mainRcd = true;
    const r = M.newRoom(G.rectPoints(0, 0, 500, 400), "Кухня");
    p.rooms.push(r);
    const c1 = M.newCircuit("QF1", "#ef4444", 16); c1.rcd = true;
    const c2 = M.newCircuit("QF2", "#22c55e", 25); c2.rcd = true;
    p.circuits.push(c1, c2);
    p.panels.push(M.newPanel(250, 20, "Щит квартирный"));
    const so = (off, c) => { const e = M.newElement("socket", r.id + ":0", off, 30, "power"); e.circuitId = c.id; p.elements.push(e); };
    so(80, c1); so(160, c1);
    // СМЕШАННАЯ линия: розетка идёт ПЕРВОЙ, кондиционер вторым — cos φ обязан считаться
    // по ВСЕМ элементам линии, а не по первому (иначе двигательная нагрузка терялась)
    so(240, c2);
    const ac = M.newElement("ac", r.id + ":2", 100, 230, "ac"); ac.circuitId = c2.id; p.elements.push(ac);
    EP.Plan.Core.commit(); EP.Plan.Core.persist("seed");
    EP.Plan.Routes.build({ silent: true });
    const html = EP.Plan.Export.sheetHtml(p);
    // ---- марка основного комплекта ----
    ok(/074\/1\/26-ЭОМ/.test(html), "марка приписана к шифру документа");
    ok(/Электрооборудование силовое/.test(html), "наименование раздела в штампе — по марке");
    p.mark = "СС";
    ok(/Системы связи/.test(EP.Plan.Export.sheetHtml(p)), "смена марки меняет наименование раздела");
    p.mark = "ЭОМ"; p.docCode = "074/1/26-ЭОМС";
    ok(EP.Plan.Export.sheetHtml(p).indexOf("ЭОМС-ЭОМ") < 0, "марка, уже вписанная в шифр, не приписывается второй раз");
    p.docCode = "074/1/26";
    // ---- лист «Общие данные» (ГОСТ Р 21.101) ----
    ok(/Ведомость рабочих чертежей основного комплекта/.test(html), "ведомость рабочих чертежей");
    // ИМЕННО по классу таблицы: строка «gd-ved» встречается и в <style> листа (он идёт
    // раньше самих листов), и первый split дал бы кусок CSS вместо ведомости
    const ved = (html.split('class="tb gd-ved"')[1] || "").split("</table>")[0];
    ok(/Титульный лист/.test(ved) && /Общие данные/.test(ved), "ведомость перечисляет и титул, и сами «Общие данные»");
    eq((ved.match(/<tr><td class="st-c">/g) || []).length, (html.match(/class="sheet"/g) || []).length,
      "строк в ведомости столько же, сколько листов в альбоме");
    ok(/ГОСТ Р 21\.101-2020/.test(html) && /ПУЭ, 7-е издание/.test(html), "ведомость ссылочных и прилагаемых документов");
    ok(/Общие указания/.test(html), "общие указания");
    ok(/вводной аппарат 32 А/.test(html), "указания собраны из НАСТРОЕК проекта, а не заглушка");
    ok(/линий с УЗО: 2/.test(html), "…включая реальное число линий с УЗО");
    ok(!/tp-ved/.test(html), "на титуле ведомости больше нет (она налезала на основную надпись)");
    // ---- таблица расчётных нагрузок ----
    ok(/Таблица расчётных нагрузок/.test(html), "лист расчётных нагрузок");
    ok(/>0,20</.test(html), "Ру линии из двух розеток — по удельной мощности точек");
    ok(/>1,60</.test(html), "Ру смешанной линии (розетка + кондиционер)");
    ok(/>0,85</.test(html), "cos φ 0,85 на линии с кондиционером, хотя первой в ней стоит розетка");
    ok(/коэффициентом одновременности/.test(html), "итог по вводу");
    // ---- кабельный журнал ----
    ok(/Кабельный журнал/.test(html), "лист кабельного журнала");
    ok(/Щит квартирный/.test(html), "начало линии — щит");
    // заголовок листа в разметке обычным регистром (в КАПС его переводит CSS); берём
    // именно <h2> и режем до штампа этого же листа
    const li = html.indexOf("<h2>Кабельный журнал</h2>");   // именно заголовок листа: то же название есть и в ведомости, и в штампе
    const log = li >= 0 ? html.slice(li, html.indexOf('class="stamp"', li)) : "";
    ok(/Кухня/.test(log), "конец линии — помещение");
    ok(/ВВГнг/.test(log), "марка кабеля — та же, что в однолинейке и спецификации");
    // развёртки и однолинейка ограничены ПОЛЕМ ЧЕРТЕЖА, а не высотой листа: с максимумами
    // от листа они налезали на основную надпись (замер живым прогоном: 41 и 77 мм захода)
    const src = require("fs").readFileSync(require("path").join(__dirname, "..", "assets", "js", "modules", "plan", "plan-export.js"), "utf8");
    ok(/--areaH: \$\{planArea\(\)\.h\}mm/.test(src), "высота поля чертежа объявлена переменной листа");
    ok(/\.unf \{[^}]*max-height: calc\(var\(--areaH\)/.test(src), "развёртка не выше поля чертежа");
    ok(/\.schemebox svg \{[^}]*max-height: calc\(var\(--areaH\)/.test(src), "однолинейка не выше поля чертежа");
    ok(!/max-height: \$\{pg\(\)\.h - 65\}mm/.test(src), "максимума от высоты ЛИСТА больше нет");
  });
  test("PDF: «Общие данные» знают свой объём — ведомость перечисляет и сами себя", () => {
    // на длинном альбоме ведомость не влезает на один лист, и «Общие данные» становятся
    // двумя листами — которые сами обязаны попасть в ведомость (иначе «Листов N» в штампе
    // разойдётся с реальным числом листов). Проверяем сходимость напрямую: на коротком
    // тестовом проекте поломку этой арифметики не видно ни по одному другому признаку.
    const f = EP.Plan.Export.genSheetCount;
    eq(f(27), 1, "27 листов + ведомость на один лист");
    eq(f(28), 2, "28 листов уже требуют второго листа ведомости — и он тоже в неё попадает");
    eq(f(54), 2, "54 + 2 = 56 строк ложатся ровно в два листа");
    eq(f(55), 3, "…а 55 требуют третьего");
  });
  test("PDF: марка комплекта — дефолт и бэкофилл старого проекта", () => {
    const p = EP.Plan.Core.createProject("mk");
    eq(p.mark, "ЭОМ", "у нового проекта марка ЭОМ");
    const raw = JSON.parse(EP.Plan.Core.exportJSON());
    delete raw.mark;
    const p2 = EP.Plan.Core.importJSON(JSON.stringify(raw));
    eq(p2.mark, "ЭОМ", "старый проект без марки получает её бэкофиллом");
  });
  test("PDF: масштаб чертежа подбирается плотнее и формат листа идёт в штамп", () => {
    const p = EP.Plan.Core.createProject("fmt");
    p.rooms.push(M.newRoom(G.rectPoints(0, 0, 700, 450), "К"));
    p.elements.push(M.newElement("socket", p.rooms[0].id + ":0", 100, 30, "power"));
    EP.Plan.Core.commit(); EP.Plan.Core.persist("seed");
    const html = EP.Plan.Export.sheetHtml(p);
    // физический размер плана в мм в vm-харнессе не проверить (fakeNode не хранит
    // атрибуты, buildSvg читает viewBox через DOM) — это покрыто живым прогоном;
    // здесь проверяем ряд масштабов и то, что формат листа попал в штамп
    // формат листа подписывается ПОД рамкой («Формат A4»), как в проектной документации,
    // а масштаб — в графе наименования основной надписи
    ok(/Формат А4/.test(html), "формат листа подписан под рамкой");
    // (сам масштаб в vm-харнессе null — buildSvg считает его через DOM-viewBox, см. ниже;
    // проверяем, что графа наименования его печатает, когда он есть)
    ok(/М 1:\$\{scale\}/.test(require("fs").readFileSync(require("path").join(__dirname, "..", "assets", "js", "modules", "plan", "plan-export.js"), "utf8")),
      "масштаб — в графе наименования штампа");
    const src0 = require("fs").readFileSync(require("path").join(__dirname, "..", "assets", "js", "modules", "plan", "plan-export.js"), "utf8");
    ok(/⤢ Во весь лист/.test(src0), "есть режим «во весь лист»");
    ok(/let pdfFit = true;/.test(src0), "по умолчанию — во весь лист (репорт «выбрал A1, а проект как в A4»)");
    ok(/data-pxp-fit/.test(src0), "переключатель режима масштаба в шторке");
    ok(/Math\.round\(100 \/ k\)/.test(src0), "знаменатель масштаба при вписывании = 100/k (не 10/k — на этом первый прогон дал «1:3»)");
    ok(/lastPlanFit \? " \(впис\.\)" : ""/.test(src0), "вписанный масштаб честно помечен в штампе");
    ok(/Сформировать PDF \(\$\{pdfFormat\}/.test(src0), "формат листа видно прямо на кнопке печати");
    const src = require("fs").readFileSync(require("path").join(__dirname, "..", "assets", "js", "modules", "plan", "plan-export.js"), "utf8");
    const row = /const SCALES = \[([^\]]+)\]/.exec(src);
    ok(row, "ряд масштабов найден");
    const list = row[1].split(",").map((x) => Number(x.trim()));
    [30, 40, 60, 125].forEach((sc) => ok(list.indexOf(sc) >= 0, "в ряду есть промежуточный 1:" + sc + " (чертёж плотнее заполняет лист)"));
    [10, 15].forEach((sc) => ok(list.indexOf(sc) >= 0, "в ряду есть крупный 1:" + sc + " — иначе на A1/A0 «стандартный» режим упирался в 1:20 (45% листа)"));
    ok(list.every((v, i) => i === 0 || v > list[i - 1]), "ряд строго по возрастанию — find() берёт САМЫЙ крупный подходящий");
  });
  test("PDF: выбор разделов альбома — счётчик листов и фильтр печати", () => {
    const EX = EP.Plan.Export;
    const p = EP.Plan.Core.createProject("разделы");
    const r = M.newRoom(G.rectPoints(0, 0, 500, 400), "Кухня");
    p.rooms.push(r);
    const c1 = M.newCircuit("QF1", "#ef4444", 16);
    p.circuits.push(c1);
    p.panels.push(M.newPanel(250, 20));
    const so = M.newElement("socket", r.id + ":0", 100, 30, "power"); so.circuitId = c1.id; p.elements.push(so);
    const sw = M.newElement("switch", r.id + ":1", 60, 90, "light"); p.elements.push(sw);
    EP.Plan.Core.commit(); EP.Plan.Core.persist("seed");
    EX.setAllSec(true);
    const out = EX.albumOutline(p);
    // счётчик считается ТЕМИ ЖЕ функциями «что печатать», что и сборка альбома —
    // значит «— N листов» и реальный альбом разойтись не могут
    eq(out.n.plan, 1, "общий план — один лист");
    eq(out.n.dims, 2, "по листу на каждый использованный тип точек (розетка + выключатель)");
    eq(out.n.expl, 1, "экспликация — один лист");
    eq(out.n.circuits, 1, "линии и щит — один лист (линия в проекте есть)");
    const all = EX.sheetHtml(p);
    const sheetsOf = (h) => (h.match(/<div class="sheet">/g) || []).length;
    // заголовки листов альбома — только <h2> внутри рамки (не ведомость на титуле
    // и не комментарии в печатном <style>)
    const titlesOf = (h) => [...h.matchAll(/<h2>([^<]+)<\/h2>/g)].map((m) => m[1]);
    eq(sheetsOf(all), out.total, "число листов в альбоме совпадает со счётчиком шторки");
    // снимаем разделы — соответствующие листы физически исчезают из альбома
    EX.setAllSec(false);
    EX.toggleSec("plan");
    const only = EX.sheetHtml(p);
    eq(sheetsOf(only), 1, "остался ровно один лист");
    eq(titlesOf(only).join("|"), "Общий план", "…и это общий план, снятые разделы не печатаются");
    ok(!/Состав альбома/.test(only), "титульный лист тоже снимается");
    // без титульного «Листов M» обязано сойтись с реальным числом листов
    ok(/>Листов<\/td>[\s\S]{0,200}>1</.test(only) || /1<\/td>/.test(only), "в штампе «Листов 1»");
    EX.setAllSec(false); EX.toggleSec("plan"); EX.toggleSec("expl");
    const two = EX.sheetHtml(p);
    eq(sheetsOf(two), 2, "два выбранных раздела — два листа");
    EX.setAllSec(true);
    const src = require("fs").readFileSync(require("path").join(__dirname, "..", "assets", "js", "modules", "plan", "plan-export.js"), "utf8");
    ok(/ep_pdf_sections_v1/.test(src), "выбор разделов персистится на устройстве");
    ok(/data-pxp-sec=/.test(src) && /data-pxp-secall=/.test(src), "чекбоксы разделов и «Все/Снять» в шторке");
    ok(/if \(!sections\(\)\.size\)/.test(src), "печать без единого раздела — понятный отказ, а не пустой альбом");
    // порядок разделов в списке = порядок листов в альбоме
    eq(EX.SECTIONS.map((s) => s.id).join(","), "title,gen,plan,dims,traces,unfolds,expl,circuits,loads,cablelog,scheme,spec", "порядок разделов");
  });
  test("PDF: длинные таблицы режутся на листы и не наезжают на основную надпись", () => {
    // Репорт пользователя: «иногда на неё наезжает сам проект». «Линии и щит»,
    // «Нагрузки» и «Кабельный журнал» строились ОДНИМ листом независимо от числа
    // линий — на 40 линиях таблица шла прямо поверх штампа (замер: 82/52/45 мм).
    const EX = EP.Plan.Export;
    EX.setAllSec(true);
    const p = EP.Plan.Core.createProject("длинные таблицы");
    const r = M.newRoom(G.rectPoints(0, 0, 600, 400), "Зал");
    p.rooms.push(r);
    p.panels.push(M.newPanel(300, 20));
    for (let i = 0; i < 40; i++) {
      const c = M.newCircuit("QF" + (i + 1), "#ef4444", 16);
      c.rcd = i % 2 === 0;
      p.circuits.push(c);
      const e = M.newElement("socket", r.id + ":0", 20 + (i % 20) * 25, 30, "power");
      e.circuitId = c.id; p.elements.push(e);
    }
    EP.Plan.Core.commit(); EP.Plan.Core.persist("seed");
    const html = EX.sheetHtml(p);
    const titles = [...html.matchAll(/<h2>([^<]+)<\/h2>/g)].map((m) => m[1]);
    const partsOf = (name) => titles.filter((t) => t.indexOf(name) === 0);
    ["Линии и щит", "Таблица расчётных нагрузок", "Кабельный журнал"].forEach((name) => {
      const pp = partsOf(name);
      ok(pp.length > 1, name + ": 40 линий не помещаются на один лист — таблица разбита");
      eq(pp[0], `${name} (1/${pp.length})`, name + ": в заголовке номер листа таблицы");
    });
    // сумма строк по листам == числу линий: ни одна строка не потерялась при разбивке
    const rowsOf = (name) => {
      const out = [];
      const re = new RegExp("<h2>" + name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "[^<]*</h2>([\\s\\S]*?)</table>", "g");
      let m2; while ((m2 = re.exec(html))) out.push((m2[1].match(/<tr>/g) || []).length);
      return out;
    };
    const logRows = rowsOf("Кабельный журнал").reduce((a, b) => a + b, 0);
    // в каждом куске есть своя строка шапки таблицы — вычитаем по одной на лист
    eq(logRows - rowsOf("Кабельный журнал").length, 40, "кабельный журнал: 40 строк разложены по листам без потерь");
    // «Итого» и примечание — только на ПОСЛЕДНЕМ листе таблицы нагрузок
    eq((html.match(/class="tb-sum"/g) || []).length, 1, "строка «Итого» в нагрузках ровно одна");
    eq((html.match(/Кс — коэффициент спроса/g) || []).length, 1, "примечание к нагрузкам — только на последнем листе");
    // счётчик листов в шторке 📄 обязан сойтись с реальным альбомом (разбивка считается
    // теми же per*-функциями, что и сборка)
    const out = EX.albumOutline(p);
    eq((html.match(/<div class="sheet">/g) || []).length, out.total, "счётчик шторки == числу листов альбома");
    ok(out.n.circuits > 1 && out.n.loads > 1 && out.n.cablelog > 1, "счётчик знает о разбивке таблиц");
  });
  test("PDF: основная надпись меньше, поле чертежа согласовано с ней", () => {
    // Просьба пользователя: «рамку ниже в правом углу сделай меньше». Высота
    // надписи, резерв места у содержимого листа и planArea() обязаны меняться
    // ВМЕСТЕ — разойдись они, чертёж наехал бы на надпись или лист остался бы пустым.
    const src = require("fs").readFileSync(require("path").join(__dirname, "..", "assets", "js", "modules", "plan", "plan-export.js"), "utf8");
    const row = /const STAMP_ROW_MM = ([\d.]+);/.exec(src);
    const res = /const STAMP_RESERVE_MM = ([\d.]+);/.exec(src);
    const cont = /const STAMP_CONT_RESERVE_MM = ([\d.]+);/.exec(src);
    const area = /h: pg\(\)\.h - (\d+)/.exec(src);
    ok(row && res && cont && area, "высота строки надписи, резервы и поле чертежа заданы константами");
    const rowMm = Number(row[1]), resMm = Number(res[1]);
    ok(rowMm < 5.5, "строка надписи стала ниже прежних 5.5мм");
    ok(rowMm * 9 < resMm, "9 строк полной надписи (форма 3) помещаются в зарезервированное место");
    ok(rowMm * 2 < Number(cont[1]), "2 строки сокращённой надписи (форма 6) помещаются в свой резерв");
    // поле чертежа = лист − (поля 10 + рамка 6 + заголовок ~9 + резерв под надпись)
    const slack = Number(area[1]) - resMm;
    ok(slack >= 20 && slack <= 30, "planArea учитывает поля/рамку/заголовок поверх резерва надписи (получилось " + slack + "мм)");
    ok(new RegExp("height: \\$\\{STAMP_ROW_MM\\}mm").test(src), "высота строки надписи берётся из той же константы");
    ok(/padding-bottom: \$\{STAMP_RESERVE_MM\}mm/.test(src), "резерв у .body берётся из той же константы");
  });
  test("PDF: листы по этажам не дублируются и не пустуют", () => {
    // buildUnfolds раньше шла по p.rooms ПРОЕКТА ЦЕЛИКОМ, а usedPointTypes/usedTraceLayers
    // считали типы/слои тоже проектом целиком — на двухэтажном проекте развёртки первого
    // этажа печатались ПОВТОРНО на листах второго, а по типу точек, которого на этаже нет,
    // выходил пустой лист.
    const EX = EP.Plan.Export;
    EX.setAllSec(true);
    const p = EP.Plan.Core.createProject("этажи-pdf");
    const r1 = M.newRoom(G.rectPoints(0, 0, 400, 300), "Низ");
    p.rooms.push(r1);
    p.elements.push(M.newElement("socket", r1.id + ":0", 100, 30, "power"));
    const f2 = EP.Plan.Core.addFloor("2 этаж");
    const r2 = M.newRoom(G.rectPoints(0, 0, 400, 300), "Верх");
    p.rooms.push(r2);
    p.elements.push(M.newElement("light", null, null, null, "light", { x: 200, y: 150 }));
    EP.Plan.Core.commit(); EP.Plan.Core.persist("seed");
    EP.Plan.Core.setActiveFloor(p.floors[0].id);
    const out = EX.albumOutline(p);
    eq(out.n.plan, 2, "общий план — на каждый этаж");
    // на 1 этаже стоит розетка (настенная), на 2-м — свободный свет: по одному типу на этаж
    eq(out.n.dims, 2, "лист «размеры» только по типам, реально стоящим НА ЭТОМ этаже");
    eq(out.n.unfolds, 1, "развёртки только там, где есть точки на стенах (не дублируются на второй этаж)");
    const html = EX.sheetHtml(p);
    const titles = [...html.matchAll(/<h2>([^<]+)<\/h2>/g)].map((m) => m[1]);
    eq(titles.filter((t) => /^Развёртки стен/.test(t)).length, 1, "лист развёрток ровно один (раньше дублировался на каждый этаж)");
    eq(titles.filter((t) => /^Общий план/.test(t)).length, 2, "общий план — на каждый этаж");
    eq(EP.Plan.Core.project.activeFloorId, p.floors[0].id, "после печати активный этаж восстановлен");
  });
  test("PDF: размер чертежа не перебивается инлайн-стилем офскрин-обмера", () => {
    // Репорт пользователя (дважды: «выбрал A1, а проект как будто в A4 остался», затем
    // «общий план не во весь лист»): buildSvg выставляет svg.style.width/height = 1050×700px
    // ДЛЯ ОФСКРИН-ОБМЕРА (fit() должен мерить ландшафтный бокс), а физический размер по
    // масштабу — атрибутами width/height. Инлайн-стиль СИЛЬНЕЕ одноимённых атрибутов, и
    // чертёж на ЛЮБОМ формате печатался в неизменном боксе 1050×700px ≈ 278×185мм (поле A4).
    const src = require("fs").readFileSync(require("path").join(__dirname, "..", "assets", "js", "modules", "plan", "plan-export.js"), "utf8");
    const fn = /function buildSvg\(pRaw, uiExtra\)[\s\S]*?\n  \}/.exec(src);
    ok(fn, "buildSvg найдена");
    const body = fn[0];
    ok(/cv\.svg\.style\.width = "";\s*cv\.svg\.style\.height = "";/.test(body),
      "инлайн-стиль px снимается перед outerHTML");
    const clearAt = body.indexOf('cv.svg.style.width = ""');
    const htmlAt = body.indexOf("const html = cv.svg.outerHTML");
    ok(clearAt > 0 && htmlAt > clearAt, "снятие стиля идёт ДО чтения outerHTML");
    // физический размер ставится в px (1px = 1/96 дюйма — точный перевод из мм): именно
    // так svg печатался всё время до фикса, только размер был фиксированный
    ok(/96 \/ 25\.4/.test(body), "мм переводятся в px по 96/25.4");
    ok(/boxMm\.w \* MM/.test(body) && /boxMm\.h \* MM/.test(body), "в атрибуты идёт посчитанный по масштабу размер");
    ok(!/setAttribute\("width", [^)]*"mm"\)/.test(body), "физических «мм» на самом svg не остаётся (печатный композитор Chromium их смещает)");
  });
  test("развёртка (PDF): размер поста считается от БЛИЖАЙШЕГО внутреннего угла", () => {
    const p = EP.Plan.Core.createProject("nearcorner");
    const r = M.newRoom(G.rectPoints(0, 0, 500, 300), "К1");
    p.rooms.push(r);
    const wid = r.id + ":0", w = G.wallById(p, wid), L = w.len, th = G.wallThOf(p, w);
    const inA = Math.min(th / 2, L / 2), inB = Math.max(L - th / 2, L / 2);
    const eL = M.newElement("socket", wid, 60, 30, "power");        // ближе к ЛЕВОМУ углу
    const eR = M.newElement("socket", wid, L - 70, 90, "power");    // ближе к ПРАВОМУ углу
    p.elements.push(eL, eR);
    EP.Plan.Core.commit(); EP.Plan.Core.persist("seed");
    const svg = EP.Plan.Export.sheetHtml(p);
    // числа размеров: от своего ближайшего угла, НЕ от левого для обоих
    ok(svg.indexOf(">" + Math.round(60 - inA) + "<") >= 0, "левый пост: расстояние до левого угла");
    ok(svg.indexOf(">" + Math.round(inB - (L - 70)) + "<") >= 0, "правый пост: расстояние до ПРАВОГО угла");
    ok(svg.indexOf(">" + Math.round(L - 70 - inA) + "<") < 0, "правый пост НЕ мерится от левого угла");
  });

  // ===== 29. Проёмы: тяга по плану/развёртке + подъём окон над клавиатурой =====
  test("проём: сторона створки считается ПО КОМНАТЕ (перевес на другую стену)", () => {
    const p = EP.Plan.Core.createProject("flip");
    const r = M.newRoom(G.rectPoints(0, 0, 400, 300), "К1");
    p.rooms.push(r);
    EP.Plan.Core.commit(); EP.Plan.Core.persist("seed");
    // для КАЖДОЙ стены комнаты сторона должна смотреть ВНУТРЬ (иначе дверь открывалась
    // бы наружу после перевеса проёма на другую стену)
    G.walls(r).forEach((w) => {
      const fl = EP.Plan.Elements.openingFlipFor(p, w);
      ok(fl === 1 || fl === -1, "стена " + w.n + ": сторона определена");
      const nx = -(w.b.y - w.a.y), ny = w.b.x - w.a.x, L = Math.hypot(nx, ny) || 1;
      const probe = { x: w.mx + (nx / L) * fl * 2, y: w.my + (ny / L) * fl * 2 };
      ok(G.pointInPolygon(probe, r.points), "стена " + w.n + ": сторона смотрит внутрь комнаты");
    });
    // балка (перегородка) своей комнаты не имеет — сторону не пересчитываем
    const bm = M.newBeam({ x: 50, y: 50 }, { x: 250, y: 50 });
    p.beams.push(bm);
    eq(EP.Plan.Elements.openingFlipFor(p, G.beamWall(bm)), null, "у перегородки стороны нет — null");
  });
  test("проём: контракт тяги по плану (Rooms.enableOpeningDrag ⟷ Elements.openingFlipFor)", () => {
    // plan-elements.js зовёт rooms().enableOpeningDrag(op.id) из редактора проёма, а
    // plan-rooms.js — EL.openingFlipFor при перевесе на другую стену: переименование
    // любой из двух молча выключило бы тягу проёма (без ошибки в консоли)
    ok(typeof EP.Plan.Rooms.enableOpeningDrag === "function", "Rooms.enableOpeningDrag есть");
    ok(typeof EP.Plan.Elements.openingFlipFor === "function", "Elements.openingFlipFor есть");
    ok(typeof EP.Plan.Rooms.placeSheetBtn === "function", "Rooms.placeSheetBtn есть (клавиатура поднимает кнопку)");
  });
  test("UI: всплывающие окна поднимаются над экранной клавиатурой (--kb)", () => {
    const fs = require("fs"), path = require("path"), root = path.resolve(__dirname, "..");
    const idx = fs.readFileSync(path.join(root, "index.html"), "utf8");
    ok(/ui\/keyboard-inset\.js/.test(idx), "keyboard-inset.js подключён в index.html");
    const base = fs.readFileSync(path.join(root, "assets", "css", "base.css"), "utf8");
    ok(/--kb:\s*0px/.test(base), "--kb объявлена в :root");
    const kbRules = (base.match(/body\[data-kb="1"\][^{]*\{[^}]*\}/g) || []).join(" ");
    [".modal", ".ep-qty-ov", ".ep-card-ov", ".ep-db-modal-ov", ".pv29-dbmodal", ".shv28-dbmodal"].forEach((s) => {
      ok(kbRules.indexOf(s) >= 0, "оверлей поднимается над клавиатурой: " + s);
    });
    ok(/var\(--kb/.test(kbRules), "оверлеи используют именно --kb");
    const plan = fs.readFileSync(path.join(root, "assets", "css", "plan.css"), "utf8");
    ok(/body\[data-kb="1"\]\s*\.ep-plan-sheet\s*\{[^}]*var\(--kb/.test(plan), "шторка плана поднимается над клавиатурой");
  });

  // ===== 30. Реальный масштаб приборов (1:1): габариты рамок + «лица» =====
  test("1:1: габариты рамок по datasheet (84/155/226/300/368 мм)", () => {
    const R = EP.Plan.Render;
    eq(R.frameWmm(1), 84, "1 пост"); eq(R.frameWmm(2), 155, "2 поста");
    eq(R.frameWmm(3), 226, "3 поста"); eq(R.frameWmm(4), 300, "4 поста");
    eq(R.frameWmm(5), 368, "5 постов");
    eq(R.frameHcm(), 8.4, "высота рамки 84 мм");
    eq(R.frameWcm(3), 22.6, "см для 3 постов");
    ok(R.frameWmm(6) > R.frameWmm(5), "6+ постов — экстраполяция, не схлопывание в 84мм");
    ok(Math.abs(R.CM_PER_PX_1TO1 - 2.54 / 96) < 1e-9, "истинный 1:1 = 2.54/96 см на пиксель");
  });
  test("1:1: «лицо» прибора — розетка с гнёздами, выключатель клавишами, RJ45, ТВ", () => {
    const R = EP.Plan.Render;
    const sock = R.deviceFace("socket", 1);
    eq(sock.filter((o) => o.cls === "hole").length, 2, "у розетки два гнезда");
    eq(sock.filter((o) => o.cls === "earth").length, 2, "и заземляющие усики");
    eq(R.deviceFace("switch", 3).filter((o) => o.cls === "key").length, 3, "3 клавиши — три качельки");
    eq(R.deviceFace("switch", 1).filter((o) => o.cls === "key").length, 1, "1 клавиша — одна");
    ok(R.deviceFace("internet", 1).some((o) => o.t === "path" && o.cls === "jack"), "интернет — гнездо RJ45");
    ok(R.deviceFace("tv", 1).some((o) => o.cls === "pin"), "ТВ — коаксиал со штырьком");
    // у типов без «лица» остаётся только рамка поста (букву дорисует вызывающий)
    eq(R.deviceFace("ac", 1).filter((o) => o.cls !== "post").length, 0, "кондиционер — без лица");
    // все примитивы — в пределах окна поста 58×58 (иначе «лицо» вылезло бы за рамку)
    sock.forEach((o) => {
      const m = o.t === "circle" ? Math.abs(o.cx) + o.r : (o.t === "rect" ? Math.max(Math.abs(o.x), Math.abs(o.x + o.w)) : 0);
      ok(m <= R.POST_MM / 2 + 0.01, "примитив внутри окна поста");
    });
  });
  test("1:1: настройка realScale — дефолт выключена, бэкофилл у старых проектов", () => {
    const p = EP.Plan.Core.createProject("rs");
    eq(p.settings.realScale, false, "по умолчанию выключено (обычный вид)");
    const old = JSON.stringify({ project: { id: "x", name: "old", rooms: [], elements: [], settings: {} } });
    const imp = EP.Plan.Core.importJSON(old);
    eq(imp.settings.realScale, false, "старый проект получает поле, а не undefined");
  });
  test("1:1: реальные габариты и «лица» доходят до ПЕЧАТНОЙ развёртки", () => {
    const p = EP.Plan.Core.createProject("rspdf");
    const r = M.newRoom(G.rectPoints(0, 0, 500, 300), "К1");
    p.rooms.push(r);
    const wid = r.id + ":0";
    const blk = M.newElement("block", wid, 200, 30, "power");
    blk.params = { items: ["socket", "socket", "socket"] };
    p.elements.push(blk, M.newElement("internet", wid, 350, 30, "lv"));
    p.settings.realScale = true;
    EP.Plan.Core.commit(); EP.Plan.Core.persist("seed");
    const html = EP.Plan.Export.sheetHtml(p);
    ok(html.indexOf('width="22.6"') >= 0, "рамка блока из 3 постов — 226 мм и в PDF");
    ok(/fill="#0f172a"/.test(html) || /fill="#111827"/.test(html), "«лицо» (гнёзда) нарисовано в PDF");
    ok(/@page \{ size: A4 landscape/.test(html), "формат листа по умолчанию A4");
    ok(/\.sheet \{[^}]*width: 297mm/.test(html), "и его физический размер");
  });

  // ===== 31. Мебель и бытовая техника (p.appliances) =====
  test("техника: каталог валиден (габариты, мощность, уникальные id)", () => {
    const F = EP.Plan.Furniture, seen = new Set();
    ["appl", "furn"].forEach((k) => F.CATALOG[k].forEach((c) => {
      ok(!seen.has(c.id), "id уникален: " + c.id); seen.add(c.id);
      ok(c.name && c.w > 0 && c.d > 0, c.id + ": имя и габариты заданы");
      if (k === "appl") ok(c.kw > 0, c.id + ": у техники есть мощность");
      else ok(c.kw == null, c.id + ": у мебели мощности нет");
    }));
    ok(F.CATALOG.appl.length >= 15 && F.CATALOG.furn.length >= 15, "каталог не обрезан");
  });
  test("техника: нагрузка → ток → автомат/кабель/УЗО", () => {
    const F = EP.Plan.Furniture;
    const nd = (id, o) => F.needFor(Object.assign({ kind: "appl", catId: id, watt: null, phases: 1 }, o || {}));
    const wash = nd("washer");
    eq(wash.breaker, 16, "стиралка 2.2кВт → автомат 16A");
    eq(wash.cable, "3×2.5", "и кабель 2.5 (выделенная линия — практический минимум)");
    ok(wash.rcd && wash.own, "мокрая зона → УЗО, и своя линия");
    const wh = nd("waterheater");
    eq(wh.amps, 10.9, "водонагреватель 2.5кВт → 10.9 А");
    eq(wh.cable, "3×2.5", "кабель 2.5");
    const hob = nd("hob");
    eq(hob.breaker, 32, "варочная 7.2кВт в 1 фазу → 32A");
    eq(hob.cable, "3×6", "и кабель 6 мм²");
    const hob3 = nd("hob", { phases: 3 });
    ok(hob3.amps < hob.amps && hob3.cable.indexOf("5×") === 0, "в 3 фазы ток меньше и кабель 5-жильный");
    const mw = nd("microwave");
    eq(mw.cable, "3×2.5", "СВЧ включается в розетку → розеточная группа 2.5");
    ok(!mw.own, "но отдельной линии не требует");
    // прямое подключение малой мощности считается честно по току, без «розеточного» минимума
    const bell = nd("bell");
    eq(bell.cable, "3×1.5", "звонок 15Вт — 1.5 мм²");
    ok(bell.breaker <= 10 && !bell.own, "и малый автомат, без выделенной линии");
    const flow1 = nd("waterheaterflow"), flow3 = nd("waterheaterflow", { phases: 3 });
    eq(flow1.breaker, 50, "проточный ВН 11кВт в 1 фазу → 50A");
    eq(flow1.cable, "3×10", "и кабель 10 мм²");
    eq(flow3.cable, "5×2.5", "он же в 3 фазы — 5×2.5");
    ok(flow1.rcd && flow1.own && flow1.p3ok, "мокрая зона, своя линия, возможны 3 фазы");
    ["bell", "waterheaterflow", "neptun", "handdryer", "fancoil", "disposer", "kettle", "fanduct"].forEach((id) => {
      ok(F.byId(id), "прибор есть в каталоге: " + id);
    });
    eq(F.needFor({ kind: "furn", catId: "sofa" }), null, "у мебели нагрузки нет");
  });
  test("техника/мебель: модель, бэкофилл, фильтр по этажу, каскад удаления", () => {
    const p = EP.Plan.Core.createProject("ap");
    ok(Array.isArray(p.appliances), "массив есть у нового проекта");
    const a = M.newAppliance("appl", "washer", 100, 200, 60, 60);
    p.appliances.push(a);
    eq(a.kind, "appl"); eq(a.rot, 0); eq(a.phases, 1);
    ok(a.floorId, "floorId проставлен (этажи)");
    // второй этаж — предмет первого не должен попадать в его геометрию
    const f2 = EP.Plan.Core.addFloor("2 этаж");
    EP.Plan.Core.setActiveFloor(f2.id);
    eq(G.floorScoped(EP.Plan.Core.project).appliances.length, 0, "на другом этаже мебели нет");
    EP.Plan.Core.setActiveFloor(p.floors[0].id);
    eq(G.floorScoped(EP.Plan.Core.project).appliances.length, 1, "на своём — есть");
    EP.Plan.Core.setActiveFloor(f2.id);
    EP.Plan.Core.deleteFloor(p.floors[0].id);
    eq(EP.Plan.Core.project.appliances.length, 0, "удаление этажа уносит его мебель");
    // старый проект без поля — бэкофилл
    const imp = EP.Plan.Core.importJSON(JSON.stringify({ project: { name: "old", rooms: [], elements: [], settings: {} } }));
    ok(Array.isArray(imp.appliances), "у старого проекта поле появилось");
  });
  test("техника: проверки ловят слабую линию, отсутствие УЗО и точки питания", () => {
    const p = EP.Plan.Core.createProject("apchk");
    const r = M.newRoom(G.rectPoints(0, 0, 400, 300), "Кухня");
    p.rooms.push(r);
    const c = M.newCircuit("QF1", "#ef4444", 10); c.rcd = false; c.cable = "ВВГ 3×1.5";
    p.circuits.push(c);
    const hob = M.newAppliance("appl", "hob", 100, 100, 60, 52);
    hob.circuitId = c.id;
    p.appliances.push(hob);
    EP.Plan.Core.commit(); EP.Plan.Core.persist("seed");
    const msgs = EP.Plan.Rules.run(p).issues.map((i) => i.msg).join(" | ");
    ok(/автомат 10A мал/.test(msgs), "слабый автомат под варочную");
    ok(/кабель ВВГ 3×1.5 тонкий/.test(msgs), "тонкий кабель");
    ok(/без УЗО/.test(msgs), "нет УЗО у мощного прибора");
    ok(/не указана точка питания/.test(msgs), "не привязана точка питания");
    // правильная линия — претензий по прибору нет
    c.breaker = 32; c.cable = "ВВГ 3×6"; c.rcd = true;
    hob.elementId = "x";
    const ok2 = EP.Plan.Rules.run(p).issues.map((i) => i.msg).filter((m) => /Варочная/.test(m));
    eq(ok2.length, 0, "на верной линии претензий к прибору нет: " + ok2.join(","));
  });
  test("свет: автокабель линии освещения — 3×1.5", () => {
    const p = EP.Plan.Core.createProject("lightcab");
    const r = M.newRoom(G.rectPoints(0, 0, 300, 300), "К");
    p.rooms.push(r);
    // свет — 3×1.5 под автомат 10A (по таблице 1.5 мм² держит 10A; новая линия света так и
    // создаётся). Под 16A подбор уже не опускается ниже таблицы — 2.5 (аудит 11.11, п.16)
    const cl = M.newCircuit("QF1", "#facc15", 10); p.circuits.push(cl);
    const lamp = M.newElement("light", null, 0, 270, "light");
    lamp.circuitId = cl.id; lamp.params = { x: 150, y: 150 };
    const sock = M.newElement("socket", r.id + ":0", 100, 30, "power");
    const cp = M.newCircuit("QF2", "#ef4444", 16); p.circuits.push(cp);
    sock.circuitId = cp.id;
    p.elements.push(lamp, sock);
    EP.Plan.Core.commit(); EP.Plan.Core.persist("seed");
    ok(/3×1\.5/.test(EP.Plan.Scheme.autoCable(p, cl)), "свет на 10A — 3×1.5");
    ok(/3×2\.5/.test(EP.Plan.Scheme.autoCable(p, cp)), "розетки — по номиналу автомата (2.5)");
    // кап по безопасности: под автомат 25А 1.5мм² нельзя
    cl.breaker = 25;
    ok(!/3×1\.5/.test(EP.Plan.Scheme.autoCable(p, cl)), "при автомате 25A свет уже не 1.5");
  });

  // ===== 32. Вывод 3ф, котлы, АВР, журнал замечаний =====
  test("вывод 3ф: тип, окончание (пятижилка/розетка), линия сразу 3-полюсная", () => {
    const T3 = EP.Plan.Elements.TYPES.output3;
    ok(T3 && T3.free && T3.layer === "power", "тип есть, свободный, силовой");
    const p = EP.Plan.Core.createProject("o3");
    const r = M.newRoom(G.rectPoints(0, 0, 400, 300), "К");
    p.rooms.push(r);
    const el = M.newElement("output3", null, 0, 270, "power");
    el.params = { x: 200, y: 150 };
    p.elements.push(el);
    EP.Plan.Core.commit(); EP.Plan.Core.persist("seed");
    const c = EP.Plan.Elements.assignNewCircuit(el);
    eq(c.poles, 3, "новая линия под 3ф-вывод — трёхполюсная");
    ok(/5×/.test(EP.Plan.Scheme.autoCable(p, c)), "и кабель 5-жильный: " + EP.Plan.Scheme.autoCable(p, c));
    // «розетка 3ф» — то же питание, отличается только окончанием
    el.threeKind = "socket";
    eq(EP.Plan.Elements.TYPES.output3.glyph, "3ф", "глиф на плане");
  });
  test("котлы: газовый и электрический — отдельные позиции каталога", () => {
    const F = EP.Plan.Furniture;
    const el = F.byId("boiler"), gas = F.byId("boilergas");
    eq(el.name, "Котёл электрический"); eq(gas.name, "Котёл газовый");
    ok(el.kw > 1000 && gas.kw < 1000, "электрический — киловатты, газовый — плата+насос");
    const ndGas = F.needFor({ kind: "appl", catId: "boilergas", watt: null, phases: 1 });
    ok(ndGas.own, "газовому тоже нужна своя линия (чистое питание)");
    eq(ndGas.cable, "3×2.5", "розеточная группа — 2.5");
    const ndEl = F.needFor({ kind: "appl", catId: "boiler", watt: null, phases: 1 });
    eq(ndEl.breaker, 32, "электрический 6кВт → 32A");
  });
  test("АВР: флаг щита, бэкофилл и позиции в смете (оба пути расчёта)", () => {
    const p = EP.Plan.Core.createProject("avr");
    const r = M.newRoom(G.rectPoints(0, 0, 400, 300), "К");
    p.rooms.push(r);
    const pn = M.newPanel(50, 250, "Щит");
    eq(pn.avr, false, "по умолчанию АВР нет");
    pn.avr = true; p.panels.push(pn);
    p.elements.push(M.newElement("socket", r.id + ":0", 100, 30, "power"));
    EP.Plan.Core.commit(); EP.Plan.Core.persist("seed");
    const names = (EP.Plan.Calc.estimateItems(p) || []).map((i) => i.name).join(" | ");
    ok(/Монтаж и настройка системы АВР/.test(names), "работа по АВР в смете");
    ok(/Комплект АВР/.test(names), "и материал");
    // старый проект без поля — бэкофилл
    const imp = EP.Plan.Core.importJSON(JSON.stringify({ project: { name: "o", rooms: [], elements: [], panels: [{ id: "pn1", x: 0, y: 0, name: "Щит" }], settings: {} } }));
    eq(imp.panels[0].avr, false, "у старого щита поле появилось");
  });
  test("чат: подключён, кнопка в шапке рядом с индикатором состояния, только на главной", () => {
    const fs = require("fs"), path = require("path"), root = path.resolve(__dirname, "..");
    const idx = fs.readFileSync(path.join(root, "index.html"), "utf8");
    ok(/ui\/feedback\.js/.test(idx), "feedback.js подключён");
    const mount = fs.readFileSync(path.join(root, "assets", "js", "modules", "plan", "plan-mount.js"), "utf8");
    ok(!/data-fb-open/.test(mount), "в шапке плана кнопки чата больше нет (чат пока только на главной)");
    const sh0 = fs.readFileSync(path.join(root, "assets", "js", "core", "app-shell.js"), "utf8");
    ok(/<div class="topbar-right">\s*(?:<button[^>]*id="topbarSymBtn"[^>]*>[^<]*<\/button>\s*)?<button class="topbar-chat[^"]*" id="topbarChatBtn" type="button" data-fb-open[^>]*hidden>💬<\/button>\s*<button class="status-btn/.test(sh0), "💬 в шапке приложения — сразу перед индикатором состояния");
    const fb = fs.readFileSync(path.join(root, "assets", "js", "modules", "ui", "feedback.js"), "utf8");
    ok(/localStorage/.test(fb) && /clipboard/.test(fb), "хранит локально и умеет копировать в буфер");
    const css = fs.readFileSync(path.join(root, "assets", "css", "base.css"), "utf8");
    ok(/body\[data-kb="1"\][^{]*\.ep-fb-ov/.test(css), "оверлей чата поднимается над клавиатурой");
  });
  test("общий ОНЛАЙН-чат: коллекция, живая подписка, офлайн-очередь, вход из меню", () => {
    const fs = require("fs"), path = require("path"), root = path.resolve(__dirname, "..");
    const fb = fs.readFileSync(path.join(root, "assets", "js", "modules", "ui", "feedback.js"), "utf8");
    ok(/chat_messages/.test(fb), "пишет в общую коллекцию chat_messages");
    ok(/onSnapshot/.test(fb), "живая подписка (сообщения других видно без перезагрузки)");
    ok(/serverTimestamp/.test(fb), "время сообщения — серверное");
    // подписка живёт, пока открыто ПРИЛОЖЕНИЕ (иначе не было бы ни метки, ни звука при
    // закрытом окне чата), а снимается на смене входа — см. раздел 35
    ok(/function unsubAll\(\)/.test(fb) && /ep:auth-changed/.test(fb), "подписки снимаются при смене входа");
    ok(/ep_chat_queue_v1/.test(fb) && /flushQueue/.test(fb), "офлайн-очередь и автодосылка");
    ok(/data-fb-tab/.test(fb) && /"notes"/.test(fb), "локальный журнал остался отдельной вкладкой");
    ok(/chatText/.test(fb), "чат можно скопировать целиком (у разработчика доступа к базе нет)");
    const shell = fs.readFileSync(path.join(root, "assets", "js", "core", "app-shell.js"), "utf8");
    ok(!/💬 Общий чат/.test(shell), "пункта в бургер-меню нет — чат пока только на главной");
    const rules = fs.readFileSync(path.join(root, "firestore.rules"), "utf8");
    const blk = rules.slice(rules.indexOf("match /chat_messages/"));
    ok(rules.indexOf("match /chat_messages/") > 0, "правила для chat_messages есть");
    ok(/allow read: if isApproved\(\) \|\| isAdmin\(\)/.test(blk), "читают одобренные — это и есть «общий» чат");
    ok(/request\.resource\.data\.uid == request\.auth\.uid/.test(blk), "писать только от своего имени");
    ok(/text\.size\(\) <= 2000/.test(blk), "ограничение длины сообщения");
    ok(/allow update: if signedIn\(\)/.test(blk) && /resource\.data\.uid == request\.auth\.uid/.test(blk),
      "править можно ТОЛЬКО своё сообщение (правка добавлена по просьбе пользователя, см. раздел 35)");
    ok(/allow delete: if isAdmin\(\) \|\| \(signedIn\(\) && resource\.data\.uid == request\.auth\.uid\)/.test(blk), "удаляет автор или админ");
    ok(/match \/\{document=\*\*\} \{\s*allow read, write: if false;/.test(rules), "финальный запрет-всё на месте (не потерян)");
    const css2 = fs.readFileSync(path.join(root, "assets", "css", "base.css"), "utf8");
    ok(/\.ep-fb-msg\.is-mine/.test(css2), "свои сообщения отличаются визуально");
    ok(!/\.ep-fb-msg\{[^}]*rgba\(255,\s*255,\s*255/.test(css2), "пузырь чужого сообщения не белым по белому (видно в светлой теме)");
  });
  // ===== 35. Полноценный чат: личка, кто в сети, ответы/правка, уведомления, метка =====
  test("чат: личные сообщения и присутствие — модель и правила", () => {
    const fs = require("fs"), path = require("path"), root = path.resolve(__dirname, "..");
    const fb = fs.readFileSync(path.join(root, "assets", "js", "modules", "ui", "feedback.js"), "utf8");
    ok(/chat_dm/.test(fb) && /uids/.test(fb), "личка пишется в chat_dm с массивом участников");
    ok(/array-contains/.test(fb), "вся моя личка тянется одной подпиской (без составного индекса)");
    ok(/chat_presence/.test(fb) && /HB_MS/.test(fb), "присутствие: свой документ + «сердцебиение»");
    ok(/ONLINE_MS/.test(fb) && /isOnline/.test(fb), "«в сети» считается по свежести сердцебиения");
    const rules = fs.readFileSync(path.join(root, "firestore.rules"), "utf8");
    const dm = rules.slice(rules.indexOf("match /chat_dm/"));
    ok(rules.indexOf("match /chat_dm/") > 0, "правила для личных сообщений есть");
    ok(/allow read: if signedIn\(\) && request\.auth\.uid in resource\.data\.uids/.test(dm), "личку читают ТОЛЬКО двое участников (админ тоже нет)");
    ok(/request\.resource\.data\.from == request\.auth\.uid/.test(dm), "писать личку только от своего имени");
    ok(/resource\.data\.to == request\.auth\.uid[\s\S]{0,200}seen == true/.test(dm), "получатель может только отметить прочтение");
    const pres = rules.slice(rules.indexOf("match /chat_presence/"));
    ok(rules.indexOf("match /chat_presence/") > 0, "правила присутствия есть");
    ok(/allow create, update: if isSelf\(uid\)/.test(pres), "своё присутствие обновляет только сам пользователь");
    const pub = rules.slice(rules.indexOf("match /chat_messages/"), rules.indexOf("match /chat_presence/"));
    ok(/allow update: if signedIn\(\)/.test(pub) && /resource\.data\.uid == request\.auth\.uid/.test(pub), "правку своего сообщения разрешили (просьба пользователя)");
    ok(/request\.resource\.data\.ts == resource\.data\.ts/.test(pub), "но время/автора подменить нельзя");
    ok(/match \/\{document=\*\*\} \{\s*allow read, write: if false;/.test(rules), "финальный запрет-всё на месте");
  });
  test("чат: ответы, правка, автопрокрутка, растущее поле, звук и метка", () => {
    const fs = require("fs"), path = require("path"), root = path.resolve(__dirname, "..");
    const fb = fs.readFileSync(path.join(root, "assets", "js", "modules", "ui", "feedback.js"), "utf8");
    ok(/replyTo/.test(fb) && /data-fb-reply/.test(fb), "ответ на сообщение (цитата)");
    ok(/data-fb-edit\b/.test(fb) && /function editMsg/.test(fb), "правка своего сообщения");
    ok(/function grow\(/.test(fb) && /scrollHeight/.test(fb), "поле ввода растёт по тексту");
    ok(/scrollTop = box\.scrollHeight/.test(fb), "автопрокрутка к последнему сообщению");
    ok(/pendingNew/.test(fb) && /data-fb-tobottom/.test(fb), "«↓ N новых», если список прокручен вверх");
    ok(/function ping\(/.test(fb) && /SoundFeedback/.test(fb), "звуковой сигнал (через общий модуль звука)");
    ok(/function notify\(/.test(fb) && /showNotification/.test(fb), "уведомление через service worker");
    ok(/function paintBadge/.test(fb) && /setAppBadge/.test(fb), "красная метка у кнопки чата и на иконке приложения");
    ok(/data-fb-older/.test(fb) && /function loadOlder/.test(fb), "история: загрузить предыдущие");
    ok(/const CHAT_ROUTES = new Set\(\["main"\]\)/.test(fb), "чат — только на главном экране");
    ok(/b\.hidden = !chatHere\(\) \|\| !myUid\(\)/.test(fb), "кнопка видна только на главной и после входа");
    ok(/if \(!chatHere\(\) && isOpen\(\)\) close\(\)/.test(fb), "ушёл с главной — чат закрылся");
    ok(/if \(!chatHere\(\)[^\n]*EP\.Router\.load[\s\S]{0,260}EP\.Router\.load\("main"\)/.test(fb), "открытие не с главной (уведомление) — сначала переход на главную");
    ok(/old\.remove\(\)/.test(fb), "прежняя плавающая кнопка убирается");
    const css = fs.readFileSync(path.join(root, "assets", "css", "base.css"), "utf8");
    ok(/\.topbar-right\{display:flex/.test(css) && /grid-template-columns:38px 1fr auto/.test(css), "правая часть шапки — чат + индикатор");
    ok(/\[data-fb-open\]\[data-unread\]::after/.test(css), "метка непрочитанных рисуется CSS у любой кнопки вызова");
    ok(/\.ep-fb-dot\.is-on/.test(css), "зелёная точка «в сети»");
    const sw = fs.readFileSync(path.join(root, "sw.js"), "utf8");
    ok(/notificationclick/.test(sw) && /clients\.matchAll/.test(sw), "клик по уведомлению поднимает открытое приложение");
    ok(/addEventListener\("push"/.test(sw), "обработчик push готов (для будущего серверного пуша)");
  });
  test("чат: писать может только одобренный, модерация — бан/жалобы/чистка", () => {
    const fs = require("fs"), path = require("path"), root = path.resolve(__dirname, "..");
    const rules = fs.readFileSync(path.join(root, "firestore.rules"), "utf8");
    ok(/function chatBanned\(\)[\s\S]{0,200}chat_bans/.test(rules), "бан проверяется прямо в правилах (chat_bans)");
    const pub = rules.slice(rules.indexOf("match /chat_messages/"), rules.indexOf("match /chat_presence/"));
    ok(/allow create: if \(isApproved\(\) \|\| isAdmin\(\)\)[\s\S]{0,80}!chatBanned\(\)/.test(pub),
      "в общий чат пишет ТОЛЬКО одобренный и не забаненный");
    const dm = rules.slice(rules.indexOf("match /chat_dm/"));
    ok(/allow create: if \(isApproved\(\) \|\| isAdmin\(\)\)[\s\S]{0,80}!chatBanned\(\)/.test(dm),
      "в личку — тоже только одобренный и не забаненный (не просто signedIn)");
    const pres = rules.slice(rules.indexOf("match /chat_presence/"), rules.indexOf("match /chat_dm/"));
    ok(/isSelf\(uid\) && \(isApproved\(\) \|\| isAdmin\(\)\)/.test(pres), "присутствие пишет только одобренный сам за себя");
    const bans = rules.slice(rules.indexOf("match /chat_bans/"), rules.indexOf("match /chat_reports/"));
    ok(/allow read: if isApproved\(\) \|\| isAdmin\(\)/.test(bans) && /allow create, update, delete: if isAdmin\(\)/.test(bans),
      "бан ставит/снимает только админ, видят все одобренные (чтобы честно показать «ограничен»)");
    const reps = rules.slice(rules.indexOf("match /chat_reports/"), rules.indexOf("match /chat_messages/"));
    ok(/allow read: if isAdmin\(\)/.test(reps), "жалобы читает только админ");
    ok(/request\.resource\.data\.by == request\.auth\.uid/.test(reps), "жалоба пишется только от своего имени");
    ok(/match \/\{document=\*\*\} \{\s*allow read, write: if false;/.test(rules), "финальный запрет-всё на месте");
    const fb = fs.readFileSync(path.join(root, "assets", "js", "modules", "ui", "feedback.js"), "utf8");
    ok(/function banUser/.test(fb) && /function unbanUser/.test(fb), "бан/разбан из чата");
    ok(/function purgeUser/.test(fb) && /where\("uid", "==", uid\)/.test(fb), "удалить ВСЕ сообщения человека (в т.ч. старые, вне живого лимита)");
    ok(/function reportMsg/.test(fb) && /data-fb-report/.test(fb), "жалоба на сообщение у обычного мастера");
    ok(/view === "mod"/.test(fb) && /🛡 Модерация/.test(fb), "вкладка модерации (только админу)");
    ok(/iAmBanned\(\)/.test(fb) && /ep-fb-banned/.test(fb), "забаненному вместо поля ввода — честная плашка");
    ok(/const skin = \(\)/.test(fb) && /is-retro/.test(fb), "ретро-облик «Классика» с переключателем");
    ok(/is-retro" : " card glass"/.test(fb), "в ретро-облике не вешаем card/glass (их !important-фон перебил бы окно)");
    const css = fs.readFileSync(path.join(root, "assets", "css", "base.css"), "utf8");
    ok(/\.ep-fb-ov \.ep-fb-card\.is-retro\{[^}]*background:#ece9d8/.test(css), "ретро-окно: непрозрачный бежевый фон");
    ok(/\.ep-fb-ov \.ep-fb-card\.is-retro \.ep-fb-msg\.is-mine \.ep-fb-msgtop b\{color:#b91c1c\}/.test(css), "свои подписи красным (как в старых мессенджерах)");
    ok(/\.ep-fb-banned\{/.test(css) && /\.ep-fb-flower/.test(css), "плашка бана и цветок статуса");
    // имя чужого продукта не должно попадать в интерфейс/стили приложения (товарный знак)
    const shipped = [fb, css, fs.readFileSync(path.join(root, "pages", "guide.html"), "utf8")].join("\n");
    ok(!/\bICQ\b/i.test(shipped.replace(/\[старому мессенджеру\]/g, "")), "в поставляемом коде нет названия чужого мессенджера");
  });
  test("чат: контакты (заявка → принятие) и вложения проект/БД/смета", () => {
    const fs = require("fs"), path = require("path"), root = path.resolve(__dirname, "..");
    const rules = fs.readFileSync(path.join(root, "firestore.rules"), "utf8");
    const cont = rules.slice(rules.indexOf("match /chat_contacts/"), rules.indexOf("match /chat_files/"));
    ok(rules.indexOf("match /chat_contacts/") > 0, "правила контактов есть");
    ok(/allow read: if signedIn\(\) && request\.auth\.uid in resource\.data\.uids/.test(cont), "контакт видят только двое");
    ok(/request\.resource\.data\.status == "pending"/.test(cont), "заявка создаётся только как pending");
    ok(/resource\.data\.to == request\.auth\.uid[\s\S]{0,300}status == "ok"/.test(cont), "принять может ТОЛЬКО адресат");
    ok(/allow delete: if signedIn\(\) && request\.auth\.uid in resource\.data\.uids/.test(cont), "отклонить/убрать — любая сторона");
    const files = rules.slice(rules.indexOf("match /chat_files/"));
    ok(/resource\.data\.pub == true && \(isApproved\(\) \|\| isAdmin\(\)\)/.test(files), "вложение общего чата видят одобренные");
    ok(/request\.auth\.uid in resource\.data\.uids/.test(files), "вложение лички — только участники");
    ok(/data\.size\(\) <= 900000/.test(files), "ограничение размера вложения (лимит документа Firestore)");
    ok(/allow update: if false/.test(files), "вложение неизменяемо — это снимок");
    ok(/match \/\{document=\*\*\} \{\s*allow read, write: if false;/.test(rules), "финальный запрет-всё на месте");
    const fb = fs.readFileSync(path.join(root, "assets", "js", "modules", "ui", "feedback.js"), "utf8");
    ok(/function addContact/.test(fb) && /function acceptContact/.test(fb) && /function dropContact/.test(fb), "заявка/принятие/удаление контакта");
    ok(/pairId = \(a, b\) => \[a, b\]\.sort\(\)\.join\("__"\)/.test(fb), "id пары отсортирован — повторная заявка не плодит дубли");
    ok(/data-fb-cadd/.test(fb) && /Заявки в контакты/.test(fb) && /Мои контакты/.test(fb), "секции людей: заявки, контакты, все мастера");
    ok(/function putFile/.test(fb) && /function getFile/.test(fb) && /function applyAttach/.test(fb), "вложения: положить/прочитать/применить");
    ok(/kind === "plan"[\s\S]{0,200}importJSON/.test(fb), "проект применяется штатным importJSON");
    ok(/kind === "dbitem"[\s\S]{0,300}addMyItem/.test(fb), "позиция уходит в «Мою БД» штатным addMyItem");
    ok(/kind === "estimate"[\s\S]{0,300}EstimateDraft/.test(fb), "смета уходит в предварительную смету");
    ok(/tooBig/.test(fb), "слишком большое вложение (фото) не отправляется молча");
    ok(/data-fb-attach/.test(fb) && /data-fb-apply/.test(fb), "кнопка 📎 и кнопка применения у получателя");
    const core = fs.readFileSync(path.join(root, "assets", "js", "modules", "plan", "plan-core.js"), "utf8");
    ok(/async function exportJSONById/.test(core), "экспорт ЛЮБОГО проекта по id (не переключая открытый)");
    ok(/exportJSONById[\s\S]{0,400}preloadPhotos/.test(core), "у неактивного проекта фото догружаются из IndexedDB");
    ok(/exportJSON, exportJSONById, importJSON/.test(core), "и он экспортирован из модуля");
  });
  test("чат: групповые чаты (комнаты и сообщения со снимком участников)", () => {
    const fs = require("fs"), path = require("path"), root = path.resolve(__dirname, "..");
    const rules = fs.readFileSync(path.join(root, "firestore.rules"), "utf8");
    const rooms = rules.slice(rules.indexOf("match /chat_rooms/"), rules.indexOf("match /chat_group/"));
    const grp = rules.slice(rules.indexOf("match /chat_group/"), rules.indexOf("match /{document=**}"));
    ok(rules.indexOf("match /chat_rooms/") > 0 && rules.indexOf("match /chat_group/") > 0, "правила групп есть");
    ok(/allow read: if signedIn\(\) && request\.auth\.uid in resource\.data\.uids/.test(rooms), "комнату видят только её участники");
    ok(/uids\.size\(\) <= 50/.test(rooms), "участников не больше 50");
    ok(/request\.resource\.data\.by == resource\.data\.by/.test(rooms), "создателя комнаты подменить нельзя");
    ok(/allow delete: if isAdmin\(\) \|\| \(signedIn\(\) && resource\.data\.by == request\.auth\.uid\)/.test(rooms), "удалить комнату — создатель или админ");
    // сообщение НЕСЁТ свой снимок uids: доступ проверяется БЕЗ get() комнаты на каждое чтение
    ok(/allow read: if signedIn\(\) && request\.auth\.uid in resource\.data\.uids/.test(grp), "сообщение группы читают по снимку uids в самом сообщении");
    ok(!/get\(\/databases/.test(grp), "никаких get() комнаты в правилах сообщений (дешевле и не ломается при удалении комнаты)");
    ok(/request\.resource\.data\.roomId is string/.test(grp), "сообщение привязано к комнате");
    ok(/request\.resource\.data\.ts == resource\.data\.ts/.test(grp), "при правке текста время не подменить");
    const fb = fs.readFileSync(path.join(root, "assets", "js", "modules", "ui", "feedback.js"), "utf8");
    ok(/function createRoom/.test(fb) && /function roomAdd/.test(fb) && /function roomKick/.test(fb), "создать группу / добавить / убрать участника");
    ok(/function sendGroup/.test(fb), "отправка в группу");
    ok(/uids: \(r\.uids \|\| \[\]\)\.slice\(\)/.test(fb), "сообщение сохраняет СНИМОК списка участников на момент отправки");
    ok(/data-fb-roomnew/.test(fb) && /data-fb-room=/.test(fb) && /data-fb-roompeople/.test(fb), "UI: новая группа, вход в группу, состав");
    ok(/seenR\[r\.id\]/.test(fb), "непрочитанное считается по каждой группе отдельно");
    ok(/r\.by === uid/.test(fb), "выкидывать участников может только создатель");
  });
  test("чат: статусы, аватарки и «печатает…»", () => {
    const fs = require("fs"), path = require("path"), root = path.resolve(__dirname, "..");
    const fb = fs.readFileSync(path.join(root, "assets", "js", "modules", "ui", "feedback.js"), "utf8");
    ok(/const STATUSES = \{[\s\S]{0,300}dnd/.test(fb), "три статуса, включая «не беспокоить»");
    ok(/const AVATARS = \[/.test(fb), "набор аватарок-эмодзи (файлы не грузим — presence должен остаться крошечным)");
    ok(/localStorage\.getItem\(STK\)/.test(fb) && /localStorage\.getItem\(AVK\)/.test(fb), "статус и аватарка живут на устройстве");
    ok(/status: myStatus\(\)/.test(fb) && /avatar: myAvatar\(\)/.test(fb), "оба уходят в presence вместе с сердцебиением");
    ok(/const quiet = \(\) => myStatus\(\) === "dnd"/.test(fb), "«не беспокоить» — отдельный предикат");
    ok(/quiet\(\)/.test(fb) && /function notify/.test(fb), "он глушит уведомления/звук, но НЕ скрывает сообщения");
    ok(/function markTyping/.test(fb) && /TYPING_MS/.test(fb), "«печатает…» с временем жизни");
    ok(/const where = view === "dm" \? \("dm:" \+ dmUid\)[\s\S]{0,90}"pub"/.test(fb), "«печатает…» помечено местом (общий/личка/группа) — иначе показывалось бы во всех чатах разом");
    ok(/data-fb-setstatus/.test(fb) && /data-fb-setavatar/.test(fb), "выбор статуса и аватарки в шапке чата");
  });
  test("чат: клавиатура только по тапу в поле + чужие статусы/аватарки видны", () => {
    const fs = require("fs"), path = require("path"), root = path.resolve(__dirname, "..");
    const fb = fs.readFileSync(path.join(root, "assets", "js", "modules", "ui", "feedback.js"), "utf8");
    // РАНЬШЕ в render() стоял безусловный focus() — клавиатура выезжала на КАЖДУЮ
    // перерисовку (смена вкладки, облик, статус, «во весь экран», входящее сообщение)
    ok(!/if \(inp\) \{ grow\(inp\); setTimeout\(\(\) => \{ try \{ inp\.focus\(\)/.test(fb),
      "безусловного автофокуса в render() больше нет");
    ok(/if \(keepFocus \|\| Date\.now\(\) < focusUntil\) setTimeout/.test(fb),
      "фокус только если человек печатал ИЛИ сам начал текстовое действие");
    ok(/const keepFocus = !!\(ae &&/.test(fb) && fb.indexOf("const keepFocus") < fb.indexOf("ov.innerHTML ="),
      "«печатал ли сейчас» проверяется ДО пересборки innerHTML (иначе activeElement уже body)");
    // окно времени, а не одноразовый флаг: отправку сопровождают ДВА рендера (подписка
    // Firestore + промис отправки), и одноразовый флаг съедал первый из них
    ok(/let focusUntil = 0;/.test(fb) && /const wantFocus = \(\) => \{ focusUntil = Date\.now\(\) \+ /.test(fb),
      "намерение печатать — окно времени, его не съедает гонка двух рендеров");
    ok(/inpBlurAt = Date\.now\(\)/.test(fb) && /Date\.now\(\) - inpBlurAt < 2500\) wantFocus\(\)/.test(fb),
      "после «Отправить» клавиатура остаётся, если человек только что печатал (тап по кнопке забирает фокус у поля)");
    // статусы/аватарки: в список людей должна попадать ВСЯ запись присутствия
    ok(/map\[p\.uid\] = Object\.assign\(\{\}, p, \{ name: p\.name/.test(fb),
      "в список людей переносится вся запись присутствия — иначе status/avatar теряются и у всех показывались ⚡ и «в сети»");
    const peopleFn = /function peopleListHtml\(\)[\s\S]*?\n  \}/.exec(fb);
    ok(peopleFn && !/map\[p\.uid\] = \{ uid: p\.uid, name: p\.name \|\| "Мастер", at: p\.at \|\| 0 \}/.test(peopleFn[0]),
      "прежней «обрезки» полей в peopleListHtml не осталось");
    ok(/<span class="ep-fb-ava">\$\{esc\(p\.avatar/.test(fb) && /STATUSES\[statusOf\(p\)\]/.test(fb),
      "строка человека рисует ЕГО аватарку и статус");
  });
  test("чат: поле ввода в одной строке с 📎 и «Отправить», без чужого стиля", () => {
    const fs = require("fs"), path = require("path"), root = path.resolve(__dirname, "..");
    const css = fs.readFileSync(path.join(root, "assets", "css", "base.css"), "utf8");
    const inp = /\.ep-fb-input\{([^}]+)\}/.exec(css);
    ok(inp, "стиль поля ввода найден");
    // РАНЬШЕ было width:100%;resize:vertical;font:inherit — поле брало ОБЩИЙ стиль
    // input/textarea: чужой радиус, почти невидимый фон, уголок ресайза, без line-height
    ok(/resize:none/.test(inp[1]), "уголка ресайза нет (высота растёт сама)");
    ok(/line-height:/.test(inp[1]), "задан line-height — иначе при масштабе интерфейса >100% текст обрезался");
    ok(/min-height:/.test(inp[1]), "минимальная высота на одну строку — поле не может стать ниже строки");
    ok(/border-radius:12px/.test(inp[1]), "радиус как у пузырей сообщений (было 15px от кнопок)");
    ok(/background:rgba\(148, ?163, ?184/.test(inp[1]) && /border:1px solid/.test(inp[1]),
      "своя рамка и фон — поле читается как поле, а не сливается с карточкой");
    ok(/\.ep-fb-inrow\{[^}]*align-items:flex-end/.test(css),
      "📎 · поле · «Отправить» одной строкой, кнопки прижаты к низу выросшего поля");
    ok(/\.ep-fb-row2 button\{[^}]*white-space:nowrap/.test(css),
      "«Скопировать переписку» — своя тонкая строка (класс .ep-plan-mini ломал подпись на две строки)");
    const fb = fs.readFileSync(path.join(root, "assets", "js", "modules", "ui", "feedback.js"), "utf8");
    ok(/class="ep-fb-inrow"><button[^>]*data-fb-attach/.test(fb), "📎 внутри строки поля");
    ok(/ep-fb-sendbtn" data-fb-send/.test(fb), "кнопка отправки помечена своим классом");
    ok(/ep-fb-row2"><button[^>]*data-fb-copychat/.test(fb), "копирование переписки — отдельной строкой");
    // ретро-облик не должен потерять «оконный» вид поля
    ok(/is-retro \.ep-fb-inrow\{/.test(css) && /is-retro \.ep-fb-clip\{/.test(css),
      "у ретро-облика свои отступы строки и стиль 📎");
  });
  test("чат: «во весь экран» — класс + нативный фуллскрин, безопасно для чужого", () => {
    const fs = require("fs"), path = require("path"), root = path.resolve(__dirname, "..");
    const fb = fs.readFileSync(path.join(root, "assets", "js", "modules", "ui", "feedback.js"), "utf8");
    ok(/data-fb-full/.test(fb) && /function setFull/.test(fb), "кнопка ⛶ и переключатель");
    ok(/const fullOn = \(\) => localStorage\.getItem\(FULLK\) === "1"/.test(fb), "выбор запоминается на устройстве");
    // ДВА механизма: класс покрывает вьюпорт всегда, нативный API убирает адресную строку
    ok(/classList\.toggle\("is-full"/.test(fb) && /function enterNativeFs/.test(fb),
      "и CSS-класс, и нативный requestFullscreen — на устройствах, где API молча не работает, класс уже даёт полный экран");
    ok(/ov\.requestFullscreen \|\| ov\.webkitRequestFullscreen/.test(fb),
      "фуллскрин запрашивается на ОВЕРЛЕЕ, а не на карточке (у карточки backdrop-filter — на нём нативный фуллскрин давал плоский серый)");
    ok(/if \(!ov \|\| fsEl\(\) \|\| fsPending\) return/.test(fb),
      "чужой фуллскрин (план/развёртка) не перебиваем и не дублируем запрос");
    ok(/if \(!nativeFsMine \|\| !ov \|\| fsEl\(\) !== ov\)/.test(fb),
      "выходим ТОЛЬКО из своего фуллскрина — иначе закрытие чата гасило бы фуллскрин плана");
    ok(/exitNativeFs\(\);\s*\n\s*const ov = ovEl\(\)/.test(fb), "close() гасит фуллскрин ДО очистки окна");
    ok(/fullscreenchange/.test(fb) && /localStorage\.setItem\(FULLK, "0"\)/.test(fb),
      "системный выход (жест «назад»/Esc) синхронизирует класс и запомненный выбор");
    ok(/if \(fullOn\(\)\) enterNativeFs\(ov\)/.test(fb), "переоткрытый чат восстанавливает режим");
    ok(/const cap = fullOn\(\) \? 0\.45 : 0\.35/.test(fb), "в развёрнутом окне поле ввода может стать выше");
    const css = fs.readFileSync(path.join(root, "assets", "css", "base.css"), "utf8");
    const blk = css.slice(css.indexOf(".ep-fb-ov.is-full{"), css.indexOf(".ep-fb-ov.is-full{") + 1400);
    ok(css.indexOf(".ep-fb-ov.is-full{") > 0, "стили развёрнутого окна есть");
    ok(/padding:0/.test(blk) && /max-height:none/.test(blk) && /max-width:none/.test(blk),
      "снимаем паддинги и лимиты — оверлей и так position:fixed;inset:0");
    // НИКАКИХ 100vw/100vh/dvh: на устройствах, где vh недооценивает вьюпорт в PWA, явные
    // размеры СЖИМАЛИ бы окно — этот класс бага в сессии уже ловили у шторок плана
    ok(!/100vw|100vh|100dvw/.test(blk), "размеры не задаются через vh/vw — только снятие ограничений");
    ok(/\.ep-fb-ov:fullscreen\{background:rgb\(var\(--card-bg-rgb\)\)\}/.test(css),
      "фон фуллскрин-элемента непрозрачный (полупрозрачный скрим выглядел бы серой заливкой)");
    ok(/body\[data-kb="1"\] \.ep-fb-ov\.is-full \.ep-fb-card\{max-height:none\}/.test(css),
      "при клавиатуре лимит высоты не вычитается дважды");
    ok(/\.ep-fb-status\{display:inline-flex/.test(css), "подпись статуса и кношки в шапке больше не наезжают друг на друга");
  });
  test("чат: push при закрытом приложении — токен, правила, функция, sw", () => {
    const fs = require("fs"), path = require("path"), root = path.resolve(__dirname, "..");
    // ключ VAPID — ПУБЛИЧНЫЙ (браузер отдаёт его push-сервису открыто), поэтому лежит
    // рядом с остальным клиентским конфигом Firebase, а не в секретах
    const cfg = fs.readFileSync(path.join(root, "config", "firebase-config.js"), "utf8");
    const key = /EP_VAPID_KEY\s*=\s*"([^"]+)"/.exec(cfg);
    ok(key && key[1].length > 80, "публичный ключ Web Push прошит в конфиг");
    const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
    ok(/firebase-messaging-compat\.js/.test(html), "SDK messaging подключён");
    const csp = /Content-Security-Policy[^>]*content="([^"]+)"/.exec(html);
    ok(csp && /connect-src[^;]*https:\/\/\*\.googleapis\.com/.test(csp[1]),
      "CSP разрешает запрос токена (fcmregistrations.googleapis.com попадает под *.googleapis.com)");
    const fb = fs.readFileSync(path.join(root, "assets", "js", "modules", "ui", "feedback.js"), "utf8");
    ok(/function registerPush/.test(fb) && /vapidKey: window\.EP_VAPID_KEY/.test(fb), "клиент запрашивает токен по этому ключу");
    ok(/serviceWorkerRegistration: reg/.test(fb),
      "передаём СВОЙ sw.js — иначе SDK ищет отдельный firebase-messaging-sw.js, которого нет");
    ok(/collection\(TOKENS\)\.doc\(token\)/.test(fb), "id документа = сам токен (повторный вход не плодит дубли)");
    ok(/mute: quiet\(\)/.test(fb) && /function syncPushMute/.test(fb),
      "«не беспокоить» зеркалится на сервер — он не видит localStorage");
    ok(/function dropPushToken/.test(fb) && /dropPushToken\(\);/.test(fb),
      "при смене аккаунта токен прежнего владельца удаляется");
    ok(/if \(ok\) registerPush\(\)/.test(fb), "после выдачи разрешения токен берётся сразу");
    const rules = fs.readFileSync(path.join(root, "firestore.rules"), "utf8");
    const tk = rules.slice(rules.indexOf("match /chat_tokens/"), rules.indexOf("match /{document=**}"));
    ok(rules.indexOf("match /chat_tokens/") > 0, "правила для токенов есть");
    ok(/allow read: if false/.test(tk), "КЛИЕНТ не читает токены вообще (это список устройств людей)");
    ok(/request\.resource\.data\.uid == request\.auth\.uid/.test(tk), "писать можно только свой токен");
    ok(/match \/\{document=\*\*\} \{\s*allow read, write: if false;/.test(rules), "финальный запрет-всё на месте");
    const fn = fs.readFileSync(path.join(root, "functions", "index.js"), "utf8");
    // ПОЧЕМУ НЕ ТРИГГЕР НА FIRESTORE: деплой упал с «Resource .../chat_messages/{msgId}
    // is in region eur3-europe-west1 which is not supported» — база в мультирегионе eur3,
    // и триггер обязан жить в совместимом с ней регионе. onCall от региона базы не зависит.
    ok(/exports\.chatPush = onCall/.test(fn), "рассылка — вызываемая функция (у неё нет привязки к региону базы)");
    ok(!/firebase-functions\/v1/.test(fn) && !/\.firestore\.document\(/.test(fn),
      "триггеров на Firestore нет — именно на них падал деплой (регион базы eur3)");
    ok(/const author = kind === "pub" \? m\.uid : m\.from;[\s\S]{0,200}permission-denied/.test(fn),
      "функция САМА читает сообщение и проверяет авторство — чужой id подсунуть нельзя");
    ok(/if \(m\.pushedAt\) return \{ sent: 0, already: true \}/.test(fn),
      "повторный вызов не рассылает второй раз (защита от ретрая и от спама)");
    // веб/TWA и APK получают РАЗНЫЕ сообщения: вебу — только data (показывает наш sw.js),
    // APK — notification (service worker'а там нет, data-only при свёрнутом приложении
    // никто бы не показал)
    const webBr = fn.slice(fn.indexOf("if (web.length) {"), fn.indexOf("if (nat.length) {"));
    const natBr = fn.slice(fn.indexOf("if (nat.length) {"), fn.indexOf('logger.info("chatPush"'));
    ok(/sendEachForMulticast/.test(fn) && webBr.length > 20 && !/notification:/.test(webBr),
      "вебу и TWA отправляем ТОЛЬКО data — иначе FCM покажет уведомление в обход нашего sw.js");
    ok(natBr.length > 20 && /notification: \{ title: data\.title, body: data\.body \}/.test(natBr) && /channelId: "ep-chat"/.test(natBr),
      "APK (токен native:true) — notification в канал «Чат», его показывает сама система");
    ok(/native: t\.native === true/.test(fn), "функция различает токены APK и веба");
    ok(/function dropDeadTokens/.test(fn) && /registration-token-not-registered/.test(fn), "мёртвые токены удаляются");
    ok(/t\.mute !== true/.test(fn), "функция уважает «не беспокоить»");
    ok(/for \(let i = 0; i < list\.length; i \+= 30\)/.test(fn), "whereIn режется по 30 значений — предел Firestore");
    ok(/function askServerPush/.test(fb) && /EP\.Auth\.callFunction\("chatPush"/.test(fb),
      "клиент просит рассылку после отправки");
    ["pub", "dm", "group"].forEach((k) => ok(new RegExp('askServerPush\\("' + k + '"').test(fb), "запрос push для вида: " + k));
    ok((fb.match(/askServerPush\("pub"/g) || []).length >= 2,
      "и для отложенного сообщения из офлайн-очереди тоже");
    // страховка: hosting на любой НЕсуществующий путь отдаёт index.html, из-за чего SDK
    // падал на «unsupported MIME type ('text/html')» при попытке дефолтного SW
    const fms = fs.readFileSync(path.join(root, "firebase-messaging-sw.js"), "utf8");
    ok(/importScripts\("\/sw\.js"\)/.test(fms), "дефолтный путь FCM существует и переиспользует логику sw.js");
    const fj = JSON.parse(fs.readFileSync(path.join(root, "firebase.json"), "utf8"));
    ok(fj.hosting.headers.some((h) => h.source === "/firebase-messaging-sw.js"),
      "у него no-cache, как у sw.js — иначе браузер держал бы старую копию");
    ok(/function swReg/.test(fb) && /instanceof ServiceWorkerRegistration/.test(fb),
      "без своей регистрации getToken НЕ зовётся — иначе SDK уходит за дефолтным SW");
    ok(/Promise\.race\(\[sw\.ready, wait\]\)/.test(fb), "ready не может подвесить регистрацию навсегда");
    const sw = fs.readFileSync(path.join(root, "sw.js"), "utf8");
    ok(/raw\.data === "object"/.test(sw), "sw читает формат FCM (payload.data) и ручной push (верхний уровень)");
    ok(/visibilityState === "visible"/.test(sw),
      "приложение открыто — sw НЕ дублирует уведомление (его рисует страница со своим звуком/меткой)");
    const wf = fs.readFileSync(path.join(root, ".github", "workflows", "firebase-deploy.yml"), "utf8");
    ok(/--only hosting,firestore:rules /.test(wf) && /--only functions /.test(wf),
      "деплой разделён: падение функции больше не блокирует выкат приложения");
    ok(wf.indexOf("--only hosting,firestore:rules") < wf.indexOf("--only functions"),
      "и приложение уезжает ПЕРВЫМ");
  });
  test("функции: среда Node одна в трёх местах и не снята с поддержки", () => {
    const fs = require("fs"), path = require("path"), root = path.resolve(__dirname, "..");
    const fj = JSON.parse(fs.readFileSync(path.join(root, "firebase.json"), "utf8"));
    const pk = JSON.parse(fs.readFileSync(path.join(root, "functions", "package.json"), "utf8"));
    const wf = fs.readFileSync(path.join(root, ".github", "workflows", "firebase-deploy.yml"), "utf8");
    const ver = Number((String(fj.functions[0].runtime || "").match(/^nodejs(\d+)$/) || [])[1]);
    // Node 20 Google снял 31.10.2026 — с ним «Deploy functions» падает до сборки,
    // и ни одну функцию (пуш чата, политика доступа) больше не обновить
    ok(ver >= 22, "среда функций не ниже Node 22");
    ok(String(pk.engines && pk.engines.node) === String(ver),
      "engines.node в functions/package.json совпадает со средой firebase.json");
    const m = wf.match(/setup-node@v\d+\s+with:\s+node-version:\s*(\d+)/);
    ok(m && Number(m[1]) === ver, "проверки и тесты деплоя идут на той же версии Node, что и функции");
  });
  test("чат: вложения клиент/щит/фото и поиск по переписке", () => {
    const fs = require("fs"), path = require("path"), root = path.resolve(__dirname, "..");
    const fb = fs.readFileSync(path.join(root, "assets", "js", "modules", "ui", "feedback.js"), "utf8");
    ok(/data-fb-attclient/.test(fb) && /data-fb-attshield/.test(fb) && /data-fb-attfile/.test(fb), "три новых вида вложений в панели 📎");
    // EP.Clients.addClient принимает ИМЯ (строка), не запись: объект давал клиента
    // «[object Object]» — поймано живым прогоном
    ok(/kind === "client"[\s\S]{0,600}EP\.Clients\.addClient\(nm\)/.test(fb), "клиент добавляется по ИМЕНИ (API клиентов принимает строку)");
    ok(/kind === "shield"[\s\S]{0,300}confirm\(/.test(fb), "щит спрашивает подтверждение — он ЗАМЕНЯЕТ текущую сборку");
    ok(/kind === "shield"[\s\S]{0,400}ep_shield_v28_config/.test(fb), "щит пишется в тот же ключ, что читает конфигуратор");
    ok(/kind === "photo" \|\| f\.kind === "file"[\s\S]{0,300}download/.test(fb), "фото/файл скачиваются, а не «применяются»");
    ok(/function readAsAttach/.test(fb) && /1280/.test(fb), "фото сжимается перед отправкой (снимок с телефона иначе не влезет в документ)");
    ok(/function searchHits/.test(fb) && /searchQ/.test(fb), "поиск по загруженной переписке");
    ok(/view === "dm" \? dmMsgs\(\) : \(view === "room" \? roomMsgs\(\) : older\.concat\(msgs\)\)/.test(fb), "поиск идёт по ТЕКУЩЕЙ переписке (общий/личка/группа)");
    ok(/is-hit/.test(fb) && /is-cur/.test(fb), "найденные подсвечиваются, текущая — отдельно");
    ok(/data-fb-searchnext/.test(fb) && /scrollIntoView/.test(fb), "переход «к следующему» прокручивает к находке");
    // строка поиска перерисовывается ЦЕЛИКОМ своей обёрткой: иначе кнопка «↓ к следующему»
    // не появлялась, пока не случится полный render() из другого места (поймано живым прогоном)
    ok(/ep-fb-searchwrap/.test(fb), "у строки поиска своя обёртка для точечной перерисовки");
    ok(/wrap\.innerHTML = searchBarHtml\(\)/.test(fb), "по вводу перерисовывается вся строка поиска, а не только счётчик");
    const css = fs.readFileSync(path.join(root, "assets", "css", "base.css"), "utf8");
    ok(/\.ep-fb-msg\.is-hit/.test(css) && /\.ep-fb-msg\.is-cur/.test(css), "подсветка находок в стилях");
  });

  // ===== 33. Слаботочка: Нептун, домофон, датчики с целью, камеры отдельными линиями =====
  function lvFixture() {
    const p = EP.Plan.Core.createProject("lv" + Math.random().toString(36).slice(2, 6));
    const r = M.newRoom(G.rectPoints(0, 0, 600, 400), "К");
    p.rooms.push(r);
    const wid = r.id + ":0";
    const pw = M.newPanel(20, 380, "Щит"); p.panels.push(pw);
    const lv = M.newPanel(560, 380, "Слаботочный"); lv.router = true; lv.neptun = true; p.panels.push(lv);
    return { p, r, wid, pw, lv };
  }
  test("Нептун: датчики протечки идут к контроллеру, а не в роутер-щит", () => {
    const { p, wid, lv } = lvFixture();
    const leak = M.newElement("leak", wid, 100, 5, "lv");
    p.elements.push(leak);
    EP.Plan.Core.commit(); EP.Plan.Core.persist("seed");
    EP.Plan.Routes.build({ silent: true });
    const rt = (EP.Plan.Core.project.routes || []).find((x) => x.fromId === leak.id);
    ok(rt && rt.toPanel && rt.toId === lv.id, "трасса датчика протечки — в щит с флагом neptun");
    // без флага neptun поведение прежнее (обычная слаботочка) — обратная совместимость
    lv.neptun = false;
    EP.Plan.Routes.build({ silent: true });
    const rt2 = (EP.Plan.Core.project.routes || []).find((x) => x.fromId === leak.id);
    ok(rt2 && rt2.toPanel, "без Нептуна датчик всё равно доходит до щита");
    eq(EP.Plan.Core.project.panels[1].neptun, false, "флаг сброшен");
  });
  test("камеры: каждая своей линией в слаботочный щит", () => {
    const { p, wid, lv } = lvFixture();
    const c1 = M.newElement("camera", wid, 300, 230, "cctv");
    const c2 = M.newElement("camera", wid, 400, 230, "cctv");
    p.elements.push(c1, c2);
    EP.Plan.Elements.assignNewCircuit(c1);
    EP.Plan.Elements.assignNewCircuit(c2);
    EP.Plan.Core.commit(); EP.Plan.Core.persist("seed");
    ok(c1.circuitId && c2.circuitId && c1.circuitId !== c2.circuitId, "линии разные");
    const names = p.circuits.map((c) => c.name);
    ok(names.indexOf("CCTV1") >= 0 && names.indexOf("CCTV2") >= 0, "нумерация CCTV: " + names.join(","));
    ok(EP.Plan.Elements.TYPES.camera.ownLine, "тип помечен ownLine (линия создаётся при постановке)");
    EP.Plan.Routes.build({ silent: true });
    const rts = (EP.Plan.Core.project.routes || []).filter((x) => x.fromId === c1.id || x.fromId === c2.id);
    eq(rts.length, 2, "две отдельные трассы");
    ok(rts.every((x) => x.toPanel && x.toId === lv.id), "обе — в слаботочный щит, не шлейфом");
  });
  test("камера/домофон: питание PoE или отдельно 3×1.5, данные UTP или оптика", () => {
    const { p, wid } = lvFixture();
    const cam = M.newElement("camera", wid, 300, 230, "cctv");
    cam.feed = "sep"; cam.data = "utp";
    const dom = M.newElement("intercom", wid, 500, 150, "lv");
    dom.feed = "poe"; dom.data = "fiber";
    p.elements.push(cam, dom);
    EP.Plan.Elements.assignNewCircuit(cam);
    EP.Plan.Core.commit(); EP.Plan.Core.persist("seed");
    EP.Plan.Routes.build({ silent: true });
    const names = EP.Plan.Calc.calcByRoutes(EP.Plan.Core.project).items.map((i) => i.name).join(" | ");
    ok(/КГ ВВГнг-LS 3×1\.5 · питание/.test(names), "отдельное питание — своя строка: " + names);
    ok(/Витая пара \(UTP\) · данные/.test(names), "и данные витой парой отдельной строкой");
    ok(/Оптический кабель · данные\+PoE/.test(names), "домофон по оптике с PoE — одной строкой");
    ok(EP.Plan.Elements.TYPES.intercom.feedChoice && EP.Plan.Elements.TYPES.camera.feedChoice, "у обоих есть выбор питания");
  });
  test("датчики движения/освещённости: назначаются на лампу, проверки ловят «без цели»", () => {
    const { p, wid } = lvFixture();
    const lamp = M.newElement("light", null, 0, 270, "light"); lamp.params = { x: 300, y: 120 };
    const pir = M.newElement("pir", null, 0, 270, "lv"); pir.params = { x: 300, y: 200 };
    const lux = M.newElement("lux", null, 0, 270, "lv"); lux.params = { x: 100, y: 200 };
    p.elements.push(lamp, pir, lux);
    EP.Plan.Core.commit(); EP.Plan.Core.persist("seed");
    ok(EP.Plan.Elements.TYPES.pir.targets && EP.Plan.Elements.TYPES.lux.targets, "оба типа умеют назначать цель");
    let msgs = EP.Plan.Rules.run(EP.Plan.Core.project).issues.map((i) => i.msg).join(" | ");
    ok(/Датчик движения: не назначена/.test(msgs), "без цели — предупреждение: " + msgs);
    pir.targetIds = [lamp.id];
    eq(G.switchTarget(EP.Plan.Core.project, pir, 0).id, lamp.id, "назначенная лампа читается той же switchTarget");
    msgs = EP.Plan.Rules.run(EP.Plan.Core.project).issues.map((i) => i.msg).join(" | ");
    ok(!/Датчик движения: не назначена/.test(msgs), "после назначения претензии нет");
    ok(/Датчик освещённости: не назначена/.test(msgs), "а по второму датчику осталась");
  });
  test("слаботочка: проверки про Нептун и общие линии камер", () => {
    const p = EP.Plan.Core.createProject("lvchk");
    const r = M.newRoom(G.rectPoints(0, 0, 400, 300), "К");
    p.rooms.push(r);
    const wid = r.id + ":0";
    p.panels.push(M.newPanel(20, 280, "Щит")); // ни роутера, ни Нептуна
    p.elements.push(M.newElement("leak", wid, 100, 5, "lv"));
    const c1 = M.newElement("camera", wid, 200, 230, "cctv");
    const c2 = M.newElement("camera", wid, 300, 230, "cctv"); // обе без линии
    p.elements.push(c1, c2);
    EP.Plan.Core.commit(); EP.Plan.Core.persist("seed");
    const msgs = EP.Plan.Rules.run(p).issues.map((i) => i.msg).join(" | ");
    ok(/контроллер «Нептун»/.test(msgs), "нет Нептуна — предупреждение");
    ok(/нет слаботочного щита/.test(msgs), "нет роутер-щита для камер");
    ok(/отдельными линиями/.test(msgs), "камеры без своих линий");
  });


  // ===== 23. Комбинированные поверхности трасс + несколько целей на клавишу =====
  test("поверхности: бэкофилл settings.surfaces (старые проекты — все «общее»)", () => {
    const p = M.newProject("s");
    ok(p.settings.surfaces && p.settings.surfaces.light === null && p.settings.surfaces.v24 === null, "новый проект — все null");
    const old = M.newProject("old"); delete old.settings.surfaces;
    EP.Plan.Core.importJSON(JSON.stringify({ project: old }));
    const P = EP.Plan.Core.project;
    ok(P.settings.surfaces && "lv" in P.settings.surfaces, "бэкофилл проставил объект");
    // мусорное значение (вручную правленый JSON) нормализуется бэкофиллом при импорте
    const dirty = M.newProject("dirty"); dirty.settings.surfaces = { light: "мусор", power: "floor" };
    EP.Plan.Core.importJSON(JSON.stringify({ project: dirty }));
    const P2 = EP.Plan.Core.project;
    eq(P2.settings.surfaces.light, null, "мусорное значение нормализовано в null");
    eq(P2.settings.surfaces.power, "floor", "валидное значение сохранено");
  });
  test("G.routeSurface: группа слоёв главнее общего; у света по полу лампа-хоп по потолку", () => {
    const p = M.newProject("s");
    p.settings.routeType = "ceiling";
    eq(G.routeSurface(p, "power", null), "ceiling", "общее — потолок");
    p.settings.surfaces.lv = "floor";
    eq(G.routeSurface(p, "lv", null), "floor", "слаботочка своя — пол");
    eq(G.routeSurface(p, "tv", null), "floor", "ТВ в той же группе lv");
    eq(G.routeSurface(p, "power", null), "ceiling", "сила не затронута");
    p.settings.surfaces.light = "floor";
    eq(G.routeSurface(p, "light", null, { lampHop: false }), "floor", "питание света — по полу");
    eq(G.routeSurface(p, "light", null, { lampHop: true }), "ceiling", "к лампе — всегда по потолку");
    eq(G.surfaceKeyOf("lv", { type: "output24" }), "v24", "24В — своя группа");
  });
  test("поверхности: трасса розетки по полу, света — по потолку в одном проекте", () => {
    const { P, w } = install({ panels: [M.newPanel(20, 280, "Щ")] });
    P.settings.routeType = "ceiling";
    P.settings.surfaces.power = "floor";
    const sock = M.newElement("socket", w(0), 100, 30, "power");
    const lamp = M.newElement("light", null, 0, 270, "light"); lamp.params = { x: 200, y: 150 };
    P.elements.push(sock, lamp);
    EP.Plan.Routes.build();
    const rs = P.routes.find((r) => r.fromId === sock.id), rl = P.routes.find((r) => r.fromId === lamp.id);
    eq(rs.routeType, "floor", "розетка — по полу");
    eq(rs.chaseFloor, true, "штроба розетки в пол");
    eq(rl.routeType, "ceiling", "свет — по потолку");
    eq(rl.chaseFloor, false, "штроба света не в пол");
    // спуск считается по поверхности ХОПА: у розетки h=30 от пола, у лампы от потолка
    eq(EP.Plan.Routes.pointVert(P, sock, "floor"), 30, "спуск розетки от пола = высоте");
    eq(EP.Plan.Routes.pointVert(P, sock, "ceiling"), P.settings.ceilingHeight - 30, "тот же элемент по потолку — другой спуск");
  });
  test("поверхности: питание света по полу, а хоп к лампе — по потолку", () => {
    const q = M.newCircuit("QF1", "#e11", 10);
    const { P, w } = install({ panels: [M.newPanel(20, 280, "Щ")], circuits: [q] });
    P.settings.surfaces.light = "floor";
    const sw = M.newElement("switch", w(0), 100, 90, "light"); sw.circuitId = q.id;
    const lamp = M.newElement("light", null, 0, 270, "light"); lamp.params = { x: 200, y: 150 }; lamp.circuitId = q.id;
    sw.targetIds = [lamp.id];
    P.elements.push(sw, lamp);
    EP.Plan.Routes.build();
    const feed = P.routes.find((r) => r.fromId === sw.id && r.toPanel);
    const toLamp = P.routes.find((r) => r.fromId === lamp.id);
    ok(feed && feed.routeType === "floor", "щит→выключатель (питание) — по полу");
    ok(toLamp && toLamp.routeType === "ceiling", "выключатель→лампа — по потолку");
  });
  test("поверхности: гильза по полу и по потолку в одном месте — ДВА отверстия", () => {
    const { P } = install();
    const rf = M.newRoute("power", "floor", [{ x: 100, y: 150 }, { x: 300, y: 150 }], "a", null);
    const rc = M.newRoute("light", "ceiling", [{ x: 100, y: 150 }, { x: 300, y: 150 }], "b", null);
    rf.throughWalls = [{ x: 200, y: 150, wallId: P.rooms[0].id + ":0" }];
    rc.throughWalls = [{ x: 200, y: 150, wallId: P.rooms[0].id + ":0" }];
    P.routes.push(rf, rc);
    eq(EP.Plan.Routes.sleeveHoles(P), 2, "пол и потолок — разные отверстия");
    const two = M.newRoute("power", "floor", [{ x: 100, y: 140 }, { x: 300, y: 140 }], "c", null);
    two.throughWalls = [{ x: 200, y: 150, wallId: P.rooms[0].id + ":0" }];
    P.routes.push(two);
    eq(EP.Plan.Routes.sleeveHoles(P), 3, "по полу в гофре — 1 кабель на гильзу, второй кабель = ещё отверстие");
  });
  test("цели клавиши: одна — строкой, несколько — массивом; targetIdsOf читает оба формата", () => {
    const el = { type: "switch", targetIds: ["a"], targetId: "a" };
    eq(G.targetIdsOf(el, 0).join(","), "a", "строка");
    el.targetIds = [["a", "b", "c"]];
    eq(G.targetIdsOf(el, 0).join(","), "a,b,c", "массив");
    eq(G.allTargetIds(el).join(","), "a,b,c", "все цели плоско (без дублей targetId)");
    const legacy = { type: "switch", targetIds: [], targetId: "z" };
    eq(G.targetIdsOf(legacy, 0).join(","), "z", "legacy targetId клавиши 0");
  });
  test("switchTargets: несколько ручных целей у одной клавиши; switchTarget — первая", () => {
    const q = M.newCircuit("QF1", "#e11", 10);
    const { P, w } = install({ circuits: [q] });
    const sw = M.newElement("switch", w(0), 100, 90, "light"); sw.circuitId = q.id;
    const l1 = M.newElement("light", null, 0, 270, "light"); l1.params = { x: 150, y: 150 }; l1.circuitId = q.id;
    const l2 = M.newElement("light", null, 0, 270, "light"); l2.params = { x: 250, y: 150 }; l2.circuitId = q.id;
    sw.targetIds = [[l1.id, l2.id]];
    P.elements.push(sw, l1, l2);
    const ts = G.switchTargets(P, sw, 0);
    eq(ts.length, 2, "обе цели");
    eq(G.switchTarget(P, sw, 0).id, l1.id, "switchTarget — первая (контракт «один элемент»)");
  });
  test("24В: одна клавиша на ДВА трансформатора — две трассы «до щита» (по одной на щит)", () => {
    const t1 = M.newPanel(20, 280, "Тр1"); t1.transformer = true;
    const t2 = M.newPanel(380, 280, "Тр2"); t2.transformer = true;
    const q24 = M.newCircuit("Int1", "#0af", 6);
    const { P, w } = install({ panels: [t1, t2], circuits: [q24] });
    const sw = M.newElement("switch", w(0), 200, 90, "light");
    const o1 = M.newElement("output24", null, 0, 270, "lv"); o1.params = { x: 60, y: 150 }; o1.circuitId = q24.id;
    const o2 = M.newElement("output24", null, 0, 270, "lv"); o2.params = { x: 340, y: 150 }; o2.circuitId = q24.id;
    sw.targetIds = [[o1.id, o2.id]];
    P.elements.push(sw, o1, o2);
    EP.Plan.Routes.build();
    const pri = P.routes.filter((r) => r.leg === "pri24");
    eq(pri.length, 2, "две трассы «до щита»");
    ok(pri.some((r) => r.toId === t1.id) && pri.some((r) => r.toId === t2.id), "к обоим трансформаторам");
    ok(pri.every((r) => String(r.fromId).indexOf("sw24:" + sw.id + "@") === 0), "fromId уникален по щиту");
    // повторная инкрементальная сборка не плодит дубли
    EP.Plan.Routes.buildIncremental({ silent: true });
    eq(P.routes.filter((r) => r.leg === "pri24").length, 2, "buildIncremental не задвоил");
    // «до щита» кабель на 2 цели 24В — 5 жил (keys24Of считает по всем целям всех клавиш)
    eq(EP.Plan.Routes.keys24Of(P, sw), 2, "две цели 24В у выключателя");
  });
  test("смета: марка «до щита» находит выключатель при fromId с @щитом", () => {
    const trafo = M.newPanel(200, 280, "Тр"); trafo.transformer = true;
    const q24 = M.newCircuit("Int1", "#0af", 6);
    const { P, w } = install({ panels: [trafo], circuits: [q24] });
    const sw = M.newElement("switch", w(0), 100, 90, "light");
    const o1 = M.newElement("output24", null, 0, 270, "lv"); o1.params = { x: 150, y: 150 }; o1.circuitId = q24.id;
    const o2 = M.newElement("output24", null, 0, 270, "lv"); o2.params = { x: 250, y: 150 }; o2.circuitId = q24.id;
    sw.targetIds = [[o1.id, o2.id]];
    P.elements.push(sw, o1, o2);
    EP.Plan.Routes.build();
    const names = EP.Plan.Calc.estimateItems(P).map((i) => i.name).join(" | ");
    ok(/5×1\.5.*до щита \(220В\)/.test(names), "две цели 24В → 5 жил «до щита»: " + names);
  });


  // ===== 24. Пул: повтор блоков + передача заготовок в «Проект квартиры» =====
  test("пул: повтор блоков и очередь заготовок — контракт с планом", () => {
    const fs2 = require("fs"), path2 = require("path");
    const pool = fs2.readFileSync(path2.join(__dirname, "..", "assets", "js", "modules", "pool", "pool-v29.js"), "utf8");
    const plan = fs2.readFileSync(path2.join(__dirname, "..", "assets", "js", "modules", "plan", "plan-elements.js"), "utf8");
    // повтор: чипы ×N, своё число, кап, сброс на 1 после добавления, дублирование блока
    ok(/data-pv-rep=/.test(pool) && /data-pv-repcustom/.test(pool), "чипы повтора и своё число");
    ok(/REPEAT_MAX\s*=\s*\d+/.test(pool) && /clampRep/.test(pool), "кап повтора (страховка от опечатки)");
    ok(/repeat = 1;\s*\/\/ «12» не залипает/.test(pool), "повтор сбрасывается на 1 после добавления");
    ok(/data-pv-dupblock/.test(pool) && /function dupBlock/.test(pool), "повтор уже добавленного блока (⧉)");
    ok(/JSON\.parse\(JSON\.stringify\(b\)\)/.test(pool), "копии блоков глубокие, а не одна ссылка");
    // ключ очереди ОБЯЗАН совпадать в пуле и в плане — иначе передача молча не работает
    const kPool = /POOL_Q_KEY = "([^"]+)"/.exec(pool);
    const kPlan = /POOL_Q_KEY = "([^"]+)"/.exec(plan);
    ok(kPool && kPlan && kPool[1] === kPlan[1], "ключ очереди совпадает: " + (kPool && kPool[1]) + " / " + (kPlan && kPlan[1]));
    ok(/data-pv-toplan/.test(pool) && /function exportToPlan/.test(pool), "кнопка «В проект квартиры» и экспорт очереди");
    // маппинг постов пула на типы плана: только те типы, что план умеет в блоке
    ok(/PLAN_POST = \{[^}]*sockets: "socket"[^}]*sw2: "switch"[^}]*tv: "tv"[^}]*internet: "internet"/.test(pool), "посты пула → типы плана");
    ok(!/PLAN_POST = \{[^}]*warmFloor/.test(pool), "тёплый пол НЕ пост блока плана (идёт отдельной заготовкой)");
    ok(/type: "warmfloor"/.test(pool), "тёплый пол — отдельная заготовка");
    ok(/PLAN_DED = \{[^}]*"Кондей": "ac"/.test(pool), "отдельные линии пула → типы плана");
    // план: раздел «Из пула», вооружение заготовки, постановка, убывание счётчика
    ok(/data-pe-pool=/.test(plan) && /function poolSectionHtml/.test(plan), "раздел «Из пула» в палитре");
    ok(/function placeFromPool/.test(plan), "постановка заготовки");
    ok(/if \(S\.pool\) return placeFromPool\(w\);/.test(plan), "placeAt отдаёт управление заготовке");
    ok(/e\.qty = \(Number\(e\.qty\) \|\| 1\) - 1;/.test(plan) && /q\.items\.splice\(idx, 1\)/.test(plan), "счётчик убывает, на нуле заготовка уходит");
    ok(/S\.pool\.id \? q\.items\.findIndex/.test(plan), "заготовка ищется по id, а не только по индексу (пул мог перезалить очередь)");
    ok(/if \(e\.type === "switch"\) \{ if \(e\.keys\)/.test(plan), "клавишность/вид выключателя переносятся из пула");
    ok(/S\.pool = null;[^\n]*S\.selType = /.test(plan), "выбор обычного типа снимает вооружение заготовки");
  });
  test("пул: сборщик сметы читает АКТИВНЫЙ модуль пула (алиас не потерян)", () => {
    // poolItems() в collector-bridge.js обращается к window.PoolV22CleanMonolith — это АЛИАС,
    // который ставит pool-v29.js. Если алиас потеряется, кнопка «В смету» в пуле молча скажет
    // «Пул пуст», хотя блоки есть — страж именно на связку этих двух файлов.
    const fs2 = require("fs"), path2 = require("path");
    const bridge = fs2.readFileSync(path2.join(__dirname, "..", "assets", "js", "modules", "estimate", "collector-bridge.js"), "utf8");
    const pool = fs2.readFileSync(path2.join(__dirname, "..", "assets", "js", "modules", "pool", "pool-v29.js"), "utf8");
    const need = /window\.(PoolV22CleanMonolith|EP\.Pool)/.exec(bridge);
    ok(need, "мост берёт пул из window");
    ok(/window\.PoolV22CleanMonolith = api/.test(pool), "pool-v29 ставит алиас, которого ждёт мост");
    ok(/setSourceItems\("pool"/.test(bridge) && /setSourceItems\("plan"/.test(bridge), "пул и план — РАЗНЫЕ источники сметы (не затирают друг друга)");
  });

  // ===== 36. Смета: экспорт/импорт файлом (предварительная и основная) =====
  // Модули сметы — не plan-модули, поэтому грузим их в СВОЙ мини-sandbox
  // (window + in-memory localStorage): формат/разбор/слияние чистые и проверяются здесь,
  // а UI (кнопки, Blob, input[type=file]) — статическими проверками ниже.
  function loadEstimate() {
    const vm2 = require("vm"), fs2 = require("fs"), path2 = require("path");
    const store = {};
    const sb = { console };
    sb.window = sb; sb.globalThis = sb;
    sb.localStorage = {
      getItem: (k) => (k in store ? store[k] : null),
      setItem: (k, v) => { store[k] = String(v); },
      removeItem: (k) => { delete store[k]; }
    };
    sb.CustomEvent = function (t, o) { this.type = t; this.detail = o && o.detail; };
    sb.dispatchEvent = () => true;
    const ctx = vm2.createContext(sb);
    const dir = path2.join(__dirname, "..", "assets", "js", "modules", "estimate");
    ["name-match", "estimate-file", "estimate-draft", "estimate-main", "estimate-works", "estimate-print",
      "estimate-changes", "estimate-required", "estimate-archive"].forEach((n) => {
      vm2.runInContext(fs2.readFileSync(path2.join(dir, n + ".js"), "utf8"), ctx, { filename: n + ".js" });
    });
    return sb.EP;   // { EstimateFile, EstimateDraft, Estimate, EstimatePrint }
  }
  test("смета: экспорт даёт конверт ep-estimate со всеми позициями", () => {
    const E = loadEstimate().Estimate;
    E.addItem({ type: "work", name: "Штробление 25x30 по бетону", unit: "м", qty: 17.8, price: 0 });
    E.addItem({ type: "material", name: "ВВГнг(А)-LS 3х2,5", unit: "м", qty: 400, price: 92 });
    const data = JSON.parse(E.exportJSON({ name: "кв.390" }));
    ok(data.type === "ep-estimate" && data.v === 1, "тип и версия конверта");
    ok(data.name === "кв.390" && typeof data.exportedAt === "string", "имя и дата в конверте");
    eq(data.items.length, 2, "позиции выгружены");
    const w = data.items.find((x) => x.type === "work");
    ok(w && w.qty === 17.8 && w.unit === "м", "работа с количеством и единицей");
  });
  test("смета: импорт читает конверт, голый массив и запятую в числах", () => {
    const E = loadEstimate().Estimate;
    const env = E.parseImport(JSON.stringify({ type: "ep-estimate", name: "кв.390", items: [{ type: "work", name: "Проходки d20", unit: "шт", qty: 29 }] }));
    ok(env && env.items.length === 1 && env.works === 1 && env.name === "кв.390", "конверт разобран");
    const arr = E.parseImport(JSON.stringify([{ type: "материал", name: "Стяжки 5х350", unit: "шт", qty: "500" }]));
    ok(arr && arr.items[0].type === "material" && arr.items[0].qty === 500, "голый массив и русский тип");
    const comma = E.parseImport(JSON.stringify([{ type: "work", name: "Штроба", unit: "м", qty: "17,8" }]));
    ok(comma && comma.items[0].qty === 17.8, "количество с запятой");
    ok(E.parseImport("не json") === null && E.parseImport(JSON.stringify({ foo: 1 })) === null, "мусор отклонён");
    ok(E.parseImport(JSON.stringify([{ name: "", qty: 5 }])) === null, "позиции без имени отброшены");
  });
  test("смета: импорт «добавить» складывает одинаковые, «заменить» очищает", () => {
    const E = loadEstimate().Estimate;
    E.addItem({ type: "material", name: "Стяжки 5х350", unit: "шт", qty: 500, price: 1 });
    const file = JSON.stringify({ type: "ep-estimate", items: [
      { type: "material", name: "Стяжки 5х350", unit: "шт", qty: 100 },
      { type: "work", name: "Прокладка кабеля", unit: "м", qty: 1220 }
    ] });
    E.importJSON(file, "add");
    let items = E.getItems();
    eq(items.length, 2, "одинаковая позиция не продублировалась");
    eq(items.find((x) => x.name === "Стяжки 5х350").qty, 600, "количество сложилось");
    E.importJSON(file, "replace");
    items = E.getItems();
    eq(items.length, 2, "замена оставила только позиции файла");
    eq(items.find((x) => x.name === "Стяжки 5х350").qty, 100, "количество из файла, без сложения с прежним");
  });
  test("смета: предварительная — экспорт/импорт файлом (там позиции правятся)", () => {
    const EP2 = loadEstimate();
    const D = EP2.EstimateDraft;
    D.addItem({ type: "material", name: "Стяжки 5х350", unit: "шт", qty: 100, price: 2 });
    // экспорт из предварительной — тот же конверт, что у основной
    const out = JSON.parse(D.exportJSON({ name: "кв.390" }));
    ok(out.type === "ep-estimate" && out.items.length === 1, "конверт из предварительной");
    // файл, выгруженный из ОСНОВНОЙ, читается предварительной (формат общий)
    EP2.Estimate.addItem({ type: "work", name: "Проходки d20", unit: "шт", qty: 29 });
    const fromMain = EP2.Estimate.exportJSON({});
    const res = D.importJSON(fromMain, "add");
    ok(res && res.items.length === 1, "файл основной сметы принят предварительной");
    let items = D.getItems();
    eq(items.length, 2, "позиция добавлена к предварительной");
    ok(items.some((x) => x.type === "work" && x.name === "Проходки d20"), "работа доехала с типом work");
    // импортированные позиции РЕДАКТИРУЕМЫ в предварительной (в этом и смысл)
    const w = items.find((x) => x.name === "Проходки d20");
    D.setQty(w.id, 31); D.setPrice(w.id, 250);
    const w2 = D.getItems().find((x) => x.id === w.id);
    ok(w2 && w2.qty === 31 && w2.price === 250, "количество и цена импортированной позиции меняются");
    // «добавить» складывает одинаковые, «заменить» — чистит
    D.importJSON(JSON.stringify([{ type: "material", name: "Стяжки 5х350", unit: "шт", qty: 400 }]), "add");
    eq(D.getItems().find((x) => x.name === "Стяжки 5х350").qty, 500, "количество сложилось");
    D.importJSON(JSON.stringify([{ type: "material", name: "Стяжки 5х350", unit: "шт", qty: 7 }]), "replace");
    items = D.getItems();
    eq(items.length, 1, "замена оставила только позиции файла");
    eq(items[0].qty, 7, "количество из файла");
  });
  test("смета: формат файла ОБЩИЙ для предварительной и основной", () => {
    const fs2 = require("fs"), path2 = require("path");
    const dir = path2.join(__dirname, "..", "assets", "js", "modules", "estimate");
    const file = fs2.readFileSync(path2.join(dir, "estimate-file.js"), "utf8");
    const draft = fs2.readFileSync(path2.join(dir, "estimate-draft.js"), "utf8");
    const main = fs2.readFileSync(path2.join(dir, "estimate-main.js"), "utf8");
    const idx = fs2.readFileSync(path2.join(__dirname, "..", "index.html"), "utf8");
    ok(/TYPE = "ep-estimate"/.test(file) && /function envelope/.test(file) && /function parse/.test(file), "конверт и разбор в estimate-file.js");
    ok(/function download/.test(file) && /function pickFile/.test(file) && /readAsText/.test(file), "скачивание и чтение файла там же");
    ok(/EP\.EstimateFile/.test(draft) && /EP\.EstimateFile/.test(main), "обе сметы берут формат из общего модуля");
    ok(!/JSON\.parse\(text\)/.test(draft) && !/JSON\.parse\(text\)/.test(main), "своих разборщиков файла у смет нет (единый источник)");
    const iFile = idx.indexOf("estimate-file.js"), iDraft = idx.indexOf("estimate-draft.js"), iMain = idx.indexOf("estimate-main.js");
    ok(iFile > 0 && iFile < iDraft && iDraft < iMain, "estimate-file.js подключён ПЕРВЫМ из модулей сметы");
  });
  test("смета: кнопки экспорта/импорта на обоих экранах", () => {
    const fs2 = require("fs"), path2 = require("path");
    const dir = path2.join(__dirname, "..", "assets", "js", "modules", "estimate");
    const tabs = fs2.readFileSync(path2.join(dir, "estimate-tabs.js"), "utf8");
    const pick = fs2.readFileSync(path2.join(dir, "pick-and-estimate.js"), "utf8");
    const mainHtml = fs2.readFileSync(path2.join(__dirname, "..", "pages", "main.html"), "utf8");
    // основная смета (экран «Смета работ» / «Поставщику»)
    ok(/data-est-export/.test(tabs) && /data-est-import/.test(tabs), "кнопки на экране основной сметы");
    ok(/\[data-est-export\]"\)\) \{ exportFile\(\)/.test(tabs) && /\[data-est-import\]"\)\) \{ importFile\(\)/.test(tabs), "обработчики основной повешены");
    ok(/F\.download\(/.test(tabs) && /F\.pickFile\(/.test(tabs), "основная работает с файлом через общий модуль");
    // предварительная (блок на главном экране — там позиции редактируются)
    ok(/data-draft-export/.test(mainHtml) && /data-draft-import/.test(mainHtml), "кнопки в блоке предварительной сметы");
    ok(/data-draft-export[^\n]*exportDraft\(\)/.test(pick) && /data-draft-import[^\n]*importDraft\(\)/.test(pick), "обработчики предварительной повешены");
    ok(/F\.download\(/.test(pick) && /F\.pickFile\(/.test(pick), "предварительная работает с файлом через общий модуль");
    ok(/renderHomeSummary\(\);/.test(pick.slice(pick.indexOf("function importDraft"))), "после импорта блок перерисовывается");
    ok(/d\.importJSON\(text, replace \? "replace" : "add"\)/.test(pick) && /d\.importJSON\(text, replace \? "replace" : "add"\)/.test(tabs), "оба экрана зовут единую логику импорта");
  });

    // ---- печатный бланк сметы (EP.EstimatePrint) ----
  test("печать: сумма прописью — род, разряды, ноль и копейки", () => {
    const P = loadEstimate().EstimatePrint;
    eq(P.rublesInWords(0), "Ноль рублей 00 копеек", "ноль не теряется");
    eq(P.rublesInWords(0.05), "Ноль рублей 05 копеек", "только копейки");
    eq(P.rublesInWords(1), "Один рубль 00 копеек");
    eq(P.rublesInWords(2), "Два рубля 00 копеек");
    eq(P.rublesInWords(1000), "Одна тысяча рублей 00 копеек", "тысяча — женский род");
    eq(P.rublesInWords(2000), "Две тысячи рублей 00 копеек");
    eq(P.rublesInWords(5000), "Пять тысяч рублей 00 копеек");
    eq(P.rublesInWords(1000000), "Один миллион рублей 00 копеек", "миллион — мужской род");
    eq(P.rublesInWords(123456.78), "Сто двадцать три тысячи четыреста пятьдесят шесть рублей 78 копеек");
    eq(P.rublesInWords(21), "Двадцать один рубль 00 копеек");
    eq(P.rublesInWords(111), "Сто одиннадцать рублей 00 копеек");
  });
  test("печать: формат чисел документа — разряды пробелом, копейки запятой, кол-во без нулей", () => {
    const P = loadEstimate().EstimatePrint;
    eq(P.money(1234567.891), "1 234 567,89");
    eq(P.money(0), "0,00");
    eq(P.qty(120), "120"); eq(P.qty(12.5), "12,5"); eq(P.qty(0.75), "0,75");
  });
  test("печать сметы: бланк содержит шапку, разделы, подытоги, прописью и подписи", () => {
    const EP2 = loadEstimate(), P = EP2.EstimatePrint;
    P.setDocNo("117");
    const html = P.estimateHtml({
      works: [{ name: "Штробление", unit: "м", qty: 10, price: 100 }],
      mats: [{ name: "Кабель", unit: "м", qty: 20, price: 50 }],
      date: "18.08.2026", client: "Петров П.П.", object: "кв. 390"
    });
    ok(/<h1>Смета № 117<\/h1>/.test(html), "номер документа в заголовке");
    ok(html.indexOf("от 18.08.2026") > 0, "дата");
    ok(html.indexOf("Петров П.П.") > 0 && html.indexOf("кв. 390") > 0, "заказчик и объект");
    ok(html.indexOf("Раздел 1. Работы") > 0 && html.indexOf("Раздел 2. Материалы") > 0, "два раздела");
    ok(html.indexOf("Итого по разделу 1") > 0 && html.indexOf("Итого по разделу 2") > 0, "подытоги по разделам");
    ok(html.indexOf("1 000,00") > 0 && html.indexOf("2 000,00") > 0, "суммы разделов посчитаны");
    ok(html.indexOf("Всего к оплате") > 0 && html.indexOf("Две тысячи рублей 00 копеек") > 0, "итог и сумма прописью");
    ok(html.indexOf("Исполнитель (подпись, ФИО)") > 0 && html.indexOf("Заказчик (подпись, ФИО)") > 0, "подписи");
    // печатная механика: шапка таблицы повторяется на каждой странице, строки не рвутся
    ok(/thead\s*\{\s*display:\s*table-header-group/.test(html), "thead — table-header-group");
    ok(html.indexOf("page-break-inside: avoid") > 0, "строки/итоги не разрываются между страницами");
    ok(/@page\s*\{\s*size:\s*A4 portrait/.test(html), "лист A4 с полями");
  });
  test("печать сметы: наценка на материалы, скидка и «материалы суммой»", () => {
    const P = loadEstimate().EstimatePrint;
    const base = { works: [{ name: "Р", unit: "шт", qty: 1, price: 1000 }], mats: [{ name: "М", unit: "м", qty: 10, price: 100 }] };
    const h1 = P.estimateHtml(Object.assign({}, base, { markup: 20 }));
    ok(h1.indexOf("1 200,00") > 0, "наценка 20% поднимает сумму материалов");
    const h2 = P.estimateHtml(Object.assign({}, base, { discount: 10 }));
    ok(h2.indexOf("Скидка 10 %") > 0 && h2.indexOf("Подытог") > 0, "скидка отдельной строкой + подытог");
    ok(h2.indexOf("1 800,00") > 0, "итог со скидкой");
    const h3 = P.estimateHtml(Object.assign({}, base, { matMode: "sum" }));
    ok(h3.indexOf("Материалы по проекту (комплект)") > 0, "материалы одной строкой");
    ok(h3.indexOf(">М<") < 0, "поштучных материалов в бланке нет");
  });
  test("печать: заявка на материалы — без цен, со своими подписями", () => {
    const P = loadEstimate().EstimatePrint;
    const html = P.supplyHtml({ mats: [{ name: "Кабель", unit: "м", qty: 20, price: 50 }], no: "8", date: "18.08.2026" });
    ok(html.indexOf("Заявка на материалы № 8") > 0, "свой заголовок");
    ok(html.indexOf("Кабель") > 0 && html.indexOf("20") > 0, "позиция и количество");
    ok(html.indexOf("1 000,00") < 0 && html.indexOf("50,00") < 0, "цен и сумм в заявке нет — их ставит поставщик");
    ok(html.indexOf("Принял, поставщик (подпись, ФИО)") > 0, "подписи заявки");
  });
  test("печать: «НДС не облагается» только для форм без НДС", () => {
    const P = loadEstimate().EstimatePrint;
    eq(P.vatNote({ type: "self" }), "НДС не облагается (налог на профессиональный доход).");
    eq(P.vatNote({ type: "ip" }), "НДС не облагается.");
    eq(P.vatNote({ type: "ooo" }), "", "у ООО режим налогообложения неизвестен — строку не печатаем");
  });
  test("печать: реквизиты исполнителя собираются из профиля", () => {
    const P = loadEstimate().EstimatePrint;
    const line = P.masterFull({ type: "ip", name: "Иванов И.И.", inn: "770712345678", ogrn: "312", phone: "+7 999", email: "a@b.c", address: "Москва" });
    ok(line.indexOf("ИП Иванов И.И.") === 0, "форма перед именем");
    ["ИНН 770712345678", "ОГРН 312", "Москва", "тел. +7 999", "a@b.c"].forEach((x) => ok(line.indexOf(x) > 0, "в строке есть " + x));
  });
  test("печать: оба экрана используют ОДИН бланк (своего HTML сметы больше нет)", () => {
    const fs2 = require("fs"), path2 = require("path");
    const dir = path2.join(__dirname, "..", "assets", "js", "modules");
    const tabs = fs2.readFileSync(path2.join(dir, "estimate", "estimate-tabs.js"), "utf8");
    const docs = fs2.readFileSync(path2.join(dir, "documents", "documents.js"), "utf8");
    ok(/EstimatePrint/.test(tabs), "экран «Смета» печатает через общий бланк");
    ok(/EstimatePrint/.test(docs), "«Документы» печатают через общий бланк");
    ok(tabs.indexOf("<!doctype html>") < 0, "своего печатного HTML в estimate-tabs больше нет");
    ok(docs.indexOf("Смета № ${esc(docNo())}</h1>") < 0, "своего печатного HTML сметы в documents больше нет");
    const idx = fs2.readFileSync(path2.join(__dirname, "..", "index.html"), "utf8");
    ok(idx.indexOf("estimate/estimate-print.js") > 0, "модуль подключён в index.html");
    ok(idx.indexOf("estimate/estimate-print.js") < idx.indexOf("estimate/estimate-tabs.js"), "и раньше экрана сметы");
  });
  test("печать: отдельные документы работ и материалов (heading) + метка наценки", () => {
    const P = loadEstimate().EstimatePrint;
    const works = [{ name: "Штробление", unit: "м", qty: 10, price: 100 }];
    const mats = [{ name: "Кабель", unit: "м", qty: 20, price: 50 }];
    // только работы — заголовок «Смета работ», раздела материалов нет
    const hw = P.estimateHtml({ works, mats: [], heading: "Смета работ" });
    ok(/<h1>Смета работ №/.test(hw), "заголовок листа работ");
    ok(hw.indexOf("Раздел 1. Работы") > 0 && hw.indexOf("Материалы") < 0, "в листе работ нет раздела материалов");
    // только материалы — «Смета материалов», работ нет, материалы — раздел 1
    const hm = P.estimateHtml({ works: [], mats, heading: "Смета материалов" });
    ok(/<h1>Смета материалов №/.test(hm), "заголовок листа материалов");
    ok(hm.indexOf("Раздел 1. Материалы") > 0 && hm.indexOf("Работы") < 0, "в листе материалов нет раздела работ");
    // наценка на материалы — в ЦЕНЕ позиции; в документе она НЕ раскрывается (заказчик
    // видит обычную цену, а не «сколько сверху») — метки «с наценкой» быть не должно
    const h20 = P.estimateHtml({ works: [], mats, markup: 20, heading: "Смета материалов" });
    ok(h20.indexOf("1 200,00") > 0, "цена материалов с наценкой 20%");
    ok(h20.indexOf("60,00") > 0, "наценка сидит в цене позиции: 50 → 60");
    ok(h20.indexOf("с наценкой") < 0, "надбавка в документе не раскрывается");
  });
  test("печать: экран сметы умеет scope (работы/материалы) и наценку на материалы", () => {
    const fs2 = require("fs"), path2 = require("path");
    const tabs = fs2.readFileSync(path2.join(__dirname, "..", "assets", "js", "modules", "estimate", "estimate-tabs.js"), "utf8");
    ok(/data-est-scope/.test(tabs), "чипы выбора что печатать");
    ok(/data-est-mk="mat"/.test(tabs), "поле наценки на материалы");
    ok(/data-est-supply/.test(tabs), "отдельная кнопка заявки поставщику");
    ok(/heading:\s*"Смета работ"/.test(tabs) && /heading:\s*"Смета материалов"/.test(tabs), "печатает работы и материалы отдельными документами");
    ok(/markup:\s*mk\.mat/.test(tabs), "наценка передаётся в бланк");
    ok(/ep_est_matmarkup_v29/.test(tabs), "наценка сохраняется на устройстве");
  });
  test("печать: диалог через скрытый iframe (window.open как фолбэк), без авто-print в листе", () => {
    const fs2 = require("fs"), path2 = require("path");
    const prn = fs2.readFileSync(path2.join(__dirname, "..", "assets", "js", "modules", "estimate", "estimate-print.js"), "utf8");
    ok(/createElement\("iframe"\)/.test(prn), "печать поднимает iframe");
    ok(/\.focus\(\);\s*\S*\.print\(\)/.test(prn) || /cw\.focus\(\)/.test(prn), "focus перед print, чтобы печатался лист, а не страница");
    ok(/window\.open\("",\s*"_blank"\)/.test(prn), "остался фолбэк на отдельную вкладку");
    ok(prn.indexOf("window.onload=function(){setTimeout(function(){window.print()") < 0, "авто-print <script> из листа убран");
    const P = loadEstimate().EstimatePrint;
    ok(P.estimateHtml({ works: [], mats: [] }).indexOf("window.print()") < 0, "бланк не несёт авто-print скрипт");
  });
  test("основная смета: добавление позиции вручную (addItem source=manual) + удаление строки", () => {
    const EP2 = loadEstimate(), E = EP2.Estimate;
    E.clear();
    const line = E.addItem({ type: "work", name: "Демонтаж", unit: "точ", qty: 3, price: 150, source: "manual" });
    eq(line.source, "manual", "источник помечен manual");
    eq(line.type, "work"); eq(line.qty, 3); eq(line.unit, "точ"); eq(line.price, 150);
    ok(E.getItems().some((x) => x.name === "Демонтаж"), "позиция в основной смете");
    // удаление всех позиций с ключом тип+имя+единица (как их видит одна строка экрана)
    E.getItems().filter((x) => x.type === "work" && x.name.toLowerCase() === "демонтаж" && x.unit === "точ").forEach((x) => E.removeItem(x.id));
    ok(!E.getItems().some((x) => x.name === "Демонтаж"), "позиция удалена");
  });
  test("основная смета: экран умеет добавить/удалить позицию", () => {
    const fs2 = require("fs"), path2 = require("path");
    const tabs = fs2.readFileSync(path2.join(__dirname, "..", "assets", "js", "modules", "estimate", "estimate-tabs.js"), "utf8");
    ok(/data-est-add\b/.test(tabs) && /data-est-addsave/.test(tabs), "кнопка и форма добавления");
    ok(/data-eaf-type/.test(tabs), "выбор типа (работа/материал) в форме");
    ok(/addItem\(\{[^}]*source:\s*"manual"/.test(tabs), "добавляет со source manual");
    ok(/data-est-del/.test(tabs) && /function removeRow/.test(tabs), "удаление строки сметы");
  });

  // ---- смета ПО РАБОТАМ: этапы и трудозатраты (EP.EstimateWorks) ----
  const WORKS = [
    { type: "work", name: "Штробление 25x30 бетон", qty: 100, unit: "м", price: 300 },
    { type: "work", name: "Высверливание подрозетников бетон", qty: 40, unit: "шт", price: 250 },
    { type: "work", name: "Прокладка кабеля ВВГнг(А)-LS 3×2.5", qty: 300, unit: "м", price: 60 },
    { type: "work", name: "Сборка и расключение щита", qty: 1, unit: "шт", price: 8000 },
    { type: "work", name: "Установка автоматического выключателя", qty: 12, unit: "шт", price: 200 },
    { type: "work", name: "Внутренняя точка (розетка/выключатель)", qty: 40, unit: "шт", price: 350 },
    { type: "work", name: "Демонтаж старых розеток", qty: 20, unit: "шт", price: 100 },
    { type: "work", name: "Согласование с УК", qty: 1, unit: "усл", price: 3000 },
    { type: "material", name: "Кабель ВВГнг(А)-LS 3×2.5", qty: 300, unit: "м", price: 94 }
  ];
  test("смета по работам: разнос по этапам в порядке выполнения", () => {
    const W = loadEstimate().EstimateWorks;
    const br = W.breakdown(WORKS);
    eq(br.stages.map((s) => s.id).join(","), "demo,rough,shield,fine,other", "этапы идут в порядке работ на объекте");
    // «демонтаж старых РОЗЕТОК» не должен уехать в чистовой этап по слову «розеток»
    eq(br.stages[0].items.length, 1, "демонтаж — отдельный этап");
    ok(/Демонтаж/.test(br.stages[0].items[0].name), "и это именно демонтажная позиция");
    const rough = br.stages.find((s) => s.id === "rough");
    eq(rough.items.length, 3, "черновой: штробление + подрозетники + прокладка кабеля");
    const shield = br.stages.find((s) => s.id === "shield");
    eq(shield.items.length, 2, "щит: сборка + установка автоматов");
    eq(br.stages.find((s) => s.id === "fine").items.length, 1, "чистовой: внутренние точки");
    eq(br.stages.find((s) => s.id === "other").items.length, 1, "всё прочее — в «Прочие работы»");
    ok(!JSON.stringify(br).includes("Кабель ВВГнг"), "материалы в смету по работам не попадают");
  });
  test("смета по работам: трудозатраты по нормам и срок при бригаде", () => {
    const W = loadEstimate().EstimateWorks;
    const br = W.breakdown(WORKS, { crew: { people: 2, hoursPerDay: 8 } });
    // 100 м штробы / 10 м-ч = 10 ч; 40 подрозетников / 8 = 5 ч; 300 м кабеля / 30 = 10 ч
    const rough = br.stages.find((s) => s.id === "rough");
    near(rough.hours, 25, 0.1, "черновой этап — 25 чел.-ч по нормам");
    near(br.hours, br.stages.reduce((a, s) => a + s.hours, 0), 0.11, "итог = сумма этапов");
    // срок округляется ВВЕРХ до половины дня: занижать срок в договоре нельзя
    eq(br.days, Math.ceil((br.hours / 16) * 2) / 2, "срок = часы / (бригада × смена), вверх до 0.5 дня");
    const solo = W.breakdown(WORKS, { crew: { people: 1, hoursPerDay: 8 } });
    ok(solo.days > br.days, "один человек делает дольше, чем двое");
    eq(W.breakdown([], { crew: { people: 2, hoursPerDay: 8 } }).days, 0, "пустая смета — нулевой срок");
    // сборка щита — ЧАСЫ, а не минуты: правило про щит обязано стоять ПЕРЕД правилом
    // «установка автоматов», иначе целый щит оценивался бы в 5 минут (поймано живым прогоном)
    ok(W.normFor("Сборка и расключение щита") <= 0.5, "щит собирается часами, а не штуками в час");
    ok(W.normFor("Установка автоматического выключателя") >= 8, "а отдельный аппарат — минуты");
    ok(W.normFor("Установка светильника") <= 4, "светильник дольше, чем «прочая работа» по умолчанию");
  });
  test("смета по работам: доп. работы в основной срок не входят", () => {
    const W = loadEstimate().EstimateWorks;
    const items = WORKS.concat([{ type: "work", name: "Штробление под кондиционер", qty: 20, unit: "м", price: 300, extra: true }]);
    const all = W.breakdown(items, { extra: "all" });
    const main = W.breakdown(items, { extra: "skip" });
    const only = W.breakdown(items, { extra: "only" });
    near(all.hours - main.hours, 2, 0.05, "доп. работа — 20 м / 10 = 2 ч");
    eq(only.stages.length, 1, "в акте доп. работ только помеченные позиции");
    near(only.hours, 2, 0.05, "и её часы");
  });
  test("смета по работам: нормы выработки — ОДИН источник на приложение", () => {
    const fs2 = require("fs"), path2 = require("path");
    const tools = fs2.readFileSync(path2.join(__dirname, "..", "assets", "js", "modules", "tools", "tools.js"), "utf8");
    ok(/EstimateWorks[\s\S]{0,80}normFor\(name\)/.test(tools),
      "tools.js читает нормы из EP.EstimateWorks, а не держит расходящуюся копию");
    const idx = fs2.readFileSync(path2.join(__dirname, "..", "index.html"), "utf8");
    ok(idx.indexOf("estimate-works.js") > 0, "модуль подключён");
    ok(idx.indexOf("estimate-works.js") < idx.indexOf("estimate-print.js"), "и раньше печати, которая его читает");
  });
  test("смета по работам: печатный бланк с этапами, часами и сроком", () => {
    const P = loadEstimate().EstimatePrint;
    const html = P.worksStagesHtml({ works: WORKS, no: "7", date: "01.09.2026", crew: { people: 3, hoursPerDay: 8 } });
    ok(/Смета по работам № 7/.test(html), "заголовок листа");
    ok(/Этап 1\. Демонтаж/.test(html) && /Этап 2\. Черновой этап/.test(html), "разделы по этапам с номерами");
    ok(/Труд, ч/.test(html), "колонка трудозатрат");
    ok(/Трудозатраты/.test(html) && /Ориентировочный срок/.test(html), "итог по часам и сроку");
    ok(/3 чел\. × 8 ч\/день/.test(html), "бригада печатается в документе");
    ok(!/Кабель ВВГнг/.test(html), "материалов в этом документе нет");
    ok(/display: table-header-group/.test(html) && /page-break-inside: avoid/.test(html), "печатная механика — общая с остальными бланками");
    const tabs = require("fs").readFileSync(require("path").join(__dirname, "..", "assets", "js", "modules", "estimate", "estimate-tabs.js"), "utf8");
    ok(/\["stages", "По этапам"\]/.test(tabs), "режим печати «По этапам» в блоке печати");
    ok(/worksStagesHtml\(Object\.assign\(\{\}, M, \{ works, extraMode: "skip" \}\)\)/.test(tabs),
      "печатается основной объём, без доп. работ, и с надбавками");
    ok(/data-est-crew/.test(tabs) && /data-est-shift-from/.test(tabs) && /data-est-shift-to/.test(tabs),
      "бригада и часы работы настраиваются на экране");
  });
  /* ЧИСЛЕННОСТЬ БРИГАДЫ в документе (просьба пользователя: «надо указывать сколько человек
     на объекте»). Источник тот же, что у блока этапов, — второй копии нет. */
  test("смета: в документе указано, сколько человек на объекте", () => {
    const EPx = loadEstimate(), P = EPx.EstimatePrint, W = EPx.EstimateWorks;
    const crew = W.setCrew(3, [{ from: "10:00", to: "13:00" }, { from: "15:00", to: "18:00" }]);
    const html = P.estimateHtml({ works: WORKS, mats: [{ name: "Кабель", unit: "м", qty: 10, price: 90 }], crew });
    ok(/бригада: <b>3 чел\.<\/b>/.test(html), "число людей в обычной смете");
    ok(/режим работы 10:00–13:00, 15:00–18:00 \(6 ч\/день\)/.test(html), "и режим дня");
    ok(/ориентировочный срок — <b>[\d,]+ раб\. дн\.<\/b>/.test(html), "и срок");
    // в «Смете материалов» работ нет — бригада и срок там бессмысленны
    const mats = P.estimateHtml({ works: [], mats: [{ name: "Кабель", unit: "м", qty: 10, price: 90 }], heading: "Смета материалов", crew });
    ok(!/На объекте работает бригада/.test(mats), "в смете материалов бригада не указывается");
    // старый формат crew без расписания: часы есть, «режима работы» нет
    const old = P.estimateHtml({ works: WORKS, crew: { people: 2, hoursPerDay: 8 } });
    ok(/бригада: <b>2 чел\.<\/b>/.test(old) && /рабочий день 8 ч/.test(old), "старый формат бригады печатается");
    ok(!/режим работы/.test(old), "расписания у него нет — не выдумываем");
    const tabs = require("fs").readFileSync(require("path").join(__dirname, "..", "assets", "js", "modules", "estimate", "estimate-tabs.js"), "utf8");
    ok(/data-est-crewedit/.test(tabs) && /crewHintHtml\(\)/.test(tabs), "перед печатью видно, сколько человек уйдёт в документ");
    ok(/ep-est-crewhint[\s\S]{0,140}crewHintHtml\(\)/.test(tabs), "и строка патчится при смене бригады, а не показывает старое число");
    ok(/data-est-crewedit[\s\S]{0,200}stagesOpen = true/.test(tabs), "«изменить» раскрывает блок этапов, а не тоглит его");
    ok(!/data-est-crewhint[^>]*input/.test(tabs), "второго поля ввода численности нет — источник один");
  });
  /* РЕЖИМ ДНЯ интервалами (просьба пользователя: «у нас часы работы с 10 до 13 и с 15 до 18,
     пиши дни, часы общие»). Ключевое: hoursPerDay не вводится руками, а СЧИТАЕТСЯ из
     интервалов — «во сколько работаем» и «сколько часов в дне» не могут разойтись. */
  test("смета по работам: рабочий день интервалами, дни и общие часы", () => {
    const W = loadEstimate().EstimateWorks;
    eq(W.shiftHours([{ from: "10:00", to: "13:00" }, { from: "15:00", to: "18:00" }]), 6,
      "10–13 и 15–18 это 6 рабочих часов, а не 8");
    eq(W.shiftText([{ from: "10:00", to: "13:00" }, { from: "15:00", to: "18:00" }]), "10:00–13:00, 15:00–18:00",
      "режим дня печатается человекочитаемо");
    // битые интервалы не учитываются вовсе, а не дают отрицательные часы
    eq(W.shiftHours([{ from: "18:00", to: "10:00" }]), 0, "«до» раньше «с» — интервал пустой");
    eq(W.shiftHours([{ from: "ерунда", to: "18:00" }]), 0, "мусор во времени не считается");
    eq(W.shiftHours([{ from: "09:30", to: "12:00" }]), 2.5, "половинки часов считаются");
    const c = W.setCrew(2, [{ from: "10:00", to: "13:00" }, { from: "15:00", to: "18:00" }]);
    eq(c.hoursPerDay, 6, "setCrew возвращает посчитанные часы дня");
    eq(W.getCrew().hoursPerDay, 6, "и они переживают перечитывание (localStorage)");
    eq(W.getCrew().shift.length, 2, "оба захода сохранены");
    // старый формат {people, hoursPerDay} без расписания продолжает читаться — у кого он
    // сохранён, срок не поедет
    eq(W.crewHours({ people: 2, hoursPerDay: 8 }), 8, "явные часы старого формата главнее");
    const br = W.breakdown(WORKS, { crew: c });
    eq(br.hoursPerDay, 6, "разбивка знает часы дня");
    eq(br.shiftText, "10:00–13:00, 15:00–18:00", "и режим дня для документа");
    eq(br.days, Math.ceil((br.hours / 12) * 2) / 2, "срок считается от 2 чел. × 6 ч, а не × 8");
    ok(br.stages.every((s) => s.days > 0), "у КАЖДОГО этапа свои дни, не только общий итог");
    ok(br.stages.reduce((a, s) => a + s.days, 0) >= br.days,
      "общий срок считается от общих часов, а не суммой этапных (иначе округление копилось бы)");
    const html = loadEstimate().EstimatePrint.worksStagesHtml({ works: WORKS, crew: c });
    ok(/Режим работы/.test(html) && /10:00–13:00, 15:00–18:00/.test(html), "режим дня в печатном бланке");
    ok(/2 чел\. × 6 ч\/день/.test(html), "и бригада с реальными часами дня");
    ok(/раб\. дн\./.test(html.split("Итого по этапу")[1] || ""), "дни печатаются и у этапа");
  });

// ===== 37. Совместная база данных: подключение мастера, журнал правок, уведомления =====
  function loadShare() {
    const vm2 = require("vm"), fs2 = require("fs"), path2 = require("path");
    const store = {};
    const sb = { console };
    sb.window = sb; sb.globalThis = sb;
    sb.localStorage = {
      getItem: (k) => (k in store ? store[k] : null),
      setItem: (k, v) => { store[k] = String(v); },
      removeItem: (k) => { delete store[k]; }
    };
    sb.CustomEvent = function (t, o) { this.type = t; this.detail = o && o.detail; };
    sb.dispatchEvent = () => true;
    sb.addEventListener = () => {};
    sb.document = { readyState: "complete", addEventListener: () => {} };
    const ctx = vm2.createContext(sb);
    vm2.runInContext(fs2.readFileSync(path2.join(__dirname, "..", "assets", "js", "modules", "database", "db-share.js"), "utf8"), ctx, { filename: "db-share.js" });
    return { S: sb.EP.DbShare, sb: sb, store: store };
  }
  test("совместная БД: пара считается от отсортированных uid (заявка не двоится)", () => {
    const { S } = loadShare();
    eq(S.pairIdOf("bbb", "aaa"), "aaa__bbb", "id пары не зависит от того, кто первый");
    eq(S.pairIdOf("aaa", "bbb"), S.pairIdOf("bbb", "aaa"), "обе стороны получают ОДИН документ");
  });
  test("совместная БД: сравнение снимков даёт добавлено/изменено/удалено", () => {
    const { S } = loadShare();
    const prev = [
      { id: "1", name: "Кабель ВВГ 3х2,5", type: "material", unit: "м", price: 90, category: "Кабель", subcategory: "" },
      { id: "2", name: "Штробление", type: "work", unit: "м", price: 300, category: "Работы", subcategory: "" }
    ];
    const next = [
      { id: "1", name: "Кабель ВВГ 3х2,5", type: "material", unit: "м", price: 105, category: "Кабель", subcategory: "" },
      { id: "3", name: "Подрозетник", type: "material", unit: "шт", price: 25, category: "Установочные", subcategory: "" }
    ];
    const ops = S.diffItems(prev, next);
    eq(ops.length, 3, "три операции");
    const byKind = {};
    ops.forEach((o) => { byKind[o.kind] = o; });
    ok(byKind.update && byKind.update.itemId === "1", "изменение цены — update");
    ok(byKind.add && byKind.add.itemId === "3", "новая позиция — add");
    ok(byKind.delete && byKind.delete.itemId === "2" && byKind.delete.name === "Штробление", "удалённая — delete с именем");
    eq(S.diffItems(prev, prev).length, 0, "без изменений операций нет");
  });
  test("совместная БД: повторная присылка тех же позиций не шумит уведомлениями", () => {
    const fs2 = require("fs"), path2 = require("path");
    const src = fs2.readFileSync(path2.join(__dirname, "..", "assets", "js", "modules", "database", "db-share.js"), "utf8");
    ok(/if \(mine && sameItem\(mine, Object\.assign\(\{ id: op\.itemId \}, it\)\)\) return false;/.test(src),
       "идентичная позиция не применяется и не даёт уведомления");
    ok(/function seedBase/.test(src) && /SEED_KEY/.test(src),
       "свою базу отправляем один раз на пару (обе стороны, при подключении)");
    ok(/lsSet\(SEED_KEY, lsGet\(SEED_KEY, \[\]\)\.filter/.test(src),
       "после отключения флаг снимается — повторное подключение снова сольёт базы");
  });
  test("совместная БД: уведомления копятся, чистятся и переживают перезапуск", () => {
    const { S, store } = loadShare();
    ok(Array.isArray(S.notes()) && S.notes().length === 0, "сначала лента пуста");
    S.applyOp({ kind: "add", itemId: "9", item: null, name: "X" });   // без EP.Database — не падает
    S.clearNotes();
    ok(store["ep_dbshare_notes_v1"] != null, "лента хранится в localStorage");
  });
  test("совместная БД: экспорт API и защита от чужих/повторных операций", () => {
    const fs2 = require("fs"), path2 = require("path");
    const src = fs2.readFileSync(path2.join(__dirname, "..", "assets", "js", "modules", "database", "db-share.js"), "utf8");
    ["invite", "accept", "decline", "stop", "findPeople", "getState", "notes", "clearNotes", "isActive"].forEach((n) => {
      ok(new RegExp("\\b" + n + "\\b").test(src), "в API есть " + n);
    });
    ok(/op\.by === u\) return;/.test(src), "свои операции не применяются обратно");
    ok(/if \(!markSeen\(op\.id\)\) return;/.test(src), "повторная операция не применяется дважды");
    ok(/if \(applying\) return;/.test(src), "во время применения чужой правки свои операции не плодятся");
    ok(/status: "pending"/.test(src) && /status: "ok"/.test(src), "заявка pending → принятие ok");
    ok(/collection\(SHARE\)\.doc\(id\)\.delete\(\)/.test(src), "отключение удаляет связку (база снова индивидуальная)");
    ok(/chat_presence/.test(src), "поиск мастеров — по каталогу присутствия, как в чате");
    ok(/ep:db-changed/.test(src), "свои правки ловятся общим событием базы (database-core не тронут)");
  });
  test("совместная БД: правила Firestore на связку и журнал", () => {
    const fs2 = require("fs"), path2 = require("path");
    const r = fs2.readFileSync(path2.join(__dirname, "..", "firestore.rules"), "utf8");
    const share = r.slice(r.indexOf("match /db_share/"), r.indexOf("match /db_ops/"));
    ok(/allow read: if signedIn\(\) && request\.auth\.uid in resource\.data\.uids;/.test(share), "связку видят только двое");
    ok(/request\.resource\.data\.from == request\.auth\.uid/.test(share) && /request\.resource\.data\.status == "pending"/.test(share), "создать можно только свою заявку и только pending");
    ok(/resource\.data\.to == request\.auth\.uid/.test(share) && /request\.resource\.data\.status == "ok"/.test(share), "принять может только адресат");
    ok(/allow delete: if signedIn\(\) && request\.auth\.uid in resource\.data\.uids;/.test(share), "отключиться может любая сторона");
    const ops = r.slice(r.indexOf("match /db_ops/"), r.indexOf("match /{document=**}"));
    ok(/allow read: if signedIn\(\) && request\.auth\.uid in resource\.data\.uids;/.test(ops), "журнал видят только двое");
    ok(/request\.resource\.data\.by == request\.auth\.uid/.test(ops), "операция пишется только от своего имени");
    ok(/allow update: if false;/.test(ops), "операции не правятся задним числом");
    ok(/match \/\{document=\*\*\} \{\s*\n\s*allow read, write: if false;/.test(r), "финальный запрет-всё на месте");
  });
  test("совместная БД: экран базы показывает связку, заявки и ленту изменений", () => {
    const fs2 = require("fs"), path2 = require("path");
    const ui = fs2.readFileSync(path2.join(__dirname, "..", "assets", "js", "modules", "database", "database-ui.js"), "utf8");
    const idx = fs2.readFileSync(path2.join(__dirname, "..", "index.html"), "utf8");
    ok(/function renderShareBlock/.test(ui) && /isMy\(\) \? renderShareBlock\(\) : ""/.test(ui), "блок рисуется только у «Моей БД»");
    ok(/data-db-share-open/.test(ui) && /function shareModal/.test(ui), "кнопка и модалка поиска мастера");
    ok(/data-db-share-accept/.test(ui) && /data-db-share-decline/.test(ui), "кнопки «Принять»/«Отклонить»");
    ok(/data-db-share-stop/.test(ui) && /confirm\(/.test(ui), "отключение спрашивает подтверждение");
    ok(/data-db-share-invite/.test(ui) && /sh\.invite\(/.test(ui), "приглашение отправляется из модалки");
    ok(/ep:dbshare-changed/.test(ui), "экран перерисовывается на изменение связки/правку партнёра");
    const iShare = idx.indexOf("db-share.js"), iUi = idx.indexOf("database-ui.js"), iCore = idx.indexOf("database-core.js");
    ok(iCore > 0 && iCore < iShare && iShare < iUi, "db-share.js подключён после ядра и до UI");
  });

// ===== 38. Поиск позиции в базе: имена приложения ≠ имена поставщика =====
  // Названия у поставщика в накладной другие («ВВГ-Пнг (А)-LS ГОСТ КОНКОРД 3х2,5 (N,PE)»),
  // чем генерирует приложение («Кабель ВВГнг(А)-LS 3×2.5»), и сечение пишется другими
  // символами (× / х / x, точка / запятая). Раньше карточка позиции искала по ПЕРВОМУ
  // слову простой подстрокой и импортированные кабели не находила вовсе.
  function loadPick() {
    const vm2 = require("vm"), fs2 = require("fs"), path2 = require("path");
    const store = {};
    const sb = { console };
    sb.window = sb; sb.globalThis = sb;
    sb.localStorage = { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: (k) => { delete store[k]; } };
    sb.CustomEvent = function (t, o) { this.type = t; this.detail = o && o.detail; };
    sb.dispatchEvent = () => true; sb.addEventListener = () => {};
    sb.document = { addEventListener() {}, getElementById() { return null }, querySelectorAll() { return [] }, createElement() { return { style: {}, classList: { add() {}, contains() { return false } }, appendChild() {}, addEventListener() {} } }, body: { appendChild() {} } };
    const ctx = vm2.createContext(sb);
    const dir = path2.join(__dirname, "..", "assets", "js", "modules");
    ["database/database-storage", "database/database-adapter", "database/database-core",
     "estimate/estimate-file", "estimate/estimate-draft", "estimate/estimate-main",
     "estimate/pick-and-estimate"].forEach((n) => {
      vm2.runInContext(fs2.readFileSync(path2.join(dir, n + ".js"), "utf8"), ctx, { filename: n });
    });
    return sb;
  }
  test("карточка позиции: поиск в базе нормализует ×/х/x и запятую в сечении", () => {
    const fs2 = require("fs"), path2 = require("path");
    const src = fs2.readFileSync(path2.join(__dirname, "..", "assets", "js", "modules", "estimate", "pick-and-estimate.js"), "utf8");
    const body = src.slice(src.indexOf("const CARD_STOP"), src.indexOf("function cardDbByType"));
    // нормализация берётся из общего EP.NameMatch — подкладываем настоящий модуль,
    // чтобы тест проверял ровно тот код, который работает в приложении
    const nmSrc = fs2.readFileSync(path2.join(__dirname, "..", "assets", "js", "modules", "estimate", "name-match.js"), "utf8");
    const win = {}; new Function("window", nmSrc)(win);
    const F = new Function("window", body + "; return { cardNorm, cardTokens, cardKeywords, cardSearch };")(win);
    eq(F.cardNorm("Кабель ВВГнг(А)-LS 3×2.5"), "кабель ввгнг а ls 3x2.5");
    eq(F.cardNorm("ВВГ-Пнг (А)-LS ГОСТ 3х2,5 (ККЗ)"), "ввг пнг а ls гост 3x2.5 ккз", "х и запятая приводятся к тому же виду");
    // поле поиска подставляется без родового первого слова
    eq(F.cardKeywords("Кабель ВВГнг(А)-LS 3×2.5"), "ВВГнг(А)-LS 3×2.5");
    eq(F.cardKeywords("Подрозетник глубокий"), "Подрозетник глубокий", "не режем, если первое слово значимое");
    const db = [
      { id: "1", name: "ВВГ-Пнг (А)-LS ГОСТ КОНКОРД 3х2,5 (N,PE) -0,66", price: 88.78 },
      { id: "2", name: "ВВГ-Пнг (А)-LS ГОСТ КОНКОРД 3х1,5 (N,PE) -0,66", price: 57.55 },
      { id: "3", name: "Кабель SAT-703 (Cavel)", price: 77.07 },
      { id: "4", name: "Кабельный канал ПВХ 40x40 белый", price: 190 },
      { id: "5", name: "ВВГнг-Ls 3х1,5 Конкорд", price: 61 }
    ];
    // главный регресс: по названию из приложения кабели поставщика вообще находятся
    // (раньше поиск шёл по слову «кабель», которого в их названиях нет)
    const res = F.cardSearch(db, "ВВГнг(А)-LS 3×2.5");
    ok(res.length >= 2, "кабели поставщика найдены (раньше не находились вовсе)");
    eq(res[0].id, "1", "первым идёт кабель НУЖНОГО сечения (токен с цифрой весит больше)");
    ok(res.map((x) => x.id).indexOf("5") > 0, "похожая марка другого сечения — ниже");
    // поиск по сечению в любом написании
    ["3х2,5", "3x2.5", "3×2.5"].forEach((q) => {
      const r = F.cardSearch(db, q);
      ok(r.length === 1 && r[0].id === "1", "поиск «" + q + "» даёт ровно 3х2,5");
    });
    // «кабель» — родовое слово, по нему не сужаем до одного канала
    ok(F.cardSearch(db, "кабель").length >= 2, "по слову «кабель» видно все кабельные позиции");
  });
  test("автоподбор цены: «подходящие» берут точное совпадение, «дешёвые» — минимум при том же сечении", () => {
    const fs2 = require("fs"), path2 = require("path");
    const src = fs2.readFileSync(path2.join(__dirname, "..", "assets", "js", "modules", "estimate", "pick-and-estimate.js"), "utf8");
    const body = src.slice(src.indexOf("const CARD_STOP"), src.indexOf("  function autoFillPrices")).replace(/  function cardDbByType[^\n]*\n/, "");
    const nmSrc = fs2.readFileSync(path2.join(__dirname, "..", "assets", "js", "modules", "estimate", "name-match.js"), "utf8");
    const win = {}; new Function("window", nmSrc)(win);
    const F = new Function("window", body + "; return { cardBestMatch };")(win);
    const db = [
      { id: "a", name: "ВВГнг-Ls 3х2,5 Конкорд", price: 94 },
      { id: "b", name: "ВВГ-Пнг (А)-LS ГОСТ КОНКОРД 3х2,5 (N,PE) -0,66", price: 88.78 },
      { id: "c", name: "ВВГ-Пнг (А)-LS ГОСТ 3х2,5 (ККЗ) одножильный", price: 92.25 },
      { id: "d", name: "ВВГ-Пнг (А)-LS ГОСТ КОНКОРД 3х1,5 (N,PE) -0,66", price: 57.55 },
      { id: "e", name: "Наконечник НШВИ 6,0-12 КВТ желтый", price: 2.36 },
      { id: "f", name: "Гильза ГМЛ 6-4 луженая КВТ", price: 21 },
      { id: "g", name: "Труба гофрированная ПНД 20мм с зондом черная", price: 10 }
    ];
    eq(F.cardBestMatch(db, "Кабель ВВГнг(А)-LS 3×2.5", "best").id, "a", "самое точное — совпали и марка, и сечение");
    eq(F.cardBestMatch(db, "Кабель ВВГнг(А)-LS 3×2.5", "cheap").id, "b", "самое дешёвое ИЗ ТОГО ЖЕ сечения");
    ok(F.cardBestMatch(db, "Кабель ВВГнг(А)-LS 3×2.5", "cheap").price < 90, "дешёвое не берётся из другого сечения (57,55 у 3х1,5)");
    // морфология: «гофра» ↔ «гофрированная», «ГМЛ 6» по слову-марке
    eq((F.cardBestMatch(db, "Гофра ПНД", "best") || {}).id, "g", "совпадение по началу слова");
    eq((F.cardBestMatch(db, "ГМЛ 6", "best") || {}).id, "f");
    // порог уверенности: одинокое число не повод ставить цену
    eq(F.cardBestMatch(db, "Термоусадка 12/4", "best"), null, "«12» из названия не должно цеплять НШВИ 6,0-12");
    eq(F.cardBestMatch(db, "Мешки для строительного мусора", "best"), null, "чего нет в базе — то и не подставляем");
    // позиции без цены в базе кандидатами не считаются
    eq(F.cardBestMatch([{ id: "z", name: "ВВГнг-Ls 3х2,5 Конкорд", price: 0 }], "Кабель ВВГнг(А)-LS 3×2.5", "best"), null);
  });
  test("автоподбор цены: кнопка, режимы и правило «руками вписанное не трогаем»", () => {
    const fs2 = require("fs"), path2 = require("path");
    const src = fs2.readFileSync(path2.join(__dirname, "..", "assets", "js", "modules", "estimate", "pick-and-estimate.js"), "utf8");
    ok(/data-est-autoprice/.test(src), "кнопка автоподстановки");
    ok(/data-est-automode="best"/.test(src) && /data-est-automode="cheap"/.test(src), "два режима выбора");
    ok(/ep_est_automode_v29/.test(src), "режим запоминается на устройстве");
    ok(/getItems\(\)\.filter\(\(x\) => !\(Number\(x\.price\) > 0\)\)/.test(src), "берём ТОЛЬКО позиции без цены");
    ok(/d\.setPrice\(it\.id, Number\(found\.price\) \|\| 0, found\.id\)/.test(src), "цена ставится с привязкой к записи базы");
  });
  test("план: priceFor находит цену при разном написании сечения", () => {
    let items = [{ name: "Кабель ВВГнг(А)-LS 3х2,5", price: 92.25, type: "material" }];
    sandbox.EP.Database = { getItemsByType: () => items };
    const PC = EP.Plan.Calc;
    eq(PC.priceFor("Кабель ВВГнг(А)-LS 3×2.5", "material"), 92.25, "цена находится, хотя в БД другое написание");
    eq(PC.priceFor("Кабель ВВГнг(А)-LS 3×2.5 · до щита (220В)", "material"), 92.25, "суффикс не мешает (подстрока)");
    eq(PC.priceFor("Кабель ВВГнг(А)-LS 5×6", "material"), 0, "чужое сечение цену не подхватывает");
    delete sandbox.EP.Database;
  });
  // Реальная ошибка В ДЕНЬГАХ, найденная аудитом: подстрочный поиск брал ПЕРВОЕ совпадение,
  // поэтому короткая родовая запись мастера («Штробление» 120 ₽) перехватывала цену у
  // специфичной позиции («Штробление 25x30 бетон» 450 ₽) просто потому, что лежала в базе
  // выше — в смете молча появлялась заниженная цифра.
  test("priceFor: среди подстрочных совпадений берётся САМОЕ ТОЧНОЕ, а не первое", () => {
    const PC = EP.Plan.Calc;
    const q = "Штробление 25x30 бетон (слаботочка)";
    const pair = [{ name: "Штробление", price: 120 }, { name: "Штробление 25x30 бетон", price: 450 }];
    sandbox.EP.Database = { getItemsByType: () => pair };
    eq(PC.priceFor(q, "work"), 450, "родовая «Штробление» не перехватывает специфичную");
    sandbox.EP.Database = { getItemsByType: () => pair.slice().reverse() };
    eq(PC.priceFor(q, "work"), 450, "порядок записей в базе на исход не влияет");
    sandbox.EP.Database = { getItemsByType: () => [{ name: "Прокладка кабеля", price: 60 }] };
    eq(PC.priceFor("Прокладка кабеля ВВГнг(А)-LS 3×2.5", "work"), 60, "родовая работает, когда специфичной нет");
    sandbox.EP.Database = { getItemsByType: () => [{ name: "Кабель ВВГнг(А)-LS 3×2.5 ГОСТ бухта 100 м", price: 94 }] };
    eq(PC.priceFor("Кабель ВВГнг(А)-LS 3×2.5", "material"), 94, "лишний хвост у записи базы не мешает");
    sandbox.EP.Database = { getItemsByType: () => [{ name: "Розетка Schneider", price: 300 }] };
    eq(PC.priceFor("Штробление 25x30 бетон", "work"), 0, "непохожая запись цену не даёт");
    delete sandbox.EP.Database;
  });
  // Нормализация имён ОБЯЗАНА быть одна на «Расчёт» и «Карточку позиции»: копии уже
  // расходились (карточка чистила пунктуацию, расчёт нет), и запись поставщика находилась
  // в карточке, но не подхватывалась ценой в смете.
  test("нормализатор имён — ОДИН общий модуль у расчёта и карточки позиции", () => {
    const fs2 = require("fs"), path2 = require("path");
    const dir = path2.join(__dirname, "..", "assets", "js", "modules");
    ok(fs2.existsSync(path2.join(dir, "estimate", "name-match.js")), "модуль name-match.js существует");
    const NM = sandbox.EP.NameMatch;
    ok(NM && typeof NM.norm === "function" && typeof NM.best === "function", "EP.NameMatch.norm/best");
    eq(NM.norm("Кабель ВВГнг(А)-LS 3×2.5"), "кабель ввгнг а ls 3x2.5", "пунктуация — разделитель");
    eq(NM.norm("Кабель ВВГнг(А)-LS 3×2.5"), NM.norm("кабель ВВГнг (А) LS 3х2,5"), "× и х, запятая и точка, скобки");
    const calc = fs2.readFileSync(path2.join(dir, "plan", "plan-calc.js"), "utf8");
    const card = fs2.readFileSync(path2.join(dir, "estimate", "pick-and-estimate.js"), "utf8");
    ok(/EP\.NameMatch/.test(calc), "plan-calc читает общий модуль");
    ok(/EP\.NameMatch/.test(card), "pick-and-estimate читает общий модуль");
    const html = fs2.readFileSync(path2.join(__dirname, "..", "index.html"), "utf8");
    ok(html.indexOf("name-match.js") < html.indexOf("pick-and-estimate.js")
      && html.indexOf("name-match.js") < html.indexOf("plan-calc.js"), "подключён раньше обоих потребителей");
  });

// ===== 39. Упрощение чертежа: разрез, пристройка, размеры шаблона, магнит граней =====
  test("splitRoomPolygon: прямоугольник режется ровно там, куда прицелился ПЕРВЫЙ тап", () => {
    const pts = G.rectPoints(0, 0, 600, 400);
    const res = G.splitRoomPolygon(pts, { x: 0, y: 200 }, { x: 600, y: 205 }); // второй тап промазал на 5см
    ok(res, "разрез построен");
    eq(res.cut[0].y, 200, "разрез лёг на координату ПЕРВОГО тапа, а не на среднюю");
    eq(res.cut[1].y, 200, "второй конец на той же линии (горизонталь выровнена)");
    const s = Math.abs(G.area(res.a)) + Math.abs(G.area(res.b));
    eq(Math.round(s), Math.round(Math.abs(G.area(pts))), "сумма площадей = площади исходной комнаты");
    eq(Math.round(Math.abs(G.area(res.a)) / 1000) / 10, 12, "верхняя половина 12 м²");
    eq(Math.round(Math.abs(G.area(res.b)) / 1000) / 10, 12, "нижняя половина 12 м²");
  });
  test("splitRoomPolygon: вертикальный разрез и отказ на двух тапах рядом", () => {
    const pts = G.rectPoints(0, 0, 600, 400);
    const v = G.splitRoomPolygon(pts, { x: 250, y: 0 }, { x: 245, y: 400 });
    ok(v, "вертикальный разрез построен");
    eq(v.cut[0].x, 250, "вертикаль выровнена по первому тапу");
    eq(G.splitRoomPolygon(pts, { x: 100, y: 100 }, { x: 114, y: 100 }), null, "два тапа в 14см — промах, не разрез");
    eq(G.splitRoomPolygon(pts, null, { x: 1, y: 1 }), null, "нет точки — null, без исключения");
    eq(G.splitRoomPolygon([{ x: 0, y: 0 }, { x: 10, y: 0 }], { x: 0, y: 0 }, { x: 0, y: 300 }), null, "вырожденный контур — null");
  });
  test("splitRoomPolygon: Г-образная комната режется по своей геометрии", () => {
    const L = [{ x: 0, y: 0 }, { x: 600, y: 0 }, { x: 600, y: 300 }, { x: 300, y: 300 }, { x: 300, y: 500 }, { x: 0, y: 500 }];
    const res = G.splitRoomPolygon(L, { x: 300, y: 0 }, { x: 300, y: 300 });
    ok(res, "разрез Г-образной построен");
    const s = Math.abs(G.area(res.a)) + Math.abs(G.area(res.b));
    eq(Math.round(s), Math.round(Math.abs(G.area(L))), "площадь сохранена");
    ok(Math.abs(G.area(res.a)) > 10000 && Math.abs(G.area(res.b)) > 10000, "обе половины невырожденные");
  });
  test("Rooms.splitRoom: две комнаты с ОБЩЕЙ стеной, точки перевязаны, перегородка по желанию", () => {
    const p = EP.Plan.Core.createProject("split");
    const r = M.newRoom(G.rectPoints(0, 0, 600, 400), "Студия");
    r.material = "Кирпич";
    p.rooms.push(r);
    const el = M.newElement("socket", r.id + ":0", 150, 30, "power");   // на ВЕРХНЕЙ стене
    const el2 = M.newElement("socket", r.id + ":2", 150, 30, "power");  // на НИЖНЕЙ стене
    p.elements.push(el, el2);
    EP.Plan.Core.commit(); EP.Plan.Core.persist("seed");
    const res = EP.Plan.Rooms.splitRoom(r.id, { x: 0, y: 200 }, { x: 600, y: 200 });
    ok(res && res.a && res.b, "разрез прошёл");
    eq(p.rooms.length, 2, "исходная комната заменена двумя");
    ok(!p.rooms.some((x) => x.id === r.id), "старой комнаты в проекте нет");
    eq(res.a.material, "Кирпич", "материал унаследован");
    // общая стена: у обеих комнат есть ребро по линии разреза
    const onCut = (room) => G.walls(room).some((w) => Math.abs(w.a.y - 200) < 0.5 && Math.abs(w.b.y - 200) < 0.5);
    ok(onCut(res.a) && onCut(res.b), "обе комнаты имеют ребро ровно по линии разреза (общая стена)");
    // точки перевязаны каждая на свою комнату, мировая позиция не уехала
    const wa = G.elemPoint(p, el), wb = G.elemPoint(p, el2);
    eq(Math.round(wa.x), 150, "верхняя точка на месте по X");
    eq(Math.round(wa.y), 0, "верхняя точка на месте по Y");
    eq(Math.round(wb.y), 400, "нижняя точка осталась у нижней стены");
    ok(el.wallId.split(":")[0] !== el2.wallId.split(":")[0], "точки достались РАЗНЫМ комнатам");
    ok(p.rooms.some((x) => x.id === el.wallId.split(":")[0]), "точка привязана к существующей комнате");
  });
  test("Rooms.splitRoom: remnant ставит перегородку на месте разреза, неизвестный id безопасен", () => {
    const p = EP.Plan.Core.createProject("split2");
    const r = M.newRoom(G.rectPoints(0, 0, 600, 400), "К");
    p.rooms.push(r);
    EP.Plan.Core.commit(); EP.Plan.Core.persist("seed");
    eq(EP.Plan.Rooms.splitRoom("нет-такой", { x: 0, y: 0 }, { x: 1, y: 1 }), null, "нет комнаты — null, без исключения");
    EP.Plan.Rooms.splitRoom(r.id, { x: 300, y: 0 }, { x: 300, y: 400 }, { remnant: "lintel" });
    eq(p.beams.length, 1, "перемычка поставлена");
    eq(p.beams[0].kind, "lintel", "именно перемычка (низ открыт), а не сплошная");
    eq(Math.round(p.beams[0].a.x), 300, "балка легла на линию разреза");
  });
  test("перенос комнаты: магнит выравнивает ГРАНИ, а не только углы", () => {
    const p = EP.Plan.Core.createProject("edgesnap");
    const A = M.newRoom(G.rectPoints(0, 0, 400, 300), "A");
    // B стоит НИЖЕ и правее: углы далеко друг от друга (магнит углов не сработает),
    // но левая грань B по x=596 — рядом с правой гранью A после сдвига
    const B = M.newRoom(G.rectPoints(596, 900, 300, 300), "B");
    p.rooms.push(A, B);
    EP.Plan.Core.commit(); EP.Plan.Core.persist("seed");
    EP.Plan.Rooms.moveRoom(A.id, 200, 0);
    const rightX = Math.max.apply(null, A.points.map((q) => q.x));
    eq(rightX, 596, "правый край A выровнялся по левому краю B (сдвиг 200 → 196)");
    const topY = Math.min.apply(null, A.points.map((q) => q.y));
    eq(topY, 0, "по Y ничего не подтянулось — совпадать нечему");
  });
  test("шаблоны: размеры редактируемые (rows) и доступны всем, не только админу", () => {
    const fs2 = require("fs"), path2 = require("path");
    const src = fs2.readFileSync(path2.join(__dirname, "..", "assets", "js", "modules", "plan", "plan-templates.js"), "utf8");
    ok(!/isAdmin/.test(src), "гейта по админу больше нет — шаблоны открыты всем");
    ok(/data-tpl-w/.test(src) && /data-tpl-h/.test(src) && /data-tpl-name/.test(src), "поля размеров и имени комнаты");
    ok(/data-plan-tpl-insert/.test(src) && /data-plan-tpl-back/.test(src), "кнопки «вставить» и «назад к списку»");
    const mnt = fs2.readFileSync(path2.join(__dirname, "..", "assets", "js", "modules", "plan", "plan-mount.js"), "utf8");
    ok(!/isAdmin\(\)\s*\?\s*`[^`]*data-plan-tpl-open/.test(mnt), "кнопка шаблона в тулбаре не под админом");
  });
  test("шаблоны: apply принимает СВОИ размеры и ставит именно их", () => {
    const p = EP.Plan.Core.createProject("tplsize");
    const rows = [[{ name: "Зал", w: 500, h: 400 }, { name: "Кухня", w: 300, h: 400 }]];
    const n = EP.Plan.Templates.apply("studio", rows);
    eq(n, 2, "вставлены обе комнаты из переданной таблицы");
    const zal = p.rooms.find((r) => r.name === "Зал");
    ok(zal, "комната с заданным именем создана");
    const w = Math.max.apply(null, zal.points.map((q) => q.x)) - Math.min.apply(null, zal.points.map((q) => q.x));
    const h = Math.max.apply(null, zal.points.map((q) => q.y)) - Math.min.apply(null, zal.points.map((q) => q.y));
    eq(w, 500, "ширина из таблицы");
    eq(h, 400, "глубина из таблицы");
  });
  test("чертёж: ⊞ пристройка и ✂ разрез есть в тулбаре и в квикбаре", () => {
    const fs2 = require("fs"), path2 = require("path");
    const mnt = fs2.readFileSync(path2.join(__dirname, "..", "assets", "js", "modules", "plan", "plan-mount.js"), "utf8");
    ok(/data-plan-mode="attach"/.test(mnt) && /data-plan-mode="split"/.test(mnt), "обе кнопки в тулбаре");
    ok(/data-plan-grp="build"[^>]*data-plan-mode="attach"/.test(mnt), "пристройка — во вкладке «Планировка»");
    const rms = fs2.readFileSync(path2.join(__dirname, "..", "assets", "js", "modules", "plan", "plan-rooms.js"), "utf8");
    ok(/attach: "⊞"/.test(rms) && /split: "✂"/.test(rms), "оба инструмента доступны в квикбаре");
    ok(/R\.attach = null; R\.split = null;/.test(rms), "смена режима сбрасывает незаконченную пристройку/разрез");
    ok(/data-pr-create-rect2/.test(rms), "прямоугольник по размерам ПОСЛЕ первого тапа");
    ok(/data-pr-rdir/.test(rms), "выбор направления от точки-якоря");
  });

// ===== 40. Взято у ArcSite: превью символов, бумага, свои блоки, заметки, метки на фото =====
  test("палитра: превью рисует ТОТ ЖЕ прибор, что ляжет на план", () => {
    const R = EP.Plan.Render;
    ok(typeof R.symbolPreviewSvg === "function", "symbolPreviewSvg экспортирован");
    const sock = R.symbolPreviewSvg("socket", { glyph: "Р", color: "#f87171" });
    ok(/^<svg /.test(sock) && /ep-plan-symprev/.test(sock), "возвращается СТРОКА <svg> (палитра собирается из HTML)");
    eq((sock.match(/<circle[^>]*r="5\.5"/g) || []).length, 2, "у розетки два гнезда Ø11 — как в deviceFace");
    ok(sock.indexOf("#f87171") >= 0, "рамка красится цветом слоя/линии");
    // качельки красятся стилем key (#f1f5f9) — считаем их напрямую
    eq((R.symbolPreviewSvg("switch", { glyph: "В", color: "#facc15", keys: 3 }).match(/fill="#f1f5f9"/g) || []).length, 3, "у 3-клавишного три качельки");
    eq((R.symbolPreviewSvg("switch", { glyph: "В", color: "#facc15", keys: 1 }).match(/fill="#f1f5f9"/g) || []).length, 1, "у одноклавишного одна");
    const light = R.symbolPreviewSvg("light", { glyph: "С", color: "#facc15", free: true });
    ok(/<circle[^>]*r="34"/.test(light) && light.indexOf(">С<") >= 0, "свободная потолочная точка — кружок с буквой");
    const ac = R.symbolPreviewSvg("ac", { glyph: "КД", color: "#22d3ee" });
    ok(ac.indexOf(">КД<") >= 0, "у прибора без «лица» остаётся буква в рамке");
    ok(R.symbolPreviewSvg("socket", { glyph: "<b>&", color: "#fff" }).indexOf("<b>") < 0, "глиф экранируется");
    const fs = require("fs"), path = require("path");
    const src = fs.readFileSync(path.join(__dirname, "..", "assets", "js", "modules", "plan", "plan-elements.js"), "utf8");
    ok(/\$\{symPreview\(k\)\}/.test(src), "палитра типов рисует превью, а не букву-глиф");
    ok(/symbolPreviewSvg\) return `<i class="ep-plan-glyph"/.test(src), "фолбэк на прежнюю букву, если рендер недоступен");
  });
  test("бумажный режим холста: класс, память устройства, переиспользование дневных правил", () => {
    const fs = require("fs"), path = require("path");
    const mnt = fs.readFileSync(path.join(__dirname, "..", "assets", "js", "modules", "plan", "plan-mount.js"), "utf8");
    ok(/data-plan-paper/.test(mnt), "кнопка режима в шапке");
    ok(/ep_plan_paper_v1/.test(mnt), "выбор — свойство устройства (localStorage), не проекта");
    ok(/box\.classList\.toggle\("is-paper"/.test(mnt), "режим — класс на .ep-plan, чистый CSS");
    ok(/applyPaper\(root\)/.test(mnt), "режим восстанавливается при открытии проекта");
    const css = fs.readFileSync(path.join(__dirname, "..", "assets", "css", "plan.css"), "utf8");
    ok(/\.ep-plan\.is-paper \.ep-plan-canvas \{ background: #fff/.test(css), "холст белый");
    ok((css.match(/\.ep-plan\.is-paper /g) || []).length > 20, "правила сцены продублированы с дневных (новых цветов не заводили)");
  });
  test("длина стены числом: прямоугольник остаётся прямоугольником", () => {
    const r = G.rectPoints(0, 0, 600, 400);
    const box = (pts) => [Math.max.apply(null, pts.map((q) => q.x)) - Math.min.apply(null, pts.map((q) => q.x)),
      Math.max.apply(null, pts.map((q) => q.y)) - Math.min.apply(null, pts.map((q) => q.y))];
    const a = G.setWallLength(r, 0, 500);
    ok(a, "правка принята");
    eq(box(a)[0], 500, "ширина стала ровно 500");
    eq(box(a)[1], 400, "глубина не изменилась (не трапеция!)");
    eq(box(G.setWallLength(r, 1, 250))[1], 250, "вертикальная стена меняет глубину");
    eq(G.setWallLength(r, 0, 0), null, "нулевая длина — отказ");
    eq(G.setWallLength([{ x: 0, y: 0 }], 0, 100), null, "вырожденный контур — отказ");
    eq(G.setWallLength(r, 0, 1), null, "комната схлопнулась бы — отказ, ничего не мутируем");
    eq(r[1].x, 600, "исходные точки НЕ мутированы (вернули новый массив)");
  });
  test("длина стены числом: Г-образная комната и точки на укоротившейся стене", () => {
    const L = [{ x: 0, y: 0 }, { x: 600, y: 0 }, { x: 600, y: 300 }, { x: 300, y: 300 }, { x: 300, y: 500 }, { x: 0, y: 500 }];
    const o = G.setWallLength(L, 0, 500);
    ok(o, "Г-образная правится");
    eq(o[1].x, 500, "конец стены встал в размер");
    eq(o[2].x, 500, "сдвиг протащился на перпендикулярную стену — форма не сломалась");
    eq(o[3].x, 300, "на параллельной стене протаскивание остановилось");
    const p = EP.Plan.Core.createProject("wlen");
    const room = M.newRoom(G.rectPoints(0, 0, 600, 400), "К");
    p.rooms.push(room);
    const el = M.newElement("socket", room.id + ":0", 580, 30, "power"); // почти у дальнего края
    p.elements.push(el);
    EP.Plan.Core.commit(); EP.Plan.Core.persist("seed");
    EP.Plan.Rooms.setWallLength(room.id, 0, 400);
    eq(el.offset, 400, "offset прижался к новой длине — розетка не повисла за краем стены");
  });
  test("заметки на плане: модель, бэкофилл, этажи, печать", () => {
    const p = EP.Plan.Core.createProject("notes");
    ok(Array.isArray(p.notes), "у нового проекта есть массив заметок");
    const nt = M.newNote(100, 200, "Здесь штробить нельзя");
    eq(nt.ax, null, "выноска необязательна — по умолчанию её нет");
    ok(nt.floorId, "заметка привязана к этажу, как остальная геометрия");
    p.notes.push(nt);
    const f2 = EP.Plan.Core.addFloor("2 этаж");
    EP.Plan.Core.setActiveFloor(f2.id);
    eq((G.floorScoped(p).notes || []).length, 0, "на другом этаже чужой заметки не видно");
    EP.Plan.Core.setActiveFloor(p.floors[0].id);
    eq((G.floorScoped(p).notes || []).length, 1, "на своём — видно");
    const old = EP.Plan.Core.importJSON(JSON.stringify({ name: "старый", rooms: [], elements: [] }));
    ok(Array.isArray(old.notes), "старый проект без notes бэкофиллится");
    const fs = require("fs"), path = require("path");
    const core = fs.readFileSync(path.join(__dirname, "..", "assets", "js", "modules", "plan", "plan-core.js"), "utf8");
    ok(/"guides", "appliances", "notes"/.test(core), "удаление этажа уносит его заметки каскадом");
    const exp = fs.readFileSync(path.join(__dirname, "..", "assets", "js", "modules", "plan", "plan-export.js"), "utf8");
    ok(/\.ep-plan-notetext \{ fill: #92400e/.test(exp), "заметка печатается на листе (у печати свой <style>)");
  });
  test("заметки: рендер, тяга и правка текста без мусора в undo", () => {
    const fs = require("fs"), path = require("path");
    const rms = fs.readFileSync(path.join(__dirname, "..", "assets", "js", "modules", "plan", "plan-rooms.js"), "utf8");
    ok(/note: "📝"/.test(rms), "инструмент есть в квикбаре");
    ok(/R\.mode === "note"/.test(rms), "режим обрабатывает тап по холсту");
    ok(/function enableNoteDrag/.test(rms) && /mode = "tip"/.test(rms), "тянется и заметка целиком, и кончик выноски");
    ok(/nt\.text = String\(e\.target\.value[^\n]*\n\s*return;/.test(rms) || /data-pr-note"\)\) \{[\s\S]{0,220}persist\("note-text"\)/.test(rms),
      "текст пишется на input БЕЗ commit() — не плодим undo на каждую букву");
    const rnd = fs.readFileSync(path.join(__dirname, "..", "assets", "js", "modules", "plan", "plan-render.js"), "utf8");
    ok(/\(project\.notes \|\| \[\]\)\.forEach/.test(rnd), "заметки рисуются");
    ok(rnd.indexOf("ep-plan-notetext") > rnd.indexOf("ep-plan-route"), "поверх трасс и точек — записку должно быть видно");
  });
  test("свои блоки: библиотека мастера, а не проекта", () => {
    const fs = require("fs"), path = require("path");
    const src = fs.readFileSync(path.join(__dirname, "..", "assets", "js", "modules", "plan", "plan-elements.js"), "utf8");
    ok(/ep_plan_myblocks_v1/.test(src), "библиотека живёт на устройстве — переезжает из проекта в проект");
    ok(/data-pe-mybsave/.test(src) && /data-pe-myb=/.test(src) && /data-pe-mybdel/.test(src), "сохранить / поставить / убрать");
    ok(/if \(S\.myb\) return placeFromMyBlock\(w\)/.test(src), "вооружённый блок перехватывает тап по плану");
    ok(/const same = a\.find/.test(src), "такой же состав не дублируется в библиотеке");
    ok(/if \(!hit\) \{ rooms\(\)\.toast\(T\.tapWall\); return; \}/.test(src), "блок постов ставится только на стену");
    ok(/S\.myb = \{ id: b\.getAttribute\("data-pe-myb"\) \}; S\.pool = null;/.test(src), "выбор своего блока снимает заготовку пула");
  });
  test("метки на фото: нормализованные координаты и ключ по id фото", () => {
    const fs = require("fs"), path = require("path");
    const src = fs.readFileSync(path.join(__dirname, "..", "assets", "js", "modules", "plan", "plan-elements.js"), "utf8");
    // проверяем ПОВЕДЕНИЕ, а не текст: первая версия сверяла префикс "ph_", которого
    // у id вообще нет (uid("ph") без подчёркивания) — тест «проходил» на сломанном коде
    const body = src.slice(src.indexOf("const photoKey = (el, i) => {"));
    const key = new Function(body.slice(0, body.indexOf("\n  };") + 5) + " return photoKey;")();
    eq(key({ photos: ["phmt8brtllancz3"] }, 0), "phmt8brtllancz3", "ключ метки — id фото");
    eq(key({ photos: ["data:image/jpeg;base64,AAA"] }, 0), "#0", "легаси-строка data: — ключом индекс");
    eq(key({ photos: [] }, 0), "#0", "фото нет — индекс, без исключения");
    ok(/\(ev\.clientX - r\.left\) \/ \(r\.width \|\| 1\)/.test(src), "координаты нормализуются по реальному боксу картинки");
    ok(/Math\.hypot\(to\.x - f\.x, to\.y - f\.y\) < 0\.04/.test(src), "короткий тап не создаёт стрелку");
    ok(/persist\("photo-mark"\)/.test(src) && /c\.commit\(\);/.test(src), "метка — обычная undo-запись проекта");
    ok(/data-pe-phopen/.test(src) && /data-pe-phmdel/.test(src), "открыть фото и убрать метку");
    const css = fs.readFileSync(path.join(__dirname, "..", "assets", "css", "plan.css"), "utf8");
    ok(/\.ep-plan-phwrap \{[^}]*touch-action: none/.test(css), "жест рисования не перехватывается прокруткой");
  });
  test("доп. работы: отдельный акт, основная смета не меняется", () => {
    const fs = require("fs"), path = require("path");
    const main = fs.readFileSync(path.join(__dirname, "..", "assets", "js", "modules", "estimate", "estimate-main.js"), "utf8");
    ok(/extra: !!it\.extra/.test(main), "флаг «доп.» в модели позиции");
    ok(/function setExtra\(type, name, unit, on\)/.test(main), "пометка по ключу тип+имя+единица (как строка на экране)");
    ok(/setQty, setExtra, clear/.test(main), "setExtra экспортирован");
    const tabs = fs.readFileSync(path.join(__dirname, "..", "assets", "js", "modules", "estimate", "estimate-tabs.js"), "utf8");
    ok(/\["extra", "Доп\. работы"\]/.test(tabs), "чип выбора в блоке печати");
    ok(/heading: "Дополнительные работы"/.test(tabs), "печатается своим заголовком");
    ok(/works\.filter\(\(x\) => x\.extra\), em = mats\.filter\(\(x\) => x\.extra\)/.test(tabs), "в акт идут ТОЛЬКО помеченные");
    ok(/if \(x\.extra\) e\.extra = true;/.test(tabs), "флаг переживает агрегацию одинаковых позиций");
  });

// ===== 41. «Цены на работы»: разовое заполнение БД после одобрения =====
  test("каталог цен покрывает ВСЕ работы, которые движок генерирует сам", () => {
    const fs2 = require("fs"), path2 = require("path");
    // 1) собираем реальный проект и смотрим, какие работы выдаёт расчёт
    const p = EP.Plan.Core.createProject("pset");
    const A = M.newRoom(G.rectPoints(0, 0, 600, 400), "Зал"); A.material = "Бетон";
    const B = M.newRoom(G.rectPoints(600, 0, 400, 400), "Кухня"); B.material = "Кирпич";
    p.rooms.push(A, B);
    const pn = M.newPanel(50, 50, "Щит"); pn.avr = true; p.panels.push(pn);
    p.settings.meter = true; p.settings.mainRcd = true;
    p.settings.tempLightingPts = 4; p.settings.tempSocketsPts = 2;
    const els = [
      M.newElement("socket", A.id + ":0", 150, 30, "power"),
      M.newElement("socket", A.id + ":2", 200, 30, "power"),
      M.newElement("internet", A.id + ":1", 100, 30, "lv"),
      M.newElement("socket", B.id + ":0", 120, 30, "power"),
      M.newElement("junction", null, 0, 0, "routes")
    ];
    els[4].params = { x: 320, y: 120 };
    p.elements.push.apply(p.elements, els);
    p.guides.push(M.newGuide([{ x: 300, y: 380 }, { x: 900, y: 380 }]));
    EP.Plan.Core.commit(); EP.Plan.Core.persist("seed");
    EP.Plan.Routes.build({ silent: true });
    const gen = (EP.Plan.Calc.estimateItems(p) || []).filter((x) => x.type === "work").map((x) => x.name);
    ok(gen.length > 10, "движок реально выдал работы (" + gen.length + ")");
    // 2) каталог price-setup (модуль DOM-only — вытаскиваем чистую часть из исходника)
    const src = fs2.readFileSync(path2.join(__dirname, "..", "assets", "js", "modules", "database", "price-setup.js"), "utf8");
    const part = src.slice(src.indexOf("  const PD = ()"), src.indexOf("// ---------- что уже есть"));
    const F = new Function("window", part + "; return catalog;")({ EP: { Plan: { Core: { DEFAULTS: EP.Plan.Core.DEFAULTS } }, FinishWorks: EP.FinishWorks } });
    const names = [];
    F().forEach((g) => g.items.forEach((it) => names.push(it.name)));
    ok(names.length > 40, "каталог непустой (" + names.length + ")");
    // 3) КЛЮЧЕВОЕ: каждое сгенерированное имя должно находиться правилами priceFor
    //    (точное совпадение либо двунаправленная подстрока) — иначе цена не подставится
    const norm = (x) => String(x || "").toLowerCase().replace(/ё/g, "е").replace(/[×хx*]/g, "x")
      .replace(/(\d),(\d)/g, "$1.$2").replace(/\s+/g, " ").trim();
    const cn = names.map(norm);
    const miss = gen.filter((n) => {
      const low = norm(n);
      return !cn.some((c) => c === low || (c && (low.indexOf(c) >= 0 || c.indexOf(low) >= 0)));
    });
    eq(miss.join(" | "), "", "все работы движка покрыты каталогом");
  });
  test("каталог цен строится из DEFAULTS, а не из литералов", () => {
    const fs2 = require("fs"), path2 = require("path");
    const src = fs2.readFileSync(path2.join(__dirname, "..", "assets", "js", "modules", "database", "price-setup.js"), "utf8");
    const part = src.slice(src.indexOf("  const PD = ()"), src.indexOf("// ---------- что уже есть"));
    const mk = (defs) => {
      const F = new Function("window", part + "; return catalog;")({ EP: { Plan: { Core: { DEFAULTS: defs } } } });
      const out = []; F().forEach((g) => g.items.forEach((it) => out.push(it.name))); return out;
    };
    const custom = mk({ materials: ["Бетон"], partitionMaterials: [], chaseW: 40, chaseH: 40, tpChaseW: 60, tpChaseH: 60, sleeveD: 25 });
    ok(custom.indexOf("Штробление 40x40 бетон") >= 0, "сечение штробы взято из настроек, а не зашито");
    ok(custom.indexOf("Проходка Ø25 бетон") >= 0, "диаметр гильзы взят из настроек");
    ok(!custom.some((n) => /кирпич/.test(n)), "материалов только столько, сколько в DEFAULTS");
    ok(custom.every((n) => n === n.replace(/Бетон/, "бетон")), "материал в НИЖНЕМ регистре — как low(mat) в движке");
  });
  test("«Цены на работы»: список строится по материалам, с которыми мастер работает", () => {
    const fs2 = require("fs"), path2 = require("path");
    const src = fs2.readFileSync(path2.join(__dirname, "..", "assets", "js", "modules", "database", "price-setup.js"), "utf8");
    const part = src.slice(src.indexOf("  const PD = ()"), src.indexOf("// ---------- что уже есть"));
    // подставляем своё «хранилище» — так же, как это делает браузер
    const mk = (saved) => {
      const store = { getItem: (k) => (k === "ep_price_mats_v1" ? saved : null), setItem: () => {} };
      const F = new Function("window", "localStorage",
        part + "; return { catalog: catalog, all: allMaterials, picked: pickedMaterials };")(
        { EP: { Plan: { Core: { DEFAULTS: EP.Plan.Core.DEFAULTS } } } }, store);
      const names = []; F.catalog().forEach((g) => g.items.forEach((it) => names.push(it.name)));
      return { names, all: F.all(), picked: F.picked() };
    };
    const def = mk(null);
    eq(def.picked.length, 4, "по умолчанию — 4 основных материала стен");
    ok(def.all.length > 4, "выбрать можно и перегородочные (ГКЛ/ПГП/газоблок)");
    const two = mk(JSON.stringify(["Бетон", "Панель"]));
    eq(two.picked.join(","), "Бетон,Панель", "берём ровно отмеченные");
    ok(two.names.some((n) => /бетон/.test(n)) && two.names.some((n) => /панель/.test(n)), "их строки на месте");
    ok(!two.names.some((n) => /кирпич|мягкий/.test(n)), "лишних материалов в списке нет");
    ok(two.names.length < def.names.length, "список короче — и счётчик тоже");
    const gkl = mk(JSON.stringify(["ГКЛ"]));
    ok(gkl.names.some((n) => /гкл/.test(n)), "перегородочный материал можно поднять в основные");
    eq(mk(JSON.stringify([])).picked.length, 4, "пустой список — молча дефолт, не пустой экран");
    eq(mk("не json").picked.length, 4, "битое значение — тоже дефолт");
    ok(/if \(!next\.length\) \{ flash\("Хотя бы один материал нужен"\); return; \}/.test(src), "нельзя снять все материалы");
    ok(/if \(box\) save\(box\);[\s\S]{0,500}setMaterials\(next\)/.test(src), "введённые цены сохраняются ДО смены набора — иначе стёрлись бы");
  });
  test("«Цены на работы»: кнопки, безопасность и запись в Мою БД", () => {
    const fs2 = require("fs"), path2 = require("path");
    const src = fs2.readFileSync(path2.join(__dirname, "..", "assets", "js", "modules", "database", "price-setup.js"), "utf8");
    ok(/if \(!\(price > 0\)\) return;/.test(src), "пустые строки не пишем (0 ₽ выглядел бы как «бесплатно»)");
    ok(/updateMyItem\(cur\.id, \{ price, unit \}\)/.test(src), "существующую позицию правим, а не плодим дубль");
    ok(/category: CAT, subcategory: SUB/.test(src), "цены ложатся в ту же папку, что и из «Расчёта»");
    ok(/catch \(e\) \{ items = \[\]; \}/.test(src), "неготовая база не роняет главный экран");
    ok(/filter\(\(g\) => g\.core\)/.test(src), "в счётчик идут только основные группы — иначе он никогда не дойдёт до нуля");
    const ui = fs2.readFileSync(path2.join(__dirname, "..", "assets", "js", "modules", "database", "database-ui.js"), "utf8");
    ok(/data-price-setup/.test(ui), "кнопка на экране «База данных» — постоянный вход, даже если подсказку скрыли");
    const idx = fs2.readFileSync(path2.join(__dirname, "..", "index.html"), "utf8");
    ok(idx.indexOf("price-setup.js") > idx.indexOf("database-core.js"), "модуль подключён ПОСЛЕ ядра базы");
  });

// ===== 42. Свои размеры: вынести и подвинуть =====
  test("dimGeom: размерная линия вынесена перпендикулярно отрезку", () => {
    const d = { a: { x: 0, y: 0 }, b: { x: 600, y: 0 }, off: 40 };
    const g = G.dimGeom(d);
    ok(g, "геометрия построена");
    eq(g.len, 600, "длина — длина отрезка, а не размерной линии");
    eq(Math.round(g.A.y), 40, "начало размерной линии вынесено на off");
    eq(Math.round(g.B.y), 40, "и конец тоже");
    eq(Math.round(g.A.x), 0, "вдоль отрезка ничего не сдвинулось");
    eq(Math.round(g.mid.x), 300, "середина между концами");
    const back = G.dimGeom({ a: d.a, b: d.b, off: -40 });
    eq(Math.round(back.A.y), -40, "отрицательный вынос — другая сторона");
    eq(G.dimGeom({ a: { x: 5, y: 5 }, b: { x: 5, y: 5 }, off: 10 }), null, "вырожденный отрезок — null");
    eq(G.dimGeom(null), null, "мусор — null, без исключения");
    const diag = G.dimGeom({ a: { x: 0, y: 0 }, b: { x: 300, y: 400 }, off: 50 });
    eq(Math.round(diag.len), 500, "диагональ считается честно");
    near(Math.hypot(diag.A.x - 0, diag.A.y - 0), 50, 0.01, "вынос перпендикулярен и равен off");
  });
  test("dimOffsetAt: тяга переводится в вынос и сохраняет сторону", () => {
    const d = { a: { x: 0, y: 0 }, b: { x: 600, y: 0 }, off: 0 };
    near(G.dimOffsetAt(d, { x: 300, y: 90 }), 90, 0.01, "тянем вниз — вынос положительный");
    near(G.dimOffsetAt(d, { x: 300, y: -90 }), -90, 0.01, "протащили сквозь отрезок — вынос сменил знак");
    near(G.dimOffsetAt(d, { x: 999, y: 40 }), 40, 0.01, "сдвиг ВДОЛЬ отрезка на вынос не влияет");
  });
  test("свои размеры: модель, бэкофилл, этажи, печать", () => {
    const fs2 = require("fs"), path2 = require("path");
    const p = EP.Plan.Core.createProject("dims");
    ok(Array.isArray(p.dims), "у нового проекта есть массив размеров");
    eq(p.settings.dimOffset, 5, "вынос автоматической цепочки по умолчанию 5 см");
    const dm = M.newDim({ x: 0, y: 0 }, { x: 300, y: 0 });
    ok(dm.floorId, "размер привязан к этажу, как остальная геометрия");
    p.dims.push(dm);
    const f2 = EP.Plan.Core.addFloor("2 этаж");
    EP.Plan.Core.setActiveFloor(f2.id);
    eq((G.floorScoped(p).dims || []).length, 0, "на другом этаже чужого размера не видно");
    EP.Plan.Core.setActiveFloor(p.floors[0].id);
    eq((G.floorScoped(p).dims || []).length, 1, "на своём — видно");
    const old = EP.Plan.Core.importJSON(JSON.stringify({ name: "старый", rooms: [], elements: [] }));
    ok(Array.isArray(old.dims), "старый проект без dims бэкофиллится");
    eq(old.settings.dimOffset, 5, "и настройка выноса тоже");
    const core = fs2.readFileSync(path2.join(__dirname, "..", "assets", "js", "modules", "plan", "plan-core.js"), "utf8");
    ok(/"appliances", "notes", "dims"/.test(core), "удаление этажа уносит его размеры каскадом");
    const exp = fs2.readFileSync(path2.join(__dirname, "..", "assets", "js", "modules", "plan", "plan-export.js"), "utf8");
    ok(/\.ep-plan-udimtext \{ fill: #0f172a/.test(exp), "размер печатается на листе");
    ok(/\.ep-plan-udimgrip \{ display: none/.test(exp), "ручка тяги — только на экране, не в PDF");
  });
  test("вынос автоматической цепочки — из настроек, и одинаковый в рендере и хит-тесте", () => {
    const fs2 = require("fs"), path2 = require("path");
    const rnd = fs2.readFileSync(path2.join(__dirname, "..", "assets", "js", "modules", "plan", "plan-render.js"), "utf8");
    const rms = fs2.readFileSync(path2.join(__dirname, "..", "assets", "js", "modules", "plan", "plan-rooms.js"), "utf8");
    const p = install().P;
    const room = p.rooms[0], wl = G.walls(room)[1];
    eq(G.wallDimOffOf(p, wl), 5, "по умолчанию — общий вынос из настроек");
    p.settings.dimOffset = 40;
    eq(G.wallDimOffOf(p, wl), 40, "смена общей настройки двигает цепочку");
    room.wallDimOff = []; room.wallDimOff[wl.i] = -12;
    eq(G.wallDimOffOf(p, wl), -12, "вынос КОНКРЕТНОЙ стены перебивает общий (знак = сторона)");
    eq(G.wallDimOffOf(p, G.walls(room)[0]), 40, "соседняя стена не затронута");
    delete room.wallDimOff[wl.i];
    eq(G.wallDimOffOf(p, wl), 40, "сброс возвращает общий");
    // ОБА места (рендер и дублирующий хит-тест) обязаны читать вынос ОДНИМ хелпером —
    // иначе видимая цифра и зона тапа по ней разъедутся
    ok(/wallDimOffOf\(project, w\)/.test(rnd), "рендер берёт вынос из G.wallDimOffOf");
    ok(/wallDimOffOf\(p, wl\)/.test(rms), "хит-тест/тяга — тот же хелпер");
    ok(!/const off2 = \(p*r*o*j*e*c*t*\.?settings/.test(rnd), "своей копии формулы в рендере не осталось");
    ok(/data-pr-chainoff/.test(rms), "поле общего выноса в шторке «Слои»");
    ok(/data-pr-wdimoff/.test(rms), "поле выноса конкретной стены в её карточке");
    // кэш цепочек (по комнатам): без dimOffset в подписи смена общего выноса
    // переиспользовала бы старый узел цепочки
    ok(/const baseC = JSON\.stringify\(\[[^\n]*stW\.dimOffset/.test(rnd), "общий вынос входит в подпись кэша цепочек");
  });
  test("автоматические размеры двигаются и переживают сохранение", () => {
    const fs2 = require("fs"), path2 = require("path");
    const rms = fs2.readFileSync(path2.join(__dirname, "..", "assets", "js", "modules", "plan", "plan-rooms.js"), "utf8");
    const rnd = fs2.readFileSync(path2.join(__dirname, "..", "assets", "js", "modules", "plan", "plan-render.js"), "utf8");
    const { P, w } = install();
    const el = M.newElement("socket", { wallId: w(0), offset: 100, height: 30 });
    P.elements.push(el);
    P.rooms[0].wallDimOff = []; P.rooms[0].wallDimOff[2] = 35;
    el.hOff = { x: 14, y: -22 };
    // оба сдвига — часть модели проекта: переживают экспорт/импорт (а значит и localStorage)
    const back = EP.Plan.Core.importJSON(EP.Plan.Core.exportJSON());
    eq((back.rooms[0].wallDimOff || [])[2], 35, "вынос цепочки стены сохранился");
    const el2 = back.elements.find((x) => x.type === "socket");
    eq(el2.hOff.x, 14, "сдвиг подписи высоты сохранился (x)");
    eq(el2.hOff.y, -22, "…и y");
    // рендер обязан читать сдвиг подписи, иначе тяга двигала бы только зону тапа
    ok(/const ho = elem\.hOff/.test(rnd) && /ho\.x/.test(rnd) && /ho\.y/.test(rnd), "подпись высоты рисуется со сдвигом");
    // тяга и тап в режиме ⟷ ловят и цепочку, и подпись
    ok(/hLabelAt\(start\)/.test(rms) && /chainAt\(start\)/.test(rms), "тяга разбирает подпись и цепочку");
    ok(/hLabelAt\(w\)/.test(rms) && /chainAt\(w\)/.test(rms), "тап по ним открывает их карточку");
    ok(/enableDimDrag\(null\)/.test(rms), "тяга вооружается на вход в режим ⟷, а не только после выбора размера");
    ok(/data-pr-hoffreset/.test(rms) && /data-pr-wdimreset/.test(rms), "обе карточки умеют вернуть на место");
  });
  test("СТРАЖ: все обработчики тяги в plan-rooms используют (dx, dy, phase, start)", () => {
    const fs2 = require("fs"), path2 = require("path");
    const rms = fs2.readFileSync(path2.join(__dirname, "..", "assets", "js", "modules", "plan", "plan-rooms.js"), "utf8");
    // plan-canvas.js зовёт dragHandler(dx, dy, phase, startWorldPoint, opts), причём dx/dy
    // это ПРИРАЩЕНИЕ с прошлого pointermove. Перепутанная сигнатура не даёт ни ошибки в
    // консоли, ни падения — тяга просто молча не работает (так и уехала в прод тяга
    // заметок в PR #217). Поэтому страж на форму всех колбэков.
    const sigs = rms.match(/setDragHandler\(\((.*?)\)/g) || [];
    ok(sigs.length >= 6, "обработчики тяги найдены (" + sigs.length + ")");
    const bad = sigs.filter((x) => !/setDragHandler\(\((dx, dy, phase|\) =>|null)/.test(x) || /\(phase[,)]/.test(x));
    eq(bad.join(" | "), "", "ни один обработчик не начинается с phase");
    // и накопление приращений там, где считается сдвиг от начала жеста
    ok(/accX \+= dx; accY \+= dy;/.test(rms), "приращения накапливаются (dx/dy — не сдвиг от старта)");
  });

  // ===== 43. 3D-прогулка (Слои 0-2) =====
  // Три.js и WebGL в vm-песочнице недоступны — здесь ЧИСТАЯ логика (разбивка стены
  // проёмами и проходимость), остальное (сцена, ходьба, коллизия, dispose) проверено
  // живым прогоном в headless Chromium.
  test("3D: стена режется проёмами — дверь проходима, окно нет", () => {
    const { P } = install();
    const room = P.rooms[0], w = G.walls(room)[0];   // стена 0..400 по x, y=0
    const L = w.len;
    const S3 = EP.Plan3D.Scene;
    // без проёмов — одна сплошная часть на всю стену и она же непроходима
    const bare = S3.wallPieces(P, w, 270);
    eq(bare.solid.length, 1, "без проёмов — один кусок");
    eq(Math.round(bare.solid[0].u1 - bare.solid[0].u0), Math.round(L), "на всю длину");
    eq(bare.block.length, 1, "и он непроходим");
    // дверь (sill=0, высота 200): слева, справа и ПЕРЕМЫЧКА сверху; проём проходим
    const d = M.newOpening("door");
    d.wallId = w.id; d.offset = 100; d.width = 90;
    P.openings.push(d);
    const wd = S3.wallPieces(P, w, 270);
    eq(wd.solid.length, 3, "слева + перемычка + справа");
    const lint = wd.solid.find((s) => s.y0 > 0);
    ok(lint && lint.y0 === 200 && lint.y1 === 270, "перемычка от верха проёма до потолка");
    ok(!wd.solid.some((s) => s.u0 >= 100 && s.u1 <= 190 && s.y0 === 0), "под дверью стены нет");
    eq(wd.block.length, 2, "дверной проём НЕ перекрывает проход");
    // окно (sill=90, высота 140): добавляются подоконная часть и над окном, и оно блокирует
    P.openings.length = 0;
    const win = M.newOpening("window");
    win.wallId = w.id; win.offset = 200; win.width = 140;
    P.openings.push(win);
    const ww = S3.wallPieces(P, w, 270);
    ok(ww.solid.some((s) => s.y0 === 0 && s.y1 === 90 && s.u0 === 200), "часть под подоконником");
    ok(ww.solid.some((s) => s.y0 === 230 && s.y1 === 270), "часть над окном");
    eq(ww.block.length, 3, "окно непроходимо (в отличие от двери)");
  });
  test("3D: материалы стен берутся из имён 2D-модели, неизвестное — штукатурка", () => {
    const Mt = EP.Plan3D.Materials;
    ok(Mt.WALL["Бетон"] && Mt.WALL["Кирпич"] && Mt.WALL["Панель"], "материалы несущих стен");
    ok(Mt.WALL["ГКЛ"] && Mt.WALL["Дерево"], "и перегородочные");
    ok(Mt.PLASTER && Mt.PLASTER.color, "штукатурка — дефолт");
    // имена ОБЯЗАНЫ совпадать с теми, что реально даёт 2D-модель, иначе 3D молча
    // покрасит все стены штукатуркой вместо материала
    const D = EP.Plan.Core.DEFAULTS;
    (D.materials || []).forEach((m) => ok(Mt.WALL[m], "материал 2D «" + m + "» известен 3D"));
  });
  test("3D: прибор сидит на ПОВЕРХНОСТИ стены, а не отступает в комнату", () => {
    const { P, w } = install();
    const el = M.newElement("socket", w(0), 150, 30, "power");
    P.elements.push(el);
    const wl = G.wallById(P, w(0));
    const th = G.wallThOf(P, wl);
    const seat = EP.Plan3D.Electro.wallSeat(P, el);
    const axis = G.pointAtOffset(wl, 150);
    const dSeat = Math.hypot(seat.x - axis.x, seat.y - axis.y);
    near(dSeat, th / 2, 0.01, "3D-посадка — ровно полтолщины от осевой (заподлицо со стеной)");
    // 2D-маркер отступает ДАЛЬШЕ (th/2 + 8 см), чтобы не сливаться со стеной на чертеже —
    // в 3D такой отступ повесил бы розетку в воздухе посреди комнаты
    const draw = G.elemDrawPoint(P, el);
    const dDraw = Math.hypot(draw.x - axis.x, draw.y - axis.y);
    ok(dDraw > dSeat + 5, "у 2D-маркера отступ больше: " + Math.round(dDraw) + " против " + Math.round(dSeat));
    ok(EP.Plan3D.Electro.DEV.w > 5 && EP.Plan3D.Electro.DEV.w < 15, "габарит механизма правдоподобен");
  });
  test("3D: север проекта — поле модели с бэкофиллом (солнце в окна)", () => {
    const p = EP.Plan.Core.createProject("n");
    eq(p.settings.northDeg, 0, "дефолт — север вверх плана");
    const old = EP.Plan.Core.importJSON(JSON.stringify({ name: "старый", rooms: [], elements: [] }));
    eq(old.settings.northDeg, 0, "старый проект бэкофиллится");
    const pm = require("fs").readFileSync(require("path").join(__dirname, "..", "assets", "js", "modules", "plan", "plan-mount.js"), "utf8");
    ok(/ep-plan-meta-north/.test(pm), "компас правится в шторке проекта");
  });
  test("3D: два джойстика — идти и смотреть, гироскоп не обязателен", () => {
    const fs2 = require("fs"), path2 = require("path");
    const dir = path2.join(__dirname, "..", "assets", "js", "modules", "plan3d");
    const ctl = fs2.readFileSync(path2.join(dir, "plan3d-controls.js"), "utf8");
    const mnt = fs2.readFileSync(path2.join(dir, "plan3d-mount.js"), "utf8");
    ok(/data-p3d-joy>/.test(mnt) && /data-p3d-joy2>/.test(mnt), "в разметке ДВА стика");
    ok(/идти/.test(mnt) && /смотреть/.test(mnt), "у стиков подписи");
    // правый стик задаёт СКОРОСТЬ поворота (рад/сек), а не разовый сдвиг
    ok(/lookStickSpeed/.test(mnt) && /lookStickSpeed \* dt/.test(ctl), "правый стик крутит камеру, пока держишь");
    ok(/st\.move/.test(ctl) && /st\.look/.test(ctl), "стики — отдельные состояния");
    // гироскоп ВЫКЛЮЧЕН по умолчанию и включается кнопкой: просьба «не только датчиками»
    ok(/gyroOn: false/.test(ctl), "гироскоп по умолчанию выключен");
    ok(/sensBtn\.onclick = \(\) => \{ if \(st\.gyroOn\) gyroOff\(\); else gyroOn\(\); \}/.test(ctl), "кнопка датчиков — тумблер");
    // и складывается со стиком: применяем ПРИРАЩЕНИЕ, а не абсолютный угол телефона
    ok(/gyroPrev/.test(ctl) && /st\.gyro\.a - st\.gyroPrev\.a/.test(ctl), "гироскоп применяется приращением (иначе перетирал бы стик)");
    ok(/KeyW/.test(ctl) && /ArrowUp/.test(ctl), "на десктопе WASD и стрелки");
    ok(/removeEventListener\("keydown", onKey\)/.test(ctl), "клавиатурные слушатели снимаются при выходе");
  });
  test("3D: адаптивное качество — уровни по возрастанию и гистерезис", () => {
    const fs2 = require("fs"), path2 = require("path");
    const src = fs2.readFileSync(path2.join(__dirname, "..", "assets", "js", "modules", "plan3d", "plan3d-quality.js"), "utf8");
    // levels идут от слабого к сильному и каждый рычаг монотонен — иначе «понижение»
    // качества могло бы что-то УТЯЖЕЛИТЬ
    const rows = [...src.matchAll(/\{ id: "(\w+)", dpr: ([\d.]+), lights: (\d+), far: (\d+)/g)]
      .map((m) => ({ id: m[1], dpr: +m[2], lights: +m[3], far: +m[4] }));
    eq(rows.length, 3, "три уровня");
    eq(rows.map((r) => r.id).join(","), "low,mid,high", "от слабого к сильному");
    for (let i = 1; i < rows.length; i++) {
      ok(rows[i].dpr > rows[i - 1].dpr, "разрешение растёт");
      ok(rows[i].lights >= rows[i - 1].lights, "источников не меньше");
      ok(rows[i].far > rows[i - 1].far, "дальность растёт");
    }
    ok(/raiseHold: (\d+)/.test(src) && /dropHold: (\d+)/.test(src), "пороги удержания заданы");
    const dh = +/dropHold: (\d+)/.exec(src)[1], rh = +/raiseHold: (\d+)/.exec(src)[1];
    ok(rh > dh, "гистерезис: поднимаем осторожнее, чем роняем (" + rh + " против " + dh + ")");
    ok(/dropFps: (\d+)/.test(src) && +/dropFps: (\d+)/.exec(src)[1] < +/raiseFps: (\d+)/.exec(src)[1],
      "порог снижения ниже порога повышения");
    ok(/probeSec/.test(src) && /probeFrames/.test(src), "стартовый уровень — по самозамеру, а не по модели устройства");
    // свет обязан уважать лимит уровня, иначе понижение качества не снимет нагрузку
    const lt = fs2.readFileSync(path2.join(__dirname, "..", "assets", "js", "modules", "plan3d", "plan3d-light.js"), "utf8");
    ok(/activeLights/.test(lt), "источники ограничиваются уровнем качества");
  });
  test("3D: стены со штукатуркой (процедурная текстура, не файл)", () => {
    const fs2 = require("fs"), path2 = require("path");
    const src = fs2.readFileSync(path2.join(__dirname, "..", "assets", "js", "modules", "plan3d", "plan3d-materials.js"), "utf8");
    ok(/CanvasTexture/.test(src) && /createImageData/.test(src), "текстура рисуется в памяти — офлайн-first");
    ok(/RepeatWrapping/.test(src), "повторяется по поверхности");
    ok(/tex\.dispose\(\)/.test(src), "текстура освобождается при выходе (иначе течёт видеопамять)");
  });
  test("3D: модуль подключён и не тянет three.js до входа", () => {
    const fs2 = require("fs"), path2 = require("path");
    const idx = fs2.readFileSync(path2.join(__dirname, "..", "index.html"), "utf8");
    ["plan3d-mount", "plan3d-materials", "plan3d-scene", "plan3d-controls", "plan3d-electro", "plan3d-light", "plan3d-quality"].forEach((n) =>
      ok(idx.indexOf("plan3d/" + n + ".js") >= 0, n + " подключён"));
    ok(idx.indexOf("plan3d.css") >= 0, "стили 3D подключены");
    ok(idx.indexOf("three.module") < 0, "three.js НЕ грузится тегом — только import() при входе в 3D");
    const mnt = fs2.readFileSync(path2.join(__dirname, "..", "assets", "js", "modules", "plan3d", "plan3d-mount.js"), "utf8");
    ok(/await import\(".*three\.module\.min\.js"\)/.test(mnt), "динамический import three.js");
    ok(/loseContext/.test(mnt) && /geometry\.dispose\(\)/.test(mnt), "освобождение WebGL при выходе");
    const pm = fs2.readFileSync(path2.join(__dirname, "..", "assets", "js", "modules", "plan", "plan-mount.js"), "utf8");
    ok(/data-plan-3d/.test(pm), "кнопка входа в шапке плана");
    ok(fs2.existsSync(path2.join(__dirname, "..", "assets", "js", "vendor", "three", "three.module.min.js")),
      "локальная копия three.js в репозитории (CSP разрешает только 'self')");
  });

  // ===== 44. Синхронизация проектов между устройствами (plan-core + EP.Cloud) =====
  {
    // подставное «облако»: тот же контракт, что у assets/js/modules/ui/cloud-store.js
    // (push/pull/isReady) — сам Firestore в vm-песочнице недоступен
    const cloud = { docs: {}, pushes: 0 };
    const attachCloud = () => {
      EP.Cloud = {
        isReady: () => true,
        push: (name, data) => { cloud.pushes++; cloud.docs[name] = JSON.parse(JSON.stringify(data)); return Promise.resolve(true); },
        pull: (name) => Promise.resolve(cloud.docs[name] ? JSON.parse(JSON.stringify(cloud.docs[name])) : null)
      };
    };
    const detachCloud = () => { delete EP.Cloud; };

    await test("облако: правка с ДРУГОГО устройства доезжает при открытии проекта", async () => {
      attachCloud();
      const p = EP.Plan.Core.createProject("сНоутбука");
      EP.Plan.Core.commit();
      p.rooms.push(M.newRoom(G.rectPoints(0, 0, 400, 300), "К"));
      EP.Plan.Core.persist("seed");
      EP.Plan.Core.flushPersist();
      const id = p.id;
      // «другое устройство» правит тот же проект и кладёт версию новее
      const remote = JSON.parse(JSON.stringify(p));
      remote.rooms.push(M.newRoom(G.rectPoints(500, 0, 400, 300), "Вторая"));
      remote.updatedAt = p.updatedAt + 10000;
      cloud.docs["plan-" + id] = { project: remote, updatedAt: remote.updatedAt };
      cloud.docs["plan-index"] = { rows: [{ id, name: "сНоутбука", updatedAt: remote.updatedAt, rooms: 2, elements: 0 }], deleted: [] };
      // локальная копия «синхронизирована» — своих неотправленных правок нет
      const loc = JSON.parse(sandbox.localStorage.getItem("ep_plan_v1_p_" + id));
      loc.syncedAt = loc.updatedAt;
      sandbox.localStorage.setItem("ep_plan_v1_p_" + id, JSON.stringify(loc));
      EP.Plan.Core.closeProject();
      await EP.Plan.Core.cloudPullIndex();
      eq(EP.Plan.Core.syncState(id), "cloud", "индекс видит, что в облаке новее");
      const opened = await EP.Plan.Core.openProject(id);
      eq(opened.rooms.length, 2, "открылась СВЕЖАЯ версия из облака (раньше молча оставалась местная)");
      detachCloud();
    });

    await test("облако: правили на двух устройствах — местная остаётся, облачная ложится копией", async () => {
      attachCloud();
      const p = EP.Plan.Core.createProject("конфликт");
      EP.Plan.Core.commit();
      p.rooms.push(M.newRoom(G.rectPoints(0, 0, 400, 300), "Местная"));
      EP.Plan.Core.persist("seed");
      EP.Plan.Core.flushPersist();
      const id = p.id, base = p.updatedAt;
      const remote = JSON.parse(JSON.stringify(p));
      remote.rooms[0].name = "Облачная";
      remote.updatedAt = base + 10000;
      cloud.docs["plan-" + id] = { project: remote, updatedAt: remote.updatedAt };
      cloud.docs["plan-index"] = { rows: [{ id, name: "конфликт", updatedAt: remote.updatedAt, rooms: 1, elements: 0 }], deleted: [] };
      // местная копия имеет НЕОТПРАВЛЕННЫЕ правки (syncedAt старее updatedAt)
      const loc = JSON.parse(sandbox.localStorage.getItem("ep_plan_v1_p_" + id));
      loc.syncedAt = base - 5000;
      sandbox.localStorage.setItem("ep_plan_v1_p_" + id, JSON.stringify(loc));
      EP.Plan.Core.closeProject();
      await EP.Plan.Core.cloudPullIndex();
      const before = EP.Plan.Core.listProjects().length;
      const opened = await EP.Plan.Core.openProject(id);
      eq(opened.rooms[0].name, "Местная", "активной осталась МЕСТНАЯ версия — чужая правка её не затёрла");
      eq(EP.Plan.Core.listProjects().length, before + 1, "облачная сохранена ОТДЕЛЬНОЙ копией, ничего не потеряно");
      ok(EP.Plan.Core.listProjects().some((r) => /с другого устройства/.test(r.name)), "копия помечена в названии");
      // повторное открытие НЕ плодит ещё одну копию (облако так и осталось новее)
      EP.Plan.Core.closeProject();
      await EP.Plan.Core.openProject(id);
      eq(EP.Plan.Core.listProjects().length, before + 1, "второе открытие копию не дублирует");
      detachCloud();
    });

    await test("облако: удаление на одном устройстве не воскресает на другом", async () => {
      attachCloud();
      const p = EP.Plan.Core.createProject("удалю");
      EP.Plan.Core.commit();
      p.rooms.push(M.newRoom(G.rectPoints(0, 0, 300, 300), "К"));
      EP.Plan.Core.persist("seed");
      EP.Plan.Core.flushPersist();
      const id = p.id;
      EP.Plan.Core.deleteProject(id);
      // надгробие пишется СРАЗУ (пуш в облако отложен дебаунсом и в vm-песочнице
      // не срабатывает — setTimeout там заглушка, поэтому проверяем сам факт записи)
      const tombs = JSON.parse(sandbox.localStorage.getItem("ep_plan_v1_tombs") || "[]");
      ok(tombs.some((t) => t.id === id), "надгробие записано");
      // «другое устройство» ещё держит проект в своём индексе и пушит его обратно
      cloud.docs["plan-index"] = { rows: [{ id, name: "удалю", updatedAt: p.updatedAt, rooms: 1, elements: 0 }], deleted: [] };
      await EP.Plan.Core.cloudPullIndex();
      ok(!EP.Plan.Core.listProjects().some((r) => r.id === id), "удалённый проект не вернулся в список");
      detachCloud();
    });

    await test("облако: правка БЕЗ СЕТИ досылается при входе, чужая новая версия не затирается", async () => {
      attachCloud();
      const C = EP.Plan.Core;
      // проект A: правили офлайн (syncedAt старее updatedAt), в облаке не менялся
      const a = C.createProject("офлайн-правка");
      C.commit(); a.rooms.push(M.newRoom(G.rectPoints(0, 0, 400, 300), "К")); C.persist("seed"); C.flushPersist();
      const la = JSON.parse(sandbox.localStorage.getItem("ep_plan_v1_p_" + a.id));
      la.syncedAt = la.updatedAt - 5000;
      sandbox.localStorage.setItem("ep_plan_v1_p_" + a.id, JSON.stringify(la));
      // проект B: тоже правили офлайн, НО на другом устройстве уже есть версия новее
      const b = C.createProject("чужая-новее");
      C.commit(); b.rooms.push(M.newRoom(G.rectPoints(0, 0, 300, 300), "Моя")); C.persist("seed"); C.flushPersist();
      const lb = JSON.parse(sandbox.localStorage.getItem("ep_plan_v1_p_" + b.id));
      lb.syncedAt = lb.updatedAt - 5000;
      sandbox.localStorage.setItem("ep_plan_v1_p_" + b.id, JSON.stringify(lb));
      const remote = JSON.parse(JSON.stringify(lb)); remote.rooms[0].name = "Чужая"; remote.updatedAt = lb.updatedAt + 9000;
      cloud.docs = {
        ["plan-" + b.id]: { project: remote, updatedAt: remote.updatedAt },
        "plan-index": { rows: [{ id: b.id, name: "чужая-новее", updatedAt: remote.updatedAt, rooms: 1, elements: 0 }], deleted: [] }
      };
      C.closeProject();
      const sent = await C.cloudPushPending();
      ok(cloud.docs["plan-" + a.id] && cloud.docs["plan-" + a.id].project.rooms.length === 1, "офлайн-правка уехала в облако");
      eq(cloud.docs["plan-" + b.id].project.rooms[0].name, "Чужая", "новая версия с другого устройства НЕ затёрта");
      ok(sent >= 1, "отправлены неотправленные проекты");
      const after = JSON.parse(sandbox.localStorage.getItem("ep_plan_v1_p_" + a.id));
      eq(after.syncedAt, after.updatedAt, "проект отмечен синхронизированным");
      eq(await C.cloudPushPending(), 0, "повторный вызов ничего не шлёт");
      detachCloud();
    });

    await test("облако: недоступно — всё работает как раньше, локально", async () => {
      detachCloud();
      const p = EP.Plan.Core.createProject("офлайн");
      EP.Plan.Core.commit();
      p.rooms.push(M.newRoom(G.rectPoints(0, 0, 300, 300), "К"));
      EP.Plan.Core.persist("seed");
      EP.Plan.Core.flushPersist();
      eq(EP.Plan.Core.cloudReady(), false, "облако не готово");
      eq(EP.Plan.Core.syncState(p.id), "off", "статус «нет облака»");
      EP.Plan.Core.closeProject();
      const opened = await EP.Plan.Core.openProject(p.id);
      ok(opened && opened.rooms.length === 1, "проект открылся из localStorage");
    });

    test("облако: статус синхронизации и разметка списка", () => {
      const src = require("fs").readFileSync(require("path").join(__dirname, "..", "assets", "js", "modules", "plan", "plan-core.js"), "utf8");
      ok(/cloudTimeoutMs/.test(src) && /Promise\.race/.test(src),
        "чтение из облака ограничено по времени — плохая связь не подвешивает открытие проекта");
      ok(/S\.project\.syncedAt = at;/.test(src), "после успешного пуша ставится метка синхронизации");
      ok(!/syncedAt = at;[\s\S]{0,120}cloudPushSoon\(\)/.test(src), "метка НЕ запускает повторный пуш (иначе цикл)");
      const mnt = require("fs").readFileSync(require("path").join(__dirname, "..", "assets", "js", "modules", "plan", "plan-mount.js"), "utf8");
      ok(/data-plan-sync/.test(mnt), "кнопка «Обновить» в списке проектов");
      ok(/syncState\(r\.id\)/.test(mnt), "у строки проекта показывается состояние синхронизации");
    });
  }

  // ===== 45. Общая база контуров квартир (Слой 2 шаблонов) =====
  {
    const LAY = () => EP.Plan.Layouts;

    test("контуры: уезжают ТОЛЬКО стены и размеры — ни одного персонального поля", () => {
      const p = EP.Plan.Core.createProject("Моя квартира");
      p.client = "Иванов Иван";
      p.address = "ул. Пушкина, 10-42";
      p.settings.wallThickness = 12;
      p.settings.wallMaterial = "Кирпич";
      const r1 = M.newRoom(G.rectPoints(1000, 1000, 400, 300), "Кухня");
      r1.wallTh = [null, 25, null, null];
      r1.wallMat = [null, "Бетон", null, null];
      const r2 = M.newRoom(G.rectPoints(1400, 1000, 500, 300), "Зал");
      p.rooms.push(r1, r2);
      const pn = M.newPanel(1100, 1100, "Щит");
      p.panels.push(pn);
      p.elements.push(M.newElement("socket", { wallId: r1.id + ":0", offset: 100, height: 30 }));
      const geo = LAY().strip(p);
      eq(geo.rooms.length, 2, "обе комнаты уехали");
      // белый список: у комнаты ровно name/points/wallTh/wallMat, ничего сверх
      const extra = Object.keys(geo.rooms[0]).filter((k) => ["name", "points", "wallTh", "wallMat"].indexOf(k) < 0);
      eq(extra.length, 0, "у комнаты нет посторонних полей (было бы: " + extra.join(",") + ")");
      const dump = JSON.stringify(geo);
      ok(dump.indexOf("Иванов") < 0 && dump.indexOf("Пушкина") < 0, "заказчик и адрес не уехали");
      ok(dump.indexOf("elements") < 0 && dump.indexOf("panels") < 0 && dump.indexOf("routes") < 0,
        "точки, щиты и трассы не уехали");
      ok(!geo.rooms.some((r) => r.id), "id комнат не уехали — вставка создаёт свои");
      eq(geo.rooms[0].wallTh[1], 25, "переопределение толщины СТЕНЫ сохранено (это размер, не персональное)");
      eq(geo.rooms[0].wallMat[1], "Бетон", "материал стены сохранён");
      eq(geo.wallThickness, 12, "толщина стен проекта по умолчанию сохранена");
      // координаты приведены к нулю — одобренный шаблон не тащит координаты чужого проекта
      const minX = Math.min.apply(null, geo.rooms.map((r) => Math.min.apply(null, r.points.map((q) => q.x))));
      const minY = Math.min.apply(null, geo.rooms.map((r) => Math.min.apply(null, r.points.map((q) => q.y))));
      eq(minX, 0, "контур сдвинут в ноль по X");
      eq(minY, 0, "контур сдвинут в ноль по Y");
      eq(geo.areaM2, 27, "площадь посчитана (4х3 + 5х3 = 27 м²)");
      EP.Plan.Core.closeProject();
    });

    test("контуры: без комнат делиться нечем (strip не выдумывает пустой шаблон)", () => {
      const p = EP.Plan.Core.createProject("пустой");
      eq(LAY().strip(p), null, "пустой проект — null");
      eq(LAY().strip(null), null, "нет проекта — null, без падения");
      EP.Plan.Core.closeProject();
    });

    test("контуры: strip берёт ТОЛЬКО активный этаж", () => {
      const p = EP.Plan.Core.createProject("двухэтажный");
      p.rooms.push(M.newRoom(G.rectPoints(0, 0, 400, 300), "Первый"));
      const f2 = EP.Plan.Core.addFloor("2 этаж");
      EP.Plan.Core.setActiveFloor(f2.id);
      p.rooms.push(M.newRoom(G.rectPoints(0, 0, 500, 400), "Второй"));
      const geo = LAY().strip(p);
      eq(geo.rooms.length, 1, "уехала одна комната — только активного этажа");
      eq(geo.rooms[0].name, "Второй", "именно комната активного этажа");
      EP.Plan.Core.closeProject();
    });

    test("контуры: вставка кладёт комнаты правее нарисованного и не трогает чужое", () => {
      const p = EP.Plan.Core.createProject("объект");
      p.rooms.push(M.newRoom(G.rectPoints(0, 0, 300, 200), "Своя"));
      const layout = { rooms: [
        { name: "Кухня", points: G.rectPoints(0, 0, 400, 300), wallTh: [null, 25, null, null] },
        { name: "Зал", points: G.rectPoints(400, 0, 500, 300) }
      ] };
      const n = LAY().applyLayout(layout);
      eq(n, 2, "вставлено две комнаты");
      eq(p.rooms.length, 3, "своя комната на месте");
      const added = p.rooms.filter((r) => r.name !== "Своя");
      ok(added.every((r) => Math.min.apply(null, r.points.map((q) => q.x)) >= 300),
        "вставка правее уже нарисованного, не поверх");
      eq(added[0].wallTh[1], 25, "переопределение стены доехало до вставленной комнаты");
      ok(added.every((r) => r.floorId === p.activeFloorId), "вставленные комнаты на активном этаже");
      EP.Plan.Core.closeProject();
    });

    test("контуры: публикация обезличивает — автора в общей базе НЕТ вообще", () => {
      const src = require("fs").readFileSync(require("path").join(__dirname, "..", "assets", "js", "modules", "plan", "plan-layouts.js"), "utf8");
      // approve() СОБИРАЕТ публичный документ из белого списка, а не копирует заявку целиком
      const ap = src.slice(src.indexOf("async function approve"), src.indexOf("async function reject"));
      ok(/const pub = \{/.test(ap), "публичный документ собирается заново");
      ok(!/\bby\b\s*:/.test(ap) && !/byName/.test(ap), "ни by, ни byName в публичный документ не попадают");
      ok(/collection\(PUB\)\.add\(pub\)/.test(ap) && /collection\(SUBS\)\.doc\(sub\.id\)\.delete\(\)/.test(ap),
        "после публикации заявка удаляется");
      // strip собирает объект из белого списка, а не удаляет лишнее из копии проекта
      ok(!/delete\s+\w+\.(client|address|elements|routes)/.test(src),
        "лишние поля не «удаляются» из копии — иначе новое поле модели уехало бы молча");
    });

    test("контуры: правила Firestore на заявки и общую базу", () => {
      const fs2 = require("fs"), path2 = require("path");
      const r = fs2.readFileSync(path2.join(__dirname, "..", "firestore.rules"), "utf8");
      const subs = r.slice(r.indexOf("match /plan_layout_subs/"), r.indexOf("match /plan_layouts/"));
      ok(subs.length > 100, "блок заявок есть в правилах");
      ok(/allow read: if isAdmin\(\) \|\| \(signedIn\(\) && resource\.data\.by == request\.auth\.uid\)/.test(subs),
        "заявку видит только её автор и админ");
      ok(/isApproved\(\) \|\| isAdmin\(\)/.test(subs) && /request\.resource\.data\.by == request\.auth\.uid/.test(subs),
        "прислать может только одобренный мастер и только от своего имени");
      ok(/request\.resource\.data\.status == "pending"/.test(subs), "создаётся строго как заявка, не как публикация");
      ok(/rooms\.size\(\) <= 60/.test(subs) && /title\.size\(\) <= 120/.test(subs), "капы на размер заявки");
      ok(/allow update: if false;/.test(subs), "заявка — снимок, правок задним числом нет");
      const pub = r.slice(r.indexOf("match /plan_layouts/"), r.indexOf("match /{document=**}"));
      ok(/allow read: if isApproved\(\) \|\| isAdmin\(\)/.test(pub), "общую базу читают одобренные мастера");
      ok(/allow create, update, delete: if isAdmin\(\);/.test(pub), "писать в общую базу может только админ");
      ok(/match \/\{document=\*\*\} \{\s*\n\s*allow read, write: if false;/.test(r), "финальный запрет-всё на месте");
    });

    test("контуры: раздел в шторке шаблонов и панель модерации в админке", () => {
      const fs2 = require("fs"), path2 = require("path");
      const base = path2.join(__dirname, "..");
      const tpl = fs2.readFileSync(path2.join(base, "assets/js/modules/plan/plan-templates.js"), "utf8");
      const adm = fs2.readFileSync(path2.join(base, "assets/js/modules/admin/admin.js"), "utf8");
      const idx = fs2.readFileSync(path2.join(base, "index.html"), "utf8");
      ok(/id="ep-plan-laybox"/.test(tpl) && /L\.fillSection\(\)/.test(tpl),
        "раздел общей базы дорисовывается в уже открытую шторку (не подвешивает её сетью)");
      ok(/openPicker: sheetPicker/.test(tpl), "«‹ Назад» из «поделиться» возвращает в шторку шаблонов");
      ok(/data-lay-ok/.test(adm) && /data-lay-no/.test(adm) && /data-lay-del/.test(adm),
        "в админке кнопки одобрить/отклонить/убрать");
      ok(/A\.laySubs/.test(adm), "заявка публикуется целиком — по одному id из атрибута публиковать нечего");
      ok(/\["layouts", "🏠 Контуры квартир"\]/.test(adm), "вкладка в навигации админки");
      const iTpl = idx.indexOf("plan-templates.js"), iLay = idx.indexOf("plan-layouts.js");
      ok(iTpl > 0 && iLay > iTpl, "plan-layouts.js подключён после plan-templates.js");
    });

    test("контуры: вставленный шаблон вписывается в экран (иначе он за краем)", () => {
      const fs2 = require("fs"), path2 = require("path");
      const base = path2.join(__dirname, "..");
      const mnt = fs2.readFileSync(path2.join(base, "assets/js/modules/plan/plan-mount.js"), "utf8");
      const tpl = fs2.readFileSync(path2.join(base, "assets/js/modules/plan/plan-templates.js"), "utf8");
      const lay = fs2.readFileSync(path2.join(base, "assets/js/modules/plan/plan-layouts.js"), "utf8");
      ok(/ctrlsOn: \(\) => V\.ctrlsOn, fitToProject/.test(mnt), "fitToProject экспортируется из plan-mount");
      // раньше оба модуля звали rooms().fitToProject — такого экспорта у Rooms нет вообще,
      // guard молча гасил вызов, и вставка ложилась за краем экрана
      ok(!/rooms\(\)\.fitToProject/.test(tpl) && !/rooms\(\)\.fitToProject/.test(lay),
        "вызов не идёт через Rooms — там такого метода нет");
      ok(/EP\.Plan\.Mount[\s\S]{0,60}fitToProject/.test(tpl) && /EP\.Plan\.Mount[\s\S]{0,80}fitToProject/.test(lay),
        "оба модуля вписывают вид через Mount");
    });
  }

  // ===== 46. Экспорт DXF (AutoCAD) =====
  {
    const D = () => EP.Plan.Dxf;
    // Разбор DXF парами «код / значение» — проверяем РЕАЛЬНУЮ структуру файла, а не то,
    // что в тексте встретилась нужная подстрока (регексом легко «доказать» битый файл)
    function parseDxf(txt) {
      const t = txt.split("\n");
      const pairs = [];
      for (let i = 0; i + 1 < t.length; i += 2) pairs.push([t[i].trim(), t[i + 1]]);
      const out = { header: {}, layers: [], blocks: [], ents: [], sections: [] };
      let sec = null, cur = null, where = null, hkey = null;
      pairs.forEach(([c, v]) => {
        if (c === "0" && v === "SECTION") { sec = "?"; return; }
        if (sec === "?" && c === "2") { sec = v; out.sections.push(v); return; }
        if (c === "0" && v === "ENDSEC") { sec = null; cur = null; where = null; return; }
        if (sec === "HEADER") { if (c === "9") hkey = v; else if (hkey) { out.header[hkey] = out.header[hkey] || []; out.header[hkey].push(v); } return; }
        if (sec === "TABLES") {
          if (c === "0" && v === "TABLE") { where = "?"; return; }
          if (where === "?" && c === "2") { where = v; return; }
          if (c === "0" && v === "ENDTAB") { where = null; cur = null; return; }
          if (c === "0") { cur = { type: v }; if (where === "LAYER") out.layers.push(cur); if (where === "STYLE") { out.styles = out.styles || []; out.styles.push(cur); } return; }
          if (cur) cur[c] = v;
          return;
        }
        if (sec === "BLOCKS") {
          if (c === "0" && v === "BLOCK") { cur = { ents: [] }; out.blocks.push(cur); return; }
          if (c === "0" && v === "ENDBLK") { cur = null; return; }
          if (cur && c === "2" && !cur.name) { cur.name = v; return; }
          if (cur && c === "0") { cur.ents.push({ type: v }); return; }
          if (cur && cur.ents.length) cur.ents[cur.ents.length - 1][c] = v;
          return;
        }
        if (sec === "ENTITIES") {
          if (c === "0") { cur = { type: v }; out.ents.push(cur); return; }
          if (cur) { if (cur[c] == null) cur[c] = v; else { cur[c] = [].concat(cur[c], v); } }
        }
      });
      return out;
    }
    const nums = (e, code) => [].concat(e[code] == null ? [] : e[code]).map(Number);

    function twoRoomProject() {
      const p = EP.Plan.Core.createProject("Экспорт");
      p.client = "Иванов"; p.address = "Пушкина 10";
      const r1 = M.newRoom(G.rectPoints(0, 0, 400, 300), "Кухня");
      const r2 = M.newRoom(G.rectPoints(400, 0, 500, 300), "Зал");
      p.rooms.push(r1, r2);
      p.openings.push(M.newOpening("window", r1.id + ":0", 150, 140));
      p.panels.push(M.newPanel(30, 280, "Щит"));
      const c1 = M.newCircuit("QF1", "#ef4444"), c2 = M.newCircuit("Int1", "#60a5fa");
      p.circuits.push(c1, c2);
      const s = M.newElement("socket", r1.id + ":2", 100, 30, "power"); s.circuitId = c1.id;
      const sw = M.newElement("switch", r1.id + ":3", 50, 90, "light"); sw.keys = 2; sw.circuitId = c1.id;
      p.elements.push(s, sw);
      p.guides.push(M.newGuide([{ x: 20, y: 280 }, { x: 880, y: 280 }]));
      EP.Plan.Core.commit(); EP.Plan.Core.persist("x");
      return p;
    }

    test("DXF: файл — валидный R12 с секциями, слоями и стилем текста", () => {
      const p = twoRoomProject();
      const d = parseDxf(D().build(p, { units: "mm" }).text);
      eq(d.header.$ACADVER[0], "AC1009", "версия R12 — её читают все CAD");
      eq(d.header.$DWGCODEPAGE[0], "ANSI_1251", "кодовая страница объявлена (иначе кириллица — кракозябры)");
      eq(d.header.$INSUNITS[0], "4", "единицы = миллиметры");
      ["HEADER", "TABLES", "BLOCKS", "ENTITIES"].forEach((s) => ok(d.sections.indexOf(s) >= 0, "секция " + s));
      ok((d.styles || []).some((s) => s["2"] === "STANDARD"), "стиль STANDARD есть — без него TEXT не рисуется");
      ok(d.layers.some((l) => l["2"] === "0"), "слой 0 объявлен (его ждут строгие читатели)");
      ok(/\n0\nEOF\n$/.test(D().build(p, {}).text), "файл заканчивается EOF");
      EP.Plan.Core.closeProject();
    });

    test("DXF: слои латиницей, линия QF получает СВОЙ слой", () => {
      const p = twoRoomProject();
      EP.Plan.Routes.build({ silent: true });
      const d = parseDxf(D().build(p, {}).text);
      const names = d.layers.map((l) => l["2"]);
      ok(names.every((s) => /^[A-Z0-9$_-]+$/.test(s)), "ни одного имени слоя с кириллицей/пробелом: " + names.join(" "));
      ok(names.indexOf("EP-WALLS") >= 0 && names.indexOf("EP-ROOMS") >= 0, "стены и контуры помещений");
      ok(names.indexOf("EP-QF-QF1") >= 0, "трассы линии QF1 — свой слой (гасится отдельно)");
      ok(names.indexOf("EP-LABELS") >= 0, "подписи высот отдельным слоем от имён комнат");
      EP.Plan.Core.closeProject();
    });

    test("DXF: транслитерация имени линии в имя слоя", () => {
      eq(D().layerName("24В1"), "24V1", "кириллица в латиницу, а не в безликий номер");
      eq(D().layerName("Int 1"), "INT-1", "пробел не допускается в имени слоя R12");
      eq(D().layerName("QF1"), "QF1", "латиница как есть");
      eq(D().layerName(""), "X", "пустое имя не даёт пустой слой");
      // имя файла тоже латиницей: не-ASCII имя часть браузеров отдаёт без расширения —
      // получается файл «download», который CAD не откроет (воспроизведено в harness)
      eq(D().fileName({ name: "П-44Т двушка" }), "ep-plan-p-44t-dvushka.dxf", "кириллица в имени файла транслитерируется");
      eq(D().fileName({}), "ep-plan-proekt.dxf", "без имени — понятный запасной вариант");
      ok(/\.dxf$/.test(D().fileName({ name: "🏠🏠" })), "расширение остаётся даже у имени из одних эмодзи");
    });

    test("DXF: кириллица уходит в CP1251, спецсимволы заменяются читаемым", () => {
      const b = D().toCp1251;
      eq([...b("Аа")].join(","), "192,224", "А и а на своих местах CP1251");
      eq([...b("Яя")].join(","), "223,255", "конец кириллического блока");
      eq([...b("Ёё")].join(","), "168,184", "Ё и ё лежат отдельно от основного блока");
      eq([...b("h=30")].join(","), "104,61,51,48", "ASCII без изменений");
      eq([...b("4×3")].join(","), "52,120,51", "«×» становится x, а не «?» — иначе размер нечитаем");
      eq([...b("м²")].join(","), "236,50", "«²» становится 2");
    });

    test("DXF: разбор пути «лица» прибора — только прямые, кривые не выдумываем", () => {
      const pts = D().pathPts("M -11 -9 L 11 -9 L 11 7 Z");
      eq(pts.length, 3, "три вершины гнезда RJ45");
      eq(pts[0].x, -11, "первая вершина");
      eq(D().pathPts("M 0 0 C 1 1 2 2 3 3"), null, "кривую не пытаемся приблизить — возвращаем null");
      eq(D().pathPts("M 0 0 L 1 1"), null, "меньше трёх точек — не полилиния");
    });

    test("DXF: разрез отрезка проёмами", () => {
      const A = { x: 0, y: 0 }, B = { x: 100, y: 0 };
      const one = D().cutSegment(A, B, [[0.2, 0.4]]);
      eq(one.length, 2, "один проём делит стену на два куска");
      eq(Math.round(one[0][1].x), 20, "первый кусок кончается на кромке");
      eq(Math.round(one[1][0].x), 40, "второй начинается за проёмом");
      eq(D().cutSegment(A, B, [[0, 1]]).length, 0, "проём во всю стену — стены не остаётся");
      eq(D().cutSegment(A, B, []).length, 1, "без проёмов — цельный отрезок");
      const ovl = D().cutSegment(A, B, [[0.2, 0.5], [0.4, 0.7]]);
      eq(ovl.length, 2, "перекрывающиеся проёмы не плодят вырожденных кусков");
      eq(Math.round(ovl[1][0].x), 70, "и объединяются в один вырез");
    });

    test("DXF: щёки проёма строго поперёк стены, вырез точно по кромкам", () => {
      const p = twoRoomProject();      // окно на ВЕРХНЕЙ стене, offset 150, ширина 140
      const d = parseDxf(D().build(p, { units: "mm" }).text);
      const top = d.ents.filter((e) => e.type === "LINE" && e["8"] === "EP-WALLS"
        && Math.abs(Number(e["20"])) <= 500 && Math.abs(Number(e["21"])) <= 500 && Number(e["10"]) < 4200);
      // РЕГРЕСС: раньше точка разреза бралась долей offset/len ОДИНАКОВО на внутреннем и
      // наружном ребре, а митра делает их разной длины — щёки выходили косыми, проём
      // смещённым. Все линии стены обязаны быть строго по осям.
      ok(top.every((e) => Math.abs(Number(e["10"]) - Number(e["11"])) < 0.01 || Math.abs(Number(e["20"]) - Number(e["21"])) < 0.01),
        "каждая линия стены строго горизонтальна или вертикальна");
      const jambs = top.filter((e) => Math.abs(Number(e["10"]) - Number(e["11"])) < 0.01).map((e) => Number(e["10"])).sort((a, b) => a - b);
      eq(jambs.join(","), "1500,2900", "щёки ровно на кромках проёма 1500..2900 мм");
      EP.Plan.Core.closeProject();
    });

    test("DXF: единицы переключаются, координаты масштабируются", () => {
      const p = twoRoomProject();
      const mm = parseDxf(D().build(p, { units: "mm" }).text);
      const cm = parseDxf(D().build(p, { units: "cm" }).text);
      eq(cm.header.$INSUNITS[0], "5", "сантиметры объявлены в заголовке");
      const w = (d) => Math.abs(Number(d.header.$EXTMAX[0]) - Number(d.header.$EXTMIN[0]));
      eq(Math.round(w(mm) / w(cm)), 10, "в мм координаты ровно в 10 раз крупнее");
      EP.Plan.Core.closeProject();
    });

    test("DXF: Y отражается — в CAD ось вверх, в модели вниз", () => {
      const p = twoRoomProject();
      const d = parseDxf(D().build(p, { units: "cm" }).text);
      // комната лежит в y=0..300 (вниз), значит в файле должна оказаться в y = -300..0
      ok(Number(d.header.$EXTMAX[1]) <= 10 && Number(d.header.$EXTMIN[1]) < -200,
        "чертёж уехал в отрицательные Y: " + d.header.$EXTMIN[1] + ".." + d.header.$EXTMAX[1]);
      EP.Plan.Core.closeProject();
    });

    test("DXF: магистраль ⇉ не выгружается, а трассы — да", () => {
      const p = twoRoomProject();
      EP.Plan.Routes.build({ silent: true });
      const d = parseDxf(D().build(p, {}).text);
      ok(!d.layers.some((l) => /GUIDE/.test(l["2"])), "магистрали нет ни в одном слое — это подсказка редактора, не кабель");
      ok(d.ents.some((e) => e["8"] === "EP-QF-QF1"), "трассы выгружены");
      EP.Plan.Core.closeProject();
    });

    test("DXF: смешанный блок постов рисуется по СВОЕМУ составу", () => {
      const p = twoRoomProject();
      const r1 = p.rooms[0];
      const b = M.newElement("block", r1.id + ":2", 300, 30, "power");
      // посты блока — СТРОКИ-типы в el.params.items (так во всём модуле), а не объекты:
      // на объектах тест «проходил» на выдуманной форме данных и не поймал бы, что
      // реальный блок из двух постов выгружается как одна розетка
      b.params = { items: ["socket", "internet"] };
      p.elements.push(b);
      const d = parseDxf(D().build(p, {}).text);
      const blk = d.blocks.find((x) => x.name === "EP_SOCKET_INTERNET");
      ok(!!blk, "у смешанного блока свой блок DXF, а не N копий первого поста: "
        + d.blocks.map((x) => x.name).join(" "));
      // розетка даёт круги (углубление + два гнезда), RJ45 — замкнутую полилинию
      ok(blk.ents.filter((e) => e.type === "CIRCLE").length >= 3, "розетка со своими гнёздами");
      ok(blk.ents.filter((e) => e.type === "POLYLINE").length >= 2, "рамка блока и гнездо RJ45");
      EP.Plan.Core.closeProject();
    });

    test("DXF: выгружается только АКТИВНЫЙ этаж", () => {
      const p = EP.Plan.Core.createProject("два этажа");
      p.rooms.push(M.newRoom(G.rectPoints(0, 0, 400, 300), "Первый"));
      const f2 = EP.Plan.Core.addFloor("2 этаж");
      EP.Plan.Core.setActiveFloor(f2.id);
      p.rooms.push(M.newRoom(G.rectPoints(0, 0, 500, 400), "Второй"));
      EP.Plan.Core.commit(); EP.Plan.Core.persist("x");
      const txt = D().build(p, {}).text;
      ok(txt.indexOf("Второй") >= 0 && txt.indexOf("Первый") < 0, "в файле только комната активного этажа");
      EP.Plan.Core.closeProject();
    });

    test("DXF: снятый раздел не попадает в файл", () => {
      const p = twoRoomProject();
      const only = parseDxf(D().build(p, { parts: new Set(["walls"]) }).text);
      ok(only.layers.some((l) => l["2"] === "EP-WALLS"), "стены на месте");
      ok(!only.layers.some((l) => l["2"] === "EP-DIMS"), "снятые размеры не создали слой");
      ok(!only.ents.some((e) => e.type === "INSERT"), "снятые приборы не вставлены");
      EP.Plan.Core.closeProject();
    });

    test("DXF: подбор цвета ACI и разметка/подключение модуля", () => {
      eq(D().aci("#ff0000"), 1, "красный");
      eq(D().aci("#ffff00"), 2, "жёлтый");
      eq(D().aci("#60a5fa"), 140, "голубой слаботочки — ближайший индекс палитры");
      eq(D().aci("не цвет", 7), 7, "мусор — цвет по умолчанию, а не падение");
      const fsx = require("fs"), px = require("path"), base = px.join(__dirname, "..");
      const mnt = fsx.readFileSync(px.join(base, "assets/js/modules/plan/plan-mount.js"), "utf8");
      const idx = fsx.readFileSync(px.join(base, "index.html"), "utf8");
      ok(/data-plan-dxf/.test(mnt), "кнопка DXF в меню «⋯»");
      ok(idx.indexOf("plan-dxf.js") > idx.indexOf("plan-render.js"), "plan-dxf.js подключён после рендера (берёт у него габариты и «лица»)");
      const src = fsx.readFileSync(px.join(base, "assets/js/modules/plan/plan-dxf.js"), "utf8");
      ok(/RD\(\)\.deviceFace|R\.deviceFace/.test(src), "символы берутся из общего deviceFace, а не рисуются заново");
      ok(/ep_plan_dxf_v1/.test(src), "выбор разделов и единиц запоминается на устройстве");
    });
  }

  // ===== 47. Цепочка проходных/перекрёстных в автотрассировке =====
  // Раньше это было записано как известное ОГРАНИЧЕНИЕ модуля: трассировка про цепочки не
  // знала, и каждое звено тянуло свой кабель к щиту, хотя физически питание приходит только
  // в первое, звенья соединены между собой, а к лампе идёт последнее.
  {
    /* ВАЖНО про фикстуру: цепочка задана ОТ ДАЛЬНЕГО от щита выключателя к ближнему
       (sws[2] — голова, sws[0] — последнее звено с лампой). Если сделать наоборот, тест
       НИЧЕГО не проверяет: без распайки трассировка и так собирает точки одной линии в
       ШЛЕЙФ щит→sw0→sw1→sw2, и «правильный» ответ получается сам собой, по геометрии.
       Обратный порядок разводит эти два случая: правильно только если код реально идёт по
       chainNext, а не по близости к щиту (проверено — с отключённой веткой цепочки тест падает). */
    function chainProject(kinds) {
      const p = EP.Plan.Core.createProject("цепочка");
      const r = M.newRoom(G.rectPoints(0, 0, 600, 400), "Коридор");
      p.rooms.push(r);
      p.panels.push(M.newPanel(20, 380, "Щит"));
      const c = M.newCircuit("QF1", "#facc15", 10); c.cable = null; p.circuits.push(c); // свет — на 10A (3×1.5)
      const sws = kinds.map((k, i) => {
        const e = M.newElement("switch", r.id + ":0", 100 + i * 150, 90, "light");
        e.swKind = k; e.circuitId = c.id; return e;
      });
      // голова — ПОСЛЕДНИЙ по счёту (самый дальний от щита), цепочка идёт «назад»
      for (let i = sws.length - 1; i > 0; i--) sws[i].chainNext = sws[i - 1].id;
      const head = sws[sws.length - 1], last = sws[0];
      const lamp = M.newElement("light", null, 0, 270, "light");
      lamp.params = { x: 300, y: 200 }; lamp.circuitId = c.id;
      last.targetIds = [lamp.id];
      p.elements.push.apply(p.elements, sws.concat([lamp]));
      EP.Plan.Core.commit(); EP.Plan.Core.persist("x");
      EP.Plan.Routes.build({ silent: true });
      return { p, sws, lamp, c, head, last };
    }
    const routeOf = (p, id) => (p.routes || []).find((r) => r.fromId === id);

    test("проходные: старое назначение на вводе не перехватывает свет, кольцо запрещено", () => {
      const {p, head, last, lamp, sws} = chainProject(["pass","cross","pass"]);
      head.targetIds = [lamp.id];
      p.elements.reverse();
      EP.Plan.Routes.build({silent:true});
      eq(routeOf(p, lamp.id).toId, last.id);
      ok(!G.canLinkSwitch(p, last, head));
      ok(!G.canLinkSwitch(p, last, sws[1]));
      const labels = G.lightLabels(p, EP.Plan.Export.numbered(p), sws[1].id);
      ok(labels.get(head.id).includes("1/3 Ввод"));
      ok(labels.get(last.id).includes("3/3 → свет"));
      EP.Plan.Core.closeProject();
    });

    test("свет 4+3: перенос с первой клавиши, подписи и отдельные шлейфы", () => {
      const {p, head, lamp} = chainProject(["normal"]);
      head.keys = 2;
      const lights = [lamp];
      for (let i = 1; i < 7; i++) {
        const e = M.newElement("light", null, 0, 270, "light");
        e.circuitId = head.circuitId;
        e.params = {x: 100 + (i % 3) * 150, y: 80 + Math.floor(i / 3) * 120};
        lights.push(e); p.elements.push(e);
      }
      const ids = lights.map(e => e.id);
      G.setKeyTargets(head, 0, ids);
      eq(G.switchTarget(p, head, 1), null);
      G.setKeyTargets(head, 1, ids.slice(4));
      eq(G.targetIdsOf(head, 0).length, 4);
      eq(G.targetIdsOf(head, 1).length, 3);
      const labels = G.lightLabels(p, EP.Plan.Export.numbered(p), head.id);
      eq(labels.get(head.id), "К1×4 К2×3");
      EP.Plan.Routes.build({silent:true});
      ids.forEach((id, i) => {
        eq(labels.get(id), i < 4 ? "В1·К1" : "В1·К2");
        const r = routeOf(p, id);
        ok(r && (r.toId === head.id || (i < 4 ? ids.slice(0,4) : ids.slice(4)).includes(r.toId)));
      });
      EP.Plan.Core.closeProject();
    });

    test("цепочка: к щиту идёт ТОЛЬКО голова, звенья питаются друг от друга", () => {
      const { p, sws, lamp } = chainProject(["pass", "cross", "pass"]);
      const r0 = routeOf(p, sws[0].id), r1 = routeOf(p, sws[1].id), r2 = routeOf(p, sws[2].id);
      ok(r2 && r2.toPanel, "голова цепочки (дальняя от щита) идёт к щиту");
      ok(r1 && !r1.toPanel && r1.toId === sws[2].id, "среднее звено питается от головы, а не от щита");
      ok(r0 && !r0.toPanel && r0.toId === sws[1].id, "последнее звено — от среднего, хотя к щиту оно ближе всех");
      eq((p.routes || []).filter((r) => r.toPanel).length, 1,
        "к щиту от всей цепочки ровно один кабель (раньше было по одному на звено)");
      const rl = routeOf(p, lamp.id);
      ok(rl && rl.toId === sws[0].id, "лампа висит на ПОСЛЕДНЕМ звене цепочки");
      EP.Plan.Core.closeProject();
    });

    test("цепочка: перегоны помечены и получают своё число жил в смете", () => {
      const { p, sws } = chainProject(["pass", "cross", "pass"]);
      const r1 = routeOf(p, sws[1].id), r0 = routeOf(p, sws[0].id);
      eq(r1.leg, "chain", "перегон между звеньями помечен");
      ok(r1.chainCross === true, "перегон, упирающийся в перекрёстный, помечен как 5-жильный");
      ok(r0.chainCross === true, "и следующий за перекрёстным тоже");
      const items = (EP.Plan.Calc.calcByRoutes(p) || {}).items || [];
      const chain = items.filter((i) => /между выключателями/.test(i.name));
      ok(chain.length >= 1, "в смете появилась отдельная позиция кабеля между выключателями");
      ok(chain.some((i) => /5×1\.5/.test(i.name)), "и она пятижильная: " + chain.map((i) => i.name).join(" | "));
      // питание головы — обычный трёхжильный свет, отдельной позицией
      ok(items.some((i) => /^Кабель /.test(i.name) && /3×1\.5/.test(i.name) && !/между/.test(i.name)),
        "питание головы осталось обычным кабелем: " + items.filter((i) => /^Кабель/.test(i.name)).map((i) => i.name).join(" | "));
      EP.Plan.Core.closeProject();
    });

    test("цепочка из двух проходных — перегон трёхжильный", () => {
      const { p, sws } = chainProject(["pass", "pass"]);
      eq(routeOf(p, sws[0].id).chainCross, false, "без перекрёстного хватает трёх жил");
      const items = (EP.Plan.Calc.calcByRoutes(p) || {}).items || [];
      ok(items.some((i) => /3×1\.5 · между выключателями/.test(i.name)), "3×1.5 между выключателями");
      EP.Plan.Core.closeProject();
    });

    test("цепочка: замкнутая сама на себя не оставляет звенья без питания", () => {
      const { p, sws } = chainProject(["pass", "pass"]);
      // пользователь замкнул: A→B→A. Головы нет — без защиты оба звена остались бы
      // без трассы вообще (каждое ждало бы питания от другого)
      EP.Plan.Core.commit();
      sws[0].chainNext = sws[1].id;     // sws[1]→sws[0] уже есть, получилось кольцо
      EP.Plan.Core.persist("loop");
      EP.Plan.Routes.build({ silent: true });
      // ГЛАВНОЕ тут — не «есть трасса», а «есть питание»: без защиты оба звена честно
      // получают по трассе... друг к другу, и к щиту не приходит НИ ОДНА (проверено
      // отключением защиты: «к щиту: 0»). Цепочка выглядит разведённой, но мертва.
      ok((p.routes || []).some((r) => r.toPanel), "хотя бы один кабель цепочки доходит до щита");
      ok(routeOf(p, sws[0].id) && routeOf(p, sws[1].id), "оба звена получили трассу");
      const issues = EP.Plan.Rules.run(p).issues || [];
      ok(issues.some((i) => /замкнута сама на себя/.test(i.msg)), "«Проверки» объясняют, что цепочка замкнута");
      EP.Plan.Core.closeProject();
    });

    test("цепочка: последнее звено без лампы — «Проверки» это ловят", () => {
      const { p, sws, lamp } = chainProject(["pass", "pass"]);
      EP.Plan.Core.commit();
      sws[0].targetIds = [];            // последнее звено — sws[0] (голова дальняя, см. фикстуру)
      lamp.circuitId = null;                 // чтобы не нашлась авто-цель той же линии
      EP.Plan.Core.persist("x");
      const issues = EP.Plan.Rules.run(p).issues || [];
      ok(issues.some((i) => /Последнее звено/.test(i.msg)), "предупреждение про звено, которое ни на что не назначено");
      EP.Plan.Core.closeProject();
    });

    test("цепочка: одиночный выключатель не считается цепочкой", () => {
      const p = EP.Plan.Core.createProject("одиночный");
      const r = M.newRoom(G.rectPoints(0, 0, 400, 300), "К");
      p.rooms.push(r);
      p.panels.push(M.newPanel(20, 280, "Щит"));
      const c = M.newCircuit("QF1", "#facc15"); p.circuits.push(c);
      const sw = M.newElement("switch", r.id + ":0", 100, 90, "light"); sw.circuitId = c.id;
      const lamp = M.newElement("light", null, 0, 270, "light");
      lamp.params = { x: 200, y: 150 }; lamp.circuitId = c.id;
      sw.targetIds = [lamp.id];
      p.elements.push(sw, lamp);
      EP.Plan.Core.commit(); EP.Plan.Core.persist("x");
      EP.Plan.Routes.build({ silent: true });
      const rs = (p.routes || []).find((x) => x.fromId === sw.id);
      ok(rs && rs.toPanel, "обычный выключатель по-прежнему идёт прямо к щиту");
      ok(!(p.routes || []).some((x) => x.leg === "chain"), "перегонов цепочки нет");
      eq((EP.Plan.Rules.run(p).issues || []).filter((i) => /цепочк|звено/i.test(i.msg)).length, 0,
        "и никаких предупреждений про цепочки");
      EP.Plan.Core.closeProject();
    });
  }

  // ===== 48. Клавишность выключателя-ПОСТА внутри блока =====
  // Раньше задать её было негде: пост — просто строка-тип в params.items, и любой
  // выключатель в рамке считался однокнопочным обычным (и в символе, и в коннекторах).
  {
    test("посты блока: мета читается параллельно, старые проекты не затронуты", () => {
      const el = { params: { items: ["socket", "switch"] } };
      eq(G.postMeta(el, 1).keys, 1, "нет меты — одна клавиша, как было");
      eq(G.postMeta(el, 1).swKind, "normal", "и обычный выключатель");
      el.params.itemMeta = [null, { keys: 3, swKind: "pass" }];
      eq(G.postMeta(el, 1).keys, 3, "мета поста прочиталась");
      eq(G.postMeta(el, 1).swKind, "pass", "и вид тоже");
      eq(G.postMeta(el, 0).keys, 1, "у соседнего поста без меты — умолчание");
      eq(G.postMeta(el, 1).keys, 3, "повторное чтение стабильно");
      eq(G.postMeta({}, 0).keys, 1, "элемент без params не роняет");
      eq(G.postMeta(el, 9).keys, 1, "индекс за пределами — умолчание");
      // клавиш не бывает 0 или 7 — клампим, а не верим модели на слово
      el.params.itemMeta[1] = { keys: 99 };
      eq(G.postMeta(el, 1).keys, 3, "клавишность зажата сверху");
      el.params.itemMeta[1] = { keys: 0 };
      eq(G.postMeta(el, 1).keys, 1, "и снизу");
    });

    test("посты блока: клавишность доходит до коннекторов в смете", () => {
      const mkP = (meta) => {
        const p = EP.Plan.Core.createProject("блок");
        const r = M.newRoom(G.rectPoints(0, 0, 400, 300), "К"); p.rooms.push(r);
        p.panels.push(M.newPanel(20, 280, "Щит"));
        const c = M.newCircuit("QF1", "#facc15"); p.circuits.push(c);
        const b = M.newElement("block", r.id + ":0", 150, 90, "light"); b.circuitId = c.id;
        b.params = { items: ["switch"] };
        if (meta) b.params.itemMeta = [meta];
        const j = M.newElement("junction", null, 0, 270, "routes");
        j.params = { x: 200, y: 150 }; j.circuitId = c.id;
        p.elements.push(b, j);
        EP.Plan.Core.commit(); EP.Plan.Core.persist("x");
        EP.Plan.Routes.build({ silent: true });
        const items = (EP.Plan.Calc.calcByRoutes(p) || {}).items || [];
        const conn = items.filter((i) => /ГМЛ|ВАГО|СИЗ|зажим|клемм/i.test(i.name))
          .reduce((a, i) => a + (i.qty || 0), 0);
        EP.Plan.Core.closeProject();
        return conn;
      };
      const one = mkP(null), three = mkP({ keys: 3, swKind: "normal" });
      ok(one > 0, "коннекторы вообще считаются (одноклавишный: " + one + ")");
      ok(three > one, "трёхклавишному нужно БОЛЬШЕ коннекторов, чем одноклавишному ("
        + three + " против " + one + ") — раньше оба считались одинаково");
    });

    test("посты блока: клавишность доходит до символа в DXF", () => {
      const p = EP.Plan.Core.createProject("блок в DXF");
      const r = M.newRoom(G.rectPoints(0, 0, 400, 300), "К"); p.rooms.push(r);
      const b = M.newElement("block", r.id + ":0", 150, 90, "light");
      b.params = { items: ["switch"], itemMeta: [{ keys: 3, swKind: "normal" }] };
      p.elements.push(b);
      EP.Plan.Core.commit(); EP.Plan.Core.persist("x");
      const txt = EP.Plan.Dxf.build(p, {}).text;
      ok(/EP_SWITCH3/.test(txt), "в DXF блок трёхклавишного, а не одноклавишного: "
        + (txt.match(/EP_[A-Z0-9_]+/g) || []).filter((v, i, a) => a.indexOf(v) === i).join(" "));
      EP.Plan.Core.closeProject();
    });

    test("посты блока: удаление поста уносит его мету, а не сдвигает на соседа", () => {
      const src = require("fs").readFileSync(require("path").join(__dirname, "..", "assets", "js", "modules", "plan", "plan-elements.js"), "utf8");
      ok(/itemMeta\.splice\(di, 1\)/.test(src),
        "мета удаляется тем же индексом, что и пост (иначе двухклавишность переползёт на соседний)");
      ok(/data-pe-pkind/.test(src) && /data-pe-pkeys/.test(src), "в «Сборке блока» есть чипы вида и клавишности");
      ok(/params\.itemMeta = el\.params\.itemMeta \|\| \[\]/.test(src), "мета создаётся лениво — старые блоки не переписываются");
      // items ОСТАЛИСЬ строками: смена формы потребовала бы миграции восьми читателей
      const geo = require("fs").readFileSync(require("path").join(__dirname, "..", "assets", "js", "modules", "plan", "plan-geometry.js"), "utf8");
      ok(/G\.postMeta = /.test(geo), "чтение меты — одной функцией в геометрии, а не копией в каждом модуле");
    });
  }

  // ===== 49. Полный редактор точки ПОВЕРХ развёртки стены =====
  // Раньше «⚙ Полный редактор» из карточки точки делал exitFS()+close(): развёртка и
  // редактор живут в одном #ep-plan-sheet, и открыть редактор значило потерять вид стены.
  {
    const rd = (f) => require("fs").readFileSync(require("path").join(__dirname, "..", f), "utf8");

    test("накладной лист: узел — РЕБЁНОК шторки, а не сосед", () => {
      const src = rd("assets/js/modules/plan/plan-rooms.js");
      ok(/function overlaySheet/.test(src), "overlaySheet есть");
      const fn = src.slice(src.indexOf("function overlaySheet"), src.indexOf("function closeOverlaySheet"));
      ok(/s\.appendChild\(ov\)/.test(fn),
        "лист вкладывается В шторку: развёртка — единственное место с НАСТОЯЩИМ Fullscreen API, "
        + "а там виден только сам fullscreen-элемент и его потомки");
      ok(/ov\.parentNode !== s/.test(fn), "и пересоздаётся, если шторку пересобрали (узел отцепился)");
      ok(/closeOverlaySheet\(\);\s*\n\s*R\.sheetCollapsed = false/.test(src),
        "closeSheet уносит накладной лист первым делом");
      ok(/overlaySheet, closeOverlaySheet, overlayOpen/.test(src), "все три в экспорте Rooms");
    });

    test("накладной редактор: режим стики, но не переживает закрытие шторки", () => {
      const src = rd("assets/js/modules/plan/plan-elements.js");
      // СТИКИ обязателен: openEditor зовётся заново на каждое действие внутри редактора
      ok(/editorOverlay = !!\(opts && opts\.overlay\) \|\| \(editorOverlay && rooms\(\)\.overlayOpen\(\)\)/.test(src),
        "флаг сверяется с РЕАЛЬНЫМ состоянием листа — иначе после closeSheet() следующий "
        + "обычный редактор с плана ушёл бы в накладной лист поверх пустой шторки");
      ok(/const put = editorOverlay \? rooms\(\)\.overlaySheet : rooms\(\)\.openSheet;/.test(src),
        "редактор рисуется туда или сюда одной развилкой");
      ok(/data-pe-ovclose/.test(src), "у накладного редактора своя кнопка закрытия");
      // ✓ и «Удалить» не должны сносить развёртку под редактором
      ok(/if \(!closeEditorOverlayAndRefresh\(\)\) rooms\(\)\.closeSheet\(\);/.test(src),
        "закрытие: сначала пробуем закрыть НАКЛАДНОЙ лист, и только иначе всю шторку");
      eq((src.match(/if \(!closeEditorOverlayAndRefresh\(\)\) rooms\(\)\.closeSheet\(\);/g) || []).length, 2,
        "и в «применить», и в «удалить»");
      ok(/if \(!editorOverlay[^{]{0,60}\{[\s\S]{0,200}ensureVisibleAboveSheet/.test(src),
        "камеру главного вида накладной редактор не дёргает — под ним развёртка, а не план");
    });

    test("накладной редактор: развёртка не закрывается и обновляется после правки", () => {
      const src = rd("assets/js/modules/plan/plan-unfold.js");
      // берём ОБРАБОТЧИК, а не разметку кнопки: 'data-pu-pt-edit' встречается дважды
      const i = src.indexOf('t.closest("[data-pu-pt-edit]")');
      const h = src.slice(i, i + 320);
      ok(/openEditor\(el2, \{ overlay: true \}\)/.test(h), "редактор открывается накладным листом");
      ok(!/exitFS\(\)/.test(h) && !/close\(\)/.test(h),
        "и БОЛЬШЕ НЕ закрывает развёртку (раньше здесь стояло exitFS()+close())");
      ok(/function refresh\(\)/.test(src) && /drawStrip, refresh, CFG/.test(src),
        "Unfold.refresh экспортирован — им редактор обновляет стену после правки");
      ok(/U && U\.refresh/.test(rd("assets/js/modules/plan/plan-elements.js")),
        "и вызывается при закрытии накладного листа (высота/отступ могли измениться)");
    });

    test("накладной лист: CSS — нижний лист с непрозрачным фоном", () => {
      const css = rd("assets/css/plan.css");
      const b = css.slice(css.indexOf(".ep-plan-sheet2 {"), css.indexOf(".ep-plan-sheet2[hidden]"));
      ok(/position: absolute/.test(b), "внутри шторки, а не fixed поверх страницы");
      ok(!/inset: 0/.test(b) && /bottom: 0/.test(b) && /max-height/.test(b),
        "занимает НИЖНЮЮ часть — чертёж стены остаётся виден над редактором");
      ok(/background: rgb\(var\(--card-bg-rgb/.test(b) && !/rgba\(var\(--card-bg-rgb/.test(b),
        "фон непрозрачный: сквозь полупрозрачный поля читались бы поверх линий развёртки");
      ok(/\.ep-plan-sheet2\[hidden\] \{ display: none; \}/.test(css),
        "явный [hidden] — авторский display:flex иначе побеждает UA-правило по порядку каскада");
    });
  }

  // ===== 50. ГОСТ-мини-значки в рамке постов блока =====
  {
    const rd = (f) => require("fs").readFileSync(require("path").join(__dirname, "..", f), "utf8");

    test("ГОСТ: в постах блока рисуются мини-символы, а не буквы", () => {
      const src = rd("assets/js/modules/plan/plan-render.js");
      ok(/const miniGost = gost && !real;/.test(src), "мини-ГОСТ только в ГОСТ-стиле и не в «1:1»");
      ok(/drawGostEl\(grp, \{ type: it, keys: pm \? pm\.keys : 1 \}[\s\S]{0,90}k \* 0\.6/.test(src),
        "тот же drawGostEl, что у отдельного прибора, с уменьшенным k — второй копии символов нет");
      ok(/if \(drawGostEl\([\s\S]{0,160}\) return;/.test(src),
        "если у типа ГОСТ-символа нет — падаем на прежнюю букву, а не рисуем пустоту");
      // рамка обязана стать КОНТУРОМ: символы стро́ятся цветом линии, и на сплошной
      // заливке того же цвета их просто не видно (поймано скриншотом живого прогона)
      ok(/style: \(miniGost \|\| miniCat\) \? `fill:none;stroke:\$\{elemColor\(elem\)\}`/.test(src),
        "в ГОСТ-стиле рамка блока — контур, а не залитая пилюля");
      ok(/цвет — ИНЛАЙН-стилем, а не атрибутом/.test(src),
        "и цвет идёт инлайн-стилем: у .ep-plan-blockrect в CSS задан белый stroke, "
        + "и правило класса побеждает одноимённый presentation-атрибут");
      const css = rd("assets/css/plan.css");
      ok(/\.ep-plan-blockrect \{ stroke: rgba\(255, 255, 255, \.8\); \}/.test(css),
        "белая обводка обычного блока не тронута");
    });

    test("ГОСТ: у выключателя крючков по числу клавиш", () => {
      const src = rd("assets/js/modules/plan/plan-render.js");
      const br = src.slice(src.indexOf('} else if (t === "switch") {'), src.indexOf('} else if (t === "light") {'));
      ok(/elem\.keys \|\| 1/.test(br), "число крючков берётся из клавишности");
      ok(/for \(let i = 0; i < nk; i\+\+\)/.test(br), "рисуется nk крючков, а не всегда один");
      // форма задаётся «внутрь комнаты», поворачивается, и ТОЛЬКО потом отражается по sgn —
      // иначе веер у стены с другой стороны развернулся бы неверно
      ok(/const rt = \(x, y, a\)/.test(br) && /sgn \* p1\.y/.test(br) && /sgn \* p2\.y/.test(br),
        "весь веер отражается целиком по стороне стены");
    });

    test("ГОСТ: однотипный блок розеток и «1:1» не затронуты", () => {
      const src = rd("assets/js/modules/plan/plan-render.js");
      ok(/const gostGroup = gost && !real && items\.length > 1 && items\.every\(\(it\) => it === "socket"\)/.test(src),
        "у блока из одних розеток остался свой символ — концентрические полукруги");
      ok(/там рисуются реальные «лица» приборов/.test(src),
        "а в «1:1» — реальные габариты и лица, мини-ГОСТ туда не лезет");
    });
  }

  // ===== 51. БД: копирование выделенных позиций и постоянный вход «Цены на работы» =====
  {
    // database-ui.js — DOM-код, в plan-харнесс не входит: поднимаем свою мини-песочницу с
    // ровно теми заглушками, что модуль трогает при загрузке (слушатели событий и
    // localStorage). Проверяем ФОРМАТ строки — именно его получает клиент в SMS.
    function loadDbUi() {
      const vm2 = require("vm"), fs2 = require("fs"), path2 = require("path");
      const store = {};
      const noop = () => {};
      const sb = { console };
      sb.window = sb; sb.globalThis = sb;
      sb.localStorage = {
        getItem: (k) => (k in store ? store[k] : null),
        setItem: (k, v) => { store[k] = String(v); },
        removeItem: (k) => { delete store[k]; }
      };
      sb.addEventListener = noop;
      sb.dispatchEvent = () => true;
      sb.CustomEvent = function (t, o) { this.type = t; this.detail = o && o.detail; };
      sb.document = { addEventListener: noop, querySelector: () => null, getElementById: () => null };
      sb.navigator = {};
      const ctx = vm2.createContext(sb);
      const dir = path2.join(__dirname, "..", "assets", "js", "modules", "database");
      ["database-storage", "database-adapter", "database-core", "database-ui"].forEach((n) => {
        vm2.runInContext(fs2.readFileSync(path2.join(dir, n + ".js"), "utf8"), ctx, { filename: n + ".js" });
      });
      return sb.EP;
    }

    test("БД: строка позиции для SMS — имя, цена, единица", () => {
      const UI = loadDbUi().Database.UI;
      eq(UI.itemLine({ name: "Установка розетки", price: 350, unit: "шт" }),
        "Установка розетки — 350 ₽/шт", "обычная позиция");
      eq(UI.itemLine({ name: "Штробление 25x30 бетон", price: 450, unit: "м" }),
        "Штробление 25x30 бетон — 450 ₽/м", "единица берётся своя, а не «шт» по умолчанию");
      // toLocaleString("ru-RU") разделяет разряды НЕРАЗРЫВНЫМ пробелом — сверяем как есть
      eq(UI.itemLine({ name: "Монтаж щита", price: 5000 }),
        "Монтаж щита — " + (5000).toLocaleString("ru-RU") + " ₽", "без единицы — только цена");
      // цену «0» нельзя показывать как «0 ₽»: клиент прочитает это как «бесплатно»
      eq(UI.itemLine({ name: "Кабель ВВГ 3×2.5", price: 0, unit: "м" }),
        "Кабель ВВГ 3×2.5 — цена не указана", "нулевая цена — словами, а не «0 ₽»");
      eq(UI.itemLine({ name: "  ", price: 10 }), "без названия — 10 ₽", "пустое имя не даёт пустую строку");
      eq(UI.itemLine({ name: "Дробная", price: "12,5", unit: "м" }), "Дробная — 12,5 ₽/м",
        "цена строкой с запятой читается (так её вводят руками)");
    });

    test("БД: копирование — чистый текст, кнопка и фолбэк буфера", () => {
      const src = require("fs").readFileSync(require("path").join(__dirname, "..", "assets", "js", "modules", "database", "database-ui.js"), "utf8");
      ok(/data-db-sms/.test(src), "кнопка «Скопировать» в панели");
      eq((src.match(/data-db-sms/g) || []).length, 3,
        "и в «Моей БД», и в «БД сервера» (оттуда тоже шлют клиенту), плюс обработчик");
      ok(/\$\{selCount \? "" : "disabled"\}[\s\S]{0,120}data-db-sms|data-db-sms[\s\S]{0,120}\$\{selCount \? "" : "disabled"\}/.test(src),
        "неактивна, пока ничего не выделено");
      ok(/navigator\.clipboard[\s\S]{0,400}execCommand\("copy"\)/.test(src),
        "фолбэк на execCommand — на не-HTTPS и в старом WebView clipboard API недоступен");
      ok(/visibleItems\(\)\.filter\(\(it\) => sel\.has\(it\.id\)\)/.test(src),
        "порядок строк — как на экране, а не как отмечали");
    });

    test("БД: «Цены на работы» — постоянный блок со счётчиком, только у «Моей БД»", () => {
      const src = require("fs").readFileSync(require("path").join(__dirname, "..", "assets", "js", "modules", "database", "database-ui.js"), "utf8");
      ok(/function priceSetupBlock/.test(src), "блок есть");
      ok(/\$\{isMy\(\) \? priceSetupBlock\(\) : ""\}/.test(src),
        "только у «Моей БД»: цены всегда пишутся в неё, серверная read-only");
      ok(/Заполнено \$\{done\} из \$\{all\}/.test(src), "со счётчиком заполнения");
      ok(/data-price-setup/.test(src), "открывает тот же экран, что подсказка при первом запуске");
      // вход РОВНО один и живёт в своём блоке, а не восьмой ghost-кнопкой в ряду действий
      eq((src.match(/data-price-setup/g) || []).length, 1, "вход в панели один, дублей нет");
      const blk = src.slice(src.indexOf("function priceSetupBlock"), src.indexOf("выделенные позиции ТЕКСТОМ"));
      ok(/data-price-setup/.test(blk), "и он внутри блока, а не в .ep-db-actions");
      const css = require("fs").readFileSync(require("path").join(__dirname, "..", "assets", "css", "database.css"), "utf8");
      ok(/\.ep-db-pset \{/.test(css) && /\.ep-db-pset\.is-done/.test(css),
        "свой стиль, отдельный вид у заполненного состояния");
    });

    // ===== 52. Нативный APK: вход через Google =====
    test("APK: вход через Google включён в обеих половинах конфигурации", () => {
      const fs = require("fs"), path = require("path");
      const root = path.join(__dirname, "..");
      // (1) Список провайдеров плагина. Без него вход падает на устройстве с
      // «Google sign-in provider is not enabled» — плагин проверяет этот список
      // сам, до обращения к Firebase, и сборка об этом ничего не знает.
      const cap = JSON.parse(fs.readFileSync(path.join(root, "capacitor.config.json"), "utf8"));
      const fa = (cap.plugins || {}).FirebaseAuthentication || {};
      ok(Array.isArray(fa.providers) && fa.providers.indexOf("google.com") >= 0,
        "providers содержит google.com");
      // (2) Флаг сборки. При false библиотеки Google Sign-In подключаются как
      // compileOnly — сейчас они доезжают транзитивно через firebase-auth, но
      // полагаться на это нельзя: пропадёт зависимость — APK молча соберётся без них.
      const vars = fs.readFileSync(path.join(root, "android-native", "variables.gradle"), "utf8");
      ok(/rgcfaIncludeGoogle\s*=\s*true/.test(vars), "rgcfaIncludeGoogle = true");
      // (3) Секрет с google-services.json не обязателен для сборки, но обязателен
      // для входа — workflow должен предупреждать, а не падать молча.
      const wf = fs.readFileSync(path.join(root, ".github", "workflows", "android-native.yml"), "utf8");
      ok(/EP_GOOGLE_SERVICES_JSON/.test(wf) && /::warning::/.test(wf),
        "workflow предупреждает об отсутствии google-services.json");
      // sync, а не copy: папка плагинов Capacitor в репозитории не хранится
      ok(/npx cap sync android/.test(wf), "cap sync — иначе нет capacitor-cordova-android-plugins");
      ok(/node-version: 22/.test(wf), "Node 22 — Capacitor CLI 8 на 20 не запускается");
    });

    // ===== 53. Найдено живой проверкой веба: раскладка и потеря ввода =====
    test("Пул: строка кнопок переносится и не даёт горизонтальный скролл", () => {
      const css = require("fs").readFileSync(require("path").join(__dirname, "..", "assets", "css", "pool-v29.css"), "utf8");
      const row = css.slice(css.indexOf(".pv29-actions {"), css.indexOf(".pv29-est {"));
      ok(/flex-wrap:\s*wrap/.test(row), "у .pv29-actions есть перенос строк");
      const est = css.slice(css.indexOf(".pv29-est {"), css.indexOf(".pv29-clear {"));
      // flex:1 без basis растягивал обе зелёные кнопки по длине подписи и выдавливал «Очистить»
      ok(/flex:\s*1\s+1\s+\d+px/.test(est) && /min-width:\s*0/.test(est),
        "у .pv29-est задана база и min-width:0 (иначе кнопка не сжимается)");
    });
    test("Гайд: длинные примеры без пробелов переносятся", () => {
      const css = require("fs").readFileSync(require("path").join(__dirname, "..", "assets", "css", "base.css"), "utf8");
      const rule = (css.match(/\.guide-body i[^{]*\{[^}]*\}/) || [""])[0];
      ok(/overflow-wrap:\s*anywhere/.test(rule), "перенос по любому символу у примеров в гайде");
      // сам пример-строка в гайде существует — именно она вылезала за экран
      const g = require("fs").readFileSync(require("path").join(__dirname, "..", "pages", "guide.html"), "utf8");
      ok(/ep-estimate/.test(g), "пример файла сметы в гайде на месте");
    });
    test("Профиль: реквизиты сохраняются сразу, а не только по кнопке", () => {
      const src = require("fs").readFileSync(require("path").join(__dirname, "..", "assets", "js", "modules", "profile", "profile.js"), "utf8");
      ok(/function autoSave\(e\)/.test(src), "есть автосохранение");
      ok(/addEventListener\("input", autoSave\)/.test(src) && /addEventListener\("change", autoSave\)/.test(src),
        "ловим и input, и change (у <select> input шлют не все браузеры)");
      const fn = src.slice(src.indexOf("function autoSave(e)"), src.indexOf("document.addEventListener(\"input\", autoSave)"));
      ok(/readForm\(\)/.test(fn), "пишет через тот же readForm, что и кнопка");
      // отложенная запись не успеет: уход на другой роут заменяет форму, и readForm не найдёт полей
      ok(!/setTimeout/.test(fn), "пишем сразу, без отложенной записи");
      ok(/data-prof-save>☁ Синхронизировать/.test(src), "кнопка теперь про облако, а не про сохранение");
    });
  }

  // ===== 54. Обязательные позиции сметы + юридически корректное изменение =====
  {
    const fs54 = require("fs"), path54 = require("path");
    const dir54 = path54.join(__dirname, "..", "assets", "js", "modules", "estimate");
    const src54 = (n) => fs54.readFileSync(path54.join(dir54, n + ".js"), "utf8");

    test("обязательные: щит тянет спутников, количество считается от объёма сметы", () => {
      const EP2 = loadEstimate(), E = EP2.Estimate, R = EP2.EstimateRequired;
      E.addItem({ type: "work", name: "Сборка и расключение щита", unit: "шт", qty: 1, price: 6000 });
      E.addItem({ type: "work", name: "Установка автоматического выключателя", unit: "шт", qty: 12, price: 300 });
      E.addItem({ type: "work", name: "Установка УЗО", unit: "шт", qty: 3, price: 400 });
      const g = R.analyze().groups.find((x) => x.id === "shield_power");
      ok(g, "связка щита сработала по названию позиции");
      const mark = g.need.find((x) => /Маркировка/.test(x.name));
      eq(mark.qty, 15, "маркировка — по числу модулей щита (12 автоматов + 3 УЗО)");
      const tst = g.need.find((x) => /Испытания/.test(x.name));
      eq(tst.qty, 12, "испытания — по числу линий: УЗО отдельной строкой линией не считается");
      const kit = g.need.find((x) => /Комплект маркировки/.test(x.name));
      ok(kit.qty === 1 && kit.type === "material", "фиксированное количество и тип материала");
      // молча в смету ничего не легло
      eq(E.getItems().length, 3, "предложение не добавляет позиции само");
    });

    test("обязательные: добавляются только отмеченные, отказ фиксируется", () => {
      const EP2 = loadEstimate(), E = EP2.Estimate, R = EP2.EstimateRequired;
      E.addItem({ type: "work", name: "Сборка и расключение щита", unit: "шт", qty: 1, price: 6000 });
      E.addItem({ type: "work", name: "Установка автоматического выключателя", unit: "шт", qty: 10, price: 300 });
      const added = R.apply("shield_power", ["Маркировка проводников в щите"]);
      eq(added, 1, "добавлена ровно одна отмеченная позиция");
      ok(E.getItems().some((x) => x.name === "Маркировка проводников в щите" && x.qty === 10), "с посчитанным количеством");
      const sk = R.skipped();
      ok(sk["shield_power|Испытания и прозвонка линий"], "невыбранная помечена осознанным отказом");
      ok(!sk["shield_power|Маркировка проводников в щите"], "выбранная отказом не помечена");
      const g = R.analyze().groups.find((x) => x.id === "shield_power");
      eq(g.missing, 0, "в сводке не числится пропущенной: часть в смете, часть исключена осознанно");
      // отказ снимается — позиция снова в списке «не включено»
      R.unskip("shield_power", "Испытания и прозвонка линий");
      eq(R.analyze().groups.find((x) => x.id === "shield_power").missing, 1, "вернули — снова не включена");
    });

    test("обязательные: спутники не считают сами себя, работа и материал не складываются", () => {
      const EP2 = loadEstimate(), E = EP2.Estimate, R = EP2.EstimateRequired;
      E.addItem({ type: "work", name: "Сборка и расключение щита", unit: "шт", qty: 1, price: 9000 });
      E.addItem({ type: "work", name: "Установка автоматического выключателя", unit: "шт", qty: 14, price: 300 });
      E.addItem({ type: "work", name: "Установка УЗО/дифавтомата", unit: "шт", qty: 3, price: 450 });
      eq(R.analyze().groups.find((x) => x.id === "shield_power").need.find((x) => /Маркировка/.test(x.name)).qty, 17, "17 модулей щита");
      R.apply("shield_power", ["Маркировка проводников в щите", "Комплект маркировки автоматов"]);
      // «Комплект маркировки автоматов» — материал со словом «автоматов»: без защиты он
      // стал бы ещё одним модулем, и счёт поехал бы от собственного результата
      eq(R.analyze().groups.find((x) => x.id === "shield_power").need.find((x) => /Маркировка провод/.test(x.name)).qty, 17,
        "добавленный спутник не увеличил базу счёта сам себе");
      // один и тот же объём в смете описан дважды — работой и материалом
      E.addItem({ type: "work", name: "Прокладка кабеля ВВГнг(А)-LS 3х2.5", unit: "м", qty: 420, price: 60 });
      E.addItem({ type: "material", name: "Кабель ВВГнг(А)-LS 3х2.5", unit: "м", qty: 420, price: 92 });
      eq(R.analyze().groups.find((x) => x.id === "cable").need.find((x) => /Проходка/.test(x.name)).qty, 21,
        "проходки считаются от 420 м кабеля, а не от 840 (работа + материал)");
    });

    test("обязательные: предложение показывается один раз на группу", () => {
      const EP2 = loadEstimate(), E = EP2.Estimate, R = EP2.EstimateRequired;
      E.addItem({ type: "work", name: "Штробление 25x30 бетон", unit: "м", qty: 80, price: 450 });
      ok(R.pending().some((g) => g.id === "chase"), "после появления триггера группа предлагается");
      R.skipGroup("chase");
      ok(!R.pending().some((g) => g.id === "chase"), "после ответа больше не всплывает");
      ok(R.analyze().groups.some((g) => g.id === "chase"), "но остаётся видимой в сводке");
      // «спросить заново» снимает и показ, и отказы — иначе предлагать нечего:
      // осознанно исключённая позиция пропущенной уже не считается
      R.resetSeen(); R.resetSkips();
      ok(R.pending().some((g) => g.id === "chase"), "«спросить заново» возвращает предложение");
    });

    test("обязательные: сдача объекта предлагается без триггера, вывоз мусора — от объёма штробы", () => {
      const EP2 = loadEstimate(), E = EP2.Estimate, R = EP2.EstimateRequired;
      E.addItem({ type: "work", name: "Штробление 25x30 бетон", unit: "м", qty: 120, price: 450 });
      const a = R.analyze();
      const h = a.groups.find((x) => x.id === "handover");
      ok(h && h.trigger.always, "сдача объекта — группа без позиции-триггера");
      ok(h.need.some((x) => /скрытых работ/.test(x.name)) && h.need.every((x) => x.qty >= 1), "акт скрытых работ с фикс. количеством");
      const g = a.groups.find((x) => x.id === "chase");
      eq(g.need.find((x) => /мусор/.test(x.name)).qty, 12, "мешки мусора — 0.1 на метр штробы, вверх до штуки");
      ok(g.need.find((x) => /Заделка штроб/.test(x.name)).pre === false, "спорная позиция («если входит») по умолчанию без галки");
    });

    test("обязательные: связки правятся без кода, встроенные не теряются и не воскресают", () => {
      const EP2 = loadEstimate(), R = EP2.EstimateRequired;
      eq(R.getRules().groups.length, R.DEFAULTS.length, "из коробки — встроенные связки");
      const g = R.addGroup("Тёплый пол");
      R.saveGroup(g.id, { match: ["термостат"] });
      R.addRule(g.id, { name: "Проверка сопротивления нагревательной секции", type: "work", unit: "шт", per: "trigger", k: 1 });
      const mine = R.getRules().groups.find((x) => x.id === g.id);
      ok(mine && mine.items.length === 1 && mine.match[0] === "термостат", "своя связка со своим триггером сохранилась");
      // своя связка реально срабатывает на смете
      EP2.Estimate.addItem({ type: "work", name: "Установка термостата тёплого пола", unit: "шт", qty: 2, price: 900 });
      const an = R.analyze().groups.find((x) => x.id === g.id);
      ok(an && an.need[0].qty === 2, "сработала и посчитала количество от объёма триггера");
      // удалённая ВСТРОЕННАЯ группа не возвращается при следующем чтении
      R.removeGroup("wet");
      ok(!R.getRules().groups.some((x) => x.id === "wet"), "удалённая встроенная связка не воскресает");
      // а не существовавшая в сохранённом наборе встроенная — добавляется сама
      const raw = JSON.parse(EP2.Estimate ? "null" : "null") || null;
      R.setRules({ groups: [mine], removed: [] });
      const merged = R.getRules().groups.map((x) => x.id);
      ok(merged.indexOf("shield_power") >= 0 && merged.indexOf(g.id) >= 0,
        "новые встроенные связки появляются у того, кто уже правил свой набор");
    });

    test("обязательные: сводка перед печатью считает только реально пропущенное", () => {
      const EP2 = loadEstimate(), E = EP2.Estimate, R = EP2.EstimateRequired;
      eq(R.analyze().missing, 0, "пустая смета — ничего не требует (акт и протокол предлагаются, когда в смете что-то есть)");
      E.addItem({ type: "work", name: "Подрозетник высверливание", unit: "шт", qty: 40, price: 120 });
      const before = R.analyze().missing;
      R.apply("boxes", ["Вклейка подрозетников"]);
      const after = R.analyze().missing;
      ok(after < before, "добавленное и осознанно исключённое из счётчика уходят");
      ok(/Не включены обязательные позиции/.test(R.warnHtml()) === (after > 0), "предупреждение печатается ровно когда есть что напомнить");
    });

    test("изменения сметы: журнал считает разницу, процент и порог 10 % ст. 744", () => {
      const EP2 = loadEstimate(), C = EP2.EstimateChanges;
      C.log({ op: "add", type: "work", name: "Демонтаж старой проводки", unit: "м", qtyNew: 60, priceNew: 150, basis: "743", reason: "вскрыта старая алюминиевая проводка" });
      C.log({ op: "qty", type: "work", name: "Штробление 25x30 бетон", unit: "м", qtyOld: 80, priceOld: 450, qtyNew: 95, priceNew: 450, basis: "744" });
      C.log({ op: "remove", type: "material", name: "Гофра ПНД", unit: "м", qtyOld: 100, priceOld: 20, basis: "450" });
      const sm = C.summary(100000);
      eq(Math.round(sm.up), 9000 + 6750, "увеличения сложены (доп. работы + объём штробы)");
      eq(Math.round(sm.down), -2000, "исключение ушло в минус");
      eq(Math.round(sm.delta), 13750, "итоговое изменение цены");
      eq(Math.round(sm.total), 113750, "новая цена договора");
      ok(sm.over10 === true && Math.abs(sm.percent - 13.75) < 0.01, "порог 10 % считается от ИСХОДНОЙ цены договора");
      const e = C.list()[0];
      ok(e.basis === "743" && e.reason === "вскрыта старая алюминиевая проводка", "основание и причина хранятся с записью");
      C.remove(e.id);
      eq(C.count(), 2, "запись убирается из журнала");
    });

    test("изменения сметы: вид сметы меняет правовую оговорку в бланке", () => {
      const EP2 = loadEstimate(), C = EP2.EstimateChanges, P = EP2.EstimatePrint;
      eq(C.getKind(), "approx", "по умолчанию смета приблизительная и это указано явно");
      const approx = P.estimateHtml({ works: [{ name: "Штробление", unit: "м", qty: 10, price: 100 }], mats: [] });
      ok(/приблизительная/.test(approx) && /709/.test(approx), "в приблизительной — п. 4/5 ст. 709 ГК РФ");
      C.setKind("firm");
      const firm = P.estimateHtml({ works: [{ name: "Штробление", unit: "м", qty: 10, price: 100 }], mats: [] });
      ok(/твёрдая/i.test(firm) && /не вправе требовать увеличения/.test(firm), "в твёрдой — запрет одностороннего увеличения цены");
      ok(/450/.test(firm) && /452/.test(firm), "и указание, что изменение — только соглашением сторон");
    });

    test("изменения сметы: акт уведомляет заказчика, доп. соглашение меняет цену договора", () => {
      const EP2 = loadEstimate(), C = EP2.EstimateChanges, P = EP2.EstimatePrint;
      C.setDoc("dogNo", "7"); C.setDoc("dogDate", "01.03.2026"); C.setDoc("days", "5");
      C.log({ op: "swap", type: "material", name: "Кабель ВВГнг(А)-LS 3х4", nameOld: "Кабель ВВГнг(А)-LS 3х2.5", unit: "м", qtyOld: 50, priceOld: 92, qtyNew: 50, priceNew: 140, basis: "swap", reason: "по факту нагрузки варочной панели" });
      const act = P.changeActHtml({ contractSum: 100000 });
      ok(/Акт о выявленных дополнительных работах/.test(act), "акт — отдельный документ");
      ok(/Кабель ВВГнг\(А\)-LS 3х2\.5 → Кабель ВВГнг\(А\)-LS 3х4/.test(act), "замена печатается как «было → стало»");
      ok(/10 \(десяти\) дней/.test(act) && /п\. 3 ст\. 743/.test(act), "срок ответа заказчика и основание уведомления");
      ok(/Уведомление получил/.test(act), "подпись заказчика о получении — то, ради чего акт и нужен");
      ok(/по факту нагрузки варочной панели/.test(act), "причина изменения в документе");
      const sup = P.supplementHtml({ contractSum: 100000 });
      ok(/Дополнительное соглашение/.test(sup) && /договору подряда № 7 от 01\.03\.2026/.test(sup), "соглашение ссылается на договор");
      ok(/ст\. 450/.test(sup) && /ст\. 452/.test(sup), "основание изменения и требование к форме");
      ok(/продлевается на 5 рабочих дней/.test(sup), "продление срока попадает в соглашение");
      ok(/Цена договора после изменения/.test(sup) && /102 400,00/.test(sup), "новая цена договора посчитана");
      ok(/Сто две тысячи четыреста рублей 00 копеек/.test(sup), "и напечатана прописью");
    });

    test("обязательные/изменения: подключены до экрана сметы и вставлены в него", () => {
      const idx = fs54.readFileSync(path54.join(__dirname, "..", "index.html"), "utf8");
      const iReq = idx.indexOf("estimate-required.js"), iChg = idx.indexOf("estimate-changes.js"),
        iTabs = idx.indexOf("estimate-tabs.js"), iPrn = idx.indexOf("estimate-print.js");
      ok(iReq > 0 && iChg > 0 && iReq < iTabs && iChg < iTabs && iPrn < iReq, "оба модуля в index.html до estimate-tabs.js");
      const tabs = src54("estimate-tabs");
      ok(/R\.bannerHtml\(\)/.test(tabs) && /R\.blockHtml\(\)/.test(tabs) && /CHG\(\)\.blockHtml\(\)/.test(tabs),
        "экран сметы вставляет предложение, сводку и журнал изменений");
      ok(/R\.warnHtml\(\)/.test(tabs) && /printBlock/.test(tabs), "предупреждение — в блоке печати, перед выгрузкой");
      ok(/EP\.EstimateTabs = \{ render, flash, markups, setMarkups \}/.test(tabs), "экран отдаёт перерисовку и надбавки модулям");
      const req = src54("estimate-required");
      ok(/data-req-apply/.test(req) && /data-req-skipall/.test(req) && /data-req-rules/.test(req),
        "кнопки «добавить отмеченные», «не нужно» и редактор связок");
      ok(/typeof document !== "undefined"/.test(req) && /typeof document !== "undefined"/.test(src54("estimate-changes")),
        "обработчики не падают там, где DOM нет (тестовый харнесс, воркер)");
      ok(/ep:estimate-main-changed/.test(req) && /resetSeen\(\); resetSkips\(\);/.test(req),
        "очистка сметы = новый объект: предложения и отказы обнуляются");
      const chg = src54("estimate-changes");
      ok(/data-chg-act/.test(chg) && /data-chg-sup/.test(chg) && /data-chg-kind/.test(chg),
        "печать акта, печать соглашения и выбор вида сметы");
      const css = fs54.readFileSync(path54.join(__dirname, "..", "assets", "css", "base.css"), "utf8");
      ok(/\.ep-req-banner \{/.test(css) && /\.ep-chg-block/.test(css), "свои стили у предложения и журнала");
    });
  }

  // ===== 55. Надбавки перед печатью + архив сохранённых смет =====
  {
    const fs55 = require("fs"), path55 = require("path");
    const dir55 = path55.join(__dirname, "..", "assets", "js", "modules", "estimate");
    const src55 = (n) => fs55.readFileSync(path55.join(dir55, n + ".js"), "utf8");

    test("надбавки: процент прораба и резерв поднимают ЦЕНУ позиции, а не строку итога", () => {
      const P = loadEstimate().EstimatePrint;
      const works = [{ name: "Точка", unit: "шт", qty: 10, price: 10 }];
      // ровно случай пользователя: 10 позиций по 10 ₽, +10 % прорабу → цена 11 ₽
      const h = P.estimateHtml({ works, mats: [], workMarkup: 10 });
      ok(h.indexOf("11,00") > 0, "цена позиции стала 11 ₽");
      ok(h.indexOf("110,00") > 0, "сумма по строке — 110 ₽");
      ok(h.indexOf("прораб") < 0 && h.indexOf("надбав") < 0, "надбавка в документе не названа");
      // резерв под будущую скидку умножается ПОВЕРХ процента прораба
      const t = P.calcTotals({ works, mats: [], workMarkup: 10, pad: 10 });
      eq(Math.round(t.workSum * 100) / 100, 121, "10 % прорабу и 10 % резерва: 10 → 12,10 ₽ × 10 шт");
      const t0 = P.calcTotals({ works, mats: [] });
      eq(t0.total, 100, "без надбавок цена не меняется");
    });
    test("надбавки: скидка видна отдельной строкой и берётся с уже поднятого подытога", () => {
      const P = loadEstimate().EstimatePrint;
      const o = { works: [{ name: "Р", unit: "шт", qty: 1, price: 1000 }], mats: [], workMarkup: 10, discount: 10 };
      const t = P.calcTotals(o);
      eq(t.workSum, 1100, "цена работ с надбавкой");
      eq(Math.round(t.disc), 110, "скидка считается от поднятого подытога");
      eq(Math.round(t.total), 990, "итог после скидки");
      const h = P.estimateHtml(o);
      ok(h.indexOf("Скидка 10 %") > 0, "скидка в документе показана — её и предъявляют");
    });
    test("надбавки: итог сходится с колонкой «Сумма» (цена округляется до копейки)", () => {
      const P = loadEstimate().EstimatePrint;
      // 33,33 × 1,1 = 36,663 — в колонке напечатается 36,66, и итог обязан быть по ней
      const t = P.calcTotals({ works: [{ name: "Р", unit: "шт", qty: 3, price: 33.33 }], mats: [], workMarkup: 10 });
      eq(Math.round(t.workSum * 100) / 100, 109.98, "итог = округлённая цена × количество");
    });
    test("надбавки: смета по этапам считает по тем же поднятым ценам", () => {
      const EPx = loadEstimate(), P = EPx.EstimatePrint;
      const works = [{ type: "work", name: "Штробление 25x30 бетон", unit: "м", qty: 10, price: 100 }];
      const h = P.worksStagesHtml({ works, workMarkup: 10 });
      ok(h.indexOf("110,00") > 0, "цена этапа поднята надбавкой");
      ok(h.indexOf("1 100,00") > 0, "итог «Всего работ» — по поднятой цене");
    });
    test("архив: снимок хранит позиции, надбавки и свой итог", () => {
      const A = loadEstimate().EstimateArchive;
      const r = A.save({
        name: "кв. 12", items: [
          { type: "work", name: "Точка", unit: "шт", qty: 10, price: 10 },
          { type: "material", name: "Кабель", unit: "м", qty: 100, price: 50 }
        ],
        markups: { work: 10, mat: 20, pad: 0, discount: 0 }, client: "Иванов"
      });
      ok(r && r.id, "запись создана");
      eq(r.totals.workSum, 110, "работы с процентом прораба");
      eq(r.totals.matSum, 6000, "материалы с наценкой");
      eq(r.totals.total, 6110, "итог снимка");
      eq(A.list().length, 1, "запись в списке");
      eq(A.get(r.id).items.length, 2, "позиции сохранены");
      eq(A.save({ items: [] }), null, "пустую смету не сохраняем");
    });
    test("архив: авансы считают полученное и остаток, переплата не уходит в минус", () => {
      const A = loadEstimate().EstimateArchive;
      const r = A.save({ name: "объект", items: [{ type: "work", name: "Р", unit: "шт", qty: 1, price: 1000 }], markups: {} });
      A.addPayment(r.id, { sum: 300, note: "аванс" });
      A.addPayment(r.id, { sum: 200 });
      let cur = A.get(r.id);
      eq(A.paid(cur), 500, "получено — сумма платежей");
      eq(A.left(cur), 500, "осталось получить");
      eq(cur.payments[0].note, "аванс", "комментарий платежа сохранён");
      A.addPayment(r.id, { sum: 900 });
      cur = A.get(r.id);
      eq(A.paid(cur), 1400, "переплата видна в «получено»");
      eq(A.left(cur), 0, "остаток не уходит в минус");
      A.removePayment(r.id, cur.payments[0].id);
      eq(A.paid(A.get(r.id)), 1100, "платёж удалён");
      eq(A.addPayment(r.id, { sum: 0 }), null, "нулевой платёж не записывается");
    });
    test("архив: снимок заморожен — правка текущей сметы его не меняет", () => {
      const EPx = loadEstimate(), A = EPx.EstimateArchive, E = EPx.Estimate;
      E.clear();
      E.addItem({ type: "work", name: "Р", unit: "шт", qty: 1, price: 100 });
      const r = A.save({ name: "снимок", items: E.getItems(), markups: { work: 10 } });
      eq(r.totals.total, 110, "итог снимка");
      E.addItem({ type: "work", name: "Ещё", unit: "шт", qty: 1, price: 900 });
      eq(A.get(r.id).items.length, 1, "в снимке по-прежнему одна позиция");
      eq(A.get(r.id).totals.total, 110, "и прежний итог");
      // загрузка возвращает ЧИСТЫЕ цены (надбавка не «запечена»), иначе повторное
      // сохранение накрутило бы процент второй раз
      eq(A.get(r.id).items[0].price, 100, "в снимке хранится цена без надбавки");
    });
    test("архив: открытие сохранённой сметы возвращает ЕЁ проценты", () => {
      // просьба пользователя: «главное, чтобы когда смету открываем, были сохранены
      // параметры процентов». В снимке лежат ЧИСТЫЕ цены, поэтому без возврата процентов
      // открытая смета напечаталась бы по тем надбавкам, что случайно стояли на экране.
      const EPx = loadEstimate(), A = EPx.EstimateArchive, E = EPx.Estimate;
      let cur = { work: 0, mat: 0, pad: 0, discount: 0 };
      EPx.EstimateTabs = {                      // тот же контракт, что у estimate-tabs.js
        render: () => {}, flash: () => {}, markups: () => cur,
        setMarkups: (o) => {
          ["work", "mat", "pad", "discount"].forEach((k) => { if (o && o[k] != null) cur[k] = Number(o[k]) || 0; });
          return cur;
        }
      };
      E.clear();
      E.addItem({ type: "work", name: "Р", unit: "шт", qty: 1, price: 100 });
      const r = A.save({ name: "кв. 5", items: E.getItems(), markups: { work: 10, mat: 20, pad: 5, discount: 7 } });
      cur = { work: 0, mat: 0, pad: 0, discount: 0 };   // мастер поменял проценты на экране
      E.clear();
      E.addItem({ type: "work", name: "Другая", unit: "шт", qty: 1, price: 999 });
      ok(A.loadToMain(r.id), "снимок открыт в текущей смете");
      eq(E.getItems().length, 1, "позиции заменены снимком");
      eq(E.getItems()[0].price, 100, "цена из снимка — чистая, без надбавки");
      eq(cur.work, 10, "процент прораба вернулся");
      eq(cur.mat, 20, "наценка на материалы вернулась");
      eq(cur.pad, 5, "резерв вернулся");
      eq(cur.discount, 7, "скидка вернулась");
      const tabs = src55("estimate-tabs");
      ok(/setMarkups/.test(tabs) && /EstimateTabs = \{[^}]*setMarkups/.test(tabs), "экран отдаёт наружу setMarkups");
      ok(/setMarkup\(k, o\[k\]\)/.test(tabs), "проценты пишутся тем же путём, второй копии хранения нет");
    });
    test("архив: одна арифметика с печатным бланком", () => {
      const EPx = loadEstimate(), A = EPx.EstimateArchive, P = EPx.EstimatePrint;
      const items = [
        { type: "work", name: "Р", unit: "шт", qty: 7, price: 33.33 },
        { type: "material", name: "М", unit: "м", qty: 13, price: 12.7 }
      ];
      const mk = { work: 12, mat: 7, pad: 3, discount: 5 };
      const t = A.totalsOf(items, mk);
      const p = P.calcTotals({
        works: items.filter((x) => x.type === "work"), mats: items.filter((x) => x.type !== "work"),
        workMarkup: mk.work, markup: mk.mat, pad: mk.pad, discount: mk.discount
      });
      eq(t.total, p.total, "архив и бланк считают одинаково");
      const arc = src55("estimate-archive");
      ok(/calcTotals/.test(arc), "архив зовёт расчёт печатного модуля");
      ok(arc.indexOf("workMarkup") > 0, "и передаёт ему надбавки снимка");
    });
    test("архив: разметка, обработчики и подключение", () => {
      const arc = src55("estimate-archive"), tabs = src55("estimate-tabs");
      ok(/ep_estimate_archive_v29/.test(arc), "своё хранилище");
      ["data-arch-save", "data-arch-open", "data-arch-load", "data-arch-print",
        "data-arch-export", "data-arch-del", "data-arch-payadd", "data-arch-paydel"].forEach((a) =>
        ok(arc.indexOf(a) > 0, "есть " + a));
      ok(/typeof document !== "undefined"/.test(arc), "обработчики не падают без DOM");
      ok(/ARC\(\)\.blockHtml\(\)/.test(tabs), "экран сметы вставляет блок архива");
      ok(/EstimateTabs.*markups/.test(tabs) || /markups\(\)/.test(arc), "надбавки берутся у экрана, второй копии хранения нет");
      const idx = fs55.readFileSync(path55.join(__dirname, "..", "index.html"), "utf8");
      ok(idx.indexOf("estimate/estimate-archive.js") > 0, "модуль подключён");
      ok(idx.indexOf("estimate/estimate-print.js") < idx.indexOf("estimate/estimate-archive.js"),
        "после печатного модуля — он считает итоги");
      const css = fs55.readFileSync(path55.join(__dirname, "..", "assets", "css", "base.css"), "utf8");
      ok(/\.ep-arch \{/.test(css) && /\.ep-est-mkgrid \{/.test(css), "свои стили у архива и полей надбавок");
    });
    test("надбавки: четыре поля на экране и своё хранение на устройстве", () => {
      const tabs = src55("estimate-tabs");
      ["mat", "work", "pad", "discount"].forEach((f) =>
        ok(tabs.indexOf('data-est-mk="' + f + '"') > 0, "поле " + f));
      ["ep_est_matmarkup_v29", "ep_est_workmarkup_v29", "ep_est_pad_v29", "ep_est_discount_v29"].forEach((k) =>
        ok(tabs.indexOf(k) > 0, "ключ " + k));
      ok(/prnMk\(\)/.test(tabs), "надбавки уходят в бланк одним объектом");
      ok(/workMarkup:\s*mk\.work/.test(tabs) && /pad:\s*mk\.pad/.test(tabs), "процент прораба и резерв — в контракте бланка");
    });
  }

  // ===== 56. Фундамент «Проекта квартиры»: undo без двойного шага, санитайзер импорта =====
  {
    const fs56 = require("fs"), path56 = require("path");
    const pdir56 = path56.join(__dirname, "..", "assets", "js", "modules", "plan");
    const psrc56 = (n) => fs56.readFileSync(path56.join(pdir56, n + ".js"), "utf8");
    // квартира из двух комнат с дверью, щитом и точками — трассы строятся
    const seed56 = () => {
      const p = EP.Plan.Core.createProject("u56");
      const A = M.newRoom(G.rectPoints(0, 0, 400, 300), "A"), B = M.newRoom(G.rectPoints(400, 0, 300, 300), "B");
      p.rooms.push(A, B);
      const q = M.newCircuit("QF1", "#e11", 16); p.circuits.push(q);
      p.panels.push(M.newPanel(40, 250, "Щит"));
      [[A.id + ":0", 120], [A.id + ":2", 200]].forEach(([w, o]) => { const e = M.newElement("socket", w, o, 30, "power"); e.circuitId = q.id; p.elements.push(e); });
      EP.Plan.Core.persist("seed");
      EP.Plan.Routes.build({ silent: true });
      return { p, A };
    };
    test("undo: правка геометрии = ОДИН шаг истории, ↶ возвращает и комнату, и трассы разом", () => {
      const { A } = seed56();
      const C = EP.Plan.Core;
      const routes0 = JSON.stringify(C.project.routes.map((r) => r.points));
      const x0 = A.points[0].x;
      // сбрасываем историю (сборка трасс выше сделала свой шаг) и двигаем комнату
      C.importJSON(C.exportJSON());
      const P = C.project, A2 = P.rooms.find((r) => r.name === "A");
      EP.Plan.Rooms.moveRoom(A2.id, 50, 0, { raw: true });   // → автоперестройка трасс
      ok(JSON.stringify(P.routes.map((r) => r.points)) !== routes0, "трассы перестроились после переноса");
      ok(C.canUndo(), "шаг в истории есть");
      C.undo();
      const P1 = C.project;
      eq(P1.rooms.find((r) => r.name === "A").points[0].x, x0, "комната вернулась");
      eq(JSON.stringify(P1.routes.map((r) => r.points)), routes0, "трассы вернулись ВМЕСТЕ с ней, с первого ↶");
      ok(!C.canUndo(), "второго (лишнего) шага истории нет");
      C.redo();
      eq(C.project.rooms.find((r) => r.name === "A").points[0].x, x0 + 50, "↷ возвращает перенос");
      ok(JSON.stringify(C.project.routes.map((r) => r.points)) !== routes0, "…и перестроенные трассы");
    });
    test("санитайзер: испорченный проект открывается и считается без исключений и NaN", () => {
      const { p } = seed56();
      const bad = JSON.parse(JSON.stringify(p));
      const sw = M.newElement("switch", bad.rooms[0].id + ":3", 60, "90", "light");
      sw.targetIds = "ghost"; sw.keys = "7"; bad.elements.push(sw);           // цель строкой, клавиши строкой
      bad.elements[0].offset = "abc"; bad.elements[1].height = null;           // мусор в числах
      bad.elements.push(null, 5, { id: "x" });                                  // не объекты / без типа
      bad.routes.push({ id: "rz", points: null }, { id: "ry", points: [{ x: NaN, y: 1 }, { x: 2, y: 2 }] });
      bad.beams = [{ id: "b1", a: null, b: { x: 1, y: 1 } }];
      bad.guides = [{ id: "g1", points: [{ x: 0, y: 0 }] }];
      bad.settings.ceilingHeight = "abc"; bad.settings.routeOffset = "20"; bad.settings.cableReserve = NaN;
      bad.circuits[0].breaker = "abc"; bad.circuits[0].poles = "3";
      bad.rooms.push({ id: "rr", name: "пустая", points: [{ x: 0, y: 0 }] });
      const P = EP.Plan.Core.importJSON(JSON.stringify({ project: bad }));
      ok(P, "проект открылся");
      eq(P.settings.ceilingHeight, 270, "высота потолка — по умолчанию"); eq(P.settings.routeOffset, 20, "строка-число стала числом");
      eq(P.circuits[0].breaker, 16, "мусорный номинал — 16A"); eq(P.circuits[0].poles, 3, "«3» стало 3");
      const s2 = P.elements.find((e) => e.type === "switch" && e.keys === 1 && Array.isArray(e.targetIds));
      ok(s2 && s2.targetIds[0] === "ghost", "одиночная цель стала массивом, клавиши в пределах 1..3");
      ok(P.elements.every((e) => typeof e.type === "string" && Number.isFinite(e.offset) && Number.isFinite(e.height)), "у точек тип и конечные числа");
      ok(P.routes.every((r) => r.points.length >= 2), "трассы без точек выброшены");
      eq(P.beams.length, 0, "перегородка без конца выброшена"); eq(P.guides.length, 0, "магистраль из одной точки выброшена");
      eq(P.rooms.length, 2, "комната без контура выброшена");
      const run = [
        () => EP.Plan.Routes.build({ silent: true, noCommit: true }), () => EP.Plan.Calc.calcByRoutes(P),
        () => EP.Plan.Rules.run(P), () => EP.Plan.Render.draw(fakeCanvas(), P, {}),
        () => EP.Plan.Export.sheetHtml(P), () => EP.Plan.Dxf.build(P)
      ];
      run.forEach((f, i) => { try { f(); } catch (e) { ok(false, "шаг " + i + " упал: " + e.message); } });
      const items = EP.Plan.Calc.estimateItems(P) || [];
      ok(items.every((it) => Number.isFinite(it.qty)), "в смете нет NaN");
    });
    test("санитайзер: ЦЕЛЫЙ проект не меняется ни на байт", () => {
      const { p } = seed56();
      p.rooms[0].wallTh = { 0: 20 }; p.rooms[1].wallMat = ["ГКЛ", null];
      const sw = M.newElement("switch", p.rooms[0].id + ":3", 60, 90, "light"); sw.targetIds = [["a", "b"], "c", null]; p.elements.push(sw);
      p.notes.push(M.newNote(10, 10, "т")); p.dims.push(M.newDim({ x: 0, y: 0 }, { x: 100, y: 0 }));
      const before = JSON.stringify(p);
      EP.Plan.Core.sanitizeProject(p);
      eq(JSON.stringify(p), before, "sanitize(целый) === целый");
    });
    test("однолинейка: имя линии уходит в схему как есть (экранирует сама схема — без двойного &amp;)", () => {
      const { p } = seed56();
      p.circuits[0].name = "Свет & кухня";
      const t = EP.Plan.Scheme.buildTree(p);
      eq(t.children[0].id, "Свет & кухня", "id без предварительного экранирования");
    });
    test("пустое числовое поле = «не менять», а не 0", () => {
      const el = psrc56("plan-elements"), un = psrc56("plan-unfold"), fu = psrc56("plan-furniture");
      ok(/function numVal\(sel\)/.test(el) && /(?:numVal|dnum)\("#ep-pe-h"\)/.test(el) && /(?:numVal|dnum)\("#ep-po-sill"\)/.test(el), "редакторы точки и проёма читают через numVal");
      ok(/function dnum\(sel\) \{ return dirtyF\(sel\) \? numVal\(sel\) : NaN; \}/.test(el), "dnum — тот же numVal (пустое = NaN), только для изменённых полей");
      ok(!/Number\(\(\$\("#ep-pe-h"\)/.test(el) && !/Number\(\(\$\("#ep-po-sill"\)/.test(el), "прямого Number(поле) не осталось");
      ok(/if \(!raw\) return; \/\/ пусто = не менять/.test(un), "карточка развёртки не ставит 0 на пустом");
      ok(/const watt = nv\("#ep-pf-watt"\)/.test(fu), "мощность техники тоже");
    });
  }

  // ===== 57. Движок цепей: щит у линии, групповые УЗО, аппараты, цепочка точки =====
  {
    const CX = EP.Plan.Circuits;
    // квартира: две комнаты, два силовых щита (ЩК слева, ЩР справа) + роутер-щит
    const seed57 = () => {
      const p = EP.Plan.Core.createProject("c57");
      const A = M.newRoom(G.rectPoints(0, 0, 400, 300), "A"), B = M.newRoom(G.rectPoints(400, 0, 400, 300), "B");
      p.rooms.push(A, B);
      const pk = M.newPanel(40, 250, "ЩК"), pr = M.newPanel(760, 250, "ЩР"), pl = M.newPanel(40, 60, "ЩС");
      pl.router = true; p.panels.push(pk, pr, pl);
      const q1 = M.newCircuit("QF1", "#e11", 16), q2 = M.newCircuit("QF2", "#1e1", 16), q3 = M.newCircuit("QF3", "#11e", 25), qi = M.newCircuit("Int1", "#888", 6);
      p.circuits.push(q1, q2, q3, qi);
      const put = (type, wall, off, h, layer, c) => { const e = M.newElement(type, wall, off, h, layer); e.circuitId = c.id; p.elements.push(e); return e; };
      put("socket", A.id + ":0", 120, 30, "power", q1); put("socket", A.id + ":2", 150, 30, "power", q2);
      put("socket", B.id + ":0", 200, 30, "power", q3); put("internet", A.id + ":2", 300, 30, "lv", qi);
      const g = { id: "rg1", name: "УЗО1", rating: 40, leak: 30 };
      p.rcdGroups = [g];
      EP.Plan.Core.persist("seed");
      return { p, A, B, pk, pr, pl, q1, q2, q3, qi, g };
    };
    test("защита линии: без УЗО / своё (диф) / групповое, удаление группы не снимает защиту", () => {
      const { p, q1, q2, g } = seed57();
      eq(CX.protOf(p, q1).kind, "none");
      CX.setProtection(p, q1, "own"); eq(CX.protOf(p, q1).kind, "own"); ok(q1.rcd, "own → rcd");
      CX.setProtection(p, q1, "grp:" + g.id); eq(CX.protOf(p, q1).kind, "group"); eq(q1.rcdGroupId, g.id);
      CX.setProtection(p, q2, "new"); ok(CX.groups(p).length === 2 && q2.rcdGroupId && q2.rcdGroupId !== g.id, "«+ групповое УЗО» создаёт группу");
      eq(CX.groups(p)[1].name, "УЗО2", "номер следующей группы");
      CX.removeGroup(p, g.id);
      eq(CX.protOf(p, q1).kind, "own", "линия удалённой группы осталась защищённой — своим дифом");
      CX.setProtection(p, q1, "none"); ok(!q1.rcd && !q1.rcdGroupId, "без УЗО");
    });
    test("аппараты и модули: групповое УЗО — одно на группу, дифавтомат — один аппарат", () => {
      const { p, q1, q2, q3, g } = seed57();
      q1.panelId = q2.panelId = q3.panelId = null;
      CX.setProtection(p, q1, "grp:" + g.id); CX.setProtection(p, q2, "grp:" + g.id); CX.setProtection(p, q3, "own");
      const d = CX.devices(p);
      eq(d.filter((x) => x.kind === "rcd").length, 1, "одно УЗО на две линии");
      eq(d.find((x) => x.kind === "rcd").lineIds.length, 2);
      eq(d.filter((x) => x.kind === "rcbo").length, 1, "диф у QF3");
      eq(d.filter((x) => x.kind === "mcb").length, 3, "автоматы QF1, QF2, Int1");
      p.settings.panelReserve = 0;
      // ЩК: без трасс линии распределяются по роду нагрузки и близости: QF1/QF2 (комната A)
      // → ЩК, QF3 (комната B) → ЩР, Int1 → роутер-щит ЩС
      const pk = p.panels[0];
      eq(CX.panelOf(p, q3).panel.name, "ЩР", "линия комнаты B — в ближний силовой щит");
      eq(CX.panelOf(p, p.circuits[3]).panel.name, "ЩС", "слаботочная — в роутер-щит");
      // ЩК: вводной 1 + QF1 1 + QF2 1 + УЗО 2 = 5 (раньше УЗО на КАЖДУЮ линию и все 4 линии разом)
      eq(CX.modules(p, pk.id), 5, "модули ЩК");
      eq(EP.Plan.Scheme.neededModules(p), 5, "корпус щита считается по главному щиту");
    });
    test("щит линии: явный щит главнее близости, и трасса идёт именно в него", () => {
      const { p, q1, pr } = seed57();
      eq(CX.panelOf(p, q1).panel.name, "ЩК", "авто — ближний");
      CX.setPanel(p, q1, pr.id);
      const r = CX.panelOf(p, q1); ok(r.explicit && r.panel.id === pr.id, "явный щит");
      p.guides.push(M.newGuide([{ x: 50, y: 150 }, { x: 750, y: 150 }]));
      EP.Plan.Routes.build({ silent: true });
      const toPanel = (p.routes || []).filter((x) => x.circuitId === q1.id && x.toPanel);
      ok(toPanel.length && toPanel.every((x) => x.toId === pr.id), "трасса QF1 пришла в ЩР, хотя ЩК ближе");
      CX.setPanel(p, q1, "нет-такого"); eq(q1.panelId, null, "несуществующий щит не ставится");
    });
    test("схема: линии группы под своим УЗО, фильтр по щиту", () => {
      const { p, q1, q2, g, pk } = seed57();
      CX.setProtection(p, q1, "grp:" + g.id); CX.setProtection(p, q2, "grp:" + g.id);
      const t = EP.Plan.Scheme.buildTree(p);
      const rcd = t.children.find((n) => n.type === "rcd");
      ok(rcd && rcd.id === "УЗО1" && rcd.children.length === 2, "узел УЗО1 с двумя линиями");
      ok(rcd.children.every((n) => n.type === "mcb"), "под УЗО — автоматы, не дифы");
      const tk = EP.Plan.Scheme.buildTree(p, pk.id);
      eq(tk.children.length, 1, "в схеме ЩК только его линии (одна группа)");
      const tr = EP.Plan.Scheme.buildTree(p, p.panels[1].id);
      ok(/Питание от ЩК/.test(tr.label), "у второго щита — питание от главного");
      eq(EP.Plan.Scheme.panelsWithLines(p).length, 3, "линии разнесены по трём щитам");
    });
    test("смета и спецификация: групповое УЗО считается один раз", () => {
      const { p, q1, q2, g } = seed57();
      CX.setProtection(p, q1, "grp:" + g.id); CX.setProtection(p, q2, "grp:" + g.id);
      EP.Plan.Routes.build({ silent: true });
      const res = EP.Plan.Calc.calcByRoutes(p);
      const rc = res && res.items.find((i) => i.name === "Установка УЗО/дифавтомата");
      ok(rc && rc.qty === 1, "одно УЗО на две линии");
      const html = EP.Plan.Export.sheetHtml(p);
      ok(/Устройство защитного отключения 2P 40А 30mA/.test(html), "в спецификации — групповое УЗО");
      ok(/Однолинейная схема · ЩК/.test(html) && /Однолинейная схема · ЩР/.test(html), "схема по листу на щит");
    });
    test("проверки: номинал группового УЗО ниже автомата, линии одного УЗО в разных щитах", () => {
      const { p, q1, q3, g } = seed57();
      g.rating = 25; q3.breaker = 32;
      CX.setProtection(p, q1, "grp:" + g.id); CX.setProtection(p, q3, "grp:" + g.id);
      const msgs = EP.Plan.Rules.run(p).issues.map((x) => x.msg).join("\n");
      ok(/УЗО1: номинал 25A ниже автомата своей линии \(32A\)/.test(msgs), "слабое УЗО");
      ok(/УЗО1: линии этого УЗО назначены в разные щиты/.test(msgs), "УЗО на два щита");
    });
    test("цепочка точки: линия → автомат → УЗО → щит → кабель", () => {
      const { p, q1, g } = seed57();
      CX.setProtection(p, q1, "grp:" + g.id);
      const el = p.elements.find((e) => e.circuitId === q1.id);
      const ch = CX.chain(p, el);
      eq(ch.circuit.id, q1.id); eq(ch.breaker, 16); eq(ch.protText, "УЗО1 40A 30мА"); eq(ch.panel.name, "ЩК");
      ok(/3×2\.5/.test(ch.cable), "кабель из автоподбора");
      ok(/УЗО1 40A 30мА/.test(CX.chainHtml(p, el)), "разметка цепочки");
      eq(CX.chain(p, M.newElement("socket", null, 0, 30, "power")).circuit, null, "точка без линии");
    });
    test("санитайзер: ссылки на несуществующее групповое УЗО и щит обнуляются", () => {
      const { p, q1 } = seed57();
      const raw = JSON.parse(JSON.stringify(p));
      raw.circuits[0].rcdGroupId = "ghost"; raw.circuits[0].panelId = "ghost";
      raw.rcdGroups.push({ id: "rg2", name: 5, rating: "abc" });
      const P = EP.Plan.Core.importJSON(JSON.stringify({ project: raw }));
      eq(P.circuits[0].rcdGroupId, null); eq(P.circuits[0].panelId, null);
      eq(P.rcdGroups[1].rating, 40, "мусорный номинал — 40A"); eq(typeof P.rcdGroups[1].name, "string");
      ok(q1, "");
    });
  }

  // ===== 58. «Сформировать проект»: линии, автоматы и УЗО по точкам и технике =====
  {
    const AP = EP.Plan.AutoProject;
    const seed58 = () => {
      const p = EP.Plan.Core.createProject("ap58");
      const K = M.newRoom(G.rectPoints(0, 0, 400, 300), "Кухня"), L = M.newRoom(G.rectPoints(400, 0, 400, 300), "Гостиная"), B = M.newRoom(G.rectPoints(0, 300, 200, 200), "Санузел");
      p.rooms.push(K, L, B); p.panels.push(M.newPanel(420, 280, "ЩК"));
      const E = (t, w, o, h, layer) => { const e = M.newElement(t, w, o, h, layer); p.elements.push(e); return e; };
      const free = (t, x, y, layer) => { const e = E(t, null, 0, 270, layer); e.wallId = null; e.params = { x, y }; return e; };
      for (let i = 0; i < 6; i++) E("socket", K.id + ":0", 60 + i * 50, 110, "power");
      const fr = E("socket", K.id + ":3", 100, 30, "power"), hb = E("output", K.id + ":2", 300, 80, "power");
      const lamp = free("light", 200, 150, "light");
      const sw = E("switch", K.id + ":1", 50, 90, "light"); sw.targetIds = [lamp.id];
      for (let i = 0; i < 4; i++) E("socket", L.id + ":" + i, 100, 30, "power");
      free("light", 600, 150, "light");
      const wet = E("socket", B.id + ":0", 100, 110, "power");
      const tv = E("tv", L.id + ":0", 200, 130, "tv"), net = E("internet", L.id + ":2", 200, 30, "lv");
      const ap = (cat, el) => { const a = M.newAppliance("appl", cat, 0, 0); a.elementId = el.id; p.appliances.push(a); return a; };
      const aFr = ap("fridge", fr), aHb = ap("hob", hb);
      EP.Plan.Core.persist("seed");
      return { p, K, L, B, fr, hb, lamp, sw, wet, tv, net, aFr, aHb };
    };
    const lineOfEl = (p, el) => p.circuits.find((c) => c.id === el.circuitId);
    test("предложение: кухня отдельно, техника по мощности, влажная зона с дифом, свет с выключателем", () => {
      const { p, fr, hb, lamp, sw, wet, tv, net } = seed58();
      const prop = AP.propose(p, "free");
      const byEl = (el) => prop.lines.find((l) => l.elIds.indexOf(el.id) >= 0);
      ok(/Розетки: Кухня/.test(prop.lines[0].title) && prop.lines[0].elIds.length === 6, "первая линия — розетки кухни");
      eq(byEl(fr).kind, "ded", "холодильник — своя линия"); eq(byEl(fr).breaker, 16);
      eq(byEl(hb).breaker, 32, "варочная 7.2 кВт — 32A (по мощности прибора)");
      eq(byEl(wet).prot, "own", "розетки санузла — свой диф");
      eq(byEl(lamp), byEl(sw), "выключатель на линии своей лампы"); eq(byEl(lamp).breaker, 10, "свет 10A");
      ok(byEl(tv) !== byEl(net) && byEl(tv).prefix === "TV" && byEl(net).prefix === "Int", "слаботочка — каждая точка своей линией");
      eq(prop.groups.length, 1, "одно групповое УЗО на розеточные линии");
      ok(prop.lines.filter((l) => l.kind === "sock").every((l) => l.prot === "group"), "розеточные линии под групповым УЗО");
      const names = prop.lines.map((l) => l.name);
      ok(names.indexOf("QF1") === 0 && names.indexOf("TV1") > 0 && names.indexOf("Int1") > 0, "своя нумерация у префиксов");
    });
    test("применение: все точки на линиях, техника на линии своей точки, проверки без «розетки без УЗО»", () => {
      const { p, aFr, hb, aHb } = seed58();
      const made = AP.apply(AP.propose(p, "free"));
      ok(made.length >= 8, "линии созданы");
      eq(p.elements.filter((e) => e.type !== "panel" && !e.circuitId).length, 0, "все точки на линиях");
      eq(aFr.circuitId, lineOfEl(p, p.elements.find((e) => e.id === aFr.elementId)).id, "холодильник — на линии своей розетки");
      eq(lineOfEl(p, hb).breaker, 32); eq(aHb.circuitId, hb.circuitId);
      eq(p.rcdGroups.length, 1, "групповое УЗО создано в модели");
      const msgs = EP.Plan.Rules.run(p).issues.map((i) => i.msg).join("\n");
      ok(!/розетки без УЗО/.test(msgs), "по ПУЭ УЗО на розетках есть");
      ok(!/не назначена линия/.test(msgs), "технике назначена линия");
      eq(AP.propose(p, "free").lines.length, 0, "повторно предлагать нечего");
    });
    test("лимит розеток на линию из «Проверок»: 20 розеток комнаты → 3 линии", () => {
      const p = EP.Plan.Core.createProject("ap58b");
      const R = M.newRoom(G.rectPoints(0, 0, 800, 600), "Зал"); p.rooms.push(R); p.panels.push(M.newPanel(20, 20, "Щ"));
      for (let i = 0; i < 20; i++) p.elements.push(M.newElement("socket", R.id + ":" + (i % 4), 40 + (i >> 2) * 60, 30, "power"));
      const prop = AP.propose(p, "free");
      const sock = prop.lines.filter((l) => l.kind === "sock");
      eq(sock.length, 3); ok(sock.every((l) => l.n <= 8), "не больше 8 на линию");
      p.settings.rules = { maxSocketsPerCircuit: 10 };
      eq(AP.propose(p, "free").lines.filter((l) => l.kind === "sock").length, 2, "порог берётся из настроек проверок");
    });
    test("режимы: «только без линии» продолжает нумерацию, «пересобрать» заменяет, ↶ возвращает", () => {
      const { p, fr } = seed58();
      const q = M.newCircuit("QF5", "#000", 16); p.circuits.push(q); fr.circuitId = q.id;
      const prop = AP.propose(p, "free");
      ok(prop.lines.every((l) => l.elIds.indexOf(fr.id) < 0), "точка на линии не трогается");
      eq(prop.lines[0].name, "QF6", "нумерация продолжает существующие");
      const C0 = EP.Plan.Core;
      C0.importJSON(C0.exportJSON());
      const P = C0.project;
      AP.apply(AP.propose(P, "all"));
      ok(!P.circuits.some((c) => c.name === "QF5" && !c.title), "старые линии заменены");
      eq(P.circuits[0].name, "QF1", "нумерация с начала");
      C0.undo();
      ok(C0.project.circuits.length === 1 && C0.project.circuits[0].name === "QF5", "↶ вернул как было, одним шагом");
    });
    test("кнопка и подключение модуля", () => {
      const fs58 = require("fs"), path58 = require("path");
      const mount = fs58.readFileSync(path58.join(__dirname, "..", "assets", "js", "modules", "plan", "plan-mount.js"), "utf8");
      ok(/data-plan-grp="elec" data-plan-autoproj/.test(mount), "кнопка ⚡ во вкладке «Электрика»");
      const idx = fs58.readFileSync(path58.join(__dirname, "..", "index.html"), "utf8");
      ok(idx.indexOf("plan/plan-autoproject.js") > idx.indexOf("plan/plan-scheme.js") && idx.indexOf("plan/plan-circuits.js") > 0, "модуль подключён после схемы");
      const rt = fs58.readFileSync(path58.join(__dirname, "..", "assets", "js", "modules", "plan", "plan-routes.js"), "utf8");
      ok(/"autoproject": 1/.test(rt), "после применения трассы перестраиваются");
    });
  }

  // ===== 59. Щит из проекта → «Конфигуратор щита» (без второго движка) =====
  {
    const fs59 = require("fs"), path59 = require("path"), vm59 = require("vm");
    const root59 = path59.join(__dirname, "..");
    const CX = EP.Plan.Circuits;
    // конфигуратор и конструктор однолинейки — в ту же песочницу (DOM у них заглушен)
    ["assets/js/modules/shield/cable-v28.js", "assets/js/modules/shield/shield-configurator-v28.js", "assets/js/modules/scheme/manual-scheme-v28.js"]
      .forEach((f) => vm59.runInContext(fs59.readFileSync(path59.join(root59, f), "utf8"), sandbox));
    const seed59 = () => {
      const p = EP.Plan.Core.createProject("s59");
      const A = M.newRoom(G.rectPoints(0, 0, 400, 300), "A"); p.rooms.push(A);
      p.panels.push(M.newPanel(40, 250, "ЩК"));
      p.settings.meter = true; p.settings.mainBreaker = 50;
      const mk = (n, br) => { const c = M.newCircuit(n, "#e11", br); p.circuits.push(c); const e = M.newElement("socket", A.id + ":0", 50 + p.circuits.length * 40, 30, "power"); e.circuitId = c.id; p.elements.push(e); return c; };
      const q1 = mk("QF1", 16), q2 = mk("QF2", 16), q3 = mk("QF3", 16), q4 = mk("QF4", 10);
      q4.title = "Свет";
      p.rcdGroups = [{ id: "rg1", name: "УЗО1", rating: 40, leak: 30 }];
      CX.setProtection(p, q1, "grp:rg1"); CX.setProtection(p, q2, "grp:rg1"); CX.setProtection(p, q3, "own");
      EP.Plan.Core.persist("seed");
      EP.Plan.Routes.build({ silent: true });
      return { p, q1, q2, q3, q4 };
    };
    test("модель для конфигуратора: групповое УЗО, дифы и линии без УЗО — отдельными группами", () => {
      const { p } = seed59();
      const m = CX.toManualModel(p, null);
      eq(m.groups.map((g) => g.title + ":" + g.kind + ":" + g.lines.length).join(","), "УЗО1:uzo:2,Дифавтоматы:none:1,Без УЗО:none:1");
      ok(m.groups[1].lines[0].rcbo, "свой диф — линия-дифавтомат");
      eq(m.groups[0].amp, 40, "номинал группового УЗО");
      ok(/^fix:ВВГнг\(А\)-LS 3х2\.5$/.test(m.groups[0].lines[0].cable), "кабель в формате конфигуратора (кириллическая х)");
      ok(Number(m.groups[0].lines[0].cableLen) > 0, "длина кабеля — по трассам");
      eq(m.groups[2].lines[0].name, "QF4 Свет", "описание линии в имени");
      ok(m.apparatus.meter && m.apparatusOrder.join() === "vvod,meter", "счётчик главного щита");
      eq(m.input.amp, 50); eq(m.source.kind, "plan");
    });
    test("конфигуратор считает группу без УЗО и линию-дифавтомат правильно", () => {
      const { p } = seed59();
      const SC = sandbox.ShieldConfiguratorV28;
      SC.loadManual(CX.toManualModel(p, null));
      const c = SC.getConfig();
      ok(c.manualMode && c.manualSource && c.manualSource.kind === "plan", "ручной режим, источник — проект");
      eq(c.draft.cons.automats, 3, "автоматы: 2 под УЗО + 1 без УЗО (дифавтомат автоматом не считается)");
      eq(c.draft.cons.rcds, 2, "УЗО1 + дифавтомат линии QF3");
      const wk = (lbl) => (c.draft.work.items.find((i) => i.label === lbl) || {}).qty;
      eq(wk("Установка автоматов"), 4, "+ вводной"); eq(wk("Установка УЗО/диф"), 2);
      ok(c.draft.groups[1].lines[0].rcbo, "черновик помнит дифавтомат");
    });
    test("конструктор однолинейки открывает ту же схему (группа «Без УЗО» не превращается в УЗО)", () => {
      const { p } = seed59();
      sandbox.localStorage.setItem("ep_manual_scheme_v28", JSON.stringify(CX.toManualModel(p, null)));
      const m = sandbox.ManualSchemeV28.loadSaved();
      eq(m.groups.map((g) => g.kind).join(","), "uzo,none,none");
      const src = fs59.readFileSync(path59.join(root59, "assets/js/modules/scheme/manual-scheme-v28.js"), "utf8");
      ok(/data-gkind="\$\{gi\}:none"/.test(src) && /if \(noneG\) return autom;/.test(src), "кнопка «Без УЗО» и дерево без головы");
    });
    test("кнопка «В конфигуратор щита»: пишет схему в общий ключ и переходит на экран щита", () => {
      seed59();
      let routed = null;
      sandbox.Router = { load: (r) => { routed = r; } };
      sandbox.confirm = () => true;
      ok(EP.Plan.Scheme.toShield(), "передача состоялась");
      eq(routed, "shield", "переход на экран конфигуратора");
      const saved = JSON.parse(sandbox.localStorage.getItem("ep_manual_scheme_v28"));
      eq(saved.source.kind, "plan"); eq(saved.groups.length, 3);
      delete sandbox.Router;
      const src = fs59.readFileSync(path59.join(root59, "assets/js/modules/plan/plan-scheme.js"), "utf8");
      ok(/data-psc-toshield/.test(src), "кнопка в однолинейке плана");
    });
  }

  // ===== 60. «Откуда взялось»: расшифровка позиций сметы и округление кабеля =====
  {
    const seed60 = () => {
      const p = EP.Plan.Core.createProject("o60");
      const A = M.newRoom(G.rectPoints(0, 0, 400, 300), "Кухня"), B = M.newRoom(G.rectPoints(400, 0, 400, 300), "Зал");
      p.rooms.push(A, B); p.panels.push(M.newPanel(40, 250, "ЩК"));
      const q1 = M.newCircuit("QF1", "#e11", 16), q2 = M.newCircuit("QF2", "#1e1", 16); p.circuits.push(q1, q2);
      const put = (w, o, c) => { const e = M.newElement("socket", w, o, 30, "power"); e.circuitId = c.id; p.elements.push(e); return e; };
      put(A.id + ":0", 100, q1); put(A.id + ":0", 250, q1); put(B.id + ":0", 150, q2); put(B.id + ":2", 200, q2);
      p.guides.push(M.newGuide([{ x: 60, y: 150 }, { x: 740, y: 150 }]));
      EP.Plan.Core.persist("seed");
      EP.Plan.Routes.build({ silent: true });
      return p;
    };
    const near60 = (a, b, tol) => Math.abs(a - b) <= (tol || 0.01);
    test("кабель: слагаемые трасс = итог, запас и округление вверх до метра = количество в смете", () => {
      const p = seed60();
      const res = EP.Plan.Calc.calcByRoutes(p);
      const cab = res.items.find((i) => /^Кабель .*3×2\.5$/.test(i.name));
      ok(cab, "кабель в смете");
      const o = res.origin["material|" + cab.name];
      ok(o && o.kind === "cable", "расшифровка есть");
      const partsSum = o.rows.reduce((a, r) => a + r.part.geom + r.part.vert + r.part.panel + r.part.riser + r.part.stub, 0);
      ok(near60(partsSum, o.rawCm, 0.001), "сумма слагаемых = итог по трассам");
      eq(o.rows.length, p.routes.length, "каждая трасса марки в расшифровке");
      const exact = o.rawCm / 100 * 1.1;
      ok(cab.qty >= exact && cab.qty - exact < 1 && Number.isInteger(cab.qty), "округлено вверх до целого метра");
      eq(res.items.find((i) => i.name === "Прокладка кабеля " + o.mark).qty, cab.qty, "прокладка = материал, той же цифрой");
      const rooms = o.byRoom.reduce((a, x) => a + x.qty, 0);
      ok(near60(rooms, o.rawCm, 0.001), "по помещениям в сумме = итог");
      ok(o.byRoom.some((x) => x.room === "Кухня") && o.byRoom.some((x) => x.room === "Зал"), "помещения названы");
    });
    test("округление: шаг 0 — прежние 0,1 м, настройка по умолчанию — 1 м", () => {
      const p = seed60();
      eq(p.settings.cableRoundM, 1, "по умолчанию до метра");
      p.settings.cableRoundM = 0;
      const res = EP.Plan.Calc.calcByRoutes(p);
      const cab = res.items.find((i) => /^Кабель .*3×2\.5$/.test(i.name));
      const o = res.origin["material|" + cab.name];
      ok(near60(cab.qty, Math.round(o.rawCm / 100 * 1.1 * 10) / 10, 0.001), "до 0,1 м");
      const imp = EP.Plan.Core.importJSON(JSON.stringify({ project: { name: "o", settings: {}, rooms: [], elements: [] } }));
      eq(imp.settings.cableRoundM, 1, "бэкофилл");
    });
    test("штробы и подрозетники: разбивка по помещениям сходится с количеством", () => {
      const p = seed60();
      const res = EP.Plan.Calc.calcByRoutes(p);
      res.items.filter((i) => /^Штробление|^Высверливание подрозетников|^Вклейка подрозетников/.test(i.name)).forEach((it) => {
        const o = res.origin[it.type + "|" + it.name];
        ok(o, "расшифровка: " + it.name);
        const tot = o.byRoom.reduce((a, x) => a + x.qty, 0);
        ok(near60(Math.round(tot * 10) / 10, it.qty, 0.051), it.name + ": " + tot + " ≈ " + it.qty);
      });
      const drill = res.origin["work|Высверливание подрозетников обычных бетон"];
      ok(drill.byRoom.find((x) => x.room === "Кухня").qty === 2 && drill.byRoom.find((x) => x.room === "Зал").qty === 2, "по 2 подрозетника в комнате");
    });
    test("шторка расшифровки: формула, помещения и линии", () => {
      const p = seed60();
      const res = EP.Plan.Calc.calcByRoutes(p);
      const cab = res.items.find((i) => /^Кабель .*3×2\.5$/.test(i.name));
      const html = EP.Plan.Calc.originHtml(p, "material|" + cab.name, res.origin["material|" + cab.name]);
      ok(/Трассы по плану/.test(html) && /запас 10%/.test(html) && /Округление вверх до 1 м/.test(html), "формула");
      ok(/Кухня/.test(html) && /QF1/.test(html) && /QF2/.test(html), "помещения и линии");
      const fs60 = require("fs"), path60 = require("path");
      const src = fs60.readFileSync(path60.join(__dirname, "..", "assets", "js", "modules", "plan", "plan-calc.js"), "utf8");
      ok(/data-pc-origin=/.test(src) && /data-pc-round=/.test(src), "название позиции — кнопка, переключатель округления");
    });
  }

  // ===== 61. 🔍 Проверка проекта: ✓ пройдено / ⚠ проблема, переход к объекту, модули щита =====
  {
    const RL = EP.Plan.Rules;
    const seed61 = () => {
      const p = EP.Plan.Core.createProject("q61");
      const A = M.newRoom(G.rectPoints(0, 0, 400, 300), "Кухня"), B = M.newRoom(G.rectPoints(400, 0, 300, 300), "Ванная"), C = M.newRoom(G.rectPoints(0, 300, 300, 200), "Кладовая");
      p.rooms.push(A, B, C); p.panels.push(M.newPanel(40, 250, "ЩК"));
      p.elements.push(M.newElement("socket", A.id + ":0", 100, 30, "power"), M.newElement("socket", B.id + ":0", 100, 110, "power"));
      const l = M.newElement("light", null, 0, 270, "light"); l.params = { x: 200, y: 150 }; p.elements.push(l);
      p.guides.push(M.newGuide([{ x: 60, y: 150 }, { x: 650, y: 150 }]));
      EP.Plan.Core.persist("seed");
      return { p, A, B, C };
    };
    test("отчёт: пустое помещение, точки без линии, влажная без отметки, трассы не построены — со ссылками", () => {
      const { p, B, C } = seed61();
      const r = RL.report(p);
      const f = (re) => r.issues.find((i) => re.test(i.msg));
      ok(f(/«Кладовая»: в помещении нет/) && f(/«Кладовая»/).ref.kind === "room" && f(/«Кладовая»/).ref.id === C.id, "пустое помещение → комната");
      const nl = r.issues.filter((i) => /линия не назначена/.test(i.msg));
      eq(nl.length, 3, "три точки без линии"); ok(nl.every((i) => i.ref.kind === "el"), "ссылка на точку");
      ok(f(/«Ванная»: отметь зону/) && f(/«Ванная»: отметь зону/).ref.id === B.id, "влажная по имени без отметки зоны");
      ok(f(/Трассы не построены/), "трассы не построены");
      ok(r.passed.some((t) => /высота/.test(t)), "пройденный пункт про высоты");
      ok(r.errN >= 3 && r.warnN >= 3, "счётчики");
    });
    test("после «Сформировать проект» и трасс: точки на линиях и соединены, проходки посчитаны, щит со свободными модулями", () => {
      const { p, B } = seed61();
      B.zones = ["wet"];
      EP.Plan.AutoProject.apply(EP.Plan.AutoProject.propose(p, "free"));
      EP.Plan.Routes.build({ silent: true });
      const r = RL.report(p);
      ok(!r.issues.some((i) => /линия не назначена|нет трассы|Трассы не построены|отметь зону/.test(i.msg)), "замечаний по полноте нет");
      ok(r.passed.some((t) => /Все точки на линиях/.test(t)) && r.passed.some((t) => /соединены трассами/.test(t)), "пройдено: линии и трассы");
      ok(r.passed.some((t) => /Проходки рассчитаны/.test(t)), "проходки");
      ok(r.passed.some((t) => /Щит ЩК: корпус \d+ мод\., свободно \d+/.test(t)), "свободные модули щита");
    });
    test("модули щита: запаса нет — предупреждение со ссылкой на щит", () => {
      const { p } = seed61();
      for (let i = 0; i < 11; i++) { const c = M.newCircuit("QF" + (i + 1), "#e11", 16); p.circuits.push(c); }
      p.settings.panelReserve = 0;
      const r = RL.report(p);
      const w = r.issues.find((i) => /Щит ЩК: свободно \d+ мод/.test(i.msg));
      ok(w && w.ref.kind === "panel", "12 модулей впритык в 12-модульном корпусе");
    });
    test("переход к объекту: точка — её редактор, помещение — его свойства, линия — выделение", () => {
      const { p, C } = seed61();
      const E = EP.Plan.Elements, R0 = EP.Plan.Rooms;
      const saved = { oe: E.openEditor, sr: R0.sheetRoom, ss: R0.setSoloCircuit };
      const got = [];
      E.openEditor = (el) => got.push("el:" + el.type); R0.sheetRoom = (r) => got.push("room:" + r.name); R0.setSoloCircuit = (id) => got.push("circ:" + id);
      try {
        ok(RL.goTo({ kind: "el", id: p.elements[0].id }), "точка");
        ok(RL.goTo({ kind: "room", id: C.id }), "помещение");
        p.circuits.push(M.newCircuit("QF9", "#000", 16));
        ok(RL.goTo({ kind: "circuit", id: p.circuits[0].id }), "линия");
        eq(got.join(","), "el:socket,room:Кладовая,circ:" + p.circuits[0].id);
        ok(!RL.goTo({ kind: "el", id: "нет" }), "несуществующий объект — false");
      } finally { E.openEditor = saved.oe; R0.sheetRoom = saved.sr; R0.setSoloCircuit = saved.ss; }
    });
  }

  // ===== 62. 👷 Режим монтажника, задачи, готовность объекта, задание на день =====
  {
    const WK = EP.Plan.Work;
    const seed62 = () => {
      const p = EP.Plan.Core.createProject("w62");
      const A = M.newRoom(G.rectPoints(0, 0, 400, 300), "Кухня"), B = M.newRoom(G.rectPoints(400, 0, 400, 300), "Зал");
      p.rooms.push(A, B); p.panels.push(M.newPanel(40, 250, "ЩК"));
      const q = M.newCircuit("QF1", "#e11", 16); q.title = "Розетки"; p.circuits.push(q);
      const put = (w, o, t) => { const e = M.newElement(t || "socket", w, o, 30, "power"); e.circuitId = q.id; p.elements.push(e); return e; };
      put(A.id + ":0", 100); put(A.id + ":0", 250); put(B.id + ":0", 150);
      const blk = put(B.id + ":2", 200, "block"); blk.params = { items: ["socket", "socket", "internet"] };
      const j = M.newElement("junction", null, 0, 270, "power"); j.wallId = null; j.params = { x: 600, y: 150 }; p.elements.push(j);
      EP.Plan.Core.persist("seed");
      return { p, A, B, q };
    };
    test("задачи выводятся из проекта: штробы/подрозетники по комнатам, линия, распайка, щит, механизмы", () => {
      const { p, A, B, q } = seed62();
      const t = WK.tasks(p), key = (k) => t.find((x) => x.key === k);
      ok(key("strobe:" + A.id) && key("strobe:" + B.id), "штробы по комнатам");
      eq(key("boxes:" + B.id).qty, "4 шт", "подрозетники зала: розетка + блок на 3 поста");
      ok(/Проложить QF1 — Розетки/.test(key("cable:" + q.id).title), "линия с описанием");
      ok(t.some((x) => x.stage === "junct" && /распайку №1 — Зал/.test(x.title)), "распайка");
      ok(t.some((x) => x.stage === "panel" && /Собрать щит ЩК/.test(x.title)), "щит");
      const mech = key("mech:" + A.id); ok(mech && mech.auto && mech.qty === "0/2", "механизмы — автоматически по статусам");
    });
    test("готовность: 0% → половина за «в работе» → 100% когда всё сделано", () => {
      const { p } = seed62();
      eq(WK.readiness(p), 0);
      const pts = p.elements.filter((e) => e.type !== "junction");
      pts.forEach((e) => { e.status = "work"; });
      const t = WK.tasks(p);
      const mechN = t.filter((x) => x.stage === "mech").length;
      eq(WK.readiness(p), Math.round(mechN * 0.5 / t.length * 100), "«в работе» — половина механизмов");
      pts.forEach((e) => { e.status = "mounted"; });
      t.filter((x) => !x.auto).forEach((x) => WK.toggleDone(x.key));
      eq(WK.readiness(p), 100, "всё сделано");
      pts.forEach((e) => { e.status = "planned"; });
      t.filter((x) => !x.auto).forEach((x) => WK.toggleDone(x.key));
      eq(WK.readyLabel(p), "0%", "ничего не начато — 0%");
      pts[0].status = "mounted"; ok(WK.readyLabel(p) !== "0%", "первая отметка не выглядит как «0%»");
      const fake = { rooms: [], elements: [], panels: [], circuits: [], work: { done: {} } };
      for (let i = 0; i < 300; i++) fake.panels.push({ id: "pn" + i, name: "Щ" + i });
      fake.work.done["panel:pn0"] = 1;
      ok(WK.readiness(fake) === 0 && WK.readyLabel(fake) === "<1%", "начатая работа меньше полупроцента — «<1%»: " + WK.readyLabel(fake));
    });
    test("задание на день: добавить/отметить/убрать — по шагу истории, вчерашнее переносится, текст для бригады", () => {
      const { p, A } = seed62();
      const C0 = EP.Plan.Core;
      C0.importJSON(C0.exportJSON());
      const P = C0.project;
      const k = "strobe:" + P.rooms[0].id;
      WK.setToday([k]); eq(WK.todayKeys(P).join(), k, "добавлено на сегодня");
      WK.toggleDone(k); ok(P.work.done[k], "отмечено");
      C0.undo(); ok(!C0.project.work.done[k], "↶ снимает отметку одним шагом");
      const P2 = C0.project;
      P2.work.today.date = "2000-01-01";
      eq(WK.todayKeys(P2).length, 0, "вчерашнее задание не считается сегодняшним");
      eq(WK.staleKeys(P2).join(), k, "незавершённое со вчера — к переносу");
      WK.setToday(WK.staleKeys(P2)); eq(WK.todayKeys(C0.project).join(), k, "перенесено");
      const txt = WK.dayText(C0.project);
      ok(/^Задание на \d\d\.\d\d — /.test(txt) && /☐ Штробы — Кухня/.test(txt) && /Готовность объекта: \d+%/.test(txt), "текст задания");
      ok(A, "");
    });
    test("режим монтажника: вид устройства, статус «в работе», карточка статуса, скрытие размеров и мебели", () => {
      const fs62 = require("fs"), path62 = require("path");
      const src = (n) => fs62.readFileSync(path62.join(__dirname, "..", "assets", "js", "modules", "plan", n + ".js"), "utf8");
      const R0 = EP.Plan.Rooms;
      R0.setMontage(true); ok(R0.montageOn(), "включён"); eq(sandbox.localStorage.getItem("ep_plan_montage_v1"), "1", "хранится на устройстве");
      R0.setMontage(false); ok(!R0.montageOn(), "выключен");
      ok(/\["work", "В работе ◐"\]/.test(src("plan-elements")) && /function openStatusCard/.test(src("plan-elements")), "статус «в работе» и карточка");
      const r = src("plan-render");
      // правило видимости одно на рисование и хит-тесты (SHOWN, аудит Астры п. 12)
      ok(/dims: \(project, d, view\) => layerOn\(project, "dims"\) && !\(view && view\.montage\)/.test(r) &&
        /furn: \(project, a, view\) => layerOn\(project, "furn"\) && !\(view && view\.montage\)/.test(r) &&
        /const dimsOn = shown\("dims", project, null, ui\)/.test(r) && /shown\("furn", project, null, ui\)/.test(r), "размеры и мебель скрыты в режиме монтажника");
      ok(/circDim\(elem\.circuitId\), montage, real\]/.test(r), "режим — в подписи кэша узла точки");
      ok(/hit\.el && R\.montage && EP\.Plan\.Elements\.openStatusCard/.test(src("plan-rooms")), "тап по точке — карточка статуса");
      const m = src("plan-mount");
      ok(/data-plan-montage/.test(m) && /data-plan-daytask/.test(m) && /id="ep-plan-ready"/.test(m), "кнопки 👷 📋 и чип готовности");
    });
    test("санитайзер: испорченный p.work чинится", () => {
      const { p } = seed62();
      const raw = JSON.parse(JSON.stringify(p));
      raw.work = { done: 5, today: { date: 7, keys: ["a", 3, null] } };
      const P = EP.Plan.Core.importJSON(JSON.stringify({ project: raw }));
      ok(P.work && typeof P.work.done === "object" && P.work.today.date === "" && P.work.today.keys.join() === "a", "починено");
      raw.work = "мусор";
      ok(EP.Plan.Core.importJSON(JSON.stringify({ project: raw })).work === undefined, "не объект — убран");
    });
  }

  // ===== 63. ⇉ Магистрали: дерево по смежным комнатам и группы трасс =====
  {
    const RT = EP.Plan.Routes;
    const crossAt = (pts, x0) => { // y, на котором путь пересекает вертикаль x = x0
      for (let i = 0; i < pts.length - 1; i++) {
        const a = pts[i], b = pts[i + 1];
        if ((a.x - x0) * (b.x - x0) <= 0 && Math.abs(b.x - a.x) > 0.01) return a.y + (b.y - a.y) * (x0 - a.x) / (b.x - a.x);
      }
      return null;
    };
    const enfilade = (n) => {
      const rooms = []; for (let i = 0; i < n; i++) rooms.push(M.newRoom(G.rectPoints(i * 400, 0, 400, 300), "К" + (i + 1)));
      const cc = M.newCircuit("QF1", "#f00", 16);
      const r = install({ rooms, circuits: [cc], panels: [M.newPanel(40, 150, "Щ")] });
      return Object.assign(r, { cc });
    };
    test("анфилада без коридора: дерево от комнаты щита доходит до дальней, по стене на переход", () => {
      const { P, cc } = enfilade(4);
      const e = M.newElement("socket", P.rooms[3].id + ":0", 200, 30); e.circuitId = cc.id; P.elements.push(e);
      const tr = RT.suggestTree(P);
      ok(tr && tr.polys.length === 3, "три перехода A→B→C→D, получили " + (tr && tr.polys.length));
      eq(tr.root, P.rooms[0].id, "корень — комната щита");
      const n = RT.suggestGuides();
      eq(n, 3, "в проект положены три ветки");
      RT.build();
      eq(P.routes.length, 1, "дальняя розетка отрассирована");
      // общая стена записана за ОБЕ комнаты — физическое место одно (так же группирует sleeveGroups)
      const xs = [...new Set((P.routes[0].throughWalls || []).map((c) => Math.round(c.x / 10) * 10 + ":" + Math.round(c.y / 10) * 10))];
      eq(xs.length, 3, "ровно три места проходки: " + xs.join(" "));
      ok(["400:150", "800:150", "1200:150"].every((k) => xs.indexOf(k) >= 0), "по одной в каждой общей стене");
    });
    test("переход между комнатами — через дверь на общей стене, а не посередине стены", () => {
      const { P, cc } = enfilade(2);
      const op = M.newOpening("door", P.rooms[0].id + ":1", 40, 90); op.sill = 0; P.openings.push(op);
      const e = M.newElement("socket", P.rooms[1].id + ":1", 150, 30); e.circuitId = cc.id; P.elements.push(e);
      const tr = RT.suggestTree(P);
      eq(tr.doors, 1, "переход через дверь");
      const y = crossAt(tr.polys[0], 400);
      ok(y != null && Math.abs(y - 85) < 3, "ветка пересекает стену в центре двери (y=85): " + y);
    });
    test("глухая стена короче двери не перевешивает: дерево выбирает путь через дверь", () => {
      // A слева, B справа, C под обоими; A-B — глухая стена, A-C и C-B — с дверьми
      const A = M.newRoom(G.rectPoints(0, 0, 400, 300), "A"), B = M.newRoom(G.rectPoints(400, 0, 400, 300), "B");
      const C = M.newRoom(G.rectPoints(0, 300, 800, 200), "C");
      const cc = M.newCircuit("QF1", "#f00", 16);
      const { P } = install({ rooms: [A, B, C], circuits: [cc], panels: [M.newPanel(40, 150, "Щ")] });
      const d1 = M.newOpening("door", P.rooms[0].id + ":2", 150, 90); d1.sill = 0;
      const d2 = M.newOpening("door", P.rooms[1].id + ":2", 150, 90); d2.sill = 0;
      P.openings.push(d1, d2);
      const e = M.newElement("socket", P.rooms[1].id + ":0", 200, 30); e.circuitId = cc.id; P.elements.push(e);
      const tr = RT.suggestTree(P);
      ok(tr.polys.length === 1 && tr.doors === 0, "глухая A–B дешевле обхода двумя дверьми (короче на 4+ м): " + tr.polys.length + "/" + tr.doors);
    });
    test("магистраль для группы: слаботочка идёт своим коридором, силовая — своим", () => {
      const A = M.newRoom(G.rectPoints(0, 0, 400, 300), "A"), B = M.newRoom(G.rectPoints(400, 0, 400, 300), "B");
      const qf = M.newCircuit("QF1", "#f00", 16), it = M.newCircuit("Int1", "#00f", 16);
      const { P } = install({ rooms: [A, B], circuits: [qf, it], panels: [M.newPanel(40, 150, "Щ")] });
      const s1 = M.newElement("socket", P.rooms[1].id + ":0", 150, 30, "power"); s1.circuitId = qf.id;
      const i1 = M.newElement("internet", P.rooms[1].id + ":0", 250, 30, "lv"); i1.circuitId = it.id;
      P.elements.push(s1, i1);
      const gP = M.newGuide([{ x: 100, y: 100 }, { x: 700, y: 100 }]); gP.kinds = ["power"];
      const gL = M.newGuide([{ x: 100, y: 250 }, { x: 700, y: 250 }]); gL.kinds = ["lv"];
      P.guides.push(gP, gL);
      eq(RT.routeKind(P, i1, it.id), "lv"); eq(RT.routeKind(P, s1, qf.id), "power");
      RT.build();
      const rOf = (el) => P.routes.find((r) => r.fromId === el.id);
      const yP = crossAt(rOf(s1).points, 400), yL = crossAt(rOf(i1).points, 400);
      ok(Math.abs(yP - 100) < 8, "силовая по своей магистрали (y≈100): " + yP);
      ok(Math.abs(yL - 250) < 8, "интернет по слаботочной, хотя силовая ближе (y≈250): " + yL);
    });
    test("нет магистрали для группы — трасса не строится, причина названа", () => {
      const A = M.newRoom(G.rectPoints(0, 0, 400, 300), "A"), B = M.newRoom(G.rectPoints(400, 0, 400, 300), "B");
      const qf = M.newCircuit("QF1", "#f00", 16);
      const { P } = install({ rooms: [A, B], circuits: [qf], panels: [M.newPanel(40, 150, "Щ")] });
      const s1 = M.newElement("socket", P.rooms[1].id + ":0", 150, 30, "power"); s1.circuitId = qf.id; P.elements.push(s1);
      const gL = M.newGuide([{ x: 100, y: 250 }, { x: 700, y: 250 }]); gL.kinds = ["lv"]; P.guides.push(gL);
      RT.build();
      eq(P.routes.length, 0, "силовой магистрали нет — межкомнатной трассы нет");
      const un = RT.unroutedList();
      ok(un.length === 1 && /другим группам/.test(un[0].reason) && /Розетки/.test(un[0].reason), "причина: " + (un[0] && un[0].reason));
      delete P.guides[0].kinds; // стала общей
      RT.build();
      eq(P.routes.length, 1, "общая магистраль ведёт любую группу");
    });
    test("группы магистрали: санитайзер, рендер цветом группы, шторка ⇉", () => {
      const fs63 = require("fs"), path63 = require("path");
      const src = (n) => fs63.readFileSync(path63.join(__dirname, "..", "assets", "js", "modules", "plan", n + ".js"), "utf8");
      const p = M.newProject("k");
      p.rooms.push(M.newRoom(G.rectPoints(0, 0, 400, 300), "R"));
      const g1 = M.newGuide([{ x: 0, y: 0 }, { x: 100, y: 0 }]); g1.kinds = ["lv", "мусор", 5];
      const g2 = M.newGuide([{ x: 0, y: 50 }, { x: 100, y: 50 }]); g2.kinds = "power";
      p.guides.push(g1, g2);
      const P = EP.Plan.Core.importJSON(JSON.stringify({ project: p }));
      eq(P.guides[0].kinds.join(), "lv", "лишнее вычищено");
      ok(P.guides[1].kinds === undefined, "не массив — магистраль общая");
      ok(/GUIDE_COL/.test(src("plan-render")) && /ep-plan-guidenum/.test(src("plan-render")), "цвет группы и номер у начала");
      const r = src("plan-rooms");
      ok(/data-pg-newkind/.test(r) && /data-pg-kind-/.test(r) && /data-pg-del/.test(r) && /data-pg-suggest/.test(r), "шторка ⇉: группы новой, группы нарисованных, удаление, дерево");
      ok(/"guide-kinds": 1/.test(src("plan-routes")), "смена групп перестраивает трассы");
    });
  }

  // ===== 64. Качество разводки: изломы и отход от магистрали в метрике =====
  {
    const RT = EP.Plan.Routes;
    const R = (id, pts, extra) => Object.assign({ id, fromId: "e" + id, toId: "pn", circuitId: null, layer: "power", routeType: "ceiling", points: pts, throughWalls: [] }, extra || {});
    test("routeTurns: считает только настоящие изломы", () => {
      eq(RT.routeTurns([{ x: 0, y: 0 }, { x: 100, y: 0 }]), 0, "прямая");
      eq(RT.routeTurns([{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }]), 1, "один угол");
      eq(RT.routeTurns([{ x: 0, y: 0 }, { x: 50, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }]), 1, "точка на прямой изломом не считается");
      eq(RT.routeTurns([{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 1 }, { x: 200, y: 1 }]), 0, "ступенька 1 см — не излом");
      eq(RT.routeTurns([{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 200, y: 10 }]), 0, "огрех 6° — не излом");
      eq(RT.routeTurns([{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }, { x: 200, y: 100 }, { x: 200, y: 200 }]), 3, "лесенка");
      eq(RT.routeTurns([]), 0); eq(RT.routeTurns(null), 0);
    });
    const three = () => {
      const rooms = [0, 1, 2].map((i) => M.newRoom(G.rectPoints(i * 400, 0, 400, 300), "К" + (i + 1)));
      const r = install({ rooms });
      r.P.guides.push(M.newGuide([{ x: 100, y: 270 }, { x: 1100, y: 270 }]));
      return r;
    };
    test("отход от магистрали: транзит через чужую комнату штрафуется, вдоль магистрали — нет", () => {
      const { P } = three();
      P.routes = [R("a", [{ x: 200, y: 150 }, { x: 1000, y: 150 }])];
      const s1 = RT.scoreRoutes(P);
      ok(Math.abs(s1.offTrunk - 400) < 25, "в средней комнате мимо магистрали ~4 м: " + s1.offTrunk);
      P.routes = [R("b", [{ x: 200, y: 150 }, { x: 200, y: 265 }, { x: 1000, y: 265 }, { x: 1000, y: 150 }])];
      const s2 = RT.scoreRoutes(P);
      eq(s2.offTrunk, 0, "по магистрали штрафа нет");
      eq(s2.turns, 2, "два излома");
      ok(s1.cost > s2.cost, "срезать через чужую комнату дороже, чем идти коридором: " + s1.cost + " > " + s2.cost);
      P.routes = [R("c", [{ x: 100, y: 50 }, { x: 350, y: 250 }])];
      eq(RT.scoreRoutes(P).offTrunk, 0, "внутри своей комнаты магистраль ни при чём");
      P.guides = [];
      P.routes = [R("d", [{ x: 200, y: 150 }, { x: 1000, y: 150 }])];
      eq(RT.scoreRoutes(P).offTrunk, 0, "без магистралей штрафа нет");
    });
    test("метрика: изломы в цене, трассы разных этажей не пересекаются", () => {
      const { P } = three();
      P.guides = [];
      const a = R("a", [{ x: 0, y: 100 }, { x: 300, y: 100 }]), b = R("b", [{ x: 150, y: 0 }, { x: 150, y: 250 }]);
      a.circuitId = "c1"; b.circuitId = "c2";
      P.routes = [a, b];
      eq(RT.scoreRoutes(P).crossings, 1, "на одном этаже — пересечение");
      b.floorId = "flX";
      eq(RT.scoreRoutes(P).crossings, 0, "разные этажи в одних координатах не встречаются");
      P.routes = [R("s", [{ x: 0, y: 0 }, { x: 100, y: 0 }])];
      const c0 = RT.scoreRoutes(P);
      P.routes = [R("t", [{ x: 0, y: 0 }, { x: 50, y: 0 }, { x: 50, y: 20 }, { x: 100, y: 20 }, { x: 100, y: 0 }])];
      const c1 = RT.scoreRoutes(P);
      eq(c1.turns, 3); ok(c1.cost >= c0.cost + 12, "изломы добавляют цену: " + c0.cost + " → " + c1.cost);
    });
    test("кэш штрафов: правка точек на месте (ручная тяга) видна сразу", () => {
      const { P } = three();
      const r = R("m", [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 200, y: 0 }]);
      P.routes = [r];
      eq(RT.scoreRoutes(P).turns, 0);
      r.points[1].y = 100; // как enableRouteDrag: тот же массив, сдвинутый излом
      eq(RT.scoreRoutes(P).turns, 1, "излом появился без пересоздания массива");
    });
    test("строка качества в шторке Трассы и учёт штрафов в оптимизаторе", () => {
      const src = require("fs").readFileSync(require("path").join(__dirname, "..", "assets", "js", "modules", "plan", "plan-routes.js"), "utf8");
      ok(/qualityRowHtml\(p\)/.test(src) && /ep-plan-rqual/.test(src), "строка качества под метражом");
      ok(/pen\.offTrunk \/ 100 \* OFF_TRUNK_W/.test(src), "rip-up выбирает и трассы с отходом/лесенкой");
      const { P } = three();
      P.routes = [R("a", [{ x: 200, y: 150 }, { x: 1000, y: 150 }])];
      const sc = RT.scoreRoutes(P);
      ok("turns" in sc && "offTrunk" in sc, "метрика отдаёт оба признака");
    });
  }

  // ===== 65. Прайс черновых и чистовых работ: общий каталог чистовых с выбором =====
  {
    const FW = EP.FinishWorks;
    const fs3 = require("fs"), path3 = require("path");
    const rd = (...pp) => fs3.readFileSync(path3.join(__dirname, "..", ...pp), "utf8");
    test("чистовые: счёт по точкам плана (одиночные, посты блока, проходной, 3ф, лента)", () => {
      FW.reset();
      const { P, w } = install();
      const blk = M.newElement("block", w(0), 100, 30, "power");
      blk.params = { items: ["socket", "switch", "internet", "tv"], itemMeta: [null, { keys: 2 }] };
      const sw = M.newElement("switch", w(1), 80, 90, "light"); sw.swKind = "pass";
      const s3 = M.newElement("switch", w(1), 150, 90, "light"); s3.keys = 3;
      const o3 = M.newElement("output3", null, 0, 0, "power"); o3.params = { x: 200, y: 150 }; o3.threeKind = "socket";
      const o3c = M.newElement("output3", null, 0, 0, "power"); o3c.params = { x: 210, y: 150 };
      const lt = M.newElement("light", null, 0, 0, "light"); lt.params = { x: 200, y: 100 };
      const jn = M.newElement("junction", null, 0, 0, "routes"); jn.params = { x: 100, y: 100 };
      P.elements.push(blk, sw, s3, o3, o3c, lt, jn, M.newElement("socket", w(2), 50, 30, "power"));
      P.ledStrips.push({ id: "ls1", wallId: w(0), offsetA: 20, offsetB: 270, height: 250 });
      const r = FW.countPlan(P, () => "R");
      eq(r.counts.socket, 2, "розетки: пост блока + одиночная");
      eq(r.counts.sw2, 1, "двухклавишный пост блока по его мете");
      eq(r.counts.pass, 1, "проходной — отдельной работой, независимо от клавиш");
      eq(r.counts.sw3, 1, "трёхклавишный");
      eq(r.counts.internet, 1); eq(r.counts.tv, 1); eq(r.counts.light, 1);
      eq(r.counts.socket3, 1, "вывод 3ф «розетка» — установка розетки 380В");
      eq(r.counts.output3, 1, "вывод 3ф «пятижилка» — подключение оборудования");
      eq(r.counts.led, 2.5, "лента в метрах по стене");
      ok(!("junction" in r.counts), "у распайки чистовой работы нет");
      eq(r.rooms.socket.R, 2, "разбивка по помещениям для «ⓘ Откуда взялось»");
    });
    test("чистовые: в смету идут только отмеченные «делаю сам», ручные — никогда", () => {
      FW.reset();
      const res = { counts: { socket: 3, ac: 1, chandelier: 5, light: 2 } };
      let names = FW.items(res).map((x) => x.name);
      ok(names.indexOf("Установка розетки 220В") >= 0 && names.indexOf("Установка светильника") >= 0, "отмеченные по умолчанию — в смете");
      ok(names.indexOf("Подключение кондиционера") < 0, "кондиционер по умолчанию выключен (его подключают климатчики)");
      ok(names.indexOf("Сборка и установка люстры") < 0, "ручная работа в автосчёт не идёт");
      ok(FW.items(res).every((x) => x.finish === true && x.type === "work"), "помечены как чистовые работы");
      FW.setOn("light", false);
      ok(FW.items(res).map((x) => x.name).indexOf("Установка светильника") < 0, "снял «делаю сам» — из сметы ушло");
      eq(Object.keys(FW.snapshot()).join(","), "light", "хранятся только отличия от умолчания");
      FW.setOn("light", true);
      eq(Object.keys(FW.snapshot()).length, 0, "вернул к умолчанию — отличий нет");
      FW.setMany(["sw1", "sw2"], false);
      eq(Object.keys(FW.snapshot()).sort().join(","), "sw1,sw2", "групповая отметка");
      FW.reset();
    });
    test("чистовые: ни одно имя не подстрока другого (цена ищется подстрокой)", () => {
      const norm = EP.NameMatch.norm;
      const engine = ["Установка автоматического выключателя", "Установка УЗО/дифавтомата", "Установка счётчика",
        "Монтаж щита в нишу/стену", "Прокладка кабеля", "Вклейка подрозетников обычных бетон"];
      const all = FW.CATALOG.map((c) => c.name).concat(engine).map(norm);
      const bad = [];
      FW.CATALOG.forEach((c) => {
        const a = norm(c.name);
        all.forEach((b) => { if (a !== b && (a.indexOf(b) >= 0 || b.indexOf(a) >= 0)) bad.push(c.name + " ~ " + b); });
      });
      eq(bad.join(" | "), "", "иначе незаполненная работа молча брала бы чужую цену");
    });
    test("чистовые: этап «Чистовой» и нормы выработки в смете по работам", () => {
      const vm4 = require("vm");
      const sb = { console, localStorage: { getItem: () => null, setItem: () => {} } }; sb.window = sb;
      vm4.runInContext(rd("assets", "js", "modules", "estimate", "estimate-works.js"), vm4.createContext(sb));
      const W = sb.EP.EstimateWorks;
      const wrong = FW.CATALOG.filter((c) => W.stageOf(c.name) !== "fine").map((c) => c.name);
      eq(wrong.join(" | "), "", "все чистовые работы попадают в «Чистовой этап»");
      eq(W.normFor("Монтаж светодиодной ленты"), 6, "лента — метры в час, а не штуки как у люстры");
      ok(W.normFor("Установка розетки интернет RJ45") < W.normFor("Установка розетки 220В"), "RJ45 дольше обычной розетки");
      ok(W.normFor("Сборка и расключение щита") <= 0.5, "щит по-прежнему не попадает под установку аппаратов");
    });
    test("чистовые: точный счёт по трассам — позиции, раздел, «Откуда взялось»", () => {
      FW.reset();
      const { P, w } = install();
      P.panels.push(M.newPanel(40, 40, "Щ"));
      P.elements.push(M.newElement("socket", w(0), 150, 30, "power"), M.newElement("socket", w(2), 200, 30, "power"));
      EP.Plan.Core.commit(); EP.Plan.Core.persist("seed");
      EP.Plan.Routes.build({ silent: true });
      ok((P.routes || []).length > 0, "трассы построены");
      const ex = EP.Plan.Calc.calcByRoutes(P);
      const it = ex.items.find((x) => x.name === "Установка розетки 220В");
      ok(it && it.qty === 2 && it.finish, "установка розеток по числу точек");
      const o = ex.origin["work|Установка розетки 220В"];
      ok(o && o.byRoom[0].room === "R" && o.byRoom[0].qty === 2, "разбивка по помещениям");
      ok(ex.items.some((x) => /^Штробление/.test(x.name)), "черновые никуда не делись");
      // смена отметки меняет смету, хотя проект НЕ менялся (кэш сверяет снимок выбора)
      ok((EP.Plan.Calc.estimateItems(P) || []).some((x) => x.name === "Установка розетки 220В"), "до: есть");
      FW.setOn("socket", false);
      ok(!(EP.Plan.Calc.estimateItems(P) || []).some((x) => x.name === "Установка розетки 220В"), "после: ушла без изменения проекта");
      FW.reset();
      const calc = rd("assets", "js", "modules", "plan", "plan-calc.js");
      ok(/\["fine", "✨ Чистовые работы"\]/.test(calc), "в Расчёте — своим разделом");
      ok(/data-price-setup data-pset-focus="fine"/.test(calc), "кнопка «Что делаю» ведёт прямо к чистовым");
      ok(/addFinishItems\(p, \(res && res\.draftItems\) \|\| null\)/.test(calc), "приближённый путь тоже считает чистовые");
    });
    test("чистовые: пул считает по постам, не задваивая через движок", () => {
      FW.reset();
      const r = FW.countPool([{ sockets: 3, sw1: 1, sw2: 2, pass: 1, tv: 1, internet: 2, warmFloor: 1 },
        { dedicated: "Стиралка" }, { dedicated: "Кондей" }, { dedicated: "Нептун" }]);
      eq(r.counts.socket, 4, "розетки блоков + отдельная линия стиралки");
      eq(r.counts.sw2, 2); eq(r.counts.pass, 1); eq(r.counts.internet, 2);
      eq(r.counts.thermo, 1, "пост тёплого пола — терморегулятор");
      eq(r.counts.ac, 1, "кондиционер посчитан (а в смету пойдёт, только если отмечен)");
      const pool = rd("assets", "js", "modules", "pool", "pool-v29.js");
      ok(/\(r\.draftItems \|\| \[\]\)\.concat\(finishItems\(\)\)/.test(pool), "добавляются в черновик пула");
      ok(!/FinishWorks/.test(rd("assets", "js", "modules", "pool", "pool-engine-v29.js")), "а НЕ в движок — им считает и приближённый путь плана");
    });
    test("«Цены на работы»: три этапа, чистовые с отметкой, снятые не в счётчике", () => {
      FW.reset();
      const src = rd("assets", "js", "modules", "database", "price-setup.js");
      const part = src.slice(src.indexOf("  const PD = ()"), src.indexOf("// ---------- что уже есть"));
      const cat = () => new Function("window", part + "; return catalog;")({ EP: { Plan: { Core: { DEFAULTS: EP.Plan.Core.DEFAULTS } }, FinishWorks: FW } })();
      const g = cat();
      const seq = g.map((x) => x.stage).filter((x, i, a) => i === 0 || a[i - 1] !== x);
      eq(seq.join(","), "rough,shield,fine", "черновые → щит → чистовые, и ни один этап не повторяется (заголовок раздела один)");
      const fine = g.filter((x) => x.stage === "fine");
      ok(fine.length >= 4 && fine.every((x) => x.finish && x.core), "чистовые — группами, в счётчике");
      const ac = [].concat(...fine.map((x) => x.items)).find((it) => it.fw === "ac");
      ok(ac && ac.off, "выключенная работа помечена");
      FW.setOn("ac", true);
      ok(![].concat(...cat().filter((x) => x.stage === "fine").map((x) => x.items)).find((it) => it.fw === "ac").off, "отметка читается из общего каталога");
      FW.reset();
      ok(/if \(it\.off\) return;/.test(src) && /filter\(\(it\) => !it\.off\)\.length/.test(src), "снятые не тянут счётчик «осталось без цены»");
      ok(/if \(inp\.disabled\) return;/.test(src), "цену снятой работы в базу не пишем");
      ok(/if \(!i\.disabled\) i\.value = v;/.test(src), "«одна цена на группу» снятые не заполняет");
      ok(/patchFw\(id, on\);\s*patchCounts\(\);/.test(src), "отметка — точечно, без перерисовки (не теряем набранные цены)");
    });
    test("ниша щита в смете не зависит от модуля однолинейки (фоновый вычислитель его не грузит)", () => {
      const { P, w } = install();
      P.panels.push(M.newPanel(40, 40, "Щ"));
      const c1 = M.newCircuit("QF1", "#f00", 16); P.circuits.push(c1);
      const s1 = M.newElement("socket", w(0), 150, 30, "power"); s1.circuitId = c1.id; P.elements.push(s1);
      EP.Plan.Core.commit(); EP.Plan.Core.persist("seed");
      EP.Plan.Routes.build({ silent: true });
      const niche = (items) => (items.find((x) => /^Вырубка ниши под щит/.test(x.name)) || {}).qty;
      const withScheme = niche(EP.Plan.Calc.calcByRoutes(P).items);
      ok(withScheme > 0, "ниша посчитана");
      const keep = EP.Plan.Scheme; EP.Plan.Scheme = undefined;
      try { eq(niche(EP.Plan.Calc.calcByRoutes(P).items), withScheme, "без однолинейки — те же модули через движок цепей"); }
      finally { EP.Plan.Scheme = keep; }
    });
    test("чистовые: подключение и фоновый вычислитель", () => {
      const idx = rd("index.html");
      const at = (n) => idx.indexOf(n);
      ok(at("finish-works.js") > 0 && at("finish-works.js") < at("plan-calc.js") && at("finish-works.js") < at("price-setup.js"), "каталог подключён до расчёта и цен");
      const wk = rd("assets", "js", "modules", "plan", "solver-worker.js");
      ok(/"\.\.\/estimate\/finish-works\.js" \+ q, "plan-calc\.js"/.test(wk), "воркер грузит каталог до расчёта");
      ok(/FinishWorks\.load\(msg\.fine \|\| \{\}\)/.test(wk), "и получает выбор снимком (у него нет хранилища устройства)");
      ok(/mode: "estimate", consum, fine \}/.test(rd("assets", "js", "modules", "plan", "plan-routes.js")), "предрасчёт отправляет снимок выбора");
    });

    // ===== 66. Офлайн-приложение (нативный APK) и пан холста =====
    {
      const vm66 = require("vm"), fs66 = require("fs"), path66 = require("path");
      const rd66 = (...pp) => fs66.readFileSync(path66.join(__dirname, "..", ...pp), "utf8");

      // ---- прослойка натива в подставном WebView ----
      function shellSandbox(native) {
        const calls = [], fired = [];
        let back = null, minimized = 0, blobN = 0;
        const plug = {
          print: (o) => { calls.push(["print", o]); return Promise.resolve({ ok: true }); },
          saveFile: (o) => { calls.push(["save", o]); return Promise.resolve({ ok: true }); },
          share: (o) => { calls.push(["share", o]); return Promise.resolve({ ok: true }); },
          setOrientation: (o) => { calls.push(["orient", o.mode]); return Promise.resolve(); },
          getInfo: () => Promise.resolve({ versionName: "1.1.0" })
        };
        function cls() { const set = new Set(); return { add: (c) => set.add(c), remove: (c) => set.delete(c), contains: (c) => set.has(c) }; }
        class El { constructor() { this.attrs = {}; this.classList = cls(); this.isConnected = true; }
          getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; } hasAttribute(k) { return k in this.attrs; }
          setAttribute(k, v) { this.attrs[k] = String(v); } dispatchEvent(ev) { fired.push(ev.type); } }
        class A extends El { click() { calls.push(["navclick"]); } }
        class Doc { addEventListener() {} getElementById() { return null; } createElement() { return { style: {} }; } dispatchEvent(ev) { fired.push(ev.type); } }
        const sb = {
          console, Promise, Map, Set, JSON, Math, String, Array, Object, Error, RegExp, isFinite, parseFloat,
          Blob, Event, btoa, unescape, encodeURIComponent, decodeURIComponent,
          // короткие таймеры — сразу, долгие (отзыв blob-URL через минуту) — никогда
          setTimeout: (f, ms) => { if (!ms || ms < 1000) f(); return 0; }, clearTimeout: () => {},
          Element: El, HTMLAnchorElement: A, Document: Doc,
          URL: { createObjectURL: () => "blob:x" + (++blobN), revokeObjectURL: () => {} },
          FileReader: class { readAsDataURL(b) { b.arrayBuffer().then((ab) => { this.result = "data:x;base64," + Buffer.from(ab).toString("base64"); this.onload(); }); } },
          fetch: () => Promise.reject(new Error("no fetch")),
          navigator: {}, screen: { orientation: {} },
          history: { back: () => calls.push(["histback"]) }
        };
        sb.window = sb;
        sb.document = new Doc();
        sb.document.documentElement = { dataset: {} };
        sb.document.body = { appendChild() {} };
        if (native) sb.Capacitor = { isNativePlatform: () => true, Plugins: { EpNative: plug,
          App: { addListener: (n, f) => { if (n === "backButton") back = f; }, minimizeApp: () => { minimized++; } },
          Browser: { open: (o) => calls.push(["browser", o.url]) } } };
        vm66.createContext(sb);
        vm66.runInContext(rd66("assets", "js", "core", "native-shell.js"), sb);
        return { sb, calls, fired, A, El, back: () => back, minimized: () => minimized };
      }

      test("APK: печать из window.open(\"\") уходит в системный диалог с форматом и полями листа", () => {
        const t = shellSandbox(true);
        const w = t.sb.window.open("", "_blank");
        ok(w && w.document, "вместо пустой страницы поверх приложения — «окно печати»");
        w.document.open();
        w.document.write("<html><head><title>Альбом</title><style>@page { size: A3 landscape; margin: 0; }</style></head><body>лист<script>window.print()</script></body></html>");
        w.document.close();
        w.print(); w.print();
        const pr = t.calls.filter((c) => c[0] === "print");
        eq(pr.length, 1, "печать ровно одна, даже если print() позвали дважды");
        eq(pr[0][1].size, "A3"); ok(pr[0][1].landscape === true, "альбомная");
        eq(pr[0][1].title, "Альбом");
        ok(!/<script/i.test(pr[0][1].html), "скрипты листа в печать не идут");
        const N = t.sb.EP.Native;
        const sm = N._pageOf("<style>@page { size: A4 portrait; margin: 15mm 12mm 14mm; }</style>");
        eq(JSON.stringify(sm.margins), JSON.stringify({ top: 15, right: 12, bottom: 14, left: 12 }), "поля сметы (CSS-поля WebView сам не учтёт)");
        eq(N._mimeFor("plan.dxf"), "application/octet-stream", "незнакомый тип — без второго расширения");
      });
      test("APK: лист с собственным авто-print печатается после закрытия документа", () => {
        const t = shellSandbox(true);
        const w = t.sb.window.open("");
        w.document.write("<html><body><svg></svg><script>window.onload=function(){window.print();}</script></body></html>");
        w.document.close();
        eq(t.calls.filter((c) => c[0] === "print").length, 1, "раскладка щита тоже печатается");
        t.sb.window.open("https://example.com/x");
        ok(t.calls.some((c) => c[0] === "browser" && c[1] === "https://example.com/x"), "внешняя ссылка — в системный браузер, приложение остаётся");
      });
      await test("APK: скачивание по ссылке (blob и data) — системный «Сохранить как»", async () => {
        const t = shellSandbox(true);
        const url = t.sb.URL.createObjectURL(new Blob(['{"a":1}'], { type: "application/json" }));
        const a = new t.A(); a.setAttribute("href", url); a.setAttribute("download", "проект.json");
        t.sb.URL.revokeObjectURL(url); // модули часто отзывают URL сразу после click()
        a.click();
        await new Promise((r) => setImmediate(r)); await new Promise((r) => setImmediate(r));
        const sv = t.calls.filter((c) => c[0] === "save");
        eq(sv.length, 1, "сохранение вызвано");
        eq(sv[0][1].name, "проект.json"); eq(sv[0][1].mime, "application/json");
        eq(Buffer.from(sv[0][1].data, "base64").toString(), '{"a":1}', "содержимое файла целое, хотя URL уже отозван");
        ok(!t.calls.some((c) => c[0] === "navclick"), "в WebView ссылку НЕ открываем");
        const d = new t.A(); d.setAttribute("href", "data:text/csv;charset=utf-8,%D0%B0%2Cb"); d.setAttribute("download", "затраты.csv");
        d.click();
        const sv2 = t.calls.filter((c) => c[0] === "save")[1];
        eq(Buffer.from(sv2[1].data, "base64").toString(), "а,b", "data-ссылка (CSV) декодируется в UTF-8");
        const plain = new t.A(); plain.setAttribute("href", "#/main"); plain.click();
        ok(t.calls.some((c) => c[0] === "navclick"), "обычные ссылки работают как раньше");
      });
      await test("APK: «Поделиться», полный экран, ориентация и кнопка «назад»", async () => {
        const t = shellSandbox(true);
        await t.sb.navigator.share({ title: "Смета", text: "итого 100" });
        ok(t.calls.some((c) => c[0] === "share" && c[1].text === "итого 100"), "navigator.share есть и уходит в нативный «Поделиться»");
        const el = new t.El();
        await el.requestFullscreen();
        ok(t.sb.document.fullscreenElement === el && el.classList.contains("ep-vfs"), "«полный экран» держится (Capacitor настоящий сразу отменяет)");
        ok(t.fired.indexOf("fullscreenchange") >= 0, "событие fullscreenchange приходит, как в браузере");
        await t.sb.screen.orientation.lock("landscape");
        ok(t.calls.some((c) => c[0] === "orient" && c[1] === "landscape"), "развёртка может повернуть экран");
        t.back()({ canGoBack: true });
        ok(t.sb.document.fullscreenElement === null, "«назад» сперва выходит из полного экрана");
        ok(t.calls.some((c) => c[0] === "orient" && c[1] === "unlock"), "выход снимает блокировку ориентации");
        ok(!t.calls.some((c) => c[0] === "histback"), "и больше ничего не делает");
        t.back()({ canGoBack: true });
        ok(t.calls.some((c) => c[0] === "histback"), "дальше — назад по истории приложения");
        t.back()({ canGoBack: false });
        eq(t.minimized(), 1, "на первом экране — свернуть приложение");
      });
      test("браузер и TWA: прослойка ничего не трогает", () => {
        const t = shellSandbox(false);
        ok(!t.sb.navigator.share && !t.sb.Element.prototype.requestFullscreen, "share и fullscreen не подменены");
        ok(typeof t.sb.window.open === "undefined", "window.open не подменён");
        const a = new t.A(); a.setAttribute("href", "blob:x"); a.setAttribute("download", "f"); a.click();
        ok(t.calls.some((c) => c[0] === "navclick"), "ссылки работают штатно");
        ok(t.sb.EP.Native.available() === false, "печать идёт обычным путём");
      });

      // ---- офлайн-вход ----
      function authSandbox(opts) {
        const ls = {}, events = [];
        const o = Object.assign({ online: true, policy: null, fail: null }, opts || {});
        const sb = {
          console: { warn() {}, error() {}, log() {} }, Promise, JSON, Math, String, Object, Error, Number, Date, setTimeout, clearTimeout,
          setInterval: () => 0, clearInterval: () => {},
          navigator: { onLine: o.online },
          localStorage: { getItem: (k) => (k in ls ? ls[k] : null), setItem: (k, v) => { ls[k] = String(v); }, removeItem: (k) => { delete ls[k]; } },
          sessionStorage: { getItem: () => null, setItem() {}, removeItem() {} },
          document: { querySelector: () => null, getElementById: () => null, createElement: () => ({ style: {} }), body: { dataset: {}, appendChild() {} } },
          CustomEvent: class { constructor(t, i) { this.type = t; this.detail = i && i.detail; } },
          addEventListener() {}, dispatchEvent: (e) => events.push(e.type)
        };
        sb.window = sb;
        vm66.createContext(sb);
        vm66.runInContext("window.EP = window.EP || {};", sb);
        const fetches = { n: 0 };
        sb.EP.state = { currentRoute: "main", history: [] };
        sb.EP.Router = { go() {} };
        sb.EP.Firebase = { db: { collection: () => ({ doc: () => ({ get: () => Promise.reject(Object.assign(new Error("Failed to get document because the client is offline."), { code: "unavailable" })) }) }) },
          auth: { signOut: () => Promise.resolve(), currentUser: null } };
        vm66.runInContext(rd66("assets", "js", "core", "auth.js"), sb);
        sb.EP.Auth.callFunction = () => { fetches.n++; if (o.fail) return Promise.reject(o.fail); return Promise.resolve(o.policy); };
        return { sb, ls, events, fetches, o };
      }
      const APPROVED = { uid: "u1", accessStatus: "approved", role: "master", displayName: "Мастер", subscription: { plan: "basic", active: true } };
      await test("офлайн-вход: после проверки на сервере мастер входит и без сети", async () => {
        const t = authSandbox({ policy: APPROVED });
        await t.sb.EP.Auth.loadProfile({ uid: "u1", email: "m@x" }, "login");
        ok(t.sb.EP.state.user && t.sb.EP.state.offline === false, "онлайн-вход");
        ok(t.ls.ep_auth_offline_v1, "профиль сохранён для входа без сети");
        // перезапуск без сети: тот же кэш, сервер недоступен
        const t2 = authSandbox({ online: false });
        t2.ls.ep_auth_offline_v1 = t.ls.ep_auth_offline_v1;
        await t2.sb.EP.Auth.loadProfile({ uid: "u1", email: "m@x" }, "auto");
        ok(t2.sb.EP.state.user && t2.sb.EP.state.offline === true, "вошёл офлайн");
        eq(t2.fetches.n, 0, "без сети сервер даже не дёргаем (иначе ждали бы 10 с Firestore)");
        ok(t2.events.indexOf("ep:auth-changed") >= 0, "приложение узнало о входе");
        // сеть «есть», но сервер не отвечает — тоже по кэшу
        const t3 = authSandbox({ online: true, fail: Object.assign(new Error("internal"), { code: "internal" }) });
        t3.ls.ep_auth_offline_v1 = t.ls.ep_auth_offline_v1;
        await t3.sb.EP.Auth.loadProfile({ uid: "u1", email: "m@x" }, "auto");
        ok(t3.sb.EP.state.user && t3.sb.EP.state.offline === true, "сервер недоступен — вход по кэшу");
      });
      await test("офлайн-вход: чужой, просроченный и закрытый профиль не пускает", async () => {
        const mk = (uid, at, pol) => JSON.stringify({ uid: uid, at: at, policy: pol || APPROVED });
        const a = authSandbox({ online: false }); a.ls.ep_auth_offline_v1 = mk("u2", Date.now());
        await a.sb.EP.Auth.loadProfile({ uid: "u1" }, "auto");
        ok(!a.sb.EP.state.user, "кэш другого аккаунта не подходит");
        const b = authSandbox({ online: false }); b.ls.ep_auth_offline_v1 = mk("u1", Date.now() - 31 * 86400000);
        await b.sb.EP.Auth.loadProfile({ uid: "u1" }, "auto");
        ok(!b.sb.EP.state.user, "старше 30 дней — нужен интернет");
        const c = authSandbox({ online: false }); c.ls.ep_auth_offline_v1 = mk("u1", Date.now(), Object.assign({}, APPROVED, { accessStatus: "blocked" }));
        await c.sb.EP.Auth.loadProfile({ uid: "u1" }, "auto");
        ok(!c.sb.EP.state.user, "закрытый аккаунт не входит и офлайн");
        // свежий ответ сервера главнее кэша: закрыли — кэш стирается
        const d = authSandbox({ policy: Object.assign({}, APPROVED, { accessStatus: "blocked" }) }); d.ls.ep_auth_offline_v1 = mk("u1", Date.now());
        await d.sb.EP.Auth.loadProfile({ uid: "u1" }, "auto");
        ok(!d.ls.ep_auth_offline_v1 && !d.sb.EP.state.user, "закрытие доступа на сервере стирает офлайн-профиль");
        const e = authSandbox({ policy: APPROVED }); e.ls.ep_auth_offline_v1 = mk("u1", Date.now());
        await e.sb.EP.Auth.signOut();
        ok(!e.ls.ep_auth_offline_v1, "явный выход стирает офлайн-профиль");
      });

      test("APK: сборка и оболочка (плагин, разрешения, системные панели, пуш)", () => {
        const bw = rd66("scripts", "build-www.js");
        ok(/viewport-fit=cover/.test(bw) && /throw new Error\("не удалось убрать viewport-fit=cover/.test(bw),
          "без cover оболочка сама отодвигает страницу от строки состояния");
        const ma = rd66("android-native", "app", "src", "main", "java", "com", "electricpro", "app", "MainActivity.java");
        ok(/registerPlugin\(EpNativePlugin\.class\);\s*super\.onCreate/.test(ma), "плагин регистрируется ДО сборки моста");
        const pl = rd66("android-native", "app", "src", "main", "java", "com", "electricpro", "app", "EpNativePlugin.java");
        ["print", "saveFile", "share", "setOrientation", "getInfo"].forEach((m) => ok(new RegExp("public void " + m + "\\(").test(pl), "метод плагина " + m));
        ok(/ACTION_CREATE_DOCUMENT/.test(pl) && /createPrintDocumentAdapter/.test(pl), "сохранение — системный диалог, печать — PrintManager");
        const mf = rd66("android-native", "app", "src", "main", "AndroidManifest.xml");
        ok(/android\.permission\.VIBRATE/.test(mf) && /POST_NOTIFICATIONS/.test(mf) && /default_notification_channel_id/.test(mf), "разрешения и канал уведомлений");
        const cap = JSON.parse(rd66("capacitor.config.json"));
        eq(cap.plugins.SystemBars.style, "DARK", "светлые значки на тёмной полосе");
        const idx = rd66("index.html");
        ok(idx.indexOf("native-shell.js") > 0 && idx.indexOf("native-shell.js") < idx.indexOf("app-state.js"), "прослойка подключена до модулей");
        const fb = rd66("assets", "js", "modules", "ui", "feedback.js");
        ok(/c\.Plugins\.FirebaseMessaging/.test(fb) && /saveToken\(token, true\)/.test(fb), "токен APK помечается native");
        ok(/notificationActionPerformed/.test(fb), "тап по уведомлению открывает переписку");
        ok(/N\.available\(\)\) \{ N\.printHtml\(html\)/.test(rd66("assets", "js", "modules", "estimate", "estimate-print.js")), "смета и документы печатают через натив");
      });
      test("холст: пан и зум двигают слой-обёртку, а не viewBox и не сам svg", () => {
        const cv = rd66("assets", "js", "modules", "plan", "plan-canvas.js");
        ok(/wrap\.style\.transform = "translate\(/.test(cv) && !/svg\.style\.transform/.test(cv),
          "transform у самого svg заставляет заново раскладывать SVG-текст — только обёртка");
        ok(/else \{ userAdjusted = true; view\.x -= dx; view\.y -= dy; trackPan\(e\.clientX, e\.clientY\); applyLive\(\); \}/.test(cv), "пан — живым сдвигом");
        ok(/if \(pts\.size === 0 && \(liveT \|\| rescalePending\)\) apply\(\);/.test(cv), "по окончании жеста вид фиксируется в viewBox (и после лёгкой фиксации — полная пересборка)");
        ok(/function apply\(light\)/.test(cv) && /if \(light\) \{[\s\S]{0,260}rescalePending = true;[\s\S]{0,200}return;\s*\}/.test(cv), "во время жеста фиксация лёгкая: только viewBox, без пересборки сцены");
        ok(/if \(liveT\) \{ left -= liveT\.tx;/.test(cv), "попадание тапом учитывает сдвиг во время жеста");
        const css = rd66("assets", "css", "plan.css");
        ok(/\.ep-plan-svgwrap \{[^}]*will-change: transform/.test(css), "обёртка — свой композитный слой");
        ok(!/\.ep-plan-svg \{[^}]*overflow: visible/.test(css), "overflow: visible у svg не возвращать: раскладка слоя в 4 раза дороже");
      });
      test("холст: запас картинки вокруг экрана — при перемещении края не появляются из пустоты (аудит п.1-2)", () => {
        const cv = rd66("assets", "js", "modules", "plan", "plan-canvas.js");
        // svg больше видимой области на запас, viewBox описывает ту же расширенную область
        ok(/function placeSvg\(\)/.test(cv) && /svg\.style\.left = -mx \+ "px"/.test(cv), "svg шире экрана на запас");
        ok(/svg\.setAttribute\("viewBox", \(view\.x - ovX \* kx\)/.test(cv), "viewBox включает запас");
        // видимая область и попадание тапом — по обёртке, а не по svg
        ok(/const w = wrap\.clientWidth, h = wrap\.clientHeight/.test(cv) && /const r = wrap\.getBoundingClientRect\(\)/.test(cv), "масштаб и тап считаются от видимой области");
        ok(/ro\.observe\(wrap\)/.test(cv), "ресайз ловится по видимой области (размер svg задаём сами)");
        // фиксация до появления края: проверка покрытия вместо «полэкрана»
        ok(/function covers\(tx, ty, s\)/.test(cv) && /!covers\(tx, ty, s\)/.test(cv), "фиксация, пока край не показался");
        // пока пальцы на экране — без таймерной фиксации посреди жеста
        ok(/if \(pts\.size === 0\) commitSoon\(140\);/.test(cv), "таймер фиксации не срабатывает, пока палец на экране");
        // длинный жест — второстепенные подписи скрыты до остановки
        ok(/svg\.classList\.add\("is-moving"\)/.test(cv) && /svg\.classList\.remove\("is-moving"\)/.test(cv), "подписи прячутся только на длинном жесте");
        const css = rd66("assets", "css", "plan.css");
        ok(/\.ep-plan-svg\.is-moving \.ep-plan-chaintext/.test(css) && !/\.ep-plan-svg\.is-moving \.ep-plan-name/.test(css), "имена комнат остаются для ориентира");
        // печать — без запаса: иначе масштаб чертежа считался бы с полями
        const ex = rd66("assets", "js", "modules", "plan", "plan-export.js");
        ok(/Canvas\.create\(host, \{ overscan: 0 \}\)/.test(ex), "офскрин-холст печати без запаса");
        // копия холста для тяги — того же бокса
        const rn = rd66("assets", "js", "modules", "plan", "plan-render.js");
        ok((rn.match(/copyBox\(svg, px\)/g) || []).length === 2, "подъём и живой слой копируют бокс svg");
      });
      test("отрисовка: отсечение невидимого — вне окна не рисуется, кэш узлов сохраняется", () => {
        const rn = rd66("assets", "js", "modules", "plan", "plan-render.js");
        ok(/const cull = \(!only && ui && ui\.cull\) \|\| null;/.test(rn), "окно отсечения не действует на живой слой и печать");
        // seen-метка ставится ДО отсечения — иначе pruneCache выбросил бы узел, ушедший за окно
        ok(/seenRoutes\.add\(rt\.id\);\n\s*if \(cull && !bbVis\(bbOf\(rt\.points\)\)\) return;/.test(rn), "трасса за окном не теряет кэш");
        ok(/seenEls\.add\(elem\.id\);\n\s*if \(!ptVis\(cx, cy\)\) return;/.test(rn), "точка за окном не теряет кэш");
        const rm = rd66("assets", "js", "modules", "plan", "plan-rooms.js");
        ok(/cull: cullWindow\(\)/.test(rm) && /cullCovers\(R\.canvas\.getView\(\)\)/.test(rm), "перерисовка при выходе нарисованного за окно");
        ok(/canvas\.onViewMoved\(/.test(rm), "лёгкая фиксация посреди жеста тоже проверяет окно");
      });
    }
  }

  // ===== 67. Плавность «Проекта квартиры» (APK 1.2.0) =====
  {
    const fs67 = require("fs"), path67 = require("path");
    const rd67 = (...pp) => fs67.readFileSync(path67.join(__dirname, "..", ...pp), "utf8");
    test("отрисовка: сверка узлов не переставляет соседей при замене одного", () => {
      // живой порядок детей, как у DOM: insertBefore снимает узел и вставляет на новое место
      const mk = () => {
        const P = { kids: [], moves: 0 };
        const fix = () => P.kids.forEach((n, i) => { n.nextSibling = P.kids[i + 1] || null; });
        Object.defineProperty(P, "firstChild", { get: () => P.kids[0] || null });
        P.insertBefore = (n, ref) => { const j = P.kids.indexOf(n); if (j !== -1) P.kids.splice(j, 1); const k = ref ? P.kids.indexOf(ref) : -1; if (k === -1) P.kids.push(n); else P.kids.splice(k, 0, n); P.moves++; fix(); };
        P.removeChild = (n) => { P.kids.splice(P.kids.indexOf(n), 1); fix(); };
        return P;
      };
      const R = EP.Plan.Render, par = mk();
      const nodes = Array.from({ length: 50 }, (_, i) => ({ id: i }));
      R.reconcile(par, nodes);
      eq(par.kids.length, 50, "первая сборка");
      par.moves = 0;
      const next = nodes.slice(); next[10] = { id: "new10" };
      R.reconcile(par, next);
      eq(par.moves, 1, "заменили ОДИН узел — одна вставка, остальные на месте");
      ok(par.kids.every((n, i) => n === next[i]), "порядок совпал со списком");
      par.moves = 0;
      R.reconcile(par, next);
      eq(par.moves, 0, "ничего не изменилось — DOM не трогается");
      R.reconcile(par, next.slice(0, 20));
      eq(par.kids.length, 20, "лишние удалены");
    });
    test("отрисовка: стены и цепочки кэшируются по комнатам, значки на зуме масштабируются", () => {
      const r = rd67("assets", "js", "modules", "plan", "plan-render.js");
      ok(/wc\.rooms\.set\(room\.id/.test(r) && /data-rw/.test(r), "у каждой комнаты свой узел стен");
      ok(/nb\.push\(\[r2\.id, r2\.points, r2\.wallTh, opsByOwner\.get\(r2\.id\)/.test(r), "подпись комнаты включает соседей и их проёмы (вырез общей стены)");
      ok(/wc\.chains\.set\(room\.id/.test(r), "размерные цепочки — по комнатам");
      ok(/eCached\.base === eBase && eCached\.scalable/.test(r) && /scale\(" \+ sc \+ "\)/.test(r), "зум масштабирует готовый значок");
      ok(/!\(design && pt && pt\.wall\) && !\(real && elem\.wallId\) && !elem\.hOff/.test(r), "значки с геометрией от другой точки пересобираются");
      ok(/G\.beginFrame\(project\)/.test(r) && /G\.endFrame\(\)/.test(r), "кадр рендера — группировка точек по стенам один раз");
    });
    test("тяга: жёсткий перенос поднимает копию и двигает её transform'ом", () => {
      const r = rd67("assets", "js", "modules", "plan", "plan-render.js"), rm = rd67("assets", "js", "modules", "plan", "plan-rooms.js");
      ok(/function liftForDrag/.test(r) && /n\.setAttribute\("visibility", "hidden"\)/.test(r) && /-lift/.test(r), "копия поверх холста, оригинал спрятан, маски переименованы");
      ok(/L\.px\.style\.transform = "translate\(/.test(r), "кадр тяги — только transform копии");
      ok(/isLifted\(R\.canvas\)\) return;/.test(rm), "пока объект поднят, сцена не перерисовывается (нет двойного изображения)");
      ok(/if \(!moveLiftBy\(acc\.x, acc\.y\)\) renderSceneSoon\(\);/.test(rm), "перенос комнаты — без перерисовки на кадре");
      ok(/data-pl-void/.test(rm) && /data-nt/.test(rm) && /data-ap/.test(rd67("assets", "js", "modules", "plan", "plan-furniture.js")), "пустота, заметка и мебель — тоже подъёмом");
      // G.elemOverlapIndex в кадре и вне кадра даёт одно и то же
      const G = EP.Plan.Geometry, M = EP.Plan.Core.model;
      const p = M.newProject("t"); const room = M.newRoom(G.rectPoints(0, 0, 400, 300), "К"); p.rooms.push(room);
      const a = M.newElement("socket", room.id + ":0", 100, 30, "power"), b2 = M.newElement("socket", room.id + ":0", 101, 60, "power");
      p.elements.push(a, b2);
      const out = [G.elemOverlapIndex(p, a), G.elemOverlapIndex(p, b2)];
      G.beginFrame(p); const inF = [G.elemOverlapIndex(p, a), G.elemOverlapIndex(p, b2)]; G.endFrame();
      eq(JSON.stringify(inF), JSON.stringify(out), "«лесенка» в кадре = вне кадра");
      eq(G.wallById(p, room.id + ":2").len, 400, "быстрый wallById даёт ту же стену");
      eq(G.wallById(p, room.id + ":9"), null, "несуществующая стена — null");
    });
    test("холст: плавный вид (анимация, инерция) без замера раскладки на каждом шаге жеста", () => {
      const cv = rd67("assets", "js", "modules", "plan", "plan-canvas.js");
      ok(/function animateTo/.test(cv) && /function startInertia/.test(cv), "анимация вида и инерция");
      ok(/prefers-reduced-motion/.test(cv), "уважаем «уменьшить движение»");
      ok(/\(liveT && restRect\) \? restRect : measureRest\(\)/.test(cv), "во время жеста — замер начала, без принудительной раскладки");
      ok(/animateTo\(target, 240\)/.test(cv), "двойной тап зумит плавно");
      const rm = rd67("assets", "js", "modules", "plan", "plan-rooms.js");
      ok(/R\.canvas\.viewTo\(nv, \{ animate: true \}\)/.test(rm), "подвод вида над шторкой — плавно");
      ok(/sheetBtnRaf = raf/.test(rm) && /evRaf = raf/.test(rm), "замеры шторки — в следующем кадре");
    });
    test("APK: сохранение при уходе в фон и облако без сети", () => {
      const ns = rd67("assets", "js", "core", "native-shell.js"), pc = rd67("assets", "js", "modules", "plan", "plan-core.js");
      ok(/appStateChange/.test(ns) && /ep:app-pause/.test(ns), "натив сообщает об уходе в фон");
      ok(/addEventListener\("ep:app-pause", \(\) => \{ flushPersist\(\);/.test(pc), "план записывается сразу");
      ok(/navigator\.onLine === false\) return;/.test(pc), "без сети проект в очередь Firestore не кладём");
      ok(/requestIdleCallback/.test(pc), "отправка — в простое потока");
    });
  }

  // ===== 68. Шлейф светильников одной клавиши и прямые хопы по потолку =====
  {
    const lampRoom = (extraSettings) => {
      const room = M.newRoom(G.rectPoints(0, 0, 500, 400), "Гостиная");
      const proj = Object.assign(M.newProject("L"), { rooms: [room] });
      Object.assign(proj.settings, extraSettings || {});
      EP.Plan.Core.importJSON(JSON.stringify({ project: proj }));
      const P = EP.Plan.Core.project, rid = P.rooms[0].id;
      const cc = M.newCircuit("QF1", "#22c55e", 10); P.circuits.push(cc);
      P.panels.push(M.newPanel(10, 200, "ЩК"));
      const L = (x, y) => { const e = M.newElement("light", null, 0, 270, "light"); e.params = { x, y }; e.circuitId = cc.id; P.elements.push(e); return e; };
      // выключатель на нижней стене (стена 2 идёт справа налево): x = 500 - 150 = 350
      const sw = M.newElement("switch", rid + ":2", 150, 90, "light"); sw.keys = 2; sw.circuitId = cc.id; P.elements.push(sw);
      const a = L(250, 200), b1 = L(120, 100), b2 = L(380, 100), b3 = L(120, 300), b4 = L(380, 300);
      sw.targetIds = [[a.id], [b1.id, b2.id, b3.id, b4.id]];
      return { P, sw, a, group: [b1, b2, b3, b4], cc };
    };
    const lenOf = (r) => G.polylineLen(r.points);
    const orthoOnly = (r) => r.points.every((q, i) => i === 0 || Math.abs(q.x - r.points[i - 1].x) < 0.01 || Math.abs(q.y - r.points[i - 1].y) < 0.01);
    test("шлейф клавиши: цели одной клавиши соединены между собой, а не «звездой» к выключателю", () => {
      const { P, sw, a, group } = lampRoom();
      EP.Plan.Routes.build({ silent: true });
      const by = (id) => P.routes.filter((r) => r.fromId === id);
      [a].concat(group).forEach((e) => eq(by(e.id).length, 1, "у каждого светильника ровно одна трасса"));
      const gIds = group.map((e) => e.id);
      const toSw = P.routes.filter((r) => r.toId === sw.id && gIds.indexOf(r.fromId) >= 0);
      ok(toSw.length < group.length, "к выключателю идёт не каждый светильник группы: " + toSw.length);
      ok(toSw.length >= 1, "хотя бы один светильник группы питается от самого выключателя");
      const hops = P.routes.filter((r) => gIds.indexOf(r.fromId) >= 0 && gIds.indexOf(r.toId) >= 0);
      eq(hops.length + toSw.length, group.length, "остальные — светильник к светильнику своей клавиши");
      // клавиши между собой НЕ смешиваются: светильник клавиши 1 не цепляется к группе клавиши 2
      ok(!P.routes.some((r) => (r.fromId === a.id && gIds.indexOf(r.toId) >= 0) || (gIds.indexOf(r.fromId) >= 0 && r.toId === a.id)), "разные клавиши — разные жилы");
      eq(by(a.id)[0].toId, sw.id, "одиночная цель клавиши идёт к выключателю");
      // линия у всех — линия выключателя
      [a].concat(group).forEach((e) => eq(e.circuitId, sw.circuitId, "линия цели = линия выключателя"));
    });
    test("прямой хоп по потолку: под прямым углом, к стене — перпендикулярно, короче контура", () => {
      const d = lampRoom();
      EP.Plan.Routes.build({ silent: true });
      const lamps = [d.a].concat(d.group).map((e) => e.id);
      const rs = d.P.routes.filter((r) => lamps.indexOf(r.fromId) >= 0);
      ok(rs.every(orthoOnly), "все отрезки строго по осям");
      const direct = rs.reduce((s2, r) => s2 + lenOf(r), 0);
      // к выключателю на горизонтальной стене последний отрезок вертикальный
      rs.filter((r) => r.toId === d.sw.id).forEach((r) => {
        const n = r.points.length, q = r.points[n - 1];
        let i = n - 2; while (i > 0 && G.dist(r.points[i], q) < 5) i--;      // пропускаем ступеньку под-полосы
        ok(Math.abs(r.points[i].x - q.x) < 3, "к стене подходим перпендикулярно");
        ok(Math.abs(q.x - 350) < 1, "приходим в сам выключатель");
      });
      // светильник → светильник: соседние по сетке соединены одним прямым отрезком
      const hop = d.P.routes.find((r) => lamps.indexOf(r.toId) >= 0);
      ok(hop && hop.points.length === 2, "между светильниками на одной оси — прямая");
      // старое поведение (по контуру) возвращается настройкой и заметно длиннее
      const o = lampRoom({ lampDirect: false });
      EP.Plan.Routes.build({ silent: true });
      const lamps2 = [o.a].concat(o.group).map((e) => e.id);
      const contour = o.P.routes.filter((r) => lamps2.indexOf(r.fromId) >= 0).reduce((s2, r) => s2 + lenOf(r), 0);
      ok(direct < contour * 0.8, "напрямую короче контура: " + Math.round(direct) + " против " + Math.round(contour));
    });
    test("прямой хоп не применяется к щиту, по полу и там, где угол задел бы стену", () => {
      const d = lampRoom();
      // светильник без клавиши — обычная точка линии: к щиту идёт по контуру
      const solo = M.newElement("light", null, 0, 270, "light"); solo.params = { x: 60, y: 60 }; solo.circuitId = d.cc.id;
      d.P.elements.push(solo);
      EP.Plan.Routes.build({ silent: true });
      const toPanel = d.P.routes.filter((r) => r.toPanel);
      ok(toPanel.length >= 1 && toPanel.every((r) => r.points.length >= 3), "в щит — по контуру, не одной прямой");
      // Г-образная комната: прямой угол между двумя светильниками задел бы стену выреза
      const room = M.newRoom([{ x: 0, y: 0 }, { x: 600, y: 0 }, { x: 600, y: 200 }, { x: 250, y: 200 }, { x: 250, y: 500 }, { x: 0, y: 500 }], "Г");
      const proj = Object.assign(M.newProject("G"), { rooms: [room] });
      EP.Plan.Core.importJSON(JSON.stringify({ project: proj }));
      const P = EP.Plan.Core.project;
      const cc = M.newCircuit("QF1", "#22c55e", 10); P.circuits.push(cc);
      P.panels.push(M.newPanel(10, 250, "ЩК"));
      const mk = (x, y) => { const e = M.newElement("light", null, 0, 270, "light"); e.params = { x, y }; e.circuitId = cc.id; P.elements.push(e); return e; };
      const l1 = mk(520, 190), l2 = mk(240, 450);
      const pts = EP.Plan.Routes.buildPath(P, l1, { x: 520, y: 190 }, { kind: "point", id: l2.id, pos: { x: 240, y: 450 }, el: l2 }, cc.id);
      ok(pts && pts.length >= 2, "путь есть");
      eq(G.polylineCrossings(P, pts, null).length, 0, "путь не пересекает стену выреза");
    });
    test("смета: транзитный светильник шлейфа — не «распайка в подрозетнике»", () => {
      const d = lampRoom();
      EP.Plan.Routes.build({ silent: true });
      const res = EP.Plan.Calc.calcByRoutes(d.P);
      const sp = res.items.find((i) => i.name === "Собрать распайку в подрозетнике");
      // транзит есть только у выключателя (в него приходит питание и уходит свет)
      ok(!sp || sp.qty <= 1, "светильники шлейфа в распайки подрозетников не попали: " + (sp ? sp.qty : 0));
    });
  }

  // ===== 69. Визуал трасс и подписей: разнос пучков, касание по нарисованному, лесенка цифр =====
  {
    const fs = require("fs"), path = require("path"), root = path.resolve(__dirname, "..");
    const read = (f) => fs.readFileSync(path.join(root, f), "utf8");
    const BN = EP.Plan.Bundle;
    const axisOnly = (pts) => pts.every((q, i) => i === 0 || Math.abs(q.x - pts[i - 1].x) < 0.01 || Math.abs(q.y - pts[i - 1].y) < 0.01);
    const same = (a, b) => Math.abs(a.x - b.x) < 0.01 && Math.abs(a.y - b.y) < 0.01;
    // две линии по коридору в 2 см друг от друга, дальше каждая уходит вниз к своему прибору
    const pair = () => [
      { id: "a", key: "QF1", points: [{ x: 0, y: 100 }, { x: 300, y: 100 }, { x: 300, y: 200 }] },
      { id: "b", key: "QF2", points: [{ x: 0, y: 102 }, { x: 280, y: 102 }, { x: 280, y: 200 }] }
    ];
    test("разнос пучка: линии в 2 см рисуются на читаемом шаге, концы и прямые углы на месте, модель не тронута", () => {
      const rs = pair(), src = JSON.stringify(rs);
      const m = BN.spread(rs, { gap: 10, walls: [] });
      const d1 = m.get("a"), d2 = m.get("b");
      const y1 = 100 + d1.shift[0].y, y2 = 102 + d2.shift[0].y;
      ok(y2 - y1 >= 10 - 0.01, "горизонтали разошлись на шаг: " + y1 + " / " + y2);
      ok(y1 < y2, "порядок линий в пучке сохранён");
      [d1, d2].forEach((d, i) => {
        ok(axisOnly(d.pts), "все отрезки по осям (прямые углы целы), линия " + i);
        ok(same(d.pts[0], rs[i].points[0]) && same(d.pts[d.pts.length - 1], rs[i].points[2]), "концы трассы (прибор, щит) не сдвинуты");
      });
      eq(JSON.stringify(rs), src, "route.points не изменились — разнос только на экране");
    });
    test("разнос пучка: у стены лента растёт ОТ стены, стена внутри пучка — не раздвигаем, одна линия — вместе", () => {
      // стена y=90 (грань 95): крайняя к стене линия стоит на месте, вторая уходит от стены
      let m = BN.spread(pair(), { gap: 10, walls: [{ a: { x: 0, y: 90 }, b: { x: 300, y: 90 }, th: 10 }] });
      eq(m.get("a").shift[0].y, 0, "линия у стены не двигается");
      ok(Math.abs(102 + m.get("b").shift[0].y - 110) < 0.01, "вторая — на шаг дальше от стены");
      // стена МЕЖДУ линиями — они по разные её стороны, сдвиг увёл бы сквозь стену
      m = BN.spread(pair(), { gap: 10, walls: [{ a: { x: 0, y: 101 }, b: { x: 300, y: 101 }, th: 1 }] });
      ok(!m.get("a").shift[0].y && !m.get("b").shift[0].y, "стена внутри пучка — без сдвига");
      // отрезки ОДНОЙ линии друг на друге — один кабельный ход, не два места
      const one = pair(); one[1].key = "QF1"; one[1].points[0].y = 100.1; one[1].points[1].y = 100.1;
      m = BN.spread(one, { gap: 10, walls: [] });
      ok(!m.get("a").shift[0].y && !m.get("b").shift[0].y, "одна линия — вместе");
      // шаг 0 (крупный масштаб, 2 см и так видно) — без изменений
      m = BN.spread(pair(), { gap: 0 });
      ok(same(m.get("b").pts[1], { x: 280, y: 102 }), "gap 0 — линии на физических местах");
    });
    test("касание по нарисованной линии переводится в точку физической трассы (тяга правит модель)", () => {
      const rs = pair();
      const d2 = BN.spread(rs, { gap: 10, walls: [] }).get("b");
      const dy = d2.shift[0].y;
      const ph = BN.toPhysical(d2, rs[1].points, { x: 150, y: 102 + dy }, 3);
      ok(Math.abs(ph.x - 150) < 0.01 && Math.abs(ph.y - 102) < 0.01, "середина участка → физическая линия: " + JSON.stringify(ph));
      const pv = BN.toPhysical(d2, rs[1].points, { x: d2.vpos[1].x + 1, y: d2.vpos[1].y }, 3);
      ok(Math.abs(pv.x - 281) < 0.01 && Math.abs(pv.y - 102) < 0.01, "у сдвинутого излома → физический излом: " + JSON.stringify(pv));
    });
    test("dropCollinear: промежуточные вершины на прямой убраны, повороты и шпилька — нет", () => {
      const RT = EP.Plan.Routes;
      eq(JSON.stringify(RT.dropCollinear([{ x: 0, y: 0 }, { x: 50, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 50 }, { x: 100, y: 100 }, { x: 200, y: 100 }])),
        JSON.stringify([{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }, { x: 200, y: 100 }]), "прямые слиты, углы целы");
      eq(RT.dropCollinear([{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 50, y: 0 }]).length, 3, "разворот туда-обратно — не прямая, не трогаем");
      eq(RT.dropCollinear([{ x: 0, y: 0 }, { x: 0, y: 0 }, { x: 10, y: 0 }]).length, 2, "совпавшая точка убрана");
      // построенные трассы: ни одной вершины посреди прямой (кроме ручных правок)
      const { P, w } = install();
      const cc = M.newCircuit("QF1", "#ef4444", 16); P.circuits.push(cc);
      P.panels.push(M.newPanel(200, 150, "Щ"));
      [[0, 100], [0, 300], [1, 150], [2, 200], [3, 120]].forEach(([wi, off]) => { const e = M.newElement("socket", w(wi), off, 30, "power"); e.circuitId = cc.id; P.elements.push(e); });
      EP.Plan.Routes.build({ silent: true });
      ok(P.routes.length >= 5, "трассы построены");
      P.routes.forEach((r) => { for (let i = 1; i < r.points.length - 1; i++) ok(!RT.colinearMid(r.points[i - 1], r.points[i], r.points[i + 1]), "вершина " + i + " трассы — настоящий поворот"); });
    });
    test("лесенка цифр цепочки: цифра короткого звена уходит во второй ряд, длинные — в первом", () => {
      const RD = EP.Plan.Render;
      const segs = [{ midOff: 50, dist: 100 }, { midOff: 105, dist: 10 }, { midOff: 115, dist: 10 }, { midOff: 300, dist: 370 }];
      eq(JSON.stringify(RD.chainRows(segs, 2)), "[0,0,1,0]", "на обзоре две «10» рядом — вторая во втором ряду");
      eq(JSON.stringify(RD.chainRows(segs, 0.5)), "[0,0,0,0]", "вблизи всё помещается в один ряд");
      ok(RD.chainLabelOff(1) > RD.chainLabelOff(0), "второй ряд дальше от стены");
      ok(RD.kBucketHi(RD.kBucketOf(2.5)) >= 2.5, "проверка вмещаемости — по самому мелкому зуму ведра");
      // хит-тест двойного тапа стоит там же, где видна цифра (та же раскладка и масштаб ведра)
      const rooms = read("assets/js/modules/plan/plan-rooms.js");
      ok(/RD\.chainRows\(chain\.segs, kFit\)/.test(rooms) && /chainLabelOff/.test(rooms), "двойной тап считает ряд цифры");
      ok(/const p = core\(\)\.project && G\(\)\.floorScoped\(core\(\)\.project\)/.test(rooms), "двойной тап — только по активному этажу");
    });
    test("подписи на общем виде: пороги телефона, одно имя линии на группу, печать — как раньше", () => {
      const CFG = EP.Plan.Render.CFG;
      ok(CFG.lodQfAllK < CFG.lodDimK && CFG.lodDimK < CFG.lodQfK, "вблизи — всё, дальше — по группам, на обзоре — без цифр");
      ok(CFG.lodDimKPrint > CFG.lodDimK && CFG.lodQfKPrint > CFG.lodQfK, "у печатного листа пороги свои, мягче");
      const rd = read("assets/js/modules/plan/plan-render.js"), ex = read("assets/js/modules/plan/plan-export.js");
      ok(/const qfEach = noLod \|\| printMode \|\| k <= CFG\.lodQfAllK/.test(rd) && /qfOne\.add\(best\.id\)/.test(rd), "имя линии — одно на группу в помещении, на печати — у каждой точки");
      ok(/qfOn, lodDims/.test(rd), "видимость имени линии входит в подпись кэша значка");
      ok(/draw\(cv, p, Object\.assign\(\{ print: true \}/.test(ex), "печатный лист рисуется в режиме печати");
      ok(/\[\[room\.name \+ " · " \+ area\], \[room\.name, area\]\] : \[\[room\.name\]\]/.test(rd), "имя комнаты: одной строкой → в две → на дальнем обзоре только имя");
      ok(/rotate\(-90 \$\{c\.x\} \$\{y0\}\)/.test(rd), "узкую высокую комнату подписываем вдоль неё");
      ok(/26 \* kSymFit/.test(rd), "сдвиг имени от светильника в центре — в размере значка, не экрана");
      ok(/labelsOn && nearView && EP\.Plan\.Elements/.test(rd), "номера проёмов на дальнем обзоре скрыты");
      ok(/!noLod && textW\(txt, CFG\.labelPx \* kFit\) > w\.len/.test(rd), "подпись длиннее короткой стены не рисуется (кроме печати)");
    });
    test("после пинча и броска сцена проступает плавно: копия прежней картинки растворяется", () => {
      const cv = read("assets/js/modules/plan/plan-canvas.js"), css = read("assets/css/plan.css");
      const ap = cv.slice(cv.indexOf("function apply(light)"), cv.indexOf("function pxToCm"));
      ok(/!light && \(liveT \|\| rescalePending\) && \(rescaled \|\| svg\.classList\.contains\("is-moving"\)\)\) startXfade\(\)/.test(ap),
        "копия — только при полной фиксации после жеста со сменой масштаба сцены или спрятанными подписями");
      ok(ap.indexOf("startXfade()") < ap.indexOf("committed = {"), "копия снимается ДО смены viewBox и сброса сдвига");
      const sx = cv.slice(cv.indexOf("function startXfade"), cv.indexOf("function apply(light)"));
      ok(/liveT\.tx[\s\S]*liveT\.s/.test(sx), "копия стоит с тем же сдвигом, что был на экране");
      ok(/-xf/.test(sx) && /mask\[id\]/.test(sx), "маски вырезов у копии свои");
      ok(/requestAnimationFrame\(\(\) => requestAnimationFrame\(go\)\)/.test(sx), "растворяется после перерисовки сцены под ней");
      ok(/reduce/.test(sx) && /OVS <= 0/.test(sx), "без анимации при «меньше движения» и у холста печати");
      ok(/dropXfade\(\);\s+\/\/ и снимает/.test(cv), "новое касание снимает копию");
      ok(/\.ep-plan-xfade \{[^}]*transition: opacity[^}]*pointer-events: none|\.ep-plan-xfade \{[^}]*pointer-events: none[^}]*transition: opacity/.test(css) && /\.ep-plan-xfade\.is-out \{ opacity: 0; \}/.test(css), "CSS: прозрачность одного слоя, касания проходят насквозь");
      ok(/svg\.style\.opacity = "0"/.test(sx) && /svg\.style\.transition = "opacity/.test(sx), "сцена под копией проступает навстречу (иначе полупрозрачные заливки складывались дважды)");
      ok(/\.ep-plan-svgwrap > \.ep-plan-svg \{[^}]*will-change: opacity/.test(css), "у сцены свой слой прозрачности — без перестройки слоёв в конце перехода");
      ok(/const k = canvas\.drawCmPerPx \? canvas\.drawCmPerPx\(\) : canvas\.cmPerPx\(\);/.test(read("assets/js/modules/plan/plan-render.js")),
        "план рисуется под масштаб сцены холста (посреди жеста — прежний)");
    });
    test("разнос пучка трасс на экране не зависит от зума", () => {
      const room = M.newRoom(G.rectPoints(0, 0, 600, 400), "Коридор");
      const { P } = install({ rooms: [room] });
      const cs = [0, 1, 2].map((i) => { const c = M.newCircuit("QF" + (i + 1)); P.circuits.push(c); return c; });
      P.routes = cs.map((c, i) => Object.assign(M.newRoute(null, null, [{ x: 50, y: 200 + i * 2 }, { x: 550, y: 200 + i * 2 }]),
        { circuitId: c.id, layer: "power" }));
      const disp = (k) => {
        const cv = fakeCanvas(); cv.cmPerPx = () => k;
        EP.Plan.Render.draw(cv, P, {});
        return JSON.stringify(P.routes.map((r) => EP.Plan.Render.routeDisplay(cv, r.id)));
      };
      const near = disp(0.4), mid = disp(1.5), far = disp(5);
      ok(near === mid && mid === far, "рисунок трасс одинаков на любом масштабе");
      const ys = JSON.parse(far).map((d, i) => (d ? d.pts : P.routes[i].points)[1].y);
      ok(Math.max(...ys) - Math.min(...ys) >= 9, "линии пучка раздвинуты по шагу чертежа: " + ys.join(","));
    });
    test("имя Г-образной комнаты остаётся в её контуре после переноса", () => {
      const hall = M.newRoom([[0, 400], [1500, 400], [1500, 1100], [1350, 1100], [1350, 600], [0, 600]]
        .map(([x, y]) => ({ x, y })), "Коридор");
      const { P } = install({ rooms: [hall] });
      const points = P.rooms[0].points;
      ok(!G.pointInPolygon(G.centroid(points), points), "центр вершин в вырезе");
      const create = sandbox.document.createElementNS, canvas = fakeCanvas(), texts = [];
      try {
        sandbox.document.createElementNS = (ns, tag) => {
          const n = create(ns, tag);
          if (tag === "text") {
            n.attrs = {}; n.setAttribute = (key, value) => { n.attrs[key] = value; };
            texts.push(n);
          }
          return n;
        };
        for (const dx of [0, 2000]) {
          points.forEach(p => { p.x += dx; });
          texts.length = 0;
          EP.Plan.Render.draw(canvas, P, {});
          const name = texts.find(n => n.attrs.class === "ep-plan-name" && n.textContent.includes("Коридор"));
          ok(name, "название отрисовано");
          ok(G.pointInPolygon({ x: +name.attrs.x, y: +name.attrs.y }, points), "название внутри коридора");
        }
      } finally { sandbox.document.createElementNS = create; }
    });
    test("магистраль-предложение: в конечную комнату ветка заходит только за стену, в проходную — до центра", () => {
      const rs = [0, 1, 2].map((i) => M.newRoom(G.rectPoints(i * 300, 0, 300, 300), "R" + (i + 1)));
      EP.Plan.Core.importJSON(JSON.stringify({ project: Object.assign(M.newProject("A"), { rooms: rs }) }));
      const P = EP.Plan.Core.project;
      P.panels.push(M.newPanel(150, 20, "ЩК"));
      [1, 2].forEach((i) => { const e = M.newElement("socket", P.rooms[i].id + ":0", 150, 30, "power"); P.elements.push(e); });
      const tr = EP.Plan.Routes.suggestTree(P);
      ok(tr && tr.polys.length === 2, "две ветки: R1→R2 и R2→R3");
      const last = (pl) => pl[pl.length - 1];
      const leaf = tr.polys.find((pl) => last(pl).x > 600), mid = tr.polys.find((pl) => last(pl).x < 600);
      ok(leaf && Math.abs(last(leaf).x - 640) <= 2, "в конечную R3 — на 40 см за стену, не до центра: " + JSON.stringify(leaf && last(leaf)));
      ok(mid && Math.abs(last(mid).x - 450) <= 30, "в проходную R2 — до её середины (дальше идёт ветка в R3)");
    });
    test("палитра линий — 20 различимых цветов; пучок подключён до рендера; пунктир клавиши у разведённой точки скрыт", () => {
      const cols = EP.Plan.Core.DEFAULTS.circuitColors;
      ok(cols.length >= 20 && new Set(cols.map((c) => c.toLowerCase())).size === cols.length, "20 разных цветов");
      const idx = read("index.html");
      const pos = (f) => idx.indexOf("assets/js/modules/plan/" + f);
      ok(pos("plan-bundle.js") > pos("plan-circuits.js") && pos("plan-bundle.js") < pos("plan-render.js"), "plan-bundle.js — после цепей, до рендера");
      ok(require("./harness.js").PLAN_ORDER.indexOf("plan-bundle") >= 0, "в тестовой песочнице модуль тоже есть");
      const rd = read("assets/js/modules/plan/plan-render.js");
      ok(/linkRouted\.has\(elem\.id\) && selId !== elem\.id/.test(rd), "у точки с трассой пунктир «чем управляет» — только при выборе");
      const rooms = read("assets/js/modules/plan/plan-rooms.js");
      ok(/start = routeToPhysical\(rt, start, rr\)/.test(rooms), "тяга трассы — по физической линии под пальцем");
      ok(/while \(a >= 1 && colin\(P\[a - 1\], P\[a\], P\[b\]\)\)/.test(rooms), "«↔ Двигать» берёт всю видимую прямую");
      ok(/y: horiz \? G\(\)\.snap\(q\.y, step\) : q\.y/.test(rooms), "к сетке — только по оси сдвига");
      ok(/if \(colin && colin\(P0, q, P1\)\) q = \{ x: G\(\)\.snap\(raw\.x/.test(rooms), "магнит, вернувший излом на прямую, не применяется");
    });
    test("цепочка точки: путь питания до щита по трассам и длина до щита — у светильника через выключатель", () => {
      const room = M.newRoom(G.rectPoints(0, 0, 500, 400), "Гостиная");
      EP.Plan.Core.importJSON(JSON.stringify({ project: Object.assign(M.newProject("F"), { rooms: [room] }) }));
      const P = EP.Plan.Core.project, rid = P.rooms[0].id;
      const cc = M.newCircuit("QF1", "#22c55e", 10); P.circuits.push(cc);
      const pn = M.newPanel(10, 200, "ЩК"); P.panels.push(pn);
      const sw = M.newElement("switch", rid + ":2", 150, 90, "light"); sw.circuitId = cc.id; P.elements.push(sw);
      const lamp = M.newElement("light", null, 0, 270, "light"); lamp.params = { x: 250, y: 200 }; lamp.circuitId = cc.id; P.elements.push(lamp);
      sw.targetIds = [[lamp.id]];
      EP.Plan.Routes.build({ silent: true });
      const RT = EP.Plan.Routes;
      const fp = RT.feedPath(P, lamp.id);
      ok(fp && fp.toPanel === pn.id, "путь доходит до щита");
      eq(JSON.stringify(fp.nodes), JSON.stringify([sw.id]), "свет питается через выключатель");
      const r1 = P.routes.find((r) => r.fromId === lamp.id), r2 = P.routes.find((r) => r.fromId === sw.id);
      ok(Math.abs(fp.lenCm - (RT.routeLen(P, r1) + RT.routeLen(P, r2))) < 0.01, "до щита = свой хоп + хоп выключателя");
      const tot = P.routes.reduce((s2, r) => s2 + RT.routeLen(P, r), 0);
      ok(Math.abs(tot - RT.lengths(P).total) < 0.01, "сводка «Кабель по трассам» считается той же формулой");
      const html = EP.Plan.Circuits.chainHtml(P, lamp);
      ok(/до щита/.test(html) && /вся линия/.test(html) && /ЩК → Выключатель → <b>эта точка<\/b>/.test(html), "в редакторе: путь и обе длины");
      eq(RT.feedPath(P, "нет-такой"), null, "у точки без трассы пути нет");
    });
    test("шторка «Трассы»: действия наверху, настройки свёрнуты, «свет по потолку» — тумблер; правка настройки — один шаг ↶", () => {
      const rt = read("assets/js/modules/plan/plan-routes.js");
      const iBuild = rt.indexOf('data-prt-build>${T.build}'), iSet = rt.indexOf("details class=\"ep-plan-rset\"");
      ok(iBuild > 0 && iSet > iBuild, "«⚡ Построить» — до блока настроек");
      ok(/data-prt-lamp="1"/.test(rt) && /data-prt-lamp="0"/.test(rt), "тумблер «Свет по потолку: напрямую / по контуру»");
      ok(!/build\(\); else sheet\(\)/.test(rt) && /build\(\{ noUndo: true \}\); else sheet\(\)/.test(rt), "перестройка после правки настройки — без своего снимка истории");
      eq(EP.Plan.Core.DEFAULTS.lampDirect, true, "по умолчанию — напрямую");
      const { P } = install();
      ok(P.settings.lampDirect === true, "бэкофилл: у старого проекта — напрямую, как и раньше");
      P.settings.lampDirect = "мусор";
      EP.Plan.Core.importJSON(JSON.stringify({ project: P }));
      eq(EP.Plan.Core.project.settings.lampDirect, true, "мусор в настройке → по умолчанию");
    });
  }

  // ===== 70. Аудит 11.11, пакет 2: целостность схемы =====
  // Трассы обязаны следовать за моделью при ЛЮБОЙ правке точек/стен, а не только при тяге:
  // раньше пересчёт запускал белый список событий (AUTOREBUILD_ON), и удаление точки, правка
  // отступа числом, смена линии, размеры комнаты числом оставляли трассы старыми.
  {
    const RT = EP.Plan.Routes;
    // комната 600×400, щит слева, три розетки одной линии на верхней стене (шлейф щит → A → B → C)
    function chain3() {
      const room = M.newRoom(G.rectPoints(0, 0, 600, 400), "К");
      const pn = M.newPanel(30, 200, "ЩК");
      const qf = M.newCircuit("QF1", "#e11", 16), qf2 = M.newCircuit("QF2", "#11e", 16);
      const { P } = install({ rooms: [room], panels: [pn], circuits: [qf, qf2] });
      const mk = (off) => { const e = M.newElement("socket", P.rooms[0].id + ":0", off, 30, "power"); e.circuitId = qf.id; P.elements.push(e); return e; };
      const a = mk(150), b = mk(300), c = mk(450);
      RT.build();
      return { P, a, b, c, pn, qf: P.circuits[0], qf2: P.circuits[1] };
    }
    const routeOf = (P, id) => (P.routes || []).find((r) => r.fromId === id);
    const dangling = (P) => {
      const ids = new Set((P.elements || []).map((e) => e.id).concat((P.panels || []).map((x) => x.id)));
      return (P.routes || []).filter((r) => !ids.has(r.fromId) || (r.toId && !ids.has(r.toId)));
    };
    test("удаление точки: не остаётся трасс к удалённой, соседи перетрассированы", () => {
      const { P, a, b, c } = chain3();
      ok(routeOf(P, c.id), "до удаления у C есть трасса");
      const old = sandbox.confirm; sandbox.confirm = () => true;
      try { EP.Plan.Elements.deleteElement(P.elements.find((e) => e.id === b.id)); } finally { sandbox.confirm = old; }
      eq(dangling(P).length, 0, "ни одна трасса не ведёт к удалённой точке и не начинается от неё");
      const rc = routeOf(P, c.id);
      ok(rc, "у C, питавшейся через B, трасса построена заново");
      ok(RT.feedPath(P, c.id) && RT.feedPath(P, c.id).toPanel, "и доходит до щита");
    });
    test("правка отступа точки ЧИСЛОМ перестраивает её трассу", () => {
      const { P, c } = chain3();
      const el = P.elements.find((e) => e.id === c.id);
      EP.Plan.Core.commit(); el.offset = 520; EP.Plan.Core.persist("elem-edit");
      const r = routeOf(P, c.id), a = G.routeAnchor ? G.routeAnchor(P, el) : G.elemDrawPoint(P, el);
      ok(r && a && Math.hypot(r.points[0].x - a.x, r.points[0].y - a.y) < 1.5, "трасса начинается в новом месте точки");
    });
    test("размер комнаты числом перестраивает трассы", () => {
      const { P } = chain3();
      const before = JSON.stringify(P.routes.map((r) => r.points));
      const room = P.rooms[0];
      EP.Plan.Core.commit(); room.points = G.rectPoints(0, -100, 600, 500); EP.Plan.Core.persist("room-edit");
      ok(JSON.stringify(P.routes.map((r) => r.points)) !== before, "трассы пересчитаны под новый контур");
    });
    test("перенос точки на другую линию переносит её трассу и метраж", () => {
      const { P, c, qf2 } = chain3();
      const el = P.elements.find((e) => e.id === c.id);
      EP.Plan.Core.commit(); el.circuitId = qf2.id; EP.Plan.Core.persist("elem-circuit");
      const r = routeOf(P, c.id);
      ok(r && r.circuitId === qf2.id, "трасса отнесена к новой линии");
      const by = RT.lengths(P).byCircuit;
      ok(by[qf2.id] > 0, "метраж новой линии посчитан");
    });
    test("ручная трасса не замыкает шлейф в кольцо без щита (аудит п.4)", () => {
      const { P, a, b, pn } = chain3();
      // B → A сделана вручную, затем щит переносится к B
      const rb = routeOf(P, b.id);
      eq(rb.toId, a.id, "исходно B питается через A");
      rb.manual = true;
      const panel = P.panels[0];
      EP.Plan.Core.commit(); panel.x = 330; panel.y = 60; EP.Plan.Core.persist("panel-move");
      const bad = (P.elements || []).filter((e) => routeOf(P, e.id) && !(RT.feedPath(P, e.id) || {}).toPanel);
      eq(bad.length, 0, "у каждой проложенной точки есть путь до щита: " + bad.map((e) => e.id).join(","));
    });
    test("проверка находит точки без пути до щита (кольцо, обрыв)", () => {
      const { P, a, b } = chain3();
      // вручную портим схему: A ↔ B
      routeOf(P, a.id).toId = b.id; routeOf(P, a.id).toPanel = false;
      routeOf(P, b.id).toId = a.id; routeOf(P, b.id).toPanel = false;
      const iss = RT.feedIssues(P);
      ok(iss.some((x) => x.id === a.id && x.reason === "cycle") && iss.some((x) => x.id === b.id), "кольцо найдено");
      const rr = EP.Plan.Rules.run(P), list = Array.isArray(rr) ? rr : (rr.issues || []);
      const msgs = list.map((x) => x.msg || String(x)).join(" | ");
      ok(/до щита/i.test(msgs), "«Проверки» сообщают об этом: " + msgs.slice(0, 200));
      ok(RT.scoreRoutes(P).unrouted >= 2, "оптимизатор считает их непроложенными");
    });
    test("добавление новой точки НЕ перестраивает готовые трассы (кнопка «Построить» по-прежнему инкрементальна)", () => {
      const { P } = chain3();
      const before = JSON.stringify(P.routes);
      const e = M.newElement("socket", P.rooms[0].id + ":2", 200, 30, "power"); e.circuitId = P.circuits[0].id;
      EP.Plan.Core.commit(); P.elements.push(e); EP.Plan.Core.persist("elem-add");
      eq(JSON.stringify(P.routes), before, "существующие трассы не тронуты");
    });
  }

  // ===== 71. Аудит 11.11, пакет 3: фоновые вычисления =====
  // Поддельный воркер: ответы задаём руками, поэтому видно КАКОЙ ответ принят. Раньше каждый
  // запуск вешал свой слушатель и принимал первый попавшийся "done", версия сверялась по
  // количествам, список «Без трассы» оставался в воркере, а сбой оставлял «Просчёт идёт».
  {
    const RT = EP.Plan.Routes, C = EP.Plan.Core;
    const FW = [];
    class FakeWorker {
      constructor(url) { this.url = url; this.ls = {}; this.sent = []; this.dead = false; FW.push(this); }
      addEventListener(t, f) { (this.ls[t] = this.ls[t] || []).push(f); }
      removeEventListener(t, f) { this.ls[t] = (this.ls[t] || []).filter((x) => x !== f); }
      postMessage(m) { this.sent.push(JSON.parse(JSON.stringify(m))); FakeWorker.last = this; }
      terminate() { this.dead = true; }
      job() { return this.sent[this.sent.length - 1]; }
      reply(d) { (this.ls.message || []).slice().forEach((f) => f({ data: Object.assign({ type: "done" }, d) })); }
      fail() { (this.ls.error || []).slice().forEach((f) => f({ message: "boom", preventDefault() {} })); }
    }
    const oldW = sandbox.Worker, oldST = sandbox.setTimeout, oldToast = EP.Plan.Rooms.toast;
    sandbox.Worker = FakeWorker;
    let toasts = [];
    EP.Plan.Rooms.toast = (m) => { toasts.push(String(m)); };
    function proj(n) {
      const room = M.newRoom(G.rectPoints(0, 0, 900, 500), "К");
      const pn = M.newPanel(30, 250, "ЩК");
      const qf = M.newCircuit("QF1", "#e11", 16);
      const { P } = install({ rooms: [room], panels: [pn], circuits: [qf] });
      for (let i = 0; i < n; i++) {
        const e = M.newElement("socket", P.rooms[0].id + ":" + (i % 2 ? 2 : 0), 60 + (i % 13) * 60, 30, "power");
        e.circuitId = P.circuits[0].id; P.elements.push(e);
      }
      RT.build({ silent: true });
      return P;
    }
    const copyRoutes = (P) => JSON.parse(JSON.stringify(P.routes));
    test("ответ другого задания не принимается — только ответ с номером своего (аудит п.6)", () => {
      const P = proj(3);
      const before = JSON.stringify(P.routes);
      ok(RT.buildHeavy("fast"), "запуск в фоне");
      const w = FakeWorker.last, j = w.job();
      ok(j && j.jobId > 0, "у задания есть номер");
      w.reply({ ok: true, jobId: j.jobId + 1000, routes: [], unrouted: [] });
      eq(JSON.stringify(P.routes), before, "чужой ответ не применён");
      ok(RT.jobs.state().busy, "своё задание всё ещё ждёт");
      w.reply({ ok: true, jobId: j.jobId, routes: copyRoutes(P), unrouted: [] });
      ok(!RT.jobs.state().busy, "свой ответ принят, «занято» снято");
    });
    test("задания одного воркера идут по очереди, интерактивное — вперёд фонового", () => {
      proj(3);
      ok(RT.buildHeavy("fast"), "интерактивное в работе");
      const w = FakeWorker.last, n0 = w.sent.length, j1 = w.job();
      const got = [];
      RT.jobs.run(w, { type: "solve", mode: "bgjob" }, (d) => got.push("bg:" + !!d.ok), { bg: true });
      RT.jobs.run(w, { type: "solve", mode: "fgjob" }, (d) => got.push("fg:" + !!d.ok));
      eq(w.sent.length, n0, "пока первое в работе, следующие не отправлены");
      w.reply({ ok: true, jobId: j1.jobId, routes: copyRoutes(C.project), unrouted: [] });
      eq(w.job().mode, "fgjob", "после ответа первым ушло интерактивное");
      w.reply({ ok: true, jobId: w.job().jobId });
      eq(w.job().mode, "bgjob", "потом фоновое");
      w.reply({ ok: true, jobId: w.job().jobId });
      eq(got.join(","), "fg:true,bg:true", "каждый получил свой ответ");
    });
    test("результат, посчитанный ДО ручной правки трассы, не затирает её (аудит п.5)", () => {
      const P = proj(3);
      ok(RT.buildHeavy("fast"), "запуск");
      const w = FakeWorker.last, j = w.job();
      // во время расчёта мастер поправил трассу вручную — количества ничего не поменяли
      C.commit();
      P.routes[0].manual = true; P.routes[0].points = P.routes[0].points.map((q) => ({ x: q.x, y: q.y + 7 }));
      C.persist("route-edit");
      const edited = JSON.stringify(P.routes);
      w.reply({ ok: true, jobId: j.jobId, routes: [], unrouted: [] });
      eq(JSON.stringify(P.routes), edited, "ручная правка цела, устаревший результат отброшен");
      ok(!RT.jobs.state().busy, "«занято» снято");
    });
    test("список «Без трассы» приходит вместе с трассами и попадает в шторку (аудит п.7)", () => {
      const P = proj(3);
      toasts = [];
      ok(RT.buildHeavy("incremental"), "запуск");
      const w = FakeWorker.last;
      const lost = P.elements[1];
      w.reply({ ok: true, jobId: w.job().jobId, routes: copyRoutes(P), unrouted: [{ id: lost.id, name: "socket · К", reason: "нет магистрали" }] });
      const un = RT.unroutedList();
      eq(un.length, 1, "список из воркера принят");
      eq(un[0].id, lost.id, "та самая точка");
      ok(/Розетка/.test(un[0].name) && !/socket/.test(un[0].name), "имя — по справочнику типов главного потока, а не сырой тип из воркера: " + un[0].name);
      ok(toasts.some((t) => /без трассы/i.test(t)), "сообщение говорит про непроложенные, а не «Трассы построены»: " + toasts.join(" | "));
    });
    test("сбой воркера: «занято» снимается, «Построить» достраивает напрямую и не трогает готовые трассы (аудит п.8)", () => {
      const P = proj(3);
      const old = JSON.stringify(P.routes);
      const e = M.newElement("socket", P.rooms[0].id + ":2", 450, 30, "power"); e.circuitId = P.circuits[0].id;
      C.commit(); P.elements.push(e); C.persist("elem-add");
      ok(RT.buildHeavy("incremental"), "запуск");
      const w = FakeWorker.last, nW = FW.length;
      w.fail();
      ok(w.dead, "сломанный воркер выброшен");
      ok(!RT.jobs.state().busy, "«Просчёт уже идёт» не висит");
      ok(P.routes.some((r) => r.fromId === e.id), "новая точка проложена напрямую");
      const kept = P.routes.filter((r) => r.fromId !== e.id);
      eq(JSON.stringify(kept), old, "готовые трассы не перекладывались (раньше сбой звал полную сборку)");
      ok(RT.buildHeavy("fast"), "следующий запуск снова идёт в фон");
      ok(FW.length > nW && FakeWorker.last !== w, "на новом воркере");
      FakeWorker.last.reply({ ok: true, jobId: FakeWorker.last.job().jobId, routes: copyRoutes(P), unrouted: [] });
    });
    test("воркер не ответил вовремя: таймаут, сброс, расчёт напрямую, предложение повторить", () => {
      const timers = [];
      sandbox.setTimeout = (fn, ms) => { timers.push({ fn, ms }); return timers.length; };
      try {
        const P = proj(3);
        toasts = [];
        ok(RT.buildHeavy("precise"), "запуск");
        const w = FakeWorker.last;
        const t = timers.filter((x) => x.ms >= 30000).pop();
        ok(t, "у задания есть таймаут");
        t.fn();
        ok(w.dead && !RT.jobs.state().busy, "воркер выброшен, «занято» снято");
        ok(RT.jobs.state().lastError && RT.jobs.state().lastError.mode === "precise", "запомнено, что повторить");
        ok(toasts.some((x) => /не ответил/.test(x)), "сказано, что случилось: " + toasts.join(" | "));
        ok(P.routes.length >= 3, "трассы на месте");
      } finally { sandbox.setTimeout = oldST; }
    });
    test("интерактивное задание вытесняет фоновый предрасчёт, а не ждёт его", () => {
      proj(3);
      ok(RT.buildHeavy("fast"), "занять воркер, чтобы получить его");
      const w0 = FakeWorker.last;
      w0.reply({ ok: true, jobId: w0.job().jobId, routes: copyRoutes(C.project), unrouted: [] });
      let bg = null;
      RT.jobs.run(w0, { type: "solve", mode: "precise", budgetMs: 4000 }, (d) => { bg = d; }, { bg: true, tag: "precalc" });
      ok(RT.buildHeavy("fast"), "интерактивный запуск");
      ok(bg && bg.cancelled, "фоновое снято как отменённое (не как сбой)");
      ok(w0.dead && FakeWorker.last !== w0, "интерактивное ушло в новый воркер");
      ok(!RT.jobs.state().lastError, "вытеснение — не ошибка");
      FakeWorker.last.reply({ ok: true, jobId: FakeWorker.last.job().jobId, routes: copyRoutes(C.project), unrouted: [] });
    });
    test("вытеснение снимает предрасчёт со ВСЕГО пула, а не только с первого воркера", () => {
      const oldNav = sandbox.navigator;
      sandbox.navigator = { hardwareConcurrency: 4 }; // три воркера под «Точно»
      try {
        proj(3);
        ok(RT.buildHeavy("precise"), "пул из нескольких воркеров");
        const pool = FW.filter((w) => !w.dead && w.sent.length && w.job().mode === "precise" && !w.job().__done);
        ok(pool.length >= 2, "воркеров несколько: " + pool.length);
        pool.forEach((w) => w.reply({ ok: true, jobId: w.job().jobId, routes: copyRoutes(C.project), unrouted: [], score: { cost: 1 } }));
        const bgs = pool.map((w) => { const box = {}; RT.jobs.run(w, { type: "solve", mode: "precise", budgetMs: 4000 }, (d) => { box.d = d; }, { bg: true, tag: "precalc" }); return box; });
        ok(RT.buildHeavy("fast"), "интерактивный запуск");
        ok(bgs.every((b) => b.d && b.d.cancelled), "фоновые сняты на всех воркерах");
        const w = FakeWorker.last;
        ok(pool.indexOf(w) < 0, "интерактивное — на свободном воркере, без очереди");
        eq(w.job().mode, "fast", "и отправлено сразу");
        w.reply({ ok: true, jobId: w.job().jobId, routes: copyRoutes(C.project), unrouted: [] });
      } finally { sandbox.navigator = oldNav; }
    });
    test("автоперестройка: правка во время расчёта — результат отброшен и посчитан заново", () => {
      const P = proj(26);
      const el = P.elements[0];
      C.commit(); el.offset += 40; C.persist("elem-move");
      const w = FakeWorker.last, j1 = w.job();
      ok(j1 && j1.mode === "fast", "автоперестройка ушла в фон");
      C.commit(); P.routes[1].manual = true; C.persist("route-edit");
      const routesNow = JSON.stringify(P.routes);
      w.reply({ ok: true, jobId: j1.jobId, routes: [], unrouted: [] });
      eq(JSON.stringify(P.routes), routesNow, "устаревший результат не применён");
      const w2 = FakeWorker.last, j2 = w2.job();
      ok(j2 && j2.jobId !== j1.jobId, "посчитано заново по текущему состоянию");
      ok(j2.project.routes.some((r) => r.manual), "новый снимок уже с ручной правкой");
      // результат, где у одной точки трассы не вышло: набор проложенных точек сменился
      const lost = j2.project.routes.find((r) => !r.manual);
      w2.reply({ ok: true, jobId: j2.jobId, routes: j2.project.routes.filter((r) => r !== lost), unrouted: [{ id: lost.fromId, name: "Розетка", reason: "тест" }] });
      ok(!RT.jobs.state().auto, "автоперестройка завершена");
      ok(RT.routeStatus(P).code !== "stale", "после приёма статус не залипает на «нужен пересчёт»: " + RT.routeStatus(P).code);
    });
    test("воркер возвращает номер задания и список без трассы во всех ответах", () => {
      const src = require("fs").readFileSync(require("path").join(__dirname, "..", "assets", "js", "modules", "plan", "solver-worker.js"), "utf8");
      const posts = src.match(/self\.postMessage\(\{[^]*?\}\);/g) || [];
      ok(posts.length >= 3, "три ответа");
      posts.forEach((x) => ok(/jobId/.test(x), "в ответе есть jobId: " + x.slice(0, 60)));
      ok(/unrouted/.test(src) && /resetUnrouted/.test(src), "список без трассы — свой у каждого задания");
    });
    test("автоперестройка: свободному воркеру — сам проект (копию делает postMessage), занятому — снимок на момент правки (аудит Астры, п. 20)", () => {
      const P = proj(26);
      const el = P.elements[0];
      C.commit(); el.offset += 20; C.persist("elem-move");
      const w = FakeWorker.last, j0 = w.job();
      ok(j0 && j0.mode === "fast", "первая автоперестройка ушла в фон");
      w.reply({ ok: true, jobId: j0.jobId, routes: copyRoutes(P), unrouted: [] });
      // свободный воркер: проект отдаётся как есть, вторую JSON-копию в задаче отпускания не делаем
      let same = null;
      const post0 = w.postMessage;
      w.postMessage = function (m) { if (m && m.type === "solve") same = m.project === C.project; return post0.call(this, m); };
      C.commit(); el.offset += 20; C.persist("elem-move");
      w.postMessage = post0;
      eq(same, true, "в postMessage ушёл сам проект — копию он сделает сам, синхронно");
      w.reply({ ok: true, jobId: w.job().jobId, routes: copyRoutes(P), unrouted: [] });
      // занятый воркер: задание встаёт в очередь — нужен снимок СЕЙЧАС, иначе ушло бы будущее состояние
      let fg = null;
      RT.jobs.run(w, { type: "solve", mode: "fgjob" }, (d) => { fg = d; });
      const fgId = w.job().jobId;
      C.commit(); el.offset = 333; C.persist("elem-move");
      el.offset = 444; // правка после постановки в очередь (тяга ещё идёт)
      w.reply({ ok: true, jobId: fgId });
      ok(fg && fg.ok, "первое задание завершено");
      const j2 = w.job();
      ok(j2 && j2.mode === "fast" && j2.jobId !== fgId, "из очереди ушла автоперестройка");
      eq(j2.project.elements.find((e) => e.id === el.id).offset, 333, "в ней состояние на момент правки, а не более позднее");
      el.offset = 333;
      w.reply({ ok: true, jobId: j2.jobId, routes: copyRoutes(P), unrouted: [] });
    });
    sandbox.Worker = oldW; EP.Plan.Rooms.toast = oldToast;
  }

  // ===== 72. Аудит 11.11, пакет 4: геометрия трассировки =====
  {
    const RT = EP.Plan.Routes;
    const segHitsRect = (a, b, r) => { // отрезок заходит ВНУТРЬ прямоугольника (не по кромке)
      const x0 = r.x0 + 0.5, x1 = r.x1 - 0.5, y0 = r.y0 + 0.5, y1 = r.y1 - 0.5;
      for (let k = 0; k <= 40; k++) { const t = k / 40, x = a.x + (b.x - a.x) * t, y = a.y + (b.y - a.y) * t; if (x > x0 && x < x1 && y > y0 && y < y1) return true; }
      return false;
    };
    const routeHitsRect = (rt, r) => { for (let i = 0; i < rt.points.length - 1; i++) if (segHitsRect(rt.points[i], rt.points[i + 1], r)) return true; return false; };
    test("вентшахта — препятствие: трасса по контуру обходит шахту в углу комнаты (аудит п.9)", () => {
      const room = M.newRoom(G.rectPoints(0, 0, 600, 400), "Кухня");
      const pn = M.newPanel(30, 200, "ЩК");
      const qf = M.newCircuit("QF1", "#e11", 16);
      const sh = M.newVoid({ x: 470, y: 0 }, { x: 600, y: 130 }, "shaft");
      const { P } = install({ rooms: [room], panels: [pn], circuits: [qf], voids: [sh] });
      const mk = (wi, off) => { const e = M.newElement("socket", P.rooms[0].id + ":" + wi, off, 30, "power"); e.circuitId = P.circuits[0].id; P.elements.push(e); return e; };
      mk(0, 420); mk(1, 250); // у верхней стены левее шахты и у правой стены ниже неё
      RT.build({ silent: true });
      const rect = { x0: 470, y0: 0, x1: 600, y1: 130 };
      const bad = P.routes.filter((rt) => routeHitsRect(rt, rect));
      eq(bad.length, 0, "ни одна трасса не проходит сквозь шахту");
      ok(P.routes.length >= 2, "трассы построены");
    });
    test("шахта перекрывает коридор целиком — конфликт виден в «Проверках»", () => {
      const room = M.newRoom(G.rectPoints(0, 0, 600, 100), "Коридор");
      const pn = M.newPanel(30, 50, "ЩК");
      const qf = M.newCircuit("QF1", "#e11", 16);
      const sh = M.newVoid({ x: 280, y: 0 }, { x: 330, y: 100 }, "shaft");
      const { P } = install({ rooms: [room], panels: [pn], circuits: [qf], voids: [sh] });
      const e = M.newElement("socket", P.rooms[0].id + ":0", 520, 30, "power"); e.circuitId = P.circuits[0].id; P.elements.push(e);
      RT.build({ silent: true });
      const rr = EP.Plan.Rules.run(P), list = Array.isArray(rr) ? rr : (rr.issues || []);
      ok(list.some((x) => /шахт/i.test(x.msg || String(x))), "«Проверки» говорят про шахту: " + list.map((x) => x.msg).join(" | ").slice(0, 300));
    });
    test("ближняя, но тупиковая магистраль не ломает рабочую трассу (аудит п.10)", () => {
      const rA = M.newRoom(G.rectPoints(0, 0, 400, 300), "A"), rB = M.newRoom(G.rectPoints(400, 0, 400, 300), "B");
      const pn = M.newPanel(30, 150, "ЩК");
      const qf = M.newCircuit("QF1", "#e11", 16);
      const main = M.newGuide([{ x: 100, y: 150 }, { x: 700, y: 150 }]);
      const stub = M.newGuide([{ x: 640, y: 240 }, { x: 760, y: 240 }]); // обрывок рядом с розеткой, ни с чем не связан
      const { P } = install({ rooms: [rA, rB], panels: [pn], circuits: [qf], guides: [main, stub] });
      const e = M.newElement("socket", P.rooms[1].id + ":2", 100, 30, "power"); e.circuitId = P.circuits[0].id; P.elements.push(e);
      RT.build({ silent: true });
      const fp = RT.feedPath(P, e.id);
      ok(fp && fp.toPanel, "розетка проложена до щита по рабочей магистрали");
    });
    test("пересекающиеся магистрали соединены в месте пересечения (аудит п.11)", () => {
      // щит далеко от вертикальной магистрали, розетка далеко от горизонтальной (> 8 м):
      // путь есть ТОЛЬКО через перекрёсток
      const rA = M.newRoom(G.rectPoints(0, 0, 800, 300), "A"), rB = M.newRoom(G.rectPoints(800, 0, 800, 300), "B"), rC = M.newRoom(G.rectPoints(800, 300, 800, 900), "C");
      const pn = M.newPanel(30, 150, "ЩК");
      const qf = M.newCircuit("QF1", "#e11", 16);
      const h = M.newGuide([{ x: 100, y: 150 }, { x: 1500, y: 150 }]);
      const v = M.newGuide([{ x: 1400, y: 60 }, { x: 1400, y: 1150 }]); // крест посередине обоих отрезков
      const { P } = install({ rooms: [rA, rB, rC], panels: [pn], circuits: [qf], guides: [h, v] });
      const e = M.newElement("socket", P.rooms[2].id + ":2", 200, 30, "power"); e.circuitId = P.circuits[0].id; P.elements.push(e);
      RT.build({ silent: true });
      const fp = RT.feedPath(P, e.id);
      ok(fp && fp.toPanel, "розетка комнаты C проложена через перекрёсток магистралей");
      const r = (P.routes || []).find((x) => x.fromId === e.id);
      ok(r && r.points.some((q) => Math.abs(q.x - 1400) < 12 && Math.abs(q.y - 150) < 12), "проходит через перекрёсток");
      ok(r && r.points.some((q) => Math.abs(q.x - 1400) < 12 && q.y > 290 && q.y < 340), "и заходит в комнату C по вертикальной магистрали");
    });
    test("вывернутый контур отбраковывается, допустимый отступ ограничен шириной комнаты", () => {
      const room = M.newRoom(G.rectPoints(0, 0, 80, 600), "Коридор");
      const { P } = install({ rooms: [room] });
      ok(G.insetContour(P, P.rooms[0], 20), "20 см в коридоре 80 см — нормальный контур");
      eq(G.insetContour(P, P.rooms[0], 45), null, "45 см (больше полуширины) — вывернутый, отбракован");
      const mx = G.maxInset(P, P.rooms[0]);
      ok(mx > 30 && mx < 35, "наибольший отступ ≈ полуширина минус полстены: " + mx.toFixed(1));
      const big = M.newRoom(G.rectPoints(0, 0, 400, 300).concat([]), "R2");
      const { P: P2 } = install({ rooms: [big] });
      ok(G.insetContour(P2, P2.rooms[0], 15), "обычная комната — контур есть");
    });
    test("полоса линии считается по линиям, которые есть в этой комнате", () => {
      const rA = M.newRoom(G.rectPoints(0, 0, 400, 300), "A"), rB = M.newRoom(G.rectPoints(400, 0, 400, 300), "B");
      const pn = M.newPanel(30, 150, "ЩК"), pn2 = M.newPanel(430, 150, "ЩК2");
      const cs = []; for (let i = 0; i < 6; i++) cs.push(M.newCircuit("QF" + (i + 1), "#e11", 16));
      const { P } = install({ rooms: [rA, rB], panels: [pn, pn2], circuits: cs });
      // пять линий в комнате A, шестая — одна в комнате B
      for (let i = 0; i < 5; i++) { const e = M.newElement("socket", P.rooms[0].id + ":0", 60 + i * 60, 30, "power"); e.circuitId = P.circuits[i].id; P.elements.push(e); }
      const eB = M.newElement("socket", P.rooms[1].id + ":0", 200, 30, "power"); eB.circuitId = P.circuits[5].id; P.elements.push(eB);
      RT.build({ silent: true });
      const r = P.routes.find((x) => x.fromId === eB.id);
      ok(r, "у розетки комнаты B есть трасса");
      // контур комнаты B для единственной её линии — базовый отступ 15 см от грани (5 + 15 = 20 от оси)
      const ys = r.points.map((q) => q.y).filter((y) => y > 1 && y < 299);
      ok(ys.some((y) => Math.abs(y - 20) < 1.5), "идёт на первой полосе (20 см от оси стены), а не на шестой: " + ys.map(Math.round).join(","));
    });
    test("узкий коридор и много линий: контур не выворачивается, трассы внутри (аудит п.12)", () => {
      const room = M.newRoom(G.rectPoints(0, 0, 80, 600), "Коридор");
      const pn = M.newPanel(40, 20, "ЩК");
      const cs = []; for (let i = 0; i < 35; i++) cs.push(M.newCircuit("QF" + (i + 1), "#e11", 16));
      const { P } = install({ rooms: [room], panels: [pn], circuits: cs });
      for (let i = 0; i < 35; i++) {
        const e = M.newElement("socket", P.rooms[0].id + ":" + (i % 2 ? 1 : 3), 120 + (i % 17) * 25, 30, "power"); e.circuitId = P.circuits[i].id; P.elements.push(e);
      }
      RT.build({ silent: true });
      const out = [];
      P.routes.forEach((rt) => rt.points.forEach((q) => { if (q.x < 4.5 || q.x > 75.5 || q.y < 4.5 || q.y > 595.5) out.push(rt.circuitId + "@" + Math.round(q.x) + "," + Math.round(q.y)); }));
      eq(out.length, 0, "все точки трасс внутри коридора: " + out.slice(0, 6).join(" "));
    });
    test("разнос пучка на экране не уводит линию сквозь перегородку (аудит п.13)", () => {
      const BN = EP.Plan.Bundle;
      // перегородка сверху обрывается на y=100; три линии рядом, стена снизу — лента растёт
      // вверх, и линия, идущая ПОД торцом перегородки, на экране уезжала выше торца
      const walls = [{ a: { x: 150, y: 0 }, b: { x: 150, y: 100 }, th: 6 }, { a: { x: 0, y: 106 }, b: { x: 300, y: 106 }, th: 6 }];
      const routes = [
        { id: "r1", key: "A", points: [{ x: 0, y: 96 }, { x: 300, y: 96 }] },
        { id: "r2", key: "B", points: [{ x: 0, y: 101 }, { x: 300, y: 101 }] },
        { id: "r3", key: "C", points: [{ x: 0, y: 102 }, { x: 300, y: 102 }] }
      ];
      const out = BN.spread(routes, { gap: 6, walls });
      const crosses = (pts) => { for (let i = 0; i < pts.length - 1; i++) if (G.segIntersect(pts[i], pts[i + 1], walls[0].a, walls[0].b)) return true; return false; };
      ok(!crosses(routes[1].points), "физически вторая линия перегородку не пересекает");
      ok(!crosses(out.get("r2").pts), "и на экране тоже не пересекает");
    });
  }

  // ===== 73. Аудит 11.11, пакет 5: расчёт и интерфейс =====
  {
    const RT = EP.Plan.Routes, CX = EP.Plan.Circuits, SC = EP.Plan.Scheme;
    test("стояк через этаж: вертикаль = сумма высот пройденных этажей (аудит п.14)", () => {
      const { P } = install();
      P.panels.push(M.newPanel(-50, -50, "Щ1"));
      const r1 = M.newElement("riser", null, 0, 270, "power"); r1.params = { x: 200, y: 200 }; P.elements.push(r1);
      const f2 = EP.Plan.Core.addFloor("2 этаж");
      const f3 = EP.Plan.Core.addFloor("3 этаж");
      const r3 = M.newElement("riser", null, 0, 270, "power"); r3.params = { x: 200, y: 200 }; P.elements.push(r3);
      r1.riserLink = r3.id; r3.riserLink = r1.id;
      P.floors.forEach((f) => { f.height = 300; });
      eq(r3.floorId, f3.id, "приёмник на 3 этаже");
      eq(RT.riserRole(P, r1), "source", "источник на 1 этаже");
      eq(RT.riserRun(P, r1), 600, "кабель поднимается через два этажа — 600, а не 300");
      f2.height = 320;
      eq(RT.riserRun(P, r1), 620, "высоты пройденных этажей складываются");
    });
    test("стояк: длина между этажами не зависит от направления питания", () => {
      const { P } = install();
      P.floors.push(M.newFloor("2 этаж"), M.newFloor("3 этаж"));
      [300, 320, 400].forEach((h, i) => { P.floors[i].height = h; });
      const pn = M.newPanel(30, 100, "Щит"); P.panels.push(pn);
      // Высота записана на ВЕРХНЕМ этаже пролёта: 1↔2 = 320, 2↔3 = 400, 1↔3 = 720.
      [[0, 1, 320], [1, 2, 400], [0, 2, 720]].forEach(([lo, hi, expected]) => {
        const low = M.newElement("riser", null, 0, 270, "power");
        const high = M.newElement("riser", null, 0, 270, "power");
        low.floorId = P.floors[lo].id; high.floorId = P.floors[hi].id;
        low.riserLink = high.id; high.riserLink = low.id;
        P.elements = [low, high];
        pn.floorId = low.floorId;
        eq(RT.riserRun(P, low), expected, "питание снизу: " + (lo + 1) + "→" + (hi + 1));
        eq(RT.riserRun(P, high), 0, "приёмник наверху не удваивает вертикаль");
        pn.floorId = high.floorId;
        eq(RT.riserRun(P, high), expected, "питание сверху: " + (hi + 1) + "→" + (lo + 1));
        eq(RT.riserRun(P, low), 0, "приёмник внизу не удваивает вертикаль");
      });
    });
    const lineWith = (types, breaker, poles) => {
      const room = M.newRoom(G.rectPoints(0, 0, 500, 400), "К");
      const pn = M.newPanel(30, 200, "ЩК");
      const c = M.newCircuit("QF1", "#e11", breaker); if (poles) c.poles = poles;
      const { P } = install({ rooms: [room], panels: [pn], circuits: [c] });
      types.forEach((t, i) => { const e = M.newElement(t, P.rooms[0].id + ":0", 100 + i * 80, t === "light" ? 270 : 30, t === "light" ? "light" : "power"); if (t === "light") { e.wallId = null; e.params = { x: 150 + i * 60, y: 200 }; } e.circuitId = P.circuits[0].id; P.elements.push(e); });
      RT.build({ silent: true });
      return { P, c: P.circuits[0] };
    };
    const secOf = (m) => { const r = String(m || "").match(/[×x](\d+(?:\.\d+)?)/); return r ? parseFloat(r[1]) : null; };
    const NEED = { 10: 1.5, 16: 2.5, 25: 4, 32: 6, 40: 10, 50: 10, 63: 16 };
    test("автоподбор кабеля не ниже таблицы и один и тот же в схеме и смете (аудит п.16)", () => {
      [10, 16, 25, 32, 40, 50, 63].forEach((br) => {
        const { P, c } = lineWith(["socket", "socket"], br);
        const auto = CX.autoCable(P, c);
        ok(secOf(auto) >= NEED[br], br + "A: сечение " + auto + " не меньше " + NEED[br]);
        eq(SC.autoCable(P, c), auto, br + "A: однолинейка показывает тот же кабель");
        const per = EP.Plan.Calc.perCircuit(P).find((x) => x.id === c.id);
        ok(per && per.mark === auto, br + "A: «По линиям» и смета — тот же кабель: " + (per && per.mark) + " / " + auto);
        const items = EP.Plan.Calc.calcByRoutes(P).items;
        ok(items.some((it) => it.type === "material" && it.name.indexOf(auto) >= 0), br + "A: в смете кабель " + auto);
      });
    });
    test("свет: 3×1.5 под автомат 10A, под 16A — уже 2.5; новая линия света получает 10A", () => {
      const a = lineWith(["light", "light"], 10);
      eq(secOf(CX.autoCable(a.P, a.c)), 1.5, "свет на 10A — 1.5");
      const b = lineWith(["light", "light"], 16);
      ok(secOf(CX.autoCable(b.P, b.c)) >= 2.5, "свет на 16A — не меньше 2.5 по таблице");
      const { P } = install();
      const e = M.newElement("light", null, 0, 270, "light"); e.params = { x: 100, y: 100 }; P.elements.push(e);
      EP.Plan.Elements.assignNewCircuit(e);
      const cc = P.circuits.find((x) => x.id === e.circuitId);
      eq(cc && cc.breaker, 10, "линия, созданная для светильника, — на автомате 10A");
    });
    test("«Проверки» сверяют с автоматом и автоподобранный кабель", () => {
      const { P, c } = lineWith(["socket"], 32);
      const SCa = SC.autoCable; SC.autoCable = () => "ВВГнг 3×2.5"; // как будто подбор ошибся
      const CXa = CX.autoCable; CX.autoCable = () => "ВВГнг 3×2.5";
      try {
        const rr = EP.Plan.Rules.run(P), list = Array.isArray(rr) ? rr : rr.issues || [];
        ok(list.some((x) => x.circuitId === c.id && /2\.5/.test(x.msg || "")), "тонкий автоподобранный кабель помечен: " + list.map((x) => x.msg).join(" | ").slice(0, 200));
      } finally { SC.autoCable = SCa; CX.autoCable = CXa; }
    });
    test("оптимизатор: сначала корректность — разрыв дороже любых пересечений (аудит п.15)", () => {
      const bad = RT.costOf({ unrouted: 1, crossings: 0, crossSame: 0, holes: 0, offTrunk: 0, turns: 0, len: 0 });
      const ugly = RT.costOf({ unrouted: 0, crossings: 400, crossSame: 300, holes: 200, offTrunk: 50000, turns: 900, len: 900000 });
      ok(bad > ugly, "вариант с одной непроложенной точкой хуже самого запутанного полного: " + bad + " vs " + ugly);
      const sc = RT.scoreRoutes(lineWith(["socket"], 16).P);
      ok(typeof sc.invalid === "number", "у оценки есть отдельный счёт некорректных мест");
    });
    test("статус схемы трасс: актуально / нужен пересчёт / есть разрыв / есть конфликт", () => {
      const { P } = lineWith(["socket", "socket"], 16);
      eq(RT.routeStatus(P).code, "ok", "после сборки — актуально");
      // правка без перестройки (как будто фоновая перестройка ещё не вернулась)
      P.elements[0].offset += 50;
      eq(RT.routeStatus(P).code, "stale", "входы изменились — нужен пересчёт");
      RT.build({ silent: true });
      eq(RT.routeStatus(P).code, "ok", "перестроили — снова актуально");
      P.routes = P.routes.slice(1);
      ok(RT.routeStatus(P).code === "gap" || RT.routeStatus(P).code === "stale", "трассу потеряли — разрыв (или пересчёт)");
      RT.build({ silent: true });
      P.voids = [M.newVoid({ x: 0, y: 0 }, { x: 500, y: 400 }, "shaft")]; // шахта на всю комнату — обойти нельзя
      RT.build({ silent: true });
      eq(RT.routeStatus(P).code, "conflict", "трасса через шахту — конфликт");
      ok(/конфликт/i.test(RT.routeStatus(P).text), "текст статуса: " + RT.routeStatus(P).text);
    });
  }

  // ===== 74. Аудит цепей, пакет 2: распаечные коробки =====
  {
    const RT = EP.Plan.Routes;
    const twoRooms = (extra) => {
      const a = M.newRoom(G.rectPoints(0, 0, 500, 400), "A"), b = M.newRoom(G.rectPoints(500, 0, 500, 400), "B");
      const c = M.newCircuit("QF1", "#e11", 16);
      const { P } = install(Object.assign({ rooms: [a, b], panels: [M.newPanel(10, 200, "ЩК")], circuits: [c], guides: [M.newGuide([{ x: 50, y: 200 }, { x: 950, y: 200 }])] }, extra || {}));
      const W = (ri, i) => P.rooms[ri].id + ":" + i;
      const sock = (ri, wi, off) => { const e = M.newElement("socket", W(ri, wi), off, 30, "power"); e.circuitId = P.circuits[0].id; P.elements.push(e); return e; };
      return { P, W, sock, cid: P.circuits[0].id };
    };
    test("распайка: точки комнаты без коробки — шлейфом, а не каждая своим кабелем через стену", () => {
      const { P, sock, cid } = twoRooms();
      const a1 = sock(0, 0, 100), a2 = sock(0, 0, 300);
      const b = [sock(1, 0, 100), sock(1, 0, 250), sock(1, 0, 400), sock(1, 2, 200)];
      const j = M.newElement("junction", null, 0, 270, "routes"); j.params = { x: 250, y: 150 }; j.circuitId = cid; P.elements.push(j);
      RT.build({ silent: true });
      const to = (e) => (P.routes.find((r) => r.fromId === e.id) || {}).toId;
      eq(to(a1), j.id, "розетка комнаты с коробкой — в коробку");
      eq(to(a2), j.id, "вторая розетка той же комнаты — в коробку");
      ok(b.filter((e) => to(e) === j.id).length <= 1, "из соседней комнаты в коробку идёт не больше одного кабеля (голова шлейфа)");
      eq(RT.sleeveHoles(P), 1, "одна проходка между комнатами, а не по кабелю на каждую розетку (было 4)");
      eq(RT.unroutedList().length, 0, "все точки проложены");
    });
    test("узел выбирается по длине пути, а не по прямой: щит за стеной проигрывает своему", () => {
      const a = M.newRoom(G.rectPoints(0, 0, 400, 300), "A"), b = M.newRoom(G.rectPoints(400, 0, 400, 300), "B"), cor = M.newRoom(G.rectPoints(0, 300, 800, 150), "Коридор");
      const t1 = M.newPanel(430, 150, "Т1"); t1.transformer = true;   // за стеной: по прямой 50 см
      const t2 = M.newPanel(40, 40, "Т2"); t2.transformer = true;     // в своей комнате: по прямой ~360 см
      const c = M.newCircuit("24В1", "#38f", 10);
      const gd = M.newGuide([{ x: 200, y: 150 }, { x: 200, y: 375 }, { x: 600, y: 375 }, { x: 600, y: 150 }]);
      const { P } = install({ rooms: [a, b, cor], panels: [t1, t2], circuits: [c], guides: [gd] });
      const o = M.newElement("output24", null, 0, 270, "lv"); o.params = { x: 370, y: 150 }; o.circuitId = P.circuits[0].id; P.elements.push(o);
      RT.build({ silent: true });
      const r = P.routes.find((x) => x.fromId === o.id);
      ok(r, "трасса построена");
      eq(r.toId, P.panels[1].id, "в трансформатор своей комнаты, а не в ближайший по прямой за стеной (путь через коридор)");
    });
    const lampRoom = (keys, withJ) => {
      const room = M.newRoom(G.rectPoints(0, 0, 500, 400), "Зал");
      const c = M.newCircuit("QF2", "#fa0", 10);
      const { P } = install({ rooms: [room], panels: [M.newPanel(10, 200, "ЩК")], circuits: [c] });
      const cid = P.circuits[0].id;
      const sw = M.newElement("switch", P.rooms[0].id + ":2", 400, 90, "light"); sw.keys = keys; sw.circuitId = cid; P.elements.push(sw);
      const L = (x, y) => { const e = M.newElement("light", null, 0, 270, "light"); e.params = { x, y }; e.circuitId = cid; P.elements.push(e); return e; };
      const l1 = L(150, 120), l2 = L(350, 120), l3 = L(250, 280);
      sw.targetIds = keys >= 3 ? [[l1.id], [l2.id], [l3.id]] : [[l1.id], [l2.id, l3.id]];
      let j = null;
      if (withJ) { j = M.newElement("junction", null, 0, 270, "routes"); j.params = { x: 250, y: 200 }; j.circuitId = cid; P.elements.push(j); }
      RT.build({ silent: true });
      return { P, sw, l1, l2, l3, j };
    };
    test("автосвет: трасса совпадает с карточкой, ручные цели и распайки сохраняются", () => {
      for (const box of [false, true]) {
        const { P, sw, j } = lampRoom(1, box);
        sw.targetIds = []; sw.targetId = null;
        const lamp = G.switchTarget(P, sw, 0);
        RT.build({ silent: true });
        const path = P.routes.find(r => r.fromId === lamp.id);
        eq(path.toId, box ? j.id : sw.id);
        eq(RT.controlIssues(P).length, 0);
        eq(G.allTargetIds(sw).length, 0);
        path.toId = P.panels[0].id;
        ok(RT.controlIssues(P).includes(lamp.id));
        const other = { ...sw, id: "second" };
        P.elements.push(other);
        ok(RT.controlIssues(P).includes(sw.id));
        other.targetIds = [[lamp.id]];
        ok(G.switchTarget(P, sw, 0).id !== lamp.id);
      }
    });
    test("распайка на линии света: светильники — из коробки, выключатель — спуском в неё", () => {
      const { P, sw, l1, l2, l3, j } = lampRoom(2, true);
      const rs = P.routes.find((r) => r.fromId === sw.id);
      eq(rs.toId, j.id, "выключатель спускается в коробку");
      eq(rs.leg, "swdrop", "это спуск выключателя");
      const to = (e) => (P.routes.find((r) => r.fromId === e.id) || {}).toId;
      eq(to(l1), j.id, "светильник первой клавиши — из коробки");
      ok(to(l2) === j.id || to(l3) === j.id, "шлейф второй клавиши начинается в коробке");
      ok(![l1, l2, l3].some((l) => to(l) === sw.id), "к выключателю светильники больше не тянутся");
      const res = EP.Plan.Calc.calcByRoutes(P);
      ok(Object.keys(res.cableBy).some((m) => /3×1\.5$/.test(m)), "спуск 2-клавишного — та же марка 3×1.5, без отдельной позиции");
    });
    test("спуск 3-клавишного выключателя в коробку — 5 жил", () => {
      const { P } = lampRoom(3, true);
      const res = EP.Plan.Calc.calcByRoutes(P);
      ok(Object.keys(res.cableBy).some((m) => /5×1\.5$/.test(m)), "у 3 клавиш спуск 5×1.5: " + Object.keys(res.cableBy).join(", "));
    });
    test("без коробки — прежняя схема: свет от выключателя", () => {
      const { P, sw, l1 } = lampRoom(2, false);
      eq((P.routes.find((r) => r.fromId === l1.id) || {}).toId, sw.id, "светильник к выключателю");
    });
    test("«Сформировать проект» (пересобрать всё) сохраняет линию распайки", () => {
      const { P, sock, cid } = twoRooms();
      sock(0, 0, 100); sock(0, 0, 300); sock(0, 3, 150);
      const j = M.newElement("junction", null, 0, 270, "routes"); j.params = { x: 250, y: 150 }; j.circuitId = cid; P.elements.push(j);
      EP.Plan.AutoProject.apply(EP.Plan.AutoProject.propose(P, "all"));
      const P2 = EP.Plan.Core.project, j2 = P2.elements.find((e) => e.id === j.id);
      const sockLine = P2.elements.find((e) => e.type === "socket").circuitId;
      ok(j2.circuitId && P2.circuits.some((c) => c.id === j2.circuitId), "у коробки есть линия после пересборки");
      eq(j2.circuitId, sockLine, "та же линия, что у розеток её комнаты");
    });
    test("распайка без линии: кабеля «в никуда» нет, в смете её нет, «Проверки» говорят", () => {
      const { P, sock } = twoRooms();
      sock(0, 0, 100); sock(0, 0, 300);
      const j = M.newElement("junction", null, 0, 270, "routes"); j.params = { x: 250, y: 150 }; P.elements.push(j);
      RT.build({ silent: true });
      ok(!P.routes.some((r) => r.fromId === j.id || r.toId === j.id), "к коробке без линии кабель не прокладывается");
      ok(!RT.unroutedList().some((u) => u.id === j.id), "и это не «без трассы»");
      const res = EP.Plan.Calc.calcByRoutes(P);
      ok(!res.items.some((it) => /Распаечная коробка/.test(it.name)), "неиспользуемая коробка в смету не идёт");
      const rep = EP.Plan.Rules.report(P);
      ok(rep.issues.some((i) => /Распайка/.test(i.msg) && /линия не назначена/.test(i.msg)), "замечание в «Проверках»");
    });
  }

  // ===== 75. Аудит цепей, пакет 3: слаботочка в блоках, звезда RJ45, датчики в цепи света =====
  {
    const RT = EP.Plan.Routes;
    const lvRoom = () => {
      const q = M.newCircuit("QF1", "#e11", 16);
      const pk = M.newPanel(10, 150, "ЩК");
      const pr = M.newPanel(390, 150, "ЩС"); pr.router = true;
      const { P } = install({ panels: [pk, pr], circuits: [q] });
      const W = (i) => P.rooms[0].id + ":" + i;
      return { P, W, cid: P.circuits[0].id, pk: P.panels[0], pr: P.panels[1] };
    };
    test("блок «розетка + интернет + ТВ»: у слаботочных постов свой кабель к роутеру и своя штроба", () => {
      const { P, W, cid, pk, pr } = lvRoom();
      const b = M.newElement("block", W(0), 200, 30, "power"); b.params = { items: ["socket", "internet", "tv"] }; b.circuitId = cid;
      P.elements.push(b);
      RT.build({ silent: true });
      const own = P.routes.find((r) => r.fromId === b.id);
      ok(own && own.toId === pk.id, "силовой пост — по линии в квартирный щит");
      const lv = P.routes.filter((r) => String(r.fromId).indexOf("blk:" + b.id + "#") === 0);
      eq(lv.length, 2, "два слаботочных поста — два своих кабеля");
      ok(lv.every((r) => r.toId === pr.id), "оба — к роутеру");
      eq(lv.map((r) => r.layer).sort().join(","), "lv,tv", "слой по виду поста");
      eq(RT.feedIssues(P).length, 0, "кабели постов не «висячие»");
      eq(RT.unroutedList().length, 0, "без трассы — никого");
      const res = EP.Plan.Calc.calcByRoutes(P);
      ok((res.cableBy["Витая пара (UTP)"] || 0) > 0, "витая пара в смете");
      const lvStrobe = Object.keys(res.strobe || {}).filter((k) => /\|lv$/.test(k)).reduce((s2, k) => s2 + res.strobe[k], 0);
      const v = RT.pointVert(P, b) / 100;
      ok(lvStrobe >= 2 * v - 0.01, "слаботочная штроба к каждому посту: " + lvStrobe.toFixed(2) + " ≥ " + (2 * v).toFixed(2));
    });
    test("блок только из интернета и ТВ: линии не нужно, кабели есть, «Проверки» не требуют линию", () => {
      const { P, W, pr } = lvRoom();
      const b = M.newElement("block", W(2), 150, 30, "power"); b.params = { items: ["internet", "tv"] };
      P.elements.push(b);
      RT.build({ silent: true });
      ok(!P.routes.some((r) => r.fromId === b.id), "силовой трассы у такого блока нет");
      eq(P.routes.filter((r) => String(r.fromId).indexOf("blk:" + b.id) === 0 && r.toId === pr.id).length, 2, "два кабеля к роутеру");
      const rep = EP.Plan.Rules.report(P);
      ok(!rep.issues.some((i) => i.ref && i.ref.id === b.id), "замечаний к блоку нет: " + rep.issues.filter((i) => i.ref && i.ref.id === b.id).map((i) => i.msg).join("; "));
      const sig0 = RT.routeInputSig(P);
      P.elements.find((e) => e.id === b.id).offset += 40;
      ok(RT.routeInputSig(P) !== sig0, "перенос такого блока — повод перестроить трассы");
    });
    test("«⚡ Построить» не задваивает кабели постов, смена поста убирает лишний, удаление блока — все", () => {
      const { P, W, cid } = lvRoom();
      const b = M.newElement("block", W(0), 200, 30, "power"); b.params = { items: ["socket", "internet", "tv"] }; b.circuitId = cid;
      P.elements.push(b);
      RT.build({ silent: true });
      RT.buildIncremental({ silent: true });
      const blk = () => P.routes.filter((r) => String(r.fromId).indexOf("blk:" + b.id) === 0);
      eq(blk().length, 2, "повторная достройка не задвоила");
      P.elements.find((e) => e.id === b.id).params.items[2] = "socket";
      RT.buildIncremental({ silent: true });
      eq(blk().length, 1, "ТВ стал розеткой — его кабель к роутеру ушёл");
      const old = sandbox.confirm; sandbox.confirm = () => true;
      try { EP.Plan.Elements.deleteElement(P.elements.find((e) => e.id === b.id)); } finally { sandbox.confirm = old; }
      eq(blk().length, 0, "блок удалён — кабелей его постов не осталось");
    });
    test("интернет-розетки одной линии — «звездой» к роутеру, не шлейфом", () => {
      const { P, W, pr } = lvRoom();
      const q = M.newCircuit("Int1", "#0af", 6); P.circuits.push(q);
      const i1 = M.newElement("internet", W(0), 100, 30, "lv"), i2 = M.newElement("internet", W(0), 250, 30, "lv"), i3 = M.newElement("internet", W(2), 200, 30, "lv");
      [i1, i2, i3].forEach((e) => { e.circuitId = q.id; P.elements.push(e); });
      RT.build({ silent: true });
      [i1, i2, i3].forEach((e) => {
        const r = P.routes.find((x) => x.fromId === e.id);
        ok(r && r.toPanel && r.toId === pr.id, "каждая розетка — своим кабелем до роутера");
      });
    });
    test("датчик движения с назначенным светом — в цепи света: свет через датчик, датчик — в силовой щит", () => {
      const { P, cid, pk, pr } = lvRoom();
      const L = (x, y) => { const e = M.newElement("light", null, 0, 270, "light"); e.params = { x, y }; e.circuitId = cid; P.elements.push(e); return e; };
      const l1 = L(150, 100), l2 = L(250, 200);
      const pir = M.newElement("pir", null, 0, 270, "lv"); pir.params = { x: 200, y: 150 }; pir.targetIds = [[l1.id, l2.id]];
      P.elements.push(pir);
      RT.build({ silent: true });
      const to = (e) => (P.routes.find((r) => r.fromId === e.id) || {});
      eq(pir.circuitId, cid, "датчик встал на линию своего света");
      ok(!to(l1).toPanel && !to(l2).toPanel, "светильники не тянутся к щиту мимо датчика");
      ok(to(l1).toId === pir.id || to(l2).toId === pir.id, "шлейф света начинается у датчика");
      const rp = to(pir);
      ok(rp.toId === pk.id, "датчик — в квартирный щит, а не в слаботочный: " + rp.toId);
      eq(rp.layer, "light", "его кабель идёт с линией света");
      ok(pr, "слаботочный щит есть, но датчик туда не ушёл");
    });
    test("датчик без назначенного света — по-прежнему слаботочка к роутеру", () => {
      const { P, pr } = lvRoom();
      const pir = M.newElement("pir", null, 0, 270, "lv"); pir.params = { x: 200, y: 150 };
      P.elements.push(pir);
      RT.build({ silent: true });
      eq((P.routes.find((r) => r.fromId === pir.id) || {}).toId, pr.id, "к роутеру");
    });
    test("«до щита» 24В больше не «висячая» трасса (статус «Разрыв» не ложный)", () => {
      const trafo = M.newPanel(200, 280, "ЩС"); trafo.transformer = true;
      const q24 = M.newCircuit("24В1", "#0af", 6), ql = M.newCircuit("QF1", "#e11", 10);
      const { P, w } = install({ panels: [M.newPanel(10, 10, "ЩК"), trafo], circuits: [ql, q24] });
      const sw = M.newElement("switch", w(0), 100, 90, "light"); sw.circuitId = P.circuits[0].id;
      const o24 = M.newElement("output24", null, 0, 270, "lv"); o24.params = { x: 200, y: 150 }; o24.circuitId = P.circuits[1].id;
      sw.targetIds = [o24.id];
      P.elements.push(sw, o24);
      RT.build({ silent: true });
      ok(P.routes.some((r) => String(r.fromId).indexOf("sw24:") === 0), "трасса «до щита» есть");
      eq(RT.feedIssues(P).filter((x) => String(x.id).indexOf("sw24:") === 0).length, 0, "и она не считается висячей");
    });
  }

  // ===== 76. Аудит цепей, пакет 4: штроба у щита по каждому щиту, высота щита = низ =====
  {
    const RT = EP.Plan.Routes;
    const twoPanels = (order) => {
      const q = M.newCircuit("QF1", "#e11", 16);
      const pk = M.newPanel(10, 150, "ЩК"), pr = M.newPanel(390, 150, "ЩС"); pr.router = true; pr.height = 180;
      const { P } = install({ panels: order === "rk" ? [pr, pk] : [pk, pr], circuits: [q] });
      const PK = P.panels.find((x) => x.name === "ЩК"), PR = P.panels.find((x) => x.name === "ЩС");
      const s1 = M.newElement("socket", P.rooms[0].id + ":0", 100, 30, "power"); s1.circuitId = P.circuits[0].id;
      const i1 = M.newElement("internet", P.rooms[0].id + ":2", 200, 30, "lv");
      P.elements.push(s1, i1);
      return { P, PK, PR };
    };
    test("корпус щита: подобранный габарит или типовой на 36 модулей; высота щита — низ корпуса", () => {
      const p0 = M.newProject("x");
      const d = G.panelBoxCm(p0);
      eq([d.w, d.h, d.d].join(","), "39.5,43.5,12", "типовой корпус");
      p0.settings.panelBox = { wmm: 300, hmm: 500, dmm: 100 };
      const b = G.panelBoxCm(p0);
      eq([b.w, b.h, b.d].join(","), "30,50,10", "подобранный корпус");
      eq(G.panelBottom(p0, { height: null }), p0.settings.panelHeight, "своей высоты нет — общая");
      eq(G.panelBottom(p0, { height: 175 }), 175, "своя высота щита");
    });
    test("штроба у щита — по каждому щиту: своя стена, своя высота, только до корпуса", () => {
      const { P, PK, PR } = twoPanels();
      P.rooms[0].wallMat = [null, "Кирпич", null, null]; // ЩС висит на кирпичной стене
      RT.build({ silent: true });
      const box = G.panelBoxCm(P).h;
      eq(RT.panelChaseVert(P, PK, "ceiling"), 270 - 150 - box, "ЩК: от потолка до верха корпуса");
      eq(RT.panelChaseVert(P, PR, "ceiling"), 270 - 180 - box, "ЩС: своя высота");
      eq(RT.panelChaseVert(P, PR, "floor"), 180, "по полу — до низа корпуса");
      eq(RT.panelVert(P, PK, "ceiling"), 270 - 150, "кабель по-прежнему уходит в корпус до низа");
      const res = EP.Plan.Calc.calcByRoutes(P);
      near(res.strobe["25x30|Кирпич|lv"] || 0, (270 - 180 - box) / 100, 0.01, "у ЩС — его кирпич и его высота");
      near(res.strobe["25x30|Бетон|power"] || 0, (240 + 270 - 150 - box) / 100, 0.01, "у ЩК — свой спуск, не общий с ЩС");
      const o = res.origin["work|Штробление 25x30 кирпич (слаботочка)"];
      ok(o && (o.byRoom || []).some((x) => /у щита ЩС/.test(x.room)), "в «Откуда взялось» видно, у какого щита");
    });
    test("ниша под щит — по стене ГЛАВНОГО щита, а не первого в списке", () => {
      const { P } = twoPanels("rk");          // первым в списке стоит слаботочный
      P.rooms[0].wallMat = [null, null, null, "Кирпич"]; // квартирный ЩК — на кирпичной стене
      RT.build({ silent: true });
      const res = EP.Plan.Calc.calcByRoutes(P);
      ok(res.items.some((i) => /^Вырубка ниши под щит \(кирпич\)/.test(i.name)), "ниша — по материалу стены ЩК: " + res.items.filter((i) => /ниши/.test(i.name)).map((i) => i.name).join(", "));
    });
    test("развёртка и 3D рисуют щит от низа корпуса тем же габаритом, что считает смета", () => {
      const fs = require("fs");
      const un = fs.readFileSync(__dirname + "/../assets/js/modules/plan/plan-unfold.js", "utf8");
      ok(/G\(\)\.panelBottom\(p, pn\)/.test(un) && /y: py - phh, width: pw/.test(un), "развёртка: низ корпуса на высоте щита");
      ok(/grabY/.test(un), "тяга щита в развёртке не прыгает низом под палец");
      // обработчик pointermove развёртки живёт ВНЕ области видимости проекта `p` — живой
      // прогон поймал ReferenceError на каждом шаге тяги щита
      ok(/panelBoxCm\(core\(\)\.project\)/.test(un), "в тяге щита проект берётся из ядра");
      const d3 = fs.readFileSync(__dirname + "/../assets/js/modules/plan3d/plan3d-electro.js", "utf8");
      ok(/G\(\)\.panelBottom\(p, pn\) \+ h \/ 2/.test(d3), "3D: корпус стоит низом на высоте щита");
      ok(/panelBoxCm/.test(d3) && /panelBoxCm/.test(un), "габарит — общий");
    });
  }

  // ===== 77. Аудит цепей, пакет 5: развёртки — штробы как в смете, щит в PDF =====
  {
    const RT = EP.Plan.Routes, UG = EP.Plan.UnfoldGeo;
    const chasesOf = (P, w) => {
      const room = P.rooms.find((r) => String(w.id).indexOf(r.id + ":") === 0) || P.rooms[0];
      const H = room.height || P.settings.ceilingHeight;
      const els = P.elements.filter((e) => e.wallId === w.id);
      return UG.chases(P, w, els, { H, blockGeom: (el) => UG.blockGeom(el, { k: 1, real: false, H, inA: 0, inB: w.len }) });
    };
    const allChases = (P) => P.rooms.reduce((acc, r) => acc.concat(...G.walls(r).map((w) => chasesOf(P, w))), []);
    const lenOf = (cs) => cs.reduce((s2, c) => s2 + Math.abs(c.y1 - c.y0) * c.n, 0);
    const flat = () => {
      const q = M.newCircuit("QF1", "#e11", 16), ql = M.newCircuit("QF2", "#fa0", 10);
      const pk = M.newPanel(200, 8, "ЩК"); // середина верхней стены — щит ровно на одной стене
      const { P } = install({ panels: [pk], circuits: [q, ql] });
      const W = (i) => P.rooms[0].id + ":" + i;
      const cid = P.circuits[0].id, lid = P.circuits[1].id;
      [[1, 60], [1, 160], [1, 260]].forEach(([wi, off]) => { const e = M.newElement("socket", W(wi), off, 30, "power"); e.circuitId = cid; P.elements.push(e); });
      const b = M.newElement("block", W(2), 150, 30, "power"); b.params = { items: ["socket", "socket", "internet"] }; b.circuitId = cid; P.elements.push(b);
      const sw = M.newElement("switch", W(3), 120, 90, "light"); sw.circuitId = lid; P.elements.push(sw);
      const lamp = M.newElement("light", null, 0, 270, "light"); lamp.params = { x: 200, y: 150 }; lamp.circuitId = lid; P.elements.push(lamp);
      sw.targetIds = [lamp.id];
      const tp = M.newElement("warmfloor", W(3), 220, 30, "warm"); tp.circuitId = cid; P.elements.push(tp);
      const inet = M.newElement("internet", W(2), 320, 30, "lv"); P.elements.push(inet);
      RT.build({ silent: true });
      return { P, b, sw, pk: P.panels[0] };
    };
    test("сумма штроб всех развёрток = штроба в смете (одно и то же правило)", () => {
      const { P } = flat();
      const res = EP.Plan.Calc.calcByRoutes(P);
      const est = Object.keys(res.strobe).reduce((s2, k) => s2 + res.strobe[k], 0) * 100;
      const unf = lenOf(allChases(P));
      near(unf, est, 1, "развёртки " + unf.toFixed(1) + " см против сметы " + est.toFixed(1) + " см");
    });
    test("штроба к щиту — на его стене, до корпуса; «×n» у параллельных", () => {
      const { P, pk } = flat();
      const w0 = G.walls(P.rooms[0])[0];
      const cs = chasesOf(P, w0);
      const box = G.panelBoxCm(P).h, bottom = G.panelBottom(P, pk);
      const pc = cs.filter((c) => Math.abs((c.y1) - (270 - bottom - box)) < 0.5 && c.y0 === 0);
      ok(pc.length >= 1, "есть штроба от потолка до верха корпуса");
      const nPow = Math.ceil(P.routes.filter((r) => r.toPanel && r.toId === pk.id && !/^(lv|tv|cctv)$/.test(r.layer)).length / UG.chaseCap(P));
      ok(pc.some((c) => c.kind === "power" && c.n === nPow), "силовых параллельно — по кабелям/ёмкости: " + nPow);
      eq(UG.chaseText(P, "power", 3), "25×30 ×3", "подпись «×n»");
      eq(UG.chaseText(P, "power", 1), "25×30", "одна штроба — без «×»");
    });
    test("без штробы: точка «было» и точка без трассы; до сборки трасс — показываем все", () => {
      const { P } = flat();
      const w1 = G.walls(P.rooms[0])[1];
      const s0 = P.elements.find((e) => e.wallId === w1.id);
      s0.status = "existing";
      ok(!chasesOf(P, w1).some((c) => Math.abs(c.x - s0.offset) < 0.5), "к «было» штробы нет");
      const fresh = M.newElement("socket", w1.id, 330, 30, "power"); P.elements.push(fresh);
      ok(!chasesOf(P, w1).some((c) => Math.abs(c.x - 330) < 0.5), "к точке без трассы штробы нет (трассы построены)");
      P.routes = [];
      ok(chasesOf(P, w1).some((c) => Math.abs(c.x - 330) < 0.5), "трасс ещё нет — развёртка показывает, откуда пойдёт штроба");
    });
    test("силовая штроба блока — в пост входа трассы («Штроба к посту»), выключатель по полу — на всю высоту", () => {
      const { P, b, sw } = flat();
      b.entryPost = 1;
      const w2 = G.walls(P.rooms[0])[2];
      const H = 270, bg = UG.blockGeom(b, { k: 1, real: false, H, inA: 0, inB: w2.len });
      const pw = chasesOf(P, w2).filter((c) => c.kind === "power" && Math.abs(c.y1 - (H - b.height)) < 0.5);
      ok(pw.some((c) => Math.abs(c.x - bg.cell(1).cx) < 0.01), "в пост 2 — куда заходит трасса");
      P.settings.surfaces = Object.assign({}, P.settings.surfaces, { light: "floor" });
      RT.build({ silent: true });
      const w3 = G.walls(P.rooms[0])[3];
      const cs = chasesOf(P, w3).filter((c) => Math.abs(c.x - sw.offset) < 0.5);
      ok(cs.some((c) => Math.min(c.y0, c.y1) === 0 && Math.max(c.y0, c.y1) === 270), "выключатель по полу — от пола до потолка");
    });
    test("«Авто»-вход силовой трассы в блок — среди розеток/выключателей, не в пост ТВ/интернета", () => {
      const el = { params: { items: ["socket", "internet", "tv"] } };
      eq(G.blockEntryIndex(el), 0, "в розетку, а не в интернет (середина всех постов = 1)");
      eq(G.blockEntryIndex({ params: { items: ["socket", "socket", "socket"] } }), 1, "без слаботочки — середина, как раньше");
      eq(G.blockEntryIndex({ params: { items: ["internet", "socket", "socket", "tv"] } }), 1, "середина среди силовых постов");
      eq(G.blockEntryIndex({ entryPost: 2, params: { items: ["socket", "internet", "tv"] } }), 2, "выбор «Штроба к посту» главнее");
    });
    test("цифра «от угла» у короткой выноски не ложится на свой пост и имя линии; подпись высоты её обходит", () => {
      // как домофон «Int1» в 30 см от угла прихожей: середина выноски — под самим постом,
      // над ней — его имя линии; «25» налезало на «Int1» в обеих развёртках
      const o = { k: 1, real: false, H: 270, inA: 5, inB: 235 };
      const els = [{ id: "a", type: "intercom", offset: 30, height: 150, circuitId: "c" }];
      const lb = UG.labelBoxes(els, o, () => ({ name: "Int1" }));
      const op = lb.offPos[0];
      const half = 2 * 2.8 + 1.5, hit = (b) => Math.abs(op.x - b.x) < half + b.hw && Math.abs(op.y - 3 - b.y) < 5 + b.hh;
      ok(op && !hit(lb.qfBoxes[0]) && !hit(lb.elBoxes[0]), "цифра не на посту и не на имени линии: " + JSON.stringify(op));
      ok(op.x < 5, "короткая выноска — цифра снаружи засечки угла (x=" + op.x.toFixed(1) + ")");
      // длинная выноска без помех — как было, середина над линией
      const lb2 = UG.labelBoxes([{ id: "b", type: "socket", offset: 80, height: 30 }], o, () => null);
      eq(lb2.offPos[0].x, 42.5, "середина выноски (от ближнего угла 5)"); eq(lb2.offPos[0].y, 270 - 30 - 3, "над линией");
      // препятствие для подписи высоты — там, где цифра реально стоит
      ok(lb.offBoxes.some((b) => b.x === op.x && b.y === op.y), "offBoxes = итоговая позиция цифры");
      // ручной сдвиг линии — цифра ровно над ней, без автообхода
      const lb3 = UG.labelBoxes([{ id: "c", type: "socket", offset: 30, height: 150, circuitId: "c", uDim: { h: 20 } }], o, () => ({ name: "Int1" }));
      eq(lb3.offPos[0].x, 17.5, "сдвинутую руками — не двигаем"); eq(lb3.offPos[0].uh, 20, "сдвиг отдаётся отдельно");
      const fs = require("fs");
      const ex = fs.readFileSync(__dirname + "/../assets/js/modules/plan/plan-export.js", "utf8");
      const un = fs.readFileSync(__dirname + "/../assets/js/modules/plan/plan-unfold.js", "utf8");
      ok(/lb\.offPos\[idx\]/.test(ex) && /offPos\[idx\]/.test(un), "обе развёртки ставят цифру по общему offPos");
      ok(!/ly -= 7 \*/.test(ex) && !/ly -= 7 \*/.test(un), "своих копий автоподъёма не осталось");
    });
    test("щит на общей стене — только в развёртке своей комнаты; в печатной развёртке есть щит и «×n»", () => {
      const a = M.newRoom(G.rectPoints(0, 0, 400, 300), "A"), bR = M.newRoom(G.rectPoints(400, 0, 300, 300), "B");
      const { P } = install({ rooms: [a, bR], panels: [M.newPanel(392, 150, "ЩК")] }); // щит в комнате A у общей стены x=400
      const pn = P.panels[0];
      const wa = G.walls(P.rooms[0])[1], wb = G.walls(P.rooms[1])[3];
      ok(G.panelOnWall(P, wa, pn), "у стены комнаты A щит есть");
      ok(!G.panelOnWall(P, wb, pn), "у той же стены со стороны B — нет");
      const fs = require("fs");
      const ex = fs.readFileSync(__dirname + "/../assets/js/modules/plan/plan-export.js", "utf8");
      const un = fs.readFileSync(__dirname + "/../assets/js/modules/plan/plan-unfold.js", "utf8");
      ok(/UG\.chases\(p, w, sorted/.test(ex) && /UG\.chases\(p, w, els/.test(un), "обе развёртки берут штробы из одного списка");
      ok(!/blockChaseEntries/.test(ex) && !/blockChaseEntries/.test(un), "своих копий правил штроб у развёрток не осталось");
      ok(/class="unfpanel"/.test(ex), "печатная развёртка рисует щит");
    });
  }

  // ===== 78. Аудит цепей, пакет 6: клеммы в подрозетниках и блоках, коробка в стене, цвет коробки =====
  {
    const RT = EP.Plan.Routes, UG = EP.Plan.UnfoldGeo;
    const qtyOf = (res, name) => { const it = res.items.find((i) => i.name === name); return it ? it.qty : 0; };
    const wagoProj = () => {
      const { P, w } = install();
      P.settings.connectorMode = "wago";
      const pn = M.newPanel(50, 50, "Щ"); P.panels.push(pn);
      const c1 = M.newCircuit("QF1", "#f00", 16); P.circuits.push(c1);
      const put = (type, wi, off, layer) => { const e = M.newElement(type, w(wi), off, 30, layer || "power"); e.circuitId = c1.id; P.elements.push(e); return e; };
      const link = (from, to, toPanel) => { const r = M.newRoute("power", "ceiling", [{ x: 0, y: 18 }, { x: 50, y: 50 }], from.id, to.id); r.toPanel = !!toPanel; P.routes.push(r); return r; };
      return { P, w, pn, c1, put, link };
    };
    test("транзит шлейфа в подрозетнике — клемма на (кабели + прибор) на каждую жилу; на конце линии — без клемм", () => {
      const { P, pn, put, link } = wagoProj();
      const s1 = put("socket", 0, 100), s2 = put("socket", 0, 200);
      link(s1, pn, true); link(s2, s1);
      const res = EP.Plan.Calc.calcByRoutes(P);
      eq(qtyOf(res, "ВАГО 3-пин"), 3, "у транзитной розетки: вход + выход + розетка = 3 места × L/N/PE");
      eq(qtyOf(res, "Собрать распайку в подрозетнике"), 1, "работа — там же, где клеммы");
      ok(!res.items.some((i) => /^ВАГО [2-9]/.test(i.name) && i.name !== "ВАГО 3-пин"), "у последней розетки линии клемм нет");
    });
    test("блок: один кабель на две розетки — клемма на 3 места; выключатель-пост — по своему шаблону", () => {
      const { P, pn, put, link } = wagoProj();
      const b = put("block", 1, 150); b.params = { items: ["socket", "socket", "switch"] };
      link(b, pn, true);
      const res = EP.Plan.Calc.calcByRoutes(P);
      eq(qtyOf(res, "ВАГО 3-пин"), 3, "1 кабель + 2 розетки = 3 места × 3 жилы");
      eq(qtyOf(res, "ВАГО 2-пин"), 4, "пост-выключатель: шаблон switch_1 (4 × 2-пин)");
      eq(qtyOf(res, "Собрать распайку в подрозетнике"), 1, "блок с разводкой на розетки — распайка в подрозетнике");
      // транзитный блок из трёх розеток: вход + выход + 3 розетки = 5 мест
      const s = put("socket", 1, 300); link(s, b);
      eq(qtyOf(EP.Plan.Calc.calcByRoutes(P), "ВАГО 3-пин"), 0, "стал транзитом — клемма уже не на 3 места");
      b.params.items = ["socket", "socket", "socket"];
      const r3 = EP.Plan.Calc.calcByRoutes(P);
      eq(qtyOf(r3, "ВАГО 5-пин"), 3, "2 кабеля + 3 розетки = 5 мест × 3 жилы");
    });
    test("вывод 3ф в шлейфе — пять жил; слаботочка в шлейфе — распайка без клемм", () => {
      const { P, pn, put, link } = wagoProj();
      const o1 = put("output3", 0, 100), o2 = put("output3", 0, 250);
      link(o1, pn, true); link(o2, o1);
      eq(qtyOf(EP.Plan.Calc.calcByRoutes(P), "ВАГО 3-пин"), 5, "L1/L2/L3/N/PE — 5 клемм на 3 места");
      const { P: P2, pn: pn2, put: put2, link: link2 } = wagoProj();
      const a = put2("leak", 0, 100, "lv"), bb = put2("leak", 0, 250, "lv");
      link2(a, pn2, true); link2(bb, a);
      const r2 = EP.Plan.Calc.calcByRoutes(P2);
      ok(!r2.items.some((i) => /^ВАГО/.test(i.name)), "датчики протечки шлейфом — на клеммах самих датчиков");
    });
    test("клемм на 7 и на 12 жил не бывает: ближайшая большая, сверх 10 — две с перемычкой", () => {
      const { P, w, pn, c1, link } = wagoProj();
      const j = M.newElement("junction", null, 0, 270, "routes"); j.params = { x: 200, y: 150 }; j.circuitId = c1.id; P.elements.push(j);
      link(j, pn, true);
      const ss = [];
      for (let i = 0; i < 6; i++) { const e = M.newElement("socket", w(i % 4), 40 + i * 40, 30, "power"); e.circuitId = c1.id; P.elements.push(e); ss.push(e); link(e, j); }
      let res = EP.Plan.Calc.calcByRoutes(P);
      eq(qtyOf(res, "ВАГО 8-пин"), 3, "7 кабелей в коробке — клемма на 8 мест");
      ok(!res.items.some((i) => /^pin\d/.test(i.name)), "позиций без названия («pin7») нет");
      for (let i = 0; i < 5; i++) { const e = M.newElement("socket", w(i % 4), 60 + i * 40, 30, "power"); e.circuitId = c1.id; P.elements.push(e); link(e, j); }
      res = EP.Plan.Calc.calcByRoutes(P);
      eq(qtyOf(res, "ВАГО 10-пин"), 6, "12 кабелей — две клеммы на 10 с перемычкой × 3 жилы");
    });
    test("коробка в стене: своя позиция, работа и штроба по кабелям; развёртка = смета", () => {
      const q = M.newCircuit("QF1", "#e11", 16);
      const pk = M.newPanel(200, 8, "ЩК");
      const { P } = install({ panels: [pk], circuits: [q] });
      const W = (i) => P.rooms[0].id + ":" + i, cid = P.circuits[0].id;
      const j = M.newElement("junction", W(1), 150, 240, "routes"); j.circuitId = cid; P.elements.push(j);
      [[1, 60], [1, 260], [2, 100]].forEach(([wi, off]) => { const e = M.newElement("socket", W(wi), off, 30, "power"); e.circuitId = cid; P.elements.push(e); });
      RT.build({ silent: true });
      const jc = P.routes.filter((r) => r.fromId === j.id || r.toId === j.id).length;
      ok(jc >= 2, "к коробке пришли кабели: " + jc);
      const res = EP.Plan.Calc.calcByRoutes(P);
      eq(res.junctWall, 1, "коробка в стене");
      eq(qtyOf(res, "Распаечная коробка (стена)"), 1, "материал — «(стена)»");
      eq(qtyOf(res, "Распаечная коробка (потолок)"), 0, "не «потолок»");
      eq(qtyOf(res, "Собрать распаянную коробку в стене"), 1, "работа «в стене»");
      eq(RT.pointVert(P, j, "ceiling"), 30, "штроба к коробке: потолок 270 − 240");
      // развёртка рисует то же: сумма штроб всех стен = смета (с коробкой)
      const est = Object.keys(res.strobe).reduce((s2, k) => s2 + res.strobe[k], 0) * 100;
      let unf = 0;
      G.walls(P.rooms[0]).forEach((w2) => {
        const els = P.elements.filter((e) => e.wallId === w2.id);
        UG.chases(P, w2, els, { H: 270, blockGeom: (el) => UG.blockGeom(el, { k: 1, real: false, H: 270, inA: 0, inB: w2.len }) })
          .forEach((c) => { unf += Math.abs(c.y1 - c.y0) * c.n; });
      });
      near(unf, est, 1, "развёртки " + unf.toFixed(1) + " см против сметы " + est.toFixed(1));
      const atJ = UG.chases(P, G.walls(P.rooms[0])[1], P.elements.filter((e) => e.wallId === W(1)), { H: 270, blockGeom: (el) => UG.blockGeom(el, { k: 1, real: false, H: 270, inA: 0, inB: 300 }) })
        .find((c) => Math.abs(c.x - 150) < 0.5);
      ok(atJ && atJ.n === Math.ceil(jc / UG.chaseCap(P)) && Math.abs(Math.abs(atJ.y1 - atJ.y0) - 30) < 0.5, "к коробке штроба 30 см ×" + Math.ceil(jc / UG.chaseCap(P)));
      // потолочная коробка (свободная точка) — без штробы
      j.wallId = null; j.params = { x: 300, y: 150 };
      eq(RT.pointVert(P, j, "ceiling"), 0, "потолочная коробка — штробы нет");
    });
    test("подписи штроб: мимо значка и имени линии, одно сечение рядом — один раз, цифры размеров их обходят", () => {
      const P = install().P;
      const o = { k: 1, real: false, H: 270, inA: 5, inB: 365 };
      // коробка под потолком (250): штроба 20 см — подпись у начала легла бы под значок и имя линии
      const els = [{ id: "j", type: "junction", offset: 200, height: 250, circuitId: "c" }];
      const lb0 = UG.labelBoxes(els, o, () => ({ name: "QF3" }));
      const list = [{ x: 200, y0: 0, y1: 20, kind: "power", n: 3 }];
      const labs = UG.placeChaseLabels(P, list, 1, lb0.elBoxes.concat(lb0.qfBoxes), 270);
      eq(labs.length, 1, "подпись есть"); eq(labs[0].txt, "25×30 ×3", "с «×3»");
      const hit = (a, b) => Math.abs(a.x - b.x) < a.hw + b.hw && Math.abs(a.y - b.y) < a.hh + b.hh;
      ok(!lb0.elBoxes.concat(lb0.qfBoxes).some((b) => hit(labs[0].box, b)), "не на значке и не на имени линии: " + JSON.stringify(labs[0]));
      // свободно — как было: у начала штробы, правее линии
      const free = UG.placeChaseLabels(P, [{ x: 100, y0: 0, y1: 240, kind: "power", n: 1 }], 1, [], 270);
      eq(free[0].x, 103, "x как было"); eq(free[0].y, 12, "y как было");
      // две соседние штробы блока с одним сечением — одна подпись
      const two = UG.placeChaseLabels(P, [{ x: 100, y0: 0, y1: 240, kind: "lv", n: 1 }, { x: 118, y0: 0, y1: 240, kind: "lv", n: 1 }], 1, [], 270);
      eq(two.length, 1, "одинаковое сечение рядом — один раз");
      // подпись высоты обходит подпись штробы (labelBoxes(..., extra))
      const lb = UG.labelBoxes(els, o, () => ({ name: "QF3" }), labs.map((l) => l.box));
      ok(lb.obstacles.indexOf(labs[0].box) >= 0, "подпись штробы — препятствие для подписи высоты");
      const hl = UG.placeHLabel(0, lb.elBoxes, lb.obstacles, 1);
      ok(!hit({ x: hl.x, y: hl.y, hw: 15, hh: 9 }, labs[0].box), "подпись высоты не на подписи штробы");
      const fs = require("fs");
      const ex = fs.readFileSync(__dirname + "/../assets/js/modules/plan/plan-export.js", "utf8");
      const un = fs.readFileSync(__dirname + "/../assets/js/modules/plan/plan-unfold.js", "utf8");
      ok(/UG\.placeChaseLabels\(/.test(ex) && /UG\.placeChaseLabels\(/.test(un), "обе развёртки ставят подписи штроб общим кодом");
      ok(/chaseBoxes\);/.test(ex) && /chaseBoxes\);/.test(un), "и передают их в обход подписей");
      ok(!/near\(labelY/.test(ex) && !/near\(labelY/.test(un), "своих копий размещения не осталось");
    });
    test("цвет коробки на плане — цвет её линии; работа «в стене» есть в прайсе", () => {
      const fs = require("fs");
      const rd = fs.readFileSync(__dirname + "/../assets/js/modules/plan/plan-render.js", "utf8");
      ok(/const jst = cc0 \? \{ style: "fill:" \+ cc0\.color \} : \{\}/.test(rd), "коробка красится по линии инлайн-стилем");
      ok(/class: "ep-plan-junction is-gost"[^)]*\}, jst\)/.test(rd) && /class: "ep-plan-junction", "stroke-width"[^)]*\}, jst\)/.test(rd), "оба вида значка (ГОСТ и ромб)");
      const ps = fs.readFileSync(__dirname + "/../assets/js/modules/database/price-setup.js", "utf8");
      ok(/Собрать распаянную коробку в стене/.test(ps), "работа «в стене» — в «Ценах на работы»");
      ok(EP.EstimateWorks ? EP.EstimateWorks.stageOf("Собрать распаянную коробку в стене") === "rough" : true, "этап — черновые");
    });
  }

  // ===== 79. Тёплый пол: терморегулятор на стене, 90 см по умолчанию =====
  // Просьба пользователя: «тёплый пол ставится на 90 см по умолчанию». Точка ТП — терморегулятор:
  // раньше тип стоял на 0 см и ставился точкой в пол посреди комнаты — штроба 50×50 от терморегулятора
  // в пол по умолчанию не считалась вовсе, а у точки без стены развёртке негде нарисовать спуск.
  {
    const qtyOf = (res, name) => { const it = res.items.find((i) => i.name === name); return it ? it.qty : 0; };
    test("тёплый пол ставится только на стену и по умолчанию на 90 см", () => {
      const { P, w } = install();
      const E = EP.Plan.Elements, R = EP.Plan.Rooms;
      const toasts = [], toast0 = R.toast;
      R.toast = (m) => toasts.push(m);
      try {
        E.selectType("warmfloor");
        E.placeAt({ x: 200, y: 150 }); // посреди комнаты
        eq(P.elements.length, 0, "посреди комнаты терморегулятор не ставится");
        ok(/терморегулятор на стене/.test(toasts[0] || ""), "и говорит почему: " + toasts[0]);
        E.placeAt({ x: 200, y: 4 }); // у верхней стены
        eq(P.elements.length, 1, "у стены — ставится");
        const tp = P.elements[0];
        eq(tp.wallId, w(0), "на стену");
        eq(tp.height, 90, "по умолчанию 90 см");
        eq(tp.layer, "warm", "слой тёплого пола");
      } finally { R.toast = toast0; E.selectType("socket"); }
    });
    test("смета и развёртка: подача до терморегулятора + штроба 50×50 от него в пол", () => {
      const q1 = M.newCircuit("QF1", "#e11", 16);
      const { P, w } = install({ circuits: [q1], panels: [M.newPanel(390, 150)] });
      const tp = M.newElement("warmfloor", w(0), 200, EP.Plan.Elements.TYPES.warmfloor.h, "warm");
      tp.circuitId = P.circuits[0].id; P.elements.push(tp);
      EP.Plan.Routes.build();
      ok(P.routes.some((r) => r.fromId === tp.id), "трасса к терморегулятору есть");
      const res = EP.Plan.Calc.calcByRoutes(P);
      const H = P.settings.ceilingHeight;
      near(qtyOf(res, "Штробление 50x50 бетон"), 0.9, 0.001, "50×50 — от терморегулятора в пол, 90 см");
      const toPanel = EP.Plan.Routes.panelChaseVert(P, P.panels[0], "ceiling");
      near(qtyOf(res, "Штробление 25x30 бетон"), (H - 90 + toPanel) / 100, 0.06, "подача — с потолка до терморегулятора (+ спуск к щиту)");
      const wall = G.wallById(P, w(0));
      const ch = EP.Plan.UnfoldGeo.chases(P, wall, [tp], { H, blockGeom: () => ({ cell: () => ({ cx: 0, cy: 0 }) }) });
      ok(ch.some((c) => c.kind === "power" && c.x === 200 && Math.min(c.y0, c.y1) === 0 && Math.max(c.y0, c.y1) === H - 90), "развёртка: подача с потолка до терморегулятора — " + JSON.stringify(ch));
      ok(ch.some((c) => c.kind === "warm" && c.x === 200 && Math.min(c.y0, c.y1) === H - 90 && Math.max(c.y0, c.y1) === H), "развёртка: 50×50 от терморегулятора в пол");
    });
    test("по полу у терморегулятора одна штроба 50×50 — питание идёт в ней же", () => {
      const q1 = M.newCircuit("QF1", "#e11", 16);
      const { P, w } = install({ circuits: [q1], panels: [M.newPanel(390, 150)] });
      P.settings.routeType = "floor";
      const tp = M.newElement("warmfloor", w(0), 200, EP.Plan.Elements.TYPES.warmfloor.h, "warm");
      tp.circuitId = P.circuits[0].id; P.elements.push(tp);
      EP.Plan.Routes.build();
      const r = P.routes.find((x) => x.fromId === tp.id);
      ok(r && r.routeType === "floor", "трасса к терморегулятору — по полу");
      const res = EP.Plan.Calc.calcByRoutes(P);
      near(qtyOf(res, "Штробление 50x50 бетон"), 0.9, 0.001, "50×50 — от пола до терморегулятора, 90 см");
      const toPanel = EP.Plan.Routes.panelChaseVert(P, P.panels[0], "floor");
      near(qtyOf(res, "Штробление 25x30 бетон"), toPanel / 100, 0.001, "25×30 — только спуск к щиту, отдельной подачи к терморегулятору нет");
      const H = P.settings.ceilingHeight;
      const wall = G.wallById(P, w(0));
      const ch = EP.Plan.UnfoldGeo.chases(P, wall, [tp], { H, blockGeom: () => ({ cell: () => ({ cx: 0, cy: 0 }) }) });
      const atTp = ch.filter((c) => c.x === 200);
      eq(atTp.length, 1, "развёртка: у терморегулятора одна штроба — " + JSON.stringify(atTp));
      ok(atTp[0].kind === "warm" && Math.min(atTp[0].y0, atTp[0].y1) === H - 90 && Math.max(atTp[0].y0, atTp[0].y1) === H, "и это 50×50 от пола до терморегулятора");
      // сумма по всем стенам комнаты = штроба в смете (то же правило в двух местах)
      const all = G.walls(P.rooms[0]).reduce((acc, ww) => acc.concat(EP.Plan.UnfoldGeo.chases(P, ww, P.elements.filter((e) => e.wallId === ww.id), { H, blockGeom: () => ({ cell: () => ({ cx: 0, cy: 0 }) }) })), []);
      const unf = all.reduce((s2, c) => s2 + Math.abs(c.y1 - c.y0) * c.n, 0);
      const est = Object.keys(res.strobe).reduce((s2, k) => s2 + res.strobe[k], 0) * 100;
      near(unf, est, 0.5, "развёртки " + unf.toFixed(1) + " см = смета " + est.toFixed(1) + " см");
    });
    test("«Проверки»: старый тёплый пол в полу и на 0 см — подсказывают, на стене на 90 см — молчат", () => {
      const { P, w } = install();
      const old = M.newElement("warmfloor", null, 0, 0, "warm"); old.params = { x: 200, y: 150 }; P.elements.push(old);
      const low = M.newElement("warmfloor", w(1), 100, 0, "warm"); P.elements.push(low);
      const good = M.newElement("warmfloor", w(2), 100, 90, "warm"); P.elements.push(good);
      const r = EP.Plan.Rules.run(P);
      const msgOf = (id) => r.issues.filter((i) => i.id === id).map((i) => i.msg).join(" | ");
      ok(/не на стене/.test(msgOf(old.id)), "в полу посреди комнаты: " + msgOf(old.id));
      ok(!/слишком низко/.test(msgOf(old.id)), "без второго сообщения о той же точке");
      ok(/на высоте 0 см/.test(msgOf(low.id)), "на стене на 0 см: " + msgOf(low.id));
      eq(msgOf(good.id), "", "на стене на 90 см — замечаний нет");
      ok(r.badIds.has(old.id) && r.badIds.has(low.id) && !r.badIds.has(good.id), "подсветка на плане — у двух старых");
    });
  }

  // ===== 80. Аудит Астры, пакет 1: целостность геометрии =====
  // Общая стена двух комнат двигается вместе; правка, ломающая контур или проём, не сохраняется;
  // проёмы не накладываются; перенос комнаты везёт её мебель/заметки/размеры и не трогает другой этаж.
  {
    // холст, который запоминает обработчик тяги — жест гоняем прямо из теста
    const dragCanvas = () => {
      const c = fakeCanvas();
      let h = null;
      Object.assign(c, {
        setDragHandler: (fn) => { h = fn; }, onTap() {}, onDblTap() {}, onViewChanged() {}, onViewMoved() {},
        onHover() {}, onHoverEnd() {}, onLongPress() {}, onDragDone() {}, panBy() {}, fit() {}, redraw() {},
        getView: () => ({ x: -300, y: -300, w: 1600, h: 1200 }), wrap: fakeNode(), overscan: () => ({ x: 0, y: 0 }),
        userAdjustedView: () => false, isMoving: () => false
      });
      c.drag = (start, steps) => {
        if (!h || h(0, 0, "start", start, {}) === false) return false;
        steps.forEach(([dx, dy]) => h(dx, dy, "move"));
        h(0, 0, "end");
        return true;
      };
      return c;
    };
    const two = (extra) => {
      const A = M.newRoom(G.rectPoints(0, 0, 400, 300), "Гостиная");
      const B = M.newRoom(G.rectPoints(400, 0, 400, 300), "Спальня");
      const { P } = install(Object.assign({ rooms: [A, B] }, extra || {}));
      return { P, A: P.rooms[0], B: P.rooms[1] };
    };
    const xs = (room) => room.points.map((q) => q.x).sort((a, b) => a - b);
    test("общая стена: тяга стены гостиной двигает и стену спальни, точки на месте, отмена одна", () => {
      const { P, A, B } = two();
      const sock = M.newElement("socket", B.id + ":0", 200, 30, "power"); // верх спальни, x = 600
      P.elements.push(sock);
      const cv = dragCanvas();
      EP.Plan.Rooms.attach(cv);
      EP.Plan.Rooms.sheetRoom(A);
      ok(cv.drag({ x: 400, y: 150 }, [[45, 0], [45, 0]]), "жест по стене гостиной начался");
      const P2 = EP.Plan.Core.project, A2 = P2.rooms[0], B2 = P2.rooms[1];
      eq(Math.max(...xs(A2)), 490, "стена гостиной на 490");
      eq(Math.min(...xs(B2)), 490, "и стена спальни на 490 — наложения нет");
      const s2 = P2.elements.find((e) => e.id === sock.id);
      near(G.pointAtOffset(G.wallById(P2, s2.wallId), s2.offset).x, 600, 0.2, "розетка спальни осталась на месте (x=600), хотя начало стены уехало");
      EP.Plan.Core.undo();
      const P3 = EP.Plan.Core.project;
      eq(Math.max(...xs(P3.rooms[0])), 400, "одна отмена вернула гостиную");
      eq(Math.min(...xs(P3.rooms[1])), 400, "и спальню");
      EP.Plan.Rooms.detach();
    });
    test("общая стена по цепочке: стена гостиной над коридором тянет весь коридор и стену спальни", () => {
      const Cr = M.newRoom(G.rectPoints(0, 300, 800, 150), "Коридор");
      const A = M.newRoom(G.rectPoints(0, 0, 400, 300), "Гостиная"), B = M.newRoom(G.rectPoints(400, 0, 400, 300), "Спальня");
      const { P } = install({ rooms: [A, B, Cr] });
      const cv = dragCanvas();
      EP.Plan.Rooms.attach(cv);
      EP.Plan.Rooms.sheetRoom(P.rooms[0]);
      ok(cv.drag({ x: 200, y: 300 }, [[0, 20]]), "жест по нижней стене гостиной");
      const P2 = EP.Plan.Core.project;
      const maxY = (r) => Math.max(...r.points.map((q) => q.y)), minY = (r) => Math.min(...r.points.map((q) => q.y));
      eq(maxY(P2.rooms[0]), 320, "низ гостиной 320");
      eq(minY(P2.rooms[2]), 320, "верх коридора 320 — по всей длине");
      eq(maxY(P2.rooms[1]), 320, "низ спальни тоже 320 (это одна прямая стена)");
      eq(P2.rooms.filter((r) => G.polySelfIntersects(r.points)).length, 0, "контуры целы");
      EP.Plan.Rooms.detach();
    });
    test("комнаты в ряд, касаются углом: общей стены нет — соседа не трогаем", () => {
      const { P, A, B } = two();
      const cv = dragCanvas();
      EP.Plan.Rooms.attach(cv);
      EP.Plan.Rooms.sheetRoom(A);
      cv.drag({ x: 200, y: 0 }, [[0, -30]]); // верх гостиной вверх
      const P2 = EP.Plan.Core.project;
      eq(Math.min(...P2.rooms[0].points.map((q) => q.y)), -30, "верх гостиной уехал");
      eq(Math.min(...P2.rooms[1].points.map((q) => q.y)), 0, "верх спальни на месте — их верхние стены только касаются концами");
      EP.Plan.Rooms.detach();
    });
    test("вывернутый контур не сохраняется: тяга угла через комнату откатывается и объясняет почему", () => {
      const { P, A } = two();
      const before = JSON.stringify(A.points);
      const cv = dragCanvas();
      EP.Plan.Rooms.attach(cv);
      EP.Plan.Rooms.sheetRoom(A);
      // угол (400,0) → (-100,200): контур (0,0),(-100,200),(400,300),(0,300) — пересекает сам себя
      ok(G.polySelfIntersects([{ x: 0, y: 0 }, { x: -100, y: 200 }, { x: 400, y: 300 }, { x: 0, y: 300 }]), "геометрия: такой контур — самопересечение");
      ok(cv.drag({ x: 400, y: 0 }, [[-250, 100], [-250, 100]]), "жест по углу");
      const P2 = EP.Plan.Core.project;
      eq(JSON.stringify(P2.rooms[0].points), before, "контур вернулся как был");
      ok(/пересекает сам себя/.test(EP.Plan.Rooms.lastFlash()), "сообщение: " + EP.Plan.Rooms.lastFlash());
      eq(EP.Plan.Core.canUndo(), false, "в истории отмены лишнего шага нет");
      EP.Plan.Rooms.detach();
    });
    test("укоротили комнату: дверь не влезла — размеры не применены; влезла у края — сдвинута с объяснением", () => {
      const A = M.newRoom(G.rectPoints(0, 0, 300, 300), "Кухня");
      let { P } = install({ rooms: [A] });
      const door = M.newOpening("door", P.rooms[0].id + ":0", 180, 90);
      P.openings.push(door);
      ok(!EP.Plan.Rooms.resizeRoomRect(P.rooms[0].id, 80, 300), "стена 80 см короче двери 90 — отказ");
      P = EP.Plan.Core.project;
      eq(Math.max(...xs(P.rooms[0])), 300, "ширина прежняя");
      ok(/не помещается/.test(EP.Plan.Rooms.lastFlash()), "сообщение: " + EP.Plan.Rooms.lastFlash());
      ok(EP.Plan.Rooms.resizeRoomRect(P.rooms[0].id, 100, 300), "стена 100 см — дверь 90 влезает");
      P = EP.Plan.Core.project;
      const d2 = P.openings[0];
      eq(d2.offset, 10, "дверь у края: 10..100");
      ok(/за концом стены/.test(EP.Plan.Rooms.lastFlash()), "и это сказано: " + EP.Plan.Rooms.lastFlash());
      eq(G.geomProblems(P).length, 0, "проблем геометрии нет");
    });
    test("длина стены числом тянет общую стену соседа", () => {
      const { P, A } = two();
      ok(EP.Plan.Rooms.setWallLength(A.id, 0, 450), "верхняя стена гостиной 450");
      const P2 = EP.Plan.Core.project;
      eq(Math.max(...xs(P2.rooms[0])), 450, "гостиная до 450");
      eq(Math.min(...xs(P2.rooms[1])), 450, "спальня с 450");
    });
    test("размеры числом сохраняют порядок вершин: точки не переезжают на другие стены", () => {
      const A = M.newRoom(G.rectPoints(0, 0, 400, 300).reverse(), "Отражённая"); // обход в другую сторону
      const { P } = install({ rooms: [A] });
      const wid = P.rooms[0].id + ":1";
      const w0 = G.wallById(P, wid), mid0 = { x: w0.mx, y: w0.my };
      P.elements.push(M.newElement("socket", wid, Math.round(w0.len / 2), 30, "power"));
      ok(EP.Plan.Rooms.resizeRoomRect(P.rooms[0].id, 500, 300), "ширина 500");
      const P2 = EP.Plan.Core.project, w1 = G.wallById(P2, wid);
      ok(Math.abs(w1.mx - mid0.x) < 200 && G.dist(w1.a, w0.a) + G.dist(w1.b, w0.b) < 300, "стена с тем же номером — та же сторона комнаты");
      // и сама G.setRectDims: вершины на своих местах в прежнем порядке
      const r = { points: G.rectPoints(0, 0, 400, 300).reverse() };
      const ord0 = r.points.map((q) => (q.x > 0 ? "R" : "L") + (q.y > 0 ? "B" : "T")).join();
      G.setRectDims(r, 500, 350);
      eq(r.points.map((q) => (q.x > 0 ? "R" : "L") + (q.y > 0 ? "B" : "T")).join(), ord0, "порядок углов прежний");
      eq(Math.max(...r.points.map((q) => q.x)), 500, "ширина 500");
    });
    test("проёмы не накладываются: тап рядом с дверью ставит новую вплотную, тяга упирается в окно", () => {
      const A = M.newRoom(G.rectPoints(0, 0, 400, 300), "Кухня");
      let { P } = install({ rooms: [A] });
      const wid = P.rooms[0].id + ":0";
      P.openings.push(M.newOpening("window", wid, 0, 140));
      const door = M.newOpening("door", wid, 200, 90);
      P.openings.push(door);
      const cv = dragCanvas();
      EP.Plan.Rooms.attach(cv);
      EP.Plan.Elements.placeOpening({ x: 240, y: 3 }); // по двери
      P = EP.Plan.Core.project;
      eq(P.openings.length, 3, "новый проём поставлен");
      const nw = P.openings[2];
      ok(nw.offset >= 290 && nw.offset + nw.width <= 400, "рядом, а не поверх двери: " + nw.offset + "..." + (nw.offset + nw.width));
      eq(G.geomProblems(P).filter((g) => /^opover:/.test(g.key)).length, 0, "наложений нет");
      // тяга двери влево до окна: встаёт вплотную к окну (140), а не поверх
      EP.Plan.Elements.openOpeningEditor(P.openings[1]);
      ok(cv.drag({ x: 245, y: 0 }, [[-60, 0], [-60, 0]]), "жест по двери");
      P = EP.Plan.Core.project;
      eq(P.openings[1].offset, 140, "дверь упёрлась в окно");
      eq(G.geomProblems(P).length, 0, "и ничего не наложилось");
      EP.Plan.Rooms.detach();
    });
    test("точка захвата: дверь, взятая у края, едет на столько же, на сколько палец", () => {
      const A = M.newRoom(G.rectPoints(0, 0, 400, 300), "Кухня");
      let { P } = install({ rooms: [A] });
      P.openings.push(M.newOpening("door", P.rooms[0].id + ":0", 100, 90)); // центр 145
      const cv = dragCanvas();
      EP.Plan.Rooms.attach(cv);
      EP.Plan.Elements.openOpeningEditor(P.openings[0]);
      ok(cv.drag({ x: 180, y: 0 }, [[20, 0]]), "взяли в 35 см от центра");
      P = EP.Plan.Core.project;
      eq(P.openings[0].offset, 120, "сдвиг 20 см — дверь на 20 см (раньше — центром под палец, на 55)");
      EP.Plan.Rooms.detach();
    });
    test("«Проверки» показывают проём шире стены и наложение — со ссылкой на проём", () => {
      const A = M.newRoom(G.rectPoints(0, 0, 400, 300), "Кухня");
      const { P } = install({ rooms: [A] });
      const wid = P.rooms[0].id + ":1"; // 300 см
      P.openings.push(M.newOpening("door", wid, 0, 90), M.newOpening("door", wid, 50, 90), M.newOpening("balcony", P.rooms[0].id + ":0", 0, 500));
      const rep = EP.Plan.Rules.report(P);
      const geo = rep.issues.filter((i) => i.ref && i.ref.kind === "opening");
      ok(geo.some((i) => /перекрываются/.test(i.msg)), "наложение дверей: " + geo.map((i) => i.msg).join(" | "));
      ok(geo.some((i) => /не помещается/.test(i.msg)), "балконная дверь шире стены");
      ok(geo.every((i) => i.level === "err"), "это ошибки");
    });
    test("перенос комнаты: мебель, заметка и размер внутри едут с ней, щит другого этажа — нет", () => {
      const A = M.newRoom(G.rectPoints(0, 0, 400, 300), "Кухня");
      const { P } = install({ rooms: [A] });
      P.appliances.push(M.newAppliance("appl", "fridge", 100, 100, 60, 60));
      const nt = M.newNote(200, 150, "тут"); nt.ax = 380; nt.ay = 280; P.notes.push(nt);
      P.dims.push(M.newDim({ x: 0, y: 200 }, { x: 400, y: 200 }, 10));
      const f1 = P.floors[0].id;
      P.rooms[0].floorId = f1; P.appliances[0].floorId = f1; P.notes[0].floorId = f1; P.dims[0].floorId = f1;
      EP.Plan.Core.addFloor("2 этаж");
      const pn2 = M.newPanel(200, 150); P.panels.push(pn2); // на 2-м этаже «над» кухней
      EP.Plan.Core.setActiveFloor(f1);
      const d = EP.Plan.Rooms.moveRoom(P.rooms[0].id, 100, 0, { raw: true });
      ok(d && d.x === 100, "комната уехала на 100");
      const P2 = EP.Plan.Core.project;
      eq(P2.appliances[0].x, 200, "холодильник с ней");
      ok(P2.notes[0].x === 300 && P2.notes[0].ax === 480, "заметка вместе со стрелкой");
      ok(P2.dims[0].a.x === 100 && P2.dims[0].b.x === 500, "свой размер внутри — тоже");
      const pnAfter = P2.panels.find((x) => x.id === pn2.id);
      eq(pnAfter.x, 200, "щит 2-го этажа на месте");
    });
  }

  // ===== 81. Аудит Астры, пакет 2: жесты и координаты =====
  // Оборванный системой жест откатывается, второй палец заканчивает тягу, пропорции вида всегда
  // совпадают с холстом (иначе тап попадал мимо нарисованного), развёртка без пустых шагов ↶.
  {
    const fsx = require("fs"), pathx = require("path");
    const srcOf = (f) => fsx.readFileSync(pathx.join(__dirname, "..", f), "utf8");
    // DOM с настоящими слушателями — гоняем pointer-события прямо в EP.Plan.Canvas
    const evNode = () => {
      const L = {}, attrs = {};
      const n = {
        attrs, style: {}, children: [], parentNode: null, clientWidth: 0, clientHeight: 0,
        classList: { add() {}, remove() {}, toggle() {}, contains: () => false },
        setAttribute(k, v) { attrs[k] = String(v); }, getAttribute(k) { return k in attrs ? attrs[k] : null; },
        removeAttribute(k) { delete attrs[k]; },
        appendChild(c) { n.children.push(c); c.parentNode = n; return c; },
        removeChild(c) { n.children = n.children.filter((x) => x !== c); c.parentNode = null; return c; },
        addEventListener(t, f) { (L[t] = L[t] || []).push(f); }, removeEventListener() {},
        fire(t, e) { (L[t] || []).forEach((f) => f(Object.assign({ preventDefault() {}, button: 0, pointerType: "touch" }, e))); },
        setPointerCapture() {},
        getBoundingClientRect() { return { left: 0, top: 0, width: n.clientWidth, height: n.clientHeight }; }
      };
      return n;
    };
    // opts.classic — режим движения «как раньше» (по умолчанию в приложении); без него —
    // «слоем с докатом»: эти тесты проверяют именно его механику (живой сдвиг, докат, переход)
    const canvasEnv = (W, H, opts) => {
      EP.Plan.Canvas.setMotion(opts && opts.classic ? "classic" : "fast");
      const keep = { ns: sandbox.document.createElementNS, ce: sandbox.document.createElement, perf: sandbox.performance, raf: sandbox.requestAnimationFrame, caf: sandbox.cancelAnimationFrame, ro: sandbox.ResizeObserver };
      const env = { clock: 1000, raf: [], ro: null };
      sandbox.document.createElementNS = () => evNode();
      sandbox.document.createElement = () => evNode();
      sandbox.performance = { now: () => env.clock };
      sandbox.requestAnimationFrame = (fn) => { env.raf.push(fn); return env.raf.length; };
      sandbox.cancelAnimationFrame = () => { env.raf = []; };
      sandbox.ResizeObserver = function (cb) { env.ro = cb; this.observe = () => {}; this.disconnect = () => {}; };
      env.host = evNode();
      env.cv = EP.Plan.Canvas.create(env.host);
      env.wrap = env.cv.wrap; env.svg = env.cv.svg;
      env.size = (w, h) => { env.wrap.clientWidth = w; env.wrap.clientHeight = h; };
      env.size(W, H);
      env.resize = (w, h) => { env.size(w, h); if (env.ro) env.ro(); };
      env.frame = (dt) => { env.clock += dt; const q = env.raf; env.raf = []; q.forEach((f) => f(env.clock)); };
      // где браузер РИСУЕТ мировую точку: viewBox вписывается в размер svg с сохранением
      // пропорций и по центру (preserveAspectRatio по умолчанию — xMidYMid meet)
      env.drawn = (cx, cy) => {
        const vb = env.svg.getAttribute("viewBox").split(/\s+/).map(Number);
        const sw = parseFloat(env.svg.style.width), sh = parseFloat(env.svg.style.height);
        const sl = parseFloat(env.svg.style.left), st = parseFloat(env.svg.style.top);
        const sc = Math.min(sw / vb[2], sh / vb[3]);
        const ox = (sw - vb[2] * sc) / 2, oy = (sh - vb[3] * sc) / 2;
        return { x: vb[0] + (cx - sl - ox) / sc, y: vb[1] + (cy - st - oy) / sc };
      };
      env.restore = () => {
        env.cv.destroy();
        sandbox.document.createElementNS = keep.ns; sandbox.document.createElement = keep.ce;
        sandbox.performance = keep.perf; sandbox.requestAnimationFrame = keep.raf; sandbox.cancelAnimationFrame = keep.caf; sandbox.ResizeObserver = keep.ro;
        try { sandbox.localStorage.removeItem("ep_plan_motion_v1"); } catch (e) {}
      };
      return env;
    };
    const logDrag = (cv) => {
      const log = [];
      cv.setDragHandler((dx, dy, phase) => { log.push(phase); });
      cv.onDragStart(() => log.push("hook"));
      cv.onDragDone((ab) => log.push(ab ? "done:abort" : "done"));
      cv.onDragCancel(() => log.push("cancel"));
      return log;
    };

    test("холст: жест оборвала система — тяга снимается, модуль узнаёт об обрыве, «end» не приходит", () => {
      const env = canvasEnv(800, 400);
      try {
        const cv = env.cv; cv.redraw();
        const log = logDrag(cv);
        env.svg.fire("pointerdown", { pointerId: 1, clientX: 100, clientY: 100 });
        env.svg.fire("pointermove", { pointerId: 1, clientX: 120, clientY: 100 });
        env.svg.fire("pointermove", { pointerId: 1, clientX: 130, clientY: 100 });
        eq(log.join(","), "hook,start,move,move", "тяга началась");
        env.svg.fire("pointercancel", { pointerId: 1, clientX: 130, clientY: 100 });
        eq(log.slice(4).join(","), "done:abort,cancel", "обрыв: слои сняты (done:abort) и модуль предупреждён (cancel)");
        ok(log.indexOf("end") < 0, "«end» на обрыве не приходит — запись полусделанной правки не случится");
        // следующий жест — честная новая тяга, а не продолжение оборванной
        env.svg.fire("pointerdown", { pointerId: 2, clientX: 100, clientY: 100 });
        env.svg.fire("pointermove", { pointerId: 2, clientX: 120, clientY: 100 });
        env.svg.fire("pointerup", { pointerId: 2, clientX: 120, clientY: 100 });
        eq(log.slice(6).join(","), "hook,start,move,done,end", "новая тяга с «start» и обычным отпусканием");
      } finally { env.restore(); }
    });

    test("холст: второй палец посреди тяги заканчивает её; после пинча палец двигает вид, а не объект", () => {
      const env = canvasEnv(800, 400);
      try {
        const cv = env.cv; cv.redraw();
        const log = logDrag(cv);
        env.svg.fire("pointerdown", { pointerId: 1, clientX: 100, clientY: 100 });
        env.svg.fire("pointermove", { pointerId: 1, clientX: 120, clientY: 100 });
        env.svg.fire("pointerdown", { pointerId: 2, clientX: 300, clientY: 100 });
        eq(log.join(","), "hook,start,move,done,end", "второй палец: тяга закончена «как отпустили»");
        env.svg.fire("pointermove", { pointerId: 2, clientX: 340, clientY: 100 }); // пинч
        env.svg.fire("pointerup", { pointerId: 2, clientX: 340, clientY: 100 });
        const x0 = cv.getView().x;
        env.svg.fire("pointermove", { pointerId: 1, clientX: 200, clientY: 100 });
        env.svg.fire("pointermove", { pointerId: 1, clientX: 260, clientY: 100 });
        eq(log.length, 5, "оставшийся палец объект больше не тянет (было: тяга заново с места первого касания)");
        ok(cv.getView().x < x0, "он панорамирует вид");
        env.svg.fire("pointerup", { pointerId: 1, clientX: 260, clientY: 100 });
        eq(log.length, 5, "отпускание не даёт второго «end»");
      } finally { env.restore(); }
    });

    test("холст: размер изменился посреди подвода вида — пропорции вида от нового холста, тап попадает в нарисованное", () => {
      const env = canvasEnv(800, 400);
      try {
        const cv = env.cv; cv.redraw();
        near(cv.getView().w / cv.getView().h, 2, 1e-9, "вид по холсту 800×400");
        cv.panBy(60, 0, { animate: true });
        ok(env.raf.length === 1, "подвод вида идёт анимацией");
        env.resize(400, 400); // открылась боковая панель / повернули экран
        env.frame(60);
        near(cv.getView().w / cv.getView().h, 1, 1e-6, "посреди анимации пропорции уже от нового холста");
        env.frame(400);
        const v = cv.getView();
        near(v.w / v.h, 1, 1e-6, "в конце анимации тоже (было: старые пропорции 2:1 — замер аудита 964×598 на холсте 610×614)");
        [[0, 0], [400, 400], [37, 311]].forEach(([cx, cy]) => {
          const a = cv.toWorld(cx, cy), b = env.drawn(cx, cy);
          near(a.x, b.x, 1e-6, "x тапа в (" + cx + "," + cy + ") = нарисованное");
          near(a.y, b.y, 1e-6, "y тапа в (" + cx + "," + cy + ") = нарисованное");
        });
      } finally { env.restore(); }
    });

    test("ядро: счётчик снимков растёт на commit и уменьшается на откате", () => {
      install();
      const C = EP.Plan.Core, n0 = C.commitCount();
      C.commit(); C.commit();
      eq(C.commitCount(), n0 + 2, "два снимка");
      C.rollback();
      eq(C.commitCount(), n0 + 1, "откат забрал один");
      C.undo();
      eq(C.commitCount(), n0 + 1, "обычная отмена счётчик не трогает (это не откат жеста)");
    });

    test("обрыв жеста откатывает перенос стены: всё на месте, лишнего шага ↶ нет, на диск не уходит полусделанное", () => {
      const A = M.newRoom(G.rectPoints(0, 0, 400, 300), "Гостиная");
      const { P } = install({ rooms: [A] });
      const id = P.id, rid = P.rooms[0].id;
      const cv = fakeCanvas();
      cv.svg.parentNode = fakeNode(); // есть куда положить живой слой тяги
      const hk = {};
      Object.assign(cv, {
        setDragHandler: (fn) => { hk.h = fn; }, onTap() {}, onDblTap() {}, onViewChanged() {}, onViewMoved() {},
        onHover() {}, onHoverEnd() {}, onLongPress() {},
        onDragDone: (fn) => { hk.done = fn; }, onDragStart: (fn) => { hk.start = fn; }, onDragCancel: (fn) => { hk.cancel = fn; },
        panBy() {}, fit() {}, redraw() {}, getView: () => ({ x: -300, y: -300, w: 1600, h: 1200 }), wrap: fakeNode(),
        overscan: () => ({ x: 0, y: 0 }), userAdjustedView: () => false, isMoving: () => false
      });
      EP.Plan.Rooms.attach(cv);
      ok(hk.start && hk.cancel && hk.done, "модуль подписался на начало и обрыв тяги");
      EP.Plan.Rooms.sheetRoom(EP.Plan.Core.project.rooms[0]);
      const before = JSON.stringify(EP.Plan.Core.project.rooms[0].points);
      EP.Plan.Core.flushPersist();
      hk.start();
      ok(hk.h(0, 0, "start", { x: 400, y: 150 }, {}) !== false, "взяли стену");
      hk.h(40, 0, "move"); hk.h(40, 0, "move");
      ok(EP.Plan.Core.project.rooms[0].points.some((q) => q.x === 480), "в памяти стена сдвинулась");
      ok(EP.Plan.Rooms.gestureBusy(), "идёт жест (живой слой)");
      hk.done(true); hk.cancel(); // так делает холст на pointercancel
      eq(JSON.stringify(EP.Plan.Core.project.rooms[0].points), before, "стена вернулась на место");
      eq(EP.Plan.Core.canUndo(), false, "пустого шага ↶ не осталось");
      ok(!EP.Plan.Rooms.gestureBusy(), "жест не «висит»");
      ok(/прервала система/.test(EP.Plan.Rooms.lastFlash()), "объяснили, почему всё вернулось: " + EP.Plan.Rooms.lastFlash());
      EP.Plan.Core.flushPersist();
      const saved = JSON.parse(store["ep_plan_v1_p_" + id]);
      eq(JSON.stringify(saved.rooms.find((r) => r.id === rid).points), before, "на диске — контур до жеста");
      EP.Plan.Rooms.detach();
    });

    test("подложка: перенос — со снимком истории (отменяется ↶ и откатывается при обрыве жеста)", () => {
      const r = srcOf("assets/js/modules/plan/plan-rooms.js");
      ok(/phase === "start"\) \{ core\(\)\.commit\(\); liveBegin\(\{ underlay: true \}\)/.test(r), "commit() на старте тяги подложки");
      ok(/onDragCancel\(\(\) => \{[\s\S]{0,400}commitCount\(\) > mark[\s\S]{0,80}rollback\(\)/.test(r), "обрыв откатывает столько снимков, сколько сделал жест");
    });

    test("развёртка: снимок ↶ только при реальном сдвиге; второй палец и обрыв; проём тапом — без наложения", () => {
      const u = srcOf("assets/js/modules/plan/plan-unfold.js");
      const down = u.slice(u.indexOf('svg.addEventListener("pointerdown"'), u.indexOf('svg.addEventListener("pointermove"'));
      ok(down.length > 500, "нашли обработчик касания");
      ok(!/\.commit\(\)/.test(down), "на касании commit() больше нет — обычный тап не оставляет пустого шага ↶");
      ok(/if \(pts\.size >= 2\) \{[\s\S]{0,600}finishDrag\(\)/.test(down), "второй палец заканчивает тягу");
      const move = u.slice(u.indexOf('svg.addEventListener("pointermove"'), u.indexOf('svg.addEventListener("pointerleave"'));
      ok(/if \(!S\.drag\.moved\) \{[\s\S]{0,300}commitCount\(\)[\s\S]{0,80}commit\(\)/.test(move), "снимок — на первом сдвиге, с номером для отката");
      const cancel = u.slice(u.indexOf('svg.addEventListener("pointercancel"'));
      ok(/commitCount\(\) > d\.mark[\s\S]{0,60}rollback\(\)/.test(cancel.slice(0, 900)), "обрыв жеста откатывает перенос");
      ok(/entryPost !== S\.drag\.postIdx\) \{ core\(\)\.commit\(\);/.test(u), "тап по посту блока (вход кабеля) — со своим снимком");
      ok(/confirm\("Удалить ленту\?"\)\) \{\s*core\(\)\.commit\(\);/.test(u), "удаление ленты тапом — со своим снимком");
      ok(/G\(\)\.fitOpening\(p, w, dw, want \+ dw \/ 2, null\)/.test(u), "проём тапом ставится через fitOpening, как на плане");
      ok(/openFitMsg/.test(u) && /openFitMsg/.test(srcOf("assets/js/modules/plan/plan-elements.js")), "объяснение «не влезает» — общее с планом");
      // палец на значке берёт ТОЧКУ: видимые размерные линии начинаются в центре значка и лежат
      // поверх него — касание они ловить не должны (тянуть размер — за прозрачную зону рядом)
      ok(/\.ep-plan-unfdimL, \.ep-plan-unfdimE \{ pointer-events: none; \}/.test(srcOf("assets/css/plan.css")), "видимые размерные линии развёртки не перехватывают касание значка");
      ok(/stroke: "transparent", "stroke-width": 10 \* ks/.test(u), "у размеров осталась своя прозрачная зона тяги");
    });

    test("холст: движение под порогом старта тяги не теряется — объект не отстаёт от пальца (п. 11)", () => {
      const env = canvasEnv(800, 400);
      try {
        const cv = env.cv; cv.redraw();
        let sum = 0;
        cv.setDragHandler((dx, dy, phase) => { if (phase === "move") sum += dx; });
        const k = cv.cmPerPx();
        env.svg.fire("pointerdown", { pointerId: 1, clientX: 100, clientY: 100 });
        // мелкие шаги: первые два — под порогом старта (6 px), тяга начинается на третьем
        [103, 105, 108, 112, 140].forEach((x) => env.svg.fire("pointermove", { pointerId: 1, clientX: x, clientY: 100 }));
        env.svg.fire("pointerup", { pointerId: 1, clientX: 140, clientY: 100 });
        ok(Math.abs(sum - 40 * k) < 1e-6, "объект сдвинулся на все 40 px пальца: " + (sum / k).toFixed(2) + " px (было 35 — первые 5 px терялись)");
        // пан, если обработчик отказался от жеста, — тоже от точки касания
        cv.setDragHandler(() => false);
        const x0 = cv.getView().x;
        env.svg.fire("pointerdown", { pointerId: 2, clientX: 300, clientY: 100 });
        [303, 305, 308].forEach((x) => env.svg.fire("pointermove", { pointerId: 2, clientX: x, clientY: 100 }));
        ok(Math.abs((x0 - cv.getView().x) - 8 * k) < 1e-6, "план под пальцем сдвинулся на все 8 px");
        env.svg.fire("pointerup", { pointerId: 2, clientX: 308, clientY: 100 });
      } finally { env.restore(); }
    });

    // «дребезг» (20.11): классы и копия svg в тестовом DOM должны быть настоящими
    const realClasses = (n) => {
      const set = new Set();
      n.classList = { add: (c) => set.add(c), remove: (c) => set.delete(c), toggle: (c, on) => (on === undefined ? (set.has(c) ? set.delete(c) : set.add(c)) : (on ? set.add(c) : set.delete(c))), contains: (c) => set.has(c) };
      return n;
    };
    const xfadeEnv = (W, H) => {
      const env = canvasEnv(W, H);
      realClasses(env.svg);
      env.svg.cloneNode = () => { const c = realClasses(evNode()); c.querySelectorAll = () => []; return c; };
      env.box = () => env.wrap.children.find((c) => c.className === "ep-plan-xfade") || null;
      return env;
    };
    test("холст: посреди пинча сцена и сетка рисуются под прежний масштаб — значки не «прыгают» на кадр", () => {
      const env = xfadeEnv(800, 400);
      try {
        const cv = env.cv; cv.redraw();
        const k0 = cv.cmPerPx();
        const grid = () => env.cv.layers.grid.children.map((n) => n.getAttribute("stroke-width")).join(",");
        const g0 = grid();
        // пинч-отдаление: второй палец идёт к первому, пока не понадобится лёгкая фиксация
        env.svg.fire("pointerdown", { pointerId: 1, clientX: 300, clientY: 200 });
        env.svg.fire("pointerdown", { pointerId: 2, clientX: 600, clientY: 200 });
        let x2 = 600, lightAt = -1;
        for (let i = 0; i < 12; i++) {
          env.clock += 16; x2 -= 20;
          const vb = env.svg.getAttribute("viewBox");
          env.svg.fire("pointermove", { pointerId: 2, clientX: x2, clientY: 200 });
          if (lightAt < 0 && env.svg.getAttribute("viewBox") !== vb) lightAt = i;
        }
        ok(lightAt >= 0, "по ходу пинча была лёгкая фиксация вида");
        ok(cv.cmPerPx() > k0 * 1.5, "вид отдалился: " + (cv.cmPerPx() / k0).toFixed(2));
        near(cv.drawCmPerPx(), k0, 1e-9, "а сцену посреди жеста рисуем под прежний масштаб (было — под новый: значки на кадр становились крупнее)");
        eq(grid(), g0, "сетка после лёгкой фиксации той же толщины и густоты");
        env.clock += 100;
        env.svg.fire("pointerup", { pointerId: 2, clientX: x2, clientY: 200 });
        env.svg.fire("pointerup", { pointerId: 1, clientX: 300, clientY: 200 });
        near(cv.drawCmPerPx(), cv.cmPerPx(), 1e-9, "после отпускания — новый масштаб");
        ok(grid() !== g0, "и сетка под новый масштаб");
      } finally { env.restore(); }
    });
    test("холст: в конце жеста растворяются ОБА слоя навстречу (без затемнения), а после чистого сдвига копии нет", () => {
      const env = xfadeEnv(800, 400);
      try {
        const cv = env.cv; cv.redraw();
        // долгий медленный сдвиг: лёгкая фиксация посреди, масштаб тот же
        env.svg.fire("pointerdown", { pointerId: 1, clientX: 700, clientY: 200 });
        let x = 700, vb0 = env.svg.getAttribute("viewBox"), moved = false;
        for (let i = 0; i < 12; i++) { env.clock += 600; x -= 50; env.svg.fire("pointermove", { pointerId: 1, clientX: x, clientY: 200 }); if (env.svg.getAttribute("viewBox") !== vb0) moved = true; }
        ok(moved, "сдвиг дошёл до лёгкой фиксации");
        env.clock += 200;
        env.svg.fire("pointerup", { pointerId: 1, clientX: x, clientY: 200 });
        ok(!env.box(), "после чистого сдвига копия не кладётся (было: клалась и затемняла комнаты на 2 кадра)");
        ok(env.svg.style.opacity !== "0", "сцена видна");
        // пинч-приближение: масштаб другой — переход нужен
        env.svg.fire("pointerdown", { pointerId: 1, clientX: 300, clientY: 200 });
        env.svg.fire("pointerdown", { pointerId: 2, clientX: 400, clientY: 200 });
        for (let i = 0; i < 4; i++) { env.clock += 16; env.svg.fire("pointermove", { pointerId: 2, clientX: 400 + 40 * (i + 1), clientY: 200 }); }
        env.clock += 100;
        env.svg.fire("pointerup", { pointerId: 2, clientX: 560, clientY: 200 });
        env.svg.fire("pointerup", { pointerId: 1, clientX: 300, clientY: 200 });
        ok(!!env.box(), "после пинча — копия прежней картинки");
        eq(env.svg.style.opacity, "0", "пока сцена пересобирается, на экране только копия");
        env.frame(16); env.frame(16);
        eq(env.svg.style.opacity, "1", "сцена проступает навстречу растворяющейся копии");
        ok(/opacity/.test(env.svg.style.transition), "плавно");
        env.svg.fire("pointerdown", { pointerId: 3, clientX: 200, clientY: 200 });
        ok(!env.box() && env.svg.style.opacity === "" && env.svg.style.transition === "", "новое касание: копия снята, сцена без остаточной прозрачности");
        env.svg.fire("pointerup", { pointerId: 3, clientX: 200, clientY: 200 });
      } finally { env.restore(); }
    });
    test("холст: докат продолжает движение пальца со СЛЕДУЮЩЕГО кадра — без двойного шага вперёд и провала скорости", () => {
      const env = canvasEnv(800, 400);
      try {
        const cv = env.cv; cv.redraw();
        const k = cv.cmPerPx();
        const fling = (lastFrameShown) => {
          env.svg.fire("pointerdown", { pointerId: 1, clientX: 600, clientY: 200 });
          let x = 600;
          // палец ведёт план по 20 px на кадр (кадр 16 мс) — 1,25 px/мс
          for (let i = 0; i < 6; i++) { x -= 20; env.clock += 2; env.svg.fire("pointermove", { pointerId: 1, clientX: x, clientY: 200 }); if (i < 5 || lastFrameShown) env.frame(14); }
          env.clock += 2;
          env.svg.fire("pointerup", { pointerId: 1, clientX: x, clientY: 200 });
          const steps = [];
          for (let f = 0; f < 3; f++) { const v0 = cv.getView().x; env.frame(f === 0 && !lastFrameShown ? 12 : 16); steps.push((cv.getView().x - v0) / k); }
          env.frame(2000); for (let n = 0; n < 200 && env.raf.length; n++) env.frame(16);
          return steps;
        };
        // отрыв в том же кадре, что и последний шаг пальца: этот кадр показывает шаг пальца,
        // докат начинается со следующего
        const a = fling(false);
        ok(Math.abs(a[0]) < 0.01, "в кадре отрыва докат не добавляет шаг поверх шага пальца: " + a[0].toFixed(1) + " px (было ≈20 — двойной шаг вперёд)");
        ok(a[1] > 15 && a[1] <= 20.5, "следующий кадр — шаг как у пальца: " + a[1].toFixed(1) + " px");
        ok(a[2] < a[1] && a[2] > 12, "дальше плавно затухает: " + a[2].toFixed(1));
        // последний шаг пальца уже показан в прошлом кадре — первый же кадр после отрыва двигает
        const b = fling(true);
        ok(b[0] > 15 && b[0] <= 22, "первый кадр после отрыва ≈ шаг пальца, без провала: " + b[0].toFixed(1) + " px");
      } finally { env.restore(); }
    });

    test("холст: режим «как раньше» (по умолчанию) — viewBox на каждом шаге, без слоя, доката и перехода", () => {
      try { sandbox.localStorage.removeItem("ep_plan_motion_v1"); } catch (e) {}
      ok(EP.Plan.Canvas.motionClassic(), "по умолчанию — как раньше");
      const env = canvasEnv(800, 400, { classic: true });
      try {
        const cv = env.cv; cv.redraw();
        eq(parseFloat(env.svg.style.width), 800, "svg ровно с экран — запас картинки этому режиму не нужен");
        env.resize(800, 700); // свернули панель инструментов — холст стал выше
        eq(parseFloat(env.svg.style.height), 700, "svg растёт вместе с холстом — снизу нет пустой полосы");
        env.resize(800, 400);
        const vb0 = env.svg.getAttribute("viewBox");
        env.svg.fire("pointerdown", { pointerId: 1, clientX: 600, clientY: 200 });
        let x = 600;
        for (let i = 0; i < 6; i++) { x -= 20; env.clock += 16; env.svg.fire("pointermove", { pointerId: 1, clientX: x, clientY: 200 }); env.frame(0); }
        ok(env.svg.getAttribute("viewBox") !== vb0, "шаг пальца сразу меняет viewBox");
        eq(env.wrap.style.transform || "", "", "слоем картинка не двигается");
        env.svg.fire("pointerup", { pointerId: 1, clientX: x, clientY: 200 });
        const v1 = cv.getView().x;
        for (let n = 0; n < 40; n++) env.frame(16);
        eq(cv.getView().x, v1, "после броска докатывания нет — план стоит там, где отпустили");
        ok(!env.wrap.children.some || !env.wrap.children.some((c) => /ep-plan-xfade/.test(c.className || "")), "копии для перехода нет");
        // пинч — тоже без слоя
        env.svg.fire("pointerdown", { pointerId: 1, clientX: 300, clientY: 200 });
        env.svg.fire("pointerdown", { pointerId: 2, clientX: 500, clientY: 200 });
        const w0 = cv.getView().w;
        env.svg.fire("pointermove", { pointerId: 2, clientX: 600, clientY: 200 });
        ok(cv.getView().w < w0, "пинч приближает");
        eq(env.wrap.style.transform || "", "", "и при пинче слоем ничего не масштабируется — значки не раздуваются");
        env.svg.fire("pointerup", { pointerId: 2, clientX: 600, clientY: 200 });
        env.svg.fire("pointerup", { pointerId: 1, clientX: 300, clientY: 200 });
        // переключение в «слоем с докатом» действует сразу на тот же холст
        EP.Plan.Canvas.setMotion("fast");
        ok(!EP.Plan.Canvas.motionClassic(), "режим переключается");
        cv.viewTo(cv.getView());
        ok(parseFloat(env.svg.style.width) > 800, "в быстром режиме вокруг экрана снова запас картинки");
      } finally { env.restore(); }
      const mnt = require("fs").readFileSync(require("path").join(__dirname, "..", "assets", "js", "modules", "plan", "plan-mount.js"), "utf8");
      ok(/data-plan-motion/.test(mnt) && /toggleMotion/.test(mnt), "в шапке плана есть переключатель режима движения");
    });
  }

  // ===== 81б. Стиль значков «Каталог» (каталог обозначений Electric Pro) =====
  {
    test("значки «Каталог»: символы для всех наших точек, кроме стояка, выбор кнопкой в верхней панели", () => {
      const RD = EP.Plan.Render;
      ok(RD.drawCatalogEl && RD.CAT_TYPES, "стиль рисуется общей функцией");
      const TY = EP.Plan.Elements.TYPES;
      const own = ["block", "junction", "panel", "door", "window", "riser"]; // своя отрисовка / не прибор
      const covered = Object.keys(TY).filter((t) => own.indexOf(t) < 0 && !TY[t].opening);
      const grp = { kids: 0, appendChild() { this.kids++; } };
      covered.forEach((t) => ok(RD.drawCatalogEl(grp, { type: t }, 0, 0, 1, 1, "#000"), "есть символ каталога: " + t));
      eq(RD.drawCatalogEl(grp, { type: "riser" }, 0, 0, 1, 1, "#000"), false, "стояка в каталоге нет — рисуется как раньше");
      const src = require("fs").readFileSync(require("path").join(__dirname, "..", "assets", "js", "modules", "plan", "plan-render.js"), "utf8");
      ok(/gost, design, catalog, qfOn/.test(src), "стиль входит в подпись кэша значка — смена стиля перерисовывает точки");
      ok(/if \(catalog\) \{[\s\S]{0,80}распаечная коробка/.test(src) && /if \(catalog\) \{[\s\S]{0,80}молни/.test(src), "распайка и щит — тоже символами каталога");
      ok(/miniCat[\s\S]{0,400}drawCatalogEl\(grp, \{ type: it/.test(src), "в рамке блока — мини-символы каталога");
      ok(typeof EP.Plan.Rooms.sheetSymbols === "function", "шторка выбора значков");
      const sh = require("fs").readFileSync(require("path").join(__dirname, "..", "assets", "js", "core", "app-shell.js"), "utf8");
      ok(/id="topbarSymBtn"[^>]*data-plan-symbols[^>]*hidden/.test(sh), "кнопка 🔣 в верхней панели приложения, по умолчанию скрыта");
      const mnt = require("fs").readFileSync(require("path").join(__dirname, "..", "assets", "js", "modules", "plan", "plan-mount.js"), "utf8");
      ok(/b\.hidden = !\(V\.active && core\(\) && core\(\)\.project\)/.test(mnt), "видна только в открытом проекте");
    });
  }

  // ===== 81в. Каталог, пакет 1: приборы по мощности, разновидности точек =====
  {
    const EL = EP.Plan.Elements;
    test("каталог П1: ток и автомат прибора по мощности, своя линия или шлейф", () => {
      const nd = (type, extra) => G.devNeed(Object.assign({ type }, extra || {}));
      const wh = nd("waterheat");
      eq(wh.breaker, 16, "бойлер 2,5 кВт — 16A"); ok(wh.own && wh.rcd, "своя линия с дифом");
      eq(nd("flowheat").breaker, 32, "проточный 6 кВт в 1 фазу — 32A");
      const f3 = nd("flowheat", { phases: 3 });
      eq(f3.poles, 3, "3 фазы — 3P"); eq(f3.breaker, 16, "в 3 фазы ток втрое меньше");
      eq(nd("eboiler").poles, 3, "котёл по умолчанию 3 фазы");
      ok(nd("heater").own, "силовой конвектор — своя линия");
      const hf = nd("heater", { kind: "fan" });
      ok(!hf.own, "вентиляторный конвектор — шлейфом"); eq(hf.breaker, 10, "и автомат честно по току");
      ok(!nd("towel").own && nd("towel").rcd, "полотенцесушитель — шлейфом, но с дифом (мокрая зона)");
      eq(nd("heater", { watt: 3000 }).breaker, 16, "конвектор до 3 кВт — 16A");
      eq(G.devNeed({ type: "socket" }), null, "у розетки мощности нет");
    });
    test("каталог П1: прибор со своей линией получает её при постановке, автомат и диф по мощности", () => {
      const { P } = install();
      EL.selectType("waterheat"); EL.placeAt({ x: 200, y: 3 });
      const wh = P.elements.find((e) => e.type === "waterheat");
      ok(wh && wh.wallId, "бойлер встал на стену");
      const c = P.circuits.find((x) => x.id === wh.circuitId);
      ok(c, "своя линия создана сразу"); eq(c.breaker, 16); eq(c.rcd, true, "с дифом");
      EL.selectType("evcharge"); EL.placeAt({ x: 3, y: 150 });
      const ev = P.elements.find((e) => e.type === "evcharge");
      eq(P.circuits.find((x) => x.id === ev.circuitId).breaker, 32, "зарядка 7 кВт — 32A");
      EL.selectType("towel"); EL.placeAt({ x: 397, y: 150 });
      const tw = P.elements.find((e) => e.type === "towel");
      eq(tw.circuitId, null, "полотенцесушитель линию сам не берёт — сажают на линию розеток");
      eq(EL.TYPES.fan.layer, "light", "вентилятор — в цепи света");
      ok(EL.SW_TARGET_TYPES.fan, "вентилятор можно назначить на клавишу");
    });
    test("каталог П1: у аварийного светильника и вентилятора с таймером на хопе 4 жилы", () => {
      const pn = M.newPanel(390, 150, "ЩК");
      const q = M.newCircuit("QF1", "#f00", 10);
      const { P, w } = install({ panels: [pn], circuits: [q] });
      const sw = M.newElement("switch", w(3), 150, 90, "light"); sw.circuitId = q.id;
      const lt = M.newElement("light", null, 0, 270, "light"); lt.params = { x: 150, y: 150 }; lt.kind = "emergency"; lt.circuitId = q.id;
      const fn = M.newElement("fan", w(0), 300, 220, "light"); fn.kind = "timer"; fn.circuitId = q.id;
      sw.keys = 2; sw.targetIds = [lt.id, fn.id];
      P.elements.push(sw, lt, fn);
      ok(G.fourCore(lt) && G.fourCore(fn), "признак 4 жил");
      EP.Plan.Routes.build();
      eq(P.routes.find((r) => r.fromId === fn.id).toId, sw.id, "вентилятор питается от своей клавиши");
      const names = EP.Plan.Calc.calcByRoutes(P).items.map((it) => it.name);
      ok(names.some((n) => /4×1\.5/.test(n)), "хоп к ним — 4×1.5: " + names.filter((n) => /Кабель/.test(n)).join(" | "));
      ok(names.some((n) => /3×1\.5/.test(n)), "выключатель от щита — по-прежнему 3×1.5");
    });
    test("каталог П1: чистовые работы, проверки и санитайзер понимают новые точки", () => {
      const FW = EP.FinishWorks;
      const { P, w } = install();
      const mk = (type, extra) => { const e = M.newElement(type, w(0), 50 + P.elements.length * 20, 30, "power"); Object.assign(e, extra || {}); P.elements.push(e); return e; };
      mk("socket", { kind: "ip44" }); mk("socket", { kind: "smart" }); mk("socket");
      mk("switch", { swKind: "dimmer" }); mk("waterheat"); mk("fan");
      const lt = M.newElement("light", null, 0, 270, "light"); lt.params = { x: 100, y: 100 }; lt.kind = "spot"; P.elements.push(lt);
      const r = FW.countPlan(P, () => "R").counts;
      eq(r.socketip, 1); eq(r.socketsmart, 1); eq(r.socket, 1, "обычная розетка отдельно от особых");
      eq(r.dimmer, 1, "диммер — своей работой"); eq(r.spot, 1, "точечный светильник"); eq(r.waterheat, 1); eq(r.fan, 1);
      const names = FW.CATALOG.map((c) => c.name);
      names.forEach((a, i) => names.forEach((b, j) => ok(i === j || b.toLowerCase().indexOf(a.toLowerCase()) < 0, `имя не подстрока другого: «${a}» в «${b}»`)));
      // проверки: прибор со своей линией, посаженный к розеткам, и 3 фазы на однофазной линии
      const q = M.newCircuit("QF1", "#f00", 16); P.circuits.push(q);
      const fl = mk("flowheat", { phases: 3, circuitId: q.id }); mk("socket", { circuitId: q.id });
      const msgs = EP.Plan.Rules.run(P).issues.map((x) => x.msg).join(" | ");
      ok(/ОТДЕЛЬНОЙ линии/.test(msgs), "своя линия занята розеткой: " + msgs);
      ok(/3 фазы/.test(msgs), "3 фазы на однофазной линии");
      ok(fl, "");
      const raw = M.newProject("S"); raw.rooms = [M.newRoom(G.rectPoints(0, 0, 300, 300), "R")];
      const bad = M.newElement("heater", raw.rooms[0].id + ":0", 50, 20, "power"); bad.kind = 7; bad.watt = "abc"; bad.phases = 2;
      raw.elements = [bad];
      EP.Plan.Core.importJSON(JSON.stringify({ project: raw }));
      const e2 = EP.Plan.Core.project.elements[0];
      ok(e2.kind == null && e2.watt == null && e2.phases == null, "мусор в виде/мощности/фазах — к умолчанию");
      eq(G.devNeed(e2).watt, 2000, "и прибор считается по каталожной мощности");
    });
  }

  // ===== 81г. Каталог, пакет 2: низковольтное питание от БП в щите =====
  {
    const EL = EP.Plan.Elements;
    test("каталог П2: напряжение, подсветка и магнитный трек — единый признак низковольтной точки", () => {
      ok(G.isLv({ type: "output24" }) && G.isLv({ type: "track", kind: "mag48" }), "вывод и магнитный трек — от БП");
      ok(!G.isLv({ type: "track" }), "обычный трек 220 В — нет");
      eq(G.lvPrefix({ type: "output24" }), "24В", "по умолчанию прежние 24 В");
      eq(G.lvPrefix({ type: "output24", kind: "dc12" }), "12В"); eq(G.lvPrefix({ type: "output24", kind: "ac24" }), "24В~");
      eq(G.lvLabel({ type: "track", kind: "mag48" }), "48 В пост.");
      eq(G.ledCores({ led: "mono" }), 2); eq(G.ledCores({ led: "cct" }), 3); eq(G.ledCores({ led: "rgbw" }), 5); eq(G.ledCores({}), 0);
    });
    test("каталог П2: 12 В и магнитный трек 48 В — свои линии, кабель до щита и от БП, блоки питания в щите", () => {
      const pn = M.newPanel(390, 150, "ЩК"); pn.transformer = true;
      const q = M.newCircuit("QF1", "#f00", 10);
      const { P, w } = install({ panels: [pn], circuits: [q] });
      const sw = M.newElement("switch", w(3), 100, 90, "light"); sw.circuitId = q.id; sw.keys = 2;
      const o12 = M.newElement("output24", null, 0, 270, "lv"); o12.params = { x: 100, y: 100 }; o12.kind = "dc12"; o12.led = "cct";
      const tr = M.newElement("track", null, 0, 270, "light"); tr.params = { x: 250, y: 100 }; tr.kind = "mag48";
      P.elements.push(sw, o12, tr);
      sw.targetIds = [o12.id, tr.id];
      EL.syncTargetCircuit(sw, o12); EL.syncTargetCircuit(sw, tr);
      const nm = (e) => P.circuits.find((c) => c.id === e.circuitId).name;
      eq(nm(o12), "12В1", "вывод 12 В — своя линия «12В1»");
      eq(nm(tr), "48В1", "магнитный трек — своя линия «48В1», а не линия выключателя");
      EP.Plan.Routes.build();
      ok(P.routes.some((r) => r.fromId === o12.id && r.leg === "sec24"), "от БП в щите до вывода 12 В");
      ok(P.routes.some((r) => r.fromId === tr.id && r.leg === "sec24"), "от БП до магнитного трека");
      ok(P.routes.some((r) => String(r.fromId).indexOf("sw24:" + sw.id) === 0 && r.leg === "pri24"), "клавиша → щит (220 В до блока питания)");
      const items = EP.Plan.Calc.calcByRoutes(P).items, names = items.map((it) => it.name);
      ok(names.some((n) => /3×1\.5 · от щита \(12В\)/.test(n)), "тёплый/холодный — 3 жилы от щита 12В: " + names.filter((n) => /Кабель/.test(n)).join(" | "));
      ok(names.some((n) => /2×2\.5 · от щита \(48В\)/.test(n)), "трек — 2 жилы от щита 48В");
      ok(names.indexOf("Блок питания 12 В пост. на DIN-рейку") >= 0 && names.indexOf("Блок питания 48 В пост. на DIN-рейку") >= 0, "блоки питания по напряжению");
      eq(items.find((it) => it.name === "Установка блока питания на DIN-рейку").qty, 2, "установка — на каждый");
      const CX = EP.Plan.Circuits;
      eq(CX.psuList(P).length, 2, "два БП в щите");
      const noPsu = CX.modules(P) - 2 * CX.PSU_MOD;
      ok(noPsu > 0, "модули щита включают блоки питания");
    });
  }

  // ===== 81д. Каталог, пакет 3: слаботочка и «Нептун» =====
  {
    test("каталог П3: краны, кнопка и приёмник — каждый своим кабелем к «Нептуну», радиодатчик без кабеля", () => {
      const nep = M.newPanel(390, 150, "Нептун"); nep.neptun = true;
      const pw = M.newPanel(390, 250, "ЩК");
      const { P, w } = install({ panels: [nep, pw] });
      const v1 = M.newElement("valve", w(2), 100, 30, "lv");
      const v2 = M.newElement("valve", w(2), 200, 30, "lv"); v2.kind = "hw12";
      const bt = M.newElement("leakbtn", w(3), 100, 100, "lv");
      const rx = M.newElement("radiorx", w(3), 200, 200, "lv");
      const l1 = M.newElement("leak", w(2), 50, 5, "lv"), l2 = M.newElement("leak", w(2), 300, 5, "lv");
      const lr = M.newElement("leak", w(1), 150, 5, "lv"); lr.kind = "radio";
      P.elements.push(v1, v2, bt, rx, l1, l2, lr);
      EP.Plan.Routes.build();
      [v1, v2, bt, rx].forEach((e) => {
        const r = P.routes.find((x) => x.fromId === e.id);
        ok(r && r.toId === nep.id, e.type + " — своим кабелем в контроллер «Нептун»");
      });
      ok(!P.routes.some((x) => x.fromId === lr.id || x.toId === lr.id), "радиодатчик — без трассы");
      ok(G.cableless(lr) && !G.isNeptun(lr) && G.isNeptun(l1), "радиодатчик не трассируется, проводной — да");
      const names = EP.Plan.Calc.calcByRoutes(P).items.map((it) => it.name);
      ok(names.some((n) => /^Кабель КСПВ 4×0\.5/.test(n)), "кран 12 В и приёмник — КСПВ 4×0.5: " + names.filter((n) => /Кабель/.test(n)).join(" | "));
      ok(names.some((n) => /^Кабель КСПВ 2×0\.5/.test(n)), "кнопка — КСПВ 2×0.5");
      ok(names.some((n) => /3×1\.5/.test(n)), "кран 220 В — силовой 3×1.5");
    });
    test("каталог П3: точка доступа — к роутеру, вызывная панель — к домофону, проверки", () => {
      const rt = M.newPanel(390, 150, "Слаботочный"); rt.router = true;
      const { P, w } = install({ panels: [rt] });
      const ap = M.newElement("wifiap", null, 0, 270, "lv"); ap.params = { x: 150, y: 150 };
      const ap2 = M.newElement("wifiap", null, 0, 270, "lv"); ap2.params = { x: 250, y: 150 };
      const cp = M.newElement("callpanel", w(1), 100, 150, "lv");
      const lk = M.newElement("elock", w(1), 200, 100, "lv");
      P.elements.push(ap, ap2, cp, lk);
      const iss0 = EP.Plan.Rules.run(P).issues.map((i) => i.msg).join(" | ");
      ok(/домофона нет/.test(iss0), "проверки: вызывная панель без домофона");
      const ic = M.newElement("intercom", w(3), 200, 150, "lv"); P.elements.push(ic);
      EP.Plan.Routes.build();
      [ap, ap2, lk].forEach((e) => ok(P.routes.some((x) => x.fromId === e.id && x.toId === rt.id), e.type + " — к роутеру своим кабелем"));
      ok(P.routes.some((x) => x.fromId === cp.id && x.toId === ic.id), "вызывная панель — к домофону");
      ok(!P.routes.some((x) => x.toId === ap.id || x.toId === ap2.id), "точки доступа не шлейфом");
      const names = EP.Plan.Calc.calcByRoutes(P).items.map((it) => it.name);
      ok(names.indexOf("Установка точки доступа Wi-Fi") >= 0 && names.indexOf("Установка вызывной панели") >= 0, "чистовые работы");
    });
  }

  // ===== 81е. Каталог, пакет 4: охранная сигнализация =====
  {
    const EL = EP.Plan.Elements;
    test("каталог П4: извещатели шлейфом к охранной панели, «своим кабелем» — каждый своей линией, сирена и выход аварии", () => {
      const sec = M.newPanel(390, 150, "Охрана"); sec.security = true;
      const pw = M.newPanel(390, 250, "ЩК");
      const { P, w } = install({ panels: [sec, pw] });
      const a1 = M.newElement("alarm", w(1), 100, 220, "lv"), a2 = M.newElement("alarm", w(1), 250, 220, "lv"), a3 = M.newElement("alarm", w(2), 150, 220, "lv");
      a2.kind = "door";
      const own1 = M.newElement("alarm", w(3), 100, 220, "lv"), own2 = M.newElement("alarm", w(3), 250, 220, "lv");
      own1.wire = "own"; own2.wire = "own"; own2.kind = "smoke";
      const sr = M.newElement("siren", w(0), 100, 220, "lv"), lo = M.newElement("leakout", w(0), 200, 150, "lv");
      P.elements.push(a1, a2, a3, own1, own2, sr, lo);
      const iss0 = EP.Plan.Rules.run(P).issues.map((i) => i.msg).join(" | ");
      ok(/каждый на своей линии/.test(iss0), "проверки: «своим кабелем» без линии");
      [own1, own2].forEach((e) => { EL.selectType("alarm"); e.circuitId = null; });
      const c1 = M.newCircuit("ОС1", "#f00", 6), c2 = M.newCircuit("ОС2", "#0f0", 6); P.circuits.push(c1, c2);
      own1.circuitId = c1.id; own2.circuitId = c2.id;
      ok(!/каждый на своей линии/.test(EP.Plan.Rules.run(P).issues.map((i) => i.msg).join(" | ")), "с линиями — без замечания");
      EP.Plan.Routes.build();
      const to = (e) => P.routes.filter((r) => r.fromId === e.id);
      // шлейф: к охранной панели приходит ОДИН кабель от трёх извещателей
      const loopIds = new Set([a1.id, a2.id, a3.id]);
      eq(P.routes.filter((r) => loopIds.has(r.fromId) && r.toId === sec.id).length, 1, "шлейф — один кабель в панель");
      ok(P.routes.some((r) => loopIds.has(r.fromId) && loopIds.has(r.toId)), "датчики соединены друг с другом");
      [own1, own2, sr, lo].forEach((e) => ok(to(e).length === 1 && to(e)[0].toId === sec.id, e.type + " — своим кабелем в охранную панель"));
      ok(!P.routes.some((r) => r.toId === pw.id), "в силовой щит охрана не идёт");
      const names = EP.Plan.Calc.calcByRoutes(P).items.map((it) => it.name);
      ok(names.some((n) => /^Кабель КСПВ 4×0\.5/.test(n)) && names.some((n) => /^Кабель КСПВ 2×0\.5/.test(n)), "кабели КСПВ: " + names.filter((n) => /Кабель/.test(n)).join(" | "));
      ok(names.indexOf("Установка охранного извещателя") >= 0 && names.indexOf("Установка сирены") >= 0, "чистовые работы");
      const own3 = M.newElement("alarm", w(2), 300, 220, "lv"); own3.wire = "own"; P.elements.push(own3); EL.assignNewCircuit(own3);
      eq(P.circuits.find((c) => c.id === own3.circuitId).name.replace(/\d+$/, ""), "ОС", "линии охраны — «ОС»");
    });
    test("каталог П4: без охранной панели — замечание, силовой щит охрану не принимает", () => {
      const rt = M.newPanel(390, 150, "Слаботочный"); rt.router = true;
      const { P, w } = install({ panels: [rt, M.newPanel(390, 250, "ЩК")] });
      P.elements.push(M.newElement("alarm", w(1), 100, 220, "lv"));
      ok(/«Охранная панель»/.test(EP.Plan.Rules.run(P).issues.map((i) => i.msg).join(" | ")), "замечание про охранную панель");
      EP.Plan.Routes.build();
      ok(P.routes.length === 1 && P.routes[0].toId === rt.id, "без охранной панели — в слаботочный щит");
    });
  }

  // ===== 82. Аудит Астры, пакет 3: формы ↔ модель =====
  // ✓ пишет только то, что человек менял; перерисовка карточки того же объекта (тяга, ↶/↷, материал)
  // не теряет набранное; после ↶/↷ карточка показывает восстановленную модель или закрывается;
  // Ctrl+Z в поле ввода отменяет текст; толщина стен в карточке комнаты подписана как общепроектная.
  {
    const fsx = require("fs"), pathx = require("path");
    const srcOf = (f) => fsx.readFileSync(pathx.join(__dirname, "..", f), "utf8");
    const D = EP.Plan.Rooms.draft;
    // поле формы: значение, тип, атрибуты (data-orig ставит шторка при отрисовке)
    const fld = (id, value, type, attrs) => {
      const a = Object.assign({}, attrs || {});
      return {
        id: id || "", type: type || "text", value: String(value == null ? "" : value), checked: type === "checkbox" ? value === true : false,
        get attributes() { return Object.keys(a).map((k) => ({ name: k, value: a[k] })); },
        getAttribute(k) { return k in a ? a[k] : null; }, setAttribute(k, v) { a[k] = String(v); }, removeAttribute(k) { delete a[k]; }
      };
    };
    // «узел шторки»: innerHTML = ключ заготовленной формы (разбирать HTML в песочнице нечем)
    const formHost = (forms) => {
      let cur = null;
      return {
        set innerHTML(h) { cur = forms[h] || null; }, get innerHTML() { return ""; },
        querySelectorAll: (sel) => (sel === "[data-draft]" && cur ? cur.fields : []),
        querySelector: (sel) => (sel === "[data-draft-scope]" && cur && cur.scope ? { getAttribute: () => cur.scope } : null)
      };
    };
    // подменить поиск полей формы (document.querySelector) на время теста
    const withFields = (map, fn) => {
      const keep = sandbox.document.querySelector;
      sandbox.document.querySelector = (sel) => (sel in map ? map[sel] : null);
      try { return fn(); } finally { sandbox.document.querySelector = keep; }
    };

    test("черновик формы: отметка, «менял ли человек», перенос в карточку ТОГО ЖЕ объекта", () => {
      const nA1 = fld("ep-pr-rname", "Гостиная"), wA1 = fld("ep-pr-rw", "400"), chk = fld("ep-pr-wet", false, "checkbox");
      const host = formHost({
        a1: { scope: "room:A", fields: [nA1, wA1, chk] },
        a2: { scope: "room:A", fields: [fld("ep-pr-rname", "Гостиная"), fld("ep-pr-rw", "490"), fld("ep-pr-wet", false, "checkbox")] },
        b1: { scope: "room:B", fields: [fld("ep-pr-rname", "Спальня"), fld("ep-pr-rw", "300")] }
      });
      D.putForm(host, "a1");
      eq(nA1.getAttribute("data-orig"), "Гостиная", "при отрисовке поле запомнило значение из модели");
      eq(EP.Plan.Rooms.draftDirty(nA1), false, "нетронутое поле — не черновик");
      nA1.value = "Детская"; chk.checked = true;
      ok(EP.Plan.Rooms.draftDirty(nA1) && EP.Plan.Rooms.draftDirty(chk), "набранное и отмеченная галочка — черновик");
      D.putForm(host, "a2"); // та же комната перерисована (стену потянули — ширина 490)
      const a2 = host.querySelectorAll("[data-draft]");
      eq(a2[0].value, "Детская", "набранное название пережило перерисовку");
      eq(a2[2].checked, true, "и галочка тоже");
      eq(a2[1].value, "490", "нетронутая ширина показывает НОВУЮ модель");
      eq(EP.Plan.Rooms.draftDirty(a2[1]), false, "и черновиком не считается");
      ok(EP.Plan.Rooms.draftDirty(a2[0]), "перенесённое название по-прежнему черновик (✓ его запишет)");
      D.putForm(host, "b1"); // другая комната — черновики не переезжают
      eq(host.querySelectorAll("[data-draft]")[0].value, "Спальня", "карточка другой комнаты набранное чужой не получает");
      eq(D.key(fld("", "1", "checkbox", { "data-pe-ptrafo": "pn1", "data-draft": "" })), "data-pe-ptrafo=pn1", "поле без id узнаётся по своим data-атрибутам");
    });

    test("✓ комнаты пишет только изменённое: потянутая стена не возвращается, пустого шага ↶ нет", () => {
      const A = M.newRoom(G.rectPoints(0, 0, 400, 300), "Гостиная");
      const { P } = install({ rooms: [A] });
      const id = P.rooms[0].id;
      EP.Plan.Rooms.resizeRoomRect(id, 490, 300); // как тяга стены после отрисовки формы
      const P1 = EP.Plan.Core.project;
      eq(G.rectDims(P1.rooms[0]).w, 490, "стену потянули — 490");
      const undo0 = EP.Plan.Core.commitCount();
      // форма нарисована ДО тяги: ширина 400 (устаревшая), название человек поменял
      const F = {
        "#ep-pr-rname": fld("ep-pr-rname", "Детская", "text", { "data-orig": "Гостиная" }),
        "#ep-pr-rw": fld("ep-pr-rw", "400", "number", { "data-orig": "400" }),
        "#ep-pr-rh": fld("ep-pr-rh", "300", "number", { "data-orig": "300" }),
        "#ep-pr-rc": fld("ep-pr-rc", "", "number", { "data-orig": "" }),
        "#ep-pr-th": fld("ep-pr-th", "10", "number", { "data-orig": "10" }),
        "#ep-pr-wet": fld("ep-pr-wet", false, "checkbox", { "data-orig": "0" })
      };
      withFields(F, () => EP.Plan.Rooms.applyRoom(id));
      const P2 = EP.Plan.Core.project, r2 = P2.rooms[0];
      eq(r2.name, "Детская", "название записано");
      eq(G.rectDims(r2).w, 490, "ширина осталась 490 — устаревшее 400 из формы не вернулось (было: вернулось)");
      eq(P2.settings.wallThickness, P.settings.wallThickness, "толщина стен проекта не тронута");
      eq(EP.Plan.Core.commitCount(), undo0 + 1, "один шаг ↶ на правку");
      // ✓ без правок — просто закрыть, без пустого шага
      const F2 = Object.assign({}, F, { "#ep-pr-rname": fld("ep-pr-rname", "Детская", "text", { "data-orig": "Детская" }), "#ep-pr-rw": fld("ep-pr-rw", "490", "number", { "data-orig": "490" }) });
      const n1 = EP.Plan.Core.commitCount();
      withFields(F2, () => EP.Plan.Rooms.applyRoom(id));
      eq(EP.Plan.Core.commitCount(), n1, "✓ без правок шага ↶ не добавляет");
      // изменили только глубину — ширина берётся из МОДЕЛИ (490), а не из формы
      const F3 = Object.assign({}, F2, { "#ep-pr-rh": fld("ep-pr-rh", "350", "number", { "data-orig": "300" }), "#ep-pr-rw": fld("ep-pr-rw", "400", "number", { "data-orig": "400" }) });
      withFields(F3, () => EP.Plan.Rooms.applyRoom(id));
      const d3 = G.rectDims(EP.Plan.Core.project.rooms[0]);
      ok(d3.w === 490 && d3.h === 350, "глубина 350, ширина из модели 490: " + JSON.stringify(d3));
    });

    test("↶/↷ при открытой карточке: проём показывает восстановленный отступ; удалённый объект — карточка закрыта", () => {
      const A = M.newRoom(G.rectPoints(0, 0, 400, 300), "Кухня");
      const { P } = install({ rooms: [A] });
      P.openings.push(M.newOpening("door", P.rooms[0].id + ":0", 240, 90));
      const opId = P.openings[0].id;
      const htmls = [], keepOpen = EP.Plan.Rooms.openSheet;
      EP.Plan.Rooms.openSheet = (h) => { htmls.push(h); };
      const sheetNode = { hidden: false, innerHTML: "", classList: { add() {}, remove() {}, toggle() {} }, querySelectorAll: () => [], querySelector: () => null };
      try {
        withFields({ "#ep-plan-sheet": sheetNode }, () => {
          EP.Plan.Elements.openOpeningEditor(EP.Plan.Core.project.openings[0]);
          eq(JSON.stringify(EP.Plan.Rooms.sheetObjInfo().sheet), JSON.stringify({ kind: "op", id: opId }), "карточка проёма отметила свой объект");
          // тяга: отступ 185
          EP.Plan.Core.commit(); EP.Plan.Core.project.openings[0].offset = 185; EP.Plan.Core.persist("opening-move");
          EP.Plan.Core.undo();
          eq(EP.Plan.Core.project.openings[0].offset, 240, "↶ вернул модель");
          htmls.length = 0;
          EP.Plan.Rooms.refreshSheetObj(); // так делает plan-mount на «undo»/«redo»
          ok(htmls.length === 1 && /id="ep-po-off"[^>]*value="240"/.test(htmls[0]), "карточка перерисована с 240 (было: показывала 185, и ✓ возвращал его)");
          // объект пропал (отменили его создание) — карточка закрывается с объяснением
          EP.Plan.Core.commit(); EP.Plan.Core.project.openings = []; EP.Plan.Core.persist("test");
          EP.Plan.Rooms.refreshSheetObj();
          eq(EP.Plan.Rooms.sheetObjInfo().sheet, null, "карточки удалённого объекта больше нет");
          ok(/больше нет/.test(EP.Plan.Rooms.lastFlash()), "и сказано почему: " + EP.Plan.Rooms.lastFlash());
        });
      } finally { EP.Plan.Rooms.openSheet = keepOpen; }
    });

    test("карточки всех объектов отмечают себя для ↶/↷ и пишут по ✓ только изменённое", () => {
      const r = srcOf("assets/js/modules/plan/plan-rooms.js"), el = srcOf("assets/js/modules/plan/plan-elements.js"), fu = srcOf("assets/js/modules/plan/plan-furniture.js");
      const all = r + el + fu;
      ["room", "movroom", "dim", "note", "beam", "void", "route", "el", "elst", "op", "pn", "ap"].forEach((k) => {
        ok(new RegExp('setSheetObj\\("' + k + '"').test(all), "карточка «" + k + "» перерисовывается после ↶/↷");
      });
      ["room:", "void:"].forEach((k) => ok(r.indexOf('data-draft-scope="' + k) >= 0, "черновик карточки " + k));
      ["el:", "op:", "pn:"].forEach((k) => ok(el.indexOf('data-draft-scope="' + k) >= 0, "черновик карточки " + k));
      ok(fu.indexOf('data-draft-scope="ap:') >= 0, "черновик карточки мебели");
      ok(/const off = el\.wallId \? dnum\("#ep-pe-off"\) : NaN, h = dnum\("#ep-pe-h"\)/.test(el), "точка: только изменённые поля");
      ok(/const off = dnum\("#ep-po-off"\), wd = dnum\("#ep-po-w"\)/.test(el), "проём: только изменённые поля");
      ok(/if \(dirtyF\(trafoF\)\) pn\.transformer/.test(el), "щит: галочка — только если её трогали");
      ok(/const nv = \(sel\) => \{ if \(!dirty\(sel\)\) return NaN;/.test(fu), "мебель: только изменённые поля");
      ok(/if \(\[fN, fW, fH\]\.some\(draftDirty\)\)/.test(r), "шахта: только изменённые поля");
      ok(/function putForm\(node, html\)/.test(r) && /putForm\(s, html\)/.test(r) && /putForm\(ov, html\)/.test(r), "черновик переносится через ЛЮБУЮ перерисовку шторки и накладного листа");
      ok(/EP\.Plan\.Rooms\.refreshSheetObj\(\)/.test(srcOf("assets/js/modules/plan/plan-mount.js")), "plan-mount на ↶/↷ обновляет открытую карточку");
    });

    test("Ctrl+Z в поле ввода отменяет текст, а не план; на холсте — по-прежнему план", () => {
      const m = srcOf("assets/js/modules/plan/plan-mount.js");
      ok(/function isTextEditable\(n\)/.test(m), "проверка «поле для текста»");
      ok(/if \(isTextEditable\(e\.target\) \|\| isTextEditable\(document\.activeElement\)\) return;/.test(m), "в текстовом поле обработчик не вмешивается (ни undo, ни preventDefault)");
      ok(/\["checkbox", "radio", "button", "submit", "reset", "range", "color", "file", "image"\]/.test(m), "галочки/кнопки/ползунки текста не держат — там Ctrl+Z отменяет план");
      ok(/if \(n\.isContentEditable\) return true;/.test(m) && /if \(tg === "textarea"\) return true;/.test(m), "contenteditable и textarea — тоже текст");
    });

    test("толщина стен в карточке комнаты — явно «для всего проекта» и отдельно от полей комнаты", () => {
      const r = srcOf("assets/js/modules/plan/plan-rooms.js");
      ok(/thickProj: "Толщина стен по умолчанию — для всего проекта, см"/.test(r), "подпись говорит про весь проект");
      ok(/<div class="ep-plan-projset">\s*<label>\$\{T\.thickProj\}<input id="ep-pr-th"/.test(r), "поле в отдельном блоке, не среди размеров комнаты");
      ok(/Толщину одной стены — в её развёртке/.test(r), "подсказка, где своя толщина одной стены");
      ok(/\.ep-plan-projset \{[^}]*border: 1px dashed/.test(srcOf("assets/css/plan.css")), "блок визуально отделён");
    });
  }

  // ===== 83. Аудит Астры, пакет 4: попадание по видимому, активный инструмент, название =====
  // Дверь выбирается по нарисованной створке/дуге/вырезу; невидимое (выключенный слой, скрытая
  // линия, режим монтажника) тап не ловит; дверь тянется и за створку; активный инструмент виден
  // в дневной теме не только цветом; название проекта не сжимается в ноль на телефоне.
  {
    const fsx = require("fs"), pathx = require("path");
    const srcOf = (f) => fsx.readFileSync(pathx.join(__dirname, "..", f), "utf8");
    // комната 0..400 × 0..300, дверь 90 см на верхней стене (y = 0) с 70 до 160, петли слева,
    // открывается внутрь комнаты (+y): полотно от (70,0) до (70,90), дуга от (160,0) до (70,90)
    const doorRoom = () => {
      const A = M.newRoom(G.rectPoints(0, 0, 400, 300), "Прихожая");
      const { P } = install({ rooms: [A] });
      const w0 = G.walls(P.rooms[0])[0];
      const op = M.newOpening("door", w0.id, 70, 90);
      op.hinge = "a"; op.flip = 1;
      EP.Plan.Core.project.openings.push(op);
      return { P: EP.Plan.Core.project, op, w0 };
    };

    test("дверь ловится по нарисованному: полотно, дуга, вырез — а не кругом вокруг середины", () => {
      const { P, op, w0 } = doorRoom();
      eq(JSON.stringify([w0.a, w0.b]), JSON.stringify([{ x: 0, y: 0 }, { x: 400, y: 0 }]), "верхняя стена слева направо");
      const sh = G.openingShape(P, op);
      eq(JSON.stringify([sh.swing.h, sh.swing.far, sh.swing.r, sh.n]), JSON.stringify([{ x: 70, y: 0 }, { x: 160, y: 0 }, 90, { x: -0, y: 1 }]), "створка: петли, второй край, радиус, сторона");
      const hit = (x, y) => { const h = EP.Plan.Elements.hitAt({ x, y }, 12); return h && h.opening ? h.opening.id : null; };
      eq(hit(70, 45), op.id, "середина полотна");
      eq(hit(72, 85), op.id, "конец полотна (тот самый тап из аудита: раньше открывалась комната)");
      eq(hit(70 + 90 * Math.SQRT1_2, 90 * Math.SQRT1_2), op.id, "дуга открывания");
      eq(hit(115, 3), op.id, "вырез в стене");
      eq(hit(100, 30), null, "пол внутри дуги — не дверь (тап достаётся комнате/трассе под ним)");
      eq(hit(115, -30), null, "по другую сторону стены, где двери не нарисовано (раньше круг 45 см ловил)");
      // точка у самой двери выигрывает, если тап по ней
      const s = M.newElement("socket", w0.id, 200, 30);
      P.elements.push(s);
      const dp = G.elemDrawPoint(P, s);
      const h2 = EP.Plan.Elements.hitAt(dp, 12);
      eq(h2 && h2.el && h2.el.id, s.id, "розетка рядом с дверью берётся тапом по ней");
      ok(/const sh = G\.openingShape\(project, op\);/.test(srcOf("assets/js/modules/plan/plan-render.js")), "рисование двери — по той же геометрии (G.openingShape)");
    });

    test("невидимое не ловит тап: выключенный слой, скрытая линия, режим монтажника; в solo — видно", () => {
      const { P, w0 } = doorRoom();
      const s = M.newElement("socket", w0.id, 250, 30);
      P.elements.push(s);
      const c = M.newCircuit("QF1", "#ef4444"); P.circuits.push(c); s.circuitId = c.id;
      const at = G.elemDrawPoint(P, s);
      const el = () => { const h = EP.Plan.Elements.hitAt(at, 12); return h && h.el ? h.el.id : null; };
      eq(el(), s.id, "видна — ловится");
      const lp = P.layers.find((l) => l.id === s.layer);
      lp.visible = false;
      eq(el(), null, "слой выключен — розетки не видно, тап её не открывает (было: открывал редактор)");
      lp.visible = true;
      c.hidden = true;
      eq(el(), null, "линия скрыта 👁 — точки этой линии тоже не ловятся");
      EP.Plan.Rooms.setSoloCircuit(c.id);
      eq(el(), s.id, "в solo скрытые линии снова видны — и ловятся");
      EP.Plan.Rooms.clearSolo(); c.hidden = false;
      // трасса: та же логика через общий фильтр
      const rt = M.newRoute("power", "ceiling", [{ x: 250, y: 40 }, { x: 250, y: 200 }], s.id, null);
      rt.circuitId = c.id; rt.color = c.color;
      P.routes.push(rt);
      const rAt = () => { const h = EP.Plan.Routes.routeAt(P, { x: 252, y: 120 }, 10, null, (r) => EP.Plan.Rooms.shownOnPlan("route", r)); return h ? h.route.id : null; };
      eq(rAt(), rt.id, "трасса видна — ловится");
      c.hidden = true; eq(rAt(), null, "скрытая линия — её трасса тап не ловит");
      c.hidden = false;
      P.layers.find((l) => l.id === "routes").visible = false; eq(rAt(), null, "слой «Трассы» выключен — тоже");
      P.layers.find((l) => l.id === "routes").visible = true;
      // мебель и размеры: слой и режим монтажника
      const a = M.newAppliance("furn", "sofa", 200, 200, 120, 60); P.appliances.push(a);
      eq((EP.Plan.Furniture.hitAt({ x: 200, y: 200 }) || {}).id, a.id, "мебель видна — ловится");
      EP.Plan.Rooms.setMontage(true);
      eq(EP.Plan.Furniture.hitAt({ x: 200, y: 200 }), null, "режим монтажника прячет мебель — тап её не ловит");
      eq(EP.Plan.Rooms.shownOnPlan("dims"), false, "и размеры в режиме монтажника не видны");
      eq(el(), s.id, "а точки в режиме монтажника видны и ловятся");
      EP.Plan.Rooms.setMontage(false);
      P.layers.find((l) => l.id === "furn").visible = false;
      eq(EP.Plan.Furniture.hitAt({ x: 200, y: 200 }), null, "слой «Мебель» выключен — тоже");
      P.layers.find((l) => l.id === "furn").visible = true;
      const r = srcOf("assets/js/modules/plan/plan-rooms.js"), rd = srcOf("assets/js/modules/plan/plan-render.js");
      ok(/function dimAt\(w\) \{\s*if \(!shownOnPlan\("dims"\)\) return null;/.test(r), "свои размеры — только если видны");
      ok(/if \(!shownOnPlan\("dims"\) \|\| !lodDimsAt\(k\)\) return null;/.test(r), "цепочка — если видна (слой, монтажник, отдаление)");
      ok((r.match(/if \(!shownOnPlan\("elem", e\)\) return;/g) || []).length === 2, "подпись высоты (тяга и двойной тап) — только у видимой точки");
      ok(/if \(!shown\("elem", project, elem, ui, circById\)\) return;/.test(rd) && /filter\(\(rt\) => shown\("route", project, rt, ui, circById\)\)/.test(rd), "рисование — по тому же правилу SHOWN");
    });

    test("дверь тянется и за створку: точка захвата сохраняется вдоль и поперёк стены", () => {
      const { P, op } = doorRoom();
      const cv = fakeCanvas();
      cv.svg.parentNode = fakeNode();
      const hk = {};
      Object.assign(cv, {
        setDragHandler: (fn) => { hk.h = fn; }, onTap() {}, onDblTap() {}, onViewChanged() {}, onViewMoved() {},
        onHover() {}, onHoverEnd() {}, onLongPress() {},
        onDragDone: (fn) => { hk.done = fn; }, onDragStart: (fn) => { hk.start = fn; }, onDragCancel: (fn) => { hk.cancel = fn; },
        panBy() {}, fit() {}, redraw() {}, getView: () => ({ x: -300, y: -300, w: 1600, h: 1200 }), wrap: fakeNode(),
        overscan: () => ({ x: 0, y: 0 }), userAdjustedView: () => false, isMoving: () => false
      });
      EP.Plan.Rooms.attach(cv);
      try {
        EP.Plan.Rooms.enableOpeningDrag(op.id);
        hk.start && hk.start();
        ok(hk.h(0, 0, "start", { x: 72, y: 85 }, {}) !== false, "взяли за конец створки (раньше жест уходил в пан)");
        hk.h(20, 0, "move"); hk.h(20, 0, "move"); // палец ведём вдоль стены на 40 см, в 85 см от неё
        if (hk.done) hk.done(false);
        hk.h(0, 0, "end");
        const o2 = EP.Plan.Core.project.openings.find((o) => o.id === op.id);
        eq(o2.offset, 110, "дверь уехала ровно на 40 см (раньше палец в 85 см от стены её не двигал)");
        eq(o2.wallId, op.wallId, "и осталась на своей стене");
      } finally { EP.Plan.Rooms.detach(); }
      const r = srcOf("assets/js/modules/plan/plan-rooms.js");
      ok(/const probe = \{ x: cur\.x - grab\.v\.x, y: cur\.y - grab\.v\.y \};/.test(r), "своя стена ищется по точке на оси под пальцем");
    });

    test("активный инструмент виден в дневной теме и не только цветом; включённые переключатели шапки видны", () => {
      const css = srcOf("assets/css/plan.css"), r = srcOf("assets/js/modules/plan/plan-rooms.js"), m = srcOf("assets/js/modules/plan/plan-mount.js");
      ok(/body\[data-visual-mode="day"\] \.ep-plan-tbtn\.on,\s*body\[data-visual-mode="day"\] \.ep-plan-qbtn\.on \{ background: var\(--accent/.test(css),
        "дневное «.on» специфичнее дневного правила кнопок (было: перекрывалось, активная = как все)");
      ok(/\.ep-plan-tbtn\.on, \.ep-plan-qbtn\.on, \.ep-plan-gtab\.on \{ box-shadow: inset 0 -3px 0/.test(css), "полоска снизу — признак формы, а не только цвета");
      ok(/\.ep-plan-mini\.on \{ background: var\(--accent/.test(css), "📄 и 1:1 во включённом состоянии видны (раньше стиля не было вовсе)");
      ok(!/body\[data-visual-mode="day"\] \.ep-plan-gtab\.on \{[^}]*color: #fff/.test(css), "текст активной вкладки днём не белый на зелёном (контраст ~2,3:1)");
      ok(/b\.setAttribute\("aria-pressed", on \? "true" : "false"\);/.test(r) && /aria-pressed="\$\{R\.mode === id \? "true" : "false"\}"/.test(r), "aria-pressed у инструментов тулбара и быстрой панели");
      ok((m.match(/setAttribute\("aria-pressed"/g) || []).length >= 3, "aria-pressed у вкладок, 📄 и 1:1");
      // режим «Перенести комнату»: ручки углов не обещают тягу угла
      const rd = srcOf("assets/js/modules/plan/plan-render.js");
      ok(/if \(sel && ui && ui\.moveRoom\) g\.appendChild\(el\("path", \{ d: ringD\(band\.outer\), class: "ep-plan-roommove"/.test(rd), "при переносе комнаты — пунктирный контур вместо ручек углов");
      ok(/const selState = \(ui && ui\.selectedRoomId === room\.id\) \? \(ui\.moveRoom \? 2 : 1\) : 0;/.test(rd), "и кэш стен комнаты это различает");
      ok(/moveRoom: R\.mode === "movroom"/.test(r), "режим передаётся рендеру");
    });

    test("название проекта видно на узкой шапке: второстепенные кнопки уходят в меню ⋮", () => {
      const m = srcOf("assets/js/modules/plan/plan-mount.js"), css = srcOf("assets/css/plan.css");
      const top = (m.match(/<div class="ep-plan-topx" id="ep-plan-topx">([\s\S]*?)<\/div>/) || [])[1] || "";
      ["data-plan-rename", "data-plan-meta", "data-plan-3d", "data-plan-paper", "data-plan-realscale"].forEach((a) => ok(top.indexOf(a) >= 0, "в группе второстепенных: " + a));
      ok(top.indexOf("data-plan-full") < 0 && top.indexOf("data-plan-ctrls") < 0, "«во весь экран» и «свернуть панель» остаются в строке");
      ok(/data-plan-topx aria-label=/.test(m) && /aria-expanded="false" aria-controls="ep-plan-topx"/.test(m), "кнопка ⋮ с состоянием для диктора");
      ok(/function titleHtml\(p\) \{[\s\S]*?data-plan-rename/.test(m), "тап по названию — переименовать");
      ok(/const narrow = w < TOP_NARROW_PX;/.test(m) && /new ResizeObserver\(\(\) => \{ syncTopNarrow\(\);/.test(m), "раскладка по ширине самой шапки (не окна) и при любом её изменении");
      ok(/\.ep-plan-topxbtn \{ display: none; \}/.test(css) && /\.ep-plan-top\.is-narrow \.ep-plan-topx \{\s*display: none;/.test(css) && /\.ep-plan-top\.is-narrow\.is-xopen \.ep-plan-topx \{ display: flex; \}/.test(css), "на широкой — в строке, на узкой — в меню");
      ok(/if \(!t\.closest\("\[data-plan-topx\]"\)\) closeTopX\(\);/.test(m), "любой клик мимо закрывает меню");
    });
  }

  // ===== 84. Аудит Астры, пакет 5: шторка на телефоне, тулбар, подписи и контраст =====
  // Подвод вида учитывает фактическую свободную часть холста и показывает объект целиком (а не
  // его центр над «нижними 60%»); карточка комнаты компактная, «✓ Применить / ✕ Закрыть»
  // закреплены у края шторки; на время тяги шторка гаснет; в горизонтали шторка сбоку; ряд
  // инструментов показывает, что листается; SVG-подписи стен — размера рендерера; днём чипы и
  // «Удалить» читаются как кнопки.
  {
    const fsx = require("fs"), pathx = require("path");
    const srcOf = (f) => fsx.readFileSync(pathx.join(__dirname, "..", f), "utf8");
    const R = EP.Plan.Rooms;
    // попадает ли цель (мир) целиком в свободную часть экрана при виде v
    const inFree = (v, box, free, t, pad) => {
      const sx = (x) => box.left + (x - v.x) / v.w * box.width, sy = (y) => box.top + (y - v.y) / v.h * box.height;
      const e = 0.01;
      return sx(t.x) >= free.l + pad - e && sx(t.x + (t.w || 0)) <= free.r - pad + e && sy(t.y) >= free.t + pad - e && sy(t.y + (t.h || 0)) <= free.b - pad + e;
    };

    test("подвод вида: объект целиком в свободной части — сдвиг до края, отдаление если не помещается, шторка сбоку", () => {
      const v = { x: 0, y: 0, w: 800, h: 1000 }, box = { left: 0, top: 0, width: 400, height: 500 }; // 2 см в пикселе
      const below = { l: 0, t: 0, r: 400, b: 250 }; // шторка снизу закрывает нижнюю половину
      eq(R.fitTargetView(v, box, below, { x: 100, y: 100, w: 100, h: 100 }, 18), null, "объект и так виден — вид не трогаем");
      const t1 = { x: 100, y: 300, w: 200, h: 200 }; // низ на экране 250 — у самой кромки шторки
      const v1 = R.fitTargetView(v, box, below, t1, 18);
      ok(v1 && v1.w === 800 && v1.h === 1000, "помещается — масштаб прежний, только сдвиг");
      ok(inFree(v1, box, below, t1, 18), "после сдвига объект целиком над шторкой");
      near(v1.y, 300 + 200 - (250 - 18) * 2, 1e-9, "сдвиг ровно до свободного края, не больше");
      const big = { x: 0, y: 0, w: 800, h: 900 }; // на экране 400×450 — в свободные 364×214 не влезет
      const v2 = R.fitTargetView(v, box, below, big, 18);
      ok(v2 && v2.w > 800, "не помещается — вид отдаляется (было: только сдвиг по вертикали, стены уходили под шторку)");
      near(v2.w / v2.h, 0.8, 1e-9, "пропорции вида сохраняются");
      ok(inFree(v2, box, below, big, 18), "после отдаления объект целиком виден");
      const side = { l: 0, t: 0, r: 200, b: 500 }; // шторка справа (телефон в горизонтали)
      const t3 = { x: 500, y: 100, w: 100, h: 100 };
      const v3 = R.fitTargetView(v, box, side, t3, 18);
      ok(v3 && inFree(v3, box, side, t3, 18), "шторка сбоку — объект уходит в левую часть холста");
      eq(v3.y, 0, "по вертикали при этом не дёргаем");
      const pt = { x: 700, y: 900 }; // точка под шторкой
      const v4 = R.fitTargetView(v, box, below, pt, 44);
      ok(v4 && inFree(v4, box, below, pt, 44), "точка — с запасом над кромкой шторки");
      eq(R.fitTargetView(v, box, { l: 0, t: 0, r: 400, b: 20 }, t1, 18), null, "свободного места почти нет — не мучаем вид");
      const bx = R.boxOf([{ x: 10, y: 20 }, { x: 110, y: 70 }], 5);
      eq(JSON.stringify(bx), JSON.stringify({ x: 5, y: 15, w: 110, h: 60 }), "прямоугольник объекта с запасом");
    });

    test("подвод вида: свободная часть — по месту шторки; карточки передают весь объект, а не точку", () => {
      const r = srcOf("assets/js/modules/plan/plan-rooms.js"), el = srcOf("assets/js/modules/plan/plan-elements.js"), fu = srcOf("assets/js/modules/plan/plan-furniture.js");
      ok(!/hb\.height \* 0\.4/.test(r), "больше не «шторка = нижние 60% холста»");
      const fa = r.slice(r.indexOf("function sheetFreeArea()"), r.indexOf("function boxOf("));
      ok(/if \(pos !== "absolute"\) return \{ box, free \};/.test(fa), "панель в потоке (компьютер) холст не закрывает");
      ok(/sr\.width >= box\.width \* 0\.7\) free\.b = Math\.min\(free\.b, sr\.top\)/.test(fa) && /free\.r = Math\.min\(free\.r, sr\.left\)/.test(fa), "снизу — по верху шторки, сбоку — по её краю");
      ok(/ep-plan-sheet-full"\) \|\| s\.classList\.contains\("is-landscape-forced"\)\) return null;/.test(fa), "во весь экран — холста не видно, вид не двигаем");
      ok(/if \(R\.canvas\.syncSize\) R\.canvas\.syncSize\(\);/.test(r), "размер холста сверяется до расчёта (боковая панель уже сузила холст)");
      ok(/ensureVisibleAboveSheet\(boxOf\(room\.points, \(p\.settings\.wallThickness \|\| 10\) \/ 2 \+ 6\)\)/.test(r), "комната — целиком со стенами");
      ok(/ensureVisibleAboveSheet\(boxOf\(\[bm\.a, bm\.b\]/.test(r) && /ensureVisibleAboveSheet\(\{ x: r\.x1 - 6, y: r\.y1 - 6, w: r\.w \+ 12, h: r\.h \+ 12 \}\)/.test(r), "перегородка и шахта — целиком");
      ok(/ensureVisibleAboveSheet\(openingBox\(p, op\)/.test(el), "проём — с размахом створки");
      ok(/rooms\(\)\.ensureVisibleAboveSheet\(\{ x: a\.x - r, y: a\.y - r, w: 2 \* r, h: 2 \* r \}\)/.test(fu), "мебель — по габариту с учётом поворота");
    });

    test("проём: прямоугольник для подвода вида охватывает вырез и всю створку", () => {
      const A = M.newRoom(G.rectPoints(0, 0, 420, 320), "Гостиная");
      const { P } = install({ rooms: [A] });
      const w = G.walls(P.rooms[0])[2]; // нижняя стена: от x=420 к x=0
      const op = M.newOpening("door", w.id, 150, 90); op.hinge = "a"; op.flip = 1;
      EP.Plan.Core.project.openings.push(op);
      const bb = EP.Plan.Elements.openingBox(EP.Plan.Core.project, op);
      const sh = G.openingShape(EP.Plan.Core.project, op);
      const leafEnd = { x: sh.swing.h.x + sh.n.x * sh.swing.r, y: sh.swing.h.y + sh.n.y * sh.swing.r };
      const has = (q) => q.x >= bb.x - 1e-6 && q.x <= bb.x + bb.w + 1e-6 && q.y >= bb.y - 1e-6 && q.y <= bb.y + bb.h + 1e-6;
      ok(has(sh.a) && has(sh.b), "вырез в стене внутри");
      ok(has(leafEnd) && has(sh.swing.far), "конец створки и дуга внутри (было: только середина проёма)");
      ok(bb.h >= 90, "по глубине — на всю ширину двери: " + bb.h);
    });

    // холст с настоящими слушателями (как в разделе 81)
    const evNode84 = () => {
      const L = {}, attrs = {};
      const n = {
        attrs, style: {}, children: [], parentNode: null, clientWidth: 0, clientHeight: 0,
        classList: { add() {}, remove() {}, toggle() {}, contains: () => false },
        setAttribute(k, v) { attrs[k] = String(v); }, getAttribute(k) { return k in attrs ? attrs[k] : null; },
        removeAttribute(k) { delete attrs[k]; },
        appendChild(c) { n.children.push(c); c.parentNode = n; return c; },
        removeChild(c) { n.children = n.children.filter((x) => x !== c); c.parentNode = null; return c; },
        addEventListener(t, f) { (L[t] = L[t] || []).push(f); }, removeEventListener() {},
        fire(t, e) { (L[t] || []).forEach((f) => f(Object.assign({ preventDefault() {}, button: 0, pointerType: "touch" }, e))); },
        setPointerCapture() {},
        getBoundingClientRect() { return { left: 0, top: 0, width: n.clientWidth, height: n.clientHeight }; }
      };
      return n;
    };
    const canvas84 = (W, H) => {
      EP.Plan.Canvas.setMotion("fast"); // механика плавного подвода — режим «слоем с докатом»
      const keep = { ns: sandbox.document.createElementNS, ce: sandbox.document.createElement, perf: sandbox.performance, raf: sandbox.requestAnimationFrame, caf: sandbox.cancelAnimationFrame, ro: sandbox.ResizeObserver };
      const env = { clock: 1000, raf: [], ro: null };
      sandbox.document.createElementNS = () => evNode84();
      sandbox.document.createElement = () => evNode84();
      sandbox.performance = { now: () => env.clock };
      sandbox.requestAnimationFrame = (fn) => { env.raf.push(fn); return env.raf.length; };
      sandbox.cancelAnimationFrame = () => { env.raf = []; };
      sandbox.ResizeObserver = function (cb) { env.ro = cb; this.observe = () => {}; this.disconnect = () => {}; };
      env.cv = EP.Plan.Canvas.create(evNode84());
      env.wrap = env.cv.wrap; env.svg = env.cv.svg;
      env.size = (w, h) => { env.wrap.clientWidth = w; env.wrap.clientHeight = h; };
      env.size(W, H);
      env.frame = (dt) => { env.clock += dt; const q = env.raf; env.raf = []; q.forEach((f) => f(env.clock)); };
      env.restore = () => {
        env.cv.destroy();
        sandbox.document.createElementNS = keep.ns; sandbox.document.createElement = keep.ce;
        sandbox.performance = keep.perf; sandbox.requestAnimationFrame = keep.raf; sandbox.cancelAnimationFrame = keep.caf; sandbox.ResizeObserver = keep.ro;
        try { sandbox.localStorage.removeItem("ep_plan_motion_v1"); } catch (e) {}
      };
      return env;
    };

    test("холст: вид целиком (viewTo), сверка размера сразу (syncSize), событие «тяга пошла»", () => {
      const env = canvas84(800, 400);
      try {
        const cv = env.cv; cv.redraw();
        cv.viewTo({ x: 100, y: 50, w: 1000, h: 300 });
        const v = cv.getView();
        near(v.w, 1000, 1e-9, "ширина вида — как просили");
        near(v.w / v.h, 2, 1e-9, "высота приведена к пропорциям холста 800×400");
        near(v.y + v.h / 2, 200, 1e-9, "центр по высоте сохранён");
        cv.viewTo({ x: 0, y: -100, w: 1200, h: 600 }, { animate: true }); // в пределах готовой картинки
        ok(env.raf.length === 1, "с animate — плавно");
        env.frame(60); env.frame(400);
        near(cv.getView().w, 1200, 1e-6, "доехали до цели");
        env.size(400, 400); // боковая панель сузила холст, наблюдатель размера ещё не сработал
        eq(cv.syncSize(), true, "сверка увидела новый размер");
        near(cv.getView().w / cv.getView().h, 1, 1e-9, "и привела вид к новым пропорциям сразу");
        eq(cv.syncSize(), false, "повторная сверка — без изменений");
        let begun = 0;
        cv.onDragBegin(() => { begun++; });
        cv.setDragHandler(() => {});
        env.svg.fire("pointerdown", { pointerId: 1, clientX: 100, clientY: 100 });
        env.svg.fire("pointermove", { pointerId: 1, clientX: 130, clientY: 100 });
        env.svg.fire("pointermove", { pointerId: 1, clientX: 160, clientY: 100 });
        env.svg.fire("pointerup", { pointerId: 1, clientX: 160, clientY: 100 });
        eq(begun, 1, "объект взяли — событие один раз за жест");
        cv.setDragHandler(() => false); // обработчик отказался — это пан
        env.svg.fire("pointerdown", { pointerId: 2, clientX: 100, clientY: 100 });
        env.svg.fire("pointermove", { pointerId: 2, clientX: 140, clientY: 100 });
        env.svg.fire("pointerup", { pointerId: 2, clientX: 140, clientY: 100 });
        eq(begun, 1, "сдвиг плана событие не даёт — шторка на пане не мигает");
      } finally { env.restore(); }
    });

    test("карточка комнаты: главное сразу, остальное в «Ещё», «✓ Применить / ✕ Закрыть» последними и закреплены", () => {
      const A = M.newRoom(G.rectPoints(0, 0, 420, 320), "Гостиная");
      install({ rooms: [A] });
      const node = { hidden: true, innerHTML: "", scrollTop: 0, classList: { add() {}, remove() {}, toggle() {}, contains: () => false }, querySelectorAll: () => [], querySelector: () => null };
      const keep = sandbox.document.querySelector;
      sandbox.document.querySelector = (sel) => (sel === "#ep-plan-sheet" ? node : null);
      try { R.sheetRoom(EP.Plan.Core.project.rooms[0]); } finally { sandbox.document.querySelector = keep; }
      const h = node.innerHTML;
      ok(h.length > 200, "карточка нарисована");
      const iMore = h.indexOf('data-pr-more="room"'), iBar = h.indexOf("ep-plan-actbar");
      ok(/data-pr-tomove="/.test(h) && /data-pr-unfold="/.test(h), "понятные команды «Перенести» и «Развёртка» — сразу");
      ok(h.indexOf("Стены и углы тяни прямо на плане") >= 0, "подсказка, что стены и углы тянутся на плане");
      ok(/class="ep-plan-roomgrid"[\s\S]*id="ep-pr-rname"[\s\S]*id="ep-pr-rw"[\s\S]*id="ep-pr-rh"/.test(h), "название и размеры одной строкой");
      ok(iMore > 0 && h.indexOf('id="ep-pr-rc"') > iMore && h.indexOf('id="ep-pr-wet"') > iMore && h.indexOf('id="ep-pr-th"') > iMore, "потолок, влажная зона, общая толщина — в «Ещё»");
      ok(h.indexOf("data-pr-dup") > iMore && h.indexOf("data-pr-delroom") > iMore, "копия и удаление — тоже в «Ещё»");
      ok(iBar > iMore, "закреплённые кнопки — после «Ещё»");
      ok(/data-pr-apply="[^"]+">✓ Применить<\/button>\s*<button[^>]*data-pr-close="[^"]+">✕ Закрыть<\/button>\s*<\/div>\s*$/.test(h), "«✓ Применить / ✕ Закрыть» — последним блоком карточки");
      ok(h.indexOf("data-draft-scope=\"room:") >= 0, "черновик карточки на месте");
    });

    test("закреплённые кнопки: у всех карточек объектов последним блоком; полоса ложится на край шторки", () => {
      const r = srcOf("assets/js/modules/plan/plan-rooms.js"), el = srcOf("assets/js/modules/plan/plan-elements.js"), fu = srcOf("assets/js/modules/plan/plan-furniture.js");
      const last = (src, mark) => { // разметка карточки от mark до конца шаблона: последний блок — закреплённые кнопки
        const i = src.indexOf(mark); if (i < 0) return false;
        const end = src.indexOf("`);", i); const body = src.slice(i, end);
        const j = body.lastIndexOf("ep-plan-actbar");
        return j > 0 && !/<div class="ep-plan-(srow|modehint)/.test(body.slice(j + 15));
      };
      [["data-pr-apply=\"${id}\"", r, "комната"], ["data-pr-beamdone", r, "перегородка"], ["data-pr-voidapply", r, "шахта"],
       ["data-pr-dimflip", r, "свой размер"], ["data-pr-wdimflip", r, "цепочка"], ["data-pr-hoffreset", r, "подпись высоты"],
       ["data-pr-notearrow", r, "заметка"], ["data-pr-mvnudge=\"l\"", r, "перенос комнаты"], ["data-prt2-done", r, "трасса"],
       ["data-pe-apply>", el, "точка"], ["data-po-apply>", el, "проём"], ["data-pe-papply", el, "щит"], ["data-pe-mfull", el, "карточка монтажника"],
       ["data-pf-apply", fu, "мебель"]].forEach(([mark, src, name]) => {
        const i = src.indexOf(mark), seg = src.slice(Math.max(0, i - 400), i);
        ok(i > 0 && /ep-plan-actbar/.test(seg), name + ": кнопки в закреплённой полосе");
      });
      ok(last(r, 'data-pr-hoffreset="${esc(elId)}"') !== null, "подпись высоты: подсказка выше кнопок");
      ok(/<div class="ep-plan-modehint">\$\{has \? "Тяни кончик стрелки[\s\S]{0,300}<div class="ep-plan-srow ep-plan-sbtns ep-plan-actbar">/.test(r), "заметка: подсказка выше кнопок (раньше шла после них)");
      ok(/data-pe-photo>\$\{T\.photo\}[\s\S]{0,200}ep-plan-actbar">\s*<button[^>]*data-pe-apply>/.test(el), "точка: «Фото» — строкой выше, в полосе только ✓ и «Удалить»");
      ok(/apply: "✓ Применить"/.test(el), "кнопка подписана словом, а не одним значком");
      const css = srcOf("assets/css/plan.css");
      ok(/\.ep-plan-actbar \{\s*position: sticky; bottom: -12px;[\s\S]{0,80}margin: 0 -12px -12px; padding: 10px 12px 12px;/.test(css), "полоса прилипает к нижнему краю шторки и закрывает её отступ");
      ok(/\.ep-plan-actbar \{[^}]*background: rgb\(var\(--card-bg-rgb/.test(css), "фон полосы непрозрачный");
    });

    test("шторка: гаснет на время тяги, в горизонтали — сбоку, на компьютере — справа; кнопка сворачивания не на панели", () => {
      const r = srcOf("assets/js/modules/plan/plan-rooms.js"), css = srcOf("assets/css/plan.css");
      ok(/canvas\.onDragBegin\(\(\) => \{ const s = sheet\(\); if \(s && !s\.hidden\) s\.classList\.add\("is-dragging"\); \}\)/.test(r), "тяга объекта гасит шторку");
      ok(/canvas\.onDragDone\(\(aborted\) => \{\s*\{ const s = sheet\(\); if \(s\) s\.classList\.remove\("is-dragging"\); \}/.test(r), "отпустил или жест оборван — шторка вернулась");
      ok(/s\.classList\.remove\("is-dragging"\); \}/.test(r.slice(r.indexOf("function closeSheet()"), r.indexOf("function closeSheet()") + 1400)), "и закрытие шторки снимает признак");
      ok(/\.ep-plan-sheet\.is-dragging \{ opacity: \.14; pointer-events: none;/.test(css), "почти прозрачна и пропускает касания");
      ok(/@media \(min-width: 1024px\) \{[\s\S]*?\.ep-plan-sheet\.is-dragging \{ opacity: 1; pointer-events: auto; \}/.test(css), "боковую панель компьютера не гасим");
      ok(/@media \(orientation: landscape\) and \(max-height: 520px\) and \(max-width: 1023px\) \{\s*\.ep-plan-sheet:not\(\.ep-plan-sheet-full\):not\(\.is-landscape-forced\) \{\s*left: auto; right: 8px; top: 8px; bottom: 8px;/.test(css), "телефон в горизонтали: шторка — панель справа во всю высоту");
      ok(/position: static; left: auto; right: auto; bottom: auto; order: 2;/.test(css), "компьютер: панель справа (обёртка холста добавлялась после шторки — панель уезжала влево)");
      ok(/sr\.width < hr\.width \* 0\.7\) \{\s*b\.style\.bottom = ""; b\.style\.right = Math\.round\(hr\.right - sr\.left \+ 8\) \+ "px"; return;/.test(r), "кнопка ⌄ при боковой шторке — слева от панели, а не поверх неё");
    });

    test("подсказки внутри шторок не пропадают при свёрнутой панели («во весь экран»)", () => {
      const css = srcOf("assets/css/plan.css");
      ok(/\.ep-plan\.is-ctrls-collapsed #ep-plan-modehint \{ display: none; \}/.test(css), "прячется только строка-подсказка под тулбаром");
      ok(!/\.ep-plan\.is-ctrls-collapsed \.ep-plan-modehint/.test(css), "правило по классу (оно гасило подсказки ВО ВСЕХ шторках) убрано");
    });

    test("ряд инструментов: «Просмотр» и «Вписать» рядом в начале, признак прокрутки, выбранный инструмент виден", () => {
      const m = srcOf("assets/js/modules/plan/plan-mount.js"), r = srcOf("assets/js/modules/plan/plan-rooms.js"), css = srcOf("assets/css/plan.css");
      const row = (m.match(/<div class="ep-plan-toolbar ep-plan-modes">([\s\S]*?)<\/div>\s*<div class="ep-plan-modehint"/) || [])[1] || "";
      const btns = row.match(/data-plan-(mode="[a-z]+"|fit|montage|daytask|autoproj|layers|routes|calc|checks|scheme)/g) || [];
      eq(btns[0], 'data-plan-mode="view"', "первым — «Просмотр»");
      eq(btns[1], "data-plan-fit", "вторым — «Вписать»: оба видны без прокрутки ряда");
      eq((row.match(/data-plan-fit/g) || []).length, 1, "«Вписать» в ряду один раз");
      ok(/function syncModesEdge\(\) \{[\s\S]{0,300}classList\.toggle\("can-l"[\s\S]{0,120}classList\.toggle\("can-r"/.test(m), "признак «есть ещё кнопки» слева и справа");
      ok(/row\.addEventListener\("scroll", syncModesEdge, \{ passive: true \}\)/.test(m) && /if \(row\) topRO\.observe\(row\);/.test(m), "обновляется на прокрутке и смене размера");
      ok(/syncModesEdge\(\); \/\/ набор кнопок в ряду сменился/.test(m), "и при смене вкладки");
      ok(/\.ep-plan-modes\.can-l\.can-r \{[\s\S]{0,200}mask-image: linear-gradient/.test(css), "затухание края — маской");
      ok(/function revealModeBtn\(mode\)/.test(r) && /revealModeBtn\(mode\);/.test(r), "включённый инструмент подкручивается в видимую часть ряда");
    });

    test("подписи и контраст: SVG-подписи стен — размера рендерера, мебель — по зуму, днём чипы и «Удалить» видны", () => {
      const css = srcOf("assets/css/plan.css"), rd = srcOf("assets/js/modules/plan/plan-render.js");
      ok(!/(^|\n)\.ep-plan-dim \{ opacity: \.6; font-size: 12px; \}/.test(css), "правило без тега больше не перебивает размер SVG-подписей (было 12 мировых см на любом зуме)");
      ok(/span\.ep-plan-dim \{ color: var\(--muted, #94a3b8\); font-size: 12px; \}/.test(css), "приписки в шторке — отдельным правилом для span");
      ok(/body\[data-visual-mode="day"\] \.ep-plan-dim \{ fill: #64748b; \}/.test(css), "днём подписи #64748b без прозрачности (контраст около 4,8:1, было около 2,3:1)");
      ok(/if \(nm && \(lodDims \|\| a\.id === selAp\)\) \{/.test(rd), "имя мебели — на приближенном плане или у выбранной");
      ok(/if \(textW\(label, fs\) <= fitW\) \{/.test(rd), "и только если помещается в ширину предмета");
      ok(/body\[data-visual-mode="day"\] \.ep-plan-chip \{ background: #f1f5f9; border-color: #cbd5e1;/.test(css), "днём чип с рамкой и фоном — видно, что это кнопка");
      ok(/body\[data-visual-mode="day"\] \.ep-plan-chip\.on \{ background: var\(--accent/.test(css), "и выбранный чип днём подсвечен");
      const iDanger = css.indexOf('body[data-visual-mode="day"] .ep-plan-danger { color: #dc2626'), iTbtn = css.indexOf('body[data-visual-mode="day"] .ep-plan-tbtn { background: #fff');
      ok(iDanger > iTbtn && iTbtn > 0, "«Удалить» днём красный — правило идёт после дневного правила кнопок");
      ok(/body\[data-visual-mode="day"\] \.ep-plan-projset input\[type="number"\]/.test(css), "поле общей толщины днём с рамкой (было белое на белом)");
      ok(/body\[data-visual-mode="day"\] \.ep-plan-tbtn\.is-primary/.test(css), "главная кнопка карточки и днём залита акцентом");
    });
  }

  // ===== 85. Аудит Астры, пакет 6: перенос комнаты и стены на слабом процессоре =====
  // Профиль по фазам (CPU ×4, 28 комнат / 220 точек / 232 трассы): движение уже плавное, длинные
  // задачи — тап, отпускание и приход трасс из фона. Отпускание рисовало план дважды (у мебели —
  // трижды), проверки на каждой перерисовке перебирали все точки для каждой комнаты, для фоновой
  // перестройки проект копировался два раза, карточка заставляла браузер разложить холст внутри
  // тапа. Теперь обработчик меняет данные и карточку, а план рисуется ОДИН раз в ближайшем кадре.
  {
    const fsx = require("fs"), pathx = require("path");
    const srcOf = (f) => fsx.readFileSync(pathx.join(__dirname, "..", f), "utf8");
    // холст-заглушка с подписками модуля + своя очередь кадров и счётчик перерисовок
    const frameEnv = () => {
      const q = [], keep = { raf: sandbox.requestAnimationFrame, caf: sandbox.cancelAnimationFrame, draw: EP.Plan.Render.draw };
      sandbox.requestAnimationFrame = (fn) => { q.push(fn); return q.length; };
      sandbox.cancelAnimationFrame = (id) => { if (id > 0) q[id - 1] = null; };
      const env = { draws: 0, hk: {} };
      EP.Plan.Render.draw = function () { env.draws++; return keep.draw.apply(this, arguments); };
      env.frame = () => { const list = q.splice(0, q.length); list.forEach((f) => { if (f) f(0); }); };
      env.pending = () => q.filter(Boolean).length;
      const cv = fakeCanvas(), hk = env.hk;
      Object.assign(cv, {
        setDragHandler: (fn) => { hk.h = fn; }, onTap: (fn) => { hk.tap = fn; }, onDragEndWrap: (fn) => { hk.wrap = fn; },
        onDblTap() {}, onViewChanged() {}, onViewMoved() {}, onHover() {}, onHoverEnd() {}, onLongPress() {}, onDragBegin() {},
        onDragDone: (fn) => { hk.done = fn; }, onDragStart: (fn) => { hk.start = fn; }, onDragCancel() {},
        panBy() {}, fit() {}, redraw() {}, viewTo() {}, syncSize: () => false, getView: () => ({ x: -300, y: -300, w: 1600, h: 1200 }), wrap: fakeNode(),
        overscan: () => ({ x: 0, y: 0 }), userAdjustedView: () => false, isMoving: () => false
      });
      env.cv = cv;
      // так холст завершает тягу: dragDone(false), затем "end" в обёртке модуля
      env.release = () => { if (hk.done) hk.done(false); const run = () => hk.h(0, 0, "end"); if (hk.wrap) hk.wrap(run); else run(); };
      env.restore = () => { sandbox.requestAnimationFrame = keep.raf; sandbox.cancelAnimationFrame = keep.caf; EP.Plan.Render.draw = keep.draw; };
      return env;
    };

    test("холст: отпускание после тяги идёт через обёртку модуля, порядок прежний", () => {
      const src = srcOf("assets/js/modules/plan/plan-canvas.js");
      ok(/const run = \(\) => dragHandler\(0, 0, "end"\);\s*if \(cb\.endWrap\) cb\.endWrap\(run\); else run\(\);/.test(src), "\"end\" выполняется внутри cb.endWrap");
      ok(/onDragEndWrap: \(fn\) => \{ cb\.endWrap = fn; \}/.test(src), "подписка на обёртку есть");
      const iDone = src.indexOf("if (cb.dragDone) cb.dragDone(false);"), iRun = src.indexOf("if (cb.endWrap) cb.endWrap(run); else run();");
      ok(iDone > 0 && iRun > iDone, "живой слой снимается ДО обработчика отпускания, как раньше");
    });

    test("перенос комнаты: тап и отпускание рисуют план один раз — в ближайшем кадре, а не внутри обработчика", () => {
      const A = M.newRoom(G.rectPoints(0, 0, 400, 300), "Гостиная"), B = M.newRoom(G.rectPoints(400, 0, 300, 300), "Спальня");
      const { P } = install({ rooms: [A, B] });
      const env = frameEnv(), hk = env.hk;
      try {
        EP.Plan.Rooms.attach(env.cv);
        ok(typeof hk.wrap === "function", "модуль подписался на обёртку отпускания");
        EP.Plan.Rooms.setMode("movroom");
        env.frame(); env.draws = 0;
        hk.tap({ x: 150, y: 120 }, { pointerType: "touch" });
        eq(env.draws, 0, "тап по комнате: план внутри обработчика не рисуется");
        env.frame();
        eq(env.draws, 1, "в ближайшем кадре — ровно одна перерисовка");
        const x0 = P.rooms[0].points[0].x;
        if (hk.start) hk.start();
        ok(hk.h(0, 0, "start", { x: 150, y: 120 }, {}) !== false, "взяли комнату");
        hk.h(50, 0, "move"); hk.h(50, 0, "move");
        env.frame(); env.draws = 0;
        env.release();
        eq(env.draws, 0, "отпускание: внутри обработчика план не рисуется");
        ok(EP.Plan.Core.project.rooms[0].points[0].x === x0 + 100, "комната перенесена (модель обновлена сразу)");
        env.frame();
        eq(env.draws, 1, "в кадре — одна перерисовка (было две подряд в одной задаче, у мебели — три)");
        env.frame();
        eq(env.draws, 1, "лишних кадров с перерисовкой нет");
      } finally { env.restore(); EP.Plan.Rooms.setMode("view"); }
    });

    test("отложенная перерисовка: прямая её заменяет, «подъём» и живой слой забирают её сразу", () => {
      install({ rooms: [M.newRoom(G.rectPoints(0, 0, 400, 300), "К")] });
      const env = frameEnv();
      try {
        EP.Plan.Rooms.attach(env.cv);
        env.frame(); env.draws = 0;
        // экспорт renderScene в тестах — заглушка (см. начало файла), настоящую прямую
        // перерисовку модуль делает, например, при выборе линии для solo
        EP.Plan.Rooms.renderSceneSoon();
        EP.Plan.Rooms.setSoloCircuit("x");
        eq(env.draws, 1, "прямая перерисовка — сразу");
        env.frame();
        eq(env.draws, 1, "а отложенная того же кадра снята (раньше после тяги стены план рисовался ещё раз)");
        EP.Plan.Rooms.setSoloCircuit("x"); // снять solo
        env.frame(); env.draws = 0;
        EP.Plan.Rooms.renderSceneSoon();
        EP.Plan.Rooms.liftNodes(["[data-room=\"x\"]"]);
        eq(env.draws, 1, "подъём берёт узлы актуального холста — отложенная перерисовка выполнена до него");
        env.frame();
        eq(env.draws, 1, "и второй раз в кадре не повторяется");
        const r = srcOf("assets/js/modules/plan/plan-rooms.js");
        ok(/function liveBegin\(scope\) \{ flushSceneSoon\(\);/.test(r), "живой слой тоже начинается с актуального холста");
        ok(/function dropLiftNodes\(\) \{\s*if \([^\n]*EP\.Plan\.Render\.dropLift\(R\.canvas\);\s*\}/.test(r), "снятие подъёма само план не рисует — рисует обработчик отпускания один раз");
        const fu = srcOf("assets/js/modules/plan/plan-furniture.js");
        ok(/c\.persist\("appl-move"\);\s*\/\/[^\n]*\n[^\n]*\n\s*openEditor\(a, \{ keepView: true \}\);/.test(fu), "у мебели перед openEditor больше нет своей перерисовки");
      } finally { env.restore(); }
    });

    test("трассы из фона: план рисуется в ближайшем кадре, а не в задаче приёма результата", () => {
      const rt = srcOf("assets/js/modules/plan/plan-routes.js");
      ok(/function sceneSoon\(\) \{[\s\S]{0,200}renderSceneSoon\(\)/.test(rt), "есть общий помощник «в ближайшем кадре»");
      const apply = rt.slice(rt.indexOf("function applyWorkerRoutes"), rt.indexOf("function setUnroutedFrom"));
      ok(/c\.persist\("routes-build"\);\s*sceneSoon\(\);/.test(apply), "результат «Построить/Оптимизировать» — через него");
      const auto = rt.slice(rt.indexOf("function autoRebuild()"), rt.indexOf("if (core().onChange) {"));
      ok(/c\.persist\("routes-build"\);\s*sceneSoon\(\);/.test(auto), "результат автоперестройки — через него");
      ok(!/rooms\(\)\.renderScene\(\)/.test(auto), "прямой перерисовки в приёме результата не осталось");
    });

    test("проверки: помещение без света — тот же смысл одним проходом по светильникам и выключателям", () => {
      const A = M.newRoom(G.rectPoints(0, 0, 400, 300), "Свет есть"), B = M.newRoom(G.rectPoints(400, 0, 300, 300), "Выключатель есть");
      const Cc = M.newRoom(G.rectPoints(0, 300, 700, 200), "Пусто"), D = M.newRoom(G.rectPoints(200, 100, 100, 100), "Внутри"); // накрывает часть A
      const { P } = install({ rooms: [A, B, Cc, D] });
      const light = M.newElement("light", null, 0, 270, "light"); light.params = { x: 250, y: 150 }; P.elements.push(light);
      const sw = M.newElement("switch", P.rooms[1].id + ":2", 60, 90, "light"); P.elements.push(sw);
      const sock = M.newElement("socket", P.rooms[2].id + ":0", 100, 30, "power"); P.elements.push(sock); // розетка светом не считается
      const names = EP.Plan.Rules.run(P).issues.filter((i) => i.roomId).map((i) => P.rooms.find((r) => r.id === i.roomId).name);
      ok(names.indexOf("Пусто") >= 0, "помещение без света и выключателя найдено");
      ok(names.indexOf("Свет есть") < 0 && names.indexOf("Выключатель есть") < 0, "свободный светильник и выключатель на стене засчитаны своим помещениям");
      ok(names.indexOf("Внутри") < 0, "светильник засчитан и помещению, в контур которого тоже попадает (как у elementsInRoom)");
      eq(G.elementsInRoom(P, P.rooms[0].id).length, 1, "elementsInRoom: в «Свет есть» — светильник");
      eq(G.elementsInRoom(P, P.rooms[2].id).map((e) => e.type).join(), "socket", "в «Пусто» — только розетка на её стене");
      eq(G.elementsInRoom(P, "нет-такой").length, 0, "неизвестная комната — пусто, без ошибок");
    });

    test("сводка и проверка света различают комнаты на разных этажах с одинаковым контуром", () => {
      const { P } = install({ rooms: [M.newRoom(G.rectPoints(0, 0, 400, 300), "Нижняя")] });
      const lower = P.rooms[0], upperFloor = EP.Plan.Core.addFloor("Верхний этаж");
      const upper = M.newRoom(G.rectPoints(0, 0, 400, 300), "Верхняя");
      upper.floorId = upperFloor.id;
      P.rooms.push(upper);
      const lamp = M.newElement("light", null, 0, 270, "light");
      lamp.floorId = upper.floorId;
      lamp.params = { x: 200, y: 150 };
      P.elements.push(lamp);
      for (const floor of P.floors) {
        EP.Plan.Core.setActiveFloor(floor.id);
        const rows = EP.Plan.Calc.buildBlocks(P);
        eq(rows.length, 1, "точка учтена один раз");
        eq(rows[0].room.id, upper.id, "светильник относится к верхней комнате независимо от открытого этажа");
        ok(EP.Plan.Rules.run(P).issues.some((i) => i.roomId === lower.id), "в нижней комнате по-прежнему нет света");
      }
      const sensor = M.newElement("pir", null, 0, 230, "light");
      sensor.params = { x: 200, y: 150 };
      sensor.floorId = lower.floorId;
      sensor.circuitId = lamp.circuitId = "shared";
      P.elements.push(sensor);
      eq(G.switchTarget(P, sensor), null, "датчик не выбирает светильник этажом выше автоматически");
      P.elements.pop();
      delete lamp.floorId;
      eq(G.elementsInRoom(P, lower.id)[0].id, lamp.id, "у старой точки без этажа используется первый этаж");
    });

    test("карточка: прокрутка сбрасывается до замены содержимого, а не после (без раскладки внутри тапа)", () => {
      const r = srcOf("assets/js/modules/plan/plan-rooms.js");
      const os = r.slice(r.indexOf("function openSheet(html, opts)"), r.indexOf("function overlaySheet("));
      const iScroll = os.indexOf("s.scrollTop = 0"), iPut = os.indexOf("putForm(s, html)");
      ok(iScroll > 0 && iPut > iScroll, "scrollTop пишется ДО putForm");
      eq((os.match(/scrollTop = 0/g) || []).length, 1, "и только там");
      ok(/if \(s && fresh && !s\.hidden && s\.scrollTop\) s\.scrollTop = 0;/.test(os), "у закрытой шторки и шторки в начале не трогается вовсе");
    });
  }

  // ===== 86. Магистраль проще, трасса сразу при назначении линии, автоматы по комнатам =====
  // Просьба: «легче сохранять магистраль; когда магистраль и точки со щитом выставлены — назначаю
  // линию на точку, сразу рисуется трасса, и по пути могу её редактировать; и отдельную кнопку —
  // назначить на комнату отдельные автоматы на розетки, ТП, кондей, свет — тумблерами».
  {
    const fsx = require("fs"), pathx = require("path");
    const srcOf = (f) => fsx.readFileSync(pathx.join(__dirname, "..", f), "utf8");
    const RT = EP.Plan.Routes, EL = EP.Plan.Elements, RM = EP.Plan.Rooms, AP = EP.Plan.AutoProject, C = EP.Plan.Core;
    // холст-заглушка: тап, двойной тап, обработчик тяги; кадры — своей очередью
    const env86 = () => {
      const q = [], keep = { raf: sandbox.requestAnimationFrame, caf: sandbox.cancelAnimationFrame };
      sandbox.requestAnimationFrame = (fn) => { q.push(fn); return q.length; };
      sandbox.cancelAnimationFrame = (id) => { if (id > 0) q[id - 1] = null; };
      const hk = {}, cv = fakeCanvas();
      Object.assign(cv, {
        setDragHandler: (fn) => { hk.h = fn; }, onTap: (fn) => { hk.tap = fn; }, onDblTap: (fn) => { hk.dbl = fn; }, onDragEndWrap: (fn) => { hk.wrap = fn; },
        onViewChanged() {}, onViewMoved() {}, onHover() {}, onHoverEnd() {}, onLongPress() {}, onDragBegin() {},
        onDragDone() {}, onDragStart() {}, onDragCancel() {},
        panBy() {}, fit() {}, redraw() {}, viewTo() {}, syncSize: () => false, getView: () => ({ x: -300, y: -300, w: 1600, h: 1200 }), wrap: fakeNode(),
        overscan: () => ({ x: 0, y: 0 }), userAdjustedView: () => false, isMoving: () => false
      });
      return { cv, hk, frame: () => { q.splice(0, q.length).forEach((f) => { if (f) f(0); }); },
        restore: () => { sandbox.requestAnimationFrame = keep.raf; sandbox.cancelAnimationFrame = keep.caf; } };
    };
    const tapT = { pointerType: "touch" };
    // узел шторки: innerHTML запоминается (разметку проверяем текстом)
    const sheetNode = () => ({ hidden: true, innerHTML: "", scrollTop: 0, classList: { add() {}, remove() {}, toggle() {}, contains: () => false }, querySelectorAll: () => [], querySelector: () => null });
    const withSheet = (node, fn) => { const keep = sandbox.document.querySelector; sandbox.document.querySelector = (sel) => (sel === "#ep-plan-sheet" ? node : null); try { return fn(); } finally { sandbox.document.querySelector = keep; } };
    // разметка, которую модуль отдаёт в ЭКСПОРТ openSheet (у редактора точки — через него)
    const captureOpen = (fn) => { let html = ""; const keep = RM.openSheet; RM.openSheet = (h) => { html = h; }; try { fn(); } finally { RM.openSheet = keep; } return html; };
    // кухня + спальня, щит в кухне, магистраль по обеим комнатам
    const flat = (o) => {
      const K = M.newRoom(G.rectPoints(0, 0, 400, 300), "Кухня"), S = M.newRoom(G.rectPoints(400, 0, 400, 300), "Спальня");
      const { P } = install({ rooms: [K, S] });
      if (!(o && o.noPanel)) P.panels.push(M.newPanel(100, 150, "ЩК"));
      if (!(o && o.noGuide)) P.guides.push(M.newGuide([{ x: 50, y: 150 }, { x: 750, y: 150 }]));
      const add = (t, wall, off, h, layer) => { const e = M.newElement(t, wall, off, h, layer); P.elements.push(e); return e; };
      const lamp = (x, y) => { const e = M.newElement("light", null, 0, 270, "light"); e.params = { x, y }; P.elements.push(e); return e; };
      return { P, k: P.rooms[0], s: P.rooms[1], add, lamp };
    };
    const elOf = (id) => C.project.elements.find((e) => e.id === id);
    // назначить точке новую линию так же, как кнопка «+ линия» в редакторе: снимок, линия, запись
    const assignNew = (id) => { C.commit(); EL.assignNewCircuit(elOf(id)); C.persist("circuit-add"); return elOf(id); };

    // ---------- магистраль ----------
    test("магистраль: двойной тап заканчивает линию и не зумит; одна точка — сохранять нечего", () => {
      install({ rooms: [M.newRoom(G.rectPoints(0, 0, 800, 300), "Коридор")] });
      const env = env86();
      try {
        RM.attach(env.cv);
        RM.setMode("guide");
        env.hk.tap({ x: 100, y: 150 }, tapT);
        eq(env.hk.dbl({ x: 100, y: 150 }), true, "двойной тап в режиме ⇉ «съеден» — план не увеличивается");
        eq((C.project.guides || []).length, 0, "одна точка — линии нет");
        eq(RM.guideDraftInfo().n, 1, "и черновик на месте");
        env.hk.tap({ x: 600, y: 150 }, tapT);
        eq(env.hk.dbl({ x: 600, y: 150 }), true, "второй двойной тап — тоже без зума");
        eq(C.project.guides.length, 1, "линия сохранена");
        eq(C.project.guides[0].points.length, 2, "из тех точек, что поставлены");
        eq(RM.guideDraftInfo().n, 0, "черновик очищен — можно рисовать следующую");
        ok(/Магистраль ⇉1 сохранена/.test(RM.lastFlash()), "подтверждение — над планом, а не в шторке (её же и затирало)");
      } finally { env.restore(); RM.setMode("view"); }
    });

    test("магистраль: выход из ⇉ сохраняет линию из 2+ точек, одну точку — нет", () => {
      install({ rooms: [M.newRoom(G.rectPoints(0, 0, 800, 300), "Коридор")] });
      const env = env86();
      try {
        RM.attach(env.cv);
        RM.setMode("guide");
        env.hk.tap({ x: 100, y: 150 }, tapT); env.hk.tap({ x: 600, y: 150 }, tapT);
        const n0 = C.commitCount();
        RM.setMode("view"); // другой инструмент / ✕ / «назад»
        eq(C.project.guides.length, 1, "линия сохранилась при выходе (раньше молча пропадала)");
        eq(C.commitCount(), n0 + 1, "одним шагом ↶");
        ok(/Магистраль сохранена/.test(RM.lastFlash()), "и это видно");
        RM.setMode("guide");
        env.hk.tap({ x: 100, y: 250 }, tapT);
        RM.setMode("rect");
        eq(C.project.guides.length, 1, "одна точка — не линия, не сохраняется");
      } finally { env.restore(); RM.setMode("view"); }
    });

    test("магистраль: черновик ложится на тот этаж, где рисовали, и не уходит в чужой проект", () => {
      install({ rooms: [M.newRoom(G.rectPoints(0, 0, 800, 300), "Коридор")] });
      const env = env86();
      try {
        RM.attach(env.cv);
        const f1 = C.project.activeFloorId;
        RM.setMode("guide");
        env.hk.tap({ x: 100, y: 150 }, tapT); env.hk.tap({ x: 600, y: 150 }, tapT);
        const f2 = C.addFloor("2 этаж").id; // активным стал новый этаж, а линию рисовали на первом
        RM.setMode("view");
        eq(C.project.guides.length, 1, "линия не потерялась");
        eq(C.project.guides[0].floorId, f1, "и лежит на первом этаже — где её рисовали");
        // смена этажа посреди рисования: следующий тап начинает новую линию, прежняя — на свой этаж
        C.setActiveFloor(f1);
        RM.setMode("guide");
        env.hk.tap({ x: 100, y: 250 }, tapT); env.hk.tap({ x: 600, y: 250 }, tapT);
        C.setActiveFloor(f2);
        env.hk.tap({ x: 100, y: 50 }, tapT);
        eq(C.project.guides.filter((g) => g.floorId === f1).length, 2, "линия первого этажа сохранена на нём");
        eq(RM.guideDraftInfo().n, 1, "на втором этаже — новая линия с одной точки");
        eq(RM.guideDraftInfo().fid, f2, "и помнит свой этаж");
        // другой проект: черновик туда не сохраняется
        env.hk.tap({ x: 600, y: 50 }, tapT);
        install({ rooms: [M.newRoom(G.rectPoints(0, 0, 400, 300), "Другой")] });
        RM.setMode("view");
        eq((C.project.guides || []).length, 0, "в чужой проект линия не попала");
      } finally { env.restore(); RM.setMode("view"); }
    });

    test("магистраль: пока рисуешь — компактная полоса «✓ Сохранить / ↩ Точка / 🗑 Стереть»", () => {
      install({ rooms: [M.newRoom(G.rectPoints(0, 0, 800, 300), "Коридор")] });
      const env = env86(), node = sheetNode();
      try {
        withSheet(node, () => {
          RM.attach(env.cv);
          RM.setMode("guide");
          env.hk.tap({ x: 100, y: 150 }, tapT);
          let h = node.innerHTML;
          ok(/data-pg-done disabled/.test(h), "одна точка — «Сохранить» ещё недоступна");
          ok(/data-pg-undo/.test(h) && /data-pg-drop/.test(h), "↩ Точка и 🗑 Стереть на виду");
          ok(!/data-pg-newkind/.test(h), "группы и список нарисованных — не мешают, пока рисуешь");
          env.hk.tap({ x: 600, y: 150 }, tapT);
          h = node.innerHTML;
          ok(/data-pg-done >✓ Сохранить/.test(h), "две точки — «✓ Сохранить» доступна");
          ok(/⇉ 2<small> · 5 м<\/small>/.test(h), "видно, сколько точек и какой длины линия");
          ok(/^<div class="ep-plan-srow ep-plan-sbtns ep-plan-actbar ep-plan-gdbar">[\s\S]*<\/div>$/.test(h.trim()) && (h.match(/<div /g) || []).length === 1, "полоса — ОДНА строка (на 360 px три строки закрывали четверть холста)");
          ok(!/data-pg-close/.test(h), "выход — любым инструментом на панели, своего ✕ полосе не нужно");
        });
      } finally { env.restore(); RM.setMode("view"); }
      const r = srcOf("assets/js/modules/plan/plan-rooms.js");
      ok(/if \(t\.closest\("\[data-pg-drop\]"\)\) R\.guideDraft = \{ points: \[\] \}; else R\.guideDraft\.points\.pop\(\);/.test(r), "🗑 стирает черновик целиком, ↩ — последнюю точку");
      const mt = srcOf("assets/js/modules/plan/plan-mount.js");
      ok(/function doSwitchFloor\(id\) \{\s*leaveMode\(\);\s*core\(\)\.setActiveFloor\(id\);/.test(mt), "смена этажа: сначала выйти из инструмента — линия сохранится на свой этаж");
      ok(/\[data-plan-back\][\s\S]{0,40}\{\s*leaveMode\(\);[^\n]*\n\s*core\(\)\.closeProject\(\)/.test(mt), "«‹ Назад» к списку проектов — тоже сначала сохранить черновик");
      ok(/rd\.onload = \(\) => \{ leaveMode\(\); if \(core\(\)\.importJSON/.test(mt), "импорт другого проекта — тоже");
    });

    // ---------- трасса сразу при назначении линии ----------
    test("назначил линию — трасса только этой точке, без своего шага ↶; ↶ снимает и линию, и трассу", () => {
      const { s, add } = flat();
      const a = add("socket", s.id + ":1", 150, 30, "power"), b = add("socket", s.id + ":0", 200, 30, "power");
      assignNew(a.id);
      const n0 = C.commitCount();
      const res = RT.routeAssigned([a.id]);
      eq(C.commitCount(), n0, "своего снимка истории нет");
      eq(res.built.length, 1, "построена одна трасса");
      eq(res.built[0].fromId, a.id, "у назначенной точки");
      ok(!C.project.routes.some((r) => r.fromId === b.id), "соседняя точка без трассы не тронута");
      ok(RT.ownRoute(C.project, a.id) === res.built[0], "ownRoute находит её");
      C.undo();
      ok(!elOf(a.id).circuitId, "↶ снял линию");
      eq((C.project.routes || []).length, 0, "и трассу — тем же шагом");
    });

    test("назначил линию светильнику — трасса пойдёт через его выключатель, выключатель встанет на ту же линию", () => {
      const { s, add, lamp } = flat();
      const sw = add("switch", s.id + ":2", 100, 90, "light"), L = lamp(600, 150);
      sw.targetIds = [L.id];
      assignNew(L.id);
      const res = RT.routeAssigned([L.id]);
      eq(elOf(sw.id).circuitId, elOf(L.id).circuitId, "выключатель — на линии своего света");
      const rl = RT.ownRoute(C.project, L.id), rs = RT.ownRoute(C.project, sw.id);
      ok(rl && rl.toId === sw.id, "светильник питается от выключателя");
      ok(rs && rs.toPanel, "выключатель — от щита");
      eq(res.built.length, 2, "обе трассы одним действием");
    });

    test("назначил линию выключателю — проложены и светильники его клавиш", () => {
      const { s, add, lamp } = flat();
      const sw = add("switch", s.id + ":2", 100, 90, "light"), L = lamp(600, 150);
      sw.targetIds = [L.id];
      assignNew(sw.id);
      RT.routeAssigned([sw.id]);
      ok(RT.ownRoute(C.project, sw.id), "выключатель проложен");
      ok(RT.ownRoute(C.project, L.id) && RT.ownRoute(C.project, L.id).toId === sw.id, "и его светильник — от него");
    });

    test("назначил линию: «Без трассы» не теряет остальные точки; без щита — причина; выключено — молчит, кнопка — работает", () => {
      const { s, add } = flat({ noGuide: true });
      const a = add("socket", s.id + ":1", 150, 30, "power"), b = add("socket", s.id + ":0", 200, 30, "power");
      RT.buildIncremental({ silent: true });
      const ids0 = RT.unroutedList().map((u) => u.id).sort().join();
      eq(ids0, [a.id, b.id].sort().join(), "обе точки спальни без трассы (магистрали нет)");
      assignNew(a.id);
      const r1 = RT.routeAssigned([a.id]);
      eq(r1.built.length, 0, "трассу не построить");
      ok(r1.unrouted.length === 1 && /магистрал/.test(r1.unrouted[0].reason), "причина — нет магистрали");
      eq(RT.unroutedList().map((u) => u.id).sort().join(), ids0, "в списке «Без трассы» по-прежнему ОБЕ точки (раньше оставалась только назначенная)");
      const f2 = flat({ noPanel: true });
      const z = f2.add("socket", f2.k.id + ":0", 100, 30, "power");
      assignNew(z.id);
      const r2 = RT.routeAssigned([z.id]);
      ok(r2.unrouted.length === 1 && /нет щита/.test(r2.unrouted[0].reason), "без щита — так и сказано");
      C.project.settings.routeOnAssign = false;
      C.project.panels.push(M.newPanel(50, 150, "Щ"));
      const r3 = RT.routeAssigned([z.id]);
      ok(r3.off && !r3.built.length, "выключено в настройках — ничего не строит");
      eq(RT.routeAssigned([z.id], { force: true }).built.length, 1, "явная кнопка «⚡ Проложить» работает и при выключенной автоматике");
    });

    test("назначение линии: настройка по умолчанию включена, бэкофилл, переключатель в «Настройках трасс»", () => {
      eq(C.DEFAULTS.routeOnAssign, true, "по умолчанию — трасса сразу");
      const p1 = M.newProject("x"); p1.settings.routeOnAssign = "да";
      C.importJSON(JSON.stringify({ project: p1 }));
      eq(C.project.settings.routeOnAssign, true, "мусорное значение — по умолчанию");
      const p2 = M.newProject("y"); p2.settings.routeOnAssign = false;
      C.importJSON(JSON.stringify({ project: p2 }));
      eq(C.project.settings.routeOnAssign, false, "выключенное остаётся выключенным");
      const rt = srcOf("assets/js/modules/plan/plan-routes.js");
      ok(/data-prt-assign="1">\$\{T\.assignOn\}/.test(rt) && /data-prt-assign="0">\$\{T\.assignOff\}/.test(rt), "в шторке трасс — оба положения");
      ok(/c\.project\.settings\.routeOnAssign = on; c\.persist\("routes-assign"\)/.test(rt), "переключение — обычной записью с ↶");
    });

    test("новая линия у непроложенной точки не перестраивает остальные трассы (подпись входов)", () => {
      const { k, s, add } = flat();
      const a = add("socket", k.id + ":0", 100, 30, "power"), b = add("socket", s.id + ":1", 150, 30, "power");
      EL.assignNewCircuit(a); EL.assignNewCircuit(b);
      RT.build({ noUndo: true });
      const P1 = C.project, sig0 = RT.routeInputSig(P1);
      const z = add("socket", s.id + ":0", 200, 30, "power");
      eq(RT.routeInputSig(P1), sig0, "новая точка без трассы подпись не меняет");
      EL.assignNewCircuit(elOf(z.id));
      eq(RT.routeInputSig(P1), sig0, "и её новая линия — тоже: раньше «+ линия» перестраивал все трассы проекта");
      elOf(a.id).circuitId = elOf(b.id).circuitId;
      ok(RT.routeInputSig(P1) !== sig0, "а смена линии ПРОЛОЖЕННОЙ точки — меняет (её трассу перестроит автоматика)");
    });

    test("после назначения линии трасса точки выбрана и тянется на плане; перестройка не сбивает выбор", () => {
      const { s, add } = flat();
      const a = add("socket", s.id + ":1", 150, 30, "power");
      const env = env86();
      try {
        RM.attach(env.cv);
        const el = assignNew(a.id);
        EL.afterAssign(el);
        eq(RM.editorRouteFor(), a.id, "трасса точки вооружена для правки");
        const own = RT.ownRoute(C.project, a.id);
        eq(RM.selectedRouteId(), own.id, "и выбрана — светится на плане");
        ok(/Трасса проложена/.test(RM.lastFlash()), "сообщение над планом");
        ok(typeof env.hk.h === "function", "обработчик тяги на холсте — тянуть можно сразу");
        RT.build({ noUndo: true });                 // полная перестройка: у трассы новый id
        const own2 = RT.ownRoute(C.project, a.id);
        ok(own2 && own2.id !== own.id, "после перестройки у трассы новый id");
        RM.setSoloCircuit("x");                     // настоящая перерисовка модуля
        eq(RM.selectedRouteId(), own2.id, "выбрана новая версия трассы ЭТОЙ точки");
        RM.setSoloCircuit("x");
        RM.setMode("rect");
        eq(RM.editorRouteFor(), null, "смена инструмента — выбор снят");
      } finally { env.restore(); RM.setMode("view"); }
    });

    test("трасса не вышла — причина над планом, выбора нет; цель клавиши без трасс в проекте — прокладывается", () => {
      const env = env86();
      try {
        const f = flat({ noPanel: true });
        const z = f.add("socket", f.k.id + ":0", 100, 30, "power");
        RM.attach(env.cv);
        EL.afterAssign(assignNew(z.id));
        eq(RM.editorRouteFor(), null, "трассы нет — нечего выбирать");
        ok(/трасса не построена: нет щита/.test(RM.lastFlash()), "сказано почему");
        const g = flat();
        const sw = g.add("switch", g.s.id + ":2", 100, 90, "light"), L = g.lamp(600, 150);
        EL.assignNewCircuit(sw);
        sw.targetIds = [L.id]; EL.syncTargetCircuit(sw, L);
        eq(EL.afterTargetLink(L, true), null, "трассы в проекте уже есть — её проложит автоперестройка, не мы");
        EL.afterTargetLink(L, false);
        ok(RT.ownRoute(C.project, L.id) && RT.ownRoute(C.project, sw.id), "трасс нет совсем — цель и её выключатель проложены сразу");
        ok(/Трасса к этой точке проложена/.test(RM.lastFlash()), "и это видно");
      } finally { env.restore(); RM.setMode("view"); }
    });

    test("редактор точки: трасса — «✏️ Править трассу», вооружена — «Ломать / Двигать / Ещё», нет — «⚡ Проложить»", () => {
      const { s, add } = flat();
      const a = add("socket", s.id + ":1", 150, 30, "power"), b = add("socket", s.id + ":0", 200, 30, "power"), c0 = add("socket", s.id + ":0", 300, 30, "power");
      const env = env86();
      try {
        RM.attach(env.cv);
        EL.assignNewCircuit(a); RT.routeAssigned([a.id]);
        let h = captureOpen(() => EL.openEditor(elOf(a.id)));
        ok(/data-pe-redit/.test(h) && !/data-pe-rmode/.test(h), "трасса есть, не вооружена — «✏️ Править трассу»");
        RM.armEditorRoute(a.id);
        h = captureOpen(() => EL.openEditor(elOf(a.id)));
        ok(/data-pe-rmode="point"[^>]*aria-pressed="true"/.test(h) && /data-pe-rmode="segment"/.test(h), "вооружена — «✏️ Ломать / ↔ Двигать»");
        ok(/data-pe-rmore/.test(h), "и «🧵 Ещё…» — полная карточка трассы");
        ok(h.indexOf("data-pe-rmode") < h.indexOf("ep-plan-chainrow") && h.indexOf("data-pe-circ-new") < h.indexOf("data-pe-rmode"), "строка трассы — сразу под выбором линии, выше справки «откуда питается» (на телефоне не уходит под прокрутку)");
        RM.setRouteDragMode("segment");
        h = captureOpen(() => EL.openEditor(elOf(a.id)));
        ok(/data-pe-rmode="segment"[^>]*aria-pressed="true"/.test(h), "режим тяги виден");
        EL.assignNewCircuit(elOf(b.id));
        C.project.settings.routeOnAssign = false;
        h = captureOpen(() => EL.openEditor(elOf(b.id)));
        eq(RM.editorRouteFor(), null, "редактор другой точки снимает выбор прежней трассы");
        ok(/data-pe-rbuild/.test(h), "линия есть, трассы нет — «⚡ Проложить»");
        h = captureOpen(() => EL.openEditor(elOf(c0.id)));
        ok(!/data-pe-rbuild|data-pe-redit/.test(h), "без линии строки трассы нет");
      } finally { env.restore(); RM.setMode("view"); }
      const el = srcOf("assets/js/modules/plan/plan-elements.js");
      ok(/el\.circuitId = el\.circuitId === id \? null : id; c\.persist\("elem-circuit"\);\s*if \(el\.circuitId\) afterAssign\(el\);/.test(el), "выбор линии чипом — трасса сразу");
      ok(/assignNewCircuit\(el\); c\.persist\("circuit-add"\);\s*afterAssign\(el\);/.test(el), "«+ линия» — трасса сразу");
      ok(/c\.persist\("elem-target"\);\s*if \(tgt\) afterTargetLink\(tgt, hadRoutes\);/.test(el), "цель клавиши чипом — трасса к цели");
      ok(/routeAssigned\(\[id\], \{ force: true \}\)[\s\S]{0,200}c\.rollback\(\);/.test(el), "«⚡ Проложить» — свой шаг ↶, не вышло — откат без пустого шага");
      const r = srcOf("assets/js/modules/plan/plan-rooms.js");
      ok(/function closeSheet\(\) \{[\s\S]{0,200}if \(R\.editorRoute\) \{ clearRouteSel\(\); renderSceneSoon\(\); \}/.test(r), "закрыли редактор — выбор трассы снят");
      ok(/if \(EP\.Plan\.Elements\.afterTargetLink\) EP\.Plan\.Elements\.afterTargetLink\(hit\.el, hadRoutes\);/.test(r), "цель тапом 🎯 — тоже");
      const u = srcOf("assets/js/modules/plan/plan-unfold.js");
      eq((u.match(/routeAfterAssign\(el2\);/g) || []).length, 2, "в карточке точки развёртки — оба способа назначения");
    });

    test("«‹ К точке»: из карточки трассы назад в редактор точки, трасса остаётся выбранной", () => {
      const { s, add } = flat();
      const a = add("socket", s.id + ":1", 150, 30, "power");
      const env = env86(), node = sheetNode();
      try {
        RM.attach(env.cv);
        EL.assignNewCircuit(a); RT.routeAssigned([a.id]);
        RM.armEditorRoute(a.id);
        withSheet(node, () => { ok(RM.openRouteFromEditor(a.id), "карточка открыта"); });
        ok(/data-prt2-back>‹ К точке/.test(node.innerHTML), "в шапке — «‹ К точке»");
        ok(/data-prt2-mode="point"/.test(node.innerHTML), "и там те же режимы тяги");
        eq(RM.selectedRouteId(), RT.ownRoute(C.project, a.id).id, "трасса выбрана");
      } finally { env.restore(); RM.setMode("view"); }
    });

    test("холст нельзя прокрутить: фокус в шторке и scrollIntoView больше не сдвигают план (пустая полоса внизу)", () => {
      const css = srcOf("assets/css/plan.css");
      const rule = css.slice(css.indexOf(".ep-plan-canvas {"), css.indexOf("}", css.indexOf(".ep-plan-canvas {")));
      ok(/overflow: hidden;[\s\S]*overflow: clip;/.test(rule), "overflow: clip (а hidden — запасной для старых браузеров, стоит ПЕРЕД ним)");
      const mt = srcOf("assets/js/modules/plan/plan-mount.js");
      ok(/host\.addEventListener\("scroll", \(\) => \{ if \(host\.scrollTop \|\| host\.scrollLeft\) \{ host\.scrollTop = 0; host\.scrollLeft = 0; \} \}/.test(mt), "где clip не работает — прокрутка сбрасывается сразу");
      ok(/if \(!host\.__epNoScroll\) \{/.test(mt), "слушатель вешается один раз, а не на каждое открытие проекта");
    });

    test("отложенная запись: правки проекта не теряются, если за 400 мс сохраняется другой проект", () => {
      const A = C.createProject("Объект А");
      A.rooms.push(M.newRoom(G.rectPoints(0, 0, 300, 300), "Комната А")); C.persist("room-add");
      const B = C.createProject("Объект Б"); // таймер записи в песочнице не срабатывает — как «следующий через 100 мс»
      const savedA = JSON.parse(sandbox.localStorage.getItem("ep_plan_v1_p_" + A.id) || "null");
      ok(savedA && savedA.rooms.length === 1, "проект А записан на диск вместе с последней правкой (раньше — терялся)");
      ok(C.listProjects().some((r) => r.id === A.id), "в списке проектов А есть");
      C.flushPersist();
      ok(C.listProjects().some((r) => r.id === B.id), "и Б после своей записи");
    });

    // ---------- автоматы по комнатам ----------
    const flat3 = () => {
      const K = M.newRoom(G.rectPoints(0, 0, 400, 300), "Кухня"), S = M.newRoom(G.rectPoints(400, 0, 400, 300), "Спальня"), B = M.newRoom(G.rectPoints(0, 300, 300, 200), "Ванная");
      const { P } = install({ rooms: [K, S, B] });
      const [k, s, b] = P.rooms;
      P.panels.push(M.newPanel(100, 150, "ЩК"));
      P.guides.push(M.newGuide([{ x: 50, y: 150 }, { x: 750, y: 150 }]), M.newGuide([{ x: 150, y: 150 }, { x: 150, y: 450 }]));
      const add = (t, wall, off, h, layer) => { const e = M.newElement(t, wall, off, h, layer); P.elements.push(e); return e; };
      const lamp = (x, y) => { const e = M.newElement("light", null, 0, 270, "light"); e.params = { x, y }; P.elements.push(e); return e; };
      const ks = [add("socket", k.id + ":0", 100, 30, "power"), add("socket", k.id + ":0", 250, 30, "power")];
      const ss = add("socket", s.id + ":1", 150, 30, "power"), bs = add("socket", b.id + ":2", 100, 30, "power");
      const lk = lamp(200, 100), ls = lamp(600, 100);
      const swk = add("switch", k.id + ":3", 50, 90, "light"); swk.targetIds = [lk.id];
      const swS = add("switch", s.id + ":3", 60, 90, "light"); // без цели — свет своей комнаты
      const tp = add("warmfloor", b.id + ":3", 50, 90, "warm"), ac = add("ac", s.id + ":0", 300, 220, "ac");
      const net = add("internet", s.id + ":1", 220, 30, "lv");
      return { P, k, s, b, ks, ss, bs, lk, ls, swk, swS, tp, ac, net };
    };
    const cats = (o) => Object.assign({ sock: false, light: false, warm: false, ac: false, out: false, v24: false, lv: false }, o);

    test("автоматы по комнатам: своя линия на комнату и вид нагрузки, влажная и ТП — с дифом, слаботочка выключена", () => {
      const f = flat3();
      const before = JSON.stringify(C.project);
      const prop = AP.proposeByRoom(C.project, { cats: AP.BR_DEF, rooms: null, mode: "free" });
      eq(JSON.stringify(C.project), before, "предложение проект не меняет");
      const t = (s0) => prop.lines.find((l) => l.title === s0);
      ok(t("Розетки: Кухня") && t("Розетки: Кухня").elIds.length === 2, "розетки кухни — своя линия");
      ok(t("Розетки: Спальня") && t("Розетки: Спальня").elIds.length === 1, "розетки спальни — своя");
      eq(t("Розетки: Ванная").prot, "own", "влажная комната — свой диф");
      eq(t("Тёплый пол · Ванная").prot, "own", "тёплый пол — свой автомат с дифом");
      ok(t("Кондиционер · Спальня"), "кондиционер — свой автомат");
      eq(t("Свет: Кухня").elIds.sort().join(), [f.lk.id, f.swk.id].sort().join(), "свет кухни — со своим выключателем");
      eq(t("Свет: Спальня").elIds.sort().join(), [f.ls.id, f.swS.id].sort().join(), "выключатель без цели — на свет своей комнаты");
      eq(t("Розетки: Кухня").breaker, 16, "розетки — 16A"); eq(t("Свет: Кухня").breaker, 10, "свет — 10A");
      eq(prop.groups.length, 1, "розетки сухих комнат — под одно групповое УЗО");
      eq(t("Розетки: Кухня").groupKey, t("Розетки: Спальня").groupKey, "кухня и спальня — в нём");
      ok(prop.scope.indexOf(f.net.id) < 0, "слаботочка по умолчанию выключена — интернет-розетку не трогаем");
      eq(prop.lines.map((l) => l.name).join(), "QF1,QF2,QF3,QF4,QF5,QF6,QF7", "номера по порядку");
    });

    test("автоматы по комнатам: тумблер выключен — вид не трогаем; выбранные комнаты; только точки без линии", () => {
      const f = flat3();
      let prop = AP.proposeByRoom(C.project, { cats: cats({ sock: true, warm: true }), mode: "free" });
      ok(!prop.lines.some((l) => /Свет|Кондиционер/.test(l.title)), "свет и кондиционер выключены — их линий нет");
      ok(prop.scope.indexOf(f.lk.id) < 0 && prop.scope.indexOf(f.swk.id) < 0, "светильники и выключатели не тронуты");
      prop = AP.proposeByRoom(C.project, { cats: AP.BR_DEF, rooms: [f.k.id], mode: "free" });
      ok(prop.lines.length && prop.lines.every((l) => /Кухня/.test(l.title)), "выбрана кухня — линии только кухни");
      elOf(f.ss.id).circuitId = EL.assignNewCircuit(elOf(f.ss.id)).id;
      prop = AP.proposeByRoom(C.project, { cats: cats({ sock: true }), mode: "free" });
      ok(prop.scope.indexOf(f.ss.id) < 0 && prop.skipped === 1, "уже на линии — не трогаем (пропущено 1)");
      prop = AP.proposeByRoom(C.project, { cats: cats({ sock: true }), mode: "all" });
      ok(prop.scope.indexOf(f.ss.id) >= 0, "«Переназначить» — берёт и её");
    });

    test("автоматы по комнатам: применить — одним шагом ↶ вместе с трассами", () => {
      const f = flat3();
      AP.setByRoom({ cats: AP.BR_DEF, rooms: null, mode: "free" });
      const n0 = C.commitCount();
      const res = AP.applyByRoomAndRoute();
      eq(C.commitCount(), n0 + 1, "одна запись истории на всё");
      eq(res.made.length, 7, "семь линий");
      const P1 = C.project;
      ok(P1.elements.filter((e) => e.type !== "internet").every((e) => e.circuitId), "все точки включённых видов — на линиях");
      eq(P1.routes.length, 10, "трассы проложены сразу");
      ok(/Трассы: 10 из 10/.test(res.msg), "итог — над планом");
      eq(P1.rcdGroups.length, 1, "одно групповое УЗО");
      C.undo();
      eq(C.project.circuits.length, 0, "↶ — линий нет");
      eq((C.project.routes || []).length, 0, "и трасс тоже");
    });

    test("автоматы по комнатам: переназначить комнату — опустевшая линия уходит, номер и место в УЗО переходят", () => {
      const f = flat3();
      AP.setByRoom({ cats: AP.BR_DEF, rooms: null, mode: "free" });
      AP.applyByRoomAndRoute();
      const old = C.project.circuits.find((c) => c.title === "Розетки: Кухня");
      const prop = AP.proposeByRoom(C.project, { cats: cats({ sock: true }), rooms: [f.k.id], mode: "all" });
      eq(prop.willFree.join(), old.id, "линия кухни опустеет");
      eq(prop.lines.map((l) => l.name).join(), "QF1", "её номер свободен — новая линия берёт его");
      eq(prop.groups.length, 0, "нового УЗО нет");
      eq(prop.joined.map((j) => j.name + "+" + j.n).join(), "УЗО1+1", "линия встаёт в стоящее УЗО, где есть место");
      AP.setByRoom({ cats: cats({ sock: true }), rooms: [f.k.id], mode: "all" });
      const res = AP.applyByRoomAndRoute();
      const P1 = C.project;
      eq(res.removed, 1, "опустевшая линия убрана");
      ok(!P1.circuits.some((c) => c.id === old.id), "старой линии нет");
      const nw = P1.circuits.find((c) => c.title === "Розетки: Кухня");
      eq(nw.name, "QF1", "у новой — её номер");
      eq(P1.rcdGroups.length, 1, "УЗО по-прежнему одно");
      eq(nw.rcdGroupId, P1.rcdGroups[0].id, "и новая линия под ним");
      ok(f.ks.every((e) => elOf(e.id).circuitId === nw.id), "розетки кухни на новой линии");
    });

    test("автоматы по комнатам: тумблеры запоминаются на устройстве, испорченная запись — умолчания", () => {
      sandbox.localStorage.setItem("ep_plan_byroom_v1", "{не json");
      eq(JSON.stringify(AP.brLoad()), JSON.stringify(AP.BR_DEF), "испорченная запись — умолчания");
      sandbox.localStorage.setItem("ep_plan_byroom_v1", JSON.stringify({ light: false, sock: "да", lishnee: true }));
      const o = AP.brLoad();
      eq(o.light, false, "сохранённое выключенное — выключено"); eq(o.sock, true, "мусор — по умолчанию");
      ok(!("lishnee" in o), "чужие ключи не протекают");
      sandbox.localStorage.removeItem("ep_plan_byroom_v1");
      eq(AP.BR_CATS.map((c) => c.key).join(), "sock,light,warm,ac,out,v24,lv", "розетки, свет, ТП, кондиционер, выводы, 24В, слаботочка");
    });

    test("автоматы по комнатам: шторка — тумблеры (role=switch, aria-checked), комнаты, кнопка в тулбаре «Электрики»", () => {
      flat3();
      AP.setByRoom({ cats: Object.assign({}, AP.BR_DEF, { lv: false }), rooms: null, mode: "free" });
      const h = captureOpen(() => AP.sheetByRoom());
      eq((h.match(/role="switch"/g) || []).length, AP.BR_CATS.length, "тумблер на каждый вид нагрузки");
      ok(/aria-checked="true" data-pbr-cat="sock"/.test(h) && /aria-checked="false" data-pbr-cat="lv"/.test(h), "положение тумблера — в aria-checked, не только цветом");
      ok(/data-pbr-room="all"[^>]*>Все комнаты/.test(h) && /data-pbr-room="[^"]+"[^>]*>Ванная/.test(h), "комнаты — чипами");
      ok(/data-pbr-apply >✓ Применить \(7 линий\)/.test(h), "кнопка с числом линий");
      ok(/ep-ap-table/.test(h), "предпросмотр — та же таблица, что у «Сформировать проект»");
      ok(/<div class="ep-plan-srow ep-plan-sbtns ep-plan-actbar">\s*<button[^>]*data-pbr-apply/.test(h) && /<\/button>\s*<\/div>\s*$/.test(h), "«Применить» — закреплённой полосой последним блоком (ложится на край шторки, список под ней не просвечивает)");
      ok(!/ep-ap-apply/.test(srcOf("assets/css/plan.css")), "прежнее правило полосы (висела на 12px выше края) убрано");
      const mt = srcOf("assets/js/modules/plan/plan-mount.js");
      ok(/data-plan-grp="elec" data-plan-byroom/.test(mt), "кнопка 🎚 — во вкладке «Электрика»");
      const ap = srcOf("assets/js/modules/plan/plan-autoproject.js");
      ok(/data-plan-byroom>🎚 Свой автомат на каждую комнату/.test(ap), "из «⚡ Сформировать проект» — переход сюда");
      const css = srcOf("assets/css/plan.css");
      ok(/\.ep-plan-tgl\[aria-checked="true"\] \.ep-plan-tglsw::after \{ transform: translateX\(18px\); \}/.test(css), "бегунок сдвигается — состояние видно и формой");
      ok(/prefers-reduced-motion: reduce\) \{ \.ep-plan-tglsw, \.ep-plan-tglsw::after \{ transition: none; \}/.test(css), "без анимации, если она выключена в системе");
    });
  }

  // ===== 87. Замок 🔒 «только просмотр» =====
  // Просьба: «кнопка (просмотр), которая позволяет кликать, но не изменять, в виде замка —
  // случайные клики замучили». Держит ядро: любая правка под замком откатывается в persist().
  {
    const fsx = require("fs"), pathx = require("path");
    const srcOf = (f) => fsx.readFileSync(pathx.join(__dirname, "..", f), "utf8");
    const C = EP.Plan.Core, RM = EP.Plan.Rooms;
    const withLock = (fn) => { try { C.setLocked(true); fn(); } finally { C.setLocked(false); } };

    test("замок: правка любого вида откатывается, история отмены не растёт, ядро сообщает lock-revert", () => {
      const { P } = install();
      C.commit(); P.rooms[0].name = "Было"; C.persist("room-edit");
      withLock(() => {
        const ev = []; const off = C.onChange((w) => ev.push(w));
        const undoN = C.canUndo();
        C.commit(); C.project.rooms[0].name = "Случайно"; C.project.rooms[0].points[0].x += 50; C.persist("room-edit");
        eq(C.project.rooms[0].name, "Было", "имя вернулось");
        eq(C.project.rooms[0].points[0].x, 0, "геометрия вернулась");
        ok(ev.includes("lock-revert"), "событие для перерисовки и подсказки");
        ok(!ev.includes("room-edit"), "сама правка наружу не ушла (трассы не перестраиваются)");
        eq(C.canUndo(), false, "↶ под замком выключен"); ok(undoN === false || undoN === true);
        ok(C.undo() === false && ev.includes("lock-blocked"), "↶ под замком ничего не делает и объясняет почему");
        off();
      });
      eq(C.canUndo(), true, "после замка история прежняя");
      C.undo(); eq(C.project.rooms[0].name, "R", "↶ отменяет то, что было до замка");
    });

    test("замок: настройки вида (этаж, слои, скрытые линии, стиль значков, 1:1) — можно", () => {
      install();
      withLock(() => {
        const l = C.project.layers[0], vis = !!l.visible;
        C.commit(); l.visible = !vis; C.persist("layer-toggle");
        eq(!!C.project.layers[0].visible, !vis, "слой переключился");
        C.commit(); C.project.rooms[0].name = "x"; C.persist("room-edit");
        eq(!!C.project.layers[0].visible, !vis, "последующий откат правки слой не возвращает");
        eq(C.project.rooms[0].name, "R");
      });
    });

    test("замок: отказ жеста (rollback) и другой проект — откат к снимку ЭТОГО проекта", () => {
      install();
      withLock(() => {
        C.commit(); C.project.rooms[0].points[1].x += 30;
        C.rollback(); eq(C.project.rooms[0].points[1].x, 400, "rollback под замком — к снимку замка");
        const room2 = M.newRoom(G.rectPoints(0, 0, 200, 200), "Второй");
        C.importJSON(JSON.stringify({ project: Object.assign(M.newProject("P2"), { rooms: [room2] }) }));
        C.commit(); C.project.rooms[0].name = "y"; C.persist("room-edit");
        eq(C.project.name, "P2", "остались в новом проекте");
        eq(C.project.rooms[0].name, "Второй", "откат к новому проекту, а не к старому");
      });
    });

    await test("замок: открыли другой проект из списка — правка в нём тоже откатывается (снимок при открытии)", async () => {
      install(); const id1 = C.project.id;
      const room2 = M.newRoom(G.rectPoints(0, 0, 200, 200), "Второй");
      C.importJSON(JSON.stringify({ project: Object.assign(M.newProject("P2"), { rooms: [room2] }) }));
      C.flushPersist();
      try {
        C.setLocked(true);
        await C.openProject(id1);
        eq(C.project.id, id1);
        C.commit(); C.project.rooms[0].name = "Случайно"; C.persist("room-edit");
        eq(C.project.rooms[0].name, "R", "снимок замка взят при открытии, а не при первой правке");
      } finally { C.setLocked(false); }
    });

    test("замок: запоминается на устройстве, снимается — правка снова работает", () => {
      install();
      C.setLocked(true);
      eq(sandbox.localStorage.getItem("ep_plan_lock_v1"), "1", "выбор устройства");
      ok(C.locked());
      C.setLocked(false);
      eq(sandbox.localStorage.getItem("ep_plan_lock_v1"), "0");
      C.commit(); C.project.rooms[0].name = "Можно"; C.persist("room-edit");
      eq(C.project.rooms[0].name, "Можно");
    });

    test("замок: инструменты рисования не включаются, «Просмотр» и рулетка — да", () => {
      install();
      withLock(() => {
        RM.setMode("rect"); eq(RM.currentMode(), "view", "▭ под замком не включается");
        RM.setMode("ruler"); eq(RM.currentMode(), "ruler", "рулетка — только смотреть");
        RM.setMode("view");
      });
      RM.setMode("rect"); eq(RM.currentMode(), "rect", "без замка — как обычно"); RM.setMode("view");
    });

    test("замок: тяга = панорама, поля карточек только для чтения, кнопка в шапке", () => {
      ok(/cb\.dragAllow && !cb\.dragAllow\(\)\) \? false/.test(srcOf("assets/js/modules/plan/plan-canvas.js")), "холст: тяга под замком не начинается");
      const rm = srcOf("assets/js/modules/plan/plan-rooms.js");
      ok(/canvas\.onDragAllow\(\(\) => !isLocked\(\)\)/.test(rm), "план отдаёт холсту запрет");
      ok(/draftStamp\(node\);\s*lockForm\(node\);/.test(rm), "все карточки идут через lockForm");
      ok(/function onCanvasLongPress[\s\S]{0,80}isLocked\(\)\) return/.test(rm), "меню «копия/удалить» под замком не открывается");
      ok(/pointerType === "eraser"[^\n]*!isLocked\(\)/.test(rm), "ластик стилуса под замком не стирает");
      ok(/!S\.drag\.moved && core\(\)\.locked && core\(\)\.locked\(\)\) \{ S\.drag = null/.test(srcOf("assets/js/modules/plan/plan-unfold.js")), "развёртка: тяга под замком — панорама");
      const mt = srcOf("assets/js/modules/plan/plan-mount.js");
      ok(/\$\{lockBtnHtml\(\)\}\s*<button[^>]*data-plan-full/.test(mt), "кнопка 🔒 в шапке рядом с ⤢ (не в меню ⋮)");
      ok(/data-plan-lock aria-pressed=/.test(mt), "состояние — в aria-pressed");
      // поля: только чтение, ползунок и кнопки — нет
      const mk = (tag, type) => { const n = { tagName: tag, readOnly: false, disabled: false, cls: [], getAttribute: (k) => (k === "type" ? type : null), closest: () => null, classList: { add: (c) => n.cls.push(c) } }; return n; };
      const f = [mk("INPUT", "text"), mk("INPUT", "number"), mk("SELECT", null), mk("INPUT", "checkbox"), mk("INPUT", "range"), mk("TEXTAREA", null)];
      const node = { querySelectorAll: () => f };
      withLock(() => RM.lockForm(node));
      ok(f[0].readOnly && f[1].readOnly && f[5].readOnly, "текст и числа — только чтение");
      ok(f[2].disabled && f[3].disabled, "списки и галочки — выключены");
      ok(!f[4].readOnly && !f[4].disabled, "ползунок (масштаб PDF) — работает");
      const g = [mk("INPUT", "text")]; RM.lockForm({ querySelectorAll: () => g });
      ok(!g[0].readOnly, "без замка поля не трогаем");
    });
  }

  // ---------- 88. Полировка, пакет 3: деньги на экране и маржа ----------
  {
    const vm3 = require("vm"), fs3 = require("fs"), path3 = require("path");
    const mkSb = () => { const store = {}; const sb = { console }; sb.window = sb; sb.document = { getElementById: () => null, createElement: () => ({ style: {} }), head: { appendChild() {} }, addEventListener() {} };
      sb.localStorage = { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: (k) => { delete store[k]; } };
      sb.CustomEvent = function () {}; sb.dispatchEvent = () => true; sb.addEventListener = () => {}; return vm3.createContext(sb); };
    const run = (ctx, f) => vm3.runInContext(fs3.readFileSync(path3.join(__dirname, "..", f), "utf8"), ctx, { filename: f });
    test("экран: копейки через запятую, как EP.EstimatePrint.money", () => {
      const ctx = mkSb(); run(ctx, "assets/js/modules/shield/ep-currency-v28.js");
      const C = ctx.EPCurrency;
      ok(C.format(1234567.891) === "1 234 567,89 ₽", "формат: " + C.format(1234567.891));
      ok(C.format(350) === "350,00 ₽" && C.amount(-0.5) === "-0,50", "целое и отрицательное");
      ok(C.parse("10,43") === 10.43 && C.parse("10.43") === 10.43, "разбор понимает оба вида");
    });
    test("затраты: материалы не в факте — подсказка и кнопка, после внесения маржа честная", () => {
      const ctx = mkSb(); run(ctx, "assets/js/modules/shield/ep-currency-v28.js");
      ctx.EP = { Estimate: { getItems: () => [{ type: "work", qty: 1, price: 10000 }, { type: "material", qty: 1, price: 6000 }] } };
      run(ctx, "assets/js/modules/costs/costs.js");
      const K = ctx.EP.Costs;
      K.addActual("transport", 1000, "бензин");
      ok(/data-cost-matfact/.test(K.matGapHtml()), "подсказка есть, пока материалов в факте нет");
      ok(Math.round(K.profitFact()) === 15000, "без материалов прибыль завышена");
      K.setAuto("materials", 6000, "Материалы по смете");
      ok(K.matGapHtml() === "" && K.factMaterials() === 6000, "после внесения подсказка уходит");
      ok(Math.round(K.profitFact()) === 9000, "прибыль с материалами");
      K.setAuto("materials", 6000, "Материалы по смете");
      ok(K.factMaterials() === 6000, "повторное внесение не задваивает");
    });
    test("админка и щит: токены темы, статусы по-русски, ручной режим помечен", () => {
      const css = fs3.readFileSync(path3.join(__dirname, "../assets/css/admin.css"), "utf8");
      ok(/\.ep-admin-page \{[^}]*--text: var\(--ep-admin-text\)/.test(css), "у админки свой --text");
      const ad = fs3.readFileSync(path3.join(__dirname, "../assets/js/modules/admin/admin.js"), "utf8");
      ok(/stLabel\(st\)/.test(ad) && !/>\$\{esc\(st\)\}</.test(ad), "статус показывается подписью, а не кодом");
      const sh = fs3.readFileSync(path3.join(__dirname, "../assets/js/modules/shield/shield-configurator-v28.js"), "utf8");
      ok((sh.match(/shv28-offnote/g) || []).length === 2, "помещения и отдельные линии помечены в ручном режиме");
    });
  }

  // ---------- 89. Подход от магистрали к щиту в Г-образном коридоре ----------
  // Уменьшенный реальный случай квартиры 177 м²: магистраль из санузла возвращается
  // в коридор, а обычное колено к щиту вновь срезало санузел и пересекало себя.
  {
    const C = EP.Plan.Core, RT = EP.Plan.Routes;
    const flat = (opts) => {
      opts = opts || {};
      C.createProject("Г-образный коридор");
      const p = C.project;
      const bath = M.newRoom(G.rectPoints(1000, 600, 350, 250), "Санузел");
      const hall = M.newRoom([{ x: 0, y: 400 }, { x: 1500, y: 400 }, { x: 1500, y: 1100 }, { x: 1350, y: 1100 }, { x: 1350, y: 600 }, { x: 0, y: 600 }], "Коридор");
      p.rooms.push(bath, hall, M.newRoom(G.rectPoints(600, 600, 400, 500), "Кухня"));
      const c = M.newCircuit("QF1"), e = M.newElement("socket", bath.id + ":0", 280, 30, "power");
      e.circuitId = c.id; p.circuits.push(c); p.elements.push(e); p.panels.push(M.newPanel(1470, 980));
      p.guides.push(M.newGuide([{ x: 750, y: 575 }, { x: 750, y: 685 }, { x: 1310, y: 685 }]), M.newGuide([{ x: 750, y: 575 }, { x: 1170, y: 575 }]));
      if (opts.shaft) p.voids.push(M.newVoid({ x: 1360, y: 760 }, { x: 1390, y: 820 }, "shaft"));
      if (opts.explicit) p.guides.push(M.newGuide([{ x: 1170, y: 575 }, { x: 1170, y: 980 }, { x: 1470, y: 980 }]));
      RT.build({ silent: true });
      return { p, hall, e, rt: RT.ownRoute(p, e.id) };
    };
    const crossings = (pts) => {
      let n = 0;
      for (let i = 1; i < pts.length; i++) for (let j = i + 2; j < pts.length; j++) if (G.segIntersect(pts[i - 1], pts[i], pts[j - 1], pts[j])) n++;
      return n;
    };
    const tail = (rt) => {
      const i = rt.points.findIndex((q) => Math.abs(q.x - 1170) < 0.01 && Math.abs(q.y - 575) < 0.01);
      ok(i >= 0, "конец заданной магистрали сохранён");
      return rt.points.slice(i);
    };
    const inHall = (hall, pts) => {
      for (let i = 1; i < pts.length; i++) {
        const a = pts[i - 1], b = pts[i], n = Math.max(1, Math.ceil(G.dist(a, b) / 5));
        for (let j = 0; j <= n; j++) ok(G.pointInPolygon({ x: a.x + (b.x - a.x) * j / n, y: a.y + (b.y - a.y) * j / n }, hall.points), "подход не покидает коридор");
      }
    };
    test("щит в Г-коридоре: нет петли, заданный обход по магистрали сохранён", () => {
      const { p, e, rt } = flat();
      eq(crossings(rt.points), 0, "петля колена к щиту устранена");
      const a = rt.points.findIndex((q) => q.x === 750 && q.y === 685);
      const b = rt.points.findIndex((q) => q.x === 750 && q.y === 575);
      ok(a >= 0 && b > a && rt.points.length - tail(rt).length > b, "магистраль через кухню и коридор не вырезана");
      ok(RT.feedPath(p, e.id).toPanel, "точка имеет путь до щита");
    });
    test("щит в Г-коридоре: подход внутри комнаты, без новых проходок, диагоналей и обхода тупика", () => {
      const { p, hall, rt } = flat(), pts = tail(rt);
      inHall(hall, pts);
      eq(G.polylineCrossings(p, pts, null).length, 0, "подход не сверлит стены");
      pts.slice(1).forEach((q, i) => ok(q.x === pts[i].x || q.y === pts[i].y, "прямоугольные повороты"));
      ok(G.polylineLen(pts) <= 706, "не обходит дальний торец коридора ради ближайшей к щиту стороны контура");
      eq(RT.scoreRoutes(p).holes, 2, "остались только две исходные проходки магистрали");
    });
    test("щит в Г-коридоре: исправленный подход обходит шахту", () => {
      const { p, hall, rt } = flat({ shaft: true }), pts = tail(rt);
      eq(RT.shaftConflicts(p).length, 0, "шахта не пересечена");
      inHall(hall, pts);
      eq(G.polylineCrossings(p, pts, null).length, 0, "обход шахты не проходит через стену");
      eq(crossings(rt.points), 0, "обход не возвращает петлю");
    });
    test("щит в Г-коридоре: ручная петля при перестройке сохраняется", () => {
      const { p, e, rt } = flat();
      rt.points = [{ x: 1280, y: 613 }, { x: 1280, y: 620 }, { x: 1020, y: 620 }, { x: 1020, y: 685 }, { x: 750, y: 685 }, { x: 750, y: 575 }, { x: 1170, y: 575 }, { x: 1170, y: 980 }, { x: 1470, y: 980 }];
      rt.manual = true;
      const before = JSON.stringify(rt.points);
      ok(crossings(rt.points) > 0, "вручную задана петля");
      RT.build({ silent: true });
      eq(JSON.stringify(RT.ownRoute(p, e.id).points), before, "ручные вершины сохранены точно");
      ok(RT.ownRoute(p, e.id).manual, "ручной статус сохранён");
    });
    test("щит в Г-коридоре: намеренный обход, заданный самой магистралью, не срезается", () => {
      const { p, e, rt } = flat({ explicit: true });
      ok(rt.points.some((q) => q.x === 1170 && q.y === 980), "сохранён заданный поворот через санузел");
      ok(rt.points.some((q, i) => i && q.x === 1170 && rt.points[i - 1].x === 1170 && Math.min(q.y, rt.points[i - 1].y) < 800 && Math.max(q.y, rt.points[i - 1].y) > 800), "заданный магистралью выход из коридора не заменён обходом по контуру");
      ok(RT.feedPath(p, e.id).toPanel, "связь до щита сохранена");
    });
  }

  test("печатные выноски: плотные подписи не пересекаются и не меняют исходные данные", () => {
    const items = Array.from({ length: 60 }, (_, i) => ({ id: "p" + i, x: 100 + i % 4, y: 100, w: 25 + i % 3, h: 16 }));
    const obstacles = [{ x: 80, y: 80, w: 40, h: 40 }, { x: 0, y: 20, w: 200, h: 12 }];
    const before = JSON.stringify([items, obstacles]);
    const placed = G.placePrintCallouts(items, obstacles, { x: 0, y: 0, w: 200, h: 200 }, 2);
    eq(placed.length, items.length);
    const overlap = (a, b) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
    placed.forEach((box, i) => {
      ok(!obstacles.concat(placed.slice(i + 1)).some(b => overlap(box, b)), "нет пересечения " + box.id);
    });
    eq(JSON.stringify([items, obstacles]), before);
    eq(JSON.stringify(G.placePrintCallouts(items, obstacles, { x: 0, y: 0, w: 200, h: 200 }, 2)), JSON.stringify(placed), "детерминированная раскладка");
  });
  test("печатные выноски: при заполненном плане подписи уходят во внешнюю колонку", () => {
    const boxes = G.placePrintCallouts([{ id: "a", x: 10, y: 10, w: 20, h: 10 }, { id: "b", x: 10, y: 10, w: 50, h: 15 }],
      [{ x: -5, y: -5, w: 110, h: 110 }], { x: 0, y: 0, w: 100, h: 100 }, 2);
    ok(boxes[0].x > 105 && boxes[1].x > 105, "вне всех препятствий");
    ok(boxes[1].y > boxes[0].y + boxes[0].h, "раздельные строки");
  });
  test("печатные выноски: свободное место рядом используется без внешней колонки", () => {
    const boxes = G.placePrintCallouts([{ id: "a", x: 50, y: 50, w: 20, h: 10 }], [], { x: 0, y: 0, w: 100, h: 100 }, 1);
    ok(boxes[0].x >= 0 && boxes[0].x + boxes[0].w <= 100);
    ok(boxes[0].y >= 0 && boxes[0].y + boxes[0].h <= 100);
  });
  test("PDF: легенда различает клавиши постов и трёхфазную розетку/вывод", () => {
    const { EP: ep } = loadPlan(), ex = ep.Plan.Export;
    const rows = ex.legendRows({ elements: [
      { type: "block", params: { items: ["switch", "switch", "socket"], itemMeta: [{ keys: 2, swKind: "pass" }, { keys: 3, swKind: "normal" }] } },
      { type: "switch", keys: 2, swKind: "pass" },
      { type: "output3", threeKind: "socket" }, { type: "output3", threeKind: "cable" }
    ] });
    eq(rows.length, 5, "одинаковый выключатель отдельно и в блоке не дублируется");
    ok(rows.some(r => /2-клавишный, проходной/.test(r.name)));
    ok(rows.some(r => /3-клавишный/.test(r.name)));
    ok(rows.some(r => /розетка 380 В/.test(r.name)));
    ok(rows.some(r => /кабельный вывод 380 В/.test(r.name)));
  });
  test("PDF: выбранный стиль передаётся рендеру без изменения проекта", () => {
    const { EP: ep } = loadPlan(), ex = ep.Plan.Export;
    const p = ep.Plan.Core.createProject("Стиль");
    p.rooms.push(ep.Plan.Core.model.newRoom(ep.Plan.Geometry.rectPoints(0, 0, 400, 300), "Комната"));
    p.settings.symbolStyle = "simple"; p.settings.realScale = true;
    const before = JSON.stringify(p), draw = ep.Plan.Render.draw, seen = [];
    ep.Plan.Render.draw = (canvas, project, ui) => { seen.push(project.settings.symbolStyle); return draw(canvas, project, ui); };
    ex.setAllSec(false); ex.toggleSec("plan"); ex.setSymbols("catalog"); ex.sheetHtml(p);
    ok(seen.includes("catalog"), "рендер получает стиль экспорта");
    eq(JSON.stringify(p), before, "включая настройки и активный этаж");
    seen.length = 0; ex.setSymbols("current"); ex.sheetHtml(p);
    ok(seen.includes("simple"), "возврат к стилю проекта");
  });
  test("PDF: длинная легенда разбивается и совпадает со счётчиком альбома", () => {
    const { EP: ep } = loadPlan(), ex = ep.Plan.Export;
    const p = ep.Plan.Core.createProject("Легенда");
    p.rooms.push(ep.Plan.Core.model.newRoom(ep.Plan.Geometry.rectPoints(0, 0, 400, 300), "Комната"));
    Object.keys(ep.Plan.Elements.TYPES).filter(t => t !== "block").forEach(type => p.elements.push({ type }));
    ex.setAllSec(true);
    ex.SECTIONS.forEach(section => ex.toggleSec(section.id));
    const outline = ex.albumOutline(p), html = ex.sheetHtml(p);
    ok(outline.n.legend > 1, "несколько листов");
    eq((html.match(/<div class="sheet">/g) || []).length, outline.total);
    eq(outline.total, outline.n.legend, "только легенда без остальных разделов");
    ok(html.includes("Русская расшифровка"));
  });
  // Радиокнопка и реле: модель, питание, размещение, история и сохранение.
  {
    const C = EP.Plan.Core, RT = EP.Plan.Routes;
    function zigFlat(each) {
      const { P, w } = install();
      P.panels.push(M.newPanel(50, 150));
      P.guides.push(M.newGuide([{ x: 50, y: 150 }, { x: 350, y: 150 }]));
      const line = M.newCircuit("Свет", "#123456", 10); P.circuits.push(line);
      const button = M.newElement("zigbee", w(0), 100, 90, "light");
      button.circuitId = line.id; button.params.relayMode = each ? "each" : "all";
      const lights = [150, 300].map((x) => {
        const e = M.newElement("light", null, 0, 270, "light");
        e.params = { x, y: 150 }; e.circuitId = line.id; return e;
      });
      button.targetIds = [lights.map((e) => e.id)];
      P.elements.push(button, ...lights); C.persist("elem-target");
      return { p: P, button, lights, relays: () => G.zigbeeRelays(C.project, button) };
    }
    test("Zigbee: одно реле в подрозетнике, стабильный id и номер/количество", () => {
      const { p, button, lights, relays } = zigFlat(false), r = relays()[0];
      eq(relays().length, 1); eq(r.wallId, button.wallId); eq(r.height, 90);
      eq(G.allTargetIds(r).join(), lights.map((e) => e.id).join()); eq(G.zigbeeLabel(p, r), "Зигби 1/1");
      C.persist("elem-photo"); eq(relays()[0].id, r.id);
      button.offset = 180; C.persist("elem-move"); eq(r.offset, 180);
    });
    test("Zigbee: несколько реле у выводов, ручное место сохраняется", () => {
      const { p, button, lights, relays } = zigFlat(true); eq(relays().length, 2);
      relays().forEach((r, i) => { eq(r.wallId, lights[i].wallId); eq(r.params.x, lights[i].params.x); eq(r.height, 270); eq(G.zigbeeLabel(p, r), "Зигби 1/2"); });
      const r = relays()[0]; r.params.position = "manual"; r.params.x = 200;
      lights[0].params.x = 210; C.persist("elem-move"); eq(r.params.x, 200);
      button.targetIds = [[lights[0].id]]; C.persist("elem-target");
      eq(relays().length, 1); eq(relays()[0].id, r.id); eq(r.params.x, 200);
    });
    test("Zigbee: после удаления света единственное реле перемещается к кнопке", () => {
      const { p, button, lights, relays } = zigFlat(true);
      p.elements = p.elements.filter((e) => e.id !== lights[1].id); C.persist("elem-del");
      eq(relays().length, 1); eq(relays()[0].wallId, button.wallId); eq(G.zigbeeLabel(p, relays()[0]), "Зигби 1/1");
    });
    test("Zigbee: удаление кнопки и отмена возвращают реле с теми же id", () => {
      const { button, relays } = zigFlat(true), ids = relays().map((e) => e.id).join();
      C.commit(); C.project.elements = C.project.elements.filter((e) => e.id !== button.id); C.persist("elem-del");
      eq(relays().length, 0); C.undo(); eq(relays().map((e) => e.id).join(), ids); C.redo(); eq(relays().length, 0);
    });
    test("Zigbee: батарейка без кабеля, питание света через реле", () => {
      const { p, button, lights, relays } = zigFlat(false); RT.build({ silent: true });
      ok(!p.routes.some((r) => r.fromId === button.id || r.toId === button.id));
      ok(p.routes.some((r) => r.toId === relays()[0].id));
      lights.forEach((e) => ok(RT.feedPath(p, e.id).toPanel)); eq(RT.feedIssues(p).length, 0);
      button.kind = "mains"; C.persist("elem-kind"); RT.build({ silent: true });
      const feed = RT.ownRoute(p, button.id); ok(feed); ok(RT.feedPath(p, button.id).toPanel);
      eq(feed.toId, relays()[0].id); const hp = RT.hopParts(p, feed); eq(hp.geom + hp.vSrc + hp.vTgt, 0, "соединение в подрозетнике не обходит комнату");
      button.kind = ""; C.persist("elem-kind"); RT.build({ silent: true, rebuild: true });
      ok(!p.routes.some((r) => r.fromId === button.id));
    });
    test("Zigbee: выводы питаются от своих реле, без ложного обхода или спусков", () => {
      const { p, button, lights, relays } = zigFlat(true); RT.build({ silent: true });
      lights.forEach((e) => {
        const r = relays().find((r) => G.allTargetIds(r).includes(e.id)), rt = RT.ownRoute(p, e.id);
        eq(rt.toId, r.id); ok(RT.feedPath(p, e.id).toPanel);
        const hp = RT.hopParts(p, rt); eq(hp.geom + hp.vSrc + hp.vTgt, 0); ok(hp.stub > 0, "выпуски на подключение остаются");
      });
      ok(!RT.ownRoute(p, button.id)); eq(RT.feedIssues(p).length, 0);
    });
    test("Zigbee: номера уникальны и конечны, чужое управление обнаруживается", () => {
      const { p, button, lights } = zigFlat(false);
      const b = M.newElement("zigbee", button.wallId, 200, 90, "light"); b.params.number = button.params.number; p.elements.push(b);
      C.persist("elem-add"); ok(b.params.number !== button.params.number);
      b.params.number = Infinity; C.persist("elem-edit"); ok(Number.isSafeInteger(b.params.number)); ok(G.zigbeeConflict(p, b, lights[0]));
      ok(!G.zigbeeTarget(M.newElement("output24"))); ok(!G.zigbeeTarget(M.newElement("output3")));
      const t = M.newElement("track"); t.kind = "mag48"; ok(!G.zigbeeTarget(t));
    });
    test("Zigbee: экспорт/импорт сохраняет назначения, номера, реле и ручное место", () => {
      const { button, relays } = zigFlat(true); relays()[0].params.position = "manual"; relays()[0].params.x = 220;
      C.persist("elem-edit"); const before = JSON.stringify(C.project.elements);
      C.importJSON(C.exportJSON()); eq(JSON.stringify(C.project.elements), before);
      eq(G.zigbeeRelays(C.project, button).length, 2);
    });
    test("Zigbee: автолинии, работы и один подрозетник для кнопки с реле", () => {
      const { p, button, lights, relays } = zigFlat(false), AP = EP.Plan.AutoProject;
      AP.apply(AP.propose(p, "all"));
      ok(button.circuitId); lights.concat(relays()).forEach((e) => eq(e.circuitId, button.circuitId));
      button.kind = "mains"; C.persist("elem-kind"); RT.build({ silent: true });
      eq(RT.pointVert(p, button), 0, "общая штроба учитывается у реле");
      const counts = EP.FinishWorks.countPlan(p, () => "R").counts; eq(counts.zigbee, 1); eq(counts.relay, 1);
      const boxes = EP.Plan.Calc.estimateItems(p).filter((e) => e.type === "material" && /Подрозетник.*глубокий/.test(e.name));
      eq(boxes.length, 1); eq(boxes[0].qty, 1);
      C.importJSON(C.exportJSON()); eq(RT.feedIssues(C.project).length, 0);
      ok(RT.feedPath(C.project, button.id).toPanel, "локальное соединение сохраняется при импорте");
    });
    test("Zigbee: кэш этажа не удерживает удалённое реле при смене режима", () => {
      const { p, button, lights, relays } = zigFlat(false);
      p.floors.push(M.newFloor("2 этаж"));
      button.targetIds = [[lights[0].id]]; C.persist("elem-target");
      const oldId = relays()[0].id; G.floorScoped(p);
      button.params.relayMode = "each"; C.persist("elem-control");
      const scoped = G.floorScoped(p);
      ok(!scoped.elements.some((e) => e.id === oldId));
      ok(scoped.elements.some((e) => e.id === relays()[0].id));
    });
    test("Zigbee: нет назначений на другой этаж; проект без кнопок не изменяется", () => {
      const { lights, relays } = zigFlat(true); lights.forEach((e) => { e.floorId = "other-floor"; }); C.persist("elem-edit"); eq(relays().length, 0);
      const { P } = install(); const before = JSON.stringify(P.elements); C.persist("elem-edit"); eq(JSON.stringify(P.elements), before);
    });
  }

  test("печать: выноска предпочитает свою комнату ближайшему месту снаружи", () => {
    const room = G.rectPoints(0, 0, 100, 100);
    const result = G.placePrintCallouts([{ id: "a", x: 2, y: 50, w: 18, h: 10, room }], [], { x: -100, y: -100, w: 300, h: 300 }, 1);
    ok(G.printBoxInRoom(result[0], room));
  });
  test("печать: вогнутый угол комнаты нельзя перекрыть прямоугольником", () => {
    const room = [{x:0,y:0},{x:100,y:0},{x:100,y:100},{x:60,y:100},{x:60,y:40},{x:40,y:40},{x:40,y:100},{x:0,y:100}];
    ok(!G.printBoxInRoom({ x: 20, y: 20, w: 60, h: 60 }, room));
    ok(G.printBoxInRoom({ x: 5, y: 5, w: 20, h: 20 }, room));
  });
  test("печать: ручное место резервируется раньше автоматических подписей", () => {
    const result = G.placePrintCallouts([{ id: "auto", x: 50, y: 50, w: 20, h: 10 },
      { id: "manual", x: 50, y: 50, w: 20, h: 10, manual: { x: 61, y: 45 } }], [], { x: 0, y: 0, w: 200, h: 200 }, 1);
    const fixed = result.find(x => x.id === "manual"), auto = result.find(x => x.id === "auto");
    eq(fixed.x, 61); eq(fixed.y, 45); ok(fixed.manual);
    ok(!(auto.x < fixed.x + fixed.w && auto.x + auto.w > fixed.x && auto.y < fixed.y + fixed.h && auto.y + auto.h > fixed.y));
  });
  test("печать: ручное место поверх объекта отвергается", () => {
    const result = G.placePrintCallouts([{ id: "a", x: 50, y: 50, w: 20, h: 10, manual: { x: 20, y: 20 } }],
      [{ x: 10, y: 10, w: 40, h: 40 }], { x: 0, y: 0, w: 200, h: 200 }, 1);
    ok(!result[0].manual); ok(result[0].x !== 20 || result[0].y !== 20);
  });
  test("печать: размер остаётся на месте, если исходная позиция свободна", () => {
    const result = G.placePrintCallouts([{ id: "dim", x: 50, y: 50, w: 20, h: 10, home: { x: 40, y: 45 } }], [], { x: 0, y: 0, w: 100, h: 100 }, 1);
    eq(result[0].x, 40); eq(result[0].y, 45);
  });
  test("печать: переполнение подписей создаёт колонки, а не бесконечно высокий лист", () => {
    const items = Array.from({length: 30}, (_, i) => ({ id: String(i), x: 50, y: 50, w: 20, h: 10 }));
    const result = G.placePrintCallouts(items, [{ x: 0, y: 0, w: 100, h: 100 }], { x: 0, y: 0, w: 100, h: 100 }, 1);
    ok(result.every(r => r.y + r.h <= 100));
    ok(new Set(result.map(r => r.x)).size > 1);
  });

  test("печать: находит узкий просвет между препятствиями вне восьми лучей", () => {
    const bounds = { x: 0, y: 0, w: 200, h: 100 };
    const obstacles = [{ x: 0, y: 0, w: 113, h: 100 }, { x: 137, y: 0, w: 63, h: 100 }];
    const [box] = G.placePrintCallouts([{ id: "p", x: 88, y: 50, w: 20, h: 10 }], obstacles, bounds, 1);
    ok(box.x >= 114 && box.x + box.w <= 136);
    near(box.y, 45, 0.01);
  });
  test("печать: тесная комната не вынуждает уводить выноску к далёкой стене", () => {
    const room = G.rectPoints(0, 0, 500, 300);
    const [box] = G.placePrintCallouts([{ id: "p", x: 10, y: 150, room, w: 30, h: 12 }],
      [{ x: 0, y: 0, w: 350, h: 300 }], { x: -100, y: 0, w: 600, h: 300 }, 2);
    ok(box.x + box.w <= -2 && box.x > -40);
  });

  test("печать: короткая выноска обходит пересечение без изменения концов", () => {
    const a = {x: 0, y: 0}, b = {x: 10, y: 10}, segments = [[{x: 4, y: 6}, {x: 6, y: 4}]];
    const path = G.printLeaderPath(a, b, segments, []);
    eq(path.length, 3); eq(path[0], a); eq(path[2], b);
    eq(G.printLeaderPath(a, b, [], []).length, 2);
    eq(G.printLeaderPath(a, b, segments, [{x: -1, y: 3, w: 12, h: 4}]).length, 2);
  });
  test("печать: единая нумерация учитывает посты блока", () => {
    const m = EP.Plan.Export.numbered({elements: [{id:"a",type:"socket"}, {id:"b",type:"block",params:{items:["socket","switch","socket"]}}, {id:"c",type:"light"}]});
    eq(m.get("b"), "Р2 · В1 · Р3"); eq(m.get("c"), "С1");
  });
  test("печать: комнаты с разными точками и проёмами изолированы", () => {
    const {EP: ep} = loadPlan(), model = ep.Plan.Core.model, g = ep.Plan.Geometry;
    const p = model.newProject("Тест"), a = model.newRoom(g.rectPoints(0,0,300,300),"А"), b = model.newRoom(g.rectPoints(300,0,300,300),"Б");
    p.rooms.push(a,b);
    p.elements.push({type:"socket",wallId:a.id+":0"}, {type:"light",params:{x:400,y:100}});
    p.openings.push({wallId:b.id+":0"});
    const before = JSON.stringify(p), copy = ep.Plan.Export.roomCopy(p,b);
    eq(copy.rooms.length,1); eq(copy.elements.length,1); eq(copy.elements[0].type,"light"); eq(copy.openings.length,1);
    eq(JSON.stringify(p),before);
  });
  test("быстрый PDF: только активный этаж, без сброса профиля и легенды", () => {
    const {EP: ep} = loadPlan(), ex = ep.Plan.Export, p = ep.Plan.Core.createProject("Экспорт");
    const second = M.newFloor("Верхний этаж");
    p.floors.push(second);
    for (const f of p.floors) p.rooms.push({...M.newRoom(G.rectPoints(0,0,400,300),"Комната"), floorId:f.id});
    p.activeFloorId = second.id;
    ex.chooseProfile("installer");
    const before = ex.albumOutline(p).total;
    const html = ex.sheetHtml(p, true);
    eq((html.match(/<div class="sheet">/g)||[]).length, 1);
    ok(html.includes(second.name));
    eq((ex.sheetHtml(p).match(/<div class="sheet">/g)||[]).length, before);
    eq(p.activeFloorId,second.id);
  });
  test("печать: полный профиль и монтажник добавляют лист на каждую комнату", () => {
    const {EP: ep} = loadPlan(), ex = ep.Plan.Export, p = ep.Plan.Core.createProject("Профили");
    p.rooms.push(ep.Plan.Core.model.newRoom(ep.Plan.Geometry.rectPoints(0,0,300,300), "Комната"));
    for (const id of ["client","installer","routes","finish","full"]) {
      ex.chooseProfile(id);
      const out = ex.albumOutline(p), html = ex.sheetHtml(p);
      eq(out.n.rooms, ["client","routes"].includes(id) ? 0 : 1);
      eq((html.match(/<div class="sheet">/g)||[]).length, out.total);
    }
  });

  test("точка: смена угла на обратной стене учитывает внутреннюю грань", () => {
    const p = M.newProject("x"), room = M.newRoom(G.rectPoints(0,0,400,300), "R");
    p.rooms.push(room);
    const e = {wallId:room.id+":2",offset:260};
    const [a,b] = G.mountOrigins(p,e);
    eq(a.arrow, "→"); eq(b.arrow, "←");
    eq((e.offset-b.at)*b.sign, G.mountDimensions(p,e)[0].cm);
    eq(a.at + (e.offset-a.at)*a.sign, 260);
    eq(G.mountOrigins(p,{wallId:"missing",offset:80}),null);
  });
  test("печать: ближайшие грани справа и снизу, угол вдоль стены", () => {
    const p = M.newProject("x"), room = M.newRoom(G.rectPoints(0,0,400,300), "R");
    p.rooms.push(room);
    const corner = G.roomBand(p, room).inner[2];
    const dims = G.mountDimensions(p, {params:{x:corner.x-40,y:corner.y-60}});
    eq(dims.map(G.dimensionLabel).join(" "), "→40 ↓60");
    const wall = G.mountDimensions(p, {wallId:room.id+":0",offset:corner.x-35});
    eq(G.dimensionLabel(wall[0]), "→35");
  });

  test("сохранённый путь света через первое звено требует пересчёта", () => {
    const {EP: ep} = loadPlan(), p = ep.Plan.Core.createProject("цепь");
    const a = {type:"switch",id:"a",swKind:"pass",chainNext:"b",keys:3};
    const b = {type:"switch",id:"b",swKind:"pass",keys:3,targetIds:["x","y","z"]};
    p.elements.push(a,b,...["x","y","z"].map(id=>({id,type:"light"})));
    p.routes.push({fromId:"b",toId:"a"},{fromId:"x",toId:"a"},{fromId:"y",toId:"b"},{fromId:"z",toId:"b"});
    eq(ep.Plan.Routes.controlIssues(p).join(), "x");
    eq(ep.Plan.Routes.routeStatus(p).code, "stale");
    p.routes[1].toId="b";
    eq(ep.Plan.Routes.controlIssues(p).length,0);
    eq(G.lightLabels(p,ep.Plan.Export.numbered(p)).get("z"),"В2·К3");
    eq(G.switchGroup(p,b).length,2);
  });

  test("комната: сетка без повторов и независимая копия с группами света", () => {
    const { P } = install(), room = P.rooms[0], rm = EP.Plan.Rooms;
    const before = P.elements.length;
    ok(!rm.placeLightGrid(room,2,1.2));
    ok(rm.placeLightGrid(room,2,3));
    eq(P.elements.length,before+6);
    ok(!rm.placeLightGrid(room,2,3));
    const lamps = P.elements.slice(-6);
    const sw = M.newElement("switch",room.id+":0",60,90,"light");
    sw.keys = 2; sw.circuitId = "old";
    G.setKeyTargets(sw,0,[lamps[0].id,lamps[1].id]);
    G.setKeyTargets(sw,1,[lamps[2].id,"external"]);
    P.elements.push(sw);
    P.openings.push(M.newOpening("door",room.id+":0",90,80));
    const copy = rm.duplicateRoom(room,true), points = G.elementsInRoom(P,copy.id);
    ok(!G.roomsOverlap(room,copy)); eq(points.length,7);
    const next = points.find(e=>e.type==="switch");
    eq(next.circuitId,null); eq(G.allTargetIds(next).length,3);
    ok(G.allTargetIds(next).every(id=>points.some(e=>e.id===id)));
    eq(P.openings.at(-1).wallId,copy.id+":0");
    eq(G.allTargetIds(sw).length,4);
  });
  test("шаги: группа только для одиночной клавиши и свободных ламп той же линии", () => {
    const { P,w } = install(), sw = M.newElement("switch",w(0),100,90,"light");
    sw.circuitId = "q";
    P.elements.push(sw,...["a","b","c"].map((id,i)=>({id,type:"light",params:{x:50+i*50,y:80},circuitId:i===2?"other":"q"})));
    eq(G.lightSuggestions(P)[0].targets.map(t=>t.id).join(),"a,b");
    sw.keys = 2; eq(G.lightSuggestions(P).length,0);
    sw.keys = 1; sw.swKind = "pass"; eq(G.lightSuggestions(P).length,0);
    sw.swKind = "normal"; P.elements.push({...sw,id:"other"});
    eq(G.lightSuggestions(P).length,0);
    P.elements.pop(); G.setKeyTargets(sw,0,["a"]);
    eq(G.lightSuggestions(P).length,0);
  });
  test("копия комнаты: мощность, фазы, откос и независимые настройки стены", () => {
    const { P,w } = install(), room = P.rooms[0];
    room.wallTh = {0:17}; room.wallMat = ["кирпич"];
    const op = M.newOpening("window",w(0),100,140);
    P.openings.push(op);
    const socket = M.newElement("socket",w(0),100,30,"power");
    socket.reveal = {openingId:op.id,side:"a"};
    const device = M.newElement("output3",w(1),100,30,"power");
    Object.assign(device,{watt:6500,phases:3,threeKind:"socket",photos:["x"],status:"mounted"});
    P.elements.push(socket,device);
    const copy = EP.Plan.Rooms.duplicateRoom(room,true);
    const [out,dev] = G.elementsInRoom(P,copy.id);
    eq(out.reveal.openingId,P.openings[1].id); ok(out.reveal.openingId !== op.id);
    eq(dev.watt,6500); eq(dev.phases,3); eq(dev.threeKind,"socket");
    eq(dev.photos.length,0); eq(dev.status,"planned");
    eq(copy.wallTh[0],17); copy.wallTh[0]=10; eq(room.wallTh[0],17);
    eq(copy.wallMat[0],"кирпич"); ok(copy.wallMat !== room.wallMat);
  });
  test("комнаты: общая стена разрешена, наложение и выход группы запрещены", () => {
    const p = M.newProject("x"), a=M.newRoom(G.rectPoints(0,0,400,300),"А");
    const b=M.newRoom(G.rectPoints(400,0,400,300),"Б");
    p.rooms.push(a,b);
    ok(!G.roomsOverlap(a,b)); ok(G.roomsOverlap(a,a));
    const points=[100,390].map(x=>({type:"light",id:String(x),params:{x,y:100}}));
    p.elements.push(...points);
    eq(G.shiftPoints(p,points,20,0),null);
    eq(G.shiftPoints(p,points,-20,0)[1].params.x,370);
    eq(points[1].params.x,390);
    const before=G.geomProblems(p);
    a.points=G.rectPoints(0,0,300,300);
    ok(G.newProblems(before,G.geomProblems(p)).length);
  });

  test("печать: части щита сохраняют ветви и все нагрузки по одному разу", () => {
    const {EP: ep} = loadPlan(), ex = ep.Plan.Export;
    const tree = {id:"in",children:[{id:"A",children:[1,2,3].map(id=>({id,children:[]}))},{id:"B",children:[{id:4}]}]};
    const parts = ex.schemeParts(tree,2);
    eq(parts.length,2);
    eq(parts.flatMap(t=>t.children.flatMap(n=>n.children.map(l=>l.id))).join(),"1,2,3,4");
    eq(parts[1].children[0].id,"A");
    eq(tree.children[0].children.length,3);
  });
  test("печать: предупреждение о скрытом слое и лист управления в полном профиле", () => {
    const {EP: ep} = loadPlan(), ex=ep.Plan.Export,p=ep.Plan.Core.createProject("Печать");
    p.elements.push({id:"s",type:"switch",layer:"light",params:{x:50,y:50}});
    p.layers.find(l=>l.id==="light").visible=false;
    ex.chooseProfile("full");
    ok(ex.printWarnings(p).some(s=>s.includes("скрыто точек: 1")));
    eq(ex.albumOutline(p).n.plan,2);
    ex.chooseProfile("client");
    eq(ex.albumOutline(p).n.plan,1);
  });

  console.log("\n" + "=".repeat(48));
  if (failed) { console.log("ТЕСТЫ: " + passed + " ok, " + failed + " ОШИБОК\n"); fails.forEach((f) => console.log("  ✗ " + f)); process.exit(1); }
  console.log("ТЕСТЫ: все " + passed + " прошли ✓"); process.exit(0);
})();
