import React, { useState, useRef, useEffect } from "react";
import { ChatThread, ChatMessage, ConversationStatus, ConversationPriority, WhatsappTemplate, WhatsappTemplateComponent } from "../types";
import * as chatwootService from "../services/chatwootService";

const CHANNEL_COLORS: Record<string, string> = {
  WhatsApp: "bg-green-100 text-green-700",
  Instagram: "bg-pink-100 text-pink-700",
  Facebook: "bg-blue-100 text-blue-700",
  Web: "bg-stone-200 text-stone-700",
  Gmail: "bg-red-100 text-red-600",
};

const STATUS_LABELS: Record<ConversationStatus, string> = {
  open: "Abierta",
  pending: "Pendiente",
  resolved: "Resuelta",
  snoozed: "Pospuesta",
};

const STATUS_STYLES: Record<ConversationStatus, string> = {
  open: "bg-blue-50 text-blue-700 border-blue-200",
  pending: "bg-amber-50 text-amber-700 border-amber-200",
  resolved: "bg-green-50 text-green-700 border-green-200",
  snoozed: "bg-violet-50 text-violet-700 border-violet-200",
};

const PRIORITY_LABELS: Record<ConversationPriority, string> = {
  urgent: "Urgente",
  high: "Alta",
  medium: "Media",
  low: "Baja",
};

const PRIORITY_DOT: Record<ConversationPriority, string> = {
  urgent: "bg-red-500",
  high: "bg-orange-500",
  medium: "bg-yellow-500",
  low: "bg-blue-400",
};

function getInitial(name?: string): string {
  const trimmed = (name || "C").trim();
  return trimmed.charAt(0).toUpperCase();
}

function channelKey(channel: string): keyof typeof CHANNEL_COLORS {
  const lower = channel.toLowerCase();
  if (lower === "whatsapp") return "WhatsApp";
  if (lower === "instagram") return "Instagram";
  if (lower === "facebook") return "Facebook";
  if (lower === "gmail") return "Gmail";
  return "Web";
}

function extractPlaceholders(text: string): string[] {
  const out: string[] = [];
  const re = /\{\{(\d+)\}\}/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text || "")) !== null) {
    if (!out.includes(m[1])) out.push(m[1]);
  }
  return out;
}

function templateBody(t: WhatsappTemplate): string {
  const c = t.components.find((c) => (c.type || "").toUpperCase() === "BODY");
  return (c && c.text) || "";
}

function templateHeader(t: WhatsappTemplate): WhatsappTemplateComponent | undefined {
  return t.components.find((c) => (c.type || "").toUpperCase() === "HEADER");
}

function templateButtons(t: WhatsappTemplate) {
  const c = t.components.find((c) => (c.type || "").toUpperCase() === "BUTTONS" || (c.type || "").toUpperCase() === "BUTTON");
  return (c && c.buttons) || [];
}

interface TemplateVar {
  key: string;
  label: string;
  kind: "body" | "header" | "media" | "button";
  index?: number;
}

function collectTemplateVars(t: WhatsappTemplate): TemplateVar[] {
  const vars: TemplateVar[] = [];
  extractPlaceholders(templateBody(t)).forEach((n) =>
    vars.push({ key: n, label: `Variable ${n} del mensaje`, kind: "body" })
  );
  const header = templateHeader(t);
  if (header) {
    const fmt = (header.format || "").toUpperCase();
    if (fmt === "TEXT") {
      extractPlaceholders(header.text || "").forEach((n) =>
        vars.push({ key: `h_${n}`, label: `Título ${n}`, kind: "header" })
      );
    } else if (["IMAGE", "VIDEO", "DOCUMENT"].includes(fmt)) {
      vars.push({ key: "media_url", label: "URL del archivo de cabecera", kind: "media" });
    }
  }
  templateButtons(t).forEach((b, i) => {
    const bt = (b.type || "").toUpperCase();
    if (bt === "COPY_CODE") {
      vars.push({ key: `btn_${i}`, label: "Código del botón", kind: "button", index: i });
    } else if (bt === "URL" && b.url && /\{\{/.test(b.url)) {
      vars.push({ key: `btn_${i}`, label: "Parámetro del botón", kind: "button", index: i });
    }
  });
  return vars;
}

function renderTemplateContent(t: WhatsappTemplate, values: Record<string, string>): string {
  return templateBody(t).replace(/\{\{(\d+)\}\}/g, (_, n) =>
    values[n] !== undefined ? values[n] : `{{${n}}}`
  );
}

function buildProcessedParams(t: WhatsappTemplate, values: Record<string, string>): Record<string, unknown> {
  const pp: Record<string, unknown> = {};

  const bodyVars = extractPlaceholders(templateBody(t));
  if (bodyVars.length) {
    const body: Record<string, string> = {};
    bodyVars.forEach((n) => {
      body[n] = values[n] || "";
    });
    pp.body = body;
  }

  const header = templateHeader(t);
  if (header) {
    const fmt = (header.format || "").toUpperCase();
    if (fmt === "TEXT") {
      const hv = extractPlaceholders(header.text || "");
      if (hv.length) {
        const h: Record<string, string> = {};
        hv.forEach((n) => {
          h[n] = values[`h_${n}`] || "";
        });
        pp.header = h;
      }
    } else if (["IMAGE", "VIDEO", "DOCUMENT"].includes(fmt)) {
      const url = values.media_url;
      if (url) pp.header = { media_url: url, media_type: fmt.toLowerCase() };
    }
  }

  const btnParams: { type: string; parameter: string }[] = [];
  templateButtons(t).forEach((b, i) => {
    const bt = (b.type || "").toUpperCase();
    if (bt === "COPY_CODE") {
      btnParams.push({ type: "copy_code", parameter: values[`btn_${i}`] || "" });
    } else if (bt === "URL" && b.url && /\{\{/.test(b.url)) {
      btnParams.push({ type: "url", parameter: values[`btn_${i}`] || "" });
    }
  });
  if (btnParams.length) pp.buttons = btnParams;

  return pp;
}

const TEMPLATE_STATUS_LABELS: Record<string, string> = {
  APPROVED: "Aprobada",
  PENDING: "Pendiente",
  REJECTED: "Rechazada",
  PAUSED: "Pausada",
  DISABLED: "Deshabilitada",
  IN_APPEAL: "En apelación",
};

const TEMPLATE_STATUS_STYLES: Record<string, string> = {
  APPROVED: "bg-green-100 text-green-700",
  PENDING: "bg-amber-100 text-amber-700",
  REJECTED: "bg-red-100 text-red-700",
  PAUSED: "bg-stone-200 text-stone-600",
  DISABLED: "bg-stone-200 text-stone-600",
  IN_APPEAL: "bg-blue-100 text-blue-700",
};

function ContactAvatar({
  name,
  avatarUrl,
  channel,
  size = "md",
}: {
  name?: string;
  avatarUrl?: string;
  channel: string;
  size?: "sm" | "md";
}) {
  const sizeClass = size === "sm" ? "w-12 h-12 text-base" : "w-14 h-14 text-lg";
  if (avatarUrl) {
    return (
      <img
        alt={name || "contacto"}
        className={`${sizeClass} rounded-2xl object-cover shadow-xs border border-stone-100`}
        src={avatarUrl}
        referrerPolicy="no-referrer"
      />
    );
  }
  return (
    <div
      className={`${sizeClass} rounded-2xl flex items-center justify-center shadow-xs border border-stone-100 font-serif font-bold ${CHANNEL_COLORS[channelKey(channel)] || CHANNEL_COLORS.Web}`}
    >
      {getInitial(name)}
    </div>
  );
}

interface MessagingViewProps {
  chatThreads: ChatThread[];
  onUpdateThreads: React.Dispatch<React.SetStateAction<ChatThread[]>>;
  activeChatId: string | null;
  setActiveChatId: (id: string | null) => void;
}

function messagesEqual(a: ChatMessage[], b: ChatMessage[]) {
  if (a.length !== b.length) return false;
  return a.every((m, i) => m.id === b[i].id && m.text === b[i].text);
}

export function MessagingView({
  chatThreads,
  onUpdateThreads,
  activeChatId,
  setActiveChatId,
}: MessagingViewProps) {
  const [filter, setFilter] = useState<"Todos" | "WhatsApp" | "Instagram" | "Facebook" | "Web" | "Gmail" | string>("Todos");
  const [statusFilters, setStatusFilters] = useState<ConversationStatus[]>([]);
  const [priorityFilters, setPriorityFilters] = useState<ConversationPriority[]>([]);
  const [showUnreadOnly, setShowUnreadOnly] = useState<boolean>(false);
  const [showFilters, setShowFilters] = useState<boolean>(false);
  const [inputText, setInputText] = useState<string>("");
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [showSearch, setShowSearch] = useState<boolean>(false);
  const [isSending, setIsSending] = useState<boolean>(false);
  const [sendError, setSendError] = useState<string>("");
  const [openMenu, setOpenMenu] = useState<null | "status" | "priority" | "snooze">(null);
  const [confirmDelete, setConfirmDelete] = useState<boolean>(false);
  const [customSnooze, setCustomSnooze] = useState<string>("");
  const [cannedResponses, setCannedResponses] = useState<chatwootService.CannedResponse[]>([]);
  const [isSendingAttachment, setIsSendingAttachment] = useState<boolean>(false);
  const [replyingTo, setReplyingTo] = useState<{ id: string; text: string } | null>(null);
  const [confirmMessageDeleteId, setConfirmMessageDeleteId] = useState<string | null>(null);

  const [showCannedPicker, setShowCannedPicker] = useState<boolean>(false);
  const [showTemplatesConfig, setShowTemplatesConfig] = useState<boolean>(false);
  const [configTab, setConfigTab] = useState<"canned" | "whatsapp">("canned");
  const [whatsappTemplates, setWhatsappTemplates] = useState<WhatsappTemplate[]>([]);
  const [templatesLoaded, setTemplatesLoaded] = useState<boolean>(false);
  const [showTemplatePicker, setShowTemplatePicker] = useState<boolean>(false);
  const [selectedTemplate, setSelectedTemplate] = useState<WhatsappTemplate | null>(null);
  const [templateValues, setTemplateValues] = useState<Record<string, string>>({});
  const [isSendingTemplate, setIsSendingTemplate] = useState<boolean>(false);
  const [templateError, setTemplateError] = useState<string>("");
  const [cannedForm, setCannedForm] = useState<{ mode: "create" | "edit"; id?: string; shortCode: string; content: string } | null>(null);
  const [cannedBusy, setCannedBusy] = useState<boolean>(false);
  const [cannedError, setCannedError] = useState<string>("");
  const [confirmCannedDeleteId, setConfirmCannedDeleteId] = useState<string | null>(null);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const filterRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const cannedPickerRef = useRef<HTMLDivElement>(null);
  const activeChatIdRef = useRef<string | null>(activeChatId);
  activeChatIdRef.current = activeChatId;

  // Close menus on outside click
  useEffect(() => {
    if (!openMenu) return;
    const onDoc = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setOpenMenu(null);
        setConfirmDelete(false);
      }
    };
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, [openMenu]);

  // Close filter popup on outside click
  useEffect(() => {
    if (!showFilters) return;
    const onDoc = (e: MouseEvent) => {
      if (filterRef.current && !filterRef.current.contains(e.target as Node)) {
        setShowFilters(false);
      }
    };
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, [showFilters]);

  // Close canned responses picker on outside click
  useEffect(() => {
    if (!showCannedPicker) return;
    const onDoc = (e: MouseEvent) => {
      if (cannedPickerRef.current && !cannedPickerRef.current.contains(e.target as Node)) {
        setShowCannedPicker(false);
      }
    };
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, [showCannedPicker]);

  // Load canned responses once on mount
  useEffect(() => {
    let active = true;
    chatwootService.listCannedResponses().then((items) => {
      if (active) setCannedResponses(items);
    });
    return () => {
      active = false;
    };
  }, []);

  // Inbox poll: refresh conversation list every 10s, preserving loaded messages.
  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const incoming = await chatwootService.listConversations();
        if (!active) return;
        onUpdateThreads((prev) => {
          const prevById = new Map<string, ChatThread>();
          prev.forEach((t) => prevById.set(t.id, t));
          return incoming.map((t) => {
            const prevThread = prevById.get(t.id);
            const isOpen = activeChatIdRef.current === t.id;
            return {
              ...t,
              unread: isOpen ? false : t.unread,
              messages: prevThread && prevThread.messages.length > 0 ? prevThread.messages : t.messages,
            };
          });
        });
      } catch (err) {
        console.warn("[MessagingView] Inbox poll failed:", err);
      }
    };
    load();
    const interval = setInterval(load, 3000);
    return () => {
      active = false;
      clearInterval(interval);
    };
  }, [onUpdateThreads]);

  const activeThread = chatThreads.find((t) => t.id === activeChatId) || null;

  // Active conversation messages poll: refresh every 3s while a thread is open.
  useEffect(() => {
    if (!activeChatId) return;
    let active = true;
    const load = async () => {
      try {
        const fetched = await chatwootService.listMessages(activeChatId);
        if (!active) return;
        onUpdateThreads((prev) =>
          prev.map((t) => {
            if (t.id !== activeChatId) return t;
            if (messagesEqual(t.messages, fetched)) return t;
            return { ...t, messages: fetched };
          })
        );
      } catch (err) {
        console.warn("[MessagingView] Messages poll failed:", err);
      }
    };
    load();
    const interval = setInterval(load, 3000);
    return () => {
      active = false;
      clearInterval(interval);
    };
  }, [activeChatId, onUpdateThreads]);

  // Auto scroll to bottom of messages
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [activeThread?.messages]);

  // Mark active thread as read locally when opening
  useEffect(() => {
    if (!activeThread || !activeThread.unread) return;
    onUpdateThreads((prev) =>
      prev.map((t) => (t.id === activeThread.id ? { ...t, unread: false } : t))
    );
  }, [activeChatId]);

  const filteredThreads = chatThreads.filter((t) => {
    const matchesChannel = filter === "Todos" ? true : t.channel.toLowerCase() === filter.toLowerCase();
    const matchesStatus = statusFilters.length === 0 ? true : statusFilters.includes(t.status as ConversationStatus);
    const matchesPriority = priorityFilters.length === 0 ? true : !!t.priority && priorityFilters.includes(t.priority);
    const matchesUnread = showUnreadOnly ? t.unread : true;
    const contact = t.contactName || t.ownerName || "";
    const matchesSearch =
      searchQuery.trim() === ""
        ? true
        : contact.toLowerCase().includes(searchQuery.toLowerCase()) ||
          t.lastMessageText.toLowerCase().includes(searchQuery.toLowerCase());
    return matchesChannel && matchesStatus && matchesPriority && matchesUnread && matchesSearch;
  });

  const countByChannel = (channelName: string) => {
    if (channelName === "Todos") return chatThreads.length;
    return chatThreads.filter((t) => t.channel.toLowerCase() === channelName.toLowerCase()).length;
  };

  const activeFilterCount =
    statusFilters.length + priorityFilters.length + (showUnreadOnly ? 1 : 0);

  const unreadCount = chatThreads.filter((t) => t.unread).length;

  const toggleStatusFilter = (s: ConversationStatus) => {
    setStatusFilters((prev) => (prev.includes(s) ? prev.filter((x) => x !== s) : [...prev, s]));
  };
  const togglePriorityFilter = (p: ConversationPriority) => {
    setPriorityFilters((prev) => (prev.includes(p) ? prev.filter((x) => x !== p) : [...prev, p]));
  };
  const clearFilters = () => {
    setStatusFilters([]);
    setPriorityFilters([]);
    setShowUnreadOnly(false);
  };

  const getThreadHashId = (id: string, channel: string) => {
    const num = id.replace(/\D/g, "") || "0";
    const ch = channel.toLowerCase();
    if (ch === "whatsapp") return `#W-${num}`;
    if (ch === "instagram") return `#I-${num}`;
    if (ch === "facebook") return `#F-${num}`;
    if (ch === "gmail") return `#G-${num}`;
    return `#WB-${num}`;
  };

  const resolveReplyText = (replyToId: string | number) => {
    const parent = chatThreads
      .find((t) => t.id === activeChatId)
      ?.messages.find((m) => String(m.externalId ?? m.id) === String(replyToId));
    if (!parent) return "mensaje";
    if (parent.deleted) return "mensaje eliminado";
    if (parent.text) return parent.text;
    if (parent.attachments && parent.attachments.length) return "Adjunto";
    return "mensaje";
  };

  const handleSendMessage = async () => {
    const textToSend = inputText.trim();
    if (!textToSend || !activeThread || isSending) return;

    setInputText("");
    setIsSending(true);
    setSendError("");
    const replyRef = replyingTo;
    setReplyingTo(null);
    try {
      await chatwootService.sendMessage(activeThread.id, textToSend, replyRef?.id);
      const fetched = await chatwootService.listMessages(activeThread.id);
      onUpdateThreads((prev) =>
        prev.map((t) =>
          t.id === activeThread.id
            ? { ...t, messages: fetched, lastMessageText: textToSend, lastMessageTime: "Ahora" }
            : t
        )
      );
    } catch (err) {
      console.error("[MessagingView] Error sending message:", err);
      setInputText(textToSend);
      if (replyRef) setReplyingTo(replyRef);
      setSendError(err instanceof Error ? err.message : "No se pudo enviar el mensaje.");
    } finally {
      setIsSending(false);
    }
  };

  const handleAttachClick = () => {
    fileInputRef.current?.click();
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files && e.target.files[0];
    e.target.value = "";
    if (!file || !activeThread || isSendingAttachment) return;
    setIsSendingAttachment(true);

    const previewType: "image" | "video" | "file" = file.type.startsWith("image")
      ? "image"
      : file.type.startsWith("video")
      ? "video"
      : "file";
    const previewUrl = URL.createObjectURL(file);
    const pendingMsg: ChatMessage = {
      id: `pending_${Date.now()}`,
      sender: "me",
      text: "",
      time: "",
      pending: true,
      previewUrl,
      previewType,
    };

    // Insert optimistic preview bubble immediately
    onUpdateThreads((prev) =>
      prev.map((t) => (t.id === activeThread.id ? { ...t, messages: [...t.messages, pendingMsg] } : t))
    );

    try {
      await chatwootService.sendAttachment(activeThread.id, file);
      const fetched = await chatwootService.listMessages(activeThread.id);
      onUpdateThreads((prev) =>
        prev.map((t) => (t.id === activeThread.id ? { ...t, messages: fetched } : t))
      );
    } catch (err) {
      console.error("[MessagingView] Error sending attachment:", err);
      onUpdateThreads((prev) =>
        prev.map((t) =>
          t.id === activeThread.id ? { ...t, messages: t.messages.filter((m) => m.id !== pendingMsg.id) } : t
        )
      );
      setSendError(err instanceof Error ? err.message : "No se pudo enviar el archivo.");
    } finally {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
      setIsSendingAttachment(false);
    }
  };

  const insertCanned = (content: string) => {
    setInputText(content);
    setSendError("");
  };

  const startReply = (msg: ChatMessage) => {
    if (msg.deleted || msg.failed) return;
    const preview = msg.text || (msg.attachments && msg.attachments.length ? "Adjunto" : "Mensaje");
    setReplyingTo({ id: msg.id, text: preview });
  };

  const handleDeleteMessage = async (msgId: string) => {
    if (!activeThread) return;
    if (confirmMessageDeleteId !== msgId) {
      setConfirmMessageDeleteId(msgId);
      window.setTimeout(() => setConfirmMessageDeleteId((cur) => (cur === msgId ? null : cur)), 4000);
      return;
    }
    try {
      await chatwootService.deleteMessage(activeThread.id, msgId);
      const fetched = await chatwootService.listMessages(activeThread.id);
      onUpdateThreads((prev) =>
        prev.map((t) => (t.id === activeThread.id ? { ...t, messages: fetched } : t))
      );
      setConfirmMessageDeleteId(null);
    } catch (err) {
      console.error("[MessagingView] Error deleting message:", err);
      setConfirmMessageDeleteId(null);
    }
  };

  const updateStatus = async (status: ConversationStatus, snoozedUntil?: number) => {
    if (!activeThread) return;
    setOpenMenu(null);
    try {
      await chatwootService.updateConversationStatus(activeThread.id, status, snoozedUntil);
      onUpdateThreads((prev) =>
        prev.map((t) =>
          t.id === activeThread.id
            ? { ...t, status, resolved: status === "resolved", snoozedUntil: snoozedUntil ? String(snoozedUntil) : null }
            : t
        )
      );
    } catch (err) {
      console.error("[MessagingView] Error updating status:", err);
    }
  };

  const updatePriority = async (priority: ConversationPriority | null) => {
    if (!activeThread) return;
    setOpenMenu(null);
    try {
      await chatwootService.updateConversationPriority(activeThread.id, priority);
      onUpdateThreads((prev) =>
        prev.map((t) => (t.id === activeThread.id ? { ...t, priority } : t))
      );
    } catch (err) {
      console.error("[MessagingView] Error updating priority:", err);
    }
  };

  const handleDelete = async () => {
    if (!activeThread) return;
    if (!confirmDelete) {
      setConfirmDelete(true);
      window.setTimeout(() => setConfirmDelete(false), 4000);
      return;
    }
    try {
      await chatwootService.deleteConversation(activeThread.id);
      onUpdateThreads((prev) => prev.filter((t) => t.id !== activeThread.id));
      setActiveChatId(null);
      setConfirmDelete(false);
      setOpenMenu(null);
    } catch (err) {
      console.error("[MessagingView] Error deleting conversation:", err);
      setConfirmDelete(false);
    }
  };

  const snoozePresets = (): { label: string; value: number | undefined }[] => {
    const now = new Date();
    return [
      { label: "Hasta la siguiente respuesta", value: undefined },
      {
        label: "Hasta mañana",
        value: Math.floor(
          (() => {
            const d = new Date(now);
            d.setDate(d.getDate() + 1);
            d.setHours(9, 0, 0, 0);
            return d.getTime();
          })() / 1000
        ),
      },
      {
        label: "Próxima semana",
        value: Math.floor(
          (() => {
            const d = new Date(now);
            d.setDate(d.getDate() + 7);
            return d.getTime();
          })() / 1000
        ),
      },
      {
        label: "Próximo mes",
        value: Math.floor(
          (() => {
            const d = new Date(now);
            d.setMonth(d.getMonth() + 1);
            return d.getTime();
          })() / 1000
        ),
      },
    ];
  };

  const applyCustomSnooze = async () => {
    if (!customSnooze) return;
    const ts = Math.floor(new Date(customSnooze).getTime() / 1000);
    await updateStatus("snoozed", ts);
    setCustomSnooze("");
  };

  const refreshCanned = async () => {
    const items = await chatwootService.listCannedResponses();
    setCannedResponses(items);
  };

  const loadTemplates = async () => {
    const items = await chatwootService.listWhatsappTemplates();
    setWhatsappTemplates(items);
    setTemplatesLoaded(true);
  };

  const openConfig = (tab: "canned" | "whatsapp" = "canned") => {
    setConfigTab(tab);
    setShowTemplatesConfig(true);
    if (tab === "whatsapp" && !templatesLoaded) loadTemplates();
  };

  const openCannedCreate = () => {
    setCannedForm({ mode: "create", shortCode: "", content: "" });
    setCannedError("");
  };

  const openCannedEdit = (c: chatwootService.CannedResponse) => {
    setCannedForm({ mode: "edit", id: c.id, shortCode: c.shortCode, content: c.content });
    setCannedError("");
  };

  const submitCanned = async () => {
    if (!cannedForm || cannedBusy) return;
    const sc = cannedForm.shortCode.trim();
    const content = cannedForm.content.trim();
    if (!sc || !content) {
      setCannedError("Indica el código y el contenido.");
      return;
    }
    setCannedBusy(true);
    setCannedError("");
    try {
      if (cannedForm.mode === "create") {
        await chatwootService.createCannedResponse(sc, content);
      } else if (cannedForm.id) {
        await chatwootService.updateCannedResponse(cannedForm.id, sc, content);
      }
      await refreshCanned();
      setCannedForm(null);
    } catch (err) {
      setCannedError(err instanceof Error ? err.message : "No se pudo guardar.");
    } finally {
      setCannedBusy(false);
    }
  };

  const handleDeleteCanned = async (id: string) => {
    if (confirmCannedDeleteId !== id) {
      setConfirmCannedDeleteId(id);
      window.setTimeout(() => setConfirmCannedDeleteId((cur) => (cur === id ? null : cur)), 4000);
      return;
    }
    try {
      await chatwootService.deleteCannedResponse(id);
      await refreshCanned();
      setConfirmCannedDeleteId(null);
    } catch (err) {
      console.error("[MessagingView] Error deleting canned response:", err);
      setConfirmCannedDeleteId(null);
    }
  };

  const openTemplateSend = (t: WhatsappTemplate) => {
    setSelectedTemplate(t);
    setTemplateValues({});
    setTemplateError("");
  };

  const submitTemplate = async () => {
    if (!selectedTemplate || !activeThread || isSendingTemplate) return;
    const values = templateValues;
    const content = renderTemplateContent(selectedTemplate, values);
    const processedParams = buildProcessedParams(selectedTemplate, values);
    setIsSendingTemplate(true);
    setTemplateError("");
    try {
      await chatwootService.sendTemplateMessage(activeThread.id, {
        name: selectedTemplate.name,
        category: selectedTemplate.category,
        language: selectedTemplate.language,
        content,
        processedParams,
      });
      const fetched = await chatwootService.listMessages(activeThread.id);
      onUpdateThreads((prev) =>
        prev.map((t) => (t.id === activeThread.id ? { ...t, messages: fetched } : t))
      );
      setShowTemplatePicker(false);
      setSelectedTemplate(null);
      setTemplateValues({});
    } catch (err) {
      setTemplateError(err instanceof Error ? err.message : "No se pudo enviar la plantilla.");
    } finally {
      setIsSendingTemplate(false);
    }
  };

  return (
    <div className="h-[calc(100vh-160px)] max-w-container-max mx-auto flex overflow-hidden rounded-[2.5rem] border border-[#cf9681]/25 bg-stone-50 shadow-sm relative">
      {/* Conversation sidebar / inbox */}
      <aside
        className={`${
          activeChatId ? "hidden md:flex" : "flex"
        } w-full md:w-[380px] flex-shrink-0 flex-col border-r border-[#cf9681]/15 bg-[#fbf9f6]`}
      >
        <header className="bg-white/85 backdrop-blur-md px-6 py-4 flex items-center justify-between border-b border-stone-200">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-full flex items-center justify-center bg-[#cf9681] text-white font-serif text-lg font-bold">
              L
            </div>
            <div className="text-left">
              <h1 className="font-serif text-lg font-bold text-stone-700 tracking-tight leading-tight">Le Petit Can</h1>
              <p className="text-[10px] font-sans text-stone-500 font-bold tracking-tight">Bandeja omnicanal</p>
            </div>
          </div>

          <div className="flex items-center gap-1">
            <button
              onClick={() => openConfig("canned")}
              className="p-1 px-1.5 text-stone-500 hover:bg-stone-100 hover:text-stone-800 rounded-full transition-colors cursor-pointer"
              title="Configurar plantillas"
            >
              <span className="material-symbols-outlined text-lg">settings</span>
            </button>
            <button
              onClick={() => setShowSearch(!showSearch)}
              className="p-1 px-1.5 text-stone-500 hover:bg-stone-100 hover:text-stone-800 rounded-full transition-colors cursor-pointer"
              title="Buscar conversaciones"
            >
              <span className="material-symbols-outlined text-lg">search</span>
            </button>
          </div>
        </header>

        {showSearch && (
          <div className="bg-white px-4 py-3 border-b border-stone-200/60">
            <div className="flex items-center gap-2 bg-stone-50 px-3 py-2 rounded-2xl border border-stone-200">
              <span className="material-symbols-outlined text-stone-400 text-sm">search</span>
              <input
                type="text"
                placeholder="Buscar por contacto o mensaje..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full text-xs font-sans text-stone-700 bg-transparent border-none focus:outline-none focus:ring-0 outline-none placeholder:text-stone-400"
              />
              {searchQuery && (
                <button onClick={() => setSearchQuery("")} className="text-stone-400 hover:text-stone-700">
                  <span className="material-symbols-outlined text-sm">close</span>
                </button>
              )}
            </div>
          </div>
        )}

        <div className="px-4 py-3 flex flex-wrap gap-2 border-b border-stone-200/50 bg-white">
          {(["Todos", "WhatsApp", "Instagram", "Facebook", "Web", "Gmail"] as const).map((ch) => {
            const count = countByChannel(ch);
            const isSelected = filter === ch;
            return (
              <button
                key={ch}
                onClick={() => setFilter(ch)}
                className={`py-2 px-5 font-sans text-xs font-bold whitespace-nowrap transition-all rounded-full cursor-pointer ${
                  isSelected
                    ? "bg-stone-700 text-white shadow-xs font-bold"
                    : "bg-stone-100 text-stone-500 hover:bg-stone-200/60 font-semibold"
                }`}
              >
                {ch} {count > 0 ? `(${count})` : ""}
              </button>
            );
          })}
        </div>

        {/* Filter button + popup */}
        <div className="px-4 py-2 border-b border-stone-200/50 bg-white relative" ref={filterRef}>
          <button
            onClick={() => setShowFilters(!showFilters)}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full font-sans text-xs font-bold transition-all cursor-pointer border ${
              activeFilterCount > 0
                ? "bg-[#cf9681] text-white border-[#cf9681]"
                : "bg-stone-100 text-stone-600 border-stone-200 hover:bg-stone-200/60"
            }`}
          >
            <span className="material-symbols-outlined text-[16px]">filter_list</span>
            Filtrar
            {activeFilterCount > 0 && (
              <span className="w-4 h-4 rounded-full bg-white text-[#cf9681] flex items-center justify-center text-[9px] font-black">
                {activeFilterCount}
              </span>
            )}
          </button>

          {showFilters && (
            <div className="absolute left-4 top-full mt-2 w-64 bg-white rounded-2xl border border-stone-200 shadow-xl z-50 p-3">
              <p className="text-[9px] font-black uppercase tracking-widest text-stone-400 mb-2">Estado</p>
              <div className="flex flex-wrap gap-1.5 mb-3">
                {(["open", "pending", "snoozed", "resolved"] as ConversationStatus[]).map((st) => {
                  const active = statusFilters.includes(st);
                  return (
                    <button
                      key={st}
                      onClick={() => toggleStatusFilter(st)}
                      className={`px-2.5 py-1 rounded-full font-sans text-[11px] font-bold border transition-all cursor-pointer ${
                        active ? "bg-stone-700 text-white border-stone-700" : "bg-stone-50 text-stone-500 border-stone-200 hover:bg-stone-100"
                      }`}
                    >
                      {STATUS_LABELS[st]}
                    </button>
                  );
                })}
              </div>

              <p className="text-[9px] font-black uppercase tracking-widest text-stone-400 mb-2">Urgencia</p>
              <div className="flex flex-wrap gap-1.5 mb-3">
                {(Object.keys(PRIORITY_LABELS) as ConversationPriority[]).map((p) => {
                  const active = priorityFilters.includes(p);
                  return (
                    <button
                      key={p}
                      onClick={() => togglePriorityFilter(p)}
                      className={`px-2.5 py-1 rounded-full font-sans text-[11px] font-bold border transition-all cursor-pointer flex items-center gap-1.5 ${
                        active ? "bg-stone-700 text-white border-stone-700" : "bg-stone-50 text-stone-500 border-stone-200 hover:bg-stone-100"
                      }`}
                    >
                      <span className={`w-2 h-2 rounded-full ${PRIORITY_DOT[p]}`} />
                      {PRIORITY_LABELS[p]}
                    </button>
                  );
                })}
              </div>

              <label
                className={`flex items-center gap-2 cursor-pointer select-none rounded-xl border px-3 py-2 ${
                  showUnreadOnly ? "bg-[#cf9681]/5 border-[#cf9681]/40" : "border-stone-200"
                }`}
              >
                <input
                  type="checkbox"
                  checked={showUnreadOnly}
                  onChange={(e) => setShowUnreadOnly(e.target.checked)}
                  className="accent-[#cf9681]"
                />
                <span className="font-sans text-[11px] font-semibold text-stone-700">
                  Solo no leídos {unreadCount > 0 ? `(${unreadCount})` : ""}
                </span>
              </label>

              {activeFilterCount > 0 && (
                <button
                  onClick={clearFilters}
                  className="mt-3 w-full py-1.5 rounded-lg text-[11px] font-bold text-stone-500 hover:bg-stone-100 cursor-pointer"
                >
                  Limpiar filtros
                </button>
              )}
            </div>
          )}
        </div>

        <div className="flex-1 overflow-y-auto p-3 space-y-3.5">
          {filteredThreads.map((thread) => {
            const isSelected = activeChatId === thread.id;
            const threadHash = getThreadHashId(thread.id, thread.channel);
            const status = thread.status || "open";

            return (
              <div
                key={thread.id}
                onClick={() => setActiveChatId(thread.id)}
                className={`group flex items-center p-4 rounded-[32px] cursor-pointer transition-all duration-300 border ${
                  isSelected
                    ? "bg-white border-[#cf9681]/45 shadow-[0_4px_20px_rgba(117,88,72,0.06)] scale-[0.99]"
                    : "bg-white/80 border-stone-100/80 shadow-[0_4px_15px_rgba(117,88,72,0.02)] hover:bg-white hover:border-stone-200/85"
                }`}
              >
                <div className="relative flex-shrink-0">
                  <ContactAvatar
                    name={thread.contactName || thread.ownerName}
                    avatarUrl={thread.avatarUrl}
                    channel={thread.channel}
                  />
                  <div className="absolute -bottom-1 -right-1 bg-white p-1 rounded-full shadow-xs border border-stone-100 flex items-center justify-center">
                    {thread.channel.toLowerCase() === "whatsapp" ? (
                      <svg className="w-3.5 h-3.5 text-green-500" viewBox="0 0 24 24" fill="currentColor">
                        <path d="M12.031 6.172c-3.181 0-5.767 2.586-5.768 5.766-.001 1.298.38 2.27 1.019 3.287l-.582 2.128 2.182-.573c.978.58 1.911.928 3.145.929 3.178 0 5.767-2.587 5.768-5.766 0-3.18-2.587-5.771-5.764-5.771zm3.392 8.244c-.144.405-.837.774-1.17.824-.299.045-.677.063-1.092-.069-.252-.08-.575-.187-.988-.365-1.739-.751-2.874-2.514-2.961-2.628-.086-.114-.705-.938-.705-1.792 0-.853.447-1.273.605-1.446.159-.173.346-.217.462-.217l.332.006c.106.005.249-.04.39.298l.541 1.316c.046.112.078.242.005.388-.073.146-.11.237-.217.363-.106.127-.221.282-.315.38-.106.11-.217.231-.093.442.124.211.549.905 1.176 1.464.808.72 1.488.943 1.698 1.049.211.106.332.088.456-.056.124-.144.534-.621.678-.832.144-.211.289-.177.487-.104l1.385.654c.198.093.33.14.373.213.044.073.044.419-.101.824z"/>
                      </svg>
                    ) : thread.channel.toLowerCase() === "instagram" ? (
                      <svg className="w-3.5 h-3.5 text-pink-600" viewBox="0 0 24 24" fill="currentColor">
                        <path d="M12 2.163c3.204 0 3.584.012 4.85.07 3.252.148 4.771 1.691 4.919 4.919.058 1.265.069 1.645.069 4.849 0 3.205-.012 3.584-.069 4.849-.149 3.225-1.664 4.771-4.919 4.919-1.266.058-1.644.07-4.85.07-3.204 0-3.584-.012-4.849-.07-3.26-.149-4.771-1.699-4.919-4.92-.058-1.265-.07-1.644-.07-4.849 0-3.204.013-3.583.07-4.849.149-3.227 1.664-4.771 4.919-4.919 1.266-.057 1.645-.069 4.849-.069zm0-2.163c-3.259 0-3.667.014-4.947.072-4.358.2-6.78 2.618-6.98 6.98-.059 1.281-.073 1.689-.073 4.948 0 3.259.014 3.668.072 4.948.2 4.358 2.618 6.78 6.98 6.98 1.281.058 1.689.072 4.948.072 3.259 0 3.668-.014 4.948-.072 4.354-.2 6.782-2.618 6.979-6.98.059-1.28.073-1.689.073-4.948 0-3.259-.014-3.667-.072-4.947-.196-4.354-2.617-6.78-6.979-6.98-1.281-.058-1.69-.072-4.949-.072zm0 5.838c-3.403 0-6.162 2.759-6.162 6.162s2.759 6.163 6.162 6.163 6.162-2.759 6.162-6.163-2.759-6.162-6.162-6.162zm0 10.162c-2.209 0-4-1.79-4-4s1.791-4 4-4 4 1.791 4 4-1.791 4-4 4zm6.406-11.845c-.796 0-1.441.645-1.441 1.44s.645 1.44 1.441 1.44c.795 0 1.439-.645 1.439-1.44s-.644-1.44-1.439-1.44z"/>
                      </svg>
                    ) : thread.channel.toLowerCase() === "facebook" ? (
                      <svg className="w-3.5 h-3.5 text-blue-600" viewBox="0 0 24 24" fill="currentColor">
                        <path d="M22 12c0-5.52-4.48-10-10-10S2 6.48 2 12c0 4.84 3.44 8.87 8 9.8V15H8v-3h2V9.5C10 7.57 11.57 6 13.5 6H16v3h-2c-.55 0-1 .45-1 1v2h3v3h-3v6.95c4.56-.93 8-4.96 8-9.75z"/>
                      </svg>
                    ) : thread.channel.toLowerCase() === "gmail" ? (
                      <span className="material-symbols-outlined text-[12px] text-red-500 font-bold">mail</span>
                    ) : (
                      <span className="material-symbols-outlined text-[12px] text-zinc-600 font-bold">language</span>
                    )}
                  </div>
                </div>

                <div className="ml-4 flex-1 min-w-0 text-left">
                  <div className="flex justify-between items-start mb-1">
                    <h3 className={`font-sans text-sm font-bold truncate pr-1 ${isSelected ? "text-stone-900" : "text-stone-700"}`}>
                      {thread.contactName || thread.ownerName}
                    </h3>
                    <span className="text-[10px] text-stone-400 font-bold tracking-tight shrink-0">
                      {thread.lastMessageTime}
                    </span>
                  </div>
                  <p className={`text-stone-500 text-[12px] truncate leading-snug mb-1.5 ${thread.unread ? "font-semibold text-stone-800" : ""}`}>
                    {thread.lastMessageText}
                  </p>
                  <div className="flex items-center gap-2">
                    <span className="px-2 py-0.5 rounded bg-stone-100 text-[9px] font-mono font-bold text-stone-500 border border-stone-200">
                      {threadHash}
                    </span>
                    <span className={`px-1.5 py-0.2 border text-[8px] font-bold rounded ${STATUS_STYLES[status]}`}>
                      {STATUS_LABELS[status]}
                    </span>
                    {thread.priority && (
                      <span className={`w-2 h-2 rounded-full ${PRIORITY_DOT[thread.priority]}`} title={`Prioridad ${PRIORITY_LABELS[thread.priority]}`} />
                    )}
                  </div>
                </div>

                {thread.unread && (
                  <div className="w-3 h-3 rounded-full bg-[#cf9681] shadow-xs shadow-[#cf9681]/40 shrink-0 ml-1"></div>
                )}
              </div>
            );
          })}

          {filteredThreads.length === 0 && (
            <div className="text-center py-10 px-4">
              <span className="material-symbols-outlined text-4xl text-stone-300">forum</span>
              <p className="text-xs text-stone-400 mt-2 font-medium">
                {chatThreads.length === 0
                  ? "No hay conversaciones todavía."
                  : "No se encontraron conversaciones con este filtro."}
              </p>
            </div>
          )}
        </div>
      </aside>

      {/* Chat thread panel */}
      <section
        className={`${
          activeChatId ? "flex" : "hidden md:flex"
        } flex-1 flex-col bg-stone-50 relative overflow-hidden h-full`}
      >
        {activeThread ? (
          <>
            <div className="p-4 md:p-6 flex justify-between items-center bg-white/75 backdrop-blur-md z-10 border-b border-stone-200">
              <div className="flex items-center gap-4 text-left">
                <button
                  onClick={() => setActiveChatId(null)}
                  className="md:hidden text-stone-700 p-1 hover:bg-stone-100 rounded-full cursor-pointer flex items-center justify-center"
                >
                  <span className="material-symbols-outlined text-xl font-bold">arrow_back</span>
                </button>

                <div className="w-12 h-12 rounded-2xl overflow-hidden border border-stone-200 shadow-xs">
                  <ContactAvatar
                    name={activeThread.contactName || activeThread.ownerName}
                    avatarUrl={activeThread.avatarUrl}
                    channel={activeThread.channel}
                    size="sm"
                  />
                </div>
                <div>
                  <h2 className="font-serif text-base md:text-lg font-bold text-stone-800 leading-none">
                    {activeThread.contactName || activeThread.ownerName}
                  </h2>
                  <span className="font-sans text-[10px] text-stone-500 flex items-center gap-1 mt-1 font-semibold">
                    Canal {activeThread.channel} • {STATUS_LABELS[activeThread.status || "open"]}
                    {activeThread.priority && (
                      <>
                        {" "}• <span className={`inline-block w-1.5 h-1.5 rounded-full ${PRIORITY_DOT[activeThread.priority]}`} /> {PRIORITY_LABELS[activeThread.priority]}
                      </>
                    )}
                  </span>
                </div>
              </div>

              {/* Conversation actions */}
              <div className="flex items-center gap-2 relative" ref={menuRef}>
                <button
                  onClick={() => setOpenMenu(openMenu === "status" ? null : "status")}
                  className={`flex items-center gap-1 px-3 py-1.5 rounded-full font-sans text-[10px] font-black uppercase tracking-wider transition-all active:scale-95 cursor-pointer border ${
                    (activeThread.status || "open") === "resolved"
                      ? "bg-stone-100 text-stone-600 border-stone-300/60 hover:bg-stone-200/80"
                      : `bg-stone-100 text-stone-600 border-stone-300/60 hover:bg-stone-200/80`
                  }`}
                >
                  <span className="material-symbols-outlined text-[13px]">label</span>
                  <span>Estado: {STATUS_LABELS[activeThread.status || "open"]}</span>
                </button>

                <button
                  onClick={() => setOpenMenu(openMenu === "priority" ? null : "priority")}
                  className="flex items-center gap-1 px-3 py-1.5 rounded-full font-sans text-[10px] font-black uppercase tracking-wider transition-all active:scale-95 cursor-pointer border bg-stone-100 text-stone-600 border-stone-300/60 hover:bg-stone-200/80"
                >
                  <span className="material-symbols-outlined text-[13px]">flag</span>
                  <span>Urgencia: {activeThread.priority ? PRIORITY_LABELS[activeThread.priority] : "Ninguna"}</span>
                </button>

                <button
                  onClick={handleDelete}
                  className={`flex items-center justify-center w-9 h-9 rounded-full transition-all cursor-pointer border ${
                    confirmDelete ? "bg-red-600 text-white border-red-600" : "bg-stone-100 text-stone-500 border-stone-200 hover:text-red-600"
                  }`}
                  title={confirmDelete ? "¿Confirmar borrado permanente?" : "Eliminar conversación"}
                >
                  <span className="material-symbols-outlined text-[16px]">
                    {confirmDelete ? "warning" : "delete"}
                  </span>
                </button>

                {openMenu === "status" && (
                  <div className="absolute right-0 top-full mt-2 w-48 bg-white rounded-2xl border border-stone-200 shadow-xl z-50 p-1.5">
                    {(["open", "pending", "resolved"] as ConversationStatus[]).map((st) => (
                      <button
                        key={st}
                        onClick={() => updateStatus(st)}
                        className="w-full flex items-center gap-2 px-3 py-2 rounded-xl hover:bg-stone-50 text-left font-sans text-xs font-semibold text-stone-700 cursor-pointer"
                      >
                        <span className="material-symbols-outlined text-[15px] text-stone-400">
                          {st === "open" ? "chat" : st === "pending" ? "hourglass_top" : "check_circle"}
                        </span>
                        {STATUS_LABELS[st]}
                      </button>
                    ))}
                    <div className="my-1 border-t border-stone-100" />
                    <button
                      onClick={() => setOpenMenu("snooze")}
                      className="w-full flex items-center justify-between px-3 py-2 rounded-xl hover:bg-stone-50 text-left font-sans text-xs font-semibold text-stone-700 cursor-pointer"
                    >
                      <span className="flex items-center gap-2">
                        <span className="material-symbols-outlined text-[15px] text-violet-500">snooze</span>
                        Posponer
                      </span>
                      <span className="material-symbols-outlined text-[15px] text-stone-300">chevron_right</span>
                    </button>
                  </div>
                )}

                {openMenu === "snooze" && (
                  <div className="absolute right-0 top-full mt-2 w-64 bg-white rounded-2xl border border-stone-200 shadow-xl z-50 p-1.5">
                    <p className="px-3 py-1.5 text-[9px] font-black uppercase tracking-widest text-stone-400">Posponer hasta</p>
                    {snoozePresets().map((p) => (
                      <button
                        key={p.label}
                        onClick={() => updateStatus("snoozed", p.value)}
                        className="w-full flex items-center gap-2 px-3 py-2 rounded-xl hover:bg-stone-50 text-left font-sans text-xs font-semibold text-stone-700 cursor-pointer"
                      >
                        <span className="material-symbols-outlined text-[15px] text-stone-400">schedule</span>
                        {p.label}
                      </button>
                    ))}
                    <div className="my-1 border-t border-stone-100 px-3 pt-2">
                      <input
                        type="datetime-local"
                        value={customSnooze}
                        onChange={(e) => setCustomSnooze(e.target.value)}
                        className="w-full text-[11px] font-sans border border-stone-200 rounded-lg px-2 py-1.5 text-stone-600 focus:outline-none focus:border-[#cf9681]"
                      />
                      <button
                        onClick={applyCustomSnooze}
                        disabled={!customSnooze}
                        className={`mt-1.5 w-full py-1.5 rounded-lg text-[11px] font-bold cursor-pointer transition-colors ${
                          customSnooze ? "bg-[#cf9681] text-white" : "bg-stone-100 text-stone-300"
                        }`}
                      >
                        Posponer
                      </button>
                    </div>
                  </div>
                )}

                {openMenu === "priority" && (
                  <div className="absolute right-0 top-full mt-2 w-44 bg-white rounded-2xl border border-stone-200 shadow-xl z-50 p-1.5">
                    {(Object.keys(PRIORITY_LABELS) as ConversationPriority[]).map((p) => (
                      <button
                        key={p}
                        onClick={() => updatePriority(p)}
                        className="w-full flex items-center gap-2 px-3 py-2 rounded-xl hover:bg-stone-50 text-left font-sans text-xs font-semibold text-stone-700 cursor-pointer"
                      >
                        <span className={`w-2 h-2 rounded-full ${PRIORITY_DOT[p]}`} />
                        {PRIORITY_LABELS[p]}
                      </button>
                    ))}
                    <div className="my-1 border-t border-stone-100" />
                    <button
                      onClick={() => updatePriority(null)}
                      className="w-full flex items-center gap-2 px-3 py-2 rounded-xl hover:bg-stone-50 text-left font-sans text-xs font-semibold text-stone-500 cursor-pointer"
                    >
                      <span className="material-symbols-outlined text-[15px] text-stone-400">block</span>
                      Sin prioridad
                    </button>
                  </div>
                )}
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-4 md:p-6 space-y-4 flex flex-col bg-[#fdfcfb]">
              <div className="flex justify-center my-2">
                <span className="px-4 py-1 bg-stone-100 rounded-full font-sans text-[9px] font-black text-stone-500 uppercase tracking-widest border border-stone-200/50">
                  Canal de entrada directo • {getThreadHashId(activeThread.id, activeThread.channel)}
                </span>
              </div>

              {activeThread.messages.map((msg) => {
                if (msg.sender === "system") {
                  return (
                    <div key={msg.id} className="flex justify-center my-1">
                      <span className="max-w-[85%] px-3 py-1.5 rounded-full bg-stone-100/80 text-stone-400 text-[10px] font-semibold text-center border border-stone-200/50">
                        {msg.text}
                      </span>
                    </div>
                  );
                }

                if (msg.pending) {
                  const isImg = msg.previewType === "image";
                  const isVid = msg.previewType === "video";
                  return (
                    <div key={msg.id} className="flex gap-2 max-w-[85%] sm:max-w-[70%] self-end flex-row-reverse">
                      <div className="flex-1">
                        <div className="p-3 rounded-3xl bg-[#cf9681]/40 rounded-br-[4px] relative overflow-hidden">
                          {isImg ? (
                            <img src={msg.previewUrl} alt="" className="rounded-xl max-w-[220px] max-h-[180px] object-cover opacity-70" />
                          ) : isVid ? (
                            <video src={msg.previewUrl} className="rounded-xl max-w-[220px] max-h-[180px] opacity-70" muted />
                          ) : (
                            <span className="flex items-center gap-1.5 text-xs text-stone-700 px-1 py-2">
                              <span className="material-symbols-outlined text-[16px]">insert_drive_file</span>
                              Archivo
                            </span>
                          )}
                          <span className="absolute inset-0 flex items-center justify-center">
                            <span className="px-3 py-1.5 rounded-full bg-black/50 text-white text-[11px] font-bold flex items-center gap-1.5">
                              <span className="material-symbols-outlined text-[14px] animate-spin">hourglass_top</span>
                              Enviando…
                            </span>
                          </span>
                        </div>
                      </div>
                    </div>
                  );
                }

                const isMe = msg.sender === "me";
                const isDeleted = !!msg.deleted;
                const isFailed = !!msg.failed && !isDeleted;
                const canAct = !isDeleted && !isFailed;

                return (
                  <div
                    key={msg.id}
                    className={`group flex gap-2 max-w-[85%] sm:max-w-[70%] ${
                      isMe ? "self-end flex-row-reverse" : "self-start text-left"
                    }`}
                  >
                    <div className="flex-1">
                      <div
                        className={`p-4 rounded-3xl text-xs sm:text-sm leading-relaxed text-left ${
                          isDeleted
                            ? "bg-stone-50 text-stone-400 border border-dashed border-stone-300 rounded-br-[4px]"
                            : isMe
                            ? "bg-[#cf9681] text-white rounded-br-[4px] shadow-xs"
                            : "bg-stone-100 text-stone-800 rounded-bl-[4px] shadow-3xs"
                        }`}
                      >
                        {msg.replyToId && !isDeleted && (
                          <div
                            className={`mb-1.5 flex items-center gap-1 text-[10px] border-l-2 pl-1.5 ${
                              isMe ? "text-white/75 border-white/40" : "text-stone-400 border-stone-300"
                            }`}
                          >
                            <span className="material-symbols-outlined text-[12px]">reply</span>
                            <span className="truncate">{resolveReplyText(msg.replyToId)}</span>
                          </div>
                        )}
                        {isDeleted ? (
                          <span className="italic flex items-center gap-1.5">
                            <span className="material-symbols-outlined text-[14px]">delete_outline</span>
                            {msg.text || "Este mensaje se ha eliminado"}
                          </span>
                        ) : msg.stickerUrl ? (
                          <img src={msg.stickerUrl} alt="sticker" className="max-w-[140px] rounded-none" />
                        ) : (
                          <>
                            {msg.imageUrl && !msg.attachments?.length ? (
                              <img src={msg.imageUrl} alt="" className="rounded-xl max-w-[220px] object-cover" />
                            ) : null}
                            {msg.text ? <span className="whitespace-pre-wrap break-words">{msg.text}</span> : null}
                            {(msg.attachments || []).map((a, i) =>
                              a.fileType === "image" ? (
                                <img key={i} src={a.dataUrl} alt="" className={`rounded-xl max-w-[220px] object-cover ${msg.text ? "mt-1.5" : ""}`} />
                              ) : a.fileType === "video" ? (
                                <video key={i} src={a.dataUrl} controls className={`rounded-xl max-w-[220px] ${msg.text ? "mt-1.5" : ""}`} />
                              ) : a.fileType === "audio" ? (
                                <audio key={i} src={a.dataUrl} controls className={`mt-1.5 max-w-[220px]`} />
                              ) : a.fileType === "file" && a.dataUrl ? (
                                <a
                                  key={i}
                                  href={a.dataUrl}
                                  target="_blank"
                                  rel="noreferrer"
                                  className={`flex items-center gap-2 underline ${isMe ? "text-white" : "text-[#cf9681]"} ${msg.text ? "mt-1.5" : ""}`}
                                >
                                  <span className="material-symbols-outlined text-[16px]">download</span>
                                  Descargar archivo
                                </a>
                              ) : null
                            )}
                          </>
                        )}
                      </div>
                      <span
                        className={`font-sans text-[9px] text-stone-400 mt-1 block ${
                          isMe ? "text-right mr-1" : "text-left ml-1"
                        }`}
                      >
                        {msg.time}
                        {isFailed && (
                          <span
                            className="ml-1.5 inline-flex items-center gap-0.5 text-red-500 font-bold"
                            title={msg.externalError || "El envío falló"}
                          >
                            <span className="material-symbols-outlined text-[11px]">error</span>
                            No enviado
                          </span>
                        )}
                      </span>
                    </div>

                    {canAct && (
                      <div className="flex flex-col justify-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                        <button
                          onClick={() => startReply(msg)}
                          className="w-6 h-6 rounded-full bg-stone-100 text-stone-500 hover:bg-stone-200 hover:text-stone-700 flex items-center justify-center cursor-pointer"
                          title="Responder"
                        >
                          <span className="material-symbols-outlined text-[15px]">reply</span>
                        </button>
                        <button
                          onClick={() => handleDeleteMessage(msg.id)}
                          className={`w-6 h-6 rounded-full flex items-center justify-center cursor-pointer ${
                            confirmMessageDeleteId === msg.id
                              ? "bg-red-600 text-white"
                              : "bg-stone-100 text-stone-500 hover:bg-red-100 hover:text-red-600"
                          }`}
                          title={confirmMessageDeleteId === msg.id ? "¿Confirmar borrado?" : "Borrar mensaje"}
                        >
                          <span className="material-symbols-outlined text-[15px]">
                            {confirmMessageDeleteId === msg.id ? "warning" : "delete"}
                          </span>
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
              {activeThread.messages.length === 0 && (
                <p className="text-center text-xs text-stone-400 py-8">No hay mensajes todavía en esta conversación.</p>
              )}
              <div ref={messagesEndRef} />
            </div>

            <div className="p-4 bg-[#fbf9f6] border-t border-[#cf9681]/15">
              <div className="max-w-3xl mx-auto">
                {replyingTo && (
                  <div className="mb-2 flex items-center gap-2 bg-[#cf9681]/5 border border-[#cf9681]/30 text-stone-700 rounded-xl px-3 py-2">
                    <span className="material-symbols-outlined text-[16px] text-[#cf9681]">reply</span>
                    <div className="flex-1 min-w-0">
                      <p className="text-[9px] font-black uppercase tracking-wider text-stone-400">Respondiendo a</p>
                      <p className="text-[11px] font-medium truncate">{replyingTo.text}</p>
                    </div>
                    <button
                      onClick={() => setReplyingTo(null)}
                      className="text-stone-400 hover:text-stone-600 cursor-pointer"
                      title="Cancelar respuesta"
                    >
                      <span className="material-symbols-outlined text-[16px]">close</span>
                    </button>
                  </div>
                )}
                {activeThread.canReply === false && (
                  <div className="mb-2 flex items-start gap-2 bg-amber-50 border border-amber-200 text-amber-800 rounded-xl px-3 py-2">
                    <span className="material-symbols-outlined text-base">schedule</span>
                    <p className="text-[11px] leading-snug flex-1">
                      Fuera de la ventana de 24 h de {activeThread.channel}. El texto libre no se entregará; usa una plantilla de Meta para responder.
                    </p>
                    <button
                      onClick={() => {
                        setShowTemplatePicker(true);
                        if (!templatesLoaded) loadTemplates();
                      }}
                      className="shrink-0 px-2.5 py-1 rounded-lg bg-amber-600/90 text-white text-[10px] font-bold cursor-pointer hover:bg-amber-700 transition-colors flex items-center gap-1"
                    >
                      <span className="material-symbols-outlined text-[13px]">campaign</span>
                      Usar plantilla
                    </button>
                  </div>
                )}
                <input
                  type="file"
                  ref={fileInputRef}
                  onChange={handleFileChange}
                  className="hidden"
                  accept="image/*,video/*,audio/*,.pdf,.doc,.docx,.txt,.csv,.xls,.xlsx"
                />
                <div className="relative bg-white p-2 rounded-[32px] shadow-sm border border-stone-200">
                  {showCannedPicker && (
                    <div
                      ref={cannedPickerRef}
                      className="absolute left-0 bottom-full mb-2 w-64 bg-white rounded-2xl border border-stone-200 shadow-xl z-50 p-2"
                    >
                      <div className="flex items-center justify-between px-1.5 py-1">
                        <p className="text-[9px] font-black uppercase tracking-widest text-stone-400">Respuestas rápidas</p>
                        <button
                          onClick={() => {
                            setShowCannedPicker(false);
                            openConfig("canned");
                          }}
                          className="text-[#cf9681] hover:text-stone-700 flex items-center gap-0.5 text-[10px] font-bold cursor-pointer"
                        >
                          <span className="material-symbols-outlined text-[13px]">settings</span>
                          Gestionar
                        </button>
                      </div>
                      {cannedResponses.length === 0 ? (
                        <p className="px-2 py-3 text-[11px] text-stone-400 text-center">
                          No hay respuestas rápidas. Pulsa "Gestionar" para crear una.
                        </p>
                      ) : (
                        <div className="max-h-56 overflow-y-auto space-y-0.5">
                          {cannedResponses.map((c) => (
                            <button
                              key={c.id}
                              onClick={() => {
                                insertCanned(c.content);
                                setShowCannedPicker(false);
                              }}
                              title={c.content}
                              className="w-full text-left px-2 py-2 rounded-xl hover:bg-stone-50 cursor-pointer"
                            >
                              <span className="block font-sans text-[11px] font-bold text-stone-700">{c.shortCode}</span>
                              <span className="block font-sans text-[10px] text-stone-400 truncate">{c.content}</span>
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => setShowCannedPicker(!showCannedPicker)}
                      className="w-10 h-10 flex-shrink-0 flex items-center justify-center text-stone-400 hover:text-[#cf9681] hover:bg-stone-50 rounded-full transition-colors cursor-pointer"
                      title="Respuestas rápidas"
                    >
                      <span className="material-symbols-outlined text-xl">bolt</span>
                    </button>
                    <button
                      onClick={handleAttachClick}
                      disabled={isSendingAttachment}
                      className="w-10 h-10 flex-shrink-0 flex items-center justify-center text-stone-400 hover:text-[#cf9681] hover:bg-stone-50 rounded-full transition-colors cursor-pointer disabled:opacity-40"
                      title="Adjuntar archivo"
                    >
                      <span className="material-symbols-outlined text-xl">
                        {isSendingAttachment ? "hourglass_top" : "add_circle"}
                      </span>
                    </button>
                    <input
                      type="text"
                      value={inputText}
                      onChange={(e) => {
                        setInputText(e.target.value);
                        if (sendError) setSendError("");
                      }}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") handleSendMessage();
                      }}
                      className="w-full border-none focus:outline-none focus:ring-0 font-sans text-xs sm:text-sm text-stone-700 py-2 px-2 bg-transparent placeholder:text-stone-400"
                      placeholder="Escribe tu respuesta aquí..."
                    />
                    <button
                      onClick={handleSendMessage}
                      disabled={!inputText.trim() || isSending}
                      className={`w-10 h-10 flex-shrink-0 flex items-center justify-center rounded-full transition-all active:scale-90 cursor-pointer ${
                        inputText.trim() && !isSending
                          ? "bg-[#cf9681] text-white shadow-md"
                          : "bg-stone-100 text-stone-300"
                      }`}
                      title="Enviar respuesta"
                    >
                      <span className="material-symbols-outlined text-lg">send</span>
                    </button>
                  </div>
                </div>
                {sendError && (
                  <p className="text-[11px] text-red-600 mt-2 px-2 text-left">{sendError}</p>
                )}
              </div>
            </div>
          </>
        ) : (
          <div className="flex-1 flex flex-col justify-center items-center text-stone-400 bg-[#fdfcfb]">
            <span className="material-symbols-outlined text-5xl text-[#cf9681]/40 animate-bounce">forum</span>
            <p className="mt-4 font-serif text-base font-bold text-stone-700">Bandeja omnicanal</p>
            <p className="text-[11px] text-stone-400 max-w-sm px-6 mt-1 text-center">
              Selecciona una conversación para ver y responder los mensajes reales de tus clientes.
            </p>
          </div>
        )}
      </section>

      {showTemplatesConfig && (
        <div
          className="absolute inset-0 z-[60] bg-black/40 flex items-center justify-center p-4"
          onClick={() => setShowTemplatesConfig(false)}
        >
          <div
            className="w-full max-w-lg bg-white rounded-3xl border border-stone-200 shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-5 py-4 border-b border-stone-200">
              <h2 className="font-serif text-base font-bold text-stone-800">Plantillas</h2>
              <button
                onClick={() => setShowTemplatesConfig(false)}
                className="text-stone-400 hover:text-stone-700 cursor-pointer"
              >
                <span className="material-symbols-outlined text-xl">close</span>
              </button>
            </div>

            <div className="px-5 pt-3 flex gap-1 border-b border-stone-100">
              <button
                onClick={() => setConfigTab("canned")}
                className={`px-3 py-1.5 rounded-full font-sans text-[11px] font-bold transition-all cursor-pointer ${
                  configTab === "canned" ? "bg-stone-700 text-white" : "text-stone-500 hover:bg-stone-100"
                }`}
              >
                Respuestas rápidas
              </button>
              <button
                onClick={() => {
                  setConfigTab("whatsapp");
                  if (!templatesLoaded) loadTemplates();
                }}
                className={`px-3 py-1.5 rounded-full font-sans text-[11px] font-bold transition-all cursor-pointer ${
                  configTab === "whatsapp" ? "bg-stone-700 text-white" : "text-stone-500 hover:bg-stone-100"
                }`}
              >
                Plantillas de Meta
              </button>
            </div>

            <div className="p-5 max-h-[60vh] overflow-y-auto">
              {configTab === "canned" ? (
                <>
                  <div className="mb-4">
                    {!cannedForm ? (
                      <button
                        onClick={openCannedCreate}
                        className="w-full py-2 rounded-xl bg-[#cf9681] text-white text-xs font-bold cursor-pointer hover:bg-[#bf866f] transition-colors flex items-center justify-center gap-1"
                      >
                        <span className="material-symbols-outlined text-[16px]">add</span>
                        Nueva respuesta rápida
                      </button>
                    ) : (
                      <div className="bg-stone-50 border border-stone-200 rounded-2xl p-3">
                        <p className="text-[9px] font-black uppercase tracking-widest text-stone-400 mb-2">
                          {cannedForm.mode === "create" ? "Nueva respuesta" : "Editar respuesta"}
                        </p>
                        <label className="block mb-2">
                          <span className="text-[10px] font-bold text-stone-500">Código (short_code)</span>
                          <input
                            value={cannedForm.shortCode}
                            onChange={(e) => setCannedForm({ ...cannedForm, shortCode: e.target.value })}
                            placeholder="ej: bienvenida"
                            className="mt-1 w-full text-xs font-sans border border-stone-200 rounded-lg px-2 py-1.5 text-stone-700 focus:outline-none focus:border-[#cf9681]"
                          />
                        </label>
                        <label className="block mb-2">
                          <span className="text-[10px] font-bold text-stone-500">Contenido</span>
                          <textarea
                            value={cannedForm.content}
                            onChange={(e) => setCannedForm({ ...cannedForm, content: e.target.value })}
                            rows={3}
                            placeholder="Texto del mensaje..."
                            className="mt-1 w-full text-xs font-sans border border-stone-200 rounded-lg px-2 py-1.5 text-stone-700 focus:outline-none focus:border-[#cf9681] resize-y"
                          />
                        </label>
                        {cannedError && <p className="text-[11px] text-red-600 mb-2">{cannedError}</p>}
                        <div className="flex justify-end gap-2">
                          <button
                            onClick={() => setCannedForm(null)}
                            className="px-3 py-1.5 text-[11px] font-bold text-stone-500 hover:bg-stone-100 rounded-lg cursor-pointer"
                          >
                            Cancelar
                          </button>
                          <button
                            onClick={submitCanned}
                            disabled={cannedBusy}
                            className="px-3 py-1.5 text-[11px] font-bold bg-[#cf9681] text-white rounded-lg cursor-pointer hover:bg-[#bf866f] disabled:opacity-50"
                          >
                            {cannedBusy ? "Guardando…" : "Guardar"}
                          </button>
                        </div>
                      </div>
                    )}
                  </div>

                  {cannedResponses.length === 0 && !cannedForm ? (
                    <p className="text-[11px] text-stone-400 text-center py-4">No hay respuestas rápidas todavía.</p>
                  ) : (
                    <div className="space-y-2">
                      {cannedResponses.map((c) => (
                        <div key={c.id} className="flex items-start gap-2 p-3 rounded-xl border border-stone-200 bg-white">
                          <div className="flex-1 min-w-0">
                            <p className="text-xs font-bold text-stone-700">{c.shortCode}</p>
                            <p className="text-[11px] text-stone-500 whitespace-pre-wrap break-words mt-0.5">{c.content}</p>
                          </div>
                          <button
                            onClick={() => openCannedEdit(c)}
                            className="w-7 h-7 rounded-lg bg-stone-100 text-stone-500 hover:text-stone-700 flex items-center justify-center cursor-pointer shrink-0"
                            title="Editar"
                          >
                            <span className="material-symbols-outlined text-[15px]">edit</span>
                          </button>
                          <button
                            onClick={() => handleDeleteCanned(c.id)}
                            className={`w-7 h-7 rounded-lg flex items-center justify-center cursor-pointer shrink-0 ${
                              confirmCannedDeleteId === c.id ? "bg-red-600 text-white" : "bg-stone-100 text-stone-500 hover:bg-red-100 hover:text-red-600"
                            }`}
                            title={confirmCannedDeleteId === c.id ? "¿Confirmar borrado?" : "Borrar"}
                          >
                            <span className="material-symbols-outlined text-[15px]">
                              {confirmCannedDeleteId === c.id ? "warning" : "delete"}
                            </span>
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </>
              ) : (
                <>
                  <div className="flex items-center justify-between mb-3">
                    <p className="text-[11px] text-stone-500">Plantillas sincronizadas con Chatwoot.</p>
                    <button
                      onClick={loadTemplates}
                      className="shrink-0 px-3 py-1.5 rounded-lg bg-stone-100 text-stone-600 text-[11px] font-bold cursor-pointer hover:bg-stone-200 flex items-center gap-1"
                    >
                      <span className="material-symbols-outlined text-[14px]">refresh</span>
                      Actualizar
                    </button>
                  </div>
                  <div className="mb-3 text-[10px] text-stone-400 bg-stone-50 border border-stone-200 rounded-xl px-3 py-2 leading-snug">
                    La creación, edición y borrado de plantillas de Meta se realiza en{" "}
                    <span className="font-semibold text-stone-600">WhatsApp Business Manager</span>. Aquí solo se
                    listan las aprobadas para enviarlas tras la ventana de 24 h.
                  </div>
                  {whatsappTemplates.length === 0 ? (
                    <p className="text-[11px] text-stone-400 text-center py-6">No hay plantillas de Meta aprobadas todavía.</p>
                  ) : (
                    <div className="space-y-2">
                      {whatsappTemplates.map((t) => (
                        <div key={t.id} className="p-3 rounded-xl border border-stone-200 bg-white">
                          <div className="flex items-center justify-between gap-2">
                            <p className="text-xs font-bold text-stone-700 truncate">{t.name}</p>
                            <span className={`shrink-0 px-2 py-0.5 rounded text-[9px] font-bold ${TEMPLATE_STATUS_STYLES[t.status] || "bg-stone-100 text-stone-600"}`}>
                              {TEMPLATE_STATUS_LABELS[t.status] || t.status}
                            </span>
                          </div>
                          <p className="text-[10px] text-stone-400 mt-0.5">{t.category} • {t.language}</p>
                          {templateBody(t) && <p className="text-[11px] text-stone-500 truncate mt-1">{templateBody(t)}</p>}
                        </div>
                      ))}
                    </div>
                  )}
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {showTemplatePicker && (
        <div
          className="absolute inset-0 z-[60] bg-black/40 flex items-center justify-center p-4"
          onClick={() => {
            if (isSendingTemplate) return;
            setShowTemplatePicker(false);
            setSelectedTemplate(null);
            setTemplateValues({});
          }}
        >
          <div
            className="w-full max-w-lg bg-white rounded-3xl border border-stone-200 shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-5 py-4 border-b border-stone-200">
              <h2 className="font-serif text-base font-bold text-stone-800">
                {selectedTemplate ? "Enviar plantilla" : "Plantillas de Meta"}
              </h2>
              <button
                onClick={() => {
                  setShowTemplatePicker(false);
                  setSelectedTemplate(null);
                  setTemplateValues({});
                }}
                disabled={isSendingTemplate}
                className="text-stone-400 hover:text-stone-700 cursor-pointer disabled:opacity-40"
              >
                <span className="material-symbols-outlined text-xl">close</span>
              </button>
            </div>

            <div className="p-5 max-h-[70vh] overflow-y-auto">
              {!selectedTemplate ? (
                whatsappTemplates.length === 0 ? (
                  <p className="text-center text-[11px] text-stone-400 py-8">
                    No hay plantillas aprobadas. Gestiónalas desde WhatsApp Business Manager.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {whatsappTemplates.map((t) => (
                      <button
                        key={t.id}
                        onClick={() => openTemplateSend(t)}
                        className="w-full text-left p-3 rounded-xl border border-stone-200 hover:border-[#cf9681] cursor-pointer transition-colors"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <p className="text-xs font-bold text-stone-700 truncate">{t.name}</p>
                          <span className={`shrink-0 px-2 py-0.5 rounded text-[9px] font-bold ${TEMPLATE_STATUS_STYLES[t.status] || "bg-stone-100 text-stone-600"}`}>
                            {TEMPLATE_STATUS_LABELS[t.status] || t.status}
                          </span>
                        </div>
                        <p className="text-[10px] text-stone-400 mt-0.5">{t.category} • {t.language}</p>
                        {templateBody(t) && <p className="text-[11px] text-stone-500 truncate mt-1">{templateBody(t)}</p>}
                      </button>
                    ))}
                  </div>
                )
              ) : (
                <>
                  <p className="text-xs font-bold text-stone-700">{selectedTemplate.name}</p>
                  <p className="text-[10px] text-stone-400 mb-3">{selectedTemplate.category} • {selectedTemplate.language}</p>

                  {collectTemplateVars(selectedTemplate).length > 0 && (
                    <p className="text-[10px] text-stone-500 mb-2 font-semibold">Completa las variables de la plantilla:</p>
                  )}
                  {collectTemplateVars(selectedTemplate).map((v) => (
                    <label key={v.key} className="block mb-2">
                      <span className="text-[10px] font-bold text-stone-500">{v.label}</span>
                      <input
                        value={templateValues[v.key] || ""}
                        onChange={(e) => setTemplateValues({ ...templateValues, [v.key]: e.target.value })}
                        className="mt-1 w-full text-xs font-sans border border-stone-200 rounded-lg px-2 py-1.5 text-stone-700 focus:outline-none focus:border-[#cf9681]"
                      />
                    </label>
                  ))}

                  <div className="mt-2 bg-stone-50 border border-stone-200 rounded-xl px-3 py-2">
                    <p className="text-[9px] font-black uppercase tracking-widest text-stone-400 mb-1">Vista previa</p>
                    <p className="text-[11px] text-stone-700 whitespace-pre-wrap">
                      {renderTemplateContent(selectedTemplate, templateValues)}
                    </p>
                  </div>

                  {templateError && <p className="text-[11px] text-red-600 mt-2">{templateError}</p>}

                  <button
                    onClick={submitTemplate}
                    disabled={isSendingTemplate}
                    className="mt-4 w-full py-2 rounded-xl bg-[#cf9681] text-white text-xs font-bold cursor-pointer hover:bg-[#bf866f] disabled:opacity-50 transition-colors"
                  >
                    {isSendingTemplate ? "Enviando…" : "Enviar plantilla"}
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}