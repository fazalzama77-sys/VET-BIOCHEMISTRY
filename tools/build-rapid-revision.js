#!/usr/bin/env node
/**
 * build-rapid-revision.js
 * Regenerates data/data-rapid-revision.js directly from revision/*.html
 * keeping card IDs, unit metadata, tags, previews, and syllabus topic links 100% synchronized.
 */
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.resolve(__dirname, "..");

const UNIT_SPECS = [
  {
    file: "revision/unit1-rapid-revision.html",
    unitId: "unit-1",
    unitNo: 1,
    badge: "UNIT 1",
    idPrefix: "u1-r",
    title: "General Veterinary Biochemistry",
    short: "General Biochemistry",
    pdfUrl: "revision pdf/Unit-1-Rapid-Revision.pdf"
  },
  {
    file: "revision/unit2-rapid-revision.html",
    unitId: "unit-2",
    unitNo: 2,
    badge: "UNIT 2",
    idPrefix: "u2-r",
    title: "Intermediary Metabolism",
    short: "Intermediary Metabolism",
    pdfUrl: "revision pdf/Unit-2-Rapid-Revision.pdf"
  },
  {
    file: "revision/unit3-rapid-revision.html",
    unitId: "unit-3",
    unitNo: 3,
    badge: "UNIT 3",
    idPrefix: "u3-r",
    title: "Veterinary Analytical Biochemistry",
    short: "Analytical Biochemistry",
    pdfUrl: "revision pdf/Unit-3-Rapid-Revision.pdf"
  },
  {
    file: "revision/practical-rapid-revision.html",
    unitId: "practical",
    unitNo: 4,
    badge: "PRACTICAL",
    idPrefix: "p-r",
    title: "Practical Labs (Units 1–3)",
    short: "Practical Labs (22 Topics)",
    pdfUrl: "revision pdf/Practical-Rapid-Revision.pdf"
  }
];

// Explicit topic link overrides (fixing audited mapping bugs)
const RELATED_TOPIC_OVERRIDES = {
  "u1-r01": "u1-t01",
  "u3-r10": "u3-t10",
  "p-r11": "p3-t07"
};

function decodeEntities(str) {
  return String(str || "")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&nbsp;/g, " ");
}

function stripTagsToText(html) {
  return decodeEntities(
    String(html || "")
      .replace(/<svg\b[\s\S]*?<\/svg>/gi, " ")
      .replace(/<[^>]+>/g, " ")
      .replace(/\s+/g, " ")
      .trim()
  );
}

function makePreview(html) {
  // Remove leading audit banner box from preview so card preview shows actual subject content
  const cleaned = html.replace(/<div class="new-box">[\s\S]*?<\/div>\s*/i, "");
  const text = stripTagsToText(cleaned) || stripTagsToText(html);
  if (text.length <= 210) return text;
  const cut = text.slice(0, 205);
  const lastSpace = cut.lastIndexOf(" ");
  return (lastSpace > 120 ? cut.slice(0, lastSpace) : cut).replace(/[.,;:\-–—]+$/, "") + "…";
}

function extractBalancedBlocks(html, tagName, openClassRegex) {
  const results = [];
  const openRe = new RegExp(`<${tagName}\\b([^>]*)>`, "gi");
  const tokenRe = new RegExp(`<(/?)${tagName}\\b[^>]*>`, "gi");
  let match;
  while ((match = openRe.exec(html)) !== null) {
    const attrs = match[1] || "";
    const clsMatch = attrs.match(/\bclass="([^"]*)"/i);
    const cls = clsMatch ? clsMatch[1] : "";
    if (!openClassRegex.test(cls)) continue;

    let depth = 1;
    tokenRe.lastIndex = openRe.lastIndex;
    let tok;
    let endIdx = -1;
    while ((tok = tokenRe.exec(html)) !== null) {
      if (tok[1] === "/") depth--;
      else depth++;
      if (depth === 0) {
        endIdx = tok.index;
        break;
      }
    }
    if (endIdx === -1) {
      throw new Error(`Unclosed <${tagName} class="${cls}"> at index ${match.index}`);
    }
    results.push({
      attrs,
      cls,
      inner: html.slice(openRe.lastIndex, endIdx)
    });
    openRe.lastIndex = tokenRe.lastIndex;
  }
  return results;
}

function detectTags(html) {
  const checks = [
    ["fix", /class="[^"]*\b(fix-box|tag-fix)\b/],
    ["new", /class="[^"]*\b(new-box|tag-new)\b/],
    ["table", /<table\b/i],
    ["diagram", /(<svg\b|class="[^"]*\b(tree|lb|flow)\b)/i],
    ["hook", /class="[^"]*\bhook\b/],
    ["trap", /class="[^"]*\btrap\b/],
    ["mnem", /class="[^"]*\bmnem\b/],
    ["values", /class="[^"]*\bvals\b/],
    ["qa", /class="[^"]*\bqa\b/]
  ];
  return checks.filter(([, rx]) => rx.test(html)).map(([tag]) => tag);
}

function loadExistingRelatedTopics() {
  const existingPath = path.join(root, "data/data-rapid-revision.js");
  if (!fs.existsSync(existingPath)) return {};
  const ctx = { window: {} };
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(existingPath, "utf8"), ctx);
  const map = {};
  (ctx.window.rapidRevisionData.cards || []).forEach((c) => {
    if (c.id && c.relatedTopic) map[c.id] = c.relatedTopic;
  });
  return map;
}

function build() {
  const existingTopics = loadExistingRelatedTopics();
  const units = [];
  const cards = [];

  for (const spec of UNIT_SPECS) {
    const rawHtml = fs.readFileSync(path.join(root, spec.file), "utf8").replace(/\r\n/g, "\n");
    const sheets = extractBalancedBlocks(rawHtml, "section", /\bsheet\b/);
    const totalSheets = sheets.length;
    const sheetMeta = [];

    sheets.forEach((sh, sIdx) => {
      const sheetNo = sIdx + 1;
      const headBlocks = extractBalancedBlocks(sh.inner, "div", /\bhead\b/);
      if (!headBlocks.length) throw new Error(`Missing .head in ${spec.file} sheet ${sheetNo}`);
      const h2Match = headBlocks[0].inner.match(/<h2>([\s\S]*?)<\/h2>/i);
      const subMatch = headBlocks[0].inner.match(/<span class="sub">([\s\S]*?)<\/span>/i);
      const sheetTitle = stripTagsToText(h2Match ? h2Match[1] : `Sheet ${sheetNo}`);
      const sheetSub = stripTagsToText(subMatch ? subMatch[1] : "");

      sheetMeta.push({ sheetNo, title: sheetTitle, subtitle: sheetSub });

      const mods = extractBalancedBlocks(sh.inner, "div", /\bmod\b/);
      mods.forEach((mod) => {
        const h3Match = mod.inner.match(/^\s*<h3>\s*<span class="n">(\d+)<\/span>\s*([\s\S]*?)<\/h3>/i);
        if (!h3Match) {
          throw new Error(`Missing <h3><span class="n"> in ${spec.file} sheet ${sheetNo}`);
        }
        const modNo = h3Match[1].padStart(2, "0");
        const title = stripTagsToText(h3Match[2]);
        const bodyHtml = mod.inner.slice(h3Match[0].length).trim();
        const id = `${spec.idPrefix}${modNo}`;
        const clsTokens = mod.cls.split(/\s+/);
        const toneToken = clsTokens.find((t) => ["b", "t", "p", "a", "c", "s"].includes(t)) || "b";
        const tags = detectTags(bodyHtml);
        const relatedTopic = RELATED_TOPIC_OVERRIDES[id] || existingTopics[id] || "";

        if (!relatedTopic) {
          throw new Error(`No relatedTopic mapping for card ${id} (${title})`);
        }

        cards.push({
          id,
          unitId: spec.unitId,
          unitNo: spec.unitNo,
          unitBadge: spec.badge,
          sheetNo,
          totalSheets,
          sheetTitle,
          sheetSub,
          modNo,
          title,
          tone: toneToken,
          tags,
          preview: makePreview(bodyHtml),
          relatedTopic,
          html: bodyHtml
        });
      });
    });

    units.push({
      unitId: spec.unitId,
      unitNo: spec.unitNo,
      badge: spec.badge,
      title: spec.title,
      short: spec.short,
      pdfUrl: spec.pdfUrl,
      sheets: sheetMeta
    });
  }

  const output =
    "/* Auto-generated from revision/*.html — 60-Minute Rapid Revision Sheets (Theory + Practical) */\n" +
    "window.rapidRevisionData = " +
    JSON.stringify({ units, cards }, null, 2) +
    ";\n";

  const dest = path.join(root, "data/data-rapid-revision.js");
  fs.writeFileSync(dest, output, "utf8");
  console.log(`Generated ${dest}: ${units.length} units, ${units.reduce((a, u) => a + u.sheets.length, 0)} sheets, ${cards.length} cards.`);
}

build();
