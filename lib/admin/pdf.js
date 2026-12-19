import { readFileSync } from 'node:fs';
import { PDFDocument, rgb } from 'pdf-lib';
import fontkit from '@pdf-lib/fontkit';
import { easternDate, easternDateTime, longDate } from './dates.js';

const FONTS = {
  regular: () => readFileSync(new URL('./fonts/Inter_400Regular.ttf', import.meta.url)),
  bold: () => readFileSync(new URL('./fonts/Inter_700Bold.ttf', import.meta.url)),
  script: () => readFileSync(new URL('./fonts/DancingScript_600SemiBold.ttf', import.meta.url))
};
const logoBytes = () => readFileSync(new URL('../../public/icon-192.png', import.meta.url));

const W = 612; // US Letter, points
const H = 792;
const M = 54;
const BOTTOM = 62;
const NAVY = rgb(0.035, 0.114, 0.349);
const BLUE = rgb(0.059, 0.349, 0.961);
const INK = rgb(0.059, 0.09, 0.165);
const MUTED = rgb(0.278, 0.333, 0.412);
const LINE = rgb(0.886, 0.91, 0.941);
const SOFT = rgb(0.973, 0.98, 0.988);

/** Characters the font cannot draw become "?" (letters, digits) or are dropped (emoji, marks). */
function fitter(charSet) {
  const known = new Set(charSet);
  return (value) => [...String(value ?? '').normalize('NFC')].map((ch) => {
    if (known.has(ch.codePointAt(0))) return ch;
    const plain = ch.normalize('NFKD').replace(/\p{M}/gu, '');
    if (plain && [...plain].every((c) => known.has(c.codePointAt(0)))) return plain;
    return /[\p{L}\p{N}]/u.test(ch) ? '?' : '';
  }).join('');
}

const runs = (text) => String(text).split(/(\*\*.+?\*\*)/g).filter(Boolean)
  .map((part) => (part.startsWith('**') ? { text: part.slice(2, -2), bold: true } : { text: part, bold: false }));

/** Facts shared by the PDF's certificate page and the Google Doc copy. */
export function auditRows({ contract, agreement, events, generatedAt }) {
  const both = (when) => (when ? `${new Date(when).toISOString().replace('T', ' ').slice(0, 19)} UTC  |  ${easternDateTime(when)}` : 'Not recorded');
  const first = (type) => events.find((e) => e.type === type)?.created_at;
  return [
    ['Reference', contract.reference],
    ['Agreement SHA-256', contract.snapshot_sha256],
    ['PDF generated', both(generatedAt)],
    ['Signed for Arveno by', `${agreement.signer.name}, ${agreement.signer.title}`],
    ['Created and signed by Arveno', both(agreement.signer.signed_at)],
    ['Client typed name', contract.signer_typed_name],
    ['Client typed business', contract.signer_typed_business],
    ['Client signed', both(contract.signed_at)],
    ['Client IP address', contract.signer_ip || 'Not recorded'],
    ['Client browser', contract.signer_user_agent || 'Not recorded'],
    ['Link created', both(first('created'))],
    ...events.filter((e) => e.type === 'link_renewed').map((e) => ['Link renewed', both(e.created_at)]),
    ['First viewed', both(first('viewed') || contract.first_viewed_at)],
    ['Setup offer', agreement.offer_deadline
      ? (agreement.variant === 'offer' ? `Signed by the ${longDate(agreement.offer_deadline)} deadline` : `Deadline of ${longDate(agreement.offer_deadline)} passed; regular setup fee applies`)
      : 'None']
  ];
}

/** Signed agreement as a PDF. `agencySignature` is PNG bytes, or null for a script-style name. */
export async function buildPdf({ contract, agreement, agencySignature, events, generatedAt = new Date() }) {
  const pdf = await PDFDocument.create();
  pdf.registerFontkit(fontkit);
  // Full fonts, not subsets: pdf-lib's subsetting silently drops most of Inter's glyphs.
  const regular = await pdf.embedFont(FONTS.regular());
  const bold = await pdf.embedFont(FONTS.bold());
  const fit = fitter(regular.getCharacterSet());
  const logo = await pdf.embedPng(logoBytes());
  pdf.setTitle(`${agreement.title} - ${agreement.client.business_name}`);
  pdf.setAuthor(agreement.agency.name);
  pdf.setSubject(contract.reference);
  pdf.setCreationDate(new Date(generatedAt));

  let page;
  let y;
  const addPage = () => { page = pdf.addPage([W, H]); y = H - M; };
  const room = (needed) => { if (y - needed < BOTTOM) addPage(); };

  const wrap = (text, width, size, forceBold = false) => {
    const out = [];
    let line = [];
    let used = 0;
    const push = () => { out.push(line); line = []; used = 0; };
    for (const run of runs(fit(text))) {
      const font = forceBold || run.bold ? bold : regular;
      for (let word of run.text.split(/(\s+)/)) {
        if (!word || (!line.length && !word.trim())) continue;
        let w = font.widthOfTextAtSize(word, size);
        if (used + w > width && line.length) {
          push();
          if (!word.trim()) continue;
        }
        // Hashes and long addresses have no spaces; split them instead of running off the page.
        while (w > width) {
          let cut = word.length - 1;
          while (cut > 1 && font.widthOfTextAtSize(word.slice(0, cut), size) > width) cut--;
          line.push({ text: word.slice(0, cut), font, w: 0 });
          push();
          word = word.slice(cut);
          w = font.widthOfTextAtSize(word, size);
        }
        line.push({ text: word, font, w });
        used += w;
      }
    }
    if (line.length) push();
    return out;
  };
  const drawLine = (line, x, top, size, color) => {
    for (const part of line) {
      if (part.text.trim()) page.drawText(part.text, { x, y: top - size, size, font: part.font, color });
      x += part.w;
    }
  };
  const paragraph = (text, { size = 9.2, indent = 0, lead = 4.2, gap = 6, color = INK, strong = false, marker } = {}) => {
    wrap(text, W - M * 2 - indent, size, strong).forEach((line, i) => {
      room(size + lead);
      if (marker && i === 0) page.drawText(marker, { x: M + indent - 13, y: y - size, size, font: regular, color: BLUE });
      drawLine(line, M + indent, y, size, color);
      y -= size + lead;
    });
    y -= gap;
  };
  const table = (rows, labelWidth) => {
    const size = 8.8;
    const step = size + 3.6;
    for (const [label, value] of rows) {
      const left = wrap(label, labelWidth - 16, size, true);
      const right = wrap(value, W - M * 2 - labelWidth - 16, size);
      const height = Math.max(left.length, right.length, 1) * step + 9;
      room(height);
      page.drawRectangle({ x: M, y: y - height, width: labelWidth, height, color: SOFT });
      page.drawRectangle({ x: M, y: y - height, width: W - M * 2, height, borderColor: LINE, borderWidth: 0.75 });
      left.forEach((line, i) => drawLine(line, M + 8, y - 5 - i * step, size, NAVY));
      right.forEach((line, i) => drawLine(line, M + labelWidth + 8, y - 5 - i * step, size, INK));
      y -= height;
    }
    y -= 16;
  };

  const prices = ({ rows, totals }) => {
    const size = 9.2;
    const small = 8.4;
    const right = 96; // price column
    const width = W - M * 2;
    const price = (text, top, font, color) => {
      const value = fit(text);
      page.drawText(value, { x: W - M - 9 - font.widthOfTextAtSize(value, size), y: top - size, size, font, color });
    };
    for (const row of rows) {
      const name = wrap(row.name, width - right - 18, size, true);
      const items = row.items.map((item) => wrap(item, width - right - 32, small));
      const height = 13 + name.length * 12.6 + items.reduce((n, l) => n + l.length * 11.8, 0);
      room(height);
      page.drawRectangle({ x: M, y: y - height, width, height, borderColor: LINE, borderWidth: 0.75 });
      let at = y - 6;
      price(row.price, at, bold, NAVY);
      for (const line of name) { drawLine(line, M + 9, at, size, NAVY); at -= 12.6; }
      for (const item of items) {
        page.drawText('•', { x: M + 11, y: at - small, size: small, font: regular, color: BLUE });
        for (const line of item) { drawLine(line, M + 21, at, small, INK); at -= 11.8; }
      }
      y -= height;
    }
    if (totals.length) room(totals.length * 22);
    totals.forEach((row, i) => {
      const last = i === totals.length - 1;
      page.drawRectangle({ x: M, y: y - 22, width, height: 22, color: SOFT, borderColor: LINE, borderWidth: 0.75 });
      page.drawText(fit(row.label), { x: M + 9, y: y - 14.5, size, font: last ? bold : regular, color: NAVY });
      price(row.price, y - 5.3, last ? bold : regular, NAVY);
      y -= 22;
    });
    y -= 12;
  };

  /* ---------- heading ---------- */
  addPage();
  page.drawImage(logo, { x: M, y: y - 34, width: 34, height: 34 });
  page.drawText(agreement.agency.name, { x: M + 44, y: y - 15, size: 14, font: bold, color: NAVY });
  page.drawText(`${agreement.agency.email}   ${agreement.agency.phone}`, { x: M + 44, y: y - 29, size: 8.5, font: regular, color: MUTED });
  const ref = fit(contract.reference);
  page.drawText(ref, { x: W - M - bold.widthOfTextAtSize(ref, 10), y: y - 15, size: 10, font: bold, color: NAVY });
  y -= 48;
  page.drawRectangle({ x: M, y, width: W - M * 2, height: 2, color: BLUE });
  y -= 18;
  paragraph(agreement.title, { size: 18, strong: true, color: NAVY, gap: 4 });
  const { client } = agreement;
  paragraph(`${agreement.agency.legalName}, operating as ${agreement.agency.name}, and ${client.business_name}`, { color: MUTED, gap: 2 });
  paragraph(`Client contact: ${[client.contact_name, client.email, client.phone].filter(Boolean).join('   ')}`, { color: MUTED, gap: 10 });
  table(agreement.summary.map((row) => [row.label, row.value]), 150);

  /* ---------- clauses ---------- */
  for (const clause of agreement.clauses) {
    room(56); // keep a heading with the start of its text
    paragraph(`${clause.n}. ${clause.title}`, { size: 11.5, strong: true, color: NAVY, gap: 3 });
    for (const block of clause.blocks) {
      if (block.t === 'price') prices(block);
      else if (block.t === 'h') { room(90); paragraph(block.text, { strong: true, gap: 2 }); }
      else if (block.t === 'li') paragraph(block.text, { indent: 15, gap: 3.5, marker: '•' });
      else if (block.t === 'n') paragraph(block.text, { indent: 18, gap: 3.5, marker: `${block.n}.` });
      else paragraph(block.text);
    }
    y -= 6;
  }

  /* ---------- signatures ---------- */
  room(190);
  page.drawRectangle({ x: M, y: y - 1, width: W - M * 2, height: 1, color: LINE });
  y -= 14;
  paragraph('The parties agree to the terms above and have signed electronically.', { gap: 8 });
  const column = (W - M * 2 - 30) / 2;
  const top = y;
  const signatureBlock = async (x, heading, png, details) => {
    let at = top;
    for (const line of wrap(heading, column, 9, true)) { drawLine(line, x, at, 9, NAVY); at -= 12.5; }
    const base = top - 88;
    if (png) {
      const image = await pdf.embedPng(png);
      const scale = Math.min(column / image.width, 54 / image.height);
      page.drawImage(image, { x, y: base + 4, width: image.width * scale, height: image.height * scale });
    } else {
      // This font only embeds as a subset, and (unlike Inter) its glyphs survive that.
      const script = await pdf.embedFont(FONTS.script(), { subset: true });
      page.drawText(fitter(script.getCharacterSet())(details[0]), { x, y: base + 12, size: 26, font: script, color: NAVY });
    }
    page.drawRectangle({ x, y: base, width: column, height: 0.75, color: MUTED });
    at = base - 6;
    for (const detail of details) {
      for (const line of wrap(detail, column, 9)) { drawLine(line, x, at, 9, INK); at -= 13; }
    }
    return at;
  };
  const left = await signatureBlock(M, agreement.agency.name, agencySignature,
    [agreement.signer.name, agreement.signer.title, longDate(easternDate(agreement.signer.signed_at))]);
  const right = await signatureBlock(M + column + 30, `The Client: ${client.business_name}`, contract.signer_signature_png,
    [contract.signer_typed_name, contract.signer_typed_business, longDate(easternDate(contract.signed_at))]);
  y = Math.min(left, right);

  /* ---------- audit certificate ---------- */
  addPage();
  paragraph('Audit certificate', { size: 18, strong: true, color: NAVY, gap: 4 });
  paragraph('Recorded automatically by the Arveno Growth agreement portal when this agreement was created, opened and signed.', { color: MUTED, gap: 10 });
  table(auditRows({ contract, agreement, events, generatedAt }), 160);

  const pages = pdf.getPages();
  pages.forEach((each, i) => {
    const text = `Page ${i + 1} of ${pages.length}`;
    each.drawText(`${agreement.agency.name}   ${ref}`, { x: M, y: 34, size: 8, font: regular, color: MUTED });
    each.drawText(text, { x: W - M - regular.widthOfTextAtSize(text, 8), y: 34, size: 8, font: regular, color: MUTED });
  });
  return Buffer.from(await pdf.save());
}
