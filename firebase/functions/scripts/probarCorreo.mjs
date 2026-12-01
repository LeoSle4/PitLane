// Comprueba que Gmail acepte el remitente y la contraseña de aplicación antes de guardarlos como secretos.
// No envía correos ni muestra la contraseña. Los espacios de la contraseña se ignoran.
//
//   CORREO_REMITENTE=cuenta@gmail.com CORREO_CLAVE_APP=... node scripts/probarCorreo.mjs
import nodemailer from 'nodemailer';

const usuario = (process.env.CORREO_REMITENTE ?? '').trim();
const clave = (process.env.CORREO_CLAVE_APP ?? '').replace(/\s/g, '');

console.log(`Remitente: ${usuario} | Caracteres de la contraseña: ${clave.length} (deben ser 16)`);
try {
  await nodemailer.createTransport({ service: 'gmail', auth: { user: usuario, pass: clave } }).verify();
  console.log('Gmail aceptó las credenciales.');
} catch (error) {
  console.error(`Gmail rechazó las credenciales: ${error.message.split('\n')[0]}`);
  process.exitCode = 1;
}
