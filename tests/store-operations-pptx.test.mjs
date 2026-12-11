import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { posix } from 'node:path';
import { makeStoreOperationsDeck, writeStoreOperationsPptx } from '../store-operations-pptx.mjs';

const vendor = new URL('../assets/vendor/store-presentation/pptxgenjs-4.0.1.bundle.js', import.meta.url);

test('PowerPoint export declares existing parts and preserves editable tables and hyperlinks', async t => {
  const runtime = { Blob, Buffer, TextEncoder, TextDecoder, Uint8Array, ArrayBuffer, Promise, setImmediate, clearImmediate, setTimeout, clearTimeout };
  runtime.window = runtime;
  vm.runInNewContext(readFileSync(vendor, 'utf8'), runtime);

  const { JSZip: Zip, PptxGenJS: Pptx } = runtime;
  const logo = readFileSync(new URL('../assets/brand/twm-logo.png', import.meta.url));
  t.mock.method(globalThis, 'fetch', async () => new Response(logo, { headers: { 'Content-Type': 'image/png' } }));
  const browserGlobals = {
    location: { href: 'https://example.test/store-operations.html' },
    FileReader: class {
      async readAsDataURL(blob) {
        this.result = 'data:image/png;base64,' + Buffer.from(await blob.arrayBuffer()).toString('base64');
        this.onload();
      }
    },
    Image: class {
      naturalWidth = logo.readUInt32BE(16);
      naturalHeight = logo.readUInt32BE(20);
      async decode() {}
    }
  };
  for (const [name, value] of Object.entries(browserGlobals)) {
    const descriptor = Object.getOwnPropertyDescriptor(globalThis, name);
    Object.defineProperty(globalThis, name, { value, configurable: true });
    t.after(() => {
      if (descriptor) Object.defineProperty(globalThis, name, descriptor);
      else delete globalThis[name];
    });
  }

  const deck = await makeStoreOperationsDeck(Pptx, {
    title: '北一二B店務報告', scope: '北一二B九店', month: '2026-12',
    score: {
      headers: ['店點', '5 月', '6 月', '7 月', '8 月', '9 月', '10 月', '平均', '店月'],
      rows: [['北一二B', 99, 99, 99, 99, 99, 99, 99, 54]]
    },
    details: [{
      kind: 'documents', title: '文件回送',
      headers: ['店點', '日期', '作業', '狀態', '件數', '判斷及查核', '回送狀況'],
      rows: Array.from({ length: 45 }, () => ['測試店', '2026-12-11', '續約', '待點收', 1, '', '已回送 & 待點收'])
    }],
    reviews: [{ store: '測試店', rating: 4, count: 20, themes: '服務評論', url: 'https://example.test/?a=1&b=2' }],
    reviewDate: '2026-12-11'
  });

  const blob = await writeStoreOperationsPptx(deck, Zip);
  assert.equal(blob.type, 'application/vnd.openxmlformats-officedocument.presentationml.presentation');
  const archive = await Zip.loadAsync(await blob.arrayBuffer(), { checkCRC32: true });
  const types = await archive.file('[Content_Types].xml').async('string');
  assert.match(types, /PartName="\/ppt\/slideMasters\/slideMaster1\.xml"/);
  for (const [, part] of types.matchAll(/<Override\b[^>]*PartName="\/([^"]+)"/g)) {
    assert.ok(archive.file(part), 'Declared part missing: ' + part);
  }

  const root = await archive.file('ppt/presentation.xml').async('string');
  assert.doesNotMatch(root, /notesMasterIdLst/);
  assert.equal(Object.keys(archive.files).some(name => /^ppt\/notes(Masters|Slides)\//.test(name)), false);
  for (const name of Object.keys(archive.files).filter(name => name.endsWith('.rels'))) {
    const relationships = await archive.file(name).async('string');
    const directory = name === '_rels/.rels' ? '' : posix.dirname(name).replace(/\/_rels$/, '');
    for (const [tag, target] of relationships.matchAll(/<Relationship\b[^>]*Target="([^"]+)"[^>]*\/>/g)) {
      if (tag.includes('TargetMode="External"')) continue;
      assert.ok(archive.file(posix.join(directory, target)), 'Missing relationship target: ' + name + ' ' + target);
    }
  }

  const slides = Object.keys(archive.files).filter(name => /^ppt\/slides\/slide\d+\.xml$/.test(name));
  assert.ok(slides.length > 6);
  let joined = '';
  for (const name of slides) {
    const xml = await archive.file(name).async('string');
    assert.match(xml, /<a:tbl>/);
    assert.match(xml, /<a:tcPr[^>]*anchor="ctr"/);
    assert.doesNotMatch(xml, /anchor="mid"/);
    joined += xml;
  }
  assert.equal((joined.match(/已回送 &amp; 待點收/g) || []).length, 45);
  const links = await Promise.all(Object.keys(archive.files).filter(name => name.endsWith('.rels'))
    .map(name => archive.file(name).async('string')));
  assert.ok(links.some(xml => xml.includes('a=1&amp;b=2')));
});
