package com.leosle.pitlane.arquitectura.repositorio.impl

import com.leosle.pitlane.arquitectura.repositorio.IAuthRepository
import com.leosle.pitlane.arquitectura.datasource.IUsuariosDataSource
import com.leosle.pitlane.util.Textos
import com.leosle.pitlane.modelo.DatosRegistroCliente
import com.leosle.pitlane.modelo.NombresDeDni
import com.leosle.pitlane.modelo.Usuario
import com.leosle.pitlane.util.Resultado
import kotlinx.coroutines.flow.StateFlow

/** Sesión y registro de cuentas sobre la fuente de usuarios. */
class AuthRepository(private val usuarios: IUsuariosDataSource) : IAuthRepository {

    override val usuarioActual: StateFlow<Usuario?> = usuarios.usuarioActual

    override suspend fun restaurarSesion(): Usuario? = usuarios.restaurarSesion()

    override suspend fun iniciarSesion(correo: String, contrasena: String): Resultado<Usuario> =
        usuarios.iniciarSesion(correo, contrasena)

    override suspend fun registrarCliente(datos: DatosRegistroCliente): Resultado<Unit> =
        usuarios.registrarCuentaCliente(
            datos.copy(nombres = Textos.nombrePropio(datos.nombres), apellidos = Textos.nombrePropio(datos.apellidos))
        )

    override suspend fun consultarDni(dni: String): Resultado<NombresDeDni> =
        when (val respuesta = usuarios.consultarDni(dni)) {
            is Resultado.Error -> respuesta
            is Resultado.Exito -> Resultado.Exito(
                NombresDeDni(
                    Textos.nombrePropio(respuesta.valor.nombres), Textos.nombrePropio(respuesta.valor.apellidos)
                )
            )
        }

    override suspend fun corregirCorreo(correo: String, contrasena: String, correoNuevo: String): Resultado<Boolean> =
        usuarios.corregirCorreo(correo, contrasena, correoNuevo)

    override suspend fun solicitarCodigoDeVerificacion(correo: String): Resultado<Unit> =
        usuarios.solicitarCodigoDeVerificacion(correo)

    override suspend fun verificarCorreo(correo: String, codigo: String): Resultado<Unit> =
        usuarios.verificarCorreo(correo, codigo)

    override suspend fun solicitarCodigoDeRestablecimiento(correo: String): Resultado<Unit> =
        usuarios.solicitarCodigoDeRestablecimiento(correo)

    override suspend fun restablecerContrasena(correo: String, codigo: String, contrasena: String): Resultado<Unit> =
        usuarios.restablecerContrasena(correo, codigo, contrasena)

    override fun cerrarSesion() = usuarios.cerrarSesion()
}
