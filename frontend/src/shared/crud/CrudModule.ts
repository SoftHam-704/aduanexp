import type { ReactNode } from 'react';
import { api } from '@/shared/lib/api';

export type FieldType = 'text' | 'email' | 'number' | 'date' | 'password' | 'select' | 'switch' | 'textarea' | 'cards';

export interface CrudField {
  name: string;
  label: string;
  type?: FieldType;
  required?: boolean;
  span?: number;            // 1..12 (grid)
  section?: string;
  mono?: boolean;
  mask?: 'cnpj' | 'cpf' | 'cep' | 'ncm';
  placeholder?: string;
  /** `help` e `icon` só aparecem no tipo 'cards' (icon = SVG interno, viewBox 0 0 64 32, traço em currentColor). */
  options?: CrudOption[];
  optionsUrl?: string;        // ex.: '/ref/paises' → carrega opções
  optionValueKey?: string;    // chave do value na linha (default 'value'; ex.: 'id')
  optionLabelKey?: string;    // chave do label na linha (default 'label'; ex.: 'nome')
  optionsWhere?: Record<string, any>;  // filtra as linhas de optionsUrl (ex.: { tipo: 'Reboque' })
  optionHelp?: Record<string, string>; // texto de ajuda exibido conforme o valor selecionado (select)
  showWhen?: { field: string; in: any[] };  // só exibe se form[field] ∈ in (campo condicional)
  confirm?: boolean;        // password: exige campo "confirmar"
  maxLength?: number;
  /** Ajuda fixa sob o campo — "onde achar o dado" (benchmark SimplesCTe, 27/11). Função recebe o valor e o form
   *  (ex.: eco "equivale a 19,5 t"). */
  hint?: string | ((valor: any, form: any) => ReactNode);
  /** Link externo ao lado da ajuda (consulta pública oficial). */
  hintLink?: { label: string; href: string };
}

/** Item da barra de completude do editor: "o que falta para este cadastro virar nota sem recusa". */
export interface CrudCompletude { rotulo: string; campo?: string; ok?: (form: Record<string, any>) => boolean }

/** Cartão da Receita Federal exibido ao lado do editor (só leitura; quem decide é o operador). */
export interface CnpjFicha { situacao: string; porte: string; capital: number | null; abertura: string; cnae: string; natureza: string }

export interface CrudOption { value: any; label: string; help?: string; icon?: string }

export interface CrudColumn {
  key: string;
  label: string;
  align?: 'left' | 'right';
  render?: (row: any) => ReactNode;
}

/**
 * Base OOP de um cadastro CRUD. Cada módulo ESTENDE esta classe definindo
 * endpoint/título/campos/colunas. Helpers (máscaras, lookups BrasilAPI, hooks
 * toForm/beforeSave) são HERDADOS e podem ser sobrescritos.
 */
export abstract class CrudModule {
  abstract endpoint: string;   // ex.: 'cadastros/fornecedores'
  abstract title: string;      // ex.: 'Fornecedores'
  abstract singular: string;   // ex.: 'Fornecedor'
  feminino = false;           // true → "Nova Transportadora"
  /** Frase curta sob o título do cabeçalho (padrão RepOne v2). */
  descricao?: string;
  /** Foto escura do cabeçalho, em /public/cadastros-hero/ (ex.: 'caminhao.webp'). Sem foto = fundo navy. */
  heroImg?: string;
  abstract fields: CrudField[];
  abstract columns: CrudColumn[];
  /** Itens da barra de completude (opcional). Sem lista, o editor não mostra a barra. */
  completude?: CrudCompletude[];

  get sections(): string[] {
    return [...new Set(this.fields.map((f) => f.section || 'Dados'))];
  }

  /** Layout do form: 'sections' (wizard, p/ cadastros grandes) ou 'flat'. Override à vontade. */
  get layout(): 'flat' | 'sections' {
    return (this.sections.length >= 4 || this.fields.length >= 12) ? 'sections' : 'flat';
  }

  emptyForm(): Record<string, any> {
    const o: Record<string, any> = {};
    for (const f of this.fields) o[f.name] = f.type === 'switch' ? true : '';
    return o;
  }

  toForm(row: any): Record<string, any> {
    return { ...this.emptyForm(), ...row };
  }

  /** hook antes de salvar (override p/ converter tipos) */
  beforeSave(data: Record<string, any>): Record<string, any> {
    return data;
  }

  // ───── helpers herdados ─────
  maskCnpj(v: string) {
    return v.replace(/\D/g, '').slice(0, 14)
      .replace(/^(\d{2})(\d)/, '$1.$2').replace(/^(\d{2})\.(\d{3})(\d)/, '$1.$2.$3')
      .replace(/\.(\d{3})(\d)/, '.$1/$2').replace(/(\d{4})(\d)/, '$1-$2');
  }
  maskCpf(v: string) {
    return v.replace(/\D/g, '').slice(0, 11)
      .replace(/^(\d{3})(\d)/, '$1.$2').replace(/^(\d{3})\.(\d{3})(\d)/, '$1.$2.$3')
      .replace(/\.(\d{3})(\d)/, '.$1-$2');
  }
  maskCep(v: string) {
    return v.replace(/\D/g, '').slice(0, 8).replace(/^(\d{5})(\d)/, '$1-$2');
  }
  applyMask(field: CrudField, v: string) {
    if (field.mask === 'cnpj') return this.maskCnpj(v);
    if (field.mask === 'cpf') return this.maskCpf(v);
    if (field.mask === 'cep') return this.maskCep(v);
    if (field.mask === 'ncm') return v.replace(/\D/g, '').slice(0, 8);
    return v;
  }

  /** Autofill por CNPJ (BrasilAPI) → patch do form + ficha da Receita. Override p/ mapear outros campos. */
  async lookupCnpjFicha(cnpj: string): Promise<{ patch: Record<string, any>; ficha: CnpjFicha } | null> {
    const d = cnpj.replace(/\D/g, '');
    if (d.length !== 14) return null;
    try {
      const { data } = await api.get('/lookup/cnpj/' + d);
      const j = data.data;
      const cnae = j.cnae_fiscal ? `${j.cnae_fiscal}${j.cnae_fiscal_descricao ? ' · ' + j.cnae_fiscal_descricao : ''}` : '';
      return {
        patch: {
          nome: j.razao_social || '',
          nome_fantasia: j.nome_fantasia || '',
          endereco: [j.descricao_tipo_de_logradouro, j.logradouro].filter(Boolean).join(' '),
          numero: j.numero ? String(j.numero) : '',
          bairro: j.bairro || '',
          uf: j.uf || '',
          cep: j.cep ? this.maskCep(String(j.cep)) : '',
          email: j.email || '',
        },
        ficha: {
          situacao: j.descricao_situacao_cadastral || '',
          porte: j.porte || j.descricao_porte || '',
          capital: j.capital_social != null && j.capital_social !== '' ? Number(j.capital_social) : null,
          abertura: j.data_inicio_atividade || '',
          cnae,
          natureza: j.natureza_juridica || '',
        },
      };
    } catch { return null; }
  }

  async lookupCnpj(cnpj: string): Promise<Record<string, any> | null> {
    return (await this.lookupCnpjFicha(cnpj))?.patch ?? null;
  }

  /** Consulta oficial do NCM (BrasilAPI/Siscomex): devolve a descrição, ou `null` se o código não existe. */
  async lookupNcm(ncm: string): Promise<{ codigo: string; descricao: string } | null> {
    const d = ncm.replace(/\D/g, '');
    if (d.length !== 8) return null;
    try {
      const { data } = await api.get('/lookup/ncm/' + d);
      return { codigo: data.data.codigo, descricao: data.data.descricao };
    } catch { return null; }
  }

  /** Autofill por CEP (BrasilAPI) → patch. */
  async lookupCep(cep: string): Promise<Record<string, any> | null> {
    const d = cep.replace(/\D/g, '');
    if (d.length !== 8) return null;
    try {
      const { data } = await api.get('/lookup/cep/' + d);
      const j = data.data;
      return { endereco: j.street || '', bairro: j.neighborhood || '', uf: j.state || '' };
    } catch { return null; }
  }
}
