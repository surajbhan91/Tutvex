import jwt from "jsonwebtoken";

// Talks to the self-hosted LiveKit server. Only this file ever sees the LiveKit API secret:
// clients receive a short-lived token that is valid for exactly one room.
//
// Settings (all optional, so the rest of the API still boots without them):
//   LIVEKIT_URL         address the apps connect to, e.g. wss://live.tutvex.com
//   LIVEKIT_API_KEY     key name from the LiveKit server config
//   LIVEKIT_API_SECRET  secret for that key
//   LIVEKIT_API_URL     optional address this server uses for room management when it differs
//                       from LIVEKIT_URL, e.g. http://127.0.0.1:7880 on the same machine
//
// A LiveKit access token is a plain HS256 JWT (issuer = API key, subject = participant identity,
// a `video` claim with the grants), so the `jsonwebtoken` package this project already uses is
// enough and no extra dependency is needed.

const JOIN_TOKEN_TTL_SECONDS = 10 * 60; // only has to be valid while joining; LiveKit refreshes it for connected clients
const ADMIN_TOKEN_TTL_SECONDS = 60;

function settings() {
  return {
    url: (process.env.LIVEKIT_URL || "").trim().replace(/\/+$/, ""),
    apiUrl: (process.env.LIVEKIT_API_URL || "").trim().replace(/\/+$/, ""),
    apiKey: (process.env.LIVEKIT_API_KEY || "").trim(),
    apiSecret: (process.env.LIVEKIT_API_SECRET || "").trim(),
  };
}

export function isLiveKitConfigured(): boolean {
  const s = settings();
  return !!(s.url && s.apiKey && s.apiSecret);
}

export function liveKitUrl(): string {
  return settings().url;
}

export interface JoinTokenInput {
  roomName: string;
  identity: string; // unique per person, e.g. "tutor:<userId>"
  displayName: string;
  role: "tutor" | "student";
}

export function createJoinToken(input: JoinTokenInput): { token: string; expiresInSeconds: number } {
  const s = settings();
  if (!isLiveKitConfigured()) throw new Error("LiveKit is not configured");
  const token = jwt.sign(
    {
      name: input.displayName,
      metadata: JSON.stringify({ role: input.role }),
      video: {
        room: input.roomName,
        roomJoin: true,
        canPublish: true,
        canSubscribe: true,
        canPublishData: true,
      },
    },
    s.apiSecret,
    {
      algorithm: "HS256",
      issuer: s.apiKey,
      subject: input.identity,
      jwtid: input.identity,
      notBefore: 0,
      expiresIn: JOIN_TOKEN_TTL_SECONDS,
    }
  );
  return { token, expiresInSeconds: JOIN_TOKEN_TTL_SECONDS };
}

function httpBase(): string {
  const s = settings();
  const base = s.apiUrl || s.url;
  return base.replace(/^wss:/i, "https:").replace(/^ws:/i, "http:");
}

async function roomService(method: string, grant: object, body: object): Promise<any> {
  const s = settings();
  const token = jwt.sign({ video: grant }, s.apiSecret, {
    algorithm: "HS256",
    issuer: s.apiKey,
    notBefore: 0,
    expiresIn: ADMIN_TOKEN_TTL_SECONDS,
  });
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const res = await fetch(`${httpBase()}/twirp/livekit.RoomService/${method}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    if (!res.ok) throw new Error(`LiveKit ${method} failed with HTTP ${res.status}`);
    return await res.json().catch(() => ({}));
  } finally {
    clearTimeout(timer);
  }
}

// Creates the room with room for exactly two people. If this call fails the class can still
// run (LiveKit creates a room on first join), so callers treat a failure as a warning.
export async function createPrivateRoom(roomName: string): Promise<void> {
  await roomService(
    "CreateRoom",
    { roomCreate: true },
    { name: roomName, empty_timeout: 600, departure_timeout: 120, max_participants: 2 }
  );
}

// Closes the room and disconnects whoever is still inside.
export async function closeRoom(roomName: string): Promise<void> {
  await roomService("DeleteRoom", { roomCreate: true }, { room: roomName });
}
