type RpcLikeError = {
  message?: string;
  code?: string;
  details?: string | null;
  hint?: string | null;
};

export function mapRpcError(error: RpcLikeError): { status: number; message: string } {
  const message = error.message || "Request failed.";
  const lowered = message.toLowerCase();

  if (lowered.includes("not found") || error.code === "P0002") {
    return { status: 404, message };
  }
  if (
    lowered.includes("already in this lobby") ||
    lowered.includes("cannot be joined") ||
    lowered.includes("lobby is full") ||
    error.code === "P0001" ||
    error.code === "23505"
  ) {
    return { status: 409, message };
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
