export interface Appointment {
  id: string;
  time: string;
  period: "AM" | "PM";
  dogName: string;
  breed: string;
  size: "Toy" | "Pequeño" | "Mediano" | "Grande" | "Gigante";
  ownerName: string;
  service: string;
  status: string;
  rawTime: string; // e.g. "09:30"
  date?: string; // e.g. "2026-06-20"
  ownerFirstName?: string;
  ownerLastName?: string;
  ownerPhone?: string;
  ownerPhone2?: string;
  ownerPhone2Label?: string;
  ownerEmail?: string;
  ownerCity?: string;
  ownerZipCode?: string;
  ownerInstagram?: string;
  ownerFacebook?: string;
  ownerId?: string;
  petId?: string;
  serviceId?: string;
  serviceCode?: string;
  trabajadorId?: string;
  trabajadorName?: string;
  duracionTotalMin?: number;
  tamano?: string;
  suplementos?: SuplementoLinea[];
}

export interface OdooService {
  id: string;
  codigo: string;
  name: string;
  descripcion: string;
  duracionPorTamano: string;
  precioPorTamano: string;
  bufferMinutos: number;
  activo: boolean;
  trabajadorIds?: string[];
}

export type PrecioTipo = "fijo" | "estimado" | "rango" | "hora";

export interface PrecioTamano {
  tipo: PrecioTipo;
  precio?: number;
  min?: number;
  max?: number;
  minimoMin?: number;
}

export interface ServicioPayload {
  name: string;
  codigo: string;
  descripcion: string;
  duracion_por_tamano: string;
  precio_por_tamano: string;
  buffer_minutos: number;
  archivado: boolean;
}

export interface Trabajador {
  id: string;
  nombre: string;
  horarioLaboral?: string;
  activo: boolean;
  servicioIds?: string[];
}

export type SuplementoCategoria = "operativo" | "cuidado_especial" | "estetico";
export type SuplementoModoTiempo = "ninguno" | "fijo_por_tamano" | "por_tramo";
export type SuplementoModoPrecio = "ninguno" | "fijo" | "por_tamano" | "por_tramo" | "por_tamano_tramo";

export interface Suplemento {
  id: string;
  codigo: string;
  name: string;
  descripcion?: string;
  categoria: SuplementoCategoria;
  modoTiempo: SuplementoModoTiempo;
  duracionPorTamano?: string;
  tramoMin: number;
  tramosPorDefecto: number;
  modoPrecio: SuplementoModoPrecio;
  precioFijo: number;
  precioPorTamano?: string;
  precioPorTramo: number;
  precioTramoPorTamano?: string;
  activo: boolean;
}

export interface SuplementoPayload {
  name: string;
  codigo: string;
  descripcion: string;
  categoria: SuplementoCategoria;
  modo_tiempo: SuplementoModoTiempo;
  duracion_por_tamano: string;
  tramo_min: number;
  tramos_por_defecto: number;
  modo_precio: SuplementoModoPrecio;
  precio_fijo: number;
  precio_por_tamano: string;
  precio_por_tramo: number;
  precio_tramo_por_tamano: string;
  archivado: boolean;
}

export interface SuplementoLinea {
  codigo: string;
  nombre: string;
  minutos: number;
  importe: number;
  tramos?: number;
}

export type HorarioBloque = [string, string];

export interface Configuracion {
  id: string;
  horarioGlobal: string;
}

export interface Bloqueo {
  id: string;
  name: string;
  fechaInicio: string;
  fechaFin: string;
  horaInicio: string;
  horaFin: string;
  trabajadorId?: string;
  trabajadorName?: string;
}

export interface Hueco {
  inicio: string;
  fin: string;
}

export interface TrabajadorDisponibilidad {
  id: string | number;
  nombre: string;
  huecos: Hueco[];
  slotsInicio?: string[];
  ocupadoMin?: number;
}

export interface Disponibilidad {
  duracionTotalMin: number;
  trabajadores: TrabajadorDisponibilidad[];
}

export interface VisitHistory {
  id: string;
  date: string;
  serviceTitle: string;
  duration: string;
  status: string;
  services: string[];
  notes: string;
  employeeName?: string;
  pricePaid?: number;
}

export interface MetaChannelConfig {
  whatsapp?: { phoneNumberId: string; wabaId: string; accessToken: string };
  facebook?: { pageId: string; pageAccessToken: string };
  instagram?: { igBusinessId: string; pageAccessToken: string };
}

export interface ClientProfile {
  id: string;
  name: string;
  breed: string;
  size: string;
  behavior: string;
  birthDate: string;
  avatarUrl: string;
  avgDuration: string;
  status: "ACTIVO" | "INACTIVO";
  lastVisitDate: string;
  lastVisitService: string;
  history: VisitHistory[];
  channels?: MetaChannelConfig;
}

export type ConversationStatus = "open" | "pending" | "resolved" | "snoozed";
export type ConversationPriority = "urgent" | "high" | "medium" | "low";

export interface ChatMessage {
  id: string;
  sender: "client" | "me" | "system";
  text: string;
  time: string;
  createdAt?: number;
  messageType?: number;
  deleted?: boolean;
  failed?: boolean;
  externalError?: string;
  sourceId?: string | null;
  replyToId?: string | number | null;
  pending?: boolean;
  previewUrl?: string;
  previewType?: "image" | "video" | "file";
  isAudio?: boolean;
  audioDuration?: string;
  channel?: "WhatsApp" | "Instagram" | "Facebook" | "Web" | "Gmail" | "whatsapp" | "instagram" | "facebook";
  externalId?: string;
  clientId?: string;
  contentType?: string;
  attachments?: ChatMessageAttachment[];
  stickerUrl?: string;
  imageUrl?: string;
}

export interface ChatMessageAttachment {
  id?: string | number;
  fileType?: string;
  dataUrl?: string;
  thumbUrl?: string;
}

export interface WhatsappTemplateComponent {
  type?: "HEADER" | "BODY" | "FOOTER" | "BUTTONS" | string;
  format?: string;
  text?: string;
  example?: Record<string, unknown>;
  buttons?: WhatsappTemplateButton[];
}

export interface WhatsappTemplateButton {
  type?: string;
  text?: string;
  url?: string;
  phone_number?: string;
  example?: string | string[];
}

export interface WhatsappTemplate {
  id: string;
  name: string;
  category: string;
  language: string;
  status: string;
  namespace?: string | null;
  components: WhatsappTemplateComponent[];
  rejectedReason?: string | null;
}

export interface ChatThread {
  id: string;
  contactName?: string;
  dogName?: string;
  ownerName?: string;
  channel: "WhatsApp" | "Instagram" | "Facebook" | "Web" | "Gmail" | "whatsapp" | "instagram" | "facebook";
  avatarUrl: string;
  lastMessageText: string;
  lastMessageTime: string;
  unread: boolean;
  messages: ChatMessage[];
  resolved: boolean;
  status?: ConversationStatus;
  priority?: ConversationPriority | null;
  canReply?: boolean;
  snoozedUntil?: string | null;
  externalId?: string;
  clientId?: string;
  platformConversationId?: string;
}

export interface ActiveBreak {
  id: string;
  title: string;
  timeRange: string;
  days: string;
  icon: string;
}

export interface AppointmentDraft {
  size: "Toy" | "Mini" | "Midi" | "Maxi" | "Epic";
  sizeLabel: string;
  weight: string;
  duration: string;
  price: string;
}

export type UserRole = "administrador" | "propietario" | "empleado";

export interface UserSession {
  email: string;
  name: string;
  role: UserRole;
  avatar: string;
}

export interface Pet {
  id: string;
  name: string;
  breed: string;
  size: "Toy" | "Pequeño" | "Mediano" | "Grande" | "Gigante";
  behavior: string;
  birthDate: string;
  avatarUrl: string;
  avgDuration: string;
  status: "ACTIVO" | "INACTIVO";
  lastVisitDate: string;
  lastVisitService: string;
  notes?: string;
  history: VisitHistory[];
  archivado?: boolean;
}

export interface Owner {
  id: string;
  name: string;
  firstName?: string;
  lastName?: string;
  contact: string;
  phone: string;
  phone2?: string;
  phone2Label?: string;
  nif?: string;
  street?: string;
  city?: string;
  zipCode?: string;
  instagram?: string;
  facebook?: string;
  since: string;
  avatar: string;
  pets: Pet[];
  channels?: MetaChannelConfig;
  archivado?: boolean;
}

export interface ServicePricing {
  priceDisp: string;
  priceNum: number;
  durationDisp: string;
  durationMin: number;
  isHourly?: boolean;
}

export interface Service {
  id: string;
  title: string;
  desc: string;
  pricing: Record<string, ServicePricing>;
}

export interface Product {
  id: string;
  name: string;
  category: string;
  price: number;
  stock: number;
  description?: string;
}

export type InvoiceState = "draft" | "posted" | "paid" | "cancel";

export interface InvoiceLine {
  name: string;
  quantity: number;
  price_unit: number;
  price_subtotal: number;
}

export interface Invoice {
  id: string;
  name: string;
  partnerId: string;
  partnerName: string;
  invoiceDate: string;
  amountUntaxed: number;
  amountTax: number;
  amountTotal: number;
  state: InvoiceState;
  invoiceLineIds: number[];
}

