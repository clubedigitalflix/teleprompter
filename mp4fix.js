/* mp4fix.js
 * Converte um MP4 "fragmentado" (o que o Safari do iPhone e o Chrome gravam com
 * MediaRecorder) em um MP4 padrão, com o índice (moov) completo no início.
 * Não recodifica nada: só reorganiza o arquivo, então é rápido e não perde qualidade.
 * Editores como CapCut, InShot e Premiere lidam muito melhor com esse formato.
 */
(function (root) {
  'use strict';

  const CONTAINERS = new Set(['moov', 'trak', 'mdia', 'minf', 'stbl', 'mvex', 'moof', 'traf', 'edts', 'dinf']);
  const td = new TextDecoder('latin1');

  /* ---------- leitura ---------- */
  function readBoxes(u8, start, end) {
    const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
    const out = [];
    let p = start;
    while (p + 8 <= end) {
      let size = dv.getUint32(p);
      const type = td.decode(u8.subarray(p + 4, p + 8));
      let hdr = 8;
      if (size === 1) { size = Number(dv.getBigUint64(p + 8)); hdr = 16; }
      else if (size === 0) size = end - p;
      if (size < hdr || p + size > end) break; // arquivo truncado: para aqui
      const box = { type, start: p, size, hdr, end: p + size };
      if (CONTAINERS.has(type)) box.kids = readBoxes(u8, p + hdr, p + size);
      out.push(box);
      p += size;
    }
    return out;
  }
  const find = (boxes, type) => boxes && boxes.find(b => b.type === type);
  const findAll = (boxes, type) => (boxes || []).filter(b => b.type === type);
  const path = (box, ...types) => { let b = box; for (const t of types) { b = find(b && b.kids, t); if (!b) return null; } return b; };

  /* ---------- escrita ---------- */
  function u32(n) { const b = new Uint8Array(4); new DataView(b.buffer).setUint32(0, n >>> 0); return b; }
  function concat(parts) {
    let n = 0; for (const p of parts) n += p.length;
    const o = new Uint8Array(n); let k = 0;
    for (const p of parts) { o.set(p, k); k += p.length; }
    return o;
  }
  function box(type, ...parts) {
    const body = concat(parts);
    const o = new Uint8Array(8 + body.length);
    new DataView(o.buffer).setUint32(0, o.length);
    for (let i = 0; i < 4; i++) o[4 + i] = type.charCodeAt(i);
    o.set(body, 8);
    return o;
  }
  function fullbox(type, version, flags, ...parts) {
    return box(type, new Uint8Array([version, (flags >> 16) & 255, (flags >> 8) & 255, flags & 255]), ...parts);
  }
  function u32s(arr) { const o = new Uint8Array(arr.length * 4); const dv = new DataView(o.buffer); arr.forEach((v, i) => dv.setUint32(i * 4, v >>> 0)); return o; }
  function i32s(arr) { const o = new Uint8Array(arr.length * 4); const dv = new DataView(o.buffer); arr.forEach((v, i) => dv.setInt32(i * 4, v | 0)); return o; }
  const raw = (u8, b) => u8.slice(b.start, b.end);

  /* mvhd / mdhd / tkhd: troca a duração mantendo o resto igual */
  function withDuration(u8, b, dur, kind) {
    const c = raw(u8, b); const dv = new DataView(c.buffer);
    const v = c[b.hdr];
    const base = b.hdr + 4;
    // mvhd/mdhd: [criação, modificação, timescale, duração]; tkhd: [criação, modificação, track_ID, reservado, duração]
    const off = kind === 'tkhd' ? (v === 1 ? base + 8 + 8 + 4 + 4 : base + 4 + 4 + 4 + 4)
                                : (v === 1 ? base + 8 + 8 + 4 : base + 4 + 4 + 4);
    if (v === 1) dv.setBigUint64(off, BigInt(Math.round(dur))); else dv.setUint32(off, Math.min(0xffffffff, Math.round(dur)));
    return c;
  }
  function timescaleOf(u8, b) {
    const dv = new DataView(u8.buffer, u8.byteOffset);
    const v = u8[b.start + b.hdr];
    return dv.getUint32(b.start + b.hdr + 4 + (v === 1 ? 16 : 8));
  }

  /* ---------- ritmo dos quadros ----------
   * O vídeo gravado pelo navegador vem com o tempo entre quadros irregular
   * (ex.: 50 ms, 16 ms, 33 ms…). Editores como o CapCut corrigem sozinhos, mas a
   * galeria do celular toca do jeito que veio e parece travado. Aqui cada quadro é
   * encaixado na grade regular mais próxima (ex.: a cada 1/30 s), sem mudar a
   * duração total, então o som continua sincronizado. */
  function isVideo(t) {
    const hdlr = path(t.trak, 'mdia', 'hdlr');
    return !!hdlr && t.u8 && td.decode(t.u8.subarray(hdlr.start + hdlr.hdr + 8, hdlr.start + hdlr.hdr + 12)) === 'vide';
  }
  function evenOut(s) {
    if (s.length < 10 || s.some(x => x.cto)) return; // com quadros B não mexe
    const orig = []; let total = 0;
    for (const x of s) { orig.push(total); total += x.dur; }
    // duração típica de um quadro (ex.: 1/30 s), robusta a quadros alternando rápido/devagar
    const pairs = [];
    for (let i = 0; i + 2 < orig.length; i++) pairs.push((orig[i + 2] - orig[i]) / 2);
    pairs.sort((a, b) => a - b);
    const P = Math.round(pairs[pairs.length >> 1]);
    if (!(P >= 2)) return;
    // cada quadro avança um número inteiro de "passos", o mais perto possível do tempo real
    const out = [0];
    for (let i = 1; i < s.length; i++) {
      const prev = out[i - 1];
      const m = Math.round((orig[i] - prev) / P);
      // quadro adiantado: ocupa o próximo passo; se já estiver muito à frente do tempo real, meio passo
      const t = m >= 1 ? prev + m * P : (prev + P - orig[i] > 1.5 * P ? prev + Math.round(P / 2) : prev + P);
      if (Math.abs(t - orig[i]) > 3 * P) return; // sairia de sincronia (>~100 ms): deixa como veio
      out.push(t);
    }
    const last = s.length - 1;
    for (let i = 0; i < last; i++) s[i].dur = out[i + 1] - out[i];
    s[last].dur = Math.max(P, total - out[last]);
  }

  /* ---------- conversão ---------- */
  /* src (opcional): usado quando o vídeo NÃO está todo na memória (vídeo longo no iPhone).
   * Aí u8 tem só os cabeçalhos (ftyp/moov/moof) emendados, src.abs diz onde cada um
   * estava no arquivo e src.piece(pos, n) devolve um pedaço do arquivo original (Blob). */
  function remux(u8, src) {
    const total = src ? src.total : u8.length;
    const piece = (pos, n) => src ? src.piece(pos, n) : u8.subarray(pos, pos + n);
    const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
    const top = readBoxes(u8, 0, u8.length);
    const moov = find(top, 'moov');
    const moofs = findAll(top, 'moof');
    if (!moov || !moofs.length) return null; // já é MP4 normal (ou não é MP4): não mexe

    // trilhas
    const tracks = new Map();
    for (const trak of findAll(moov.kids, 'trak')) {
      const tkhd = path(trak, 'tkhd'), mdhd = path(trak, 'mdia', 'mdhd');
      if (!tkhd || !mdhd) continue;
      const v = u8[tkhd.start + tkhd.hdr];
      const id = dv.getUint32(tkhd.start + tkhd.hdr + 4 + (v === 1 ? 16 : 8));
      tracks.set(id, { id, trak, tkhd, mdhd, ts: timescaleOf(u8, mdhd), u8, samples: [], chunks: [], startDts: null, nextDts: 0, def: {} });
    }
    // padrões do trex
    for (const trex of findAll(path(moov, 'mvex') && path(moov, 'mvex').kids, 'trex')) {
      const p = trex.start + trex.hdr + 4;
      const t = tracks.get(dv.getUint32(p));
      if (t) t.def = { dur: dv.getUint32(p + 8), size: dv.getUint32(p + 12), flags: dv.getUint32(p + 16) };
    }

    // amostras de cada fragmento
    for (const moof of moofs) {
      for (const traf of findAll(moof.kids, 'traf')) {
        const tfhd = find(traf.kids, 'tfhd'); if (!tfhd) continue;
        let p = tfhd.start + tfhd.hdr;
        const tf = dv.getUint32(p) & 0xffffff; p += 4;
        const t = tracks.get(dv.getUint32(p)); p += 4;
        if (!t) continue;
        let base = src ? src.abs.get(moof.start) : moof.start;
        if (tf & 0x1) { base = Number(dv.getBigUint64(p)); p += 8; }
        if (tf & 0x2) p += 4;
        const dDur = tf & 0x8 ? (p += 4, dv.getUint32(p - 4)) : t.def.dur;
        const dSize = tf & 0x10 ? (p += 4, dv.getUint32(p - 4)) : t.def.size;
        const dFlags = tf & 0x20 ? (p += 4, dv.getUint32(p - 4)) : t.def.flags;

        const tfdt = find(traf.kids, 'tfdt');
        if (tfdt) {
          const v = u8[tfdt.start + tfdt.hdr], q = tfdt.start + tfdt.hdr + 4;
          t.nextDts = v === 1 ? Number(dv.getBigUint64(q)) : dv.getUint32(q);
        }
        let pos = null;
        for (const trun of findAll(traf.kids, 'trun')) {
          let q = trun.start + trun.hdr;
          const v = u8[q];
          const rf = dv.getUint32(q) & 0xffffff; q += 4;
          const n = dv.getUint32(q); q += 4;
          if (rf & 0x1) { pos = base + dv.getInt32(q); q += 4; }
          else if (pos === null) pos = base;
          let first = null;
          if (rf & 0x4) { first = dv.getUint32(q); q += 4; }
          const chunk = { track: t, first: t.samples.length, count: 0, parts: [], pos: pos, bytes: 0 };
          for (let i = 0; i < n; i++) {
            const dur = rf & 0x100 ? (q += 4, dv.getUint32(q - 4)) : dDur;
            const size = rf & 0x200 ? (q += 4, dv.getUint32(q - 4)) : dSize;
            let flags = rf & 0x400 ? (q += 4, dv.getUint32(q - 4)) : dFlags;
            if (i === 0 && first !== null) flags = first;
            let cto = 0;
            if (rf & 0x800) { cto = v === 0 ? dv.getUint32(q) : dv.getInt32(q); q += 4; }
            if (pos + size > total) break; // fim truncado
            if (t.startDts === null) t.startDts = t.nextDts;
            t.samples.push({ dur, size, cto, sync: !((flags >> 16) & 1) });
            chunk.bytes += size;
            chunk.count++;
            pos += size; t.nextDts += dur;
          }
          // as amostras de um trun ficam lado a lado no arquivo: um pedaço só
          if (chunk.count) { chunk.parts.push(piece(chunk.pos, chunk.bytes)); t.chunks.push(chunk); }
        }
      }
    }

    const live = [...tracks.values()].filter(t => t.samples.length);
    if (!live.length) return null;
    // a última amostra às vezes vem com duração 0: usa a anterior
    for (const t of live) {
      const s = t.samples;
      for (let i = 0; i < s.length; i++) if (!s[i].dur) s[i].dur = i ? s[i - 1].dur : (s[i + 1] ? s[i + 1].dur : 1);
      if (isVideo(t)) evenOut(s);
    }

    const mvhd = find(moov.kids, 'mvhd');
    const movieTs = timescaleOf(u8, mvhd);
    const startSec = Math.min(...live.map(t => t.startDts / t.ts));

    // ordem dos pedaços no mdat = ordem original (áudio e vídeo intercalados)
    const order = [];
    for (const t of live) for (const c of t.chunks) order.push(c);
    order.sort((a, b) => a.pos - b.pos);
    let off = 0;
    for (const c of order) { c.rel = off; off += c.bytes; }
    const mdatSize = off;

    function buildMoov(mdatStart) {
      let movieDur = 0;
      const traks = live.map(t => {
        const s = t.samples;
        const mediaDur = s.reduce((a, x) => a + x.dur, 0);
        const delaySec = t.startDts / t.ts - startSec;
        const delayMovie = Math.round(delaySec * movieTs);
        const trackMovieDur = Math.round(mediaDur / t.ts * movieTs) + delayMovie;
        movieDur = Math.max(movieDur, trackMovieDur);

        // stts
        const stts = [];
        for (const x of s) { const l = stts[stts.length - 1]; if (l && l[1] === x.dur) l[0]++; else stts.push([1, x.dur]); }
        // ctts
        let ctts = null;
        if (s.some(x => x.cto)) {
          const r = []; const neg = s.some(x => x.cto < 0);
          for (const x of s) { const l = r[r.length - 1]; if (l && l[1] === x.cto) l[0]++; else r.push([1, x.cto]); }
          ctts = fullbox('ctts', neg ? 1 : 0, 0, u32(r.length), ...r.map(([n, c]) => concat([u32(n), neg ? i32s([c]) : u32(c)])));
        }
        // stss (só se houver quadros que não são chave)
        let stss = null;
        if (s.some(x => !x.sync)) { const idx = []; s.forEach((x, i) => { if (x.sync) idx.push(i + 1); }); stss = fullbox('stss', 0, 0, u32(idx.length), u32s(idx)); }
        // stsc / stco
        const stsc = [];
        t.chunks.forEach((c, i) => { const l = stsc[stsc.length - 1]; if (!l || l[1] !== c.count) stsc.push([i + 1, c.count, 1]); });
        const stco = t.chunks.map(c => mdatStart + c.rel);

        const st = path(t.trak, 'mdia', 'minf', 'stbl');
        const stbl = box('stbl',
          raw(u8, find(st.kids, 'stsd')),
          fullbox('stts', 0, 0, u32(stts.length), ...stts.map(([n, d]) => u32s([n, d]))),
          ...(ctts ? [ctts] : []),
          ...(stss ? [stss] : []),
          fullbox('stsc', 0, 0, u32(stsc.length), ...stsc.map(e => u32s(e))),
          fullbox('stsz', 0, 0, u32(0), u32(s.length), u32s(s.map(x => x.size))),
          fullbox('stco', 0, 0, u32(stco.length), u32s(stco))
        );
        const minfOld = path(t.trak, 'mdia', 'minf');
        const minf = box('minf', ...minfOld.kids.filter(b => b.type !== 'stbl').map(b => raw(u8, b)), stbl);
        const mdiaOld = path(t.trak, 'mdia');
        const mdia = box('mdia', ...mdiaOld.kids.map(b =>
          b.type === 'mdhd' ? withDuration(u8, b, mediaDur, 'mdhd') : b.type === 'minf' ? minf : raw(u8, b)));
        // lista de edição: atraso inicial (se houver) + mídia inteira
        const edits = [];
        if (delayMovie > 0) edits.push([delayMovie, -1]);
        edits.push([Math.round(mediaDur / t.ts * movieTs), s[0].cto > 0 ? s[0].cto : 0]);
        const edts = box('edts', fullbox('elst', 0, 0, u32(edits.length), ...edits.map(([d, m]) => concat([u32(d), i32s([m]), u32(0x00010000)]))));
        return box('trak', withDuration(u8, t.tkhd, trackMovieDur, 'tkhd'), edts, mdia);
      });
      const others = moov.kids.filter(b => !['mvhd', 'trak', 'mvex'].includes(b.type)).map(b => raw(u8, b));
      return box('moov', withDuration(u8, mvhd, movieDur, 'mvhd'), ...traks, ...others);
    }

    const ftyp = box('ftyp', new TextEncoder().encode('isom'), u32(0x200), new TextEncoder().encode('isomiso2avc1mp41'));
    // o moov tem sempre o mesmo tamanho (stco é 32 bits), então dá para medir e montar de novo
    const probe = buildMoov(0);
    const mdatStart = ftyp.length + probe.length + 8;
    const moovOut = buildMoov(mdatStart);
    const mdatHdr = concat([u32(mdatSize + 8), new TextEncoder().encode('mdat')]);
    const parts = [ftyp, moovOut, mdatHdr];
    for (const c of order) parts.push(...c.parts);
    return parts;
  }

  /* Lê do Blob só os cabeçalhos (ftyp/moov/moof), pulando o vídeo em si (mdat).
   * Assim um vídeo de 15 minutos (quase 1 GB) não precisa ser carregado inteiro na memória,
   * que é o que fazia o Safari do iPhone fechar a página em gravações longas. */
  async function scan(blob) {
    const N = blob.size, keep = [], abs = new Map();
    const read = async (a, b) => new Uint8Array(await blob.slice(a, b).arrayBuffer());
    let p = 0, m = 0;
    while (p + 8 <= N) {
      const h = await read(p, Math.min(N, p + 16));
      const hv = new DataView(h.buffer, h.byteOffset, h.byteLength);
      let size = hv.getUint32(0), hdr = 8;
      const type = td.decode(h.subarray(4, 8));
      if (size === 1) { if (h.length < 16) break; size = Number(hv.getBigUint64(8)); hdr = 16; }
      else if (size === 0) size = N - p;
      if (size < hdr || p + size > N) break; // arquivo truncado: para aqui
      if (type !== 'mdat' && type !== 'free' && type !== 'skip') {
        if (size > 64 * 1048576) return null; // cabeçalho gigante: não é o formato esperado
        keep.push(await read(p, p + size)); abs.set(m, p); m += size;
      }
      p += size;
    }
    return { meta: concat(keep), total: N, abs, piece: (a, n) => blob.slice(a, a + n) };
  }

  /* Recebe um Blob, devolve um Blob MP4 padrão (ou o original se não precisar/der erro). */
  async function fixMp4(blob) {
    try {
      const src = await scan(blob);
      const parts = src && remux(src.meta, src);
      return parts ? new Blob(parts, { type: 'video/mp4' }) : blob;
    } catch (e) {
      console.warn('mp4fix: mantendo o arquivo original', e);
      return blob;
    }
  }

  root.mp4fix = { remux, fixMp4 };
  if (typeof module !== 'undefined') module.exports = { remux, fixMp4 };
})(typeof self !== 'undefined' ? self : globalThis);
