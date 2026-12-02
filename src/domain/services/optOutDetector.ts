const OPT_OUT_PATTERNS: RegExp[] = [
  /\b(nao tenho interesse|sem interesse)\b/,
  /\b(pare|parar|sair|remover|remova|descadastrar)\b/,
  /\b(nao (me )?(mande|envie) mais)\b/,
  /\b(bloquear|spam)\b/,
];

export function isOptOutReply(messageText: string | null | undefined): boolean {
  if (!messageText) return false;

  const normalized = messageText
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();

  if (!normalized) return false;

  return OPT_OUT_PATTERNS.some((pattern) => pattern.test(normalized));
}

