import * as checks from "bun:test";

import { z } from "zod";

import { app } from "../src/app";
import type { Bindings } from "../src/env";
import { createTestD1 } from "./d1";

const connections: ReturnType<typeof createTestD1>[] = [];

interface CaptchaRequestBody {
  id: string;
  action: string;
  answer: string;
}

interface CommentRequestBody {
  nickname: string;
  body: string;
  turnstileToken: string;
}

type TestRequestBody = CaptchaRequestBody | CommentRequestBody;

const challengeResponseSchema = z.strictObject({
  id: z.string(),
  image: z.string(),
  expiresAt: z.number(),
});

const proofResponseSchema = z.object({ token: z.string() });

checks.afterEach(() => {
  for (const { sqlite } of connections.splice(0)) {
    sqlite.close();
  }
});

const setup = () => {
  const test = createTestD1();
  connections.push(test);
  test.sqlite.run(`CREATE TABLE captcha_challenges (
    id TEXT PRIMARY KEY, action TEXT NOT NULL, client_ip TEXT NOT NULL,
    answer TEXT, expires_at INTEGER NOT NULL
  ); CREATE TABLE bot_meta (key TEXT PRIMARY KEY, value TEXT NOT NULL, updated_at INTEGER NOT NULL);
  CREATE TABLE site_comments (id INTEGER PRIMARY KEY AUTOINCREMENT, nickname TEXT NOT NULL, body TEXT NOT NULL, created_at TEXT NOT NULL);
  CREATE TABLE wall_posts (id INTEGER PRIMARY KEY AUTOINCREMENT, parent_id INTEGER, nickname TEXT NOT NULL, body TEXT NOT NULL, tag TEXT NOT NULL DEFAULT '其他', like_count INTEGER NOT NULL DEFAULT 0, comment_count INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL);`);
  // 未配置通知 token，测试只使用 DB，不访问外部服务。
  const env: Pick<Bindings, "DB"> = { DB: test.db };
  const pending: Promise<unknown>[] = [];

  const executionCtx = {
    waitUntil: (promise: Promise<unknown>) => {
      pending.push(promise);
    },
    passThroughOnException: () => {},
    props: {},
  };

  const request = async (
    path: string,
    body?: TestRequestBody,
    ip = "192.0.2.1"
  ): Promise<Response> =>
    await app.request(
      new Request(`https://example.test/api${path}`, {
        method: body === undefined ? "GET" : "POST",
        headers: { "CF-Connecting-IP": ip, "Content-Type": "application/json" },
        body: body === undefined ? undefined : JSON.stringify(body),
      }),
      undefined,
      env,
      executionCtx
    );

  const insertChallenge = (
    options: {
      action?: string;
      answer?: string | null;
      expiresAt?: number;
    } = {}
  ) => {
    const id = crypto.randomUUID();
    test.sqlite.run("INSERT INTO captcha_challenges VALUES (?, ?, ?, ?, ?)", [
      id,
      options.action ?? "comment",
      "192.0.2.1",
      options.answer === undefined ? "12345" : options.answer,
      options.expiresAt ?? Date.now() + 60_000,
    ]);

    return id;
  };

  return { ...test, request, insertChallenge, pending };
};

checks.test("取码不泄露答案、不缓存，且只允许已知操作", async () => {
  const { request, sqlite } = setup();
  const response = await request("/captcha?action=comment");
  checks.expect(response.status).toBe(200);
  checks.expect(response.headers.get("Cache-Control")).toBe("no-store");
  const body = challengeResponseSchema.parse(await response.json());
  checks
    .expect(new Set(Object.keys(body)))
    .toEqual(new Set(["expiresAt", "id", "image"]));

  const row = sqlite
    .query<{ answer: string }, [string]>(
      "SELECT answer FROM captcha_challenges WHERE id = ?"
    )
    .get(body.id);

  checks.expect(row?.answer).toMatch(/^\d{5}$/u);
  checks.expect(body.image.startsWith("data:image/bmp;base64,")).toBe(true);
  const bitmap = atob(body.image.split(",")[1]);
  checks.expect(bitmap.slice(0, 2)).toBe("BM");
  checks.expect(bitmap.length).toBe(54 + 200 * 64 * 3);
  const unknownAction = await request("/captcha?action=unknown");
  checks.expect(unknownAction.status).toBe(400);
});

checks.test("错误答案消费挑战，答对只能签发一次凭证", async () => {
  const { request, insertChallenge } = setup();
  const wrongId = insertChallenge();

  const wrongAnswer = await request("/captcha/verify", {
    id: wrongId,
    action: "comment",
    answer: "99999",
  });

  checks.expect(wrongAnswer.status).toBe(400);

  const consumedChallenge = await request("/captcha/verify", {
    id: wrongId,
    action: "comment",
    answer: "12345",
  });

  checks.expect(consumedChallenge.status).toBe(400);
  const id = insertChallenge();

  const responses = await Promise.all(
    Array.from(
      { length: 8 },
      async () =>
        await request("/captcha/verify", {
          id,
          action: "comment",
          answer: "12345",
        })
    )
  );

  checks
    .expect(responses.filter((response) => response.status === 200))
    .toHaveLength(1);
});

checks.test("挑战拒绝跨 IP、跨操作、过期和未校验直接提交", async () => {
  const { request, insertChallenge } = setup();
  const id = insertChallenge();

  const differentIp = await request(
    "/captcha/verify",
    { id, action: "comment", answer: "12345" },
    "192.0.2.2"
  );

  checks.expect(differentIp.status).toBe(400);

  const differentAction = await request("/captcha/verify", {
    id,
    action: "wall-post",
    answer: "12345",
  });

  checks.expect(differentAction.status).toBe(400);
  const expired = insertChallenge({ expiresAt: Date.now() - 1 });

  const expiredChallenge = await request("/captcha/verify", {
    id: expired,
    action: "comment",
    answer: "12345",
  });

  checks.expect(expiredChallenge.status).toBe(400);

  const unverified = await request("/comments", {
    nickname: "test",
    body: "test",
    turnstileToken: id,
  });

  checks.expect(unverified.status).toBe(400);
});

checks.test("通过凭证绑定 IP/操作、拒绝重放和过期；匿名写入正常", async () => {
  const { request, insertChallenge, sqlite, pending } = setup();
  const id = insertChallenge();

  const verified = await request("/captcha/verify", {
    id,
    action: "comment",
    answer: "12345",
  });

  const proof = proofResponseSchema.parse(await verified.json());
  const body = { nickname: "test", body: "test", turnstileToken: proof.token };
  const differentIp = await request("/comments", body, "192.0.2.2");
  checks.expect(differentIp.status).toBe(400);
  const differentAction = await request("/wall/posts", body);
  checks.expect(differentAction.status).toBe(400);
  const created = await request("/comments", body);
  checks.expect(created.status).toBe(201);
  const replay = await request("/comments", body);
  checks.expect(replay.status).toBe(400);
  const expired = insertChallenge({ answer: null, expiresAt: Date.now() - 1 });

  const expiredProof = await request("/comments", {
    ...body,
    turnstileToken: expired,
  });

  checks.expect(expiredProof.status).toBe(400);
  checks
    .expect(sqlite.query("SELECT * FROM site_comments").all())
    .toHaveLength(1);
  await Promise.all(pending);
});

checks.test("同一已验证凭证并发提交只写入一次", async () => {
  const { request, insertChallenge, sqlite, pending } = setup();
  const token = insertChallenge({ answer: null });

  const responses = await Promise.all(
    Array.from(
      { length: 8 },
      async () =>
        await request("/comments", {
          nickname: "test",
          body: "test",
          turnstileToken: token,
        })
    )
  );

  checks
    .expect(responses.filter((response) => response.status === 201))
    .toHaveLength(1);
  checks
    .expect(responses.filter((response) => response.status === 400))
    .toHaveLength(7);
  checks
    .expect(sqlite.query("SELECT * FROM site_comments").all())
    .toHaveLength(1);
  await Promise.all(pending);
});

checks.test("取码、校验和并发写入配额不可被竞争突破", async () => {
  const { request, sqlite, insertChallenge, pending } = setup();
  const now = Date.now();
  sqlite.run("INSERT INTO bot_meta VALUES (?, ?, ?)", [
    "rl:v2:captcha-issue:192.0.2.1",
    "29",
    now,
  ]);

  const issueResponses = await Promise.all(
    Array.from(
      { length: 8 },
      async () => await request("/captcha?action=comment")
    )
  );

  checks
    .expect(issueResponses.filter((response) => response.status === 200))
    .toHaveLength(1);
  sqlite.run("INSERT INTO bot_meta VALUES (?, ?, ?)", [
    "rl:v2:captcha-verify:192.0.2.1",
    "30",
    now,
  ]);

  const verifyLimit = await request("/captcha/verify", {
    id: insertChallenge(),
    action: "comment",
    answer: "12345",
  });

  checks.expect(verifyLimit.status).toBe(429);
  sqlite.run("INSERT INTO bot_meta VALUES (?, ?, ?)", [
    "rl:v2:comment:192.0.2.1",
    "9",
    now,
  ]);

  const tokens = Array.from({ length: 32 }, () =>
    insertChallenge({ answer: null })
  );

  const responses = await Promise.all(
    tokens.map(
      async (token) =>
        await request("/comments", {
          nickname: "test",
          body: "test",
          turnstileToken: token,
        })
    )
  );

  checks
    .expect(responses.filter((response) => response.status === 201))
    .toHaveLength(1);
  checks
    .expect(responses.filter((response) => response.status === 429))
    .toHaveLength(31);
  sqlite.run("UPDATE bot_meta SET updated_at = ? WHERE key = ?", [
    now - 600_001,
    "rl:v2:comment:192.0.2.1",
  ]);

  const next = await Promise.all(
    tokens.slice(1, 17).map(
      async (token) =>
        await request("/comments", {
          nickname: "test",
          body: "test",
          turnstileToken: token,
        })
    )
  );

  checks
    .expect(next.filter((response) => response.status === 201))
    .toHaveLength(10);
  await Promise.all(pending);
});
