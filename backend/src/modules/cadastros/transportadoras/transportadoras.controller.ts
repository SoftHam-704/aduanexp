import { BaseController } from '../../../shared/BaseController';
import { BaseRepository } from '../../../shared/BaseRepository';

const COLS = [
  'cnpj', 'inscricao_estadual', 'rntrc', 'nome', 'nome_fantasia',
  'endereco', 'numero', 'bairro', 'cidade_id', 'uf', 'cep',
  'contato', 'email', 'telefone', 'telefone2', 'fax', 'observacoes', 'ativo',
  // CCT (26/11/2026, db/cct_manifestacao_tenant.sql) — dados do transportador na manifestação do MIC.
  // A CHAVE de acesso do Portal NÃO mora aqui (SELECT * do BaseRepository a devolveria): ver cct-credencial.ts.
  'tipo_transporte', 'licenca_internacional', 'licenca_internacional_vencimento',
  'autorizacao_ocasional', 'autorizacao_ocasional_vencimento', 'apolice_seguro', 'apolice_vencimento',
];

class TransportadorasController extends BaseController {
  constructor() {
    super(new BaseRepository('transportadoras', COLS, {
      searchCols: ['nome', 'cnpj', 'nome_fantasia'],
      orderBy: 'nome',
    }));
  }
}

export const transportadorasController = new TransportadorasController();
