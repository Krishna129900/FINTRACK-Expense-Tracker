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
      initial={shouldReduceMotion ? false : { opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{
        duration: shouldReduceMotion ? 0 : 0.34,
        delay: shouldReduceMotion ? 0 : delay,
        ease: [0.22, 1, 0.36, 1],
      }}
      whileHover={
        hover && !shouldReduceMotion
          ? { y: -3, transition: { duration: 0.18 } }
          : undefined
      }
      onClick={onClick}
      className={`fintrack-card rounded-2xl transition-all duration-200 ${
        hover
          ? "hover:border-[#4361EE]/35 hover:shadow-fintrack-lg"
          : ""
      } ${className}`}
    >
      {children}
    </motion.div>
  );
}
