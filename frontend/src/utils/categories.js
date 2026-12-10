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
  Food: "#4361EE",
  Shopping: "#8B78F6",
  Transportation: "#0EA5E9",
  Education: "#13B887",
  Entertainment: "#F59E0B",
  Healthcare: "#EF4444",
  Rent: "#EC4899",
  Bills: "#6366F1",
  Travel: "#14B8A6",
  Other: "#718096",
  Salary: "#13B887",
  Freelancing: "#4361EE",
  Scholarship: "#8B78F6",
  Business: "#101B3C",
  "Other Income": "#22C55E",
  "Overall Monthly": "#4361EE",
};

export const CHART_PALETTE = [
  "#4361EE",
  "#13B887",
  "#8B78F6",
  "#F59E0B",
  "#0EA5E9",
  "#EC4899",
  "#101B3C",
  "#EF4444",
  "#14B8A6",
  "#718096",
];

export function getCategoryColor(category, index = 0) {
  return CATEGORY_COLORS[category] || CHART_PALETTE[index % CHART_PALETTE.length];
}
