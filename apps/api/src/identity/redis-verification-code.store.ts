import { ServiceUnavailableException } from "@nestjs/common";
import { createHmac, randomUUID } from "node:crypto";
import { Redis } from "ioredis";

import {
  CODE_TTL_MS,
  MAX_CODE_ATTEMPTS,
  generateVerificationCode,
  type VerificationCodes,
  type VerificationResult,
} from "./verification-code.store.js";

const discardCode = `
  local value = redis.call("GET", KEYS[1])
  if value and cjson.decode(value).issuanceId == ARGV[1] then
    redis.call("DEL", KEYS[1])
  end
  return 0
`;

const consumeCode = `
  local value = redis.call("GET", KEYS[1])
  if not value then return "invalid" end
  local entry = cjson.decode(value)
  if entry.attempts >= tonumber(ARGV[2]) then return "locked" end
  if entry.digest == ARGV[1] then
    redis.call("DEL", KEYS[1])
    return "valid"
  end
  entry.attempts = entry.attempts + 1
  redis.call("SET", KEYS[1], cjson.encode(entry), "KEEPTTL")
  return "invalid"
`;

export class RedisVerificationCodeStore implements VerificationCodes {
  private readonly redis: Redis;
  private connecting?: Promise<void>;

  constructor(
    redisUrl: string,
    private readonly pepper: string,
    private readonly ttlMs = CODE_TTL_MS,
  ) {
    this.redis = new Redis(redisUrl, {
      autoResendUnfulfilledCommands: false,
      commandTimeout: 2_000,
      connectTimeout: 1_000,
      enableOfflineQueue: false,
      lazyConnect: true,
      maxRetriesPerRequest: 0,
    });
  }

  generateCode(): string {
    return generateVerificationCode();
  }

  async storeCode(phoneHash: string, code: string): Promise<string> {
    const issuanceId = randomUUID();
    const value = JSON.stringify({
      attempts: 0,
      digest: this.digest(phoneHash, code),
      issuanceId,
    });
    await this.run(() =>
      this.redis.set(this.key(phoneHash), value, "PX", this.ttlMs),
    );
    return issuanceId;
  }

  async deleteCode(phoneHash: string, issuanceId: string): Promise<void> {
    await this.run(() =>
      this.redis.eval(discardCode, 1, this.key(phoneHash), issuanceId),
    );
  }

  async verifyCode(
    phoneHash: string,
    code: string,
  ): Promise<VerificationResult> {
    const result = await this.run(() =>
      this.redis.eval(
        consumeCode,
        1,
        this.key(phoneHash),
        this.digest(phoneHash, code),
        MAX_CODE_ATTEMPTS,
      ),
    );
    if (result === "valid" || result === "locked" || result === "invalid") {
      return result;
    }
    throw this.unavailable();
  }

  onModuleDestroy(): void {
    this.redis.disconnect();
  }

  private key(phoneHash: string): string {
    return `calligraphy:identity:sms:v1:${phoneHash}`;
  }

  private digest(phoneHash: string, code: string): string {
    return createHmac("sha256", this.pepper)
      .update(`sms-code:v1:${phoneHash}:${code}`)
      .digest("hex");
  }

  private async run<T>(operation: () => Promise<T>): Promise<T> {
    try {
      if (this.redis.status === "wait") {
        this.connecting = this.redis.connect().finally(() => {
          this.connecting = undefined;
        });
      }
      await this.connecting;
      return await operation();
    } catch {
      throw this.unavailable();
    }
  }

  private unavailable(): ServiceUnavailableException {
    return new ServiceUnavailableException({
      code: "VERIFICATION_STORAGE_UNAVAILABLE",
      message: "验证码服务暂不可用，请稍后重试。",
    });
  }
}
