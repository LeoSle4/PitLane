package com.leosle.pitlane.arquitectura.vista.acceso

import android.content.Context
import android.view.LayoutInflater
import androidx.appcompat.app.AlertDialog
import com.leosle.pitlane.R
import com.leosle.pitlane.databinding.DlgCorregirCorreoBinding
import com.leosle.pitlane.util.Validador
import com.leosle.pitlane.arquitectura.vista.comun.BotonCarga
import com.leosle.pitlane.arquitectura.vista.comun.Campos

/**
 * Modal para corregir un correo mal escrito: pide el correo correcto y la contraseña de la cuenta. Mientras se envía no
 * se puede cerrar y, si el servidor lo rechaza, muestra el motivo sin perder lo escrito.
 */
class DialogoCorregirCorreo private constructor(
    private val vinculo: DlgCorregirCorreoBinding,
    private val dialogo: AlertDialog
) {

    /** Bloquea el modal mientras el servidor responde: ni «Cancelar» ni «Atrás» lo cierran. */
    fun enviando() {
        dialogo.setCancelable(false)
        vinculo.btnCancelarCorreo.isEnabled = false
        BotonCarga.iniciar(vinculo.btnConfirmarCorreo, "Corrigiendo…")
    }

    /** Muestra el motivo del rechazo y deja volver a intentarlo. */
    fun rechazar(mensaje: String) {
        dialogo.setCancelable(true)
        vinculo.btnCancelarCorreo.isEnabled = true
        BotonCarga.terminar(vinculo.btnConfirmarCorreo)
        // el correo repetido o inválido va bajo su campo; lo demás, bajo la contraseña
        val delCorreo = mensaje.startsWith("Este correo") || mensaje.startsWith("El correo")
        val campo = if (delCorreo) vinculo.etCorreoNuevo else vinculo.etContrasenaCorreo
        val error = if (delCorreo) vinculo.txtErrorCorreoNuevo else vinculo.txtErrorContrasenaCorreo
        Campos.mostrarError(campo, error, mensaje)
    }

    fun cerrar() = dialogo.dismiss()

    companion object {

        /** Muestra el modal; [enviar] recibe el correo nuevo y la contraseña, y [alCerrar] avisa que ya no está. */
        fun mostrar(contexto: Context, enviar: (String, String) -> Unit, alCerrar: () -> Unit): DialogoCorregirCorreo {
            val vinculo = DlgCorregirCorreoBinding.inflate(LayoutInflater.from(contexto))
            Campos.validarAlSalir(vinculo.etCorreoNuevo, vinculo.txtErrorCorreoNuevo) { Validador.correo(it) }
            Campos.sugerirCorreo(vinculo.etCorreoNuevo, vinculo.txtSugerenciaCorreoNuevo)
            Campos.validarAlSalir(vinculo.etContrasenaCorreo, vinculo.txtErrorContrasenaCorreo) { null }

            val dialogo = AlertDialog.Builder(contexto, R.style.Tema_Dialogo)
                .setView(vinculo.root)
                .setCancelable(true)
                .create()
            dialogo.window?.setBackgroundDrawableResource(android.R.color.transparent)
            dialogo.setCanceledOnTouchOutside(false)
            dialogo.setOnDismissListener { alCerrar() }

            vinculo.btnCancelarCorreo.setOnClickListener { dialogo.dismiss() }
            vinculo.btnConfirmarCorreo.setOnClickListener {
                val correoValido =
                    Campos.validar(vinculo.etCorreoNuevo, vinculo.txtErrorCorreoNuevo) { Validador.correo(it) }
                val contrasena = vinculo.etContrasenaCorreo.text.toString()
                val faltaContrasena = if (contrasena.isEmpty()) "Escribe tu contraseña" else null
                Campos.mostrarError(vinculo.etContrasenaCorreo, vinculo.txtErrorContrasenaCorreo, faltaContrasena)
                if (!correoValido || faltaContrasena != null) return@setOnClickListener

                enviar(Campos.texto(vinculo.etCorreoNuevo).lowercase(), contrasena)
            }
            dialogo.show()
            return DialogoCorregirCorreo(vinculo, dialogo)
        }
    }
}
