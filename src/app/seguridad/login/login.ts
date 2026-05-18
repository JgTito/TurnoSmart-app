import { Component, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { MostrarErrores } from '../../compartidos/componentes/mostrar-errores/mostrar-errores';
import { extraerErrores } from '../../compartidos/funciones/extraer-errores';
import { CredencialesUsuarioDTO } from '../seguridad';
import { SeguridadService } from '../seguridad.service';

@Component({
  selector: 'app-login',
  imports: [ReactiveFormsModule, RouterLink, MostrarErrores],
  templateUrl: './login.html',
  styleUrl: './login.css'
})
export class Login {
  private fb = inject(FormBuilder);
  private seguridadService = inject(SeguridadService);
  private router = inject(Router);
  private readonly llaveCorreoRecordado = 'turnosmart-login-email';

  errores = signal<string[]>([]);
  enviando = signal(false);
  mostrarPassword = signal(false);
  capsLockActivo = signal(false);

  form = this.fb.group({
    email: [this.obtenerCorreoRecordado(), [Validators.required, Validators.email]],
    password: ['', [Validators.required]],
    recordarCorreo: [Boolean(this.obtenerCorreoRecordado())]
  });

  alternarPassword(): void {
    this.mostrarPassword.update(valor => !valor);
  }

  actualizarCapsLock(event: KeyboardEvent): void {
    this.capsLockActivo.set(event.getModifierState('CapsLock'));
  }

  limpiarCapsLock(): void {
    this.capsLockActivo.set(false);
  }

  guardar(): void {
    if (this.form.invalid || this.enviando()) {
      this.form.markAllAsTouched();
      return;
    }

    this.login({
      email: this.form.controls.email.value ?? '',
      password: this.form.controls.password.value ?? ''
    });
  }

  login(credenciales: CredencialesUsuarioDTO): void {
    this.errores.set([]);
    this.enviando.set(true);

    this.seguridadService.login(credenciales).subscribe({
      next: () => {
        this.guardarCorreoRecordado(credenciales.email);
        void this.router.navigate(['/inicio']);
      },
      error: error => {
        this.errores.set(extraerErrores(error));
        this.enviando.set(false);
      }
    });
  }

  private obtenerCorreoRecordado(): string {
    try {
      return localStorage.getItem(this.llaveCorreoRecordado) ?? '';
    } catch {
      return '';
    }
  }

  private guardarCorreoRecordado(email: string): void {
    try {
      if (this.form.controls.recordarCorreo.value) {
        localStorage.setItem(this.llaveCorreoRecordado, email);
        return;
      }

      localStorage.removeItem(this.llaveCorreoRecordado);
    } catch {
      return;
    }
  }
}
