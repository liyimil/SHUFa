import { Injectable } from "@nestjs/common";
import { createHmac, randomInt, randomUUID } from "node:crypto";

interface StoredCode {
  code: string;
  expiresAt: Date;
  attempts: number;
  issuanceId: string;
}

export const MAX_CODE_ATTEMPTS = 5;
export const CODE_TTL_MS = 5 * 60 * 1000;
export const VERIFICATION_CODE_STORE = Symbol("VERIFICATION_CODE_STORE");
export type VerificationResult = "valid" | "expired" | "invalid" | "locked";

export interface VerificationCodes {
  generateCode(): string;
  storeCode(phoneHash: string, code: string): string | Promise<string>;
  deleteCode(phoneHash: string, issuanceId: string): void | Promise<void>;
  verifyCode(
    phoneHash: string,
    code: string,
  ): VerificationResult | Promise<VerificationResult>;
}

export function generateVerificationCode(): string {
  return randomInt(100_000, 1_000_000).toString();
}

export function hashPhone(phone: string): string {
  const pepper =
    process.env.PHONE_HASH_PEPPER ?? "local-development-phone-hash-pepper";
  return createHmac("sha256", pepper).update(phone.trim()).digest("hex");
}

@Injectable()
export class VerificationCodeStore implements VerificationCodes {
  private readonly store = new Map<string, StoredCode>();

  generateCode(): string {
    return generateVerificationCode();
  }

  storeCode(phoneHash: string, code: string): string {
    this.cleanup();
    const issuanceId = randomUUID();
    this.store.set(phoneHash, {
      code,
      expiresAt: new Date(Date.now() + CODE_TTL_MS),
      attempts: 0,
      issuanceId,
    });
    return issuanceId;
  }

  deleteCode(phoneHash: string, issuanceId: string): void {
    if (this.store.get(phoneHash)?.issuanceId === issuanceId) {
      this.store.delete(phoneHash);
    }
  }

  verifyCode(
    phoneHash: string,
    code: string,
  ): "valid" | "expired" | "invalid" | "locked" {
    const stored = this.store.get(phoneHash);
    if (!stored) return "invalid";

    if (stored.attempts >= MAX_CODE_ATTEMPTS) {
      this.store.delete(phoneHash);
      return "locked";
    }

    if (stored.expiresAt < new Date()) {
      this.store.delete(phoneHash);
      return "expired";
    }

    stored.attempts += 1;

    if (stored.code !== code) {
      return "invalid";
    }

    this.store.delete(phoneHash);
    return "valid";
  }

  cleanup(): void {
    const now = new Date();
    for (const [key, value] of this.store.entries()) {
      if (value.expiresAt < now) {
        this.store.delete(key);
      }
    }
  }
}
