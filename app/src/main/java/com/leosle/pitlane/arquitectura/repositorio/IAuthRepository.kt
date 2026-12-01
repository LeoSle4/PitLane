package com.leosle.pitlane.arquitectura.repositorio

import com.leosle.pitlane.modelo.DatosRegistroCliente
import com.leosle.pitlane.modelo.NombresDeDni
import com.leosle.pitlane.modelo.Usuario
import com.leosle.pitlane.util.Resultado
import kotlinx.coroutines.flow.StateFlow

/** Acceso a la sesión: inicio, cierre, registro de clientes y recuperación de contraseña. */
interface IAuthRepository {

    /** Usuario con la sesión abierta, o nulo si nadie inició sesión. */
    val usuarioActual: StateFlow<Usuario?>

    /** Espera a que se restablezca la sesión guardada y devuelve su usuario, o nulo si no hay ninguna. */
    suspend fun restaurarSesion(): Usuario?

    /** Abre la sesión con el correo y la contraseña indicados. */
    suspend fun iniciarSesion(correo: String, contrasena: String): Resultado<Usuario>

    /** Crea la cuenta de un cliente y une el registro previo del Jefe si el DNI ya existía; no abre la sesión. */
    suspend fun registrarCliente(datos: DatosRegistroCliente): Resultado<Unit>

    /** Nombres y apellidos del DNI, escritos como nombres propios, para rellenar un formulario. */
    suspend fun consultarDni(dni: String): Resultado<NombresDeDni>

    /**
     * Corrige el correo de una cuenta sin confirmar comprobando su contraseña; el valor indica si se envió el código
     * al correo nuevo.
     */
    suspend fun corregirCorreo(correo: String, contrasena: String, correoNuevo: String): Resultado<Boolean>

    /** Envía un código de 6 dígitos para confirmar el correo; responde igual exista o no la cuenta. */
    suspend fun solicitarCodigoDeVerificacion(correo: String): Resultado<Unit>

    /** Confirma el correo con el código recibido. */
    suspend fun verificarCorreo(correo: String, codigo: String): Resultado<Unit>

    /** Envía un código de 6 dígitos al correo; responde igual exista o no la cuenta. */
    suspend fun solicitarCodigoDeRestablecimiento(correo: String): Resultado<Unit>

    /** Cambia la contraseña con el código recibido por correo. */
    suspend fun restablecerContrasena(correo: String, codigo: String, contrasena: String): Resultado<Unit>

    /** Cierra la sesión activa. */
    fun cerrarSesion()
}
