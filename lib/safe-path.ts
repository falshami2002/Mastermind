function hasControlChars(value: string): boolean {
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (code <= 0x1f || code === 0x7f) {
      return true;
    }
  }
  return false;
}

/** Guard for auth redirects — reject protocol-relative and absolute URLs. */
export function isSafeRelativePath(path: string): boolean {
  if (typeof path !== "string" || path.length === 0) {
    return false;
  }
  if (!path.startsWith("/") || path.startsWith("//") || path.includes("\\")) {
    return false;
  }
  if (hasControlChars(path)) {
    return false;
  }

  let decoded = path;
  try {
    decoded = decodeURIComponent(path);
  } catch {
    return false;
  }

  if (
    decoded.startsWith("//") ||
    decoded.includes("\\") ||
    hasControlChars(decoded)
  ) {
    return false;
  }

  // Tabs/spaces can turn `/ /evil` into `//evil` after normalization.
  const collapsed = decoded.replace(/\s+/gu, "");
  if (!(collapsed.startsWith("/") && !collapsed.startsWith("//"))) {
    return false;
  }

  try {
    const url = new URL(collapsed, "https://example.invalid");
    if (url.origin !== "https://example.invalid") {
      return false;
    }
    if (url.pathname.startsWith("//")) {
      return false;
    }
  } catch {
    return false;
  }

  return true;
}
