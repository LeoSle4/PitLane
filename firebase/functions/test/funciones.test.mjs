import assert from 'node:assert/strict';
import { before, beforeEach, describe, it } from 'node:test';
import { initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';
import { terminosDePersona } from '../src/busqueda.js';
import { cifrarCodigo, idDeCorreo } from '../src/codigos.js';

// Prueba las funciones desplegadas en el emulador, con inicio de sesión real contra el emulador de Authentication.
const PROYECTO = 'demo-pitlane';
const REGION = 'southamerica-west1';
const HOST_AUTH = process.env.FIREBASE_AUTH_EMULATOR_HOST ?? '127.0.0.1:9099';
const HOST_FIRESTORE = process.env.FIRESTORE_EMULATOR_HOST ?? '127.0.0.1:8080';
const CLAVE = 'Clave1234';

initializeApp({ projectId: PROYECTO });
const autenticacion = getAuth();
const bd = getFirestore();

/** Llama a una función como lo hace la app y devuelve `{ resultado }` o `{ error: { estado, mensaje } }`. */
async function llamar(nombre, data, token) {
  const respuesta = await fetch(`http://127.0.0.1:5001/${PROYECTO}/${REGION}/${nombre}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify({ data }),
  });
  const cuerpo = await respuesta.json();
  return cuerpo.error ? { error: { estado: cuerpo.error.status, mensaje: cuerpo.error.message } } : { resultado: cuerpo.result };
}

/** Inicia sesión en el emulador y devuelve el token, o nulo si la cuenta no puede entrar. */
async function iniciarSesion(correo, contrasena = CLAVE) {
  const respuesta = await fetch(`http://${HOST_AUTH}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=clave`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: correo, password: contrasena, returnSecureToken: true }),
  });
  const cuerpo = await respuesta.json();
  return cuerpo.idToken ?? null;
}

const reclamos = (token) => JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString());

/** La reserva `dnis/{dni}` tal como está en la base, o nulo si no existe. */
const reservaDni = async (dni) => (await bd.collection('dnis').doc(dni).get()).data() ?? null;
const cuentasCon = async (correo) => (await autenticacion.listUsers()).users.filter((u) => u.email === correo).length;

/** Crea una cuenta con sus reclamos y su perfil, como lo haría el servidor. */
async function crearCuenta(id, rol, correo, extra = {}) {
  const registro = await autenticacion.createUser({ email: correo, password: CLAVE, emailVerified: true });
  await autenticacion.setCustomUserClaims(registro.uid, { usuarioId: id, rol, contrasenaEn: Date.now() });
  await bd.collection('usuarios').doc(id).set({
    nombres: `Nombre ${id}`, apellidos: 'Apellido', dni: `9${id.replace(/\D/g, '').padStart(7, '0')}`, telefono: '987654321',
    correo, rol, activo: true, tieneCuenta: true, authUid: registro.uid, acceso: [id], ...extra,
  });
  return registro.uid;
}

const orden = (id, clienteId, tecnicoId, estado, extra = {}) =>
  bd.collection('ordenes').doc(id).set({
    numero: `ORD-000${id.replace(/\D/g, '')}`, clienteId, vehiculoId: 'v1', tecnicoId, estado, avisosEnviados: 0,
    historial: [], fotos: [], creadaEn: 1, acceso: [clienteId, tecnicoId], ...extra,
  });

const datosCliente = (extra = {}) => ({
  nombres: 'Ana', apellidos: 'Torres', dni: '12345678', telefono: '987654321', correo: 'ana@correo.com', contrasena: CLAVE, ...extra,
});

async function limpiar() {
  await fetch(`http://${HOST_FIRESTORE}/emulator/v1/projects/${PROYECTO}/databases/(default)/documents`, { method: 'DELETE' });
  await fetch(`http://${HOST_AUTH}/emulator/v1/projects/${PROYECTO}/accounts`, { method: 'DELETE' });
}

let tokenJefe;
before(limpiar);
beforeEach(async () => {
  await limpiar();
  await crearCuenta('j1', 'JEFE', 'jefe@correo.com');
  tokenJefe = await iniciarSesion('jefe@correo.com');
});

describe('registrarCliente', () => {
  it('crea la cuenta y el perfil, y la sesión lleva los reclamos del servidor', async () => {
    const { resultado, error } = await llamar('registrarCliente', datosCliente());
    assert.equal(error, undefined);
    assert.match(resultado.id, /^u-cli-/);

    const perfil = (await bd.collection('usuarios').doc(resultado.id).get()).data();
    assert.equal(perfil.rol, 'CLIENTE');
    assert.equal(perfil.activo, true);
    assert.equal(perfil.tieneCuenta, true);
    assert.deepEqual(perfil.acceso, [resultado.id]);
    assert.equal('contrasena' in perfil, false);
    assert.deepEqual(perfil.terminos, terminosDePersona('Ana', 'Torres', '12345678'));

    const token = await iniciarSesion('ana@correo.com');
    assert.ok(token, 'la cuenta nueva debe poder iniciar sesión');
    assert.equal(reclamos(token).usuarioId, resultado.id);
    assert.equal(reclamos(token).rol, 'CLIENTE');
    assert.equal(reclamos(token).email_verified, false);
    assert.ok(Date.now() - reclamos(token).contrasenaEn < 60_000);
  });

  it('rechaza datos inválidos con el mensaje de la app', async () => {
    assert.deepEqual((await llamar('registrarCliente', datosCliente({ dni: '123' }))).error,
      { estado: 'INVALID_ARGUMENT', mensaje: 'El DNI debe tener 8 dígitos' });
    assert.equal((await llamar('registrarCliente', datosCliente({ contrasena: 'corta' }))).error.estado, 'INVALID_ARGUMENT');
    assert.equal((await llamar('registrarCliente', undefined)).error.estado, 'INVALID_ARGUMENT');
  });

  it('rechaza un DNI que ya tiene cuenta y un correo ya registrado', async () => {
    await llamar('registrarCliente', datosCliente());
    assert.deepEqual((await llamar('registrarCliente', datosCliente({ correo: 'otra@correo.com' }))).error,
      { estado: 'ALREADY_EXISTS', mensaje: 'Ya existe un usuario con ese DNI' });
    assert.deepEqual((await llamar('registrarCliente', datosCliente({ dni: '87654321' }))).error,
      { estado: 'ALREADY_EXISTS', mensaje: 'Este correo ya está registrado' });
  });

  it('rechaza el correo de otro usuario registrado por el Jefe sin cuenta', async () => {
    await bd.collection('usuarios').doc('u-cli-otro').set({
      dni: '55555555', correo: 'Ana@Correo.com', rol: 'CLIENTE', tieneCuenta: false, activo: true, acceso: ['u-cli-otro'],
    });
    assert.deepEqual((await llamar('registrarCliente', datosCliente())).error,
      { estado: 'ALREADY_EXISTS', mensaje: 'Este correo ya está registrado' });
  });

  it('une el registro previo del Jefe con el mismo DNI y conserva sus permisos', async () => {
    await bd.collection('usuarios').doc('u-cli-previo').set({
      nombres: 'Ana', apellidos: 'Torres', dni: '12345678', telefono: '987654321', correo: '', rol: 'CLIENTE',
      activo: true, tieneCuenta: false, acceso: ['u-cli-previo', 't1'],
    });
    const { resultado } = await llamar('registrarCliente', datosCliente());
    assert.equal(resultado.id, 'u-cli-previo');
    const perfil = (await bd.collection('usuarios').doc('u-cli-previo').get()).data();
    assert.equal(perfil.tieneCuenta, true);
    assert.equal(perfil.correo, 'ana@correo.com');
    assert.deepEqual([...perfil.acceso].sort(), ['t1', 'u-cli-previo']);
    assert.deepEqual(perfil.terminos, terminosDePersona('Ana', 'Torres', '12345678'));
    assert.equal(reclamos(await iniciarSesion('ana@correo.com')).usuarioId, 'u-cli-previo');
    // un registro anterior a las reservas gana la suya al unirse
    assert.deepEqual(await reservaDni('12345678'), { usuarioId: 'u-cli-previo' });
  });

  it('reserva el DNI en dnis/{dni} junto con el perfil', async () => {
    const { resultado } = await llamar('registrarCliente', datosCliente());
    assert.deepEqual(await reservaDni('12345678'), { usuarioId: resultado.id });
  });

  it('une el registro previo del Jefe que ya tiene su reserva y la conserva', async () => {
    await bd.collection('usuarios').doc('u-cli-previo').set({
      nombres: 'Ana', apellidos: 'Torres', dni: '12345678', telefono: '987654321', correo: '', rol: 'CLIENTE',
      activo: true, tieneCuenta: false, acceso: ['u-cli-previo'],
    });
    await bd.collection('dnis').doc('12345678').set({ usuarioId: 'u-cli-previo' });
    const { resultado, error } = await llamar('registrarCliente', datosCliente());
    assert.equal(error, undefined);
    assert.equal(resultado.id, 'u-cli-previo');
    assert.equal((await bd.collection('usuarios').doc('u-cli-previo').get()).data().tieneCuenta, true);
    assert.deepEqual(await reservaDni('12345678'), { usuarioId: 'u-cli-previo' });
  });

  it('un DNI reservado sin perfil que lo use se rechaza de forma atómica: sin perfil ni cuenta nuevos', async () => {
    await bd.collection('dnis').doc('12345678').set({ usuarioId: 'u-cli-otro' });
    assert.deepEqual((await llamar('registrarCliente', datosCliente())).error,
      { estado: 'ALREADY_EXISTS', mensaje: 'Ya existe un usuario con ese DNI' });
    assert.equal((await bd.collection('usuarios').where('dni', '==', '12345678').get()).size, 0);
    assert.deepEqual(await reservaDni('12345678'), { usuarioId: 'u-cli-otro' });
    assert.equal(await cuentasCon('ana@correo.com'), 0);
  });
});

describe('crearTecnico', () => {
  it('solo lo hace el Jefe con sesión', async () => {
    assert.equal((await llamar('crearTecnico', datosCliente())).error.estado, 'UNAUTHENTICATED');
    await crearCuenta('c1', 'CLIENTE', 'c1@correo.com');
    const tokenCliente = await iniciarSesion('c1@correo.com');
    assert.equal((await llamar('crearTecnico', datosCliente(), tokenCliente)).error.estado, 'PERMISSION_DENIED');
  });

  it('crea el técnico sin cerrar la sesión del Jefe y con sus reclamos', async () => {
    const { resultado, error } = await llamar('crearTecnico', datosCliente({ correo: 'tec@correo.com' }), tokenJefe);
    assert.equal(error, undefined);
    assert.match(resultado.id, /^u-tec-/);
    const perfil = (await bd.collection('usuarios').doc(resultado.id).get()).data();
    assert.equal(perfil.rol, 'TECNICO');
    assert.deepEqual(perfil.acceso, [resultado.id]);
    const token = await iniciarSesion('tec@correo.com');
    assert.equal(reclamos(token).rol, 'TECNICO');
    assert.equal(reclamos(token).usuarioId, resultado.id);
  });

  it('rechaza DNI o correo repetidos con su mensaje', async () => {
    await llamar('crearTecnico', datosCliente({ correo: 'tec@correo.com' }), tokenJefe);
    assert.deepEqual((await llamar('crearTecnico', datosCliente({ correo: 'otro@correo.com' }), tokenJefe)).error,
      { estado: 'ALREADY_EXISTS', mensaje: 'Ya existe un usuario con ese DNI' });
    assert.deepEqual((await llamar('crearTecnico', datosCliente({ dni: '87654321', correo: 'tec@correo.com' }), tokenJefe)).error,
      { estado: 'ALREADY_EXISTS', mensaje: 'Ya existe un usuario con ese correo' });
  });

  it('reserva el DNI en dnis/{dni} junto con el perfil', async () => {
    const { resultado } = await llamar('crearTecnico', datosCliente({ correo: 'tec@correo.com' }), tokenJefe);
    assert.deepEqual(await reservaDni('12345678'), { usuarioId: resultado.id });
  });

  it('un DNI ya reservado se rechaza de forma atómica: sin perfil ni cuenta nuevos', async () => {
    await bd.collection('dnis').doc('12345678').set({ usuarioId: 'u-cli-otro' });
    assert.deepEqual((await llamar('crearTecnico', datosCliente({ correo: 'tec@correo.com' }), tokenJefe)).error,
      { estado: 'ALREADY_EXISTS', mensaje: 'Ya existe un usuario con ese DNI' });
    assert.equal((await bd.collection('usuarios').where('rol', '==', 'TECNICO').get()).size, 0);
    assert.deepEqual(await reservaDni('12345678'), { usuarioId: 'u-cli-otro' });
    assert.equal(await cuentasCon('tec@correo.com'), 0);
  });
});

describe('desactivarCuenta y reactivarCuenta', () => {
  beforeEach(async () => {
    await crearCuenta('t1', 'TECNICO', 't1@correo.com');
    await crearCuenta('c1', 'CLIENTE', 'c1@correo.com');
  });

  it('el Jefe desactiva a un técnico: queda inactivo y ya no puede iniciar sesión', async () => {
    const { error } = await llamar('desactivarCuenta', { usuarioId: 't1' }, tokenJefe);
    assert.equal(error, undefined);
    assert.equal((await bd.collection('usuarios').doc('t1').get()).data().activo, false);
    assert.equal(await iniciarSesion('t1@correo.com'), null);
  });

  it('no desactiva a un técnico con órdenes en curso', async () => {
    await orden('o1', 'c1', 't1', 'EN_REPARACION');
    assert.deepEqual((await llamar('desactivarCuenta', { usuarioId: 't1' }, tokenJefe)).error,
      { estado: 'FAILED_PRECONDITION', mensaje: 'Reasigna sus órdenes en curso antes de desactivarlo' });
    assert.equal((await bd.collection('usuarios').doc('t1').get()).data().activo, true);
    await bd.collection('ordenes').doc('o1').update({ estado: 'LISTO' });
    assert.equal((await llamar('desactivarCuenta', { usuarioId: 't1' }, tokenJefe)).error, undefined);
  });

  it('un cliente elimina su propia cuenta cuando no tiene vehículos en el taller', async () => {
    const token = await iniciarSesion('c1@correo.com');
    await orden('o1', 'c1', 't1', 'LISTO');
    assert.deepEqual((await llamar('desactivarCuenta', { usuarioId: 'c1' }, token)).error,
      { estado: 'FAILED_PRECONDITION', mensaje: 'Tienes un vehículo en el taller. Podrás eliminar tu cuenta cuando se entregue' });
    await bd.collection('ordenes').doc('o1').update({ estado: 'ENTREGADO' });
    assert.equal((await llamar('desactivarCuenta', { usuarioId: 'c1' }, token)).error, undefined);
    assert.equal(await iniciarSesion('c1@correo.com'), null);
  });

  it('nadie desactiva cuentas que no le corresponden', async () => {
    const tokenCliente = await iniciarSesion('c1@correo.com');
    const tokenTecnico = await iniciarSesion('t1@correo.com');
    assert.equal((await llamar('desactivarCuenta', { usuarioId: 't1' }, tokenCliente)).error.estado, 'PERMISSION_DENIED');
    assert.equal((await llamar('desactivarCuenta', { usuarioId: 't1' }, tokenTecnico)).error.estado, 'PERMISSION_DENIED');
    assert.equal((await llamar('desactivarCuenta', { usuarioId: 'j1' }, tokenJefe)).error.estado, 'PERMISSION_DENIED');
    assert.equal((await llamar('desactivarCuenta', { usuarioId: 'nadie' }, tokenJefe)).error.estado, 'NOT_FOUND');
    assert.equal((await llamar('desactivarCuenta', {}, tokenJefe)).error.estado, 'INVALID_ARGUMENT');
    assert.equal((await llamar('desactivarCuenta', { usuarioId: 'c1' })).error.estado, 'UNAUTHENTICATED');
  });

  it('el Jefe reactiva una cuenta y vuelve a poder iniciar sesión; nadie más lo hace', async () => {
    await llamar('desactivarCuenta', { usuarioId: 't1' }, tokenJefe);
    const tokenCliente = await iniciarSesion('c1@correo.com');
    assert.equal((await llamar('reactivarCuenta', { usuarioId: 't1' }, tokenCliente)).error.estado, 'PERMISSION_DENIED');
    assert.equal((await llamar('reactivarCuenta', { usuarioId: 't1' }, tokenJefe)).error, undefined);
    assert.equal((await bd.collection('usuarios').doc('t1').get()).data().activo, true);
    assert.ok(await iniciarSesion('t1@correo.com'));
    assert.equal((await llamar('reactivarCuenta', { usuarioId: 'nadie' }, tokenJefe)).error.estado, 'NOT_FOUND');
  });
});

describe('verificarPlaca', () => {
  beforeEach(async () => {
    await crearCuenta('c1', 'CLIENTE', 'c1@correo.com');
    await bd.collection('vehiculos').doc('v1').set({ clienteId: 'c2', placa: 'ABC-123', activo: false });
  });

  it('al Jefe le dice quién es el dueño y al cliente solo que existe', async () => {
    assert.deepEqual((await llamar('verificarPlaca', { placa: 'ABC-123' }, tokenJefe)).resultado, { existe: true, clienteId: 'c2' });
    const tokenCliente = await iniciarSesion('c1@correo.com');
    assert.deepEqual((await llamar('verificarPlaca', { placa: 'ABC-123' }, tokenCliente)).resultado, { existe: true });
  });

  it('responde que no existe cuando nadie tiene la placa', async () => {
    assert.deepEqual((await llamar('verificarPlaca', { placa: 'ZZZ-999' }, tokenJefe)).resultado, { existe: false });
  });

  it('exige sesión y una placa', async () => {
    assert.equal((await llamar('verificarPlaca', { placa: 'ABC-123' })).error.estado, 'UNAUTHENTICATED');
    assert.equal((await llamar('verificarPlaca', { placa: ' ' }, tokenJefe)).error.estado, 'INVALID_ARGUMENT');
  });
});

describe('notificarOrden', () => {
  const esperar = (ms) => new Promise((resolver) => setTimeout(resolver, ms));

  /** Bandeja del usuario: la subcolección `usuarios/{usuarioId}/notificaciones`. */
  const bandeja = (usuarioId) => bd.collection('usuarios').doc(usuarioId).collection('notificaciones');

  /** Espera a que el disparador cree las notificaciones esperadas en la bandeja del usuario, o falla pasado el tiempo. */
  async function notificaciones(usuarioId, cantidad) {
    for (let intento = 0; intento < 60; intento += 1) {
      const lista = (await bandeja(usuarioId).get()).docs
        .map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => a.fechaHora - b.fechaHora);
      if (lista.length >= cantidad) return lista;
      await esperar(250);
    }
    throw new Error(`No llegaron ${cantidad} notificaciones`);
  }

  beforeEach(async () => {
    await crearCuenta('c1', 'CLIENTE', 'c1@correo.com');
    await bd.collection('vehiculos').doc('v1').set({ clienteId: 'c1', placa: 'ABC-123', activo: true });
  });

  it('avisa al cliente con cuenta el ingreso y cada cambio de estado, y no la entrega', async () => {
    await orden('o1', 'c1', 't1', 'INGRESADO');
    let lista = await notificaciones('c1', 1);
    assert.equal(lista[0].titulo, 'Vehículo ingresado');
    assert.equal(lista[0].mensaje, 'Tu vehículo ABC-123 fue ingresado. Orden ORD-0001');
    assert.equal(lista[0].esIngreso, true);
    assert.equal(lista[0].leida, false);
    assert.equal(lista[0].ordenId, 'o1');
    // El dueño lo da la ruta; el campo `usuarioId` se conserva igual a ella. El id sale del evento (reintentos idempotentes)
    assert.equal(lista[0].usuarioId, 'c1');
    assert.match(lista[0].id, /^n-.+/);
    assert.deepEqual(Object.keys(lista[0]).sort(),
      ['esIngreso', 'expiraEn', 'fechaHora', 'id', 'leida', 'mensaje', 'ordenId', 'titulo', 'usuarioId']);
    // Ya no se escribe nada en la colección de primer nivel
    assert.equal((await bd.collection('notificaciones').get()).size, 0);
    // Vence a los 90 días para que la política TTL de Firestore la borre
    const dias = (lista[0].expiraEn.toMillis() - lista[0].fechaHora) / 86_400_000;
    assert.ok(dias > 89.9 && dias < 90.1, `La notificación debía vencer a los 90 días y venció a los ${dias}`);

    await bd.collection('ordenes').doc('o1').update({ estado: 'EN_REPARACION' });
    lista = await notificaciones('c1', 2);
    assert.equal(lista[1].titulo, 'Vehículo en reparación');
    assert.equal(lista[1].esIngreso, false);

    await bd.collection('ordenes').doc('o1').update({ estado: 'LISTO', avisosEnviados: 1 });
    lista = await notificaciones('c1', 3);
    assert.equal(lista[2].titulo, 'Vehículo listo');

    await bd.collection('ordenes').doc('o1').update({ avisosEnviados: 2 });
    lista = await notificaciones('c1', 4);
    assert.equal(lista[3].titulo, 'Vehículo listo');

    await bd.collection('ordenes').doc('o1').update({ estado: 'ENTREGADO' });
    await esperar(2000);
    assert.equal((await bandeja('c1').get()).size, 4);
    assert.equal(new Set((await bandeja('c1').get()).docs.map((d) => d.id)).size, 4);
    assert.equal((await bd.collection('notificaciones').get()).size, 0);
  });

  it('no avisa a un cliente sin cuenta', async () => {
    await bd.collection('usuarios').doc('c3').set({ rol: 'CLIENTE', tieneCuenta: false, activo: true, acceso: ['c3'] });
    await bd.collection('vehiculos').doc('v1').update({ clienteId: 'c3' });
    await orden('o3', 'c3', 't1', 'INGRESADO');
    await esperar(2500);
    assert.equal((await bd.collectionGroup('notificaciones').get()).size, 0);
  });
});

describe('restablecer la contraseña con un código', () => {
  const correo = 'c1@correo.com';
  const registro = () => bd.collection('codigosRestablecimiento').doc(idDeCorreo(correo));
  /** Guarda un código conocido, como si se hubiera enviado por correo. */
  const sembrarCodigo = (extra = {}) => registro().set({
    hash: cifrarCodigo(correo, '123456'), expira: Date.now() + 600_000, intentos: 0, enviadoEn: Date.now(), ...extra,
  });
  const restablecer = (datos) => llamar('restablecerContrasena', { correo, codigo: '123456', contrasena: 'NuevaClave9', ...datos });

  beforeEach(async () => { await crearCuenta('c1', 'CLIENTE', correo); });

  it('pedir un código guarda solo su versión cifrada, con vigencia de 10 minutos', async () => {
    const antes = Date.now();
    assert.deepEqual((await llamar('solicitarCodigo', { correo: '  C1@Correo.com ' })).resultado, { enviado: true });
    const guardado = (await registro().get()).data();
    assert.match(guardado.hash, /^[0-9a-f]{64}$/);
    assert.equal(guardado.intentos, 0);
    assert.ok(guardado.expira >= antes + 600_000 && guardado.expira <= Date.now() + 600_000);
  });

  it('el código guardado lleva expiraEn, un día después de vencer, para que la política TTL lo borre', async () => {
    await llamar('solicitarCodigo', { correo });
    const guardado = (await registro().get()).data();
    assert.equal(guardado.expiraEn.toMillis(), guardado.expira + 86_400_000);
  });

  it('no deja pedir otro código antes de un minuto', async () => {
    await llamar('solicitarCodigo', { correo });
    assert.deepEqual((await llamar('solicitarCodigo', { correo })).error,
      { estado: 'FAILED_PRECONDITION', mensaje: 'Espera un minuto antes de pedir otro código' });
  });

  it('responde igual para un correo sin cuenta, sin revelar que no existe', async () => {
    assert.deepEqual((await llamar('solicitarCodigo', { correo: 'nadie@correo.com' })).resultado, { enviado: true });
    assert.deepEqual((await llamar('solicitarCodigo', { correo: 'no-es-correo' })).error,
      { estado: 'INVALID_ARGUMENT', mensaje: 'Ingresa un correo válido' });
  });

  it('con el código correcto cambia la contraseña, borra el código y cierra la contraseña anterior', async () => {
    await sembrarCodigo();
    assert.equal((await restablecer()).error, undefined);
    assert.ok(await iniciarSesion(correo, 'NuevaClave9'), 'debe entrar con la contraseña nueva');
    assert.equal(await iniciarSesion(correo, CLAVE), null);
    const nuevos = reclamos(await iniciarSesion(correo, 'NuevaClave9'));
    assert.equal(nuevos.usuarioId, 'c1');
    assert.equal(nuevos.rol, 'CLIENTE');
    assert.equal(nuevos.email_verified, true);
    assert.ok(Date.now() - nuevos.contrasenaEn < 60_000);
    assert.equal((await registro().get()).data().hash, '');
    assert.deepEqual((await restablecer()).error,
      { estado: 'FAILED_PRECONDITION', mensaje: 'El código venció o no es válido. Pide uno nuevo' });
  });

  it('un código incorrecto suma un intento y al quinto exige un código nuevo', async () => {
    await sembrarCodigo();
    for (let intento = 1; intento <= 5; intento += 1) {
      assert.deepEqual((await restablecer({ codigo: '000000' })).error,
        { estado: 'INVALID_ARGUMENT', mensaje: 'El código no es correcto' });
      assert.equal((await registro().get()).data().intentos, intento);
    }
    assert.deepEqual((await restablecer()).error,
      { estado: 'FAILED_PRECONDITION', mensaje: 'Superaste los intentos. Pide un código nuevo' });
    assert.ok(await iniciarSesion(correo), 'la contraseña no debe cambiar');
  });

  it('un código vencido no sirve', async () => {
    await sembrarCodigo({ expira: Date.now() - 1 });
    assert.deepEqual((await restablecer()).error,
      { estado: 'FAILED_PRECONDITION', mensaje: 'El código venció o no es válido. Pide uno nuevo' });
  });

  it('valida el formato del código y la regla de contraseña antes de gastar el código', async () => {
    await sembrarCodigo();
    assert.deepEqual((await restablecer({ codigo: '12a' })).error,
      { estado: 'INVALID_ARGUMENT', mensaje: 'Escribe el código de 6 dígitos' });
    assert.deepEqual((await restablecer({ contrasena: 'corta' })).error,
      { estado: 'INVALID_ARGUMENT', mensaje: 'Mínimo 8 caracteres, con una letra y un número' });
    assert.equal((await registro().get()).data().intentos, 0);
  });

  it('rechaza repetir la contraseña actual sin renovar su plazo, y el código sigue sirviendo', async () => {
    const { uid } = await autenticacion.getUserByEmail(correo);
    const vencida = Date.now() - 31 * 86_400_000;
    await autenticacion.setCustomUserClaims(uid, { usuarioId: 'c1', rol: 'CLIENTE', contrasenaEn: vencida });
    await sembrarCodigo();
    assert.deepEqual((await restablecer({ contrasena: CLAVE })).error,
      { estado: 'INVALID_ARGUMENT', mensaje: 'La contraseña nueva debe ser distinta de la actual' });
    assert.equal(reclamos(await iniciarSesion(correo)).contrasenaEn, vencida);
    assert.equal((await restablecer()).error, undefined);
    assert.ok(reclamos(await iniciarSesion(correo, 'NuevaClave9')).contrasenaEn > vencida);
  });

  it('sin el código correcto no revela si la contraseña es la actual', async () => {
    await sembrarCodigo();
    assert.deepEqual((await restablecer({ codigo: '000000', contrasena: CLAVE })).error,
      { estado: 'INVALID_ARGUMENT', mensaje: 'El código no es correcto' });
  });

  it('una cuenta desactivada no puede restablecer su contraseña', async () => {
    const { uid } = await autenticacion.getUserByEmail(correo);
    await autenticacion.updateUser(uid, { disabled: true });
    await sembrarCodigo();
    assert.deepEqual((await restablecer()).error,
      { estado: 'FAILED_PRECONDITION', mensaje: 'Tu cuenta está desactivada. Comunícate con el taller' });
  });
});

describe('confirmar el correo con un código', () => {
  const correo = 'ana@correo.com';
  const registro = () => bd.collection('codigosVerificacion').doc(idDeCorreo(correo));
  const sembrarCodigo = (extra = {}) => registro().set({
    hash: cifrarCodigo(correo, '123456'), expira: Date.now() + 600_000, intentos: 0, enviadoEn: Date.now(), ...extra,
  });
  const verificar = (datos) => llamar('verificarCorreo', { correo, codigo: '123456', ...datos });

  beforeEach(async () => { await llamar('registrarCliente', datosCliente()); });

  it('pedir el código guarda solo su versión cifrada y no deja pedir otro antes de un minuto', async () => {
    assert.deepEqual((await llamar('solicitarCodigoVerificacion', { correo })).resultado, { enviado: true });
    assert.match((await registro().get()).data().hash, /^[0-9a-f]{64}$/);
    assert.equal((await llamar('solicitarCodigoVerificacion', { correo })).error.estado, 'FAILED_PRECONDITION');
  });

  it('responde igual para un correo sin cuenta', async () => {
    assert.deepEqual((await llamar('solicitarCodigoVerificacion', { correo: 'nadie@correo.com' })).resultado, { enviado: true });
  });

  it('con el código correcto verifica el correo y borra el código', async () => {
    await sembrarCodigo();
    assert.equal((await verificar()).error, undefined);
    assert.equal(reclamos(await iniciarSesion(correo)).email_verified, true);
    assert.equal((await registro().get()).data().hash, '');
  });

  it('un código incorrecto no verifica y suma un intento', async () => {
    await sembrarCodigo();
    assert.deepEqual((await verificar({ codigo: '000000' })).error,
      { estado: 'INVALID_ARGUMENT', mensaje: 'El código no es correcto' });
    assert.equal((await registro().get()).data().intentos, 1);
    assert.equal(reclamos(await iniciarSesion(correo)).email_verified, false);
  });

  it('un código de restablecimiento no sirve para verificar el correo', async () => {
    await bd.collection('codigosRestablecimiento').doc(idDeCorreo(correo)).set({
      hash: cifrarCodigo(correo, '123456'), expira: Date.now() + 600_000, intentos: 0, enviadoEn: Date.now(),
    });
    assert.equal((await verificar()).error.estado, 'FAILED_PRECONDITION');
  });

  it('las funciones con sesión rechazan un correo sin verificar', async () => {
    const token = await iniciarSesion(correo);
    assert.equal((await llamar('verificarPlaca', { placa: 'ABC-123' }, token)).error.estado, 'UNAUTHENTICATED');
  });
});

describe('corregir el correo sin verificar', () => {
  const correo = 'ana@gmial.com';
  const nuevo = 'ana@gmail.com';
  const GENERICO = {
    estado: 'FAILED_PRECONDITION',
    mensaje: 'No se pudo corregir el correo. Revisa tu contraseña; si ya confirmaste tu correo, inicia sesión',
  };
  const codigoDe = (direccion, coleccion = 'codigosVerificacion') => bd.collection(coleccion).doc(idDeCorreo(direccion));
  const corregir = (datos) => llamar('corregirCorreo', { correo, contrasena: CLAVE, correoNuevo: nuevo, ...datos });
  const perfilCon = async (id) => (await bd.collection('usuarios').doc(id).get()).data();
  let id;
  beforeEach(async () => { id = (await llamar('registrarCliente', datosCliente({ correo }))).resultado.id; });

  it('con la contraseña de la cuenta cambia el correo en Authentication y en el perfil', async () => {
    assert.deepEqual((await corregir({ correo: ' Ana@Gmial.com ', correoNuevo: ' Ana@Gmail.com ' })).resultado,
      { corregido: true, codigoEnviado: true });
    assert.equal(await cuentasCon(correo), 0);
    assert.equal((await perfilCon(id)).correo, nuevo);
    const token = await iniciarSesion(nuevo);
    assert.equal(reclamos(token).usuarioId, id);
    assert.equal(reclamos(token).email_verified, false);
  });

  it('invalida los códigos del correo anterior y envía uno al nuevo, con la espera de un minuto', async () => {
    await llamar('solicitarCodigoVerificacion', { correo });
    await llamar('solicitarCodigo', { correo });
    await corregir();
    for (const coleccion of ['codigosVerificacion', 'codigosRestablecimiento']) {
      const anterior = (await codigoDe(correo, coleccion).get()).data();
      assert.equal(anterior.hash, '');
      assert.ok(anterior.enviadoEn > 0, 'conserva la espera de la dirección');
    }
    assert.equal((await llamar('solicitarCodigoVerificacion', { correo })).error.estado, 'FAILED_PRECONDITION');
    assert.match((await codigoDe(nuevo).get()).data().hash, /^[0-9a-f]{64}$/);
    assert.equal((await llamar('solicitarCodigoVerificacion', { correo: nuevo })).error.estado, 'FAILED_PRECONDITION');
  });

  it('si al correo nuevo se le pidió un código hace menos de un minuto, corrige sin enviar otro', async () => {
    await llamar('solicitarCodigoVerificacion', { correo: nuevo });
    const previo = (await codigoDe(nuevo).get()).data();
    assert.deepEqual((await corregir()).resultado, { corregido: true, codigoEnviado: false });
    assert.deepEqual((await codigoDe(nuevo).get()).data().enviadoEn, previo.enviadoEn);
    assert.equal(await cuentasCon(nuevo), 1);
  });

  it('responde lo mismo con contraseña errónea, cuenta inexistente, desactivada o ya verificada', async () => {
    assert.deepEqual((await corregir({ contrasena: 'OtraClave9' })).error, GENERICO);
    assert.deepEqual((await corregir({ contrasena: undefined })).error, GENERICO);
    assert.deepEqual((await corregir({ correo: 'nadie@correo.com' })).error, GENERICO);
    assert.deepEqual((await corregir({ correo: 'jefe@correo.com' })).error, GENERICO);
    const { uid } = await autenticacion.getUserByEmail(correo);
    await autenticacion.updateUser(uid, { disabled: true });
    assert.deepEqual((await corregir()).error, GENERICO);
    assert.equal(await cuentasCon(nuevo), 0);
    assert.equal((await perfilCon(id)).correo, correo);
  });

  it('valida el formato del correo nuevo y que sea distinto del actual', async () => {
    assert.deepEqual((await corregir({ correoNuevo: 'ana' })).error,
      { estado: 'INVALID_ARGUMENT', mensaje: 'Ingresa un correo válido' });
    assert.deepEqual((await corregir({ correoNuevo: correo })).error,
      { estado: 'INVALID_ARGUMENT', mensaje: 'El correo nuevo debe ser distinto del actual' });
  });

  it('rechaza un correo nuevo que ya usa otra cuenta o un cliente sin cuenta', async () => {
    await bd.collection('usuarios').doc('u-cli-otro').set({ correo: 'Libre@Correo.com', rol: 'CLIENTE', tieneCuenta: false });
    for (const correoNuevo of ['jefe@correo.com', 'libre@correo.com']) {
      assert.deepEqual((await corregir({ correoNuevo })).error,
        { estado: 'ALREADY_EXISTS', mensaje: 'Este correo ya está registrado' });
    }
    assert.equal(await cuentasCon(correo), 1);
    assert.equal((await perfilCon(id)).correo, correo);
  });

  it('si no puede actualizar el perfil, la cuenta conserva el correo anterior', async () => {
    await bd.collection('usuarios').doc(id).delete();
    assert.equal((await corregir()).error.estado, 'INTERNAL');
    assert.equal(await cuentasCon(correo), 1);
    assert.equal(await cuentasCon(nuevo), 0);
  });

  const cambios = async () => bd.collection('cambiosCorreo').doc((await autenticacion.getUserByEmail(correo)).uid);
  /** Hace como si las correcciones registradas hubieran ocurrido hace [milisegundos]. */
  const envejecer = async (registro, milisegundos) => {
    const { correcciones } = (await registro.get()).data();
    await registro.update({ correcciones: correcciones.map((momento) => momento - milisegundos) });
  };

  it('ir y volver a una dirección ajena no le vuelve a enviar un código antes de un minuto', async () => {
    const registro = await cambios();
    const victima = 'victima@correo.com';
    assert.equal((await corregir({ correoNuevo: victima })).resultado.codigoEnviado, true);
    const primero = (await codigoDe(victima).get()).data().enviadoEn;
    await envejecer(registro, 61_000);
    assert.equal((await corregir({ correo: victima, correoNuevo: correo })).error, undefined);
    await envejecer(registro, 61_000);
    assert.deepEqual((await corregir({ correoNuevo: victima })).resultado, { corregido: true, codigoEnviado: false });
    assert.equal((await codigoDe(victima).get()).data().enviadoEn, primero);
  });

  it('pide un minuto entre dos correcciones de la misma cuenta', async () => {
    await corregir();
    assert.deepEqual((await corregir({ correo: nuevo, correoNuevo: 'otra@correo.com' })).error,
      { estado: 'FAILED_PRECONDITION', mensaje: 'Espera un minuto antes de corregir el correo otra vez' });
    assert.equal(await cuentasCon(nuevo), 1);
  });

  it('admite 3 correcciones por cuenta en 24 horas', async () => {
    const registro = await cambios();
    let actual = correo;
    for (const siguiente of ['a1@correo.com', 'a2@correo.com', 'a3@correo.com']) {
      assert.equal((await corregir({ correo: actual, correoNuevo: siguiente })).error, undefined);
      await envejecer(registro, 61_000);
      actual = siguiente;
    }
    assert.deepEqual((await corregir({ correo: actual, correoNuevo: 'a4@correo.com' })).error,
      { estado: 'FAILED_PRECONDITION', mensaje: 'Alcanzaste el límite de correcciones de correo. Inténtalo mañana' });
    await envejecer(registro, 86_400_000);
    assert.equal((await corregir({ correo: actual, correoNuevo: 'a4@correo.com' })).error, undefined);
  });

  it('una corrección rechazada no cuenta para el límite', async () => {
    assert.equal((await corregir({ correoNuevo: 'jefe@correo.com' })).error.estado, 'ALREADY_EXISTS');
    assert.equal((await corregir()).error, undefined);
  });

  it('dos correcciones a la vez dejan el mismo correo en Authentication y en el perfil', async () => {
    const { uid } = await autenticacion.getUserByEmail(correo);
    const respuestas = await Promise.all(['uno@correo.com', 'dos@correo.com'].map((correoNuevo) => corregir({ correoNuevo })));
    assert.equal(respuestas.filter((respuesta) => !respuesta.error).length, 1);
    const cuenta = await autenticacion.getUser(uid);
    assert.equal((await perfilCon(id)).correo, cuenta.email);
    assert.equal(cuenta.emailVerified, false);
  });

  const guardarCodigo = (coleccion) => codigoDe(correo, coleccion).set({
    hash: cifrarCodigo(correo, '123456'), expira: Date.now() + 600_000, intentos: 0, enviadoEn: Date.now(),
  });
  const OCUPADA = { estado: 'FAILED_PRECONDITION', mensaje: 'Hay otro cambio de tu cuenta en curso. Inténtalo en unos segundos' };

  it('mientras otra operación tiene la cuenta, no se corrige, confirma ni restablece', async () => {
    const registro = await cambios();
    await guardarCodigo('codigosVerificacion');
    await guardarCodigo('codigosRestablecimiento');
    await registro.set({ dueno: 'otro', hasta: Date.now() + 60_000 });
    assert.deepEqual((await corregir()).error, OCUPADA);
    assert.deepEqual((await llamar('verificarCorreo', { correo, codigo: '123456' })).error, OCUPADA);
    assert.deepEqual((await llamar('restablecerContrasena', { correo, codigo: '123456', contrasena: 'OtraClave9' })).error,
      OCUPADA);
    // un cerrojo vencido no bloquea, y al terminar queda libre
    await registro.set({ dueno: 'otro', hasta: Date.now() - 1 });
    assert.equal((await llamar('verificarCorreo', { correo, codigo: '123456' })).error, undefined);
    assert.equal((await registro.get()).data().hasta, 0);
  });

  it('confirmar y corregir a la vez nunca deja confirmado un correo sin su código', async () => {
    for (let intento = 0; intento < 5; intento += 1) {
      await limpiar();
      id = (await llamar('registrarCliente', datosCliente({ correo }))).resultado.id;
      const { uid } = await autenticacion.getUserByEmail(correo);
      await guardarCodigo('codigosVerificacion');
      await Promise.all([llamar('verificarCorreo', { correo, codigo: '123456' }), corregir({ correoNuevo: 'victima@correo.com' })]);
      const cuenta = await autenticacion.getUser(uid);
      assert.equal(cuenta.email !== correo && cuenta.emailVerified, false, `intento ${intento}`);
      assert.equal((await perfilCon(id)).correo, cuenta.email);
    }
  });
});

describe('contraseña vencida', () => {
  it('las funciones con sesión la rechazan a los 30 días', async () => {
    const { uid } = await autenticacion.getUserByEmail('jefe@correo.com');
    await autenticacion.setCustomUserClaims(uid, { usuarioId: 'j1', rol: 'JEFE', contrasenaEn: Date.now() - 30 * 86_400_000 });
    const token = await iniciarSesion('jefe@correo.com');
    assert.equal((await llamar('verificarPlaca', { placa: 'ABC-123' }, token)).error.estado, 'UNAUTHENTICATED');
  });
});
