// Hojas legibles del respaldo: "Cartera" (una fila por préstamo con los datos del cliente) e "Historial de pagos".
// Función pura: recibe las tablas ya leídas y devuelve hojas para crearXlsx.
const cap = (s) => (s ? String(s)[0].toUpperCase() + String(s).slice(1).toLowerCase() : '');
const T = (v) => (v == null || v === '' ? null : { v: String(v) });
const D = (v) => (v ? { t: 'd', v: String(v).slice(0, 10) } : null);
const M = (v) => ({ t: 'n', v: Number(v || 0), e: 'm' });
const N = (v) => ({ t: 'n', v: Number(v || 0), e: 'i' });
const H = (t) => ({ v: t, e: 'h' });
const bogota = (iso) => (iso ? new Date(iso).toLocaleDateString('en-CA', { timeZone: 'America/Bogota' }) : null);

export function hojasLegibles(d, hoy) {
  const cli = new Map(d.clientes.map((c) => [c.id, c]));
  const usu = new Map(d.profiles.map((u) => [u.id, u.nombre]));
  const rut = new Map(d.rutas.map((r) => [r.id, r.nombre]));
  const cuo = new Map();
  d.cuotas.forEach((c) => { if (!cuo.has(c.prestamo_id)) cuo.set(c.prestamo_id, []); cuo.get(c.prestamo_id).push(c); });
  const pagosVig = d.pagos.filter((p) => p.estado_pago === 'VIGENTE');
  const pagosDe = new Map();
  pagosVig.forEach((p) => { if (!pagosDe.has(p.prestamo_id)) pagosDe.set(p.prestamo_id, []); pagosDe.get(p.prestamo_id).push(p); });

  const filas = d.prestamos.map((p) => {
    const c = cli.get(p.cliente_id) || {};
    const cu = cuo.get(p.id) || [];
    const pagadas = cu.filter((x) => x.estado === 'PAGADA').length;
    const pend = cu.length - pagadas;
    const atras = cu.filter((x) => x.estado !== 'PAGADA' && x.fecha_programada < hoy);
    const pg = (pagosDe.get(p.id) || []).slice().sort((a, b) => String(b.hora_pago).localeCompare(String(a.hora_pago)));
    const cobrado = pg.reduce((a, x) => a + Number(x.valor || 0), 0);
    const prox = cu.filter((x) => x.estado !== 'PAGADA').sort((a, b) => String(a.fecha_programada).localeCompare(String(b.fecha_programada)))[0];
    const ultima = cu.length ? cu.map((x) => x.fecha_programada).sort().slice(-1)[0] : p.fecha_final;
    const vencido = p.estado === 'ACTIVO' && Number(p.saldo) > 0 && ultima && ultima < hoy;
    const diasAtraso = atras.length ? Math.round((new Date(hoy) - new Date(atras.map((x) => x.fecha_programada).sort()[0])) / 864e5) : 0;
    return {
      orden: (p.estado === 'ACTIVO' ? '0' : '1') + (c.nombre_completo || ''),
      fila: [
        T(c.nombre_completo), T(c.documento), T(c.telefono), T(c.direccion), T(c.barrio), T(rut.get(p.ruta_id)), T(usu.get(p.cobrador_id)),
        T(vencido ? 'Vencido' : cap(p.estado)), T(cap(p.modalidad)), D(p.fecha_desembolso), M(p.valor_prestado), { t: 'n', v: Number(p.porcentaje_interes || 0), e: 'p' }, M(p.total_a_cobrar), M(p.valor_cuota),
        N(cu.length), N(pagadas), N(pend), N(atras.length), M(cobrado), M(p.saldo),
        D(pg[0] && pg[0].fecha_pago), pg[0] ? M(pg[0].valor) : null, D(p.estado === 'ACTIVO' && prox ? prox.fecha_programada : null), D(ultima), N(diasAtraso)
      ]
    };
  }).sort((a, b) => a.orden.localeCompare(b.orden, 'es'));

  const enc = ['Cliente', 'Documento', 'Teléfono', 'Dirección', 'Barrio', 'Ruta', 'Cobrador', 'Estado del préstamo', 'Modalidad', 'Fecha de desembolso', 'Valor prestado', 'Interés', 'Total a pagar', 'Valor de la cuota',
    'Cuotas totales', 'Cuotas pagadas', 'Cuotas pendientes', 'Cuotas atrasadas', 'Valor cobrado', 'Saldo pendiente', 'Fecha del último pago', 'Valor del último pago', 'Próxima cuota', 'Fecha de vencimiento', 'Días de atraso'];
  const anchos = [200, 100, 100, 200, 120, 100, 110, 100, 90, 105, 105, 60, 105, 100, 70, 70, 80, 80, 105, 105, 105, 105, 100, 105, 70];
  const cartera = { nombre: 'Cartera', congelar: 1, anchos, filas: [enc.map(H), ...filas.map((x) => x.fila)] };

  // Historial de pagos legible (más reciente primero)
  const prest = new Map(d.prestamos.map((p) => [p.id, p]));
  const pagos = d.pagos.slice().sort((a, b) => String(b.hora_pago).localeCompare(String(a.hora_pago))).map((p) => {
    const pr = prest.get(p.prestamo_id) || {}, c = cli.get(p.cliente_id) || cli.get(pr.cliente_id) || {};
    return [D(p.fecha_pago), T(c.nombre_completo), T(c.documento), D(pr.fecha_desembolso), T(cap(pr.modalidad)), M(p.valor), T(p.metodo === 'EFECTIVO' ? 'Efectivo' : p.metodo === 'TRANSFERENCIA' ? 'Transferencia' : cap(p.metodo)),
      T(usu.get(p.cobrador_id)), T(p.estado_pago === 'VIGENTE' ? 'Vigente' : 'Anulado'), M(p.saldo_nuevo), T(p.observacion)];
  });
  const historial = { nombre: 'Historial de pagos', congelar: 1, anchos: [95, 200, 100, 105, 90, 105, 100, 110, 80, 105, 200],
    filas: [['Fecha de pago', 'Cliente', 'Documento', 'Préstamo del', 'Modalidad', 'Valor pagado', 'Medio de pago', 'Cobrador', 'Estado', 'Saldo después del pago', 'Observación'].map(H), ...pagos] };

  const act = d.prestamos.filter((p) => p.estado === 'ACTIVO');
  const resumen = [
    ['Préstamos activos', act.length], ['Préstamos pagados', d.prestamos.filter((p) => p.estado === 'PAGADO').length],
    ['Clientes registrados', d.clientes.length], ['Valor prestado en activos', act.reduce((a, p) => a + Number(p.valor_prestado || 0), 0)],
    ['Saldo total por cobrar', act.reduce((a, p) => a + Number(p.saldo || 0), 0)], ['Total cobrado (pagos vigentes)', pagosVig.reduce((a, p) => a + Number(p.valor || 0), 0)]
  ];
  return { cartera, historial, resumen };
}
