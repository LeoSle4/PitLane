package com.leosle.pitlane.arquitectura.viewmodel

import androidx.lifecycle.viewModelScope
import com.leosle.pitlane.Dependencias
import com.leosle.pitlane.modelo.DatosRegistroCliente
import com.leosle.pitlane.modelo.Usuario
import com.leosle.pitlane.arquitectura.repositorio.IAuthRepository
import com.leosle.pitlane.util.Resultado
import kotlinx.coroutines.flow.StateFlow

/** Estado de la sesión y operaciones de acceso: ingresar, registrarse, recuperar contraseña y salir. */
class AuthViewModel(
    private val repositorio: IAuthRepository = Dependencias.repositorioAuth
) : ViewModelBase() {

    /** Usuario con la sesión abierta, o nulo si no hay sesión. */
    val usuarioActual: StateFlow<Usuario?> = repositorio.usuarioActual

    /** Espera a que se restablezca la sesión guardada y entrega su usuario, o nulo si no hay ninguna. */
    fun restaurarSesion(alTerminar: (Usuario?) -> Unit) =
        ejecutar({ Resultado.Exito(repositorio.restaurarSesion()) }) { alTerminar((it as? Resultado.Exito)?.valor) }

    /** Abre la sesión con correo y contraseña. */
    fun iniciarSesion(correo: String, contrasena: String, alTerminar: (Resultado<Usuario>) -> Unit) =
        ejecutar({ repositorio.iniciarSesion(correo, contrasena) }, alTerminar)

    /** Crea la cuenta del cliente; para ingresar debe confirmar antes su correo. */
    fun registrarCliente(datos: DatosRegistroCliente, alTerminar: (Resultado<Unit>) -> Unit) =
        ejecutar({ repositorio.registrarCliente(datos) }, alTerminar)

    /** Corrección del correo de una cuenta sin confirmar; su resultado sobrevive a la recreación de la pantalla. */
    val correccionDeCorreo = CorreccionDeCorreo(viewModelScope, repositorio::corregirCorreo)

    /** Pide que se envíe al correo el código para confirmarlo. */
    fun solicitarCodigoDeVerificacion(correo: String, alTerminar: (Resultado<Unit>) -> Unit) =
        ejecutar({ repositorio.solicitarCodigoDeVerificacion(correo) }, alTerminar)

    /** Confirma el correo con el código recibido. */
    fun verificarCorreo(correo: String, codigo: String, alTerminar: (Resultado<Unit>) -> Unit) =
        ejecutar({ repositorio.verificarCorreo(correo, codigo) }, alTerminar)

    /** Pide que se envíe al correo el código para restablecer la contraseña. */
    fun solicitarCodigoDeRestablecimiento(correo: String, alTerminar: (Resultado<Unit>) -> Unit) =
        ejecutar({ repositorio.solicitarCodigoDeRestablecimiento(correo) }, alTerminar)

    /** Cambia la contraseña con el código recibido por correo. */
    fun restablecerContrasena(correo: String, codigo: String, contrasena: String, alTerminar: (Resultado<Unit>) -> Unit) =
        ejecutar({ repositorio.restablecerContrasena(correo, codigo, contrasena) }, alTerminar)

    /** Cierra la sesión actual. */
    fun cerrarSesion() = repositorio.cerrarSesion()
}
