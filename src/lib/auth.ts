export const authPlaceholder = {
  userId: "founder-placeholder",
  name: "Founder",
  role: "FOUNDER",
  timezone: "America/Chicago"
};

export function requireFounderOrAdmin(role: string) {
  if (!["FOUNDER", "ADMIN"].includes(role)) {
    throw new Error("Founder or administrator access is required.");
  }
}
