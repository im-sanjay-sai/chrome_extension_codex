(function codexClientModule(App) {
  const CLIENT_INFO = {
    name: "form_memory_extension",
    title: "Form Memory Extension",
    version: "0.2.0"
  };

  class CodexRpcClient {
    constructor(settings = {}) {
      this.settings = {
        ...App.constants.defaultSettings,
        ...settings
      };
      this.nextId = 1;
      this.pending = new Map();
      this.notifications = [];
      this.outputParts = [];
      this.closed = false;
    }

    connect() {
      if (this.socket?.readyState === WebSocket.OPEN) return Promise.resolve();

      this.socket = new WebSocket(this.settings.codexWsUrl);
      this.socket.addEventListener("message", (event) => this.handleMessage(event));
      this.socket.addEventListener("close", () => {
        this.closed = true;
        for (const { reject } of this.pending.values()) {
          reject(new Error("Codex app-server connection closed."));
        }
        this.pending.clear();
      });

      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
          reject(
            new Error(
              `Could not connect to Codex app-server at ${this.settings.codexWsUrl}.`
            )
          );
        }, 5000);

        this.socket.addEventListener(
          "open",
          () => {
            clearTimeout(timer);
            resolve();
          },
          { once: true }
        );
        this.socket.addEventListener(
          "error",
          () => {
            clearTimeout(timer);
            reject(
              new Error(
                `Could not connect to Codex app-server at ${this.settings.codexWsUrl}.`
              )
            );
          },
          { once: true }
        );
      });
    }

    async initialize() {
      await this.connect();
      await this.request("initialize", { clientInfo: CLIENT_INFO });
      this.notify("initialized", {});
    }

    close() {
      this.socket?.close();
    }

    notify(method, params = {}) {
      this.socket.send(JSON.stringify({ method, params }));
    }

    request(method, params = {}) {
      const id = this.nextId;
      this.nextId += 1;
      const payload = { method, id, params };
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
          this.pending.delete(id);
          reject(new Error(`Codex request timed out: ${method}`));
        }, 120000);

        this.pending.set(id, {
          resolve: (result) => {
            clearTimeout(timer);
            resolve(result);
          },
          reject: (error) => {
            clearTimeout(timer);
            reject(error);
          }
        });
        this.socket.send(JSON.stringify(payload));
      });
    }

    handleMessage(event) {
      let message;
      try {
        message = JSON.parse(event.data);
      } catch (_error) {
        return;
      }

      if (message.id && this.pending.has(message.id)) {
        const pending = this.pending.get(message.id);
        this.pending.delete(message.id);
        if (message.error) {
          pending.reject(new Error(message.error.message || "Codex request failed."));
        } else {
          pending.resolve(message.result);
        }
        return;
      }

      if (message.method) {
        this.notifications.push(message);
        this.captureOutput(message);
      }
    }

    captureOutput(message) {
      if (message.method === "item/agentMessage/delta") {
        const delta = extractDelta(message.params);
        if (delta) this.outputParts.push(delta);
      }
      if (message.method === "item/completed") {
        const text = extractCompletedText(message.params);
        if (text) this.outputParts.push(text);
      }
    }

    waitForNotification(predicate, timeoutMs = 120000) {
      const existing = this.notifications.find(predicate);
      if (existing) return Promise.resolve(existing);

      return new Promise((resolve, reject) => {
        const startedAt = Date.now();
        const interval = setInterval(() => {
          const found = this.notifications.find(predicate);
          if (found) {
            clearInterval(interval);
            resolve(found);
          } else if (Date.now() - startedAt > timeoutMs) {
            clearInterval(interval);
            reject(new Error("Timed out waiting for Codex response."));
          }
        }, 100);
      });
    }
  }

  function extractDelta(params = {}) {
    return (
      params.delta ||
      params.textDelta ||
      params.text ||
      params.message ||
      params.item?.delta ||
      params.item?.text ||
      ""
    );
  }

  function extractCompletedText(params = {}) {
    const item = params.item || params;
    if (!item) return "";
    if (typeof item.text === "string") return item.text;
    if (typeof item.message === "string") return item.message;
    if (Array.isArray(item.content)) {
      return item.content
        .map((part) => {
          if (typeof part === "string") return part;
          return part.text || part.content || "";
        })
        .filter(Boolean)
        .join("");
    }
    return "";
  }

  function extractJson(text) {
    const withoutFence = text
      .replace(/```json\s*/gi, "")
      .replace(/```\s*/g, "")
      .trim();

    try {
      return JSON.parse(withoutFence);
    } catch (_error) {
      const start = withoutFence.indexOf("{");
      if (start === -1) throw new Error("Codex did not return JSON.");

      let depth = 0;
      let inString = false;
      let escaped = false;
      for (let index = start; index < withoutFence.length; index += 1) {
        const char = withoutFence[index];
        if (escaped) {
          escaped = false;
          continue;
        }
        if (char === "\\") {
          escaped = true;
          continue;
        }
        if (char === "\"") inString = !inString;
        if (inString) continue;
        if (char === "{") depth += 1;
        if (char === "}") depth -= 1;
        if (depth === 0) {
          return JSON.parse(withoutFence.slice(start, index + 1));
        }
      }
    }
    throw new Error("Codex returned incomplete JSON.");
  }

  function sanitizePlan(plan) {
    const fills = Array.isArray(plan?.fills) ? plan.fills : [];
    return {
      fills: fills
        .filter((fill) => fill?.fieldId && fill.value !== undefined && fill.value !== null)
        .map((fill) => ({
          fieldId: String(fill.fieldId),
          value: String(fill.value),
          confidence: Number(fill.confidence || 0),
          reason: String(fill.reason || "Codex inferred match")
        }))
    };
  }

  function profileForPrompt(profile) {
    return {
      id: profile.id,
      name: profile.name,
      values: profile.values || {},
      customValues: profile.customValues || {}
    };
  }

  function buildSmartFillPrompt({ profile, page, fields }) {
    const payload = {
      page,
      profile: profileForPrompt(profile),
      fields
    };

    return [
      "You are a browser autofill planner. Return only JSON. Do not use markdown.",
      "Goal: decide which visible form fields should be filled from the user's profile.",
      "Never submit the form. Never invent missing personal, financial, password, government ID, or payment data.",
      "Use only values present in profile.values or profile.customValues. For select/radio fields, choose a value that matches an available option.",
      "Skip fields when the right value is missing or ambiguous.",
      "Return this exact JSON shape:",
      "{\"fills\":[{\"fieldId\":\"field_0\",\"value\":\"value to fill\",\"confidence\":92,\"reason\":\"short reason\"}]}",
      "confidence is 0-100. Include only fields you are confident should be filled.",
      "",
      "Input:",
      JSON.stringify(payload, null, 2)
    ].join("\n");
  }

  async function withClient(settings, callback) {
    const client = new CodexRpcClient(settings);
    try {
      await client.initialize();
      return await callback(client);
    } finally {
      client.close();
    }
  }

  async function readAccount(settings) {
    return withClient(settings, (client) =>
      client.request("account/read", { refreshToken: false })
    );
  }

  async function startBrowserLogin(settings) {
    return withClient(settings, async (client) => {
      const result = await client.request("account/login/start", { type: "chatgpt" });
      if (result.authUrl) {
        await chrome.tabs.create({ url: result.authUrl });
      }
      return result;
    });
  }

  async function generateFillPlan({ settings, profile, page, fields }) {
    return withClient(settings, async (client) => {
      const thread = await client.request("thread/start", {
        model: settings.codexModel || App.constants.defaultSettings.codexModel,
        serviceName: "form_memory_extension"
      });
      const threadId = thread.thread?.id;
      if (!threadId) throw new Error("Codex did not return a thread id.");

      await client.request("turn/start", {
        threadId,
        input: [
          {
            type: "text",
            text: buildSmartFillPrompt({ profile, page, fields })
          }
        ]
      });

      await client.waitForNotification((message) => message.method === "turn/completed");
      const text = client.outputParts.join("");
      if (!text.trim()) throw new Error("Codex completed without a fill plan.");
      return sanitizePlan(extractJson(text));
    });
  }

  App.codexClient = {
    readAccount,
    startBrowserLogin,
    generateFillPlan,
    buildSmartFillPrompt
  };
})(globalThis.ApplyPilot);
