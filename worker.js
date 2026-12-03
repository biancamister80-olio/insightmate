/* =====================================================================
   InsightMate proxy — Cloudflare Worker
   Keeps Azure keys secret. The website (GitHub Pages) calls this Worker; the
   Worker calls Azure. No audio passes through here: the browser streams audio
   to Azure Speech directly using a 10-minute token issued below.

   Secrets (set with `npx wrangler secret put NAME` or in the dashboard):
     AZURE_SPEECH_KEY        Azure Speech resource key
     AZURE_OPENAI_KEY        Azure OpenAI key (optional — omit to run rule-based feedback only)
     ACCESS_CODE             Shared code testers type on the start screen (optional but recommended)
   Variables (wrangler.toml [vars] or dashboard):
     AZURE_SPEECH_REGION     e.g. "australiaeast"
     AZURE_OPENAI_ENDPOINT   e.g. "https://my-resource.openai.azure.com"
     AZURE_OPENAI_DEPLOYMENT your model deployment name, e.g. "gpt-4o-mini"
     AZURE_OPENAI_API_VERSION default "2024-10-21"
     ALLOWED_ORIGINS         comma-separated, e.g. "https://yourname.github.io,http://localhost:8000"
   ===================================================================== */

const MAX_BODY = 60000; // characters

export default {
  async fetch(request, env) {
    const origin = request.headers.get("Origin") || "";
    const allowed = (env.ALLOWED_ORIGINS || "").split(",").map(s => s.trim()).filter(Boolean);
    const originOk = allowed.includes("*") || allowed.includes(origin);
    const cors = {
      "Access-Control-Allow-Origin": originOk ? origin || "*" : "null",
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type, X-Access-Code",
      "Access-Control-Max-Age": "86400",
      "Vary": "Origin"
    };
    const json = (obj, status = 200) => new Response(JSON.stringify(obj), { status, headers: { ...cors, "Content-Type": "application/json" } });

    if (request.method === "OPTIONS") return new Response(null, { status: originOk ? 204 : 403, headers: cors });
    if (!originOk) return json({ error: "This website is not allowed to use the InsightMate server (check ALLOWED_ORIGINS)." }, 403);
    if (request.method !== "POST") return json({ error: "Use POST" }, 405);
    if (env.ACCESS_CODE && request.headers.get("X-Access-Code") !== env.ACCESS_CODE) return json({ error: "Incorrect access code" }, 401);

    const path = new URL(request.url).pathname.replace(/\/+$/, "");
    try {
      if (path === "/health") {
        return json({ ok: true, speech: !!(env.AZURE_SPEECH_KEY && env.AZURE_SPEECH_REGION), llm: !!(env.AZURE_OPENAI_KEY && env.AZURE_OPENAI_ENDPOINT && env.AZURE_OPENAI_DEPLOYMENT) });
      }

      if (path === "/speech-token") {
        if (!env.AZURE_SPEECH_KEY || !env.AZURE_SPEECH_REGION) return json({ error: "Speech is not configured on the server" }, 500);
        const r = await fetch(`https://${env.AZURE_SPEECH_REGION}.api.cognitive.microsoft.com/sts/v1.0/issueToken`, {
          method: "POST", headers: { "Ocp-Apim-Subscription-Key": env.AZURE_SPEECH_KEY, "Content-Length": "0" }
        });
        if (!r.ok) return json({ error: `Azure Speech token request failed (${r.status})` }, 502);
        return json({ token: await r.text(), region: env.AZURE_SPEECH_REGION });
      }

      if (path === "/coach") {
        if (!env.AZURE_OPENAI_KEY || !env.AZURE_OPENAI_ENDPOINT || !env.AZURE_OPENAI_DEPLOYMENT) return json({ error: "AI coach is not configured" }, 501);
        const raw = await request.text();
        if (raw.length > MAX_BODY) return json({ error: "Request too large" }, 413);
        let body; try { body = JSON.parse(raw); } catch (_) { return json({ error: "Bad JSON" }, 400); }
        const messages = Array.isArray(body.messages) ? body.messages.filter(m => m && ["system", "user"].includes(m.role) && typeof m.content === "string").slice(0, 4) : [];
        if (!messages.length) return json({ error: "No messages" }, 400);
        const base = env.AZURE_OPENAI_ENDPOINT.replace(/\/+$/, "");
        const ver = env.AZURE_OPENAI_API_VERSION || "2024-10-21";
        const r = await fetch(`${base}/openai/deployments/${encodeURIComponent(env.AZURE_OPENAI_DEPLOYMENT)}/chat/completions?api-version=${ver}`, {
          method: "POST",
          headers: { "Content-Type": "application/json", "api-key": env.AZURE_OPENAI_KEY },
          body: JSON.stringify({ messages, response_format: { type: "json_object" } })
        });
        const data = await r.json().catch(() => null);
        if (!r.ok) return json({ error: (data && data.error && data.error.message) || `Azure OpenAI error ${r.status}` }, 502);
        return json({ content: data.choices && data.choices[0] && data.choices[0].message ? data.choices[0].message.content : "" });
      }

      return json({ error: "Not found" }, 404);
    } catch (e) {
      return json({ error: "Server error: " + (e && e.message || e) }, 500);
    }
  }
};
