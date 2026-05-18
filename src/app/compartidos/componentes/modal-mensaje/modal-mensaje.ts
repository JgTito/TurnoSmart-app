import { Component, input, output } from '@angular/core';

export type ModalMensajeTipo = 'info' | 'success' | 'warning' | 'danger' | 'error';

@Component({
  selector: 'app-modal-mensaje',
  templateUrl: './modal-mensaje.html',
  styleUrl: './modal-mensaje.css'
})
export class ModalMensaje {
  tipo = input<ModalMensajeTipo>('info');
  titulo = input('');
  mensaje = input('');
  detalles = input<string[]>([]);
  textoConfirmar = input('Aceptar');
  textoCancelar = input('Cancelar');
  mostrarCancelar = input(false);
  cerrable = input(true);

  confirmar = output<void>();
  cancelar = output<void>();
  cerrar = output<void>();
}
