const FONT = 'Microsoft YaHei';
const FONT_SIZE = 13;
const LEFT = .45;
const TABLE_TOP = 1.76;
const TABLE_HEIGHT = 5.25;
const PPTX_MIME = 'application/vnd.openxmlformats-officedocument.presentationml.presentation';
const COLUMNS = {
  audit: [1, 1.26, 1, 1.24, 7.9],
  documents: [1, 1.26, 1.2, 1.15, .59, 3.65, 3.55],
  gs: [1.06, 1.55, 7.75, 2.04]
};

async function brand() {
  const response = await fetch(new URL('./assets/brand/twm-logo.png', location.href));
  if (!response.ok) throw new Error('無法讀取台灣大哥大標誌。');
  const blob = await response.blob();
  const data = await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
  const image = new Image();
  image.src = data;
  await image.decode();
  return { data, ratio: image.naturalHeight / image.naturalWidth };
}

function rowHeight(row, widths) {
  const lines = row.map((value, i) => {
    const label = String(value?.text ?? value ?? '');
    const limit = Math.max(1, Math.floor((widths[i] - .18) * 72 / FONT_SIZE));
    return label.split(/\r?\n/).reduce((sum, line) => {
      const lineWidth = [...line].reduce((width, glyph) => width + (/^[\x00-\x7f]$/.test(glyph) ? .65 : 1), 0);
      return sum + Math.max(1, Math.ceil(lineWidth / limit));
    }, 0);
  });
  return Math.max(.41, Math.max(...lines) * .24 + .13);
}

function paginate(rows, widths) {
  const pages = [{ rows: [], heights: [] }];
  let remaining = TABLE_HEIGHT - .43;
  for (const row of rows) {
    const height = rowHeight(row, widths);
    if (height > TABLE_HEIGHT - .43) throw new Error('有一筆明細超出簡報可排版的長度。');
    if (height > remaining) {
      pages.push({ rows: [], heights: [] });
      remaining = TABLE_HEIGHT - .43;
    }
    pages.at(-1).rows.push(row);
    pages.at(-1).heights.push(height);
    remaining -= height;
  }
  return pages;
}

export async function makeStoreOperationsDeck(Pptx, model) {
  const logo = await brand();
  const deck = new Pptx();
  deck.layout = 'LAYOUT_WIDE';
  deck.author = '北一二B';
  deck.title = model.title;
  deck.subject = model.month + ' · ' + model.scope;
  deck.lang = 'zh-TW';
  deck.theme = { headFontFace: FONT, bodyFontFace: FONT, lang: 'zh-TW' };

  let slideNumber = 0;
  function section(title, metadata, headers, rows, widths, centered = []) {
    const pages = paginate(rows, widths);
    pages.forEach((page, index) => {
      const slide = deck.addSlide();
      slideNumber++;
      slide.background = { color: 'FFFFFF' };
      const titleText = title + (index ? '（續 ' + (index + 1) + '）' : '');
      slide.addImage({ data: logo.data, x: LEFT, y: .31, w: 1.62, h: 1.62 * logo.ratio, altText: '台灣大哥大標誌' });
      slide.addText(titleText, { x: 2.24, y: .22, w: 10.65, h: .56, fontSize: 27, bold: true, color: '231C16', margin: 0, valign: 'middle' });
      slide.addText(model.month + ' · ' + model.scope, { x: LEFT, y: .89, w: 12.4, h: .23, fontSize: 13, bold: true, margin: 0, color: '74340A' });
      slide.addText(metadata || '目前無資料', { x: LEFT, y: 1.17, w: 12.4, h: .46, fontSize: 12, margin: 0, color: '514842', valign: 'top' });
      if (page.rows.length) {
        const cells = [headers, ...page.rows].map((row, rowIndex) => row.map((value, columnIndex) => ({
          text: String(value?.text ?? value ?? '—'),
          options: {
            bold: rowIndex === 0 || columnIndex === 0 || row[0] === '北一二B',
            fill: rowIndex === 0 ? 'F1E5D7' : row[0] === '北一二B' ? 'FFF2E3' : rowIndex % 2 ? 'FFFFFF' : 'FBF9F6',
            color: rowIndex === 0 ? '71370A' : '24221F',
            align: centered.includes(columnIndex) ? 'center' : 'left',
            ...(value?.url ? { hyperlink: { url: value.url } } : {})
          }
        })));
        slide.addTable(cells, {
          x: LEFT, y: TABLE_TOP, colW: widths, rowH: [.43, ...page.heights], autoPage: false,
          fontFace: FONT, fontSize: FONT_SIZE, valign: 'middle', margin: [3, 6, 3, 6],
          border: { type: 'solid', color: 'E7E0D7', pt: .5 }
        });
      }
      slide.addText(String(slideNumber), { x: 12.5, y: 7.1, w: .38, h: .19, align: 'right', margin: 0, fontSize: 10, color: '62574A' });
    });
  }

  section('近半年店務成績', model.score.metadata, model.score.headers, model.score.rows,
    [1.48, 1.35, 1.35, 1.35, 1.35, 1.35, 1.35, 1.44, 1.38], [1, 2, 3, 4, 5, 6, 7, 8]);
  for (const part of model.details) {
    section(part.title, part.metadata, part.headers, part.rows, COLUMNS[part.kind],
      part.kind === 'documents' ? [4] : []);
  }
  section('Google 評價', '查核日 ' + model.reviewDate + ' · Google 地圖可見評論樣本',
    ['店點', '星等', '評論數', '評論主題', '來源'],
    model.reviews.map(row => [row.store, row.rating.toFixed(1), row.count, row.themes, {text: 'Google 地圖', url: row.url}]),
    [1.08, .85, 1, 7.93, 1.54], [1, 2]);
  return deck;
}

async function rewritePart(zip, path, edit) {
  const file = zip.file(path);
  if (!file) throw new Error('PowerPoint 封裝缺少必要檔案。');
  zip.file(path, edit(await file.async('string')));
}

export async function writeStoreOperationsPptx(deck, Zip = globalThis.JSZip) {
  const zip = await Zip.loadAsync(await deck.write({ outputType: 'uint8array' }));
  const relationshipFiles = ['ppt/_rels/presentation.xml.rels', ...Object.keys(zip.files)
    .filter(path => /^ppt\/slides\/_rels\/slide\d+\.xml\.rels$/.test(path))];

  // This report has no speaker notes. PptxGenJS 4.0.1 emits unused notes parts
  // and registers slide masters that are absent from the package.
  zip.remove('ppt/notesMasters');
  zip.remove('ppt/notesSlides');
  await Promise.all([
    rewritePart(zip, '[Content_Types].xml', xml => xml.replace(
      /<Override\b[^>]*\bPartName="\/(ppt\/(?:slideMasters|notesMasters|notesSlides)\/[^\"]+)"[^>]*\/>/g,
      (entry, path) => zip.file(path) ? entry : ''
    )),
    rewritePart(zip, 'ppt/presentation.xml', xml => xml.replace(/<p:notesMasterIdLst>[\s\S]*?<\/p:notesMasterIdLst>/, '')),
    ...relationshipFiles.map(path => rewritePart(zip, path, xml => xml.replace(
      /<Relationship\b[^>]*\bType="[^\"]*\/(?:notesMaster|notesSlide)"[^>]*\/>/g, ''
    )))
  ]);
  return zip.generateAsync({ type: 'blob', mimeType: PPTX_MIME, compression: 'DEFLATE' });
}

export function startPresentationDownload(blob, filename) {
  if (!(blob instanceof Blob) || blob.size < 1000) throw new Error('PowerPoint 產出失敗。');
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
