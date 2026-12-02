// Respaldo completo en Excel (solo administrador): una hoja por tabla, con todo el historial.
import { h, icon, toast, fail, busy, hoyCO } from './lib.js';
import { S, sb, q, isAdmin } from './state.js';
import { crearXlsx, descargar } from './xlsx.js';
import { hojasLegibles } from './cartera.js';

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
  const hojas = [], conteo = {}, datos = {};
  const lista = HOJAS.filter((x) => isAdmin() || x[1] !== 'auditoria');   // la auditoría solo la lee el administrador
  for (let i = 0; i < lista.length; i++) {
    const [nombre, tabla, orden] = lista[i];
    progreso && progreso(`Leyendo ${nombre} (${i + 1} de ${lista.length})…`);
    const filas = await leerTodo(tabla, orden);
    conteo[nombre] = filas.length; datos[tabla] = filas;
    hojas.push(hoja(nombre, filas));
  }
  const ahora = new Date().toLocaleString('es-CO', { timeZone: 'America/Bogota' });
  const L = hojasLegibles(datos, hoyCO());
  const info = [
    [{ v: 'Respaldo de ' + (S.cfg.EMPRESA_NOMBRE || 'la empresa'), e: 'tit' }],
    [{ v: 'Generado: ' + ahora + ' (hora Colombia) por ' + (S.profile.nombre || '') }],
    [],
    [{ v: 'Situación de la cartera', e: 'h' }, { v: '', e: 'h' }],
    ...L.resumen.map(([k, v]) => [{ v: k }, typeof v === 'number' && /valor|saldo|cobrado/i.test(k) ? { t: 'n', v, e: 'm' } : { t: 'n', v }]),
    [],
    [{ v: 'Cómo leer este archivo', e: 'h' }, { v: '', e: 'h' }],
    [{ v: 'Cartera: una fila por préstamo, con los datos del cliente, cuotas pagadas y pendientes, saldo y fechas.' }],
    [{ v: 'Historial de pagos: todos los pagos recibidos, del más reciente al más antiguo.' }],
    [{ v: 'Las demás hojas son los datos completos del sistema, pensados para migrarlos.' + (isAdmin() ? '' : ' La hoja de auditoría solo la incluye el respaldo del administrador.') }],
    [{ v: 'Las contraseñas no hacen parte del respaldo.' }],
    [],
    [{ v: 'Hoja de datos', e: 'h' }, { v: 'Filas', e: 'h' }],
    ...Object.entries(conteo).map(([k, n]) => [{ v: k }, { t: 'n', v: n }])
  ];
  const archivo = 'respaldo-' + hoyCO() + '-' + new Date().toLocaleTimeString('en-GB', { timeZone: 'America/Bogota', hour: '2-digit', minute: '2-digit' }).replace(':', '') + '.xlsx';
  progreso && progreso('Armando el archivo de Excel…');
  descargar(crearXlsx([{ nombre: 'Resumen', anchos: [330, 120], filas: info }, L.cartera, L.historial, ...hojas]), archivo);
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
  const auto = h('div', { class: 'panel' }, h('p', { class: 'muted small' }, 'Cargando respaldos automáticos…'));
  if (isAdmin()) cargarAutomaticos(auto);
  ctx.view.replaceChildren(h('div', { class: 'stack' }, h('div', { class: 'panel' },
    h('p', {}, 'Descarga un archivo de Excel con toda la información del sistema: clientes, préstamos, cuotas, pagos, cajas, cuentas, movimientos, gastos, liquidaciones, usuarios' + (isAdmin() ? ' y auditoría.' : '.')),
    h('p', { class: 'muted small' }, 'Es una copia de ese momento. Guárdala en un lugar seguro: contiene datos personales y financieros. Las contraseñas no se incluyen. Cada respaldo queda anotado en la auditoría.'),
    btn, estado), isAdmin() ? h('div', { class: 'section' }, h('h3', {}, 'Respaldos automáticos'), auto) : null));
}

async function cargarAutomaticos(caja) {
  try {
    const { data, error } = await sb.from('auditoria').select('fecha_hora,operacion,detalle').eq('tabla', 'respaldo').in('operacion', ['RESPALDO_AUTO', 'RESPALDO_ERROR']).order('fecha_hora', { ascending: false }).limit(14);
    if (error) throw error;
    const ultimoOk = (data || []).find((x) => x.operacion === 'RESPALDO_AUTO');
    const hace = ultimoOk ? (Date.now() - new Date(ultimoOk.fecha_hora).getTime()) / 36e5 : null;
    const aviso = !data.length ? 'Todavía no se ha enviado ningún respaldo automático.'
      : hace == null || hace > 36 ? 'Atención: no hay un respaldo enviado en las últimas 36 horas. Revisa los errores de abajo o avísale a soporte.' : null;
    caja.replaceChildren(
      h('p', { class: 'muted small' }, 'Cada noche a las 10:00 p. m. el sistema envía el Excel completo, con auditoría, al correo de la empresa. No se guarda en el sistema.'),
      aviso ? h('p', { class: 'hint', style: { color: 'var(--bad)' } }, aviso) : null,
      ...data.map((x) => h('div', { class: 'line' },
        h('div', { class: 'grow' },
          h('div', {}, new Date(x.fecha_hora).toLocaleString('es-CO', { timeZone: 'America/Bogota', dateStyle: 'medium', timeStyle: 'short' })),
          h('div', { class: 'small muted' }, x.operacion === 'RESPALDO_AUTO' ? 'Enviado a ' + ((x.detalle && x.detalle.enviado_a) || 'el correo de la empresa') : 'No se pudo enviar: ' + ((x.detalle && x.detalle.error) || 'error desconocido'))))));
  } catch (e) { caja.replaceChildren(h('p', { class: 'muted small' }, 'No se pudo cargar el estado de los respaldos automáticos.')); }
}
