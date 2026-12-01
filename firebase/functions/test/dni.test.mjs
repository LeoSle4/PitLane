import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { createServer } from 'node:http';
import { after, before, beforeEach, describe, it } from 'node:test';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

// Prueba consultarDni en el emulador. ApisPerú se sustituye por un servidor local en el puerto que la función usa
// dentro del emulador: las pruebas nunca contactan al servicio real.
const PROYECTO = 'demo-pitlane';
const REGION = 'southamerica-west1';
const HOST_FIRESTORE = process.env.FIRESTORE_EMULATOR_HOST ?? '127.0.0.1:8080';
const PUERTO_FALSO = 5055;
const DOCUMENTOS = `http://${HOST_FIRESTORE}/v1/projects/${PROYECTO}/databases/(default)/documents`;

let pedidos = [];
let responder;
const persona = { success: true, nombres: 'ANA MARIA', apellidoPaterno: 'TORRES', apellidoMaterno: 'VEGA', codVerifica: 5 };
const conJson = (cuerpo, estado = 200) => (respuesta) => {
  respuesta.writeHead(estado, { 'Content-Type': 'application/json' });
  respuesta.end(JSON.stringify(cuerpo));
};
const falso = createServer((pedido, respuesta) => {
  pedidos.push(pedido.url);
  responder(respuesta);
});

async function consultar(dni, ip = '203.0.113.7') {
  const respuesta = await fetch(`http://127.0.0.1:5001/${PROYECTO}/${REGION}/consultarDni`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': ip },
    body: JSON.stringify({ data: { dni } }),
  });
  const cuerpo = await respuesta.json();
  return cuerpo.error ? { error: { estado: cuerpo.error.status, mensaje: cuerpo.error.message } } : { resultado: cuerpo.result };
}

/** Todos los documentos de límites, leídos como administrador del emulador. */
async function limites() {
  const respuesta = await fetch(`${DOCUMENTOS}/limitesDni?pageSize=100`, { headers: { Authorization: 'Bearer owner' } });
  return (await respuesta.json()).documents ?? [];
}

before(() => new Promise((listo) => falso.listen(PUERTO_FALSO, '127.0.0.1', listo)));
after(() => {
  falso.closeAllConnections();
  falso.close();
});
beforeEach(async () => {
  await fetch(`http://${HOST_FIRESTORE}/emulator/v1/projects/${PROYECTO}/databases/(default)/documents`, { method: 'DELETE' });
  pedidos = [];
  responder = conJson(persona);
});

describe('consultarDni', () => {
  it('sin sesión devuelve solo nombres y apellidos, consultando con el token', async () => {
    assert.deepEqual(await consultar('12345678'), { resultado: { nombres: 'ANA MARIA', apellidos: 'TORRES VEGA' } });
    assert.equal(pedidos.length, 1);
    assert.match(pedidos[0], /^\/api\/v1\/dni\/12345678\?token=.+/);
  });

  it('un DNI que no tiene 8 dígitos no consulta ni gasta cuota', async () => {
    for (const dni of ['1234567', '123456789', '1234567a', '', undefined, 12345678]) {
      assert.deepEqual((await consultar(dni)).error, { estado: 'INVALID_ARGUMENT', mensaje: 'El DNI debe tener 8 dígitos' });
    }
    assert.equal(pedidos.length, 0);
    assert.deepEqual(await limites(), []);
  });

  it('avisa que no encontró el DNI cuando la API responde 404, sin éxito o sin nombres', async () => {
    const casos = [conJson({}, 404), conJson({ success: false, message: 'No existe' }), conJson({ success: true, nombres: '' })];
    for (const caso of casos) {
      responder = caso;
      assert.deepEqual((await consultar('12345678')).error, { estado: 'NOT_FOUND', mensaje: 'No encontramos ese DNI' });
    }
  });

  it('si la API falla o rechaza el token responde un mensaje claro sin revelar el token', async () => {
    for (const estado of [401, 429, 500]) {
      responder = conJson({ message: 'detalle interno' }, estado);
      assert.deepEqual((await consultar('12345678')).error,
        { estado: 'FAILED_PRECONDITION', mensaje: 'No se pudo consultar el DNI en este momento' });
    }
  });

  it('abandona la consulta si la API tarda más de 8 segundos', async () => {
    responder = () => {};
    const inicio = Date.now();
    assert.deepEqual((await consultar('12345678')).error,
      { estado: 'FAILED_PRECONDITION', mensaje: 'La consulta del DNI tardó demasiado' });
    assert.ok(Date.now() - inicio < 15_000);
  });

  const LIMITE = { estado: 'FAILED_PRECONDITION', mensaje: 'Se alcanzó el límite de consultas de DNI. Inténtalo más tarde' };
  const aceptadas = async (cantidad, ip) => {
    for (let i = 0; i < cantidad; i += 1) assert.equal((await consultar('12345678', ip(i))).error, undefined, `${i}`);
  };
  /** Hace como si hubiera empezado otra hora: borra los contadores por hora. */
  async function pasarLaHora() {
    for (const { name } of await limites()) {
      if (!/\/ip-[0-9a-f]+-\d+$/.test(name)) continue;
      await fetch(`http://${HOST_FIRESTORE}/v1/${name}`, { method: 'DELETE', headers: { Authorization: 'Bearer owner' } });
    }
  }

  it('admite 5 consultas por hora desde una misma IP y luego deja de llamar a la API', async () => {
    // la primera dirección la puede inventar quien llama: cuenta la última, que agrega la red de Google
    await aceptadas(5, (i) => `10.0.0.${i}, 203.0.113.7`);
    assert.deepEqual((await consultar('12345678')).error, LIMITE);
    assert.equal(pedidos.length, 5);
    assert.equal((await consultar('12345678', '198.51.100.4')).error, undefined);
  });

  it('admite 10 consultas al día desde una misma IP aunque cambie la hora', async () => {
    await aceptadas(5, () => '203.0.113.7');
    await pasarLaHora();
    await aceptadas(5, () => '203.0.113.7');
    await pasarLaHora();
    assert.deepEqual((await consultar('12345678')).error, LIMITE);
    assert.equal(pedidos.length, 10);
    assert.equal((await consultar('12345678', '198.51.100.4')).error, undefined);
  });

  it('cuenta juntas las direcciones IPv6 de una misma red /64', async () => {
    await aceptadas(5, (i) => `2001:db8:1:2::${i + 1}`);
    assert.deepEqual((await consultar('12345678', '2001:0DB8:0001:0002:ffff:ffff:ffff:ffff')).error, LIMITE);
    assert.equal((await consultar('12345678', '2001:db8:1:3::1')).error, undefined);
  });

  it('admite 30 consultas al día entre todas las IP', async () => {
    for (let i = 0; i < 30; i += 1) assert.equal((await consultar('12345678', `198.51.100.${i}`)).error, undefined);
    assert.deepEqual((await consultar('12345678', '192.0.2.99')).error,
      { estado: 'FAILED_PRECONDITION', mensaje: 'Se alcanzó el límite de consultas de DNI. Inténtalo más tarde' });
    assert.equal(pedidos.length, 30);
  });

  it('los límites no guardan la IP, el DNI ni los nombres', async () => {
    await consultar('12345678');
    const documentos = await limites();
    assert.equal(documentos.length, 3);
    const guardado = JSON.stringify(documentos);
    for (const dato of ['203.0.113.7', '12345678', 'TORRES']) assert.equal(guardado.includes(dato), false, dato);
  });
});

describe('probarDni.mjs', () => {
  const guion = fileURLToPath(new URL('../scripts/probarDni.mjs', import.meta.url));
  const ejecutar = () => new Promise((listo) => {
    execFile(process.execPath, [guion], {
      env: { ...process.env, APISPERU_TOKEN: 'token-secreto', DNI: '12345678', APISPERU_URL_BASE: `http://127.0.0.1:${PUERTO_FALSO}` },
    }, (error, salida, errores) => listo({ codigo: error?.code ?? 0, texto: `${salida}${errores}` }));
  });

  it('dice que funcionó y muestra solo los nombres de los campos', async () => {
    const { codigo, texto } = await ejecutar();
    assert.equal(codigo, 0);
    assert.match(texto, /funcionó/);
    assert.match(texto, /apellidoPaterno/);
    for (const dato of ['token-secreto', 'TORRES', 'ANA', '12345678']) assert.equal(texto.includes(dato), false, dato);
  });

  it('dice que falló y termina con error, sin mostrar el token', async () => {
    responder = conJson({ message: 'token-secreto' }, 401);
    const { codigo, texto } = await ejecutar();
    assert.equal(codigo, 1);
    assert.match(texto, /No funcionó/);
    assert.equal(texto.includes('token-secreto'), false);
  });
});

describe('despliegue', () => {
  it('no empaqueta los secretos ni las variables locales con las funciones', () => {
    const { functions } = JSON.parse(readFileSync(new URL('../../firebase.json', import.meta.url), 'utf8'));
    for (const archivo of ['.secret.local', '.env.local', '.env.demo-pitlane']) {
      assert.ok(functions[0].ignore.includes(archivo), archivo);
    }
    // las variables del proyecto real sí se despliegan
    assert.equal(functions[0].ignore.includes('.env*'), false);
  });
});
