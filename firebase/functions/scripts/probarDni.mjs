// Comprueba que ApisPerú acepte el token y que su respuesta tenga el formato esperado, antes de guardarlo como
// secreto. Gasta una consulta de la cuota. Solo muestra si funcionó y los nombres de los campos recibidos: nunca el
// token, el DNI ni los datos de la persona.
//
//   APISPERU_TOKEN=... DNI=... node scripts/probarDni.mjs
import { pedirDni, personaDe, URL_APISPERU } from '../src/apisperu.js';

const token = (process.env.APISPERU_TOKEN ?? '').trim();
const dni = (process.env.DNI ?? '').trim();

function terminar(mensaje) {
  console.error(`No funcionó: ${mensaje}`);
  process.exitCode = 1;
}

if (!token || !/^\d{8}$/.test(dni)) {
  terminar('define APISPERU_TOKEN y un DNI de 8 dígitos.');
} else {
  try {
    const respuesta = await pedirDni(process.env.APISPERU_URL_BASE || URL_APISPERU, dni, token);
    const cuerpo = await respuesta.json().catch(() => null);
    const campos = cuerpo && typeof cuerpo === 'object' ? Object.keys(cuerpo).join(', ') : 'ninguno';
    if (respuesta.ok && personaDe(cuerpo)) console.log(`La consulta funcionó. Campos recibidos: ${campos}`);
    else terminar(`respuesta HTTP ${respuesta.status}. Campos recibidos: ${campos}`);
  } catch (error) {
    // solo el nombre del error: el mensaje podría incluir la dirección, que lleva el token
    terminar(`no hubo respuesta (${error.name}).`);
  }
}
