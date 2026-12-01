// Respaldo completo en Excel (solo administrador): una hoja por tabla, con todo el historial.
import { h, icon, toast, fail, busy, hoyCO } from './lib.js';
import { S, sb, q, isAdmin } from './state.js';
import { crearXlsx, descargar } from './xlsx.js';

// [nombre de la hoja, tabla o vista, orden para paginar]
const HOJAS = [
  ['Clientes', 'clientes', 'id'], ['Prestamos', 'prestamos', 'id'], ['Cuotas', 'cuotas', 'id'], ['Pagos', 'pagos', 'id'], ['Pago_cuotas', 'pago_cuotas', 'pago_id,cuota_id'],
  ['Cajas', 'cajas', 'id'], ['Caja_entregas', 'caja_entregas', 'id'], ['Cuentas', 'cuentas', 'id'], ['Movimientos_cuenta', 'movimientos_cuenta', 'id'],
  ['Gastos', 'gastos', 'id'], ['Ingresos_oficina', 'ingresos_oficina', 'id'], ['Liquidaciones', 'liquidaciones', 'id'], ['Liq_ajustes', 'liq_ajustes', 'id'],
  ['Renovaciones', 'renovaciones', 'id'], ['Rutas', 'rutas', 'id'], ['Usuarios', 'profiles', 'id'], ['Configuracion', 'configuracion', 'clave'],
  ['Auditoria', 'auditoria', 'id'], ['Resumen_prestamos', 'v_prestamos_resumen', 'id'], ['Saldos_cuentas', 'v_saldo_cuentas', 'id']
];
const PAGINA = 1000;

async function leerTodo(tabla, orden) {
  const out = [];
  for (let desde = 0; ; desde += PAGINA) {
    let consulta = sb.from(tabla).select('*');
    orden.split(',').forEach((o) => { consulta = consulta.order(o); });
    const filas = await q(consulta.range(desde, desde + PAGINA - 1));
    out.push(...filas);
    if (filas.length < PAGINA) break;
  }
  return out;
}

const FECHA = /^\d{4}-\d{2}-\d{2}$/;
function celda(v) {
  if (v == null) return null;
  if (typeof v === 'number') return { t: 'n', v };
  if (typeof v === 'boolean') return { v: v ? 'SI' : 'NO' };
  if (typeof v === 'object') return { v: JSON.stringify(v) };
  const s = String(v);
  if (FECHA.test(s)) return { t: 'd', v: s };
  return { v: s };
}

function hoja(nombre, filas) {
  const cols = filas.length ? Object.keys(filas[0]) : [];
  return {
    nombre, congelar: 1, anchos: cols.map((c) => Math.min(260, Math.max(90, c.length * 9 + 20))),
    filas: [cols.map((c) => ({ v: c, e: 'h' })), ...filas.map((f) => cols.map((c) => celda(f[c])))]
  };
}

export async function generarRespaldo(progreso) {
  const hojas = [], conteo = {};
  const lista = HOJAS.filter((x) => isAdmin() || x[1] !== 'auditoria');   // la auditoría solo la lee el administrador
  for (let i = 0; i < lista.length; i++) {
    const [nombre, tabla, orden] = lista[i];
    progreso && progreso(`Leyendo ${nombre} (${i + 1} de ${lista.length})…`);
    const filas = await leerTodo(tabla, orden);
    conteo[nombre] = filas.length;
    hojas.push(hoja(nombre, filas));
  }
  const ahora = new Date().toLocaleString('es-CO', { timeZone: 'America/Bogota' });
  const info = [
    [{ v: 'Respaldo de ' + (S.cfg.EMPRESA_NOMBRE || 'la empresa'), e: 'tit' }],
    [{ v: 'Generado: ' + ahora + ' (hora Colombia) por ' + (S.profile.nombre || '') }],
    [{ v: 'Cada hoja es una tabla con todo su historial. Las contraseñas no hacen parte del respaldo.' + (isAdmin() ? '' : ' La hoja de auditoría solo la incluye el respaldo del administrador.') }],
    [],
    [{ v: 'Hoja', e: 'h' }, { v: 'Filas', e: 'h' }],
    ...Object.entries(conteo).map(([k, n]) => [{ v: k }, { t: 'n', v: n }])
  ];
  const archivo = 'respaldo-' + hoyCO() + '-' + new Date().toLocaleTimeString('en-GB', { timeZone: 'America/Bogota', hour: '2-digit', minute: '2-digit' }).replace(':', '') + '.xlsx';
  progreso && progreso('Armando el archivo de Excel…');
  descargar(crearXlsx([{ nombre: 'Resumen', anchos: [280, 100], filas: info }, ...hojas]), archivo);
  let anotado = true;
  try { await q(sb.rpc('registrar_respaldo', { p_detalle: { archivo, filas: conteo } })); } catch (e) { anotado = false; }
  return { archivo, conteo, anotado };
}

export function respaldo(ctx) {
  ctx.setTop('Respaldo', { back: '#/mas' });
  const estado = h('p', { class: 'muted small', style: { marginTop: '10px' } }, '');
  const total = (c) => Object.values(c).reduce((a, n) => a + n, 0);
  const btn = h('button', { class: 'btn primary block', on: { click: (e) => busy(e.currentTarget, async () => {
    try {
      const r = await generarRespaldo((t) => { estado.textContent = t; });
      estado.textContent = 'Listo: ' + r.archivo + ' · ' + total(r.conteo).toLocaleString('es-CO') + ' filas en ' + Object.keys(r.conteo).length + ' hojas.' + (r.anotado ? '' : ' (No se pudo anotar en la auditoría.)');
      toast('Respaldo descargado');
    } catch (err) { estado.textContent = ''; fail(err); }
  }) } }, icon('file', 20), 'Generar respaldo (Excel)');
  ctx.view.replaceChildren(h('div', { class: 'stack' }, h('div', { class: 'panel' },
    h('p', {}, 'Descarga un archivo de Excel con toda la información del sistema: clientes, préstamos, cuotas, pagos, cajas, cuentas, movimientos, gastos, liquidaciones, usuarios' + (isAdmin() ? ' y auditoría.' : '.')),
    h('p', { class: 'muted small' }, 'Es una copia de ese momento. Guárdala en un lugar seguro: contiene datos personales y financieros. Las contraseñas no se incluyen. Cada respaldo queda anotado en la auditoría.'),
    btn, estado)));
}
