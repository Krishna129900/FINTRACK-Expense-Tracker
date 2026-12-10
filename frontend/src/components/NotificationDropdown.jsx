import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import {
  AlertTriangle,
  Bell,
  CheckCheck,
  CheckCircle2,
  Info,
  XCircle,
} from "lucide-react";
import { useNotifications } from "../context/NotificationContext";
import { formatRelativeTime } from "../utils/formatters";

const TYPE_META = {
  success: { icon: CheckCircle2, color: "text-[#13B887]", bg: "bg-[#13B887]/12" },
  warning: { icon: AlertTriangle, color: "text-amber-500", bg: "bg-amber-500/12" },
  danger: { icon: XCircle, color: "text-rose-500", bg: "bg-rose-500/12" },
  info: { icon: Info, color: "text-[#4361EE]", bg: "bg-[#4361EE]/12" },
};

export default function NotificationDropdown() {
  const { notifications, unreadCount, markAsRead, markAllAsRead } =
    useNotifications();
  const [open, setOpen] = useState(false);
  const containerRef = useRef(null);
  const shouldReduceMotion = useReducedMotion();

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  return (
    <div className="relative" ref={containerRef}>
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-label="Open notifications"
        className="relative p-2.5 rounded-xl border border-[#E7EBF3] dark:border-white/15 bg-white dark:bg-[#16244C] text-[#101B3C] dark:text-slate-200 hover:border-[#4361EE]/50 hover:text-[#4361EE] transition-colors"
      >
        <Bell className="w-4 h-4" />
        {unreadCount > 0 && (
          <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-gradient-to-r from-[#4361EE] to-[#13B887] text-white text-[10px] font-bold flex items-center justify-center shadow">
            {unreadCount > 9 ? "9+" : unreadCount}
          </span>
        )}
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            initial={
              shouldReduceMotion
                ? { opacity: 0 }
                : { opacity: 0, y: 8, scale: 0.97 }
            }
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={
              shouldReduceMotion
                ? { opacity: 0 }
                : { opacity: 0, y: 6, scale: 0.97 }
            }
            transition={{ duration: shouldReduceMotion ? 0 : 0.16 }}
            className="absolute right-0 mt-2 w-80 sm:w-96 rounded-2xl border border-[#E7EBF3] dark:border-white/15 bg-white dark:bg-[#101B3C] shadow-fintrack-lg overflow-hidden z-50"
          >
            <div className="flex items-center justify-between px-4 py-3 border-b border-[#E7EBF3] dark:border-white/10">
              <div>
                <h3 className="text-sm font-bold text-[#101B3C] dark:text-white">
                  Notifications
                </h3>
                <p className="text-[11px] text-[#718096] dark:text-slate-400">
                  {unreadCount} unread alert{unreadCount === 1 ? "" : "s"}
                </p>
              </div>
              {unreadCount > 0 && (
                <button
                  type="button"
                  onClick={markAllAsRead}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[#4361EE] hover:underline"
                >
                  <CheckCheck className="w-3.5 h-3.5" />
                  Mark all read
                </button>
              )}
            </div>

            <div className="max-h-80 overflow-y-auto divide-y divide-[#E7EBF3]/70 dark:divide-white/10">
              {notifications.length === 0 ? (
                <div className="p-8 text-center text-xs text-[#718096] dark:text-slate-400">
                  No notifications yet. Activity alerts will appear here.
                </div>
              ) : (
                notifications.map((notif) => {
                  const meta =
                    TYPE_META[notif.notification_type] || TYPE_META.info;
                  const Icon = meta.icon;

                  return (
                    <div
                      key={notif.id}
                      onClick={() => {
                        if (!notif.is_read) markAsRead(notif.id);
                      }}
                      className={`p-3.5 flex items-start gap-3 transition-colors cursor-pointer ${
                        notif.is_read
                          ? "opacity-75 hover:bg-[#F5F7FC] dark:hover:bg-white/5"
                          : "bg-[#4361EE]/5 hover:bg-[#4361EE]/10"
                      }`}
                    >
                      <div className={`p-2 rounded-xl shrink-0 ${meta.bg}`}>
                        <Icon className={`w-4 h-4 ${meta.color}`} />
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between gap-2">
                          <p className="text-xs font-semibold text-[#101B3C] dark:text-white truncate">
                            {notif.title}
                          </p>
                          <span className="text-[10px] text-[#718096] dark:text-slate-400 shrink-0">
                            {formatRelativeTime(notif.created_at)}
                          </span>
                        </div>
                        <p className="text-xs text-[#718096] dark:text-slate-300 mt-0.5 leading-relaxed">
                          {notif.message}
                        </p>
                        {!notif.is_read && (
                          <span className="inline-block mt-1.5 text-[10px] font-semibold text-[#4361EE]">
                            Click to mark as read
                          </span>
                        )}
                      </div>
                      {!notif.is_read && (
                        <span className="w-2 h-2 rounded-full bg-[#4361EE] shrink-0 mt-1.5" />
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
