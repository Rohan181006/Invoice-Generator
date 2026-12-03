"use client";

export function evaluatePasswordStrength(password: string): {
  score: number;
  label: string;
} {
  if (!password) {
    return {
      score: 0,
      label: "Use 8+ chars with uppercase, lowercase, number, and symbol",
    };
  }
  let score = 0;
  if (password.length >= 8) score += 1;
  if (/[A-Z]/.test(password) && /[a-z]/.test(password)) score += 1;
  if (/[0-9]/.test(password)) score += 1;
  if (/[^A-Za-z0-9]/.test(password)) score += 1;

  const labels = ["Weak", "Weak", "Fair", "Good", "Strong"] as const;
  return { score, label: `Password strength: ${labels[score] ?? "Weak"}` };
}

export function PasswordStrengthMeter({ password }: { password: string }) {
  const strength = evaluatePasswordStrength(password);
  return (
    <div className="space-y-1">
      <div className="grid grid-cols-4 gap-1.5" aria-hidden="true">
        {[1, 2, 3, 4].map((step) => (
          <span
            key={step}
            className={
              strength.score >= step
                ? "h-1.5 rounded-full bg-coral-fill transition-colors duration-150"
                : "h-1.5 rounded-full bg-[var(--strength-track)] transition-colors duration-150"
            }
          />
        ))}
      </div>
      <p className="text-xs text-muted-foreground" aria-live="polite">
        {strength.label}
      </p>
    </div>
  );
}
