import { Component, inject, input, output, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { MostrarErrores } from '../../compartidos/componentes/mostrar-errores/mostrar-errores';
import { CredencialesUsuarioDTO } from '../seguridad';

@Component({
  selector: 'app-formulario-autenticacion',
  imports: [ReactiveFormsModule, MostrarErrores],
  templateUrl: './formulario-autenticacion.html',
  styleUrl: './formulario-autenticacion.css'
})
export class FormularioAutenticacion {
  private fb = inject(FormBuilder);

  titulo = input.required<string>();
  textoBoton = input.required<string>();
  errores = input<string[]>([]);
  enviando = input<boolean>(false);
  mostrarPassword = signal(false);

  posteoFormulario = output<CredencialesUsuarioDTO>();

  form = this.fb.group({
    email: ['', [Validators.required, Validators.email]],
    password: ['', [Validators.required]],
  });

  alternarPassword(): void {
    this.mostrarPassword.update(valor => !valor);
  }

  guardar(): void {
    if (this.form.invalid || this.enviando()) {
      this.form.markAllAsTouched();
      return;
    }

    this.posteoFormulario.emit({
      email: this.form.controls.email.value ?? '',
      password: this.form.controls.password.value ?? '',
    });
  }
}
