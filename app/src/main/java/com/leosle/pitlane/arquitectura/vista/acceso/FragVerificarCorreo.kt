package com.leosle.pitlane.arquitectura.vista.acceso

import android.os.Bundle
import android.os.CountDownTimer
import android.view.View
import androidx.fragment.app.FragmentManager
import androidx.fragment.app.activityViewModels
import com.leosle.pitlane.R
import com.leosle.pitlane.databinding.AccFragVerificarBinding
import com.leosle.pitlane.util.Resultado
import com.leosle.pitlane.util.Validador
import com.leosle.pitlane.arquitectura.viewmodel.AuthViewModel
import com.leosle.pitlane.arquitectura.viewmodel.EstadoDeCorreccion
import com.leosle.pitlane.arquitectura.vista.comun.Animaciones
import com.leosle.pitlane.arquitectura.vista.comun.BarraSuperior
import com.leosle.pitlane.arquitectura.vista.comun.BotonCarga
import com.leosle.pitlane.arquitectura.vista.comun.Campos
import com.leosle.pitlane.arquitectura.vista.comun.FragmentoVinculado

/**
 * Confirmación del correo antes del primer ingreso: al abrirse pide un código de 6 dígitos para el correo y, al
 * escribirlo, la cuenta queda lista para iniciar sesión. El código se puede volver a pedir pasado un minuto.
 */
class FragVerificarCorreo : FragmentoVinculado<AccFragVerificarBinding>(AccFragVerificarBinding::inflate) {

    private val authViewModel: AuthViewModel by activityViewModels()
    private val correo: String get() = requireArguments().getString(CLAVE_CORREO).orEmpty()
    private var cuentaRegresiva: CountDownTimer? = null
    private var dialogoCorreo: DialogoCorregirCorreo? = null

    override fun onViewCreated(vista: View, estado: Bundle?) {
        super.onViewCreated(vista, estado)
        BarraSuperior.configurar(vinculo.barraSuperior, getString(R.string.acc_verificar_titulo), alVolver = { irAlInicioDeSesion() })
        vinculo.txtIntroVerificar.text = getString(R.string.acc_codigo_intro, correo)
        Campos.validarAlSalir(vinculo.etCodigoVerificar, vinculo.txtErrorCodigoVerificar) { Validador.codigo(it) }
        vinculo.btnVerificar.setOnClickListener { verificar() }
        vinculo.btnReenviarVerificacion.setOnClickListener { pedirCodigo(avisar = true) }
        vinculo.btnCorregirCorreo.setOnClickListener { corregirCorreo() }
        vinculo.btnIrAIngresar.setOnClickListener { irAlInicioDeSesion() }
        recolectar(authViewModel.correccionDeCorreo.estado, ::atenderCorreccion)
        // Al recrearse la pantalla no se pide otro código: el servidor exige esperar un minuto
        if (estado == null) pedirCodigo(avisar = false) else iniciarCuentaRegresiva()
    }

    override fun onDestroyView() {
        cuentaRegresiva?.cancel()
        cuentaRegresiva = null
        dialogoCorreo?.cerrar()
        dialogoCorreo = null
        super.onDestroyView()
    }

    private fun irAlInicioDeSesion() {
        parentFragmentManager.popBackStack(null, FragmentManager.POP_BACK_STACK_INCLUSIVE)
    }

    /** Pide el código; el botón de reenviar queda bloqueado mientras el servidor no admita otro pedido. */
    private fun pedirCodigo(avisar: Boolean) {
        vinculo.btnReenviarVerificacion.isEnabled = false
        val pedido = correo
        authViewModel.solicitarCodigoDeVerificacion(pedido) { resultado ->
            if (view == null || pedido != correo) return@solicitarCodigoDeVerificacion
            when (resultado) {
                is Resultado.Exito -> {
                    if (avisar) mostrarMensaje(getString(R.string.acc_codigo_reenviado))
                    iniciarCuentaRegresiva()
                }
                is Resultado.Error -> {
                    vinculo.btnReenviarVerificacion.isEnabled = true
                    mostrarMensaje(resultado.mensaje, duracionLarga = true)
                }
            }
        }
    }

    private fun corregirCorreo() {
        ocultarTeclado()
        if (dialogoCorreo == null) dialogoCorreo = abrirDialogoDeCorreo()
    }

    private fun abrirDialogoDeCorreo() = DialogoCorregirCorreo.mostrar(
        requireContext(),
        enviar = { nuevo, contrasena -> authViewModel.correccionDeCorreo.enviar(correo, contrasena, nuevo) },
        alCerrar = { dialogoCorreo = null }
    )

    /** Sigue la corrección en curso, también la que empezó antes de recrearse la pantalla. */
    private fun atenderCorreccion(estado: EstadoDeCorreccion) {
        val correccion = authViewModel.correccionDeCorreo
        when (estado) {
            is EstadoDeCorreccion.Inactiva -> Unit
            is EstadoDeCorreccion.Enviando -> if (estado.anterior == correo) {
                (dialogoCorreo ?: abrirDialogoDeCorreo().also { dialogoCorreo = it }).enviando()
            }
            is EstadoDeCorreccion.Terminada -> {
                correccion.atendida()
                // una corrección de otra cuenta, que quedó sin atender, no cambia esta pantalla
                if (estado.anterior != correo) return
                when (val resultado = estado.resultado) {
                    is Resultado.Exito -> {
                        dialogoCorreo?.cerrar()
                        usarCorreo(estado.nuevo, resultado.valor)
                    }
                    is Resultado.Error -> dialogoCorreo?.rechazar(resultado.mensaje)
                        ?: mostrarMensaje(resultado.mensaje, duracionLarga = true)
                }
            }
        }
    }

    /** La pantalla pasa a confirmar [nuevo]; los argumentos lo conservan si se recrea. */
    private fun usarCorreo(nuevo: String, codigoEnviado: Boolean) {
        requireArguments().putString(CLAVE_CORREO, nuevo)
        vinculo.txtIntroVerificar.text = getString(R.string.acc_codigo_intro, nuevo)
        vinculo.etCodigoVerificar.text.clear()
        Campos.mostrarError(vinculo.etCodigoVerificar, vinculo.txtErrorCodigoVerificar, null)
        if (codigoEnviado) {
            iniciarCuentaRegresiva()
            mostrarMensaje(getString(R.string.acc_correo_corregido))
        } else {
            cuentaRegresiva?.cancel()
            vinculo.btnReenviarVerificacion.setText(R.string.acc_reenviar_codigo)
            vinculo.btnReenviarVerificacion.isEnabled = true
            mostrarMensaje(getString(R.string.acc_correo_corregido_sin_codigo), duracionLarga = true)
        }
    }

    private fun iniciarCuentaRegresiva() {
        cuentaRegresiva?.cancel()
        vinculo.btnReenviarVerificacion.isEnabled = false
        cuentaRegresiva = object : CountDownTimer(ESPERA_REENVIO_MS, 1_000) {
            override fun onTick(restante: Long) {
                vinculo.btnReenviarVerificacion.text =
                    getString(R.string.acc_reenviar_codigo_en, ((restante + 999) / 1_000).toInt())
            }

            override fun onFinish() {
                vinculo.btnReenviarVerificacion.setText(R.string.acc_reenviar_codigo)
                vinculo.btnReenviarVerificacion.isEnabled = true
            }
        }.start()
    }

    private fun verificar() {
        ocultarTeclado()
        if (!Campos.validar(vinculo.etCodigoVerificar, vinculo.txtErrorCodigoVerificar) { Validador.codigo(it) }) return
        BotonCarga.iniciar(vinculo.btnVerificar)
        authViewModel.verificarCorreo(correo, Campos.texto(vinculo.etCodigoVerificar)) { resultado ->
            if (view == null) return@verificarCorreo
            when (resultado) {
                is Resultado.Exito -> mostrarExito()
                is Resultado.Error -> {
                    BotonCarga.terminar(vinculo.btnVerificar)
                    Campos.mostrarError(vinculo.etCodigoVerificar, vinculo.txtErrorCodigoVerificar, resultado.mensaje)
                }
            }
        }
    }

    private fun mostrarExito() {
        cuentaRegresiva?.cancel()
        vinculo.svCodigoVerificar.visibility = View.GONE
        vinculo.llExitoVerificar.visibility = View.VISIBLE
        Animaciones.reproducir(vinculo.imgExitoVerificar, R.drawable.avd_check_dibujado)
    }

    companion object {
        /** Igual al tiempo mínimo entre pedidos que exige el servidor. */
        private const val ESPERA_REENVIO_MS = 60_000L
        private const val CLAVE_CORREO = "correo"

        /** Crea la pantalla para confirmar [correo]. */
        fun nuevo(correo: String): FragVerificarCorreo =
            FragVerificarCorreo().apply { arguments = Bundle().apply { putString(CLAVE_CORREO, correo) } }
    }
}
