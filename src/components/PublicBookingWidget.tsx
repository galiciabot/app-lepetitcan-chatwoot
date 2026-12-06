import React, { useEffect, useMemo, useState } from "react";
import {
  Service,
  OdooService,
  Suplemento,
  Trabajador,
  Disponibilidad,
} from "../types";
import {
  getServices,
  getSuplementos,
  getTrabajadores,
  getDisponibilidad,
  calcularSuplementos,
  odooServiceToService,
  publicBooking,
} from "../services/odooService";
import { getMadridDateString, getMadridNowHHMM } from "../utils/datetime";
import { SPANISH_DOG_BREEDS } from "../constants/petOptions";

const SIZES = ["Toy", "Pequeño", "Mediano", "Grande", "Gigante"] as const;
type Size = (typeof SIZES)[number];

function getUpcomingDays(): { date: string; label: string; num: string }[] {
  const weekdays = ["Domingo", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"];
  const days: { date: string; label: string; num: string }[] = [];
  const start = new Date();
  for (let i = 0; i < 14; i++) {
    const current = new Date();
    current.setDate(start.getDate() + i);
    const dow = current.getDay();
    const y = current.getFullYear();
    const mo = String(current.getMonth() + 1).padStart(2, "0");
    const d = String(current.getDate()).padStart(2, "0");
    days.push({ date: `${y}-${mo}-${d}`, label: weekdays[dow], num: String(current.getDate()) });
  }
  return days;
}

function toIso(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

type Step = 1 | 2 | 3 | 4;

const STEPS = [
  { n: 1, label: "Servicio" },
  { n: 2, label: "Cargos extra" },
  { n: 3, label: "Fecha y hora" },
  { n: 4, label: "Tus datos" },
];

const EMAIL_RE = /^\S+@\S+\.\S+$/;
const ZIP_RE = /^\d{5}$/;

function digitsOnly(s: string): string {
  return s.replace(/[^0-9]/g, "");
}
function identityOnly(s: string): string {
  return s.replace(/[^\p{L}\p{M}\s'’\-]/gu, "");
}

function SummaryRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-start gap-2 text-on-surface-variant">
      <span className="text-[10px] font-bold uppercase tracking-wider text-outline shrink-0 w-[92px] pt-px">{label}</span>
      <span className="font-semibold text-on-surface leading-snug">{value}</span>
    </div>
  );
}

export function PublicBookingWidget() {
  const [step, setStep] = useState<Step>(1);

  // Data loaded from Odoo via n8n
  const [odooServices, setOdooServices] = useState<OdooService[]>([]);
  const [suplementos, setSuplementos] = useState<Suplemento[]>([]);
  const [trabajadores, setTrabajadores] = useState<Trabajador[]>([]);
  const [serviceIdByCode, setServiceIdByCode] = useState<Record<string, string>>({});
  const [loadingInitial, setLoadingInitial] = useState(true);
  const [initialError, setInitialError] = useState<string | null>(null);

  const services: Service[] = useMemo(
    () => odooServices.filter((s) => s.activo !== false).map(odooServiceToService),
    [odooServices]
  );
  const activeSuplementos = useMemo(() => suplementos.filter((s) => s.activo !== false), [suplementos]);
  const activeTrabajadores = useMemo(() => trabajadores.filter((t) => t.activo !== false), [trabajadores]);

  // Selection state
  const [selectedServiceId, setSelectedServiceId] = useState<string>("");
  const [size, setSize] = useState<Size>("Mediano");
  const [date, setDate] = useState<string>(getMadridDateString());
  const [workerMode, setWorkerMode] = useState<"cualquiera" | "especifico">("cualquiera");
  const [workerId, setWorkerId] = useState<string>("");
  const [time, setTime] = useState<string>("");
  const [disponibilidad, setDisponibilidad] = useState<Disponibilidad | null>(null);
  const [loadingDisp, setLoadingDisp] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);

  // Owner + dog + supplements
  const [ownerName, setOwnerName] = useState("");
  const [ownerCountryCode, setOwnerCountryCode] = useState("34");
  const [ownerPhone, setOwnerPhone] = useState("");
  const [ownerEmail, setOwnerEmail] = useState("");
  const [ownerCity, setOwnerCity] = useState("");
  const [ownerZip, setOwnerZip] = useState("");
  const [dogName, setDogName] = useState("");
  const [dogBreed, setDogBreed] = useState("Mestizo");
  const [dogCustomBreed, setDogCustomBreed] = useState("");
  const [suplementosSel, setSuplementosSel] = useState<Record<string, number>>({});

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<{ dogName: string; fecha: string; hora: string } | null>(null);

  const upcomingDays = useMemo(() => getUpcomingDays(), []);

  // Initial data load
  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoadingInitial(true);
      setInitialError(null);
      try {
        const [svcs, sups, workers] = await Promise.all([
          getServices(),
          getSuplementos(),
          getTrabajadores(),
        ]);
        if (cancelled) return;
        setOdooServices(svcs);
        setSuplementos(sups);
        setTrabajadores(workers);
        const map: Record<string, string> = {};
        svcs.filter((s) => s.activo !== false).forEach((s) => {
          if (s.codigo && s.id) map[s.codigo] = String(s.id);
        });
        setServiceIdByCode(map);
        const active = svcs.filter((s) => s.activo !== false).map(odooServiceToService);
        if (active.length > 0) setSelectedServiceId(active[0].id);
      } catch {
        if (!cancelled) setInitialError("No se pudieron cargar los servicios. Recarga la página o inténtalo más tarde.");
      } finally {
        if (!cancelled) setLoadingInitial(false);
      }
    })();
    return () => { cancelled = true; };
  }, []);

  const selectedService = services.find((s) => s.id === selectedServiceId);
  const servicioIdNum = selectedService && serviceIdByCode[selectedService.id]
    ? Number(serviceIdByCode[selectedService.id])
    : undefined;

  // Suplementos selection + calc
  const seleccionSups = activeSuplementos
    .filter((s) => suplementosSel[String(s.id)] !== undefined)
    .map((s) => ({
      suplementoId: String(s.id),
      tramos: s.modoTiempo === "por_tramo" ? Math.max(0, suplementosSel[String(s.id)] || 0) : 1,
    }));
  const { minutosTotal: ajustesMin, importeTotal: importeSuplementos, lineas: suplementoLineas } = calcularSuplementos(activeSuplementos, seleccionSups, size);

  // Availability
  useEffect(() => {
    if (!selectedService || !servicioIdNum || Number.isNaN(servicioIdNum)) {
      setDisponibilidad(null);
      return;
    }
    let cancelled = false;
    setLoadingDisp(true);
    setTime("");
    const wid = workerMode === "especifico" && workerId ? workerId : undefined;
    getDisponibilidad({ fecha: date, servicioId: servicioIdNum, tamano: size, trabajadorId: wid, ajustesMin })
      .then((d) => { if (!cancelled) setDisponibilidad(d); })
      .catch(() => { if (!cancelled) setDisponibilidad(null); })
      .finally(() => { if (!cancelled) setLoadingDisp(false); });
    return () => { cancelled = true; };
  }, [date, selectedService, size, workerMode, workerId, servicioIdNum, ajustesMin, refreshKey]);

  const allWorkers = disponibilidad?.trabajadores || [];
  const slotMap = new Map<string, string[]>();
  allWorkers.forEach((w) => {
    (w.slotsInicio || []).forEach((h) => {
      if (!slotMap.has(h)) slotMap.set(h, []);
      slotMap.get(h)!.push(w.nombre);
    });
  });
  const unionSlots = [...slotMap.keys()].sort();
  const especificWorker = workerMode === "especifico" ? allWorkers.find((w) => String(w.id) === String(workerId)) : undefined;
  const visibleSlots = (workerMode === "especifico" ? [...(especificWorker?.slotsInicio || [])].sort() : unionSlots)
    .filter((h) => date !== getMadridDateString() || h >= getMadridNowHHMM());

  const duracionTotalMin = disponibilidad?.duracionTotalMin || 90;

  const priceInfo = selectedService?.pricing[size] || selectedService?.pricing["Pequeño"];
  const baseEstimado = priceInfo
    ? (priceInfo.isHourly ? (priceInfo.priceNum || 0) * (duracionTotalMin / 60) : priceInfo.priceNum || 0)
    : 0;
  const totalEstimado = baseEstimado + importeSuplementos;

  const finalBreed = dogBreed === "Otro" ? dogCustomBreed.trim() : dogBreed.trim();
  const missingFields: string[] = [];
  if (!ownerName.trim()) missingFields.push("nombre y apellidos");
  if (!ownerPhone.trim()) missingFields.push("teléfono");
  if (!dogName.trim()) missingFields.push("nombre del perro");
  if (!finalBreed) missingFields.push("raza");

  const emailInvalid = !!ownerEmail.trim() && !EMAIL_RE.test(ownerEmail.trim());
  const zipInvalid = !!ownerZip.trim() && !ZIP_RE.test(ownerZip.trim());
  const invalidFields: string[] = [];
  if (emailInvalid) invalidFields.push("email");
  if (zipInvalid) invalidFields.push("C.P. (5 dígitos)");
  const canConfirm = missingFields.length === 0 && invalidFields.length === 0;

  const timeHint = !time
    ? (workerMode === "especifico" && !workerId
      ? "Selecciona un profesional y luego una hora disponible."
      : "Elige una hora disponible para continuar.")
    : null;

  const minDate = toIso(new Date());
  const maxDateObj = new Date();
  maxDateObj.setDate(maxDateObj.getDate() + 365);
  const maxDate = toIso(maxDateObj);

  // Auto-height for iframe embedding
  useEffect(() => {
    try {
      if (window.parent && window.parent !== window) {
        window.parent.postMessage({ __lpcBookingHeight: document.body.scrollHeight }, "*");
      }
    } catch { /* ignore */ }
  });

  const resetForm = () => {
    setStep(1);
    setTime("");
    setSuplementosSel({});
    setError(null);
    setSize("Mediano");
    setSelectedServiceId(services[0]?.id || "");
    setDate(getMadridDateString());
    setWorkerMode("cualquiera");
    setWorkerId("");
  };

  const handleSubmit = async () => {
    setError(null);
    if (!selectedService || !time) {
      setError("Selecciona servicio y una hora disponible.");
      return;
    }
    if (!canConfirm) {
      const reasons = [...missingFields];
      if (emailInvalid) reasons.push("email no válido");
      if (zipInvalid) reasons.push("C.P. no válido");
      setError("Revisa los campos: " + reasons.join(", ") + ".");
      return;
    }
    setSubmitting(true);
    try {
      if (servicioIdNum) {
        const check = await getDisponibilidad({
          fecha: date,
          servicioId: servicioIdNum,
          tamano: size,
          trabajadorId: workerMode === "especifico" && workerId ? workerId : undefined,
          ajustesMin,
        });
        let available = new Set<string>();
        if (workerMode === "especifico") {
          const w = (check.trabajadores || []).find((t) => String(t.id) === String(workerId));
          available = new Set(w?.slotsInicio || []);
        } else {
          const union: string[] = [];
          (check.trabajadores || []).forEach((t) => (t.slotsInicio || []).forEach((h) => union.push(h)));
          available = new Set([...new Set(union)].sort());
        }
        const stillFree = date !== getMadridDateString() || time >= getMadridNowHHMM();
        if (!available.has(time) || !stillFree) {
          setStep(3);
          setRefreshKey((k) => k + 1);
          setError("Esa hora ya no está disponible (alguien la ocupó). Elige otra de la lista actualizada.");
          return;
        }
      }
      await publicBooking({
        owner: { name: ownerName.trim(), email: ownerEmail.trim(), phone: ownerPhone.trim(), countryCode: ownerCountryCode.trim(), city: ownerCity.trim(), zip: ownerZip.trim() },
        pet: { name: dogName.trim(), breed: finalBreed, size, behavior: "", birthDate: "", notes: "" },
        servicioId: servicioIdNum!,
        fecha: date,
        hora: time,
        trabajadorId: workerMode === "especifico" && workerId ? workerId : null,
        duracionTotalMin,
        tamano: size,
        suplementos: suplementoLineas.length ? JSON.stringify(suplementoLineas) : undefined,
      });
      setSuccess({ dogName: dogName.trim(), fecha: date, hora: time });
      setStep(4);
    } catch {
      setError("No se pudo confirmar la reserva. Inténtalo de nuevo en unos segundos.");
    } finally {
      setSubmitting(false);
    }
  };

  if (loadingInitial) {
    return (
      <div className="w-full text-center py-16 font-sans text-sm text-on-surface-variant">
        <span className="material-symbols-outlined text-3xl text-outline/40">hourglass_empty</span>
        <p className="mt-2">Cargando servicios y agenda…</p>
      </div>
    );
  }

  if (initialError || services.length === 0) {
    return (
      <div className="w-full text-center py-16 font-sans text-sm text-on-surface-variant">
        <span className="material-symbols-outlined text-3xl text-outline/40">spa</span>
        <p className="mt-2">{initialError || "No hay servicios disponibles en este momento."}</p>
      </div>
    );
  }

  return (
    <div className="w-full text-left bg-white/60 rounded-[2rem] p-5 md:p-8 space-y-6 font-sans">
      {/* Header */}
      <div className="border-b border-outline-variant/20 pb-5">
        <span className="inline-block w-2.5 h-2.5 rounded-full bg-secondary animate-ping mr-2 align-middle"></span>
        <span className="text-[10px] font-bold tracking-widest text-secondary uppercase align-middle">
          Reserva Online · Le Petit Can
        </span>
        <h2 className="font-serif text-2xl md:text-3xl font-extrabold text-primary mt-1">
          Reserva Tu Cita
        </h2>
        <p className="text-xs text-on-surface-variant mt-1">
          Conectado en tiempo real con la agenda del salón. Los precios son orientativos.
        </p>
      </div>

      {/* Steps indicator */}
      <div className="flex items-center justify-between text-[10px] font-bold text-outline-variant max-w-xl">
        {STEPS.map((s, i) => (
          <React.Fragment key={s.n}>
            <div className={`flex items-center gap-1.5 shrink-0 ${step >= s.n ? "text-primary" : ""}`}>
              <span className={`w-5 h-5 rounded-full flex items-center justify-center text-[10px] ${step >= s.n ? "bg-primary text-white" : "bg-outline/20 text-on-surface"}`}>{s.n}</span>
              <span className="hidden sm:inline">{s.label}</span>
            </div>
            {i < STEPS.length - 1 && <span className="h-px flex-1 bg-outline-variant/20 mx-2"></span>}
          </React.Fragment>
        ))}
      </div>

      {/* Success */}
      {success && (
        <div className="bg-[#e6f4ea] border border-[#34a853]/20 p-6 rounded-2xl text-left">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-full bg-[#34a853]/10 flex items-center justify-center shrink-0 text-[#137333]">
              <span className="material-symbols-outlined text-xl">check_circle</span>
            </div>
            <div>
              <h4 className="text-[13px] font-extrabold text-[#137333] uppercase tracking-wider">Cita registrada</h4>
              <p className="text-[12px] text-[#137333]/90 leading-tight mt-1">
                La cita de <strong>{success.dogName}</strong> quedó solicitada para el <strong>{success.fecha}</strong> a las <strong>{success.hora}</strong>. Te confirmaremos por teléfono o WhatsApp.
              </p>
            </div>
          </div>
          <button
            onClick={() => { setSuccess(null); resetForm(); }}
            className="mt-4 px-5 py-2 bg-secondary text-white text-xs font-bold rounded-full cursor-pointer hover:bg-secondary/95"
          >
            Reservar otra cita
          </button>
        </div>
      )}

      {!success && (
        <>
          {/* STEP 1: Service + size */}
          {step === 1 && (
            <div className="space-y-5">
              <div className="space-y-2">
                <label className="text-xs font-extrabold text-[#755848] uppercase tracking-wider block pl-1">
                  Tamaño de tu perro
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                  {SIZES.map((sz) => (
                    <button
                      key={sz}
                      onClick={() => setSize(sz)}
                      className={`p-3 rounded-2xl border text-center transition-all cursor-pointer ${
                        size === sz ? "bg-primary text-white border-primary" : "bg-white border-outline-variant/25 hover:border-outline-variant/60 text-on-surface"
                      }`}
                    >
                      <span className="font-bold block text-xs">{sz}</span>
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2">
                <label className="text-xs font-extrabold text-[#755848] uppercase tracking-wider block pl-1">
                  Elige el servicio
                </label>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {services.map((srv) => {
                    const selected = selectedServiceId === srv.id;
                    const p = srv.pricing[size] || srv.pricing["Pequeño"];
                    return (
                      <button
                        key={srv.id}
                        onClick={() => setSelectedServiceId(srv.id)}
                        className={`p-4 rounded-2xl border text-left transition-all cursor-pointer ${
                          selected ? "bg-white border-primary" : "bg-white/50 border-outline-variant/25 hover:border-outline-variant/60"
                        }`}
                      >
                        <div className="flex justify-between items-start gap-2">
                          <h4 className="font-serif text-[15px] font-bold text-primary leading-tight">{srv.title}</h4>
                          <span className="text-xs font-bold text-primary font-mono bg-ivory-base px-2.5 py-1 rounded-full border border-outline-variant/15 shrink-0">
                            {p?.priceDisp}
                          </span>
                        </div>
                        <p className="text-[11px] text-on-surface-variant leading-relaxed mt-1.5">{srv.desc}</p>
                        <div className="flex items-center gap-1 text-[10px] font-bold text-outline uppercase mt-2">
                          <span className="material-symbols-outlined text-xs">schedule</span>
                          <span>{p?.durationDisp} aprox.</span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex justify-end pt-2 border-t border-outline-variant/10">
                <button
                  onClick={() => setStep(2)}
                  className="px-8 py-3 bg-primary text-white font-sans text-xs font-bold rounded-full hover:bg-primary/95 uppercase tracking-widest cursor-pointer"
                >
                  Continuar
                </button>
              </div>
            </div>
          )}

          {/* STEP 2: Supplements */}
          {step === 2 && (
            <div className="space-y-5">
              {activeSuplementos.length > 0 ? (
                <div className="space-y-2">
                  <label className="text-xs font-extrabold text-[#755848] uppercase tracking-wider block pl-1">
                    ¿Quieres añadir algo extra? (opcional)
                  </label>
                  <p className="text-[11px] text-on-surface-variant pl-1">
                    Algunos cargos añaden tiempo a la cita: lo tendremos en cuenta para reservar tu hora.
                  </p>
                  <div className="grid grid-cols-1 gap-2">
                    {activeSuplementos.map((sup) => {
                      const sId = String(sup.id);
                      const checked = suplementosSel[sId] !== undefined;
                      const esTramo = sup.modoTiempo === "por_tramo";
                      const tramos = suplementosSel[sId] ?? (sup.modoTiempo === "por_tramo" ? sup.tramosPorDefecto || 1 : 1);
                      return (
                        <div key={sId} className={`flex items-center gap-3 p-2.5 rounded-xl border transition-colors ${checked ? "border-primary/40 bg-primary/5" : "border-outline-variant/20 bg-white"}`}>
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={(e) => setSuplementosSel((prev) => {
                              const next = { ...prev };
                              if (e.target.checked) next[sId] = esTramo ? (sup.tramosPorDefecto || 1) : 1;
                              else delete next[sId];
                              return next;
                            })}
                            className="rounded border-outline-variant text-primary focus:ring-primary accent-primary h-4 w-4 shrink-0"
                          />
                          <div className="flex-1 min-w-0">
                            <span className="block text-xs font-bold text-on-surface">{sup.name}</span>
                            {sup.descripcion ? (
                              <span className="block text-[10px] text-on-surface-variant leading-snug mt-0.5">{sup.descripcion}</span>
                            ) : null}
                            <span className="block text-[10px] text-outline mt-0.5">
                              {esTramo
                                ? `Cada ${sup.tramoMin} min = ${sup.precioPorTramo}€`
                                : sup.modoPrecio === "fijo"
                                  ? `+${sup.precioFijo}€`
                                  : sup.modoPrecio === "por_tamano"
                                    ? "precio según tamaño"
                                    : ""}
                            </span>
                          </div>
                          {esTramo && checked && (
                            <div className="flex items-center gap-1 shrink-0">
                              <button onClick={() => setSuplementosSel((prev) => ({ ...prev, [sId]: Math.max(0, (prev[sId] || 0) - 1) }))} className="w-6 h-6 bg-ivory-base text-primary rounded-md font-bold cursor-pointer border border-outline-variant/20">−</button>
                              <span className="text-xs font-mono font-bold w-5 text-center">{tramos}</span>
                              <button onClick={() => setSuplementosSel((prev) => ({ ...prev, [sId]: (prev[sId] || 0) + 1 }))} className="w-6 h-6 bg-ivory-base text-primary rounded-md font-bold cursor-pointer border border-outline-variant/20">+</button>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                  {(ajustesMin > 0 || importeSuplementos > 0) && (
                    <p className="text-[11px] font-bold text-secondary pl-1">
                      Tiempo extra: +{ajustesMin} min · Importe extra: +{importeSuplementos}€
                    </p>
                  )}
                </div>
              ) : (
                <p className="text-xs text-on-surface-variant pl-1">No hay cargos extra disponibles.</p>
              )}

              <div className="flex justify-between items-center pt-2 border-t border-outline-variant/10">
                <button
                  onClick={() => setStep(1)}
                  className="px-6 py-3 bg-white hover:bg-surface-container border border-outline-variant/30 text-primary text-xs font-bold rounded-full cursor-pointer"
                >
                  Atrás
                </button>
                <button
                  onClick={() => setStep(3)}
                  className="px-8 py-3 bg-primary text-white text-xs font-bold rounded-full uppercase tracking-widest cursor-pointer hover:bg-primary/95"
                >
                  Continuar
                </button>
              </div>
            </div>
          )}

          {/* STEP 3: Date + time */}
          {step === 3 && (
            <div className="space-y-5">
              <div className="space-y-2">
                <label className="text-xs font-extrabold text-[#755848] uppercase tracking-wider block pl-1">
                  ¿Quién te atiende?
                </label>
                <div className="flex gap-2">
                  <button
                    onClick={() => setWorkerMode("cualquiera")}
                    className={`px-4 py-2 rounded-full text-[11px] font-bold border transition-all cursor-pointer ${workerMode === "cualquiera" ? "bg-primary text-white border-primary" : "bg-white text-on-surface-variant border-outline-variant/25 hover:border-primary/40"}`}
                  >
                    Cualquier disponible
                  </button>
                  <button
                    onClick={() => setWorkerMode("especifico")}
                    className={`px-4 py-2 rounded-full text-[11px] font-bold border transition-all cursor-pointer ${workerMode === "especifico" ? "bg-primary text-white border-primary" : "bg-white text-on-surface-variant border-outline-variant/25 hover:border-primary/40"}`}
                  >
                    Profesional específico
                  </button>
                </div>
                {workerMode === "especifico" && (
                  <select
                    value={workerId}
                    onChange={(e) => setWorkerId(e.target.value)}
                    className="w-full md:max-w-sm px-4 py-2.5 border border-outline-variant rounded-full text-xs text-on-surface bg-white focus:outline-none focus:border-primary"
                  >
                    <option value="">— Elige profesional —</option>
                    {activeTrabajadores.map((t) => (
                      <option key={t.id} value={t.id}>{t.nombre}</option>
                    ))}
                  </select>
                )}
              </div>

              <div className="space-y-2">
                <label className="text-xs font-extrabold text-[#755848] uppercase tracking-wider block pl-1">
                  Día
                </label>
                <input
                  type="date"
                  value={date}
                  min={minDate}
                  max={maxDate}
                  onChange={(e) => setDate(e.target.value)}
                  className="w-full md:max-w-xs px-4 py-2.5 border border-outline-variant rounded-full text-xs text-on-surface bg-white focus:outline-none focus:border-primary"
                />
                <div className="grid grid-cols-4 sm:grid-cols-7 gap-2 mt-2">
                  {upcomingDays.map((day) => (
                    <button
                      key={day.date}
                      onClick={() => setDate(day.date)}
                      className={`p-2.5 rounded-2xl border flex flex-col items-center gap-0.5 transition-all cursor-pointer ${
                        date === day.date ? "bg-primary border-primary text-white" : "bg-white border-outline-variant/20 hover:border-outline-variant/50 text-on-surface"
                      }`}
                    >
                      <span className="text-[9px] uppercase tracking-wider font-bold opacity-80">{day.label}</span>
                      <span className="text-base font-mono font-bold leading-none">{day.num}</span>
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2">
                <label className="text-xs font-extrabold text-[#755848] uppercase tracking-wider block pl-1">
                  Hora disponible
                </label>
                {loadingDisp ? (
                  <p className="text-xs text-outline italic pl-1">Consultando disponibilidad real…</p>
                ) : visibleSlots.length === 0 ? (
                  <p className="text-xs text-warm-terracotta pl-1">
                    {workerMode === "especifico" && !workerId ? "Selecciona un profesional para ver sus horas." : "No hay horas disponibles para esta fecha."}
                  </p>
                ) : (
                  <div className="grid grid-cols-4 sm:grid-cols-7 gap-2">
                    {visibleSlots.map((h) => {
                      const selected = time === h;
                      const freeNames = workerMode === "cualquiera" ? (slotMap.get(h) || []) : [];
                      return (
                        <button
                          key={h}
                          onClick={() => { setTime(h); setError(null); }}
                          className={`py-2 px-1 rounded-xl border text-center font-mono text-xs font-semibold transition-all cursor-pointer ${
                            selected ? "bg-secondary text-white border-secondary" : "bg-white border-outline-variant/15 hover:border-outline-variant/40 text-on-surface-variant"
                          }`}
                        >
                          {h}
                          {workerMode === "cualquiera" && freeNames.length > 0 && (
                            <span className="block text-[7px] font-sans font-bold opacity-70 mt-0.5">{freeNames.map((n) => n.split(" ")[0]).join(" · ")}</span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className="flex items-center gap-1.5 text-xs text-on-surface-variant pl-1">
                <span className="material-symbols-outlined text-[16px] text-secondary">schedule</span>
                Duración de la cita: <b className="font-mono font-bold text-primary">{duracionTotalMin} min</b>
              </div>

              {error && (
                <div className="text-xs font-semibold text-warm-terracotta bg-warm-terracotta/5 px-4 py-2.5 rounded-xl border border-warm-terracotta/15 flex items-center gap-2">
                  <span className="material-symbols-outlined text-sm shrink-0">error</span>
                  <span>{error}</span>
                </div>
              )}

              <div className="flex justify-between items-center pt-2 border-t border-outline-variant/10">
                <button
                  onClick={() => setStep(2)}
                  className="px-6 py-3 bg-white hover:bg-surface-container border border-outline-variant/30 text-primary text-xs font-bold rounded-full cursor-pointer"
                >
                  Atrás
                </button>
                <div className="flex flex-col items-end gap-1">
                  <button
                    onClick={() => setStep(4)}
                    disabled={!time}
                    className="px-8 py-3 bg-primary text-white text-xs font-bold rounded-full uppercase tracking-widest cursor-pointer hover:bg-primary/95 disabled:bg-outline/60 disabled:cursor-not-allowed"
                  >
                    Continuar
                  </button>
                  {timeHint && <p className="text-[11px] font-semibold text-warm-terracotta pr-1">{timeHint}</p>}
                </div>
              </div>
            </div>
          )}

          {/* STEP 4: owner + dog */}
          {step === 4 && (
            <div className="space-y-5">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {/* Owner */}
                <div className="bg-white/80 p-5 rounded-3xl border border-outline-variant/20 space-y-3">
                  <h4 className="font-serif text-xs font-extrabold text-secondary uppercase tracking-wider border-b border-outline-variant/10 pb-2">
                    Tus datos
                  </h4>
                  <div className="space-y-1">
                    <label className="text-[11px] font-bold text-on-surface pl-1">Nombre y apellidos *</label>
                    <input value={ownerName} onChange={(e) => setOwnerName(identityOnly(e.target.value))} autoComplete="name" placeholder="Ej. Clara Maldonado" className="w-full px-4 py-2 border border-outline-variant rounded-full text-xs text-on-surface focus:outline-none focus:border-primary" />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[11px] font-bold text-on-surface pl-1">Teléfono *</label>
                    <div className="flex items-center gap-1.5">
                      <div className="flex items-center border border-outline-variant rounded-full pl-3 pr-1 py-2 bg-white shrink-0">
                        <span className="text-xs text-on-surface-variant font-bold">+</span>
                        <input
                          inputMode="numeric"
                          value={ownerCountryCode}
                          onChange={(e) => setOwnerCountryCode(digitsOnly(e.target.value).slice(0, 4))}
                          placeholder="34"
                          aria-label="Prefijo del país"
                          className="w-9 text-xs text-on-surface focus:outline-none bg-transparent"
                        />
                      </div>
                      <input
                        type="tel"
                        inputMode="tel"
                        autoComplete="tel"
                        value={ownerPhone}
                        onChange={(e) => setOwnerPhone(digitsOnly(e.target.value).slice(0, 15))}
                        placeholder="Ej. 612901234"
                        className="flex-1 min-w-0 px-4 py-2 border border-outline-variant rounded-full text-xs text-on-surface focus:outline-none focus:border-primary"
                      />
                    </div>
                    <p className="text-[9px] text-outline pl-1">Solo números. El <b>+</b> y el prefijo van separados; déjalo en +34 si tu número es español.</p>
                  </div>
                  <div className="space-y-1">
                    <label className="text-[11px] font-bold text-on-surface pl-1">Email</label>
                    <input type="email" inputMode="email" autoComplete="email" value={ownerEmail} onChange={(e) => setOwnerEmail(e.target.value.trim())} placeholder="cliente@dominio.com" className="w-full px-4 py-2 border border-outline-variant rounded-full text-xs text-on-surface focus:outline-none focus:border-primary" />
                    {emailInvalid && <p className="text-[10px] font-semibold text-warm-terracotta pl-1">Formato no válido: falta "@" o dominio.</p>}
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <label className="text-[11px] font-bold text-on-surface pl-1">Ciudad</label>
                      <input value={ownerCity} onChange={(e) => setOwnerCity(identityOnly(e.target.value))} placeholder="Ej. Narón" className="w-full px-3 py-2 border border-outline-variant rounded-full text-xs text-on-surface focus:outline-none focus:border-primary" />
                    </div>
                    <div className="space-y-1">
                      <label className="text-[11px] font-bold text-on-surface pl-1">C.P.</label>
                      <input inputMode="numeric" value={ownerZip} onChange={(e) => setOwnerZip(digitsOnly(e.target.value).slice(0, 5))} placeholder="15570" className="w-full px-3 py-2 border border-outline-variant rounded-full text-xs text-on-surface focus:outline-none focus:border-primary" />
                      {zipInvalid && <p className="text-[10px] font-semibold text-warm-terracotta pl-1">Deben ser 5 dígitos.</p>}
                    </div>
                  </div>
                </div>

                {/* Dog */}
                <div className="bg-white/80 p-5 rounded-3xl border border-outline-variant/20 space-y-3">
                  <h4 className="font-serif text-xs font-extrabold text-secondary uppercase tracking-wider border-b border-outline-variant/10 pb-2">
                    Ficha del peludo
                  </h4>
                  <div className="space-y-1">
                    <label className="text-[11px] font-bold text-on-surface pl-1">Nombre del perro *</label>
                    <input value={dogName} onChange={(e) => setDogName(identityOnly(e.target.value))} placeholder="Ej. Max" className="w-full px-4 py-2 border border-outline-variant rounded-full text-xs text-on-surface focus:outline-none focus:border-primary" />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[11px] font-bold text-on-surface pl-1">Raza *</label>
                    <select value={dogBreed} onChange={(e) => setDogBreed(e.target.value)} className="w-full px-4 py-2 border border-outline-variant rounded-full text-xs text-on-surface bg-white focus:outline-none focus:border-primary">
                      {SPANISH_DOG_BREEDS.map((b) => <option key={b} value={b}>{b}</option>)}
                      <option value="Otro">Otro</option>
                    </select>
                    {dogBreed === "Otro" && (
                      <input value={dogCustomBreed} onChange={(e) => setDogCustomBreed(identityOnly(e.target.value))} placeholder="Escribe la raza…" className="w-full mt-1.5 px-4 py-2 border border-outline-variant rounded-full text-xs text-on-surface focus:outline-none focus:border-primary" />
                    )}
                  </div>
                  <div className="space-y-1">
                    <label className="text-[11px] font-bold text-on-surface pl-1">Tamaño</label>
                    <div className="px-4 py-2 border border-outline-variant/30 rounded-full text-xs text-on-surface bg-ivory-base/60 font-semibold">{size}</div>
                  </div>
                </div>
              </div>

              {/* Summary / Review */}
              <div className="bg-ivory-base/70 rounded-2xl px-4 py-4 border border-outline-variant/15 text-xs space-y-2">
                <h4 className="font-serif text-xs font-extrabold text-secondary uppercase tracking-wider">Revisa tu reserva</h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-1.5">
                  <SummaryRow label="Servicio" value={`${selectedService?.title} · talla ${size}`} />
                  <SummaryRow label="Fecha y hora" value={`${date} · ${time}`} />
                  <SummaryRow label="Profesional" value={workerMode === "especifico" && workerId ? (activeTrabajadores.find((t) => String(t.id) === String(workerId))?.nombre || "Específico") : "Cualquier disponible"} />
                  <SummaryRow label="Duración" value={`${duracionTotalMin} min`} />
                  {suplementoLineas.length > 0 && (
                    <SummaryRow label="Cargos extra" value={suplementoLineas.map((l) => (l.tramos ? `${l.nombre} ×${l.tramos}` : l.nombre)).join(", ")} />
                  )}
                  <SummaryRow label="Importe" value={`${totalEstimado.toFixed(2)} € (estimado)`} />
                  <SummaryRow label="Cliente" value={`${ownerName.trim()} · +${ownerCountryCode} ${ownerPhone.trim()}${ownerEmail.trim() ? " · " + ownerEmail.trim() : ""}`} />
                  <SummaryRow label="Mascota" value={`${dogName.trim()} · ${finalBreed}`} />
                </div>
                <p className="text-[10px] text-outline pt-1 border-t border-outline-variant/10">Verifica que todos los datos son correctos antes de confirmar. Puedes volver atrás para corregir cualquier cosa.</p>
              </div>

              {error && (
                <div className="text-xs font-semibold text-warm-terracotta bg-warm-terracotta/5 px-4 py-2.5 rounded-xl border border-warm-terracotta/15 flex items-center gap-2">
                  <span className="material-symbols-outlined text-sm shrink-0">error</span>
                  <span>{error}</span>
                </div>
              )}

              <div className="flex justify-between items-center pt-2 border-t border-outline-variant/10">
                <button onClick={() => setStep(3)} className="px-6 py-3 bg-white hover:bg-surface-container border border-outline-variant/30 text-primary text-xs font-bold rounded-full cursor-pointer">
                  Atrás
                </button>
                <div className="flex flex-col items-end gap-1">
                  <button
                    onClick={handleSubmit}
                    disabled={submitting || !canConfirm}
                    className="px-8 py-3 bg-secondary text-white text-xs font-bold rounded-full uppercase tracking-widest cursor-pointer disabled:bg-outline disabled:cursor-not-allowed hover:bg-secondary/95"
                  >
                    {submitting ? "Agendando…" : "Confirmar cita"}
                  </button>
                  {missingFields.length > 0 && (
                    <p className="text-[11px] font-semibold text-warm-terracotta pr-1">Falta completar: {missingFields.join(", ")}.</p>
                  )}
                  {invalidFields.length > 0 && (
                    <p className="text-[11px] font-semibold text-warm-terracotta pr-1">Revisa: {invalidFields.join(", ")}.</p>
                  )}
                </div>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}