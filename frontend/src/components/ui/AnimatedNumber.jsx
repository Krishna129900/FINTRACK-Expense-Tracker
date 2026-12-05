import { useEffect, useRef, useState } from "react";
import { animate, useReducedMotion } from "framer-motion";
import { formatCurrency } from "../../utils/formatters";

export default function AnimatedNumber({
  value,
  currency = "INR",
  decimals,
  prefix = "",
  suffix = "",
  isCurrency = true,
  className = "",
}) {
  const shouldReduceMotion = useReducedMotion();
  const target = Number(value || 0);
  const [displayValue, setDisplayValue] = useState(
    shouldReduceMotion ? target : 0
  );
  const currentValueRef = useRef(shouldReduceMotion ? target : 0);

  useEffect(() => {
    if (shouldReduceMotion) {
      currentValueRef.current = target;
      setDisplayValue(target);
      return;
    }

    const from = currentValueRef.current;
    const controls = animate(from, target, {
      duration: 0.7,
      ease: [0.22, 1, 0.36, 1],
      onUpdate: (latest) => {
        currentValueRef.current = latest;
        setDisplayValue(latest);
      },
      onComplete: () => {
        currentValueRef.current = target;
        setDisplayValue(target);
      },
    });

    return () => controls.stop();
  }, [target, shouldReduceMotion]);

  const formatted = isCurrency
    ? formatCurrency(displayValue, currency, { decimals })
    : `${prefix}${Number(displayValue).toLocaleString("en-IN", {
        maximumFractionDigits: decimals ?? 1,
      })}${suffix}`;

  return <span className={`tabular-nums-currency ${className}`}>{formatted}</span>;
}
