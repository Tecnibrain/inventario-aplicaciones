/* ============================================================================
   25. VULNERABILIDADES  ·  los CVE que cuelgan del software instalado
   ----------------------------------------------------------------------------
   El inventario dice QUE hay instalado. Esto dice QUE SE SABE de lo que hay
   instalado: que CVE afecta a cada version, con que severidad y con que
   actualizacion se cierra. Es la pieza que convierte «va catorce versiones por
   detras» en «va por detras y tiene siete criticas abiertas».

   Sale de la misma consulta de solo lectura que el resto: la tabla
   DeviceTvmSoftwareVulnerabilities de Advanced Hunting. No hace falta ningun
   permiso de escritura, ningun servidor y ningun secreto; lo que se carga no
   sale de esta pagina, igual que todo lo demas.

   Un export de CVE trae una fila por equipo x aplicacion x CVE, asi que la
   MISMA aplicacion aparece repetida tantas veces como vulnerabilidades tenga.
   Si eso entrase tal cual en el inventario, un Chrome con treinta CVE contaria
   como treinta instalaciones. Por eso el archivo se parte en dos: los CVE van a
   su propio almacen y al inventario le llega una copia sin repetidos.
   ========================================================================== */

const V = {
  on: false, fuente: '', filas: 0, cortado: false,
  cves: new Map(),      // CVE      -> { cve, sev, ord, cvss, fix, devs:Set, apps:Set }
  apps: new Map(),      // clave    -> { key, vendor, app, cves:Set, devs:Set, peor, crit, alta }
  devs: new Map(),      // equipo   -> { dev, cves:Set, crit, alta, media, baja, apps:Set, peor, det:[] }
  sev: { crit: 0, alta: 0, media: 0, baja: 0 }
};

/* Cuantos CVE se recuerdan con detalle por equipo. Para la ficha del equipo
   sobra con unos cientos, y asi un parque grande no se come la memoria. */
const V_DET_TOPE = 500;

/* Columnas propias de un export de vulnerabilidades. El resto -equipo,
   fabricante, aplicacion, version- las detecta el lector de siempre. */
const V_ROLES = [
  ['cve',  ['cveid', 'cve', 'idcve', 'cvenumber', 'vulnerabilityid', 'vulnerabilidad', 'vulnerability']],
  ['sev',  ['vulnerabilityseveritylevel', 'severitylevel', 'severity', 'severidad',
            'nivelseveridad', 'nivelderiesgo', 'criticidad', 'riesgo']],
  ['cvss', ['cvssscore', 'cvss', 'basescore', 'puntuacion', 'puntuacioncvss', 'score']],
  ['fix',  ['recommendedsecurityupdate', 'recommendedsecurityupdateid', 'securityupdate',
            'actualizacionrecomendada', 'parcherecomendado', 'remediacion', 'solucion']],
  ['pub',  ['vulnerabilitypublisheddate', 'publisheddate', 'fechapublicacion', 'published',
            'fechadivulgacion']]
];

/** Igual que detectColumns, pero con los papeles de vulnerabilidad. */
function detectaVulns(headers) {
  const cols = {}, used = new Set();
  const H = headers.map((h, i) => ({ i, raw: h, n: norm(h) }));
  for (const [role, keys] of V_ROLES) {
    let hit = H.find(h => !used.has(h.i) && keys.includes(h.n));
    if (!hit) hit = H.find(h => !used.has(h.i) && keys.some(k => k.length > 3 && h.n.includes(k)));
    if (hit) { cols[role] = hit.i; used.add(hit.i); }
  }
  return cols;
}

/* ---- 25.1 severidad ------------------------------------------------------
   Defender devuelve Critical/High/Medium/Low. Una consola en espanol devuelve
   Critica/Alta/Media/Baja, y algun export trae solo el CVSS. Se aceptan las
   tres cosas y se reducen a cuatro peldanos, que es lo unico que se pinta.
   ------------------------------------------------------------------------ */
const SEV = {
  crit:  { k: 'crit',  l: 'Crítica', ord: 4, cls: 'crit' },
  alta:  { k: 'alta',  l: 'Alta',    ord: 3, cls: 'serious' },
  media: { k: 'media', l: 'Media',   ord: 2, cls: 'warn' },
  baja:  { k: 'baja',  l: 'Baja',    ord: 1, cls: 'off'  }
};
const SEV_ORDEN = ['crit', 'alta', 'media', 'baja'];

/** Normaliza la severidad. Si no viene, se deduce del CVSS. */
function sevDe(txt, cvss) {
  const t = norm(txt);
  if (t) {
    if (t.startsWith('crit')) return 'crit';
    if (t.startsWith('high') || t.startsWith('alt')) return 'alta';
    if (t.startsWith('med') || t.startsWith('mod')) return 'media';
    if (t.startsWith('low') || t.startsWith('baj')) return 'baja';
  }
  const n = parseFloat(String(cvss || '').replace(',', '.'));
  if (isFinite(n) && n > 0) return n >= 9 ? 'crit' : n >= 7 ? 'alta' : n >= 4 ? 'media' : 'baja';
  return 'media';                                  // sin dato: ni lo peor ni lo mejor
}
const sevPill = k => {
  const s = SEV[k] || SEV.media;
  return `<span class="sem sem-pill ${s.cls}">${s.l}</span>`;
};
/** La peor de dos severidades. */
const sevPeor = (a, b) => !a ? b : !b ? a : (SEV[a].ord >= SEV[b].ord ? a : b);

/* ---- 25.2 carga ---------------------------------------------------------- */

/** Vacia el almacen de CVE. Lo llama el reset del modelo. */
function resetVulns() {
  V.on = false; V.fuente = ''; V.filas = 0; V.cortado = false;
  V.cves = new Map(); V.apps = new Map(); V.devs = new Map();
  V.sev = { crit: 0, alta: 0, media: 0, baja: 0 };
}

/**
 * Lee la cuadricula de un export de CVE. Devuelve la misma cuadricula sin
 * filas repetidas -una por equipo, aplicacion y version- para que el modelo de
 * inventario la cargue sin contar una instalacion por cada vulnerabilidad.
 * Si el archivo no trae columna de CVE, devuelve null y no toca nada.
 */
function cargaVulns(grid, fileName, reset) {
  if (!grid || grid.length < 2) return null;
  const headers = (grid[0] || []).map(h => String(h == null ? '' : h).trim());
  const vc = detectaVulns(headers);
  if (vc.cve == null) return null;                 // no es un export de vulnerabilidades

  const c = detectColumns(headers);
  if (c.app == null && c.device == null) return null;

  if (reset) resetVulns();
  const cel = (f, i) => i == null ? '' : String(f[i] == null ? '' : f[i]).trim();

  const vistas = new Set();                        // claves equipo|app|version ya emitidas
  const fuera = [grid[0]];
  let n = 0;

  for (let r = 1; r < grid.length; r++) {
    const f = grid[r];
    if (!f) continue;
    const cve = cel(f, vc.cve).toUpperCase();
    if (!cve) continue;
    const dev    = cel(f, c.device);
    const app    = cel(f, c.app);
    const vendor = cel(f, c.vendor);
    const ver    = cel(f, c.ver);
    const cvss   = cel(f, vc.cvss);
    const fix    = cel(f, vc.fix);
    const sev    = sevDe(cel(f, vc.sev), cvss);
    const nDev   = c.count != null ? (parseInt(String(cel(f, c.count)).replace(/[^\d]/g, ''), 10) || 0) : 0;
    n++;

    // --- el CVE
    let o = V.cves.get(cve);
    if (!o) V.cves.set(cve, o = { cve, sev, cvss, fix, devs: new Set(), apps: new Set(), nDev: 0 });
    else {
      o.sev = sevPeor(o.sev, sev);
      if (!o.cvss && cvss) o.cvss = cvss;
      if (!o.fix && fix) o.fix = fix;
    }
    if (dev) o.devs.add(dev);
    // La consulta de resumen agrupa por CVE y no trae nombre de equipo, sino un
    // recuento. Es el unico numero de alcance que hay en ese archivo, asi que se
    // guarda aparte: el maximo, porque el mismo CVE puede venir en varias filas.
    else if (nDev > 0) o.nDev = Math.max(o.nDev, nDev);

    // --- la aplicacion afectada
    if (app) {
      const key = claveApp(vendor, app);
      o.apps.add(key);
      let a = V.apps.get(key);
      if (!a) V.apps.set(key, a = { key, vendor, app, cves: new Set(), devs: new Set(),
                                    peor: sev, crit: 0, alta: 0 });
      if (!a.cves.has(cve)) {
        a.cves.add(cve);
        if (sev === 'crit') a.crit++; else if (sev === 'alta') a.alta++;
      }
      a.peor = sevPeor(a.peor, sev);
      if (dev) a.devs.add(dev);
    }

    // --- el equipo
    if (dev) {
      let d = V.devs.get(dev);
      if (!d) V.devs.set(dev, d = { dev, cves: new Set(), crit: 0, alta: 0, media: 0,
                                    baja: 0, apps: new Set(), peor: sev, det: [] });
      if (!d.cves.has(cve)) { d.cves.add(cve); d[sev]++; }
      d.peor = sevPeor(d.peor, sev);
      if (app) d.apps.add(claveApp(vendor, app));
      if (d.det.length < V_DET_TOPE) d.det.push({ cve, sev, app, vendor, ver, fix, cvss });
      else d.cortado = true;
    }

    // --- la copia para el inventario, sin repetir la misma instalacion
    const clave = dev + '\u0000' + vendor + '\u0000' + app + '\u0000' + ver;
    if (!vistas.has(clave)) { vistas.add(clave); fuera.push(f); }
  }

  if (!n) return null;

  // Recuento por severidad sobre CVE distintos, no sobre filas: un CVE que
  // afecta a cuatrocientos equipos es UNA vulnerabilidad, no cuatrocientas.
  V.sev = { crit: 0, alta: 0, media: 0, baja: 0 };
  V.cves.forEach(o => V.sev[o.sev]++);
  V.on = true;
  V.filas += n;
  V.fuente = fileName || V.fuente;
  return { grid: fuera, filas: n, cves: V.cves.size, equipos: V.devs.size,
           quitadas: n - (fuera.length - 1) };
}

/* ---- 25.2b copia de seguridad -------------------------------------------
   El inventario vuelve solo al recargar la pagina, asi que los CVE tienen que
   volver con el o la ficha del equipo se quedaria a medias. IndexedDB clona
   Map y Set directamente, de modo que basta con entregar el objeto.
   ------------------------------------------------------------------------ */
function volcadoVulns() {
  return { fuente: V.fuente, filas: V.filas, sev: V.sev,
           cves: V.cves, apps: V.apps, devs: V.devs };
}
function montaVulns(p) {
  if (!p || !p.cves || !p.cves.size) { resetVulns(); return false; }
  V.cves = p.cves; V.apps = p.apps; V.devs = p.devs;
  V.sev = p.sev || { crit: 0, alta: 0, media: 0, baja: 0 };
  V.fuente = p.fuente || ''; V.filas = p.filas || 0;
  V.on = true;
  return true;
}

/* ---- 25.3 consultas al almacen ------------------------------------------- */
const vulnsDe = dev => V.devs.get(dev) || null;
const vulnsDeApp = key => V.apps.get(key) || null;
/** Equipos con al menos una critica o alta. Es la lista de trabajo real. */
function vulnsUrgentes() {
  const out = [];
  V.devs.forEach(d => { if (d.crit || d.alta) out.push(d); });
  return out;
}

/* ---- 25.4 la ficha del equipo -------------------------------------------- */
function bloqueVulns(dev) {
  const d = vulnsDe(dev);
  if (!V.on) return '';
  if (!d) return sec('Vulnerabilidades conocidas') +
    `<div class="banner" style="margin:14px 0 0">${ico('info')}<div>
      <b>Sin vulnerabilidades registradas para este equipo.</b> O no tiene ninguna, o no
      venía en el export de CVE que está cargado.</div></div>`;

  const total = d.cves.size;
  const facts = [
    ['Vulnerabilidades', `<span class="big">${fmt(total)}</span>`],
    ['Peor severidad', sevPill(d.peor)],
    ['Críticas', d.crit ? `<b style="color:var(--crit-ink)">${fmt(d.crit)}</b>` : '<span class="muted">0</span>'],
    ['Altas', d.alta ? `<b style="color:var(--serious-ink)">${fmt(d.alta)}</b>` : '<span class="muted">0</span>'],
    ['Aplicaciones afectadas', fmt(d.apps.size)]
  ];

  // Las actualizaciones que cierran lo critico y lo alto: lo accionable.
  const arreglos = new Map();
  d.det.forEach(x => {
    if (x.sev !== 'crit' && x.sev !== 'alta') return;
    const k = x.fix || '';
    if (!k) return;
    const a = arreglos.get(k) || { fix: k, n: 0, apps: new Set() };
    a.n++; if (x.app) a.apps.add(x.app);
    arreglos.set(k, a);
  });
  const lista = arreglos.size ? `<div class="fact" style="grid-column:1/-1"><dt>Cierra lo crítico y lo alto</dt><dd>
    <div>${Array.from(arreglos.values())
      .sort((a, b) => b.n - a.n).slice(0, 12)
      .map(a => `<span class="pill" style="margin:0 6px 5px 0;font-family:var(--font-m)" title="${esc(Array.from(a.apps).join(', '))}">${esc(truncate(a.fix, 44))} <b>${fmt(a.n)}</b></span>`).join('')}</div></dd></div>` : '';

  const orden = d.det.slice().sort((a, b) =>
    (SEV[b.sev].ord - SEV[a.sev].ord) || String(a.cve).localeCompare(String(b.cve)));

  return sec('Vulnerabilidades conocidas',
      d.cortado ? `Las ${fmt(V_DET_TOPE)} primeras de este equipo, de ${fmt(total)}`
                : 'Lo que Defender sabe del software que tiene instalado') +
    `<div class="sheet"><dl class="facts">${
      facts.map(x => `<div class="fact"><dt>${x[0]}</dt><dd>${x[1]}</dd></div>`).join('')
    }${lista}</dl></div>` +
    mtable({ id: 'devCve', title: 'CVE de este equipo',
      sub: `${fmt(orden.length)} filas · ordenadas por severidad`,
      data: orden, sort: { k: 'sev', d: -1 },
      cols: [{ k: 'cve', l: 'CVE' }, { k: 'sev', l: 'Severidad' }, { k: 'app', l: 'Aplicación' },
             { k: 'ver', l: 'Versión' }, { k: 'fix', l: 'Se cierra con' }],
      cell: (c, x) => {
        if (c.k === 'sev') return sevPill(x.sev);
        if (c.k === 'cve') return `<span class="mono">${esc(x.cve)}</span>` +
          (x.cvss ? `<div class="mini mono" style="color:var(--ink-4)">CVSS ${esc(x.cvss)}</div>` : '');
        if (c.k === 'app') return celdaIc(x.app || '—', x.vendor || x.app, x.vendor, 'sm');
        if (c.k === 'fix') return x.fix ? `<span class="mono mini">${esc(truncate(x.fix, 48))}</span>`
                                       : '<span class="muted">—</span>';
        return esc(x[c.k] || '—');
      },
      exportar: true, vacio: 'Sin CVE para este equipo' });
}

/* ---- 25.5 la vista ------------------------------------------------------- */
function vVulnerabilidades() {
  if (!V.on) return viewHead('Vulnerabilidades',
      'Los CVE que cuelgan del software instalado, en modo consulta') +
    `<div class="banner" style="margin:18px 0 0">${ico('info')}<div>
      <b>Todavía no hay datos de vulnerabilidades.</b>
      Esta vista se llena con un export de <span class="mono">DeviceTvmSoftwareVulnerabilities</span>.
      En <b>Origen de datos</b> tienes la consulta lista para copiar en Advanced Hunting, o para
      ejecutarla desde aquí si has registrado la aplicación. Luego arrastras el CSV tal cual:
      se reconoce solo por la columna de CVE.
      <div style="margin-top:10px">
        <button class="alert-a" data-go="datos">Ir a Origen de datos</button>
      </div>
      <p class="mini" style="margin:10px 0 0;color:var(--ink-4)">
        El permiso que hace falta es de <b>solo lectura</b>
        (<span class="mono">ThreatHunting.Read.All</span>). No se escribe nada en Intune ni en
        Defender, y lo que cargues no sale de esta página.</p>
    </div></div>`;

  const totalCve = V.cves.size;
  const afectados = V.devs.size;
  const urgentes = vulnsUrgentes();
  const parque = M.devInfo.size || afectados;
  const pct = parque ? Math.round(afectados * 100 / parque) : 0;
  // Sin nombres de equipo, lo unico que se puede decir del alcance es cuantos
  // equipos tiene el CVE mas extendido. No es un total: es una cota inferior.
  let alcance = 0;
  if (!afectados) V.cves.forEach(o => { if (o.nDev > alcance) alcance = o.nDev; });

  /* --- CVE por severidad, para la barra --- */
  const porSev = SEV_ORDEN.map(k => [SEV[k].l, V.sev[k], 'sev', k]).filter(x => x[1]);

  /* --- las aplicaciones que mas CVE arrastran --- */
  const apps = [];
  V.apps.forEach(a => apps.push({
    key: a.key, app: a.app || a.key, vendor: a.vendor, cves: a.cves.size,
    devs: a.devs.size, crit: a.crit, alta: a.alta, peor: a.peor,
    ord: SEV[a.peor].ord
  }));
  apps.sort((x, y) => (y.crit - x.crit) || (y.alta - x.alta) || (y.cves - x.cves));

  /* --- los CVE mas extendidos --- */
  const cves = [];
  V.cves.forEach(o => cves.push({ cve: o.cve, sev: o.sev, cvss: o.cvss, fix: o.fix,
                                  devs: o.devs.size || o.nDev, apps: o.apps.size,
                                  ord: SEV[o.sev].ord }));
  cves.sort((x, y) => (y.ord - x.ord) || (y.devs - x.devs));

  /* --- los equipos peor parados --- */
  const devs = [];
  V.devs.forEach(d => devs.push({ dev: d.dev, cves: d.cves.size, crit: d.crit, alta: d.alta,
                                  apps: d.apps.size, peor: d.peor, ord: SEV[d.peor].ord }));
  devs.sort((x, y) => (y.crit - x.crit) || (y.alta - x.alta) || (y.cves - x.cves));

  /* --- la actualizacion que mas cierra: por donde empezar --- */
  const fixes = new Map();
  V.cves.forEach(o => {
    if (o.sev !== 'crit' && o.sev !== 'alta') return;
    if (!o.fix) return;
    const a = fixes.get(o.fix) || { fix: o.fix, cves: 0, devs: new Set(), nDev: 0 };
    a.cves++; o.devs.forEach(d => a.devs.add(d));
    // Sin nombres de equipo no se pueden unir dos CVE sin contar dos veces el
    // mismo equipo, asi que se usa el mayor: es una cota, no una suma.
    a.nDev = Math.max(a.nDev, o.nDev || 0);
    fixes.set(o.fix, a);
  });
  const palanca = Array.from(fixes.values())
    .map(a => ({ fix: a.fix, cves: a.cves, devs: a.devs.size || a.nDev }))
    .sort((x, y) => (y.devs - x.devs) || (y.cves - x.cves));

  const aviso = afectados && parque && afectados < parque
    ? `<div class="banner" style="margin:14px 0 0">${ico('alert')}<div>
        <b>Cobertura parcial.</b> Hay CVE de <b>${fmt(afectados)}</b> equipos y el tablero
        conoce <b>${fmt(parque)}</b>. Los ${fmt(parque - afectados)} restantes no salen aquí:
        o no tienen ninguna vulnerabilidad registrada, o no entraron en el export. Lo segundo es
        lo más probable si la consulta venía troceada.</div></div>`
    : '';

  return viewHead('Vulnerabilidades',
      `${fmt(totalCve)} CVE distintos sobre ${fmt(V.apps.size)} aplicaciones` +
      (V.fuente ? ` · ${esc(truncate(V.fuente, 40))}` : '')) +
    `<div class="grid kpis" style="margin:14px 0 4px">
      ${kpi({ ic: 'alert', label: 'CVE críticos', value: fmt(V.sev.crit),
              st: V.sev.crit ? 'crit' : 'ok',
              sub: V.sev.crit ? 'Vulnerabilidades distintas de severidad crítica' : 'Ninguna crítica' })}
      ${kpi({ ic: 'shield', label: 'CVE altos', value: fmt(V.sev.alta),
              st: V.sev.alta ? 'warn' : 'ok', sub: 'Por detrás de las críticas en la cola' })}
      ${afectados
        ? kpi({ ic: 'pc', label: 'Equipos con crítica o alta', value: fmt(urgentes.length),
                st: urgentes.length ? 'crit' : 'ok', go: 'equipos',
                sub: `De ${fmt(afectados)} equipos con datos de CVE`,
                meter: afectados ? urgentes.length * 100 / afectados : 0 })
        : kpi({ ic: 'pc', label: 'Alcance máximo', value: fmt(alcance),
                st: alcance ? 'warn' : 'off',
                sub: 'Equipos del CVE más extendido · el archivo no trae nombres' })}
      ${kpi({ ic: 'grid', label: 'Aplicaciones afectadas', value: fmt(V.apps.size),
              sub: 'Con al menos un CVE conocido' })}
      ${afectados ? kpi({ ic: 'db', label: 'Cobertura', value: pct + ' %',
              st: pct >= 90 ? 'ok' : pct >= 50 ? 'warn' : 'crit',
              sub: `${fmt(afectados)} de ${fmt(parque)} equipos del tablero`, meter: pct })
        : kpi({ ic: 'db', label: 'Filas leídas', value: fmt(V.filas),
                sub: 'Resumen por CVE, sin detalle por equipo' })}
    </div>` + aviso +

    sec('Por dónde empezar',
        'La misma actualización cierra muchos CVE a la vez: esta es la cola ordenada por equipos que arregla') +
    `<div class="g2">
      ${card({ title: 'CVE por severidad', sub: 'Vulnerabilidades distintas, no instalaciones',
        body: barH(porSev, { unit: 'CVE', W: 430 }),
        table: twin(['Severidad', 'CVE'], porSev.map(x => [x[0], fmt(x[1])])) })}
      ${card({ title: 'Actualizaciones de mayor palanca',
        sub: 'Solo contra CVE críticos y altos',
        body: barH(palanca.slice(0, 10).map(a => [truncate(a.fix, 30), a.devs, null, null,
                   ['CVE que cierra', fmt(a.cves)]]), { unit: 'Equipos', W: 430, labelW: 190 }),
        table: twin(['Actualización', 'Equipos', 'CVE'],
          palanca.slice(0, 30).map(a => [a.fix, fmt(a.devs), fmt(a.cves)])) })}
    </div>` +

    (devs.length ? sec('Equipos', 'Ordenados por lo que hay que cerrar primero') +
    mtable({ id: 'vulnDev', title: 'Equipos por exposición',
      sub: `${fmt(devs.length)} equipos con al menos un CVE`,
      data: devs, sort: { k: 'crit', d: -1 },
      cols: [{ k: 'dev', l: 'Equipo' }, { k: 'peor', l: 'Peor' },
             { k: 'crit', l: 'Críticos', n: true }, { k: 'alta', l: 'Altos', n: true },
             { k: 'cves', l: 'CVE', n: true }, { k: 'apps', l: 'Apps afectadas', n: true }],
      rowAttr: r => ` data-dev="${esc(r.dev)}" style="cursor:pointer"`,
      cell: (c, r) => {
        if (c.k === 'peor') return sevPill(r.peor);
        if (c.k === 'crit') return r.crit ? `<b style="color:var(--crit-ink)">${fmt(r.crit)}</b>` : '<span class="muted">0</span>';
        if (c.k === 'alta') return r.alta ? `<b style="color:var(--serious-ink)">${fmt(r.alta)}</b>` : '<span class="muted">0</span>';
        if (c.k === 'dev') return celdaIc(r.dev, r.dev, '', '', '');
        if (c.n) return fmt(r[c.k]);
        return esc(r[c.k]);
      }, exportar: true })
      : sec('Equipos') +
        `<div class="banner" style="margin:14px 0 0">${ico('info')}<div>
          <b>El archivo cargado no dice en qué equipo está cada CVE.</b> Es el resumen por
          vulnerabilidad, que trae el recuento de equipos pero no sus nombres. Para ver el
          detalle por equipo y llenar su ficha, carga la consulta
          <b>Vulnerabilidades</b> en lugar de <b>Vulnerabilidades (resumen)</b>.</div></div>`) +

    sec('Aplicaciones', 'Qué software está metiendo la exposición') +
    mtable({ id: 'vulnApp', title: 'Aplicaciones con CVE',
      sub: `${fmt(apps.length)} aplicaciones afectadas`,
      data: apps, sort: { k: 'crit', d: -1 },
      cols: [{ k: 'app', l: 'Aplicación' }, { k: 'vendor', l: 'Fabricante' },
             { k: 'peor', l: 'Peor' }, { k: 'crit', l: 'Críticos', n: true },
             { k: 'alta', l: 'Altos', n: true }, { k: 'cves', l: 'CVE', n: true },
             { k: 'devs', l: 'Equipos', n: true }],
      rowAttr: r => ` data-app="${esc(r.key)}" style="cursor:pointer"`,
      cell: (c, r) => {
        if (c.k === 'peor') return sevPill(r.peor);
        if (c.k === 'app') return celdaIc(r.app, r.vendor || r.app, '', '', '');
        if (c.k === 'vendor') return celdaIc(r.vendor || '—', r.vendor || r.app, '', 'sm');
        if (c.k === 'crit') return r.crit ? `<b style="color:var(--crit-ink)">${fmt(r.crit)}</b>` : '<span class="muted">0</span>';
        if (c.k === 'alta') return r.alta ? `<b style="color:var(--serious-ink)">${fmt(r.alta)}</b>` : '<span class="muted">0</span>';
        if (c.n) return fmt(r[c.k]);
        return esc(r[c.k]);
      }, exportar: true }) +

    sec('CVE', 'Cada vulnerabilidad una vez, con el alcance que tiene en el parque') +
    mtable({ id: 'vulnCve', title: 'Vulnerabilidades',
      sub: `${fmt(cves.length)} CVE distintos`,
      data: cves, sort: { k: 'devs', d: -1 },
      cols: [{ k: 'cve', l: 'CVE' }, { k: 'sev', l: 'Severidad' },
             { k: 'cvss', l: 'CVSS' }, { k: 'devs', l: 'Equipos', n: true },
             { k: 'apps', l: 'Aplicaciones', n: true }, { k: 'fix', l: 'Se cierra con' }],
      cell: (c, r) => {
        if (c.k === 'sev') return sevPill(r.sev);
        if (c.k === 'cve') return `<span class="mono">${esc(r.cve)}</span>`;
        if (c.k === 'cvss') return r.cvss ? `<span class="mono">${esc(r.cvss)}</span>` : '<span class="muted">—</span>';
        if (c.k === 'fix') return r.fix ? `<span class="mono mini">${esc(truncate(r.fix, 48))}</span>`
                                        : '<span class="muted">—</span>';
        if (c.n) return fmt(r[c.k]);
        return esc(r[c.k]);
      }, exportar: true }) +

    `<div class="banner" style="margin:18px 0 0">${ico('info')}<div>
      <b>Esto es una foto, no un seguimiento.</b> Un export dice qué hay hoy; no dice si una
      vulnerabilidad lleva abierta dos semanas o dos meses. Para eso hacen falta exports
      fechados y guardados: el tablero los compara en <b>Tendencias</b>.</div></div>`;
}

VIEWS.vulnerabilidades = { l: 'Vulnerabilidades', ic: 'alert', f: vVulnerabilidades };
