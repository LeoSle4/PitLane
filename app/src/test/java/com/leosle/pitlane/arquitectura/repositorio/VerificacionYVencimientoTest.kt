package com.leosle.pitlane.arquitectura.repositorio

import com.leosle.pitlane.arquitectura.datasource.local.BaseDatosLocal
import com.leosle.pitlane.arquitectura.datasource.local.UsuariosDataSource
import com.leosle.pitlane.arquitectura.repositorio.impl.AuthRepository
import com.leosle.pitlane.modelo.DatosRegistroCliente
import com.leosle.pitlane.util.ReglasDeAcceso
import com.leosle.pitlane.util.Resultado
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test

/** Pruebas de la confirmación del correo al registrarse y del cambio obligatorio de contraseña cada 30 días. */
class VerificacionYVencimientoTest {

    private lateinit var usuarios: UsuariosDataSource
    private lateinit var auth: IAuthRepository
    private val correo = "rosa@correo.pe"
    private val datos = DatosRegistroCliente("Rosa", "Pinto", "70000001", "955555555", correo, "Clave1234")

    @Before
    fun preparar() {
        usuarios = UsuariosDataSource(BaseDatosLocal(conSemilla = true))
        auth = AuthRepository(usuarios)
    }

    private fun mensaje(resultado: Resultado<*>) = (resultado as Resultado.Error).mensaje

    @Test
    fun registrarseNoAbreLaSesionNiDejaIngresarSinConfirmarElCorreo() = runBlocking {
        assertTrue(auth.registrarCliente(datos) is Resultado.Exito)
        assertNull(auth.usuarioActual.value)

        assertEquals(ReglasDeAcceso.MENSAJE_CORREO_SIN_VERIFICAR, mensaje(auth.iniciarSesion(correo, "Clave1234")))
        assertNull(auth.usuarioActual.value)
    }

    @Test
    fun conElCodigoDeVerificacionSePuedeIngresar() = runBlocking {
        auth.registrarCliente(datos)
        assertTrue(auth.solicitarCodigoDeVerificacion(correo) is Resultado.Exito)

        assertTrue(auth.verificarCorreo(correo, checkNotNull(usuarios.ultimoCodigoEnviado)) is Resultado.Exito)

        assertTrue(auth.iniciarSesion(correo, "Clave1234") is Resultado.Exito)
    }

    @Test
    fun unCodigoIncorrectoNoVerificaElCorreo() = runBlocking {
        auth.registrarCliente(datos)
        auth.solicitarCodigoDeVerificacion(correo)

        assertEquals("El código no es correcto", mensaje(auth.verificarCorreo(correo, "abcdef")))
        assertEquals(ReglasDeAcceso.MENSAJE_CORREO_SIN_VERIFICAR, mensaje(auth.iniciarSesion(correo, "Clave1234")))
    }

    @Test
    fun aLos30DiasExigeCambiarLaContrasenaYElCambioRenuevaElPlazo() = runBlocking {
        val inicio = System.currentTimeMillis()
        usuarios.ahora = { inicio + ReglasDeAcceso.VIGENCIA_CONTRASENA_MS + 1_000 }

        assertEquals(ReglasDeAcceso.MENSAJE_CONTRASENA_VENCIDA, mensaje(auth.iniciarSesion("cliente@freddy.pe", "Cliente123")))
        assertNull(auth.usuarioActual.value)

        auth.solicitarCodigoDeRestablecimiento("cliente@freddy.pe")
        auth.restablecerContrasena("cliente@freddy.pe", checkNotNull(usuarios.ultimoCodigoEnviado), "NuevaClave9")
        assertTrue(auth.iniciarSesion("cliente@freddy.pe", "NuevaClave9") is Resultado.Exito)
    }

    @Test
    fun elPlazoVenceExactamenteALos30Dias() {
        val dia = 86_400_000L
        assertNull(ReglasDeAcceso.bloqueo(true, 0L, 30 * dia - 1))
        assertEquals(ReglasDeAcceso.MENSAJE_CONTRASENA_VENCIDA, ReglasDeAcceso.bloqueo(true, 0L, 30 * dia))
        assertEquals(ReglasDeAcceso.MENSAJE_CONTRASENA_VENCIDA, ReglasDeAcceso.bloqueo(true, null, 0L))
        assertEquals(ReglasDeAcceso.MENSAJE_CORREO_SIN_VERIFICAR, ReglasDeAcceso.bloqueo(false, 0L, 0L))
    }
}
