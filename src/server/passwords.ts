import bcrypt from "bcryptjs";

const COST = Number(process.env.BCRYPT_COST ?? 12);

export function hashPassword(plain: string): Promise<string> {
  return bcrypt.hash(plain, COST);
}

export function verifyPassword(plain: string, hash: string): Promise<boolean> {
  return bcrypt.compare(plain, hash);
}

/** Minimum password policy: 8+ chars with letters and digits. */
export function passwordProblem(p: string): string | null {
  if (p.length < 8) return "Password must be at least 8 characters.";
  if (!/[A-Za-z]/.test(p) || !/\d/.test(p)) return "Password must contain letters and numbers.";
  return null;
}

/** Readable temporary password for new accounts, e.g. "kofi-4821-mango". */
export function temporaryPassword(): string {
  const words = ["mango", "baobab", "kente", "volta", "cocoa", "palm", "river", "sunny", "shea", "adinkra", "harmattan", "lagoon"];
  const pick = () => words[Math.floor(Math.random() * words.length)];
  const n = Math.floor(1000 + Math.random() * 9000);
  return `${pick()}-${n}-${pick()}`;
}
