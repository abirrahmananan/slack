const MAX_PSID_LENGTH = 255;
const MAX_MESSAGE_ID_LENGTH = 512;
const MAX_MESSAGE_TEXT_LENGTH = 20_000;

const isRecord = (value) =>
  value !== null && typeof value === "object" && !Array.isArray(value);

const isNonEmptyString = (value, maxLength) =>
  typeof value === "string"
  && value.length > 0
  && value.length <= maxLength
  && value.trim() === value;

export const parseMessengerEvents = (payload, pageId) => {
  if (!isRecord(payload) || payload.object !== "page" || !Array.isArray(payload.entry)) {
    throw new TypeError("Invalid Messenger webhook payload.");
  }

  const parsed = [];
  const seenMessageIds = new Set();

  for (const entry of payload.entry) {
    if (!isRecord(entry) || entry.id !== pageId || !Array.isArray(entry.messaging)) continue;

    for (const event of entry.messaging) {
      if (!isRecord(event) || event.postback !== undefined || !isRecord(event.message)) continue;
      if (
        event.message.is_echo === true
        || (event.message.is_echo !== undefined && typeof event.message.is_echo !== "boolean")
      ) {
        continue;
      }

      const senderId = event.sender?.id;
      const recipientId = event.recipient?.id;
      const messageId = event.message.mid;
      const messageText = event.message.text;
      const timestamp = event.timestamp;

      if (
        !isNonEmptyString(senderId, MAX_PSID_LENGTH)
        || senderId === pageId
        || recipientId !== pageId
        || !isNonEmptyString(messageId, MAX_MESSAGE_ID_LENGTH)
        || typeof messageText !== "string"
        || messageText.trim().length === 0
        || messageText.length > MAX_MESSAGE_TEXT_LENGTH
        || typeof timestamp !== "number"
        || !Number.isFinite(timestamp)
        || timestamp <= 0
      ) {
        continue;
      }

      const createdAt = new Date(timestamp);
      if (!Number.isFinite(createdAt.getTime()) || seenMessageIds.has(messageId)) continue;

      seenMessageIds.add(messageId);
      parsed.push({
        messengerPsid: senderId,
        metaMessageId: messageId,
        messageText,
        createdAt: createdAt.toISOString(),
      });
    }
  }

  return parsed;
};
