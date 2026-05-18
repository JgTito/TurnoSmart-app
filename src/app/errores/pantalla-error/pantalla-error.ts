import { Component, computed, inject } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';

@Component({
  selector: 'app-pantalla-error',
  imports: [RouterLink],
  templateUrl: './pantalla-error.html',
  styleUrl: './pantalla-error.css'
})
export class PantallaError {
  private route = inject(ActivatedRoute);

  tipoError = computed(() => this.route.snapshot.data['tipoError'] as string ?? '404');
  titulo = computed(() => {
    if (this.tipoError() === 'sesion-expirada') {
      return 'Sesion expirada';
    }

    if (this.tipoError() === '403') {
      return 'No autorizado';
    }

    return 'No encontramos la pagina';
  });
  descripcion = computed(() => {
    if (this.tipoError() === 'sesion-expirada') {
      return 'Por seguridad cerramos tu sesion. Ingresa nuevamente para continuar.';
    }

    if (this.tipoError() === '403') {
      return 'Tu usuario no tiene permisos para acceder a esta seccion.';
    }

    return 'La ruta solicitada no esta disponible en TurnoSmart.';
  });
  rutaAccion = computed(() => this.tipoError() === 'sesion-expirada' ? '/login' : '/inicio');
  textoAccion = computed(() => this.tipoError() === 'sesion-expirada' ? 'Volver al login' : 'Volver al inicio');
}
