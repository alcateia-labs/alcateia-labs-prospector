import { describe, expect, it } from 'vitest';
import { isOptOutReply } from './optOutDetector.js';

describe('isOptOutReply', () => {
  it('detects explicit Brazilian Portuguese opt-out phrases with or without accents', () => {
    expect(isOptOutReply('Não tenho interesse, obrigado')).toBe(true);
    expect(isOptOutReply('por favor não me mande mais mensagens')).toBe(true);
    expect(isOptOutReply('PARE')).toBe(true);
    expect(isOptOutReply('Sem interesse no momento')).toBe(true);
  });

  it('returns false for genuine curiosity, pricing questions, or greetings', () => {
    expect(isOptOutReply('Oi Rafael! Pode mandar sim, como funciona?')).toBe(false);
    expect(isOptOutReply('Qual o valor médio de um site?')).toBe(false);
    expect(isOptOutReply('Bom dia, tudo bem?')).toBe(false);
    expect(isOptOutReply('')).toBe(false);
  });
});

