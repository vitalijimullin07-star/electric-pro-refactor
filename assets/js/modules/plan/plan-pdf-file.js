/* Готовый PDF в браузере: страницы последовательно, SVG-чертежи остаются векторными.
   Библиотеки и шрифт локальные, загружаются только по запросу экспорта. */
(() => {
  "use strict";
  const BASE = "/assets/js/vendor/pdf/";
  let deps;
  const script = (name) => new Promise((resolve, reject) => {
    const el = document.createElement("script"); el.src = BASE + name;
    el.onload = resolve; el.onerror = () => { el.remove(); reject(new Error("Не удалось загрузить модуль PDF. Проверь подключение и повтори.")); };
    document.head.appendChild(el);
  });
  async function libraries() {
    if (!deps) deps = (async () => {
      if (!window.jspdf) await script("jspdf-4.2.1.min.js");
      if (!window.jspdf.jsPDF.API.svg) await script("svg2pdf.js-2.9.0.min.js");
      if (!window.html2canvas) await script("html2canvas-1.4.1.min.js");
      const response = await fetch(BASE + "DejaVuSans.ttf");
      if (!response.ok) throw new Error("Не удалось загрузить русский шрифт PDF.");
      const bytes = new Uint8Array(await response.arrayBuffer());
      let binary = "";
      for (let i = 0; i < bytes.length; i += 8192) binary += String.fromCharCode.apply(null, bytes.subarray(i, i + 8192));
      return btoa(binary);
    })().catch((e) => { deps = null; throw e; });
    return deps;
  }
  const tick = () => new Promise((resolve) => setTimeout(resolve, 0));
  function check(signal) { if (signal && signal.aborted) throw new DOMException("Отменено", "AbortError"); }
  // svg2pdf понимает clipPath; маски дверных проёмов плана — белый прямоугольник
  // минус чёрные четырёхугольники — переводим в равнозначный evenodd-контур.
  function openingClips(svg) {
    svg.querySelectorAll("mask[id]").forEach((mask) => {
      const rect = mask.querySelector("rect"), hole = mask.querySelector("path");
      if (!rect || !hole) throw new Error("Неизвестный вид маски на чертеже. Используй отдельную кнопку «Печать».");
      const x = Number(rect.getAttribute("x")), y = Number(rect.getAttribute("y"));
      const w = Number(rect.getAttribute("width")), h = Number(rect.getAttribute("height"));
      const clip = svg.ownerDocument.createElementNS(svg.namespaceURI, "clipPath");
      const id = mask.id + "-pdf"; clip.id = id; clip.setAttribute("clipPathUnits", "userSpaceOnUse");
      const path = svg.ownerDocument.createElementNS(svg.namespaceURI, "path");
      path.setAttribute("d", `M${x} ${y}h${w}v${h}h${-w}Z ` + hole.getAttribute("d"));
      path.setAttribute("clip-rule", "evenodd"); path.setAttribute("fill-rule", "evenodd"); clip.appendChild(path);
      mask.parentNode.insertBefore(clip, mask);
      svg.querySelectorAll("[mask]").forEach((node) => {
        if (node.getAttribute("mask") === "url(#" + mask.id + ")") { node.removeAttribute("mask"); node.setAttribute("clip-path", "url(#" + id + ")"); }
      });
      mask.remove();
    });
  }
  async function create(html, size, options) {
    const o = options || {}, font = await libraries(); check(o.signal);
    const doc = new window.jspdf.jsPDF({ unit: "mm", format: [size.w, size.h], orientation: "landscape", compress: true, putOnlyUsedFonts: true });
    doc.addFileToVFS("DejaVuSans.ttf", font);
    doc.addFont("DejaVuSans.ttf", "DejaVuSans", "normal");
    doc.setFont("DejaVuSans");
    const frame = document.createElement("iframe");
    frame.setAttribute("aria-hidden", "true"); frame.tabIndex = -1;
    frame.style.cssText = "position:fixed;left:-20000px;top:0;border:0;pointer-events:none;width:" + (size.w * 96 / 25.4) + "px;height:" + (size.h * 96 / 25.4) + "px";
    document.body.appendChild(frame);
    try {
      const fd = frame.contentDocument; fd.open(); fd.write(html); fd.close();
      await fd.fonts.ready;
      const pages = Array.from(fd.querySelectorAll(".sheet")).map((page) => page.outerHTML);
      const head = fd.head.innerHTML;
      if (!pages.length) throw new Error("В выбранных разделах нет листов.");
      for (let i = 0; i < pages.length; i++) {
        check(o.signal); if (o.progress) o.progress(i + 1, pages.length); await tick();
        fd.open(); fd.write("<!doctype html><html><head>" + head + "</head><body>" + pages[i] + "</body></html>"); fd.close();
        await fd.fonts.ready; frame.contentWindow.scrollTo(0, 0);
        const page = fd.querySelector(".sheet"), box = page.getBoundingClientRect();
        const vectors = Array.from(page.querySelectorAll("svg")).filter((svg) => !svg.parentElement.closest("svg"));
        // Текст/таблицы/штамп — 192 dpi на A4, ограничение памяти для A0.
        const scale = Math.min(2, Math.sqrt(12000000 / (box.width * box.height)));
        // SVG уже выводится векторно. Не клонируем тысячи его узлов при снимке штампа.
        const placeholders = vectors.map(svg => {
          const slot = svg.cloneNode(false), rect = svg.getBoundingClientRect();
          slot.style.width = rect.width + "px"; slot.style.height = rect.height + "px";
          slot.style.visibility = "hidden"; svg.replaceWith(slot); return slot;
        });
        const canvas = await window.html2canvas(page, { scale, backgroundColor: "#ffffff", logging: false,
          windowWidth: Math.ceil(box.width), windowHeight: Math.ceil(box.height), scrollX: 0, scrollY: 0,
        });
        placeholders.forEach((slot,index) => slot.replaceWith(vectors[index]));
        check(o.signal);
        if (i) doc.addPage([size.w, size.h], "landscape");
        if (o.mono) {
          const ctx = canvas.getContext("2d");
          for (let y = 0; y < canvas.height; y += 256) {
            const strip = ctx.getImageData(0, y, canvas.width, Math.min(256, canvas.height - y));
            const a = strip.data;
            for (let j = 0; j < a.length; j += 4) {
              a[j] = a[j + 1] = a[j + 2] = Math.round(a[j] * 0.213 + a[j + 1] * 0.715 + a[j + 2] * 0.072);
            }
            ctx.putImageData(strip, 0, y);
          }
        }
        doc.addImage(canvas.toDataURL("image/png"), "PNG", 0, 0, size.w, size.h, undefined, "FAST");
        canvas.width = canvas.height = 1;
        for (const svg of vectors) {
          check(o.signal);
          const rect = svg.getBoundingClientRect(); if (!rect.width || !rect.height) continue;
          // svg2pdf использует шрифт с тем же именем, что зарегистрировано выше.
          openingClips(svg);
          const props = ["fill", "fill-opacity", "fill-rule", "stroke", "stroke-width", "stroke-opacity", "stroke-dasharray", "stroke-linecap", "stroke-linejoin", "opacity", "display", "visibility", "font-size", "font-weight", "font-style", "text-anchor", "dominant-baseline"];
          [svg].concat(Array.from(svg.querySelectorAll("*"))).forEach((node) => {
            const css = frame.contentWindow.getComputedStyle(node);
            props.forEach((key) => { let value = css.getPropertyValue(key);
              if (o.mono && (key === "fill" || key === "stroke")) {
                value = value.replace(/rgba?\((\d+), (\d+), (\d+)(, [\d.]+)?\)/g, (_, r, g, b, alpha) => {
                  const grey = Math.round(r * 0.213 + g * 0.715 + b * 0.072);
                  return (alpha ? "rgba(" : "rgb(") + [grey, grey, grey].join(",") + (alpha || "") + ")";
                });
              }
              if (value) node.style.setProperty(key, value); });
          });
          svg.querySelectorAll("text,tspan").forEach((t) => { t.style.fontFamily = "DejaVuSans"; t.style.fontWeight = "normal"; t.style.fontStyle = "normal"; t.style.setProperty("stroke", "none", "important"); });
          await doc.svg(svg, { x: (rect.left - box.left) * size.w / box.width, y: (rect.top - box.top) * size.h / box.height,
            width: rect.width * size.w / box.width, height: rect.height * size.h / box.height, loadExternalStyleSheets: false });
        }
      }
      check(o.signal); return doc.output("blob");
    } finally { frame.remove(); }
  }
  window.EP.Plan.PdfFile = { create };
})();
