export const INCOME_CATEGORIES = [
  "Salary",
  "Freelancing",
  "Scholarship",
  "Business",
  "Other Income",
];

export const EXPENSE_CATEGORIES = [
  "Food",
  "Shopping",
  "Transportation",
  "Education",
  "Entertainment",
  "Healthcare",
  "Rent",
  "Bills",
  "Travel",
  "Other",
];

export const OVERALL_BUDGET_CATEGORY = "Overall Monthly";

export const BUDGET_CATEGORIES = [
  OVERALL_BUDGET_CATEGORY,
  ...EXPENSE_CATEGORIES,
];

export const PAYMENT_METHODS = [
  "UPI",
  "Debit Card",
  "Credit Card",
  "Net Banking",
  "Cash",
  "Wallet",
  "Bank Transfer",
];

export const CATEGORY_COLORS = {
  Food: "#3B82F6",
  Shopping: "#8B5CF6",
  Transportation: "#06B6D4",
  Education: "#10B981",
  Entertainment: "#F59E0B",
  Healthcare: "#EF4444",
  Rent: "#EC4899",
  Bills: "#6366F1",
  Travel: "#14B8A6",
  Other: "#64748B",
  Salary: "#10B981",
  Freelancing: "#3B82F6",
  Scholarship: "#06B6D4",
  Business: "#8B5CF6",
  "Other Income": "#22C55E",
  "Overall Monthly": "#3B82F6",
};

export const CHART_PALETTE = [
  "#3B82F6",
  "#10B981",
  "#8B5CF6",
  "#F59E0B",
  "#06B6D4",
  "#EC4899",
  "#6366F1",
  "#EF4444",
  "#14B8A6",
  "#64748B",
];

export function getCategoryColor(category, index = 0) {
  return CATEGORY_COLORS[category] || CHART_PALETTE[index % CHART_PALETTE.length];
}
