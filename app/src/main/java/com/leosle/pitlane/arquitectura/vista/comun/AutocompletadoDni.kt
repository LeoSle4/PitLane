package com.leosle.pitlane.arquitectura.vista.comun

import android.view.View
import android.widget.EditText
import android.widget.TextView
import androidx.core.widget.addTextChangedListener
import androidx.fragment.app.Fragment
import androidx.lifecycle.lifecycleScope
import com.leosle.pitlane.R
import com.leosle.pitlane.arquitectura.viewmodel.ConsultasDeDni
import com.leosle.pitlane.arquitectura.viewmodel.valorTrasConsulta
import com.leosle.pitlane.util.Resultado
import com.leosle.pitlane.util.Validador
import kotlinx.coroutines.launch
import kotlinx.coroutines.yield

/**
 * Rellena nombres y apellidos cuando el campo del DNI llega a 8 dígitos. Los campos siguen siendo editables, no se
 * pisa lo escrito mientras se consultaba y, si la consulta falla, una nota invita a escribir los datos a mano.
 */
object AutocompletadoDni {

    fun vincular(
        fragmento: Fragment,
        consultas: ConsultasDeDni,
        dni: EditText,
        nombres: EditText,
        apellidos: EditText,
        nota: TextView
    ) {
        fun anotar(texto: String?) {
            nota.visibility = if (texto == null) View.GONE else View.VISIBLE
            nota.text = texto
        }

        fun revisar() {
            val numero = Campos.texto(dni)
            if (Validador.dni(numero) != null) anotar(null)
            val consulta = consultas.pedir(numero, nombres.text.toString(), apellidos.text.toString()) ?: return
            anotar(nota.context.getString(R.string.com_dni_consultando))
            fragmento.viewLifecycleOwner.lifecycleScope.launch {
                // al recrearse la pantalla, los demás campos recuperan su texto antes de aplicar la respuesta
                yield()
                val resultado = consulta.respuesta.await()
                // si mientras tanto cambió el DNI, esta respuesta ya no corresponde
                if (Campos.texto(dni) != numero) return@launch
                consultas.entregada(numero, resultado)
                when (resultado) {
                    is Resultado.Exito -> {
                        rellenar(nombres, consulta.nombresAlIniciar, resultado.valor.nombres)
                        rellenar(apellidos, consulta.apellidosAlIniciar, resultado.valor.apellidos)
                        anotar(nota.context.getString(R.string.com_dni_encontrado))
                    }
                    is Resultado.Error -> anotar(nota.context.getString(R.string.com_dni_sin_datos, resultado.mensaje))
                }
            }
        }

        dni.addTextChangedListener {
            if (it.isNullOrEmpty()) consultas.olvidarEntrega()
            revisar()
        }
        // un DNI que ya venía escrito al abrir el formulario también se consulta
        revisar()
    }

    private fun rellenar(campo: EditText, alIniciar: String, recibido: String) {
        val actual = campo.text.toString()
        val valor = valorTrasConsulta(alIniciar, actual, recibido)
        if (valor != actual) campo.setText(valor)
    }
}
