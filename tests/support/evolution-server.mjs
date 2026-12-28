// A small stand-in for Evolution API, following the routes and answers of version 2.
import { createServer } from "node:http";
import { fileURLToPath } from "node:url";
import { EVOLUTION_KEY } from "./fixtures.mjs";

const QR = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";

export async function startEvolutionServer({ port = 0 } = {}) {
  const instances = new Map();
  const messages = [];
  const failures = new Set();
  const server = createServer(async (request, response) => {
    const chunks = [];
    for await (const chunk of request) chunks.push(chunk);
    const body = chunks.length ? JSON.parse(Buffer.concat(chunks)) : undefined;
    const send = (status, value) => {
      response.writeHead(status, { "content-type": "application/json" });
      response.end(JSON.stringify(value));
    };
    const url = new URL(request.url, "http://localhost");
    if (url.pathname === "/health") return send(200, {});
    // For browser tests: list what exists, or pretend a phone finished linking.
    if (url.pathname === "/test/instances") return send(200, [...instances.values()]);
    if (url.pathname === "/test/scan") {
      for (const item of instances.values()) if (item.state === "connecting") Object.assign(item, { state: "open", ownerJid: "919812345678:7@s.whatsapp.net" });
      return send(200, {});
    }
    if (request.headers.apikey !== EVOLUTION_KEY) return send(401, { message: "Unauthorized" });

    const [, , action, encodedName] = url.pathname.split("/");
    if (failures.has(action)) return send(500, { message: "Failed for +919812345678" });
    const codes = (item) => ({ base64: QR, code: "2@x", pairingCode: item.number ? "ABCD1234" : null });
    if (action === "create") {
      if (instances.has(body.instanceName)) return send(403, { message: "This name is already in use" });
      const item = { ...body, name: body.instanceName, state: "connecting" };
      instances.set(item.name, item);
      return send(201, { instance: { instanceName: item.name }, hash: "secret-instance-token", qrcode: codes(item) });
    }
    if (action === "fetchInstances") {
      const item = instances.get(url.searchParams.get("instanceName"));
      return item ? send(200, [{ name: item.name, ownerJid: item.ownerJid, token: "secret-instance-token" }]) : send(404, {});
    }
    const item = instances.get(decodeURIComponent(encodedName));
    if (!item) return send(404, { message: "The instance does not exist" });
    if (action === "sendText") {
      if (item.state !== "open") return send(500, { message: "Connection Closed" });
      // Numbers ending in 0000 stand for people without WhatsApp.
      if (body.number.endsWith("0000")) return send(400, { status: 400, error: "Bad Request", response: { message: [{ exists: false, number: body.number }] } });
      messages.push({ instance: item.name, ...body });
      return send(201, { key: { fromMe: true } });
    }
    if (action === "connectionState") return send(200, { instance: { instanceName: item.name, state: item.state } });
    if (action === "connect") {
      if (item.state === "close") Object.assign(item, { state: "connecting", number: url.searchParams.get("number") });
      return send(200, codes(item));
    }
    if (action === "logout") item.state = "close";
    if (action === "delete") instances.delete(item.name);
    return send(200, { status: "SUCCESS" });
  });
  await new Promise((resolve) => server.listen(port, "127.0.0.1", resolve));
  return { instances, failures, messages, url: `http://127.0.0.1:${server.address().port}`, close: () => new Promise((resolve) => server.close(resolve)) };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { url } = await startEvolutionServer({ port: Number(process.env.PORT) });
  console.log(`Evolution stand-in listening on ${url}`);
}
