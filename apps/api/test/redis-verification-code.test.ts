import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { setTimeout } from "node:timers/promises";

import { RedisVerificationCodeStore } from "../src/identity/redis-verification-code.store.js";

const redisUrl = process.env.VERIFICATION_TEST_REDIS_URL;

test(
  "shares atomic SMS verification, cancellation and expiry across connections",
  {
    skip: !redisUrl,
  },
  async () => {
    const key = randomUUID();
    const first = new RedisVerificationCodeStore(
      redisUrl!,
      "integration-test",
      3_000,
    );
    const second = new RedisVerificationCodeStore(
      redisUrl!,
      "integration-test",
      3_000,
    );
    const expiring = new RedisVerificationCodeStore(
      redisUrl!,
      "integration-test",
      100,
    );
    try {
      const oldIssuance = await first.storeCode(key, "123456");
      await second.storeCode(key, "234567");
      await first.deleteCode(key, oldIssuance);
      assert.deepEqual(
        (
          await Promise.all([
            first.verifyCode(key, "234567"),
            second.verifyCode(key, "234567"),
          ])
        ).sort(),
        ["invalid", "valid"],
      );

      await second.storeCode(key, "345678");
      await Promise.all(
        Array.from({ length: 5 }, (_, index) =>
          (index % 2 ? first : second).verifyCode(key, "000000"),
        ),
      );
      assert.equal(await first.verifyCode(key, "345678"), "locked");

      const current = await first.storeCode(key, "567890");
      await second.deleteCode(key, current);
      assert.equal(await first.verifyCode(key, "567890"), "invalid");

      await expiring.storeCode(key, "456789");
      await setTimeout(200);
      assert.equal(await second.verifyCode(key, "456789"), "invalid");
    } finally {
      first.onModuleDestroy();
      second.onModuleDestroy();
      expiring.onModuleDestroy();
    }
  },
);
