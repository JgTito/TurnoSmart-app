import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormBuilder, FormControl, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import { MostrarErrores } from '../../compartidos/componentes/mostrar-errores/mostrar-errores';
import { extraerErrores } from '../../compartidos/funciones/extraer-errores';
import { CuentaService } from '../cuenta.service';
import { MiPerfilDTO } from '../cuenta';
import { SeguridadService } from '../seguridad.service';

@Component({
  selector: 'app-cuenta',
  imports: [ReactiveFormsModule, MostrarErrores],
  templateUrl: './cuenta.html',
  styleUrl: './cuenta.css'
})
export class Cuenta implements OnInit {
  private fb = inject(FormBuilder);
  private cuentaService = inject(CuentaService);
  private seguridadService = inject(SeguridadService);
  private router = inject(Router);

  perfil = signal<MiPerfilDTO | null>(null);
  errores = signal<string[]>([]);
  mensaje = signal<string | null>(null);
  cargando = signal(false);
  guardandoPerfil = signal(false);
  cambiandoPassword = signal(false);
  rolesResumen = computed(() => this.perfil()?.roles.join(', ') || 'Sin roles asignados');
  sedesActivas = computed(() => (this.perfil()?.branches ?? []).filter(sede => sede.isActive));
  filasActivas = computed(() => (this.perfil()?.queues ?? []).filter(fila => fila.isActive));
  filasConLlamado = computed(() => this.filasActivas().filter(fila => fila.canCall));
  iniciales = computed(() => this.obtenerIniciales(this.perfil()?.displayName || this.perfil()?.email || 'Usuario'));
  estadoOperativo = computed(() => {
    const perfil = this.perfil();
    if (!perfil?.staffId) {
      return 'Sin ficha operativa vinculada';
    }

    if (perfil.staffIsActive === false) {
      return 'Funcionario inactivo';
    }

    if (this.sedesActivas().length === 0) {
      return 'Sin sedes activas';
    }

    return 'Acceso operativo habilitado';
  });

  perfilForm = this.fb.group({
    displayName: ['', [Validators.required, Validators.maxLength(150)]]
  });

  passwordForm = this.fb.group({
    currentPassword: ['', [Validators.required]],
    newPassword: ['', [Validators.required, Validators.minLength(8)]],
    confirmPassword: ['', [Validators.required]]
  });

  ngOnInit(): void {
    this.cargarPerfil();
  }

  cargarPerfil(): void {
    this.cargando.set(true);
    this.errores.set([]);
    this.mensaje.set(null);

    this.cuentaService.obtenerMiPerfil().subscribe({
      next: perfil => {
        this.aplicarPerfil(perfil);
        this.cargando.set(false);
      },
      error: error => {
        this.errores.set(extraerErrores(error));
        this.cargando.set(false);
      }
    });
  }

  guardarPerfil(): void {
    if (this.perfilForm.invalid || this.guardandoPerfil()) {
      this.perfilForm.markAllAsTouched();
      return;
    }

    this.guardandoPerfil.set(true);
    this.errores.set([]);
    this.mensaje.set(null);

    this.cuentaService.actualizarMiPerfil({
      displayName: this.textoFormulario(this.perfilForm.controls.displayName)
    }).subscribe({
      next: perfil => {
        this.aplicarPerfil(perfil);
        this.seguridadService.sincronizarPerfil(perfil);
        this.mensaje.set('Perfil actualizado.');
        this.guardandoPerfil.set(false);
      },
      error: error => {
        this.errores.set(extraerErrores(error));
        this.guardandoPerfil.set(false);
      }
    });
  }

  cambiarPassword(): void {
    if (this.passwordForm.invalid || this.cambiandoPassword()) {
      this.passwordForm.markAllAsTouched();
      return;
    }

    const newPassword = this.textoFormulario(this.passwordForm.controls.newPassword);
    const confirmPassword = this.textoFormulario(this.passwordForm.controls.confirmPassword);
    if (newPassword !== confirmPassword) {
      this.errores.set(['La confirmacion de contrasena no coincide.']);
      return;
    }

    this.cambiandoPassword.set(true);
    this.errores.set([]);
    this.mensaje.set(null);

    this.cuentaService.cambiarMiPassword({
      currentPassword: this.textoFormulario(this.passwordForm.controls.currentPassword),
      newPassword
    }).subscribe({
      next: () => {
        this.seguridadService.cerrarSesion().subscribe({
          next: () => void this.router.navigate(['/login']),
          error: () => void this.router.navigate(['/login'])
        });
      },
      error: error => {
        this.errores.set(extraerErrores(error));
        this.cambiandoPassword.set(false);
      }
    });
  }

  perfilControl(nombre: string): FormControl {
    return this.perfilForm.get(nombre) as FormControl;
  }

  passwordControl(nombre: string): FormControl {
    return this.passwordForm.get(nombre) as FormControl;
  }

  estadoActivo(activo: boolean | null): string {
    if (activo === null) {
      return 'Sin funcionario';
    }

    return activo ? 'Activo' : 'Inactivo';
  }

  passwordNoCoincide(): boolean {
    const newPassword = this.textoFormulario(this.passwordForm.controls.newPassword);
    const confirmPassword = this.textoFormulario(this.passwordForm.controls.confirmPassword);
    return Boolean(
      confirmPassword &&
      this.passwordForm.controls.confirmPassword.touched &&
      newPassword !== confirmPassword
    );
  }

  private aplicarPerfil(perfil: MiPerfilDTO): void {
    this.perfil.set(perfil);
    this.perfilForm.patchValue({
      displayName: perfil.displayName ?? perfil.email
    });
  }

  private textoFormulario(control: FormControl): string {
    const valor = control.value;
    return typeof valor === 'string' ? valor.trim() : '';
  }

  private obtenerIniciales(nombre: string): string {
    const partes = nombre
      .split(/[\s@._-]+/)
      .map(parte => parte.trim())
      .filter(Boolean);

    return partes
      .slice(0, 2)
      .map(parte => parte[0])
      .join('')
      .toUpperCase() || 'US';
  }
}
