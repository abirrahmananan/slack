export const getClientIpAddress = (forwardedFor) => {
  if (typeof forwardedFor !== "string") return null;

  const address = forwardedFor.split(",")[0]?.trim();
  if (!address) return null;

  if (address.includes(":")) {
    try {
      const parsed = new URL(`http://[${address}]/`);
      return parsed.hostname.startsWith("[") && parsed.hostname.endsWith("]")
        ? address.toLowerCase()
        : null;
    } catch {
      return null;
    }
  }

  const octets = address.split(".");
  if (
    octets.length !== 4
    || octets.some((octet) =>
      !/^(0|[1-9]\d{0,2})$/.test(octet) || Number(octet) > 255
    )
  ) {
    return null;
  }
  return address;
};
