import { Owner, Pet, Appointment, VisitHistory, OdooService, ServicioPayload, Disponibilidad, Trabajador, Configuracion, Bloqueo, HorarioBloque, Service, ServicePricing, PrecioTamano, Suplemento, SuplementoPayload, SuplementoLinea, Invoice } from "../types";

const BASE = import.meta.env.VITE_N8N_BASE_URL || "https://n8n-n8n-test.hmrhwx.easypanel.host/webhook";
const APP_SECRET = import.meta.env.VITE_APP_SECRET || "HW9EASIns89jsd63nkjasA67";
const PUBLIC_BOOKING_BASE = import.meta.env.VITE_PUBLIC_BOOKING_BASE_URL || BASE;
const PUBLIC_BOOKING_SECRET = import.meta.env.VITE_PUBLIC_BOOKING_SECRET || "LpCn8PuB1cB0ok1ng2026X9";

function headers() {
  return {
    "Content-Type": "application/json",
    "X-App-Secret": APP_SECRET,
  };
}

function unwrap(item: any): any {
  if (!item || typeof item !== "object") return item;
  if (item.json && typeof item.json === "object") return item.json;
  return item;
}

export function imageFieldToUrl(b64?: string | false): string {
  if (!b64 || typeof b64 !== "string" || !b64.length) return "";
  if (b64.startsWith("data:")) return b64;
  const prefix = b64.startsWith("/9j/") ? "data:image/jpeg;base64," : "data:image/png;base64,";
  return prefix + b64;
}

export function dataUrlToBase64(url?: string): string {
  if (!url || typeof url !== "string" || !url.startsWith("data:")) return "";
  const comma = url.indexOf(",");
  return comma > -1 ? url.slice(comma + 1) : "";
}

async function get<T>(path: string): Promise<T> {
  const res = await fetch(`${BASE}${path}`, { method: "GET", headers: headers() });
  if (!res.ok) throw new Error(`GET ${path} failed: ${res.status}`);
  const text = await res.text();
  if (!text || !text.trim()) return [] as T;
  try {
    const data = JSON.parse(text);
    if (Array.isArray(data)) return data.map(unwrap) as T;
    if (data && Array.isArray(data.data)) return data.data.map(unwrap) as T;
    if (data && typeof data === "object" && data.id) return [unwrap(data)] as T;
    return data as T;
  } catch {
    return [] as T;
  }
}

async function post<T>(path: string, body: any): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    method: "POST",
    headers: headers(),
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`POST ${path} failed: ${res.status}`);
  const text = await res.text();
  if (!text || !text.trim()) return {} as T;
  try { return JSON.parse(text) as T; } catch { return {} as T; }
}

// ========== CONTACTS ==========

export interface RawPartner {
  id: number;
  name: string;
  email?: string | false;
  phone?: string | false;
  mobile?: string | false;
  parent_id?: number | false | [number, string];
  is_company?: boolean;
  vat?: string | false;
  street?: string | false;
  city?: string | false;
  zip?: string | false;
  function?: string | false;
  comment?: string | false;
  image_1920?: string | false;
  pets?: RawPartner[];
  archivado?: boolean;
}

export async function getContacts(): Promise<RawPartner[]> {
  return get<RawPartner[]>("/get-contacts");
}

export async function createContact(data: {
  name: string;
  email?: string;
  phone?: string;
  mobile?: string;
  vat?: string;
  street?: string;
  city?: string;
  zip?: string;
  image?: string;
}): Promise<any> {
  return post<any>("/create-contact", data);
}

export async function deleteContact(id: number | string): Promise<any> {
  return post<any>("/delete-contact", { id: String(id) });
}

export async function updateContact(id: number | string, data: {
  name?: string;
  email?: string;
  phone?: string;
  mobile?: string;
  vat?: string;
  street?: string;
  city?: string;
  zip?: string;
  image?: string;
}): Promise<any> {
  return post<any>("/update-contact", { id: String(id), ...data });
}

export async function createPet(data: {
  name: string;
  parent_id: number;
  breed: string;
  size?: string;
  behavior?: string;
  birthDate?: string;
  notes?: string;
  image?: string;
}): Promise<any> {
  return post<any>("/create-pet", {
    name: data.name,
    parent_id: data.parent_id,
    breed: data.breed,
    comment: JSON.stringify({
      size: data.size || "",
      behavior: data.behavior || "",
      birthDate: data.birthDate || "",
      notes: data.notes || "",
    }),
    image: data.image || "",
  });
}

export async function updatePet(id: number | string, data: {
  name: string;
  breed: string;
  size?: string;
  behavior?: string;
  birthDate?: string;
  notes?: string;
  image?: string;
}): Promise<any> {
  return post<any>("/update-pet", {
    id: String(id),
    name: data.name,
    breed: data.breed,
    comment: JSON.stringify({
      size: data.size || "",
      behavior: data.behavior || "",
      birthDate: data.birthDate || "",
      notes: data.notes || "",
    }),
    image: data.image || "",
  });
}

export async function deletePet(id: number | string): Promise<any> {
  return post<any>("/delete-pet", { id: String(id) });
}

// ========== TRABAJADORES ==========

export async function getTrabajadores(): Promise<Trabajador[]> {
  const list = await get<any[]>("/get-trabajadores");
  return list.map((w) => ({
    id: String(w.id),
    nombre: w.nombre || "",
    horarioLaboral: w.horarioLaboral,
    activo: w.activo !== false,
    servicioIds: (w.servicioIds || []).map((x: any) => String(x)),
  }));
}

export async function createTrabajador(data: {
  name: string;
  horario_laboral?: string;
  servicio_ids?: number[];
}): Promise<any> {
  const body: Record<string, any> = { name: data.name, active: true };
  if (data.horario_laboral) body.horario_laboral = data.horario_laboral;
  body.servicio_ids = [[6, 0, data.servicio_ids || []]];
  return post<any>("/create-trabajador", body);
}

export async function deleteTrabajador(id: number | string): Promise<any> {
  return post<any>("/delete-trabajador", { id: String(id) });
}

export async function updateTrabajador(id: number | string, data: {
  name?: string;
  horario_laboral?: string;
  active?: boolean;
  servicio_ids?: number[];
}): Promise<any> {
  const body: Record<string, any> = { id: String(id) };
  if (data.name !== undefined) body.name = data.name;
  if (data.horario_laboral !== undefined) body.horario_laboral = data.horario_laboral;
  if (data.active !== undefined) body.active = data.active;
  if (data.servicio_ids !== undefined) body.servicio_ids = [[6, 0, data.servicio_ids]];
  return post<any>("/update-trabajador", body);
}

// ========== CONFIGURACION ==========

export async function getConfiguracion(): Promise<Configuracion | null> {
  const list = await get<any[]>("/get-configuracion");
  if (!list || !list.length) return null;
  return { id: String(list[0].id), horarioGlobal: list[0].horarioGlobal || "" };
}

export async function updateConfiguracion(id: number | string, horarioGlobal: string): Promise<any> {
  return post<any>("/update-configuracion", { id: String(id), horario_global: horarioGlobal });
}

// ========== BLOQUEOS ==========

export async function getBloqueos(): Promise<Bloqueo[]> {
  const list = await get<any[]>("/get-bloqueos");
  return list.map((b) => ({
    id: String(b.id),
    name: b.name || "",
    fechaInicio: b.fechaInicio || "",
    fechaFin: b.fechaFin || "",
    horaInicio: b.horaInicio || "",
    horaFin: b.horaFin || "",
    trabajadorId: b.trabajadorId ? String(b.trabajadorId) : undefined,
    trabajadorName: b.trabajadorName || undefined,
  }));
}

export async function createBloqueo(data: {
  name: string;
  fecha_inicio: string;
  fecha_fin: string;
  hora_inicio: string;
  hora_fin: string;
  trabajador_id?: number | false;
}): Promise<any> {
  return post<any>("/create-bloqueo", data);
}

export async function updateBloqueo(id: number | string, data: {
  name: string;
  fecha_inicio: string;
  fecha_fin: string;
  hora_inicio: string;
  hora_fin: string;
  trabajador_id?: number | false;
}): Promise<any> {
  return post<any>("/update-bloqueo", { id: String(id), ...data });
}

export async function deleteBloqueo(id: number | string): Promise<any> {
  return post<any>("/delete-bloqueo", { id: String(id) });
}

// ========== HORARIO HELPERS ==========

export function parseHorario(text?: string): Record<string, HorarioBloque[]> {
  if (!text) return {};
  try {
    const parsed = JSON.parse(String(text).replace(/<[^>]*>/g, ""));
    const out: Record<string, HorarioBloque[]> = {};
    if (!parsed || typeof parsed !== "object") return out;
    for (const [k, v] of Object.entries(parsed)) {
      if (Array.isArray(v)) {
        const isFlat = typeof v[0] === "string";
        const blocks: HorarioBloque[] = isFlat ? [[v[0] as string, v[1] as string]] : (v as HorarioBloque[]);
        out[k] = blocks.filter((b) => Array.isArray(b) && b.length >= 2);
      }
    }
    return out;
  } catch {
    return {};
  }
}

export function serializeHorario(h: Record<string, HorarioBloque[]>): string {
  return JSON.stringify(h);
}

// ========== SERVICES ==========

const TAMANOS = ["Toy", "Pequeño", "Mediano", "Grande", "Gigante"];

export function parsePrecios(text?: string): Record<string, PrecioTamano> {
  if (!text) return {};
  try {
    const p = JSON.parse(String(text).replace(/<[^>]*>/g, ""));
    if (p && typeof p === "object") return p as Record<string, PrecioTamano>;
  } catch {
    /* ignore */
  }
  return {};
}

export function parseDuraciones(text?: string): Record<string, number> {
  if (!text) return {};
  try {
    const p = JSON.parse(String(text || "").replace(/<[^>]*>/g, ""));
    if (p && typeof p === "object") return p as Record<string, number>;
  } catch {
    /* ignore */
  }
  return {};
}

export function formatPrecio(p: PrecioTamano | undefined, duracionMin?: number): string {
  if (!p) return "—";
  if (p.tipo === "rango") return `${p.min ?? 0}€ – ${p.max ?? 0}€`;
  if (p.tipo === "hora") return `${p.precio ?? 0}€ / h (mín. ${duracionMin ?? p.minimoMin ?? 120}')`;
  if (p.tipo === "estimado") return `aprox. ${p.precio ?? 0}€`;
  return `${p.precio ?? 0},00 €`;
}

export function odooServiceToService(s: OdooService): Service {
  const dur = parseDuraciones(s.duracionPorTamano);
  const precios = parsePrecios(s.precioPorTamano);
  const pricing: Record<string, ServicePricing> = {};
  for (const sz of TAMANOS) {
    const durationMin = Number(dur[sz]) || 0;
    const p = precios[sz] || precios["Toy"];
    const isHourly = p?.tipo === "hora";
    const priceNum = p?.tipo === "rango" ? (p.min ?? 0) as number : (p?.precio ?? 0);
    pricing[sz] = {
      priceDisp: formatPrecio(p, durationMin),
      priceNum,
      durationDisp: `${durationMin} min`,
      durationMin,
      isHourly,
    };
  }
  return {
    id: s.codigo || s.id,
    title: s.name,
    desc: s.descripcion,
    pricing,
  };
}

export async function getServices(): Promise<OdooService[]> {
  const list = await get<any[]>("/get-services");
  return list.map((s) => ({
    id: String(s.id),
    codigo: s.codigo || "",
    name: s.name || "",
    descripcion: s.descripcion || "",
    duracionPorTamano: s.duracionPorTamano || "",
    precioPorTamano: s.precioPorTamano || "",
    bufferMinutos: Number(s.bufferMinutos) || 0,
    activo: s.activo !== false,
    trabajadorIds: (s.trabajadorIds || []).map((x: any) => String(x)),
  }));
}

export async function createServicio(data: ServicioPayload): Promise<any> {
  return post<any>("/create-servicio", data);
}

export async function updateServicio(id: number | string, data: ServicioPayload): Promise<any> {
  return post<any>("/update-servicio", { id: String(id), ...data });
}

// ========== SUPLEMENTOS (CARGOS EXTRA) ==========

export async function getSuplementos(): Promise<Suplemento[]> {
  const list = await get<any[]>("/get-suplementos");
  return list.map((s) => ({
    id: String(s.id),
    codigo: s.codigo || "",
    name: s.name || "",
    descripcion: s.descripcion || "",
    categoria: s.categoria || "operativo",
    modoTiempo: s.modoTiempo || "ninguno",
    duracionPorTamano: s.duracionPorTamano || "",
    tramoMin: Number(s.tramoMin) || 0,
    tramosPorDefecto: Number(s.tramosPorDefecto) || 1,
    modoPrecio: s.modoPrecio || "fijo",
    precioFijo: Number(s.precioFijo) || 0,
    precioPorTamano: s.precioPorTamano || "",
    precioPorTramo: Number(s.precioPorTramo) || 0,
    precioTramoPorTamano: s.precioTramoPorTamano || "",
    activo: s.activo !== false,
  }));
}

export async function createSuplemento(data: SuplementoPayload): Promise<any> {
  return post<any>("/create-suplemento", data);
}

export async function updateSuplemento(id: number | string, data: SuplementoPayload): Promise<any> {
  return post<any>("/update-suplemento", { id: String(id), ...data });
}

export async function deleteSuplemento(id: number | string): Promise<any> {
  return post<any>("/delete-suplemento", { id: String(id) });
}

export interface SuplementoSeleccionInput {
  suplementoId: string;
  tramos: number;
}

export function calcularSuplementos(
  suplementos: Suplemento[],
  seleccion: SuplementoSeleccionInput[],
  tamano: string
): { minutosTotal: number; importeTotal: number; lineas: SuplementoLinea[] } {
  let minutosTotal = 0;
  let importeTotal = 0;
  const lineas: SuplementoLinea[] = [];
  for (const sel of seleccion) {
    const s = suplementos.find((x) => String(x.id) === String(sel.suplementoId) && x.activo !== false);
    if (!s) continue;
    const tramos = Math.max(0, Number(sel.tramos) || 0);
    let minutos = 0;
    let importe = 0;
    if (s.modoTiempo === "fijo_por_tamano") {
      const dur = parseDuraciones(s.duracionPorTamano);
      minutos = Number(dur[tamano] || 0);
    } else if (s.modoTiempo === "por_tramo") {
      minutos = tramos * (Number(s.tramoMin) || 0);
    }
    if (s.modoPrecio === "fijo") {
      importe = Number(s.precioFijo) || 0;
    } else if (s.modoPrecio === "por_tamano") {
      const precios = parseDuraciones(s.precioPorTamano);
      importe = Number(precios[tamano] || 0);
    } else if (s.modoPrecio === "por_tramo") {
      importe = tramos * (Number(s.precioPorTramo) || 0);
    } else if (s.modoPrecio === "por_tamano_tramo") {
      const precios = parseDuraciones(s.precioTramoPorTamano);
      importe = tramos * (Number(precios[tamano] || 0));
    }
    if (minutos === 0 && importe === 0) continue;
    minutosTotal += minutos;
    importeTotal += importe;
    const linea: SuplementoLinea = { codigo: s.codigo, nombre: s.name, minutos, importe };
    if (s.modoTiempo === "por_tramo") linea.tramos = tramos;
    lineas.push(linea);
  }
  return { minutosTotal, importeTotal, lineas };
}

export async function getDisponibilidad(data: {
  fecha: string;
  servicioId: number | string;
  tamano: string;
  ajustesMin?: number;
  trabajadorId?: number | string | null;
}): Promise<Disponibilidad> {
  return post<Disponibilidad>("/get-disponibilidad", data);
}

// ========== APPOINTMENTS ==========

export interface OdooAppointment {
  id: number;
  title: string;
  start: string;
  end: string;
  duration: number;
  partnerName: string;
  partnerId?: number | false;
  ownerName?: string;
  ownerPhone?: string;
  ownerEmail?: string;
  dogName?: string;
  mascotaId?: number | false;
  serviceName?: string;
  servicioId?: number | false;
  trabajadorId?: number | false;
  trabajadorName?: string;
  estado?: string;
  duracionTotalMin?: number;
  tamano?: string;
  suplementos?: SuplementoLinea[];
  description: string;
  status?: string;
}

export async function getAppointments(): Promise<OdooAppointment[]> {
  return get<OdooAppointment[]>("/get-appointments");
}

export async function createAppointment(data: {
  name: string;
  start: string;
  stop: string;
  duration?: number;
  partner_id?: number;
  lpc_servicio_id?: number;
  lpc_trabajador_id?: number | false;
  lpc_mascota_id?: number;
  lpc_estado?: string;
  lpc_duracion_total_min?: number;
  lpc_tamano?: string;
  lpc_suplementos?: string;
  description?: string;
}): Promise<any> {
  const body: Record<string, any> = {
    name: data.name,
    start: data.start,
    stop: data.stop,
    partner_id: data.partner_id ?? false,
    lpc_servicio_id: data.lpc_servicio_id ?? false,
    lpc_trabajador_id: data.lpc_trabajador_id ?? false,
    lpc_mascota_id: data.lpc_mascota_id ?? false,
    lpc_estado: data.lpc_estado ?? "pendiente",
  };
  if (data.duration != null) body.duration = data.duration;
  if (data.lpc_duracion_total_min != null) body.lpc_duracion_total_min = data.lpc_duracion_total_min;
  if (data.lpc_tamano != null) body.lpc_tamano = data.lpc_tamano;
  if (data.lpc_suplementos != null) body.lpc_suplementos = data.lpc_suplementos;
  if (data.description != null) body.description = data.description;
  return post<any>("/create-appointment", body);
}

export async function updateAppointment(id: number | string, data: {
  name: string;
  start: string;
  stop: string;
  duration?: number;
  partner_id?: number | false;
  lpc_servicio_id?: number | false;
  lpc_trabajador_id?: number | false;
  lpc_mascota_id?: number | false;
  lpc_estado?: string;
  lpc_duracion_total_min?: number;
  lpc_tamano?: string;
  lpc_suplementos?: string;
}): Promise<any> {
  const body: Record<string, any> = {
    id: String(id),
    name: data.name,
    start: data.start,
    stop: data.stop,
    partner_id: data.partner_id ?? false,
    lpc_servicio_id: data.lpc_servicio_id ?? false,
    lpc_trabajador_id: data.lpc_trabajador_id ?? false,
    lpc_mascota_id: data.lpc_mascota_id ?? false,
    lpc_estado: data.lpc_estado ?? "pendiente",
  };
  if (data.duration != null) body.duration = data.duration;
  if (data.lpc_duracion_total_min != null) body.lpc_duracion_total_min = data.lpc_duracion_total_min;
  if (data.lpc_tamano != null) body.lpc_tamano = data.lpc_tamano;
  if (data.lpc_suplementos != null) body.lpc_suplementos = data.lpc_suplementos;
  return post<any>("/update-appointment", body);
}

// ========== PUBLIC BOOKING (widget autoservicio) ==========

export interface PublicBookingPayload {
  owner: { name: string; email?: string; phone?: string; countryCode?: string; city?: string; zip?: string };
  pet: { name: string; breed: string; size: string; behavior?: string; birthDate?: string; notes?: string };
  servicioId: number | string;
  fecha: string;
  hora: string;
  trabajadorId?: number | string | null;
  duracionTotalMin: number;
  tamano: string;
  suplementos?: string;
}

export async function publicBooking(data: PublicBookingPayload): Promise<{ id?: string | number; lpc_trabajador_id?: number; partner_id?: number; mascota_id?: number }> {
  const res = await fetch(`${PUBLIC_BOOKING_BASE}/public-booking`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Public-Booking-Key": PUBLIC_BOOKING_SECRET,
    },
    body: JSON.stringify(data),
  });
  if (!res.ok) throw new Error(`POST /public-booking failed: ${res.status}`);
  const text = await res.text();
  if (!text || !text.trim()) return {};
  try { return JSON.parse(text) as any; } catch { return {}; }
}

// ========== INVOICES ==========

export async function updateInvoiceState(id: number | string, state: string): Promise<any> {
  return post<any>("/update-invoice-state", { id: Number(id), state });
}

export async function getInvoices(): Promise<Invoice[]> {
  return get<Invoice[]>("/get-invoices");
}

export async function createInvoice(data: {
  partner_id: number;
  date: string;
  lines: { name: string; price_unit: number }[];
}): Promise<{ id: number; name?: string }> {
  return post<any>("/create-invoice", data);
}

export function calculateAppointmentPrice(
  appointment: Appointment,
  servicios: OdooService[],
): { basePrice: number; suplementosImporte: number; total: number; lines: { name: string; price_unit: number }[] } {
  const lines: { name: string; price_unit: number }[] = [];
  const size = appointment.tamano || appointment.size || "Mediano";
  const servicio = servicios.find(s => String(s.id) === String(appointment.serviceId));
  let basePrice = 0;
  if (servicio) {
    const precios = parsePrecios(servicio.precioPorTamano);
    const pt = precios[size];
    if (pt) {
      if (pt.tipo === "fijo" && pt.precio) {
        basePrice = pt.precio;
      } else if (pt.tipo === "estimado" && pt.precio) {
        basePrice = pt.precio;
      } else if (pt.tipo === "rango" && pt.min) {
        basePrice = pt.min;
      } else if (pt.tipo === "hora" && pt.precio && appointment.duracionTotalMin) {
        basePrice = Math.round((appointment.duracionTotalMin / 60) * pt.precio);
      }
    }
  }
  lines.push({ name: servicio?.name || appointment.service || "Servicio", price_unit: basePrice });
  let suplementosImporte = 0;
  const sups = appointment.suplementos || [];
  for (const s of sups) {
    suplementosImporte += s.importe || 0;
    lines.push({ name: s.nombre || s.codigo, price_unit: s.importe || 0 });
  }
  const total = basePrice + suplementosImporte;
  return { basePrice, suplementosImporte, total, lines };
}

// ========== PAYMENTS ==========

export async function createPayment(data: {
  partner_id: number;
  date: string;
  total: number;
  move_type?: string;
  lines?: any[];
}): Promise<any> {
  return post<any>("/create-payment", data);
}

// ========== HEALTH ==========

export async function healthCheck(): Promise<any> {
  return get<any>("/health-check");
}

// ========== TRANSFORMERS ==========

export function partnerToOwner(raw: RawPartner): Owner {
  const rawPets: RawPartner[] = raw.pets || [];
  const pets: Pet[] = rawPets.map((rp): Pet => {
    let extra: any = {};
    try { if (rp.comment) extra = JSON.parse(String(rp.comment).replace(/<[^>]*>/g, "")); } catch { extra = {}; }
    return {
      id: String(rp.id),
      name: rp.name,
      breed: (rp.function as string) || "",
      size: extra.size || "Mediano",
      behavior: extra.behavior || "",
      birthDate: extra.birthDate || "",
      notes: extra.notes || "",
      avatarUrl: imageFieldToUrl(rp.image_1920) || `https://ui-avatars.com/api/?name=${encodeURIComponent(rp.name)}&background=446742&color=fff&size=128`,
      avgDuration: "",
      status: "ACTIVO",
      lastVisitDate: "",
      lastVisitService: "",
      history: [],
      archivado: rp.archivado === true,
    };
  });

  return {
    id: String(raw.id),
    name: raw.name,
    firstName: raw.name?.split(" ")[0] || "",
    lastName: raw.name?.split(" ").slice(1).join(" ") || "",
    contact: raw.email || "",
    phone: raw.phone || "",
    phone2: raw.mobile || undefined,
    nif: raw.vat || undefined,
    street: raw.street || undefined,
    city: raw.city || undefined,
    zipCode: raw.zip || undefined,
    since: "",
    avatar: imageFieldToUrl(raw.image_1920) || `https://ui-avatars.com/api/?name=${encodeURIComponent(raw.name)}&background=755848&color=fff&size=128`,
    pets,
    archivado: raw.archivado === true,
  };
}

const ESTADO_KEY_TO_LABEL: Record<string, string> = {
  pendiente: "Pendiente",
  confirmada: "Confirmada",
  en_camino: "En camino",
  en_proceso: "En Proceso",
  finalizada: "Finalizada",
  anulada: "Anulada",
};

const ESTADO_LABEL_TO_KEY: Record<string, string> = {
  Pendiente: "pendiente",
  Confirmada: "confirmada",
  Confirmado: "confirmada",
  "En camino": "en_camino",
  "En Camino": "en_camino",
  "En Proceso": "en_proceso",
  Finalizada: "finalizada",
  Finalizado: "finalizada",
  Anulada: "anulada",
  Anulado: "anulada",
};

export function estadoLabelToKey(label?: string): string {
  return label ? (ESTADO_LABEL_TO_KEY[label] || "pendiente") : "pendiente";
}

export function appointmentToAppointment(raw: OdooAppointment): Appointment {
  const estado = raw.estado || raw.status || "";
  const duracionTotalMin = raw.duracionTotalMin
    ? raw.duracionTotalMin
    : raw.duration && raw.duration > 0 && raw.duration <= 24
      ? Math.round(raw.duration * 60)
      : undefined;
  return {
    id: String(raw.id),
    time: raw.start?.slice(11, 16) || "00:00",
    period: parseInt(raw.start?.slice(11, 13) || "0") < 12 ? "AM" as const : "PM" as const,
    dogName: raw.dogName || raw.title || "",
    breed: "",
    size: "Mediano" as any,
    ownerName: raw.ownerName || raw.partnerName || "",
    service: raw.serviceName || raw.title || "",
    status: ESTADO_KEY_TO_LABEL[estado] || estado || "Pendiente",
    rawTime: raw.start?.slice(11, 16) || "00:00",
    date: raw.start?.slice(0, 10) || "",
    ownerPhone: raw.ownerPhone || "",
    ownerEmail: raw.ownerEmail || "",
    ownerId: raw.partnerId ? String(raw.partnerId) : undefined,
    petId: raw.mascotaId ? String(raw.mascotaId) : undefined,
    serviceId: raw.servicioId ? String(raw.servicioId) : undefined,
    trabajadorId: raw.trabajadorId ? String(raw.trabajadorId) : undefined,
    trabajadorName: raw.trabajadorName || undefined,
    duracionTotalMin,
    tamano: raw.tamano || undefined,
    suplementos: Array.isArray(raw.suplementos) ? raw.suplementos : undefined,
  };
}