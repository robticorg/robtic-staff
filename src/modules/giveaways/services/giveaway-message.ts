function collectStrings(node: unknown, out: string[]): void {
  if (!node || typeof node !== "object") return;
  if (Array.isArray(node)) {
    for (const item of node) collectStrings(item, out);
    return;
  }
  for (const [key, value] of Object.entries(node as Record<string, unknown>)) {
    if ((key === "content" || key === "label" || key === "value") && typeof value === "string") out.push(value);
    else if (typeof value === "object") collectStrings(value, out);
  }
}

export interface MessageLike {
  content: string;
  embeds: readonly {
    title?: string | null;
    description?: string | null;
    fields?: readonly { name: string; value: string }[];
    footer?: { text: string } | null;
    author?: { name: string } | null;
  }[];
  components?: readonly unknown[];
}

export function messageTexts(message: MessageLike): string[] {
  const texts: string[] = [message.content];
  for (const embed of message.embeds) {
    texts.push(
      embed.title ?? "",
      embed.description ?? "",
      embed.footer?.text ?? "",
      embed.author?.name ?? "",
      ...(embed.fields ?? []).map((field) => `${field.name}: ${field.value}`),
    );
  }
  const fromComponents: string[] = [];
  for (const component of message.components ?? []) {
    const json =
      component && typeof component === "object" && "toJSON" in component
        ? (component as { toJSON(): unknown }).toJSON()
        : component;
    collectStrings(json, fromComponents);
  }
  texts.push(...fromComponents);
  return texts.filter((text) => text.trim().length > 0);
}

export function giveawayTitle(message: MessageLike): string | null {
  const candidates = [
    ...message.embeds.flatMap((embed) => [embed.title ?? "", embed.author?.name ?? ""]),
    ...messageTexts({ content: message.content, embeds: [], components: message.components }),
    ...message.embeds.map((embed) => embed.description ?? ""),
  ];
  for (const raw of candidates) {
    const line = raw
      .split("\n")
      .map((part) => part.replace(/[*_~`#>|]/g, "").replace(/<[^>]+>/g, "").trim())
      .find((part) => part.length > 0);
    if (line) return line.slice(0, 100);
  }
  return null;
}
