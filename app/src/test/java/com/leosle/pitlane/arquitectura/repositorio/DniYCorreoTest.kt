package com.leosle.pitlane.arquitectura.repositorio

import com.leosle.pitlane.arquitectura.datasource.local.BaseDatosLocal
import com.leosle.pitlane.arquitectura.datasource.local.UsuariosDataSource
import com.leosle.pitlane.arquitectura.repositorio.impl.AuthRepository
import com.leosle.pitlane.modelo.DatosRegistroCliente
import com.leosle.pitlane.modelo.NombresDeDni
import com.leosle.pitlane.util.ReglasDeAcceso
import com.leosle.pitlane.util.Resultado
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test

/** Pruebas de la consulta de nombres por DNI y de la corrección de un correo sin confirmar. */
class DniYCorreoTest {

    private lateinit var usuarios: UsuariosDataSource
    private lateinit var auth: IAuthRepository
    private val mal = "rosa@gmial.com"
    private val bien = "rosa@gmail.com"

    @Before
    fun preparar() {
        usuarios = UsuariosDataSource(BaseDatosLocal(conSemilla = true))
        auth = AuthRepository(usuarios)
    }

    private suspend fun registrar() =
        auth.registrarCliente(DatosRegistroCliente("Rosa", "Pinto", "70000001", "955555555", mal, "Clave1234"))

    @Test
    fun losNombresDelDniLleganEscritosComoNombresPropios() = runBlocking {
        usuarios.personas["70000001"] = NombresDeDni("ROSA MARÍA", "PINTO VEGA")

        assertEquals(Resultado.Exito(NombresDeDni("Rosa María", "Pinto Vega")), auth.consultarDni("70000001"))
    }

    @Test
    fun unDniDesconocidoEntregaElMensajeDelServidor() = runBlocking {
        assertEquals(Resultado.Error("No encontramos ese DNI"), auth.consultarDni("70000009"))
    }

    @Test
    fun corregirElCorreoPermiteConfirmarElNuevoEIngresarConEl() = runBlocking {
        registrar()

        assertEquals(Resultado.Exito(true), auth.corregirCorreo(mal, "Clave1234", bien))

        assertEquals(ReglasDeAcceso.MENSAJE_CORREO_SIN_VERIFICAR, (auth.iniciarSesion(bien, "Clave1234") as Resultado.Error).mensaje)
        assertTrue(auth.verificarCorreo(bien, checkNotNull(usuarios.ultimoCodigoEnviado)) is Resultado.Exito)
        assertTrue(auth.iniciarSesion(bien, "Clave1234") is Resultado.Exito)
        assertTrue(auth.iniciarSesion(mal, "Clave1234") is Resultado.Error)
    }

    @Test
    fun corregirElCorreoExigeLaContrasenaDeLaCuenta() = runBlocking {
        registrar()

        assertTrue(auth.corregirCorreo(mal, "OtraClave9", bien) is Resultado.Error)
        assertEquals(ReglasDeAcceso.MENSAJE_CORREO_SIN_VERIFICAR, (auth.iniciarSesion(mal, "Clave1234") as Resultado.Error).mensaje)
    }
}
