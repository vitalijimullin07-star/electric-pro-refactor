# PDF dependencies

Locally vendored UMD distributions from npm (MIT licenses alongside):

- jspdf 4.2.1 — package dist/jspdf.umd.min.js
- svg2pdf.js 2.9.0 — package dist/svg2pdf.umd.min.js
- html2canvas 1.4.1 — package dist/html2canvas.min.js

Downloaded from https://registry.npmjs.org/ using the exact versions above.
DejaVuSans.ttf from Debian fonts-dejavu-core; copyright/license in DejaVu-LICENSE.txt.

Loaded on demand by plan-pdf-file.js. No CDN or remote PDF service. SVG drawings
are vector; HTML tables and page furniture are rasterized one page at a time.
Page dimensions are preserved. HTML raster resolution is bounded to 12 MP per page.
