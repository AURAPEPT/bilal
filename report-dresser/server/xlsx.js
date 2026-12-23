// Lecture / écriture d'un classeur .xlsm en manipulant directement le XML.
// On ne passe PAS par une bibliothèque de tableur : le classeur d'origine est
// conservé octet pour octet (macros VBA, images, contrôles, mises en forme),
// seules les cellules de données sont réécrites.
import JSZip from 'jszip';

const decode = (s) => s
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'")
  .replace(/&#x([0-9a-fA-F]+);/g, (_, h) => String.fromCodePoint(parseInt(h, 16)))
  .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(+d))
  .replace(/&amp;/g, '&')
  .replace(/_x([0-9A-F]{4})_/g, (_, h) => String.fromCharCode(parseInt(h, 16)));
const encode = (s) => String(s)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
  // caractères de contrôle interdits en XML
  .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '');

// format de nombre Excel qui affiche une date au mois, sans jour ni heure (« mmm-yy », « mm/yyyy », « mmmm yyyy »)
export function isMonthFormat(code) {
  const c = String(code).split(';')[0].replace(/"[^"]*"/g, '').replace(/\\./g, '').replace(/\[[^\]]*\]/g, '').toLowerCase();
  return /y/.test(c) && /m/.test(c) && !/[dhs]/.test(c);
}

export function colToNum(col) { let n = 0; for (const ch of col) n = n * 26 + (ch.charCodeAt(0) - 64); return n; }
export function numToCol(n) { let s = ''; while (n > 0) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); } return s; }
export function splitRef(ref) { const m = /^([A-Z]+)(\d+)$/.exec(ref); return { col: m[1], row: +m[2] }; }

function textOf(xmlFragment) {
  // concatène les <t> d'une chaîne riche, sans les annotations phonétiques
  const noPh = xmlFragment.replace(/<rPh\b[\s\S]*?<\/rPh>/g, '');
  let out = '';
  for (const m of noPh.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>|<t(?:\s[^>]*)?\/>/g)) out += decode(m[1] || '');
  return out;
}

export class Workbook {
  static async load(buffer) {
    const wb = new Workbook();
    wb.zip = await JSZip.loadAsync(buffer);
    // protection contre les archives piégées (« zip bomb ») : 300 Mo décompressés au plus
    let total = 0;
    for (const f of Object.values(wb.zip.files)) total += f._data?.uncompressedSize || 0;
    if (total > 300 * 1024 * 1024) throw new Error('Classeur trop volumineux une fois décompressé.');
    if (!wb.zip.file('xl/workbook.xml')) throw new Error("Ce fichier n'est pas un classeur Excel.");
    wb.workbookXml = await wb.zip.file('xl/workbook.xml').async('string');
    const rels = await wb.zip.file('xl/_rels/workbook.xml.rels').async('string');
    const relMap = {};
    for (const m of rels.matchAll(/<Relationship\b[^>]*>/g)) {
      const id = /Id="([^"]+)"/.exec(m[0])[1];
      const target = /Target="([^"]+)"/.exec(m[0])[1];
      relMap[id] = target.startsWith('/') ? target.slice(1) : 'xl/' + target;
    }
    wb.sheetPaths = {};
    wb.sheetOrder = [];
    for (const m of wb.workbookXml.matchAll(/<sheet\b[^>]*>/g)) {
      const name = decode(/name="([^"]+)"/.exec(m[0])[1]);
      const rid = /r:id="([^"]+)"/.exec(m[0])[1];
      wb.sheetPaths[name] = relMap[rid];
      wb.sheetOrder.push(name);
    }
    const ss = wb.zip.file('xl/sharedStrings.xml');
    wb.shared = [];
    if (ss) {
      const x = await ss.async('string');
      for (const m of x.matchAll(/<si>([\s\S]*?)<\/si>/g)) wb.shared.push(textOf(m[1]));
    }
    const st = wb.zip.file('xl/styles.xml');
    wb.textStyles = new Set();
    wb.monthStyles = new Set(); // dates affichées au mois (« mars-27 », « 03/2027 ») : échéances au mois
    if (st) {
      const x = await st.async('string');
      const monthFmts = new Set(['17']); // 17 : format intégré « mmm-yy »
      for (const m of x.matchAll(/<numFmt\b[^>]*?numFmtId="(\d+)"[^>]*?formatCode="([^"]*)"/g)) if (isMonthFormat(decode(m[2]))) monthFmts.add(m[1]);
      const xfs = /<cellXfs[^>]*>([\s\S]*?)<\/cellXfs>/.exec(x);
      if (xfs) {
        let i = 0;
        for (const m of xfs[1].matchAll(/<xf\b[^>]*?(?:\/>|>[\s\S]*?<\/xf>)/g)) {
          const id = /numFmtId="(\d+)"/.exec(m[0]);
          if (id && id[1] === '49') wb.textStyles.add(i);
          if (id && monthFmts.has(id[1])) wb.monthStyles.add(i);
          i++;
        }
      }
    }
    wb.cache = {};
    wb.dirty = new Set();
    return wb;
  }

  async xml(sheet) {
    if (!(sheet in this.cache)) {
      const path = this.sheetPaths[sheet];
      if (!path) throw new Error(`Feuille introuvable : ${sheet}`);
      this.cache[sheet] = await this.zip.file(path).async('string');
    }
    return this.cache[sheet];
  }

  // Lit toutes les cellules d'une feuille : { A1: valeur }
  // monthText : une date affichée au mois (sans jour) est rendue sous la forme « MM/AAAA »
  async readSheet(sheet, { monthText = false } = {}) {
    const xml = await this.xml(sheet);
    const out = {};
    for (const m of xml.matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const attrs = m[1];
      const ref = /\br="([A-Z]+\d+)"/.exec(attrs);
      if (!ref) continue;
      const t = (/\bt="([^"]+)"/.exec(attrs) || [])[1];
      const body = m[2] || '';
      const vm = /<v>([\s\S]*?)<\/v>/.exec(body);
      let v = null;
      if (t === 's') v = vm ? this.shared[+vm[1]] : null;
      else if (t === 'inlineStr') v = textOf((/<is>([\s\S]*?)<\/is>/.exec(body) || ['', ''])[1]);
      else if (t === 'str') v = vm ? decode(vm[1]) : '';
      else if (t === 'b') v = vm ? vm[1] === '1' : null;
      else if (t === 'e') v = vm ? { err: vm[1] } : null;
      else if (vm) v = Number(vm[1]);
      if (monthText && typeof v === 'number' && v > 20000 && v < 80000 && this.monthStyles.size) {
        const s = /\bs="(\d+)"/.exec(attrs);
        if (s && this.monthStyles.has(+s[1])) { const d = new Date(Date.UTC(1899, 11, 30) + Math.floor(v) * 864e5); v = `${String(d.getUTCMonth() + 1).padStart(2, '0')}/${d.getUTCFullYear()}`; }
      }
      const f = /<f\b[^>]*>([\s\S]*?)<\/f>/.exec(body);
      if (v === null && !f) continue;
      out[ref[1]] = f ? { v, f: decode(f[1]) } : v;
    }
    return out;
  }

  styleOf(rowXml, ref) {
    const m = new RegExp(`<c\\b[^>]*\\br="${ref}"[^>]*?(?:\\/>|>)`).exec(rowXml);
    if (!m) return null;
    const s = /\bs="(\d+)"/.exec(m[0]);
    return s ? +s[1] : null;
  }

  async isTextCell(sheet, ref) {
    const xml = await this.xml(sheet);
    const m = new RegExp(`<c\\b[^>]*\\br="${ref}"[^>]*?(?:\\/>|>)`).exec(xml);
    if (!m) return false;
    const s = /\bs="(\d+)"/.exec(m[0]);
    return s ? this.textStyles.has(+s[1]) : false;
  }

  // Écrit plusieurs cellules d'une même ligne en une passe.
  // values : { C: valeur } ; valeur = nombre | chaîne | booléen | null (efface)
  //          | { f: 'formule' } | { err: '#DIV/0!' }
  async setRow(sheet, rowNum, values) {
    let xml = await this.xml(sheet);
    const rowRe = new RegExp(`<row\\b[^>]*\\br="${rowNum}"[^>]*?(?:\\/>|>([\\s\\S]*?)<\\/row>)`);
    let m = rowRe.exec(xml);
    if (!m) {
      // crée la ligne à la bonne position
      const newRow = `<row r="${rowNum}"></row>`;
      let insertAt = -1;
      for (const r of xml.matchAll(/<row\b[^>]*\br="(\d+)"/g)) {
        if (+r[1] > rowNum) { insertAt = r.index; break; }
      }
      if (insertAt < 0) insertAt = xml.indexOf('</sheetData>');
      if (insertAt < 0) {
        xml = xml.replace('<sheetData/>', '<sheetData></sheetData>');
        insertAt = xml.indexOf('</sheetData>');
      }
      xml = xml.slice(0, insertAt) + newRow + xml.slice(insertAt);
      m = rowRe.exec(xml);
    }
    let rowXml = m[0];
    if (rowXml.endsWith('/>')) rowXml = rowXml.slice(0, -2) + '></row>';
    const openEnd = rowXml.indexOf('>') + 1;
    const open = rowXml.slice(0, openEnd);
    let inner = rowXml.slice(openEnd, rowXml.length - '</row>'.length);

    // cellules existantes
    const cells = [];
    for (const c of inner.matchAll(/<c\b[^>]*?(?:\/>|>[\s\S]*?<\/c>)/g)) {
      const ref = /\br="([A-Z]+)\d+"/.exec(c[0]);
      cells.push({ col: ref ? ref[1] : null, xml: c[0] });
    }
    for (const [col, value] of Object.entries(values)) {
      const ref = `${col}${rowNum}`;
      const idx = cells.findIndex((c) => c.col === col);
      let style = null;
      if (idx >= 0) { const s = /\bs="(\d+)"/.exec(cells[idx].xml); style = s ? s[1] : null; }
      const x = cellXml(ref, style, value);
      if (idx >= 0) cells[idx].xml = x;
      else {
        const n = colToNum(col);
        let pos = cells.findIndex((c) => c.col && colToNum(c.col) > n);
        if (pos < 0) pos = cells.length;
        cells.splice(pos, 0, { col, xml: x });
      }
    }
    inner = cells.map((c) => c.xml).join('');
    // met à jour l'attribut spans si présent (facultatif pour Excel) : on le retire
    const newOpen = open.replace(/\sspans="[^"]*"/, '');
    xml = xml.slice(0, m.index) + newOpen + inner + '</row>' + xml.slice(m.index + m[0].length);
    this.cache[sheet] = xml;
    this.dirty.add(sheet);
  }

  async setCell(sheet, ref, value) {
    const { col, row } = splitRef(ref);
    await this.setRow(sheet, row, { [col]: value });
  }

  async setCells(sheet, map) {
    const byRow = {};
    for (const [ref, v] of Object.entries(map)) {
      const { col, row } = splitRef(ref);
      (byRow[row] ||= {})[col] = v;
    }
    for (const [row, vals] of Object.entries(byRow)) await this.setRow(sheet, +row, vals);
  }

  // Force le recalcul complet à l'ouverture et supprime la chaîne de calcul
  // (elle serait incohérente après remplacement de formules par des valeurs).
  forceRecalc() {
    if (/<calcPr\b/.test(this.workbookXml)) {
      this.workbookXml = this.workbookXml.replace(/<calcPr\b([^>]*?)\/?>/, (all, attrs) => {
        const a = attrs.replace(/\sfullCalcOnLoad="[^"]*"/, '');
        return `<calcPr${a} fullCalcOnLoad="1"/>`;
      });
    } else {
      this.workbookXml = this.workbookXml.replace('</workbook>', '<calcPr fullCalcOnLoad="1"/></workbook>');
    }
    this.dropCalcChain = true;
  }

  async toBuffer() {
    for (const sheet of this.dirty) this.zip.file(this.sheetPaths[sheet], this.cache[sheet]);
    this.zip.file('xl/workbook.xml', this.workbookXml);
    if (this.dropCalcChain && this.zip.file('xl/calcChain.xml')) {
      this.zip.remove('xl/calcChain.xml');
      const relPath = 'xl/_rels/workbook.xml.rels';
      let rels = await this.zip.file(relPath).async('string');
      rels = rels.replace(/<Relationship\b[^>]*Target="calcChain\.xml"[^>]*\/>/, '');
      this.zip.file(relPath, rels);
      let ct = await this.zip.file('[Content_Types].xml').async('string');
      ct = ct.replace(/<Override\b[^>]*PartName="\/xl\/calcChain\.xml"[^>]*\/>/, '');
      this.zip.file('[Content_Types].xml', ct);
    }
    return this.zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE', compressionOptions: { level: 6 } });
  }

  // Liste des images d'une feuille (nom de forme -> chemin du média)
  async sheetImages(sheet) {
    const path = this.sheetPaths[sheet];
    const relsPath = path.replace(/worksheets\/(sheet\d+\.xml)$/, 'worksheets/_rels/$1.rels');
    const relsFile = this.zip.file(relsPath);
    if (!relsFile) return [];
    const rels = await relsFile.async('string');
    const drawing = /Target="\.\.\/drawings\/(drawing\d+\.xml)"/.exec(rels);
    if (!drawing) return [];
    const dXml = await this.zip.file('xl/drawings/' + drawing[1]).async('string');
    const dRelsFile = this.zip.file(`xl/drawings/_rels/${drawing[1]}.rels`);
    const dRels = dRelsFile ? await dRelsFile.async('string') : '';
    const media = {};
    for (const m of dRels.matchAll(/<Relationship\b[^>]*>/g)) {
      const id = /Id="([^"]+)"/.exec(m[0])[1];
      const t = /Target="([^"]+)"/.exec(m[0])[1];
      media[id] = 'xl/' + t.replace(/^\.\.\//, '');
    }
    const out = [];
    for (const m of dXml.matchAll(/<xdr:pic>([\s\S]*?)<\/xdr:pic>/g)) {
      const name = /<xdr:cNvPr\b[^>]*name="([^"]*)"/.exec(m[1]);
      const emb = /r:embed="([^"]+)"/.exec(m[1]);
      if (emb && media[emb[1]]) out.push({ name: name ? decode(name[1]) : '', path: media[emb[1]] });
    }
    return out;
  }

  async file(path) { const f = this.zip.file(path); return f ? f.async('nodebuffer') : null; }
}

function cellXml(ref, style, value) {
  const s = style !== null && style !== undefined ? ` s="${style}"` : '';
  if (value === null || value === undefined || value === '') return `<c r="${ref}"${s}/>`;
  if (typeof value === 'object' && value.f !== undefined) return `<c r="${ref}"${s}><f>${encode(value.f)}</f></c>`;
  if (typeof value === 'object' && value.err) return `<c r="${ref}"${s} t="e"><v>${encode(value.err)}</v></c>`;
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return `<c r="${ref}"${s} t="e"><v>#NUM!</v></c>`;
    return `<c r="${ref}"${s}><v>${numStr(value)}</v></c>`;
  }
  if (typeof value === 'boolean') return `<c r="${ref}"${s} t="b"><v>${value ? 1 : 0}</v></c>`;
  return `<c r="${ref}"${s} t="inlineStr"><is><t xml:space="preserve">${encode(value)}</t></is></c>`;
}

function numStr(n) {
  // représentation la plus courte qui redonne exactement le même double
  return String(n);
}
