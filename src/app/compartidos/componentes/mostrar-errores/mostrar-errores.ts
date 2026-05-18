import { Component, input } from '@angular/core';

@Component({
  selector: 'app-mostrar-errores',
  templateUrl: './mostrar-errores.html',
  styleUrl: './mostrar-errores.css'
})
export class MostrarErrores {
  errores = input<string[]>([]);
}
