(function () {
  "use strict";

  function pageDoc(accent, inner) {
    return (
      '<svg viewBox="0 0 34 34" aria-hidden="true">' +
      '<path d="M9 3h11l6 6v22a1 1 0 0 1-1 1H9a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1Z" fill="#fff" stroke="' + accent + '" stroke-width="1.6"/>' +
      '<path d="M20 3v6h6" fill="none" stroke="' + accent + '" stroke-width="1.6" stroke-linejoin="round"/>' +
      inner +
      "</svg>"
    );
  }

  function badge(accent, label) {
    var fs = label.length > 2 ? 8.5 : 11;
    return (
      '<svg viewBox="0 0 34 34" aria-hidden="true">' +
      '<rect x="2.5" y="2.5" width="29" height="29" rx="6.5" fill="' + accent + '"/>' +
      '<text x="17" y="21.5" font-family="Inter, sans-serif" font-size="' + fs + '" font-weight="700" fill="#fff" text-anchor="middle">' + label + "</text>" +
      "</svg>"
    );
  }

  var BLUE = "#3478E5";
  var GREEN = "#25B865";
  var RED = "#F45A43";
  var PURPLE = "#7c4dff";
  var HELP = "#1789E8";
  var GRAY = "#7a8493";

  var ICONS = {
    edit: pageDoc(BLUE, '<path d="M12 23l8-8 2 2-8 8h-2v-2Z" fill="' + BLUE + '"/><path d="M20 13l2 2" stroke="' + BLUE + '" stroke-width="1.6"/>'),
    read: pageDoc(GREEN, '<path d="M13 14h8M13 18h8M13 22h5" stroke="' + GREEN + '" stroke-width="1.8" stroke-linecap="round"/><circle cx="22" cy="22" r="3.4" fill="none" stroke="' + GREEN + '" stroke-width="1.6"/><path d="M24 24l3 3" stroke="' + GREEN + '" stroke-width="1.6" stroke-linecap="round"/>'),
    compress: pageDoc(RED, '<path d="M13 16h8M13 20h8" stroke="' + RED + '" stroke-width="1.8" stroke-linecap="round"/><path d="M17 12l-2 2 2 2M17 24l-2-2 2-2" stroke="' + RED + '" stroke-width="1.6" fill="none" stroke-linecap="round" stroke-linejoin="round"/>'),
    "compress-offline": pageDoc(PURPLE, '<path d="M12 21l9-9 2 2-9 9h-2v-2Z" fill="' + PURPLE + '"/><path d="M21 12l2 2" stroke="' + PURPLE + '" stroke-width="1.6"/><path d="M11 24h12" stroke="' + PURPLE + '" stroke-width="1.6"/>'),
    merge: pageDoc(BLUE, '<path d="M12 22V12l5 4 5-4v10" fill="none" stroke="' + BLUE + '" stroke-width="1.8" stroke-linejoin="round"/><path d="M14 19h6" stroke="' + BLUE + '" stroke-width="1.8" stroke-linecap="round"/>'),
    crop: pageDoc(GREEN, '<path d="M12 12h10M12 12v10" fill="none" stroke="' + GREEN + '" stroke-width="1.8" stroke-linecap="round"/><path d="M22 22H12M22 22V12" fill="none" stroke="' + GREEN + '" stroke-width="1.8" stroke-linecap="round"/>'),
    highlight: pageDoc(RED, '<path d="M12 12l3 3 7-7 0 0-3-3-7 7Z" fill="' + RED + '"/><path d="M21 7l2 2" stroke="' + RED + '" stroke-width="1.6"/><path d="M12 22h10" stroke="' + RED + '" stroke-width="1.8" stroke-linecap="round"/>'),
    annotate: pageDoc(HELP, '<path d="M12 13h10v7H17l-3 3v-3h-2Z" fill="none" stroke="' + HELP + '" stroke-width="1.7" stroke-linejoin="round"/><path d="M14 16h6M14 19h4" stroke="' + HELP + '" stroke-width="1.5" stroke-linecap="round"/>'),
    unlock: pageDoc(PURPLE, '<rect x="11" y="16" width="12" height="9" rx="1.5" fill="none" stroke="' + PURPLE + '" stroke-width="1.7"/><path d="M13.5 16v-2a3.5 3.5 0 0 1 6.5-1.6" fill="none" stroke="' + PURPLE + '" stroke-width="1.7" stroke-linecap="round"/><circle cx="17" cy="20.5" r="1.3" fill="' + PURPLE + '"/>'),
    split: pageDoc(BLUE, '<path d="M17 11v12M11 12h4v10h-4zM19 12h4v10h-4z" fill="none" stroke="' + BLUE + '" stroke-width="1.6" stroke-linejoin="round"/>'),
    flatten: pageDoc(GREEN, '<path d="M12 14h10M12 18h10M12 22h10" stroke="' + GREEN + '" stroke-width="1.6" stroke-linecap="round"/><path d="M17 10l-2 2 2 2" fill="none" stroke="' + GREEN + '" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>'),
    pagenum: pageDoc(GRAY, '<text x="17" y="21" font-family="Inter, sans-serif" font-size="10" font-weight="700" fill="' + GRAY + '" text-anchor="middle">#</text>'),
    extract: pageDoc(BLUE, '<path d="M12 16h7M18 13l2 3-2 3" fill="none" stroke="' + BLUE + '" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/><path d="M11 23h12" stroke="' + BLUE + '" stroke-width="1.7" stroke-linecap="round"/>'),
    rotate: pageDoc(GREEN, '<path d="M22 14a7 7 0 1 0 1 6" fill="none" stroke="' + GREEN + '" stroke-width="1.7" stroke-linecap="round"/><path d="M22 10v4h-4" fill="none" stroke="' + GREEN + '" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>'),
    delete: pageDoc(RED, '<path d="M12 13h10M14 13v9h6v-9" fill="none" stroke="' + RED + '" stroke-width="1.7" stroke-linejoin="round"/><path d="M16.5 16v4M19.5 16v4" stroke="' + RED + '" stroke-width="1.5" stroke-linecap="round"/>'),
    addpages: pageDoc(PURPLE, '<path d="M17 13v10M12 18h10" stroke="' + PURPLE + '" stroke-width="1.9" stroke-linecap="round"/>'),
    sign: pageDoc(HELP, '<path d="M11 23c2-2 3-6 6-8s6-1 7-3" fill="none" stroke="' + HELP + '" stroke-width="1.8" stroke-linecap="round"/><path d="M21 12l3-3 1 1-3 3" fill="none" stroke="' + HELP + '" stroke-width="1.6" stroke-linejoin="round"/>'),
    fill: pageDoc(BLUE, '<rect x="11" y="12" width="12" height="10" rx="1.5" fill="none" stroke="' + BLUE + '" stroke-width="1.7"/><path d="M13 15l1.5 1.5L18 14" fill="none" stroke="' + BLUE + '" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>'),
    createfill: pageDoc(GREEN, '<rect x="11" y="12" width="12" height="10" rx="1.5" fill="none" stroke="' + GREEN + '" stroke-width="1.7"/><path d="M11 16h12M15 12v10" stroke="' + GREEN + '" stroke-width="1.5"/>'),

    "pdf-word": badge("#2b579a", "W"),
    "pdf-png": badge("#25B865", "PNG"),
    "pdf-jpg": badge("#F45A43", "JPG"),
    "pdf-excel": badge("#217346", "X"),
    "pdf-ppt": badge("#D24726", "PPT"),
    "pdf-pptx": badge("#D24726", "PPT"),
    "pdf-psd": badge("#1fb6ff", "Ps"),
    "pdf-text": badge("#7a8493", "TXT"),
    heic: badge("#5b9bff", "HEIC"),
    excel: badge("#217346", "XLS"),
    xls: badge("#217346", "XLS"),
    xlsx: badge("#217346", "XLS"),
    word: badge("#2b579a", "DOC"),
    txt: badge("#7a8493", "TXT"),
    image: badge("#25B865", "IMG"),
    html: badge("#e35b2b", "HTM"),
    jpg: badge("#F45A43", "JPG"),
    png: badge("#25B865", "PNG"),
    ppt: badge("#D24726", "PPT"),
    pptx: badge("#D24726", "PPT")
  };

  function card(tool) {
    var el = document.createElement("article");
    el.className = "tool-card";
    el.innerHTML =
      '<span class="tool-icon">' + (ICONS[tool.icon] || "") + "</span>" +
      '<h3 class="tool-title">' + tool.title + "</h3>" +
      '<p class="tool-desc">' + tool.description + "</p>" +
      '<a class="tool-btn" href="' + (tool.href || "#") + '">' + tool.buttonText + "</a>";
    return el;
  }

  // Map landing page tool title/section to backend tool id.
  function toolHref(t) {
    var map = {
      "Edit PDF": "crop",
      "Read PDF": "pdf-to-text",
      "Compress PDF": "compress",
      "Compress PDF Offline": "compress",
      "Merge PDF": "merge",
      "Crop PDF": "crop",
      "Highlight PDF": "highlight",
      "Annotate PDF": "annotate",
      "Unlock PDF": "unlock",
      "Split PDF": "split",
      "Flatten PDF": "flatten",
      "Number PDF Pages": "number",
      "PDF to Word": "pdf-to-word",
      "PDF to PNG": "pdf-to-png",
      "PDF to JPG": "pdf-to-jpg",
      "PDF to Excel": "pdf-to-excel",
      "PDF to PPT": "pdf-to-ppt",
      "PDF to PPTX": "pdf-to-pptx",
      "PDF to PSD": "pdf-to-pptx",
      "PDF to Text": "pdf-to-text",
      "HEIC to PDF": "heic-to-pdf",
      "Excel to PDF": "excel-to-pdf",
      "XLS to PDF": "excel-to-pdf",
      "XLSX to PDF": "excel-to-pdf",
      "Word to PDF": "word-to-pdf",
      "TXT to PDF": "html-to-pdf",
      "Image to PDF": "image-to-pdf",
      "HTML to PDF": "html-to-pdf",
      "JPG to PDF": "jpg-to-pdf",
      "PNG to PDF": "png-to-pdf",
      "PPT to PDF": "ppt-to-pdf",
      "PPTX to PDF": "pptx-to-pdf",
      "Extract PDF": "extract",
      "Rotate PDF": "rotate",
      "Delete PDF Pages": "delete",
      "Add Pages to PDF": "add-pages",
      "Sign PDF": "sign",
      "Fill out PDF": "fill",
      "Create fillable PDF": "create-fillable"
    };
    var id = map[t.title];
    return id ? "tool.html?tool=" + encodeURIComponent(id) : t.href || "#";
  }

  var CATEGORIES = {
    edit: [
      { title: "Edit PDF", description: "Edit text and images in PDF files.", icon: "edit", buttonText: "Edit Now", href: "#edit" },
      { title: "Read PDF", description: "Read and view PDF files online.", icon: "read", buttonText: "Read Now", href: "#edit" },
      { title: "Compress PDF", description: "Reduce PDF file size online.", icon: "compress", buttonText: "Compress Now", href: "#edit" },
      { title: "Compress PDF Offline", description: "Compress PDF with the desktop app.", icon: "compress-offline", buttonText: "Compress Now", href: "#edit" },
      { title: "Merge PDF", description: "Merge multiple PDFs into one file.", icon: "merge", buttonText: "Merge Now", href: "#edit" },
      { title: "Crop PDF", description: "Crop pages of your PDF document.", icon: "crop", buttonText: "Crop Now", href: "#edit" },
      { title: "Highlight PDF", description: "Highlight text in PDF files.", icon: "highlight", buttonText: "Highlight Now", href: "#edit" },
      { title: "Annotate PDF", description: "Add notes and comments to PDF.", icon: "annotate", buttonText: "Annotate Now", href: "#edit" },
      { title: "Unlock PDF", description: "Remove password from PDF files.", icon: "unlock", buttonText: "Unlock Now", href: "#edit" },
      { title: "Split PDF", description: "Split PDF into multiple files.", icon: "split", buttonText: "Split Now", href: "#edit" },
      { title: "Flatten PDF", description: "Flatten PDF annotations and forms.", icon: "flatten", buttonText: "Flatten Now", href: "#edit" },
      { title: "Number PDF Pages", description: "Add page numbers to your PDF.", icon: "pagenum", buttonText: "Add Now", href: "#edit" }
    ],
    from: [
      { title: "PDF to Word", description: "Convert PDF to Word documents.", icon: "pdf-word", buttonText: "Convert Now", href: "#from" },
      { title: "PDF to PNG", description: "Convert PDF pages to PNG images.", icon: "pdf-png", buttonText: "Convert Now", href: "#from" },
      { title: "PDF to JPG", description: "Convert PDF pages to JPG images.", icon: "pdf-jpg", buttonText: "Convert Now", href: "#from" },
      { title: "PDF to Excel", description: "Convert PDF to Excel spreadsheets.", icon: "pdf-excel", buttonText: "Convert Now", href: "#from" },
      { title: "PDF to PPT", description: "Convert PDF to PowerPoint slides.", icon: "pdf-ppt", buttonText: "Convert Now", href: "#from" },
      { title: "PDF to PPTX", description: "Convert PDF to PPTX presentations.", icon: "pdf-pptx", buttonText: "Convert Now", href: "#from" },
      { title: "PDF to PSD", description: "Convert PDF to PSD design files.", icon: "pdf-psd", buttonText: "Convert Now", href: "#from" },
      { title: "PDF to Text", description: "Convert PDF to plain text files.", icon: "pdf-text", buttonText: "Convert Now", href: "#from" }
    ],
    to: [
      { title: "HEIC to PDF", description: "Convert HEIC photos to PDF.", icon: "heic", buttonText: "Convert Now", href: "#to" },
      { title: "Excel to PDF", description: "Convert Excel files to PDF.", icon: "excel", buttonText: "Convert Now", href: "#to" },
      { title: "XLS to PDF", description: "Convert XLS spreadsheets to PDF.", icon: "xls", buttonText: "Convert Now", href: "#to" },
      { title: "XLSX to PDF", description: "Convert XLSX files to PDF.", icon: "xlsx", buttonText: "Convert Now", href: "#to" },
      { title: "Word to PDF", description: "Convert Word documents to PDF.", icon: "word", buttonText: "Convert Now", href: "#to" },
      { title: "TXT to PDF", description: "Convert text files to PDF.", icon: "txt", buttonText: "Convert Now", href: "#to" },
      { title: "Image to PDF", description: "Convert images to PDF files.", icon: "image", buttonText: "Convert Now", href: "#to" },
      { title: "HTML to PDF", description: "Convert webpages to PDF.", icon: "html", buttonText: "Convert Now", href: "#to" },
      { title: "JPG to PDF", description: "Convert JPG images to PDF.", icon: "jpg", buttonText: "Convert Now", href: "#to" },
      { title: "PNG to PDF", description: "Convert PNG images to PDF.", icon: "png", buttonText: "Convert Now", href: "#to" },
      { title: "PPT to PDF", description: "Convert PowerPoint to PDF.", icon: "ppt", buttonText: "Convert Now", href: "#to" },
      { title: "PPTX to PDF", description: "Convert PPTX presentations to PDF.", icon: "pptx", buttonText: "Convert Now", href: "#to" }
    ]
  };

  Object.keys(CATEGORIES).forEach(function (key) {
    var grid = document.querySelector('.tool-grid[data-category="' + key + '"]');
    if (!grid) return;
    CATEGORIES[key].forEach(function (tool) {
      tool.href = toolHref(tool);
      grid.appendChild(card(tool));
    });
  });

  // Make the static "manage" and "sign" cards link to tool pages too.
  document.querySelectorAll(".tool-card .tool-btn").forEach(function (btn) {
    var href = btn.getAttribute("href");
    if (href && href.indexOf("tool.html?tool=") === 0) return;
    // Static cards (Extract, Rotate, Delete, Add, Sign, Fill, Create) get real links.
    var titleEl = btn.closest(".tool-card").querySelector(".tool-title");
    if (!titleEl) return;
    var id = toolIdForTitle(titleEl.textContent);
    if (id) btn.setAttribute("href", "tool.html?tool=" + encodeURIComponent(id));
  });

  function toolIdForTitle(title) {
    var map = {
      "Extract PDF": "extract",
      "Rotate PDF": "rotate",
      "Delete PDF Pages": "delete",
      "Add Pages to PDF": "add-pages",
      "Sign PDF": "sign",
      "Fill out PDF": "fill",
      "Create fillable PDF": "create-fillable"
    };
    return map[title] || null;
  }

  var dropdowns = document.querySelectorAll("[data-dropdown]");
  dropdowns.forEach(function (item) {
    var trigger = item.querySelector(".nav-trigger");
    if (!trigger) return;
    trigger.addEventListener("click", function (e) {
      e.stopPropagation();
      var open = item.classList.contains("open");
      dropdowns.forEach(function (d) { d.classList.remove("open"); d.querySelector(".nav-trigger").setAttribute("aria-expanded", "false"); });
      if (!open) { item.classList.add("open"); trigger.setAttribute("aria-expanded", "true"); }
    });
    item.addEventListener("keydown", function (e) {
      if (e.key === "Escape") { item.classList.remove("open"); trigger.setAttribute("aria-expanded", "false"); }
    });
  });
  document.addEventListener("click", function () {
    dropdowns.forEach(function (d) { d.classList.remove("open"); d.querySelector(".nav-trigger").setAttribute("aria-expanded", "false"); });
  });

  var toggle = document.getElementById("menuToggle");
  var mobileNav = document.getElementById("mobileNav");
  if (toggle && mobileNav) {
    toggle.addEventListener("click", function () {
      var hidden = mobileNav.hasAttribute("hidden");
      if (hidden) { mobileNav.removeAttribute("hidden"); toggle.setAttribute("aria-expanded", "true"); }
      else { mobileNav.setAttribute("hidden", ""); toggle.setAttribute("aria-expanded", "false"); }
    });
    mobileNav.addEventListener("click", function (e) {
      if (e.target.tagName === "A") { mobileNav.setAttribute("hidden", ""); toggle.setAttribute("aria-expanded", "false"); }
    });
  }
})();