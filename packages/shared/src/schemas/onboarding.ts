/**
 * Onboarding public form schema (D-13, D-16, SEC-04).
 *
 * MVP form schema is FIXED — no per-tenant configuration. The shape is
 * shared between the public submit endpoint (server validation) and the
 * web public form (client-side validation + render).
 *
 * Server captures LGPD `aceite_em`, `aceite_ip`, `aceite_user_agent` from
 * the request itself — clients CANNOT forge those (T-02-19). Only the
 * `aceito: true` literal lives in the body.
 */
import { z } from 'zod';
import { validarCPF } from '../cpf.js';

export const onboardingStatusSchema = z.enum([
  'enviado',
  'respondido',
  'importado',
  'descartado',
]);
export type OnboardingStatusValue = z.infer<typeof onboardingStatusSchema>;

export const onboardingPassageiroSchema = z.object({
  nome: z.string().trim().min(2).max(120),
  sobrenome: z.string().trim().min(2).max(120),
  data_nascimento: z.string().trim().min(1).max(40).optional().nullable(),
  cpf: z
    .string()
    .trim()
    .optional()
    .nullable()
    .refine((v) => v === undefined || v === null || v === '' || validarCPF(v), {
      message: 'CPF inválido',
      params: { code: 'INVALID_CPF' },
    }),
  passaporte_numero: z.string().trim().max(40).optional().nullable(),
  passaporte_validade: z.string().trim().max(40).optional().nullable(),
  parentesco: z.string().trim().max(40).optional().nullable(),
});
export type OnboardingPassageiroInput = z.infer<typeof onboardingPassageiroSchema>;

export const submitOnboardingSchema = z.object({
  dados_pessoais: z.object({
    nome: z.string().trim().min(2).max(120),
    sobrenome: z.string().trim().min(2).max(120).optional(),
    cpf: z.string().trim().refine(validarCPF, {
      message: 'CPF inválido',
      params: { code: 'INVALID_CPF' },
    }),
    data_nascimento: z.string().trim().min(1).max(40).optional().nullable(),
    email: z.string().trim().email().max(160).optional().nullable(),
    telefone: z.string().trim().max(30).optional().nullable(),
  }),
  passaporte: z
    .object({
      numero: z.string().trim().max(40).optional().nullable(),
      validade: z.string().trim().max(40).optional().nullable(),
    })
    .optional(),
  passageiros: z.array(onboardingPassageiroSchema).default([]),
  programas_declarados: z.array(z.string().trim().min(1).max(60)).default([]),
  aceite_lgpd: z.object({
    aceito: z.literal(true, {
      errorMap: () => ({ message: 'Aceite LGPD obrigatório' }),
    }),
  }),
});
export type SubmitOnboardingInput = z.infer<typeof submitOnboardingSchema>;

/**
 * Fixed public form schema (D-13). The front-end can introspect this object
 * to render dynamic fields; the back-end re-uses Zod for validation. The
 * `fields` array is informational only — Zod is the source of truth.
 */
export const ONBOARDING_FORM_SCHEMA = {
  version: 1,
  sections: [
    {
      id: 'dados_pessoais',
      title: 'Dados pessoais',
      fields: [
        { name: 'nome', label: 'Nome', type: 'text', required: true },
        { name: 'sobrenome', label: 'Sobrenome', type: 'text', required: false },
        { name: 'cpf', label: 'CPF', type: 'cpf', required: true },
        { name: 'data_nascimento', label: 'Data de nascimento', type: 'date', required: false },
        { name: 'email', label: 'E-mail', type: 'email', required: false },
        { name: 'telefone', label: 'Telefone', type: 'tel', required: false },
      ],
    },
    {
      id: 'passaporte',
      title: 'Passaporte',
      fields: [
        { name: 'numero', label: 'Número', type: 'text', required: false },
        { name: 'validade', label: 'Validade', type: 'date', required: false },
      ],
    },
    {
      id: 'passageiros',
      title: 'Passageiros familiares',
      kind: 'list',
      itemFields: [
        { name: 'nome', type: 'text', required: true },
        { name: 'sobrenome', type: 'text', required: true },
        { name: 'cpf', type: 'cpf', required: false },
        { name: 'data_nascimento', type: 'date', required: false },
        { name: 'parentesco', type: 'text', required: false },
      ],
    },
    {
      id: 'programas_declarados',
      title: 'Programas que você participa',
      kind: 'list-of-strings',
      hint: 'Liste os programas que você possui (ex: Smiles, LATAM Pass, TudoAzul).',
    },
    {
      id: 'aceite_lgpd',
      title: 'Termos LGPD',
      fields: [
        { name: 'aceito', type: 'checkbox', required: true },
      ],
    },
  ],
} as const;
export type OnboardingFormSchema = typeof ONBOARDING_FORM_SCHEMA;
