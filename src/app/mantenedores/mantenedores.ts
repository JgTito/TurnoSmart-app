export type TipoCampo = 'text' | 'textarea' | 'number' | 'checkbox' | 'select' | 'date' | 'time' | 'password';

export interface OpcionMantenedor {
  valor: string | number | boolean;
  etiqueta: string;
}

export interface CampoMantenedor {
  key: string;
  label: string;
  type: TipoCampo;
  required?: boolean;
  requiredOnCreate?: boolean;
  maxLength?: number;
  minLength?: number;
  min?: number;
  placeholder?: string;
  defaultValue?: unknown;
  optionSource?: string;
  options?: OpcionMantenedor[];
  helper?: string;
}

export interface ProteccionMantenedor {
  systemIdKey: string;
  systemIds: Array<string | number>;
  badge: string;
  title: string;
  message: string;
  lockedFieldsOnSystemEdit: string[];
  disableDeleteForSystem?: boolean;
}

export interface ColumnaMantenedor {
  key: string;
  label: string;
  type?: TipoCampo | 'datetime' | 'status';
  optionSource?: string;
}

export interface FiltroMantenedor {
  key: string;
  label: string;
  type: Exclude<TipoCampo, 'textarea'>;
  optionSource?: string;
  options?: OpcionMantenedor[];
}

export interface MantenedorConfig {
  tipo: string;
  titulo: string;
  descripcion: string;
  endpoint: string;
  idKey: string | string[];
  deleteLabel?: string;
  protection?: ProteccionMantenedor;
  columns: ColumnaMantenedor[];
  fields: CampoMantenedor[];
  filters: FiltroMantenedor[];
}

export const opcionesActivo: OpcionMantenedor[] = [
  { valor: true, etiqueta: 'Activos' },
  { valor: false, etiqueta: 'Inactivos' }
];

export const opcionesSiNo: OpcionMantenedor[] = [
  { valor: true, etiqueta: 'Si' },
  { valor: false, etiqueta: 'No' }
];

export const opcionesDias: OpcionMantenedor[] = [
  { valor: 1, etiqueta: '1 - Lunes' },
  { valor: 2, etiqueta: '2 - Martes' },
  { valor: 3, etiqueta: '3 - Miercoles' },
  { valor: 4, etiqueta: '4 - Jueves' },
  { valor: 5, etiqueta: '5 - Viernes' },
  { valor: 6, etiqueta: '6 - Sabado' },
  { valor: 7, etiqueta: '7 - Domingo' }
];

export const opcionesScopePausa: OpcionMantenedor[] = [
  { valor: 'QUEUE', etiqueta: 'Fila' },
  { valor: 'COUNTER_SESSION', etiqueta: 'Sesion de modulo' },
  { valor: 'BOTH', etiqueta: 'Ambos' }
];

const proteccionPrioridadesTicket: ProteccionMantenedor = {
  systemIdKey: 'priorityId',
  systemIds: [1, 2],
  badge: 'Sistema',
  title: 'Catalogo critico del flujo de tickets',
  message: 'Las prioridades base son usadas por emision, ordenamiento y reportes. En registros de sistema se bloquea el codigo y el estado activo; cambia solo etiquetas o ponderacion si el negocio lo definio formalmente.',
  lockedFieldsOnSystemEdit: ['code', 'isActive'],
  disableDeleteForSystem: true
};

const proteccionEstadosTicket: ProteccionMantenedor = {
  systemIdKey: 'ticketStatusId',
  systemIds: [1, 2, 3, 4, 5, 6, 7],
  badge: 'Sistema',
  title: 'Estados base del workflow',
  message: 'Estos estados son referenciados por stored procedures, dashboard, pantallas y reglas de atencion. En registros de sistema se bloquea el codigo y si es final; solo el nombre visible es editable.',
  lockedFieldsOnSystemEdit: ['code', 'isFinal'],
  disableDeleteForSystem: true
};

const proteccionOrigenesTicket: ProteccionMantenedor = {
  systemIdKey: 'sourceId',
  systemIds: [1, 2, 3, 4],
  badge: 'Sistema',
  title: 'Origenes base de emision',
  message: 'Los origenes base identifican canales internos como totem, recepcion, web y API. En registros de sistema se bloquea el codigo; puedes ajustar el nombre visible si cambia la terminologia del negocio.',
  lockedFieldsOnSystemEdit: ['code'],
  disableDeleteForSystem: true
};

export const mantenedoresConfig: MantenedorConfig[] = [
  {
    tipo: 'sucursales',
    titulo: 'Sucursales',
    descripcion: 'Sedes operativas donde se atienden filas, modulos y dispositivos.',
    endpoint: 'configuration/branches',
    idKey: 'branchId',
    columns: [
      { key: 'code', label: 'Codigo' },
      { key: 'name', label: 'Nombre' },
      { key: 'address', label: 'Direccion' },
      { key: 'timeZoneId', label: 'Zona horaria' },
      { key: 'isActive', label: 'Estado', type: 'status' }
    ],
    fields: [
      { key: 'code', label: 'Codigo', type: 'text', required: true, maxLength: 20 },
      { key: 'name', label: 'Nombre', type: 'text', required: true, maxLength: 120 },
      { key: 'address', label: 'Direccion', type: 'textarea', maxLength: 250 },
      { key: 'timeZoneId', label: 'Zona horaria', type: 'text', maxLength: 80, defaultValue: 'Pacific SA Standard Time' },
      { key: 'isActive', label: 'Activo', type: 'checkbox', defaultValue: true }
    ],
    filters: [
      { key: 'search', label: 'Buscar', type: 'text' },
      { key: 'isActive', label: 'Estado', type: 'select', options: opcionesActivo }
    ]
  },
  {
    tipo: 'categorias-servicio',
    titulo: 'Categorias de servicio',
    descripcion: 'Agrupa servicios para ordenar la oferta del totem y la operacion.',
    endpoint: 'configuration/service-categories',
    idKey: 'serviceCategoryId',
    columns: [
      { key: 'name', label: 'Nombre' },
      { key: 'description', label: 'Descripcion' },
      { key: 'sortOrder', label: 'Orden', type: 'number' },
      { key: 'isActive', label: 'Estado', type: 'status' }
    ],
    fields: [
      { key: 'name', label: 'Nombre', type: 'text', required: true, maxLength: 100 },
      { key: 'description', label: 'Descripcion', type: 'textarea', maxLength: 250 },
      { key: 'sortOrder', label: 'Orden', type: 'number', defaultValue: 0 },
      { key: 'isActive', label: 'Activo', type: 'checkbox', defaultValue: true }
    ],
    filters: [
      { key: 'search', label: 'Buscar', type: 'text' },
      { key: 'isActive', label: 'Estado', type: 'select', options: opcionesActivo }
    ]
  },
  {
    tipo: 'servicios',
    titulo: 'Servicios',
    descripcion: 'Tramites o atenciones que pueden ser asignados a una fila.',
    endpoint: 'configuration/services',
    idKey: 'serviceId',
    columns: [
      { key: 'code', label: 'Codigo' },
      { key: 'name', label: 'Nombre' },
      { key: 'serviceCategoryName', label: 'Categoria' },
      { key: 'estimatedDurationMinutes', label: 'Duracion', type: 'number' },
      { key: 'sortOrder', label: 'Orden', type: 'number' },
      { key: 'isActive', label: 'Estado', type: 'status' }
    ],
    fields: [
      { key: 'serviceCategoryId', label: 'Categoria', type: 'select', optionSource: 'serviceCategories' },
      { key: 'code', label: 'Codigo', type: 'text', required: true, maxLength: 30 },
      { key: 'name', label: 'Nombre', type: 'text', required: true, maxLength: 120 },
      { key: 'description', label: 'Descripcion', type: 'textarea', maxLength: 300 },
      { key: 'estimatedDurationMinutes', label: 'Duracion estimada', type: 'number', min: 1 },
      { key: 'sortOrder', label: 'Orden', type: 'number', defaultValue: 0 },
      { key: 'isActive', label: 'Activo', type: 'checkbox', defaultValue: true }
    ],
    filters: [
      { key: 'search', label: 'Buscar', type: 'text' },
      { key: 'serviceCategoryId', label: 'Categoria', type: 'select', optionSource: 'serviceCategories' },
      { key: 'isActive', label: 'Estado', type: 'select', options: opcionesActivo }
    ]
  },
  {
    tipo: 'filas',
    titulo: 'Filas',
    descripcion: 'Colas de atencion por sede, prefijo de tickets y reglas basicas.',
    endpoint: 'configuration/service-queues',
    idKey: 'queueId',
    columns: [
      { key: 'branchName', label: 'Sucursal' },
      { key: 'code', label: 'Codigo' },
      { key: 'name', label: 'Nombre' },
      { key: 'ticketPrefix', label: 'Prefijo' },
      { key: 'allowPriority', label: 'Prioridad', type: 'checkbox' },
      { key: 'maxWaitingTickets', label: 'Max. espera', type: 'number' },
      { key: 'isActive', label: 'Estado', type: 'status' }
    ],
    fields: [
      { key: 'branchId', label: 'Sucursal', type: 'select', required: true, optionSource: 'branches' },
      { key: 'code', label: 'Codigo', type: 'text', required: true, maxLength: 30 },
      { key: 'name', label: 'Nombre', type: 'text', required: true, maxLength: 120 },
      { key: 'ticketPrefix', label: 'Prefijo ticket', type: 'text', required: true, maxLength: 10 },
      { key: 'description', label: 'Descripcion', type: 'textarea', maxLength: 300 },
      { key: 'allowPriority', label: 'Permite prioridad', type: 'checkbox', defaultValue: true },
      { key: 'maxWaitingTickets', label: 'Maximo tickets en espera', type: 'number', min: 1 },
      { key: 'isActive', label: 'Activo', type: 'checkbox', defaultValue: true }
    ],
    filters: [
      { key: 'branchId', label: 'Sucursal', type: 'select', optionSource: 'branches' },
      { key: 'search', label: 'Buscar', type: 'text' },
      { key: 'allowPriority', label: 'Prioridad', type: 'select', options: opcionesSiNo },
      { key: 'isActive', label: 'Estado', type: 'select', options: opcionesActivo }
    ]
  },
  {
    tipo: 'servicios-por-fila',
    titulo: 'Servicios por fila',
    descripcion: 'Relaciona los servicios disponibles con cada fila de atencion.',
    endpoint: 'configuration/queue-services',
    idKey: 'queueServiceId',
    columns: [
      { key: 'branchId', label: 'Sucursal', type: 'number', optionSource: 'branches' },
      { key: 'queueName', label: 'Fila' },
      { key: 'serviceName', label: 'Servicio' },
      { key: 'sortOrder', label: 'Orden', type: 'number' },
      { key: 'isActive', label: 'Estado', type: 'status' }
    ],
    fields: [
      { key: 'branchId', label: 'Sucursal', type: 'select', required: true, optionSource: 'branches' },
      { key: 'queueId', label: 'Fila', type: 'select', required: true, optionSource: 'serviceQueues' },
      { key: 'serviceId', label: 'Servicio', type: 'select', required: true, optionSource: 'services' },
      { key: 'sortOrder', label: 'Orden', type: 'number', defaultValue: 0 },
      { key: 'isActive', label: 'Activo', type: 'checkbox', defaultValue: true }
    ],
    filters: [
      { key: 'branchId', label: 'Sucursal', type: 'select', optionSource: 'branches' },
      { key: 'queueId', label: 'Fila', type: 'select', optionSource: 'serviceQueues' },
      { key: 'serviceId', label: 'Servicio', type: 'select', optionSource: 'services' },
      { key: 'search', label: 'Buscar', type: 'text' },
      { key: 'isActive', label: 'Estado', type: 'select', options: opcionesActivo }
    ]
  },
  {
    tipo: 'horarios-fila',
    titulo: 'Horarios de fila',
    descripcion: 'Ventanas de atencion por fila y dia de la semana.',
    endpoint: 'configuration/queue-schedules',
    idKey: 'queueScheduleId',
    columns: [
      { key: 'branchName', label: 'Sucursal' },
      { key: 'queueName', label: 'Fila' },
      { key: 'dayOfWeekNumber', label: 'Dia', type: 'number' },
      { key: 'openTime', label: 'Apertura', type: 'time' },
      { key: 'closeTime', label: 'Cierre', type: 'time' },
      { key: 'maxTicketsPerDay', label: 'Max. dia', type: 'number' },
      { key: 'isActive', label: 'Estado', type: 'status' }
    ],
    fields: [
      { key: 'branchId', label: 'Sucursal', type: 'select', required: true, optionSource: 'branches' },
      { key: 'queueId', label: 'Fila', type: 'select', required: true, optionSource: 'serviceQueues' },
      { key: 'dayOfWeekNumber', label: 'Dia de semana', type: 'select', required: true, options: opcionesDias },
      { key: 'openTime', label: 'Hora apertura', type: 'time', required: true },
      { key: 'closeTime', label: 'Hora cierre', type: 'time', required: true },
      { key: 'maxTicketsPerDay', label: 'Maximo tickets por dia', type: 'number', min: 1 },
      { key: 'isActive', label: 'Activo', type: 'checkbox', defaultValue: true }
    ],
    filters: [
      { key: 'branchId', label: 'Sucursal', type: 'select', optionSource: 'branches' },
      { key: 'queueId', label: 'Fila', type: 'select', optionSource: 'serviceQueues' },
      { key: 'dayOfWeekNumber', label: 'Dia', type: 'select', options: opcionesDias },
      { key: 'isActive', label: 'Estado', type: 'select', options: opcionesActivo }
    ]
  },
  {
    tipo: 'feriados',
    titulo: 'Feriados y excepciones',
    descripcion: 'Cierres o jornadas parciales por sede para fechas especiales.',
    endpoint: 'configuration/branch-holidays',
    idKey: 'branchHolidayId',
    deleteLabel: 'Eliminar',
    columns: [
      { key: 'branchName', label: 'Sucursal' },
      { key: 'holidayDate', label: 'Fecha', type: 'date' },
      { key: 'name', label: 'Nombre' },
      { key: 'isClosed', label: 'Cerrado', type: 'checkbox' },
      { key: 'openTime', label: 'Apertura', type: 'time' },
      { key: 'closeTime', label: 'Cierre', type: 'time' }
    ],
    fields: [
      { key: 'branchId', label: 'Sucursal', type: 'select', required: true, optionSource: 'branches' },
      { key: 'holidayDate', label: 'Fecha', type: 'date', required: true },
      { key: 'name', label: 'Nombre', type: 'text', required: true, maxLength: 120 },
      { key: 'isClosed', label: 'Sucursal cerrada', type: 'checkbox', defaultValue: true },
      { key: 'openTime', label: 'Hora apertura parcial', type: 'time' },
      { key: 'closeTime', label: 'Hora cierre parcial', type: 'time' },
      { key: 'notes', label: 'Notas', type: 'textarea', maxLength: 300 }
    ],
    filters: [
      { key: 'branchId', label: 'Sucursal', type: 'select', optionSource: 'branches' },
      { key: 'dateFrom', label: 'Desde', type: 'date' },
      { key: 'dateTo', label: 'Hasta', type: 'date' },
      { key: 'isClosed', label: 'Cerrado', type: 'select', options: opcionesSiNo },
      { key: 'search', label: 'Buscar', type: 'text' }
    ]
  },
  {
    tipo: 'modulos',
    titulo: 'Modulos de atencion',
    descripcion: 'Ventanillas o posiciones fisicas donde atienden funcionarios.',
    endpoint: 'configuration/counters',
    idKey: 'counterId',
    columns: [
      { key: 'branchName', label: 'Sucursal' },
      { key: 'code', label: 'Codigo' },
      { key: 'name', label: 'Nombre' },
      { key: 'locationDescription', label: 'Ubicacion' },
      { key: 'isActive', label: 'Estado', type: 'status' }
    ],
    fields: [
      { key: 'branchId', label: 'Sucursal', type: 'select', required: true, optionSource: 'branches' },
      { key: 'code', label: 'Codigo', type: 'text', required: true, maxLength: 40 },
      { key: 'name', label: 'Nombre', type: 'text', required: true, maxLength: 120 },
      { key: 'locationDescription', label: 'Ubicacion', type: 'textarea', maxLength: 200 },
      { key: 'isActive', label: 'Activo', type: 'checkbox', defaultValue: true }
    ],
    filters: [
      { key: 'branchId', label: 'Sucursal', type: 'select', optionSource: 'branches' },
      { key: 'search', label: 'Buscar', type: 'text' },
      { key: 'isActive', label: 'Estado', type: 'select', options: opcionesActivo }
    ]
  },
  {
    tipo: 'totems',
    titulo: 'Totems',
    descripcion: 'Dispositivos de emision de tickets instalados por sede.',
    endpoint: 'configuration/totem-devices',
    idKey: 'totemId',
    columns: [
      { key: 'branchName', label: 'Sucursal' },
      { key: 'code', label: 'Codigo' },
      { key: 'name', label: 'Nombre' },
      { key: 'locationDescription', label: 'Ubicacion' },
      { key: 'hasDeviceSecret', label: 'Secreto', type: 'checkbox' },
      { key: 'lastHeartbeatAt', label: 'Ultima senal', type: 'datetime' },
      { key: 'isActive', label: 'Estado', type: 'status' }
    ],
    fields: [
      { key: 'branchId', label: 'Sucursal', type: 'select', required: true, optionSource: 'branches' },
      { key: 'code', label: 'Codigo', type: 'text', required: true, maxLength: 40 },
      { key: 'name', label: 'Nombre', type: 'text', required: true, maxLength: 120 },
      { key: 'locationDescription', label: 'Ubicacion', type: 'textarea', maxLength: 200 },
      { key: 'deviceSecret', label: 'Secreto dispositivo', type: 'password', requiredOnCreate: true, minLength: 8, maxLength: 200, helper: 'Obligatorio al crear. En edicion dejalo vacio para mantener el secreto actual.' },
      { key: 'isActive', label: 'Activo', type: 'checkbox', defaultValue: true }
    ],
    filters: [
      { key: 'branchId', label: 'Sucursal', type: 'select', optionSource: 'branches' },
      { key: 'search', label: 'Buscar', type: 'text' },
      { key: 'isActive', label: 'Estado', type: 'select', options: opcionesActivo }
    ]
  },
  {
    tipo: 'pantallas',
    titulo: 'Pantallas publicas',
    descripcion: 'Dispositivos de sala que muestran llamados recientes.',
    endpoint: 'configuration/public-display-devices',
    idKey: 'displayId',
    columns: [
      { key: 'branchName', label: 'Sucursal' },
      { key: 'code', label: 'Codigo' },
      { key: 'name', label: 'Nombre' },
      { key: 'locationDescription', label: 'Ubicacion' },
      { key: 'hasDeviceSecret', label: 'Secreto', type: 'checkbox' },
      { key: 'lastHeartbeatAt', label: 'Ultima senal', type: 'datetime' },
      { key: 'isActive', label: 'Estado', type: 'status' }
    ],
    fields: [
      { key: 'branchId', label: 'Sucursal', type: 'select', required: true, optionSource: 'branches' },
      { key: 'code', label: 'Codigo', type: 'text', required: true, maxLength: 40 },
      { key: 'name', label: 'Nombre', type: 'text', required: true, maxLength: 120 },
      { key: 'locationDescription', label: 'Ubicacion', type: 'textarea', maxLength: 200 },
      { key: 'deviceSecret', label: 'Secreto dispositivo', type: 'password', requiredOnCreate: true, minLength: 8, maxLength: 200, helper: 'Obligatorio al crear. En edicion dejalo vacio para mantener el secreto actual.' },
      { key: 'isActive', label: 'Activo', type: 'checkbox', defaultValue: true }
    ],
    filters: [
      { key: 'branchId', label: 'Sucursal', type: 'select', optionSource: 'branches' },
      { key: 'search', label: 'Buscar', type: 'text' },
      { key: 'isActive', label: 'Estado', type: 'select', options: opcionesActivo }
    ]
  },
  {
    tipo: 'motivos-pausa',
    titulo: 'Motivos de pausa',
    descripcion: 'Catalogo de razones para pausar filas o sesiones de modulo.',
    endpoint: 'configuration/pause-reasons',
    idKey: 'pauseReasonId',
    columns: [
      { key: 'code', label: 'Codigo' },
      { key: 'name', label: 'Nombre' },
      { key: 'scope', label: 'Ambito' },
      { key: 'isActive', label: 'Estado', type: 'status' }
    ],
    fields: [
      { key: 'code', label: 'Codigo', type: 'text', required: true, maxLength: 30 },
      { key: 'name', label: 'Nombre', type: 'text', required: true, maxLength: 120 },
      { key: 'scope', label: 'Ambito', type: 'select', required: true, options: opcionesScopePausa, defaultValue: 'BOTH' },
      { key: 'isActive', label: 'Activo', type: 'checkbox', defaultValue: true }
    ],
    filters: [
      { key: 'search', label: 'Buscar', type: 'text' },
      { key: 'scope', label: 'Ambito', type: 'select', options: opcionesScopePausa },
      { key: 'isActive', label: 'Estado', type: 'select', options: opcionesActivo }
    ]
  },
  {
    tipo: 'prioridades-ticket',
    titulo: 'Prioridades de ticket',
    descripcion: 'Catalogo de prioridades y ponderacion usada al ordenar la atencion.',
    endpoint: 'catalogs/ticket-priorities',
    idKey: 'priorityId',
    protection: proteccionPrioridadesTicket,
    columns: [
      { key: 'code', label: 'Codigo' },
      { key: 'name', label: 'Nombre' },
      { key: 'weight', label: 'Peso', type: 'number' },
      { key: 'isActive', label: 'Estado', type: 'status' }
    ],
    fields: [
      { key: 'code', label: 'Codigo', type: 'text', required: true, maxLength: 30 },
      { key: 'name', label: 'Nombre', type: 'text', required: true, maxLength: 100 },
      { key: 'weight', label: 'Peso', type: 'number', defaultValue: 0 },
      { key: 'isActive', label: 'Activo', type: 'checkbox', defaultValue: true }
    ],
    filters: [
      { key: 'search', label: 'Buscar', type: 'text' },
      { key: 'isActive', label: 'Estado', type: 'select', options: opcionesActivo }
    ]
  },
  {
    tipo: 'estados-ticket',
    titulo: 'Estados de ticket',
    descripcion: 'Catalogo de estados usados por el flujo operacional de tickets.',
    endpoint: 'catalogs/ticket-statuses',
    idKey: 'ticketStatusId',
    deleteLabel: 'Eliminar',
    protection: proteccionEstadosTicket,
    columns: [
      { key: 'code', label: 'Codigo' },
      { key: 'name', label: 'Nombre' },
      { key: 'isFinal', label: 'Final', type: 'checkbox' }
    ],
    fields: [
      { key: 'code', label: 'Codigo', type: 'text', required: true, maxLength: 30 },
      { key: 'name', label: 'Nombre', type: 'text', required: true, maxLength: 100 },
      { key: 'isFinal', label: 'Estado final', type: 'checkbox', defaultValue: false }
    ],
    filters: [
      { key: 'search', label: 'Buscar', type: 'text' },
      { key: 'isFinal', label: 'Final', type: 'select', options: opcionesSiNo }
    ]
  },
  {
    tipo: 'origenes-ticket',
    titulo: 'Origenes de ticket',
    descripcion: 'Catalogo de canales desde donde se emiten o registran tickets.',
    endpoint: 'catalogs/ticket-sources',
    idKey: 'sourceId',
    deleteLabel: 'Eliminar',
    protection: proteccionOrigenesTicket,
    columns: [
      { key: 'code', label: 'Codigo' },
      { key: 'name', label: 'Nombre' }
    ],
    fields: [
      { key: 'code', label: 'Codigo', type: 'text', required: true, maxLength: 30 },
      { key: 'name', label: 'Nombre', type: 'text', required: true, maxLength: 100 }
    ],
    filters: [
      { key: 'search', label: 'Buscar', type: 'text' }
    ]
  },
  {
    tipo: 'funcionarios',
    titulo: 'Funcionarios',
    descripcion: 'Personas habilitadas para operar filas y modulos de atencion.',
    endpoint: 'administration/staff',
    idKey: 'staffId',
    columns: [
      { key: 'code', label: 'Codigo' },
      { key: 'displayName', label: 'Nombre' },
      { key: 'email', label: 'Correo' },
      { key: 'isActive', label: 'Estado', type: 'status' },
      { key: 'createdAt', label: 'Creado', type: 'datetime' }
    ],
    fields: [
      { key: 'identityUserId', label: 'Usuario del sistema', type: 'select', optionSource: 'identityUsers', helper: 'Opcional. Vincula el funcionario con una cuenta existente para operar en ventanilla.' },
      { key: 'code', label: 'Codigo', type: 'text', maxLength: 30 },
      { key: 'displayName', label: 'Nombre', type: 'text', required: true, maxLength: 150 },
      { key: 'email', label: 'Correo', type: 'text', maxLength: 200 },
      { key: 'isActive', label: 'Activo', type: 'checkbox', defaultValue: true }
    ],
    filters: [
      { key: 'branchId', label: 'Sucursal', type: 'select', optionSource: 'branches' },
      { key: 'search', label: 'Buscar', type: 'text' },
      { key: 'isActive', label: 'Estado', type: 'select', options: opcionesActivo }
    ]
  },
  {
    tipo: 'funcionarios-sucursal',
    titulo: 'Funcionarios por sucursal',
    descripcion: 'Asigna funcionarios a las sedes donde pueden trabajar.',
    endpoint: 'administration/staff-branches',
    idKey: ['staffId', 'branchId'],
    columns: [
      { key: 'staffDisplayName', label: 'Funcionario' },
      { key: 'branchName', label: 'Sucursal' },
      { key: 'isDefault', label: 'Principal', type: 'checkbox' },
      { key: 'isActive', label: 'Estado', type: 'status' }
    ],
    fields: [
      { key: 'staffId', label: 'Funcionario', type: 'select', required: true, optionSource: 'staff' },
      { key: 'branchId', label: 'Sucursal', type: 'select', required: true, optionSource: 'branches' },
      { key: 'isDefault', label: 'Sucursal principal', type: 'checkbox', defaultValue: false },
      { key: 'isActive', label: 'Activo', type: 'checkbox', defaultValue: true }
    ],
    filters: [
      { key: 'staffId', label: 'Funcionario', type: 'select', optionSource: 'staff' },
      { key: 'branchId', label: 'Sucursal', type: 'select', optionSource: 'branches' },
      { key: 'search', label: 'Buscar', type: 'text' },
      { key: 'isDefault', label: 'Principal', type: 'select', options: opcionesSiNo },
      { key: 'isActive', label: 'Estado', type: 'select', options: opcionesActivo }
    ]
  },
  {
    tipo: 'funcionarios-fila',
    titulo: 'Funcionarios por fila',
    descripcion: 'Define que filas puede atender cada funcionario por sede.',
    endpoint: 'administration/staff-queues',
    idKey: ['staffId', 'branchId', 'queueId'],
    columns: [
      { key: 'staffDisplayName', label: 'Funcionario' },
      { key: 'branchName', label: 'Sucursal' },
      { key: 'queueName', label: 'Fila' },
      { key: 'canCall', label: 'Puede llamar', type: 'checkbox' },
      { key: 'isActive', label: 'Estado', type: 'status' }
    ],
    fields: [
      { key: 'staffId', label: 'Funcionario', type: 'select', required: true, optionSource: 'staff' },
      { key: 'branchId', label: 'Sucursal', type: 'select', required: true, optionSource: 'branches' },
      { key: 'queueId', label: 'Fila', type: 'select', required: true, optionSource: 'serviceQueues' },
      { key: 'canCall', label: 'Puede llamar tickets', type: 'checkbox', defaultValue: true },
      { key: 'isActive', label: 'Activo', type: 'checkbox', defaultValue: true }
    ],
    filters: [
      { key: 'staffId', label: 'Funcionario', type: 'select', optionSource: 'staff' },
      { key: 'branchId', label: 'Sucursal', type: 'select', optionSource: 'branches' },
      { key: 'queueId', label: 'Fila', type: 'select', optionSource: 'serviceQueues' },
      { key: 'search', label: 'Buscar', type: 'text' },
      { key: 'canCall', label: 'Puede llamar', type: 'select', options: opcionesSiNo },
      { key: 'isActive', label: 'Estado', type: 'select', options: opcionesActivo }
    ]
  },
  {
    tipo: 'filas-por-modulo',
    titulo: 'Filas por modulo',
    descripcion: 'Asigna filas de atencion a cada modulo fisico.',
    endpoint: 'administration/counter-queues',
    idKey: ['branchId', 'counterId', 'queueId'],
    columns: [
      { key: 'branchName', label: 'Sucursal' },
      { key: 'counterName', label: 'Modulo' },
      { key: 'queueName', label: 'Fila' },
      { key: 'priorityOrder', label: 'Prioridad', type: 'number' },
      { key: 'isActive', label: 'Estado', type: 'status' }
    ],
    fields: [
      { key: 'branchId', label: 'Sucursal', type: 'select', required: true, optionSource: 'branches' },
      { key: 'counterId', label: 'Modulo', type: 'select', required: true, optionSource: 'counters' },
      { key: 'queueId', label: 'Fila', type: 'select', required: true, optionSource: 'serviceQueues' },
      { key: 'priorityOrder', label: 'Orden prioridad', type: 'number', defaultValue: 0 },
      { key: 'isActive', label: 'Activo', type: 'checkbox', defaultValue: true }
    ],
    filters: [
      { key: 'branchId', label: 'Sucursal', type: 'select', optionSource: 'branches' },
      { key: 'counterId', label: 'Modulo', type: 'select', optionSource: 'counters' },
      { key: 'queueId', label: 'Fila', type: 'select', optionSource: 'serviceQueues' },
      { key: 'search', label: 'Buscar', type: 'text' },
      { key: 'isActive', label: 'Estado', type: 'select', options: opcionesActivo }
    ]
  },
  {
    tipo: 'filas-por-pantalla',
    titulo: 'Filas por pantalla',
    descripcion: 'Define que filas se muestran en cada pantalla publica.',
    endpoint: 'administration/display-queues',
    idKey: ['branchId', 'displayId', 'queueId'],
    deleteLabel: 'Eliminar',
    columns: [
      { key: 'branchName', label: 'Sucursal' },
      { key: 'displayName', label: 'Pantalla' },
      { key: 'queueName', label: 'Fila' }
    ],
    fields: [
      { key: 'branchId', label: 'Sucursal', type: 'select', required: true, optionSource: 'branches' },
      { key: 'displayId', label: 'Pantalla', type: 'select', required: true, optionSource: 'publicDisplayDevices' },
      { key: 'queueId', label: 'Fila', type: 'select', required: true, optionSource: 'serviceQueues' }
    ],
    filters: [
      { key: 'branchId', label: 'Sucursal', type: 'select', optionSource: 'branches' },
      { key: 'displayId', label: 'Pantalla', type: 'select', optionSource: 'publicDisplayDevices' },
      { key: 'queueId', label: 'Fila', type: 'select', optionSource: 'serviceQueues' },
      { key: 'search', label: 'Buscar', type: 'text' }
    ]
  },
  {
    tipo: 'servicios-por-totem',
    titulo: 'Servicios por totem',
    descripcion: 'Controla que servicios son visibles en cada totem por fila.',
    endpoint: 'administration/totem-queue-services',
    idKey: ['branchId', 'totemId', 'queueId', 'serviceId'],
    deleteLabel: 'Ocultar',
    columns: [
      { key: 'branchName', label: 'Sucursal' },
      { key: 'totemName', label: 'Totem' },
      { key: 'queueName', label: 'Fila' },
      { key: 'serviceName', label: 'Servicio' },
      { key: 'sortOrder', label: 'Orden', type: 'number' },
      { key: 'isVisible', label: 'Visible', type: 'checkbox' }
    ],
    fields: [
      { key: 'branchId', label: 'Sucursal', type: 'select', required: true, optionSource: 'branches' },
      { key: 'totemId', label: 'Totem', type: 'select', required: true, optionSource: 'totemDevices' },
      { key: 'queueId', label: 'Fila', type: 'select', required: true, optionSource: 'serviceQueues' },
      { key: 'serviceId', label: 'Servicio de fila', type: 'select', required: true, optionSource: 'queueServices', helper: 'Solo muestra servicios ya asociados a la fila seleccionada.' },
      { key: 'sortOrder', label: 'Orden', type: 'number', defaultValue: 0 },
      { key: 'isVisible', label: 'Visible', type: 'checkbox', defaultValue: true }
    ],
    filters: [
      { key: 'branchId', label: 'Sucursal', type: 'select', optionSource: 'branches' },
      { key: 'totemId', label: 'Totem', type: 'select', optionSource: 'totemDevices' },
      { key: 'queueId', label: 'Fila', type: 'select', optionSource: 'serviceQueues' },
      { key: 'serviceId', label: 'Servicio de fila', type: 'select', optionSource: 'queueServices' },
      { key: 'search', label: 'Buscar', type: 'text' },
      { key: 'isVisible', label: 'Visible', type: 'select', options: opcionesSiNo }
    ]
  }
];

export const mantenedoresPorTipo = new Map(mantenedoresConfig.map(item => [item.tipo, item]));
