type RpcLikeError = {
  message?: string;
  code?: string;
  details?: string | null;
  hint?: string | null;
};

type RpcErrorPayload = {
  error?: string;
  http_status?: number;
};

export function mapRpcError(error: RpcLikeError): {
  status: number;
  message: string;
} {
  const message = error.message || "Request failed.";
  const lowered = message.toLowerCase();

  if (lowered.includes("not found") || error.code === "P0002") {
    return { status: 404, message };
  }
  if (
    lowered.includes("already in this lobby") ||
    lowered.includes("already taken") ||
    lowered.includes("cannot be joined") ||
    lowered.includes("lobby is full") ||
    error.code === "P0001" ||
    error.code === "23505"
  ) {
    return { status: 409, message };
  }
  if (
    lowered.includes("sign in required") ||
    lowered.includes("not authenticated") ||
    error.code === "42501"
  ) {
    return { status: 401, message };
  }
  if (
    lowered.includes("must be") ||
    lowered.includes("required") ||
    error.code === "22023"
  ) {
    return { status: 400, message };
  }

  return { status: 500, message };
}

/** Handles jsonb `{ error, http_status }` results returned instead of RAISE. */
export function mapRpcResultPayload(
  data: unknown
):
  | { ok: true; lobby: unknown }
  | { ok: false; status: number; message: string } {
  if (!data || typeof data !== "object") {
    return { ok: false, status: 500, message: "Empty RPC response." };
  }

  const payload = data as RpcErrorPayload;
  if (typeof payload.error === "string" && payload.error.length > 0) {
    const status =
      typeof payload.http_status === "number" && payload.http_status >= 400
        ? payload.http_status
        : 409;
    return { ok: false, status, message: payload.error };
  }

  return { ok: true, lobby: data };
}
