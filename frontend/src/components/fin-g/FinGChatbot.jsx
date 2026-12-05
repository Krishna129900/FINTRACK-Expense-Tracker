import { useCallback, useEffect, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import {
  AlertCircle,
  BarChart3,
  Check,
  CheckCircle2,
  Copy,
  History,
  Loader2,
  MessageSquarePlus,
  Mic,
  MicOff,
  Minus,
  PiggyBank,
  RotateCcw,
  Send,
  Sparkles,
  Trash2,
  TrendingUp,
  Wallet,
  X,
  XCircle,
} from "lucide-react";
import { useNavigate } from "react-router-dom";
import finGLogo from "../../assets/fin-g-logo.png";
import { useNotifications } from "../../context/NotificationContext";
import { useTheme } from "../../context/ThemeContext";
import { useToast } from "../../context/ToastContext";
import { finGApi } from "../../services/api";
import { formatRelativeTime } from "../../utils/formatters";
import FinGMarkdown from "./FinGMarkdown";

const SUGGESTED_QUESTIONS = [
  {
    text: "Analyze My Expenses.",
    hint: "Breakdown & spending insights",
    icon: BarChart3,
  },
  {
    text: "Show My Monthly Savings.",
    hint: "Income vs expense balance",
    icon: TrendingUp,
  },
  {
    text: "Where Am I Spending More?",
    hint: "Top expense categories",
    icon: Wallet,
  },
  {
    text: "Help Me Manage My Budget.",
    hint: "Utilization & smart tips",
    icon: PiggyBank,
  },
];

const VIEW_ROUTES = {
  overview: "/dashboard",
  transactions: "/dashboard/transactions",
  analytics: "/dashboard/analytics",
  reports: "/dashboard/reports",
  budgets: "/dashboard/budgets",
};

export default function FinGChatbot() {
  const { isDark } = useTheme();
  const { showToast } = useToast();
  const { refreshNotifications } = useNotifications();
  const navigate = useNavigate();
  const shouldReduceMotion = useReducedMotion();

  const [isOpen, setIsOpen] = useState(false);
  const [hasUnreadBadge, setHasUnreadBadge] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);

  const [sessions, setSessions] = useState([]);
  const [sessionsLoading, setSessionsLoading] = useState(false);
  const [conversationId, setConversationId] = useState(null);
  const [messages, setMessages] = useState([]);

  const [input, setInput] = useState("");
  const [isSending, setIsSending] = useState(false);
  const [resolvingActionId, setResolvingActionId] = useState(null);
  const [errorState, setErrorState] = useState(null);
  const [copiedId, setCopiedId] = useState(null);

  // Voice Command State (SpeechRecognition)
  const [isListening, setIsListening] = useState(false);
  const [voiceCapturedHint, setVoiceCapturedHint] = useState(false);
  const recognitionRef = useRef(null);

  const messagesEndRef = useRef(null);
  const inputRef = useRef(null);
  const isOpenRef = useRef(isOpen);

  useEffect(() => {
    isOpenRef.current = isOpen;
    if (isOpen) {
      setHasUnreadBadge(false);
      setTimeout(() => {
        inputRef.current?.focus();
      }, 150);
    }
  }, [isOpen]);

  // Clean up speech recognition on unmount
  useEffect(() => {
    return () => {
      if (recognitionRef.current) {
        try {
          recognitionRef.current.stop();
        } catch {
          // ignore
        }
      }
    };
  }, []);

  const scrollToBottom = useCallback(() => {
    messagesEndRef.current?.scrollIntoView({
      behavior: shouldReduceMotion ? "auto" : "smooth",
    });
  }, [shouldReduceMotion]);

  useEffect(() => {
    if (isOpen) {
      scrollToBottom();
    }
  }, [messages, isSending, errorState, isOpen, scrollToBottom]);

  const fetchSessions = useCallback(async () => {
    try {
      setSessionsLoading(true);
      const data = await finGApi.listSessions();
      setSessions(data.sessions || []);
    } catch {
      // Non-blocking history fetch
    } finally {
      setSessionsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (isOpen) {
      fetchSessions();
    }
  }, [isOpen, fetchSessions]);

  const applyDashboardEffects = useCallback(
    (res) => {
      if (Array.isArray(res.ui_actions)) {
        res.ui_actions.forEach((act) => {
          if (act.type === "update_dashboard_filter" && act.payload) {
            const p = act.payload;
            const route = VIEW_ROUTES[p.target_view] || "/dashboard";
            const sp = new URLSearchParams();
            if (p.range_key) sp.set("range", p.range_key);
            if (p.period) sp.set("period", p.period);
            if (p.start_date) sp.set("start_date", p.start_date);
            if (p.end_date) sp.set("end_date", p.end_date);
            if (p.category) sp.set("category", p.category);
            if (p.transaction_type) sp.set("type", p.transaction_type);
            if (p.search) sp.set("search", p.search);
            const qs = sp.toString();
            navigate(`${route}${qs ? `?${qs}` : ""}`);
          }
        });
      }

      if (res.refresh_dashboard || (res.ui_actions && res.ui_actions.length > 0)) {
        window.dispatchEvent(new CustomEvent("fintrack:dashboard-refresh"));
      }

      if (res.refresh_dashboard) {
        refreshNotifications();
      }

      if (Array.isArray(res.alerts)) {
        res.alerts.forEach((alert) => {
          showToast({
            title: alert.title,
            message: alert.message,
            type: alert.type === "danger" ? "error" : "warning",
            duration: 6000,
          });
        });
      }
    },
    [navigate, refreshNotifications, showToast]
  );

  const handleLoadSession = async (sessionId) => {
    try {
      const data = await finGApi.getSession(sessionId);
      setConversationId(sessionId);
      setMessages(data.messages || []);
      setErrorState(null);
      setShowHistory(false);
      setConfirmClear(false);
    } catch (err) {
      showToast({
        title: "Could not load conversation",
        message: err.message,
        type: "error",
      });
    }
  };

  const handleStartNewChat = () => {
    setConversationId(null);
    setMessages([]);
    setErrorState(null);
    setShowHistory(false);
    setConfirmClear(false);
    setVoiceCapturedHint(false);
    setTimeout(() => inputRef.current?.focus(), 100);
  };

  const handleSendMessage = async (rawText, options = {}) => {
    const text = (rawText ?? input).trim();
    if (!text || isSending) return;

    const { isRetry = false } = options;
    setErrorState(null);
    setConfirmClear(false);
    setShowHistory(false);
    setVoiceCapturedHint(false);

    if (!isRetry) {
      setInput("");
      const optimisticUserMsg = {
        id: `temp-${Date.now()}`,
        role: "user",
        content: text,
        created_at: new Date().toISOString(),
      };
      setMessages((prev) => [
        ...prev.filter((m) => !String(m.id).startsWith("temp-")),
        optimisticUserMsg,
      ]);
    }

    setIsSending(true);
    try {
      const res = await finGApi.chat({
        message: text,
        conversation_id: conversationId,
      });

      setConversationId(res.conversation_id);
      setMessages((prev) => {
        const cleaned = prev
          .filter((m) => !String(m.id).startsWith("temp-"))
          .map((m) => {
            if (
              res.resolved_action &&
              m.pending_action?.action_id === res.resolved_action.action_id
            ) {
              return { ...m, pending_action: res.resolved_action };
            }
            if (
              m.pending_action?.status === "pending" &&
              res.pending_action &&
              m.pending_action.action_id !== res.pending_action.action_id
            ) {
              return {
                ...m,
                pending_action: { ...m.pending_action, status: "cancelled" },
              };
            }
            return m;
          });

        if (res.user_message) cleaned.push(res.user_message);
        if (res.message) {
          cleaned.push(res.message);
        } else {
          cleaned.push({
            id: `ai-${Date.now()}`,
            role: "assistant",
            content: res.reply,
            pending_action: res.pending_action || null,
            created_at: new Date().toISOString(),
          });
        }
        return cleaned;
      });

      applyDashboardEffects(res);

      if (!isOpenRef.current) {
        setHasUnreadBadge(true);
      }
      fetchSessions();
    } catch (err) {
      const errMsg =
        err.message || "FIN-G could not process your request. Please retry.";
      setErrorState({
        message: errMsg,
        failedPrompt: text,
        retryable: true,
      });
      showToast({
        title: "FIN-G Assistant Error",
        message: errMsg,
        type: "error",
      });
    } finally {
      setIsSending(false);
    }
  };

  const handleConfirmAction = async (actionId) => {
    if (!actionId || resolvingActionId) return;
    setResolvingActionId(actionId);
    try {
      const res = await finGApi.confirmAction(actionId);
      setMessages((prev) => {
        const updated = prev.map((m) =>
          m.pending_action?.action_id === actionId
            ? { ...m, pending_action: res.action }
            : m
        );
        if (res.message) {
          updated.push(res.message);
        } else {
          updated.push({
            id: `ai-confirm-${Date.now()}`,
            role: "assistant",
            content: res.reply,
            created_at: new Date().toISOString(),
          });
        }
        return updated;
      });

      showToast({
        title: "Action Completed",
        message: "FINTRACK records and dashboard updated.",
        type: "success",
      });

      applyDashboardEffects(res);
      fetchSessions();
    } catch (err) {
      showToast({
        title: "Action Failed",
        message: err.message,
        type: "error",
      });
    } finally {
      setResolvingActionId(null);
    }
  };

  const handleCancelAction = async (actionId) => {
    if (!actionId || resolvingActionId) return;
    setResolvingActionId(actionId);
    try {
      const res = await finGApi.cancelAction(actionId);
      setMessages((prev) => {
        const updated = prev.map((m) =>
          m.pending_action?.action_id === actionId
            ? { ...m, pending_action: res.action }
            : m
        );
        if (res.message) {
          updated.push(res.message);
        }
        return updated;
      });
      fetchSessions();
    } catch (err) {
      showToast({
        title: "Cancel Failed",
        message: err.message,
        type: "error",
      });
    } finally {
      setResolvingActionId(null);
    }
  };

  const handleRegenerate = async () => {
    if (isSending || !conversationId) return;
    setErrorState(null);
    setIsSending(true);

    try {
      const res = await finGApi.chat({
        conversation_id: conversationId,
        regenerate: true,
      });

      setMessages((prev) => {
        const withoutLastAi =
          prev.length > 0 && prev[prev.length - 1].role === "assistant"
            ? prev.slice(0, -1)
            : prev;
        return [
          ...withoutLastAi,
          res.message || {
            id: `ai-${Date.now()}`,
            role: "assistant",
            content: res.reply,
            pending_action: res.pending_action || null,
            created_at: new Date().toISOString(),
          },
        ];
      });
      applyDashboardEffects(res);
      fetchSessions();
    } catch (err) {
      showToast({
        title: "Regenerate Failed",
        message: err.message,
        type: "error",
      });
    } finally {
      setIsSending(false);
    }
  };

  const handleConfirmClear = async () => {
    try {
      if (conversationId) {
        await finGApi.deleteSession(conversationId);
      }
      setConversationId(null);
      setMessages([]);
      setErrorState(null);
      setConfirmClear(false);
      setVoiceCapturedHint(false);
      fetchSessions();
      showToast({
        title: "Conversation Cleared",
        message: "Started a fresh FIN-G chat session.",
        type: "info",
      });
    } catch (err) {
      showToast({
        title: "Clear Failed",
        message: err.message,
        type: "error",
      });
    }
  };

  const handleDeleteSessionFromHistory = async (e, sid) => {
    e.stopPropagation();
    try {
      await finGApi.deleteSession(sid);
      if (sid === conversationId) {
        setConversationId(null);
        setMessages([]);
      }
      fetchSessions();
    } catch (err) {
      showToast({
        title: "Could not delete chat",
        message: err.message,
        type: "error",
      });
    }
  };

  const handleCopy = async (msgId, text) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(msgId);
      setTimeout(() => setCopiedId(null), 1800);
    } catch {
      showToast({
        title: "Copy Unavailable",
        message: "Clipboard access was blocked by the browser.",
        type: "warning",
      });
    }
  };

  const handleToggleVoice = () => {
    if (isListening) {
      try {
        recognitionRef.current?.stop();
      } catch {
        // ignore
      }
      setIsListening(false);
      return;
    }

    const SpeechRec =
      window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRec) {
      showToast({
        title: "Voice Input Unsupported",
        message:
          "Speech recognition is not supported in this browser. Please type your command.",
        type: "warning",
      });
      return;
    }

    try {
      const recognition = new SpeechRec();
      recognition.lang = "en-IN";
      recognition.continuous = false;
      recognition.interimResults = true;
      recognition.maxAlternatives = 1;

      recognition.onstart = () => {
        setIsListening(true);
        setVoiceCapturedHint(false);
      };

      recognition.onresult = (event) => {
        let transcript = "";
        for (let i = 0; i < event.results.length; i += 1) {
          transcript += event.results[i][0].transcript;
        }
        setInput(transcript.trim());
        if (event.results[event.results.length - 1]?.isFinal) {
          setVoiceCapturedHint(true);
        }
      };

      recognition.onerror = (event) => {
        setIsListening(false);
        const msg =
          event.error === "not-allowed"
            ? "Microphone permission was denied. Allow mic access in browser settings."
            : event.error === "no-speech"
            ? "No speech detected. Try speaking closer to the microphone."
            : "Voice recognition failed. Please try typing your command.";
        showToast({
          title: "Voice Command",
          message: msg,
          type: "warning",
        });
      };

      recognition.onend = () => {
        setIsListening(false);
        setTimeout(() => inputRef.current?.focus(), 60);
      };

      recognitionRef.current = recognition;
      recognition.start();
    } catch {
      setIsListening(false);
      showToast({
        title: "Microphone Error",
        message: "Unable to start microphone input.",
        type: "error",
      });
    }
  };

  const handleKeyDown = (e) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSendMessage();
    }
  };

  // Explicit Theme Tokens matching Light Mode (#FFFFFF/#F8FAFC/#F1F5F9) & Dark Mode (#111827/#0B1220/#0F172A/#1E293B)
  const theme = isDark
    ? {
        windowBg: "bg-[#111827]/95 backdrop-blur-xl",
        headerBg: "bg-[#0B1220]",
        chatBg: "bg-[#0F172A]",
        aiBubble: "bg-[#1E293B] border border-slate-700/60",
        userBubble: "bg-[#2563EB] text-white",
        primaryText: "text-[#F8FAFC]",
        secondaryText: "text-[#94A3B8]",
        border: "border-slate-700/70",
        cardBg:
          "bg-[#1E293B]/90 hover:bg-[#1E293B] border-slate-700/70 hover:border-blue-500/60",
        confirmBg: "bg-[#1E293B] border-blue-500/40",
        inputBg:
          "bg-[#0F172A] border-slate-700/80 text-[#F8FAFC] placeholder:text-[#94A3B8]",
        shadow:
          "shadow-[0_24px_70px_-15px_rgba(2,6,23,0.85),0_0_32px_-8px_rgba(37,99,235,0.28)]",
        iconBtn:
          "text-[#94A3B8] hover:text-[#F8FAFC] hover:bg-slate-800/80",
        drawerBg: "bg-[#0B1220]/98 border-slate-700/70",
      }
    : {
        windowBg: "bg-[#FFFFFF]",
        headerBg: "bg-[#FFFFFF]",
        chatBg: "bg-[#F8FAFC]",
        aiBubble: "bg-[#F1F5F9] border border-slate-200/80",
        userBubble: "bg-[#2563EB] text-white",
        primaryText: "text-[#0F172A]",
        secondaryText: "text-[#64748B]",
        border: "border-slate-200",
        cardBg:
          "bg-[#FFFFFF] hover:bg-slate-50 border-slate-200 hover:border-blue-400 shadow-sm",
        confirmBg: "bg-[#FFFFFF] border-blue-200 shadow-sm",
        inputBg:
          "bg-[#F8FAFC] border-slate-200 text-[#0F172A] placeholder:text-[#64748B]",
        shadow: "shadow-[0_24px_60px_-15px_rgba(15,23,42,0.2)]",
        iconBtn: "text-[#64748B] hover:text-[#0F172A] hover:bg-slate-100",
        drawerBg: "bg-[#FFFFFF] border-slate-200",
      };

  const lastAiIndex = (() => {
    for (let i = messages.length - 1; i >= 0; i -= 1) {
      if (messages[i].role === "assistant") return i;
    }
    return -1;
  })();

  return (
    <>
      {/* Main Floating Chat Button (Bottom-Right Corner) */}
      <AnimatePresence>
        {!isOpen && (
          <motion.div
            initial={
              shouldReduceMotion ? { opacity: 0 } : { opacity: 0, scale: 0.8, y: 16 }
            }
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={
              shouldReduceMotion ? { opacity: 0 } : { opacity: 0, scale: 0.85, y: 12 }
            }
            transition={{ duration: shouldReduceMotion ? 0 : 0.22 }}
            className="fixed bottom-5 right-5 z-40"
          >
            <motion.button
              type="button"
              onClick={() => setIsOpen(true)}
              whileHover={shouldReduceMotion ? undefined : { scale: 1.05, y: -2 }}
              whileTap={shouldReduceMotion ? undefined : { scale: 0.96 }}
              aria-label="Open FIN-G AI Assistant"
              data-testid="fin-g-launcher"
              className={`group relative flex items-center gap-3 pl-2.5 pr-4 py-2.5 rounded-2xl border transition-all duration-300 ${
                isDark
                  ? "bg-[#111827]/95 border-blue-500/40 text-[#F8FAFC] shadow-[0_12px_35px_-6px_rgba(37,99,235,0.5)]"
                  : "bg-[#FFFFFF] border-blue-200 text-[#0F172A] shadow-[0_14px_35px_-8px_rgba(37,99,235,0.28)]"
              }`}
            >
              {!shouldReduceMotion && (
                <span className="pointer-events-none absolute -inset-0.5 rounded-2xl bg-gradient-to-r from-blue-500/30 to-emerald-500/30 blur-md opacity-70 group-hover:opacity-100 transition-opacity -z-10" />
              )}

              <div className="relative w-10 h-10 rounded-xl overflow-hidden border border-white/30 bg-[#EAEDF1] shrink-0">
                <img
                  src={finGLogo}
                  alt="FIN-G Assistant"
                  className="w-full h-full object-cover"
                />
                <span className="absolute -bottom-0.5 -right-0.5 w-3.5 h-3.5 rounded-full bg-[#10B981] border-2 border-white dark:border-[#111827]" />
              </div>

              <div className="text-left leading-tight">
                <div className="flex items-center gap-1.5">
                  <span className="text-sm font-extrabold tracking-tight">
                    FIN-G
                  </span>
                  <Sparkles className="w-3.5 h-3.5 text-[#10B981]" />
                </div>
                <p className={`text-[11px] font-medium ${theme.secondaryText}`}>
                  AI Action Assistant
                </p>
              </div>

              {hasUnreadBadge && (
                <span className="absolute -top-1.5 -right-1.5 w-4 h-4 rounded-full bg-[#10B981] text-white text-[10px] font-bold flex items-center justify-center shadow">
                  1
                </span>
              )}
            </motion.button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Floating Chat Window */}
      <AnimatePresence>
        {isOpen && (
          <motion.section
            role="dialog"
            aria-label="FIN-G Intelligent Financial Assistant"
            data-testid="fin-g-window"
            initial={
              shouldReduceMotion
                ? { opacity: 0 }
                : { opacity: 0, y: 24, scale: 0.94 }
            }
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={
              shouldReduceMotion
                ? { opacity: 0 }
                : { opacity: 0, y: 20, scale: 0.95 }
            }
            transition={{
              duration: shouldReduceMotion ? 0 : 0.24,
              ease: [0.22, 1, 0.36, 1],
            }}
            className={`fixed inset-2 sm:inset-auto sm:bottom-5 sm:right-5 z-50 sm:w-[430px] md:w-[450px] h-[calc(100dvh-1rem)] sm:h-[625px] sm:max-h-[calc(100vh-5.5rem)] rounded-2xl border flex flex-col overflow-hidden transition-colors duration-300 ${theme.windowBg} ${theme.border} ${theme.shadow}`}
          >
            {/* Chat Header */}
            <header
              className={`px-4 py-3 border-b flex items-center justify-between gap-2 shrink-0 transition-colors duration-300 ${theme.headerBg} ${theme.border}`}
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className="relative w-10 h-10 rounded-xl overflow-hidden border border-white/25 bg-[#EAEDF1] shrink-0">
                  <img
                    src={finGLogo}
                    alt="FIN-G"
                    className="w-full h-full object-cover"
                  />
                  <span
                    title="FIN-G Online"
                    className="absolute bottom-0 right-0 w-3 h-3 rounded-full bg-[#10B981] border-2 border-white dark:border-[#0B1220]"
                  />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <h2 className={`text-sm font-extrabold truncate ${theme.primaryText}`}>
                      FIN-G
                    </h2>
                    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[10px] font-semibold bg-[#10B981]/15 text-[#10B981]">
                      <span className="w-1.5 h-1.5 rounded-full bg-[#10B981]" />
                      Online
                    </span>
                  </div>
                  <p className={`text-[11px] truncate ${theme.secondaryText}`}>
                    Just Ask. FIN-G Gets It Done.
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => setShowHistory((s) => !s)}
                  title="Recent Conversations"
                  aria-label="Recent FIN-G conversations"
                  className={`p-1.5 rounded-lg transition-colors ${theme.iconBtn}`}
                >
                  <History className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={handleStartNewChat}
                  title="New Conversation"
                  aria-label="New conversation"
                  className={`p-1.5 rounded-lg transition-colors ${theme.iconBtn}`}
                >
                  <MessageSquarePlus className="w-4 h-4" />
                </button>
                {messages.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setConfirmClear((c) => !c)}
                    title="Clear Conversation"
                    aria-label="Clear conversation"
                    className={`p-1.5 rounded-lg transition-colors ${theme.iconBtn}`}
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setIsOpen(false)}
                  title="Minimize"
                  aria-label="Minimize FIN-G"
                  className={`p-1.5 rounded-lg transition-colors ${theme.iconBtn}`}
                >
                  <Minus className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setIsOpen(false)}
                  title="Close"
                  aria-label="Close FIN-G"
                  className={`p-1.5 rounded-lg transition-colors ${theme.iconBtn}`}
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </header>

            {/* Clear Conversation Confirmation Bar */}
            <AnimatePresence>
              {confirmClear && (
                <motion.div
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: "auto" }}
                  exit={{ opacity: 0, height: 0 }}
                  className={`px-4 py-2.5 border-b flex items-center justify-between gap-2 text-xs overflow-hidden ${theme.border} ${
                    isDark ? "bg-rose-950/40" : "bg-rose-50"
                  }`}
                >
                  <span className={theme.primaryText}>
                    Clear this conversation?
                  </span>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => setConfirmClear(false)}
                      className={`px-2.5 py-1 rounded-lg font-medium ${theme.secondaryText}`}
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={handleConfirmClear}
                      className="px-2.5 py-1 rounded-lg font-semibold bg-rose-600 text-white hover:bg-rose-500"
                    >
                      Clear
                    </button>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>

            {/* Body: History Overlay OR Conversation Area */}
            <div
              className={`relative flex-1 overflow-hidden flex flex-col transition-colors duration-300 ${theme.chatBg}`}
            >
              <AnimatePresence>
                {showHistory && (
                  <motion.div
                    initial={
                      shouldReduceMotion ? { opacity: 0 } : { opacity: 0, y: -8 }
                    }
                    animate={{ opacity: 1, y: 0 }}
                    exit={
                      shouldReduceMotion ? { opacity: 0 } : { opacity: 0, y: -8 }
                    }
                    transition={{ duration: 0.18 }}
                    className={`absolute inset-0 z-20 flex flex-col border-b ${theme.drawerBg}`}
                  >
                    <div
                      className={`px-4 py-3 border-b flex items-center justify-between ${theme.border}`}
                    >
                      <span
                        className={`text-xs font-bold uppercase tracking-wider ${theme.secondaryText}`}
                      >
                        Recent Conversations
                      </span>
                      <button
                        type="button"
                        onClick={() => setShowHistory(false)}
                        className="text-xs font-semibold text-[#2563EB]"
                      >
                        Back to Chat
                      </button>
                    </div>
                    <div className="flex-1 overflow-y-auto p-3 space-y-2">
                      {sessionsLoading ? (
                        <p className={`text-xs p-3 ${theme.secondaryText}`}>
                          Loading history...
                        </p>
                      ) : sessions.length === 0 ? (
                        <p
                          className={`text-xs p-4 text-center ${theme.secondaryText}`}
                        >
                          No past FIN-G conversations yet. Start chatting below!
                        </p>
                      ) : (
                        sessions.map((s) => (
                          <div
                            key={s.id}
                            onClick={() => handleLoadSession(s.id)}
                            className={`p-3 rounded-xl border cursor-pointer transition-all flex items-start justify-between gap-2 ${
                              s.id === conversationId
                                ? "border-[#2563EB] bg-[#2563EB]/10"
                                : theme.cardBg
                            }`}
                          >
                            <div className="min-w-0">
                              <p
                                className={`text-xs font-semibold truncate ${theme.primaryText}`}
                              >
                                {s.title}
                              </p>
                              {s.preview && (
                                <p
                                  className={`text-[11px] truncate mt-0.5 ${theme.secondaryText}`}
                                >
                                  {s.preview}
                                </p>
                              )}
                              <p
                                className={`text-[10px] mt-1 ${theme.secondaryText}`}
                              >
                                {formatRelativeTime(s.updated_at)} •{" "}
                                {s.message_count} msgs
                              </p>
                            </div>
                            <button
                              type="button"
                              onClick={(e) =>
                                handleDeleteSessionFromHistory(e, s.id)
                              }
                              aria-label="Delete conversation"
                              className={`p-1 rounded-lg ${theme.iconBtn}`}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ))
                      )}
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>

              {/* Conversation Scroll Area */}
              <div className="flex-1 overflow-y-auto p-4 space-y-4">
                {messages.length === 0 ? (
                  /* Welcome Screen */
                  <motion.div
                    initial={
                      shouldReduceMotion ? false : { opacity: 0, y: 10 }
                    }
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.25 }}
                    className="space-y-5 pt-2"
                  >
                    <div className="flex flex-col items-center text-center px-2">
                      <motion.div
                        animate={
                          shouldReduceMotion ? undefined : { y: [0, -4, 0] }
                        }
                        transition={{
                          duration: 3,
                          repeat: Infinity,
                          ease: "easeInOut",
                        }}
                        className="relative mb-3"
                      >
                        <div className="absolute -inset-2 rounded-2xl bg-gradient-to-tr from-[#2563EB]/25 to-[#10B981]/25 blur-lg" />
                        <div className="relative w-14 h-14 rounded-2xl overflow-hidden border border-white/30 bg-[#EAEDF1] shadow-lg">
                          <img
                            src={finGLogo}
                            alt="FIN-G Welcome"
                            className="w-full h-full object-cover"
                          />
                        </div>
                      </motion.div>

                      <h3
                        className={`text-base font-extrabold ${theme.primaryText}`}
                      >
                        Hey! I&apos;m FIN-G.
                      </h3>
                      <p
                        className={`text-xs mt-1.5 leading-relaxed ${theme.secondaryText}`}
                      >
                        Your personal finance assistant, ready to help you
                        understand your money better.
                      </p>
                      <p
                        className={`text-xs mt-1 leading-relaxed ${theme.secondaryText}`}
                      >
                        Ask me anything about your expenses, income, savings, and
                        budgets—or ask me to add, update, or filter them!
                      </p>
                    </div>

                    {/* 4 Suggested Question Cards */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      {SUGGESTED_QUESTIONS.map((q) => {
                        const Icon = q.icon;
                        return (
                          <motion.button
                            key={q.text}
                            type="button"
                            onClick={() => handleSendMessage(q.text)}
                            whileHover={
                              shouldReduceMotion ? undefined : { y: -2 }
                            }
                            whileTap={
                              shouldReduceMotion ? undefined : { scale: 0.98 }
                            }
                            className={`text-left p-3 rounded-xl border transition-all ${theme.cardBg}`}
                          >
                            <div className="flex items-center gap-2 mb-1">
                              <div className="w-6 h-6 rounded-lg bg-[#10B981]/15 text-[#10B981] flex items-center justify-center shrink-0">
                                <Icon className="w-3.5 h-3.5" />
                              </div>
                              <span
                                className={`text-xs font-bold leading-snug ${theme.primaryText}`}
                              >
                                {q.text}
                              </span>
                            </div>
                            <p className={`text-[11px] ${theme.secondaryText}`}>
                              {q.hint}
                            </p>
                          </motion.button>
                        );
                      })}
                    </div>
                  </motion.div>
                ) : (
                  /* Messages List */
                  messages.map((msg, idx) => {
                    const isUser = msg.role === "user";
                    const isLatestAi = idx === lastAiIndex;
                    const pending = msg.pending_action;

                    return (
                      <motion.div
                        key={msg.id || idx}
                        initial={
                          shouldReduceMotion ? false : { opacity: 0, y: 8 }
                        }
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ duration: 0.2 }}
                        className={`flex flex-col ${
                          isUser ? "items-end" : "items-start"
                        }`}
                      >
                        <div
                          className={`max-w-[90%] rounded-2xl px-3.5 py-2.5 overflow-hidden transition-colors duration-300 ${
                            isUser
                              ? `${theme.userBubble} rounded-br-sm shadow-sm`
                              : `${theme.aiBubble} rounded-bl-sm`
                          }`}
                        >
                          {isUser ? (
                            <p className="text-[13px] leading-relaxed whitespace-pre-wrap break-words">
                              {msg.content}
                            </p>
                          ) : (
                            <FinGMarkdown
                              content={msg.content}
                              isDark={isDark}
                            />
                          )}
                        </div>

                        {/* Interactive Confirmation Preview Card */}
                        {!isUser && pending && pending.preview && (
                          <motion.div
                            initial={
                              shouldReduceMotion
                                ? false
                                : { opacity: 0, scale: 0.97, y: 6 }
                            }
                            animate={{ opacity: 1, scale: 1, y: 0 }}
                            transition={{ duration: 0.2 }}
                            data-testid="fin-g-confirmation-card"
                            className={`mt-2 w-full max-w-[92%] rounded-2xl border p-3.5 space-y-3 transition-colors duration-300 ${theme.confirmBg}`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span
                                className={`text-xs font-extrabold ${theme.primaryText}`}
                              >
                                {pending.preview.title}
                              </span>
                              {pending.status === "confirmed" && (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/15 text-[#10B981]">
                                  <CheckCircle2 className="w-3 h-3" />
                                  Confirmed
                                </span>
                              )}
                              {pending.status === "cancelled" && (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-500/15 text-slate-400">
                                  <XCircle className="w-3 h-3" />
                                  Cancelled
                                </span>
                              )}
                            </div>

                            <div className="space-y-1.5 text-xs">
                              {(pending.preview.fields || []).map((f) => (
                                <div
                                  key={f.label}
                                  className="flex items-center justify-between gap-3"
                                >
                                  <span className={theme.secondaryText}>
                                    {f.label}
                                  </span>
                                  <span
                                    className={`font-semibold text-right ${theme.primaryText}`}
                                  >
                                    {f.value}
                                  </span>
                                </div>
                              ))}
                            </div>

                            {pending.status === "pending" && (
                              <div className="flex items-center gap-2 pt-1">
                                <button
                                  type="button"
                                  disabled={
                                    resolvingActionId === pending.action_id
                                  }
                                  onClick={() =>
                                    handleConfirmAction(pending.action_id)
                                  }
                                  className={`flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold text-white shadow transition-all disabled:opacity-60 ${
                                    pending.preview.variant === "danger"
                                      ? "bg-rose-600 hover:bg-rose-500"
                                      : "bg-[#10B981] hover:bg-emerald-500"
                                  }`}
                                >
                                  {resolvingActionId === pending.action_id && (
                                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                  )}
                                  {pending.preview.confirm_label || "Confirm"}
                                </button>
                                <button
                                  type="button"
                                  disabled={
                                    resolvingActionId === pending.action_id
                                  }
                                  onClick={() =>
                                    handleCancelAction(pending.action_id)
                                  }
                                  className={`px-3.5 py-2 rounded-xl text-xs font-semibold border transition-colors disabled:opacity-50 ${theme.border} ${theme.secondaryText} hover:bg-slate-500/10`}
                                >
                                  Cancel
                                </button>
                              </div>
                            )}
                          </motion.div>
                        )}

                        {/* AI Message Actions: Copy & Regenerate */}
                        {!isUser && (
                          <div className="flex items-center gap-2 mt-1 px-1">
                            <button
                              type="button"
                              onClick={() => handleCopy(msg.id, msg.content)}
                              className={`inline-flex items-center gap-1 text-[11px] font-medium transition-colors ${theme.secondaryText} hover:text-[#10B981]`}
                            >
                              {copiedId === msg.id ? (
                                <>
                                  <Check className="w-3 h-3 text-[#10B981]" />
                                  <span className="text-[#10B981]">Copied</span>
                                </>
                              ) : (
                                <>
                                  <Copy className="w-3 h-3" />
                                  <span>Copy</span>
                                </>
                              )}
                            </button>

                            {isLatestAi && conversationId && !pending && (
                              <button
                                type="button"
                                disabled={isSending}
                                onClick={handleRegenerate}
                                className={`inline-flex items-center gap-1 text-[11px] font-medium transition-colors disabled:opacity-40 ${theme.secondaryText} hover:text-[#2563EB]`}
                              >
                                <RotateCcw className="w-3 h-3" />
                                <span>Regenerate</span>
                              </button>
                            )}
                          </div>
                        )}
                      </motion.div>
                    );
                  })
                )}

                {/* Typing Indicator */}
                {isSending && (
                  <motion.div
                    initial={
                      shouldReduceMotion ? false : { opacity: 0, y: 6 }
                    }
                    animate={{ opacity: 1, y: 0 }}
                    className="flex items-start"
                  >
                    <div
                      className={`rounded-2xl rounded-bl-sm px-3.5 py-2.5 flex items-center gap-2.5 ${theme.aiBubble}`}
                    >
                      <div className="flex items-center gap-1">
                        {[0, 1, 2].map((dot) => (
                          <motion.span
                            key={dot}
                            animate={
                              shouldReduceMotion
                                ? undefined
                                : { y: [0, -4, 0], opacity: [0.45, 1, 0.45] }
                            }
                            transition={{
                              duration: 0.75,
                              repeat: Infinity,
                              delay: dot * 0.15,
                            }}
                            className="w-1.5 h-1.5 rounded-full bg-[#10B981]"
                          />
                        ))}
                      </div>
                      <span
                        className={`text-xs font-medium ${theme.secondaryText}`}
                      >
                        FIN-G is thinking...
                      </span>
                    </div>
                  </motion.div>
                )}

                {/* Error Recovery Banner */}
                {errorState && (
                  <div
                    className={`rounded-xl border p-3 flex items-start gap-2.5 text-xs ${
                      isDark
                        ? "border-rose-500/40 bg-rose-950/40 text-rose-200"
                        : "border-rose-200 bg-rose-50 text-rose-800"
                    }`}
                  >
                    <AlertCircle className="w-4 h-4 text-rose-500 shrink-0 mt-0.5" />
                    <div className="flex-1 min-w-0 space-y-2">
                      <p className="leading-relaxed">{errorState.message}</p>
                      {errorState.retryable && errorState.failedPrompt && (
                        <button
                          type="button"
                          onClick={() =>
                            handleSendMessage(errorState.failedPrompt, {
                              isRetry: true,
                            })
                          }
                          className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-[11px] font-semibold bg-[#2563EB] text-white hover:bg-blue-500"
                        >
                          <RotateCcw className="w-3 h-3" />
                          Retry
                        </button>
                      )}
                    </div>
                  </div>
                )}

                <div ref={messagesEndRef} />
              </div>
            </div>

            {/* Footer Input Area */}
            <div
              className={`p-3 border-t shrink-0 transition-colors duration-300 ${theme.headerBg} ${theme.border}`}
            >
              {/* Voice Status Strip */}
              {(isListening || voiceCapturedHint) && (
                <div className="flex items-center justify-between gap-2 mb-2 px-1">
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#10B981]">
                    <span
                      className={`w-2 h-2 rounded-full ${
                        isListening ? "bg-rose-500 animate-pulse" : "bg-[#10B981]"
                      }`}
                    />
                    {isListening
                      ? "Listening... Speak your command"
                      : "Voice recognized — review & press Send"}
                  </span>
                </div>
              )}

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  handleSendMessage();
                }}
                className="flex items-end gap-2"
              >
                <textarea
                  ref={inputRef}
                  rows={1}
                  maxLength={2000}
                  value={input}
                  onChange={(e) => {
                    setInput(e.target.value);
                    if (voiceCapturedHint) setVoiceCapturedHint(false);
                  }}
                  onKeyDown={handleKeyDown}
                  placeholder="Ask FIN-G to add, edit, or analyze..."
                  aria-label="Message FIN-G"
                  className={`flex-1 resize-none rounded-xl border px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#2563EB]/40 focus:border-[#2563EB] transition-colors max-h-28 ${theme.inputBg}`}
                />

                {/* Voice Command Button */}
                <button
                  type="button"
                  onClick={handleToggleVoice}
                  aria-label={
                    isListening ? "Stop voice input" : "Voice command input"
                  }
                  title={
                    isListening ? "Stop listening" : "Speak a financial command"
                  }
                  className={`p-2.5 rounded-xl border transition-all shrink-0 ${
                    isListening
                      ? "border-rose-500 bg-rose-500/15 text-rose-500 animate-pulse"
                      : `${theme.border} ${theme.iconBtn}`
                  }`}
                >
                  {isListening ? (
                    <MicOff className="w-4 h-4" />
                  ) : (
                    <Mic className="w-4 h-4" />
                  )}
                </button>

                {/* Send Button */}
                <motion.button
                  type="submit"
                  disabled={isSending || !input.trim()}
                  whileHover={
                    shouldReduceMotion || isSending || !input.trim()
                      ? undefined
                      : { scale: 1.04 }
                  }
                  whileTap={
                    shouldReduceMotion || isSending || !input.trim()
                      ? undefined
                      : { scale: 0.95 }
                  }
                  aria-label="Send message to FIN-G"
                  className="p-2.5 rounded-xl bg-[#2563EB] hover:bg-blue-500 text-white shadow-md disabled:opacity-45 disabled:cursor-not-allowed transition-all shrink-0"
                >
                  <Send className="w-4 h-4" />
                </motion.button>
              </form>
              <div className="flex items-center justify-between mt-1.5 px-1">
                <span className={`text-[10px] ${theme.secondaryText}`}>
                  Money Tracking & Dashboard AI • Confirmation required for edits
                </span>
                {input.length > 1500 && (
                  <span
                    className={`text-[10px] font-mono ${theme.secondaryText}`}
                  >
                    {input.length}/2000
                  </span>
                )}
              </div>
            </div>
          </motion.section>
        )}
      </AnimatePresence>
    </>
  );
}
