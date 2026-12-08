import { useState } from "react";
import { Invoice, InvoiceState, Appointment, OdooService, Owner, UserRole, Pet } from "../types";
import { getInvoices, createInvoice, updateInvoiceState, calculateAppointmentPrice, createContact } from "../services/odooService";

const INVOICE_STATE_LABELS: Record<InvoiceState, string> = {
  draft: "Borrador",
  posted: "Validada",
  paid: "Pagada",
  cancel: "Anulada",
};

const INVOICE_STATE_COLORS: Record<InvoiceState, string> = {
  draft: "text-warm-terracotta bg-warm-terracotta/10 border-warm-terracotta",
  posted: "text-primary bg-primary/10 border-primary",
  paid: "text-secondary bg-secondary/10 border-secondary",
  cancel: "text-outline bg-surface-container-low border-outline",
};

interface BillingViewProps {
  owners: Owner[];
  appointments: Appointment[];
  odooServicios: OdooService[];
  suplementos: any[];
  userRole: UserRole;
  onNavigateBack: () => void;
}

export function BillingView({
  owners,
  appointments,
  odooServicios,
  userRole,
  onNavigateBack,
}: BillingViewProps) {
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [loading, setLoading] = useState(false);
  const [notification, setNotification] = useState<string | null>(null);
  const [filterState, setFilterState] = useState<InvoiceState | "todas">("todas");
  const [selectedInvoice, setSelectedInvoice] = useState<Invoice | null>(null);
  const [showNewInvoice, setShowNewInvoice] = useState(false);
  const [newInvoiceStep, setNewInvoiceStep] = useState(1);
  const [selectedClientId, setSelectedClientId] = useState<string>("");
  const [selectedClientName, setSelectedClientName] = useState<string>("");
  const [selectedApptIds, setSelectedApptIds] = useState<string[]>([]);
  const [ownerSearch, setOwnerSearch] = useState("");
  const [ownerSearchOpen, setOwnerSearchOpen] = useState(false);
  const [newOwnerOpen, setNewOwnerOpen] = useState(false);
  const [newOwnerForm, setNewOwnerForm] = useState({ name: "", phone: "", email: "", nif: "", street: "", city: "", zip: "" });
  const [savingOwner, setSavingOwner] = useState(false);
  const [ownerFormError, setOwnerFormError] = useState<string | null>(null);
  const [hasLoaded, setHasLoaded] = useState(false);

  const showToast = (msg: string) => {
    setNotification(msg);
    setTimeout(() => setNotification(null), 4000);
  };

  if (typeof window !== "undefined" && !hasLoaded && !loading) {
    loadInvoices();
  }

  async function loadInvoices(reset?: boolean) {
    if (reset) setHasLoaded(false);
    setLoading(true);
    try {
      const list = await getInvoices();
      setInvoices(Array.isArray(list) ? list : []);
    } catch {
      setInvoices([]);
    }
    setLoading(false);
    setHasLoaded(true);
  }

  const filteredInvoices = filterState === "todas"
    ? invoices
    : invoices.filter(i => i.state === filterState);

  const ownerApptCounts = new Map<string, number>();
  for (const a of appointments) {
    const id = String(a.ownerId);
    if (id) ownerApptCounts.set(id, (ownerApptCounts.get(id) || 0) + 1);
  }

  const filteredOwners = owners
    .filter(o => o.archivado !== true && o.name && o.name !== "My Company")
    .filter(o => {
      const q = ownerSearch.trim().toLowerCase();
      if (!q) return true;
      if (o.name.toLowerCase().includes(q)) return true;
      if ((o.phone || "").includes(q)) return true;
      if ((o.contact || "").toLowerCase().includes(q)) return true;
      if (o.pets?.filter(p => p.name.toLowerCase().includes(q)).length > 0) return true;
      return false;
    })
    .sort((a, b) => (ownerApptCounts.get(b.id) || 0) - (ownerApptCounts.get(a.id) || 0))
    .slice(0, 50);

  function resetNewInvoice() {
    setNewInvoiceStep(1);
    setSelectedClientId("");
    setSelectedClientName("");
    setSelectedApptIds([]);
    setOwnerSearch("");
    setOwnerSearchOpen(false);
  }

  function selectClient(o: Owner) {
    setSelectedClientId(String(o.id));
    setSelectedClientName(o.name);
    setOwnerSearch("");
    setOwnerSearchOpen(false);
  }

  function clearClient() {
    setSelectedClientId("");
    setSelectedClientName("");
    setSelectedApptIds([]);
    setOwnerSearch("");
  }

  async function submitNewOwner() {
    const name = newOwnerForm.name.trim();
    const phone = newOwnerForm.phone.trim();
    if (!name) { setOwnerFormError("El nombre es obligatorio."); return; }
    if (!phone) { setOwnerFormError("El teléfono es obligatorio."); return; }
    setSavingOwner(true);
    setOwnerFormError(null);
    try {
      const result = await createContact({
        name,
        phone,
        email: newOwnerForm.email.trim() || undefined,
        vat: newOwnerForm.nif.trim() || undefined,
        street: newOwnerForm.street.trim() || undefined,
        city: newOwnerForm.city.trim() || undefined,
        zip: newOwnerForm.zip.trim() || undefined,
      });
      if (result && result.id) {
        selectClient({ id: String(result.id), name, phone, contact: newOwnerForm.email || "", nif: newOwnerForm.nif || undefined, street: newOwnerForm.street || undefined, city: newOwnerForm.city, zipCode: newOwnerForm.zip, pets: [], since: "", avatar: "" });
        setNewOwnerOpen(false);
        setNewOwnerForm({ name: "", phone: "", email: "", nif: "", street: "", city: "", zip: "" });
        setOwnerFormError(null);
        setNewInvoiceStep(2);
      } else {
        setOwnerFormError("Error al crear el cliente. Inténtalo de nuevo.");
      }
    } catch (e: any) {
      setOwnerFormError(e.message || "Error de conexión.");
    }
    setSavingOwner(false);
  }

  async function handleCreateInvoice() {
    const client = owners.find(o => String(o.id) === selectedClientId) || {
      id: selectedClientId,
      name: selectedClientName,
      phone: "",
      contact: "",
      pets: [],
      since: "",
      avatar: "",
    };
    const appts = appointments.filter(a =>
      selectedApptIds.includes(a.id) && a.status === "Finalizada"
    );
    const allLines: { name: string; price_unit: number }[] = [];
    for (const appt of appts) {
      const { lines } = calculateAppointmentPrice(appt, odooServicios);
      allLines.push(...lines);
    }
    if (!allLines.length) {
      showToast("No hay líneas para facturar.");
      return;
    }
    setLoading(true);
    try {
      const result = await createInvoice({
        partner_id: Number(selectedClientId),
        date: new Date().toISOString().slice(0, 10),
        lines: allLines.filter(l => l.price_unit > 0),
      });
      if (result && result.id) {
        showToast(`Factura ${result.name || `#${result.id}`} creada correctamente.`);
      } else {
        showToast("Factura creada.");
      }
      setShowNewInvoice(false);
      resetNewInvoice();
      loadInvoices();
    } catch (e: any) {
      showToast(`Error al crear factura: ${e.message || "error"}`);
    }
    setLoading(false);
  }

  async function handleValidateInvoice(id: string) {
    setLoading(true);
    try {
      await updateInvoiceState(id, "posted");
      showToast("Factura validada correctamente.");
      loadInvoices(true);
    } catch (e: any) {
      showToast(`Error al validar: ${e.message || "error"}`);
    }
    setLoading(false);
  }

  const stateOptions: { value: InvoiceState | "todas"; label: string }[] = [
    { value: "todas", label: "Todas" },
    { value: "draft", label: "Borrador" },
    { value: "posted", label: "Validada" },
    { value: "paid", label: "Pagada" },
  ];

  const getClientName = (id: string) => {
    const o = owners.find(x => String(x.id) === id);
    return o?.name || selectedClientName || id;
  };

  const getClientPhone = (id: string) => {
    const o = owners.find(x => String(x.id) === id);
    return o?.phone || "";
  };

  const getClientPets = (id: string): Pet[] => {
    const o = owners.find(x => String(x.id) === id);
    return o?.pets || [];
  };

  const formatDate = (d: string) => {
    if (!d) return "—";
    const parts = d.split("-");
    return parts.length === 3 ? `${parts[2]}/${parts[1]}/${parts[0]}` : d;
  };

  const getClientAppointments = () => {
    const client = owners.find(o => String(o.id) === selectedClientId);
    if (!client) return [];
    return appointments.filter(a =>
      String(a.ownerId) === String(client.id) && a.status === "Finalizada"
    );
  };

  function getLinesFromSelected() {
    const allLines: { name: string; price_unit: number }[] = [];
    const appts = appointments.filter(a => selectedApptIds.includes(a.id));
    for (const appt of appts) {
      const { lines } = calculateAppointmentPrice(appt, odooServicios);
      allLines.push(...lines);
    }
    return allLines.filter(l => l.price_unit > 0);
  }

  function renderStepIndicator() {
    const steps = [
      { n: 1, label: "Cliente" },
      { n: 2, label: "Citas" },
      { n: 3, label: "Confirmar" },
    ];
    return (
      <div className="flex items-center justify-center gap-3 mb-5">
        {steps.map((s, i) => {
          const isActive = newInvoiceStep === s.n;
          const isDone = newInvoiceStep > s.n;
          const circleClass = isActive ? "bg-primary text-white" : isDone ? "bg-primary/20 text-primary" : "bg-outline/15 text-outline";
          const labelClass = isActive ? "text-primary font-bold" : isDone ? "text-primary" : "text-outline";
          return (
            <>
              {i > 0 && (
                <div className={`w-6 h-0.5 ${isDone || isActive ? "bg-primary/40" : "bg-outline/20"}`} />
              )}
              <div className="flex flex-col items-center gap-0.5">
                <span className={`w-7 h-7 rounded-full flex items-center justify-center text-[10px] font-bold ${circleClass}`}>
                  {s.n}
                </span>
                <span className={`text-[10px] ${labelClass}`}>{s.label}</span>
              </div>
            </>
          );
        })}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {notification && (
        <div className="fixed top-4 right-4 z-50 bg-surface-container-low rounded-2xl shadow-lg px-5 py-3 text-sm border border-outline-variant/50 animate-in fade-in">
          <div className="flex items-center gap-3">
            <span className="material-symbols-outlined text-base text-secondary">check_circle</span>
            <span className="text-on-surface">{notification}</span>
          </div>
        </div>
      )}

      <div className="flex items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <button
            onClick={onNavigateBack}
            className="p-2 hover:bg-surface-container rounded-full transition-colors cursor-pointer"
          >
            <span className="material-symbols-outlined text-lg">arrow_back</span>
          </button>
          <span className="material-symbols-outlined text-2xl text-primary">receipt</span>
          <h2 className="font-serif text-3xl md:text-5xl text-primary font-bold">Facturación</h2>
        </div>
        <div className="flex items-center gap-3">
          <button
            onClick={() => loadInvoices(true)}
            className="p-2 hover:bg-surface-container rounded-full transition-colors cursor-pointer"
            title="Refrescar"
          >
            <span className="material-symbols-outlined text-lg">refresh</span>
          </button>
          {userRole !== "empleado" && (
            <button
              onClick={() => { setShowNewInvoice(true); resetNewInvoice(); }}
              className="bg-primary hover:bg-primary-dark text-white px-4 py-2.5 rounded-full font-sans text-xs font-bold shadow-sm flex items-center gap-2 cursor-pointer"
            >
              <span className="material-symbols-outlined text-base">add_circle</span>
              <span>Nueva Factura</span>
            </button>
          )}
        </div>
      </div>

      <div className="flex border-b border-outline-variant/30 gap-2 overflow-x-auto whitespace-nowrap scrollbar-none">
        {stateOptions.map(opt => (
          <button
            key={opt.value}
            onClick={() => { setFilterState(opt.value); setSelectedInvoice(null); }}
            className={`px-4 py-2 font-sans text-xs font-extrabold border-b-2 transition-all cursor-pointer shrink-0 ${
              filterState === opt.value
                ? "border-primary text-primary"
                : "border-transparent text-outline hover:text-primary"
            }`}
          >
            {opt.label} ({opt.value === "todas" ? invoices.length : invoices.filter(i => i.state === opt.value).length})
          </button>
        ))}
      </div>

      {loading && !hasLoaded && (
        <div className="text-center py-8 text-on-surface-variant">Cargando facturas...</div>
      )}

      {hasLoaded && filteredInvoices.length === 0 && (
        <div className="text-center py-12">
          <span className="material-symbols-outlined text-4xl text-outline block mb-4">receipt</span>
          <p className="text-on-surface-variant text-sm">No hay facturas en esta categoría.</p>
          {userRole !== "empleado" && (
            <button
              onClick={() => { setShowNewInvoice(true); resetNewInvoice(); }}
              className="mt-4 bg-primary hover:bg-primary-dark text-white px-5 py-2.5 rounded-full text-xs font-bold"
            >
              Crear primera factura
            </button>
          )}
        </div>
      )}

      {filteredInvoices.length > 0 && (
        <div className="grid gap-3">
          {filteredInvoices.map(inv => (
            <div
              key={inv.id}
              onClick={() => setSelectedInvoice(selectedInvoice?.id === inv.id ? null : inv)}
              className={`bg-surface-container-low rounded-2xl p-4 border border-outline-variant/20 cursor-pointer transition-all hover:shadow-sm ${
                selectedInvoice?.id === inv.id ? "ring-1 ring-primary/30" : ""
              }`}
            >
              <div className="flex items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  <span className="material-symbols-outlined text-lg text-on-surface">description</span>
                  <div>
                    <div className="font-bold text-sm text-on-surface">{inv.name || `#${inv.id}`}</div>
                    <div className="text-xs text-on-surface-variant">{inv.partnerName}</div>
                  </div>
                </div>
                <div className="flex items-center gap-2 text-right">
                  <div className="text-xs text-on-surface-variant">{formatDate(inv.invoiceDate)}</div>
                  <div className="font-bold text-sm">{inv.amountTotal.toFixed(2)}€</div>
                  <span className={`px-2 py-0.5 rounded-full text-xs font-semibold border ${INVOICE_STATE_COLORS[inv.state]}`}>
                    {INVOICE_STATE_LABELS[inv.state]}
                  </span>
                </div>
              </div>

              {selectedInvoice?.id === inv.id && (
                <div className="mt-3 pt-3 border-t border-outline-variant/20">
                  <div className="grid grid-cols-3 gap-3 mb-3 text-xs">
                    <div>
                      <span className="text-on-surface-variant block">Base Imponible</span>
                      <span className="font-semibold">{inv.amountUntaxed.toFixed(2)}€</span>
                    </div>
                    <div>
                      <span className="text-on-surface-variant block">IVA (21%)</span>
                      <span className="font-semibold">{inv.amountTax.toFixed(2)}€</span>
                    </div>
                    <div>
                      <span className="text-on-surface-variant block">Total</span>
                      <span className="font-semibold">{inv.amountTotal.toFixed(2)}€</span>
                    </div>
                  </div>
                  <div className="text-xs text-on-surface-variant">
                    {(() => { const o = owners.find(x => String(x.id) === String(inv.partnerId)); return `${inv.partnerName}${o?.nif ? ` · NIF: ${o.nif}` : ""}`; })()}
                  </div>
                  {inv.state === "draft" && (
                    <div className="flex justify-end gap-2 mt-2">
                      <button
                        onClick={(e) => { e.stopPropagation(); handleValidateInvoice(inv.id); }}
                        disabled={loading}
                        className="px-4 py-1.5 rounded-full text-xs font-bold bg-primary text-white"
                      >
                        {loading ? "Validando…" : "✓ Validar factura"}
                      </button>
                    </div>
                  )}
                  {inv.state === "posted" && (
                    <div className="text-xs text-on-surface-variant mt-2 text-center">
                      Factura validada — lista para enviar al cliente.
                    </div>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {invoices.length > 0 && (
        <div className="bg-surface-container-low rounded-2xl p-4 border border-outline-variant/20 mt-4">
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-2">
              <span className="material-symbols-outlined text-lg text-primary">analytics</span>
              <span className="text-sm font-bold text-on-surface">Total facturado</span>
            </div>
            <div className="text-right">
              <div className="text-xs text-on-surface-variant">Base: {invoices.reduce((s, i) => s + (i.state !== "cancel" ? i.amountUntaxed : 0), 0).toFixed(2)}€</div>
              <div className="font-bold text-lg">
                {invoices.reduce((s, i) => s + (i.state !== "cancel" ? i.amountTotal : 0), 0).toFixed(2)}€
              </div>
            </div>
          </div>
        </div>
      )}

      {showNewInvoice && (
        <div className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4" onClick={() => { setShowNewInvoice(false); resetNewInvoice(); }}>
          <div className="bg-white rounded-3xl shadow-xl w-full max-w-5xl min-h-[28rem] max-h-[95vh] overflow-y-auto p-6 md:p-8" onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-lg font-bold text-on-surface">Nueva Factura</h3>
              <button
                onClick={() => { setShowNewInvoice(false); resetNewInvoice(); }}
                className="p-2 hover:bg-surface-container rounded-full cursor-pointer"
              >
                <span className="material-symbols-outlined text-lg">close</span>
              </button>
            </div>

            {renderStepIndicator()}

            {/* STEP 1: Buscar/Seleccionar Cliente */}
            {newInvoiceStep === 1 && (
              <div className="space-y-3">
                {!selectedClientId ? (
                  <>
                    <div className="flex items-center justify-between">
                      <label className="text-xs font-bold text-on-surface block">Seleccionar cliente</label>
                      <button
                        type="button"
                        onClick={() => { setNewOwnerOpen(true); setOwnerFormError(null); }}
                        className="text-xs font-bold text-primary hover:text-secondary cursor-pointer flex items-center gap-1"
                      >
                        <span className="material-symbols-outlined text-sm">person_add</span> Nuevo cliente
                      </button>
                    </div>
                    <div className="relative">
                      <div className="flex items-center gap-2 px-4 py-2.5 border border-outline-variant rounded-full text-xs bg-white">
                        <span className="material-symbols-outlined text-sm text-outline">search</span>
                        <input
                          value={ownerSearch}
                          onChange={e => { setOwnerSearch(e.target.value); setOwnerSearchOpen(true); }}
                          onFocus={() => setOwnerSearchOpen(true)}
                          placeholder="Buscar por nombre, teléfono o mascota…"
                          className="w-full bg-transparent text-on-surface focus:outline-none"
                        />
                      </div>
                      {ownerSearchOpen && (
                        <div className="absolute z-20 mt-1 w-full bg-white border border-outline-variant/20 rounded-2xl shadow-lg max-h-56 overflow-y-auto">
                          {filteredOwners.length === 0 ? (
                            <p className="text-xs text-outline italic px-4 py-3">Sin coincidencias. Usa "Nuevo cliente".</p>
                          ) : (
                            filteredOwners.map(o => (
                              <button
                                key={o.id}
                                type="button"
                                onMouseDown={e => e.preventDefault()}
                                onClick={() => selectClient(o)}
                                className="w-full text-left px-4 py-2.5 hover:bg-ivory-base/60 text-xs text-on-surface border-b border-outline-variant/10"
                              >
                                <span className="font-semibold">{o.name}</span>
                                {o.phone && <span className="text-outline"> · {o.phone}</span>}
                                {o.pets && o.pets.length > 0 && (
                                  <span className="text-outline/60"> · {o.pets.map(p => p.name).join(", ")}</span>
                                )}
                              </button>
                            ))
                          )}
                        </div>
                      )}
                    </div>
                  </>
                ) : (
                  <div className="bg-primary/5 border border-primary/20 rounded-2xl p-3">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <span className="material-symbols-outlined text-lg text-primary">person</span>
                        <div>
                          <div className="text-xs font-bold text-on-surface">{selectedClientName}</div>
                          <div className="text-xs text-on-surface-variant">{getClientPhone(selectedClientId)}</div>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={clearClient}
                        className="text-warm-terracotta hover:bg-warm-terracotta/10 rounded-full p-1.5 cursor-pointer"
                      >
                        <span className="material-symbols-outlined text-sm">close</span>
                      </button>
                    </div>
                    {getClientPets(selectedClientId).length > 0 && (
                      <div className="text-xs text-on-surface-variant mt-1.5">
                        Mascotas: {getClientPets(selectedClientId).map(p => p.name).join(", ")}
                      </div>
                    )}
                  </div>
                )}

                <div className="flex justify-end gap-2 mt-4">
                  <button
                    onClick={() => { setShowNewInvoice(false); resetNewInvoice(); }}
                    className="px-4 py-2 rounded-full text-xs border border-outline-variant/40 font-sans"
                  >Cancelar</button>
                  <button
                    disabled={!selectedClientId}
                    onClick={() => setNewInvoiceStep(2)}
                    className={`px-5 py-2.5 rounded-full text-xs font-bold ${selectedClientId ? "bg-primary text-white" : "bg-outline/20 text-outline"}`}
                  >Continuar</button>
                </div>
              </div>
            )}

            {/* STEP 2: Seleccionar Citas */}
            {newInvoiceStep === 2 && (
              <div className="space-y-3">
                <p className="text-xs text-on-surface-variant mb-2">
                  Citas finalizadas de <b>{getClientName(selectedClientId)}</b>:
                </p>
                {getClientAppointments().length === 0 && (
                  <div className="flex items-center justify-center gap-3 py-6 text-on-surface-variant text-sm">
                    <span className="material-symbols-outlined text-lg text-outline">calendar_month</span>
                    <span>Este cliente no tiene citas finalizadas.</span>
                  </div>
                )}
                {getClientAppointments().map(appt => {
                  const { total } = calculateAppointmentPrice(appt, odooServicios);
                  return (
                    <label
                      key={appt.id}
                      className={`flex items-center gap-3 p-3 rounded-xl border border-outline-variant/20 cursor-pointer transition-all ${
                        selectedApptIds.includes(appt.id) ? "bg-primary/10 ring-1 ring-primary/30" : "bg-surface-container-low"
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={selectedApptIds.includes(appt.id)}
                        onChange={e => {
                          if (e.target.checked) {
                            setSelectedApptIds([...selectedApptIds, appt.id]);
                          } else {
                            setSelectedApptIds(selectedApptIds.filter(id => id !== appt.id));
                          }
                        }}
                        className="accent-primary"
                      />
                      <div className="flex items-center gap-2">
                        <span className="material-symbols-outlined text-base text-on-surface">pets</span>
                      </div>
                      <div className="flex-1">
                        <div className="text-xs font-bold">{appt.dogName} · {appt.service}</div>
                        <div className="text-xs text-on-surface-variant">{appt.date} {appt.rawTime} · {appt.duracionTotalMin || "?"}min</div>
                      </div>
                      <div className="text-right text-xs font-bold">{total.toFixed(2)}€</div>
                    </label>
                  );
                })}
                <div className="flex justify-end gap-2 mt-4">
                  <button
                    onClick={() => setNewInvoiceStep(1)}
                    className="px-4 py-2 rounded-full text-xs border border-outline-variant/40 font-sans"
                  >Atrás</button>
                  <button
                    disabled={selectedApptIds.length === 0}
                    onClick={() => setNewInvoiceStep(3)}
                    className={`px-5 py-2.5 rounded-full text-xs font-bold ${selectedApptIds.length > 0 ? "bg-primary text-white" : "bg-outline/20 text-outline"}`}
                  >
                    Continuar ({selectedApptIds.length})
                  </button>
                </div>
              </div>
            )}

            {/* STEP 3: Confirmar */}
            {newInvoiceStep === 3 && (
              <div className="space-y-3">
                <div className="bg-surface-container rounded-xl p-4 border border-outline-variant/20">
                  <div className="flex items-center gap-2 mb-2">
                    <span className="material-symbols-outlined text-base text-primary">person</span>
                    <span className="text-xs font-bold">{getClientName(selectedClientId)}</span>
                    <span className="text-xs text-on-surface-variant">· {new Date().toISOString().slice(0, 10)}</span>
                  </div>

                  <table className="w-full text-xs mt-2">
                    <thead>
                      <tr className="text-on-surface-variant border-b border-outline-variant/20">
                        <th className="text-left py-1.5 pl-2">Concepto</th>
                        <th className="text-right py-1.5 pr-2">Importe</th>
                      </tr>
                    </thead>
                    <tbody>
                      {getLinesFromSelected().map(line => (
                        <tr key={line.name} className="border-b border-outline-variant/10">
                          <td className="py-1.5 pl-2">{line.name}</td>
                          <td className="text-right py-1.5 pr-2 font-semibold">{line.price_unit.toFixed(2)}€</td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot>
                      {(() => {
                        const lines = getLinesFromSelected();
                        const total = lines.reduce((s, l) => s + l.price_unit, 0);
                        return (
                          <>
                            <tr className="border-b border-outline-variant/10 bg-surface-container-low">
                              <td className="py-1.5 pl-2 font-medium">Base Imponible</td>
                              <td className="text-right py-1.5 pr-2">{total.toFixed(2)}€</td>
                            </tr>
                            <tr className="border-b border-outline-variant/10 bg-surface-container-low">
                              <td className="py-1.5 pl-2 font-medium">IVA 21%</td>
                              <td className="text-right py-1.5 pr-2">{(total * 0.21).toFixed(2)}€</td>
                            </tr>
                            <tr className="font-bold bg-primary/5">
                              <td className="py-2 pl-2">Total</td>
                              <td className="text-right py-2 pr-2 text-primary">{(total * 1.21).toFixed(2)}€</td>
                            </tr>
                          </>
                        );
                      })()}
                    </tfoot>
                  </table>
                </div>
                <div className="flex justify-end gap-2 mt-4">
                  <button
                    onClick={() => setNewInvoiceStep(2)}
                    className="px-4 py-2 rounded-full text-xs border border-outline-variant/40 font-sans"
                  >Atrás</button>
                  <button
                    onClick={handleCreateInvoice}
                    disabled={loading}
                    className={`px-5 py-2.5 rounded-full text-xs font-bold ${loading ? "bg-outline/20 text-outline" : "bg-primary text-white"}`}
                  >
                    {loading ? "Creando factura…" : "Crear factura"}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Modal Nuevo Cliente */}
      {newOwnerOpen && (
        <div className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl w-full max-w-md p-6 shadow-xl">
            <h3 className="text-lg font-bold text-on-surface mb-4">Nuevo cliente</h3>
            <div className="space-y-3">
              <div className="space-y-1">
                <label className="text-xs font-bold text-on-surface pl-1 block">Nombre *</label>
                <input value={newOwnerForm.name} onChange={e => setNewOwnerForm(f => ({ ...f, name: e.target.value }))} placeholder="Nombre y apellidos" className="w-full px-4 py-2 border border-outline-variant rounded-full text-xs text-on-surface focus:outline-none focus:border-primary" />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-bold text-on-surface pl-1 block">Teléfono *</label>
                <input value={newOwnerForm.phone} onChange={e => setNewOwnerForm(f => ({ ...f, phone: e.target.value }))} placeholder="Ej. 612901234" className="w-full px-4 py-2 border border-outline-variant rounded-full text-xs text-on-surface focus:outline-none focus:border-primary" />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-bold text-on-surface pl-1 block">Email</label>
                <input value={newOwnerForm.email} onChange={e => setNewOwnerForm(f => ({ ...f, email: e.target.value }))} placeholder="cliente@correo.com" className="w-full px-4 py-2 border border-outline-variant rounded-full text-xs text-on-surface focus:outline-none focus:border-primary" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-xs font-bold text-on-surface pl-1 block">NIF / CIF</label>
                  <input value={newOwnerForm.nif} onChange={e => setNewOwnerForm(f => ({ ...f, nif: e.target.value }))} placeholder="Ej. 12345678Z" className="w-full px-3 py-2 border border-outline-variant rounded-full text-xs text-on-surface focus:outline-none focus:border-primary" />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-bold text-on-surface pl-1 block">Dirección</label>
                  <input value={newOwnerForm.street} onChange={e => setNewOwnerForm(f => ({ ...f, street: e.target.value }))} placeholder="Ej. Calle Mayor 12" className="w-full px-3 py-2 border border-outline-variant rounded-full text-xs text-on-surface focus:outline-none focus:border-primary" />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-xs font-bold text-on-surface pl-1 block">Ciudad</label>
                  <input value={newOwnerForm.city} onChange={e => setNewOwnerForm(f => ({ ...f, city: e.target.value }))} className="w-full px-3 py-2 border border-outline-variant rounded-full text-xs text-on-surface focus:outline-none focus:border-primary" />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-bold text-on-surface pl-1 block">Código Postal</label>
                  <input value={newOwnerForm.zip} onChange={e => setNewOwnerForm(f => ({ ...f, zip: e.target.value }))} className="w-full px-3 py-2 border border-outline-variant rounded-full text-xs text-on-surface focus:outline-none focus:border-primary" />
                </div>
              </div>
              {ownerFormError && <p className="text-xs font-semibold text-warm-terracotta">{ownerFormError}</p>}
              <div className="flex justify-end gap-3 pt-3">
                <button
                  type="button"
                  onClick={() => { setNewOwnerOpen(false); setOwnerFormError(null); }}
                  className="px-5 py-2 bg-white border border-outline-variant/30 text-primary font-sans text-xs font-bold rounded-full cursor-pointer"
                >Cancelar</button>
                <button
                  type="button"
                  onClick={submitNewOwner}
                  disabled={savingOwner}
                  className="px-5 py-2 bg-primary text-white font-sans text-xs font-bold rounded-full cursor-pointer disabled:opacity-50"
                >
                  {savingOwner ? "Guardando…" : "Guardar y seleccionar"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}