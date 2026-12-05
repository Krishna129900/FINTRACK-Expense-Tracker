import { motion, useReducedMotion } from "framer-motion";

export default function GlassCard({
  children,
  className = "",
  hover = false,
  delay = 0,
  onClick,
}) {
  const shouldReduceMotion = useReducedMotion();

  return (
    <motion.div
      initial={shouldReduceMotion ? false : { opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{
        duration: shouldReduceMotion ? 0 : 0.35,
        delay: shouldReduceMotion ? 0 : delay,
        ease: [0.22, 1, 0.36, 1],
      }}
      whileHover={
        hover && !shouldReduceMotion
          ? { y: -3, transition: { duration: 0.18 } }
          : undefined
      }
      onClick={onClick}
      className={`glass-card rounded-2xl shadow-glass transition-colors duration-200 ${className}`}
    >
      {children}
    </motion.div>
  );
}
