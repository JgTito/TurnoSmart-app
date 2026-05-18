import { CommonModule } from '@angular/common';
import {
  Component,
  ElementRef,
  EventEmitter,
  forwardRef,
  HostListener,
  Input,
  OnDestroy,
  Output,
  ViewChild,
  computed,
  signal
} from '@angular/core';
import { ControlValueAccessor, NG_VALUE_ACCESSOR } from '@angular/forms';

export interface SelectBuscadorOption {
  value: string | number | boolean;
  label: string;
  code?: string | null;
  branchId?: number;
  isActive?: boolean;
}

@Component({
  selector: 'app-select-buscador',
  imports: [CommonModule],
  templateUrl: './select-buscador.html',
  styleUrl: './select-buscador.css',
  providers: [
    {
      provide: NG_VALUE_ACCESSOR,
      useExisting: forwardRef(() => SelectBuscador),
      multi: true
    }
  ]
})
export class SelectBuscador implements ControlValueAccessor, OnDestroy {
  private elementRef: ElementRef<HTMLElement>;
  private opciones = signal<SelectBuscadorOption[]>([]);
  private deshabilitadoPorFormulario = signal(false);
  private deshabilitadoPorVista = signal(false);

  @ViewChild('searchInput') searchInput?: ElementRef<HTMLInputElement>;

  @Input() set options(value: SelectBuscadorOption[] | null | undefined) {
    this.opciones.set(value ?? []);
  }

  @Input() placeholder = 'Selecciona una opcion';
  @Input() searchPlaceholder = 'Buscar...';
  @Input() emptyText = 'Sin opciones';
  @Input() loading = false;
  @Input() remoteSearch = false;
  @Input() searchMode = false;
  @Input() allowClear = true;

  @Input() set disabled(value: boolean | string | null | undefined) {
    this.deshabilitadoPorVista.set(value === true || value === 'true' || value === '');
  }

  @Output() searchChange = new EventEmitter<string>();
  @Output() opened = new EventEmitter<void>();

  valor = signal('');
  abierto = signal(false);
  termino = signal('');
  deshabilitado = computed(() => this.deshabilitadoPorFormulario() || this.deshabilitadoPorVista());
  opcionSeleccionada = computed(() =>
    this.opciones().find(opcion => this.sonIguales(opcion.value, this.valor()))
  );
  etiquetaSeleccionada = computed(() => this.opcionSeleccionada()?.label ?? this.placeholder);
  opcionesVisibles = computed(() => {
    if (this.remoteSearch) {
      return this.opciones();
    }

    const termino = this.normalizar(this.termino());
    if (!termino) {
      return this.opciones();
    }

    return this.opciones().filter(opcion =>
      this.normalizar(opcion.label).includes(termino) ||
      this.normalizar(opcion.code ?? '').includes(termino));
  });

  private onChange: (value: string) => void = () => undefined;
  private onTouched: () => void = () => undefined;
  private searchTimer?: ReturnType<typeof setTimeout>;

  constructor(elementRef: ElementRef<HTMLElement>) {
    this.elementRef = elementRef;
  }

  writeValue(value: unknown): void {
    this.valor.set(value === null || value === undefined ? '' : String(value));
  }

  registerOnChange(fn: (value: string) => void): void {
    this.onChange = fn;
  }

  registerOnTouched(fn: () => void): void {
    this.onTouched = fn;
  }

  setDisabledState(isDisabled: boolean): void {
    this.deshabilitadoPorFormulario.set(isDisabled);
    if (isDisabled) {
      this.abierto.set(false);
    }
  }

  ngOnDestroy(): void {
    this.limpiarTimerBusqueda();
  }

  alternar(): void {
    if (this.deshabilitado()) {
      return;
    }

    this.abierto() ? this.cerrar() : this.abrir();
  }

  abrir(): void {
    if (this.deshabilitado()) {
      return;
    }

    this.termino.set('');
    this.abierto.set(true);
    this.opened.emit();
    this.searchChange.emit('');
    setTimeout(() => this.searchInput?.nativeElement.focus());
  }

  cerrar(): void {
    this.abierto.set(false);
    this.termino.set('');
    this.onTouched();
  }

  limpiar(event: MouseEvent): void {
    event.stopPropagation();
    if (this.deshabilitado()) {
      return;
    }

    this.valor.set('');
    this.onChange('');
    this.onTouched();
    this.searchChange.emit('');
  }

  buscar(event: Event): void {
    const value = (event.target as HTMLInputElement).value;
    this.termino.set(value);
    this.limpiarTimerBusqueda();
    this.searchTimer = setTimeout(() => this.searchChange.emit(value), 220);
  }

  seleccionar(opcion: SelectBuscadorOption): void {
    const value = String(opcion.value);
    this.valor.set(value);
    this.onChange(value);
    this.onTouched();
    this.cerrar();
  }

  estaSeleccionada(opcion: SelectBuscadorOption): boolean {
    return this.sonIguales(opcion.value, this.valor());
  }

  manejarTeclaControl(event: KeyboardEvent): void {
    if (event.key === 'Enter' || event.key === ' ' || event.key === 'ArrowDown') {
      event.preventDefault();
      this.abrir();
      return;
    }

    if (event.key === 'Escape') {
      this.cerrar();
    }
  }

  manejarTeclaBusqueda(event: KeyboardEvent): void {
    if (event.key === 'Escape') {
      event.preventDefault();
      this.cerrar();
    }
  }

  @HostListener('document:click', ['$event'])
  cerrarAlClickExterior(event: MouseEvent): void {
    if (!this.abierto()) {
      return;
    }

    const target = event.target as Node | null;
    if (target && this.elementRef.nativeElement.contains(target)) {
      return;
    }

    this.cerrar();
  }

  private sonIguales(left: unknown, right: unknown): boolean {
    return String(left) === String(right);
  }

  private normalizar(value: string): string {
    return value
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .trim()
      .toLowerCase();
  }

  private limpiarTimerBusqueda(): void {
    if (!this.searchTimer) {
      return;
    }

    clearTimeout(this.searchTimer);
    this.searchTimer = undefined;
  }
}
